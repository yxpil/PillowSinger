# -*- coding: utf-8 -*-
"""PillowSinger Server v0.3：多轨渲染、音色模型(.PLNP)、插件、转录、训练、音频工具、专辑导出。"""
import json
import mimetypes
import os
import queue
import re
import shutil
import sys
import threading
import time
import traceback
import uuid
from contextlib import asynccontextmanager

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)
os.chdir(ROOT)
os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")

from server import agent as ai_agent
from server import audit as audit_log
from server import config, dsp, ffmpeg_ops, ffmpeg_util, filemgr, hardware, models, models_download, projects, render, separate as stem_sep, transcribe, tts as tts_engine
from server.config import APP_DIR, APP_NAME, VERSION, WORK  # noqa: E402
from server.guide import render_guide  # noqa: E402
from server import styles as sing_styles  # noqa: E402
from server.plugins_api import PLUGINS, apply_chain_any, PERMISSIONS as PLUGIN_PERMISSIONS, KINDS as PLUGIN_KINDS, API_VERSION as PLUGIN_API_VERSION  # noqa: E402
from server.train import TrainManager  # noqa: E402
from server.voice_engine import VoiceEngine  # noqa: E402

from fastapi import FastAPI, File, Form, Request, UploadFile  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.responses import FileResponse, JSONResponse  # noqa: E402
from fastapi.staticfiles import StaticFiles  # noqa: E402
from starlette.concurrency import run_in_threadpool  # noqa: E402

engine = VoiceEngine()
trainer = TrainManager()

# ------------------------------------------------------------------ job queue
JOBS = {}
JOB_LOCK = threading.Lock()
QUEUE = queue.Queue()


@asynccontextmanager
async def lifespan(_app):
    threading.Thread(target=worker_loop, daemon=True, name="singer-worker").start()
    # 安装包不含模型：缺模型（MOREVits / HuBERT / RMVPE）时后台自动从魔搭 / HF 镜像补齐
    threading.Thread(target=models_download.ensure_auto, daemon=True, name="models-download").start()
    if not os.environ.get("PILLOWSINGER_NO_WARMUP"):
        threading.Thread(target=warm_thread, daemon=True, name="engine-warmup").start()
    yield


