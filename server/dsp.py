# -*- coding: utf-8 -*-
"""基础音频 DSP：增益/声像/淡入淡出/裁剪/归一/反转/变调/变速/换气合成/自动伴奏。"""
import numpy as np
from scipy import signal

SR = 44100


def db_to_gain(db):
    return float(10.0 ** (float(db) / 20.0))


def to_stereo(a):
    a = np.asarray(a, dtype=np.float32)
    if a.ndim == 1:
        return np.stack([a, a], axis=1)
    if a.shape[1] == 1:
        return np.repeat(a, 2, axis=1)
    return a


def to_mono(a):
    a = np.asarray(a, dtype=np.float32)
    return a.mean(axis=1) if a.ndim == 2 else a


def peak_db(a):
    p = float(np.max(np.abs(a))) if a.size else 0.0
    return 20.0 * np.log10(max(p, 1e-9))


def rms_db(a):
    r = float(np.sqrt(np.mean(np.square(a, dtype=np.float64)))) if a.size else 0.0
    return 20.0 * np.log10(max(r, 1e-9))


def normalize(a, peak_db_target=-1.0):
    p = float(np.max(np.abs(a))) if a.size else 0.0
    if p < 1e-9:
        return a
    return (a * (db_to_gain(peak_db_target) / p)).astype(np.float32)


def gain(a, db):
    return (a * db_to_gain(db)).astype(np.float32)


def fade(a, sr, fin=0.0, fout=0.0):
    a = np.array(a, dtype=np.float32, copy=True)
    n = len(a)
    ni = min(n, int(max(0.0, fin) * sr))
    no = min(n, int(max(0.0, fout) * sr))
    if ni > 1:
        w = np.linspace(0.0, 1.0, ni, dtype=np.float32)
        a[:ni] = (a[:ni].T * w).T
    if no > 1:
        w = np.linspace(1.0, 0.0, no, dtype=np.float32)
        a[n - no:] = (a[n - no:].T * w).T
    return a


def trim(a, sr, start=0.0, end=None):
    s = max(0, int(float(start) * sr))
    e = len(a) if end is None else min(len(a), int(float(end) * sr))
    if e <= s:
        raise ValueError("裁剪区间为空")
    return a[s:e].astype(np.float32)


def reverse(a):
    return a[::-1].astype(np.float32)


def silence_trim(a, sr, threshold_db=-40.0, pad=0.04):
    m = to_mono(a)
    if not len(m):
        return a
    win = max(1, int(0.02 * sr))
    k = len(m) // win
    if k < 1:
        return a
    env = np.sqrt(np.mean(m[: k * win].reshape(k, win).astype(np.float64) ** 2, axis=1))
    db = 20 * np.log10(np.maximum(env, 1e-9))
    idx = np.where(db > threshold_db)[0]
    if not len(idx):
        return a
    s = max(0, idx[0] * win - int(pad * sr))
    e = min(len(a), (idx[-1] + 1) * win + int(pad * sr))
    return a[s:e].astype(np.float32)


def apply_pan(a, sr, gain_db=0.0, pan=0.0):
    """a: (n,2) 立体声；增益 dB + 等功率声像 pan ∈ [-1,1]。"""
    a = to_stereo(a)
    g = db_to_gain(gain_db)
    p = max(-1.0, min(1.0, float(pan)))
    ang = (p + 1.0) * np.pi / 4.0
    gl = np.cos(ang) * np.sqrt(2.0) * g
    gr = np.sin(ang) * np.sqrt(2.0) * g
    out = np.empty_like(a)
    out[:, 0] = a[:, 0] * gl
    out[:, 1] = a[:, 1] * gr
    return out


def soft_limit(a, ceiling=0.97):
    p = float(np.max(np.abs(a))) if a.size else 0.0
    if p > ceiling:
        a = a * (ceiling / p)
    return a.astype(np.float32)


def _resample_check(sr):
    return sr


def pitch_shift(a, sr, semitones, res_type="kaiser_best"):
    """变调不变速（相位声码器），逐声道处理（支持 1..8 声道）。"""
    st = float(semitones)
    a = np.asarray(a, dtype=np.float32)
    if abs(st) < 1e-4:
        return a.astype(np.float32)
    import librosa
    mono_in = a.ndim == 1
    x = a[:, None] if mono_in else a
    out = np.empty_like(x)
    for c in range(x.shape[1]):
        y = librosa.effects.pitch_shift(x[:, c].astype(np.float32), sr=sr, n_steps=st, res_type=res_type).astype(np.float32)
        if len(y) >= len(x):
            out[:, c] = y[: len(x)]
        else:
            out[:, c] = np.pad(y, (0, len(x) - len(y)))
    return out[:, 0] if mono_in else out


