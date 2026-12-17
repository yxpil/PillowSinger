# -*- coding: utf-8 -*-
"""工程渲染：多轨（人声轨 + 音频轨）→ 合唱/卡农多声部 → 每轨效果链/虚拟位置/声像/声道 → 混音 → 母带 → 多格式导出。

v0.4 新增：
- 八度升降（track.octave）
- 合唱团（track.chorus）：多个虚拟歌手，随机先后/音分扰动/声像/音量 + 每声部可设八度、音色模型、声道
- 卡农（track.canon）：按拍数延迟、音程依次进入的多声部
- 声道路由（track.channel / track.segments 片段声道 / project.channels 1..8）
- 虚拟位置（track.pos: x 左右，y 前后深度）
- 多声道混音与 WAV / FLAC 导出

同时提供专辑导出（多曲目 + 封面 + 元数据 Zip）。
"""
import base64
import io
import json
import os
import re
import zipfile
from datetime import datetime

import numpy as np
import soundfile as sf

from server import config, dsp, ensemble, ffmpeg_util, models, styles as sing_styles
from server.guide import render_guide
from server.plugins_api import PLUGINS, apply_chain_any

SR = 44100
MAX_TRACKS = 16
MAX_NOTES_PER_TRACK = 600
MAX_CHANNELS = 8


def _safe(s, n=40):
    s = re.sub(r"[^A-Za-z0-9_.\-\u4e00-\u9fff]+", "_", str(s or "")).strip("_")
    return s[:n] or "untitled"


def _sanitize_pos(raw):
    p = raw if isinstance(raw, dict) else {}
    try:
        x = float(p.get("x", 0) or 0)
    except Exception:
        x = 0.0
    try:
        y = float(p.get("y", 0) or 0)
    except Exception:
        y = 0.0
    return {"x": round(max(-1.0, min(1.0, x)), 3), "y": round(max(0.0, min(1.0, y)), 3)}


def _sanitize_segments(raw):
    out = []
    for i, s in enumerate(raw if isinstance(raw, list) else []):
        if not isinstance(s, dict):
            continue
        try:
            st = float(s.get("start", 0))
            en = float(s.get("end", 0))
        except Exception:
            continue
        if en <= st + 1e-4 or st < 0:
            continue
        sid = re.sub(r"[^A-Za-z0-9_-]", "", str(s.get("id") or f"s{i + 1}"))[:16] or f"s{i + 1}"
        try:
            ch = int(round(float(s.get("channel", 0) or 0)))
        except Exception:
            ch = 0
        try:
            g = float(s.get("gain", 0) or 0)
        except Exception:
            g = 0.0
        out.append({
            "id": sid, "start": round(st, 3), "end": round(en, 3),
            "channel": max(0, min(MAX_CHANNELS, ch)),
            "gain": round(max(-24.0, min(12.0, g)), 2),
        })
        if len(out) >= 64:
            break
    return out