app = FastAPI(title=APP_NAME, version=VERSION, lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


@app.middleware("http")
async def no_cache_frontend(request: Request, call_next):
    """HTML / JS / CSS 协商缓存（no-cache）；同时记录本机 API 操作审计。"""
    path = request.url.path
    t0 = time.perf_counter()
    resp = await call_next(request)
    ms = (time.perf_counter() - t0) * 1000.0
    if path.startswith("/api/") and not path.startswith("/api/audit"):
        status = getattr(resp, "status_code", 200)
        detail = request.method + " " + path
        if request.url.query:
            detail += "?" + request.url.query[:180]
        audit_log.log("error" if status >= 500 else "api",
                      "API " + str(status), detail,
                      status="error" if status >= 500 else ("warn" if status >= 400 else "ok"),
                      ms=ms, path=path, method=request.method)
    if path == "/" or path.startswith("/app/") or path == "/favicon.ico":
        resp.headers["Cache-Control"] = "no-cache, must-revalidate"
    return resp


def _now():
    return time.time()


def update_job(job_id, **kw):
    with JOB_LOCK:
        j = JOBS.get(job_id)
        if j:
            j.update(kw)
            j["updated"] = _now()


def public_job(j):
    return {k: j.get(k) for k in ("id", "kind", "status", "stage", "progress", "error", "created", "updated", "result", "options_echo")}


def new_job(kind, **data):
    job_id = uuid.uuid4().hex[:12]
    job = {"id": job_id, "kind": kind, "status": "queued", "stage": "排队中", "progress": 0.0, "error": None,
           "created": _now(), "updated": _now(), "result": None}
    job.update(data)
    with JOB_LOCK:
        JOBS[job_id] = job
    QUEUE.put(job_id)
    return job_id


def process_job(job_id):
    with JOB_LOCK:
        job = JOBS.get(job_id)
    if not job:
        return
    kind = job["kind"]
    workdir = os.path.join(config.JOBS_DIR, job_id)
    os.makedirs(workdir, exist_ok=True)
    try:
        if kind == "sing":
            _job_sing(job_id, job, workdir)
        elif kind == "synthvocal":
            update_job(job_id, status="running", stage="AI 合成人声", progress=0.02)
            _job_synth_vocal(job_id, job, workdir)
        elif kind == "render":
            update_job(job_id, status="running", stage="解析工程", progress=0.01)
            res = render.render_project(job["project"], workdir, engine,
                                        progress=lambda f, l: update_job(job_id, progress=round(0.01 + 0.97 * f, 3), stage=l),
                                        job_id=job_id)
            update_job(job_id, status="done", stage="完成", progress=1.0, result=res)
            print(f"[job {job_id}] render done dur={res['duration']}s", flush=True)
        elif kind == "transcribe":
            update_job(job_id, status="running", stage="读取音频", progress=0.01)
            res = transcribe.transcribe_audio(job["src"], workdir, make_music=job["options"].get("makeMusic", True),
                                              progress=lambda f, l: update_job(job_id, progress=round(f, 3), stage=l),
                                              job_id=job_id)
            update_job(job_id, status="done", stage="完成", progress=1.0, result=res)
            print(f"[job {job_id}] transcribe done notes={len(res['notes'])}", flush=True)
        elif kind == "voicechange":
            update_job(job_id, status="running", stage="读取干声", progress=0.02)
            res = _job_voicechange(job_id, job, workdir)
            update_job(job_id, status="done", stage="完成", progress=1.0, result=res)
            print(f"[job {job_id}] voicechange done model={res.get('modelId')} dur={res.get('duration')}", flush=True)
        elif kind == "separate":
            update_job(job_id, status="running", stage="准备拆分", progress=0.02)
            res = _job_separate(job_id, job, workdir)
            update_job(job_id, status="done", stage="完成", progress=1.0, result=res)
            print(f"[job {job_id}] separate done engine={res.get('engine')} stems={len(res.get('stems') or [])}", flush=True)
        elif kind == "album":
            update_job(job_id, status="running", stage="专辑导出", progress=0.01)
            res = render.render_album(job["spec"], workdir, engine,
                                      progress=lambda f, l: update_job(job_id, progress=round(0.01 + 0.98 * f, 3), stage=l),
                                      job_id=job_id)
            update_job(job_id, status="done", stage="完成", progress=1.0, result=res)
            print(f"[job {job_id}] album done {res['size']} bytes", flush=True)
    except Exception as e:
        traceback.print_exc()
        update_job(job_id, status="error", stage="失败", error=f"{type(e).__name__}: {e}")
        print(f"[job {job_id}] ERROR {e}", flush=True)


def _job_sing(job_id, job, workdir):
    """兼容旧 /api/sing 的单轨导唱/换声任务。"""
    score = job["score"]
    opts = job["options"]
    mode = opts.get("engine", "svc")
    if mode not in ("svc", "guide"):
        mode = "svc"
    tts_voice = opts.get("ttsVoice", "zh-CN-XiaoyiNeural")
    vibrato = float(opts.get("vibrato", 0.6))
    update_job(job_id, status="running", stage="解析谱面", progress=0.02)

    def gprog(frac, label):
        update_job(job_id, progress=round(min(0.55, 0.03 + 0.50 * max(0.0, min(1.0, frac * 2))), 3), stage=label)

    guide_path, info = render_guide(score, workdir, tts_voice=tts_voice, vibrato=vibrato, progress=gprog,
                                    breath=opts.get("breath"), style=opts.get("style"))
    result = {"guide": f"/api/jobs/{job_id}/audio/guide.wav", "wav": f"/api/jobs/{job_id}/audio/guide.wav",
              "mode": "guide", "info": info}
    if mode == "svc":
        mid = opts.get("modelId") or models.BUILTIN_ID
        update_job(job_id, stage="换声（导唱 → 虚拟歌手）", progress=0.6)
        out_wav = os.path.join(workdir, "vocal.wav")
        dur = engine.convert(guide_path, out_wav, model_id=mid, tran=0, noice_scale=float(opts.get("noiceScale", 0.05)))
        result.update({"wav": f"/api/jobs/{job_id}/audio/vocal.wav", "mode": "svc", "vocal_duration": dur, "modelId": mid})
    update_job(job_id, status="done", stage="完成", progress=1.0, result=result)


def _fx_chain_names(chain):
    """返回效果链中启用的「效果器」插件显示名（跳过旁通 / 缺失 / 非 effect 插件）。"""
    names = []
    for eff in chain or []:
        if not isinstance(eff, dict) or eff.get("enabled") is False:
            continue
        pid = eff.get("plugin") or eff.get("id")
        p = PLUGINS.plugins.get(pid) if isinstance(pid, str) else None
        if p and p.get("kind") == "effect":
            names.append(str(p.get("name") or pid))
    return names


def _job_synth_vocal(job_id, job, workdir):
    """v0.10：把单条人声轨的 AI 合成结果（导唱 → 换声 → 合唱/卡农 → 可选轨道效果链 → 声场）写入音频素材库。"""
    t = job["track"]
    bpm = float(job.get("bpm") or 84.0)
    gtr = int(job.get("gtr") or 0)
    opts = job.get("options") or {}
    apply_fx = bool(opts.get("applyFx", True))
    tdir = os.path.join(workdir, "vocal")
    os.makedirs(tdir, exist_ok=True)

    def prog(frac, label):
        f = max(0.0, min(1.0, float(frac or 0)))
        update_job(job_id, progress=round(0.03 + 0.87 * f, 3), stage=label or "AI 合成人声")

    audio, info, layers, extras = render._render_vocal(t, tdir, engine, bpm, gtr, prog, 0.03, 0.87, apply_fx=apply_fx)
    for _, ex in sorted((extras or {}).items()):
        audio = render._mix_sum(audio, ex)
    update_job(job_id, stage="写入音频素材", progress=0.94)
    mode = (info or {}).get("mode") or "guide"
    fx_names = _fx_chain_names(t.get("effects")) if apply_fx else []
    ops = ["换声" if mode == "svc" else "导唱"]
    if fx_names:
        ops.append("效果链：" + " → ".join(fx_names))
    name = str(opts.get("name") or "").strip()[:60] or (t.get("name") or "人声") + " · AI 合成人声"
    res = _save_asset(audio, name, ops=ops, sr=render.SR, extra={
        "source": {"kind": "ai-vocal", "mode": mode, "modelId": t.get("modelId"), "applyFx": bool(apply_fx and fx_names),
                   "effects": fx_names, "layers": layers, "jobId": job_id},
    })
    update_job(job_id, status="done", stage="完成", progress=1.0, result=res)
    print(f"[job {job_id}] synth-vocal done mode={mode} dur={res['duration']}s fx={fx_names}", flush=True)


def _job_voicechange(job_id, job, workdir):
    """v0.13.6：干声直接换声 —— 不转 MIDI / 歌词，保留原演唱的音高、节奏与表情，只换音色。

    流程：FFmpeg 解码为 44.1k 单声道 → VoiceEngine（so-vits-svc / MOREVits）换声
    → 结果同时作为任务音频 + 自动登记到「音频工具」素材库。
    """
    import soundfile as sf
    opts = job.get("options") or {}
    mid = str(opts.get("modelId") or models.BUILTIN_ID)
    try:
        tran = int(round(float(opts.get("tran") or 0)))
    except Exception:
        tran = 0
    tran = max(-24, min(24, tran))
    try:
        noice = max(0.0, min(1.0, float(opts.get("noiceScale", 0.05))))
    except Exception:
        noice = 0.05
    src = job["src"]
    src44 = os.path.join(workdir, "src44.wav")
    update_job(job_id, stage="解码干声（FFmpeg）", progress=0.04)
    ffmpeg_util.to_wav(src, src44, sr=44100, channels=1)
    try:
        in_dur = round(float(sf.info(src44).duration), 3)
    except Exception:
        in_dur = 0.0
    if in_dur and in_dur > 1200:
        raise ValueError(f"干声过长（{in_dur:.0f}s），请截取 20 分钟以内")
    dst = os.path.join(workdir, "vocal.wav")

    def prog(label):
        update_job(job_id, stage=str(label), progress=0.12)

    update_job(job_id, stage="加载音色模型并换声", progress=0.06)
    dur = engine.convert(src44, dst, model_id=mid, tran=tran, noice_scale=noice, progress=prog)
    update_job(job_id, stage="登记音频素材", progress=0.96)
    entry = models.get_model(mid) or {}
    mname = entry.get("name") or mid
    raw_name = str(opts.get("name") or "").strip() or os.path.splitext(job.get("name") or "干声")[0]
    raw_name = raw_name[:40] or "干声"
    asset_name = f"{raw_name} · 换声（{mname}）"[:60]
    asset = None
    try:
        audio = _load_wav(dst)
        asset = _save_asset(audio, asset_name, ops=["换声"], sr=44100, extra={
            "source": {"kind": "voice-convert", "mode": "vc", "modelId": mid, "modelName": mname,
                       "tran": tran, "jobId": job_id},
        })
    except Exception as ex:
        traceback.print_exc()
        print(f"[job {job_id}] 换声素材登记失败（任务音频仍可下载）：{type(ex).__name__}: {ex}", flush=True)
    return {
        "url": f"/api/jobs/{job_id}/audio/vocal.wav",
        "filename": "vocal.wav",
        "asset": asset,
        "duration": round(float(dur), 3),
        "inputDuration": in_dur,
        "modelId": mid,
        "modelName": mname,
        "tran": tran,
        "noiceScale": noice,
        "sourceName": job.get("name") or "",
    }


def _job_separate(job_id, job, workdir):
    """乐器拆分：当前音频素材 → 人声 / 鼓 / 贝斯 / 其他 4 条轨，逐条登记到音频素材库。"""
    opts = job.get("options") or {}
    model = str(opts.get("model") or "htdemucs")
    src_name = str(opts.get("name") or "").strip()[:60] or "音频素材"
    update_job(job_id, stage="解码音频（FFmpeg）", progress=0.04)

    def prog(f, label):
        update_job(job_id, progress=round(0.04 + 0.90 * max(0.0, min(1.0, float(f or 0))), 3), stage=str(label or "拆分中"))

    res = stem_sep.separate(job["src"], workdir, model=model, progress=prog)
    update_job(job_id, stage="登记分轨素材", progress=0.96)
    assets = []
    for st in res.get("stems") or []:
        try:
            audio = _load_wav(st["path"])
            asset = _save_asset(audio, f"{src_name} · {st['label']}"[:60], ops=["拆分"], sr=st.get("sr") or 44100, extra={
                "source": {"kind": "stem", "engine": res.get("engine"), "model": res.get("model"),
                           "stem": st["id"], "jobId": job_id},
            })
            asset["stem"] = st["id"]
            asset["stemLabel"] = st["label"]
            assets.append(asset)
        except Exception as ex:
            traceback.print_exc()
            print(f"[job {job_id}] 分轨 {st.get('id')} 登记失败：{type(ex).__name__}: {ex}", flush=True)
    return {
        "engine": res.get("engine"),
        "model": res.get("model"),
        "sourceName": src_name,
        "stems": assets,
    }


def worker_loop():
    while True:
        job_id = QUEUE.get()
        try:
            process_job(job_id)
        except Exception:
            traceback.print_exc()
        finally:
            QUEUE.task_done()


def warm_thread():
    time.sleep(1.0)
    try:
        hw = hardware.detect()
        print(f"[hardware] {hw.get('summary')} · 不可用设备：{', '.join(u['id'] + '（' + u['name'] + '）' for u in hw.get('unusable', [])) or '无'}"
              f" · 优化：{', '.join(hw.get('optimizations') or []) or '无'}", flush=True)
        if hw.get("preferenceIgnored"):
            print(f"[hardware] {hw['preferenceIgnored']}", flush=True)
    except Exception as ex:
        print(f"[hardware] 探测失败：{type(ex).__name__}: {ex}", flush=True)
    engine.warmup()


# ------------------------------------------------------------------ helpers
def _peaks(audio, buckets=420):
    import numpy as np
    m = np.max(np.abs(audio), axis=1) if audio.ndim == 2 else np.abs(audio)
    n = len(m)
    if n == 0:
        return []
    b = min(buckets, n)
    edges = np.linspace(0, n, b + 1).astype(int)
    out = []
    for i in range(b):
        s, e = int(edges[i]), int(max(edges[i] + 1, edges[i + 1]))
        e = min(e, n)
        out.append(float(np.max(m[s:e])) if e > s else 0.0)
    mx = max(out) or 1.0
    return [round(min(1.0, v / mx), 3) for v in out]


def _audio_id():
    return uuid.uuid4().hex[:12]


def _save_asset(audio, name, ops=None, sr=44100, extra=None):
    """v0.10：把内存中的音频（float ndarray，1–8 声道）写入素材库并返回素材记录。"""
    import numpy as np
    import soundfile as sf
    a = np.asarray(audio, dtype=np.float32)
    if a.ndim == 1:
        a = a.reshape(-1, 1)
    if a.ndim != 2 or a.shape[1] < 1 or a.shape[1] > 8:
        raise ValueError(f"音频形状异常：{getattr(a, 'shape', None)}（支持 1–8 声道）")
    if not len(a):
        raise ValueError("音频为空")
    if not np.all(np.isfinite(a)):
        raise ValueError("音频含 NaN / Inf")
    aid = _audio_id()
    os.makedirs(config.AUDIO_DIR, exist_ok=True)
    dst = os.path.join(config.AUDIO_DIR, f"{aid}.wav")
    sf.write(dst, a, sr, subtype="PCM_16")
    res = _upload_result(aid, name, len(a) / float(sr), _peaks(a), None, int(a.shape[1]))
    if ops:
        res["ops"] = list(ops)
    if extra:
        res.update(extra)
    return res


def _audio_file(aid):
    if not re.fullmatch(r"[a-f0-9]{6,32}", aid or ""):
        raise ValueError("音频 ID 非法")
    p = os.path.join(config.AUDIO_DIR, f"{aid}.wav")
    if not os.path.exists(p):
        raise FileNotFoundError("音频不存在")
    return p


def _upload_result(aid, name, duration, peaks, bpm=None, channels=2):
    return {"id": aid, "name": name, "url": f"/api/audio/{aid}/wav", "duration": round(float(duration), 3),
            "peaks": peaks, "bpm": bpm, "sr": 44100, "channels": int(channels)}


def _load_wav(path):
    """读取工作区 WAV，保留实际声道数：单声道返回 (n,)，多声道返回 (n,ch)。"""
    import numpy as np
    import soundfile as sf
    a, _sr = sf.read(path, dtype="float32", always_2d=False)
    return np.asarray(a, dtype=np.float32)


def _nch(a):
    return 1 if getattr(a, "ndim", 1) == 1 else int(a.shape[1])


def _import_audio(src, name):
    """任意音频 → 工作区素材（保留最多 8 声道）。"""
    aid = _audio_id()
    dst = os.path.join(config.AUDIO_DIR, f"{aid}.wav")
    ffmpeg_util.to_wav(src, dst, sr=44100, channels="auto")
    audio = _load_wav(dst)
    dur = len(audio) / 44100
    try:
        bpm = dsp.estimate_bpm(dsp.to_mono(audio), 44100) or None
    except Exception:
        bpm = None
    return _upload_result(aid, name, dur, _peaks(audio), bpm, _nch(audio))


# ------------------------------------------------------------------ helpers: 本机路径（原生对话框 / 拖放）
MAX_LOCAL_AUDIO = 2 * 1024 ** 3
MAX_MODEL_FILE = 2 * 1024 ** 3
MAX_MODEL_TOTAL = 4 * 1024 ** 3
LOCAL_AUDIO_EXTS = set(ffmpeg_util.INPUT_EXTS) | set(ffmpeg_util.FORMATS.keys())


def _local_file(p, exts=None, what="文件"):
    """规整并校验本机路径（桌面端原生对话框 / 拖放传入）。"""
    p = str(p or "").strip().strip('"')
    if not p:
        raise ValueError(f"缺少{what}路径")
    p = os.path.abspath(os.path.expanduser(p))
    if not os.path.exists(p):
        raise FileNotFoundError(f"找不到{what}：{p}")
    if not os.path.isfile(p):
        raise ValueError(f"{what}不是文件：{p}")
    if exts is not None:
        ext = os.path.splitext(p)[1].lower().lstrip(".")
        if ext not in exts:
            raise ValueError(f"不支持的{what}格式：.{ext or '无扩展名'}")
    return p


def _save_copy(src, dest, default_ext=""):
    """把服务端产物（混音 / 分轨 / 专辑 ZIP / .PLNP）复制到用户选定的本机路径（临时文件 + 原子替换）。"""
    dest = str(dest or "").strip().strip('"')
    if not dest:
        raise ValueError("缺少保存路径")
    dest = os.path.abspath(os.path.expanduser(dest))
    if os.path.isdir(dest):
        dest = os.path.join(dest, os.path.basename(src))
    if default_ext and not dest.lower().endswith(default_ext.lower()):
        dest += default_ext
    parent = os.path.dirname(dest)
    if not parent:
        raise ValueError("保存路径非法")
    os.makedirs(parent, exist_ok=True)
    tmp = os.path.join(parent, ".ps-save-%s.tmp" % uuid.uuid4().hex[:8])
    try:
        with open(src, "rb") as fi, open(tmp, "wb") as fo:
            shutil.copyfileobj(fi, fo)
            fo.flush()
            os.fsync(fo.fileno())
        os.replace(tmp, dest)
    finally:
        if os.path.exists(tmp):
            try:
                os.remove(tmp)
            except Exception:
                pass
    return {"ok": True, "path": dest, "filename": os.path.basename(dest), "size": os.path.getsize(dest)}


# ------------------------------------------------------------------ v0.6：Audacity 风格信号生成器
GENERATORS = [
    {"id": "silence", "label": "静音 Silence", "desc": "生成指定时长的静音（0 电平）", "params": [{"key": "duration", "label": "时长（秒）", "def": 5.0, "min": 0.1, "max": 120, "step": 0.1}, {"key": "channels", "label": "声道数", "def": 1, "min": 1, "max": 8, "step": 1}]},
    {"id": "tone", "label": "音调 Tone", "desc": "正弦 / 方波 / 锯齿 / 三角波单音", "params": [{"key": "freq", "label": "频率（Hz）", "def": 440, "min": 20, "max": 16000, "step": 10}, {"key": "duration", "label": "时长（秒）", "def": 3.0, "min": 0.1, "max": 120, "step": 0.1}, {"key": "wave", "label": "波形", "def": "sine", "options": [["sine", "正弦"], ["square", "方波"], ["saw", "锯齿"], ["triangle", "三角"]]}, {"key": "amp", "label": "幅度 0–1", "def": 0.8, "min": 0, "max": 1, "step": 0.05}, {"key": "channels", "label": "声道数", "def": 1, "min": 1, "max": 8, "step": 1}]},
    {"id": "chirp", "label": "Chirp 扫频", "desc": "从 f0 到 f1 的线性扫频信号", "params": [{"key": "f0", "label": "起始频率（Hz）", "def": 220, "min": 20, "max": 16000, "step": 10}, {"key": "f1", "label": "终止频率（Hz）", "def": 1760, "min": 20, "max": 16000, "step": 10}, {"key": "duration", "label": "时长（秒）", "def": 5.0, "min": 0.1, "max": 120, "step": 0.1}, {"key": "wave", "label": "波形", "def": "sine", "options": [["sine", "正弦"], ["saw", "锯齿"]]}, {"key": "amp", "label": "幅度 0–1", "def": 0.8, "min": 0, "max": 1, "step": 0.05}, {"key": "channels", "label": "声道数", "def": 1, "min": 1, "max": 8, "step": 1}]},
    {"id": "noise", "label": "噪声 Noise", "desc": "白噪声 / 粉红噪声 / 布朗噪声", "params": [{"key": "kind", "label": "类型", "def": "white", "options": [["white", "白噪声"], ["pink", "粉红噪声"], ["brown", "布朗噪声"]]}, {"key": "duration", "label": "时长（秒）", "def": 3.0, "min": 0.1, "max": 120, "step": 0.1}, {"key": "amp", "label": "幅度 0–1", "def": 0.5, "min": 0, "max": 1, "step": 0.05}, {"key": "channels", "label": "声道数", "def": 1, "min": 1, "max": 8, "step": 1}]},
    {"id": "dtmf", "label": "DTMF 双音", "desc": "电话双音多频（0-9 A-D * #）", "params": [{"key": "digits", "label": "按键序列", "def": "1234567890", "type": "text"}, {"key": "digit_ms", "label": "单音时长（ms）", "def": 120, "min": 30, "max": 1000, "step": 10}, {"key": "gap_ms", "label": "间隔（ms）", "def": 60, "min": 0, "max": 1000, "step": 10}, {"key": "amp", "label": "幅度 0–1", "def": 0.7, "min": 0, "max": 1, "step": 0.05}]},
    {"id": "rhythm", "label": "节拍节奏", "desc": "按 BPM 生成节拍点击音轨（强拍重音）", "params": [{"key": "bpm", "label": "BPM", "def": 120, "min": 30, "max": 300, "step": 1}, {"key": "bars", "label": "小节数", "def": 2, "min": 1, "max": 32, "step": 1}, {"key": "beatsPerBar", "label": "拍号（每小节拍数）", "def": 4, "min": 1, "max": 16, "step": 1}, {"key": "amp", "label": "幅度 0–1", "def": 0.8, "min": 0, "max": 1, "step": 0.05}, {"key": "channels", "label": "声道数", "def": 1, "min": 1, "max": 8, "step": 1}]},
    {"id": "pluck", "label": "拨弦 Pluck", "desc": "拨弦音色：基频 + 衰减泛音", "params": [{"key": "freq", "label": "频率（Hz）", "def": 220, "min": 30, "max": 8000, "step": 10}, {"key": "duration", "label": "时长（秒）", "def": 2.0, "min": 0.1, "max": 30, "step": 0.1}, {"key": "amp", "label": "幅度 0–1", "def": 0.8, "min": 0, "max": 1, "step": 0.05}, {"key": "channels", "label": "声道数", "def": 1, "min": 1, "max": 8, "step": 1}]},
]


# ------------------------------------------------------------------ API: health
@app.get("/api/health")
def health():
    st = engine.status()
    gpu_name = None
    gpu = False
    try:
        import torch
        gpu = torch.cuda.is_available()
        if gpu:
            gpu_name = torch.cuda.get_device_name(0)
    except Exception:
        pass
    all_models = models.list_models()
    ff = ffmpeg_util.available()
    try:
        hwd = hardware.detect()
        hw_brief = {
            "selected": hwd.get("selected"), "selectedKind": hwd.get("selectedKind"),
            "selectedName": hwd.get("selectedName"), "selectedLabel": hwd.get("selectedLabel"),
            "summary": hwd.get("summary"), "torch": hwd.get("torch"), "torchCuda": hwd.get("torchCuda"),
            "cudnn": hwd.get("cudnn"), "cpu": hwd.get("cpu"), "torchDevice": hwd.get("torchDevice"),
            "preference": hwd.get("preference"), "preferenceIgnored": hwd.get("preferenceIgnored"),
            "optimizations": hwd.get("optimizations"), "fallbackChain": hwd.get("fallbackChain"),
            "devices": [{k: d.get(k) for k in ("id", "kind", "kindLabel", "name", "available", "usable", "selected", "reason", "note", "vramGb", "compute")}
                        for d in hwd.get("devices", [])],
            "unusable": hwd.get("unusable"),
        }
    except Exception as ex:
        hw_brief = {"selected": None, "devices": [], "unusable": [], "summary": f"硬件探测失败：{ex}"}
    return {
        "app": APP_NAME,
        "version": VERSION,
        "gpu": gpu,
        "gpu_name": gpu_name,
        "hardware": hw_brief,
        "engine": st,
        "models": [models.public(m) for m in all_models],
        "tts_voices": tts_engine.voices(),
        "tts": {"engine": tts_engine.read_config().get("engine"), "installed": bool(tts_engine.read_config().get("installed")),
                "fallback": bool(tts_engine.read_config().get("fallback"))},
        "styles": sing_styles.style_list(),
        "sustain_kinds": sing_styles.SUSTAIN_KINDS,
        "yi_vowels": sing_styles.YI_VOWELS,
        "generators": GENERATORS,
        "separation": stem_sep.info(),
        "voices": [{"id": "MiaoOut", "name": "MiaoOut · 14000 步", "step": st["model"].get("step")}],
        "plugins": len(PLUGINS.plugins),
        "pluginHealth": PLUGINS.summary(),
        "ffmpeg": {"ok": ff.get("ok"), "version": ff.get("version"), "encoders": ff.get("encoders", [])},
        "formats": [{"id": k, "label": v["label"], "ext": v["ext"], "mime": v["mime"]} for k, v in ffmpeg_util.FORMATS.items()],
        "features": {
            "multiTrack": True, "effects": True, "plugins": True, "breath": True, "transcribe": True,
            "albumExport": True, "train": True, "plnp": True, "vits": True,
            "styles": True, "vocalTech": True, "yi": True,
            "generate": True, "waveEdit": True, "audioRecord": True, "audacityTools": True,
            "i18n": True, "settingsCenter": True, "agent": True,
            "pluginPermissions": True, "pluginSelfcheck": True, "pluginKinds": True,
            "pluginManager": True, "workspaces": True, "splash": True,
            "ffmpegSuite": True, "ffmpegFilters": len(ffmpeg_ops.FILTER_OPS),
            "ffmpegAnalysis": len(ffmpeg_ops.ANALYSIS_OPS), "ffmpegFormats": len(ffmpeg_ops.available_formats()),
            "ffmpegEncoders": len(ffmpeg_util.audio_encoders()),
            "hardwareProbe": True, "devicePicker": True, "deviceFallback": True,
            "torchOptimizations": True, "vocalSynthAsset": True, "audioEffectChain": True,
            "audioClipEdit": True, "multichannelFx": True,
            "welcomeScreen": True, "recentProjects": True, "iconPolish": True,
            "auditLog": True, "workCheck": True, "keybindings": True, "localTTS": True,
            "stemSeparation": True, "voiceConvert": True,
        },
        "languages": [
            {"id": "zh-CN", "label": "简体中文"},
            {"id": "en-US", "label": "English"},
            {"id": "ja-JP", "label": "日本語"},
        ],
        "agent": ai_agent.public_config(),
        "modelsDownload": models_download.brief(),
        "paths": {
            "root": ROOT, "work": WORK, "audio": config.AUDIO_DIR, "render": config.RENDER_DIR,
            "projects": config.PROJECTS_DIR, "plugins": config.PLUGINS_DIR, "logs": config.LOGS_DIR,
        },
    }


# ------------------------------------------------------------------ API: 模型自动下载（安装包不含模型）
@app.get("/api/models/download")
def models_download_status():
    return {"ok": True, **models_download.status()}


@app.post("/api/models/download")
async def models_download_start(request: Request):
    try:
        body = await request.json()
    except Exception:
        body = {}
    force = bool((body or {}).get("force")) if isinstance(body, dict) else False
    return {"ok": True, **models_download.start(force=force)}


# ------------------------------------------------------------------ API: 本地 TTS（IndexTTS-2.5）
@app.get("/api/tts")
def tts_info():
    return {"ok": True, "config": tts_engine.read_config(), "voices": tts_engine.voices(),
            "status": tts_engine.bridge_status(probe=True)}


@app.post("/api/tts")
async def tts_config_set(request: Request):
    try:
        body = await request.json()
    except Exception:
        body = {}
    cfg = tts_engine.write_config(body if isinstance(body, dict) else {})
    return {"ok": True, "config": cfg, "voices": tts_engine.voices()}


@app.post("/api/tts/start")
def tts_start():
    try:
        st = tts_engine.start_bridge()
        return {"ok": True, "status": st}
    except Exception as e:
        return JSONResponse({"ok": False, "error": str(e)}, status_code=500)


@app.post("/api/tts/test")
async def tts_test(request: Request):
    try:
        body = await request.json()
    except Exception:
        body = {}
    try:
        return await run_in_threadpool(tts_engine.test_synth, str((body or {}).get("voice") or ""))
    except Exception as e:
        return JSONResponse({"ok": False, "error": str(e)[:300]}, status_code=500)


@app.get("/api/tts/test.wav")
def tts_test_wav():
    if not os.path.exists(tts_engine.TEST_WAV):
        return JSONResponse({"ok": False, "error": "no test audio"}, status_code=404)
    return FileResponse(tts_engine.TEST_WAV, media_type="audio/wav", filename="tts_test.wav")


# ------------------------------------------------------------------ API: 审计日志 / 工作检查（v0.13）
@app.get("/api/audit")
def audit_query(limit: int = 200, category: str = "", status: str = "", q: str = "",
                includeQuiet: bool = False, offset: int = 0):
    """查询本机审计日志；轮询调用默认折叠，可用 includeQuiet=true 展开。"""
    return audit_log.query(limit=limit, category=category, status=status, q=q,
                           include_quiet=bool(includeQuiet), offset=offset)


@app.get("/api/audit/stats")
def audit_stats():
    return audit_log.stats()


@app.post("/api/audit/event")
async def audit_event(request: Request):
    """前端上报一次界面操作（只记动作名和短说明，不采集工程内容）。"""
    try:
        body = await request.json()
    except Exception:
        body = {}
    category = str(body.get("category") or "ui")
    action = str(body.get("action") or "界面操作")
    detail = str(body.get("detail") or "")
    rec = audit_log.log(category, action, detail,
                        status=str(body.get("status") or "ok"),
                        actor=str(body.get("actor") or "local"))
    return {"ok": True, "record": rec}


@app.get("/api/audit/export")
def audit_export(limit: int = 3000, category: str = "", q: str = ""):
    text = audit_log.export_text(limit=limit, category=category, q=q)
    return JSONResponse({"ok": True, "text": text, "lines": len(text.splitlines()) if text else 0})


@app.delete("/api/audit")
def audit_clear():
    audit_log.clear()
    return {"ok": True}


def _check_item(cid, name, status, detail, hint="", group="system"):
    return {"id": cid, "name": name, "status": status, "detail": str(detail),
            "hint": hint, "group": group}


@app.get("/api/diagnostics")
def diagnostics():
    """工作检查：汇总服务 / 引擎 / 硬件 / FFmpeg / 插件 / 存储 / 工程 / 审计等检查项。"""
    items = []
    try:
        st = engine.status()
    except Exception as ex:
        st = {"loaded": False, "error": str(ex)}
    items.append(_check_item("server", "本地服务与版本", "ok",
        "PillowSinger Studio v" + VERSION + " · /api/diagnostics 正常响应", group="service"))
    if st.get("loaded"):
        mdl = (st.get("model") or {}).get("name") or "已加载"
        items.append(_check_item("engine", "合成引擎", "ok", "引擎已加载：" + str(mdl), group="engine"))
    else:
        items.append(_check_item("engine", "合成引擎", "warn",
            "引擎尚未加载（首次合成时会自动加载，约 1–3 秒）",
            "在左侧「音色模型」选择模型，或点一次合成触发加载。", group="engine"))
    try:
        hw = hardware.detect()
        usable = [d for d in hw.get("devices", []) if d.get("usable")]
        dev = hw.get("selectedName") or hw.get("selected") or "—"
        if hw.get("preferenceIgnored"):
            items.append(_check_item("hardware", "推理设备", "warn", str(hw.get("preferenceIgnored")),
                "在「设置 → 引擎与合成」重新选择可用设备。", group="engine"))
        elif usable:
            items.append(_check_item("hardware", "推理设备", "ok",
                "可用设备 " + str(len(usable)) + " 个 · 当前：" + str(dev), group="engine"))
        else:
            items.append(_check_item("hardware", "推理设备", "warn", "仅 CPU 可用，合成速度较慢",
                "GPU / NPU 不可用时自动使用 CPU，功能不受影响。", group="engine"))
    except Exception as ex:
        items.append(_check_item("hardware", "推理设备", "error", "硬件探测失败：" + str(ex),
            "重启后端或更新显卡驱动后点「重新探测硬件」。", group="engine"))
    try:
        ff = ffmpeg_util.available()
        if ff.get("ok"):
            items.append(_check_item("ffmpeg", "FFmpeg 音频工坊", "ok",
                str(ff.get("version") or "可用") + " · " + str(len(ffmpeg_util.audio_encoders())) + " 个编码器", group="engine"))
        else:
            items.append(_check_item("ffmpeg", "FFmpeg 音频工坊", "warn", "FFmpeg 不可用",
                "安装 imageio-ffmpeg 或系统 FFmpeg 后重启后端，即可使用转码 / 滤镜 / 分析。", group="engine"))
    except Exception as ex:
        items.append(_check_item("ffmpeg", "FFmpeg 音频工坊", "error", "检测失败：" + str(ex), group="engine"))
    try:
        tcfg = tts_engine.read_config()
        tst = tts_engine.bridge_status(probe=True)
        if tcfg.get("installed") and tst["online"]:
            items.append(_check_item("tts", "本地 TTS（IndexTTS-2.5）", "ok",
                f"桥接服务在线 · 模型{'已加载' if tst['modelLoaded'] else '按需加载'} · {tst.get('device') or 'GPU'}",
                group="engine"))
        elif tcfg.get("installed"):
            items.append(_check_item("tts", "本地 TTS（IndexTTS-2.5）", "warn",
                "模型已安装但桥接服务未运行", "在「设置 → 引擎与合成」点「启动本地 TTS」，或首次导唱时自动启动。",
                group="engine"))
        else:
            items.append(_check_item("tts", "本地 TTS（IndexTTS-2.5）", "warn",
                "未安装；当前使用 EdgeTTS 在线合成",
                "运行 python tools/setup_indextts.py 完成本地部署，导唱将优先使用本机 GPU。",
                group="engine"))
    except Exception as ex:
        items.append(_check_item("tts", "本地 TTS（IndexTTS-2.5）", "error", "检测失败：" + str(ex), group="engine"))
    try:
        mdl_list = [m for m in models.list_models() if m]
        items.append(_check_item("models", "音色模型", "ok" if mdl_list else "warn",
            "本机可用 " + str(len(mdl_list)) + " 个音色模型",
            "" if mdl_list else "在「音色模型」导入 .PLNP 或模型文件夹，或使用内置 MiaoOut。", group="assets"))
    except Exception as ex:
        items.append(_check_item("models", "音色模型", "error", "读取失败：" + str(ex), group="assets"))
    try:
        perr = len(getattr(PLUGINS, "errors", []) or [])
        nplug = len(getattr(PLUGINS, "plugins", []) or [])
        items.append(_check_item("plugins", "效果器插件", "warn" if perr else "ok",
            "已加载 " + str(nplug) + " 个" + ((" · 失败 " + str(perr) + " 个") if perr else ""),
            "在「插件管理器」查看失败原因并重扫插件目录。" if perr else "", group="assets"))
    except Exception as ex:
        items.append(_check_item("plugins", "效果器插件", "error", "读取失败：" + str(ex), group="assets"))
    dirs = [("root", "项目根目录", ROOT), ("work", "工作目录", WORK),
            ("projects", "工程目录", config.PROJECTS_DIR), ("audio", "音频素材目录", config.AUDIO_DIR),
            ("render", "渲染目录", config.RENDER_DIR), ("logs", "日志目录", config.LOGS_DIR)]
    bad = []
    for key, label, path in dirs:
        try:
            os.makedirs(path, exist_ok=True)
            probe = os.path.join(path, ".writecheck")
            with open(probe, "w", encoding="utf-8") as f:
                f.write("ok")
            os.remove(probe)
        except Exception as ex:
            bad.append(label + "（" + path + "）：" + str(ex))
    items.append(_check_item("storage", "本机存储与权限", "error" if bad else "ok",
        "；".join(bad) if bad else str(len(dirs)) + " 个目录均可读写",
        "检查磁盘剩余空间与目录权限，工程自动保存依赖这些目录。" if bad else "", group="storage"))
    try:
        au = projects.read_autosave()
        items.append(_check_item("autosave", "工程自动保存", "ok" if au.get("exists") else "warn",
            "磁盘自动保存：" + ("存在" if au.get("exists") else "暂无") + " · " + str(au.get("savedAt") or "—"),
            "" if au.get("exists") else "编辑工程后会自动落盘；欢迎页「最近工程」可恢复。", group="storage"))
    except Exception as ex:
        items.append(_check_item("autosave", "工程自动保存", "warn", "读取失败：" + str(ex), group="storage"))
    try:
        astats = audit_log.stats()
        items.append(_check_item("audit", "操作审计日志", "ok",
            "已记录 " + str(astats["total"]) + " 条 · " + str(astats["file"]), group="storage"))
    except Exception as ex:
        items.append(_check_item("audit", "操作审计日志", "error", "审计模块异常：" + str(ex),
            "检查 logs 目录权限。", group="storage"))
    idx = os.path.join(APP_DIR, "index.html")
    items.append(_check_item("frontend", "界面资源", "ok" if os.path.isfile(idx) else "error",
        "index.html " + ("存在" if os.path.isfile(idx) else "缺失"),
        "" if os.path.isfile(idx) else "重新安装应用。", group="service"))
    counts = {}
    for it in items:
        counts[it["status"]] = counts.get(it["status"], 0) + 1
    overall = "error" if counts.get("error") else ("warn" if counts.get("warn") else "ok")
    return {"ok": True, "version": VERSION, "overall": overall, "counts": counts,
            "items": items, "checkedAt": time.time(),
            "groups": {"service": "服务", "engine": "引擎与设备", "assets": "模型与插件", "storage": "存储与数据"}}


# ------------------------------------------------------------------ API: models
@app.get("/api/models")
def models_list():
    return {"models": [models.public(m) for m in models.list_models()]}


@app.post("/api/models/import")
async def models_import(files: list[UploadFile] = File(...), name: str = Form(""), description: str = Form(""),
                        speaker: str = Form(""), kind: str = Form("")):
    try:
        entries = []
        for f in files:
            data = await f.read()
            if data:
                entries.append((f.filename or "file", data))
        e = models.install_uploaded(entries, name=(name or None), description=description or "", speaker=speaker or None,
                                    kind_hint=(kind or None))
        return {"model": models.public(e)}
    except ValueError as ex:
        return JSONResponse({"error": str(ex)}, status_code=400)
    except Exception as ex:
        traceback.print_exc()
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=500)


