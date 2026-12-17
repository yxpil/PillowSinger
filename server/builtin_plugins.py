# -*- coding: utf-8 -*-
"""内置效果器（以插件形式注册，统一走 PluginManager.process_chain）。"""
import numpy as np
from scipy import signal

from server import dsp

D = lambda i, label, mn, mx, step, dv, unit="": {
    "id": i, "label": label, "min": mn, "max": mx, "step": step, "default": dv, "unit": unit}


def _p(params, key, mn, mx, dv):
    try:
        v = float(params.get(key, dv))
    except Exception:
        v = dv
    if not np.isfinite(v):
        v = dv
    return max(mn, min(mx, v))


# ------------------------------------------------------------------ reverb
def reverb(a, sr, params, ctx):
    mix = _p(params, "mix", 0.0, 1.0, 0.28)
    decay = _p(params, "decay", 0.15, 5.0, 1.6)
    predelay = _p(params, "predelay", 0.0, 0.12, 0.02)
    damping = _p(params, "damping", 0.0, 1.0, 0.45)
    if mix <= 0.0005:
        return a
    n_ir = max(256, int(decay * 1.25 * sr))
    t = np.arange(n_ir, dtype=np.float32) / sr
    rng = np.random.default_rng(12345)
    cut = max(600.0, 14000.0 * (1.0 - damping) + 600.0 * damping)
    sos = signal.butter(2, min(cut, sr * 0.45), btype="low", fs=sr, output="sos")
    wet = np.zeros_like(a, dtype=np.float32)
    pre = int(predelay * sr)
    for c in range(2):
        ir = rng.standard_normal(n_ir).astype(np.float32)
        ir = signal.sosfilt(sos, ir).astype(np.float32)
        ir *= np.exp(-t / (decay / 4.6)).astype(np.float32)
        # 前 8ms 渐入避免爆音
        k = min(n_ir, int(0.008 * sr))
        ir[:k] *= np.linspace(0, 1, k, dtype=np.float32)
        ir /= (np.sqrt(np.sum(ir ** 2)) + 1e-9)
        w = signal.fftconvolve(a[:, c].astype(np.float32), ir, mode="full")[: len(a)].astype(np.float32)
        if pre > 0:
            w = np.concatenate([np.zeros(pre, dtype=np.float32), w[: len(a) - pre]])
        wet[:, c] = w
    return ((1.0 - mix) * a + mix * 1.35 * wet).astype(np.float32)


# ------------------------------------------------------------------ delay
def delay(a, sr, params, ctx):
    time_s = _p(params, "time", 0.04, 0.9, 0.27)
    fb = _p(params, "feedback", 0.0, 0.88, 0.34)
    mix = _p(params, "mix", 0.0, 1.0, 0.25)
    if mix <= 0.0005:
        return a
    n = len(a)
    d = max(1, int(time_s * sr))
    src = a.mean(axis=1).astype(np.float32)
    wet = np.zeros((n, 2), dtype=np.float32)
    seg_in = src
    for rep in range(1, 5):
        shift = d * rep
        if shift >= n:
            break
        g = fb ** (rep - 1)
        seg = seg_in[: n - shift] * g
        ch = rep % 2
        wet[shift:, ch] += seg
        if rep % 2 == 0:
            wet[shift:, 1 - ch] += seg * 0.35
    return ((1.0 - mix) * a + mix * wet).astype(np.float32)


# ------------------------------------------------------------------ chorus
def chorus(a, sr, params, ctx):
    rate = _p(params, "rate", 0.05, 5.0, 0.7)
    depth = _p(params, "depth_ms", 0.2, 14.0, 4.0)
    base = _p(params, "delay_ms", 5.0, 35.0, 14.0)
    mix = _p(params, "mix", 0.0, 1.0, 0.35)
    if mix <= 0.0005:
        return a
    n = len(a)
    t = np.arange(n, dtype=np.float32) / sr
    out = np.zeros_like(a, dtype=np.float32)
    for c in range(2):
        lfo = np.sin(2 * np.pi * rate * t + c * np.pi / 2).astype(np.float32)
        dly = (base + depth * lfo) * 0.001 * sr
        idx = np.arange(n, dtype=np.float32) - dly
        idx = np.clip(idx, 0, n - 1.001)
        i0 = idx.astype(np.int32)
        frac = idx - i0
        y = a[i0, c] * (1 - frac) + a[i0 + 1, c] * frac
        out[:, c] = (1 - mix) * a[:, c] + mix * y
    return out


