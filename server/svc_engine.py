# -*- coding: utf-8 -*-
"""MiaoOut 换声引擎：封装 MOREVits (so-vits-svc 4.0 改造版) 的 Svc 推理，单例 + 线程锁。"""
import os
import threading
import time

import numpy as np
import soundfile as sf

from server import models_download

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_MODEL_DIR = os.path.join(ROOT, "models", "morevits-44k")


class MiaoEngine:
    def __init__(self, model_dir=None, spk="MiaoOut"):
        self.model_dir = model_dir or DEFAULT_MODEL_DIR
        self.spk = spk
        self._svc = None
        self._lock = threading.RLock()
        self.error = None
        self.load_time = None
        self._loading = False
        # 尽量把模型加载依赖放到 cwd=项目根，保证 pretrain/ 相对路径可用
        os.chdir(ROOT)
        import torch
        self.torch = torch
        from server import hardware as _hw
        choice = _hw.pick_device()
        self.device = choice.get("torchDevice") or "cpu"
        self.device_name = choice.get("name") or "CPU"

    # -------------------------------------------------------------- info
    @property
    def loaded(self):
        return self._svc is not None

    def model_files(self):
        ckpt = None
        if os.path.isdir(self.model_dir):
            cands = []
            for f in os.listdir(self.model_dir):
                if f.startswith("G_") and f.endswith("_infer.pth"):
                    digits = "".join(ch for ch in f if ch.isdigit())
                    if digits:
                        cands.append((int(digits), f))
            if cands:
                ckpt = sorted(cands)[-1][1]
        return {
            "dir": self.model_dir,
            "checkpoint": ckpt,
            "config": os.path.join(self.model_dir, "config.json"),
            "spk": self.spk,
            "step": int("".join(ch for ch in (ckpt or "") if ch.isdigit()) or 0),
        }

    def status(self):
        info = self.model_files()
        return {
            "device": self.device,
            "loaded": self.loaded,
            "loading": self._loading and not self.loaded,
            "error": self.error,
            "model": info,
        }

    # -------------------------------------------------------------- load
    def warmup(self):
        try:
            self.ensure_loaded()
            return True
        except Exception as e:
            self.error = f"{type(e).__name__}: {e}"
            print("[engine] warmup failed:", self.error, flush=True)
            return False

    def ensure_loaded(self):
        with self._lock:
            if self._svc is not None:
                return self._svc
            files = self.model_files()
            ckpt = os.path.join(self.model_dir, files["checkpoint"] or "")
            cfg = files["config"]
            if not files["checkpoint"] or not os.path.exists(ckpt):
                raise FileNotFoundError(f"找不到推理权重：{ckpt}")
            if not os.path.exists(cfg):
                raise FileNotFoundError(f"找不到配置：{cfg}")
            t0 = time.time()
            self._loading = True
            from inference.infer_tool import Svc
            self._svc = Svc(
                net_g_path=ckpt,
                config_path=cfg,
                device=self.device,
                cluster_model_path="",
                nsf_hifigan_enhance=True,
            )
            self.load_time = round(time.time() - t0, 2)
            self.error = None
            self._loading = False
            print(f"[engine] MiaoOut 模型已加载（{files['checkpoint']}，{self.load_time}s，{self.device}）", flush=True)
            return self._svc

    # -------------------------------------------------------------- convert
    def convert(self, src_wav, dst_wav, noice_scale=0.05, tran=0):
        """把导唱 src_wav 换成 MiaoOut 音色，输出 dst_wav。返回时长（秒）。"""
        with self._lock:
            svc = self.ensure_loaded()
            t0 = time.time()
            audio = svc.slice_inference(
                raw_audio_path=src_wav,
                spk=self.spk,
                tran=int(tran),
                slice_db=-40,
                cluster_infer_ratio=0,
                auto_predict_f0=False,
                noice_scale=float(noice_scale),
                pad_seconds=0.5,
                clip_seconds=0,
                lg_num=0,
                lgr_num=0.75,
                f0_predictor=models_download.f0_predictor(),
            )
            audio = np.asarray(audio, dtype=np.float32)
            # 轻量归一：目标 RMS≈-18dB，峰值不超过 0.95；不裁剪首尾，保持与谱面对齐
            rms = float(np.sqrt(np.mean(audio.astype(np.float64) ** 2) + 1e-12))
            if rms > 1e-5:
                target = 0.125
                if rms < 0.02:
                    audio *= target / rms
                elif rms > 0.35:
                    audio *= target / rms
            pk = float(np.max(np.abs(audio))) if len(audio) else 0.0
            if pk > 0.95:
                audio *= 0.95 / pk
            sr = int(getattr(svc, "target_sample", 44100))
            sf.write(dst_wav, audio, sr, subtype="PCM_16")
            svc.clear_empty()
            dur = len(audio) / sr
            print(f"[engine] 换声完成 {os.path.basename(dst_wav)} {dur:.2f}s（用时 {time.time() - t0:.1f}s）", flush=True)
            return dur