@app.post("/api/models/import-path")
async def models_import_path(req: Request):
    """桌面端原生对话框 / 拖放：按本机路径读取模型文件或整个模型文件夹并安装。"""
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "bad json"}, status_code=400)
    paths = body.get("paths")
    if paths is None and body.get("path"):
        paths = [body.get("path")]
    if not isinstance(paths, list) or not paths:
        return JSONResponse({"error": "没有选择模型文件"}, status_code=400)
    try:
        entries = []
        total = 0
        skipped = []
        for raw in paths[:200]:
            p = str(raw or "").strip().strip('"')
            if not p or not os.path.exists(p):
                skipped.append(os.path.basename(p) or p)
                continue
            if os.path.isdir(p):
                files = []
                for root, dirs, names in os.walk(p):
                    dirs[:] = [d for d in dirs if not d.startswith(".") and d not in ("__pycache__", "logs", "assets")]
                    for fn in sorted(names):
                        if fn.startswith("."):
                            continue
                        files.append(os.path.join(root, fn))
                    if len(files) > 300:
                        break
            else:
                files = [p]
            for fp in files:
                if not os.path.isfile(fp):
                    continue
                sz = os.path.getsize(fp)
                if sz <= 0 or sz > MAX_MODEL_FILE or total + sz > MAX_MODEL_TOTAL:
                    skipped.append(os.path.basename(fp))
                    continue
                with open(fp, "rb") as f:
                    data = f.read()
                total += sz
                entries.append((os.path.basename(fp), data))
        if not entries:
            return JSONResponse({"error": "没有可导入的模型文件（.PLNP 或 config.json + 权重）"}, status_code=400)
        e = models.install_uploaded(entries, name=(body.get("name") or None), description=body.get("description") or "",
                                    speaker=body.get("speaker") or None, kind_hint=(body.get("kind") or None))
        return {"model": models.public(e), "skipped": skipped, "files": len(entries)}
    except ValueError as ex:
        return JSONResponse({"error": str(ex)}, status_code=400)
    except Exception as ex:
        traceback.print_exc()
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=500)