def time_stretch(a, sr, rate):
    """变速不变调（rate>1 更快），逐声道处理。"""
    r = float(rate)
    if r <= 0:
        raise ValueError("rate 必须大于 0")
    a = np.asarray(a, dtype=np.float32)
    if abs(r - 1.0) < 1e-4:
        return a.astype(np.float32)
    import librosa
    mono_in = a.ndim == 1
    x = a[:, None] if mono_in else a
    out = np.zeros((max(1, int(round(len(x) / r))), x.shape[1]), dtype=np.float32)
    for c in range(x.shape[1]):
        y = librosa.effects.time_stretch(x[:, c].astype(np.float32), rate=r)
        out[:, c] = y[: len(out)] if len(y) >= len(out) else np.pad(y, (0, len(out) - len(y)))
    return out[:, 0] if mono_in else out


# ================================================================== 多声道 / 空间 / 扩展效果（v0.4）
def _as2d(a):
    a = np.asarray(a, dtype=np.float32)
    return a[:, None] if a.ndim == 1 else a


def _sosfilt(a, sos):
    x = _as2d(a)
    y = signal.sosfilt(sos, x.astype(np.float64), axis=0).astype(np.float32)
    return y[:, 0] if np.asarray(a).ndim == 1 else y


def highpass(a, sr, freq=80.0, order=2):
    f = max(10.0, min(sr * 0.45, float(freq)))
    return _sosfilt(a, signal.butter(int(order), f, btype="high", fs=sr, output="sos"))


def lowpass(a, sr, freq=8000.0, order=2):
    f = max(20.0, min(sr * 0.45, float(freq)))
    return _sosfilt(a, signal.butter(int(order), f, btype="low", fs=sr, output="sos"))


def bandpass(a, sr, freq=1000.0, q=1.0, gain_db=0.0):
    f = max(20.0, min(sr * 0.45, float(freq)))
    qv = max(0.1, min(20.0, float(q)))
    bw = f / qv
    lo = max(10.0, f - bw / 2.0)
    hi = min(sr * 0.45, max(lo + 20.0, f + bw / 2.0))
    y = _sosfilt(a, signal.butter(2, [lo, hi], btype="band", fs=sr, output="sos"))
    return (y * db_to_gain(gain_db)).astype(np.float32)


def notch(a, sr, freq=1000.0, q=4.0):
    f = max(20.0, min(sr * 0.45, float(freq)))
    qv = max(0.2, min(30.0, float(q)))
    b, aa = signal.iirnotch(f, qv, fs=sr)
    x = _as2d(a)
    y = signal.filtfilt(b, aa, x.astype(np.float64), axis=0).astype(np.float32)
    return y[:, 0] if np.asarray(a).ndim == 1 else y


def bass_treble(a, sr, bass_db=0.0, treble_db=0.0):
    """低架 / 高架均衡（用分频混合近似，稳定且支持任意声道）。"""
    x = _as2d(a)
    low = signal.sosfilt(signal.butter(2, 220.0, btype="low", fs=sr, output="sos"), x.astype(np.float64), axis=0).astype(np.float32)
    high = signal.sosfilt(signal.butter(2, 3500.0, btype="high", fs=sr, output="sos"), x.astype(np.float64), axis=0).astype(np.float32)
    y = x + (db_to_gain(bass_db) - 1.0) * low + (db_to_gain(treble_db) - 1.0) * high
    y = y.astype(np.float32)
    return y[:, 0] if np.asarray(a).ndim == 1 else y


def invert(a):
    return (-np.asarray(a, dtype=np.float32)).astype(np.float32)


def rms_normalize(a, sr, target_db=-16.0):
    x = _as2d(a)
    r = float(np.sqrt(np.mean(np.square(x, dtype=np.float64)) + 1e-12))
    if r < 1e-7:
        return np.asarray(a, dtype=np.float32)
    return (x * (db_to_gain(target_db) / r)).astype(np.float32)


def tremolo(a, sr, rate=4.0, depth=0.5):
    x = _as2d(a)
    t = np.arange(len(x), dtype=np.float32) / sr
    mod = 1.0 - float(depth) * 0.5 * (1.0 - np.cos(2 * np.pi * max(0.1, float(rate)) * t))
    return (x * mod[:, None]).astype(np.float32)


def echo(a, sr, delay=0.28, feedback=0.35, mix=0.3):
    """立体声乒乓回声（多声道时只作用于前两声道，其余原样）。"""
    x = _as2d(a).copy()
    n = len(x)
    d = max(1, int(float(delay) * sr))
    fb = max(0.0, min(0.9, float(feedback)))
    mx = max(0.0, min(1.0, float(mix)))
    wet = np.zeros((n, 2), dtype=np.float32)
    src = x[:, :2].mean(axis=1) if x.shape[1] >= 2 else x[:, 0]
    for rep in range(1, 6):
        shift = d * rep
        if shift >= n:
            break
        seg = src[: n - shift] * (fb ** (rep - 1))
        ch = rep % 2
        wet[shift:, ch] += seg
        if rep % 2 == 0:
            wet[shift:, 1 - ch] += seg * 0.35
    if x.shape[1] == 1:
        x[:, 0] = (1 - mx) * x[:, 0] + mx * wet.mean(axis=1)
    else:
        x[:, :2] = (1 - mx) * x[:, :2] + mx * wet
    return x.astype(np.float32)


