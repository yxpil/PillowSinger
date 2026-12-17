# -*- coding: utf-8 -*-
"""演唱技巧与唱法预设（v0.5）。

- STYLES：14 种唱法预设（颤音深度 / 频率 / 起振延迟、起音释放、频谱倾斜、共振峰偏移、
  气声（非周期性）、呼吸噪声、驱动、起音滑入、哭腔起伏、嗓音抖动）。
- 长音形态：hold（平直）/ cresc（渐强）/ dim（渐弱）/ swell（枣核，先渐强后渐弱）。
- 倚音 grace：dir(up/down) × kind(single 单倚音 / double 复倚音 / mordent 波音) × semis × ms
- 转音 run：dir(up/down) × steps(级进步数) × semis(每步半音) × frac(占尾音比例)
- 滑音 slide：kind(up 上滑入 / down 下滑入 / fall 尾音下滑 / rise 尾音上滑) × semis × ms

前后端字段名保持一致（前端 app/main.js 里有等价的 norm* 规则）。
"""

STYLE_ORDER = [
    "pop", "soft", "air", "falsetto", "belcanto", "folk", "opera",
    "child", "husky", "cry", "belt", "rap", "mountain", "dream",
]

# 字段说明：
#   vib        颤音深度倍率（相对轨道 vibrato 0..1.5 的默认深度 0.16 半音）
#   vib_rate   颤音频率 Hz；vib_delay 颤音开始出现的秒数；vib_ramp 渐入时长
#   vib_min    允许颤音的最短音符时长（秒）
#   attack / release  起音 / 收尾时长（秒）
#   level      音量倍率
#   tilt       频谱倾斜 dB/倍频程（+ 更亮 / - 更暗，以 1 kHz 为中心）
#   formant    共振峰缩放（>1 更亮更薄，<1 更厚）
#   breath     额外非周期性（气声感，0..0.8）
#   noise      叠加呼吸噪声比例
#   drive      tanh 驱动器
#   scoop      起音滑入（从低 scoope 个半音滑到主音）
#   sob        哭腔式音量起伏深度
#   jitter     嗓音抖动（半音，平滑随机）
STYLES = {
    "pop": {
        "label": "流行", "desc": "自然流行唱腔：标准颤音、轻起音滑入",
        "vib": 1.0, "vib_rate": 5.6, "vib_delay": 0.16, "vib_ramp": 0.28, "vib_min": 0.55,
        "attack": 0.010, "release": 0.030, "level": 1.0, "tilt": 0.0, "formant": 1.0,
        "breath": 0.0, "noise": 0.0, "drive": 0.0, "scoop": 0.25, "sob": 0.0, "jitter": 0.0,
    },
    "soft": {
        "label": "轻声", "desc": "轻声细语：起音柔、音色偏暗、少量气声",
        "vib": 0.55, "vib_rate": 5.2, "vib_delay": 0.20, "vib_ramp": 0.32, "vib_min": 0.60,
        "attack": 0.036, "release": 0.060, "level": 0.82, "tilt": -1.6, "formant": 1.0,
        "breath": 0.16, "noise": 0.10, "drive": 0.0, "scoop": 0.12, "sob": 0.0, "jitter": 0.0,
    },
    "air": {
        "label": "气声", "desc": "气声唱法：大量气声与呼吸噪声、柔和起音",
        "vib": 0.60, "vib_rate": 5.0, "vib_delay": 0.18, "vib_ramp": 0.34, "vib_min": 0.60,
        "attack": 0.040, "release": 0.080, "level": 0.86, "tilt": 0.8, "formant": 1.03,
        "breath": 0.40, "noise": 0.18, "drive": 0.0, "scoop": 0.15, "sob": 0.0, "jitter": 0.0,
    },
    "falsetto": {
        "label": "假声", "desc": "假声：共振峰上移、音色薄而亮、带气声",
        "vib": 0.65, "vib_rate": 5.9, "vib_delay": 0.14, "vib_ramp": 0.24, "vib_min": 0.55,
        "attack": 0.022, "release": 0.050, "level": 0.82, "tilt": 2.0, "formant": 1.14,
        "breath": 0.22, "noise": 0.07, "drive": 0.0, "scoop": 0.30, "sob": 0.0, "jitter": 0.0,
    },
    "belcanto": {
        "label": "美声", "desc": "美声：宽颤音、稳定起音、明亮共鸣",
        "vib": 1.25, "vib_rate": 5.8, "vib_delay": 0.12, "vib_ramp": 0.34, "vib_min": 0.50,
        "attack": 0.038, "release": 0.050, "level": 1.08, "tilt": 1.5, "formant": 1.04,
        "breath": 0.04, "noise": 0.0, "drive": 0.25, "scoop": 0.18, "sob": 0.0, "jitter": 0.0,
    },
    "folk": {
        "label": "民族", "desc": "民族唱法：明亮靠前、颤音较密、起音干脆",
        "vib": 1.10, "vib_rate": 6.4, "vib_delay": 0.10, "vib_ramp": 0.20, "vib_min": 0.50,
        "attack": 0.012, "release": 0.030, "level": 1.02, "tilt": 2.6, "formant": 1.07,
        "breath": 0.05, "noise": 0.0, "drive": 0.10, "scoop": 0.30, "sob": 0.0, "jitter": 0.0,
    },
    "opera": {
        "label": "戏腔", "desc": "戏腔 / 戏曲：高共振峰、很亮的音色、快速颤音与甩腔",
        "vib": 1.35, "vib_rate": 6.8, "vib_delay": 0.08, "vib_ramp": 0.18, "vib_min": 0.45,
        "attack": 0.008, "release": 0.030, "level": 1.04, "tilt": 3.4, "formant": 1.12,
        "breath": 0.08, "noise": 0.0, "drive": 0.22, "scoop": 0.35, "sob": 0.02, "jitter": 0.0,
    },
    "child": {
        "label": "童声", "desc": "童声：共振峰明显上移、音色清亮、颤音轻",
        "vib": 0.70, "vib_rate": 6.0, "vib_delay": 0.14, "vib_ramp": 0.22, "vib_min": 0.55,
        "attack": 0.012, "release": 0.030, "level": 0.95, "tilt": 2.0, "formant": 1.22,
        "breath": 0.08, "noise": 0.02, "drive": 0.0, "scoop": 0.20, "sob": 0.0, "jitter": 0.0,
    },
    "husky": {
        "label": "烟嗓", "desc": "烟嗓 / 沙哑：嗓音抖动、少量驱动与气声、共振峰略低",
        "vib": 0.90, "vib_rate": 5.4, "vib_delay": 0.16, "vib_ramp": 0.28, "vib_min": 0.55,
        "attack": 0.016, "release": 0.040, "level": 1.0, "tilt": 0.5, "formant": 0.96,
        "breath": 0.20, "noise": 0.08, "drive": 0.55, "scoop": 0.30, "sob": 0.0, "jitter": 0.16,
    },
    "cry": {
        "label": "哭腔", "desc": "哭腔：较深颤音、抽泣式音量起伏、明显起音下滑与气声",
        "vib": 1.28, "vib_rate": 5.2, "vib_delay": 0.10, "vib_ramp": 0.26, "vib_min": 0.50,
        "attack": 0.018, "release": 0.045, "level": 1.0, "tilt": 1.2, "formant": 1.03,
        "breath": 0.15, "noise": 0.08, "drive": 0.05, "scoop": 0.50, "sob": 0.07, "jitter": 0.0,
    },
    "belt": {
        "label": "力量", "desc": "高音爆发：强起音、驱动饱和、更亮的音色",
        "vib": 1.15, "vib_rate": 5.9, "vib_delay": 0.12, "vib_ramp": 0.22, "vib_min": 0.45,
        "attack": 0.006, "release": 0.030, "level": 1.15, "tilt": 2.0, "formant": 1.02,
        "breath": 0.03, "noise": 0.0, "drive": 1.1, "scoop": 0.28, "sob": 0.0, "jitter": 0.0,
    },
    "rap": {
        "label": "念白", "desc": "念白 / 说唱：无颤音、起音短促、音高平直",
        "vib": 0.0, "vib_rate": 5.5, "vib_delay": 1.0, "vib_ramp": 0.3, "vib_min": 0.55,
        "attack": 0.004, "release": 0.015, "level": 1.0, "tilt": 0.5, "formant": 1.0,
        "breath": 0.05, "noise": 0.03, "drive": 0.15, "scoop": 0.0, "sob": 0.0, "jitter": 0.0,
    },
    "mountain": {
        "label": "山歌", "desc": "原生态山歌：高亢明亮、起音甩腔、颤音密",
        "vib": 1.05, "vib_rate": 6.6, "vib_delay": 0.08, "vib_ramp": 0.18, "vib_min": 0.45,
        "attack": 0.010, "release": 0.035, "level": 1.10, "tilt": 3.0, "formant": 1.12,
        "breath": 0.05, "noise": 0.0, "drive": 0.30, "scoop": 0.45, "sob": 0.0, "jitter": 0.0,
    },
    "dream": {
        "label": "梦喃", "desc": "梦喃 / 耳语感：强气声、慢颤音、柔起音",
        "vib": 0.45, "vib_rate": 4.6, "vib_delay": 0.24, "vib_ramp": 0.40, "vib_min": 0.65,
        "attack": 0.045, "release": 0.095, "level": 0.84, "tilt": -0.5, "formant": 1.02,
        "breath": 0.34, "noise": 0.16, "drive": 0.0, "scoop": 0.10, "sob": 0.02, "jitter": 0.0,
    },
}

