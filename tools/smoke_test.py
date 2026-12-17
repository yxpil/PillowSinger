# -*- coding: utf-8 -*-
"""PillowSinger 接口冒烟测试：guide 模式 + svc 模式 + 音频下载。"""
import json
import sys
import time
import urllib.request

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:7865"
DEMO = [("晚", 67, 1), ("风", 71, .5), ("吹", 74, .5), ("过", 72, 1), ("山", 69, .5), ("岗", 67, .5)]


def demo_score():
    notes = []
    t = 0.0
    for ly, p, d in DEMO:
        notes.append({"start": t, "dur": d, "pitch": p, "lyric": ly, "vel": 100})
        t += d
    return {"title": "smoke", "bpm": 84, "transpose": 0, "notes": notes}


def post(path, obj, timeout=30):
    req = urllib.request.Request(BASE + path, data=json.dumps(obj).encode("utf-8"),
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read())


def get_json(path, timeout=15):
    with urllib.request.urlopen(BASE + path, timeout=timeout) as r:
        return json.loads(r.read())


def wait(job_id, timeout=240):
    t0 = time.time()
    last = ""
    while time.time() - t0 < timeout:
        j = get_json(f"/api/jobs/{job_id}")
        if j["stage"] != last:
            print("   ", round(time.time() - t0, 1), j["status"], j["progress"], j["stage"], flush=True)
            last = j["stage"]
        if j["status"] in ("done", "error"):
            return j
        time.sleep(0.4)
    return {"status": "timeout", "id": job_id}


def run(mode):
    print(f"[test] mode={mode}")
    r = post("/api/sing", {"score": demo_score(),
                           "options": {"engine": mode, "ttsVoice": "zh-CN-XiaoyiNeural", "vibrato": 0.6}})
    j = wait(r["job_id"])
    if j["status"] != "done":
        print("FAIL", json.dumps(j, ensure_ascii=False))
        return False
    url = j["result"]["wav"]
    data = urllib.request.urlopen(BASE + url, timeout=30).read()
    ok = data[:4] == b"RIFF" and b"WAVE" in data[:16]
    print(f"  ok: {url}  bytes={len(data)}  wav={ok}  dur={j['result']['info']['duration']}s  align={j['result']['info']['align']}")
    return ok


if __name__ == "__main__":
    print("health:", json.dumps(get_json("/api/health"), ensure_ascii=False)[:260])
    ok1 = run("guide")
    ok2 = run("svc")
    print("RESULT", "PASS" if (ok1 and ok2) else "FAIL")