def _sanitize_track(t, idx):
    if not isinstance(t, dict):
        return None
    kind = t.get("kind") if t.get("kind") in ("vocal", "audio") else "vocal"
    tid = re.sub(r"[^A-Za-z0-9_-]", "", str(t.get("id") or f"t{idx}"))[:24] or f"t{idx}"
    out = {
        "id": tid,
        "kind": kind,
        "name": str(t.get("name") or ("人声轨" if kind == "vocal" else "音频轨"))[:40],
        "volume": float(np.clip(float(t.get("volume", 0) or 0), -48, 24)),
        "pan": float(np.clip(float(t.get("pan", 0) or 0), -1, 1)),
        "expression": float(np.clip(float(t.get("expression", 1) if t.get("expression") is not None else 1), 0.0, 1.5)),
        "octave": int(np.clip(int(t.get("octave", 0) or 0), -2, 2)),
        "channel": int(np.clip(int(t.get("channel", 0) or 0), 0, MAX_CHANNELS)),
        "pos": _sanitize_pos(t.get("pos")),
        "segments": _sanitize_segments(t.get("segments")),
        "muted": bool(t.get("muted")),
        "solo": bool(t.get("solo")),
        "transpose": int(np.clip(int(t.get("transpose", 0) or 0), -24, 24)),
        "effects": t.get("effects") if isinstance(t.get("effects"), list) else [],
        "chorus": ensemble.norm_chorus(t.get("chorus")),
        "canon": ensemble.norm_canon(t.get("canon")),
    }
    if kind == "vocal":
        notes = []
        for n in t.get("notes") or []:
            try:
                st = float(n.get("start", 0))
                du = float(n.get("dur", 1))
                pi = int(round(float(n.get("pitch", 60))))
            except Exception:
                continue
            if du <= 0.01 or st < 0 or pi < 0 or pi > 127:
                continue
            item = {
                "start": st, "dur": min(64.0, max(0.04, du)), "pitch": pi,
                "vel": int(np.clip(int(n.get("vel", 100) or 100), 1, 127)),
                "lyric": str(n.get("lyric") or "").strip()[:12],
            }
            item.update(sing_styles.note_tech(n))  # v0.5：长音/倚音/转音/滑音/yi 音
            notes.append(item)
        notes.sort(key=lambda z: (z["start"], -z["pitch"]))
        out.update({
            "notes": notes[:MAX_NOTES_PER_TRACK],
            "style": sing_styles.style_id(t.get("style")),
            "modelId": str(t.get("modelId") or models.BUILTIN_ID),
            "backEngine": "guide" if t.get("backEngine") == "guide" else "svc",
            "ttsVoice": str(t.get("ttsVoice") or "zh-CN-XiaoyiNeural"),
            "vibrato": float(np.clip(float(t.get("vibrato", 0.6) or 0), 0, 1.5)),
            "noiceScale": float(np.clip(float(t.get("noiceScale", 0.05) or 0), 0, 1)),
            "breath": {
                "auto": bool((t.get("breath") or {}).get("auto", True)),
                "strength": float(np.clip(float((t.get("breath") or {}).get("strength", 0.8) or 0), 0, 2)),
                "length": float(np.clip(float((t.get("breath") or {}).get("length", 0.3) or 0.3), 0.08, 0.8)),
            },
            "breaths": [float(b) for b in (t.get("breaths") or []) if isinstance(b, (int, float)) and b >= 0][:200],
        })
    else:
        audio = t.get("audio") or {}
        aid = str(audio.get("id") or "")
        if not re.fullmatch(r"[a-f0-9]{6,32}", aid):
            aid = ""
        try:
            ach = int(audio.get("channels") or 2)
        except Exception:
            ach = 2
        # v0.11：音频轨片段剪辑（start=起始拍；trimStart/trimEnd=素材内的裁剪秒数）
        try:
            adur = max(0.0, min(86400.0, float(audio.get("duration") or 0)))
        except Exception:
            adur = 0.0
        if adur <= 0 and aid:
            # v0.11：工程未写 duration 时，直接用素材文件本身的实际时长兜底（避免片段被当成 0 秒）
            try:
                _inf = sf.info(_audio_path(aid))
                if _inf.frames > 0 and _inf.samplerate > 0:
                    adur = max(0.0, min(86400.0, float(_inf.frames) / float(_inf.samplerate)))
            except Exception:
                adur = 0.0
        try:
            a_start = max(0.0, min(4096.0, float(audio.get("start") or 0)))
        except Exception:
            a_start = 0.0
        try:
            a_ts = float(audio.get("trimStart") or 0)
        except Exception:
            a_ts = 0.0
        try:
            a_te = float(audio.get("trimEnd")) if audio.get("trimEnd") is not None else adur
        except Exception:
            a_te = adur
        if adur > 0:
            a_ts = max(0.0, min(adur, a_ts))
            a_te = max(a_ts, min(adur, a_te if np.isfinite(a_te) else adur))
            if a_te - a_ts < 0.02:
                a_ts = max(0.0, min(a_ts, adur - min(0.02, adur)))
                a_te = min(adur, a_ts + 0.02)
        else:
            a_ts = 0.0
            a_te = 0.0
        out["audio"] = {
            "id": aid, "name": str(audio.get("name") or "")[:80],
            "channels": max(1, min(MAX_CHANNELS, ach)), "duration": round(adur, 3),
            "start": round(a_start, 3), "trimStart": round(a_ts, 3), "trimEnd": round(a_te, 3),
        }
    return out


def normalize_project(project):
    p = project if isinstance(project, dict) else {}
    bpm = float(p.get("bpm") or 84.0)
    bpm = min(220.0, max(40.0, bpm))
    gtr = int(np.clip(int(p.get("transpose", 0) or 0), -24, 24))
    tracks = []
    for i, t in enumerate(p.get("tracks") or []):
        if len(tracks) >= MAX_TRACKS:
            break
        st = _sanitize_track(t, i)
        if st:
            tracks.append(st)
    master = p.get("master") if isinstance(p.get("master"), dict) else {}
    out_fmt = p.get("formats") if isinstance(p.get("formats"), list) else ["wav", "mp3"]
    fmts = [f for f in out_fmt if f in ffmpeg_util.FORMATS] or ["wav"]
    try:
        channels = int(p.get("channels") or 2)
    except Exception:
        channels = 2
    return {
        "title": str(p.get("title") or "未命名工程")[:80],
        "bpm": bpm,
        "transpose": gtr,
        "channels": max(1, min(MAX_CHANNELS, channels)),
        "tracks": tracks,
        "master": {
            "volume": float(np.clip(float(master.get("volume", 0) or 0), -24, 12)),
            "effects": master.get("effects") if isinstance(master.get("effects"), list) else [],
        },
        "formats": fmts,
    }


def _update(progress, frac, label):
    if progress:
        try:
            progress(max(0.0, min(1.0, float(frac))), label)
        except Exception:
            pass


def _audio_path(audio_id):
    if not audio_id:
        raise FileNotFoundError("音频轨没有素材")
    p = os.path.join(config.AUDIO_DIR, f"{audio_id}.wav")
    if not os.path.exists(p):
        raise FileNotFoundError(f"音频素材丢失：{audio_id}")
    return p