# ------------------------------------------------------------------ eq3
def _rbj_peaking(f0, gain_db, q, sr):
    A = 10 ** (gain_db / 40.0)
    w0 = 2 * np.pi * f0 / sr
    alpha = np.sin(w0) / (2 * q)
    b0 = 1 + alpha * A
    b1 = -2 * np.cos(w0)
    b2 = 1 - alpha * A
    a0 = 1 + alpha / A
    a1 = -2 * np.cos(w0)
    a2 = 1 - alpha / A
    return np.array([b0, b1, b2]) / a0, np.array([1.0, a1 / a0, a2 / a0])


def _rbj_shelf(f0, gain_db, sr, high=True):
    A = 10 ** (gain_db / 40.0)
    w0 = 2 * np.pi * f0 / sr
    S = 0.9
    alpha = np.sin(w0) / 2 * np.sqrt((A + 1 / A) * (1 / S - 1) + 2)
    cw = np.cos(w0)
    sA = 2 * np.sqrt(A) * alpha
    if high:
        b0 = A * ((A + 1) + (A - 1) * cw + sA)
        b1 = -2 * A * ((A - 1) + (A + 1) * cw)
        b2 = A * ((A + 1) + (A - 1) * cw - sA)
        a0 = (A + 1) - (A - 1) * cw + sA
        a1 = 2 * ((A - 1) - (A + 1) * cw)
        a2 = (A + 1) - (A - 1) * cw - sA
    else:
        b0 = A * ((A + 1) - (A - 1) * cw + sA)
        b1 = 2 * A * ((A - 1) - (A + 1) * cw)
        b2 = A * ((A + 1) - (A - 1) * cw - sA)
        a0 = (A + 1) + (A - 1) * cw + sA
        a1 = -2 * ((A - 1) + (A + 1) * cw)
        a2 = (A + 1) + (A - 1) * cw - sA
    return np.array([b0, b1, b2]) / a0, np.array([1.0, a1 / a0, a2 / a0])


def eq3(a, sr, params, ctx):
    low = _p(params, "low_db", -18, 18, 0.0)
    mid = _p(params, "mid_db", -18, 18, 0.0)
    midf = _p(params, "mid_freq", 250, 6000, 1200.0)
    high = _p(params, "high_db", -18, 18, 0.0)
    if abs(low) < 0.05 and abs(mid) < 0.05 and abs(high) < 0.05:
        return a
    out = a.astype(np.float64)
    b, aa = _rbj_shelf(180.0, low, sr, high=False)
    out = signal.lfilter(b, aa, out, axis=0)
    b, aa = _rbj_peaking(midf, mid, 1.0, sr)
    out = signal.lfilter(b, aa, out, axis=0)
    b, aa = _rbj_shelf(5000.0, high, sr, high=True)
    out = signal.lfilter(b, aa, out, axis=0)
    return out.astype(np.float32)


