"""So-VITS-SVC 4.1 · MoE 强化版 —— Gradio WebUI（重构版）

设计目标
--------
1. 单页完成「选模型 → 调参 → 转换 → 试听/取文件」的闭环，不再需要记住参数含义。
2. 显存/训练状态实时可见：训练与推理抢同一张卡时提前给出提示，避免 OOM 白等。
3. 所有路径按项目根目录解析，双击启动脚本即可用，换盘符也不用改代码。
4. 出错只弹人类能看懂的信息，完整堆栈写进 logs/webui_error.log。
"""

from __future__ import annotations

import glob
import importlib.util
import json
import os
import re
import subprocess
import sys
import threading
import time
import traceback
from pathlib import Path

import gradio as gr
import numpy as np
import soundfile as sf
import torch

APP_NAME = "So-VITS-SVC 4.1 · MoE"
ROOT = Path(__file__).resolve().parent
MODEL_SEARCH_DIRS = ("logs/44k", "trained", "checkpoints", "models")
RESULTS_DIR = ROOT / "results"
RAW_DIR = ROOT / "raw"
ERROR_LOG = ROOT / "logs" / "webui_error.log"

DEVICE_LABELS = ["自动", "CPU"]
for _i in range(torch.cuda.device_count()):
    DEVICE_LABELS.insert(-1, f"GPU {_i}: {torch.cuda.get_device_properties(_i).name}")

OUTPUT_FORMATS = ["wav"] + [f for f in ("flac", "mp3") if f.upper() in sf.available_formats()]

# 参数预设：只调整影响最大的几个，其余保持默认
PRESETS = {
    "均衡（推荐）": dict(tran=0, cluster=0.5, noise=0.4, k_step=100, f0="rmvpe"),
    "音色优先": dict(tran=0, cluster=0.75, noise=0.4, k_step=100, f0="rmvpe"),
    "咬字优先": dict(tran=0, cluster=0.2, noise=0.35, k_step=100, f0="rmvpe"),
    "清唱干转": dict(tran=0, cluster=0.0, noise=0.4, k_step=100, f0="rmvpe"),
}

_MODEL = None            # inference.infer_tool.Svc 实例
_MODEL_META: dict = {}   # 展示用的模型元信息
_LOAD_LOCK = threading.Lock()
_JOB_LOCK = threading.Lock()   # 同一时间只允许一个转换任务跑（单卡）


# ---------------------------------------------------------------- 基础设施
def _log_error(exc: Exception) -> None:
    try:
        ERROR_LOG.parent.mkdir(parents=True, exist_ok=True)
        with open(ERROR_LOG, "a", encoding="utf-8") as f:
            f.write(f"\n===== {time.strftime('%Y-%m-%d %H:%M:%S')} =====\n")
            f.write("".join(traceback.format_exception(type(exc), exc, exc.__traceback__)))
    except Exception:
        pass


def _gb(n: float) -> str:
    return f"{n / 1024 ** 3:.2f} GB"


def gpu_state() -> dict | None:
    if not torch.cuda.is_available():
        return None
    free, total = torch.cuda.mem_get_info()
    return {
        "name": torch.cuda.get_device_properties(0).name,
        "free": free,
        "total": total,
        "used": total - free,
    }


def training_active() -> bool:
    """训练进程每 200 步写一次 train.log，3 分钟内有更新就认为在训练。"""
    log = ROOT / "logs" / "44k" / "train.log"
    try:
        return log.exists() and (time.time() - log.stat().st_mtime) < 180
    except OSError:
        return False


def _step_of(pth: Path) -> int:
    m = re.search(r"_(\d+)\.pth$", pth.name)
    return int(m.group(1)) if m else -1


def scan_local_models() -> list[str]:
    found = []
    for base in MODEL_SEARCH_DIRS:
        base_dir = ROOT / base
        if not base_dir.exists():
            continue
        for cfg in base_dir.rglob("*.json"):
            folder = cfg.parent
            pths = list(folder.glob("*.pth"))
            json_files = list(folder.glob("*.json"))
            if pths and len(json_files) == 1:
                rel = folder.relative_to(ROOT).as_posix()
                if rel not in found:
                    found.append(rel)
    found.sort(key=lambda p: (ROOT / p).stat().st_mtime if (ROOT / p).exists() else 0, reverse=True)
    return found


def pick_ckpt(folder: Path) -> tuple[Path, Path]:
    """同目录下挑最新的（步数最大的）G_*.pth 与唯一的 config.json。"""
    pths = sorted(folder.glob("*.pth"), key=_step_of)
    if not pths:
        raise FileNotFoundError(f"{folder} 下没有 .pth 权重")
    cfg = sorted(folder.glob("*.json"))[0]
    return pths[-1], cfg


