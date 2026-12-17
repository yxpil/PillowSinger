# -*- coding: utf-8 -*-
"""Smoke check: render a short guide vocal with the local IndexTTS-2.5 voice."""
import json
import time
import urllib.request

BASE = "http://127.0.0.1:7865"
OP = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def post(path, obj, timeout=60):
    req = urllib.request.Request(BASE + path, data=json.dumps(obj).encode("utf-8"),
                                 headers={"Content-Type": "application/json"}, method="POST")
    with OP.open(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def get(path, timeout=60):
    with OP.open(BASE + path, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


notes = [
    {"start": 0, "dur": 1, "pitch": 69, "lyric": "晚", "vel": 100},
    {"start": 1, "dur": 1, "pitch": 72, "lyric": "风", "vel": 96},
    {"start": 2, "dur": 1, "pitch": 76, "lyric": "吹", "vel": 104},
]
score = {"bpm": 84, "transpose": 0, "notes": notes}
r = post("/api/sing", {"score": score, "options": {"engine": "guide", "ttsVoice": "it25:voice_01"}})
job = r.get("job_id")
print("job", job, flush=True)
for _ in range(180):
    j = get(f"/api/jobs/{job}")
    if j.get("status") in ("done", "error"):
        break
    time.sleep(1)
info = (j.get("result") or {}).get("info") or {}
print(json.dumps({"status": j.get("status"), "error": j.get("error"),
                  "tts_engine": info.get("tts_engine"), "tts_voice": info.get("tts_voice"),
                  "fallback": info.get("tts_fallback"), "reason": info.get("tts_fallback_reason"),
                  "duration": info.get("duration")}, ensure_ascii=False))
