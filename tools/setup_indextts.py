# -*- coding: utf-8 -*-
"""Install IndexTTS-2.5 locally for PillowSinger (isolated uv env, no changes to main env).

Usage:
    python tools/setup_indextts.py
    python tools/setup_indextts.py --repo E:/index-tts --skip-model
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = os.path.join(ROOT, "work")
CONFIG_PATH = os.path.join(WORK, "indextts_config.json")
REPO_URL = "https://github.com/index-tts/index-tts.git"
MODEL_ID = "IndexTeam/IndexTTS-2.5"


def log(msg):
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


def run(cmd, cwd=None, env=None):
    log("+ " + " ".join(cmd))
    e = os.environ.copy()
    e.setdefault("HF_ENDPOINT", "https://hf-mirror.com")
    # Windows default uv cache can hit rename/permission errors on large torch wheels.
    e.setdefault("UV_CACHE_DIR", os.path.join(WORK, "uv_cache"))
    if env:
        e.update(env)
    p = subprocess.run(cmd, cwd=cwd, env=e)
    if p.returncode:
        raise SystemExit(f"FAILED ({p.returncode}): {' '.join(cmd)}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", default=os.path.join(os.path.dirname(ROOT), "index-tts"))
    ap.add_argument("--skip-model", action="store_true")
    args = ap.parse_args()
    repo = os.path.abspath(args.repo)
    os.makedirs(WORK, exist_ok=True)

    if not shutil.which("git"):
        raise SystemExit("git not found")
    if not shutil.which("uv"):
        raise SystemExit("uv not found; install with: pip install -U uv")

    if not os.path.isdir(os.path.join(repo, ".git")):
        log(f"cloning IndexTTS into {repo}")
        run(["git", "clone", "--depth", "1", REPO_URL, repo])
    else:
        log(f"repo already exists: {repo}")

    # Windows: skip deepspeed / flash-attn extras; webui extra is enough for gradio demos.
    run(["uv", "sync", "--extra", "webui", "--default-index",
         "https://mirrors.aliyun.com/pypi/simple"], cwd=repo)

    if not args.skip_model:
        ckpt = os.path.join(repo, "checkpoints", "config.yaml")
        if not os.path.exists(ckpt):
            run(["uv", "run", "--no-sync", "modelscope", "download",
                 "--model", MODEL_ID, "--local_dir", "checkpoints"], cwd=repo)
        else:
            log("model weights already present")
    else:
        log("skip model download (--skip-model)")

    # Official example reference wavs used by the built-in local voices.
    run(["uv", "run", "--no-sync", "python", "-c",
         "from indextts.utils.examples_downloader import ensure_examples_available; ensure_examples_available()"],
        cwd=repo)

    # Pre-fetch auxiliary models (w2v-bert / semantic codec / CAMPPlus / BigVGAN) and
    # verify CUDA init now, so the first guide synthesis is not blocked by downloads.
    warm = ("from indextts.infer_v2_5 import IndexTTS2; "
            "IndexTTS2(cfg_path='checkpoints/config.yaml', model_dir='checkpoints', use_bf16=True); "
            "print('INDEXTTS_WARMUP_OK')")
    run(["uv", "run", "--no-sync", "python", "-c", warm], cwd=repo)

    cfg = {}
    if os.path.exists(CONFIG_PATH):
        try:
            with open(CONFIG_PATH, "r", encoding="utf-8") as f:
                cfg = json.load(f)
        except Exception:
            cfg = {}
    cfg.update({
        "version": 1,
        "installed": True,
        "repoDir": repo.replace("\\", "/"),
        "bridgeUrl": cfg.get("bridgeUrl") or "http://127.0.0.1:7867",
        "engine": "indextts",
        "fallback": True,
        "lang": "ZH",
        "bf16": True,
        "durationFactor": 1.0,
        "emoText": "",
        "refAudio": cfg.get("refAudio") or "",
        "installedAt": time.strftime("%Y-%m-%d %H:%M:%S"),
    })
    with open(CONFIG_PATH, "w", encoding="utf-8") as f:
        json.dump(cfg, f, ensure_ascii=False, indent=2)
    log("DONE: " + json.dumps(cfg, ensure_ascii=False))


if __name__ == "__main__":
    main()