@app.post("/api/models/{model_id}/plnp-to")
async def models_plnp_to(model_id: str, req: Request):
    """把音色模型导出为 .PLNP 并直接保存到用户选定的本机路径。"""
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "bad json"}, status_code=400)
    try:
        zpath, zname = models.export_plnp(model_id)
        saved = _save_copy(zpath, body.get("path"), ".PLNP")
        saved["name"] = zname
        return saved
    except FileNotFoundError as ex:
        return JSONResponse({"error": str(ex)}, status_code=404)
    except ValueError as ex:
        return JSONResponse({"error": str(ex)}, status_code=400)
    except Exception as ex:
        traceback.print_exc()
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=500)


@app.get("/api/models/{model_id}/plnp")
def models_plnp(model_id: str):
    try:
        zpath, zname = models.export_plnp(model_id)
    except FileNotFoundError as ex:
        return JSONResponse({"error": str(ex)}, status_code=404)
    except Exception as ex:
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=500)
    return FileResponse(zpath, media_type="application/octet-stream", filename=zname)


@app.get("/api/models/{model_id}/cover")
def models_cover(model_id: str):
    e = models.get_model(model_id)
    if not e or not e.get("cover"):
        return JSONResponse({"error": "no cover"}, status_code=404)
    p = os.path.join(e["dir"], e["cover"])
    if not os.path.exists(p):
        return JSONResponse({"error": "no cover"}, status_code=404)
    return FileResponse(p)


@app.delete("/api/models/{model_id}")
def models_delete(model_id: str):
    try:
        models.delete_model(model_id)
        if engine.current_model_id == model_id:
            engine.unload()
        return {"ok": True}
    except FileNotFoundError as ex:
        return JSONResponse({"error": str(ex)}, status_code=404)
    except ValueError as ex:
        return JSONResponse({"error": str(ex)}, status_code=400)


# ------------------------------------------------------------------ API: plugins
@app.get("/api/plugins")
def plugins_list():
    return {"plugins": PLUGINS.list(), "errors": PLUGINS.errors, "dir": config.rel(config.PLUGINS_DIR),
            "diagnostics": PLUGINS.diag()}


@app.post("/api/plugins/reload")
def plugins_reload():
    lst = PLUGINS.reload()
    return {"plugins": lst, "errors": PLUGINS.errors, "dir": config.rel(config.PLUGINS_DIR),
            "diagnostics": PLUGINS.diag()}


@app.post("/api/plugins/selfcheck")
def plugins_selfcheck():
    """重新加载并执行启动级自检（清单 / 权限 / 入口函数 / 冲突）。"""
    lst = PLUGINS.reload()
    return {"ok": True, "plugins": lst, "errors": PLUGINS.errors, "diagnostics": PLUGINS.diag()}


@app.get("/api/plugins/permissions")
def plugins_permissions():
    return {
        "ok": True, "apiVersion": PLUGIN_API_VERSION,
        "permissions": [{"id": k, "label": v} for k, v in PLUGIN_PERMISSIONS.items()],
        "kinds": [{"id": k, "label": v["label"], "requires": v["requires"], "signature": v["sig"]} for k, v in PLUGIN_KINDS.items()],
        "defaultPermissions": sorted(set(PLUGIN_PERMISSIONS.keys())),
    }


@app.post("/api/plugins/test")
async def plugins_test(req: Request):
    """用内置测试信号运行一次插件入口函数（不修改任何工程）。"""
    try:
        body = await req.json()
    except Exception:
        body = {}
    pid = str(body.get("id") or "")
    if pid not in PLUGINS.plugins:
        return JSONResponse({"ok": False, "error": f"插件不存在：{pid}"}, status_code=404)
    try:
        return PLUGINS.test(pid)
    except Exception as ex:
        return JSONResponse({"ok": False, "id": pid, "error": str(ex)}, status_code=400)


# ------------------------------------------------------------------ API: render / sing
@app.post("/api/render")
async def api_render(req: Request):
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "请求体不是合法 JSON"}, status_code=400)
    project = body.get("project") or {}
    if not isinstance(project, dict) or not project.get("tracks"):
        return JSONResponse({"error": "工程里没有轨道"}, status_code=400)
    if len(project.get("tracks") or []) > render.MAX_TRACKS:
        return JSONResponse({"error": f"轨道过多（上限 {render.MAX_TRACKS}）"}, status_code=400)
    job_id = new_job("render", project=project,
                     options_echo={"tracks": len(project.get("tracks") or []), "formats": project.get("formats")})
    return {"job_id": job_id}


@app.post("/api/sing")
async def api_sing(req: Request):
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "请求体不是合法 JSON"}, status_code=400)
    score = body.get("score") or {}
    notes = score.get("notes") or []
    if not isinstance(notes, list) or not notes:
        return JSONResponse({"error": "谱面里没有音符"}, status_code=400)
    if len(notes) > 600:
        return JSONResponse({"error": "音符过多（上限 600），请拆分片段"}, status_code=400)
    opts = body.get("options") or {}
    job_id = new_job("sing", score=score, options=opts,
                     options_echo={k: opts.get(k) for k in ("engine", "ttsVoice", "vibrato", "noiceScale", "modelId")})
    return {"job_id": job_id}