def distortion(a, sr, drive_db=12.0, mix=0.5):
    x = _as2d(a)
    g = db_to_gain(float(drive_db))
    y = np.tanh(x * g) / max(1.0, np.tanh(g) if g > 3 else 1.0)
    pk = float(np.max(np.abs(x))) if x.size else 0.0
    if pk > 1e-9:
        y = y / (float(np.max(np.abs(y))) + 1e-9) * pk
    out = ((1 - float(mix)) * x + float(mix) * y).astype(np.float32)
    return out


def declick(a, sr, strength=0.5):
    """简易去爆音：对 3 点中值滤波后的尖峰按强度替换。"""
    x = _as2d(a).astype(np.float32)
    if len(x) < 5:
        return x
    k = 3
    pad = np.pad(x, ((k, k), (0, 0)), mode="edge")
    med = np.median(np.stack([pad[i:i + len(x)] for i in range(2 * k + 1)], axis=0), axis=0)
    diff = np.abs(x - med)
    thr = float(np.percentile(diff, 99.0)) + 1e-6
    w = np.clip((diff - thr * 0.5) / (thr + 1e-9), 0.0, 1.0) * float(strength)
    return (x * (1 - w) + med * w).astype(np.float32)


def virtual_pos(a, sr, x=0.0, y=0.0):
    """虚拟位置：x ∈ [-1,1] 左右偏移；y ∈ [0,1] 前后深度（距离衰减 + 空气吸收低通 + 早期反射）。"""
    x = max(-1.0, min(1.0, float(x or 0.0)))
    y = max(0.0, min(1.0, float(y or 0.0)))
    arr = np.asarray(a, dtype=np.float32)
    if arr.ndim == 1:
        arr = np.stack([arr, arr], axis=1)
    if arr.shape[1] != 2:
        g = db_to_gain(-7.0 * (y ** 1.4)) if y > 1e-3 else 1.0
        return (arr * g).astype(np.float32) if y > 1e-3 else arr.astype(np.float32)
    out = arr.astype(np.float32)
    if abs(x) > 1e-3:
        out = apply_pan(out, sr, 0.0, x * 0.9)
    if y > 1e-3:
        out = (out * db_to_gain(-7.0 * (y ** 1.4))).astype(np.float32)
        fc = max(1100.0, 15000.0 * (1.0 - y) ** 1.8 + 1100.0)
        sos = signal.butter(2, fc, btype="low", fs=sr, output="sos")
        out = signal.sosfilt(sos, out.astype(np.float64), axis=0).astype(np.float32)
        d_l = int((0.012 + 0.030 * y) * sr * (1.0 + max(0.0, x) * 0.9))
        d_r = int((0.012 + 0.030 * y) * sr * (1.0 + max(0.0, -x) * 0.9))
        refl = np.zeros_like(out)
        k = 0.24 * y
        if 0 < d_l < len(out):
            refl[d_l:, 0] += out[:-d_l, 0] * k
        if 0 < d_r < len(out):
            refl[d_r:, 1] += out[:-d_r, 1] * k
        out = (out + refl).astype(np.float32)
    return out


# ---------------------------------------------------------------- 区间编辑（Audacity 风格选区操作）
def _bounds(a, sr, start, end):
    n = len(a)
    s = max(0, min(n, int(round(float(start or 0) * sr))))
    e = n if end is None else max(0, min(n, int(round(float(end) * sr))))
    return s, max(s, e)


def delete_range(a, sr, start=0.0, end=None):
    s, e = _bounds(a, sr, start, end)
    if e <= s:
        raise ValueError("选区为空")
    return np.concatenate([a[:s], a[e:]], axis=0).astype(np.float32)


def silence_range(a, sr, start=0.0, end=None):
    s, e = _bounds(a, sr, start, end)
    if e <= s:
        raise ValueError("选区为空")
    y = np.array(a, dtype=np.float32, copy=True)
    y[s:e] = 0.0
    return y


def gain_range(a, sr, start=0.0, end=None, db=0.0):
    s, e = _bounds(a, sr, start, end)
    if e <= s:
        raise ValueError("选区为空")
    y = np.array(a, dtype=np.float32, copy=True)
    y[s:e] = y[s:e] * db_to_gain(float(db))
    return y


def insert_silence(a, sr, at=0.0, dur=1.0):
    n = len(a)
    i = max(0, min(n, int(round(float(at) * sr))))
    k = max(1, int(round(float(dur) * sr)))
    x = _as2d(a)
    sil = np.zeros((k, x.shape[1]), dtype=np.float32)
    y = np.concatenate([x[:i], sil, x[i:]], axis=0)
    return y[:, 0] if np.asarray(a).ndim == 1 else y


