# -*- coding: utf-8 -*-
"""合唱（Chorus Ensemble）、卡农（Canon）与多声部参数规整 / 确定性随机声部生成。

- 合唱：在主唱之外生成 N-1 个虚拟"歌手"声部，每个声部有随机的时间先后（延迟）、
  音高扰动（音分）、音量扰动、声像展开与可单独设置的八度 / 歌手音色 / 声道。
- 卡农：同一旋律按固定拍数延迟、固定音程依次进入，形成多声部卡农。
"""
import random

MAX_CHORUS_VOICES = 12
MAX_CANON_PARTS = 6


def _cl(v, lo, hi, default=0.0):
    try:
        f = float(v)
    except Exception:
        f = default
    if f != f:  # NaN
        f = default
    return max(lo, min(hi, f))


def _i(v, lo, hi, default=0):
    try:
        n = int(round(float(v)))
    except Exception:
        n = default
    return max(lo, min(hi, n))


def gen_chorus_voices(count, seed, detune, delay, jitter, gain_var, spread):
    """按种子确定性地生成 count-1 个附加声部。"""
    voices = []
    for i in range(1, int(count)):
        r = random.Random((int(seed) * 1000003 + i * 79197 + 17) & 0x7FFFFFFF)

        def rnd(a, b):
            return a + (b - a) * r.random()

        voices.append({
            "octave": 0,
            "detune": round(rnd(-detune, detune), 2),
            "delay": round(max(0.0, delay + rnd(-jitter, jitter)), 1),
            "gain": round(rnd(-gain_var, 0.0), 2),
            "pan": round(rnd(-spread, spread), 3),
            "channel": 0,
            "modelId": "",
            "ttsVoice": "",
        })
    return voices


def norm_voice(v):
    v = v if isinstance(v, dict) else {}
    return {
        "octave": _i(v.get("octave", 0), -2, 2, 0),
        "detune": round(_cl(v.get("detune", 0), -50, 50, 0), 2),
        "delay": round(_cl(v.get("delay", 0), 0, 200, 0), 1),
        "gain": round(_cl(v.get("gain", 0), -18, 12, 0), 2),
        "pan": round(_cl(v.get("pan", 0), -1, 1, 0), 3),
        "channel": _i(v.get("channel", 0), 0, 8, 0),
        "modelId": str(v.get("modelId") or "")[:64],
        "ttsVoice": str(v.get("ttsVoice") or "")[:64],
    }


def norm_chorus(raw):
    c = raw if isinstance(raw, dict) else {}
    enabled = bool(c.get("enabled"))
    count = _i(c.get("count", 4), 1, MAX_CHORUS_VOICES, 4)
    seed = _i(c.get("seed", 7), 0, 2147483647, 7)
    detune = _cl(c.get("detune", 8), 0, 50, 8)
    delay = _cl(c.get("delay", 14), 0, 120, 14)
    jitter = _cl(c.get("jitter", 8), 0, 60, 8)
    gain_var = _cl(c.get("gainVar", 3), 0, 12, 3)
    spread = _cl(c.get("spread", 0.7), 0, 1, 0.7)
    raw_voices = c.get("voices") if isinstance(c.get("voices"), list) else []
    voices = [norm_voice(v) for v in raw_voices[: MAX_CHORUS_VOICES - 1]]
    if not raw_voices and count > 1:
        voices = gen_chorus_voices(count, seed, detune, delay, jitter, gain_var, spread)
    elif count > 1 and len(voices) < count - 1:
        extra = gen_chorus_voices(count, seed, detune, delay, jitter, gain_var, spread)
        voices = voices + extra[len(voices):]
    voices = voices[: max(0, count - 1)]
    # 声部数缺失/为 1 但提供了显式声部时，以声部数为准
    if not c.get("count") and raw_voices:
        count = min(MAX_CHORUS_VOICES, len(voices) + 1)
    return {
        "enabled": enabled,
        "count": count,
        "seed": seed,
        "detune": round(detune, 2),
        "delay": round(delay, 1),
        "jitter": round(jitter, 1),
        "gainVar": round(gain_var, 2),
        "spread": round(spread, 3),
        "voices": voices,
    }


def norm_canon(raw):
    c = raw if isinstance(raw, dict) else {}
    return {
        "enabled": bool(c.get("enabled")),
        "parts": _i(c.get("parts", 3), 2, MAX_CANON_PARTS, 3),
        "delay": round(_cl(c.get("delay", 2.0), 0.25, 16.0, 2.0), 3),
        "interval": _i(c.get("interval", 0), -24, 24, 0),
        "atten": round(_cl(c.get("atten", 3.0), 0.0, 12.0, 3.0), 2),
        "spread": round(_cl(c.get("spread", 0.4), 0.0, 1.0, 0.4), 3),
    }


def canon_parts(canon):
    """返回附加卡农声部 k=1..parts-1 的规格列表。"""
    c = norm_canon(canon)
    if not c["enabled"]:
        return []
    out = []
    for k in range(1, c["parts"]):
        pan = c["spread"] * (1 if k % 2 == 1 else -1) * min(1.0, 0.6 + 0.2 * k)
        out.append({
            "index": k,
            "delay_beats": c["delay"] * k,
            "semis": c["interval"] * k,
            "gain": -c["atten"] * k,
            "pan": pan,
        })
    return out
