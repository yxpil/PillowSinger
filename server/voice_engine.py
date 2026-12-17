# -*- coding: utf-8 -*-
"""音色换声引擎：同一套 so-vits-svc/MOREVits 推理管线加载任意已注册模型（单模型驻留显存）。"""
import gc
import os
import threading
import time

import numpy as np
import soundfile as sf

from server import config, hardware, models, models_download

ROOT = config.ROOT
DEFAULT_MODEL_DIR = os.path.join(config.MODELS_DIR, models.BUILTIN_ID)


class VoiceEngine:
    def __init__(self, model_dir=None, spk=None):
        self._svc = None
        self._model_id = None          # 当前已加载/正在加载的 model_id
        self._spk = spk
        self._lock = threading.RLock()
        self.error = None
        self.load_time = None
        self._loading = False
        self._want = None
        self.fallback = False
        self.fallback_reason = ""
        self.device = "cpu"
        self.device_id = "cpu"
        self.device_name = "CPU"
        self.preference_ignored = ""
        self.hw_unusable = []
        os.chdir(ROOT)
        import torch
        self.torch = torch
        self._apply_hw(hardware.pick_device())
        self._default_id = models.BUILTIN_ID

    def _apply_hw(self, choice):
        self.device = choice.get("torchDevice") or "cpu"
        self.device_id = choice.get("deviceId") or self.device
        self.device_name = choice.get("name") or ("CPU" if self.device == "cpu" else self.device)
        self.preference_ignored = choice.get("preferenceIgnored") or ""
        self.hw_unusable = choice.get("unusable") or []

    def _clear_cache(self):
        try:
            if self.torch.cuda.is_available():
                self.torch.cuda.empty_cache()
        except Exception:
            pass

    def _make_svc(self, ckpt, cfg, dev):
        try:
            hardware._apply_torch_optimizations(self.torch, {"kind": "cuda" if str(dev).startswith("cuda") else ("cpu" if dev == "cpu" else str(dev))})
        except Exception:
            pass
        from inference.infer_tool import Svc
        return Svc(
            net_g_path=ckpt,
            config_path=cfg,
            device=dev,
            cluster_model_path="",
            nsf_hifigan_enhance=True,
        )

    def apply_preference(self, device=None, warm=False):
        """切换推理设备（auto / cuda:0 / cpu …）：校验 → 保存 → 重新探测 → 需要时卸载旧模型。"""
        with self._lock:
            if device is not None:
                hardware.set_preference(device)
            choice = hardware.pick_device(refresh=False)
            old_sel = self.device_id
            new_sel = choice.get("deviceId") or "cpu"
            changed = (new_sel != old_sel) or (choice.get("torchDevice") != self.device)
            self._apply_hw(choice)
            if changed:
                if self._svc is not None or self._model_id is not None:
                    print(f"[engine] 推理设备切换 {old_sel} → {new_sel}，释放旧模型", flush=True)
                self._svc = None
                self._model_id = None
                self.fallback = False
                self.fallback_reason = ""
                gc.collect()
                self._clear_cache()
            self.error = None
            if warm:
                try:
                    self.ensure_loaded()
                except Exception as e:
                    self.error = f"{type(e).__name__}: {e}"
            return self.status()

    @property
    def loaded(self):
        return self._svc is not None

    @property
    def current_model_id(self):
        return self._model_id

    def _entry(self, model_id):
        e = models.get_model(model_id or self._default_id)
        if not e:
            raise FileNotFoundError(f"找不到音色模型：{model_id}")
        return e

    def status(self):
        mid = self._model_id or self._default_id
        e = None
        try:
            e = models.get_model(mid)
        except Exception:
            pass
        return {
            "device": self.device,
            "deviceId": self.device_id,
            "deviceName": self.device_name,
            "fallback": bool(self.fallback),
            "fallbackReason": self.fallback_reason or None,
            "preferenceIgnored": self.preference_ignored or None,
            "unusable": self.hw_unusable,
            "loaded": self.loaded,
            "loading": bool(self._loading),
            "error": self.error,
            "modelId": mid,
            "model": {
                "id": mid,
                "name": (e or {}).get("name") or "MiaoOut",
                "dir": (e or {}).get("dir"),
                "checkpoint": (e or {}).get("checkpoint"),
                "step": (e or {}).get("step") or 0,
                "kind": (e or {}).get("kind"),
                "speaker": (e or {}).get("speaker"),
                "sampleRate": (e or {}).get("sampleRate") or 44100,
            },
            "loadTime": self.load_time,
        }

    # -------------------------------------------------------------- load
    def warmup(self, model_id=None):
        self._want = model_id or self._default_id
        try:
            self.ensure_loaded(self._want)
            return True
        except Exception as e:
            self.error = f"{type(e).__name__}: {e}"
            print("[engine] warmup failed:", self.error, flush=True)
            return False

    def unload(self):
        with self._lock:
            if self._svc is not None:
                self._svc = None
                self._model_id = None
                gc.collect()
                self._clear_cache()

    def ensure_loaded(self, model_id=None, progress=None):
        mid = model_id or self._default_id
        with self._lock:
            if self._svc is not None and self._model_id == mid:
                return self._svc
            e = self._entry(mid)
            ckpt = os.path.join(e["dir"], e["checkpoint"])
            cfg = e["config"]
            if not os.path.exists(ckpt):
                raise FileNotFoundError(f"找不到推理权重：{ckpt}")
            if not os.path.exists(cfg):
                raise FileNotFoundError(f"找不到模型配置：{cfg}")
            self._loading = True
            self._want = mid
            self.error = None
            try:
                if self._svc is not None or self._model_id is not None:
                    print(f"[engine] 切换模型 {self._model_id} → {mid}，释放旧模型", flush=True)
                    self._svc = None
                    self._model_id = None
                    gc.collect()
                    self._clear_cache()
                if progress:
                    progress(f"加载音色模型 {e['name']}…")
                t0 = time.time()
                dev = self.device
                svc = None
                try:
                    svc = self._make_svc(ckpt, cfg, dev)
                except Exception as ex1:
                    if dev != "cpu":
                        msg = f"{type(ex1).__name__}: {str(ex1)[:300]}"
                        print(f"[engine] 设备 {dev} 初始化失败，回退 CPU：{msg}", flush=True)
                        self._clear_cache()
                        self.fallback = True
                        self.fallback_reason = msg
                        self.device = "cpu"
                        self.device_id = "cpu"
                        self.device_name = "CPU（回退）"
                        svc = self._make_svc(ckpt, cfg, "cpu")
                    else:
                        raise
                self._svc = svc
                self._model_id = mid
                self._spk = e.get("speaker") or None
                self.load_time = round(time.time() - t0, 2)
                print(f"[engine] 模型 {e['name']} 已加载（{e['checkpoint']}，{self.load_time}s，{self.device}）", flush=True)
                return svc
            except Exception as ex:
                self.error = f"{type(ex).__name__}: {ex}"
                self._svc = None
                self._model_id = None
                raise
            finally:
                self._loading = False

    def _resolve_spk(self, svc, model_id, speaker=None):
        want = speaker
        if not want:
            e = models.get_model(model_id or self._model_id or self._default_id)
            want = (e or {}).get("speaker")
        try:
            spks = dict(getattr(svc, "spk2id", {}) or {})
        except Exception:
            spks = {}
        if not spks:
            return want or ""
        if want in spks:
            return want
        return next(iter(spks.keys()))

    # -------------------------------------------------------------- convert
    def convert(self, src_wav, dst_wav, model_id=None, speaker=None, tran=0, noice_scale=0.05, progress=None):
        """导唱 wav → 目标音色 wav，返回时长（秒）。"""
        mid = model_id or self._default_id
        with self._lock:
            svc = self.ensure_loaded(mid, progress=progress)
            spk = self._resolve_spk(svc, mid, speaker)
            if progress:
                progress("换声推理（保留原演唱的音高与节奏）")
            t0 = time.time()
            try:
                ctxm = self.torch.inference_mode() if hasattr(self.torch, "inference_mode") else self.torch.no_grad()
                with ctxm:
                    audio = svc.slice_inference(
                        raw_audio_path=src_wav,
                        spk=spk,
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
            except Exception as ex:
                msg = f"{type(ex).__name__}: {ex}"
                if "out of memory" in msg.lower():
                    self._clear_cache()
                    raise RuntimeError(f"显存不足（CUDA OOM）：{msg[:200]}。请在「设置中心 → 引擎与合成 → 推理设备」切换为 CPU，或关闭其他占用显存的程序后重试。") from ex
                raise
            audio = np.asarray(audio, dtype=np.float32)
            rms = float(np.sqrt(np.mean(audio.astype(np.float64) ** 2) + 1e-12))
            if rms > 1e-5:
                target = 0.125
                if rms < 0.02 or rms > 0.35:
                    audio = audio * (target / rms)
            pk = float(np.max(np.abs(audio))) if len(audio) else 0.0
            if pk > 0.95:
                audio = audio * (0.95 / pk)
            sr = int(getattr(svc, "target_sample", 44100))
            # 输出立体声，方便后续统一效果链与混音
            st = np.stack([audio, audio], axis=1) if audio.ndim == 1 else audio
            sf.write(dst_wav, st.astype(np.float32), sr, subtype="PCM_16")
            try:
                svc.clear_empty()
            except Exception:
                pass
            dur = len(audio) / sr
            self._clear_cache()
            print(f"[engine] 换声完成 {os.path.basename(dst_wav)} {dur:.2f}s（{spk}，用时 {time.time() - t0:.1f}s）", flush=True)
            return dur


# 兼容旧引用
MiaoEngine = VoiceEngine