def _read_asset(audio_id):
    """读取音频素材（保留原始声道数 1..8），返回 (n, ch) float32。"""
    p = _audio_path(audio_id)
    try:
        a, sr = sf.read(p, dtype="float32", always_2d=True)
        a = a.astype(np.float32)
        if sr != SR and len(a):
            import librosa
            out = np.zeros((max(1, int(round(len(a) * SR / sr))), a.shape[1]), dtype=np.float32)
            for c in range(a.shape[1]):
                y = librosa.resample(a[:, c], orig_sr=sr, target_sr=SR)
                out[:, c] = y[: len(out)] if len(y) >= len(out) else np.pad(y, (0, len(out) - len(y)))
            a = out
        return a if a.ndim == 2 else a.reshape(-1, 1)
    except Exception:
        return ffmpeg_util.decode(p, SR, 2)


def _fold_stereo(a):
    a = np.asarray(a, dtype=np.float32)
    if a.ndim == 1:
        return np.stack([a, a], axis=1)
    if a.shape[1] == 1:
        return np.repeat(a, 2, axis=1)
    if a.shape[1] == 2:
        return a
    rest = a[:, 2:].mean(axis=1) * 0.45
    return np.stack([a[:, 0] + rest, a[:, 1] + rest], axis=1).astype(np.float32)


def _delay_samples(a, ms):
    d = int(round(max(0.0, float(ms)) * SR / 1000.0))
    if d <= 0:
        return a
    pad = np.zeros((d, a.shape[1]), dtype=np.float32)
    return np.concatenate([pad, a], axis=0)


def _add_into(dst, src):
    if len(src) > len(dst):
        dst = np.pad(dst, ((0, len(src) - len(dst)), (0, 0)))
    dst[: len(src)] += src
    return dst


# ================================================================== 人声轨（卡农 + 合唱多声部）
def _render_part(t, notes, semis, tdir, engine, bpm, gtr, tts_voice, model_id):
    """渲染一个"歌手声部"（导唱 → 可选换声），返回 (stereo audio, info, guide_path)。"""
    os.makedirs(tdir, exist_ok=True)
    score = {"bpm": bpm, "transpose": gtr + t["transpose"] + int(round(semis)), "notes": notes}
    breath = dict(t["breath"])
    breath["manual"] = t["breaths"]
    guide_path, ginfo = render_guide(score, tdir, tts_voice=tts_voice, vibrato=t["vibrato"], progress=None,
                                     breath=breath, style=t.get("style"))
    if t["backEngine"] == "svc":
        out_wav = os.path.join(tdir, "vocal.wav")
        engine.convert(guide_path, out_wav, model_id=model_id, tran=0, noice_scale=t["noiceScale"], progress=None)
        audio = ffmpeg_util.decode(out_wav, SR, 2)
        info = {"mode": "svc", "guide": ginfo, "model": model_id}
    else:
        audio = ffmpeg_util.decode(guide_path, SR, 2)
        info = {"mode": "guide", "guide": ginfo}
    return dsp.to_stereo(audio), info, guide_path


def _mix_sum(a, b):
    """叠加两个 (n,2) 音频（长度不同取较长，自动补零）。"""
    if a is None:
        return b.astype(np.float32)
    n = max(len(a), len(b))
    out = np.zeros((n, 2), dtype=np.float32)
    out[: len(a)] += a
    out[: len(b)] += b
    return out


def _chorus_expand(part_audio, t, part_notes, part_semis, tdir, engine, bpm, gtr, progress, base_frac, span):
    """给一个人声部叠加合唱团声部（同一音色用 DSP 克隆，指定了不同模型的声部单独导唱 + 换声）。

    返回 (主合唱混音, {指定声道: 该声道专属合唱声部混音})。指定了独立声道（1..8）的声部不进主混音，
    由 _render_vocal 单独走效果链并路由到对应声道（实现"指定歌手声道"）。
    """
    chorus = t["chorus"]
    voices = chorus.get("voices") or []
    total = len(part_audio)
    combo = np.zeros((total, 2), dtype=np.float32)
    combo[: len(part_audio)] = part_audio
    extras = {}
    n = len(voices)
    for i, v in enumerate(voices):
        if progress:
            _update(progress, base_frac + span * (i + 1) / max(1, n + 1), f"合唱声部 {i + 2}/{n + 1}：{t['name']}")
        det = float(v.get("detune") or 0.0)
        octv = int(v.get("octave") or 0)
        alt_model = str(v.get("modelId") or "")
        if alt_model and alt_model != t["modelId"] and t["backEngine"] == "svc":
            vdir = os.path.join(tdir, f"v{i + 1}_{_safe(alt_model, 16)}")
            try:
                va, _, _ = _render_part(t, part_notes, part_semis + octv * 12, vdir, engine, bpm, gtr,
                                        v.get("ttsVoice") or t["ttsVoice"], alt_model)
                if abs(det) > 1e-3:
                    va = dsp.pitch_shift(va, SR, det / 100.0, res_type="fft")
            except Exception as e:
                print(f"[chorus] 声部模型 {alt_model} 失败，回退 DSP 克隆：{type(e).__name__}: {e}", flush=True)
                va = dsp.pitch_shift(part_audio, SR, octv * 12 + det / 100.0, res_type="fft")
        else:
            shift = octv * 12 + det / 100.0
            if abs(shift) > 1e-4:
                va = dsp.pitch_shift(part_audio, SR, shift, res_type="fft")
            else:
                va = part_audio.copy()
        va = _delay_samples(va, float(v.get("delay") or 0.0))
        va = dsp.apply_pan(va, SR, float(v.get("gain") or 0.0), float(v.get("pan") or 0.0))
        vch = int(v.get("channel") or 0)
        if vch > 0:
            k = min(MAX_CHANNELS, vch)
            extras[k] = _mix_sum(extras.get(k), va.astype(np.float32))
        else:
            combo = _add_into(combo, va.astype(np.float32))
    return combo, extras


