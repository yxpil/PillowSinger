"""示例分析器插件：峰值 / RMS / 峰值因数 / 立体声相关性。"""
import numpy as np


def analyze(audio, sr, params, ctx):
    a = np.asarray(audio, dtype=np.float32)
    if a.ndim == 1:
        a = np.stack([a, a], axis=1)
    peak = float(np.max(np.abs(a))) if a.size else 0.0
    rms = float(np.sqrt(np.mean(a.astype(np.float64) ** 2))) if a.size else 0.0
    out = {
        "sr": int(sr),
        "channels": int(a.shape[1]),
        "samples": int(a.shape[0]),
        "duration": round(float(len(a)) / float(sr or 1), 4),
        "peak_db": round(20.0 * np.log10(max(peak, 1e-9)), 2),
        "rms_db": round(20.0 * np.log10(max(rms, 1e-9)), 2),
        "crest_db": round(20.0 * np.log10(max(peak, 1e-9) / max(rms, 1e-9)), 2),
    }
    if a.shape[1] >= 2:
        l = a[:, 0].astype(np.float64)
        r = a[:, 1].astype(np.float64)
        den = float(np.sqrt(np.sum(l * l) * np.sum(r * r)))
        out["stereo_corr"] = round(float(np.sum(l * r) / den), 3) if den > 0 else 0.0
    return out