def insert_audio(a, sr, src, at=0.0, src_start=0.0, src_end=None, gain_db=0.0, mode="insert"):
    """在 at 秒处插入/覆盖另一段音频（粘贴）。多声道时按最大声道数对齐。"""
    x = _as2d(a).astype(np.float32)
    y = _as2d(src).astype(np.float32) * db_to_gain(float(gain_db))
    s, e = _bounds(y, sr, src_start, src_end)
    seg = y[s:e]
    if not len(seg):
        raise ValueError("粘贴源区间为空")
    ch = max(x.shape[1], seg.shape[1])
    if x.shape[1] < ch:
        x = np.concatenate([x, np.repeat(x[:, -1:], ch - x.shape[1], axis=1)], axis=1)
    if seg.shape[1] < ch:
        seg = np.concatenate([seg, np.repeat(seg[:, -1:], ch - seg.shape[1], axis=1)], axis=1)
    i = max(0, min(len(x), int(round(float(at) * sr))))
    if mode == "overwrite":
        out = x.copy()
        m = min(len(seg), len(out) - i)
        out[i:i + m] = seg[:m]
        return out
    out = np.concatenate([x[:i], seg, x[i:]], axis=0)
    return out


def make_breath(duration=0.3, strength=1.0, sr=SR, seed=None):
    """合成吸气声（带通噪声 + 平滑包络），返回单声道 float32，幅度约 0.06*strength。"""
    dur = max(0.06, min(0.8, float(duration)))
    n = max(64, int(dur * sr))
    rng = np.random.default_rng(seed) if seed is not None else np.random.default_rng()
    noise = rng.standard_normal(n).astype(np.float32)
    sos = signal.butter(2, [450, 4200], btype="band", fs=sr, output="sos")
    y = signal.sosfilt(sos, noise).astype(np.float32)
    t = np.arange(n, dtype=np.float32) / sr
    env = np.clip(t / (0.55 * dur), 0.0, 1.0) ** 1.5 * np.exp(-np.maximum(0.0, t - 0.55 * dur) / (0.28 * dur))
    y *= env
    pk = float(np.max(np.abs(y))) + 1e-9
    return (y / pk * 0.06 * float(strength)).astype(np.float32)


def estimate_bpm(a, sr=SR):
    import librosa
    m = to_mono(a)
    if len(m) < sr:
        return 0.0
    try:
        tempo = librosa.beat.beat_track(y=m.astype(np.float32), sr=sr)[0]
        t = float(np.atleast_1d(tempo)[0])
        if 40 <= t <= 220:
            return round(t, 1)
    except Exception:
        pass
    return 0.0


def estimate_key(notes):
    """根据音符音高分布估计调性：返回 (tonic_pc, mode, key_name, chords)。"""
    names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
    maj = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
    mino = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])
    chroma = np.zeros(12)
    for n in notes:
        chroma[int(n["pitch"]) % 12] += float(n.get("dur", 0.5))
    if chroma.sum() <= 0:
        return 0, "major", "C 大调", []
    best = (-1e9, 0, "major")
    for tonic in range(12):
        c = np.roll(chroma, -tonic)
        for mode, prof in (("major", maj), ("minor", mino)):
            s = float(np.corrcoef(c, prof)[0, 1])
            if s > best[0]:
                best = (s, tonic, mode)
    _, tonic, mode = best
    if mode == "major":
        prog = [0, 7, 9, 5]  # I V vi IV
        quals = ["", "", "m", ""]
    else:
        prog = [0, 8, 3, 10]  # i VI III VII
        quals = ["m", "", "", ""]
    chords = []
    for deg, q in zip(prog, quals):
        root = (tonic + deg) % 12
        pcs = [root, (root + (3 if q == "m" else 4)) % 12, (root + 7) % 12]
        chords.append({"root": root, "pcs": pcs, "name": names[root] + q})
    return tonic, mode, f"{names[tonic]} {'大调' if mode == 'major' else '小调'}", chords