def _render_vocal(t, tdir, engine, bpm, gtr, progress, base, span, apply_fx=True):
    """渲染一条人声轨（导唱 → 可选换声 → 合唱/卡农 → 效果链 → 声场）。apply_fx=False 时跳过轨道效果链（干声）。"""
    parts = [None] + ensemble.canon_parts(t["canon"])
    canon_enabled = bool(t["canon"]["enabled"])
    chorus_enabled = bool(t["chorus"]["enabled"]) and len(t["chorus"].get("voices") or []) > 0
    total = None
    lead_info = None
    extras_acc = {}
    nparts = len(parts)
    for pi, spec in enumerate(parts):
        pdir = os.path.join(tdir, "part0" if spec is None else f"part{spec['index']}")
        if spec is None:
            notes = t["notes"]
            semis = t["octave"] * 12
            part_gain, part_pan = 0.0, 0.0
        else:
            notes = [dict(n, start=n["start"] + spec["delay_beats"]) for n in t["notes"]]
            semis = t["octave"] * 12 + spec["semis"]
            part_gain, part_pan = spec["gain"], spec["pan"]
        pbase = base + span * pi / nparts
        pspan = span / nparts
        _update(progress, pbase, f"导唱：{t['name']}" + ("" if spec is None else f" · 卡农声部 {spec['index'] + 1}"))
        paudio, info, _ = _render_part(t, notes, semis, pdir, engine, bpm, gtr, t["ttsVoice"], t["modelId"])
        if spec is None:
            lead_info = info
        pextras = {}
        if chorus_enabled:
            _update(progress, pbase + pspan * 0.5, f"合唱团（{len(t['chorus']['voices']) + 1} 声部）：{t['name']}")
            paudio, pextras = _chorus_expand(paudio, t, notes, semis, pdir, engine, bpm, gtr, progress, pbase + pspan * 0.5, pspan * 0.4)
        if spec is not None:
            paudio = dsp.apply_pan(paudio, SR, part_gain, part_pan)
            pextras = {k: dsp.apply_pan(v, SR, part_gain, part_pan) for k, v in pextras.items()}
        for k, v in pextras.items():
            extras_acc[k] = _mix_sum(extras_acc.get(k), v)
        total = paudio.astype(np.float32) if total is None else _add_into(total, paudio.astype(np.float32))
    if total is None:
        raise ValueError("人声轨没有可渲染的音符")
    _update(progress, base + span * 0.95, ("效果链：" if apply_fx else "整理人声：") + t["name"])
    if apply_fx:
        total = PLUGINS.process_chain(total, SR, t["effects"], {"workdir": tdir, "trackId": t["id"]})
    pos = t["pos"]
    if abs(pos["x"]) > 1e-3 or pos["y"] > 1e-3:
        total = dsp.virtual_pos(total, SR, pos["x"], pos["y"])
    vol_db = t["volume"] + 20.0 * np.log10(max(1e-3, t["expression"]))
    total = dsp.apply_pan(total, SR, vol_db, t["pan"])
    extras_final = {}
    for k, v in extras_acc.items():
        if apply_fx:
            v = PLUGINS.process_chain(v, SR, t["effects"], {"workdir": tdir, "trackId": t["id"]})
        if abs(pos["x"]) > 1e-3 or pos["y"] > 1e-3:
            v = dsp.virtual_pos(v, SR, pos["x"], pos["y"])
        extras_final[k] = dsp.apply_pan(v, SR, vol_db, t["pan"]).astype(np.float32)
    layers = {"parts": nparts, "chorus": (len(t["chorus"]["voices"]) + 1) if chorus_enabled else 1, "canon": canon_enabled,
              "style": t.get("style") or "pop"}
    if lead_info and isinstance(lead_info.get("guide"), dict):
        layers["tech"] = lead_info["guide"].get("tech")
    if extras_final:
        layers["voiceChannels"] = sorted(extras_final.keys())
    return total.astype(np.float32), lead_info, layers, extras_final


