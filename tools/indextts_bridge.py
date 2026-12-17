# -*- coding: utf-8 -*-
"""IndexTTS-2.5 HTTP bridge for PillowSinger.

Runs inside the isolated index-tts uv environment:
    uv run --no-sync python tools/indextts_bridge.py --repo E:/index-tts --port 7867

Endpoints:
    GET  /health  -> ok / modelLoaded / device
    POST /synth   -> {text, refAudio, lang, bf16, durationFactor, emoText} -> {ok, wavBase64}
"""
import argparse
import base64
import json
import os
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MODEL = None
MODEL_ERR = ""
MODEL_LOCK = threading.Lock()
REPO = ""
PORT = 7867
STARTED = time.strftime("%Y-%m-%d %H:%M:%S")


def ensure_model():
    global MODEL, MODEL_ERR
    if MODEL is not None:
        return MODEL
    with MODEL_LOCK:
        if MODEL is not None:
            return MODEL
        if MODEL_ERR:
            raise RuntimeError(MODEL_ERR)
        try:
            if REPO not in sys.path:
                sys.path.insert(0, REPO)
            os.environ.setdefault("HF_ENDPOINT", "https://hf-mirror.com")
            from indextts.infer_v2_5 import IndexTTS2
            cfg = os.path.join(REPO, "checkpoints", "config.yaml")
            MODEL = IndexTTS2(cfg_path=cfg, model_dir=os.path.join(REPO, "checkpoints"), use_bf16=True)
            return MODEL
        except Exception as e:
            MODEL_ERR = f"{type(e).__name__}: {str(e)[:300]}"
            raise RuntimeError(MODEL_ERR)


def synth(p):
    text = str(p.get("text") or "").strip()[:400]
    if not text:
        raise ValueError("text is empty")
    ref = str(p.get("refAudio") or "")
    if not os.path.isfile(ref):
        raise ValueError("refAudio not found: " + ref[:160])
    lang = str(p.get("lang") or "ZH").upper()
    if lang not in ("ZH", "EN", "JA", "ES", "AR", "AUTO"):
        lang = "ZH"
    try:
        df = float(p.get("durationFactor") or 1.0)
    except Exception:
        df = 1.0
    df = min(2.0, max(0.5, df))
    emo = str(p.get("emoText") or "").strip()[:160]
    model = ensure_model()
    fd, out = tempfile.mkstemp(prefix="it25_", suffix=".wav")
    os.close(fd)
    try:
        kw = dict(spk_audio_prompt=ref, text=text, lang=lang, output_path=out,
                  duration_factor=df, verbose=False)
        if emo:
            kw.update({"use_emo_text": True, "emo_text": emo, "emo_alpha": 0.6})
        model.infer(**kw)
        with open(out, "rb") as f:
            data = f.read()
        if len(data) < 1000:
            raise RuntimeError("empty wav output")
        return base64.b64encode(data).decode("ascii")
    finally:
        try:
            os.remove(out)
        except Exception:
            pass


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        sys.stderr.write("[bridge] " + (fmt % args) + "\n")

    def _json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.startswith("/health"):
            dev = ""
            try:
                import torch
                dev = torch.cuda.get_device_name(0) if torch.cuda.is_available() else "cpu"
            except Exception:
                pass
            self._json({"ok": True, "service": "indextts-2.5-bridge", "started": STARTED,
                        "modelLoaded": MODEL is not None, "device": dev, "error": MODEL_ERR,
                        "port": PORT})
        elif self.path.startswith("/voices"):
            self._json({"ok": True, "voices": ["it25:voice_01", "it25:voice_02",
                                              "it25:voice_07", "it25:voice_09", "it25:custom"]})
        else:
            self._json({"ok": False, "error": "not found"}, 404)

    def do_POST(self):
        if not self.path.startswith("/synth"):
            self._json({"ok": False, "error": "not found"}, 404)
            return
        try:
            n = int(self.headers.get("Content-Length") or 0)
            if n <= 0 or n > 65536:
                raise ValueError("invalid body size")
            p = json.loads(self.rfile.read(n).decode("utf-8"))
            wav = synth(p)
            self._json({"ok": True, "wavBase64": wav, "bytes": len(wav)})
        except Exception as e:
            self._json({"ok": False, "error": f"{type(e).__name__}: {str(e)[:300]}"}, 500)


def main():
    global REPO, PORT
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=7867)
    ap.add_argument("--repo", default="")
    ap.add_argument("--host", default="127.0.0.1")
    a = ap.parse_args()
    PORT = a.port
    REPO = os.path.abspath(a.repo or os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    srv = ThreadingHTTPServer((a.host, PORT), Handler)
    srv.daemon_threads = True
    sys.stderr.write(f"[bridge] IndexTTS-2.5 bridge on http://{a.host}:{PORT} repo={REPO}\n")
    srv.serve_forever()


if __name__ == "__main__":
    main()
