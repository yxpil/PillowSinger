# -*- coding: utf-8 -*-
"""内置 FFmpeg 封装：任意音频导入/解码/编码（简化版 FFmpeg 能力）。

可执行文件来自 imageio-ffmpeg 自带二进制（ffmpeg 9.x essentials），无需系统安装。
"""
import json
import os
import re
import shutil
import subprocess
import tempfile

import numpy as np

_SR = 44100
_EXE = None

FORMATS = {
    "wav": {"ext": "wav", "args": ["-c:a", "pcm_s16le"], "mime": "audio/wav", "label": "WAV 无损"},
    "mp3": {"ext": "mp3", "args": ["-c:a", "libmp3lame", "-q:a", "2"], "mime": "audio/mpeg", "label": "MP3 高质量"},
    "flac": {"ext": "flac", "args": ["-c:a", "flac"], "mime": "audio/flac", "label": "FLAC 无损压缩"},
    "ogg": {"ext": "ogg", "args": ["-c:a", "libvorbis", "-q:a", "5"], "mime": "audio/ogg", "label": "OGG Vorbis"},
    "opus": {"ext": "opus", "args": ["-c:a", "libopus", "-b:a", "160k"], "mime": "audio/opus", "label": "Opus 160k"},
    "m4a": {"ext": "m4a", "args": ["-c:a", "aac", "-b:a", "192k"], "mime": "audio/mp4", "label": "AAC (m4a)"},
}
INPUT_EXTS = {"wav", "mp3", "flac", "ogg", "oga", "opus", "m4a", "aac", "wma", "aiff", "aif", "amr",
              "webm", "mp4", "mkv", "mov", "avi", "ts", "mka", "caf", "wv", "ape", "3gp"}


def ffmpeg_exe():
    global _EXE
    if _EXE and os.path.exists(_EXE):
        return _EXE
    try:
        import imageio_ffmpeg
        _EXE = imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        _EXE = shutil.which("ffmpeg")
    return _EXE


def available():
    exe = ffmpeg_exe()
    if not exe or not os.path.exists(exe):
        return {"ok": False, "exe": None, "version": None, "encoders": []}
    if not hasattr(available, "_cache"):
        ver = None
        enc = []
        try:
            r = subprocess.run([exe, "-hide_banner", "-version"], capture_output=True, text=True, timeout=15)
            if r.stdout:
                m = re.search(r"ffmpeg version (\S+)", r.stdout)
                ver = m.group(1) if m else r.stdout.splitlines()[0][:60]
            r = subprocess.run([exe, "-hide_banner", "-encoders"], capture_output=True, text=True, timeout=20)
            enc = [k for k in FORMATS if _enc_ok(k, r.stdout)]
        except Exception:
            pass
        available._cache = {"ok": True, "exe": exe, "version": ver, "encoders": enc}
    return available._cache


def _enc_ok(fmt, encoder_text):
    key = {"wav": "pcm_s16le", "mp3": "libmp3lame", "flac": "flac", "ogg": "libvorbis", "opus": "libopus", "m4a": "aac"}[fmt]
    return (" " + key + " ") in encoder_text


def audio_encoders(refresh=False):
    """返回本机 FFmpeg 可用的全部音频编码器名集合（解析 `ffmpeg -encoders` 中以 A 开头的行）。"""
    if not refresh and hasattr(audio_encoders, "_cache"):
        return audio_encoders._cache
    names = set()
    exe = ffmpeg_exe()
    if exe:
        try:
            r = subprocess.run([exe, "-hide_banner", "-encoders"], capture_output=True, text=True, timeout=20, errors="replace")
            for line in (r.stdout or "").splitlines():
                m = re.match(r"^\s*A[.A-Za-z]{5}\s+(\S+)", line)
                if m:
                    names.add(m.group(1))
        except Exception:
            pass
    audio_encoders._cache = names
    return names


def run(args, timeout=600):
    exe = ffmpeg_exe()
    if not exe:
        raise RuntimeError("找不到 ffmpeg（imageio-ffmpeg 未安装？）")
    r = subprocess.run([exe, "-hide_banner", "-nostdin", "-y"] + [str(a) for a in args],
                       capture_output=True, timeout=timeout)
    if r.returncode != 0:
        tail = (r.stderr or b"").decode("utf-8", "replace")[-500:].strip()
        extra = (r.stdout or b"").decode("utf-8", "replace")[-200:].strip()
        raise RuntimeError(f"ffmpeg 失败（退出码 {r.returncode}）: " + (tail or extra or "无错误输出") + f" | args={args[:6]}")
    return r.stderr.decode("utf-8", "replace") if r.stderr else ""