SUSTAIN_KINDS = ["", "hold", "cresc", "dim", "swell"]
GRACE_DIRS = ["up", "down"]
GRACE_KINDS = ["single", "double", "mordent"]
RUN_DIRS = ["up", "down"]
SLIDE_KINDS = ["up", "down", "fall", "rise"]
YI_VOWELS = ["yi", "a", "o", "e", "u"]
YI_LABELS = {"yi": "yi（衣）", "a": "a（啊）", "o": "o（哦）", "e": "e（诶）", "u": "u（呜）"}
# 共振峰目标 (F1, F2, F3) Hz，用于在音符尾部合成元音延展（yi 音）
YI_FORMANTS = {
    "yi": (300.0, 2300.0, 3050.0),
    "a": (800.0, 1250.0, 2650.0),
    "o": (500.0, 900.0, 2500.0),
    "e": (500.0, 1500.0, 2550.0),
    "u": (350.0, 800.0, 2400.0),
}


def _f(v, lo, hi, default=0.0):
    try:
        x = float(v)
    except Exception:
        x = default
    if x != x:
        x = default
    return max(lo, min(hi, x))


def _i(v, lo, hi, default=0):
    try:
        n = int(round(float(v)))
    except Exception:
        n = default
    return max(lo, min(hi, n))


