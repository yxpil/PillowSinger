# -*- coding: utf-8 -*-
"""PillowSinger 导唱引擎：谱面(音符+歌词) -> TTS 朗读 -> Whisper 字级对齐 -> WORLD 拉伸/对音高。

输出 44.1 kHz 单声道导唱 wav，随后交给 MOREVits (MiaoOut) 换声。
"""
import os
import re

import numpy as np
import soundfile as sf
import librosa
import pyworld as pw
from server import styles as sing_styles
from server import tts as tts_dispatch

SR = 44100
FRAME_MS = 5.0
FP = FRAME_MS / 1000.0

CJK_RE = re.compile(r"[\u4e00-\u9fff]")
TOKEN_RE = re.compile(r"[\u4e00-\u9fffA-Za-z0-9]")
# v0.13.5：歌词标点用于自动断句（原始歌词保留在 raw_lyric，normalize_lyric 会去掉标点）
PUNCT_RE = re.compile(r"[，。！？；、,.!?;:：\n…—～~]")
# 连唱时相邻音符的交叉淡化长度（秒）；避免“一个字一个字蹦出来”
LEGATO_XFADE = 0.024
# 人性化强度（0 = 完全按格子精确、1 = 默认）。用固定种子的微随机，保证渲染结果可复现：
# 音高慢速漂移、句尾松音、力度微扰、颤音速率/深度变化、同音重复重起音、长音音量微弧
HUMANIZE = 1.0

TTS_VOICES = tts_dispatch.voices()


def normalize_lyric(s):
    """把一个音符的歌词规整成可唱字符；空则用‘啦’。"""
    s = (s or "").strip()
    toks = TOKEN_RE.findall(s)
    return "".join(toks) if toks else "啦"


def midi_to_hz(m):
    return 440.0 * 2.0 ** ((float(m) - 69.0) / 12.0)


# ------------------------------------------------------------------ TTS
def fetch_tts(text, voice, cache_dir):
    """兼容旧调用：实际调度在 server.tts（本地 IndexTTS 优先，失败回退 EdgeTTS）。"""
    return tts_dispatch.fetch_tts(text, voice, cache_dir)


# ------------------------------------------------------------------ Whisper
_WHISPER = None


def whisper_model():
    global _WHISPER
    if _WHISPER is None:
        os.environ.setdefault("HF_ENDPOINT", "https://hf-mirror.com")
        from faster_whisper import WhisperModel
        _WHISPER = WhisperModel("small", device="cpu", compute_type="int8", cpu_threads=8)
    return _WHISPER


def load_audio(path):
    try:
        x, sr = sf.read(path, dtype="float32", always_2d=True)
        x = x.mean(axis=1)
    except Exception:
        x, sr = librosa.load(path, sr=None, mono=True)
    if sr != SR:
        x = librosa.resample(x.astype(np.float32), orig_sr=sr, target_sr=SR)
    return x.astype(np.float64)


def char_timings(mp3_path, text):
    """返回 ([(char, start, end)...], 方法名)。优先 Whisper 字级时间戳，失败或数量不符则按有声区均分。"""
    if CJK_RE.search(text) and re.fullmatch(r"[\u4e00-\u9fff]+", text):
        try:
            m = whisper_model()
            segs, _ = m.transcribe(mp3_path, language="zh", beam_size=5, vad_filter=False, word_timestamps=True)
            items = []
            for s in segs:
                for w in s.words:
                    cs = re.findall(r"[\u4e00-\u9fff]", w.word)
                    if not cs:
                        continue
                    d = max(0.02, w.end - w.start) / len(cs)
                    for k, c in enumerate(cs):
                        items.append((c, w.start + k * d, w.start + (k + 1) * d))
            if len(items) == len(text):
                out = []
                last = 0.0
                for i, (c, s, e) in enumerate(items):
                    s = max(s, last)
                    e = max(e, s + 0.03)
                    out.append((text[i], s, e))
                    last = e
                return out, "whisper"
        except Exception as e:
            print("  [warn] whisper align failed:", type(e).__name__, str(e)[:80], flush=True)
    x = load_audio(mp3_path)
    env = np.abs(x)
    thr = env.max() * 10 ** (-35 / 20.0) if len(env) else 0
    idx = np.where(env > thr)[0]
    if len(idx) > 100:
        a, b = idx[0] / SR, idx[-1] / SR
    else:
        a, b = 0.0, len(x) / SR
    n = max(1, len(text))
    d = max(0.02, (b - a) / n)
    return [(c, a + i * d, a + (i + 1) * d) for i, c in enumerate(text)], "uniform"


def sample_frames(a, idx):
    i0 = np.floor(idx).astype(int)
    i0 = np.clip(i0, 0, len(a) - 1)
    i1 = np.minimum(i0 + 1, len(a) - 1)
    w = idx - i0
    if a.ndim == 2:
        w = w[:, None]
    return a[i0] * (1 - w) + a[i1] * w


