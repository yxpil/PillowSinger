# -*- coding: utf-8 -*-
"""人声转录：音频 → 音符(音高/时值/歌词/拼音) + BPM + 自动对应伴奏。

- 歌词与字级时间：faster-whisper（与导唱对齐同一模型，自动复用缓存）
- 音高：RMVPE（歌声专用模型，pretrain/rmvpe.pt），失败回退 torchcrepe / librosa.pyin
- 拼音：pypinyin（带声调 & 数字调）
- 对应音乐：按识别到的音符调性生成和弦铺底 + 低音（dsp.make_accompaniment）
"""
import os
import re
import sys
import threading
import time

import numpy as np
import soundfile as sf

from server import config, dsp, ffmpeg_util

SR = 44100
CJK_RE = re.compile(r"[\u4e00-\u9fff]")


def _pinyin(ch):
    try:
        from pypinyin import lazy_pinyin, Style
        tone = lazy_pinyin(ch, style=Style.TONE)[0]
        tone3 = lazy_pinyin(ch, style=Style.TONE3)[0]
        plain = lazy_pinyin(ch, style=Style.NORMAL)[0]
        return tone3, tone, plain
    except Exception:
        return "", "", ""


_RMVPE = None
_RMVPE_STATE = 0  # 0=未尝试 1=可用 2=不可用
_RMVPE_LOCK = threading.Lock()


def _rmvpe_model():
    """加载并缓存 RMVPE 音高模型（单例；失败一次后不再重试，避免反复卡启动）。"""
    global _RMVPE, _RMVPE_STATE
    if _RMVPE_STATE:
        return _RMVPE if _RMVPE_STATE == 1 else None
    with _RMVPE_LOCK:
        if _RMVPE_STATE:
            return _RMVPE if _RMVPE_STATE == 1 else None
        try:
            import torch
            if config.ROOT not in sys.path:
                sys.path.insert(0, config.ROOT)
            from modules.F0Predictor.rmvpe.inference import RMVPE
            weight = os.path.join(config.ROOT, "pretrain", "rmvpe.pt")
            if not os.path.exists(weight):
                raise FileNotFoundError(weight)
            dev = "cuda" if torch.cuda.is_available() else "cpu"
            _RMVPE = RMVPE(weight, device=dev, dtype=torch.float32, hop_length=160)
            _RMVPE_STATE = 1
        except Exception as e:
            print("[transcribe] RMVPE unavailable:", type(e).__name__, str(e)[:120], flush=True)
            _RMVPE = None
            _RMVPE_STATE = 2
    return _RMVPE


def rmvpe_f0(y, sr=SR):
    """RMVPE 音高提取，返回 (times, f0_hz)；模型不可用时返回 None。

    RMVPE 内部固定按 16 kHz / hop=160 推理，即 10 ms 一帧（与输入采样率无关，
    内部自带重采样），所以时间轴直接按 0.01 s 递推，不需要再换算 hop。
    """
    model = _rmvpe_model()
    if model is None:
        return None
    import torch
    x = torch.from_numpy(np.ascontiguousarray(np.asarray(y, dtype=np.float32)))
    f0 = model.infer_from_audio(x, sample_rate=int(sr), thred=0.03)
    f0 = f0.detach().cpu().numpy().astype(np.float32)
    times = np.arange(len(f0), dtype=np.float32) * 0.01
    return times, f0