# ------------------------------------------------------------------ API: transcribe
@app.post("/api/transcribe")
async def api_transcribe(file: UploadFile = File(...), makeMusic: str = Form("true")):
    name = os.path.basename(file.filename or "vocal")
    ext = os.path.splitext(name)[1].lower() or ".wav"
    up_dir = os.path.join(WORK, "uploads")
    os.makedirs(up_dir, exist_ok=True)
    src = os.path.join(up_dir, uuid.uuid4().hex[:10] + ext)
    with open(src, "wb") as f:
        while True:
            chunk = await file.read(1024 * 1024)
            if not chunk:
                break
            f.write(chunk)
    job_id = new_job("transcribe", src=src, name=name, options={"makeMusic": (str(makeMusic).lower() not in ("0", "false", "no")),
                                                                 "make_music": (str(makeMusic).lower() not in ("0", "false", "no"))})
    return {"job_id": job_id}


@app.post("/api/transcribe-path")
async def api_transcribe_path(req: Request):
    """桌面端原生对话框 / 拖放：直接读取本机人声文件开始转录。"""
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "bad json"}, status_code=400)
    try:
        p = _local_file(body.get("path"), LOCAL_AUDIO_EXTS, "人声文件")
        name = os.path.basename(p)
        ext = os.path.splitext(name)[1].lower() or ".wav"
        up_dir = os.path.join(WORK, "uploads")
        os.makedirs(up_dir, exist_ok=True)
        src = os.path.join(up_dir, uuid.uuid4().hex[:10] + ext)
        shutil.copyfile(p, src)
        mm = str(body.get("makeMusic", True)).lower() not in ("0", "false", "no")
        job_id = new_job("transcribe", src=src, name=name, options={"makeMusic": mm, "make_music": mm})
        return {"job_id": job_id, "name": name}
    except (ValueError, FileNotFoundError) as ex:
        return JSONResponse({"error": str(ex)}, status_code=400)
    except Exception as ex:
        traceback.print_exc()
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=500)


# ------------------------------------------------------------------ API: voicechange（干声直接换声）
async def _save_upload(file):
    name = os.path.basename(file.filename or "vocal")
    ext = os.path.splitext(name)[1].lower() or ".wav"
    up_dir = os.path.join(WORK, "uploads")
    os.makedirs(up_dir, exist_ok=True)
    src = os.path.join(up_dir, uuid.uuid4().hex[:10] + ext)
    with open(src, "wb") as f:
        while True:
            chunk = await file.read(1024 * 1024)
            if not chunk:
                break
            f.write(chunk)
    return name, src


def _vc_options(body, name):
    mid = str(body.get("modelId") or "").strip() or models.BUILTIN_ID
    try:
        tran = int(round(float(body.get("tran") or 0)))
    except Exception:
        tran = 0
    tran = max(-24, min(24, tran))
    try:
        noice = max(0.0, min(1.0, float(body.get("noiceScale", 0.05))))
    except Exception:
        noice = 0.05
    return {"modelId": mid, "tran": tran, "noiceScale": noice,
            "name": str(body.get("name") or "").strip()[:40] or os.path.splitext(name)[0][:40]}


@app.post("/api/voice-convert")
async def api_voice_convert(file: UploadFile = File(...), modelId: str = Form(""), tran: str = Form("0"),
                            noiceScale: str = Form("0.05"), name: str = Form("")):
    name, src = await _save_upload(file)
    opts = _vc_options({"modelId": modelId, "tran": tran, "noiceScale": noiceScale, "name": name}, name)
    job_id = new_job("voicechange", src=src, name=name, options=opts)
    return {"job_id": job_id, "name": name}


@app.post("/api/voice-convert-path")
async def api_voice_convert_path(req: Request):
    """桌面端原生对话框 / 拖放：直接读取本机干声文件开始换声（不转 MIDI / 歌词）。"""
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "bad json"}, status_code=400)
    try:
        p = _local_file(body.get("path"), LOCAL_AUDIO_EXTS, "干声文件")
        if os.path.getsize(p) > MAX_LOCAL_AUDIO:
            return JSONResponse({"error": "音频文件过大（上限 2 GB）"}, status_code=400)
        name = os.path.basename(p)
        ext = os.path.splitext(name)[1].lower() or ".wav"
        up_dir = os.path.join(WORK, "uploads")
        os.makedirs(up_dir, exist_ok=True)
        src = os.path.join(up_dir, uuid.uuid4().hex[:10] + ext)
        shutil.copyfile(p, src)
        opts = _vc_options(body, name)
        job_id = new_job("voicechange", src=src, name=name, options=opts)
        return {"job_id": job_id, "name": name}
    except (ValueError, FileNotFoundError) as ex:
        return JSONResponse({"error": str(ex)}, status_code=400)
    except Exception as ex:
        traceback.print_exc()
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=500)


# ------------------------------------------------------------------ API: 乐器拆分（分轨）
@app.get("/api/separate/info")
def separate_info():
    return stem_sep.info()


@app.post("/api/audio/separate")
async def audio_separate(req: Request):
    """把当前音频素材拆成 4 条轨（Demucs，未安装 / 失败自动回退内置 DSP）。"""
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "请求体不是合法 JSON"}, status_code=400)
    try:
        aid = str(body.get("audioId") or "")
        src = _audio_file(aid)
    except FileNotFoundError:
        return JSONResponse({"error": "音频素材不存在"}, status_code=404)
    except ValueError as ex:
        return JSONResponse({"error": str(ex)}, status_code=400)
    model = str(body.get("model") or "htdemucs")
    if model not in [m["id"] for m in stem_sep.MODELS]:
        model = "htdemucs"
    name = str(body.get("name") or "").strip()[:60] or "音频素材"
    job_id = new_job("separate", src=src, options={"model": model, "name": name, "audioId": aid})
    return {"job_id": job_id}


# ------------------------------------------------------------------ API: album
@app.post("/api/album/export")
async def api_album(req: Request):
    try:
        spec = await req.json()
    except Exception:
        return JSONResponse({"error": "请求体不是合法 JSON"}, status_code=400)
    if not isinstance(spec, dict) or not isinstance(spec.get("project"), dict):
        return JSONResponse({"error": "缺少工程数据"}, status_code=400)
    job_id = new_job("album", spec=spec, options_echo={"title": spec.get("title"), "formats": spec.get("formats")})
    return {"job_id": job_id}


# ------------------------------------------------------------------ API: jobs
@app.get("/api/jobs/{job_id}")
def job_status(job_id: str):
    with JOB_LOCK:
        job = JOBS.get(job_id)
        if not job:
            return JSONResponse({"error": "任务不存在"}, status_code=404)
        return public_job(job)


@app.get("/api/jobs/{job_id}/audio/{kind}")
def job_audio(job_id: str, kind: str):
    if not re.fullmatch(r"[a-z0-9_]{1,20}(\.wav)?", kind or ""):
        return JSONResponse({"error": "bad kind"}, status_code=400)
    if kind.endswith(".wav"):
        kind = kind[:-4]
    path = os.path.join(config.JOBS_DIR, job_id, f"{kind}.wav")
    if not os.path.exists(path):
        return JSONResponse({"error": "音频文件尚未生成"}, status_code=404)
    return FileResponse(path, media_type="audio/wav", headers={"Cache-Control": "no-store"})


@app.get("/api/jobs/{job_id}/file/{relpath:path}")
def job_file(job_id: str, relpath: str):
    if not re.fullmatch(r"[a-f0-9]{6,32}", job_id or ""):
        return JSONResponse({"error": "bad job"}, status_code=400)
    base = os.path.abspath(os.path.join(config.JOBS_DIR, job_id))
    full = os.path.abspath(os.path.join(base, relpath))
    if not full.startswith(base + os.sep) or not os.path.isfile(full):
        return JSONResponse({"error": "文件不存在"}, status_code=404)
    mime = mimetypes.guess_type(full)[0] or "application/octet-stream"
    headers = {"Cache-Control": "no-store"}
    if relpath.lower().endswith(".zip") or relpath.lower().endswith(".plnp"):
        headers["Content-Disposition"] = f'attachment; filename="{os.path.basename(full)}"'
    return FileResponse(full, media_type=mime, headers=headers)


@app.post("/api/jobs/{job_id}/save-copy")
async def job_save_copy(job_id: str, req: Request):
    """把任务产物（混音 / 分轨 / 专辑 ZIP）另存到用户通过原生“另存为”对话框选择的位置。"""
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "bad json"}, status_code=400)
    if not re.fullmatch(r"[a-f0-9]{6,32}", job_id or ""):
        return JSONResponse({"error": "bad job"}, status_code=400)
    rel = str(body.get("relpath") or "").strip().replace("\\", "/").lstrip("/")
    if not rel or ".." in rel.split("/"):
        return JSONResponse({"error": "文件不存在"}, status_code=404)
    base = os.path.abspath(os.path.join(config.JOBS_DIR, job_id))
    full = os.path.abspath(os.path.join(base, rel))
    if not full.startswith(base + os.sep) or not os.path.isfile(full):
        return JSONResponse({"error": "文件不存在"}, status_code=404)
    try:
        saved = _save_copy(full, body.get("path"), os.path.splitext(full)[1])
        return saved
    except ValueError as ex:
        return JSONResponse({"error": str(ex)}, status_code=400)
    except Exception as ex:
        traceback.print_exc()
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=500)


# ------------------------------------------------------------------ API: audio tools
@app.post("/api/audio/upload")
async def audio_upload(file: UploadFile = File(...)):
    name = os.path.basename(file.filename or "audio")
    ext = os.path.splitext(name)[1].lower()
    if ext and ext.lstrip(".") not in ffmpeg_util.INPUT_EXTS and ext.lstrip(".") not in ffmpeg_util.FORMATS:
        return JSONResponse({"error": f"不支持的音频格式：{ext}"}, status_code=400)
    tmp = os.path.join(WORK, "uploads", "up_" + uuid.uuid4().hex[:10] + (ext or ".bin"))
    os.makedirs(os.path.dirname(tmp), exist_ok=True)
    with open(tmp, "wb") as f:
        while True:
            chunk = await file.read(1024 * 1024)
            if not chunk:
                break
            f.write(chunk)
    try:
        return _import_audio(tmp, name)
    except Exception as ex:
        traceback.print_exc()
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=400)
    finally:
        try:
            os.remove(tmp)
        except Exception:
            pass


@app.post("/api/audio/from-local")
async def audio_from_local(req: Request):
    """桌面端原生对话框 / 拖放：把本机任意位置的音频文件转码入库为音频素材。"""
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "bad json"}, status_code=400)
    try:
        p = _local_file(body.get("path"), LOCAL_AUDIO_EXTS, "音频文件")
        if os.path.getsize(p) > MAX_LOCAL_AUDIO:
            return JSONResponse({"error": "音频文件过大（上限 2 GB）"}, status_code=400)
        res = _import_audio(p, body.get("name") or os.path.basename(p))
        res["source"] = p
        return res
    except (ValueError, FileNotFoundError) as ex:
        return JSONResponse({"error": str(ex)}, status_code=400)
    except Exception as ex:
        traceback.print_exc()
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=400)


@app.post("/api/audio/from-path")
async def audio_from_path(req: Request):
    """把服务器上的本地文件（如转录生成的伴奏）登记为音频素材（仅限项目根目录内）。"""
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "bad json"}, status_code=400)
    p = config.abs_in_root(body.get("path") or "")
    if not p or not os.path.isfile(p):
        return JSONResponse({"error": "找不到文件"}, status_code=404)
    try:
        return _import_audio(p, body.get("name") or os.path.basename(p))
    except Exception as ex:
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=400)


@app.get("/api/audio/{aid}/wav")
def audio_wav(aid: str):
    try:
        p = _audio_file(aid)
    except Exception as ex:
        return JSONResponse({"error": str(ex)}, status_code=404)
    return FileResponse(p, media_type="audio/wav", filename=f"{aid}.wav")