_LAYOUT_CH = {
    "mono": 1, "stereo": 2, "2.1": 3, "3.0": 3, "3.0(back)": 3, "4.0": 4, "quad": 4, "quad(side)": 4,
    "4.1": 5, "5.0": 5, "5.0(side)": 5, "5.1": 6, "5.1(side)": 6, "6.0": 6, "6.0(front)": 6, "hexagonal": 6,
    "6.1": 7, "6.1(back)": 7, "7.0": 7, "7.0(front)": 7, "7.1": 8, "7.1(wide)": 8, "octagonal": 8,
}


def parse_channels(audio_line):
    """从 ffmpeg Audio 流描述行解析声道数（mono/stereo/5.1/7.1/N channels）。"""
    if not audio_line:
        return 0
    try:
        lay = audio_line.split(" Hz, ")[1].split(",")[0].strip().lower()
    except Exception:
        lay = ""
    if lay in _LAYOUT_CH:
        return _LAYOUT_CH[lay]
    m = re.search(r"(\d+)\s*channels", audio_line, re.I)
    if m:
        return int(m.group(1))
    for k in sorted(_LAYOUT_CH, key=len, reverse=True):
        if lay.startswith(k):
            return _LAYOUT_CH[k]
    return 0


def probe(path, fmt=None, sr=None, ch=None):
    """解析时长(秒)、采样率、声道数、格式（只依赖 ffmpeg -i 输出）。

    fmt / sr / ch：可选，用于裸流（无文件头，如 raw PCM / G.726）指定输入格式与参数。
    """
    exe = ffmpeg_exe()
    if not exe:
        return {"duration": 0.0, "sr": 0, "channels": 0, "codec": "", "format": ""}
    pre = []
    if fmt:
        pre += ["-f", str(fmt)]
    if sr:
        pre += ["-ar", str(int(sr))]
    if ch:
        pre += ["-ac", str(int(ch))]
    r = subprocess.run([exe, "-hide_banner", "-nostdin"] + pre + ["-i", path], capture_output=True)
    txt = (r.stderr or b"").decode("utf-8", "replace")
    dur, sr, ch_out, codec = 0, 0, 0, ""
    m = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", txt)
    if m:
        dur = int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))
    alines = re.findall(r"Audio:\s*([^\n]+)", txt)
    if alines:
        line = alines[0].strip()
        codec = line.split(",")[0].strip()
        msr = re.search(r"(\d+)\s*Hz", line)
        if msr:
            sr = int(msr.group(1))
        ch_out = parse_channels(line) or 2
    if not dur:
        # 兜底：完整解码一次取 time=
        try:
            r2 = subprocess.run([exe, "-hide_banner", "-nostdin"] + pre + ["-i", path, "-f", "null", "-"],
                                capture_output=True, timeout=120)
            t2 = (r2.stderr or b"").decode("utf-8", "replace")
            ms = re.findall(r"time=(\d+):(\d+):(\d+(?:\.\d+)?)", t2)
            if ms:
                a, b, c = ms[-1]
                dur = int(a) * 3600 + int(b) * 60 + float(c)
        except Exception:
            pass
    ext = os.path.splitext(path)[1].lstrip(".").lower()
    return {"duration": round(dur, 3), "sr": sr, "channels": ch_out, "codec": codec, "format": ext}


def decode(path, sr=_SR, channels=2):
    """任意格式 → float32 numpy: channels=2 返回 (n,2)，channels=1 返回 (n,)。"""
    exe = ffmpeg_exe()
    if not exe:
        raise RuntimeError("找不到 ffmpeg")
    ch = 2 if int(channels) == 2 else 1
    cmd = [exe, "-hide_banner", "-nostdin", "-loglevel", "error", "-i", path,
           "-vn", "-f", "f32le", "-acodec", "pcm_f32le", "-ac", str(ch), "-ar", str(int(sr)), "-"]
    r = subprocess.run(cmd, capture_output=True, timeout=600)
    if r.returncode != 0:
        tail = (r.stderr or b"").decode("utf-8", "replace")[-400:].strip()
        raise RuntimeError(f"无法解码音频（退出码 {r.returncode}）: " + (tail or "无错误输出") + f" | {os.path.basename(str(path))} {os.path.getsize(str(path)) if os.path.exists(str(path)) else 'missing'}B")
    a = np.frombuffer(r.stdout, dtype=np.float32).astype(np.float32)
    if ch == 2:
        a = a.reshape(-1, 2)
    return a.copy()