def _render_audio_track(t, tdir, engine, gtr, progress, base, span, bpm=84.0):
    _update(progress, base + 0.2 * span, f"载入音频：{t['name']}")
    au = t["audio"]
    asset = _read_asset(au["id"])
    full_len = len(asset)
    full_dur = full_len / SR
    # v0.11：先按 trimStart/trimEnd 裁出片段；start（拍）在渲染末尾用前导静音定位
    ts = max(0.0, float(au.get("trimStart", 0.0) or 0.0))
    te = full_dur if au.get("trimEnd") is None else float(au.get("trimEnd"))
    s_idx = max(0, min(full_len, int(round(ts * SR))))
    e_idx = max(s_idx, min(full_len, int(round(te * SR))))
    if e_idx - s_idx < 8:
        raise ValueError("音频轨片段为空：请检查「裁剪起点 / 裁剪终点」是否超出素材时长")
    if s_idx > 0 or e_idx < full_len:
        asset = asset[s_idx:e_idx]
    sch = asset.shape[1]
    semis = gtr + t["transpose"] + t["octave"] * 12
    if semis:
        _update(progress, base + 0.5 * span, f"变调 {semis:+d} 半音：{t['name']}")
        asset = dsp.pitch_shift(asset, SR, semis)
    vol_db = t["volume"] + 20.0 * np.log10(max(1e-3, t["expression"]))
    pos = t["pos"]
    ctx = {"workdir": tdir, "trackId": t["id"]}
    if sch > 2:
        # v0.11：多声道素材也可套完整效果链（按声道对依次处理并保留声道数）；声像 / 虚拟位置作用于前两声道的立体声像，其余声道只做整体增益
        _update(progress, base + 0.8 * span, f"效果链：{t['name']}")
        audio = apply_chain_any(asset, SR, t["effects"], ctx).astype(np.float32)
        audio = (audio * dsp.db_to_gain(vol_db)).astype(np.float32)
        pair = audio[:, :2]
        if abs(pos["x"]) > 1e-3 or pos["y"] > 1e-3:
            pair = dsp.virtual_pos(pair, SR, pos["x"], pos["y"])
        pair = dsp.apply_pan(pair, SR, 0.0, t["pan"]).astype(np.float32)
        audio = np.concatenate([pair, audio[:, 2:]], axis=1).astype(np.float32)
    else:
        audio = dsp.to_stereo(asset)
        _update(progress, base + 0.8 * span, f"效果链：{t['name']}")
        audio = PLUGINS.process_chain(audio, SR, t["effects"], ctx)
        if abs(pos["x"]) > 1e-3 or pos["y"] > 1e-3:
            audio = dsp.virtual_pos(audio, SR, pos["x"], pos["y"])
        audio = dsp.apply_pan(audio, SR, vol_db, t["pan"])
    stb = max(0.0, float(au.get("start", 0.0) or 0.0))
    pre = int(round(stb * 60.0 / max(1.0, float(bpm)) * SR)) if stb > 1e-4 else 0
    if pre > 0:
        audio = np.concatenate([np.zeros((pre, audio.shape[1]), dtype=np.float32), audio], axis=0)
    info = {"source": au["name"], "channels": sch, "start": round(stb, 3),
            "trimStart": round(ts, 3), "trimEnd": round(te, 3), "offsetSamples": pre}
    return audio.astype(np.float32), info


# ================================================================== 声道 / 片段路由
def _add_region(mix, slice_, start, target_ch, nch):
    n = len(slice_)
    if n <= 0:
        return
    sch = slice_.shape[1]
    end = min(len(mix), start + n)
    n = end - start
    if n <= 0:
        return
    s = slice_[:n]
    if target_ch and int(target_ch) > 0:
        c = min(nch, int(target_ch)) - 1
        mix[start:end, c] += s.mean(axis=1) if sch > 1 else s[:, 0]
        return
    if nch == 1:
        mix[start:end, 0] += s.mean(axis=1)
        return
    if sch == 1:
        mix[start:end, 0] += s[:, 0]
        mix[start:end, 1] += s[:, 0]
    elif sch == 2:
        mix[start:end, 0:2] += s
    elif nch >= sch:
        mix[start:end, 0:sch] += s
    else:
        mix[start:end, 0:2] += s[:, :2]
        if sch > 2:
            rest = s[:, 2:].mean(axis=1) * 0.5
            mix[start:end, 0] += rest
            mix[start:end, 1] += rest


def _carve(intervals, a, b):
    """从区间列表中挖去 [a,b)，返回剩余区间列表。"""
    out = []
    for s, e in intervals:
        if b <= s or a >= e:
            out.append((s, e))
        else:
            if a > s:
                out.append((s, a))
            if b < e:
                out.append((b, e))
    return out