def recent_results(limit: int = 40) -> list[str]:
    if not RESULTS_DIR.exists():
        return []
    files = [p for p in RESULTS_DIR.iterdir() if p.suffix.lower() in {".wav", ".flac", ".mp3"}]
    files.sort(key=lambda p: p.stat().st_mtime, reverse=True)
    return [p.as_posix() for p in files[:limit]]


def _safe_stem(name: str, n: int = 28) -> str:
    stem = re.sub(r"[^\w\-\u4e00-\u9fff]+", "_", Path(name).stem).strip("_")
    return (stem or "audio")[:n]


# ---------------------------------------------------------------- 页面：状态卡
def status_html() -> str:
    g = gpu_state()
    if g:
        pct = g["used"] / g["total"] * 100
        bar_color = "#22c55e" if pct < 60 else ("#f59e0b" if pct < 88 else "#ef4444")
        gpu_line = (
            f'<div class="stat"><span class="k">GPU</span><span class="v">{g["name"]}</span></div>'
            f'<div class="vram"><div class="vram-bar" style="width:{pct:.1f}%;background:{bar_color}"></div></div>'
            f'<div class="stat"><span class="k">显存</span><span class="v">'
            f'{_gb(g["used"])} / {_gb(g["total"])}　剩余 <b>{_gb(g["free"])}</b></span></div>'
        )
    else:
        gpu_line = '<div class="stat"><span class="k">GPU</span><span class="v">未检测到 CUDA 设备，将使用 CPU</span></div>'

    train_badge = (
        '<span class="pill warn">训练进行中 · 会与本页面抢显存</span>'
        if training_active()
        else '<span class="pill ok">训练进程空闲</span>'
    )
    model_badge = (
        f'<span class="pill ok">已加载 · {_MODEL_META.get("name", "")}</span>'
        if _MODEL is not None
        else '<span class="pill idle">未加载模型</span>'
    )
    return f"""
    <div class="panel">
      <div class="stat"><span class="k">运行时</span><span class="v">Python {sys.version.split()[0]} · torch {torch.__version__}</span></div>
      {gpu_line}
      <div class="stat"><span class="k">状态</span><span class="v">{train_badge} {model_badge}</span></div>
    </div>
    """


# ---------------------------------------------------------------- 模型加载/卸载
def _resolve_device(label: str) -> torch.device:
    if label == "自动":
        return torch.device("cuda" if torch.cuda.is_available() else "cpu")
    if label == "CPU":
        return torch.device("cpu")
    idx = label.split(":")[0].replace("GPU", "").strip()
    return torch.device(f"cuda:{int(idx)}")


def load_model(model_dir, up_pth, up_json, cluster_file, diff_file, diff_cfg,
               device_label, enhance, allow_low_vram, progress=gr.Progress()):
    global _MODEL, _MODEL_META
    try:
        with _LOAD_LOCK:
            if _MODEL is not None:
                unload_model()

            if model_dir:
                folder = ROOT / model_dir
                pth_path, cfg_path = pick_ckpt(folder)
            elif up_pth and up_json:
                pth_path, cfg_path = Path(up_pth), Path(up_json)
            else:
                raise gr.Error("请选择一个本地模型，或同时上传 .pth 与 config.json")

            dev = _resolve_device(device_label)
            g = gpu_state()
            if dev.type == "cuda" and g and g["free"] < 4 * 1024 ** 3 and not allow_low_vram:
                raise gr.Error(
                    f"显存只剩 {_gb(g['free'])}，加载模型几乎必定 OOM。\n"
                    "可以：① 等训练结束；② 设备选 CPU（慢但稳）；③ 勾选下方“显存不足也强行加载”。"
                )

            cluster_path = str(cluster_file) if cluster_file else ""
            feature_retrieval = cluster_path.lower().endswith(".pkl")
            has_diff = bool(diff_file)

            progress(0.15, desc=f"加载 {pth_path.name} → {dev}")
            from inference.infer_tool import Svc  # 延迟导入，界面秒开

            svc = Svc(
                str(pth_path), str(cfg_path),
                device=str(dev),
                cluster_model_path=cluster_path,
                nsf_hifigan_enhance=bool(enhance),
                diffusion_model_path=str(diff_file) if has_diff else "",
                diffusion_config_path=str(diff_cfg) if diff_cfg else "",
                shallow_diffusion=has_diff,
                only_diffusion=False,
                spk_mix_enable=False,
                feature_retrieval=feature_retrieval,
            )
            _MODEL = svc

            spks = list(svc.spk2id.keys())
            n_params = sum(p.numel() for p in svc.net_g_ms.parameters())
            _MODEL_META = {
                "name": folder.name if model_dir else pth_path.name,
                "pth": pth_path.as_posix(),
                "config": cfg_path.as_posix(),
                "device": str(dev),
                "params": n_params,
                "sample_rate": svc.target_sample,
                "hop": svc.hop_size,
                "speakers": spks,
                "cluster": ("特征检索 " if feature_retrieval else "聚类 ") + Path(cluster_path).name if cluster_path else "未加载",
                "diffusion": Path(str(diff_file)).name if has_diff else "未加载",
            }

            notes = [f"✅ 模型已加载到 `{dev}`（{_gb(g['free'])} 可用显存）" if dev.type == "cuda" else f"✅ 模型已加载到 `{dev}`"]
            notes.append(f"- 权重：`{pth_path.as_posix()}`")
            notes.append(f"- 配置：`{cfg_path.as_posix()}`")
            notes.append(f"- 参数量：**{n_params / 1e6:.2f} M**　采样率：{svc.target_sample}　帧移：{svc.hop_size}")
            notes.append(f"- 音色：{' / '.join(spks)}")
            notes.append(f"- 聚类/检索：{_MODEL_META['cluster']}　扩散：{_MODEL_META['diffusion']}")
            if training_active():
                notes.append("\n> ⚠️ 检测到训练正在进行，推理可能因显存不足失败；可先在「系统」页看显存占用。")

            return (
                gr.update(choices=spks, value=spks[0]),
                "\n".join(notes),
                model_info_md(),
                status_html(),
            )
    except gr.Error:
        raise
    except Exception as e:
        _log_error(e)
        raise gr.Error(f"加载失败：{e}")


