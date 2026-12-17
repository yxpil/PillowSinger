# -*- coding: utf-8 -*-
"""TTS 调度：IndexTTS-2.5 本地优先，EdgeTTS 在线回退。

本地引擎跑在独立 uv 环境里，通过 tools/indextts_bridge.py 暴露 HTTP 接口；
主程序不 import indextts，避免 torch / numpy / transformers 版本冲突。
"""
import base64
import hashlib
import json
import os
import subprocess
import threading
import time
import urllib.error
import urllib.request

from server import config

CONFIG_PATH = os.path.join(config.WORK, "indextts_config.json")
BRIDGE_SCRIPT = os.path.join(config.ROOT, "tools", "indextts_bridge.py")
TEST_WAV = os.path.join(config.WORK, "tts_test.wav")
DEFAULT_URL = "http://127.0.0.1:7867"

DEFAULT = {
    "version": 1,
    "installed": False,
    "repoDir": "",
    "bridgeUrl": DEFAULT_URL,
    "engine": "indextts",
    "fallback": True,
    "lang": "ZH",
    "bf16": True,
    "durationFactor": 1.0,
    "emoText": "",
    "refAudio": "",
    "installedAt": "",
}

EDGE_VOICES = [
    {"id": "zh-CN-XiaoyiNeural", "name": "晓伊（活泼女声）"},
    {"id": "zh-CN-XiaoxiaoNeural", "name": "晓晓（温暖女声）"},
    {"id": "zh-CN-YunxiNeural", "name": "云希（清朗男声）"},
    {"id": "zh-CN-YunyangNeural", "name": "云扬（新闻男声）"},
]

LOCAL_VOICES = [
    {"id": "it25:voice_01", "name": "本地 2.5 · 清亮女声", "engine": "indextts", "ref": "examples/voice_01.wav", "lang": "ZH"},
    {"id": "it25:voice_02", "name": "本地 2.5 · 温柔女声", "engine": "indextts", "ref": "examples/voice_02.wav", "lang": "ZH"},
    {"id": "it25:voice_07", "name": "本地 2.5 · 磁性男声", "engine": "indextts", "ref": "examples/voice_07.wav", "lang": "ZH"},
    {"id": "it25:voice_09", "name": "本地 2.5 · 活泼女声", "engine": "indextts", "ref": "examples/voice_09.wav", "lang": "ZH"},
    {"id": "it25:custom", "name": "本地 2.5 · 自定义参考音频", "engine": "indextts", "ref": "", "lang": "ZH"},
]

_LOCK = threading.Lock()
_PROC = None
_last = threading.local()


def read_config():
    cfg = dict(DEFAULT)
    try:
        if os.path.exists(CONFIG_PATH):
            with open(CONFIG_PATH, "r", encoding="utf-8") as f:
                cfg.update(json.load(f) or {})
    except Exception:
        pass
    return cfg


def write_config(patch):
    cfg = read_config()
    allowed = set(DEFAULT)
    for k, v in (patch or {}).items():
        if k in allowed:
            cfg[k] = v
    with open(CONFIG_PATH, "w", encoding="utf-8") as f:
        json.dump(cfg, f, ensure_ascii=False, indent=2)
    return cfg


def voices():
    cfg = read_config()
    out = []
    if cfg.get("installed"):
        for v in LOCAL_VOICES:
            out.append({"id": v["id"], "name": v["name"], "engine": "indextts", "available": True,
                        "ref": v["ref"], "lang": v["lang"]})
    for v in EDGE_VOICES:
        out.append({"id": v["id"], "name": v["name"], "engine": "edge", "available": True,
                    "ref": "", "lang": "ZH-CN"})
    return out


def _voice_spec(voice_id):
    for v in LOCAL_VOICES:
        if v["id"] == voice_id:
            return v
    for v in EDGE_VOICES:
        if v["id"] == voice_id:
            return {"id": v["id"], "engine": "edge"}
    return {"id": voice_id or EDGE_VOICES[0]["id"], "engine": read_config().get("engine", "indextts")}