def make_accompaniment(notes, duration, bpm=84.0, sr=SR):
    """根据旋律音符生成简单对应伴奏（和弦铺底 + 低音），返回 (stereo float32, info)。

    notes 为秒制：[{start(sec), dur(sec), pitch}]；duration 为总时长（秒）。
    """
    tonic, mode, key_name, chords = estimate_key(notes)
    beat = 60.0 / max(40.0, float(bpm))
    total = max(2.0, float(duration))
    n = int(total * sr) + 1
    out = np.zeros((n, 2), dtype=np.float32)
    t_all = np.arange(n, dtype=np.float32) / sr

    # 每两拍换一次和弦，循环进行
    step = 4 * beat  # 一小节 4 拍一个和弦（更稳）
    n_bars = int(np.ceil(total / step))
    prog_used = []
    for b in range(n_bars):
        ch = chords[b % len(chords)]
        prog_used.append(ch["name"])
        t0 = b * step
        t1 = min(total + 0.6, (b + 1) * step + 0.35)
        i0 = int(t0 * sr)
        i1 = min(n, int(t1 * sr))
        if i1 <= i0:
            continue
        t = np.arange(i1 - i0, dtype=np.float32) / sr
        dur_local = (i1 - i0) / sr
        env = np.ones_like(t)
        att = min(0.25, dur_local * 0.3)
        rel = min(0.5, dur_local * 0.35)
        env = np.clip(t / att, 0, 1) * np.clip((dur_local - t) / rel, 0, 1)
        env = env ** 1.3
        seg = np.zeros((i1 - i0, 2), dtype=np.float32)
        # 和弦铺底：中央 C 附近两个八度
        for pc in ch["pcs"]:
            for octv in (3, 4):
                midi = 12 * (octv + 1) + pc
                if midi < 48 or midi > 79:
                    continue
                f = 440.0 * 2 ** ((midi - 69) / 12.0)
                for chn, det in ((0, 0.998), (1, 1.002)):
                    ph = 2 * np.pi * f * det * t
                    w = np.sin(ph) + 0.28 * np.sin(2 * ph) + 0.1 * np.sin(3 * ph)
                    seg[:, chn] += (w * 0.028 * env).astype(np.float32)
        # 低音：根音低八度
        root = ch["root"]
        bass_midi = 36 + root
        if bass_midi < 40:
            bass_midi += 12
        fb = 440.0 * 2 ** ((bass_midi - 69) / 12.0)
        phb = 2 * np.pi * fb * t
        wb = np.sin(phb) + 0.35 * np.sin(2 * phb)
        seg[:, 0] += (wb * 0.07 * env).astype(np.float32)
        seg[:, 1] += (wb * 0.07 * env).astype(np.float32)
        out[i0:i1] += seg

    # 轻微立体声空间感（简单的短延迟）
    delay = int(0.014 * sr)
    out[delay:, 0] += 0.16 * out[:-delay, 1] if n > delay else 0
    out[delay:, 1] += 0.16 * out[:-delay, 0] if n > delay else 0
    out = fade(out[: int(total * sr)], sr, fin=0.05, fout=0.5)
    out = normalize(out, -8.0)
    info = {"bpm": float(bpm), "key": key_name, "tonic": tonic, "mode": mode, "chords": prog_used[:8], "duration": round(len(out) / sr, 3)}
    return out.astype(np.float32), info


# ================================================================== v0.6：Audacity 风格（包络 / 手绘波形 / 信号生成）
def envelope(a, sr, points=None):
    """分段线性增益包络（Audacity Envelope 工具）。
    points: [[t_sec, gain], ...]，gain 建议 0..2（0 = 静音，1 = 原音量）。
    首个点之前取首点增益，末点之后取末点增益；时间单位秒。"""
    x = _as2d(a).astype(np.float32)
    n = len(x)
    if n == 0:
        return x
    pts = []
    for p in sorted(points or [], key=lambda z: (float(z[0]) if isinstance(z, (list, tuple)) and z else 0.0)):
        try:
            t = max(0.0, float(p[0]))
            g = max(0.0, min(2.0, float(p[1])))
        except Exception:
            continue
        pts.append((t, g))
    if not pts:
        return x
    t = np.arange(n, dtype=np.float64) / float(sr)
    ts = np.array([q[0] for q in pts], dtype=np.float64)
    gs = np.array([q[1] for q in pts], dtype=np.float64)
    g = np.interp(t, ts, gs)
    return (x * g[:, None].astype(np.float32)).astype(np.float32)


def draw_wave(a, sr, points=None):
    """手绘波形幅度（Audacity Draw 工具）：points: [[t_sec, amp 0..1], ...]。
    把每个时间点对应的局部包络缩放到 amp，点与点之间线性过渡（自动平滑，不改变声道数）。"""
    x = _as2d(a).astype(np.float32)
    n = len(x)
    if n == 0:
        return x
    pts = []
    for p in sorted(points or [], key=lambda z: (float(z[0]) if isinstance(z, (list, tuple)) and z else 0.0)):
        try:
            t = max(0.0, float(p[0]))
            amp = max(0.0, min(1.0, float(p[1])))
        except Exception:
            continue
        pts.append((t, amp))
    if not pts:
        return x
    t = np.arange(n, dtype=np.float64) / float(sr)
    ts = np.array([q[0] for q in pts], dtype=np.float64)
    amps = np.array([q[1] for q in pts], dtype=np.float64)
    target = np.interp(t, ts, amps)
    # 局部峰值包络（20ms 窗口）
    m = np.max(np.abs(x), axis=1).astype(np.float64)
    step = max(1, int(0.02 * sr))
    centers = np.arange(0, n, step)
    if len(centers) == 0:
        centers = np.array([0])
    env = np.array([float(np.max(m[c:min(n, c + step)])) if c < n else 0.0 for c in centers])
    if len(env) > 1:
        k3 = np.ones(3, dtype=np.float64) / 3.0
        env = np.convolve(env, k3, mode="same")
    env = np.interp(np.arange(n), centers, env)
    env = np.maximum(env, 1e-4)
    gain_curve = np.clip(target / env, 0.0, 80.0)
    # 平滑增益曲线，避免削波与爆音
    if n > 64:
        gk = max(3, int(0.008 * sr))
        if gk % 2 == 0:
            gk += 1
        if gk < n:
            ker = np.hanning(gk + 2)[1:-1]
            ker /= ker.sum()
            gain_curve = np.convolve(gain_curve, ker, mode="same")
    y = x * gain_curve[:, None].astype(np.float32)
    return np.clip(y, -1.0, 1.0).astype(np.float32)