def f0_track(y, sr=SR):
    """返回 (times, f0_hz)。优先 RMVPE，失败回退 torchcrepe / librosa.pyin。"""
    got = rmvpe_f0(y, sr)
    if got is not None:
        return got
    try:
        import torch
        import torchcrepe
        dev = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        audio = torch.tensor(np.asarray(y, dtype=np.float32)).unsqueeze(0)
        hop = 512
        f0, pd = torchcrepe.predict(
            audio, sr, hop_length=hop, fmin=65.0, fmax=1050.0,
            model="full", batch_size=512, device=dev, return_periodicity=True,
        )
        pd = torchcrepe.filter.median(pd, 3)
        f0 = torchcrepe.filter.mean(f0, 3)
        f0[pd < 0.21] = 0.0
        f0 = f0.squeeze(0).cpu().numpy().astype(np.float32)
        times = np.arange(len(f0), dtype=np.float32) * hop / sr
        return times, f0
    except Exception as e:
        print("[transcribe] torchcrepe unavailable:", type(e).__name__, str(e)[:80], flush=True)
    import librosa
    hop = 512
    f0, _vflag, _vprob = librosa.pyin(np.asarray(y, dtype=np.float32), fmin=65.0, fmax=1050.0, sr=sr,
                                      frame_length=2048, hop_length=hop, fill_na=0.0)
    f0 = np.nan_to_num(f0, nan=0.0).astype(np.float32)
    times = np.arange(len(f0), dtype=np.float32) * hop / sr
    return times, f0


def _pitch_for_span(times, f0, s, e, fallback=60):
    m = (times >= max(0.0, s - 0.03)) & (times <= e + 0.03) & (f0 > 55.0) & (f0 < 1200.0)
    vals = f0[m]
    if len(vals) < 2:
        m = (times >= max(0.0, s - 0.12)) & (times <= e + 0.12) & (f0 > 55.0) & (f0 < 1200.0)
        vals = f0[m]
    if not len(vals):
        return fallback
    med = float(np.median(vals))
    midi = 69 + 12 * np.log2(med / 440.0)
    return int(max(36, min(96, round(midi))))


# ------------------------------------------------------------------ 音高清理 / 音符事件
def _clean_f0(f0, voiced_min=55.0, voiced_max=1200.0):
    """清理八度跳变（CREPE 常见的偶发倍频/半频毛刺）。

    以最近几个有声帧的中位数作参考：若当前帧偏离超过 8.5 半音且折叠 ±12
    后回到参考附近，并且这种偏离没有持续（约 100ms 内就回去），就视为
    毛刺折回；持续存在的八度跳跃（真实高音/低音）保留。
    """
    f0 = np.asarray(f0, dtype=np.float64)
    voiced = (f0 > voiced_min) & (f0 < voiced_max)
    idx = np.flatnonzero(voiced)
    if len(idx) < 6:
        return f0.astype(np.float32)
    midi = 69.0 + 12.0 * np.log2(f0[idx] / 440.0)
    # 3 点中值：先削掉单帧跳点（滑音/颤音的真实转折会连续多帧，不会被削弱）
    if len(midi) >= 3:
        sm = midi.copy()
        sm[1:-1] = np.median(np.stack([midi[:-2], midi[1:-1], midi[2:]]), axis=0)
        midi = sm
    out = midi.copy()
    refs = []
    n = len(midi)
    look = 9
    for k in range(n):
        p = float(midi[k])
        if len(refs) >= 4:
            ref = float(np.median(refs[-9:]))
            if abs(p - ref) > 8.5:
                cand = p - 12.0 * round((p - ref) / 12.0)
                if abs(cand - ref) < 4.5:
                    nxt = midi[k:min(n, k + look)]
                    sustained = float(np.mean(np.abs(nxt - p) < 4.0)) >= 0.75
                    if not sustained:
                        p = cand
        out[k] = p
        refs.append(p)
    f0c = np.zeros_like(f0, dtype=np.float64)
    f0c[idx] = 440.0 * np.power(2.0, (out - 69.0) / 12.0)
    return f0c.astype(np.float32)


def _rms_span(x, sr, s, e):
    """取 [s, e) 秒区间的音频 RMS（用于估计音符力度）。"""
    i0 = max(0, int(float(s) * sr))
    i1 = min(len(x), int(float(e) * sr))
    if i1 <= i0:
        return 0.0
    seg = np.asarray(x[i0:i1], dtype=np.float64)
    return float(np.sqrt(np.mean(seg ** 2) + 1e-12))