# ------------------------------------------------------------------ Render
def normalize_score(score):
    """校验并规范化谱面；返回 (bpm, transpose, notes)。"""
    bpm = float(score.get("bpm") or 84.0)
    bpm = min(220.0, max(40.0, bpm))
    try:
        transpose = int(score.get("transpose") or 0)
    except Exception:
        transpose = 0
    transpose = max(-24, min(24, transpose))
    notes = []
    for n in score.get("notes") or []:
        try:
            st = float(n.get("start", 0))
            du = float(n.get("dur", 1))
            pi = int(round(float(n.get("pitch", 60))))
            ve = int(round(float(n.get("vel", 100))))
        except Exception:
            continue
        if du <= 0.01 or st < 0:
            continue
        pi = max(24, min(100, pi + transpose))
        item = {
            "start": st,
            "dur": min(16.0, max(0.06, du)),
            "pitch": pi,
            "vel": max(1, min(127, ve)),
            "lyric": normalize_lyric(n.get("lyric")),
            "raw_lyric": str(n.get("lyric") or ""),
        }
        item.update(sing_styles.note_tech(n))  # sustain / grace / run / slide / yi
        notes.append(item)
    notes.sort(key=lambda z: (z["start"], -z["pitch"]))
    # 过多音符保护
    if len(notes) > 600:
        notes = notes[:600]
    return bpm, transpose, notes


def plan_phrases(notes, beat_sec):
    """自动识别乐句 / 句子：整句 TTS 才自然，绝不按单个字切碎。

    规则（优先级从高到低）：
    1) 原歌词带句末标点，且后面有可换气的空隙 → 断句；
    2) 音符间隙明显大于本曲常见音长（相对拍数，不随 BPM 误判） → 断句；
    3) 仅有超长句子才按字数 / 音符数兜底切分。
    """
    if not notes:
        return []
    ns = sorted(notes, key=lambda z: z["start"])
    med_dur = float(np.median([max(0.06, float(n["dur"])) for n in ns]))
    # 旧版固定 0.22 秒：慢歌里正常音符间隙就会超过它，导致每字一句。
    gap_limit_beats = min(4.0, max(0.9, 1.35 * med_dur))
    max_chars, max_notes = 48, 32
    phrases, cur, cur_chars = [], [], 0
    for n in ns:
        chars = list(n["lyric"])
        if not cur:
            cur = [n]
            cur_chars = len(chars)
            continue
        prev = cur[-1]
        gap_beats = n["start"] - (prev["start"] + prev["dur"])
        # 标点在“上一音符”（句尾），不是新句的第一个音符。
        sentence_end = bool(PUNCT_RE.search(prev.get("raw_lyric") or ""))
        split = (
            (sentence_end and gap_beats >= 0.12)
            or gap_beats >= gap_limit_beats
            or cur_chars + len(chars) > max_chars
            or len(cur) >= max_notes
        )
        if split:
            phrases.append(cur)
            cur = [n]
            cur_chars = len(chars)
        else:
            cur.append(n)
            cur_chars += len(chars)
    if cur:
        phrases.append(cur)
    return phrases