@app.post("/api/audio/process")
async def audio_process(req: Request):
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "bad json"}, status_code=400)
    aid = body.get("audioId")
    ops = body.get("ops") or []
    SR = 44100
    try:
        import soundfile as sf
        src = _audio_file(aid)
        audio = _load_wav(src)
        log = []
        for op in ops:
            name = (op or {}).get("op")
            if name == "trim":
                audio = dsp.trim(audio, SR, float(op.get("start", 0)), op.get("end"))
            elif name == "fade":
                audio = dsp.fade(audio, SR, float(op.get("in", 0)), float(op.get("out", 0)))
            elif name == "gain":
                audio = dsp.gain(audio, float(op.get("db", 0)))
            elif name == "normalize":
                audio = dsp.normalize(audio, float(op.get("peak_db", -1)))
            elif name == "reverse":
                audio = dsp.reverse(audio)
            elif name == "silence_trim":
                audio = dsp.silence_trim(audio, SR, float(op.get("threshold_db", -40)), float(op.get("pad", 0.04)))
            elif name == "mono":
                m = dsp.to_mono(audio)
                audio = m.astype("float32")
            elif name == "stereo":
                audio = dsp.to_stereo(audio)
            elif name == "change_tempo":
                audio = dsp.time_stretch(audio, SR, float(op.get("rate", 1.0)))
            elif name == "pitch":
                audio = dsp.pitch_shift(audio, SR, float(op.get("semitones", 0)))
            elif name == "denoise":
                t1 = os.path.join(WORK, "uploads", "dn_" + uuid.uuid4().hex[:8] + ".wav")
                t2 = t1.replace(".wav", "_out.wav")
                ch = _nch(audio)
                sf.write(t1, audio, SR, subtype="PCM_16")
                ffmpeg_util.denoise_file(t1, t2, strength=float(op.get("strength", 6)), channels=ch)
                audio = ffmpeg_util.decode(t2, SR, 2) if ch == 2 else _load_wav(t2)
                if _nch(audio) != ch:
                    audio = dsp.to_mono(audio) if ch == 1 else audio
                for x in (t1, t2):
                    try:
                        os.remove(x)
                    except Exception:
                        pass
            # ---- v0.4：Audition / Audacity 风格效果 ----
            elif name == "highpass":
                audio = dsp.highpass(audio, SR, float(op.get("freq", 80)), int(op.get("order", 2)))
            elif name == "lowpass":
                audio = dsp.lowpass(audio, SR, float(op.get("freq", 8000)), int(op.get("order", 2)))
            elif name == "bandpass":
                audio = dsp.bandpass(audio, SR, float(op.get("freq", 1000)), float(op.get("q", 1.0)), float(op.get("gain_db", 0)))
            elif name == "notch":
                audio = dsp.notch(audio, SR, float(op.get("freq", 1000)), float(op.get("q", 4.0)))
            elif name == "bass_treble":
                audio = dsp.bass_treble(audio, SR, float(op.get("bass_db", 0)), float(op.get("treble_db", 0)))
            elif name == "invert":
                audio = dsp.invert(audio)
            elif name == "rms_normalize":
                audio = dsp.rms_normalize(audio, SR, float(op.get("target_db", -16)))
            elif name == "tremolo":
                audio = dsp.tremolo(audio, SR, float(op.get("rate", 4.0)), float(op.get("depth", 0.5)))
            elif name == "echo":
                audio = dsp.echo(audio, SR, float(op.get("delay", 0.28)), float(op.get("feedback", 0.35)), float(op.get("mix", 0.3)))
            elif name == "distortion":
                audio = dsp.distortion(audio, SR, float(op.get("drive_db", 12)), float(op.get("mix", 0.5)))
            elif name == "declick":
                audio = dsp.declick(audio, SR, float(op.get("strength", 0.5)))
            elif name == "virtual_pos":
                audio = dsp.virtual_pos(audio, SR, float(op.get("x", 0)), float(op.get("y", 0)))
            elif name == "delete":
                audio = dsp.delete_range(audio, SR, float(op.get("start", 0)), op.get("end"))
            elif name == "silence":
                audio = dsp.silence_range(audio, SR, float(op.get("start", 0)), op.get("end"))
            elif name == "gain_range":
                audio = dsp.gain_range(audio, SR, float(op.get("start", 0)), op.get("end"), float(op.get("db", 0)))
            elif name == "insert_silence":
                audio = dsp.insert_silence(audio, SR, float(op.get("at", 0)), float(op.get("dur", 1.0)))
            elif name == "insert_audio":
                sid = op.get("srcId") or op.get("audioId") or op.get("src")
                if not sid:
                    raise ValueError("插入素材需要 srcId")
                s2 = _load_wav(_audio_file(sid))
                if _nch(s2) != _nch(audio):
                    s2 = dsp.to_mono(s2) if _nch(audio) == 1 else (dsp.to_stereo(s2) if _nch(audio) == 2 else np_pad_ch(s2, _nch(audio)))
                mode = "overwrite" if op.get("mode") == "overwrite" else "insert"
                audio = dsp.insert_audio(audio, SR, s2, float(op.get("at", 0)), float(op.get("src_start", 0)),
                                         op.get("src_end"), float(op.get("gain_db", 0)), mode=mode)
            elif name == "envelope":
                # v0.6：分段线性增益包络（Audacity Envelope 工具）points=[[t_sec, gain 0..2], ...]
                audio = dsp.envelope(audio, SR, op.get("points"))
            elif name == "draw_wave":
                # v0.6：手绘波形幅度（Audacity Draw 工具）points=[[t_sec, amp 0..1], ...]
                audio = dsp.draw_wave(audio, SR, op.get("points"))
            # ---- v0.7：动态 / 空间 / 调制效果（主流音频工作站常用）
            elif name == "compressor":
                audio = dsp.compressor(audio, SR, float(op.get("threshold_db", -18)), float(op.get("ratio", 4)),
                                       float(op.get("attack_ms", 8)), float(op.get("release_ms", 120)), float(op.get("makeup_db", 0)))
            elif name == "limiter":
                audio = dsp.limiter(audio, SR, float(op.get("ceiling_db", -1)), float(op.get("release_ms", 60)))
            elif name == "reverb":
                audio = dsp.reverb(audio, SR, float(op.get("room", 0.6)), float(op.get("damp", 0.4)),
                                   float(op.get("wet", 0.25)), float(op.get("predelay_ms", 20)))
            elif name == "chorus_fx":
                audio = dsp.chorus(audio, SR, float(op.get("rate", 0.8)), float(op.get("depth_ms", 4)),
                                   float(op.get("mix", 0.5)), int(op.get("voices", 2)))
            elif name == "stereo_width":
                audio = dsp.stereo_width(audio, SR, float(op.get("width", 1.5)))
            elif name == "vibrato_fx":
                audio = dsp.vibrato(audio, SR, float(op.get("rate", 5.5)), float(op.get("depth_cents", 30)), float(op.get("mix", 1.0)))
            elif name == "resample":
                # 仅允许 44100 以内的工作采样率：这里做长度规整（裁/补零）
                pass
            else:
                raise ValueError(f"未知音频操作：{name}")
            log.append(name)
        audio = dsp.soft_limit(audio, 0.99)
        new_id = _audio_id()
        dst = os.path.join(config.AUDIO_DIR, f"{new_id}.wav")
        sf.write(dst, audio, SR, subtype="PCM_16")
        if _nch(audio) > 8:
            raise ValueError("声道数超过 8")
        res = _upload_result(new_id, body.get("name") or f"{aid}_edited", len(audio) / SR, _peaks(audio), None, _nch(audio))
        res["ops"] = log
        res["srcId"] = aid
        return res
    except Exception as ex:
        traceback.print_exc()
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=400)


def np_pad_ch(a, ch):
    """把任意声道音频规整为 ch 声道（少则复制，多则折叠）。"""
    import numpy as np
    x = dsp._as2d(a)
    if x.shape[1] == ch:
        return x.astype("float32")
    if x.shape[1] == 1:
        return np.repeat(x, ch, axis=1).astype("float32")
    if x.shape[1] > ch:
        out = np.zeros((len(x), ch), dtype="float32")
        for c in range(x.shape[1]):
            out[:, c % ch] += x[:, c]
        return out
    out = np.zeros((len(x), ch), dtype="float32")
    for c in range(ch):
        out[:, c] = x[:, c % x.shape[1]]
    return out


@app.post("/api/audio/split-channels")
async def audio_split_channels(req: Request):
    """多声道素材拆分为若干单声道素材（返回新素材列表）。"""
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "bad json"}, status_code=400)
    try:
        import soundfile as sf
        src = _audio_file(body.get("audioId"))
        audio = _load_wav(src)
        x = dsp._as2d(audio)
        n = x.shape[1]
        if n < 2:
            return JSONResponse({"error": "该素材不是多声道"}, status_code=400)
        base = body.get("name") or "素材"
        items = []
        for c in range(n):
            aid = _audio_id()
            dst = os.path.join(config.AUDIO_DIR, f"{aid}.wav")
            y = x[:, c].astype("float32")
            sf.write(dst, y, 44100, subtype="PCM_16")
            items.append(_upload_result(aid, f"{base} - 声道{c + 1}", len(y) / 44100, _peaks(y), None, 1))
        return {"ok": True, "count": n, "items": items}
    except Exception as ex:
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=400)


@app.post("/api/audio/join-channels")
async def audio_join_channels(req: Request):
    """把多个素材合并为一个多声道素材（每个素材取单声道/首声道或左声道，上限 8）。"""
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "bad json"}, status_code=400)
    try:
        import numpy as np
        import soundfile as sf
        ids = body.get("audioIds") or []
        if not ids:
            return JSONResponse({"error": "缺少 audioIds"}, status_code=400)
        chans = []
        for aid in ids[:8]:
            a = _load_wav(_audio_file(aid))
            x = dsp._as2d(a)
            chans.append(x.mean(axis=1) if x.shape[1] > 1 and body.get("downmix", True) else x[:, 0])
        n = max(len(c) for c in chans)
        out = np.zeros((n, len(chans)), dtype="float32")
        for i, c in enumerate(chans):
            out[: len(c), i] = c
        aid = _audio_id()
        dst = os.path.join(config.AUDIO_DIR, f"{aid}.wav")
        sf.write(dst, out, 44100, subtype="PCM_16")
        return _upload_result(aid, body.get("name") or "多声道合并", n / 44100, _peaks(out), None, len(chans))
    except Exception as ex:
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=400)


@app.post("/api/audio/generate")
async def audio_generate(req: Request):
    """v0.6：Audacity「生成」菜单——静音 / 音调 / Chirp / 噪声 / DTMF / 节拍 / 拨弦（返回新素材）。"""
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "bad json"}, status_code=400)
    try:
        import soundfile as sf
        typ = str(body.get("type") or "").lower()
        SR = 44100
        ch = max(1, min(8, int(body.get("channels", 1) or 1)))
        dur = max(0.05, min(120.0, float(body.get("duration", 3.0) or 3.0)))
        name = str(body.get("name") or "").strip()
        if typ == "silence":
            audio = dsp.gen_silence(SR, dur, ch)
            name = name or "静音"
        elif typ == "tone":
            fq = float(body.get("freq", 440))
            audio = dsp.gen_tone(SR, dur, fq, body.get("wave", "sine"), float(body.get("amp", 0.8)), ch)
            name = name or f"音调 {int(round(fq))} Hz"
        elif typ == "chirp":
            f0 = float(body.get("f0", 220)); f1 = float(body.get("f1", 1760))
            audio = dsp.gen_chirp(SR, dur, f0, f1, body.get("wave", "sine"), float(body.get("amp", 0.8)), ch)
            name = name or f"Chirp {int(round(f0))}→{int(round(f1))} Hz"
        elif typ == "noise":
            kind = str(body.get("kind", "white")).lower()
            audio = dsp.gen_noise(SR, dur, kind, float(body.get("amp", 0.5)), ch, body.get("seed"))
            name = name or {"white": "白噪声", "pink": "粉红噪声", "brown": "布朗噪声"}.get(kind, kind) + " 噪声"
        elif typ == "dtmf":
            audio = dsp.gen_dtmf(SR, body.get("digits", "1234567890"), float(body.get("digit_ms", 120)),
                                 float(body.get("gap_ms", 60)), float(body.get("amp", 0.7)))
            name = name or "DTMF 双音"
        elif typ == "rhythm":
            bpm = float(body.get("bpm", 120))
            audio = dsp.gen_rhythm(SR, bpm, int(body.get("bars", 2)), int(body.get("beatsPerBar", 4)), float(body.get("amp", 0.8)), ch)
            name = name or f"节拍 {int(round(bpm))} BPM"
        elif typ == "pluck":
            fq = float(body.get("freq", 220))
            audio = dsp.gen_pluck(SR, dur, fq, float(body.get("amp", 0.8)), ch)
            name = name or f"拨弦 {int(round(fq))} Hz"
        else:
            raise ValueError(f"未知生成类型：{typ}")
        audio = dsp.soft_limit(audio, 0.99)
        aid = _audio_id()
        dst = os.path.join(config.AUDIO_DIR, f"{aid}.wav")
        sf.write(dst, audio, SR, subtype="PCM_16")
        res = _upload_result(aid, name, len(audio) / SR, _peaks(audio), None, _nch(audio))
        res["ops"] = [f"generate:{typ}"]
        return res
    except Exception as ex:
        traceback.print_exc()
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=400)