def to_wav(src, dst, sr=_SR, channels=2):
    """转成 PCM16 WAV。channels=None/0 表示保留源声道数（最多 8 声道）。"""
    os.makedirs(os.path.dirname(os.path.abspath(dst)), exist_ok=True)
    if channels in (None, 0, "auto"):
        info = probe(src)
        ch = int(info.get("channels") or 2)
    else:
        ch = int(channels)
    ch = max(1, min(8, ch))
    run(["-i", src, "-vn", "-acodec", "pcm_s16le", "-ar", int(sr), "-ac", str(ch), dst])
    return dst


def encode(wav_path, dst_path, fmt="mp3", bitrate=None, meta=None):
    """把 wav 编码成目标格式。meta: {title, artist, album, date, track, comment}。"""
    f = (fmt or "wav").lower()
    info = FORMATS.get(f, FORMATS["wav"])
    if not dst_path.lower().endswith("." + info["ext"]):
        dst_path += "." + info["ext"]
    if os.path.abspath(wav_path) == os.path.abspath(dst_path):
        raise ValueError("输出路径不能与输入相同")
    os.makedirs(os.path.dirname(os.path.abspath(dst_path)), exist_ok=True)
    args = ["-i", wav_path, "-vn", "-map_metadata", "-1"]
    if meta:
        for k, v in meta.items():
            if v is None or v == "":
                continue
            args += ["-metadata", f"{k}={v}"]
    args += info["args"] + [dst_path]
    run(args, timeout=900)
    return dst_path


def convert(src, dst, fmt="wav", sr=None, bitrate=None):
    """任意格式 → 任意格式一步到位。"""
    f = (fmt or "wav").lower()
    info = FORMATS.get(f, FORMATS["wav"])
    args = ["-i", src, "-vn", "-map_metadata", "-1"]
    if sr:
        args += ["-ar", str(int(sr))]
    args += info["args"] + [dst]
    run(args
        , timeout=900)
    return dst


def denoise_file(src, dst, strength=6, channels=2):
    """FFmpeg afftdn 降噪（nr: 6~60 dB），输出 wav 44.1k。"""
    nr = max(6, min(60, int(strength) * 6))
    ch = max(1, min(8, int(channels or 2)))
    run(["-i", src, "-af", f"afftdn=nr={nr}:nf=-50", "-acodec", "pcm_s16le", "-ar", "44100", "-ac", str(ch), dst], timeout=600)
    return dst