def unload_model():
    global _MODEL, _MODEL_META
    with _LOAD_LOCK:
        if _MODEL is None:
            return gr.update(choices=[], value=None), "当前没有已加载的模型。", "_尚未加载模型。_", status_html()
        try:
            _MODEL.unload_model()
        except Exception as e:
            _log_error(e)
        _MODEL = None
        _MODEL_META = {}
        import gc
        gc.collect()
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
        return gr.update(choices=[], value=None), "🧹 模型已卸载，显存已释放。", "_尚未加载模型。_", status_html()


def model_info_md() -> str:
    if not _MODEL_META:
        return "_尚未加载模型。_"
    m = _MODEL_META
    try:
        cfg = json.loads(Path(m["config"]).read_text(encoding="utf-8"))
    except Exception:
        cfg = {}
    model_cfg = cfg.get("model", {})
    feat = [
        ("MoE 专家数", model_cfg.get("n_experts")),
        ("MoE top-k", model_cfg.get("moe_top_k")),
        ("全局注意力窗口", model_cfg.get("window_size")),
        ("局部带状窗口", model_cfg.get("local_window")),
        ("深度卷积分支", "开" if model_cfg.get("use_conv_branch") else "关"),
        ("n-gram 嵌入", f"{model_cfg.get('ngram_orders')} / {model_cfg.get('ngram_buckets')} 桶" if model_cfg.get("use_ngram_embed") else "关"),
        ("lookahead 步数", model_cfg.get("lookahead_steps")),
        ("训练片段", f"{cfg.get('train', {}).get('segment_size', 0) / cfg.get('data', {}).get('sampling_rate', 44100):.2f} s"),
        ("SSL 编码器", model_cfg.get("speech_encoder")),
        ("声码器", model_cfg.get("vocoder_name")),
    ]
    rows = "\n".join(f"| {k} | {v if v not in (None, '') else '—'} |" for k, v in feat)
    return f"""
**{m['name']}** · {m['params'] / 1e6:.2f} M 参数 · {m['device']} · {m['sample_rate']} Hz

| 结构 | 取值 |
| --- | --- |
{rows}

- 权重：`{m['pth']}`
- 配置：`{m['config']}`
- 聚类/检索：{m['cluster']}　扩散：{m['diffusion']}
"""


# ---------------------------------------------------------------- 推理
def _run_one(model, audio_path: Path, sid: str, out_format: str, tran: float, auto_f0: bool,
             cluster_ratio: float, slice_db: float, noise_scale: float, pad: float,
             cl_num: float, lg_num: float, lgr_num: float, f0_pred: str,
             adaptive_key: float, cr_thresh: float, k_step: float,
             second_enc: bool, loudness: float) -> Path:
    audio = model.slice_inference(
        audio_path.as_posix(), sid, tran, slice_db, cluster_ratio, auto_f0, noise_scale,
        pad, cl_num, lg_num, lgr_num, f0_pred, adaptive_key, cr_thresh, k_step,
        False, second_enc, loudness,
    )
    model.clear_empty()

    RESULTS_DIR.mkdir(exist_ok=True)
    key = "auto" if auto_f0 else f"{int(tran):+d}key"
    clu = "" if cluster_ratio == 0 else f"_clu{cluster_ratio:g}"
    kind = "sovdiff" if model.shallow_diffusion else "diff" if model.only_diffusion else "sovits"
    name = f"{_safe_stem(audio_path.name)}_{sid}_{key}{clu}_{kind}_{time.strftime('%H%M%S')}.{out_format}"
    out = RESULTS_DIR / name

    try:
        sf.write(out.as_posix(), audio, model.target_sample, format=out_format.upper())
    except Exception:
        out = out.with_suffix(".wav")
        sf.write(out.as_posix(), audio, model.target_sample, format="WAV")
    return out


