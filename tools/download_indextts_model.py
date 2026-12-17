# -*- coding: utf-8 -*-
"""Download IndexTTS-2.5 weights directly from ModelScope CDN (resume-friendly).

Usage:
    python tools/download_indextts_model.py --out E:/index-tts/checkpoints
"""
import argparse
import json
import os
import time
import urllib.parse
import urllib.request

API = "https://www.modelscope.cn/api/v1/models/IndexTeam/IndexTTS-2.5/repo/files?Revision=master"
BASE = "https://www.modelscope.cn/models/IndexTeam/IndexTTS-2.5/resolve/master/"


def human(n):
    return f"{n / 1048576:.1f} MB"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="E:/index-tts/checkpoints")
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    with urllib.request.urlopen(API, timeout=30) as r:
        files = json.loads(r.read().decode("utf-8"))["Data"]["Files"]
    blobs = [(f["Path"], int(f.get("Size") or 0)) for f in files if f.get("Type") == "blob"]
    blobs.sort(key=lambda x: -x[1])
    print(f"files={len(blobs)} total={human(sum(s for _, s in blobs))}", flush=True)
    op = urllib.request.build_opener()
    for path, size in blobs:
        dst = os.path.join(a.out, path.replace("/", os.sep))
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        if os.path.exists(dst) and os.path.getsize(dst) == size:
            print(f"skip {path} ({human(size)})", flush=True)
            continue
        t0 = time.time()
        print(f"get  {path} ({human(size)})", flush=True)
        req = urllib.request.Request(BASE + urllib.parse.quote(path))
        with op.open(req, timeout=1800) as r, open(dst, "wb") as f:
            while True:
                buf = r.read(1024 * 1024)
                if not buf:
                    break
                f.write(buf)
        dt = max(0.001, time.time() - t0)
        print(f"done {path} {human(os.path.getsize(dst))} in {dt:.1f}s ({human(os.path.getsize(dst) / dt)}/s)", flush=True)
    print("MODEL_DOWNLOAD_DONE", flush=True)


if __name__ == "__main__":
    main()
