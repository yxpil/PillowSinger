"""示例生成器插件：带二次谐波的低频 Sub 正弦。"""
import numpy as np


def generate(params, sr, ctx):
    freq = float(params.get("freq", 55.0))
    harm = float(params.get("harmonic", 0.3))
    amp = float(params.get("amp", 0.35))
    dur = float(params.get("length", 2.0))
    n = max(1, int(dur * sr))
    t = np.arange(n, dtype=np.float32) / sr
    w = 2 * np.pi * freq * t
    sig = amp * (np.sin(w) + harm * np.sin(2 * w)).astype(np.float32)
    sig = np.clip(sig, -1.0, 1.0).astype(np.float32)
    k = min(n, int(0.005 * sr))
    if k > 1:
        ramp = np.linspace(0.0, 1.0, k, dtype=np.float32)
        sig[:k] *= ramp
        sig[-k:] *= ramp[::-1]
    if ctx and ctx.get("has") and ctx["has"]("log"):
        ctx["log"]("example_sub", freq, "Hz", round(dur, 2), "s")
    return np.stack([sig, sig], axis=1).astype(np.float32)