def convert(sid, audio_path, out_format, tran, auto_f0, cluster_ratio, slice_db, noise_scale,
            pad, cl_num, lg_num, lgr_num, f0_pred, adaptive_key, cr_thresh, k_step,
            second_enc, loudness, progress=gr.Progress()):
    if _MODEL is None:
        raise gr.Error("请先在左侧加载模型。")
    if not audio_path:
        raise gr.Error("请先上传或录制一段音频。")
    if model_needs_cluster(cluster_ratio):
        raise gr.Error("当前模型没有聚类/特征检索文件，混合比例要设为 0；或加载 kmeans_*.pt / *.pkl。")

    with _JOB_LOCK:
        try:
            progress(0.1, desc="读取音频")
            src = Path(audio_path)
            RAW_DIR.mkdir(exist_ok=True)
            wav = RAW_DIR / f"{_safe_stem(src.name)}_{int(time.time() * 1000) % 100000}.wav"
            data, sr = sf.read(src.as_posix(), always_2d=False)
            if np.issubdtype(data.dtype, np.integer):
                data = (data / np.iinfo(data.dtype).max).astype(np.float32)
            if data.ndim > 1:
                data = data.mean(axis=1)
            sf.write(wav.as_posix(), data, sr, format="WAV")

            progress(0.3, desc="切片 + F0 + 内容编码")
            t0 = time.time()
            out = _run_one(_MODEL, wav, sid, out_format, tran, auto_f0, cluster_ratio, slice_db,
                           noise_scale, pad, cl_num, lg_num, lgr_num, f0_pred,
                           adaptive_key, cr_thresh, k_step, second_enc, loudness)
            dur = sf.info(out.as_posix()).duration
            msg = (f"✅ 转换完成 · 耗时 {time.time() - t0:.1f}s · 输出 {dur:.1f}s\n"
                   f"`{out.as_posix()}`")
            progress(1.0, desc="完成")
            return msg, out.as_posix(), recent_results(), gr.update(choices=recent_results(), value=out.as_posix())
        except gr.Error:
            raise
        except Exception as e:
            _log_error(e)
            hint = "（显存不足？训练在跑的话先等它结束，或在左侧把设备切到 CPU）" if "CUDA out of memory" in str(e) else ""
            raise gr.Error(f"转换失败：{e}{hint}")


def convert_batch(sid, files, out_format, tran, auto_f0, cluster_ratio, slice_db, noise_scale,
                  pad, cl_num, lg_num, lgr_num, f0_pred, adaptive_key, cr_thresh, k_step,
                  second_enc, loudness, progress=gr.Progress()):
    if _MODEL is None:
        raise gr.Error("请先在左侧加载模型。")
    files = files or []
    if not files:
        raise gr.Error("请先选择要批量转换的音频文件。")
    if model_needs_cluster(cluster_ratio):
        raise gr.Error("当前模型没有聚类/检索文件，混合比例要设为 0。")

    ok, fail = [], []
    with _JOB_LOCK:
        for i, f in enumerate(files):
            progress(i / len(files), desc=f"{i + 1}/{len(files)} {Path(f).name}")
            try:
                src = Path(f)
                data, sr = sf.read(src.as_posix(), always_2d=False)
                if np.issubdtype(data.dtype, np.integer):
                    data = (data / np.iinfo(data.dtype).max).astype(np.float32)
                if data.ndim > 1:
                    data = data.mean(axis=1)
                RAW_DIR.mkdir(exist_ok=True)
                wav = RAW_DIR / f"{_safe_stem(src.name)}_{i}.wav"
                sf.write(wav.as_posix(), data, sr, format="WAV")
                out = _run_one(_MODEL, wav, sid, out_format, tran, auto_f0, cluster_ratio, slice_db,
                               noise_scale, pad, cl_num, lg_num, lgr_num, f0_pred,
                               adaptive_key, cr_thresh, k_step, second_enc, loudness)
                ok.append(out.name)
            except Exception as e:
                _log_error(e)
                fail.append(f"{Path(f).name}: {e}")
        progress(1.0, desc="完成")

    msg = f"✅ 批量完成：成功 {len(ok)} / {len(files)}"
    if fail:
        msg += "\n失败：\n" + "\n".join(f"- {x}" for x in fail[:10])
    first = (RESULTS_DIR / ok[0]).as_posix() if ok else None
    return msg, first, recent_results(), gr.update(choices=recent_results(), value=first)


