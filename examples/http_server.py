#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""HTTP 服务示例：把 MOREVits 包成 /convert 接口，供前端或其他服务调用。

启动：
    python examples/http_server.py --port 8000
    python examples/http_server.py --port 8000 --no-enhance --device cuda

调用：
    curl -X POST http://127.0.0.1:8000/convert \
         -F "file=@raw/song.wav" -F "key=0" -F "ns=0.2" -o out.wav

    curl http://127.0.0.1:8000/health

说明：
- 单卡串行（asyncio.Lock），不做并发，避免多请求同时推理把显存打爆
- 音频走临时文件，请求结束自动删除
- 长音频（整首歌）会阻塞该请求几十秒，生产环境建议加任务队列
"""
import argparse
import os
import sys
import tempfile
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
os.chdir(ROOT)

import asyncio
import glob
import re

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from starlette.background import BackgroundTask   # fastapi 0.x 已无 fastapi.background
from fastapi.responses import FileResponse, JSONResponse

STATE = {"svc": None, "step": 0, "device": "cuda", "enhance": True, "lock": asyncio.Lock()}
app = FastAPI(title="MOREVits 44k base", description="单说话人歌声转换 HTTP 接口")


def find_checkpoint(model_dir):
    cands = []
    for p in glob.glob(os.path.join(model_dir, "G_*_infer.pth")):
        digits = re.sub(r"\D", "", os.path.basename(p))
        if digits:
            cands.append((int(digits), p))
    if not cands:
        sys.exit(f"[err] {model_dir} 下没有 G_*_infer.pth，请先下载模型")
    return sorted(cands)[-1]


def load_model(model_dir, device, enhance):
    from inference.infer_tool import Svc

    step, ckpt = find_checkpoint(model_dir)
    t0 = time.time()
    STATE["svc"] = Svc(net_g_path=ckpt,
                       config_path=os.path.join(model_dir, "config.json"),
                       device=device, cluster_model_path="",
                       nsf_hifigan_enhance=enhance)
    STATE.update(step=step, device=device, enhance=enhance)
    print(f"[info] {os.path.basename(ckpt)} 加载完成 {time.time() - t0:.1f}s（{device}）")


@app.get("/health")
def health():
    svc = STATE["svc"]
    return {"ok": svc is not None, "step": STATE["step"],
            "device": STATE["device"], "enhance": STATE["enhance"],
            "sample_rate": getattr(svc, "target_sample", None),
            "speaker": list(getattr(svc, "spk2id", {}) or {})}


@app.post("/convert")
async def convert(file: UploadFile = File(...),
                  key: int = Form(0),
                  ns: float = Form(0.2),
                  f0: str = Form("rmvpe"),
                  slice_db: int = Form(-40)):
    import soundfile as sf

    svc = STATE["svc"]
    if svc is None:
        raise HTTPException(503, "模型未加载")
    if not file.filename.lower().endswith((".wav", ".flac")):
        raise HTTPException(415, "只接受 wav / flac（先自行转码）")

    tmpdir = tempfile.mkdtemp(prefix="morevits_")
    src = os.path.join(tmpdir, "in.wav")
    dst = os.path.join(tmpdir, "out.wav")
    with open(src, "wb") as f:
        f.write(await file.read())

    t0 = time.time()
    async with STATE["lock"]:                       # 单卡串行
        try:
            audio = await asyncio.to_thread(
                svc.slice_inference,
                raw_audio_path=src, spk="MiaoOut", tran=key,
                slice_db=slice_db, cluster_infer_ratio=0, auto_predict_f0=False,
                noice_scale=ns, pad_seconds=0.5, clip_seconds=0,
                lg_num=0, lgr_num=0.75, f0_predictor=f0,
            )
        except Exception as e:
            raise HTTPException(500, f"推理失败：{type(e).__name__}: {e}")
        finally:
            svc.clear_empty()

    sf.write(dst, audio, svc.target_sample)
    dur = len(audio) / svc.target_sample
    cost = time.time() - t0
    print(f"[req] key={key} ns={ns} f0={f0} → {dur:.1f}s / {cost:.1f}s")

    return FileResponse(dst, media_type="audio/wav", filename="converted.wav",
                        headers={"X-Duration": f"{dur:.2f}",
                                 "X-Cost": f"{cost:.2f}",
                                 "X-Speaker": "MiaoOut"},
                        background=BackgroundTask(lambda: _cleanup(tmpdir)))


def _cleanup(path):
    import shutil

    shutil.rmtree(path, ignore_errors=True)


@app.get("/")
def index():
    return JSONResponse({"service": "MOREVits-44k-base", "endpoints": ["/health", "/convert"]})


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model-dir", default="models/morevits-44k")
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--device", default="cuda")
    ap.add_argument("--no-enhance", action="store_true")
    a = ap.parse_args()

    load_model(a.model_dir, a.device, not a.no_enhance)
    import uvicorn

    uvicorn.run(app, host=a.host, port=a.port, log_level="info")


if __name__ == "__main__":
    main()
