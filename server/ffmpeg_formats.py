# -*- coding: utf-8 -*-
"""FFmpeg 转码导出格式目录（v0.10）：覆盖内置 FFmpeg 构建中所有**实际可用**的音频编码器。

每个格式条目字段：
  id / label / group / ext / mime / encoder / lossy / qualities
  qualities: {low, standard, high, best} -> ffmpeg 输出参数列表（含 -c:a 等，不含输出路径）
  可选：
    sr       该编码器支持的采样率列表（未列出的显式采样率会被拒绝，自动档选源采样率或 srAuto）
    srAuto   自动档回退采样率
    ch       该编码器支持的声道列表（单元素时自动档强制为该声道数）
    probe_fmt  裸流（无文件头）探测时 `-f` 的参数名（如 s16le / g726）
    note     界面提示文字
"""
import re

GROUPS = [
    ("music", "常用有损音乐"),
    ("lossless", "无损压缩"),
    ("pcm", "PCM / 未压缩容器"),
    ("raw", "裸流 PCM / 原始数据"),
    ("voice", "语音 / 电话 / 蓝牙"),
    ("cinema", "影院 / 广播"),
    ("special", "游戏 / 复古 / 实验"),
]
_GROUP_LABEL = dict(GROUPS)
_QKEYS = ("low", "standard", "high", "best")


def _bits(codec, bits, strict=None, muxer=None, pre=()):
    """按码率区分 4 档质量。"""
    q = {}
    for k, b in zip(_QKEYS, bits):
        a = list(pre) + (["-strict", strict] if strict else []) + ["-c:a", codec, "-b:a", b]
        if muxer:
            a += ["-f", muxer]
        q[k] = a
    return q


def _vbr(codec, levels, strict=None, muxer=None):
    """按 -q:a 质量档位区分 4 档。"""
    q = {}
    for k, lv in zip(_QKEYS, levels):
        a = (["-strict", strict] if strict else []) + ["-c:a", codec, "-q:a", str(lv)]
        if muxer:
            a += ["-f", muxer]
        q[k] = a
    return q


def _level(codec, levels, strict=None, muxer=None):
    """按 -compression_level（无损压缩级别）区分 4 档。"""
    q = {}
    for k, lv in zip(_QKEYS, levels):
        a = (["-strict", strict] if strict else []) + ["-c:a", codec, "-compression_level", str(lv)]
        if muxer:
            a += ["-f", muxer]
        q[k] = a
    return q


def _fixed(args):
    a = list(args)
    return {k: list(a) for k in _QKEYS}


def _fmt(fid, label, group, ext, mime, encoder, qualities, lossy=False, **kw):
    d = {"id": fid, "label": label, "group": _GROUP_LABEL[group], "groupId": group, "ext": ext, "mime": mime,
         "encoder": encoder, "lossy": bool(lossy), "qualities": qualities}
    d.update(kw)
    return d


_ALL_SR = [8000, 16000, 22050, 32000, 44100, 48000, 96000]