def _route_track(mix, stem, t, bpm, ch_override=None):
    """把一条轨的 stem 按声道 / 片段声道 / 增益写入混音矩阵 mix (n, nch)。ch_override: 合唱声部专属声道。"""
    nch = mix.shape[1]
    n = min(len(mix), len(stem))
    if n <= 0:
        return
    stem = stem[:n]
    tr_ch = int(ch_override or 0) or int(t.get("channel") or 0)
    sec_per_beat = 60.0 / bpm
    remaining = [(0, n)]
    for seg in t.get("segments") or []:
        a = int(round(seg["start"] * sec_per_beat * SR))
        b = int(round(seg["end"] * sec_per_beat * SR))
        a, b = max(0, min(n, a)), max(0, min(n, b))
        if b <= a:
            continue
        remaining = _carve(remaining, a, b)
        ch = int(seg.get("channel") or 0) or tr_ch
        piece = (stem[a:b] * dsp.db_to_gain(float(seg.get("gain") or 0.0))).astype(np.float32)
        _add_region(mix, piece, a, ch, nch)
    for a, b in remaining:
        _add_region(mix, stem[a:b], a, tr_ch, nch)


def _master_apply(mix, master, workdir):
    nch = mix.shape[1]
    fx = master.get("effects") or []
    if nch == 1:
        st = np.repeat(mix, 2, axis=1)
        st = PLUGINS.process_chain(st, SR, fx, {"workdir": workdir})
        mix = st.mean(axis=1, keepdims=True).astype(np.float32)
    elif nch == 2:
        mix = PLUGINS.process_chain(mix, SR, fx, {"workdir": workdir})
    else:
        out = mix.copy()
        for i in range(0, nch, 2):
            pair = np.stack([mix[:, i], mix[:, i + 1] if i + 1 < nch else mix[:, i]], axis=1)
            pair = PLUGINS.process_chain(pair, SR, fx, {"workdir": workdir})
            out[:, i] = pair[:, 0]
            if i + 1 < nch:
                out[:, i + 1] = pair[:, 1]
        mix = out
    if abs(master.get("volume") or 0) > 1e-3:
        mix = dsp.gain(mix, master["volume"])
    return dsp.soft_limit(mix, 0.97)


def render_stems(project, workdir, engine, progress=None, job_id=None):
    """渲染所有轨道的 stem（已应用轨内效果/合唱/卡农/虚拟位置/声像/音量），并生成 N 声道整体混音。

    返回 {"project", "stems": {tid: np.ndarray}, "order", "included", "mix", "track_info", "nch"}
    """
    proj = normalize_project(project)
    bpm = proj["bpm"]
    gtr = proj["transpose"]
    nch = proj["channels"]
    tracks = proj["tracks"]
    if not tracks:
        raise ValueError("工程里没有轨道")
    os.makedirs(workdir, exist_ok=True)
    stems = {}
    extra_stems = {}
    order = []
    track_info = []
    work = []
    for t in tracks:
        if t["kind"] == "vocal":
            if t["notes"]:
                work.append(t)
        else:
            if t["audio"]["id"]:
                work.append(t)
    if not work:
        raise ValueError("没有可渲染的轨道（人声轨需要音符，音频轨需要素材）")
    n = len(work)
    for i, t in enumerate(work):
        base = 0.02 + 0.80 * i / n
        span = 0.80 / n
        if t["kind"] == "vocal":
            tdir = os.path.join(workdir, "tracks", t["id"])
            os.makedirs(tdir, exist_ok=True)
            audio, info, layers, extras = _render_vocal(t, tdir, engine, bpm, gtr, progress, base, span)
            info = dict(info or {})
            info["layers"] = layers
            stems[t["id"]] = audio.astype(np.float32)
            if extras:
                extra_stems[t["id"]] = extras
            order.append(t["id"])
            track_info.append({"id": t["id"], "name": t["name"], "kind": "vocal", "info": info})
        else:
            tdir = os.path.join(workdir, "tracks", t["id"])
            os.makedirs(tdir, exist_ok=True)
            audio, info = _render_audio_track(t, tdir, engine, gtr, progress, base, span, bpm=bpm)
            stems[t["id"]] = audio.astype(np.float32)
            order.append(t["id"])
            track_info.append({"id": t["id"], "name": t["name"], "kind": "audio", "info": info})

    solo = [t["id"] for t in work if t["solo"]]
    included = solo if solo else [t["id"] for t in work if not t["muted"]]
    if not included:
        raise ValueError("所有轨道都被静音了")
    by_id = {t["id"]: t for t in work}
    length = max(len(stems[tid]) for tid in included) + int(0.12 * SR)
    mix = np.zeros((length, nch), dtype=np.float32)
    for tid in included:
        tw = by_id[tid]
        _route_track(mix, stems[tid], tw, bpm)
        for ch, ex in (extra_stems.get(tid) or {}).items():
            _route_track(mix, ex, tw, bpm, ch_override=ch)
    master = proj["master"]
    _update(progress, 0.86, "母带处理")
    mix = _master_apply(mix, master, workdir)
    return {"project": proj, "stems": stems, "order": order, "included": included, "mix": mix, "track_info": track_info, "nch": nch}


def _stereo_fold(mix):
    nch = mix.shape[1]
    if nch <= 2:
        return _fold_stereo(mix)
    rest = mix[:, 2:].mean(axis=1) * 0.45
    return np.stack([mix[:, 0] + rest, mix[:, 1] + rest], axis=1).astype(np.float32)