# ------------------------------------------------------------------ compressor
def compressor(a, sr, params, ctx):
    thr = _p(params, "threshold_db", -50, 0, -18.0)
    ratio = _p(params, "ratio", 1.0, 20.0, 3.0)
    att = _p(params, "attack_ms", 0.5, 200.0, 10.0)
    rel = _p(params, "release_ms", 10.0, 800.0, 120.0)
    makeup = _p(params, "makeup_db", 0.0, 24.0, 0.0)
    if ratio <= 1.01:
        return dsp.gain(a, makeup)
    env_in = np.max(np.abs(a), axis=1).astype(np.float32)
    n = len(env_in)
    blk = 64
    ka = float(np.exp(-blk / (att * 0.001 * sr)))
    kr = float(np.exp(-blk / (rel * 0.001 * sr)))
    env = np.empty(n, dtype=np.float32)
    e = 0.0
    for i in range(0, n, blk):
        k = float(np.max(env_in[i:i + blk]))
        if k > e:
            e = e + (k - e) * (1.0 - ka)
        else:
            e = e + (k - e) * (1.0 - kr)
        env[i:i + blk] = e
    lev_db = 20 * np.log10(np.maximum(env, 1e-7))
    over = np.maximum(0.0, lev_db - thr)
    gr_db = -over * (1.0 - 1.0 / ratio)
    gain = 10 ** ((gr_db + makeup) / 20.0)
    return (a * gain[:, None]).astype(np.float32)


# ------------------------------------------------------------------ limiter
def limiter(a, sr, params, ctx):
    ceil_db = _p(params, "ceiling_db", -12, 0, -1.0)
    rel = _p(params, "release_ms", 5.0, 500.0, 60.0)
    ceil = dsp.db_to_gain(ceil_db)
    pk = np.max(np.abs(a), axis=1).astype(np.float32)
    n = len(pk)
    blk = 32
    kr = float(np.exp(-blk / (rel * 0.001 * sr)))
    env = np.empty(n, dtype=np.float32)
    e = 0.0
    for i in range(0, n, blk):
        k = float(np.max(pk[i:i + blk]))
        e = k if k > e else e + (k - e) * (1.0 - kr)
        env[i:i + blk] = e
    need = np.minimum(1.0, ceil / np.maximum(env, 1e-9))
    return (a * need[:, None]).astype(np.float32)


