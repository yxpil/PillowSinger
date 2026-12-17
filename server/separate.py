# -*- coding: utf-8 -*-
"""乐器拆分（分轨）：优先 Demucs htdemucs 四轨，未安装 / 失败时回退内置 DSP 快速拆分。

- Demucs：vocals / drums / bass / other 四轨，GPU 推理，首次使用会从 HF 镜像下载模型
- 内置 DSP：无需额外依赖，按 HPSS（谐波 / 打击）+ 低通 + 中置提取快速拆成四轨（质量较粗）
"""
import os
import threading

import numpy as np
import soundfile as sf

from server import config, ffmpeg_util

SR = 44100
STEM_ORDER = ["vocals", "drums", "bass", "other"]
STEM_LABELS = {"vocals": "人声", "drums": "鼓", "bass": "贝斯", "other": "其他"}
MODELS = [
    {"id": "htdemucs", "label": "Demucs htdemucs（4 轨 · 高质量）", "engine": "demucs"},
    {"id": "dsp", "label": "内置快速拆分（4 轨 · 离线 / 无需模型）", "engine": "dsp"},
]

_LOCK = threading.RLock()
_SEPARATORS = {}


_DEMUCS_OK = None


def _demucs_available():
    global _DEMUCS_OK
    if _DEMUCS_OK is None:
        try:
            import demucs.api  # noqa: F401
            _DEMUCS_OK = True
        except Exception:
            _DEMUCS_OK = False
    return _DEMUCS_OK


def info():
    return {
        "demucs": _demucs_available(),
        "models": MODELS,
        "stems": [{"id": s, "label": STEM_LABELS[s]} for s in STEM_ORDER],
    }


# ------------------------------------------------------------------ Demucs
def _pick_torch_device():
    try:
        import torch
        if torch.cuda.is_available():
            return "cuda"
    except Exception:
        pass
    return "cpu"


def _get_separator(model_id):
    key = (model_id, _pick_torch_device())
    with _LOCK:
        sep = _SEPARATORS.get(key)
        if sep is not None:
            return sep
        # 国内网络：默认走 HF 镜像，避免 huggingface.co 长时间超时
        os.environ.setdefault("HF_ENDPOINT", "https://hf-mirror.com")
        from demucs.api import Separator
        sep = Separator(model=model_id, device=key[1], progress=False)
        _SEPARATORS[key] = sep
        return sep


def _demucs_separate(src_wav, model_id, progress):
    sep = _get_separator(model_id)
    last = [0.0]

    def cb(d):
        try:
            total = float(d.get("audio_length") or 0)
            off = float(d.get("segment_offset") or 0)
            if total > 0:
                f = max(0.0, min(0.98, off / total))
                if f > last[0] + 0.005:
                    last[0] = f
                    if progress:
                        progress(f, f"Demucs 分离 {int(f * 100)}%")
        except Exception:
            pass

    sep.update_parameter(callback=cb)
    _origin, stems = sep.separate_audio_file(os.path.abspath(src_wav))
    out = {}
    need = int(round(sep.samplerate))
    for name in STEM_ORDER:
        t = stems.get(name)
        if t is None:
            continue
        a = t.detach().cpu().numpy().T.astype(np.float32)
        if a.ndim == 1:
            a = a[:, None]
        out[name] = (a, need)
    return out


# ------------------------------------------------------------------ 内置 DSP 快速拆分
def _butter(x, sr, kind, cutoff, order=4):
    from scipy.signal import butter, sosfiltfilt
    nyq = sr / 2.0
    if kind == "band":
        lo, hi = cutoff
        wn = [max(1e-4, min(0.999, lo / nyq)), max(1e-4, min(0.999, hi / nyq))]
    else:
        wn = max(1e-4, min(0.999, float(cutoff) / nyq))
    sos = butter(order, wn, btype=kind, output="sos")
    return sosfiltfilt(sos, x, axis=0)


def _dsp_separate(src_wav, progress):
    import librosa
    x, sr = sf.read(src_wav, dtype="float32", always_2d=True)
    if sr != SR:
        x = librosa.resample(x.T, orig_sr=sr, target_sr=SR).T.astype(np.float32)
        sr = SR
    if progress:
        progress(0.08, "内置拆分：谐波 / 打击分离")
    mono = x.mean(axis=1)
    harm, perc = librosa.effects.hpss(mono.astype(np.float32))
    if progress:
        progress(0.35, "内置拆分：低音 / 人声 / 其他")
    bass = _butter(harm, sr, "low", 220.0)
    vocals = _butter(_butter(harm - bass, sr, "high", 140.0), sr, "low", 9000.0)
    other = harm - bass - vocals
    # 鼓轨保留立体声宽度：用原始左右声道差分做轻微展开
    drums = perc
    if x.shape[1] > 1:
        side = (x[:, 0] - x[:, 1]) * 0.35
        drums = np.stack([perc + side, perc - side], axis=1)
        bass2 = np.stack([bass, bass], axis=1)
        voc2 = np.stack([vocals, vocals], axis=1)
        oth2 = np.stack([other, other], axis=1)
    else:
        bass2 = bass[:, None]
        voc2 = vocals[:, None]
        oth2 = other[:, None]
    out = {
        "vocals": (voc2.astype(np.float32), sr),
        "drums": (np.asarray(drums, dtype=np.float32), sr),
        "bass": (bass2.astype(np.float32), sr),
        "other": (oth2.astype(np.float32), sr),
    }
    return out


# ------------------------------------------------------------------ 主入口
def separate(src_path, workdir, model="htdemucs", progress=None):
    """把任意音频拆成 4 条轨，返回 {engine, model, stems:[{id,label,path,duration}]}。"""
    os.makedirs(workdir, exist_ok=True)
    src_wav = os.path.join(workdir, "src44.wav")
    ffmpeg_util.to_wav(src_path, src_wav, sr=SR, channels=2)
    engine = "demucs"
    stems = None
    if model == "dsp":
        engine = "dsp"
    else:
        try:
            stems = _demucs_separate(src_wav, model, progress)
        except Exception as ex:
            print(f"[separate] Demucs 不可用，回退内置拆分：{type(ex).__name__}: {str(ex)[:200]}", flush=True)
            engine = "dsp"
    if stems is None:
        stems = _dsp_separate(src_wav, progress)
    if progress:
        progress(0.92, "写入分轨")
    sdir = os.path.join(workdir, "stems")
    os.makedirs(sdir, exist_ok=True)
    out = []
    for name in STEM_ORDER:
        item = stems.get(name)
        if item is None:
            continue
        a, sr = item
        a = np.asarray(a, dtype=np.float32)
        if a.ndim == 1:
            a = a[:, None]
        pk = float(np.max(np.abs(a))) if len(a) else 0.0
        if pk > 0.98:
            a = a * (0.98 / pk)
        path = os.path.join(sdir, f"{name}.wav")
        sf.write(path, a, sr, subtype="PCM_16")
        out.append({"id": name, "label": STEM_LABELS[name], "path": path,
                    "duration": round(len(a) / float(sr), 3), "sr": sr, "channels": int(a.shape[1])})
    return {"engine": engine, "model": model, "stems": out}
