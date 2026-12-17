# -*- coding: utf-8 -*-
"""PillowSinger v0.3 后端接口回归：sing / render(多轨+效果链) / 音频工具 / 转录 / 模型.PLNP / 专辑导出。"""
import io
import json
import math
import os
import sys
import tempfile
import time
import urllib.parse
import urllib.error
import urllib.request
import uuid
import wave
import zipfile

BASE = os.environ.get("PS_BASE", "http://127.0.0.1:7865")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OP = urllib.request.build_opener(urllib.request.ProxyHandler({}))
PASS = 0
FAIL = 0


def check(name, cond, detail=""):
    global PASS, FAIL
    if cond:
        PASS += 1
        print(f"PASS  {name}")
    else:
        FAIL += 1
        print(f"FAIL  {name}  {detail}")


def jget(path):
    with OP.open(BASE + path, timeout=30) as r:
        return json.loads(r.read().decode("utf-8"))


def jpost(path, obj, timeout=60):
    req = urllib.request.Request(BASE + path, data=json.dumps(obj).encode("utf-8"),
                                 headers={"Content-Type": "application/json"}, method="POST")
    with OP.open(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def get_raw(path, timeout=300):
    with OP.open(BASE + path, timeout=timeout) as r:
        return r.read(), {k.lower(): v for k, v in r.headers.items()}


def multipart(path, fields=None, files=None, timeout=600):
    boundary = "----ps" + uuid.uuid4().hex
    body = io.BytesIO()
    for k, v in (fields or {}).items():
        body.write(f"--{boundary}\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n".encode("utf-8"))
    for k, (fn, data, ct) in (files or []):
        body.write(f"--{boundary}\r\nContent-Disposition: form-data; name=\"{k}\"; filename=\"{fn}\"\r\nContent-Type: {ct}\r\n\r\n".encode("utf-8"))
        body.write(data)
        body.write(b"\r\n")
    body.write(f"--{boundary}--\r\n".encode("utf-8"))
    req = urllib.request.Request(BASE + path, data=body.getvalue(),
                                 headers={"Content-Type": f"multipart/form-data; boundary={boundary}"}, method="POST")
    with OP.open(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def wait_job(job_id, timeout=300):
    t0 = time.time()
    last = None
    while time.time() - t0 < timeout:
        j = jget(f"/api/jobs/{job_id}")
        last = j
        if j["status"] in ("done", "error"):
            return j
        time.sleep(1.0)
    return last


def make_wav(path, freq=440.0, dur=1.2, sr=44100, mod=False):
    n = int(sr * dur)
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        frames = bytearray()
        for i in range(n):
            t = i / sr
            f = freq * (1 + 0.5 * math.sin(2 * math.pi * 2 * t)) if mod else freq
            v = int(0.4 * 32767 * math.sin(2 * math.pi * f * t) * min(1.0, t * 20, (dur - t) * 12))
            frames += int(v).to_bytes(2, "little", signed=True)
        w.writeframes(bytes(frames))
    return path


def make_wav_n(path, nch=4, dur=1.0, sr=44100):
    """生成多声道测试 WAV（每个声道不同频率的正弦）。"""
    n = int(sr * dur)
    with wave.open(path, "wb") as w:
        w.setnchannels(nch)
        w.setsampwidth(2)
        w.setframerate(sr)
        frames = bytearray()
        for i in range(n):
            t = i / sr
            env = min(1.0, t * 20, (dur - t) * 12)
            for c in range(nch):
                v = int(0.3 * 32767 * math.sin(2 * math.pi * (220 + 110 * c) * t) * env)
                frames += v.to_bytes(2, "little", signed=True)
        w.writeframes(bytes(frames))
    return path


DEMO_NOTES = [
    {"start": 0, "dur": 1, "pitch": 69, "lyric": "晚", "vel": 100},
    {"start": 1, "dur": 1, "pitch": 72, "lyric": "风", "vel": 96},
    {"start": 3.25, "dur": 0.75, "pitch": 76, "lyric": "吹", "vel": 104},
    {"start": 4.0, "dur": 1, "pitch": 74, "lyric": "过", "vel": 98},
]


def main():
    # 冷启动时等待后台引擎预热（lifespan 线程加载换声模型）完成，最多约 240 s
    for _wi in range(240):
        try:
            _hw = jget("/api/health")
            if (_hw.get("engine") or {}).get("loaded"):
                break
        except Exception:
            pass
        time.sleep(1)
    h = jget("/api/health")
    _h10f = h.get("features") or {}
    check("health 版本 0.13.0 且引擎就绪，v0.10/v0.11 features 开启（vocalSynthAsset / audioEffectChain / audioClipEdit / multichannelFx）",
          h["version"] == "0.13.0" and h["engine"]["loaded"] and _h10f.get("vocalSynthAsset") is True and _h10f.get("audioEffectChain") is True
          and _h10f.get("audioClipEdit") is True and _h10f.get("multichannelFx") is True,
          str({"ver": h.get("version"), "loaded": h.get("engine", {}).get("loaded"), "v10": {k: _h10f.get(k) for k in ("vocalSynthAsset", "audioEffectChain", "audioClipEdit", "multichannelFx")}}))
    styles = h.get("styles") or []
    _g = h.get("generators") or []
    check("health 生成器列表：7 种（silence/tone/chirp/noise/dtmf/rhythm/pluck）且带参数描述",
          [g.get("id") for g in _g] == ["silence", "tone", "chirp", "noise", "dtmf", "rhythm", "pluck"]
          and all(g.get("label") and g.get("params") and all("key" in pp and "def" in pp for pp in g["params"]) for g in _g),
          str([g.get("id") for g in _g]))
    _f = h.get("features") or {}
    check("health features：generate/waveEdit/audioRecord/audacityTools 均为 True",
          all(_f.get(k) is True for k in ("generate", "waveEdit", "audioRecord", "audacityTools")),
          str({k: _f.get(k) for k in ("generate", "waveEdit", "audioRecord", "audacityTools")}))
    check("health 唱法预设：14 种 + 技巧枚举 + features(styles/vocalTech/yi)",
          len(styles) == 14 and [x["id"] for x in styles][:3] == ["pop", "soft", "air"]
          and any(x["id"] == "opera" and x["label"] == "戏腔" for x in styles)
          and h.get("sustain_kinds") == ["", "hold", "cresc", "dim", "swell"]
          and h.get("yi_vowels") == ["yi", "a", "o", "e", "u"]
          and h.get("features", {}).get("styles") is True and h.get("features", {}).get("vocalTech") is True and h.get("features", {}).get("yi") is True,
          str(styles)[:200])
    check("FFmpeg 可用（含 mp3/flac/ogg/opus/m4a 编码）",
          h["ffmpeg"]["ok"] and all(x in h["ffmpeg"]["encoders"] for x in ("wav", "mp3", "flac", "ogg", "opus", "m4a")),
          str(h["ffmpeg"]))
    _, hh = get_raw("/")
    _, hc = get_raw("/app/app.css")
    check("前端资源禁缓存：HTML/CSS 响应带 Cache-Control: no-cache（避免旧版界面被缓存）",
          "no-cache" in hh.get("cache-control", "") and "no-cache" in hc.get("cache-control", ""), str(hc.get("cache-control")))
    pl = jget("/api/plugins")
    ids = [p["id"] for p in pl["plugins"]]
    check("插件系统：内置 8 个效果器 + 示例第三方插件", all(k in ids for k in ("reverb", "delay", "chorus", "eq3", "compressor", "limiter", "noisegate", "saturation", "example_gain")), str(ids))

    # ---------------------------------------------- 1) 音频上传 / 处理 / 分析
    tmp = tempfile.mkdtemp(prefix="ps_test_")
    w1 = make_wav(os.path.join(tmp, "tone.mp3"), 440, 2.0) if False else None
    wavp = make_wav(os.path.join(tmp, "tone.wav"), 440, 2.0)
    wav_bytes = open(wavp, "rb").read()
    up = multipart("/api/audio/upload", files=[("file", ("我的测试音.wav", wav_bytes, "audio/wav"))])
    check("音频上传：返回 id/时长/波形峰值/BPM 字段", bool(up.get("id")) and abs(up["duration"] - 2.0) < 0.15 and len(up.get("peaks") or []) > 100, str(up)[:160])
    raw, _ = get_raw(f"/api/audio/{up['id']}/wav")
    check("音频素材可下载为 WAV", raw[:4] == b"RIFF", raw[:4])
    # 多步处理
    pr = jpost("/api/audio/process", {"audioId": up["id"], "name": "处理结果", "ops": [
        {"op": "trim", "start": 0.2, "end": 1.6}, {"op": "fade", "in": 0.05, "out": 0.1},
        {"op": "normalize", "peak_db": -1}, {"op": "pitch", "semitones": 2}, {"op": "change_tempo", "rate": 1.1},
    ]})
    check("音频处理链（裁剪/淡化/归一/变调/变速）", bool(pr.get("id")) and pr["id"] != up["id"] and 1.0 < pr["duration"] < 1.8, str(pr)[:180])
    pr2 = jpost("/api/audio/process", {"audioId": up["id"], "ops": [{"op": "denoise", "strength": 4}, {"op": "reverse"}, {"op": "mono"}, {"op": "silence_trim", "threshold_db": -50}]})
    check("音频处理（降噪/反转/单声道/静音裁剪）", bool(pr2.get("id")) and pr2["duration"] > 0.3, str(pr2)[:160])
    an = jpost("/api/audio/analyze", {"audioId": up["id"]})
    check("音频分析：峰值/RMS/BPM/静音区间/调性", "peak_db" in an and "silences" in an and an["peak_db"] > -12, str(an)[:200])

    # ---------------------------------------------- 2) 兼容 /api/sing（guide + svc，带换气）
    score = {"bpm": 84, "transpose": 0, "notes": DEMO_NOTES}
    r = jpost("/api/sing", {"score": score, "options": {"engine": "svc", "ttsVoice": "zh-CN-XiaoyiNeural", "vibrato": 0.6, "noiceScale": 0.05, "breath": {"auto": True, "strength": 0.8, "length": 0.3}}})
    j = wait_job(r["job_id"], 240)
    ok_svc = j["status"] == "done" and j.get("result", {}).get("mode") == "svc"
    check("/api/sing（svc + 自动换气）完成", ok_svc, str(j)[:200])
    if ok_svc:
        raw, _ = get_raw(j["result"]["wav"])
        check("sing 成品 WAV 有效", raw[:4] == b"RIFF" and raw[8:12] == b"WAVE" and len(raw) > 50000, f"{len(raw)}")
        check("导唱信息含 breaths", (j["result"]["info"].get("breaths") or 0) >= 1, str(j["result"]["info"]))
        # 保存 guide 作为转录测试输入
        guide_bytes, _ = get_raw(f"/api/jobs/{r['job_id']}/audio/guide.wav")
    else:
        guide_bytes = wav_bytes

    # ---------------------------------------------- 3) 多轨渲染（人声轨 + 音频轨 + 效果链 + 多格式）
    project = {
        "title": "多轨测试",
        "bpm": 84, "transpose": 0, "formats": ["wav", "mp3", "flac", "ogg"],
        "tracks": [
            {"id": "vocal1", "kind": "vocal", "name": "主唱", "modelId": "morevits-44k", "backEngine": "guide",
             "ttsVoice": "zh-CN-XiaoyiNeural", "vibrato": 0.5, "volume": 0, "pan": 0, "transpose": 0, "muted": False, "solo": False,
             "breath": {"auto": True, "strength": 0.9, "length": 0.3}, "breaths": [2.1], "notes": DEMO_NOTES,
             "effects": [
                 {"plugin": "eq3", "enabled": True, "params": {"high_db": 3, "low_db": -2}},
                 {"plugin": "reverb", "enabled": True, "params": {"mix": 0.22, "decay": 1.2}},
                 {"plugin": "compressor", "enabled": True, "params": {"threshold_db": -20, "ratio": 3}},
             ]},
            {"id": "music1", "kind": "audio", "name": "伴奏", "audio": {"id": up["id"], "name": "我的测试音.wav"},
             "volume": -12, "pan": 0.2, "transpose": 0, "muted": False, "solo": False,
             "effects": [{"plugin": "example_gain", "enabled": True, "params": {"gain_db": 3}}]},
        ],
        "master": {"volume": -1, "effects": [{"plugin": "limiter", "enabled": True, "params": {"ceiling_db": -1}}]},
    }
    r = jpost("/api/render", {"project": project})
    j = wait_job(r["job_id"], 300)
    ok = j["status"] == "done"
    check("多轨渲染（人声+音频轨+轨内效果链+母带+多格式）", ok, str(j)[:300])
    if ok:
        res = j["result"]
        check("渲染结果：时长/响度/stems 信息齐全", res["duration"] > 4.0 and res["loudness"]["peak_db"] <= 0.1 and len(res["tracks"]) == 2, str(res.get("loudness")))
        dls = {d["fmt"]: d for d in res["downloads"]}
        check("导出 4 种格式（wav/mp3/flac/ogg）", all(f in dls for f in ("wav", "mp3", "flac", "ogg")), str(list(dls)))
        raw, _ = get_raw(res["mix"])
        check("混音 WAV 有效", raw[:4] == b"RIFF" and len(raw) > 100000, f"{len(raw)}")
        mp3, _ = get_raw(dls["mp3"]["url"])
        check("MP3 导出有效（ID3 或帧同步）", mp3[:3] == b"ID3" or mp3[:2] in (b"\xff\xfb", b"\xff\xf3", b"\xff\xf2"), str(mp3[:4]))
        flac, _ = get_raw(dls["flac"]["url"])
        check("FLAC 导出有效", flac[:4] == b"fLaC", str(flac[:4]))
        ogg, _ = get_raw(dls["ogg"]["url"])
        check("OGG 导出有效", ogg[:4] == b"OggS", str(ogg[:4]))
        st, _ = get_raw(res["tracks"][0]["stem"])
        check("单轨 stem 可下载", st[:4] == b"RIFF", str(st[:4]))
    else:
        res = {}

    # ---------------------------------------------- 4) 专辑导出
    spec = {
        "title": "晚风专辑", "artist": "PillowSinger", "year": "2026", "formats": ["mp3", "wav"],
        "project": project,
        "entries": [{"title": "晚风与星", "trackId": None}, {"title": "主唱独唱", "trackId": "vocal1"}],
    }
    r = jpost("/api/album/export", spec)
    j = wait_job(r["job_id"], 300)
    ok = j["status"] == "done"
    check("专辑导出任务完成", ok, str(j)[:300])
    if ok:
        ar = j["result"]
        data, _ = get_raw(ar["zip"], 120)
        z = zipfile.ZipFile(io.BytesIO(data))
        names = z.namelist()
        need = ["cover.jpg", "album.json", "tracklist.txt", "audio/01 - 晚风与星.mp3", "audio/01 - 晚风与星.wav", "audio/02 - 主唱独唱.mp3"]
        check("专辑 Zip 含封面/元数据/曲目列表/多格式曲目", all(n in names for n in need), str(names))
        aj = json.loads(z.read("album.json").decode("utf-8"))
        check("album.json 元数据正确", aj["title"] == "晚风专辑" and len(aj["tracks"]) == 2, str(aj)[:160])
        check("封面 JPG 有效", z.read("cover.jpg")[:2] == b"\xff\xd8", str(z.read("cover.jpg")[:2]))

    # ---------------------------------------------- 5) 模型 .PLNP：伪造 VITS(so-vits-svc) 模型导入 → 列表 → 导出 → 再导入 → 删除
    cfg_vits = json.load(open(os.path.join(ROOT, "models", "morevits-44k", "config.json"), encoding="utf-8"))
    # 去掉 MOREVits 专有 MoE 字段，变成典型 so-vits-svc (VITS) 4.x 配置
    for k in ("use_conv_branch", "use_ngram_embed", "ngram_units", "ngram_orders", "ngram_buckets", "ngram_centroids", "lookahead_steps", "moe_top_k", "moe_smooth", "n_experts", "window_size", "local_window", "local_stride", "use_automatic_f0_prediction"):
        cfg_vits["model"].pop(k, None)
    cfg_vits["model"]["n_speakers"] = 2
    cfg_vits["spk"] = {"小暖": 0, "小冷": 1}
    fake_ckpt = b"FAKE-VITS-CHECKPOINT-" + os.urandom(2048)
    imp = multipart("/api/models/import", fields={"name": "VITS小暖", "description": "测试用 VITS 模型"},
                    files=[("files", ("config.json", json.dumps(cfg_vits).encode("utf-8"), "application/json")),
                           ("files", ("G_8000.pth", fake_ckpt, "application/octet-stream"))])
    ok = bool(imp.get("model")) and imp["model"]["kind"] == "vits"
    check("导入 so-vits-svc (VITS) 模型（config.json + G_8000.pth）", ok, str(imp)[:240])
    vits_id = imp["model"]["id"] if ok else ""
    if ok:
        check("VITS 模型识别出多说话人", imp["model"]["speakers"] == ["小暖", "小冷"], str(imp["model"].get("speakers")))
        zb, hdr = get_raw(f"/api/models/{vits_id}/plnp", 120)
        z = zipfile.ZipFile(io.BytesIO(zb))
        man = json.loads(z.read("manifest.json").decode("utf-8"))
        check(".PLNP 是 Zip 结构且含 manifest + 模型文件", zb[:2] == b"PK" and man["format"] == "PLNP" and "model/G_8000.pth" in z.namelist() and "model/config.json" in z.namelist(), str(z.namelist()))
        check(".PLNP 下载文件名以 .PLNP 结尾", ".plnp" in (hdr.get("content-disposition") or "").lower(), str(hdr.get("content-disposition")))
        imp2 = multipart("/api/models/import", files=[("files", ("VITS小暖.PLNP", zb, "application/octet-stream"))])
        ok2 = bool(imp2.get("model")) and imp2["model"]["id"] != vits_id and imp2["model"]["name"] == "VITS小暖"
        check("重新导入 .PLNP 音色包得到新模型", ok2, str(imp2)[:200])
        if ok2:
            # 清理两个测试模型
            for mid in (vits_id, imp2["model"]["id"]):
                req = urllib.request.Request(BASE + f"/api/models/{mid}", method="DELETE")
                with OP.open(req, timeout=30) as rr:
                    rr.read()
            ml = jget("/api/models")["models"]
            check("测试模型已删除，不影响内置 MiaoOut", all(m["id"] != vits_id for m in ml) and any(m["id"] == "morevits-44k" for m in ml), str([m["id"] for m in ml]))
    # 非法导入校验
    try:
        multipart("/api/models/import", files=[("files", ("random.bin", b"hello", "application/octet-stream"))])
        check("非法文件导入应报错", False, "未报错")
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", "replace")
        check("非法文件导入被拒绝（400 带中文原因）", e.code == 400 and "error" in body, body[:120])

    # ---------------------------------------------- 6) 人声转录（guide.wav → MIDI 音符 + 拼音 + 伴奏）
    tr = multipart("/api/transcribe", fields={"makeMusic": "true"},
                   files=[("file", ("vocal_in.wav", guide_bytes, "audio/wav"))], timeout=120)
    j = wait_job(tr["job_id"], 240)
    ok = j["status"] == "done"
    check("转录任务完成", ok, str(j)[:300])
    if ok:
        trr = j["result"]
        notes = trr["notes"]
        check("转录输出音符 + 拼音（带声调）", len(notes) >= 3 and all("pinyin" in n for n in notes) and any(n.get("pinyin_tone") for n in notes),
              str(notes[:2])[:200])
        check("转录音符含音高 36..96 与合理时值", all(36 <= n["pitch"] <= 96 and n["dur"] >= 0.05 for n in notes), str([(n["pitch"], n["dur"]) for n in notes[:5]]))
        check("转录音符歌词与输入相近", any("晚" in n["lyric"] or "风" in n["lyric"] for n in notes), str([n["lyric"] for n in notes]))
        check("转录返回 BPM 与对应伴奏", trr["bpm"] >= 40 and trr.get("music") and trr["music"].get("key"), str(trr.get("music"))[:160])
        mraw, _ = get_raw(trr["music"]["url"])
        check("自动伴奏 WAV 有效", mraw[:4] == b"RIFF" and len(mraw) > 50000, f"{len(mraw)}")

    # ---------------------------------------------- 7) 工程压缩包（.psproj）：自动保存 / 原子落盘 / 还原 / 旧版 JSON
    aid = up["id"]
    orig_asset, _ = get_raw(f"/api/audio/{aid}/wav")
    pdoc = {"version": 3, "title": "接口回归工程", "bpm": 96, "transpose": 0, "snap": 0.25,
            "master": {"volume": 0, "effects": []}, "formats": ["wav"],
            "tracks": [
                {"id": "tv", "kind": "vocal", "name": "主唱", "notes": [{"id": 1, "start": 0, "dur": 1, "pitch": 60, "lyric": "啦", "vel": 100}],
                 "effects": [], "volume": 0, "pan": 0, "transpose": 0},
                {"id": "ta", "kind": "audio", "name": "伴奏", "audio": {"id": aid, "name": "我的测试音.wav"},
                 "effects": [], "volume": 0, "pan": 0, "transpose": 0}],
            "activeTrackId": "tv", "nextNoteId": 2, "projectId": "ab12cd34"}
    a1 = jpost("/api/project/autosave", {"project": pdoc})
    check("自动保存：原子写入 autosave.psproj（含轨道/音符统计与音频素材）",
          a1.get("ok") and a1.get("saved") and a1["tracks"] == 2 and a1["notes"] == 1 and any(x["id"] == aid for x in a1.get("audio", [])), str(a1)[:200])
    a2 = jpost("/api/project/autosave", {"project": pdoc})
    check("自动保存：内容未变时跳过重复打包", a2.get("skipped") is True, str(a2)[:160])
    pdoc2 = dict(pdoc, bpm=100)
    a3 = jpost("/api/project/autosave", {"project": pdoc2})
    bak_path = os.path.join(ROOT, "work", "projects", "autosave.psproj.bak")
    check("自动保存：再次保存保留上一版为 .bak（断电可回退）", a3.get("saved") and a3.get("skipped") is False and os.path.exists(bak_path), str(a3)[:160])
    rd = jget("/api/project/autosave")
    check("读取自动保存：工程文档与音频清单完整（最新版 bpm 100）",
          rd.get("exists") and rd["project"]["title"] == "接口回归工程" and rd["project"]["bpm"] == 100 and len(rd["project"]["tracks"]) == 2 and rd.get("source") == "main",
          str({k: rd.get(k) for k in ("exists", "source", "savedAt")}))
    pk = jpost("/api/project/pack", {"project": pdoc})
    check("另存为压缩包：文件名 <标题>_<projectId>.psproj 且带下载地址", pk.get("filename") == "接口回归工程_ab12cd34.psproj" and pk.get("url", "").endswith(".psproj") and pk.get("size", 0) > 1000, str(pk)[:160])
    zraw, _ = get_raw(urllib.parse.quote(pk["url"]))
    zf = zipfile.ZipFile(io.BytesIO(zraw))
    names = zf.namelist()
    man = json.loads(zf.read("manifest.json").decode("utf-8"))
    pj = json.loads(zf.read("project.json").decode("utf-8"))
    check(".psproj 是 ZIP 压缩包：含 manifest.json / project.json / 音频素材 assets/<id>.wav",
          zraw[:2] == b"PK" and "manifest.json" in names and "project.json" in names and f"assets/{aid}.wav" in names and man.get("format") == "PSPROJ" and bool(man.get("docSha256")), str(names))
    check("压缩包内工程文档与素材完整（标题/轨道/音频字节一致）",
          pj["title"] == "接口回归工程" and len(pj["tracks"]) == 2 and zf.read(f"assets/{aid}.wav") == orig_asset, f"track={len(pj['tracks'])}")
    # 模拟“素材丢失 / 换一台机器”：删除 work/audio 素材后导入命名包 → 从包内还原
    os.remove(os.path.join(ROOT, "work", "audio", f"{aid}.wav"))
    im = multipart("/api/project/import", files=[("file", ("接口回归.psproj", zraw, "application/zip"))])
    restored_p = os.path.join(ROOT, "work", "audio", f"{aid}.wav")
    check("导入 .psproj：还原工程文档并从包内重建音频素材", im.get("source") == "zip" and im["project"]["title"] == "接口回归工程" and aid in im["audio"]["imported"] and os.path.exists(restored_p), str(im.get("audio"))[:160])
    check("还原后的音频素材内容与原始一致", os.path.exists(restored_p) and open(restored_p, "rb").read() == orig_asset, "bytes differ")
    tp = os.path.join(ROOT, "work", "projects", "接口路径测试.psproj")
    with open(tp, "wb") as f:
        f.write(zraw)
    ip = jpost("/api/project/import-path", {"path": tp})
    check("按本机路径打开工程（桌面端文件关联 / 单实例转发）：import-path 解包并还原工程", ip.get("source") == "zip" and ip["project"]["title"] == "接口回归工程" and ip["audio"]["ids"] == [aid], str(ip)[:140])
    os.remove(tp)
    try:
        jpost("/api/project/import-path", {"path": tp})
        check("import-path 打开不存在的文件应报错", False, "未报错")
    except urllib.error.HTTPError as e:
        check("import-path 打开不存在的文件被拒绝（404）", e.code == 404, str(e.code))
    old = json.dumps({"version": 3, "title": "旧版JSON工程", "bpm": 84, "tracks": [{"id": "t1", "kind": "vocal", "name": "人声", "notes": []}]}, ensure_ascii=False).encode("utf-8")
    im2 = multipart("/api/project/import", files=[("file", ("旧版.psproj.json", old, "application/json"))])
    check("兼容旧版 .psproj.json（纯 JSON）导入", im2.get("source") == "json" and im2["project"]["title"] == "旧版JSON工程", str(im2)[:120])
    try:
        multipart("/api/project/import", files=[("file", ("broken.psproj", b"PK\x03\x04broken", "application/zip"))])
        check("损坏的 .psproj 被拒绝", False, "未报错")
    except urllib.error.HTTPError as e:
        check("损坏的 .psproj 被拒绝（400 带原因）", e.code == 400 and "error" in e.read().decode("utf-8", "replace"), str(e.code))
    # 断电模拟：主文件被截断 → 读取自动回退上一版 .bak
    with open(os.path.join(ROOT, "work", "projects", "autosave.psproj"), "wb") as f:
        f.write(b"PK\x03\x04truncated-by-power-loss")
    rd2 = jget("/api/project/autosave")
    check("自动保存主文件损坏时回退上一版 .bak（recoveredFromBackup）",
          bool(rd2.get("exists")) and rd2.get("recoveredFromBackup") is True and rd2["project"]["title"] == "接口回归工程" and rd2["project"]["bpm"] == 96,
          str({k: rd2.get(k) for k in ("exists", "source", "recoveredFromBackup", "errors")})[:200])
    req = urllib.request.Request(BASE + "/api/project/autosave", method="DELETE")
    with OP.open(req, timeout=30) as rr:
        rr.read()
    for fn in (pk["filename"], pk["filename"] + ".bak"):
        try:
            os.remove(os.path.join(ROOT, "work", "projects", fn))
        except OSError:
            pass
    check("清理自动保存（DELETE）后不留 autosave 文件", not os.path.exists(os.path.join(ROOT, "work", "projects", "autosave.psproj")))

    # ---------------------------------------------- 8) 桌面端原生交互（原生对话框 / 拖放 → 按本机路径的接口）
    import glob
    import shutil
    tdir = os.path.join(ROOT, "work", "tmp_api_path")
    shutil.rmtree(tdir, ignore_errors=True)
    os.makedirs(os.path.join(tdir, "out"), exist_ok=True)
    local_wav = os.path.join(tdir, "本机音频.wav")
    make_wav(local_wav, 440.0, 0.8)
    fl = jpost("/api/audio/from-local", {"path": local_wav})
    check("audio/from-local：本机任意路径音频直接转码入库（时长 / 峰值 / 源路径）",
          bool(fl.get("id")) and 0.7 < fl["duration"] < 1.0 and len(fl.get("peaks") or []) > 50 and fl.get("source") == local_wav and fl.get("name") == "本机音频.wav", str(fl)[:160])
    txtf = os.path.join(tdir, "not_audio.txt")
    with open(txtf, "w", encoding="utf-8") as f:
        f.write("x")
    for label, path, code, kw in (("非音频扩展名", txtf, 400, "不支持"), ("不存在的路径", os.path.join(tdir, "nope.wav"), 400, "找不到")):
        try:
            jpost("/api/audio/from-local", {"path": path})
            check(f"audio/from-local 拒绝{label}", False, "未报错")
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", "replace")
            check(f"audio/from-local 拒绝{label}（{code}）", e.code == code and kw in body, f"{e.code} {body[:100]}")
    for label, path in (("非音频文件", txtf), ("不存在的文件", os.path.join(tdir, "nope.wav"))):
        try:
            jpost("/api/transcribe-path", {"path": path})
            check(f"transcribe-path 拒绝{label}", False, "未报错")
        except urllib.error.HTTPError as e:
            check(f"transcribe-path 拒绝{label}（400）", e.code == 400, str(e.code))
    # 工程另存到任意路径（原生“另存为”）+ 再导入
    dest = os.path.join(tdir, "out", "接口另存工程")
    ex = jpost("/api/project/export-to", {"project": pdoc, "path": dest})
    dest_file = dest + ".psproj"
    check("project/export-to：工程包直接写到用户选定路径（自动补 .psproj、PK 头、保留 projectId）",
          os.path.isfile(dest_file) and open(dest_file, "rb").read(2) == b"PK" and ex.get("title") == "接口回归工程" and ex.get("projectId") == "ab12cd34", str(ex)[:180])
    ipx = jpost("/api/project/import-path", {"path": dest_file})
    check("export-to 产物可被 import-path 打开（标题 / 轨道完整）", ipx.get("source") == "zip" and ipx["project"]["title"] == "接口回归工程" and len(ipx["project"]["tracks"]) == 2, str(ipx.get("project", {}).get("title")))
    pk2 = jpost("/api/project/pack", {"project": pdoc})
    sc = jpost("/api/project/save-copy", {"name": pk2["filename"], "path": os.path.join(tdir, "out", "copy.psproj")})
    check("project/save-copy：已打包工程另存到指定路径（字节数一致）", os.path.isfile(os.path.join(tdir, "out", "copy.psproj")) and sc.get("size") == pk2.get("size"), str(sc)[:140])
    # .PLNP 导出到指定路径 + 按路径导入模型
    po = jpost("/api/models/morevits-44k/plnp-to", {"path": os.path.join(tdir, "out", "内置音色")})
    po_path = po.get("path", "")
    check("models/plnp-to：.PLNP 直接导出到指定路径（自动补 .PLNP）", po_path.endswith("内置音色.PLNP") and os.path.isfile(po_path) and os.path.getsize(po_path) > 10000, str(po)[:160])
    mid2 = None
    try:
        mi = jpost("/api/models/import-path", {"paths": [po_path], "name": "路径导入测试"})
        mid2 = (mi.get("model") or {}).get("id")
        check("models/import-path：从本机路径（拖放 / 原生选择）导入 .PLNP 模型", bool(mid2) and mi["model"].get("name") == "路径导入测试" and mi.get("files") == 1, str(mi)[:200])
    except urllib.error.HTTPError as e:
        check("models/import-path：从本机路径导入 .PLNP 模型", False, f"{e.code} {e.read().decode('utf-8', 'replace')[:160]}")
    finally:
        if mid2:
            req = urllib.request.Request(BASE + f"/api/models/{mid2}", method="DELETE")
            with OP.open(req, timeout=30) as rr:
                rr.read()
        for fn in (pk2["filename"], pk2["filename"] + ".bak"):
            try:
                os.remove(os.path.join(ROOT, "work", "projects", fn))
            except OSError:
                pass
        shutil.rmtree(tdir, ignore_errors=True)
    try:
        jpost("/api/models/import-path", {"paths": []})
        check("models/import-path 空路径应报错", False, "未报错")
    except urllib.error.HTTPError as e:
        check("models/import-path 空路径被拒绝（400）", e.code == 400, str(e.code))
    # 任务产物另存（混音 / 分轨 / 专辑 ZIP）
    jobs_mix = sorted(glob.glob(os.path.join(ROOT, "work", "jobs", "*", "mix.wav")))
    if jobs_mix:
        jid = os.path.basename(os.path.dirname(jobs_mix[0]))
        sav = os.path.join(ROOT, "work", "tmp_api_save_mix.wav")
        jc = jpost(f"/api/jobs/{jid}/save-copy", {"relpath": "mix.wav", "path": sav})
        check("jobs/save-copy：混音产物另存到指定路径（字节一致）", os.path.isfile(sav) and os.path.getsize(sav) == os.path.getsize(jobs_mix[0]) and jc.get("filename") == "tmp_api_save_mix.wav", str(jc)[:140])
        os.remove(sav)
    for label, jid, rel in (("越界路径", "0" * 12, "../x"), ("非法任务 ID", "abc", "mix.wav")):
        try:
            jpost(f"/api/jobs/{jid}/save-copy", {"relpath": rel, "path": os.path.join(tdir, "x.wav")})
            check(f"jobs/save-copy 拒绝{label}", False, "未报错")
        except urllib.error.HTTPError as e:
            check(f"jobs/save-copy 拒绝{label}", e.code in (400, 404), str(e.code))
    try:
        jget("/api/project/autosave")
    except Exception:
        pass

    # ---------------------------------------------- 9) v0.4：多声道 / 合唱 / 卡农 / 空间 / 扩展音频编辑
    w4p = make_wav_n(os.path.join(tmp, "quad.wav"), 4, 1.6)
    up4 = multipart("/api/audio/upload", files=[("file", ("四声道.wav", open(w4p, "rb").read(), "audio/wav"))])
    check("多声道导入：4 声道 WAV 保留 4 声道", up4.get("channels") == 4 and bool(up4.get("id")), str(up4)[:160])
    an4 = jpost("/api/audio/analyze", {"audioId": up4["id"]})
    check("多声道分析：返回 channels=4", an4.get("channels") == 4, str(an4)[:160])
    pr9 = jpost("/api/audio/process", {"audioId": up4["id"], "ops": [
        {"op": "highpass", "freq": 60}, {"op": "lowpass", "freq": 12000}, {"op": "bandpass", "freq": 800, "q": 2},
        {"op": "notch", "freq": 1000}, {"op": "bass_treble", "bass_db": 3, "treble_db": -2}, {"op": "rms_normalize", "target_db": -18},
        {"op": "invert"}, {"op": "tremolo", "rate": 5, "depth": 0.4}, {"op": "echo", "delay": 0.1, "feedback": 0.3, "mix": 0.25},
        {"op": "distortion", "drive_db": 8, "mix": 0.3}, {"op": "declick", "strength": 0.5}, {"op": "virtual_pos", "x": 0.4, "y": 0.3},
    ]})
    check("扩展效果链（滤波/均衡/响度归一/反相/颤音/回声/失真/去爆音/虚拟位置）保留 4 声道",
          pr9.get("channels") == 4 and pr9.get("id") != up4["id"] and pr9["ops"][-1] == "virtual_pos", str(pr9)[:200])
    pr10 = jpost("/api/audio/process", {"audioId": up4["id"], "ops": [
        {"op": "delete", "start": 0.2, "end": 0.4}, {"op": "silence", "start": 0.1, "end": 0.2},
        {"op": "gain_range", "start": 0.5, "end": 0.8, "db": -6}, {"op": "insert_silence", "at": 0.3, "dur": 0.5},
        {"op": "insert_audio", "srcId": up["id"], "at": 1.0, "src_end": 0.3, "gain_db": -3, "mode": "overwrite"},
    ]})
    check("区间编辑（删除/静音/选区增益/插入静音/插入素材）时长正确且保留 4 声道",
          pr10.get("channels") == 4 and abs(pr10["duration"] - 1.9) < 0.05, str(pr10)[:200])
    sp = jpost("/api/audio/split-channels", {"audioId": up4["id"], "name": "四声道"})
    check("拆分声道：4 声道素材 → 4 个单声道素材", sp.get("count") == 4 and all(x.get("channels") == 1 for x in sp.get("items", [])), str(sp)[:180])
    jn = jpost("/api/audio/join-channels", {"audioIds": [x["id"] for x in sp.get("items", [])], "name": "合并回四声道"})
    check("合并声道：4 个单声道素材 → 1 个 4 声道素材", jn.get("channels") == 4, str(jn)[:160])
    cv1 = jpost("/api/chorus/voices", {"count": 4, "seed": 7, "detune": 8, "delay": 14, "jitter": 8, "gainVar": 3, "spread": 0.7})
    cv2 = jpost("/api/chorus/voices", {"count": 4, "seed": 7, "detune": 8, "delay": 14, "jitter": 8, "gainVar": 3, "spread": 0.7})
    check("合唱声部生成：确定性随机、声部数 = count-1、扰动在范围内",
          len(cv1.get("voices", [])) == 3 and cv1["voices"] == cv2["voices"] and all(abs(v["detune"]) <= 8 and v["delay"] >= 0 for v in cv1["voices"]),
          str(cv1)[:200])
    cv3 = jpost("/api/chorus/voices", {"enabled": True, "count": 2, "voices": [{"octave": 1, "detune": 5, "delay": 20, "gain": -3, "pan": 0.5, "channel": 2}]})
    check("合唱声部规范化：手动声部原样保留（含八度/声道）", len(cv3["voices"]) == 1 and cv3["voices"][0]["octave"] == 1 and cv3["voices"][0]["channel"] == 2, str(cv3)[:180])
    # 多声道渲染：合唱 + 卡农 + 八度 + 片段声道 + 虚拟位置 + 4 声道输出
    proj4 = {
        "title": "v0.4 多声道测试", "bpm": 150, "transpose": 0, "channels": 4, "formats": ["wav", "flac", "mp3"],
        "tracks": [
            {"id": "t1", "kind": "vocal", "name": "合唱卡农", "volume": 0, "pan": 0, "transpose": 0, "octave": 0,
             "expression": 1.0, "backEngine": "guide", "ttsVoice": "zh-CN-XiaoyiNeural", "vibrato": 0.2,
             "chorus": {"enabled": True, "count": 3, "seed": 5, "detune": 8, "delay": 10, "jitter": 5, "gainVar": 3, "spread": 0.6},
             "canon": {"enabled": True, "parts": 2, "delay": 1.0, "interval": 0, "atten": 4, "spread": 0.3},
             "channel": 1, "pos": {"x": 0.2, "y": 0.1},
             "segments": [{"id": "s1", "start": 0.0, "end": 1.0, "channel": 3, "gain": -2}],
             "notes": [{"start": 0, "dur": 0.5, "pitch": 60, "vel": 100, "lyric": "啊"},
                       {"start": 0.5, "dur": 0.5, "pitch": 64, "vel": 100, "lyric": "啊"}]},
            {"id": "a1", "kind": "audio", "name": "四声道素材", "volume": -6, "pan": 0, "channel": 2, "transpose": 0,
             "audio": {"id": up4["id"], "name": "四声道.wav", "channels": 4}},
        ],
        "master": {"volume": 0, "effects": []},
    }
    rr4 = jpost("/api/render", {"project": proj4})
    j4 = wait_job(rr4["job_id"], 300)
    ok4 = j4["status"] == "done"
    check("v0.4 渲染（合唱×3 + 卡农×2 + 片段声道 + 虚拟位置 + 4 声道素材）完成", ok4, str(j4)[:300])
    if ok4:
        r4 = j4["result"]
        dl4 = {d["fmt"]: d for d in r4.get("downloads", [])}
        check("多声道结果字段：channels=4 / multichannel / stereo 折叠版",
              r4.get("channels") == 4 and r4.get("multichannel") is True and str(r4.get("stereo", "")).endswith("mix_stereo.wav"), str(r4)[:220])
        check("导出声道：WAV/FLAC 为 4 声道，MP3 为 2 声道",
              dl4.get("wav", {}).get("channels") == 4 and dl4.get("flac", {}).get("channels") == 4 and dl4.get("mp3", {}).get("channels") == 2,
              str({k: v.get("channels") for k, v in dl4.items()}))
        raw4, _ = get_raw(r4["mix"])
        m4p = os.path.join(tmp, "mix4.wav")
        open(m4p, "wb").write(raw4)
        m4ch = wave.open(m4p, "rb").getnchannels()
        check("下载的混音 WAV 实际为 4 声道", m4ch == 4, str(m4ch))
        st4, _ = get_raw(r4["stereo"])
        stp = os.path.join(tmp, "mix_st.wav")
        open(stp, "wb").write(st4)
        check("立体声折叠版 WAV 为 2 声道", wave.open(stp, "rb").getnchannels() == 2, "")
        flac4, _ = get_raw(dl4["flac"]["url"])
        check("4 声道 FLAC 有效", flac4[:4] == b"fLaC", str(flac4[:4]))
        ti = (r4.get("tracks") or [{}])[0].get("info", {}).get("layers") or {}
        check("渲染信息记录声部层：parts=2 / chorus=3 / canon=true", ti.get("parts") == 2 and ti.get("chorus") == 3 and ti.get("canon") is True, str(ti))
    try:
        jpost("/api/render", {"project": dict(proj4, channels=99)})
    except Exception:
        pass

    # ---------------------------------------------- 10) v0.5：唱法 / 长音 / 倚音 / 转音 / 滑音 / yi 音
    def _sing(score, style=None, engine="guide"):
        opts = {"engine": engine, "ttsVoice": "zh-CN-XiaoyiNeural", "vibrato": 0.6, "breath": {"auto": False, "strength": 0.0, "length": 0.3}}
        if style is not None:
            opts["style"] = style
        rr = jpost("/api/sing", {"score": score, "options": opts})
        return wait_job(rr["job_id"], 300)

    tech_score = {
        "bpm": 100, "transpose": 0, "style": "opera",
        "notes": [
            {"start": 0.0, "dur": 1.2, "pitch": 60, "vel": 100, "lyric": "啊", "sustain": "swell"},
            {"start": 1.4, "dur": 1.0, "pitch": 64, "vel": 100, "lyric": "啊", "grace": {"dir": "up", "kind": "double", "semis": 99, "ms": 999}},
            {"start": 2.6, "dur": 1.0, "pitch": 67, "vel": 100, "lyric": "啊", "run": {"dir": "down", "steps": 99, "semis": 0, "frac": 0.9}},
            {"start": 3.8, "dur": 0.9, "pitch": 69, "vel": 100, "lyric": "啊", "slide": {"kind": "fall", "semis": 50, "ms": 1}},
            {"start": 4.9, "dur": 0.9, "pitch": 72, "vel": 100, "lyric": "啊", "yi": {"vowel": "zzz", "ms": 9999},
             "sustain": "bogus", "grace": {"dir": ""}, "slide": {"kind": "bogus"}},
        ],
    }
    j5 = _sing(tech_score, style="opera")
    ok5 = j5.get("status") == "done"
    check("v0.5 /api/sing：戏腔唱法 + 长音 / 倚音 / 转音 / 滑音 / yi 音 渲染完成", ok5, str(j5)[:300])
    if ok5:
        i5 = j5["result"]["info"]
        check("v0.5 sing info：记录 style=opera / 中文名 戏腔 / tech 统计",
              i5.get("style") == "opera" and i5.get("style_label") == "戏腔"
              and i5.get("tech") == {"sustain": 1, "grace": 1, "run": 1, "slide": 1, "yi": 1}, str({k: i5.get(k) for k in ("style", "style_label", "tech")}))
        check("v0.5 sing info：yi 音延展使导唱时长增加（> 5.0 s，无延展约 4.38 s）", float(i5.get("duration", 0)) > 5.0, str(i5.get("duration")))
        raw5, _ = get_raw(j5["result"]["wav"])
        check("v0.5 sing 导唱 WAV 有效", raw5[:4] == b"RIFF" and len(raw5) > 100000, str(len(raw5)))
    j5b = _sing({"bpm": 120, "transpose": 0, "notes": [{"start": 0, "dur": 0.6, "pitch": 60, "vel": 100, "lyric": "啦"}]}, style="not-a-style")
    ok5b = j5b.get("status") == "done"
    check("v0.5 非法唱法名回退为 pop（流行）",
          ok5b and j5b["result"]["info"].get("style") == "pop" and j5b["result"]["info"].get("style_label") == "流行",
          str(j5b.get("result", {}).get("info"))[:200] if ok5b else str(j5b)[:200])

    # 工程渲染：唱法 + 全部技巧 + 每轨唱法写入渲染信息 + 非法唱法回退
    proj5 = {
        "title": "v0.5 唱法技巧测试", "bpm": 120, "transpose": 0, "formats": ["wav"],
        "tracks": [
            {"id": "s1", "kind": "vocal", "name": "戏腔主唱", "style": "opera", "volume": 0, "pan": 0, "transpose": 0,
             "expression": 1.0, "backEngine": "guide", "ttsVoice": "zh-CN-XiaoyiNeural", "vibrato": 0.6,
             "notes": [
                 {"start": 0.0, "dur": 1.0, "pitch": 60, "vel": 100, "lyric": "啊", "sustain": "cresc"},
                 {"start": 1.2, "dur": 0.8, "pitch": 64, "vel": 100, "lyric": "啊",
                  "grace": {"dir": "up", "kind": "single", "semis": 2, "ms": 70},
                  "run": {"dir": "up", "steps": 3, "semis": 2, "frac": 0.4},
                  "slide": {"kind": "up", "semis": 2, "ms": 120},
                  "yi": {"ms": 300, "vowel": "yi"}},
             ]},
            {"id": "s2", "kind": "vocal", "name": "回退测试", "style": "???", "volume": -6, "pan": 0, "transpose": 0,
             "expression": 1.0, "backEngine": "guide", "ttsVoice": "zh-CN-XiaoyiNeural", "vibrato": 0.6,
             "notes": [{"start": 0.0, "dur": 0.6, "pitch": 67, "vel": 90, "lyric": "啦", "sustain": "hold"}]},
        ],
        "master": {"volume": 0, "effects": []},
    }
    rr5 = jpost("/api/render", {"project": proj5})
    j5r = wait_job(rr5["job_id"], 360)
    ok5r = j5r.get("status") == "done"
    check("v0.5 工程渲染：唱法 + 长音/倚音/转音/滑音/yi 音 多轨完成", ok5r, str(j5r)[:300])
    if ok5r:
        r5 = j5r["result"]
        tr5 = r5.get("tracks") or []
        lay0 = ((tr5[0].get("info") or {}).get("layers") or {}) if tr5 else {}
        gd0 = ((tr5[0].get("info") or {}).get("guide") or {}) if tr5 else {}
        lay1 = ((tr5[1].get("info") or {}).get("layers") or {}) if len(tr5) > 1 else {}
        gd1 = ((tr5[1].get("info") or {}).get("guide") or {}) if len(tr5) > 1 else {}
        check("v0.5 渲染信息：layers.style=opera / 回退轨 style=pop",
              lay0.get("style") == "opera" and lay1.get("style") == "pop", f"{lay0} / {lay1}")
        check("v0.5 渲染信息：guide 记录 style 与技巧统计（sustain/run/slide/yi ≥ 1）",
              gd0.get("style") == "opera" and gd0.get("style_label") == "戏腔"
              and gd0.get("tech", {}).get("sustain") == 1 and gd0.get("tech", {}).get("grace") == 1
              and gd0.get("tech", {}).get("run") == 1 and gd0.get("tech", {}).get("slide") == 1
              and gd0.get("tech", {}).get("yi") == 1, str(gd0)[:240])
        check("v0.5 渲染：yi 音延展使导唱时长 ≥ 2.1 s（无延展约 1.9 s）", float(gd0.get("duration", 0)) >= 2.1, str(gd0.get("duration")))
        check("v0.5 渲染：回退轨 guide.style=pop 且长音计数=1",
              gd1.get("style") == "pop" and gd1.get("tech", {}).get("sustain") == 1, str(gd1)[:200])
        raw5r, _ = get_raw(r5["mix"])
        check("v0.5 渲染混音 WAV 有效", raw5r[:4] == b"RIFF" and len(raw5r) > 50000, str(len(raw5r)))


    # ---------------------------------------------- 11) v0.6：Audacity 生成器 / 波形包络与手绘
    import array as _array

    def _wav_ch_rms(path, t0, t1, ch_index=0, nch=1):
        w = wave.open(path, "rb")
        sr = w.getframerate(); nch = w.getnchannels(); a = _array.array("h")
        a.frombytes(w.readframes(w.getnframes())); w.close()
        i0 = max(0, int(t0 * sr)); i1 = min(len(a) // nch, int(t1 * sr))
        s = 0.0; cnt = 0
        for i in range(i0, i1):
            v = a[i * nch + ch_index] / 32768.0
            s += v * v; cnt += 1
        return math.sqrt(s / max(1, cnt))

    def _dl_wav(aid, nm):
        raw, _ = get_raw(f"/api/audio/{aid}/wav")
        dst = os.path.join(tmp, nm)
        with open(dst, "wb") as fh:
            fh.write(raw)
        w = wave.open(dst, "rb"); info = (w.getnchannels(), w.getframerate(), w.getnframes() / float(w.getframerate())); w.close()
        return dst, info

    gen_cases = [
        ("silence", {"duration": 1.0, "channels": 1}, 1.0, 1),
        ("tone", {"freq": 440, "duration": 1.0, "wave": "saw", "amp": 0.8, "channels": 2}, 1.0, 2),
        ("chirp", {"f0": 220, "f1": 1760, "duration": 1.0, "wave": "sine", "amp": 0.7, "channels": 1}, 1.0, 1),
        ("noise", {"kind": "pink", "duration": 1.0, "amp": 0.5, "channels": 2}, 1.0, 2),
        ("dtmf", {"digits": "123", "digit_ms": 100, "gap_ms": 50, "amp": 0.7}, 0.45, 1),
        ("rhythm", {"bpm": 120, "bars": 1, "beatsPerBar": 4, "amp": 0.8, "channels": 1}, 2.0, 1),
        ("pluck", {"freq": 330, "duration": 1.0, "amp": 0.8, "channels": 1}, 1.0, 1),
    ]
    gen_ids = {}
    gen_ok = True
    gen_detail = []
    for typ, params, exp_dur, exp_ch in gen_cases:
        try:
            g = jpost("/api/audio/generate", dict(params, type=typ))
        except Exception as ex:
            gen_ok = False; gen_detail.append(f"{typ}: EXC {ex}"); continue
        good = (bool(g.get("id")) and g.get("channels") == exp_ch and abs(float(g.get("duration", 0)) - exp_dur) < 0.03
                and len(g.get("peaks") or []) > 20 and g.get("ops") == [f"generate:{typ}"] and bool(g.get("name")))
        if not good:
            gen_ok = False; gen_detail.append(f"{typ}: {str(g)[:140]}")
        else:
            gen_ids[typ] = g["id"]
    check("v0.6 /api/audio/generate：7 种生成器（静音/音调/Chirp/噪声/DTMF/节拍/拨弦）时长、声道、峰值、ops 正确",
          gen_ok and len(gen_ids) == 7, "; ".join(gen_detail))
    if "silence" in gen_ids:
        sp_, si_ = _dl_wav(gen_ids["silence"], "gen_silence.wav")
        check("v0.6 生成静音：WAV 全零（峰值 RMS = 0）", _wav_ch_rms(sp_, 0, 0.9) == 0.0, str(_wav_ch_rms(sp_, 0, 0.9)))
    if "tone" in gen_ids:
        tp_, ti_ = _dl_wav(gen_ids["tone"], "gen_tone.wav")
        check("v0.6 生成音调（锯齿波 440Hz，2 声道）：WAV 为立体声且左右声道都有信号",
              ti_[0] == 2 and _wav_ch_rms(tp_, 0.2, 0.8, 0, 2) > 0.3 and _wav_ch_rms(tp_, 0.2, 0.8, 1, 2) > 0.3,
              f"{ti_} L={_wav_ch_rms(tp_, 0.2, 0.8, 0, 2):.3f} R={_wav_ch_rms(tp_, 0.2, 0.8, 1, 2):.3f}")
    if "chirp" in gen_ids:
        cp_, ci_ = _dl_wav(gen_ids["chirp"], "gen_chirp.wav")
        check("v0.6 生成 Chirp：WAV 有效且含持续信号", ci_[0] == 1 and _wav_ch_rms(cp_, 0.1, 0.9) > 0.3, f"{ci_}")
    if "dtmf" in gen_ids:
        dp_, di_ = _dl_wav(gen_ids["dtmf"], "gen_dtmf.wav")
        check("v0.6 生成 DTMF：3 位拨号音时长 ≈ 0.45s 且有声", abs(di_[2] - 0.45) < 0.03 and _wav_ch_rms(dp_, 0.01, 0.09) > 0.1,
              f"{di_} rms={_wav_ch_rms(dp_, 0.01, 0.09):.3f}")
    if "rhythm" in gen_ids:
        rp_, ri_ = _dl_wav(gen_ids["rhythm"], "gen_rhythm.wav")
        # 120 BPM 每拍 0.5s：点击发声在拍点附近、拍间衰减接近 0
        r_click = _wav_ch_rms(rp_, 0.0, 0.04); r_gap = _wav_ch_rms(rp_, 0.30, 0.48)
        check("v0.6 生成节拍：120 BPM 4 拍 2.0s，拍点有声、拍间静音", abs(ri_[2] - 2.0) < 0.03 and r_click > 0.05 and r_gap < r_click * 0.2,
              f"{ri_} click={r_click:.3f} gap={r_gap:.4f}")
    # 波形包络（envelope）：中段压低 → RMS 明显下降，且保持多声道
    env_gen = jpost("/api/audio/generate", {"type": "tone", "freq": 440, "duration": 2.0, "wave": "sine", "amp": 0.8, "channels": 2})
    ev = jpost("/api/audio/process", {"audioId": env_gen["id"], "name": "包络测试", "ops": [
        {"op": "envelope", "points": [[0.0, 1.0], [1.0, 0.08], [2.0, 1.0]]}]})
    ep_, ei_ = _dl_wav(ev["id"], "gen_env.wav")
    e_a = _wav_ch_rms(ep_, 0.15, 0.45, 0, 2); e_m = _wav_ch_rms(ep_, 0.9, 1.1, 0, 2); e_b = _wav_ch_rms(ep_, 1.55, 1.85, 0, 2); e_r = _wav_ch_rms(ep_, 0.9, 1.1, 1, 2)
    check("v0.6 envelope op：分段线性增益包络生效（中段 0.08 增益 → RMS 降到约 1/10）且保留 2 声道",
          ev.get("channels") == 2 and ev.get("ops", [])[-1] == "envelope" and abs(ei_[2] - 2.0) < 0.03
          and e_m < e_a * 0.2 and e_m < e_b * 0.2 and e_r < e_a * 0.2 and e_r > 0.03 and e_a > 0.3,
          f"a={e_a:.3f} m={e_m:.4f} b={e_b:.3f} R_mid={e_r:.4f}")
    # 手绘波形（draw_wave）：把 1.0s 附近拉低
    dr = jpost("/api/audio/process", {"audioId": env_gen["id"], "name": "手绘测试", "ops": [
        {"op": "draw_wave", "points": [[0.0, 0.9], [0.7, 0.9], [1.0, 0.04], [1.3, 0.9], [2.0, 0.9]]}]})
    dp2_, di2_ = _dl_wav(dr["id"], "gen_draw.wav")
    d_a = _wav_ch_rms(dp2_, 0.15, 0.55, 0, 2); d_m = _wav_ch_rms(dp2_, 0.94, 1.06, 0, 2); d_b = _wav_ch_rms(dp2_, 1.45, 1.85, 0, 2)
    check("v0.6 draw_wave op：手绘幅度改写波形（1.0s 处压低，两侧保持）且保留 2 声道",
          dr.get("channels") == 2 and dr.get("ops", [])[-1] == "draw_wave" and abs(di2_[2] - 2.0) < 0.03
          and d_m < d_a * 0.25 and d_m < d_b * 0.25 and d_a > 0.3,
          f"a={d_a:.3f} m={d_m:.4f} b={d_b:.3f}")
    # 生成器 + 包络 + 手绘组合，单声道素材也能处理
    mono_g = jpost("/api/audio/generate", {"type": "pluck", "freq": 220, "duration": 1.0, "channels": 1})
    combo = jpost("/api/audio/process", {"audioId": mono_g["id"], "ops": [
        {"op": "envelope", "points": [[0, 1.0], [0.5, 0.3], [1.0, 1.0]]},
        {"op": "draw_wave", "points": [[0, 0.8], [0.5, 0.6], [1.0, 0.8]]}]})
    check("v0.6 生成拨弦 + 包络 + 手绘 组合处理（单声道，ops 顺序正确）",
          combo.get("channels") == 1 and combo.get("ops", [])[-2:] == ["envelope", "draw_wave"] and abs(combo.get("duration", 0) - 1.0) < 0.03,
          str(combo)[:180])
    # 非法生成类型被拒绝
    try:
        jpost("/api/audio/generate", {"type": "bogus-type"})
        check("v0.6 非法生成类型应报错", False, "未报错")
    except urllib.error.HTTPError as ex:
        body = ex.read().decode("utf-8", "replace")
        check("v0.6 非法生成类型被拒绝（400 带中文原因）", ex.code == 400 and "未知生成类型" in body, f"{ex.code} {body[:120]}")


    # ---------------------------------------------- 12) v0.7：动态/空间/调制效果 + AI Agent
    import array as _array2
    import http.server as _httpsrv
    import socketserver as _sock
    import threading as _threading

    check("v0.7 health：languages 3 种（zh-CN/en-US/ja-JP）、features i18n/settingsCenter/agent、paths 与 agent 配置摘要",
          [x.get("id") for x in (h.get("languages") or [])] == ["zh-CN", "en-US", "ja-JP"]
          and all((h.get("features") or {}).get(k) is True for k in ("i18n", "settingsCenter", "agent"))
          and all(k in (h.get("paths") or {}) for k in ("root", "work", "audio", "render", "projects", "plugins", "logs"))
          and isinstance(h.get("agent"), dict) and isinstance(h["agent"].get("hasKey"), bool),
          str({k: (h.get("features") or {}).get(k) for k in ("i18n", "settingsCenter", "agent")}))

    def _wav_read_all(path):
        w = wave.open(path, "rb")
        ch = w.getnchannels(); srr = w.getframerate(); a = _array2.array("h")
        a.frombytes(w.readframes(w.getnframes())); w.close()
        return a, ch, srr

    def _mean_diff_norm(a, b):
        n = min(len(a), len(b)); s = 0.0; cnt = 0
        for i in range(0, n, 3):
            s += abs(a[i] - b[i]) / 32768.0; cnt += 1
        return s / max(1, cnt)

    def _stereo_lr_diff(a):
        n = min(len(a) // 2, 44100 * 2); s = 0.0
        for i in range(0, n, 2):
            s += abs(a[2 * i] - a[2 * i + 1]) / 32768.0
        return s / max(1, n // 2)

    def _proc(aid, name, ops):
        return jpost("/api/audio/process", {"audioId": aid, "name": name, "ops": ops})

    _tone_src = jpost("/api/audio/generate", {"type": "tone", "freq": 440, "duration": 2.0, "wave": "sine", "amp": 0.8, "channels": 2})
    _src_p, _ = _dl_wav(_tone_src["id"], "v7_src.wav")
    _src_a, _, _ = _wav_read_all(_src_p)

    _comp = _proc(_tone_src["id"], "压缩", [{"op": "compressor", "threshold_db": -24, "ratio": 8, "attack_ms": 5, "release_ms": 80, "makeup_db": 0}])
    _cp, _ci = _dl_wav(_comp["id"], "v7_comp.wav")
    _c_rms = _wav_ch_rms(_cp, 0.3, 1.7, 0, 2); _b_rms = _wav_ch_rms(_src_p, 0.3, 1.7, 0, 2)
    check("v0.7 compressor op：阈值 -24 / 压缩比 8 使立体声音调 RMS 明显下降且保留 2 声道与时长",
          _comp.get("channels") == 2 and _comp.get("ops", [])[-1] == "compressor" and abs(_ci[2] - 2.0) < 0.04 and _c_rms < _b_rms * 0.75 and _c_rms > 0.02,
          f"src={_b_rms:.3f} comp={_c_rms:.3f}")

    _gain_hi = _proc(_tone_src["id"], "增益", [{"op": "gain", "db": 9}])
    _lim = _proc(_gain_hi["id"], "限幅", [{"op": "limiter", "ceiling_db": -6, "release_ms": 50}])
    _lpw, _li = _dl_wav(_lim["id"], "v7_lim.wav")
    _lpeak = max(abs(v) for v in _wav_read_all(_lpw)[0]) / 32768.0
    check("v0.7 limiter op：+9 dB 放大后限幅到 -6 dB 天花板以下（峰值 ≤ 0.505）、保留 2 声道",
          _lim.get("channels") == 2 and _lim.get("ops", [])[-1] == "limiter" and abs(_li[2] - 2.0) < 0.04 and 0.35 < _lpeak <= 0.505,
          f"peak={_lpeak:.3f}")

    _short = jpost("/api/audio/generate", {"type": "tone", "freq": 330, "duration": 0.6, "wave": "sine", "amp": 0.6, "channels": 2})
    _rev = _proc(_short["id"], "混响", [{"op": "reverb", "room": 0.8, "damp": 0.3, "wet": 0.5, "predelay_ms": 20}])
    _rp, _ri = _dl_wav(_rev["id"], "v7_rev.wav")
    _dry_p, _ = _dl_wav(_short["id"], "v7_rev_dry.wav")
    _ra, _, _ = _wav_read_all(_rp); _da, _, _ = _wav_read_all(_dry_p)
    _rdiff = _mean_diff_norm(_ra, _da)
    check("v0.7 reverb op：混响处理生效（与干声平均样本差 > 0.02）、保留 2 声道与时长",
          _rev.get("channels") == 2 and _rev.get("ops", [])[-1] == "reverb" and abs(_ri[2] - 0.6) < 0.04 and _rdiff > 0.02,
          f"diff={_rdiff:.4f}")

    _cho = _proc(_tone_src["id"], "合唱", [{"op": "chorus_fx", "rate": 0.8, "depth_ms": 4, "mix": 0.6, "voices": 2}])
    _chp, _chi = _dl_wav(_cho["id"], "v7_chorus.wav")
    _cha, _, _ = _wav_read_all(_chp)
    _chorus_diff = _mean_diff_norm(_cha, _src_a)
    check("v0.7 chorus_fx op：立体声合唱调制输出与干声明显不同（差 > 0.03）、保留 2 声道",
          _cho.get("channels") == 2 and _cho.get("ops", [])[-1] == "chorus_fx" and abs(_chi[2] - 2.0) < 0.04 and _chorus_diff > 0.03,
          f"diff={_chorus_diff:.4f}")

    _mono_t = jpost("/api/audio/generate", {"type": "tone", "freq": 440, "duration": 1.0, "wave": "sine", "amp": 0.7, "channels": 1})
    _vib = _proc(_mono_t["id"], "颤动", [{"op": "vibrato_fx", "rate": 5.5, "depth_cents": 40, "mix": 1.0}])
    _vp, _vi = _dl_wav(_vib["id"], "v7_vib.wav"); _vdp, _ = _dl_wav(_mono_t["id"], "v7_vib_dry.wav")
    _va, _, _ = _wav_read_all(_vp); _vda, _, _ = _wav_read_all(_vdp)
    _vdiff = _mean_diff_norm(_va, _vda)
    check("v0.7 vibrato_fx op：单声道音高颤动生效（与干声平均样本差 > 0.03）、保留单声道",
          _vib.get("channels") == 1 and _vib.get("ops", [])[-1] == "vibrato_fx" and abs(_vi[2] - 1.0) < 0.04 and _vdiff > 0.03,
          f"diff={_vdiff:.4f}")

    _wm = _proc(_mono_t["id"], "展宽", [{"op": "stereo_width", "width": 1.5}])
    _wmp, _wmi = _dl_wav(_wm["id"], "v7_width_mono.wav"); _wma, _, _ = _wav_read_all(_wmp)
    _ws = _proc(_cho["id"], "展宽立体声", [{"op": "stereo_width", "width": 2.0}])
    _wsp, _wsi = _dl_wav(_ws["id"], "v7_width_stereo.wav"); _wsa, _, _ = _wav_read_all(_wsp)
    _lr_before = _stereo_lr_diff(_cha); _lr_after = _stereo_lr_diff(_wsa)
    check("v0.7 stereo_width op：单声道转立体声左右相同；立体声 width=2 时 L/R 差值明显变宽",
          _wm.get("channels") == 2 and _wm.get("ops", [])[-1] == "stereo_width" and _wma[0::2] == _wma[1::2]
          and _ws.get("channels") == 2 and _ws.get("ops", [])[-1] == "stereo_width" and _lr_after > _lr_before * 1.6,
          f"before={_lr_before:.4f} after={_lr_after:.4f}")

    # ---- AI Agent（本机 Mock OpenAI 兼容服务）
    _mock = {"bodies": [], "auth": []}

    class _MockLLM(_httpsrv.BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_POST(self):
            try:
                n = int(self.headers.get("Content-Length") or 0)
                body = json.loads(self.rfile.read(n).decode("utf-8"))
            except Exception:
                body = {}
            _mock["bodies"].append(body)
            _mock["auth"].append(self.headers.get("Authorization") or "")
            msgs = body.get("messages") or []
            text = "\n".join(str(m.get("content") or "") for m in msgs)
            if "TRIGGER_ERR" in text:
                out = json.dumps({"error": {"message": "invalid api key"}}).encode("utf-8")
                self.send_response(401); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(out))); self.end_headers(); self.wfile.write(out); return
            if "connection test" in text:
                content = "pong"
            elif "FENCE" in text:
                content = "```json\n" + json.dumps({"reply": "代码块回复", "actions": [{"action": "set_bpm", "bpm": 88}]}, ensure_ascii=False) + "\n```"
            elif "TRIGGER_PLAIN" in text:
                content = "只有文本没有动作"
            else:
                content = json.dumps({"reply": "已按要求修改", "actions": [{"action": "set_bpm", "bpm": 96}, {"action": "add_notes", "track": "AI 旋律", "notes": [{"pitch": 60, "start": 0, "dur": 1, "lyric": "啊"}]}]}, ensure_ascii=False)
            resp = {"id": "mock-1", "model": body.get("model") or "mock-gpt", "choices": [{"index": 0, "message": {"role": "assistant", "content": content}}], "usage": {"prompt_tokens": 12, "completion_tokens": 30, "total_tokens": 42}}
            data = json.dumps(resp, ensure_ascii=False).encode("utf-8")
            self.send_response(200); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(data))); self.end_headers(); self.wfile.write(data)

    _srv = _sock.TCPServer(("127.0.0.1", 0), _MockLLM)
    _mport = _srv.server_address[1]
    _threading.Thread(target=_srv.serve_forever, daemon=True).start()
    try:
        _c0 = jget("/api/agent/config")
        _cfg0 = _c0.get("config") or {}
        check("v0.7 GET /api/agent/config：返回配置字段（enabled/baseUrl/model/temperature/maxTokens/hasKey/keyMask）与 4 个预设",
              bool(_cfg0) and all(k in _cfg0 for k in ("enabled", "baseUrl", "model", "temperature", "maxTokens", "hasKey", "keyMask"))
              and len(_c0.get("presets") or []) >= 4,
              str(_cfg0)[:160])

        _saved = jpost("/api/agent/config", {"enabled": True, "baseUrl": f"http://127.0.0.1:{_mport}/v1", "model": "mock-gpt", "temperature": 0.2, "maxTokens": 512, "apiKey": "sk-test-1234567890abcd", "systemExtra": "测试附加提示"})
        _c1 = _saved.get("config") or {}
        _raw_cfg, _ = get_raw("/api/agent/config")
        check("v0.7 POST /api/agent/config：保存 Key 后 hasKey=True、掩码显示 sk-••••abcd，响应与 GET 均不泄露明文 Key",
              _c1.get("hasKey") is True and "•" in (_c1.get("keyMask") or "") and _c1.get("keyMask", "").endswith("abcd")
              and _c1.get("baseUrl", "").startswith("http://127.0.0.1") and _c1.get("model") == "mock-gpt" and abs(_c1.get("temperature", 0) - 0.2) < 1e-6
              and b"sk-test-1234567890abcd" not in _raw_cfg and "sk-test-1234567890abcd" not in json.dumps(_c1, ensure_ascii=False),
              str(_c1)[:200])

        _chat = jpost("/api/agent/chat", {"messages": [{"role": "user", "content": "帮我写旋律"}], "system": "可用动作 set_bpm, add_notes", "context": "{\"title\":\"测试工程\",\"bpm\":84}", "lang": "zh"})
        _act0 = (_chat.get("actions") or [{}])[0]
        _req = _mock["bodies"][-1] if _mock["bodies"] else {}
        _sys_txt = "\n".join(str(m.get("content") or "") for m in (_req.get("messages") or []) if m.get("role") == "system")
        check("v0.7 POST /api/agent/chat：转发到 OpenAI 兼容接口（Bearer Key / 模型 / 温度 / max_tokens），系统提示含动作规范 + 工程上下文，解析 reply 与 actions",
              _chat.get("ok") is True and _chat.get("reply") == "已按要求修改" and _act0.get("action") == "set_bpm" and _act0.get("bpm") == 96
              and len(_chat.get("actions") or []) == 2 and (_chat.get("actions") or [{}])[1].get("action") == "add_notes"
              and (_chat.get("usage") or {}).get("total_tokens") == 42 and _chat.get("model") == "mock-gpt" and isinstance(_chat.get("latencyMs"), int)
              and _req.get("model") == "mock-gpt" and abs(float(_req.get("temperature", -1)) - 0.2) < 1e-6 and int(_req.get("max_tokens", 0)) == 512
              and _mock["auth"][-1] == "Bearer sk-test-1234567890abcd"
              and "add_notes" in _sys_txt and "可用动作 set_bpm" in _sys_txt and "测试工程" in _sys_txt and "测试附加提示" in _sys_txt and "编曲助手" in _sys_txt,
              json.dumps({"chat": _chat, "auth": _mock["auth"][-1] if _mock["auth"] else "", "sys": _sys_txt[:120]}, ensure_ascii=False)[:420])

        # 掩码值回传不应覆盖真实 Key；同时换模型
        jpost("/api/agent/config", {"apiKey": _c1.get("keyMask"), "model": "mock-gpt2"})
        _chat2 = jpost("/api/agent/chat", {"messages": [{"role": "user", "content": "FENCE 测试"}]})
        check("v0.7 回传掩码不覆盖 Key；模型输出带 ```json 代码块时仍能解析动作，新模型名生效",
              _chat2.get("reply") == "代码块回复" and (_chat2.get("actions") or [{}])[0].get("bpm") == 88 and _chat2.get("model") == "mock-gpt2"
              and _mock["auth"][-1] == "Bearer sk-test-1234567890abcd",
              str(_chat2)[:200])

        _chatp = jpost("/api/agent/chat", {"messages": [{"role": "user", "content": "TRIGGER_PLAIN 测试"}]})
        check("v0.7 模型返回纯文本时：reply 为原文、actions 为空数组",
              _chatp.get("reply") == "只有文本没有动作" and _chatp.get("actions") == [], str(_chatp)[:160])

        _tst = jpost("/api/agent/test", {})
        check("v0.7 POST /api/agent/test：用已保存配置做连通性测试，返回 ok/pong/model/latencyMs",
              _tst.get("ok") is True and _tst.get("reply") == "pong" and _tst.get("model") == "mock-gpt2" and isinstance(_tst.get("latencyMs"), int),
              str(_tst)[:160])

        try:
            jpost("/api/agent/chat", {"messages": [{"role": "user", "content": "TRIGGER_ERR"}]})
            check("v0.7 大模型返回 401 应转成可读错误", False, "未报错")
        except urllib.error.HTTPError as ex:
            _eb = ex.read().decode("utf-8", "replace")
            check("v0.7 大模型返回 401：后端返回 400 并透传错误信息（invalid api key）",
                  ex.code == 400 and "invalid api key" in _eb and "401" in _eb, f"{ex.code} {_eb[:140]}")

        # 清除 Key 后调用应给出中文可读错误
        jpost("/api/agent/config", {"clearKey": True})
        try:
            jpost("/api/agent/chat", {"messages": [{"role": "user", "content": "hi"}]})
            check("v0.7 未配置 Key 调用 chat 应报错", False, "未报错")
        except urllib.error.HTTPError as ex:
            _eb = ex.read().decode("utf-8", "replace")
            check("v0.7 未配置 Key：chat 返回 400「尚未配置 API Key」", ex.code == 400 and "API Key" in _eb and "尚未配置" in _eb, f"{ex.code} {_eb[:120]}")

        # 关闭 Agent 后即使有 Key 也拒绝
        jpost("/api/agent/config", {"apiKey": "sk-test-1234567890abcd", "enabled": False})
        try:
            jpost("/api/agent/chat", {"messages": [{"role": "user", "content": "hi"}]})
            check("v0.7 关闭 AI Agent 后调用 chat 应报错", False, "未报错")
        except urllib.error.HTTPError as ex:
            _eb = ex.read().decode("utf-8", "replace")
            check("v0.7 关闭 AI Agent：chat 返回 400「已在设置中关闭」", ex.code == 400 and "关闭" in _eb, f"{ex.code} {_eb[:120]}")
    finally:
        try:
            jpost("/api/agent/config", {"enabled": True, "baseUrl": "https://api.openai.com/v1", "model": "gpt-4o-mini", "temperature": 0.4, "maxTokens": 2048, "systemExtra": "", "clearKey": True})
        except Exception:
            pass
        try:
            _srv.shutdown(); _srv.server_close()
        except Exception:
            pass

    # ================================================================== 13. v0.8 插件权限 / 类型 / 启动自检与冲突检测
    import shutil, time as _time
    _root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    _pdir = os.path.join(_root, "plugins")
    _tmpdirs = []

    def _mkplug(dirname, manifest, mainpy):
        d = os.path.join(_pdir, dirname)
        if os.path.isdir(d):
            shutil.rmtree(d, ignore_errors=True)
        os.makedirs(d, exist_ok=True)
        _tmpdirs.append(d)
        if manifest is not None:
            with open(os.path.join(d, "manifest.json"), "w", encoding="utf-8") as f:
                if isinstance(manifest, str):
                    f.write(manifest)
                else:
                    json.dump(manifest, f, ensure_ascii=False)
        if mainpy is not None:
            with open(os.path.join(d, "main.py"), "w", encoding="utf-8") as f:
                f.write(mainpy)

    _eff_py = "import numpy as np\n\ndef process(audio, sr, params, ctx):\n    return (audio * 1.0).astype(np.float32)\n"
    _eff_man = {"id": "tmpv8_dup", "name": "临时重复 ID", "version": "1.0.0", "apiVersion": 1, "kind": "effect",
                "permissions": ["dsp.read", "dsp.write", "params"], "params": [{"id": "gain", "label": "增益", "min": 0, "max": 2, "step": 0.1, "default": 1}]}

    try:
        h8 = jget("/api/health")
        f8 = h8.get("features") or {}
        ph8 = h8.get("pluginHealth") or {}
        check("v0.8 health：版本 0.13.0，features 含 pluginPermissions / pluginSelfcheck / pluginKinds / pluginManager / workspaces / splash，pluginHealth 汇总正常",
              h8.get("version") == "0.13.0" and all(f8.get(k) for k in ("pluginPermissions", "pluginSelfcheck", "pluginKinds", "pluginManager", "workspaces", "splash"))
              and (ph8.get("summary") or {}).get("total", 0) >= 11 and (ph8.get("summary") or {}).get("error") == 0 and (ph8.get("summary") or {}).get("conflicts") == 0,
              json.dumps({"ver": h8.get("version"), "ph": ph8.get("summary")}, ensure_ascii=False))

        pm = jget("/api/plugins/permissions")
        pm_ids = [x["id"] for x in pm.get("permissions", [])]
        kd_ids = [x["id"] for x in pm.get("kinds", [])]
        check("v0.8 插件权限清单接口：7 项权限（dsp.read / dsp.write / params / fs.read / fs.temp / net / log）与 3 种插件类型（effect / generator / analyzer + 入口签名）",
              pm.get("ok") and pm_ids == ["dsp.read", "dsp.write", "params", "fs.read", "fs.temp", "net", "log"] and kd_ids == ["effect", "generator", "analyzer"]
              and any("process(" in x.get("signature", "") for x in pm["kinds"]) and any("generate(" in x.get("signature", "") for x in pm["kinds"]) and any("analyze(" in x.get("signature", "") for x in pm["kinds"]),
              json.dumps({"perms": pm_ids, "kinds": kd_ids}, ensure_ascii=False))

        pl = jget("/api/plugins")
        dg = pl.get("diagnostics") or {}
        sm = dg.get("summary") or {}
        by_id = {x["id"]: x for x in pl.get("plugins", [])}
        items = {x["id"]: x for x in dg.get("items", [])}
        check("v0.8 启动自检结果（GET /api/plugins → diagnostics）：11 个插件全部正常、0 失败、0 冲突，含 example_gain(effect) / example_sub(generator) / example_meter(analyzer) 与权限列表",
              sm.get("total") == 11 and sm.get("ok") == 11 and sm.get("warn") == 0 and sm.get("error") == 0 and sm.get("conflicts") == 0 and sm.get("loaded") == 11
              and len(dg.get("permissions")) == 7 and len(dg.get("kinds")) == 3
              and by_id.get("example_gain", {}).get("kind") == "effect" and "dsp.read" in by_id.get("example_gain", {}).get("permissions", [])
              and by_id.get("example_sub", {}).get("kind") == "generator" and by_id.get("example_sub", {}).get("permissions") == ["dsp.write", "log", "params"]
              and by_id.get("example_meter", {}).get("kind") == "analyzer" and by_id.get("example_meter", {}).get("permissions") == ["dsp.read", "params"]
              and items.get("example_meter", {}).get("status") == "ok" and items.get("reverb", {}).get("builtin") is True,
              json.dumps({"summary": sm, "examples": {k: by_id.get(k, {}).get("kind") for k in ("example_gain", "example_sub", "example_meter")}}, ensure_ascii=False))

        t_gain = jpost("/api/plugins/test", {"id": "example_gain"})
        t_sub = jpost("/api/plugins/test", {"id": "example_sub"})
        t_meter = jpost("/api/plugins/test", {"id": "example_meter"})
        check("v0.8 插件试运行（POST /api/plugins/test）：example_gain 效果器输出 0.5s 立体声峰值 0.4、example_sub 生成器输出 (22050,2)、example_meter 分析器返回 rms_db / peak_db / stereo_corr",
              t_gain.get("ok") and t_gain.get("kind") == "effect" and t_gain.get("detail", {}).get("shape") == [22050, 2] and abs(t_gain.get("detail", {}).get("peak", 0) - 0.4) < 0.01
              and t_sub.get("ok") and t_sub.get("kind") == "generator" and t_sub.get("detail", {}).get("shape") == [22050, 2]
              and t_meter.get("ok") and t_meter.get("kind") == "analyzer" and "rms_db" in t_meter.get("detail", {}).get("keys", []) and "stereo_corr" in t_meter.get("detail", {}).get("keys", []),
              json.dumps({"gain": t_gain, "sub": t_sub.get("detail"), "meter": t_meter.get("detail")}, ensure_ascii=False)[:260])
        try:
            jpost("/api/plugins/test", {"id": "no_such_plugin"})
            check("v0.8 试运行不存在的插件应返回 404", False, "未报错")
        except urllib.error.HTTPError as ex:
            check("v0.8 试运行不存在的插件返回 404", ex.code == 404, str(ex.code))

        # ---- 临时插件：冲突 / 非法权限 / 缺少必需权限 / 非法 kind / 缺少入口函数 / 保留前缀 / 重名 / 生成器 / 无 manifest / 权限守卫
        _mkplug("tmpv8_dup_a", _eff_man, _eff_py)
        _mkplug("tmpv8_dup_b", _eff_man, _eff_py)
        _mkplug("tmpv8_permx", {"id": "tmpv8_permx", "name": "未知权限插件", "kind": "effect", "apiVersion": 1,
                                "permissions": ["dsp.read", "dsp.write", "root.evil"], "params": [{"id": "g", "min": 0, "max": 1, "default": 0.5}]}, _eff_py)
        _mkplug("tmpv8_permmiss", {"id": "tmpv8_permmiss", "name": "缺少权限插件", "kind": "effect", "apiVersion": 1,
                                   "permissions": ["params"], "params": [{"id": "g", "min": 0, "max": 1, "default": 0.5}]}, _eff_py)
        _mkplug("tmpv8_kind", {"id": "tmpv8_kind", "name": "未知类型插件", "kind": "visualizer", "apiVersion": 1}, _eff_py)
        _mkplug("tmpv8_nofn", {"id": "tmpv8_nofn", "name": "缺少分析函数", "kind": "analyzer", "apiVersion": 1, "permissions": ["dsp.read"]}, _eff_py)
        _mkplug("tmpv8_res", {"id": "_hidden", "name": "保留前缀", "kind": "effect", "params": [{"id": "g", "min": 0, "max": 1, "default": 0.5}]}, _eff_py)
        _mkplug("tmpv8_name", {"id": "tmpv8_name", "name": "示例：增益 Gain", "kind": "effect",
                               "params": [{"id": "g", "min": 0, "max": 1, "default": 0.5}]}, _eff_py)
        _mkplug("tmpv8_gen", {"id": "tmpv8_gen", "name": "临时生成器", "kind": "generator", "apiVersion": 1,
                              "params": [{"id": "freq", "min": 100, "max": 1000, "default": 440, "step": 1}]},
                "import numpy as np\n\ndef generate(params, sr, ctx):\n    n = int(0.5 * sr)\n    t = np.arange(n, dtype=np.float32) / sr\n    s = 0.3 * np.sin(2 * np.pi * float(params.get('freq', 440)) * t).astype(np.float32)\n    return np.stack([s, s], axis=1)\n")
        _mkplug("tmpv8_nomf", None, _eff_py)
        _mkplug("tmpv8_netguard", {"id": "tmpv8_netguard", "name": "未声明网络权限", "kind": "effect", "apiVersion": 1,
                                   "permissions": ["dsp.read", "dsp.write", "params"], "params": [{"id": "g", "min": 0, "max": 1, "default": 0.5}]},
                "import numpy as np\n\ndef process(audio, sr, params, ctx):\n    ctx['require']('net')\n    return audio\n")
        _mkplug("tmpv8_fsok", {"id": "tmpv8_fsok", "name": "读取项目文件", "kind": "effect", "apiVersion": 1,
                               "permissions": ["dsp.read", "dsp.write", "params", "fs.read"], "params": [{"id": "g", "min": 0, "max": 1, "default": 0.5}]},
                "import numpy as np\n\ndef process(audio, sr, params, ctx):\n    data = ctx['read_file']('plugins/README.md')\n    assert len(data) > 0\n    return (audio * 0.25).astype(np.float32)\n")

        sc = jpost("/api/plugins/selfcheck", {})
        sd = sc.get("diagnostics") or {}
        ssm = sd.get("summary") or {}
        sitems = {x["dir"]: x for x in sd.get("items", []) if not x.get("builtin")}
        sconf = sd.get("conflicts") or []
        ctypes = sorted(set(c["type"] for c in sconf))
        loaded_ids = [x["id"] for x in sc.get("plugins", [])]
        check("v0.8 插件自检与冲突检测（12 个临时插件 + 11 个原有）：共 23 个 → 正常 15 / 警告 2 / 失败 6 / 冲突 3（duplicate_id、reserved_id、duplicate_name），已加载 16 个",
              ssm.get("total") == 23 and ssm.get("ok") == 15 and ssm.get("warn") == 2 and ssm.get("error") == 6 and ssm.get("conflicts") == 3 and ssm.get("loaded") == 16
              and ctypes == ["duplicate_id", "duplicate_name", "reserved_id"] and loaded_ids.count("tmpv8_dup") == 1,
              json.dumps({"summary": ssm, "ctypes": ctypes, "loadedDup": loaded_ids.count("tmpv8_dup")}, ensure_ascii=False))
        check("v0.8 自检问题明细：重复 ID 后者未加载并标 duplicate_id；未知权限 / 缺少必需权限 / 非法 kind / 缺 analyze 函数 / 保留前缀均判失败且不加载",
              sitems.get("tmpv8_dup_a", {}).get("status") == "ok" and sitems.get("tmpv8_dup_b", {}).get("status") == "error" and "冲突" in " ".join(sitems.get("tmpv8_dup_b", {}).get("issues", []))
              and sitems.get("tmpv8_permx", {}).get("status") == "error" and "未知权限" in " ".join(sitems.get("tmpv8_permx", {}).get("issues", []))
              and sitems.get("tmpv8_permmiss", {}).get("status") == "error" and "缺少必需权限" in " ".join(sitems.get("tmpv8_permmiss", {}).get("issues", []))
              and sitems.get("tmpv8_kind", {}).get("status") == "error" and "不支持的插件类型" in " ".join(sitems.get("tmpv8_kind", {}).get("issues", []))
              and sitems.get("tmpv8_nofn", {}).get("status") == "error" and "analyze" in " ".join(sitems.get("tmpv8_nofn", {}).get("issues", []))
              and sitems.get("tmpv8_res", {}).get("status") == "error" and "保留前缀" in " ".join(sitems.get("tmpv8_res", {}).get("issues", []))
              and sitems.get("tmpv8_permx", {}).get("loaded") is False and "tmpv8_permx" not in loaded_ids,
              json.dumps({k: {"st": sitems.get(k, {}).get("status"), "is": " ".join(sitems.get(k, {}).get("issues", []))[:70]} for k in ("tmpv8_dup_b", "tmpv8_permx", "tmpv8_permmiss", "tmpv8_kind", "tmpv8_nofn", "tmpv8_res")}, ensure_ascii=False)[:300])
        check("v0.8 自检警告：缺 apiVersion 与重名给出警告但仍加载（tmpv8_name）；缺 manifest.json 记警告不加载（tmpv8_nomf）；默认权限按 kind 自动补齐（tmpv8_gen = dsp.write/params/log）",
              sitems.get("tmpv8_name", {}).get("status") == "warn" and sitems.get("tmpv8_name", {}).get("loaded") is True
              and any("apiVersion" in w for w in sitems.get("tmpv8_name", {}).get("warnings", [])) and any("重复" in w for w in sitems.get("tmpv8_name", {}).get("warnings", []))
              and sitems.get("tmpv8_nomf", {}).get("status") == "warn" and sitems.get("tmpv8_nomf", {}).get("loaded") is False and "manifest" in " ".join(sitems.get("tmpv8_nomf", {}).get("warnings", []))
              and sitems.get("tmpv8_gen", {}).get("status") == "ok" and sitems.get("tmpv8_gen", {}).get("permissions") == ["dsp.write", "log", "params"]
              and any(c["type"] == "duplicate_name" and "示例：增益 Gain" in c["message"] for c in sconf),
              json.dumps({"name": sitems.get("tmpv8_name", {}).get("warnings"), "nomf": sitems.get("tmpv8_nomf", {}).get("warnings"), "gen": sitems.get("tmpv8_gen", {}).get("permissions")}, ensure_ascii=False)[:260])

        t_tmpgen = jpost("/api/plugins/test", {"id": "tmpv8_gen"})
        t_net = jpost("/api/plugins/test", {"id": "tmpv8_netguard"})
        t_fs = jpost("/api/plugins/test", {"id": "tmpv8_fsok"})
        _bootlog = os.path.join(_root, "work", "plugin_boot.log")
        _bl = open(_bootlog, "r", encoding="utf-8").read() if os.path.exists(_bootlog) else ""
        check("v0.8 权限运行时守卫：未声明 net 的插件调用 ctx.require('net') 试运行失败并提示「未声明权限 net」；声明 fs.read 的插件可 ctx.read_file 读项目文件（输出 ×0.25）；临时生成器试运行通过；work/plugin_boot.log 记录自检与冲突",
              t_tmpgen.get("ok") and t_tmpgen.get("detail", {}).get("shape") == [22050, 2]
              and (t_net.get("ok") is False and "未声明权限" in str(t_net.get("error")) and "net" in str(t_net.get("error")))
              and t_fs.get("ok") and abs(t_fs.get("detail", {}).get("peak", 0) - 0.1) < 0.01
              and "插件自检完成" in _bl and "[FAIL]" in _bl and "[CONFLICT:duplicate_id]" in _bl and "[WARN]" in _bl,
              json.dumps({"gen": t_tmpgen.get("detail"), "net": t_net.get("error"), "fs": t_fs.get("detail"), "bootlog": len(_bl)}, ensure_ascii=False)[:280])
    finally:
        for d in _tmpdirs:
            shutil.rmtree(d, ignore_errors=True)
    # 清理后重新自检应恢复全部正常
    _clean = jpost("/api/plugins/selfcheck", {})
    _csm = (_clean.get("diagnostics") or {}).get("summary") or {}
    check("v0.8 清理临时插件后重新自检：恢复 11 个全部正常 / 0 警告 / 0 失败 / 0 冲突，errors 为空",
          _csm.get("total") == 11 and _csm.get("ok") == 11 and _csm.get("warn") == 0 and _csm.get("error") == 0 and _csm.get("conflicts") == 0 and not (_clean.get("errors") or []),
          json.dumps(_csm, ensure_ascii=False))


    # ================================================================== 14. v0.9 FFmpeg 音频工坊 / 硬件兼容性与推理设备
    _v9tmp = tempfile.mkdtemp(prefix="ps_v9_")
    _pref_file = os.path.join(ROOT, "work", "engine_config.json")
    _v9_orig_pref = None
    if os.path.exists(_pref_file):
        try:
            _v9_orig_pref = json.load(open(_pref_file, "r", encoding="utf-8")).get("device", "auto")
        except Exception:
            _v9_orig_pref = None

    def _post_err(path, obj):
        try:
            jpost(path, obj)
            return None, {}
        except urllib.error.HTTPError as ex:
            try:
                body = json.loads(ex.read().decode("utf-8"))
            except Exception:
                body = {}
            return ex.code, body

    try:
        h9 = jget("/api/health")
        e9 = h9.get("engine") or {}
        f9 = h9.get("features") or {}
        hw9 = h9.get("hardware") or {}
        check("v0.9 health：版本 0.13.0；features 含 ffmpegSuite/ffmpegFilters=30/ffmpegAnalysis=6/ffmpegFormats（覆盖全部可用音频编码器 ≥ 70）/ffmpegEncoders/hardwareProbe/devicePicker/deviceFallback/torchOptimizations",
              h9.get("version") == "0.13.0" and f9.get("ffmpegSuite") is True and f9.get("ffmpegFilters") == 30 and f9.get("ffmpegAnalysis") == 6
              and int(f9.get("ffmpegFormats") or 0) >= 70 and int(f9.get("ffmpegEncoders") or 0) >= 80
              and f9.get("hardwareProbe") is True and f9.get("devicePicker") is True and f9.get("deviceFallback") is True
              and f9.get("torchOptimizations") is True,
              json.dumps({k: f9.get(k) for k in ("ffmpegSuite", "ffmpegFilters", "ffmpegAnalysis", "ffmpegFormats", "ffmpegEncoders", "hardwareProbe", "devicePicker", "deviceFallback", "torchOptimizations")}, ensure_ascii=False))
        check("v0.9 health.engine 新字段：device / deviceId / deviceName / fallback / fallbackReason / preferenceIgnored / unusable",
              all(k in e9 for k in ("device", "deviceId", "deviceName", "fallback", "fallbackReason", "preferenceIgnored", "unusable"))
              and e9.get("device") in ("cuda", "cpu") and bool(e9.get("deviceId")) and bool(e9.get("deviceName")),
              json.dumps({k: e9.get(k) for k in ("device", "deviceId", "deviceName", "fallback", "preferenceIgnored")}, ensure_ascii=False))
        _hwdevs9 = hw9.get("devices") or []
        check("v0.9 health.hardware 摘要：设备清单（cuda/xpu/mps/npu/directml/cpu）、selected、unusable 带原因、optimizations",
              len(_hwdevs9) >= 6 and hw9.get("selected") and isinstance(hw9.get("unusable"), list)
              and all("reason" in d and "usable" in d for d in _hwdevs9)
              and all(u.get("id") and len(str(u.get("reason") or "")) > 8 for u in (hw9.get("unusable") or []))
              and isinstance(hw9.get("optimizations"), list) and hw9.get("torch"),
              json.dumps({"n": len(_hwdevs9), "sel": hw9.get("selected"), "unusable": [u.get("id") for u in (hw9.get("unusable") or [])]}, ensure_ascii=False))

        # ---- /api/hardware 全量探测
        hw = jget("/api/hardware")
        devs = hw.get("devices") or []
        by_id = {d["id"]: d for d in devs}
        check("v0.9 GET /api/hardware：ok、6 类设备（cuda/xpu/mps/npu/directml/cpu）、selected 为可用设备、torch/cuda/cudnn/cpu 信息齐全",
              hw.get("ok") is True and all(k in by_id for k in ("xpu", "mps", "npu", "directml", "cpu"))
              and any(d["kind"] in ("cuda", "rocm") for d in devs)
              and by_id[hw["selected"]]["usable"] is True and bool(hw.get("torch")) and hw.get("cpu", {}).get("threads", 0) > 0
              and isinstance(hw.get("optimizations"), list) and hw.get("torchDevice") in ("cuda", "cpu"),
              json.dumps({"ids": [d["id"] for d in devs], "sel": hw.get("selected"), "opt": hw.get("optimizations")}, ensure_ascii=False)[:260])
        check("v0.9 设备可用性：cpu 必可用；所有 usable=False 的设备都写明不能推理的具体原因（reason 长度 > 20）；unusable 列表与设备一致",
              by_id["cpu"]["usable"] is True
              and all(len(str(d.get("reason") or "")) > 20 for d in devs if not d.get("usable"))
              and set(hw.get("unusable") and [u["id"] for u in hw["unusable"]] or []) == set(d["id"] for d in devs if not d.get("usable"))
              and all(any(k in by_id[did]["reason"] for k in ("PyTorch", "macOS", "Windows", "DirectML", "torch-directml", "NPU", "XPU", "管线")) for did in ("xpu", "mps", "npu", "directml")),
              json.dumps({d["id"]: (d["usable"], (d.get("reason") or "")[:60]) for d in devs}, ensure_ascii=False)[:420])
        # Windows + 本机 PyTorch CUDA 版：xpu / mps / npu / directml 当前不可用于换声
        check("v0.9 非 CUDA 设备在本题环境不可用于换声：xpu / mps / npu / directml 均 usable=False（cuda 或 cpu 可用）",
              all(by_id[k]["usable"] is False for k in ("xpu", "mps", "npu", "directml")) and by_id.get("cuda:0", {}).get("usable") is True,
              json.dumps({k: by_id[k]["usable"] for k in ("xpu", "mps", "npu", "directml")}))
        hw2 = jpost("/api/hardware/refresh", {})
        check("v0.9 POST /api/hardware/refresh：重新探测成功并保持 selected 可用",
              hw2.get("ok") is True and len(hw2.get("devices") or []) >= 6 and bool(hw2.get("selected")), str(hw2.get("selected")))

        # ---- /api/ffmpeg/ops 目录
        cat = jget("/api/ffmpeg/ops")
        ops9 = cat.get("ops") or []
        an9 = cat.get("analysis") or []
        fmt9 = cat.get("formats") or []
        caps9 = cat.get("capabilities") or {}
        want_ops = ["loudnorm", "dynaudnorm", "speechnorm", "agate", "acompressor", "alimiter", "asoftclip", "aexciter", "deesser", "dialogue",
                    "ff_eq", "aecho", "chorus_ff", "flanger", "aphaser", "vibrato_ff", "apulsator", "stereowiden", "extrastereo", "haas",
                    "crossfeed", "crystalizer", "ff_pan", "ff_tempo", "rubberband", "ff_pitch", "ff_silenceremove", "adeclip", "afftdn", "anlmdn"]
        want_an = ["loudness", "volumedetect", "astats", "silencedetect", "spectrum", "waves"]
        want_fmt = ["wav16", "wav24", "wav32f", "aiff", "caf", "flac", "mp3", "ogg", "opus", "m4a", "alac", "wma", "ac3", "eac3"]
        check("v0.9 GET /api/ffmpeg/ops：3 个分类（响度/动态、音色/空间、时间/修复）、30 个滤镜（id 与顺序完整）、每项含 label/desc/params",
              cat.get("categories") == ["FFmpeg 响度 / 动态", "FFmpeg 音色 / 空间", "FFmpeg 时间 / 修复"]
              and [o["id"] for o in ops9] == want_ops
              and all(o.get("label") and o.get("desc") and isinstance(o.get("params"), list) and o.get("cat") in cat.get("categories") for o in ops9),
              str([o.get("id") for o in ops9])[:300])
        _fids = [f["id"] for f in fmt9]
        _fgrp = cat.get("formatGroups") or []
        _new_ids = ["mp2", "mp2fixed", "aac", "aac_mf", "vorbis_native", "opus_native", "wma1", "wavpack", "tta",
                    "wav32", "wav64f", "wav_u8", "wav_alaw", "wav_mulaw", "adpcm_ms", "adpcm_ima", "adpcm_yamaha",
                    "aiff24", "aiff32", "aiff32f", "aiff64f", "aiff_ima", "caf24", "w64", "au", "au_mulaw", "sox", "voc",
                    "raw_s16le", "raw_s24le", "raw_s32le", "raw_f32le", "raw_f64le", "raw_u8", "raw_s16be", "raw_f32be",
                    "amr_nb", "amr_wb", "gsm", "g722", "g723_1", "g726", "g726le", "speex", "sbc", "aptx", "aptx_hd", "dfpwm", "nellymoser",
                    "ac3_fixed", "dca", "truehd", "mlp", "s302m", "adpcm_adx", "adpcm_ima_apm", "adpcm_argo"]
        check("v0.9 /api/ffmpeg/ops：6 项分析（loudness/volumedetect/astats/silencedetect/spectrum/waves）含参数定义；全部可用音频编码器导出格式（7 大分组 ≥ 70 种，含 qualityLabels / group / encoder / note）覆盖原 14 种 + 新增 57 种；采样率选项 7 档",
              [a["id"] for a in an9] == want_an and all(a.get("label") and a.get("desc") and isinstance(a.get("params"), list) for a in an9)
              and len(fmt9) >= 70 and len(set(_fids)) == len(_fids) and all(x in _fids for x in want_fmt)
              and all(x in _fids for x in _new_ids)
              and len(_fgrp) == 7 and sum(int(g.get("count") or 0) for g in _fgrp) == len(fmt9)
              and all(f.get("label") and f.get("ext") and f.get("mime") and f.get("group") and f.get("encoder")
                      and set(f.get("qualityLabels", {}).keys()) == {"low", "standard", "high", "best"}
                      and "note" in f and "sr" in f and "ch" in f for f in fmt9)
              and len(set(f.get("encoder") for f in fmt9)) >= 40
              and cat.get("sampleRates") == [8000, 16000, 22050, 32000, 44100, 48000, 96000]
              and len(cat.get("skippedEncoders") or []) >= 5,
              json.dumps({"an": [a["id"] for a in an9], "nfmt": len(fmt9), "groups": [(g.get("label"), g.get("count")) for g in _fgrp],
                          "enc": len(set(f.get("encoder") for f in fmt9)), "missing": [x for x in want_fmt + _new_ids if x not in _fids]}, ensure_ascii=False)[:380])
        check("v0.9 capabilities：FFmpeg 9.x 可用，关键滤镜 35 个全部可用（missingKeys 为空），音频滤镜总数 >= 150",
              caps9.get("ok") is True and str(caps9.get("version", "")).startswith("9.") and (caps9.get("missingKeys") == [])
              and len(caps9.get("filterKeys") or []) == 35 and int(caps9.get("filters") or 0) >= 150,
              json.dumps({"ver": caps9.get("version"), "filters": caps9.get("filters"), "missing": caps9.get("missingKeys"), "keys": len(caps9.get("filterKeys") or [])}, ensure_ascii=False))

        # ---- 准备 2s 立体声测试素材
        wav2 = make_wav_n(os.path.join(_v9tmp, "ff_in.wav"), nch=2, dur=2.0)
        up2 = multipart("/api/audio/upload", {}, [("file", ("ff_in.wav", open(wav2, "rb").read(), "audio/wav"))])
        aid2 = up2["id"]
        check("v0.9 上传立体声测试素材：2.0 s / 2 声道", abs(up2.get("duration", 0) - 2.0) < 0.05 and up2.get("channels") == 2, json.dumps(up2, ensure_ascii=False)[:160])

        # 逐个测试 FFmpeg 滤镜（默认参数）；已停用的（FFmpeg 9.0.2 Windows 构建 anlmdn 随机崩溃）跳过并单独验证 400
        off_ops = [o for o in ops9 if o.get("disabled")]
        use_ops = [o for o in ops9 if not o.get("disabled")]
        bad_ops = []
        op_results = {}
        for o in use_ops:
            try:
                r = jpost("/api/audio/ffmpeg-process", {"audioId": aid2, "ops": [{"op": o["id"]}], "name": "t_" + o["id"]}, timeout=120)
                ff1 = (r.get("ffmpeg") or [{}])[0]
                ok = bool(r.get("id")) and r.get("duration", 0) > 0.01 and 1 <= int(r.get("channels") or 1) <= 2 and r.get("ops") == [o["id"]] and bool(ff1.get("filters"))
                if not ok:
                    bad_ops.append((o["id"], "bad result"))
                op_results[o["id"]] = r
            except Exception as ex:
                bad_ops.append((o["id"], f"{type(ex).__name__}: {str(ex)[:80]}"))
        check(f"v0.9 可用 FFmpeg 滤镜（{len(use_ops)} 个，30 项中 1 项因上游缺陷停用）默认参数处理成功（生成新素材、时长>0、1–2 声道、记录实际滤镜链）",
              len(bad_ops) == 0 and len(op_results) == len(use_ops) and len(use_ops) == 29,
              json.dumps({"bad": bad_ops, "use": len(use_ops), "off": [o["id"] for o in off_ops]}, ensure_ascii=False)[:300])
        _offd = off_ops[0] if off_ops else {}
        _oc, _ob = _post_err("/api/audio/ffmpeg-process", {"audioId": aid2, "ops": [{"op": "anlmdn"}]})
        _oerr = str((_ob or {}).get("error") or (_ob or {}).get("detail") or "")
        check("v0.9 停用滤镜（anlmdn）在目录中写明停用原因（FFmpeg 9.0.2 Windows 构建随机崩溃 + 替代方案），调用返回 400 并说明已停用",
              [o["id"] for o in off_ops] == ["anlmdn"] and len(str(_offd.get("reason") or "")) > 30
              and "崩溃" in str(_offd.get("reason")) and "afftdn" in str(_offd.get("reason"))
              and _oc == 400 and "已停用" in _oerr and "afftdn" in _oerr,
              json.dumps({"off": _offd.get("id"), "reason": str(_offd.get("reason"))[:80], "code": _oc, "err": _oerr[:120]}, ensure_ascii=False))
        # 关键滤镜行为验证
        _ln = op_results.get("loudnorm", {})
        _ln_st = ((_ln.get("ffmpeg") or [{}])[0]).get("stats") or {}
        _tp = op_results.get("ff_tempo", {})
        _pt = op_results.get("ff_pitch", {})
        _dl = op_results.get("dialogue", {})
        _eqr = jpost("/api/audio/ffmpeg-process", {"audioId": aid2, "ops": [{"op": "ff_eq", "gains": [6] * 18}], "name": "eq_boost"})
        _eqr_dur = jpost("/api/audio/ffmpeg-process", {"audioId": aid2, "ops": [{"op": "ff_tempo", "tempo": 1.5}], "name": "tempo15"})
        _ch_src = jpost("/api/audio/analyze", {"audioId": aid2})
        _eqr_a = jpost("/api/audio/analyze", {"audioId": _eqr.get("id")})
        check("v0.9 滤镜行为：loudnorm 两遍输出 integrated ≈ -16 LUFS / 线性模式；atempo 1.25 时长缩短；变调不变速时长不变；对白增强输出 2 声道；18 段均衡 6 dB 提升 RMS",
              _ln_st.get("output_i") is not None and abs(float(_ln_st.get("output_i")) + 16.0) <= 1.2
              and abs(_tp.get("duration", 0) - 2.0 / 1.25) < 0.12
              and abs(_pt.get("duration", 0) - 2.0) < 0.12
              and _dl.get("channels") == 2
              and _eqr_dur.get("duration", 9) < 1.8 and _eqr_a.get("rms_db", -99) > _ch_src.get("rms_db", -99) + 3.0,
              json.dumps({"ln": _ln_st, "tempo": _tp.get("duration"), "pitch": _pt.get("duration"), "dlCh": _dl.get("channels"), "eqRms": (_ch_src.get("rms_db"), _eqr_a.get("rms_db")), "t15": _eqr_dur.get("duration")}, ensure_ascii=False)[:380])
        # 错误路径
        c1, b1 = _post_err("/api/audio/ffmpeg-process", {"audioId": aid2, "ops": [{"op": "no_such_op"}]})
        c2, b2 = _post_err("/api/audio/ffmpeg-process", {"audioId": aid2, "ops": []})
        c3, b3 = _post_err("/api/audio/ffmpeg-process", {"audioId": "deadbeef0000", "ops": [{"op": "loudnorm"}]})
        _mono = op_results.get("ff_eq", {})
        check("v0.9 ffmpeg-process 错误处理：未知操作 400（列出未知 op）、空操作 400、素材不存在 400",
              c1 == 400 and "未知" in str(b1.get("error")) and c2 == 400 and c3 == 400,
              json.dumps({"c1": c1, "e1": b1.get("error"), "c2": c2, "c3": c3}, ensure_ascii=False)[:200])
        # 非立体声素材 + 需要多声道的 ff_pan → 400
        wav1 = make_wav(os.path.join(_v9tmp, "mono.wav"), freq=440, dur=1.0)
        up1 = multipart("/api/audio/upload", {}, [("file", ("mono.wav", open(wav1, "rb").read(), "audio/wav"))])
        c4, b4 = _post_err("/api/audio/ffmpeg-process", {"audioId": up1["id"], "ops": [{"op": "ff_pan"}]})
        _stereo_auto = jpost("/api/audio/ffmpeg-process", {"audioId": up1["id"], "ops": [{"op": "stereowiden"}], "name": "sw_mono"})
        check("v0.9 声道约束：单声道跑 ff_pan（需多声道）返回 400 并说明原因；单声道跑 stereowiden 自动升为立体声成功（2 声道）",
              c4 == 400 and "立体声" in str(b4.get("error")) and _stereo_auto.get("channels") == 2,
              json.dumps({"c4": c4, "e4": b4.get("error"), "ch": _stereo_auto.get("channels")}, ensure_ascii=False)[:200])

        # ---- FFmpeg 深度分析 6 项
        an_res = jpost("/api/audio/ffmpeg-analyze", {"audioId": aid2, "ops": [{"op": a["id"]} for a in an9]}, timeout=180)
        an_list = an_res.get("results") or []
        an_map = {x["op"]: x for x in an_list}
        check("v0.9 POST /api/audio/ffmpeg-analyze：6 项分析全部成功、无错误、每项含 label 与耗时 ms",
              an_res.get("ok") is True and [x["op"] for x in an_list] == want_an and all(not x.get("error") for x in an_list)
              and all(x.get("ms") is not None and x.get("label") for x in an_list),
              json.dumps([(x["op"], x.get("error")) for x in an_list], ensure_ascii=False)[:260])
        _ld = an_map.get("loudness", {}).get("data", {})
        _vd = an_map.get("volumedetect", {}).get("data", {})
        _as = an_map.get("astats", {}).get("data", {})
        _sd = an_map.get("silencedetect", {}).get("data", {})
        _sp = an_map.get("spectrum", {}).get("data", {})
        _wv = an_map.get("waves", {}).get("data", {})
        check("v0.9 响度/电平/统计/静音分析：ebur128(Integrated/TP/LRA/Threshold) · volumedetect(mean/max/samples>0) · astats(peak/rms/crest/DC/noise) · silencedetect(阈值/计数)",
              isinstance(_ld.get("integrated_lufs"), (int, float)) and isinstance(_ld.get("true_peak_db"), (int, float)) and "lra_lu" in _ld and "threshold_lufs" in _ld
              and isinstance(_vd.get("mean_db"), (int, float)) and isinstance(_vd.get("max_db"), (int, float)) and isinstance(_vd.get("samples"), int) and _vd["samples"] > 0
              and isinstance(_as.get("peak_db"), (int, float)) and isinstance(_as.get("rms_db"), (int, float)) and isinstance(_as.get("crest_factor_db"), (int, float))
              and isinstance(_as.get("dc_offset"), (int, float)) and _as.get("samples", 0) > 0 and "noise_floor_db" in _as
              and _sd.get("threshold_db") == -45.0 and _sd.get("min_dur") == 0.3 and isinstance(_sd.get("count"), int) and isinstance(_sd.get("silences"), list),
              json.dumps({"ld": _ld, "vd": _vd, "as": {k: _as.get(k) for k in ("peak_db", "rms_db", "crest_factor_db", "samples")}, "sd": _sd}, ensure_ascii=False)[:420])
        check("v0.9 频谱图 / 波形图 PNG：dataURL 前缀正确、宽高与参数一致、字节数 > 1 KB、内置 mime=image/png",
              str(_sp.get("image", "")).startswith("data:image/png;base64,") and _sp.get("width") == 1200 and _sp.get("height") == 420 and int(_sp.get("bytes") or 0) > 1000 and _sp.get("mime") == "image/png"
              and str(_wv.get("image", "")).startswith("data:image/png;base64,") and _wv.get("width") == 1200 and _wv.get("height") == 240 and int(_wv.get("bytes") or 0) > 500,
              json.dumps({"sp": (_sp.get("width"), _sp.get("height"), _sp.get("bytes")), "wv": (_wv.get("width"), _wv.get("height"), _wv.get("bytes"))}, ensure_ascii=False))
        _sp_small = jpost("/api/audio/ffmpeg-analyze", {"audioId": aid2, "ops": [{"op": "spectrum", "width": 800, "height": 300, "fscale": "lin"}, {"op": "silencedetect", "threshold_db": -20, "min_dur": 0.1}]}, timeout=120)
        _spm = {x["op"]: x.get("data", {}) for x in _sp_small.get("results", [])}
        check("v0.9 分析参数生效：spectrum(width=800,height=300,fscale=lin) 输出 800×300；silencedetect(threshold=-20dB,d=0.1) 生效",
              _spm.get("spectrum", {}).get("width") == 800 and _spm.get("spectrum", {}).get("height") == 300 and "fscale=lin" in str(_spm.get("spectrum", {}).get("filter"))
              and _spm.get("silencedetect", {}).get("threshold_db") == -20.0 and _spm.get("silencedetect", {}).get("min_dur") == 0.1,
              json.dumps({"sp": _spm.get("spectrum", {}).get("filter"), "sd": _spm.get("silencedetect", {})}, ensure_ascii=False)[:200])
        c5, b5 = _post_err("/api/audio/ffmpeg-analyze", {"audioId": aid2, "ops": [{"op": "nope"}]})
        check("v0.9 ffmpeg-analyze 错误处理：未知分析项返回 400", c5 == 400 and "未知" in str(b5.get("error")), f"{c5} {b5}")

        # ---- FFmpeg 全编码器转码导出（fmt9 全部格式）
        exp_bad = []
        exp_mime = {}
        exp_sigs = {}

        def _exp_sr(f):
            fsr = f.get("sr")
            if not fsr:
                return 44100
            if 44100 in fsr:
                return 44100
            return int(f.get("srAuto") or (48000 if 48000 in fsr else max(fsr)))

        def _exp_ch(f):
            fch = f.get("ch")
            if fch == [1]:
                return 1
            if fch == [2]:
                return 2
            return 2

        for f in fmt9:
            try:
                r = jpost("/api/audio/ffmpeg-export", {"audioId": aid2, "format": f["id"], "quality": "standard", "sr": 0, "channels": 0, "loudnorm": False}, timeout=120)
                blob, hdr = get_raw(r["url"])
                esr, ech = _exp_sr(f), _exp_ch(f)
                ok = r.get("ok") is True and r.get("format") == f["id"] and r.get("ext") == f["ext"] and r.get("mime") == f["mime"]
                ok = ok and r.get("encoder") == f["encoder"] and r.get("group") == f["group"]
                ok = ok and int(r.get("size") or 0) > 200 and len(blob) == r.get("size") and abs(float(r.get("duration") or 0) - 2.0) < 0.45
                ok = ok and int(r.get("sr") or 0) == esr and int(r.get("channels") or 0) == ech
                if not ok:
                    exp_bad.append((f["id"], json.dumps({k: r.get(k) for k in ("ok", "size", "sr", "channels", "duration", "ext", "mime", "encoder")}, ensure_ascii=False) + " exp=" + str((esr, ech))))
                else:
                    exp_mime[f["id"]] = hdr.get("content-type")
                    exp_sigs[f["id"]] = blob[:12]
            except Exception as ex:
                exp_bad.append((f["id"], f"{type(ex).__name__}: {str(ex)[:90]}"))
        check(f"v0.9 全部 {len(fmt9)} 种格式（全部可用音频编码器，7 大类）自动档转码导出成功：原有 14 种 + 新增 57 种（含多采样率 / 单声道 / 裸流 / 蓝牙 / 影院 / 游戏格式），采样率与声道符合各编码器约束（Opus 等按规范）、2.0 s、下载字节数与 size 一致",
              len(exp_bad) == 0 and len(exp_mime) == len(fmt9) and len(fmt9) >= 70,
              json.dumps(exp_bad, ensure_ascii=False)[:420])
        _mp3 = exp_sigs.get("mp3", b"")
        _sig_ok = (exp_sigs.get("wavpack", b"")[:4] == b"wvpk" and exp_sigs.get("amr_nb", b"")[:5] == b"#!AMR"
                   and exp_sigs.get("flac", b"")[:4] == b"fLaC" and exp_sigs.get("tta", b"")[:4] == b"TTA1"
                   and (exp_sigs.get("aac", b"")[:1] == b"\xff") and exp_sigs.get("ogg", b"")[:4] == b"OggS"
                   and (_mp3[:3] == b"ID3" or _mp3[:2] in (b"\xff\xfb", b"\xff\xf3", b"\xff\xf2")))
        check("v0.9 编码器扩展 新增格式文件头校验：WavPack=wvpk、AMR=#!AMR、FLAC=fLaC、TTA=TTA1、AAC=ADTS 同步字、OGG=OggS、MP3=ID3/帧同步",
              _sig_ok,
              json.dumps({k: exp_sigs.get(k, b"").hex() for k in ("wavpack", "amr_nb", "flac", "tta", "aac", "ogg", "mp3")}, ensure_ascii=False))
        # 编码器约束 / 特异性错误
        _c_sr, _b_sr = _post_err("/api/audio/ffmpeg-export", {"audioId": aid2, "format": "amr_nb", "sr": 44100})
        _c_ch, _b_ch = _post_err("/api/audio/ffmpeg-export", {"audioId": aid2, "format": "aptx", "channels": 1})
        _c_m3, _b_m3 = _post_err("/api/audio/ffmpeg-export", {"audioId": aid2, "format": "mp3", "sr": 96000})
        _c_op, _b_op = _post_err("/api/audio/ffmpeg-export", {"audioId": aid2, "format": "opus", "sr": 44100})
        check("v0.9 编码器扩展 编码器采样率 / 声道约束：AMR-NB 选 44100 → 400 提示仅支持 8000；aptx 选单声道 → 400 提示仅支持 2 声道；MP3 选 96000 → 400；Opus 选 44100 → 400（均说明支持范围）",
              _c_sr == 400 and "采样率" in str(_b_sr.get("error")) and "8000" in str(_b_sr.get("error"))
              and _c_ch == 400 and "声道" in str(_b_ch.get("error")) and "2 声道" in str(_b_ch.get("error"))
              and _c_m3 == 400 and "采样率" in str(_b_m3.get("error")) and "96000" in str(_b_m3.get("error"))
              and _c_op == 400 and "采样率" in str(_b_op.get("error")),
              json.dumps({"amr": _b_sr.get("error"), "aptx": _b_ch.get("error"), "mp3": _b_m3.get("error"), "opus": _b_op.get("error")}, ensure_ascii=False)[:320])
        _r_raw = jpost("/api/audio/ffmpeg-export", {"audioId": aid2, "format": "raw_s16le", "quality": "standard", "sr": 0, "channels": 0, "loudnorm": False}, timeout=120)
        _r_g726 = jpost("/api/audio/ffmpeg-export", {"audioId": aid2, "format": "g726", "quality": "standard", "sr": 0, "channels": 0, "loudnorm": False}, timeout=120)
        _r_amr = jpost("/api/audio/ffmpeg-export", {"audioId": aid2, "format": "amr_nb", "quality": "high", "sr": 0, "channels": 0, "loudnorm": False}, timeout=120)
        _r_dts = jpost("/api/audio/ffmpeg-export", {"audioId": aid2, "format": "dca", "quality": "standard", "sr": 48000, "channels": 2, "loudnorm": False}, timeout=120)
        _r_aac = jpost("/api/audio/ffmpeg-export", {"audioId": aid2, "format": "aac", "quality": "standard", "sr": 0, "channels": 0, "loudnorm": False}, timeout=120)
        check("v0.9 编码器扩展 约束自动处理与显式参数：裸流 S16LE 自动保持 44100/2ch 且时长 2.0 s；G.726 自动 8000/单声道 且时长按字节/码率估算≈2.0 s；AMR-NB high 档=10.2 kbps 且 8000/单声道；DTS 指定 48000 Hz / 2ch 成功；AAC ADTS 成功",
              _r_raw.get("sr") == 44100 and _r_raw.get("channels") == 2 and abs(float(_r_raw.get("duration") or 0) - 2.0) < 0.1 and str(_r_raw.get("codec", "")).startswith("pcm_s16le")
              and _r_g726.get("sr") == 8000 and _r_g726.get("channels") == 1 and abs(float(_r_g726.get("duration") or 0) - 2.0) < 0.12 and "g726" in str(_r_g726.get("codec", ""))
              and _r_amr.get("sr") == 8000 and _r_amr.get("channels") == 1 and abs(float(_r_amr.get("duration") or 0) - 2.0) < 0.3
              and _r_dts.get("sr") == 48000 and _r_dts.get("channels") == 2 and _r_aac.get("sr") == 44100,
              json.dumps({"raw": {k: _r_raw.get(k) for k in ("sr", "channels", "duration", "codec", "size")}, "g726": {k: _r_g726.get(k) for k in ("sr", "channels", "duration", "codec", "size")}, "amr": {k: _r_amr.get(k) for k in ("sr", "channels", "duration", "codec", "size")}, "dts": {k: _r_dts.get(k) for k in ("sr", "channels", "duration", "codec", "size")}}, ensure_ascii=False)[:420])
        r_mp3 = jpost("/api/audio/ffmpeg-export", {"audioId": aid2, "format": "mp3", "quality": "best", "sr": 0, "channels": 1, "loudnorm": True}, timeout=120)
        r_sr = jpost("/api/audio/ffmpeg-export", {"audioId": aid2, "format": "flac", "quality": "best", "sr": 48000, "channels": 2, "loudnorm": False}, timeout=120)
        r_wav = jpost("/api/audio/ffmpeg-export", {"audioId": aid2, "format": "wav24", "quality": "standard", "sr": 22050, "channels": 1, "loudnorm": False}, timeout=120)
        check("v0.9 导出参数生效：mp3(best, 单声道, loudnorm) 保持源采样率 44100 并变为 1 声道；flac(48000) sr=48000；wav24(22050, 单声道) sr=22050 / 1 声道 / label/loudnorm 字段记录正确",
              r_mp3.get("ok") and r_mp3.get("sr") == 44100 and r_mp3.get("channels") == 1 and r_mp3.get("loudnorm") is True and r_mp3.get("quality") == "best"
              and r_sr.get("ok") and r_sr.get("sr") == 48000 and r_sr.get("format") == "flac" and r_wav.get("sr") == 22050 and r_wav.get("channels") == 1
              and str(r_wav.get("codec", "")).startswith("pcm_s24le"),
              json.dumps({"mp3": {k: r_mp3.get(k) for k in ("sr", "channels", "loudnorm", "quality", "size")}, "flac": {k: r_sr.get(k) for k in ("sr", "channels", "size")}, "wav": {k: r_wav.get(k) for k in ("sr", "channels", "codec", "size")}}, ensure_ascii=False)[:320])
        c6, b6 = _post_err("/api/audio/ffmpeg-export", {"audioId": aid2, "format": "xyz"})
        c7, b7 = _post_err("/api/audio/ffmpeg-export", {"audioId": aid2, "format": "mp3", "sr": 12345})
        c8, b8 = _post_err("/api/audio/ffmpeg-export", {"audioId": aid2, "format": "mp3", "channels": 5})
        check("v0.9 导出错误处理：未知格式 400；不支持的采样率 400；声道数仅允许 0/1/2 → 400",
              c6 == 400 and "未知导出格式" in str(b6.get("error")) and c7 == 400 and "采样率" in str(b7.get("error")) and c8 == 400 and "声道" in str(b8.get("error")),
              json.dumps({"fmt": (c6, b6.get("error")), "sr": (c7, b7.get("error")), "ch": (c8, b8.get("error"))}, ensure_ascii=False)[:220])
        # 下载文件名校验（目录穿越应被拒绝）
        bad_code = None
        try:
            with OP.open(BASE + "/api/audio/ffmpeg-export/" + urllib.parse.quote("../engine_config.json", safe=""), timeout=10) as rr:
                bad_code = rr.status
        except urllib.error.HTTPError as ex:
            bad_code = ex.code
        except Exception:
            bad_code = -1
        try:
            with OP.open(BASE + "/api/audio/ffmpeg-export/ff_not_exists.mp3", timeout=10) as rr:
                nf_code = rr.status
        except urllib.error.HTTPError as ex:
            nf_code = ex.code
        check("v0.9 导出文件下载安全：非法文件名 / 目录穿越被拒绝（400/404），不存在的文件返回 404",
              bad_code in (400, 404) and nf_code == 404, f"bad={bad_code} nf={nf_code}")

        # ---- 推理设备切换（engine/device）
        _first_unusable = next((u for u in (hw.get("unusable") or []) if u.get("id")), None)
        if _first_unusable:
            c9, b9 = _post_err("/api/engine/device", {"device": _first_unusable["id"]})
        else:
            c9, b9 = _post_err("/api/engine/device", {"device": "no_such_device"})
        check("v0.9 POST /api/engine/device 不可用设备被拒绝：返回 400，错误信息含「不能用于换声推理」并给出具体原因",
              c9 == 400 and "不能用于换声推理" in str(b9.get("error")) and len(str(b9.get("error"))) > 30,
              f"{c9} {str(b9.get('error'))[:120]}")
        if _first_unusable:
            check("v0.9 不可用设备（如 NPU / XPU / MPS / DirectML）的 400 原因与 /api/hardware 中 reason 一致",
                  str(_first_unusable.get("reason", ""))[:30] in str(b9.get("error", "")) and len(str(_first_unusable.get("reason", ""))) > 20,
                  json.dumps({"id": _first_unusable.get("id"), "err": str(b9.get("error"))[:160]}, ensure_ascii=False))
        c10, b10 = _post_err("/api/engine/device", {"device": "definitely_not_a_device"})
        check("v0.9 POST /api/engine/device 未知设备返回 400（未知的推理设备）", c10 == 400 and "未知" in str(b10.get("error")), f"{c10} {b10}")

        orig_dev = hw.get("selected")
        sw_cpu = jpost("/api/engine/device", {"device": "cpu", "warm": False})
        h_cpu = jget("/api/health")
        e_cpu = h_cpu.get("engine") or {}
        pref_json = json.load(open(_pref_file, "r", encoding="utf-8")) if os.path.exists(_pref_file) else {}
        check("v0.9 切换推理设备到 CPU：engine.device/deviceId=cpu、hardware.selected=cpu、health.engine.deviceId=cpu、偏好写入 work/engine_config.json",
              sw_cpu.get("ok") is True and sw_cpu["engine"].get("device") == "cpu" and sw_cpu["engine"].get("deviceId") == "cpu"
              and sw_cpu["engine"].get("device") == "cpu" and sw_cpu.get("hardware", {}).get("selected") == "cpu"
              and e_cpu.get("deviceId") == "cpu" and e_cpu.get("device") == "cpu" and pref_json.get("device") == "cpu"
              and sw_cpu["engine"].get("deviceName"),
              json.dumps({"eng": {k: sw_cpu.get("engine", {}).get(k) for k in ("device", "deviceId", "deviceName")}, "pref": pref_json.get("device")}, ensure_ascii=False)[:220])
        sw_explicit = jpost("/api/engine/device", {"device": "cpu", "warm": False})
        check("v0.9 显式指定设备 cpu 时 preference 保留为 cpu（不回退 auto）",
              sw_explicit.get("ok") is True and sw_explicit.get("hardware", {}).get("preference") == "cpu" and sw_explicit.get("hardware", {}).get("selected") == "cpu",
              str(sw_explicit.get("hardware", {}).get("preference")))
        sw_auto = jpost("/api/engine/device", {"device": "auto", "warm": False})
        h_auto = jget("/api/health")
        pref_json2 = json.load(open(_pref_file, "r", encoding="utf-8")) if os.path.exists(_pref_file) else {}
        check("v0.9 切回 auto：按优先级自动选择原设备（%s）、preference=auto、optimizations 列表非空（cuda 设备应用 cuDNN benchmark / TF32）" % orig_dev,
              sw_auto.get("ok") is True and sw_auto.get("hardware", {}).get("selected") == orig_dev and sw_auto.get("hardware", {}).get("preference") == "auto"
              and (h_auto.get("engine") or {}).get("deviceId") == orig_dev and pref_json2.get("device") == "auto"
              and len(sw_auto.get("hardware", {}).get("optimizations") or []) >= 1
              and (not str(orig_dev).startswith("cuda") or "cuDNN benchmark" in (sw_auto.get("hardware", {}).get("optimizations") or [])),
              json.dumps({"sel": sw_auto.get("hardware", {}).get("selected"), "pref": sw_auto.get("hardware", {}).get("preference"), "opt": sw_auto.get("hardware", {}).get("optimizations")}, ensure_ascii=False)[:220])
        # 测试显式选回 GPU 也可用（若存在）
        if orig_dev and orig_dev != "cpu" and by_id.get(orig_dev, {}).get("usable"):
            sw_gpu = jpost("/api/engine/device", {"device": orig_dev, "warm": False})
            sw_auto2 = jpost("/api/engine/device", {"device": "auto", "warm": False})
            check("v0.9 显式切换到 %s 再切回 auto 均成功，preferenceIgnored 为空、fallback=False" % orig_dev,
                  sw_gpu.get("ok") is True and sw_gpu["engine"].get("deviceId") == orig_dev and sw_gpu.get("engine", {}).get("fallback") is False
                  and sw_auto2.get("hardware", {}).get("selected") == orig_dev and not sw_auto2.get("engine", {}).get("preferenceIgnored"),
                  json.dumps({"gpu": sw_gpu["engine"].get("deviceId"), "auto": sw_auto2["hardware"].get("selected")}, ensure_ascii=False))
        # 非法设备不允许写入偏好：手工把偏好写成不可用设备，应回退并给出 preferenceIgnored
        if _first_unusable:
            try:
                with open(_pref_file, "w", encoding="utf-8") as pf:
                    json.dump({"device": _first_unusable["id"], "updated": time.time()}, pf)
                jpost("/api/hardware/refresh", {})
                hw_fb = jpost("/api/engine/device", {"device": "auto"}) if False else None
                hw_d = jget("/api/hardware")
                h_fb = jget("/api/health")
                check("v0.9 偏好指向不可用设备（%s）时自动回退到可用设备，preferenceIgnored 说明原因，engine 仍可用" % _first_unusable["id"],
                      hw_d.get("selected") != _first_unusable["id"] and by_id.get(hw_d.get("selected"), {}).get("usable", True) is not False
                      and bool(hw_d.get("preferenceIgnored")) and _first_unusable["id"] in str(hw_d.get("preferenceIgnored"))
                      and (h_fb.get("engine") or {}).get("deviceId") == hw_d.get("selected"),
                      json.dumps({"sel": hw_d.get("selected"), "ign": str(hw_d.get("preferenceIgnored"))[:120]}, ensure_ascii=False))
            finally:
                jpost("/api/engine/device", {"device": "auto", "warm": False})
    finally:
        try:
            if _v9_orig_pref is not None:
                with open(_pref_file, "w", encoding="utf-8") as pf:
                    json.dump({"device": _v9_orig_pref, "updated": time.time()}, pf)
        except Exception:
            pass
        try:
            # 恢复设备后重新预热模型，让后续测试 / 使用时的 health.engine.loaded 保持 True
            jpost("/api/engine/device", {"device": "auto", "warm": True}, timeout=120)
        except Exception:
            pass
        try:
            jpost("/api/engine/device", {"device": _v9_orig_pref or "auto", "warm": True}, timeout=120)
        except Exception:
            pass
        try:
            shutil.rmtree(_v9tmp, ignore_errors=True)
        except Exception:
            pass

    # ================================================================== 15. v0.10 AI 合成人声 → 音频素材 / 素材插件效果器链
    _v10tmp = tempfile.mkdtemp(prefix="ps_v10_")
    try:
        _pls10 = {p["id"]: p for p in (jget("/api/plugins").get("plugins") or [])}
        _nm10 = lambda pid: (_pls10.get(pid) or {}).get("name") or pid
        _fx_track = [{"plugin": "compressor", "enabled": True, "params": {"threshold_db": -18, "ratio": 2.5}},
                     {"plugin": "reverb", "enabled": True, "params": {"mix": 0.2, "decay": 1.0}},
                     {"plugin": "delay", "enabled": False, "params": {"mix": 0.2}}]
        _mk_track = lambda tid, be: {"id": tid, "kind": "vocal", "name": "AI人声", "modelId": "morevits-44k", "backEngine": be,
                                     "ttsVoice": "zh-CN-XiaoyiNeural", "vibrato": 0.3, "volume": 0, "pan": 0, "transpose": 0,
                                     "breath": {"auto": True, "strength": 0.8, "length": 0.3}, "notes": DEMO_NOTES,
                                     "effects": _fx_track}

        # (1) 只导唱（干声，不套效果链）
        r10 = jpost("/api/audio/synth-vocal", {"track": _mk_track("v10g", "guide"), "bpm": 84, "transpose": 0, "name": "AI导唱干声", "applyFx": False})
        j10 = wait_job(r10.get("job_id"), 300)
        _ok10 = j10.get("status") == "done"
        _d10 = j10.get("result") or {}
        _s10 = _d10.get("source") or {}
        check("v0.10 POST /api/audio/synth-vocal（导唱 + applyFx=False）：返回 job_id / notes / applyFx=False / effects=[]，后台任务完成并写入素材（ops=[导唱]、source.effects=[]、applyFx=False）",
              bool(r10.get("job_id")) and r10.get("notes") == len(DEMO_NOTES) and r10.get("applyFx") is False and r10.get("effects") == []
              and _ok10 and bool(_d10.get("id")) and _d10.get("ops") == ["导唱"]
              and _s10.get("kind") == "ai-vocal" and _s10.get("mode") == "guide" and _s10.get("applyFx") is False and _s10.get("effects") == []
              and _d10.get("duration", 0) > 1.5,
              json.dumps({"r": r10, "st": j10.get("status"), "err": j10.get("error"), "res": {k: _d10.get(k) for k in ("id", "name", "ops", "duration", "source")}}, ensure_ascii=False)[:420])
        _dry_id = _d10.get("id") or ""
        _dry_raw = b""
        if _ok10 and _dry_id:
            _dry_raw, _ = get_raw(_d10.get("url") or "/api/audio/x/wav", 60)
        check("v0.10 AI 导唱素材是真实 WAV（RIFF）、带 source.layers / sr=44100 / peaks 波形数据",
              _dry_raw[:4] == b"RIFF" and len(_dry_raw) > 50000 and _d10.get("sr") == 44100 and len(_d10.get("peaks") or []) > 50 and bool(_s10.get("layers")),
              json.dumps({"bytes": len(_dry_raw), "layers": _s10.get("layers"), "sr": _d10.get("sr")}, ensure_ascii=False))

        # (2) 导唱 + 默认（applyFx 省略 = True）：轨道效果链直接作用于 AI 合成人声，旁通的 delay 被跳过
        r10b = jpost("/api/audio/synth-vocal", {"track": _mk_track("v10g2", "guide"), "bpm": 84, "transpose": 2, "name": "AI导唱带效果"})
        j10b = wait_job(r10b.get("job_id"), 300)
        _ok10b = j10b.get("status") == "done"
        _d10b = j10b.get("result") or {}
        _s10b = _d10b.get("source") or {}
        _want_fx = [_nm10("compressor"), _nm10("reverb")]
        check("v0.10 AI 合成人声默认直接应用轨道效果链（applyFx 省略→True）：响应 effects=[压缩器, 混响]（跳过旁通 delay），素材 ops=[导唱, 效果链：压缩器 Compressor → 混响 Reverb]、source.applyFx=True",
              r10b.get("applyFx") is True and r10b.get("effects") == _want_fx
              and _ok10b and _s10b.get("kind") == "ai-vocal" and _s10b.get("applyFx") is True and _s10b.get("effects") == _want_fx
              and (_d10b.get("ops") or []) == ["导唱", "效果链：" + " → ".join(_want_fx)] and _d10b.get("duration", 0) > 1.5,
              json.dumps({"r": r10b, "st": j10b.get("status"), "err": j10b.get("error"), "ops": _d10b.get("ops"), "src": _s10b}, ensure_ascii=False)[:420])
        _wet_raw = b""
        if _ok10b and _d10b.get("id"):
            _wet_raw, _ = get_raw(_d10b.get("url") or "/api/audio/x/wav", 60)
        check("v0.10 带效果链的 AI 人声素材与干声素材内容不同（效果器确实作用于合成人声）且同为 RIFF WAV",
              _ok10b and bool(_d10b.get("id")) and _wet_raw[:4] == b"RIFF" and len(_wet_raw) > 50000 and _wet_raw != _dry_raw,
              json.dumps({"wet": len(_wet_raw), "dry": len(_dry_raw), "same": _wet_raw == _dry_raw}, ensure_ascii=False))

        # (3) 换声（svc）+ 默认效果链
        r10c = jpost("/api/audio/synth-vocal", {"track": _mk_track("v10s", "svc"), "bpm": 84, "transpose": 0, "name": "AI换声带效果"})
        j10c = wait_job(r10c.get("job_id"), 300)
        _ok10c = j10c.get("status") == "done"
        _d10c = j10c.get("result") or {}
        _s10c = _d10c.get("source") or {}
        check("v0.10 AI 合成人声（换声 svc，内置模型 morevits-44k）+ 轨道效果链：ops[0]=换声、source.mode=svc / modelId=morevits-44k / applyFx=True / effects 含压缩器与混响",
              _ok10c and (_d10c.get("ops") or [None])[0] == "换声" and _s10c.get("mode") == "svc" and _s10c.get("modelId") == "morevits-44k"
              and _s10c.get("applyFx") is True and (_s10c.get("effects") or []) == _want_fx and len(_d10c.get("ops") or []) == 2
              and _d10c.get("duration", 0) > 1.5,
              json.dumps({"st": j10c.get("status"), "err": j10c.get("error"), "ops": _d10c.get("ops"), "src": _s10c}, ensure_ascii=False)[:420])

        # (4) synth-vocal 错误路径
        _c10e = {}
        for _k, _payload in (
            ("no_notes", {"track": dict(_mk_track("v10e1", "guide"), notes=[])}),
            ("audio_kind", {"track": dict(_mk_track("v10e2", "guide"), kind="audio")}),
            ("no_track", {}),
        ):
            _cd, _bd = _post_err("/api/audio/synth-vocal", _payload)
            _c10e[_k] = (_cd, _bd.get("error"))
        check("v0.10 POST /api/audio/synth-vocal 错误路径：空音符 400（提示先写音符）、非人声轨 400（只能对人声轨）、缺少 track 400",
              _c10e["no_notes"][0] == 400 and "音符" in str(_c10e["no_notes"][1])
              and _c10e["audio_kind"][0] == 400 and "人声轨" in str(_c10e["audio_kind"][1])
              and _c10e["no_track"][0] == 400 and "track" in str(_c10e["no_track"][1]),
              json.dumps(_c10e, ensure_ascii=False)[:320])

        # (5) 素材插件效果器链：立体声音调素材
        _st10 = jpost("/api/audio/generate", {"type": "tone", "freq": 440, "duration": 1.5, "wave": "sine", "amp": 0.6, "channels": 2})
        _st_raw, _ = get_raw(_st10["url"], 60)
        _chain10 = [{"plugin": "reverb", "params": {"mix": 0.25}}, {"plugin": "delay", "params": {"mix": 0.2}}, {"plugin": "noisegate", "enabled": False}]
        _fx10 = jpost("/api/audio/effect-chain", {"audioId": _st10["id"], "chain": _chain10, "name": "素材效果链测试"}, timeout=120)
        _fx10_names = [_nm10("reverb"), _nm10("delay")]
        check("v0.10 POST /api/audio/effect-chain（立体声素材 + 混响 / 延迟 / 旁通噪声门）：生成新素材（id 不同、时长不变 ≈1.50 s、2 声道）、ops 与 effects=[混响, 延迟]（跳过旁通）、srcId / chainLen=3、peaks 齐全",
              bool(_fx10.get("id")) and _fx10["id"] != _st10["id"] and abs(float(_fx10.get("duration") or 0) - 1.5) < 0.08
              and _fx10.get("channels") == 2 and _fx10.get("ops") == _fx10_names and _fx10.get("effects") == _fx10_names
              and _fx10.get("srcId") == _st10["id"] and _fx10.get("chainLen") == 3 and len(_fx10.get("peaks") or []) > 50 and _fx10.get("sr") == 44100,
              json.dumps({k: _fx10.get(k) for k in ("id", "name", "duration", "channels", "ops", "effects", "srcId", "chainLen")}, ensure_ascii=False)[:320])
        _fx10_raw = b""
        if _fx10.get("id"):
            _fx10_raw, _ = get_raw(_fx10["url"], 60)
        check("v0.10 效果链输出为真实 WAV（RIFF）且与源素材内容不同（效果器已处理）",
              _fx10_raw[:4] == b"RIFF" and len(_fx10_raw) > 50000 and _fx10_raw != _st_raw,
              json.dumps({"fx": len(_fx10_raw), "src": len(_st_raw), "same": _fx10_raw == _st_raw}, ensure_ascii=False))

        # (6) AI 合成人声素材（上一步导唱干声）直接套效果器链
        _fx10b = {}
        if _dry_id:
            _fx10b = jpost("/api/audio/effect-chain", {"audioId": _dry_id, "chain": [{"plugin": "compressor", "params": {"threshold_db": -20}}, {"plugin": "reverb", "params": {"mix": 0.3}}], "name": "AI导唱干声_后期"}, timeout=120)
        check("v0.10 AI 合成人声存入音频素材后可直接套插件效果器链：对导唱干声素材应用 [压缩器, 混响] 生成新素材（srcId=AI 人声 id、ops/effects 记录效果器、时长不变）",
              bool(_fx10b.get("id")) and _fx10b["id"] != _dry_id and _fx10b.get("srcId") == _dry_id
              and _fx10b.get("ops") == [_nm10("compressor"), _nm10("reverb")] and _fx10b.get("effects") == [_nm10("compressor"), _nm10("reverb")]
              and abs(float(_fx10b.get("duration") or 0) - float(_d10.get("duration") or 0)) < 0.08 and _fx10b.get("channels") in (1, 2),
              json.dumps({k: _fx10b.get(k) for k in ("id", "name", "duration", "channels", "ops", "srcId")}, ensure_ascii=False)[:300])
        _fx10b_raw = b""
        if _fx10b.get("id"):
            _fx10b_raw, _ = get_raw(_fx10b["url"], 60)
        check("v0.10 AI 人声 + 效果器链输出的素材为真实 WAV（RIFF）且与干声不同",
              _fx10b_raw[:4] == b"RIFF" and len(_fx10b_raw) > 50000 and _fx10b_raw != _dry_raw,
              json.dumps({"out": len(_fx10b_raw), "dry": len(_dry_raw)}, ensure_ascii=False))

        # (7) effect-chain 错误路径
        _c10 = {}
        _c10["empty"] = _post_err("/api/audio/effect-chain", {"audioId": _st10["id"], "chain": []})
        _c10["missing"] = _post_err("/api/audio/effect-chain", {"audioId": "abcdef123456", "chain": [{"plugin": "reverb"}]})
        _c10["bad_id"] = _post_err("/api/audio/effect-chain", {"audioId": "../x", "chain": [{"plugin": "reverb"}]})
        _c10["non_effect"] = _post_err("/api/audio/effect-chain", {"audioId": _st10["id"], "chain": [{"plugin": "example_sub"}]})
        _c10["disabled"] = _post_err("/api/audio/effect-chain", {"audioId": _st10["id"], "chain": [{"plugin": "reverb", "enabled": False}]})
        _c10["unknown"] = _post_err("/api/audio/effect-chain", {"audioId": _st10["id"], "chain": [{"plugin": "no_such_fx"}]})
        _4ch = multipart("/api/audio/upload", files=[("file", ("四声道.wav", open(make_wav_n(os.path.join(_v10tmp, "four.wav"), 4, 1.0), "rb").read(), "audio/wav"))])
        _fx10_4 = jpost("/api/audio/effect-chain", {"audioId": _4ch["id"], "chain": [{"plugin": "reverb", "params": {"mix": 0.25}}], "name": "四声道后期"}, timeout=120)
        _c10["no_chain"] = _post_err("/api/audio/effect-chain", {"audioId": _st10["id"]})
        check("v0.10/v0.11 POST /api/audio/effect-chain 错误路径：空链 400（效果链为空）、素材不存在 404、非法素材 ID 400、非效果器插件（生成器）400、全旁通 400、未知插件 400、缺 chain 400",
              _c10["empty"][0] == 400 and "效果链为空" in str(_c10["empty"][1])
              and _c10["missing"][0] == 404 and "不存在" in str(_c10["missing"][1])
              and _c10["bad_id"][0] == 400 and "非法" in str(_c10["bad_id"][1])
              and _c10["non_effect"][0] == 400 and "没有可用的效果器" in str(_c10["non_effect"][1])
              and _c10["disabled"][0] == 400 and "没有可用的效果器" in str(_c10["disabled"][1])
              and _c10["unknown"][0] == 400 and "没有可用的效果器" in str(_c10["unknown"][1])
              and _c10["no_chain"][0] == 400,
              json.dumps({k: (v[0], str(v[1])[:70]) for k, v in _c10.items()}, ensure_ascii=False)[:460])
        _fx10_4_raw = b""
        if _fx10_4.get("id"):
            _fx10_4_raw, _ = get_raw(_fx10_4["url"], 60)
        check("v0.11 POST /api/audio/effect-chain（4 声道素材 + 混响，不再拒绝）：生成新素材保留 4 声道、时长 ≈1.0 s、ops/effects=[混响]、srcId/chainLen=1、真实 WAV 且与源不同",
              bool(_fx10_4.get("id")) and _fx10_4["id"] != _4ch["id"] and _fx10_4.get("channels") == 4
              and abs(float(_fx10_4.get("duration") or 0) - 1.0) < 0.08
              and _fx10_4.get("ops") == [_nm10("reverb")] and _fx10_4.get("effects") == [_nm10("reverb")]
              and _fx10_4.get("srcId") == _4ch["id"] and _fx10_4.get("chainLen") == 1
              and _fx10_4_raw[:4] == b"RIFF" and len(_fx10_4_raw) > 50000,
              json.dumps({k: _fx10_4.get(k) for k in ("id", "duration", "channels", "ops", "effects", "srcId", "chainLen")}, ensure_ascii=False)[:320])
    finally:
        try:
            shutil.rmtree(_v10tmp, ignore_errors=True)
        except Exception:
            pass

    # ================================================================== 16. v0.11 音频剪辑 / 多声道效果链 / 音频轨片段渲染
    _v11tmp = tempfile.mkdtemp(prefix="ps_v11_")
    try:
        h11 = jget("/api/health")
        f11 = h11.get("features") or {}
        check("v0.11 health：版本 0.13.0；features 含 audioClipEdit / multichannelFx（1–8 声道素材直接套效果链、音频轨片段支持 start/trimStart/trimEnd）",
              h11.get("version") == "0.13.0" and f11.get("audioClipEdit") is True and f11.get("multichannelFx") is True,
              json.dumps({k: f11.get(k) for k in ("audioClipEdit", "multichannelFx", "audioEffectChain")}, ensure_ascii=False))
        check("v0.12 health：版本 0.13.0；features 含 welcomeScreen / recentProjects / iconPolish（欢迎页不自动开工程 + 最近工程 + 图标统一重绘）",
              h11.get("version") == "0.13.0" and f11.get("welcomeScreen") is True and f11.get("recentProjects") is True and f11.get("iconPolish") is True,
              json.dumps({k: f11.get(k) for k in ("welcomeScreen", "recentProjects", "iconPolish")}, ensure_ascii=False))
        check("v0.13 health：版本 0.13.0；features 含 auditLog / workCheck / keybindings（操作审计日志 + 工作检查 + 快捷键自定义）",
              h11.get("version") == "0.13.0" and f11.get("auditLog") is True and f11.get("workCheck") is True and f11.get("keybindings") is True,
              json.dumps({k: f11.get(k) for k in ("auditLog", "workCheck", "keybindings")}, ensure_ascii=False))

        _nm11 = lambda pid: (_pls10.get(pid) or {}).get("name") or pid

        # (1) 多声道素材效果链：1 / 6 / 8 声道
        _ch11 = {}
        for _nch in (1, 6, 8):
            _w11 = make_wav_n(os.path.join(_v11tmp, f"n{_nch}.wav"), _nch, 0.8)
            _up11 = multipart("/api/audio/upload", files=[("file", (f"{_nch}声道.wav", open(_w11, "rb").read(), "audio/wav"))])
            _src11, _ = get_raw(f"/api/audio/{_up11['id']}/wav", 60)
            _fx11 = jpost("/api/audio/effect-chain", {"audioId": _up11["id"], "chain": [
                {"plugin": "reverb", "params": {"mix": 0.25}},
                {"plugin": "compressor", "params": {"threshold_db": -20, "ratio": 3}},
            ], "name": f"{_nch}声道后期"}, timeout=120)
            _dst11, _ = get_raw(_fx11.get("url") or "/api/audio/x/wav", 60)
            _ch11[_nch] = {"up": _up11.get("channels"), "out": _fx11.get("channels"), "dur": _fx11.get("duration"),
                           "ops": _fx11.get("ops"), "same": (_dst11 == _src11), "riff": _dst11[:4] == b"RIFF",
                           "len": len(_dst11), "srclen": len(_src11)}
        _want11 = [_nm11("reverb"), _nm11("compressor")]
        check("v0.11 多声道素材直接套插件效果链：1 / 6 / 8 声道素材上传后均可处理，输出保留原声道数、时长不变 ≈0.8 s、ops/effects=[混响, 压缩器]、为真实 WAV 且与源素材不同",
              all(_ch11[n]["up"] == n and _ch11[n]["out"] == n and abs(float(_ch11[n]["dur"] or 0) - 0.8) < 0.08
                  and _ch11[n]["ops"] == _want11 and _ch11[n]["riff"] and not _ch11[n]["same"] and _ch11[n]["len"] > 20000 for n in (1, 6, 8)),
              json.dumps(_ch11, ensure_ascii=False)[:460])

        # (2) 音频轨片段数据模型：trimStart / trimEnd / start
        _tone11 = jpost("/api/audio/generate", {"type": "tone", "freq": 330, "duration": 3.0, "wave": "sine", "amp": 0.6, "channels": 2})
        _at11 = {"id": _tone11["id"], "name": "3秒测试音.wav", "channels": 2, "duration": 3.0, "start": 0, "trimStart": 0, "trimEnd": 3.0}

        def _render11(au, channels=2, effects=None, master=None, extra_tracks=None):
            tr = [{"id": "a11", "kind": "audio", "name": "音频片段", "audio": dict(au), "volume": 0, "pan": 0, "transpose": 0,
                   "muted": False, "solo": False, "effects": list(effects or [])}]
            tr += list(extra_tracks or [])
            pr = {"title": "v0.11片段渲染", "bpm": 120, "transpose": 0, "channels": channels, "formats": ["wav"],
                  "tracks": tr, "master": master or {"volume": 0, "effects": []}}
            r = jpost("/api/render", {"project": pr})
            return wait_job(r.get("job_id"), 180)

        # 整段 3.0 s
        _j11a = _render11(_at11)
        _d11a = _j11a.get("result") or {}
        check("v0.11 音频轨整段渲染基线：3.0 s 素材输出 ≈3.12 s（含尾部 0.12 s 余量），track info 含 source/channels/start/trimStart/trimEnd/offsetSamples",
              _j11a.get("status") == "done" and abs(float(_d11a.get("duration") or 0) - 3.12) < 0.08
              and (_d11a.get("tracks") or [{}])[0].get("info", {}).get("source") == "3秒测试音.wav"
              and (_d11a.get("tracks") or [{}])[0].get("info", {}).get("channels") == 2
              and (_d11a.get("tracks") or [{}])[0].get("info", {}).get("start") == 0.0
              and (_d11a.get("tracks") or [{}])[0].get("info", {}).get("trimStart") == 0.0
              and (_d11a.get("tracks") or [{}])[0].get("info", {}).get("trimEnd") == 3.0
              and (_d11a.get("tracks") or [{}])[0].get("info", {}).get("offsetSamples") == 0,
              json.dumps({"st": _j11a.get("status"), "err": _j11a.get("error"), "res": {k: _d11a.get(k) for k in ("duration", "tracks")}}, ensure_ascii=False)[:420])

        # 裁剪 0.5..2.0 s（片段 1.5 s）
        _au11b = dict(_at11, trimStart=0.5, trimEnd=2.0)
        _j11b = _render11(_au11b)
        _d11b = _j11b.get("result") or {}
        _i11b = ((_d11b.get("tracks") or [{}])[0].get("info") or {})
        check("v0.11 音频轨裁剪切段（trimStart=0.5 / trimEnd=2.0）：输出时长 ≈1.5+0.12=1.62 s，info 记录 trimStart=0.5 / trimEnd=2.0",
              _j11b.get("status") == "done" and abs(float(_d11b.get("duration") or 0) - 1.62) < 0.08
              and _i11b.get("trimStart") == 0.5 and _i11b.get("trimEnd") == 2.0 and _i11b.get("channels") == 2,
              json.dumps({"st": _j11b.get("status"), "err": _j11b.get("error"), "dur": _d11b.get("duration"), "info": _i11b}, ensure_ascii=False)[:360])

        # 起点 4 拍（bpm=120 → 2.0 s）+ 裁剪 0.5..1.5 s（1.0 s）→ 总长 ≈3.12 s；offsetSamples=88200
        _au11c = {"id": _tone11["id"], "name": "3秒测试音.wav", "start": 4, "trimStart": 0.5, "trimEnd": 1.5}
        _j11c = _render11(_au11c)
        _d11c = _j11c.get("result") or {}
        _i11c = ((_d11c.get("tracks") or [{}])[0].get("info") or {})
        check("v0.11 音频轨起始拍 start=4（bpm=120 → 2.0 s 前导静音）+ 裁剪 0.5..1.5 s：输出时长 ≈2.0+1.0+0.12=3.12 s，info.start=4 / offsetSamples=88200",
              _j11c.get("status") == "done" and abs(float(_d11c.get("duration") or 0) - 3.12) < 0.08
              and _i11c.get("start") == 4.0 and _i11c.get("offsetSamples") == 88200
              and _i11c.get("trimStart") == 0.5 and _i11c.get("trimEnd") == 1.5,
              json.dumps({"st": _j11c.get("status"), "err": _j11c.get("error"), "dur": _d11c.get("duration"), "info": _i11c}, ensure_ascii=False)[:360])
        _st11c = b""
        if _j11c.get("status") == "done" and (_d11c.get("tracks") or [{}])[0].get("stem"):
            _st11c, _ = get_raw(_d11c["tracks"][0]["stem"], 60)
        check("v0.11 音频轨片段渲染 stem 为真实 WAV（含 2.0 s 前导静音）",
              _st11c[:4] == b"RIFF" and len(_st11c) > 20000, json.dumps({"len": len(_st11c), "err": _j11c.get("error")}))

        # 非法 / 越界 trim 规整：负值 → 0，超长 → 原时长，倒置 → 至少 0.02 s
        _j11d = _render11({"id": _tone11["id"], "name": "越界", "start": -3, "trimStart": -2.5, "trimEnd": 99}, channels=2)
        _i11d = (((_j11d.get("result") or {}).get("tracks") or [{}])[0].get("info") or {})
        _j11e = _render11({"id": _tone11["id"], "name": "倒置", "trimStart": 2.0, "trimEnd": 0.2}, channels=2)
        _i11e = (((_j11e.get("result") or {}).get("tracks") or [{}])[0].get("info") or {})
        check("v0.11 非法剪辑字段规整：start=-3 / trimStart=-2.5 / trimEnd=99 → start=0, trimStart=0, trimEnd=3.0（时长 ≈3.12 s）；倒置 trim(2.0..0.2) → trimEnd 夹到 trimStart+0.02=2.02（时长 ≈0.14 s）",
              _j11d.get("status") == "done" and _i11d.get("start") == 0.0 and _i11d.get("trimStart") == 0.0 and _i11d.get("trimEnd") == 3.0
              and abs(float((_j11d.get("result") or {}).get("duration") or 0) - 3.12) < 0.08
              and _j11e.get("status") == "done" and _i11e.get("trimStart") == 2.0 and _i11e.get("trimEnd") == 2.02
              and abs(float((_j11e.get("result") or {}).get("duration") or 0) - 0.14) < 0.06,
              json.dumps({"d": _i11d, "dd": (_j11d.get("result") or {}).get("duration"), "e": _i11e, "de": (_j11e.get("result") or {}).get("duration"), "err": _j11e.get("error")}, ensure_ascii=False)[:420])

        # 越界片段（素材实际仅 3.0 s，但声称 duration=9.0 且 trimStart=5.0）→ 任务报「音频轨片段为空」
        _j11f = _render11({"id": _tone11["id"], "name": "越界片段", "duration": 9.0, "trimStart": 5.0, "trimEnd": 6.0}, channels=2)
        _err11f = str(_j11f.get("error") or "")
        check("v0.11 音频轨片段越界（声称时长 9 s / trimStart=5 s，实际素材 3 s）：渲染任务报错「音频轨片段为空」，不会静默输出错误片段",
              _j11f.get("status") == "error" and "音频轨片段为空" in _err11f,
              json.dumps({"st": _j11f.get("status"), "err": _err11f[:160]}, ensure_ascii=False)[:260])

        # (3) 多声道音频轨（4 声道素材 + 效果链 + 裁剪 + 起点）渲染保留 4 声道
        _w4_11 = make_wav_n(os.path.join(_v11tmp, "four11.wav"), 4, 2.0)
        _up4_11 = multipart("/api/audio/upload", files=[("file", ("四声道伴奏.wav", open(_w4_11, "rb").read(), "audio/wav"))])
        _au11g = {"id": _up4_11["id"], "name": "四声道伴奏.wav", "channels": 4, "duration": 2.0, "start": 2, "trimStart": 0.5, "trimEnd": 1.5}
        _j11g = _render11(_au11g, channels=4, effects=[{"plugin": "reverb", "params": {"mix": 0.2}}, {"plugin": "compressor", "params": {"threshold_db": -18}}],
                          master={"volume": -1, "effects": [{"plugin": "limiter", "params": {"ceiling_db": -1}}]})
        _d11g = _j11g.get("result") or {}
        _i11g = ((_d11g.get("tracks") or [{}])[0].get("info") or {})
        _mix11g = b""
        if _j11g.get("status") == "done" and _d11g.get("wav"):
            _mix11g, _ = get_raw(_d11g["wav"], 60)
        _mch11g = int.from_bytes(_mix11g[22:24], "little") if len(_mix11g) > 44 else 0
        check("v0.11 多声道音频轨（4 声道素材 + 混响/压缩器 + start=2 拍 + 裁剪 0.5..1.5 s，工程 4 声道）：渲染成功，info.channels=4 / offsetSamples=44100（bpm120 下 2 拍=1 s），混音 WAV 保持 4 声道，时长 ≈1+1+0.12=2.12 s",
              _j11g.get("status") == "done" and _i11g.get("channels") == 4 and _i11g.get("offsetSamples") == 44100
              and _d11g.get("channels") == 4 and _mix11g[:4] == b"RIFF" and _mch11g == 4
              and abs(float(_d11g.get("duration") or 0) - 2.12) < 0.08,
              json.dumps({"st": _j11g.get("status"), "err": _j11g.get("error"), "dur": _d11g.get("duration"), "channels": _d11g.get("channels"), "wavCh": _mch11g, "info": _i11g}, ensure_ascii=False)[:420])
    finally:
        try:
            shutil.rmtree(_v11tmp, ignore_errors=True)
        except Exception:
            pass

    # ---------------------------------------------------------------- v0.13：操作审计日志 / 工作检查 / 快捷键偏好
    _a13 = jget("/api/audit/stats")
    check("v0.13 审计统计接口：返回 total / visible / errors / byCategory / file（logs/audit.jsonl）且无错误",
          isinstance(_a13, dict) and all(k in _a13 for k in ("total", "visible", "errors", "byCategory", "file", "maxRecords"))
          and str(_a13.get("file", "")).endswith("audit.jsonl"),
          json.dumps({k: _a13.get(k) for k in ("total", "visible", "byCategory", "file")}, ensure_ascii=False)[:240])
    _q13 = jget("/api/audit?limit=20")
    check("v0.13 审计查询接口：返回 items 数组（含 id/ts/category/action/detail/status）、total、categories，默认折叠高频轮询",
          isinstance(_q13, dict) and isinstance(_q13.get("items"), list) and "total" in _q13 and isinstance(_q13.get("categories"), dict)
          and all(all(k in r for k in ("id", "ts", "category", "action", "detail", "status")) for r in _q13["items"]),
          json.dumps({"total": _q13.get("total"), "n": len(_q13.get("items") or []), "cats": list((_q13.get("categories") or {}).keys())[:5]}, ensure_ascii=False)[:240])
    _e13 = jpost("/api/audit/event", {"category": "ui", "action": "API 自测打点", "detail": "api_test v0.13"})
    _q213 = jget("/api/audit?limit=20&q=" + urllib.parse.quote("API 自测打点"))
    check("v0.13 审计事件上报：POST /api/audit/event 写入一条 UI 操作，可按关键字检索到（category=ui / action 精确）",
          bool(_e13.get("ok")) and any(r.get("action") == "API 自测打点" for r in (_q213.get("items") or [])),
          json.dumps({"ok": _e13.get("ok"), "found": len(_q213.get("items") or [])}, ensure_ascii=False))
    _x13 = jget("/api/audit/export?limit=50")
    check("v0.13 审计导出接口：返回 JSONL 文本（每行含 id/ts/category/action），行数与文本一致",
          bool(_x13.get("ok")) and isinstance(_x13.get("text"), str) and int(_x13.get("lines") or 0) == len([l for l in _x13["text"].splitlines() if l]),
          json.dumps({"ok": _x13.get("ok"), "lines": _x13.get("lines")}, ensure_ascii=False))
    _d13 = jget("/api/diagnostics")
    _ids13 = {i.get("id") for i in (_d13.get("items") or [])}
    check("v0.13 工作检查聚合接口：overall / counts / items / groups / checkedAt 齐备，覆盖服务 / 引擎 / 硬件 / FFmpeg / 模型 / 插件 / 存储 / 自动保存 / 审计 / 前端 10 项，每项含 status 与 detail",
          bool(_d13.get("ok")) and _d13.get("overall") in ("ok", "warn", "error") and len(_ids13) >= 11
          and {"server", "engine", "hardware", "ffmpeg", "models", "plugins", "storage", "autosave", "audit", "frontend", "tts"}.issubset(_ids13)
          and all(i.get("status") in ("ok", "warn", "error") and i.get("detail") for i in _d13["items"]),
          json.dumps({"overall": _d13.get("overall"), "counts": _d13.get("counts"), "ids": sorted(_ids13)}, ensure_ascii=False)[:280])
    _d13b = jget("/api/diagnostics")
    check("v0.13 工作检查可重复执行且结果稳定（两次检查项 ID 一致、checkedAt 为时间戳）",
          {i.get("id") for i in (_d13b.get("items") or [])} == _ids13 and float(_d13b.get("checkedAt") or 0) > 0,
          json.dumps({"n": len(_ids13), "t": _d13b.get("checkedAt")}, ensure_ascii=False))

    # ---------------------------------------------------------------- 本地 TTS（IndexTTS-2.5）调度与回退
    _ti = jget("/api/tts")
    check("本地 TTS 配置接口：返回 config / voices / status，默认本地优先且开启失败回退",
          bool(_ti.get("ok")) and all(k in (_ti.get("config") or {}) for k in ("engine", "installed", "fallback", "bridgeUrl", "refAudio"))
          and (_ti.get("config") or {}).get("engine") in ("indextts", "edge")
          and isinstance(_ti.get("voices"), list) and any(v.get("engine") == "edge" for v in _ti["voices"])
          and all(k in (_ti.get("status") or {}) for k in ("installed", "online", "ready")),
          json.dumps({"engine": (_ti.get("config") or {}).get("engine"), "voices": len(_ti.get("voices") or []),
                      "installed": (_ti.get("status") or {}).get("installed")}, ensure_ascii=False))
    _tc0 = dict(_ti.get("config") or {})
    _tc = jpost("/api/tts", {"engine": "indextts", "fallback": True, "lang": "ZH", "bf16": True, "refAudio": "", "durationFactor": 1.0})
    check("本地 TTS 配置写入：可接受引擎 / 参考音频 / 语速 / 回退开关，返回更新后的配置与音色表",
          bool(_tc.get("ok")) and (_tc.get("config") or {}).get("lang") == "ZH"
          and (_tc.get("config") or {}).get("fallback") is True and isinstance(_tc.get("voices"), list),
          json.dumps({"ok": _tc.get("ok"), "lang": (_tc.get("config") or {}).get("lang")}, ensure_ascii=False)[:180])
    _tt = jpost("/api/tts/test", {"voice": "zh-CN-XiaoyiNeural"}, timeout=180)
    check("TTS 试听接口：可生成有效 wav（EdgeTTS 在线路径可用，异步请求不会与事件循环冲突）",
          bool(_tt.get("ok")) and int(_tt.get("bytes") or 0) > 1000 and str(_tt.get("url") or "").startswith("/api/tts/"),
          json.dumps({k: _tt.get(k) for k in ("ok", "engine", "bytes", "error")}, ensure_ascii=False)[:200])
    if _tt.get("ok"):
        _wav, _hdr = get_raw(_tt["url"], timeout=30)
        check("TTS 试听音频可下载且为 RIFF/WAVE 格式", _wav[:4] == b"RIFF" and _wav[8:12] == b"WAVE",
              str(_wav[:16]))
    _td = {i.get("id"): i for i in (_d13.get("items") or [])}.get("tts") or {}
    check("工作检查包含本地 TTS 项：已安装时为 ok 且给出状态说明，未安装时为 warn / error 并给安装建议，不静默缺失",
          _td.get("status") in ("ok", "warn", "error") and bool(_td.get("detail"))
          and (_td.get("status") == "ok" or bool(_td.get("hint"))),
          json.dumps(_td, ensure_ascii=False)[:220])
    jpost("/api/tts", {k: _tc0[k] for k in ("engine", "fallback", "lang", "bf16", "refAudio", "durationFactor") if k in _tc0})

    # ================================================================== 17. 最近工程右键菜单：文件查 / 改 / 删（移入回收站）
    _ctx_tmp = tempfile.mkdtemp(prefix="ps_ctx_")
    try:
        _ctx_doc = {"title": "右键菜单测试工程", "bpm": 96, "projectId": "ctx1234", "tracks": [
            {"id": "v1", "kind": "vocal", "name": "人声", "notes": [{"id": 1, "start": 0, "dur": 0.5, "pitch": 60, "text": "啦"}]}]}
        _ctx_path = os.path.join(_ctx_tmp, "右键菜单测试.psproj")
        _exp = jpost("/api/project/export-to", {"project": _ctx_doc, "path": _ctx_path}, timeout=60)
        check("最近工程右键：导出真实 .psproj 到临时目录作为测试样本",
              bool(_exp.get("ok")) and os.path.isfile(_ctx_path) and os.path.getsize(_ctx_path) > 100,
              json.dumps({k: _exp.get(k) for k in ("ok", "path", "size", "error")}, ensure_ascii=False)[:200])
        if os.path.isfile(_ctx_path):
            _ci = jpost("/api/project-file/info", {"path": _ctx_path})
            check("右键「查看文件信息」：返回路径 / 文件名 / 大小 / 修改时间与工程概要（标题 / BPM / 轨数 / 音符数）",
                  bool(_ci.get("ok")) and os.path.basename(str(_ci.get("path") or "")) == "右键菜单测试.psproj"
                  and int(_ci.get("size") or 0) > 100 and bool(_ci.get("modified"))
                  and (_ci.get("brief") or {}).get("title") == "右键菜单测试工程"
                  and int((_ci.get("brief") or {}).get("bpm") or 0) == 96
                  and int((_ci.get("brief") or {}).get("tracks") or 0) == 1
                  and int((_ci.get("brief") or {}).get("notes") or 0) == 1,
                  json.dumps(_ci, ensure_ascii=False)[:300])
            _cr = jpost("/api/project-file/rename", {"path": _ctx_path, "name": "已重命名工程.psproj"})
            _ctx_renamed = os.path.join(_ctx_tmp, "已重命名工程.psproj")
            check("右键「重命名文件」：仅改文件名、保留扩展名与原内容，返回新路径",
                  bool(_cr.get("ok")) and os.path.isfile(_ctx_renamed) and not os.path.exists(_ctx_path)
                  and str(_cr.get("name")) == "已重命名工程.psproj" and str(_cr.get("path")) == _ctx_renamed,
                  json.dumps(_cr, ensure_ascii=False)[:240])
            _cx_bad = jpost("/api/project-file/info", {"path": os.path.join(_ctx_tmp, "notepad.exe")})
            check("右键文件操作安全约束：拒绝非工程扩展名",
                  bool(_cx_bad.get("ok")) is False and "工程文件" in str(_cx_bad.get("error") or ""),
                  json.dumps(_cx_bad, ensure_ascii=False)[:160])
            if os.path.isfile(_ctx_renamed):
                _cd = jpost("/api/project-file/delete", {"path": _ctx_renamed})
                _trash = str(_cd.get("trash") or "")
                check("右键「删除磁盘文件」：移入 work/trash 可恢复回收站，原路径消失、回收站文件存在",
                      bool(_cd.get("ok")) and not os.path.exists(_ctx_renamed)
                      and _trash and os.path.isfile(_trash) and os.sep + "trash" + os.sep in _trash,
                      json.dumps(_cd, ensure_ascii=False)[:240])
    finally:
        try:
            import shutil as _sh
            _sh.rmtree(_ctx_tmp, ignore_errors=True)
        except Exception:
            pass

    print(f"\n==== api_test: 通过 {PASS} / {PASS + FAIL} ====")
    if FAIL:
        print("有失败项")
        sys.exit(1)


if __name__ == "__main__":
    main()