EXPORT_FORMATS = [
    # ============================================================ 常用有损音乐
    _fmt("mp3", "MP3（LAME）", "music", "mp3", "audio/mpeg", "libmp3lame",
         _bits("libmp3lame", ["96k", "160k", "256k", "320k"]), lossy=True,
         sr=[8000, 16000, 22050, 32000, 44100, 48000], srAuto=44100,
         note="MPEG-1/2 Layer III，最通用；LAME 编码器，4 档码率 96→320 kbps"),
    _fmt("mp2", "MP2（MPEG Layer II）", "music", "mp2", "audio/mpeg", "mp2",
         _bits("mp2", ["96k", "160k", "256k", "320k"]), lossy=True,
         sr=[16000, 22050, 32000, 44100, 48000], srAuto=44100,
         note="老式 DVD / 广播 / DVB 通用；MPEG Audio Layer II"),
    _fmt("mp2fixed", "MP2（定点编码器）", "music", "mp2", "audio/mpeg", "mp2fixed",
         _bits("mp2fixed", ["96k", "160k", "256k", "320k"]), lossy=True,
         sr=[16000, 22050, 32000, 44100, 48000], srAuto=44100,
         note="定点运算的 Layer II 编码器，结果与浮点 MP2 基本一致"),
    _fmt("aac", "AAC（ADTS 裸流 .aac）", "music", "aac", "audio/aac", "aac",
         _bits("aac", ["96k", "160k", "256k", "320k"], muxer="adts"), lossy=True,
         note="FFmpeg 原生 AAC-LC 编码器，输出无容器 ADTS 流（广播 / 流媒体切片常用）"),
    _fmt("m4a", "AAC（m4a / MP4 容器）", "music", "m4a", "audio/mp4", "aac",
         _bits("aac", ["96k", "160k", "256k", "320k"]), lossy=True,
         note="AAC-LC 装入 MP4 容器，手机 / 平台兼容性最好"),
    _fmt("aac_mf", "AAC（Windows Media Foundation）", "music", "m4a", "audio/mp4", "aac_mf",
         _bits("aac_mf", ["96k", "160k", "256k", "320k"]), lossy=True,
         sr=[32000, 44100, 48000, 96000], srAuto=44100,
         note="Windows 系统自带媒体基金会 AAC 编码器（仅 Windows 可用，编码速度较快）"),
    _fmt("ogg", "OGG Vorbis（libvorbis）", "music", "ogg", "audio/ogg", "libvorbis",
         _vbr("libvorbis", [3, 5, 7, 9]), lossy=True,
         note="libvorbis 编码器，质量档位 q3 / q5 / q7 / q9"),
    _fmt("vorbis_native", "Vorbis（FFmpeg 原生实验编码器）", "music", "ogg", "audio/ogg", "vorbis",
         _vbr("vorbis", [2, 4, 6, 8], strict="experimental"), lossy=True,
         note="FFmpeg 内置原生 Vorbis 编码器（标记为实验性，兼容性不如 libvorbis）"),
    _fmt("opus", "Opus（libopus）", "music", "opus", "audio/opus", "libopus",
         _bits("libopus", ["64k", "96k", "160k", "256k"]), lossy=True,
         sr=[8000, 16000, 48000], srAuto=48000,
         note="libopus 编码器，低码率音质最佳；采样率仅支持 8 / 16 / 48 kHz（Opus 内部按 48 kHz 解码）"),
    _fmt("opus_native", "Opus（FFmpeg 原生实验编码器）", "music", "opus", "audio/opus", "opus",
         _bits("opus", ["64k", "96k", "160k", "256k"], strict="experimental", muxer="opus"), lossy=True,
         sr=[48000], srAuto=48000,
         note="FFmpeg 内置原生 Opus 编码器（实验性，仅 48 kHz）"),
    _fmt("wma", "WMA v2", "music", "wma", "audio/x-ms-wma", "wmav2",
         _bits("wmav2", ["96k", "128k", "192k", "256k"]), lossy=True,
         sr=[8000, 16000, 22050, 32000, 44100, 48000], srAuto=44100,
         note="Windows Media Audio v2，Windows 播放器兼容"),
    _fmt("wma1", "WMA v1（旧设备兼容）", "music", "wma", "audio/x-ms-wma", "wmav1",
         _bits("wmav1", ["96k", "128k", "192k", "256k"]), lossy=True,
         sr=[8000, 16000, 22050, 32000, 44100, 48000], srAuto=44100,
         note="初代 Windows Media Audio，供只认 v1 的老设备使用"),

    # ============================================================ 无损压缩
    _fmt("flac", "FLAC 无损压缩", "lossless", "flac", "audio/flac", "flac",
         _level("flac", [0, 5, 8, 12]), lossy=False,
         note="无损压缩，压缩级别 0（最快）→ 12（最小）；解码结果与 PCM 完全一致"),
    _fmt("wavpack", "WavPack 无损（.wv）", "lossless", "wv", "audio/wavpack", "wavpack",
         _level("wavpack", [0, 2, 5, 8]), lossy=False,
         note="WavPack 无损压缩，压缩级别 0→8，开源解码器 / foobar2000 等支持"),
    _fmt("tta", "TTA 无损（True Audio）", "lossless", "tta", "audio/x-tta", "tta",
         _fixed(["-c:a", "tta"]), lossy=False,
         note="TTA 无损压缩，实时解码开销极低（质量档位固定）"),
    _fmt("alac", "ALAC 无损（m4a）", "lossless", "m4a", "audio/mp4", "alac",
         _fixed(["-c:a", "alac"]), lossy=False,
         note="Apple Lossless，装入 MP4 容器，Apple 生态原生支持（质量档位固定）"),

    # ============================================================ PCM / 未压缩容器
    _fmt("wav16", "WAV 16-bit PCM", "pcm", "wav", "audio/wav", "pcm_s16le",
         _fixed(["-c:a", "pcm_s16le"]), lossy=False, note="标准 16-bit 44.1/48 kHz WAV，最通用"),
    _fmt("wav24", "WAV 24-bit PCM", "pcm", "wav", "audio/wav", "pcm_s24le",
         _fixed(["-c:a", "pcm_s24le"]), lossy=False, note="24-bit 整数 PCM，混音 / 母带常用"),
    _fmt("wav32f", "WAV 32-bit Float", "pcm", "wav", "audio/wav", "pcm_f32le",
         _fixed(["-c:a", "pcm_f32le"]), lossy=False, note="32-bit 浮点 PCM，不再削波，适合中间产物"),
    _fmt("wav32", "WAV 32-bit PCM", "pcm", "wav", "audio/wav", "pcm_s32le",
         _fixed(["-c:a", "pcm_s32le"]), lossy=False, note="32-bit 整数 PCM"),
    _fmt("wav64f", "WAV 64-bit Float", "pcm", "wav", "audio/wav", "pcm_f64le",
         _fixed(["-c:a", "pcm_f64le"]), lossy=False, note="64-bit 双精度浮点 PCM，体积最大"),
    _fmt("wav_u8", "WAV 8-bit 无符号 PCM", "pcm", "wav", "audio/wav", "pcm_u8",
         _fixed(["-c:a", "pcm_u8"]), lossy=False, note="8-bit 无符号 8 kHz 风格，老式设备 / 低品质采样"),
    _fmt("wav_alaw", "WAV G.711 A-law", "pcm", "wav", "audio/wav", "pcm_alaw",
         _fixed(["-c:a", "pcm_alaw"]), lossy=False, note="8-bit A-law 压缩 PCM（欧洲 / 中国电话标准），WAV 封装"),
    _fmt("wav_mulaw", "WAV G.711 μ-law", "pcm", "wav", "audio/wav", "pcm_mulaw",
         _fixed(["-c:a", "pcm_mulaw"]), lossy=False, note="8-bit μ-law 压缩 PCM（北美 / 日本电话标准），WAV 封装"),
    _fmt("adpcm_ms", "WAV MS ADPCM（4-bit）", "pcm", "wav", "audio/wav", "adpcm_ms",
         _fixed(["-c:a", "adpcm_ms"]), lossy=True, note="Microsoft ADPCM，约 4:1 压缩，老式 Windows 游戏 / 语音常用"),
    _fmt("adpcm_ima", "WAV IMA ADPCM（4-bit）", "pcm", "wav", "audio/wav", "adpcm_ima_wav",
         _fixed(["-c:a", "adpcm_ima_wav"]), lossy=True, note="IMA ADPCM（DVI4），约 4:1 压缩，硬件支持广"),
    _fmt("adpcm_yamaha", "WAV Yamaha ADPCM", "pcm", "wav", "audio/wav", "adpcm_yamaha",
         _fixed(["-c:a", "adpcm_yamaha"]), lossy=True, note="Yamaha ADPCM（4-bit），X68000 / 复古音源风格"),
    _fmt("aiff", "AIFF 16-bit", "pcm", "aiff", "audio/aiff", "pcm_s16be",
         _fixed(["-c:a", "pcm_s16be"]), lossy=False, note="Apple / 专业音频交换格式（大端 16-bit）"),
    _fmt("aiff24", "AIFF 24-bit", "pcm", "aiff", "audio/aiff", "pcm_s24be",
         _fixed(["-c:a", "pcm_s24be"]), lossy=False, note="大端 24-bit PCM，Pro Tools / Logic 通用"),
    _fmt("aiff32", "AIFF 32-bit PCM", "pcm", "aiff", "audio/aiff", "pcm_s32be",
         _fixed(["-c:a", "pcm_s32be"]), lossy=False, note="大端 32-bit 整数 PCM"),
    _fmt("aiff32f", "AIFF 32-bit Float", "pcm", "aiff", "audio/aiff", "pcm_f32be",
         _fixed(["-c:a", "pcm_f32be"]), lossy=False, note="大端 32-bit 浮点 PCM（AIFF-C fl32）"),
    _fmt("aiff64f", "AIFF 64-bit Float", "pcm", "aiff", "audio/aiff", "pcm_f64be",
         _fixed(["-c:a", "pcm_f64be"]), lossy=False, note="大端 64-bit 双精度浮点 PCM"),
    _fmt("aiff_ima", "AIFF-C IMA4 ADPCM", "pcm", "aiff", "audio/aiff", "adpcm_ima_qt",
         _fixed(["-c:a", "adpcm_ima_qt"]), lossy=True, note="QuickTime IMA4 ADPCM（ima4），旧版 Mac / 游戏常用"),
    _fmt("caf", "CAF 16-bit PCM", "pcm", "caf", "audio/x-caf", "pcm_s16le",
         _fixed(["-c:a", "pcm_s16le"]), lossy=False, note="Apple Core Audio Format 容器（16-bit）"),
    _fmt("caf24", "CAF 24-bit PCM", "pcm", "caf", "audio/x-caf", "pcm_s24le",
         _fixed(["-c:a", "pcm_s24le"]), lossy=False, note="Apple Core Audio Format 容器（24-bit）"),
    _fmt("w64", "Wave64 24-bit PCM", "pcm", "w64", "audio/x-w64", "pcm_s24le",
         _fixed(["-c:a", "pcm_s24le"]), lossy=False, note="Sony Wave64（.w64），突破 4 GB WAV 体积限制"),
    _fmt("au", "Sun AU 16-bit", "pcm", "au", "audio/basic", "pcm_s16be",
         _fixed(["-c:a", "pcm_s16be"]), lossy=False, note="Sun / NeXT AU（大端 16-bit），Unix 传统格式"),
    _fmt("au_mulaw", "Sun AU μ-law 8-bit", "pcm", "au", "audio/basic", "pcm_mulaw",
         _fixed(["-c:a", "pcm_mulaw"]), lossy=False, note="AU 封装的 G.711 μ-law，语音系统旧标准"),
    _fmt("sox", "SoX 原生格式（.sox）", "pcm", "sox", "audio/x-sox", "pcm_s32le",
         _fixed(["-c:a", "pcm_s32le"]), lossy=False, note="SoX 原生自描述格式（32-bit PCM）"),
    _fmt("voc", "Creative VOC 16-bit", "pcm", "voc", "audio/x-voc", "pcm_s16le",
         _fixed(["-c:a", "pcm_s16le"]), lossy=False, note="Creative Sound Blaster VOC，DOS 时代游戏音效格式"),

    # ============================================================ 裸流 PCM / 原始数据
    _fmt("raw_s16le", "裸流 PCM S16LE（16-bit 小端）", "raw", "pcm", "application/octet-stream", "pcm_s16le",
         _fixed(["-c:a", "pcm_s16le", "-f", "s16le"]), lossy=False, probe_fmt="s16le",
         note="裸 PCM 无文件头，导入 / 播放时需指定格式 S16LE、采样率与声道数"),
    _fmt("raw_s24le", "裸流 PCM S24LE（24-bit 小端）", "raw", "pcm", "application/octet-stream", "pcm_s24le",
         _fixed(["-c:a", "pcm_s24le", "-f", "s24le"]), lossy=False, probe_fmt="s24le",
         note="裸 PCM 无文件头，导入时需指定格式 S24LE、采样率与声道数"),
    _fmt("raw_s32le", "裸流 PCM S32LE（32-bit 小端）", "raw", "pcm", "application/octet-stream", "pcm_s32le",
         _fixed(["-c:a", "pcm_s32le", "-f", "s32le"]), lossy=False, probe_fmt="s32le",
         note="裸 PCM 无文件头，导入时需指定格式 S32LE、采样率与声道数"),
    _fmt("raw_f32le", "裸流 PCM F32LE（32-bit 浮点小端）", "raw", "pcm", "application/octet-stream", "pcm_f32le",
         _fixed(["-c:a", "pcm_f32le", "-f", "f32le"]), lossy=False, probe_fmt="f32le",
         note="裸浮点 PCM，导入时需指定格式 F32LE、采样率与声道数"),
    _fmt("raw_f64le", "裸流 PCM F64LE（64-bit 浮点小端）", "raw", "pcm", "application/octet-stream", "pcm_f64le",
         _fixed(["-c:a", "pcm_f64le", "-f", "f64le"]), lossy=False, probe_fmt="f64le",
         note="裸双精度浮点 PCM，导入时需指定格式 F64LE、采样率与声道数"),
    _fmt("raw_u8", "裸流 PCM U8（8-bit 无符号）", "raw", "pcm", "application/octet-stream", "pcm_u8",
         _fixed(["-c:a", "pcm_u8", "-f", "u8"]), lossy=False, probe_fmt="u8",
         note="裸 8-bit 无符号 PCM，导入时需指定格式 U8、采样率与声道数"),
    _fmt("raw_s16be", "裸流 PCM S16BE（16-bit 大端）", "raw", "pcm", "application/octet-stream", "pcm_s16be",
         _fixed(["-c:a", "pcm_s16be", "-f", "s16be"]), lossy=False, probe_fmt="s16be",
         note="裸 PCM 大端 16-bit（老式 UNIX / 硬件），导入时需指定格式 S16BE"),
    _fmt("raw_f32be", "裸流 PCM F32BE（32-bit 浮点大端）", "raw", "pcm", "application/octet-stream", "pcm_f32be",
         _fixed(["-c:a", "pcm_f32be", "-f", "f32be"]), lossy=False, probe_fmt="f32be",
         note="裸浮点 PCM 大端 32-bit，导入时需指定格式 F32BE"),

    # ============================================================ 语音 / 电话 / 蓝牙
    _fmt("amr_nb", "AMR-NB 窄带语音（.amr）", "voice", "amr", "audio/amr", "libopencore_amrnb",
         _bits("libopencore_amrnb", ["4.75k", "7.4k", "10.2k", "12.2k"]), lossy=True,
         sr=[8000], srAuto=8000, ch=[1],
         note="3GPP AMR 窄带语音，8 kHz 单声道，4 档码率 4.75 → 12.2 kbps"),
    _fmt("amr_wb", "AMR-WB 宽带语音（.awb）", "voice", "awb", "audio/amr-wb", "libvo_amrwbenc",
         _bits("libvo_amrwbenc", ["6.6k", "12.65k", "19.85k", "23.85k"], muxer="amr"), lossy=True,
         sr=[16000], srAuto=16000, ch=[1],
         note="3GPP AMR 宽带语音，16 kHz 单声道，4 档码率 6.6 → 23.85 kbps"),
    _fmt("gsm", "GSM 06.10 全速率语音（.gsm）", "voice", "gsm", "audio/x-gsm", "libgsm",
         _fixed(["-c:a", "libgsm"]), lossy=True, sr=[8000], srAuto=8000, ch=[1],
         note="GSM 全速率 13 kbps 语音，8 kHz 单声道（libgsm）"),
    _fmt("g722", "G.722 宽带语音（.g722）", "voice", "g722", "audio/g722", "g722",
         _fixed(["-c:a", "g722", "-f", "g722"]), lossy=True, sr=[16000], srAuto=16000, ch=[1],
         note="ITU-T G.722 64 kbps 宽带语音，16 kHz 单声道，VoIP 常用"),
    _fmt("g723_1", "G.723.1 语音（.tco）", "voice", "tco", "audio/g723", "g723_1",
         _fixed(["-c:a", "g723_1", "-f", "g723_1"]), lossy=True, sr=[8000], srAuto=8000, ch=[1],
         note="ITU-T G.723.1 低速语音（5.3 / 6.3 kbps），8 kHz 单声道"),
    _fmt("g726", "G.726 ADPCM 语音（.g726）", "voice", "g726", "audio/g726", "g726",
         _bits("g726", ["16k", "24k", "32k", "40k"], muxer="g726"), lossy=True,
         sr=[8000], srAuto=8000, ch=[1], probe_fmt="g726", probe_duration="bitrate",
         note="ITU-T G.726 ADPCM 大端（left-justified），8 kHz 单声道，4 档码率 16 → 40 kbps"),
    _fmt("g726le", "G.726 LE ADPCM 语音（.g726）", "voice", "g726", "audio/g726", "g726le",
         _bits("g726le", ["16k", "24k", "32k", "40k"], muxer="g726le"), lossy=True,
         sr=[8000], srAuto=8000, ch=[1], probe_fmt="g726le", probe_duration="bitrate",
         note="ITU-T G.726 ADPCM 小端（right-justified），8 kHz 单声道，4 档码率 16 → 40 kbps"),
    _fmt("speex", "Speex（Ogg Speex .spx）", "voice", "spx", "audio/ogg", "libspeex",
         _vbr("libspeex", [2, 4, 6, 8], muxer="spx"), lossy=True,
         sr=[8000, 16000, 32000], srAuto=32000,
         note="Speex 语音编码，专为 VoIP 设计；采样率仅支持 8 / 16 / 32 kHz，质量档位 q2→q8"),
    _fmt("sbc", "SBC 蓝牙音频（.sbc）", "voice", "sbc", "audio/sbc", "sbc",
         _fixed(["-c:a", "sbc"]), lossy=True, sr=[16000, 32000, 44100, 48000], srAuto=48000,
         note="蓝牙 A2DP 最基础编码器（SBC），单声道或立体声，16 → 48 kHz"),
    _fmt("aptx", "aptX 蓝牙音频（.aptx）", "voice", "aptx", "audio/aptx", "aptx",
         _fixed(["-c:a", "aptx"]), lossy=True, sr=[48000], srAuto=48000, ch=[2],
         note="高通 aptX 蓝牙编码器，仅 48 kHz 立体声（4:1 压缩）"),
    _fmt("aptx_hd", "aptX HD 蓝牙音频（.aptxhd）", "voice", "aptxhd", "audio/aptx-hd", "aptx_hd",
         _fixed(["-c:a", "aptx_hd"]), lossy=True, sr=[48000], srAuto=48000, ch=[2],
         note="高通 aptX HD 蓝牙编码器，仅 48 kHz 立体声（24-bit 高清传输）"),
    _fmt("dfpwm", "DFPWM 1a（.dfpwm）", "voice", "dfpwm", "audio/dfpwm", "dfpwm",
         _fixed(["-c:a", "dfpwm"]), lossy=True, sr=[48000], srAuto=48000, ch=[1],
         note="DFPWM1a 1-bit 增量调制（ComputerCraft / 复古计算机音频），仅 48 kHz 单声道"),
    _fmt("nellymoser", "Nellymoser（FLV 音频）", "voice", "flv", "audio/x-flv", "nellymoser",
         _fixed(["-c:a", "nellymoser", "-f", "flv"]), lossy=True,
         sr=[8000, 16000, 22050, 44100], srAuto=16000, ch=[1],
         note="Flash 时代 Nellymoser 语音编码（FLV 封装，仅音频），16 kHz 单声道为主"),

    # ============================================================ 影院 / 广播
    _fmt("ac3", "AC-3（杜比数字）", "cinema", "ac3", "audio/ac3", "ac3",
         _bits("ac3", ["128k", "192k", "256k", "384k"]), lossy=True,
         sr=[32000, 44100, 48000], srAuto=48000,
         note="Dolby Digital AC-3，采样率仅支持 32 / 44.1 / 48 kHz"),
    _fmt("ac3_fixed", "AC-3（定点编码器）", "cinema", "ac3", "audio/ac3", "ac3_fixed",
         _bits("ac3_fixed", ["128k", "192k", "256k", "384k"]), lossy=True,
         sr=[32000, 44100, 48000], srAuto=48000,
         note="AC-3 定点编码器（整数运算，适合无浮点加速的嵌入式 / 老设备）"),
    _fmt("eac3", "E-AC-3（增强型杜比）", "cinema", "eac3", "audio/eac3", "eac3",
         _bits("eac3", ["128k", "192k", "256k", "384k"]), lossy=True,
         sr=[32000, 44100, 48000], srAuto=48000,
         note="Dolby Digital Plus E-AC-3，采样率仅支持 32 / 44.1 / 48 kHz"),
    _fmt("dca", "DTS（DCA 编码器）", "cinema", "dts", "audio/dts", "dca",
         _bits("dca", ["384k", "768k", "1024k", "1536k"], strict="-2"), lossy=True,
         sr=[8000, 16000, 22050, 32000, 44100, 48000], srAuto=48000,
         note="DTS 数字影院音频（FFmpeg 实验编码器，需 -strict -2；4 档码率 384→1536 kbps）"),
    _fmt("truehd", "Dolby TrueHD（.thd）", "cinema", "thd", "audio/truehd", "truehd",
         _fixed(["-strict", "experimental", "-c:a", "truehd"]), lossy=False,
         sr=[44100, 48000, 96000], srAuto=48000,
         note="Dolby TrueHD / MLP 无损压缩（FFmpeg 实验编码器，采样率 44.1 / 48 / 96 kHz）"),
    _fmt("mlp", "MLP 无损（.mlp）", "cinema", "mlp", "audio/mlp", "mlp",
         _fixed(["-strict", "experimental", "-c:a", "mlp"]), lossy=False,
         sr=[44100, 48000, 96000], srAuto=48000,
         note="Meridian Lossless Packing（DVD-Audio / TrueHD 核心），实验编码器"),
    _fmt("s302m", "SMPTE 302M / AES3（MPEG-TS）", "cinema", "ts", "video/mp2t", "s302m",
         _fixed(["-strict", "experimental", "-c:a", "s302m", "-f", "mpegts"]), lossy=False,
         sr=[48000], srAuto=48000,
         note="广播级 SMPTE 302M（AES/EBU）封装进 MPEG-TS，仅 48 kHz 立体声，PCM 不压缩"),

    # ============================================================ 游戏 / 复古 / 实验
    _fmt("adpcm_adx", "ADX ADPCM（CRI）", "special", "adx", "audio/adx", "adpcm_adx",
         _fixed(["-c:a", "adpcm_adx"]), lossy=True,
         note="SEGA CRI ADX（.adx），PS2 / Dreamcast / 早期手游音频常用"),
    _fmt("adpcm_ima_apm", "APM ADPCM（.apm）", "special", "apm", "audio/apm", "adpcm_ima_apm",
         _fixed(["-c:a", "adpcm_ima_apm"]), lossy=True,
         note="ACT / APM 游戏音频（.apm IMA ADPCM）"),
    _fmt("adpcm_argo", "ADPCM Argo（Argonaut ASF 音频）", "special", "asf", "audio/x-ms-asf", "adpcm_argo",
         _fixed(["-c:a", "adpcm_argo", "-f", "argo_asf"]), lossy=True,
         note="Argonaut Games ASF 音频（.asf，argo_asf 复合器；注意不是微软 WMA 的 .asf）"),
]