@app.post("/api/audio/synth-vocal")
async def audio_synth_vocal(req: Request):
    """v0.10：把一条人声轨的 AI 合成结果（导唱 → 换声）变成「音频工具」里的素材；
    可选 applyFx=True 在合成时直接应用轨道效果链（效果器直接作用于 AI 合成人声）。"""
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "请求体不是合法 JSON"}, status_code=400)
    tr = body.get("track")
    if not isinstance(tr, dict):
        return JSONResponse({"error": "缺少人声轨数据（track）"}, status_code=400)
    if tr.get("kind") not in (None, "", "vocal"):
        return JSONResponse({"error": "只能对人声轨（kind=vocal）使用 AI 合成人声"}, status_code=400)
    if not isinstance(tr.get("notes"), list) or not tr.get("notes"):
        return JSONResponse({"error": "该人声轨还没有音符：请先在钢琴卷帘里写音符，再合成人声"}, status_code=400)
    try:
        t = render._sanitize_track(tr, 0)
    except Exception as ex:
        return JSONResponse({"error": f"人声轨数据无效：{ex}"}, status_code=400)
    if not t or not t.get("notes"):
        return JSONResponse({"error": "人声轨里没有有效音符（检查音高 / 起止时间）"}, status_code=400)
    try:
        bpm = min(220.0, max(40.0, float(body.get("bpm") or 84.0)))
    except Exception:
        bpm = 84.0
    try:
        gtr = max(-24, min(24, int(round(float(body.get("transpose") or 0)))))
    except Exception:
        gtr = 0
    opts = {"applyFx": body.get("applyFx") is not False, "name": str(body.get("name") or "")[:60].strip()}
    job_id = new_job("synthvocal", track=t, bpm=bpm, gtr=gtr, options=opts)
    return {"job_id": job_id, "notes": len(t["notes"]), "applyFx": opts["applyFx"],
            "effects": _fx_chain_names(t.get("effects")) if opts["applyFx"] else []}


@app.post("/api/audio/effect-chain")
async def audio_effect_chain(req: Request):
    """v0.10：对任意音频素材（含 AI 合成人声素材）直接应用插件效果器链（内置 8 个 + 扩展效果器），生成新素材。"""
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "请求体不是合法 JSON"}, status_code=400)
    import numpy as np
    try:
        src = _audio_file(body.get("audioId"))
    except FileNotFoundError:
        return JSONResponse({"error": "音频素材不存在"}, status_code=404)
    except Exception as ex:
        return JSONResponse({"error": str(ex)}, status_code=400)
    raw = body.get("chain")
    if not isinstance(raw, list) or not raw:
        return JSONResponse({"error": "效果链为空：请先添加至少一个效果器再应用"}, status_code=400)
    chain = []
    for e in raw[:24]:
        if not isinstance(e, dict):
            continue
        pid = e.get("plugin") or e.get("id")
        if not isinstance(pid, str) or not pid:
            continue
        params = {}
        if isinstance(e.get("params"), dict):
            for k, v in e["params"].items():
                try:
                    fv = float(v)
                except Exception:
                    continue
                if np.isfinite(fv):
                    params[str(k)] = fv
        chain.append({"plugin": pid, "enabled": e.get("enabled") is not False, "params": params})
    names = _fx_chain_names(chain)
    if not names:
        return JSONResponse({"error": "效果链里没有可用的效果器插件（请先添加内置效果器或扩展效果器插件，并确保未旁通）"}, status_code=400)
    try:
        sr = 44100
        audio = _load_wav(src)
        ctx = {"workdir": os.path.join(WORK, "fxchain"), "audioId": str(body.get("audioId") or "")}
        # v0.11：1–8 声道均可应用效果链（多声道按声道对依次处理并保留声道数），不再拒绝多声道素材
        out = apply_chain_any(audio, sr, chain, ctx)
        name = str(body.get("name") or "").strip()[:60] or "效果链处理"
        res = _save_asset(out, name, ops=names, sr=sr, extra={"srcId": str(body.get("audioId") or ""), "effects": names, "chainLen": len(chain)})
        return res
    except Exception as ex:
        traceback.print_exc()
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=400)


@app.post("/api/chorus/voices")
async def chorus_voices(req: Request):
    """按参数生成合唱声部列表（与渲染端同算法，确定性随机）。"""
    from server import ensemble
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "bad json"}, status_code=400)
    try:
        raw = body.get("chorus") if isinstance(body.get("chorus"), dict) else body
        if not raw.get("voices"):
            c = ensemble.norm_chorus(dict(raw, count=max(2, int(raw.get("count", 2)))))
            return {"voices": c["voices"], "count": c["count"], "seed": c["seed"]}
        c = ensemble.norm_chorus(raw)
        return {"voices": c["voices"], "count": c["count"], "seed": c["seed"]}
    except Exception as ex:
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=400)


@app.post("/api/audio/analyze")
async def audio_analyze(req: Request):
    try:
        body = await req.json()
        src = _audio_file(body.get("audioId"))
        audio = _load_wav(src)
    except Exception as ex:
        return JSONResponse({"error": str(ex)}, status_code=400)
    import numpy as np
    m = dsp.to_mono(audio)
    sr = 44100
    dur = len(m) / sr
    res = {"duration": round(dur, 3), "peak_db": round(dsp.peak_db(audio), 2), "rms_db": round(dsp.rms_db(audio), 2),
           "size": os.path.getsize(src), "balance_db": 0.0, "channels": _nch(audio)}
    try:
        l = float(np.sqrt(np.mean(audio[:, 0].astype(np.float64) ** 2) + 1e-12))
        r = float(np.sqrt(np.mean(audio[:, 1].astype(np.float64) ** 2) + 1e-12))
        res["balance_db"] = round(20 * np.log10(max(l, 1e-9) / max(r, 1e-9)), 2)
    except Exception:
        pass
    res["bpm"] = dsp.estimate_bpm(audio, sr) or None
    # 静音区间（-45dB 以下持续 ≥0.25s）
    try:
        win = int(0.05 * sr)
        k = len(m) // win
        if k > 2:
            env = np.sqrt(np.mean(m[: k * win].reshape(k, win).astype(np.float64) ** 2, axis=1))
            db = 20 * np.log10(np.maximum(env, 1e-9))
            sil = []
            start = None
            for i, v in enumerate(db):
                if v < -45:
                    if start is None:
                        start = i
                else:
                    if start is not None:
                        if (i - start) * 0.05 >= 0.25:
                            sil.append([round(start * 0.05, 2), round(i * 0.05, 2)])
                        start = None
            if start is not None and (k - start) * 0.05 >= 0.25:
                sil.append([round(start * 0.05, 2), round(k * 0.05, 2)])
            res["silences"] = sil[:50]
    except Exception:
        res["silences"] = []
    # 调性估计（chroma）
    try:
        import librosa
        names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
        maj = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
        mino = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])
        if dur >= 1.0:
            ch = librosa.feature.chroma_cqt(y=m.astype(np.float32), sr=sr).mean(axis=1)
            best = (-2, 0, "major")
            for t in range(12):
                c = np.roll(ch, -t)
                for mode, prof in (("major", maj), ("minor", mino)):
                    s = float(np.corrcoef(c, prof)[0, 1])
                    if s > best[0]:
                        best = (s, t, mode)
            res["key"] = f"{names[best[1]]} {'大调' if best[2] == 'major' else '小调'}"
            res["key_conf"] = round(best[0], 2)
    except Exception:
        pass
    return res


# ------------------------------------------------------------------ API: FFmpeg 音频工坊 / 硬件设备（v0.9）
@app.get("/api/ffmpeg/ops")
def ffmpeg_ops_catalog():
    try:
        return ffmpeg_ops.catalog()
    except Exception as ex:
        traceback.print_exc()
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=500)


@app.post("/api/audio/ffmpeg-process")
async def audio_ffmpeg_process(req: Request):
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "bad json"}, status_code=400)
    aid = body.get("audioId")
    ops = body.get("ops") or []
    try:
        import numpy as np
        import soundfile as sf
        if not isinstance(ops, list) or not ops:
            raise ValueError("至少选择一个 FFmpeg 处理操作")
        src = _audio_file(aid)
        audio = _load_wav(src)
        sr = 44100
        y, infos = ffmpeg_ops.run_filters(audio, sr, ops)
        y = np.asarray(y, dtype=np.float32)
        if y.ndim == 2 and y.shape[1] == 1:
            y = y[:, 0]
        if _nch(y) > 8:
            raise ValueError("声道数超过 8")
        y = np.clip(y, -1.0, 1.0)
        new_id = _audio_id()
        dst = os.path.join(config.AUDIO_DIR, f"{new_id}.wav")
        sf.write(dst, y, sr, subtype="PCM_16")
        res = _upload_result(new_id, body.get("name") or f"{aid}_ff", len(y) / sr, _peaks(y), None, _nch(y))
        res["ops"] = [i["op"] for i in infos]
        res["ffmpeg"] = infos
        res["srcId"] = aid
        return res
    except Exception as ex:
        traceback.print_exc()
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=400)


@app.post("/api/audio/ffmpeg-analyze")
async def audio_ffmpeg_analyze(req: Request):
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "bad json"}, status_code=400)
    aid = body.get("audioId")
    ops = body.get("ops") or []
    try:
        if not isinstance(ops, list) or not ops:
            raise ValueError("至少选择一个 FFmpeg 分析项")
        src = _audio_file(aid)
        results = ffmpeg_ops.analyze_asset(src, ops)
        return {"ok": True, "audioId": aid, "results": results}
    except ValueError as ex:
        return JSONResponse({"error": str(ex)}, status_code=400)
    except Exception as ex:
        traceback.print_exc()
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=400)


@app.post("/api/audio/ffmpeg-export")
async def audio_ffmpeg_export(req: Request):
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "bad json"}, status_code=400)
    try:
        src = _audio_file(body.get("audioId"))
        res = ffmpeg_ops.convert_asset(
            src, fmt=body.get("format") or "mp3", quality=body.get("quality") or "standard",
            sr=body.get("sr") or 0, channels=body.get("channels") or 0, loudnorm=bool(body.get("loudnorm")),
        )
        res["audioId"] = body.get("audioId")
        return res
    except ValueError as ex:
        return JSONResponse({"error": str(ex)}, status_code=400)
    except Exception as ex:
        traceback.print_exc()
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=400)


@app.get("/api/audio/ffmpeg-export/{name}")
def audio_ffmpeg_export_file(name: str):
    safe = os.path.basename(name or "")
    ext_mimes = ffmpeg_ops.export_ext_mimes()
    exts = sorted(ext_mimes.keys(), key=len, reverse=True)
    if safe != name or not re.fullmatch(r"ff_[A-Za-z0-9_.-]+\.(" + "|".join(re.escape(e) for e in exts) + r")", safe):
        return JSONResponse({"error": "文件名非法"}, status_code=400)
    p = os.path.join(config.WORK, "exports", safe)
    if not os.path.isfile(p):
        return JSONResponse({"error": "导出文件不存在"}, status_code=404)
    ext = safe.rsplit(".", 1)[-1].lower()
    mt = ext_mimes.get(ext) or mimetypes.guess_type(safe)[0] or "application/octet-stream"
    return FileResponse(p, media_type=mt, filename=safe)


@app.get("/api/hardware")
def hardware_info():
    try:
        return hardware.detect()
    except Exception as ex:
        traceback.print_exc()
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=500)


@app.post("/api/hardware/refresh")
def hardware_refresh():
    try:
        return hardware.detect(refresh=True)
    except Exception as ex:
        traceback.print_exc()
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=500)