def model_needs_cluster(cluster_ratio: float) -> bool:
    if _MODEL is None or cluster_ratio == 0:
        return False
    return getattr(_MODEL, "cluster_model", None) is None

def preview_from_history(path):
    if not path:
        return None
    return path


# ---------------------------------------------------------------- 工具
def compress_model(file_path):
    if not file_path:
        raise gr.Error("请先选择一个 .pth 模型。")
    try:
        from compress_model import removeOptimizer
        src = Path(file_path)
        out = src.with_name(f"{src.stem}_compressed{src.suffix}")
        removeOptimizer(file_path, out.as_posix())
        size = out.stat().st_size / 1024 ** 2
        return f"✅ 已压缩到 {size:.0f} MB：`{out.as_posix()}`\n注意：压缩后的模型不能再继续训练。"
    except Exception as e:
        _log_error(e)
        raise gr.Error(f"压缩失败：{e}")


def mix_models(files, ratios, mode):
    if not files or len(files) < 2:
        raise gr.Error("请至少选择两个模型。")
    try:
        from utils import mix_model
        vals = [float(x) for x in re.split(r"[,，\s]+", (ratios or "").strip()) if x]
        if len(vals) != len(files):
            raise gr.Error(f"比例数量({len(vals)}) 与模型数量({len(files)}) 不一致。")
        path = mix_model(list(files), vals, 0 if mode == "凸组合" else 1)
        return f"✅ 融合完成：`{path}`"
    except gr.Error:
        raise
    except Exception as e:
        _log_error(e)
        raise gr.Error(f"融合失败：{e}")


def system_report() -> str:
    g = gpu_state()
    lines = [
        f"- Python：`{sys.executable}`",
        f"- torch：`{torch.__version__}`（CUDA {torch.version.cuda}）",
        f"- 项目根目录：`{ROOT.as_posix()}`",
        f"- 模型搜索目录：{'、'.join('`' + d + '`' for d in MODEL_SEARCH_DIRS)}",
        f"- 输出目录：`{RESULTS_DIR.as_posix()}`",
        f"- 错误日志：`{ERROR_LOG.as_posix()}`",
    ]
    if g:
        lines.append(f"- GPU：`{g['name']}`　剩余 {_gb(g['free'])} / {_gb(g['total'])}")
    lines.append(f"- 训练状态：{'进行中' if training_active() else '空闲'}")
    return "\n".join(lines)


def open_results():
    try:
        RESULTS_DIR.mkdir(exist_ok=True)
        os.startfile(RESULTS_DIR.as_posix())  # noqa: S606 (Windows only)
        return f"已打开 {RESULTS_DIR}"
    except Exception as e:
        raise gr.Error(f"打不开：{e}")


def clear_results():
    n = 0
    for p in sorted(RESULTS_DIR.glob("*")):
        if p.is_file() and p.suffix.lower() in {".wav", ".flac", ".mp3"}:
            try:
                p.unlink()
                n += 1
            except OSError:
                pass
    return f"已清理 {n} 个结果文件", gr.update(choices=recent_results(), value=None), []


def apply_preset(name):
    p = PRESETS.get(name)
    if not p:
        return [gr.update()] * 5
    return p["tran"], p["cluster"], p["noise"], p["k_step"], p["f0"]


TTS_AVAILABLE = importlib.util.find_spec("edge_tts") is not None


def tts_then_convert(text, lang, gender, rate, volume, *conv_args):
    """先用 edge-tts 合成，再走同一条转换流水线。"""
    if not TTS_AVAILABLE:
        raise gr.Error("未安装 edge-tts（`uv pip install edge-tts langdetect`），该功能暂不可用。")
    if not text.strip():
        raise gr.Error("请输入要合成的文字。")
    text = re.sub(r"[\n,，()（）]", "", text)[:600]
    _rate = f"{int(rate * 100):+d}%"
    _vol = f"{int(volume * 100):+d}%"
    cmd = [sys.executable, "edgetts/tts.py", text, lang, _rate, _vol]
    if lang == "Auto":
        cmd.append("男" == gender and "Male" or "Female")
    subprocess.run(cmd, cwd=ROOT.as_posix(), check=True)
    tmp = ROOT / "tts.wav"
    return convert(*conv_args[:1], tmp.as_posix(), *conv_args[1:])


