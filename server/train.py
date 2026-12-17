# -*- coding: utf-8 -*-
"""训练面板后端：数据集 → 重采样 → 特征/配置 → HuBERT+F0 → 训练（可设步数）→ 导出音色模型 / .PLNP。"""
import hashlib
import json
import os
import queue
import re
import shutil
import subprocess
import sys
import threading
import time
import traceback
from datetime import datetime

from server import config, ffmpeg_util, models

PY = sys.executable
AUDIO_EXTS = {"wav", "mp3", "flac", "ogg", "oga", "opus", "m4a", "aac", "wma", "aiff", "aif", "webm", "mp4", "mkv", "m4v"}
MAX_LOG_LINES = 500


def _now():
    return time.time()


def _slug(s):
    base = re.sub(r"[^A-Za-z0-9_-]", "", s or "")
    if base:
        return base[:36]
    return "exp_" + hashlib.md5((s or "").encode("utf-8")).hexdigest()[:8]


class TrainManager:
    def __init__(self):
        self.jobs = {}
        self.lock = threading.RLock()
        self._proc = None
        self._active_id = None

    # -------------------------------------------------------------- API
    def info(self):
        gpu = False
        gpu_name = None
        try:
            import torch
            gpu = torch.cuda.is_available()
            if gpu:
                gpu_name = torch.cuda.get_device_name(0)
        except Exception:
            pass
        exps = self.list_exps()
        defaults = {
            "name": "myvoice",
            "datasetDir": os.path.join(config.ROOT, "dataset_mine"),
            "steps": 1000,
            "batchSize": 4,
            "preprocessOnly": False,
        }
        return {
            "gpu": gpu, "gpu_name": gpu_name, "python": PY, "root": config.ROOT,
            "logsDir": config.LOGS_DIR, "relLogsDir": config.rel(config.LOGS_DIR),
            "defaults": defaults, "exps": exps,
            "tips": [
                "数据集：一个文件夹，里面放 10 段以上干净的单人人声（wav/mp3/flac 均可），建议总时长 2~10 分钟。",
                "训练从零开始需要较多步数才有好音色；步数只影响本次运行时间，权重会保存在 logs/<实验名>/。",
                "同实验名再次训练会自动从最新权重续训；训练中可取消，取消后已保存的权重仍可用于导出。",
                "导出音色：在「训练」面板点「安装并导出 .PLNP」，或在「音色」面板导入/导出。",
            ],
        }

    def start(self, params):
        params = params if isinstance(params, dict) else {}
        with self.lock:
            if self._active_id:
                prev = self.jobs.get(self._active_id)
                if prev and prev["status"] in ("queued", "running"):
                    raise RuntimeError("已有训练任务在运行，请先等待完成或取消")
            name = str(params.get("name") or "").strip()
            if not name:
                raise ValueError("请填写实验名称（如 myvoice）")
            dataset = str(params.get("datasetDir") or "").strip().strip('"')
            if not dataset or not os.path.isdir(dataset):
                raise ValueError("数据集文件夹不存在：" + dataset)
            files = self._collect_audio(dataset)
            if len(files) < 3:
                raise ValueError(f"数据集里只找到 {len(files)} 个音频文件，至少需要 3 个（建议 10 段以上、总时长 2 分钟以上）")
            steps = int(max(1, min(200000, int(params.get("steps") or 1000))))
            batch = int(max(1, min(32, int(params.get("batchSize") or 4))))
            preprocess_only = bool(params.get("preprocessOnly"))
            exp = _slug(name)
            job_id = "tr" + hashlib.md5(f"{exp}{time.time()}".encode()).hexdigest()[:10]
            job = {
                "id": job_id, "exp": exp, "name": name, "status": "queued", "stage": "排队中", "progress": 0.0,
                "error": None, "created": _now(), "updated": _now(), "lines": [], "cancel": False,
                "params": {"datasetDir": dataset, "steps": steps, "batchSize": batch, "preprocessOnly": preprocess_only,
                           "files": len(files)},
                "result": None,
            }
            self.jobs[job_id] = job
            self._active_id = job_id
            threading.Thread(target=self._run, args=(job_id,), daemon=True, name="ps-train").start()
            return job_id

    def _collect_audio(self, root):
        out = []
        for r, _dirs, names in os.walk(root):
            for fn in sorted(names):
                if os.path.splitext(fn)[1].lstrip(".").lower() in AUDIO_EXTS:
                    out.append(os.path.join(r, fn))
        return out

    def _update(self, job_id, **kw):
        with self.lock:
            j = self.jobs.get(job_id)
            if j:
                j.update(kw)
                j["updated"] = _now()

    def _log(self, job_id, line):
        with self.lock:
            j = self.jobs.get(job_id)
            if not j:
                return
            j["lines"].append(line.rstrip("\r\n"))
            if len(j["lines"]) > MAX_LOG_LINES:
                j["lines"] = j["lines"][-MAX_LOG_LINES:]

    def public(self, job):
        lines = job.get("lines") or []
        return {
            "id": job["id"], "exp": job["exp"], "name": job["name"], "status": job["status"], "stage": job["stage"],
            "progress": job["progress"], "error": job["error"], "created": job["created"], "updated": job["updated"],
            "params": job["params"], "result": job["result"],
            "log": "\n".join(lines[-70:]),
        }

    def status(self, job_id):
        with self.lock:
            j = self.jobs.get(job_id)
            if not j:
                return None
            return self.public(j)

    def cancel(self, job_id):
        with self.lock:
            j = self.jobs.get(job_id)
            if not j:
                return False
            if j["status"] in ("queued", "running"):
                j["cancel"] = True
                proc = self._proc
            else:
                proc = None
        if proc is not None:
            self._terminate(proc)
        return True

    # -------------------------------------------------------------- process helpers
    def _terminate(self, proc):
        try:
            if proc.poll() is not None:
                return
            proc.terminate()
            try:
                proc.wait(timeout=4)
            except Exception:
                if os.name == "nt":
                    subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)], capture_output=True)
                else:
                    proc.kill()
        except Exception:
            pass

    def _run_cmd(self, job_id, cmd, stage, f0, f1, on_line=None, stop_check=None, cancel_check=True):
        """运行子进程并流式记录日志；返回 (returncode, stopped_by_condition)。"""
        self._update(job_id, stage=stage, progress=round(f0, 3))
        self._log(job_id, f"$ {' '.join(str(c) for c in cmd)}")
        env = dict(os.environ)
        env.setdefault("PYTHONUTF8", "1")
        env.setdefault("PYTHONIOENCODING", "utf-8")
        env.setdefault("PYTHONUNBUFFERED", "1")
        creation = subprocess.CREATE_NEW_PROCESS_GROUP if os.name == "nt" else 0
        proc = subprocess.Popen(cmd, cwd=config.ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                text=True, encoding="utf-8", errors="replace", bufsize=1, env=env,
                                creationflags=creation)
        self._proc = proc
        q = queue.Queue()

        def reader():
            try:
                for line in proc.stdout:
                    q.put(line)
            finally:
                q.put(None)

        threading.Thread(target=reader, daemon=True, name="ps-train-reader").start()
        stopped = False
        ended = False
        while True:
            with self.lock:
                j = self.jobs.get(job_id)
                cancelled = bool(j and j.get("cancel"))
            if cancel_check and cancelled:
                self._terminate(proc)
                stopped = True
                self._log(job_id, "[已取消]")
                break
            try:
                line = q.get(timeout=0.2)
            except queue.Empty:
                if proc.poll() is not None and not q.qsize():
                    # 再给 reader 一点时间冲刷
                    try:
                        line = q.get(timeout=0.4)
                    except queue.Empty:
                        ended = True
                        break
                else:
                    continue
            if line is None:
                ended = True
                break
            self._log(job_id, line)
            if on_line:
                try:
                    on_line(line)
                except Exception:
                    pass
            if stop_check and stop_check():
                stopped = True
                self._terminate(proc)
                self._log(job_id, "[达到目标步数，停止训练并保存检查点]")
                break
        try:
            rc = proc.wait(timeout=8)
        except Exception:
            rc = proc.poll()
        if self._proc is proc:
            self._proc = None
        if stopped:
            return 0, True
        return (rc if rc is not None else 0), False

    # -------------------------------------------------------------- training pipeline
    def _run(self, job_id):
        with self.lock:
            job = self.jobs[job_id]
            exp = job["exp"]
            params = dict(job["params"])
        steps = params["steps"]
        batch = params["batchSize"]
        dataset = params["datasetDir"]
        preprocess_only = params["preprocessOnly"]
        log_dir = os.path.join(config.LOGS_DIR, exp)
        cfg_path = os.path.join(config.ROOT, "configs", "config.json")
        backup = {}
        for relp in ("configs/config.json", "configs/diffusion.yaml"):
            full = os.path.join(config.ROOT, relp)
            if os.path.exists(full):
                with open(full, "rb") as f:
                    backup[relp] = f.read()
        # 备份用户已有训练素材目录（如存在）
        scratch = ["dataset_raw", "dataset", "filelists"]
        self._update(job_id, status="running", stage="准备训练环境", progress=0.01)
        try:
            import torch
            cuda = torch.cuda.is_available()
            self._log(job_id, f"[train] 实验名={exp} 步数={steps} batch={batch} 设备={'cuda' if cuda else 'cpu'}")

            # 1) 准备数据集
            for d in scratch:
                shutil.rmtree(os.path.join(config.ROOT, d), ignore_errors=True)
            raw_spk = os.path.join(config.ROOT, "dataset_raw", exp)
            os.makedirs(raw_spk, exist_ok=True)
            os.makedirs(os.path.join(config.ROOT, "filelists"), exist_ok=True)
            os.makedirs(os.path.join(config.ROOT, "dataset"), exist_ok=True)
            files = self._collect_audio(dataset)
            self._update(job_id, stage=f"转换数据集（{len(files)} 个音频 → 44.1kHz 单声道）", progress=0.03)
            for i, src in enumerate(files):
                with self.lock:
                    if self.jobs[job_id]["cancel"]:
                        raise RuntimeError("已取消")
                dst = os.path.join(raw_spk, f"wav_{i:03d}.wav")
                try:
                    ffmpeg_util.to_wav(src, dst, sr=44100, channels=1)
                except Exception as e:
                    self._log(job_id, f"[skip] {os.path.basename(src)}: {e}")
                    continue
                self._update(job_id, progress=0.03 + 0.08 * (i + 1) / max(1, len(files)),
                             stage=f"转换数据集 {i + 1}/{len(files)}")
            wavs = [f for f in os.listdir(raw_spk) if f.endswith(".wav")]
            if len(wavs) < 3:
                raise RuntimeError("有效音频不足 3 个，无法训练")
            self._log(job_id, f"[train] 已准备 {len(wavs)} 个 wav")

            # 2) 重采样
            rc, stopped = self._run_cmd(job_id, [PY, "resample.py", "--sr2", "44100", "--in_dir", "dataset_raw", "--out_dir2", "dataset/44k"],
                                        "重采样（resample.py）", 0.11, 0.20)
            if rc != 0:
                raise RuntimeError("resample.py 失败，请查看日志")

            # 3) 生成文件列表与配置
            if os.path.exists(cfg_path):
                os.remove(cfg_path)
            rc, stopped = self._run_cmd(job_id, [PY, "preprocess_flist_config.py", "--source_dir", "dataset/44k",
                                                 "--train_list", "filelists/train.txt", "--val_list", "filelists/val.txt",
                                                 "--speech_encoder", "vec768l12"],
                                        "生成训练配置（preprocess_flist_config.py）", 0.20, 0.26)
            if rc != 0:
                raise RuntimeError("preprocess_flist_config.py 失败，请查看日志")
            if not os.path.exists(cfg_path):
                raise RuntimeError("未生成 configs/config.json")
            with open(cfg_path, "r", encoding="utf-8") as f:
                cfg = json.load(f)
            tr = cfg.setdefault("train", {})
            tr["batch_size"] = batch
            tr["eval_interval"] = steps
            tr["log_interval"] = max(1, min(20, steps))
            tr["keep_ckpts"] = 2
            tr["all_in_mem"] = False
            with open(cfg_path, "w", encoding="utf-8") as f:
                json.dump(cfg, f, ensure_ascii=False, indent=2)
            self._log(job_id, f"[train] 配置已更新：batch_size={batch}, eval_interval={steps}")

            # 4) HuBERT + F0 特征
            f0p = "rmvpe" if cuda else "dio"
            cmd = [PY, "preprocess_hubert_f0.py", "--in_dir", "dataset/44k", "--f0_predictor", f0p]
            if cuda:
                cmd += ["-d", "cuda"]
            rc, stopped = self._run_cmd(job_id, cmd, f"提取特征（HuBERT + {f0p} F0）", 0.26, 0.44)
            if rc != 0:
                raise RuntimeError("preprocess_hubert_f0.py 失败，请查看日志")

            if preprocess_only:
                self._update(job_id, status="done", stage="预处理完成", progress=1.0,
                             result={"expName": exp, "expDir": config.rel(log_dir), "preprocessed": True, "steps": 0,
                                     "checkpoints": [], "config": config.rel(os.path.join(log_dir, "config.json"))})
                return

            # 5) 训练
            os.makedirs(log_dir, exist_ok=True)
            train_state = {"step": 0, "bad": False}

            def on_line(line):
                m = re.search(r"step:\s*(\d+)", line)
                if m:
                    st = int(m.group(1))
                    if st > train_state["step"]:
                        train_state["step"] = st
                    frac = 0.44 + 0.54 * min(1.0, st / max(1, steps))
                    self._update(job_id, progress=round(frac, 3), stage=f"训练中：第 {st}/{steps} 步")
                if "Traceback (most recent call last)" in line or "CUDA out of memory" in line:
                    train_state["bad"] = True

            def stop_check():
                if train_state["step"] >= steps:
                    return True
                return os.path.exists(os.path.join(log_dir, f"G_{steps}.pth"))

            rc, stopped = self._run_cmd(
                job_id, [PY, "train.py", "-c", "configs/config.json", "-m", exp],
                "启动训练（train.py）", 0.44, 0.98, on_line=on_line, stop_check=stop_check)
            ckpts = sorted([f for f in os.listdir(log_dir) if re.fullmatch(r"G_\d+\.pth", f)] if os.path.isdir(log_dir) else [],
                           key=lambda x: int(re.findall(r"\d+", x)[0]))
            if rc != 0 and not ckpts:
                raise RuntimeError("train.py 失败（未产出检查点），请查看日志")
            if not ckpts:
                raise RuntimeError("训练已结束但没有找到 G_*.pth 检查点，请查看日志")
            self._update(job_id, status="done", stage="训练完成", progress=1.0, result={
                "expName": exp, "expDir": config.rel(log_dir), "steps": steps,
                "checkpoints": ckpts, "latest": ckpts[-1],
                "config": config.rel(os.path.join(log_dir, "config.json")),
                "note": "可点击「安装并导出 .PLNP」把本次训练结果安装为音色并打包下载",
            })
            self._log(job_id, f"[train] 完成，检查点：{ckpts}")
        except Exception as e:
            self._log(job_id, f"[error] {type(e).__name__}: {e}")
            self._log(job_id, traceback.format_exc()[-1200:])
            self._update(job_id, status="error", stage="失败", error=f"{type(e).__name__}: {e}")
        finally:
            with self.lock:
                if self._active_id == job_id:
                    # 训练结束后恢复 configs 备份
                    pass
            for relp, data in backup.items():
                try:
                    full = os.path.join(config.ROOT, relp)
                    os.makedirs(os.path.dirname(full), exist_ok=True)
                    with open(full, "wb") as f:
                        f.write(data)
                except Exception:
                    pass
            if self._active_id == job_id:
                self._active_id = None

    # -------------------------------------------------------------- exp management
    def list_exps(self):
        out = []
        if not os.path.isdir(config.LOGS_DIR):
            return out
        for name in sorted(os.listdir(config.LOGS_DIR)):
            d = os.path.join(config.LOGS_DIR, name)
            if not os.path.isdir(d):
                continue
            ck = []
            for fn in os.listdir(d):
                if re.fullmatch(r"G_\d+\.pth", fn):
                    ck.append(fn)
                elif re.fullmatch(r"G_\d+_infer\.pth", fn):
                    ck.append(fn)
            if not ck:
                continue

            def step_of(fn):
                m = re.search(r"(\d+)", fn)
                return int(m.group(1)) if m else 0
            ck.sort(key=step_of)
            if not os.path.exists(os.path.join(d, "config.json")):
                continue
            size = sum(os.path.getsize(os.path.join(d, f)) for f in os.listdir(d) if os.path.isfile(os.path.join(d, f)))
            out.append({
                "name": name, "steps": step_of(ck[-1]), "checkpoints": ck[-5:],
                "sizeMB": round(size / 1048576, 1),
                "updated": datetime.fromtimestamp(os.path.getmtime(os.path.join(d, ck[-1]))).strftime("%Y-%m-%d %H:%M"),
            })
        return out

    def export_exp(self, exp, name=None, description="", speaker=None):
        exp = re.sub(r"[^A-Za-z0-9_.-]", "", str(exp or ""))
        d = os.path.join(config.LOGS_DIR, exp)
        if not exp or not os.path.isdir(d):
            raise FileNotFoundError("训练实验不存在：" + str(exp))
        if not os.path.exists(os.path.join(d, "config.json")):
            raise FileNotFoundError("实验目录缺少 config.json")
        entry = models.install_from_local_dir(d, name=name or exp, description=description or f"训练实验 {exp} 导出", speaker=speaker)
        zpath, zname = models.export_plnp(entry["id"])
        return {"model": models.public(entry), "plnp": zpath, "filename": zname}