def _encode_outputs(mix, out_base, formats, meta=None):
    """按格式写出：WAV / FLAC 支持多声道原样导出；MP3/OGG/Opus/M4A 用立体声折叠版。"""
    nch = mix.shape[1]
    os.makedirs(os.path.dirname(out_base), exist_ok=True)
    stereo = None
    outs = []
    for fmt in formats:
        info = ffmpeg_util.FORMATS.get(fmt)
        if not info:
            continue
        dst = f"{out_base}.{info['ext']}"
        if fmt == "wav":
            sf.write(dst, mix, SR, subtype="PCM_16")
        else:
            if nch > 2 and fmt == "flac":
                src = f"{out_base}._mch.wav"
                sf.write(src, mix, SR, subtype="PCM_16")
            else:
                if stereo is None:
                    stereo = _stereo_fold(mix)
                src = f"{out_base}._st.wav"
                if not os.path.exists(src):
                    sf.write(src, stereo, SR, subtype="PCM_16")
            ffmpeg_util.encode(src, dst, fmt, meta=meta)
        outs.append({"fmt": fmt, "label": info["label"], "path": dst, "size": os.path.getsize(dst), "channels": nch if fmt in ("wav", "flac") else min(2, nch)})
    for tmpf in (f"{out_base}._mch.wav", f"{out_base}._st.wav"):
        try:
            if os.path.exists(tmpf):
                os.remove(tmpf)
        except Exception:
            pass
    return outs


def render_project(project, workdir, engine, progress=None, job_id=None):
    """完整渲染 + 多格式导出。返回 job result。"""
    res = render_stems(project, workdir, engine, progress=progress)
    proj = res["project"]
    mix = res["mix"]
    nch = res["nch"]
    _update(progress, 0.90, "写出 WAV")
    mix_wav = os.path.join(workdir, "mix.wav")
    sf.write(mix_wav, mix, SR, subtype="PCM_16")
    stereo_url = None
    if nch > 2:
        stereo = _stereo_fold(mix)
        sf.write(os.path.join(workdir, "mix_stereo.wav"), stereo, SR, subtype="PCM_16")
        stereo_url = f"/api/jobs/{job_id}/audio/mix_stereo.wav"
    elif nch == 1:
        sf.write(os.path.join(workdir, "mix_stereo.wav"), np.repeat(mix, 2, axis=1), SR, subtype="PCM_16")
        stereo_url = f"/api/jobs/{job_id}/audio/mix_stereo.wav"
    # stems 落盘（方便试听单轨）
    stems_dir = os.path.join(workdir, "stems")
    os.makedirs(stems_dir, exist_ok=True)
    for tid, a in res["stems"].items():
        sf.write(os.path.join(stems_dir, f"{_safe(tid)}.wav"), a, SR, subtype="PCM_16")
    _update(progress, 0.94, f"编码导出格式（{nch} 声道）")
    outs = _encode_outputs(mix, os.path.join(workdir, "out"), proj["formats"], meta={"title": proj["title"]})
    duration = round(len(mix) / SR, 3)
    result = {
        "kind": "render",
        "duration": duration,
        "channels": nch,
        "multichannel": nch > 2,
        "wav": f"/api/jobs/{job_id}/audio/mix.wav",
        "mix": f"/api/jobs/{job_id}/audio/mix.wav",
        "stereo": stereo_url,
        "downloads": [{"fmt": o["fmt"], "label": o["label"], "size": o["size"], "channels": o["channels"], "url": f"/api/jobs/{job_id}/file/{os.path.basename(o['path'])}"} for o in outs],
        "tracks": [{"id": ti["id"], "name": ti["name"], "kind": ti["kind"], "info": ti["info"],
                    "stem": f"/api/jobs/{job_id}/file/stems/{_safe(ti['id'])}.wav"} for ti in res["track_info"]],
        "included": res["included"],
        "loudness": {"peak_db": round(dsp.peak_db(mix), 2), "rms_db": round(dsp.rms_db(mix), 2)},
        "title": proj["title"],
        "bpm": proj["bpm"],
    }
    _update(progress, 1.0, "渲染完成")
    return result


# ================================================================== 专辑导出
def _make_cover(cover_data_url, dst_jpg):
    from PIL import Image, ImageOps
    try:
        if cover_data_url and "," in cover_data_url:
            raw = base64.b64decode(cover_data_url.split(",", 1)[1])
            im = Image.open(io.BytesIO(raw)).convert("RGB")
        else:
            default_cover = os.path.join(config.APP_DIR, "icons", "cover_art.jpg")
            im = Image.open(default_cover).convert("RGB")
        im = ImageOps.fit(im, (1000, 1000), method=Image.LANCZOS)
        im.save(dst_jpg, "JPEG", quality=88, optimize=True)
        return True
    except Exception as e:
        print("[album] cover failed:", e, flush=True)
        return False