def style_id(raw):
    s = str(raw or "").strip().lower()
    return s if s in STYLES else "pop"


def get_style(raw):
    return STYLES[style_id(raw)]


def style_list():
    return [{"id": k, "label": STYLES[k]["label"], "desc": STYLES[k]["desc"]} for k in STYLE_ORDER]


def norm_sustain(v):
    s = str(v or "").strip().lower()
    return s if s in SUSTAIN_KINDS else ""


def norm_grace(raw):
    if not isinstance(raw, dict):
        return None
    if not raw.get("dir"):
        return None
    return {
        "dir": "down" if str(raw.get("dir")).lower() == "down" else "up",
        "kind": str(raw.get("kind") or "single").lower() if str(raw.get("kind") or "single").lower() in GRACE_KINDS else "single",
        "semis": _i(raw.get("semis", 2), 1, 7, 2),
        "ms": _i(raw.get("ms", 70), 30, 300, 70),
    }


def norm_run(raw):
    if not isinstance(raw, dict) or not raw.get("dir"):
        return None
    return {
        "dir": "down" if str(raw.get("dir")).lower() == "down" else "up",
        "steps": _i(raw.get("steps", 4), 2, 8, 4),
        "semis": _i(raw.get("semis", 2), 1, 3, 2),
        "frac": round(_f(raw.get("frac", 0.45), 0.2, 0.75, 0.45), 3),
    }


def norm_slide(raw):
    if not isinstance(raw, dict):
        return None
    kind = str(raw.get("kind") or raw.get("type") or "").lower()
    if kind not in SLIDE_KINDS:
        return None
    tail = kind in ("fall", "rise")
    return {
        "kind": kind,
        "semis": round(_f(raw.get("semis", 3.0 if tail else 2.0), 0.5, 12.0, 3.0 if tail else 2.0), 2),
        "ms": _i(raw.get("ms", 180 if tail else 120), 30, 500, 180 if tail else 120),
    }


def norm_yi(raw):
    """yi 音（音符尾部追加元音延展）：返回 None 或 {ms, vowel}。"""
    if raw is None or raw is False or raw == 0:
        return None
    if raw is True:
        return {"ms": 320, "vowel": "yi"}
    if isinstance(raw, (int, float)):
        return {"ms": _i(raw, 80, 1200, 320), "vowel": "yi"} if raw > 0 else None
    if not isinstance(raw, dict):
        return None
    if "on" in raw or "enabled" in raw:
        if not bool(raw.get("on", raw.get("enabled"))):
            return None
    if "ms" in raw:
        try:
            if float(raw.get("ms") or 0) <= 0:
                return None
        except Exception:
            pass
    vw = str(raw.get("vowel") or "yi").strip().lower()
    if vw not in YI_VOWELS:
        vw = "yi"
    return {"ms": _i(raw.get("ms", 320), 80, 1200, 320), "vowel": vw}


def note_tech(n):
    """规整一个原始音符的演唱技巧字段；缺省为关闭。"""
    n = n if isinstance(n, dict) else {}
    return {
        "sustain": norm_sustain(n.get("sustain")),
        "grace": norm_grace(n.get("grace")),
        "run": norm_run(n.get("run")),
        "slide": norm_slide(n.get("slide")),
        "yi": norm_yi(n.get("yi")),
    }


def count_tech(notes):
    """统计技巧数量（用于渲染信息）。"""
    out = {"sustain": 0, "grace": 0, "run": 0, "slide": 0, "yi": 0}
    for n in notes or []:
        for k in out:
            if n.get(k):
                out[k] += 1
    return out