def temp_wav():
    fd, p = tempfile.mkstemp(suffix=".wav", prefix="ps_", dir=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    os.close(fd)
    return p


# ====================================================================== v0.9：FFmpeg 音频引擎扩展
def run_capture(args, timeout=600):
    """运行 ffmpeg 并返回 (returncode, stderr文本)，不抛异常（分析类滤镜用）。"""
    exe = ffmpeg_exe()
    if not exe:
        raise RuntimeError("找不到 ffmpeg（imageio-ffmpeg 未安装？）")
    r = subprocess.run([exe, "-hide_banner", "-nostdin", "-y"] + [str(a) for a in args],
                       capture_output=True, timeout=timeout)
    return r.returncode, (r.stderr or b"").decode("utf-8", "replace")


def filters_available(refresh=False):
    """返回 ffmpeg 支持的音频相关滤镜名集合（A->A / A->N / A->V / N->A 等凡涉及音频的滤镜）。"""
    if not refresh and hasattr(filters_available, "_cache"):
        return filters_available._cache
    exe = ffmpeg_exe()
    names = set()
    if exe:
        try:
            r = subprocess.run([exe, "-hide_banner", "-filters"], capture_output=True, text=True, timeout=20, errors="replace")
            for line in (r.stdout or "").splitlines():
                if "->" not in line:
                    continue
                parts = line.split()
                if len(parts) < 3:
                    continue
                io = parts[2]
                if "->" not in io:
                    continue
                src, dst = io.split("->", 1)
                # 音频流交互的滤镜（含 ebur128= A->N、showspectrumpic/showwavespic= A->V 等）
                if "A" in src or "A" in dst:
                    names.add(parts[1])
        except Exception:
            pass
    filters_available._cache = names
    return names


def capabilities(refresh=False):
    """FFmpeg 能力摘要：版本、编码器、可用滤镜数量与关键滤镜是否可用。"""
    a = available()
    fl = filters_available(refresh)
    key = ["loudnorm", "dynaudnorm", "speechnorm", "ebur128", "afftdn", "agate", "acompressor", "alimiter",
           "asoftclip", "aexciter", "crystalizer", "deesser", "superequalizer", "aecho", "chorus", "flanger",
           "aphaser", "vibrato", "apulsator", "stereowiden", "extrastereo", "haas", "crossfeed", "atempo",
           "rubberband", "silenceremove", "silencedetect", "adeclip", "dialoguenhance", "anlmdn", "pan",
           "volumedetect", "astats", "showspectrumpic", "showwavespic"]
    return {
        "ok": bool(a.get("ok")), "version": a.get("version"), "encoders": a.get("encoders", []),
        "audioEncoderCount": len(audio_encoders(refresh)),
        "filters": len(fl), "filterKeys": [k for k in key if k in fl], "missingKeys": [k for k in key if k not in fl],
    }


def apply_filter(src, dst, af, sr=44100, ch=None, timeout=900):
    """对音频文件套用 -af 滤镜链，输出 float32 WAV（保留 / 指定声道与采样率）。"""
    os.makedirs(os.path.dirname(os.path.abspath(dst)), exist_ok=True)
    args = ["-i", src, "-vn", "-af", af, "-acodec", "pcm_f32le", "-ar", str(int(sr or 44100))]
    if ch:
        args += ["-ac", str(int(ch))]
    args.append(dst)
    run(args, timeout=timeout)
    return dst


def loudnorm_measure(src, I=-16.0, TP=-1.5, LRA=11.0, timeout=600):
    """EBU R128 第一遍：测量 loudnorm 所需的输入响度参数。"""
    af = f"loudnorm=I={I}:TP={TP}:LRA={LRA}:print_format=json"
    rc, err = run_capture(["-i", src, "-vn", "-af", af, "-f", "null", "-"], timeout=timeout)
    if rc != 0:
        raise RuntimeError(f"loudnorm 测量失败（退出码 {rc}）: {err[-300:]}")
    ms = re.findall(r"\{[^{}]*\"input_i\"[^{}]*\}", err)
    if not ms:
        raise RuntimeError("loudnorm 测量未返回 JSON 统计：" + err[-200:])
    try:
        return json.loads(ms[-1])
    except Exception as ex:
        raise RuntimeError(f"解析 loudnorm 测量 JSON 失败: {ex}")


def loudnorm_apply(src, dst, I=-16.0, TP=-1.5, LRA=11.0, measured=None, timeout=900):
    """EBU R128 第二遍：按测量结果做线性响度标准化，输出 float32 WAV；返回统计 dict。"""
    os.makedirs(os.path.dirname(os.path.abspath(dst)), exist_ok=True)
    if measured:
        af = (f"loudnorm=I={I}:TP={TP}:LRA={LRA}:measured_I={measured.get('input_i', '-24')}:"
              f"measured_TP={measured.get('input_tp', '-2')}:measured_LRA={measured.get('input_lra', '7')}:"
              f"measured_thresh={measured.get('input_thresh', '-30')}:offset={measured.get('target_offset', '0')}:"
              f"linear=true:print_format=json")
    else:
        af = f"loudnorm=I={I}:TP={TP}:LRA={LRA}:print_format=json"
    rc, err = run_capture(["-i", src, "-vn", "-af", af, "-acodec", "pcm_f32le", "-ar", "44100", dst], timeout=timeout)
    if rc != 0:
        raise RuntimeError(f"loudnorm 处理失败（退出码 {rc}）: {err[-300:]}")
    stats = {}
    ms = re.findall(r"\{[^{}]*\"input_i\"[^{}]*\}", err)
    if ms:
        try:
            stats = json.loads(ms[-1])
        except Exception:
            stats = {}
    return stats


def encode_export(src, dst, codec_args, sr=None, ch=None, af=None, timeout=900):
    """通用导出转码：可选 -af / 采样率 / 声道 + 目标编码参数。返回 dst。"""
    os.makedirs(os.path.dirname(os.path.abspath(dst)), exist_ok=True)
    args = ["-i", src, "-vn", "-map_metadata", "-1"]
    if af:
        args += ["-af", af]
    if sr:
        args += ["-ar", str(int(sr))]
    if ch:
        args += ["-ac", str(int(ch))]
    args += list(codec_args) + [dst]
    run(args, timeout=timeout)
    return dst