# ---------------------------------------------------------------- 界面
CSS = """
.gradio-container {max-width: 1240px !important; margin: 0 auto;}
#hdr {padding: 14px 18px; border-radius: 14px; margin-bottom: 10px;
      background: linear-gradient(120deg, #0f766e 0%, #115e59 45%, #1e293b 100%);
      color: #f8fafc;}
#hdr h1 {font-size: 19px; margin: 0 0 4px 0; letter-spacing: .3px;}
#hdr p {margin: 0; font-size: 12.5px; opacity: .85;}
.panel {border: 1px solid var(--border-color-primary); border-radius: 12px;
        padding: 10px 14px; background: var(--background-fill-secondary);}
.panel .stat {display: flex; gap: 10px; font-size: 12.5px; line-height: 1.9;}
.panel .k {color: var(--body-text-color-subdued); min-width: 52px;}
.panel .v {color: var(--body-text-color);}
.vram {height: 6px; border-radius: 4px; background: var(--border-color-primary);
       margin: 4px 0 8px 62px; overflow: hidden;}
.vram-bar {height: 100%; border-radius: 4px; transition: width .4s ease;}
.pill {display: inline-block; padding: 1px 9px; border-radius: 999px; font-size: 11.5px; border: 1px solid;}
.pill.ok {color:#15803d; border-color:#86efac; background:#f0fdf4;}
.pill.warn {color:#b45309; border-color:#fcd34d; background:#fffbeb;}
.pill.idle {color:#475569; border-color:#cbd5e1; background:#f8fafc;}
.card {border: 1px solid var(--border-color-primary); border-radius: 12px; padding: 10px 12px;}
footer {display: none !important;}
"""