# ------------------------------------------------------------------ noise gate
def noisegate(a, sr, params, ctx):
    thr = _p(params, "threshold_db", -70, -5, -38.0)
    att = _p(params, "attack_ms", 0.5, 100.0, 3.0)
    rel = _p(params, "release_ms", 10.0, 800.0, 140.0)
    floor_db = _p(params, "floor_db", -80, -6, -50.0)
    thr_lin = dsp.db_to_gain(thr)
    floor = dsp.db_to_gain(floor_db)
    lev = np.max(np.abs(a), axis=1).astype(np.float32)
    win = max(1, int(0.01 * sr))
    k = max(1, len(lev) // win)
    env = np.sqrt(np.mean(lev[: k * win].reshape(k, win).astype(np.float64) ** 2, axis=1))
    env = np.repeat(env, win)
    if len(env) < len(lev):
        env = np.pad(env, (0, len(lev) - len(env)))
    target = np.where(env > thr_lin, 1.0, floor).astype(np.float32)
    n = len(target)
    blk = 64
    ka = float(np.exp(-blk / (att * 0.001 * sr)))
    kr = float(np.exp(-blk / (rel * 0.001 * sr)))
    g = np.empty(n, dtype=np.float32)
    cur = float(target[0])
    for i in range(0, n, blk):
        t = float(target[i])
        if t > cur:
            cur = cur + (t - cur) * (1.0 - ka)
        else:
            cur = cur + (t - cur) * (1.0 - kr)
        g[i:i + blk] = cur
    return (a * g[:, None]).astype(np.float32)


# ------------------------------------------------------------------ saturation
def saturation(a, sr, params, ctx):
    drive = _p(params, "drive_db", 0, 24, 6.0)
    mix = _p(params, "mix", 0, 1, 0.25)
    g = dsp.db_to_gain(drive)
    y = np.tanh(a * g) / max(1.0, np.tanh(g) if g > 3 else 1.0)
    y = y / (np.max(np.abs(y)) + 1e-9) * (np.max(np.abs(a)) + 1e-9)
    return ((1 - mix) * a + mix * y).astype(np.float32)


BUILTIN_PLUGINS = [
    {
        "id": "reverb", "name": "混响 Reverb", "category": "空间", "version": "1.0.0",
        "description": "卷积混响（合成脉冲响应），适合人声与伴奏空间塑造。",
        "params": [D("mix", "湿声比例", 0, 1, 0.01, 0.28), D("decay", "衰减时间", 0.15, 5, 0.05, 1.6, "s"),
                   D("predelay", "预延迟", 0, 0.12, 0.005, 0.02, "s"), D("damping", "高频阻尼", 0, 1, 0.01, 0.45)],
        "process": reverb,
    },
    {
        "id": "delay", "name": "延迟 Delay", "category": "空间", "version": "1.0.0",
        "description": "乒乓反馈延迟。",
        "params": [D("time", "延迟时间", 0.04, 0.9, 0.005, 0.27, "s"), D("feedback", "反馈", 0, 0.88, 0.01, 0.34),
                   D("mix", "湿声比例", 0, 1, 0.01, 0.25)],
        "process": delay,
    },
    {
        "id": "chorus", "name": "合唱 Chorus", "category": "调制", "version": "1.0.0",
        "description": "LFO 调制短延迟，增加声部厚度。",
        "params": [D("rate", "速率", 0.05, 5, 0.01, 0.7, "Hz"), D("depth_ms", "深度", 0.2, 14, 0.1, 4, "ms"),
                   D("delay_ms", "基础延迟", 5, 35, 0.5, 14, "ms"), D("mix", "湿声比例", 0, 1, 0.01, 0.35)],
        "process": chorus,
    },
    {
        "id": "eq3", "name": "三段均衡 EQ", "category": "均衡", "version": "1.0.0",
        "description": "低架 + 中频峰值 + 高架均衡。",
        "params": [D("low_db", "低频", -18, 18, 0.5, 0, "dB"), D("mid_db", "中频", -18, 18, 0.5, 0, "dB"),
                   D("mid_freq", "中频中心", 250, 6000, 10, 1200, "Hz"), D("high_db", "高频", -18, 18, 0.5, 0, "dB")],
        "process": eq3,
    },
    {
        "id": "compressor", "name": "压缩器 Compressor", "category": "动态", "version": "1.0.0",
        "description": "阈值/压缩比/起音/释放/补偿增益。",
        "params": [D("threshold_db", "阈值", -50, 0, 0.5, -18, "dB"), D("ratio", "压缩比", 1, 20, 0.1, 3),
                   D("attack_ms", "起音", 0.5, 200, 0.5, 10, "ms"), D("release_ms", "释放", 10, 800, 5, 120, "ms"),
                   D("makeup_db", "补偿增益", 0, 24, 0.5, 0, "dB")],
        "process": compressor,
    },
    {
        "id": "limiter", "name": "限幅器 Limiter", "category": "动态", "version": "1.0.0",
        "description": "削峰限幅，防止爆音。",
        "params": [D("ceiling_db", "上限", -12, 0, 0.1, -1, "dB"), D("release_ms", "释放", 5, 500, 5, 60, "ms")],
        "process": limiter,
    },
    {
        "id": "noisegate", "name": "噪声门 Gate", "category": "动态", "version": "1.0.0",
        "description": "低电平静音，净化人声底噪与换气间隙。",
        "params": [D("threshold_db", "阈值", -70, -5, 0.5, -38, "dB"), D("floor_db", "关闭衰减", -80, -6, 1, -50, "dB"),
                   D("attack_ms", "起音", 0.5, 100, 0.5, 3, "ms"), D("release_ms", "释放", 10, 800, 5, 140, "ms")],
        "process": noisegate,
    },
    {
        "id": "saturation", "name": "饱和 Saturation", "category": "音色", "version": "1.0.0",
        "description": "tanh 软饱和，增加温暖度与咬字颗粒。",
        "params": [D("drive_db", "驱动", 0, 24, 0.5, 6, "dB"), D("mix", "湿声比例", 0, 1, 0.01, 0.25)],
        "process": saturation,
    },
]