@app.post("/api/engine/device")
async def engine_set_device(req: Request):
    """切换换声推理设备（auto / cuda:0 / cpu …）；不可用设备返回 400 并说明原因。"""
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "bad json"}, status_code=400)
    dev = body.get("device", "auto")
    try:
        st = engine.apply_preference(dev, warm=bool(body.get("warm", False)))
        return {"ok": True, "device": dev, "engine": st, "hardware": hardware.detect()}
    except ValueError as ex:
        return JSONResponse({"error": str(ex)}, status_code=400)
    except Exception as ex:
        traceback.print_exc()
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=400)


# ------------------------------------------------------------------ API: project (.psproj 工程压缩包)
def _parse_project_body(body):
    """清理前端传来的工程文档：只保留基本类型，projectId 规整为 8~16 位十六进制。"""
    doc = (body or {}).get("project")
    if not isinstance(doc, dict) or not isinstance(doc.get("tracks"), list):
        raise ValueError("请求里没有有效的工程文档")
    pid = str(doc.get("projectId") or "").strip()
    if not re.fullmatch(r"[a-f0-9]{6,16}", pid):
        doc.pop("projectId", None)
    cover = (body or {}).get("cover")
    return doc, (cover if isinstance(cover, str) else None)


@app.post("/api/project/autosave")
async def project_autosave(req: Request):
    """工作期间自动保存工程压缩包（原子落盘 + 保留上一版 .bak）。"""
    try:
        body = await req.json()
        doc, cover = _parse_project_body(body)
        res = projects.autosave(doc, cover=cover)
        return res
    except ValueError as ex:
        return JSONResponse({"error": str(ex)}, status_code=400)
    except Exception as ex:
        traceback.print_exc()
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=500)


@app.get("/api/project/autosave")
def project_autosave_read():
    try:
        return projects.read_autosave()
    except Exception as ex:
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=500)


@app.delete("/api/project/autosave")
def project_autosave_clear():
    try:
        return projects.clear_autosave()
    except Exception as ex:
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=500)


@app.post("/api/project/pack")
async def project_pack(req: Request):
    """另存为命名工程压缩包（work/projects/<标题>_<id>.psproj），返回下载地址。"""
    try:
        body = await req.json()
        doc, cover = _parse_project_body(body)
        return projects.pack_named(doc, cover=cover)
    except ValueError as ex:
        return JSONResponse({"error": str(ex)}, status_code=400)
    except Exception as ex:
        traceback.print_exc()
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=500)


@app.post("/api/project/export-to")
async def project_export_to(req: Request):
    """桌面端原生“另存为”：把工程压缩包直接写到用户选定的本机路径。"""
    try:
        body = await req.json()
        doc, cover = _parse_project_body(body)
        return projects.export_to(doc, cover=cover, dest=body.get("path"))
    except ValueError as ex:
        return JSONResponse({"error": str(ex)}, status_code=400)
    except Exception as ex:
        traceback.print_exc()
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=500)


@app.post("/api/project/save-copy")
async def project_save_copy(req: Request):
    """把 work/projects/ 下已打包的工程压缩包另存到用户选定路径。"""
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "bad json"}, status_code=400)
    try:
        p = projects.named_path(body.get("name"))
        return _save_copy(p, body.get("path"), ".psproj")
    except FileNotFoundError as ex:
        return JSONResponse({"error": str(ex)}, status_code=404)
    except ValueError as ex:
        return JSONResponse({"error": str(ex)}, status_code=400)
    except Exception as ex:
        traceback.print_exc()
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=500)


@app.get("/api/project/files/{name}")
def project_file(name: str):
    try:
        p = projects.named_path(name)
    except ValueError as ex:
        return JSONResponse({"error": str(ex)}, status_code=400)
    except FileNotFoundError as ex:
        return JSONResponse({"error": str(ex)}, status_code=404)
    return FileResponse(p, media_type="application/zip", filename=name)


@app.post("/api/project/import")
async def project_import(file: UploadFile = File(...)):
    """导入 .psproj 工程压缩包（或旧版 .psproj.json 文本），还原包内音频素材。"""
    try:
        data = await file.read(projects.MAX_ZIP + 1)
        if len(data) > projects.MAX_ZIP:
            return JSONResponse({"error": "工程文件过大（上限 600 MB）"}, status_code=400)
        return projects.import_bytes(data, file.filename or "")
    except ValueError as ex:
        return JSONResponse({"error": str(ex)}, status_code=400)
    except Exception as ex:
        traceback.print_exc()
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=500)


@app.post("/api/project/import-path")
async def project_import_path(req: Request):
    """打开本机磁盘上的工程文件（桌面端文件关联 / 单实例转发 / 命令行参数）。"""
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "bad json"}, status_code=400)
    p = str(body.get("path") or "").strip().strip('"')
    low = p.lower()
    if not p or not (low.endswith(".psproj") or low.endswith(".psproj.json") or low.endswith(".json")):
        return JSONResponse({"error": "只支持打开 .psproj 工程压缩包（或旧版 .psproj.json）"}, status_code=400)
    if not os.path.isfile(p):
        return JSONResponse({"error": "找不到工程文件：" + p}, status_code=404)
    try:
        if os.path.getsize(p) > projects.MAX_ZIP:
            return JSONResponse({"error": "工程文件过大（上限 600 MB）"}, status_code=400)
        with open(p, "rb") as f:
            data = f.read()
        return projects.import_bytes(data, os.path.basename(p))
    except ValueError as ex:
        return JSONResponse({"error": str(ex)}, status_code=400)
    except Exception as ex:
        traceback.print_exc()
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=500)


# ------------------------------------------------------------------ API: 最近工程文件管理（右键菜单：查 / 改 / 删）
@app.post("/api/project-file/info")
async def project_file_info(req: Request):
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "bad json"}, status_code=400)
    return filemgr.info(body.get("path"))


@app.post("/api/project-file/rename")
async def project_file_rename(req: Request):
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "bad json"}, status_code=400)
    res = filemgr.rename(body.get("path"), body.get("name"))
    audit_log.log("project", "重命名工程文件", {"name": str(body.get("name") or ""), "ok": bool(res.get("ok"))})
    return res


@app.post("/api/project-file/delete")
async def project_file_delete(req: Request):
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "bad json"}, status_code=400)
    res = filemgr.delete(body.get("path"))
    audit_log.log("project", "删除工程文件（移入回收站）", {"path": str(body.get("path") or ""), "ok": bool(res.get("ok"))})
    return res


# ------------------------------------------------------------------ API: training
@app.get("/api/train/info")
def train_info():
    return trainer.info()


@app.post("/api/train/start")
async def train_start(req: Request):
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "bad json"}, status_code=400)
    try:
        jid = trainer.start(body)
        return {"job_id": jid}
    except ValueError as ex:
        return JSONResponse({"error": str(ex)}, status_code=400)
    except RuntimeError as ex:
        return JSONResponse({"error": str(ex)}, status_code=409)
    except Exception as ex:
        traceback.print_exc()
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=500)


@app.get("/api/train/jobs/{job_id}")
def train_job(job_id: str):
    j = trainer.status(job_id)
    if not j:
        return JSONResponse({"error": "训练任务不存在"}, status_code=404)
    return j


@app.post("/api/train/jobs/{job_id}/cancel")
def train_cancel(job_id: str):
    ok = trainer.cancel(job_id)
    return {"ok": ok}


@app.get("/api/train/exps")
def train_exps():
    return {"exps": trainer.list_exps()}


@app.post("/api/train/export")
async def train_export(req: Request):
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "bad json"}, status_code=400)
    try:
        out = trainer.export_exp(body.get("exp"), name=body.get("name"), description=body.get("description") or "",
                                 speaker=body.get("speaker") or None)
        mid = out["model"]["id"]
        plnp_path = out.get("plnp")
        out["plnpUrl"] = f"/api/models/{mid}/plnp"
        out["filename"] = out.pop("filename", "")
        out.pop("plnp", None)
        # 桌面端：训练导出时用户已通过原生“另存为”选好位置，直接复制到那里
        dest = str(body.get("destPath") or "").strip()
        if dest and plnp_path and os.path.isfile(plnp_path):
            saved = _save_copy(plnp_path, dest, ".PLNP")
            out["savedTo"] = saved["path"]
            out["size"] = saved["size"]
        return out
    except FileNotFoundError as ex:
        return JSONResponse({"error": str(ex)}, status_code=404)
    except ValueError as ex:
        return JSONResponse({"error": str(ex)}, status_code=400)
    except Exception as ex:
        traceback.print_exc()
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=500)


# ------------------------------------------------------------------ static
app.mount("/app", StaticFiles(directory=APP_DIR), name="app")


# ------------------------------------------------------------------ API: AI Agent（v0.7）
@app.get("/api/agent/config")
def agent_get_config():
    return {"ok": True, "config": ai_agent.public_config(), "presets": [
        {"id": "openai", "label": "OpenAI", "baseUrl": "https://api.openai.com/v1", "model": "gpt-4o-mini"},
        {"id": "openai-41", "label": "OpenAI GPT-4.1", "baseUrl": "https://api.openai.com/v1", "model": "gpt-4.1-mini"},
        {"id": "deepseek", "label": "DeepSeek（OpenAI 兼容）", "baseUrl": "https://api.deepseek.com/v1", "model": "deepseek-chat"},
        {"id": "custom", "label": "自定义 OpenAI 兼容接口", "baseUrl": "", "model": ""},
    ]}


@app.post("/api/agent/config")
async def agent_set_config(req: Request):
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "bad json"}, status_code=400)
    if not isinstance(body, dict):
        return JSONResponse({"error": "bad body"}, status_code=400)
    try:
        cfg = ai_agent.save_config(body)
    except Exception as ex:
        return JSONResponse({"error": f"保存 AI 配置失败：{ex}"}, status_code=400)
    return {"ok": True, "config": ai_agent.public_config(cfg)}


@app.post("/api/agent/test")
async def agent_test(req: Request):
    try:
        body = await req.json() if (await req.body()) else {}
    except Exception:
        body = {}
    try:
        res = ai_agent.test_connection(body if isinstance(body, dict) else {})
        return res
    except ai_agent.AgentError as ex:
        return JSONResponse({"error": str(ex)}, status_code=ex.status)
    except Exception as ex:
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=500)


@app.post("/api/agent/chat")
async def agent_chat(req: Request):
    try:
        body = await req.json()
    except Exception:
        return JSONResponse({"error": "bad json"}, status_code=400)
    if not isinstance(body, dict):
        return JSONResponse({"error": "bad body"}, status_code=400)
    try:
        return ai_agent.chat(body)
    except ai_agent.AgentError as ex:
        return JSONResponse({"error": str(ex)}, status_code=ex.status)
    except Exception as ex:
        traceback.print_exc()
        return JSONResponse({"error": f"{type(ex).__name__}: {ex}"}, status_code=500)


@app.get("/")
def index():
    return FileResponse(os.path.join(APP_DIR, "index.html"), headers={"Cache-Control": "no-store"})


@app.get("/favicon.ico")
def favicon():
    p = os.path.join(APP_DIR, "icons", "favicon.ico")
    if os.path.exists(p):
        return FileResponse(p)
    return JSONResponse({"error": "no favicon"}, status_code=404)


if __name__ == "__main__":
    import argparse
    import uvicorn

    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=int(os.environ.get("PILLOWSINGER_PORT", "7865")))
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--open", action="store_true", help="服务就绪后自动打开默认浏览器")
    ap.add_argument("--no-open", action="store_true", help="即使传了 --open 也不打开浏览器")
    ap.add_argument("--no-warmup", action="store_true", help="不预热换声模型（更快启动）")
    a = ap.parse_args()
    if a.no_warmup:
        os.environ["PILLOWSINGER_NO_WARMUP"] = "1"
    url = f"http://{'127.0.0.1' if a.host in ('0.0.0.0', '::') else a.host}:{a.port}/"
    print(f"[PillowSinger] v{VERSION} 本地服务：{url}  （首次启动预热模型约 5~15 秒；按 Ctrl+C 停止）", flush=True)
    if a.open and not a.no_open:
        import webbrowser

        def _open():
            import urllib.request
            opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
            t0 = time.time()
            while time.time() - t0 < 90:
                try:
                    with opener.open(url + "api/health", timeout=1.5) as r:
                        if r.status == 200:
                            break
                except Exception:
                    time.sleep(0.4)
            try:
                webbrowser.open(url)
            except Exception:
                pass
        threading.Thread(target=_open, daemon=True, name="open-browser").start()
    uvicorn.run(app, host=a.host, port=a.port, log_level="info")