with gr.Blocks(title=APP_NAME, fill_width=True) as demo:
    gr.HTML(f"""<div id="hdr">
        <h1>{APP_NAME} · 音色转换工作台</h1>
        <p>MoE 路由 + 混合注意力 + n-gram 单元嵌入 · 训练 / 推理同源</p>
    </div>""")

    status_box = gr.HTML(status_html())
    status_timer = gr.Timer(5, active=True)

    with gr.Tabs():
        # ------------------------------------------------ 音色转换
        with gr.Tab("音色转换"):
            with gr.Row(equal_height=False):
                # ============ 左：模型 & 批量 & 结果
                with gr.Column(scale=4, min_width=320):
                    with gr.Group(elem_classes="card"):
                        gr.Markdown("#### 1 · 选择模型")
                        src_mode = gr.Radio(label="模型来源", choices=["本地目录", "上传文件"],
                                            value="本地目录")
                        with gr.Group(visible=True) as local_box:
                            model_dir = gr.Dropdown(
                                label="模型目录", choices=scan_local_models(),
                                value=(scan_local_models() or [None])[0],
                                info="自动扫描 logs/44k / trained / checkpoints / models，取同目录步数最大的 .pth",
                            )
                            refresh_models_btn = gr.Button("刷新列表", size="sm")
                        with gr.Group(visible=False) as upload_box:
                            up_pth = gr.File(label=".pth 权重", type="filepath")
                            up_json = gr.File(label="config.json", type="filepath")

                        with gr.Accordion("聚类 / 特征检索 / 扩散（可选）", open=False):
                            cluster_file = gr.File(label="kmeans_*.pt 或 *.pkl", type="filepath")
                            diff_file = gr.File(label="扩散模型 .pt", type="filepath")
                            diff_cfg = gr.File(label="扩散配置 .yaml", type="filepath")

                        device_dd = gr.Dropdown(label="推理设备", choices=DEVICE_LABELS,
                                                value="自动",
                                                info="显存不够时选 CPU（慢但不会 OOM）")
                        enhance_ck = gr.Checkbox(label="HIFIGAN 增强", value=False,
                                                 info="训练集很少时才有用，充分训练后反而变差")
                        allow_low_vram = gr.Checkbox(label="显存不足也强行加载", value=False)
                        with gr.Row():
                            load_btn = gr.Button("加载模型", variant="primary", scale=2)
                            unload_btn = gr.Button("卸载", scale=1)
                        sid = gr.Dropdown(label="目标音色", choices=[], value=None)
                        load_msg = gr.Markdown("_尚未加载模型。_")

                    with gr.Accordion("批量转换（多文件）", open=False):
                        batch_files = gr.Files(label="选择多个音频", file_count="multiple",
                                               type="filepath", height=100)
                        batch_btn = gr.Button("开始批量转换", variant="secondary")

                    with gr.Accordion("最近结果", open=True):
                        with gr.Row():
                            hist_dd = gr.Dropdown(label="历史文件", choices=recent_results(),
                                                  value=None, scale=4)
                            hist_refresh = gr.Button("刷新", size="sm", scale=1)
                        hist_audio = gr.Audio(label="历史试听", type="filepath", interactive=False)
                        hist_files = gr.Files(label="文件（可下载）", file_count="multiple",
                                              interactive=False, height=100)
                        open_dir_btn = gr.Button("打开 results 文件夹", size="sm")

                # ============ 右：输入 → 参数 → 运行 → 输出
                with gr.Column(scale=7, min_width=420):
                    with gr.Group(elem_classes="card"):
                        gr.Markdown("#### 2 · 输入音频")
                        audio_in = gr.Audio(label="拖入音频 / 录音", type="filepath",
                                            sources=["upload", "microphone"])
                        out_format = gr.Radio(label="输出格式", choices=OUTPUT_FORMATS,
                                              value="wav", info="flac 无损但体积大，mp3 便于分享")

                    with gr.Group(elem_classes="card"):
                        gr.Markdown("#### 3 · 转换参数")
                        preset_dd = gr.Dropdown(label="快速预设", choices=list(PRESETS),
                                                value="均衡（推荐）",
                                                info="先选预设，再按需微调下面两项最快")
                        with gr.Row():
                            tran = gr.Slider(-24, 24, value=0, step=1, label="变调（半音）",
                                             info="男→女 +12，女→男 -12；开自动 F0 时失效")
                            cluster_ratio = gr.Slider(0, 1, value=0.5, step=0.05,
                                                      label="聚类 / 检索混合比例",
                                                      info="越高越像目标音色，过高会糊字；0 = 关闭")
                        with gr.Row():
                            auto_f0 = gr.Checkbox(label="自动 F0", value=False,
                                                  info="仅语音用，唱歌务必关闭")
                            f0_pred = gr.Dropdown(label="F0 预测器",
                                                  choices=["rmvpe", "pm", "dio", "harvest", "crepe"],
                                                  value="rmvpe", info="rmvpe 最稳，crepe 最慢")
                        with gr.Accordion("高级参数", open=False):
                            with gr.Row():
                                slice_db = gr.Number(label="切片静音阈值 (dB)", value=-40)
                                noise_scale = gr.Number(label="noise_scale", value=0.4,
                                                        info="影响音质抖动，一般别动")
                                pad = gr.Number(label="首尾补静音 (s)", value=0.5,
                                                info="抑制开头结尾异响")
                            with gr.Row():
                                cl_num = gr.Number(label="自动切片长度 (s)，0=不切", value=0)
                                lg_num = gr.Number(label="切片交叉淡入 (s)", value=0)
                                lgr_num = gr.Number(label="淡入保留比例", value=0.75)
                            with gr.Row():
                                k_step = gr.Slider(1, 1000, value=100, step=1, label="浅扩散步数",
                                                   info="仅加载扩散模型时生效")
                                adaptive_key = gr.Number(label="增强器音域自适应（半音）", value=0)
                                cr_thresh = gr.Number(label="crepe F0 过滤阈值", value=0.05)
                            with gr.Row():
                                second_enc = gr.Checkbox(label="二次编码（玄学，默认关）", value=False)
                                loudness = gr.Slider(0, 1, value=0, step=0.05,
                                                     label="响度包络融合比例")

                    run_btn = gr.Button("开始转换", variant="primary", size="lg")

                    with gr.Group(elem_classes="card"):
                        out_msg = gr.Textbox(label="运行信息", lines=3, max_lines=8)
                        out_audio = gr.Audio(label="试听 / 下载", type="filepath", interactive=False)

            with gr.Accordion("文字转语音（edge-tts，需联网）", open=False):
                with gr.Row():
                    tts_text = gr.Textbox(label="文字", lines=3, scale=4,
                                          placeholder="输入要合成的文字；唱歌请直接用音频转换")
                    with gr.Column(scale=2):
                        tts_lang = gr.Dropdown(label="语言",
                                               choices=["Auto", "zh-CN", "zh-HK", "zh-TW", "en-US", "ja-JP"],
                                               value="Auto")
                        tts_gender = gr.Radio(label="音色性别", choices=["女", "男"], value="女")
                        tts_rate = gr.Slider(-1, 1.5, value=0, step=0.1, label="语速")
                        tts_volume = gr.Slider(-1, 1, value=0, step=0.1, label="音量")
                        tts_btn = gr.Button("合成并转换", variant="secondary")
                if not TTS_AVAILABLE:
                    gr.Markdown("> ⚠️ 当前环境未安装 `edge-tts`，该页按钮会报错；"
                                "需要时执行 `uv pip install edge-tts langdetect`。")

            with gr.Accordion("这一版模型改了什么（自检用）", open=False):
                model_info = gr.Markdown(model_info_md())

        # ------------------------------------------------ 工具
        with gr.Tab("工具"):
            with gr.Row():
                with gr.Column(elem_classes="card"):
                    gr.Markdown("#### 模型压缩\n去掉优化器状态，体积约降到 1/3～1/2，**压缩后不能再训练**。")
                    comp_file = gr.File(label="选择 .pth", type="filepath")
                    comp_btn = gr.Button("开始压缩", variant="primary")
                    comp_out = gr.Markdown()
                with gr.Column(elem_classes="card"):
                    gr.Markdown("#### 声线融合\n多个单说话人模型按比例混合；比例用逗号分隔，顺序与上传顺序一致。")
                    mix_files = gr.Files(label="模型文件（≥2 个）", file_count="multiple",
                                         type="filepath", height=100)
                    mix_ratios = gr.Textbox(label="混合比例", placeholder="例如 60, 40")
                    mix_mode = gr.Radio(label="融合模式", choices=["凸组合", "线性组合"], value="凸组合")
                    mix_btn = gr.Button("开始融合", variant="primary")
                    mix_out = gr.Markdown()

        # ------------------------------------------------ 系统
        with gr.Tab("系统"):
            sys_md = gr.Markdown(system_report())
            with gr.Row():
                sys_refresh = gr.Button("刷新", size="sm")
                clean_btn = gr.Button("清理 results 里的音频", size="sm", variant="stop")

        # ------------------------------------------------ 事件绑定
        status_timer.tick(status_html, outputs=status_box)
        sys_refresh.click(lambda: (system_report(), status_html()), outputs=[sys_md, status_box])

        src_mode.change(
            lambda m: (gr.update(visible=(m == "本地目录")), gr.update(visible=(m == "上传文件"))),
            inputs=src_mode, outputs=[local_box, upload_box],
        )
        refresh_models_btn.click(lambda: gr.update(choices=scan_local_models()), outputs=model_dir)
        load_btn.click(
            load_model,
            inputs=[model_dir, up_pth, up_json, cluster_file, diff_file, diff_cfg,
                    device_dd, enhance_ck, allow_low_vram],
            outputs=[sid, load_msg, model_info, status_box],
        )
        unload_btn.click(unload_model, outputs=[sid, load_msg, model_info, status_box])

        preset_dd.change(apply_preset, inputs=preset_dd,
                         outputs=[tran, cluster_ratio, noise_scale, k_step, f0_pred])

        conv_inputs = [sid, audio_in, out_format, tran, auto_f0, cluster_ratio, slice_db,
                       noise_scale, pad, cl_num, lg_num, lgr_num, f0_pred, adaptive_key,
                       cr_thresh, k_step, second_enc, loudness]
        run_btn.click(convert, inputs=conv_inputs,
                      outputs=[out_msg, out_audio, hist_files, hist_dd])
        batch_btn.click(convert_batch,
                        inputs=[sid, batch_files, out_format, tran, auto_f0, cluster_ratio,
                                slice_db, noise_scale, pad, cl_num, lg_num, lgr_num, f0_pred,
                                adaptive_key, cr_thresh, k_step, second_enc, loudness],
                        outputs=[out_msg, out_audio, hist_files, hist_dd])

        hist_dd.change(preview_from_history, inputs=hist_dd, outputs=hist_audio)
        hist_refresh.click(lambda: gr.update(choices=recent_results()), outputs=hist_dd)
        open_dir_btn.click(open_results, outputs=out_msg)
        clean_btn.click(clear_results, outputs=[sys_md, hist_dd, hist_files])

        comp_btn.click(compress_model, inputs=comp_file, outputs=comp_out)
        mix_btn.click(mix_models, inputs=[mix_files, mix_ratios, mix_mode], outputs=mix_out)

        tts_btn.click(
            tts_then_convert,
            inputs=[tts_text, tts_lang, tts_gender, tts_rate, tts_volume,
                    sid, out_format, tran, auto_f0, cluster_ratio, slice_db, noise_scale,
                    pad, cl_num, lg_num, lgr_num, f0_pred, adaptive_key, cr_thresh, k_step,
                    second_enc, loudness],
            outputs=[out_msg, out_audio, hist_files, hist_dd],
        )


if __name__ == "__main__":
    host = os.environ.get("SVC_HOST", "127.0.0.1")
    port = int(os.environ.get("SVC_PORT", "7860"))
    open_browser = os.environ.get("SVC_NO_BROWSER", "0") not in {"1", "true", "True"}

    print(f"[WebUI] {APP_NAME} → http://{host}:{port}")
    print(f"[WebUI] Python {sys.executable}")
    if training_active():
        print("[WebUI] 提示：训练正在进行，推理可能因显存不足失败。")

    demo.queue(default_concurrency_limit=1, max_size=16).launch(
        server_name=host,
        server_port=port,
        inbrowser=open_browser,
        show_error=True,
        quiet=False,
        allowed_paths=[RESULTS_DIR.as_posix(), RAW_DIR.as_posix(), (ROOT / "logs").as_posix()],
        theme=gr.themes.Soft(primary_hue="teal", secondary_hue="slate",
                             font=["Segoe UI", "Microsoft YaHei", "sans-serif"]),
        css=CSS,
    )