def _gen_finish(y, channels=1):
    y = np.asarray(y, dtype=np.float32)
    ch = max(1, min(8, int(channels or 1)))
    if y.ndim == 1:
        y = np.repeat(y[:, None], ch, axis=1)
    elif y.shape[1] != ch:
        if ch == 1:
            y = y.mean(axis=1, keepdims=True)
        elif y.shape[1] == 1:
            y = np.repeat(y, ch, axis=1)
        else:
            y = np.repeat(y[:, :1], ch, axis=1)
    return np.clip(y, -1.0, 1.0).astype(np.float32)


def _gen_axes(dur, sr=SR):
    n = max(1, int(round(max(0.01, float(dur)) * sr)))
    t = np.arange(n, dtype=np.float64) / float(sr)
    return t, n


def _gen_fades(y, sr, fin=0.01, fout=0.01):
    n = len(y)
    ki = min(n // 2, int(fin * sr))
    ko = min(n // 2, int(fout * sr))
    if ki > 1:
        y[:ki] *= np.linspace(0.0, 1.0, ki)
    if ko > 1:
        y[-ko:] *= np.linspace(1.0, 0.0, ko)
    return y


def gen_silence(sr=SR, dur=5.0, channels=1):
    t, n = _gen_axes(dur, sr)
    return np.zeros((n, max(1, min(8, int(channels or 1)))), dtype=np.float32)


def gen_tone(sr=SR, dur=3.0, freq=440.0, wave="sine", amp=0.8, channels=1):
    t, n = _gen_axes(dur, sr)
    f = max(20.0, min(20000.0, float(freq)))
    ph = 2.0 * np.pi * f * t
    w = str(wave or "sine").lower()
    if w == "square":
        y = np.sign(np.sin(ph))
    elif w in ("saw", "sawtooth"):
        y = 2.0 * ((f * t) % 1.0) - 1.0
    elif w == "triangle":
        y = 2.0 * np.abs(2.0 * ((f * t) % 1.0) - 1.0) - 1.0
    else:
        y = np.sin(ph)
    y = y * max(0.0, min(1.0, float(amp)))
    y = _gen_fades(y, sr)
    return _gen_finish(y, channels)


def gen_chirp(sr=SR, dur=5.0, f0=220.0, f1=1760.0, wave="sine", amp=0.8, channels=1):
    t, n = _gen_axes(dur, sr)
    T = max(0.01, float(dur))
    f0 = max(20.0, min(20000.0, float(f0)))
    f1 = max(20.0, min(20000.0, float(f1)))
    phase = 2.0 * np.pi * (f0 * t + (f1 - f0) * t * t / (2.0 * T))
    w = str(wave or "sine").lower()
    y = (2.0 * ((phase / (2.0 * np.pi)) % 1.0) - 1.0) if w in ("saw", "sawtooth") else np.sin(phase)
    y = y * max(0.0, min(1.0, float(amp)))
    y = _gen_fades(y, sr)
    return _gen_finish(y, channels)


def gen_noise(sr=SR, dur=3.0, kind="white", amp=0.5, channels=1, seed=None):
    t, n = _gen_axes(dur, sr)
    rng = np.random.default_rng(None if seed in (None, "") else int(seed))
    k = str(kind or "white").lower()
    w = rng.standard_normal(n)
    if k in ("pink", "brown", "brownian"):
        sp = np.fft.rfft(w)
        freqs = np.fft.rfftfreq(n, 1.0 / sr)
        freqs[0] = freqs[1] if len(freqs) > 1 else 1.0
        sp = sp / (np.sqrt(freqs) if k == "pink" else freqs)
        y = np.fft.irfft(sp, n=n)
    else:
        y = w
    y = y / (float(np.max(np.abs(y))) + 1e-9) * max(0.0, min(1.0, float(amp)))
    y = _gen_fades(y, sr)
    return _gen_finish(y, channels)


_DTMF_LOW = {"1": 697, "2": 697, "3": 697, "4": 770, "5": 770, "6": 770, "7": 852, "8": 852, "9": 852,
             "*": 941, "0": 941, "#": 941, "A": 697, "B": 770, "C": 852, "D": 941}
_DTMF_HIGH = {"1": 1209, "2": 1336, "3": 1477, "4": 1209, "5": 1336, "6": 1477, "7": 1209, "8": 1336, "9": 1477,
              "*": 1209, "0": 1336, "#": 1477, "A": 1633, "B": 1633, "C": 1633, "D": 1633}


def gen_dtmf(sr=SR, digits="1234567890", digit_ms=120.0, gap_ms=60.0, amp=0.7):
    import re as _re
    ds = _re.sub(r"[^0-9A-D*#]", "", str(digits or "").upper()) or "123"
    dms = max(30.0, min(2000.0, float(digit_ms)))
    gms = max(0.0, min(2000.0, float(gap_ms)))
    a = max(0.0, min(1.0, float(amp))) * 0.5
    segs = []
    for chd in ds:
        fl = _DTMF_LOW.get(chd); fh = _DTMF_HIGH.get(chd)
        if not fl:
            continue
        t, n = _gen_axes(dms / 1000.0, sr)
        y = (np.sin(2 * np.pi * fl * t) + np.sin(2 * np.pi * fh * t)) * a
        y = _gen_fades(y, sr, 0.004, 0.004)
        segs.append(y)
        g = int(round(gms / 1000.0 * sr))
        if g > 0:
            segs.append(np.zeros(g, dtype=np.float64))
    if not segs:
        segs = [np.zeros(int(0.1 * sr))]
    return _gen_finish(np.concatenate(segs), 1)


def gen_rhythm(sr=SR, bpm=120.0, bars=2, beats_per_bar=4, amp=0.8, channels=1):
    bpm = max(30.0, min(300.0, float(bpm)))
    bars = max(1, min(64, int(bars)))
    bpb = max(1, min(16, int(beats_per_bar)))
    beats = bars * bpb
    beat_sec = 60.0 / bpm
    total = beats * beat_sec
    n = int(round(total * sr)) + 1
    y = np.zeros(n, dtype=np.float64)
    a = max(0.0, min(1.0, float(amp)))
    for i in range(beats):
        accent = (i % bpb) == 0
        f = 1320.0 if accent else 880.0
        d = 0.055 if accent else 0.035
        m = int(d * sr)
        t = np.arange(m, dtype=np.float64) / sr
        click = np.sin(2 * np.pi * f * t) * np.exp(-t * (60.0 if accent else 85.0)) * (1.0 if accent else 0.6)
        s = int(round(i * beat_sec * sr))
        e = min(n, s + m)
        y[s:e] += click[: e - s] * a
    y = _gen_fades(y, sr, 0.002, 0.01)
    return _gen_finish(np.clip(y, -1.0, 1.0), channels)


def gen_pluck(sr=SR, dur=2.0, freq=220.0, amp=0.8, channels=1):
    t, n = _gen_axes(dur, sr)
    f = max(30.0, min(8000.0, float(freq)))
    a = max(0.0, min(1.0, float(amp)))
    y = np.zeros(n, dtype=np.float64)
    for k in range(1, 9):
        if k * f > sr * 0.45:
            break
        dec = 5.5 + k * 2.2
        y += (np.sin(2 * np.pi * k * f * t) / (k ** 1.15)) * np.exp(-t * dec)
    peak = float(np.max(np.abs(y))) or 1.0
    y = y / peak * a
    y = _gen_fades(y, sr, 0.002, 0.02)
    return _gen_finish(y, channels)

# ================================================================== v0.7：动态 / 空间 / 调制效果
def _one_pole(sig, sr, sec):
    c = float(np.exp(-1.0 / max(1e-4, sr * max(0.0001, sec))))
    return signal.lfilter([1.0 - c], [1.0, -c], np.asarray(sig, dtype=np.float64))


def compressor(a, sr, threshold_db=-18.0, ratio=4.0, attack_ms=8.0, release_ms=120.0, makeup_db=0.0):
    """前馈压缩器：10 ms 滑动 RMS 检波 → 阈值 / 压缩比 → 快启慢放平滑 → 补偿增益。保留多声道。"""
    x = _as2d(a).astype("float64")
    n = len(x)
    if n == 0:
        return x.astype("float32")
    p = np.mean(x * x, axis=1)
    win = max(1, int(sr * 0.01))
    cs = np.concatenate([[0.0], np.cumsum(p)])
    idx = np.arange(n)
    lo = np.maximum(0, idx - win // 2)
    hi = np.minimum(n, idx + win // 2 + 1)
    ms = (cs[hi] - cs[lo]) / np.maximum(1, hi - lo)
    lev_db = 10.0 * np.log10(ms + 1e-12)
    thr = float(threshold_db)
    ratio = max(1.0, float(ratio))
    gr_db = np.minimum(0.0, (thr - lev_db) * (1.0 - 1.0 / ratio))
    atk = max(0.1, float(attack_ms)) / 1000.0
    rel = max(1.0, float(release_ms)) / 1000.0
    gr = np.minimum(_one_pole(gr_db, sr, atk), _one_pole(gr_db, sr, rel))
    gain = 10.0 ** ((gr + float(makeup_db)) / 20.0)
    y = x * gain[:, None]
    return soft_limit(y, 0.99).astype("float32")


def limiter(a, sr, ceiling_db=-1.0, release_ms=60.0):
    """峰值限幅器：瞬时限幅到 ceiling，释放平滑；保留多声道。"""
    x = _as2d(a).astype("float64")
    n = len(x)
    if n == 0:
        return x.astype("float32")
    ceil = max(0.01, min(1.0, float(db_to_gain(float(ceiling_db)))))
    peak = np.max(np.abs(x), axis=1)
    env = np.maximum(peak, _one_pole(peak, sr, max(1.0, float(release_ms)) / 1000.0))
    gain = np.minimum(1.0, ceil / np.maximum(env, 1e-9))
    return (x * gain[:, None]).astype("float32")


def reverb(a, sr, room=0.6, damp=0.4, wet=0.25, predelay_ms=20.0):
    """算法混响：合成指数衰减噪声脉冲响应（随 room 变长、damp 低通衰减）+ FFT 卷积；保留声道数。"""
    x = _as2d(a).astype("float64")
    n, ch = x.shape
    if n == 0:
        return x.astype("float32")
    room = max(0.0, min(1.0, float(room)))
    damp = max(0.0, min(1.0, float(damp)))
    wet = max(0.0, min(1.0, float(wet)))
    pre = max(0, int(sr * max(0.0, float(predelay_ms)) / 1000.0))
    ir_len = int(sr * (0.25 + 1.9 * room))
    rng = np.random.RandomState(20261216)
    noise = rng.randn(ir_len)
    t = np.arange(ir_len, dtype="float64") / sr
    decay = np.exp(-t * (6.9 / (0.25 + 1.4 * room)))
    ir = noise * decay
    fc = max(400.0, 14000.0 * (1.0 - damp * 0.85))
    sos = signal.butter(2, fc, btype="low", fs=sr, output="sos")
    ir = signal.sosfilt(sos, ir)
    ir[: max(1, int(sr * 0.002))] *= np.linspace(0.0, 1.0, max(1, int(sr * 0.002)))
    energy = float(np.sqrt(np.sum(ir * ir))) or 1.0
    ir = ir / energy
    out = np.zeros((n, ch), dtype="float64")
    for c in range(ch):
        src = x[:, c]
        if pre > 0:
            src2 = np.concatenate([np.zeros(pre), src])[:n]
        else:
            src2 = src
        tail = signal.fftconvolve(src2, ir, mode="full")[:n]
        out[:, c] = (1.0 - wet) * x[:, c] + wet * tail
    return soft_limit(out, 0.99).astype("float32")


def chorus(a, sr, rate=0.8, depth_ms=4.0, mix=0.5, voices=2):
    """合唱效果：LFO 调制延迟的多个声部叠加干声（立体声左右 LFO 相位错开）；保留声道数。"""
    x = _as2d(a).astype("float64")
    n, ch = x.shape
    if n < 8:
        return x.astype("float32")
    rate = max(0.05, min(8.0, float(rate)))
    depth = max(0.2, min(12.0, float(depth_ms))) * sr / 1000.0
    mix = max(0.0, min(1.0, float(mix)))
    k = max(1, min(6, int(voices)))
    base = 12.0 * sr / 1000.0
    out = np.zeros((n, ch), dtype="float64")
    t = np.arange(n, dtype="float64") / sr
    for c in range(ch):
        src = x[:, c]
        phase0 = 0.5 * np.pi * c
        acc = np.zeros(n, dtype="float64")
        for v in range(k):
            lfo = np.sin(2 * np.pi * rate * t + phase0 + (2 * np.pi / k) * v)
            delay = base + depth * (1.0 + lfo) * 0.5 + v * 1.7 * sr / 1000.0
            pos = np.arange(n, dtype="float64") - delay
            pos = np.clip(pos, 0.0, n - 1.001)
            i0 = np.floor(pos).astype(np.int64)
            frac = pos - i0
            s = src[i0] * (1.0 - frac) + src[np.minimum(i0 + 1, n - 1)] * frac
            acc += s
        acc /= k
        out[:, c] = (1.0 - mix) * src + mix * acc
    return out.astype("float32")


def stereo_width(a, sr, width=1.5):
    """立体声宽度（中/侧 M/S）：<1 收窄、>1 展宽；单声道会先复制成立体声。保留声道数。"""
    x = _as2d(a).astype("float64")
    n, ch = x.shape
    if ch == 1:
        mid = x[:, 0]
        return np.stack([mid, mid], axis=1).astype("float32")
    out = x.copy()
    w = max(0.0, min(4.0, float(width)))
    mid = (x[:, 0] + x[:, 1]) * 0.5
    side = (x[:, 0] - x[:, 1]) * 0.5 * w
    out[:, 0] = mid + side
    out[:, 1] = mid - side
    return np.clip(out, -1.0, 1.0).astype("float32")


def vibrato(a, sr, rate=5.5, depth_cents=30.0, mix=1.0):
    """音高颤动（调制延迟）：rate 频率，depth_cents 音分深度，mix 干湿比；保留多声道。"""
    x = _as2d(a).astype("float64")
    n, ch = x.shape
    if n < 8:
        return x.astype("float32")
    rate = max(0.5, min(14.0, float(rate)))
    cents = max(0.0, min(300.0, float(depth_cents)))
    mix = max(0.0, min(1.0, float(mix)))
    t = np.arange(n, dtype="float64") / sr
    base = 8.0 * sr / 1000.0
    delta = (cents / 1200.0) * (sr / (2 * np.pi * rate))
    out = np.zeros((n, ch), dtype="float64")
    for c in range(ch):
        src = x[:, c]
        delay = base + delta * np.sin(2 * np.pi * rate * t)
        pos = np.arange(n, dtype="float64") - delay
        pos = np.clip(pos, 0.0, n - 1.001)
        i0 = np.floor(pos).astype(np.int64)
        frac = pos - i0
        s = src[i0] * (1.0 - frac) + src[np.minimum(i0 + 1, n - 1)] * frac
        out[:, c] = (1.0 - mix) * src + mix * s
    return out.astype("float32")