def _event_pitch(midi_seg, fallback=60.0):
    """取一段音高曲线的“主音高”：先找最集中的 0.5 半音直方图峰值，再取峰附近帧的中位数。

    比整段直接取中位数更抗滑音：长滑音/过渡帧不会把音高拉到两个音中间。
    """
    x = np.asarray(midi_seg, dtype=np.float64)
    if len(x) == 0:
        return fallback
    if len(x) < 5:
        return float(np.median(x))
    lo = float(np.floor(x.min())) - 0.5
    hi = float(np.ceil(x.max())) + 0.5
    edges = np.arange(lo, hi + 0.5, 0.5)
    if len(edges) < 3:
        return float(np.median(x))
    hist, _ = np.histogram(x, bins=edges)
    if len(hist) >= 3:
        sh = np.convolve(hist.astype(np.float64), np.array([0.25, 0.5, 0.25]), mode="same")
    else:
        sh = hist.astype(np.float64)
    k = int(np.argmax(sh))
    center = float(0.5 * (edges[k] + edges[k + 1]))
    core = x[np.abs(x - center) <= 1.6]
    if len(core) < max(2, int(0.3 * len(x))):
        core = x
    return float(np.median(core))


def _detect_note_events(times, f0, min_dur=0.08, split_semi=3.0, win=8, look=4, min_frames=None):
    """从 f0 曲线检测稳定音高事件（秒制），并把每个连续有声段完整切成音符。

    - 连续有声段内：以当前音符开头几帧的中位音高为基准，只有后续至少
      look+4 帧都持续偏离超过 split_semi 半音才切开（单帧毛刺、颤音不会
      误切；真实的滑音/换音会切到新音高上）。
    - 切出来的过短碎片并回音高更接近的相邻段，而不是丢掉——避免有声的
      “滑音段”出现空洞导致歌词丢失。
    - 每段音高用 _event_pitch 取主音高（抗长滑音拖偏）。
    返回 [{start,end,pitch}]，用于把歌词对齐到真实音符。
    """
    times = np.asarray(times, dtype=np.float64)
    f0 = np.asarray(f0, dtype=np.float64)
    n = len(f0)
    if n == 0:
        return []
    hop = float(times[1] - times[0]) if n > 1 else 0.0116
    if min_frames is None:
        min_frames = max(4, int(round(min_dur / max(hop, 1e-3))))
    voiced = (f0 > 55.0) & (f0 < 1200.0)
    midi = np.zeros(n, dtype=np.float64)
    midi[voiced] = 69.0 + 12.0 * np.log2(f0[voiced] / 440.0)

    events = []
    i = 0
    while i < n:
        if not voiced[i]:
            i += 1
            continue
        j = i + 1
        while j < n and voiced[j]:
            j += 1
        # [i, j) 为连续有声段
        if (j - i) < max(3, min_frames // 2):
            i = j
            continue
        raw = []
        seg_start = i
        k = i + 1
        while k < j:
            if k - seg_start >= 3:
                # 当前音符的基准音高：段开头最多 win 帧的中位数
                cur = float(np.median(midi[seg_start:min(k, seg_start + win)]))
                nxt_idx = min(j, k + look)
                nxt = float(np.median(midi[k:nxt_idx]))
                if abs(nxt - cur) > split_semi:
                    sust_idx = min(j, k + look + 4)
                    sust = float(np.median(midi[k:sust_idx]))
                    if abs(sust - cur) > split_semi:
                        raw.append((seg_start, k))
                        seg_start = k
                        k += 1
                        continue
            k += 1
        raw.append((seg_start, j))

        # 过短碎片合并到音高更接近的相邻段（保持连续覆盖，不产生空洞）
        segs = [list(x) for x in raw]

        def seg_dur(ab):
            return float(times[ab[1] - 1] + hop - times[ab[0]])

        while len(segs) > 1:
            durs = [seg_dur(x) for x in segs]
            short_i = int(np.argmin(durs))
            if durs[short_i] >= min_dur:
                break
            if short_i == 0:
                other = 1
            elif short_i == len(segs) - 1:
                other = len(segs) - 2
            else:
                pi = _event_pitch(midi[segs[short_i][0]:segs[short_i][1]])
                pl = _event_pitch(midi[segs[short_i - 1][0]:segs[short_i - 1][1]])
                pr = _event_pitch(midi[segs[short_i + 1][0]:segs[short_i + 1][1]])
                other = short_i - 1 if abs(pi - pl) <= abs(pi - pr) else short_i + 1
            a = min(short_i, other)
            b = max(short_i, other)
            segs[a] = [segs[a][0], segs[b][1]]
            del segs[b]
        for a, b in segs:
            s = float(times[a])
            e = float(times[b - 1] + hop)
            if e - s < min_dur * 0.75:
                continue
            med = _event_pitch(midi[a:b])
            events.append({
                "start": round(s, 3),
                "end": round(e, 3),
                "pitch": int(max(36, min(96, round(med)))),
            })
        i = j

    # 合并碎片：间隙很小且音高相同的相邻事件合并
    merged = []
    for ev in sorted(events, key=lambda e: e["start"]):
        if (merged and ev["start"] - merged[-1]["end"] <= 0.08
                and abs(ev["pitch"] - merged[-1]["pitch"]) == 0):
            merged[-1]["end"] = max(merged[-1]["end"], ev["end"])
        else:
            merged.append(dict(ev))
    return merged


def _align_tokens_to_notes(tokens, events, max_snap=0.09):
    """把歌词 token 对齐到真实音符事件（保序、不重复、不重叠、不串位）。

    - 每个字/词只对应一个真实有声事件：按时间重叠选事件，并强制事件序号
      单调递增，歌词顺序绝不乱。
    - 只落在真实有声段上的字才保留；完全落在间奏/静音/无音高处的 token
      视为 Whisper 幻听丢弃（例如器乐前奏里冒出来的词）。
    - 一个事件里落多个字时，按原始时长比例在事件内分摊起止时间。
    """
    if not tokens:
        return []
    evs = sorted(events, key=lambda e: e["start"])
    if not evs:
        return [dict(t) for t in tokens]
    n = len(evs)
    groups = {}
    cursor = 0
    for ti, t in enumerate(tokens):
        ts, te = float(t["start"]), float(t["end"])
        best = None  # (score, event_index)
        j = cursor
        while j < n:
            ev = evs[j]
            if ev["start"] > te + max_snap:
                break
            ov = min(te, ev["end"]) - max(ts, ev["start"])
            if ov > 0.0:
                score = ov
            else:
                gap = min(abs(ts - ev["end"]), abs(ev["start"] - te))
                if gap <= max_snap:
                    score = -gap
                else:
                    j += 1
                    continue
            if best is None or score > best[0] + 1e-9:
                best = (score, j)
            j += 1
        if best is None:
            continue
        j = best[1]
        groups.setdefault(j, []).append(ti)
        cursor = j

    out = []
    for j in sorted(groups):
        ev = evs[j]
        idxs = groups[j]
        es, ee = float(ev["start"]), float(ev["end"])
        span = max(0.02, ee - es)
        weights = [max(0.02, float(tokens[ti]["end"]) - float(tokens[ti]["start"])) for ti in idxs]
        tot = float(sum(weights)) or 1.0
        m = len(idxs)
        # 用累计权重求分界点（避免逐字累加 + 取整把后面的字压成零时长/同一起点）
        bounds = [es]
        acc = 0.0
        for k in range(m - 1):
            acc += weights[k]
            b = round(es + span * acc / tot, 3)
            bounds.append(round(max(bounds[-1] + 0.012, b), 3))
        end_b = round(ee, 3)
        # 边界不能超过事件末尾：若字数太多挤不下，均匀压缩到事件内
        if bounds[-1] >= end_b - 0.012 * (m - 1):
            step = max(0.012, span / m)
            bounds = [round(es + k * step, 3) for k in range(m)]
            end_b = round(max(ee, bounds[-1] + step), 3)
        bounds.append(end_b)
        for k, ti in enumerate(idxs):
            t = dict(tokens[ti])
            t["start"] = bounds[k]
            t["end"] = max(bounds[k] + 0.012, bounds[k + 1])
            t["pitch"] = ev["pitch"]
            out.append(t)
    out.sort(key=lambda t: (t["start"], t["end"]))
    return out


# ------------------------------------------------------------------ Whisper 识别
_S2T = None


def _to_simplified(text):
    """繁体 → 简体（Whisper 中文常混出繁体字）；未安装 opencc 时原样返回。"""
    global _S2T
    if not text or not CJK_RE.search(text):
        return text
    try:
        if _S2T is None:
            from opencc import OpenCC
            _S2T = OpenCC("t2s")
        if _S2T is not False:
            return _S2T.convert(text)
    except Exception:
        _S2T = False
    return text


def _detect_lang(model, src_wav):
    try:
        lang, prob, _all = model.detect_language(audio=src_wav)
        return lang or "", float(prob or 0.0)
    except Exception:
        return "", 0.0


def build_tokens(src_wav, progress=None):
    """Whisper 识别 + 拆成单字/单词级 token（秒制）。"""
    from server.guide import whisper_model
    def pg(f, l):
        if progress:
            progress(f, l)
    pg(0.04, "检测语言 / 人声活动")
    model = whisper_model()
    lang, lang_prob = _detect_lang(model, src_wav)
    # 先检测语言：只有中文歌曲才用简体中文提示词，避免影响其他语种
    prompt = None
    if lang.lower().startswith("zh") or (not lang and lang_prob < 0.5):
        prompt = "以下是普通话歌曲的歌词，请用简体中文输出。"
    pg(0.10, "Whisper 识别歌词与时间")
    kw = dict(
        language=lang or None, beam_size=5, best_of=5,
        vad_filter=True, word_timestamps=True,
        condition_on_previous_text=False,
        temperature=[0.0, 0.2, 0.4],
        no_speech_threshold=0.6, log_prob_threshold=-1.0,
    )
    if prompt:
        kw["initial_prompt"] = prompt
    try:
        segs, info = model.transcribe(src_wav, **kw)
    except TypeError:
        kw.pop("best_of", None); kw.pop("initial_prompt", None)
        segs, info = model.transcribe(src_wav, **kw)
    tokens = []
    for s in segs:
        for w in getattr(s, "words", []) or []:
            txt = (w.word or "").strip()
            if not txt:
                continue
            ws, we = float(w.start), float(w.end)
            if we <= ws:
                we = ws + 0.05
            txt = _to_simplified(txt)
            cjk = [c for c in txt if CJK_RE.match(c)]
            if cjk:
                d = max(0.05, we - ws) / len(cjk)
                for k, c in enumerate(cjk):
                    tokens.append({"lyric": c, "start": ws + k * d, "end": ws + (k + 1) * d, "kind": "cjk"})
            else:
                clean = re.sub(r"[^A-Za-z0-9']", "", txt)
                if clean:
                    tokens.append({"lyric": clean[:12], "start": ws, "end": we, "kind": "latin"})
    tokens.sort(key=lambda t: t["start"])
    # 去重叠（给后续音高事件对齐一个干净的输入；真正的音符边界由事件决定）
    out = []
    last_start = -0.1
    for t in tokens:
        st = max(t["start"], last_start + 0.03)
        en = max(t["end"], st + 0.06)
        if en - st > 4.0:
            en = st + 4.0
        out.append({"lyric": t["lyric"], "start": round(st, 3), "end": round(en, 3), "kind": t["kind"]})
        last_start = st
    return out, {"language": getattr(info, "language", lang) or lang,
                 "lang_prob": round(float(getattr(info, "language_probability", lang_prob) or 0), 3)}


def transcribe_audio(src_path, workdir, make_music=True, progress=None, job_id=None):
    """主流程。返回 result dict（notes 为秒制；music 为生成伴奏信息）。"""
    os.makedirs(workdir, exist_ok=True)
    def pg(f, l):
        if progress:
            progress(max(0.0, min(1.0, f)), l)

    pg(0.01, "解码音频（FFmpeg）")
    wav44 = os.path.join(workdir, "src44.wav")
    wav16 = os.path.join(workdir, "src16.wav")
    ffmpeg_util.to_wav(src_path, wav44, sr=SR, channels=1)
    ffmpeg_util.to_wav(src_path, wav16, sr=16000, channels=1)
    x, _sr = sf.read(wav44, dtype="float32")
    x = np.asarray(x, dtype=np.float32).reshape(-1)
    dur = round(len(x) / SR, 3)

    tokens, winfo = build_tokens(wav16, progress=lambda f, l: pg(0.04 + 0.30 * f, l))
    if not tokens:
        raise ValueError("没有识别到歌词（音频可能无人声或太短）")

    pg(0.38, "提取音高（RMVPE）")
    times, f0 = f0_track(x, SR)
    f0 = _clean_f0(f0)

    # 用真实音高事件把歌词吸附到音符边界，避免 Whisper 时间戳把字排错位置
    events = _detect_note_events(times, f0)
    tokens = _align_tokens_to_notes(tokens, events)
    if not tokens:
        raise ValueError("没有识别到与歌唱音高对应的歌词（音频可能不是清晰人声）")

    notes = []
    prev_pitch = 60
    for i, t in enumerate(tokens):
        # 已按音高事件对齐的 token 直接采用事件音高，否则回退到窗口中位数
        p = t.get("pitch") if t.get("pitch") is not None else _pitch_for_span(times, f0, t["start"], t["end"], fallback=prev_pitch)
        # 只做极端越界保护：不做“偏离全局中位数就移八度”的折叠，
        # CREPE 的偶发八度毛刺已在 _clean_f0 清理；真实低音/高音要保留原八度。
        p = int(max(36, min(96, round(p))))
        prev_pitch = p
        if t["kind"] == "cjk":
            tone3, tone, plain = _pinyin(t["lyric"])
        else:
            tone3, tone, plain = t["lyric"], t["lyric"], t["lyric"]
        notes.append({
            "start": round(t["start"], 3),
            "dur": round(max(0.06, t["end"] - t["start"]), 3),
            "pitch": int(p),
            "vel": 100,
            "lyric": t["lyric"],
            "pinyin": tone3,
            "pinyin_tone": tone,
            "pinyin_plain": plain,
        })
        if i % 20 == 0:
            pg(0.45 + 0.25 * i / max(1, len(tokens)), f"对齐拼音与音高 {i + 1}/{len(tokens)}")

    # 力度：按每个音符在原干声里的能量（RMS → dB）估一个 1..127 的 vel，
    # 这样转录出来的人声不是全 100 的死板力度，演唱时强弱会跟着原唱走。
    if notes:
        rms = np.array([_rms_span(x, SR, n["start"], n["start"] + n["dur"]) for n in notes], dtype=np.float64)
        top = float(rms.max()) if len(rms) else 0.0
        if top > 1e-5:
            db = 20.0 * np.log10(np.maximum(rms, 1e-6) / top)  # ≤ 0，0 为最响的音符
            vel = np.clip(np.round(120.0 + db * (72.0 / 24.0)), 48, 120)  # -24 dB 及以下记 48
            for k, n in enumerate(notes):
                n["vel"] = int(vel[k])

    pg(0.72, "估计 BPM")
    bpm = dsp.estimate_bpm(x, SR) or 84.0
    if bpm < 60:
        bpm *= 2
    # 工程 BPM 为整数；这里同样取整，保证伴奏与音符/工程速度一致不漂移
    bpm = float(round(bpm))

    result = {
        "duration": dur,
        "bpm": bpm,
        "notes": notes,
        "lyrics": "".join(n["lyric"] for n in notes),
        "pinyin": " ".join(n["pinyin_tone"] or n["pinyin"] for n in notes),
        "language": winfo.get("language", ""),
        "music": None,
    }
    if make_music:
        pg(0.78, "生成对应伴奏（和弦 + 低音）")
        music, minfo = dsp.make_accompaniment(notes, dur, bpm=bpm)
        mpath = os.path.join(workdir, "music.wav")
        sf.write(mpath, music, SR, subtype="PCM_16")
        minfo = dict(minfo)
        if job_id:
            minfo["url"] = f"/api/jobs/{job_id}/audio/music.wav"
            minfo["filename"] = "music.wav"
        result["music"] = minfo
    pg(1.0, "转录完成")
    return result