def _opener():
    return urllib.request.build_opener(urllib.request.ProxyHandler({}))


def bridge_status(probe=True):
    cfg = read_config()
    st = {
        "installed": bool(cfg.get("installed")) and os.path.isdir(str(cfg.get("repoDir") or "")),
        "online": False, "modelLoaded": False, "device": "", "error": "",
        "url": cfg.get("bridgeUrl") or DEFAULT_URL, "repoDir": cfg.get("repoDir") or "",
        "pid": _PROC.pid if _PROC and _PROC.poll() is None else 0,
    }
    if probe:
        try:
            req = urllib.request.Request(st["url"].rstrip("/") + "/health")
            with _opener().open(req, timeout=1.6) as r:
                data = json.loads(r.read().decode("utf-8", "replace"))
            st.update({"online": bool(data.get("ok")), "modelLoaded": bool(data.get("modelLoaded")),
                "device": str(data.get("device") or ""), "error": str(data.get("error") or "")})
        except Exception as e:
            st["error"] = f"{type(e).__name__}: {str(e)[:100]}"
    st["ready"] = st["installed"] and st["online"]
    return st


def start_bridge(wait=45):
    cfg = read_config()
    st = bridge_status(probe=True)
    if st["online"]:
        return st
    if not st["installed"]:
        raise RuntimeError("IndexTTS-2.5 尚未安装：先运行 python tools/setup_indextts.py")
    repo = cfg["repoDir"]
    venv_py = os.path.join(repo, ".venv", "Scripts", "python.exe")
    if not os.path.exists(venv_py):
        venv_py = os.path.join(repo, ".venv", "bin", "python")
    if os.path.exists(venv_py):
        cmd = [venv_py, BRIDGE_SCRIPT, "--port", str(_port(cfg)), "--repo", repo]
    else:
        cmd = ["uv", "run", "--project", repo, "--no-sync", "python", BRIDGE_SCRIPT,
               "--port", str(_port(cfg)), "--repo", repo]
    with _LOCK:
        global _PROC
        log_path = os.path.join(config.WORK, "indextts_bridge.log")
        try:
            lf = open(log_path, "a", encoding="utf-8")
            _PROC = subprocess.Popen(cmd, cwd=repo, stdout=lf, stderr=subprocess.STDOUT,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        except Exception as e:
            raise RuntimeError("启动本地 TTS 服务失败：" + str(e)[:140])
    end = time.time() + max(1, wait)
    while time.time() < end:
        st = bridge_status(probe=True)
        if st["online"]:
            return st
        time.sleep(0.6)
    raise RuntimeError("本地 TTS 服务启动超时，请查看 work/indextts_bridge.log")


def _port(cfg):
    try:
        return int(str(cfg.get("bridgeUrl") or DEFAULT_URL).rstrip("/").rsplit(":", 1)[-1])
    except Exception:
        return 7867


def _edge_save(text, voice, path):
    import asyncio
    import edge_tts
    asyncio.run(edge_tts.Communicate(text, voice, rate="+0%").save(path))


def _edge_fetch(text, voice, cache_dir):
    os.makedirs(cache_dir, exist_ok=True)
    path = os.path.join(cache_dir, hashlib.md5(f"edge|{voice}|{text}".encode("utf-8")).hexdigest()[:16] + ".mp3")
    if os.path.exists(path) and os.path.getsize(path) > 1500:
        return path
    last = None
    for attempt in range(3):
        try:
            _edge_save(text, voice, path)
            if os.path.exists(path) and os.path.getsize(path) > 1500:
                return path
        except Exception as e:
            last = e
            if attempt == 1:
                os.environ.setdefault("HTTP_PROXY", "http://127.0.0.1:3796")
                os.environ.setdefault("HTTPS_PROXY", "http://127.0.0.1:3796")
            time.sleep(1.2)
    raise RuntimeError(f"edge-tts 合成失败：{type(last).__name__}: {str(last)[:120]}")


def _local_fetch(text, voice_id, cache_dir, auto_start=True):
    cfg = read_config()
    spec = _voice_spec(voice_id)
    st = bridge_status(probe=True)
    if not st["online"] and auto_start:
        st = start_bridge()
    if not st["online"]:
        raise RuntimeError("本地 TTS 服务未运行：" + (st.get("error") or "未启动"))
    ref = cfg.get("refAudio") or ""
    if not ref and spec.get("ref"):
        repo = cfg.get("repoDir") or ""
        cand = os.path.join(repo, spec["ref"].replace("/", os.sep))
        ref = cand if os.path.exists(cand) else ""
    if not ref:
        raise RuntimeError("未选择本地参考音频：请在「设置 → 引擎与合成」指定参考 wav")
    params = {
        "text": text[:400], "refAudio": os.path.abspath(ref).replace("\\", "/"),
        "lang": spec.get("lang") or cfg.get("lang") or "ZH",
        "bf16": bool(cfg.get("bf16", True)),
        "durationFactor": float(cfg.get("durationFactor") or 1.0),
        "emoText": str(cfg.get("emoText") or "")[:160],
    }
    body = json.dumps(params).encode("utf-8")
    req = urllib.request.Request(st["url"].rstrip("/") + "/synth", data=body,
        headers={"Content-Type": "application/json"}, method="POST")
    try:
        with _opener().open(req, timeout=600) as r:
            data = json.loads(r.read().decode("utf-8", "replace"))
    except urllib.error.HTTPError as e:
        raise RuntimeError("本地 TTS 合成失败：" + e.read().decode("utf-8", "replace")[:180])
    if not data.get("ok") or not data.get("wavBase64"):
        raise RuntimeError("本地 TTS 返回无效结果：" + str(data.get("error") or "")[:140])
    os.makedirs(cache_dir, exist_ok=True)
    key = hashlib.md5(("it25|" + voice_id + "|" + json.dumps(params, sort_keys=True) + "|" + text).encode("utf-8")).hexdigest()[:16]
    path = os.path.join(cache_dir, key + ".wav")
    with open(path, "wb") as f:
        f.write(base64.b64decode(data["wavBase64"]))
    if os.path.getsize(path) < 1000:
        raise RuntimeError("本地 TTS 生成音频过短")
    return path


def fetch_tts(text, voice, cache_dir):
    """供 guide.render_guide 调用：返回本地缓存音频文件路径。失败可回退在线。"""
    cfg = read_config()
    spec = _voice_spec(voice)
    engine = spec.get("engine") or cfg.get("engine") or "indextts"
    last = {"engine": engine, "voice": voice, "fallback": False, "reason": ""}
    try:
        if engine == "indextts":
            path = _local_fetch(text, voice, cache_dir)
        else:
            path = _edge_fetch(text, voice or EDGE_VOICES[0]["id"], cache_dir)
    except Exception as e:
        if engine != "indextts" or not cfg.get("fallback", True):
            raise
        last.update({"engine": "edge", "fallback": True, "reason": str(e)[:180]})
        path = _edge_fetch(text, EDGE_VOICES[0]["id"], cache_dir)
    _last.info = last
    return path


def last_info():
    return getattr(_last, "info", {"engine": "", "fallback": False, "reason": ""})


def test_synth(voice=""):
    cfg = read_config()
    vid = voice or (LOCAL_VOICES[0]["id"] if cfg.get("installed") else EDGE_VOICES[0]["id"])
    path = fetch_tts("你好，欢迎使用 PillowSinger 本地导唱。", vid, config.WORK)
    with open(path, "rb") as f:
        head = f.read(12)
    if head[:4] == b"RIFF" and head[8:12] == b"WAVE":
        import shutil
        shutil.copyfile(path, TEST_WAV)
    else:
        import soundfile as sf
        import librosa
        x, sr = librosa.load(path, sr=44100, mono=True)
        sf.write(TEST_WAV, x.astype("float32"), 44100, subtype="PCM_16")
    return {"ok": True, "engine": last_info()["engine"], "fallback": last_info()["fallback"],
            "reason": last_info()["reason"], "voice": vid,
            "url": "/api/tts/test.wav", "bytes": os.path.getsize(TEST_WAV)}