FMT_BY_ID = {f["id"]: f for f in EXPORT_FORMATS}

# 实测确认无法使用的编码器（保留说明，便于日后 FFmpeg 修复后恢复）
SKIPPED_ENCODERS = [
    {"encoder": "ac3_mf", "reason": "Windows Media Foundation AC-3 编码器在本机不上报输出流，写出 0 字节"},
    {"encoder": "mp3_mf", "reason": "Windows Media Foundation MP3 编码器写入的时长头错误（1.5 s 素材被识别为 0.47 s），已用 LAME 替代"},
    {"encoder": "real_144", "reason": "RealAudio 1.0（real_144）经 rm 复合器只保留 0.02 s，输出不完整"},
    {"encoder": "libgsm_ms", "reason": "libgsm_ms 在 gsm 复合器下拒绝写出（仅有 libgsm 可用）"},
    {"encoder": "adpcm_ima_alp", "reason": "adpcm_ima_alp 在 alp 复合器下报 Invalid argument"},
    {"encoder": "adpcm_ima_ssi", "reason": "adpcm_ima_ssi 无可用音频复合器"},
    {"encoder": "adpcm_swf", "reason": "adpcm_swf 需要 SWF 视频流，纯音频写出失败"},
    {"encoder": "nellymoser(.nms)", "reason": "nms 复合器不存在，改用 flv 封装（nellymoser 条目）"},
    {"encoder": "roq_dpcm", "reason": "RoQ 复合器要求视频流，无法单独封装音频"},
    {"encoder": "adpcm_ima_amv", "reason": "AMV 复合器要求视频流，无法单独封装音频"},
]


def quality_labels(f):
    """按实际参数推导 4 档质量的中文标签（如 96 kbps / 质量 q5 / 压缩级别 8 / 固定）。"""
    out = {}
    for k in _QKEYS:
        args = f["qualities"].get(k) or []
        lab = "固定 / 默认"
        if "-b:a" in args:
            v = str(args[args.index("-b:a") + 1])
            if v.endswith("k"):
                b = v[:-1]
                lab = f"{b} kbps" if re.fullmatch(r"[\d.]+", b) else v
            else:
                lab = v
        elif "-q:a" in args:
            lab = f"质量 q{args[args.index('-q:a') + 1]}"
        elif "-compression_level" in args:
            lab = f"压缩级别 {args[args.index('-compression_level') + 1]}"
        out[k] = lab
    return out
