"""示例插件：增益 + 可选反相。"""
import numpy as np


def process(audio, sr, params, ctx):
    g = 10.0 ** (float(params.get("gain_db", 0.0)) / 20.0)
    if float(params.get("invert", 0)) >= 0.5:
        g = -g
    return (audio * g).astype(np.float32)