def _vowel_sample(f0_frames, vowel, fade_out=0.06):
    """加法合成 + 共振峰包络合成一段元音（yi 音延展）。f0_frames 为逐帧基频(Hz)。"""
    n = len(f0_frames)
    if n <= 0:
        return np.zeros(0)
    total = max(1, int(round(n * FP * SR)))
    f0_s = np.interp(np.arange(total) / SR, np.arange(n) * FP, np.asarray(f0_frames, dtype=float))
    phase = 2.0 * np.pi * np.cumsum(f0_s) / SR
    fmean = float(np.median(f0_frames))
    F1, F2, F3 = sing_styles.YI_FORMANTS.get(vowel, sing_styles.YI_FORMANTS["yi"])
    rng = np.random.default_rng(int(round(fmean * 13 + n)))
    out = np.zeros(total)
    k_max = int(min(32, 5200.0 / max(60.0, fmean)))
    for k in range(1, k_max + 1):
        fk = k * fmean
        g = 0.05
        for (F, A, BW) in ((F1, 1.0, 90.0), (F2, 0.62, 120.0), (F3, 0.30, 170.0)):
            g += A / (1.0 + ((fk - F) / (BW * 0.5)) ** 2)
        amp = g / (k ** 0.55)
        out += amp * np.sin(k * phase + rng.uniform(0.0, 2.0 * np.pi))
    peak = float(np.max(np.abs(out))) + 1e-9
    out = out / peak
    fi = min(max(1, len(out) // 4), int(0.03 * SR))
    fo = min(max(1, len(out) // 3), int(fade_out * SR))
    env = np.ones(len(out))
    env[:fi] = np.linspace(0.0, 1.0, fi)
    env[-fo:] *= np.linspace(1.0, 0.0, fo)
    return out * env


def render_guide(score, workdir, tts_voice="zh-CN-XiaoyiNeural", vibrato=0.6, progress=None, breath=None, style=None):
    """把谱面渲染成导唱 wav。返回 (wav_path, info)。progress(fraction, label)。"""
    def pg(frac, label):
        if progress:
            progress(frac, label)

    os.makedirs(workdir, exist_ok=True)
    bpm, transpose, notes = normalize_score(score)
    if not notes:
        raise ValueError("谱面里没有音符：请先在钢琴卷帘上画音符并填词")
    valid_voices = tts_dispatch.voices()
    if tts_voice not in [v["id"] for v in valid_voices]:
        tts_voice = (valid_voices[0] or {"id": "zh-CN-XiaoyiNeural"})["id"]
    beat_sec = 60.0 / bpm
    style_key = sing_styles.style_id(style if style is not None else (score.get("style") if isinstance(score, dict) else None))
    st = sing_styles.get_style(style_key)

    def _yi_sec(n):
        y = n.get("yi")
        return (y["ms"] / 1000.0) if y else 0.0

    total_beats = max(n["start"] + n["dur"] + _yi_sec(n) / beat_sec for n in notes)
    total_sec = total_beats * beat_sec
    if total_sec > 240:
        raise ValueError("谱面过长（> 240 秒），请分段合成")
    vib = max(0.0, min(1.5, float(vibrato)))

    phrases = plan_phrases(notes, beat_sec)
    cache_dir = os.path.join(workdir, "_tts_cache")
    guide = np.zeros(int((total_sec + 0.8) * SR) + SR // 10, dtype=np.float64)

    done = 0
    total = len(notes)
    align_stats = {}
    n_phr = len(phrases)

    for pi, phr in enumerate(phrases):
        chars = []
        owner = []  # 每个字符属于短语内第几个音符
        for ni, n in enumerate(phr):
            for c in n["lyric"]:
                chars.append(c)
                owner.append(ni)
        text = "".join(chars)

        # 1) 整句 TTS
        pg(0.04 + 0.48 * (pi / max(1, n_phr)), f"TTS 合成第 {pi + 1}/{n_phr} 句")
        mp3 = fetch_tts(text, tts_voice, cache_dir)

        # 2) 字级对齐
        pg(0.04 + 0.48 * ((pi + 0.25) / max(1, n_phr)), f"对齐第 {pi + 1}/{n_phr} 句：{text[:10]}")
        timings, how = char_timings(mp3, text)
        align_stats[how] = align_stats.get(how, 0) + 1
        if len(timings) != len(chars):
            # 极端情况：数量对不上时改为均分
            x_tmp = load_audio(mp3)
            d = max(0.05, len(x_tmp) / SR / max(1, len(chars)))
            timings = [(c, i * d, (i + 1) * d) for i, c in enumerate(chars)]

        # 3) WORLD 分析
        x_full = load_audio(mp3)
        dur_full = len(x_full) / SR
        st0 = max(0.0, min(timings[0][1] - 0.05, max(0.0, dur_full - 0.1)))
        en0 = min(dur_full, max(timings[-1][2] + 0.10, st0 + 0.2))
        x = x_full[int(st0 * SR):int(en0 * SR)].astype(np.float64)
        if len(x) < 2000:
            x = x_full.astype(np.float64)
            st0 = 0.0
        f0, t = pw.harvest(x, SR, f0_floor=70.0, f0_ceil=800.0, frame_period=FRAME_MS)
        sp = pw.cheaptrick(x, f0, t, SR)
        ap = pw.d4c(x, f0, t, SR)
        n_src = len(f0)

        # 字符边界(帧)
        n_chars = len(timings)
        B = [0]
        for c, s, e in timings[: n_chars - 1]:
            b = int(round((e - st0) / FP))
            b = max(B[-1] + 1, min(b, n_src - 2))
            B.append(b)
        B.append(n_src - 1)
        # 首尾字符的边界收紧到对齐点（而不是整段音频首尾）：
        # 否则第一个字带着 TTS 开头静音、最后一个字把 TTS 的静音尾巴一起拉伸进长音，
        # 听感上就是“每个字前后各空一下”“长音后半段莫名变虚”。
        if n_chars >= 1:
            b0 = int(round((timings[0][1] - st0) / FP)) - int(round(0.03 / FP))
            B[0] = max(0, min(b0, B[1] - 1))
            b1 = int(round((timings[-1][2] - st0) / FP)) + int(round(0.06 / FP))
            B[-1] = max(B[-2] + 1, min(b1, n_src - 1))

        # 乐句级整段合成：所有音符先写进同一张 WORLD 帧网格，最后一次 synthesize。
        # 逐音符单独 synthesize 再叠加会让每个字都有独立的起振/收尾，听感就是“一个字一个字蹦出来”；
        # 整段合成后相位与包络连续，字与字之间靠频谱帧自然过渡。
        ph_start = min(x["start"] for x in phr) * beat_sec
        ph_stop = max(x["start"] * beat_sec + x["dur"] * beat_sec + _yi_sec(x) for x in phr)
        n_bins = sp.shape[1]
        n_tot = max(16, int(round((ph_stop - ph_start) / FP)) + int(round(LEGATO_XFADE / FP)) + 6)
        # 空白帧用极小能量填充而不是 0：WORLD 的 synthesize 对能量为 0 的帧会算出 NaN
        f0_all = np.zeros(n_tot, dtype=np.float64)
        sp_all = np.full((n_tot, n_bins), 1e-16, dtype=np.float64)
        ap_all = np.ones((n_tot, n_bins), dtype=np.float64)
        voiced_all = np.zeros(n_tot, dtype=bool)
        spans = []       # (采样起点, 采样终点, 力度增益, 长音形态, 时长秒, 是否连上, 是否连下)
        extra = np.zeros(0, dtype=np.float64)   # yi 音等额外叠加（按乐句内采样位置放好）
        prev_end_f = 0   # 上一个音符写入到的帧位置（用于重叠混合）

        # 每个音符的字符范围
        for ni, n in enumerate(phr):
            c_idx = [k for k, o in enumerate(owner) if o == ni]
            if not c_idx:
                continue
            f_s = B[c_idx[0]]
            f_e = B[c_idx[-1] + 1] if c_idx[-1] + 1 < len(B) else n_src - 1
            if f_e <= f_s:
                f_e = min(n_src - 1, f_s + 1)
            dur_sec = n["dur"] * beat_sec
            # v0.13.5：相邻音符连唱（legato）——上一音尾端与下一音起始交叉淡化，
            # 不再每个音符都淡出到 0 再重新起音，避免“一字一蹦”的机械感。
            prev_n = phr[ni - 1] if ni > 0 else None
            next_n = phr[ni + 1] if ni + 1 < len(phr) else None
            gap_prev = (n["start"] - (prev_n["start"] + prev_n["dur"])) if prev_n else 9.0
            gap_next = (next_n["start"] - (n["start"] + n["dur"])) if next_n else 9.0
            # 连唱判定放宽到 1/4 拍（84bpm 下约 180ms）：真人唱连音时不会因为几十毫秒的空档就断开
            from_prev = bool(prev_n) and gap_prev <= 0.25
            to_next = bool(next_n) and gap_next <= 0.25
            # 小空档（≤1/4 拍）用延长音符尾部补满，guide 里不再留“蹦字”的缝
            fill_sec = max(0.0, gap_next * beat_sec) if to_next else 0.0
            syn_sec = dur_sec + (LEGATO_XFADE if to_next else 0.0) + fill_sec
            ti = max(8, int(round(syn_sec / FP)))
            span = f_e - f_s + 1

            # 保留辅音/尾音帧数，只拉伸浊音段（元音）。
            # 尾音（TTS 的辅音收尾/静音尾巴）不跟着音符等比拉长，否则长音后半段会被
            # 那段“没声的尾巴”铺满，听起来就是尾音莫名其妙地虚下去。
            seg_f0 = f0[f_s:f_e + 1]
            voiced_rel = np.where(seg_f0 > 0)[0]
            onset_len = 0
            tail_use = 0
            if len(voiced_rel):
                v0 = int(voiced_rel[0])
                v1 = int(voiced_rel[-1])
                # 只拉伸元音的“稳态段”：源里已经开始衰减的尾巴（说话时字的自然收尾）
                # 不跟着等比拉长，而是压缩到音符最后 ~100ms 作为收尾。
                # 否则一个 0.2s 的字撑成 1.4s 长音，后半段会一路虚下去。
                hold = v1
                seg_eng = sp[f_s + v0:f_s + v1 + 1].sum(axis=1)
                if len(seg_eng) >= 3:
                    mx_e = float(seg_eng.max())
                    ok_e = np.where(seg_eng >= mx_e * 0.5)[0]
                    if len(ok_e) >= 2:
                        hold = v0 + int(ok_e[-1])
                onset_len = v0
                tail_len = span - 1 - hold
                tail_use = min(tail_len, int(round(0.10 / FP)))
                if onset_len + tail_use + 6 < ti:
                    tv = ti - onset_len - tail_use
                    p_on = (f_s + np.arange(onset_len, dtype=float)) if onset_len > 0 else np.array([])
                    p_v = np.linspace(f_s + v0, f_s + hold, tv)
                    if tail_use > 0:
                        p_tail = f_s + hold + 1 + np.linspace(0.0, float(tail_len), tail_use, endpoint=False)
                    else:
                        p_tail = np.array([])
                    idx = np.concatenate([p_on, p_v, p_tail])
                else:
                    idx = np.linspace(f_s, f_e, ti)
            else:
                idx = np.linspace(f_s, f_e, ti)
            if len(idx) < ti:
                idx = np.concatenate([idx, np.full(ti - len(idx), idx[-1])])
            else:
                idx = idx[:ti]

            sp_t = sample_frames(sp, idx).astype(np.float64)
            ap_t = sample_frames(ap, idx).astype(np.float64)
            i_near = np.clip(np.round(idx).astype(int), 0, n_src - 1)
            voiced_t = f0[i_near] > 0

            # 元音稳态段的能量再平衡：说话的字本身是先强后弱，拉成长音后会一路虚下去。
            # 这里把“元音主体”的逐帧能量拉平到中位数（限幅 ±9dB），长音才撑得住。
            if onset_len + 6 < ti:
                a0 = onset_len
                a1 = max(a0 + 3, ti - int(tail_use))
                seg_e = sp_t[a0:a1].sum(axis=1)
                pos_e = seg_e[seg_e > 0]
                if len(pos_e) >= 3:
                    med_e = float(np.median(pos_e))
                    if med_e > 1e-12:
                        gg = np.clip(med_e / np.maximum(seg_e, 1e-12), 0.35, 2.0)
                        if len(gg) > 9:
                            kk2 = np.hanning(9)
                            kk2 = kk2 / kk2.sum()
                            gg = np.convolve(np.pad(gg, (4, 4), mode="edge"), kk2, mode="same")[4:4 + len(gg)]
                        sp_t[a0:a1] = sp_t[a0:a1] * gg[:, None]

            # 目标音高（音符 MIDI 已含全局移调）+ 唱法预设 + 技巧（长音/倚音/转音/滑音）
            local = np.arange(ti) * FP
            base_logf = np.log2(midi_to_hz(n["pitch"]))
            logf = np.full(ti, base_logf, dtype=np.float64)

            # 人性化随机源：固定种子（与音符位置/音高/序号相关），同一工程每次渲染结果一致
            hrng = np.random.default_rng(1009 + int(round(float(n["start"]) * 1000)) * 3 + int(n["pitch"]) * 37 + ni)

            # 1) 唱法默认：颤音 / 起音滑入 / 嗓音抖动
            vib_eff = vib * st["vib"]
            if vib_eff > 0 and dur_sec >= st["vib_min"]:
                ramp = np.clip((local - st["vib_delay"]) / max(0.02, st["vib_ramp"]), 0.0, 1.0)
                # 真人颤音不是恒定正弦：速率、深度在同一首歌里逐音略有差异，长音渐深
                v_rate = st["vib_rate"] * (1.0 + 0.10 * HUMANIZE * float(hrng.standard_normal()))
                v_dep = 0.16 * vib_eff * (1.0 + 0.22 * HUMANIZE * float(hrng.standard_normal()))
                v_dep *= 0.80 + 0.45 * min(1.0, dur_sec / 1.2)
                depth_semi = v_dep * ramp
                # 颤音相位按绝对时间连续，连唱时不会每个音符都从 0 相位重新起振
                vib_t = local + float(n["start"]) * beat_sec
                logf += depth_semi * np.sin(2.0 * np.pi * v_rate * vib_t) / 12.0
            # 连唱音符不再做每音独立的“起音滑入”，否则乐句中间会出现下凹的重起音感
            if st["scoop"] > 1e-3 and not from_prev:
                sc = st["scoop"] * np.clip(1.0 - local / 0.085, 0.0, 1.0) ** 1.6
                logf -= sc / 12.0
            if st["jitter"] > 1e-3:
                rngj = np.random.default_rng(97 + int(round(n["start"] * 31)) + n["pitch"] * 7)
                npts = max(2, ti // 8)
                span_t = local[-1] if ti > 1 else FP
                jit = np.interp(local, np.linspace(0.0, span_t, npts), rngj.normal(0.0, 1.0, npts))
                logf += st["jitter"] * jit / 12.0

            # 2) 倚音：单倚音 / 复倚音 / 波音
            g = n.get("grace")
            if g and ti >= 4:
                gdir = 1.0 if g["dir"] == "up" else -1.0
                gs = float(g["semis"])
                gf = int(round(g["ms"] / 1000.0 / FP))
                gf = max(2, min(gf, max(2, ti // 3)))
                if g["kind"] == "single":
                    logf[:gf] += gdir * gs / 12.0
                elif g["kind"] == "double":
                    h = max(1, gf // 2)
                    logf[:h] += gdir * gs * 1.5 / 12.0
                    logf[h:gf] += gdir * gs / 12.0
                else:  # mordent 波音：主音-邻音-主音-邻音-主音
                    segs = max(1, gf // 4)
                    for k, off in enumerate((gs, 0.0, gs, 0.0)):
                        a0 = k * segs
                        a1 = gf if k == 3 else min(gf, (k + 1) * segs)
                        if a1 > a0:
                            logf[a0:a1] += gdir * off / 12.0

            # 3) 滑音：上/下滑入（音符起始）；尾音下滑/上滑（音符尾部）
            sl = n.get("slide")
            if sl:
                sfr = max(2, min(ti, int(round(sl["ms"] / 1000.0 / FP))))
                if sl["kind"] in ("up", "down"):
                    t = local[:sfr] / max(FP, sl["ms"] / 1000.0)
                    off = np.clip(1.0 - t, 0.0, 1.0) ** 1.4
                    sign = -1.0 if sl["kind"] == "up" else 1.0  # 上滑入：从低处滑到主音
                    logf[:sfr] += sign * float(sl["semis"]) * off / 12.0
                else:
                    t = np.linspace(0.0, 1.0, sfr)
                    sign = -1.0 if sl["kind"] == "fall" else 1.0
                    logf[ti - sfr:] += sign * float(sl["semis"]) * (t ** 1.5) / 12.0

            # 4) 转音：尾段按级进阶梯改变音高
            rn = n.get("run")
            if rn and ti >= 6:
                rdir = 1.0 if rn["dir"] == "up" else -1.0
                rf = max(3, min(ti, int(round(ti * float(rn["frac"])))))
                steps = int(rn["steps"])
                r0 = ti - rf
                edges = np.linspace(0.0, float(rf), steps + 1)
                for k in range(steps):
                    a0 = r0 + int(round(edges[k]))
                    a1 = r0 + int(round(edges[k + 1]))
                    if a1 > a0:
                        logf[a0:a1] += rdir * float(rn["semis"]) * (k + 1) / 12.0

            # 5) 连唱滑音（portamento）：与上一音高不同的连唱音符，从上一音的音高
            #    在 ~35ms 内平滑滑到本音高，替代“硬切”起音，接近真人连唱的喉位过渡。
            if from_prev and prev_n is not None and not sl and ti >= 4:
                gl = max(2, min(int(round(0.035 / FP)), max(2, ti // 3)))
                d_logf = float(np.log2(midi_to_hz(prev_n["pitch"])) - base_logf)
                if abs(d_logf) * 12.0 > 0.35:
                    gw = 0.5 * (1.0 + np.cos(np.pi * np.linspace(0.0, 1.0, gl)))  # 1 → 0
                    logf[:gl] += d_logf * gw

            # 6) 同音重复：连唱但音高相同（如“的的”“人人”），真人会重新起音，
            #    这里给一个极短的音头回勾，避免两字被连成一个长音。
            same_rep = bool(from_prev and prev_n is not None and int(prev_n["pitch"]) == int(n["pitch"]))
            if same_rep and ti >= 4 and HUMANIZE > 0:
                rf = max(2, min(int(round(0.03 / FP)), max(2, ti // 4)))
                logf[:rf] -= (0.45 * HUMANIZE) * (1.0 - np.linspace(0.0, 1.0, rf)) ** 1.3 / 12.0

            # 7) 音高慢速漂移（几十音分内的“不稳”）+ 句尾松音（长音收尾轻微下沉）
            if HUMANIZE > 0 and ti >= 3:
                npts = max(2, ti // 10)
                drift = np.interp(local, np.linspace(0.0, float(local[-1]), npts),
                                  hrng.standard_normal(npts)) * 0.055 * HUMANIZE
                logf += drift / 12.0
                if (not to_next) and dur_sec >= 0.45:
                    fend = max(3, min(ti - 1, int(round(min(0.13, dur_sec * 0.35) / FP))))
                    logf[ti - fend:] -= (0.22 * HUMANIZE) * (np.linspace(0.0, 1.0, fend) ** 1.5) / 12.0

            # 唱法对频谱包络的塑形（共振峰缩放 / 倾斜）与气声（非周期性）
            # 力度（MIDI velocity，1..127）除了响度也改变音色：重音更亮更实、弱音更柔更多气声
            vel_raw = float(n.get("vel", 100) or 100) / 100.0
            if HUMANIZE > 0:
                # 力度微扰：同一力度重复弹的音，唱出来也不会一模一样
                vel_raw *= 1.0 + 0.05 * HUMANIZE * float(hrng.standard_normal())
            vel_n = max(0.08, min(1.35, vel_raw))
            tilt_vel = max(-0.9, min(0.9, (vel_n - 0.85) * 1.8))
            tilt_all = st["tilt"] + tilt_vel
            if abs(st["formant"] - 1.0) > 1e-3 or abs(tilt_all) > 1e-3:
                nb = sp_t.shape[1]
                if abs(st["formant"] - 1.0) > 1e-3:
                    src = np.clip(np.arange(nb, dtype=float) / st["formant"], 0.0, nb - 1.0)
                    j0 = np.floor(src).astype(int)
                    j1 = np.minimum(j0 + 1, nb - 1)
                    w = src - j0
                    sp_t = np.ascontiguousarray(sp_t[:, j0] * (1.0 - w) + sp_t[:, j1] * w)
                if abs(tilt_all) > 1e-3:
                    freqs = np.linspace(0.0, SR / 2.0, sp_t.shape[1])
                    gdb = tilt_all * np.log2(np.maximum(freqs, 60.0) / 1000.0)
                    sp_t = np.ascontiguousarray(sp_t * (10.0 ** (gdb / 20.0))[None, :])
            breath_vel = max(0.0, 0.9 - vel_n) * 0.10
            if st["breath"] > 1e-3 or breath_vel > 1e-3:
                ap_add = st["breath"] * 0.55 + breath_vel
                ap_t = np.ascontiguousarray(np.clip(ap_t + ap_add * (1.0 - np.clip(ap_t, 0.0, 1.0)), 0.0, 0.98))

            f0_t = np.zeros(ti, dtype=np.float64)
            f0_t[voiced_t] = 2.0 ** logf[voiced_t]

            # 8) 微时序：真人不会每个音都精确踩在格子上，非连唱的音头给 ±6ms 的轻微前后摆
            t_jit = 0.0
            if HUMANIZE > 0 and not from_prev:
                t_jit = float(np.clip(hrng.standard_normal() * 0.006 * HUMANIZE, -0.014, 0.014))

            # 写进乐句帧网格：与上一音重叠的部分按位置加权混合（代替采样域的交叉淡化）
            i0f = max(0, int(round((n["start"] * beat_sec - ph_start + t_jit) / FP)))
            i1f = min(n_tot, i0f + ti)
            if i1f > i0f:
                k_ov = max(0, min(i1f - i0f, prev_end_f - i0f))
                if k_ov > 0:
                    w = np.linspace(0.0, 1.0, k_ov)
                    wa = w[:, None]
                    sp_all[i0f:i0f + k_ov] = sp_all[i0f:i0f + k_ov] * (1.0 - wa) + sp_t[:k_ov] * wa
                    ap_all[i0f:i0f + k_ov] = ap_all[i0f:i0f + k_ov] * (1.0 - wa) + ap_t[:k_ov] * wa
                    f0_all[i0f:i0f + k_ov] = f0_all[i0f:i0f + k_ov] * (1.0 - w) + f0_t[:k_ov] * w
                    voiced_all[i0f:i0f + k_ov] |= voiced_t[:k_ov]
                rest = i1f - i0f - k_ov
                if rest > 0:
                    sp_all[i0f + k_ov:i1f] = sp_t[k_ov:k_ov + rest]
                    ap_all[i0f + k_ov:i1f] = ap_t[k_ov:k_ov + rest]
                    f0_all[i0f + k_ov:i1f] = f0_t[k_ov:k_ov + rest]
                    voiced_all[i0f + k_ov:i1f] |= voiced_t[k_ov:k_ov + rest]
                prev_end_f = max(prev_end_f, i1f)

            # 力度曲线：1.15 次幂让弱音更轻、强音更实（与试听合成器的力度曲线一致）
            gain = max(0.18, min(1.45, vel_n ** 1.15)) * st["level"]
            spans.append((
                int(round(i0f * FP * SR)), int(round((i0f + ti) * FP * SR)),
                gain, n.get("sustain") or "", dur_sec,
                bool(from_prev and not same_rep), bool(to_next),
            ))

            # yi 音：音符尾部追加元音延展（yi / a / o / e / u）
            yi = n.get("yi")
            if yi:
                yf = max(4, int(round((yi["ms"] / 1000.0) / FP)))
                lf = np.arange(yf) * FP
                yibase = np.log2(midi_to_hz(n["pitch"]))
                if vib * st["vib"] > 1e-3:
                    yibase_arr = yibase + 0.16 * vib * st["vib"] * np.sin(2.0 * np.pi * st["vib_rate"] * (lf + dur_sec)) / 12.0
                else:
                    yibase_arr = np.full(yf, yibase)
                vy = _vowel_sample(2.0 ** yibase_arr, yi["vowel"], fade_out=0.07)
                if len(vy):
                    rmsv = float(np.sqrt(np.mean(vy ** 2) + 1e-12))
                    pos = int(round((i0f + ti) * FP * SR))
                    if pos + len(vy) > len(extra):
                        extra = np.concatenate([extra, np.zeros(pos + len(vy) - len(extra))])
                    extra[pos:pos + len(vy)] += vy * (0.075 * gain * 0.92) / rmsv

            done += 1
            pg(0.04 + 0.48 * ((pi + 0.5 + 0.5 * done / max(1, total)) / max(1, n_phr)), "WORLD 调校音符")

        # 整句一次性合成 + 采样域塑形：字与字之间只做频谱帧过渡，不再各自起停
        if not spans:
            continue
        y = pw.synthesize(np.ascontiguousarray(f0_all), np.ascontiguousarray(sp_all),
                          np.ascontiguousarray(ap_all), SR, frame_period=FRAME_MS)
        y = np.asarray(y, dtype=np.float64)
        need = max(int(round(n_tot * FP * SR)), len(extra))
        if len(y) < need:
            y = np.pad(y, (0, need - len(y)))

        # 力度 / 长音形态 / 非连唱音头音尾的短淡入淡出，全部写成一条增益曲线
        gcurve = np.ones(len(y), dtype=np.float64)
        for (s0, s1, g, sus, dur_s, fpz, tnz) in spans:
            a = max(0, min(len(y), s0))
            b = max(a, min(len(y), s1))
            if b - a < 8:
                continue
            seg = np.full(b - a, g, dtype=np.float64)
            tt = np.linspace(0.0, 1.0, b - a)
            if sus == "cresc":
                seg *= 0.55 + 0.45 * tt
            elif sus == "dim":
                seg *= 1.0 - 0.45 * tt
            elif sus == "swell":
                seg *= 0.40 + 0.60 * np.sin(np.pi * tt) ** 1.1
            elif HUMANIZE > 0 and dur_s >= 1.0:
                # 长音的音量微弧：真人撑一个长音时气息有起伏，不是一条电平直线
                seg *= 1.0 + 0.05 * HUMANIZE * np.sin(np.pi * tt)
            atk = 0 if fpz else int(max(0.002, min(st["attack"], 0.02)) * SR)
            rel = 0 if tnz else int(max(0.006, min(st["release"], 0.05)) * SR)
            if atk > 1 and b - a > atk + 2:
                seg[:atk] *= np.sin(0.5 * np.pi * np.linspace(0.0, 1.0, atk)) ** 2
            if rel > 1 and b - a > rel + 2:
                seg[-rel:] *= np.cos(0.5 * np.pi * np.linspace(0.0, 1.0, rel)) ** 2
            gcurve[a:b] = seg
        # 音符之间的力度差用 ~20ms 汉宁窗过渡，杜绝台阶式的“蹦”
        kk = max(3, int(0.02 * SR))
        wv = np.hanning(kk + 2)[1:-1]
        wv = wv / wv.sum()
        pad = kk // 2
        gcurve = np.convolve(np.pad(gcurve, (pad, pad), mode="edge"), wv, mode="same")[pad:pad + len(gcurve)]

        # 电平统一：只统计真正有浊音（元音）的样点，避免乐句里的空档把电平压低
        vmask_s = np.interp(np.arange(len(y)) / SR, np.arange(n_tot) * FP, voiced_all.astype(float))
        mask = vmask_s > 0.5
        if not np.any(mask):
            mask = gcurve > 1e-3
        rms_ph = float(np.sqrt(np.mean(y[mask] ** 2))) if np.any(mask) else 0.0
        if rms_ph > 1e-9:
            y *= 0.075 / rms_ph
        y *= gcurve
        if len(extra):
            m2 = min(len(y), len(extra))
            y[:m2] += extra[:m2]

        # 驱动（饱和）
        if st["drive"] > 1e-3 and len(y):
            pk0 = float(np.max(np.abs(y))) + 1e-9
            gdrv = 1.0 + st["drive"] * 2.2
            y = pk0 * np.tanh(y / pk0 * gdrv) / np.tanh(gdrv)
        # 哭腔起伏（整句连续，比逐音符更自然）
        if st["sob"] > 1e-3 and len(y):
            samp_t = np.arange(len(y)) / SR
            y = y * (1.0 + st["sob"] * 1.4 * np.sin(2.0 * np.pi * 6.2 * samp_t + 0.6))
        # 呼吸噪声（按浊音帧加权，避免噪声出现在辅音上）
        if st["noise"] > 1e-3 and len(y):
            rngn = np.random.default_rng(131 + pi * 17)
            nz = rngn.normal(0.0, 1.0, len(y))
            nz = np.concatenate([[0.0], np.diff(nz)]) * 0.7
            rms0 = float(np.sqrt(np.mean(y ** 2) + 1e-12))
            y = y + nz * rms0 * st["noise"] * 2.2 * (0.35 + 0.65 * vmask_s)
        pk = float(np.max(np.abs(y))) if len(y) else 0.0
        if pk > 0.92:
            y *= 0.92 / pk

        i0 = int(round(ph_start * SR))
        i1 = min(len(guide), i0 + len(y))
        if i1 > i0:
            guide[i0:i1] += y[:i1 - i0]

    # 换气：自动（乐句间隙）+ 手动标记，把合成的吸气噪声叠加进导唱，SVC 后得到自然换气
    bcfg = breath or {}
    auto_b = bool(bcfg.get("auto", False))
    b_strength = float(bcfg.get("strength", 0.8) or 0.0)
    b_len = max(0.08, min(0.8, float(bcfg.get("length", 0.3) or 0.3)))
    n_breaths = 0
    if b_strength > 0.01:
        from server.dsp import make_breath
        # 自动：每个乐句前若有足够间隙，在句首前补一口气
        if auto_b and len(phrases) > 1:
            for pi2 in range(1, len(phrases)):
                prev_end = max(x["start"] + x["dur"] for x in phrases[pi2 - 1]) * beat_sec
                nxt_start = min(x["start"] for x in phrases[pi2]) * beat_sec
                gap = nxt_start - prev_end
                if gap >= 0.12:
                    dur_b = max(0.08, min(b_len, gap - 0.02))
                    smp = make_breath(dur_b, b_strength, SR, seed=1000 + pi2)
                    end_i = int((nxt_start - 0.015) * SR)
                    st_i = max(0, end_i - len(smp))
                    m = min(len(smp), len(guide) - st_i)
                    if m > 0 and st_i >= 0:
                        guide[st_i:st_i + m] += smp[:m]
                        n_breaths += 1
        # 手动标记（拍）：吸气在该拍之前完成
        for k, mb in enumerate(bcfg.get("manual") or []):
            try:
                tb = float(mb) * beat_sec
            except Exception:
                continue
            if tb <= 0.05 or tb > total_sec + 0.2:
                continue
            smp = make_breath(b_len, b_strength, SR, seed=5000 + k)
            end_i = int((tb - 0.01) * SR)
            st_i = max(0, end_i - len(smp))
            m = min(len(smp), len(guide) - st_i)
            if m > 0:
                guide[st_i:st_i + m] += smp[:m]
                n_breaths += 1

    # 结尾保证 0.4 s 尾音空间
    peak = np.max(np.abs(guide))
    if peak > 0.94:
        guide *= 0.94 / peak
    out_path = os.path.join(workdir, "guide.wav")
    sf.write(out_path, guide.astype(np.float32), SR, subtype="PCM_16")
    info = {
        "duration": round(len(guide) / SR, 3),
        "phrases": len(phrases),
        "notes": len(notes),
        "align": align_stats,
        "tts_voice": tts_voice,
        "tts_engine": tts_dispatch.last_info().get("engine") or "",
        "tts_fallback": bool(tts_dispatch.last_info().get("fallback")),
        "tts_fallback_reason": str(tts_dispatch.last_info().get("reason") or "")[:180],
        "bpm": bpm,
        "transpose": transpose,
        "breaths": n_breaths,
        "style": style_key,
        "style_label": st["label"],
        "tech": sing_styles.count_tech(notes),
    }
    return out_path, info