def render_album(spec, workdir, engine, progress=None, job_id=None):
    """专辑导出：渲染工程 → 按条目（整体混音 / 单轨独奏）编码多格式 → 打包 Zip（含封面、tracklist、album.json）。"""
    spec = spec if isinstance(spec, dict) else {}
    project = spec.get("project") or {}
    proj = normalize_project(project)
    title = str(spec.get("title") or proj["title"] or "PillowSinger Album")[:80]
    artist = str(spec.get("artist") or "PillowSinger")[:80]
    year = str(spec.get("year") or datetime.now().year)[:10]
    formats = [f for f in (spec.get("formats") or ["mp3", "wav"]) if f in ffmpeg_util.FORMATS] or ["mp3"]
    os.makedirs(workdir, exist_ok=True)

    res = render_stems(proj, workdir, engine, progress=lambda f, l: _update(progress, 0.02 + 0.68 * f, l))
    proj = res["project"]
    master = proj["master"]
    mix_st = _stereo_fold(res["mix"])

    _update(progress, 0.72, "生成专辑封面")
    cover_jpg = os.path.join(workdir, "cover.jpg")
    has_cover = _make_cover(spec.get("cover"), cover_jpg)

    entries = spec.get("entries") if isinstance(spec.get("entries"), list) else []
    clean_entries = []
    for e in entries:
        if not isinstance(e, dict):
            continue
        et = str(e.get("title") or "").strip()[:80]
        tid = e.get("trackId")
        if tid is not None and tid not in res["stems"]:
            continue
        clean_entries.append({"title": et, "trackId": tid})
    if not clean_entries:
        clean_entries = [{"title": proj["title"] or title, "trackId": None}]

    tmp_dir = os.path.join(workdir, "_tracks")
    os.makedirs(tmp_dir, exist_ok=True)
    zpath = os.path.join(workdir, "album.zip")
    manifest_entries = []
    tracklist = [f"{title}", f"艺术家：{artist}" + (f"  ·  {year}" if year else ""), ""]
    with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED, compresslevel=5) as z:
        if has_cover:
            z.write(cover_jpg, "cover.jpg")
        n = len(clean_entries)
        for i, e in enumerate(clean_entries):
            et = e["title"] or (("整体混音" if e["trackId"] is None else f"曲目 {i + 1}"))
            _update(progress, 0.74 + 0.22 * i / n, f"导出曲目 {i + 1}/{n}：{et}")
            if e["trackId"] is None:
                audio = mix_st
            else:
                audio = _fold_stereo(res["stems"][e["trackId"]].copy())
                audio = PLUGINS.process_chain(audio, SR, master["effects"], {"workdir": workdir})
                if abs(master["volume"]) > 1e-3:
                    audio = dsp.gain(audio, master["volume"])
                audio = dsp.soft_limit(audio, 0.97)
            wav_p = os.path.join(tmp_dir, f"track_{i + 1:02d}_src.wav")
            sf.write(wav_p, audio, SR, subtype="PCM_16")
            files = []
            for fmt in formats:
                info = ffmpeg_util.FORMATS[fmt]
                ext = info["ext"]
                arc = f"audio/{i + 1:02d} - {_safe(et)}.{ext}"
                dst = os.path.join(tmp_dir, f"track_{i + 1:02d}.{ext}")
                ffmpeg_util.encode(wav_p, dst, fmt, meta={
                    "title": et, "artist": artist, "album": title, "date": year, "track": f"{i + 1}/{n}", "comment": "Exported by PillowSinger Studio",
                })
                z.write(dst, arc)
                files.append({"format": fmt, "path": arc, "size": os.path.getsize(dst)})
            manifest_entries.append({"index": i + 1, "title": et, "duration": round(len(audio) / SR, 3), "files": files})
            tracklist.append(f"{i + 1:02d}. {et}  ({round(len(audio) / SR, 2)}s)")
        album_json = {
            "title": title, "artist": artist, "year": year, "generatedAt": datetime.now().isoformat(timespec="seconds"),
            "app": f"{config.APP_NAME} {config.VERSION}", "cover": "cover.jpg" if has_cover else None,
            "tracks": manifest_entries, "formats": formats,
        }
        z.writestr("album.json", json.dumps(album_json, ensure_ascii=False, indent=2))
        z.writestr("tracklist.txt", "\n".join(tracklist) + "\n")
        z.writestr("README.txt", f"{title} — {artist}\n由 PillowSinger Studio {config.VERSION} 导出。\nalbum.json 为曲目元数据，cover.jpg 为专辑封面。\n")
    _update(progress, 0.99, "打包完成")
    result = {
        "kind": "album",
        "title": title,
        "artist": artist,
        "zip": f"/api/jobs/{job_id}/file/album.zip",
        "filename": f"{_safe(title)}_album.zip",
        "size": os.path.getsize(zpath),
        "entries": manifest_entries,
        "cover": f"/api/jobs/{job_id}/file/cover.jpg" if has_cover else None,
        "formats": formats,
    }
    _update(progress, 1.0, "专辑导出完成")
    return result
