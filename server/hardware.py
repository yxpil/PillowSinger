# -*- coding: utf-8 -*-
"""硬件能力探测与推理设备选择（v0.9）。

- 探测 CPU（型号 / 线程 / 指令集 / 内存）、NVIDIA CUDA、AMD ROCm、Intel XPU、Apple MPS、
  NPU（Intel AI Boost / AMD XDNA 等）与 DirectML。
- 每个设备都给出 `usable` 与 `reason`：**不能用于换声推理的设备明确说明原因**。
- 通过 `work/engine_config.json` 保存用户选择的推理设备（"auto" 或具体设备 id）；不可用时自动回退。
- 同时应用常见的 PyTorch 推理优化（cuDNN benchmark / TF32 / CPU 线程数）。
"""
import ctypes
import json
import os
import platform
import subprocess
import sys
import time

from server import config

_CACHE = None
_PNP_CACHE = None

KIND_LABELS = {
    "cuda": "NVIDIA CUDA",
    "rocm": "AMD ROCm",
    "xpu": "Intel XPU",
    "mps": "Apple MPS",
    "npu": "NPU 神经网络加速器",
    "directml": "DirectML GPU",
    "cpu": "CPU",
}
_KIND_ORDER = ["cuda", "rocm", "xpu", "mps", "npu", "directml", "cpu"]


def pref_path():
    return os.path.join(config.WORK, "engine_config.json")


def _load_pref():
    try:
        with open(pref_path(), "r", encoding="utf-8") as f:
            d = json.load(f)
        if isinstance(d, dict):
            return d
    except Exception:
        pass
    return {"device": "auto"}


def _run(cmd, timeout=8):
    try:
        flags = getattr(subprocess, "CREATE_NO_WINDOW", 0) if sys.platform.startswith("win") else 0
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, creationflags=flags, errors="replace")
        return r.returncode, (r.stdout or "").strip(), (r.stderr or "").strip()
    except Exception as e:
        return -1, "", f"{type(e).__name__}: {e}"


def _nvidia_smi():
    """返回 ([{name, driver, vramMb}], err)。nvidia-smi 不可用时返回空列表。"""
    rc, out, err = _run(["nvidia-smi", "--query-gpu=name,driver_version,memory.total", "--format=csv,noheader,nounits"], timeout=6)
    gpus = []
    if rc == 0 and out:
        for line in out.splitlines():
            parts = [p.strip() for p in line.split(",")]
            if len(parts) >= 3:
                vram = None
                try:
                    vram = round(float(parts[2]) / 1024.0, 1)
                except Exception:
                    pass
                gpus.append({"name": parts[0], "driver": parts[1], "vramGb": vram})
    return gpus, (err if rc != 0 else "")


def _pnp_scan(refresh=False):
    """扫描 Windows PnP 设备名（找 NPU / AI Boost / GNA 等），结果缓存到 work/hardware_pnp.json。"""
    global _PNP_CACHE
    if _PNP_CACHE is not None and not refresh:
        return _PNP_CACHE
    cache_path = os.path.join(config.WORK, "hardware_pnp.json")
    if not refresh and os.path.exists(cache_path):
        try:
            with open(cache_path, "r", encoding="utf-8") as f:
                d = json.load(f)
            if isinstance(d, dict) and isinstance(d.get("items"), list):
                _PNP_CACHE = d["items"]
                return _PNP_CACHE
        except Exception:
            pass
    items = []
    if sys.platform.startswith("win"):
        ps = ("Get-CimInstance Win32_PnPEntity | Where-Object { $_.Name -match '\\bNPU\\b|AI Boost|Neural|XDNA|GNA' } "
              "| Select-Object -First 12 -ExpandProperty Name")
        rc, out, _ = _run(["powershell", "-NoProfile", "-NonInteractive", "-Command", ps], timeout=15)
        if rc == 0 and out:
            items = sorted(set(x.strip() for x in out.splitlines() if x.strip()))
    _PNP_CACHE = items
    try:
        os.makedirs(config.WORK, exist_ok=True)
        with open(cache_path, "w", encoding="utf-8") as f:
            json.dump({"items": items, "at": time.time()}, f, ensure_ascii=False)
    except Exception:
        pass
    return items


def _cpu_name():
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r"HARDWARE\DESCRIPTION\System\CentralProcessor\0") as k:
            v, _ = winreg.QueryValueEx(k, "ProcessorNameString")
            return str(v).strip()
    except Exception:
        return platform.processor() or platform.machine() or "CPU"


def _mem_gb():
    try:
        class _MS(ctypes.Structure):
            _fields_ = [("dwLength", ctypes.c_ulong), ("dwMemoryLoad", ctypes.c_ulong),
                        ("ullTotalPhys", ctypes.c_ulonglong), ("ullAvailPhys", ctypes.c_ulonglong),
                        ("ullTotalPageFile", ctypes.c_ulonglong), ("ullAvailPageFile", ctypes.c_ulonglong),
                        ("ullTotalVirtual", ctypes.c_ulonglong), ("ullAvailVirtual", ctypes.c_ulonglong),
                        ("ullAvailExtendedVirtual", ctypes.c_ulonglong)]
        m = _MS()
        m.dwLength = ctypes.sizeof(_MS)
        if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m)):
            return round(m.ullTotalPhys / 1024.0 ** 3, 1)
    except Exception:
        pass
    try:
        with open("/proc/meminfo", "r") as f:
            for line in f:
                if line.startswith("MemTotal:"):
                    return round(int(line.split()[1]) / 1024.0 ** 2, 1)
    except Exception:
        pass
    return None


def _dev(id_, kind, name, available, usable, reason="", **kw):
    d = {"id": id_, "kind": kind, "kindLabel": KIND_LABELS.get(kind, kind), "name": name,
         "available": bool(available), "usable": bool(usable), "selected": False,
         "reason": reason or "", "note": ""}
    d.update(kw)
    return d


def _torch_import():
    try:
        import torch
        return torch, None
    except Exception as e:
        return None, f"{type(e).__name__}: {e}"


def _apply_torch_optimizations(torch, chosen):
    """应用常见推理优化，返回已应用的优化项列表（失败项静默跳过）。"""
    opts = []
    if torch is None:
        return opts
    try:
        kind = (chosen or {}).get("kind")
        if kind in ("cuda", "rocm") and torch.cuda.is_available():
            try:
                torch.backends.cudnn.benchmark = True
                opts.append("cuDNN benchmark")
            except Exception:
                pass
            try:
                torch.backends.cudnn.allow_tf32 = True
                torch.backends.cuda.matmul.allow_tf32 = True
                opts.append("TF32 矩阵/卷积")
            except Exception:
                pass
            try:
                torch.set_float32_matmul_precision("high")
            except Exception:
                pass
        elif kind == "cpu" or chosen is None:
            try:
                n = max(1, min(int(os.cpu_count() or 4), 16))
                torch.set_num_threads(n)
                opts.append(f"CPU 线程数 {n}")
            except Exception:
                pass
            try:
                torch.set_num_interop_threads(1)
            except Exception:
                pass
    except Exception:
        pass
    return opts


def _probe_cuda(torch, torch_ver, cuda_ver, hip_ver, nv_gpus, nv_err):
    devs = []
    if torch is None:
        return [_dev("cuda", "cuda", "NVIDIA CUDA GPU", False, False, f"PyTorch 未安装或无法导入（{_torch_import()[1]}），CUDA / CPU 推理均不可用。")]
    hip_build = bool(hip_ver)
    kind = "rocm" if hip_build else "cuda"
    rt = f"ROCm {hip_ver}" if hip_build else f"CUDA {cuda_ver}"
    if not hip_build and cuda_ver is None:
        # CPU 版 PyTorch
        if nv_gpus:
            g = nv_gpus[0]
            devs.append(_dev("cuda:0", "cuda", g["name"], True, False,
                             f"当前安装的是 CPU 版 PyTorch（torch {torch_ver}，未编译 CUDA 支持），无法调用 NVIDIA 显卡「{g['name']}」（驱动 {g['driver']}，显存 {g.get('vramGb') or '?'} GB）；"
                             f"请安装与驱动匹配的 CUDA 版 PyTorch，或继续使用 CPU 推理（速度较慢）。",
                             vramGb=g.get("vramGb"), driver=g.get("driver")))
        else:
            devs.append(_dev("cuda", "cuda", "NVIDIA CUDA GPU", False, False,
                             f"未检测到 NVIDIA 显卡或驱动（nvidia-smi 不可用{f'：{nv_err[:80]}' if nv_err else ''}）；"
                             f"NVIDIA 显卡请安装最新驱动与 CUDA 版 PyTorch，否则使用 CPU 推理。"))
        return devs
    try:
        avail = bool(torch.cuda.is_available())
    except Exception as e:
        avail = False
        nv_err = f"{type(e).__name__}: {e}"
    if not avail:
        if nv_gpus:
            reason = (f"检测到 NVIDIA 显卡「{nv_gpus[0]['name']}」（驱动 {nv_gpus[0]['driver']}），但 PyTorch（{rt}）无法初始化 CUDA："
                      f"可能驱动版本过旧、显卡被其他进程独占，或缺少 CUDA 运行时库；将回退到 CPU 推理。")
        else:
            reason = f"PyTorch 为 {rt} 构建，但未检测到可用的 NVIDIA 显卡或驱动（nvidia-smi 不可用）；将回退到 CPU 推理。"
        devs.append(_dev("cuda", kind, "NVIDIA GPU" if not hip_build else "AMD GPU (ROCm)", False, False, reason))
        return devs
    try:
        cnt = int(torch.cuda.device_count())
    except Exception:
        cnt = 0
    if cnt <= 0:
        devs.append(_dev("cuda", kind, "NVIDIA GPU", False, False, f"{rt} 可用但未检测到任何 GPU 设备。"))
        return devs
    for i in range(cnt):
        try:
            name = torch.cuda.get_device_name(i)
            props = torch.cuda.get_device_properties(i)
            major, minor = int(props.major), int(props.minor)
            vram = round(props.total_memory / 1024.0 ** 3, 1)
        except Exception as e:
            devs.append(_dev(f"cuda:{i}", kind, f"GPU {i}", False, False, f"读取显卡信息失败：{type(e).__name__}: {str(e)[:120]}"))
            continue
        usable, reason, detail = True, "", ""
        try:
            x = torch.ones((16, 16), device=f"cuda:{i}")
            _ = float((x @ x).sum().item())
        except Exception as e:
            usable = False
            detail = f"{type(e).__name__}: {str(e)[:200]}"
            low = detail.lower()
            if "no kernel image" in low or "not compiled" in low:
                reason = (f"显卡「{name}」计算能力 sm_{major}{minor} 不在当前 PyTorch（{rt}）支持的内核架构列表内："
                          f"请安装支持该架构的 PyTorch / CUDA 版本（例如 Blackwell 架构需要 CUDA 12.8+ 的 cu128 构建），否则回退 CPU。")
            elif "out of memory" in low:
                reason = f"显卡「{name}」显存不足（共 {vram} GB），无法创建基础张量：请关闭占用显存的程序后重试，或改用 CPU。"
            else:
                reason = f"显卡「{name}」CUDA 自检失败：{detail}；请更新显卡驱动或重装匹配的 PyTorch，否则回退 CPU。"
        devs.append(_dev(f"cuda:{i}", kind, name, True, usable, reason,
                         vramGb=vram, compute=f"sm_{major}{minor}", detail=detail,
                         note="" if not usable else f"{rt} · cuDNN {getattr(torch.backends.cudnn, 'version', lambda: None)() if hasattr(torch, 'backends') and hasattr(torch.backends, 'cudnn') else '?'}"))
    return devs


def _probe_xpu(torch, torch_ver):
    xpu = getattr(torch, "xpu", None) if torch is not None else None
    if xpu is None:
        return [_dev("xpu", "xpu", "Intel GPU (XPU)", False, False,
                     f"当前 PyTorch {torch_ver or ''} 不包含 XPU 后端（Intel Arc / 核显推理需要 XPU 版 PyTorch 或 Intel Extension for PyTorch）；无法作为推理设备，请使用 CUDA 或 CPU。")]
    try:
        ok = bool(xpu.is_available())
    except Exception as e:
        ok = False
    if not ok:
        return [_dev("xpu", "xpu", "Intel GPU (XPU)", False, False,
                     f"当前 PyTorch {torch_ver} 未启用 Intel XPU 后端或未检测到受支持的 Intel GPU（需要 XPU 版 PyTorch / IPEX）；无法作为推理设备。")]
    devs = []
    try:
        cnt = int(xpu.device_count())
    except Exception:
        cnt = 0
    for i in range(max(cnt, 1)):
        did = f"xpu:{i}"
        name = f"Intel GPU {i}"
        try:
            p = xpu.get_device_properties(i)
            name = getattr(p, "name", name) or name
        except Exception:
            pass
        try:
            x = torch.ones((8, 8), device=did)
            _ = float((x @ x).sum().item())
            devs.append(_dev(did, "xpu", name, True, False,
                             "已检测到 Intel XPU 且 PyTorch XPU 后端可用，但当前换声管线（MOREVits / so-vits-svc 的 rmvpe 音高提取与 NSF-HiFiGAN 声码器）"
                             "仅实现了 CUDA / CPU 路径，未适配 XPU 算子，因此暂不能用于推理；请选择 CUDA GPU 或 CPU。",
                             note="Intel XPU 自检通过（运行时可用，管线未适配）"))
        except Exception as e:
            devs.append(_dev(did, "xpu", name, True, False, f"Intel XPU 自检失败：{type(e).__name__}: {str(e)[:160]}；该设备无法用于推理，请使用 CUDA 或 CPU。"))
    return devs


def _probe_mps(torch):
    if sys.platform == "darwin":
        mps = getattr(getattr(torch, "backends", None), "mps", None)
        if mps is not None:
            try:
                if mps.is_available():
                    try:
                        x = torch.ones((8, 8), device="mps")
                        _ = float((x @ x).sum().item())
                        return [_dev("mps", "mps", "Apple Silicon GPU (MPS)", True, False,
                                     "已检测到 Apple MPS 且 Metal 自检通过，但当前换声管线（MOREVits / so-vits-svc）部分算子仅支持 CUDA / CPU，"
                                     "在 MPS 上可能导致结果异常或报错，暂不作为推理设备；请使用 CPU（M 系列 CPU 推理速度尚可）。",
                                     note="Metal 自检通过（管线未完全适配）")]
                    except Exception as e:
                        return [_dev("mps", "mps", "Apple Silicon GPU (MPS)", True, False, f"Apple MPS 自检失败：{type(e).__name__}: {str(e)[:160]}")]
            except Exception:
                pass
        return [_dev("mps", "mps", "Apple Silicon GPU (MPS)", False, False, "Apple MPS 不可用：需要 Apple Silicon（M 系列）芯片且当前 PyTorch 启用 MPS 后端。")]
    return [_dev("mps", "mps", "Apple Metal (MPS)", False, False,
                 f"Apple MPS 仅支持 macOS + Apple Silicon（M 系列芯片），当前系统为 {platform.system()} {platform.machine()}，不可用。")]


def _probe_npu(torch, torch_ver, cuda_ver, pnp):
    import re as _re
    _npu_re = _re.compile(r"\bnpu\b|ai boost|neural|xdna", _re.I)
    names = [x for x in pnp if _npu_re.search(x)]
    gna = [x for x in pnp if "gna" in x.lower() and "scoring" in x.lower()]
    if torch is not None:
        try:
            import torch_npu  # type: ignore  # noqa: F401
            if hasattr(torch, "npu") and torch.npu.is_available():
                try:
                    cnt = int(torch.npu.device_count())
                    devs = []
                    for i in range(max(cnt, 1)):
                        did = f"npu:{i}"
                        try:
                            x = torch.ones((8, 8), device=did)
                            _ = float((x @ x).sum().item())
                            devs.append(_dev(did, "npu", f"Ascend NPU {i}", True, False,
                                             "已检测到昇腾 NPU（torch_npu 可用），但当前换声管线依赖的 rmvpe 音高提取 / NSF-HiFiGAN 声码器算子没有 NPU 实现，"
                                             "暂不能用于推理；请使用 CUDA GPU 或 CPU。",
                                             note="torch_npu 自检通过（管线未适配）"))
                        except Exception as e:
                            devs.append(_dev(did, "npu", f"Ascend NPU {i}", True, False, f"NPU 自检失败：{type(e).__name__}: {str(e)[:160]}"))
                    if devs:
                        return devs
                except Exception:
                    pass
        except Exception:
            pass
    hw = names[0] if names else None
    if hw:
        reason = (f"检测到「{hw}」硬件，但当前 PyTorch {torch_ver or ''}（{'CUDA ' + cuda_ver if cuda_ver else '未启用 CUDA'}）没有 NPU 后端"
                  f"（未安装 torch_npu / OpenVINO 等 NPU 运行时）；MOREVits / so-vits-svc 换声依赖的卷积与自定义算子也没有 NPU 实现，"
                  f"因此该设备不能用于本次换声推理，请改用 CUDA GPU 或 CPU。")
        return [_dev("npu", "npu", hw, True, False, reason,
                     note=(f"另检测到 {', '.join(gna)}" if gna else ""))]
    reason = ("未检测到 NPU 硬件（如 Intel AI Boost / AMD XDNA）；即使在带 NPU 的机器上，也需要 NPU 版推理运行时与算子支持，"
              "当前版本不支持 NPU 推理，请使用 CUDA GPU 或 CPU。")
    return [_dev("npu", "npu", "NPU 神经网络加速器", False, False, reason)]


def _probe_directml():
    if not sys.platform.startswith("win"):
        return [_dev("directml", "directml", "DirectML GPU", False, False,
                     f"DirectML 仅支持 Windows，当前系统为 {platform.system()}，不可用；请使用 CUDA GPU 或 CPU。")]
    try:
        import torch_directml  # type: ignore  # noqa: F401
        try:
            ok = bool(torch_directml.is_available()) and int(torch_directml.device_count()) > 0
        except Exception:
            ok = False
        if ok:
            return [_dev("directml", "directml", "DirectML GPU", True, False,
                         "已安装 torch-directml，但 MOREVits 换声管线（rmvpe 音高提取、NSF-HiFiGAN 声码器等）含部分 CUDA 专用 / 不受 DirectML 支持的算子，"
                         "默认不作为推理设备；请使用 CUDA GPU 或 CPU。")]
        return [_dev("directml", "directml", "DirectML GPU", False, False,
                     "torch-directml 不可用（未检测到受支持的 GPU）；DirectML 推理当前不受支持，请使用 CUDA GPU 或 CPU。")]
    except Exception:
        return [_dev("directml", "directml", "DirectML GPU", False, False,
                     "未安装 torch-directml；且换声管线对 DirectML 算子兼容性不足，当前不支持 DirectML 推理，请使用 CUDA GPU 或 CPU。")]


def detect(refresh=False):
    """探测全部计算设备。结果在进程内缓存，refresh=True 重新扫描。"""
    global _CACHE
    if _CACHE is not None and not refresh:
        return _CACHE
    torch, terr = _torch_import()
    torch_ver = None
    cuda_ver = None
    hip_ver = None
    cudnn_ver = None
    if torch is not None:
        tv = getattr(torch, "version", None)
        torch_ver = getattr(torch, "__version__", None)
        cuda_ver = getattr(tv, "cuda", None) if tv else None
        hip_ver = getattr(tv, "hip", None) if tv else None
        try:
            cudnn_ver = torch.backends.cudnn.version()
        except Exception:
            cudnn_ver = None
    nv_gpus, nv_err = _nvidia_smi()
    pnp = _pnp_scan(refresh)

    devices = []
    devices += _probe_cuda(torch, torch_ver, cuda_ver, hip_ver, nv_gpus, nv_err)
    devices += _probe_xpu(torch, torch_ver)
    devices += _probe_mps(torch)
    devices += _probe_npu(torch, torch_ver, cuda_ver, pnp)
    devices += _probe_directml()

    cores = int(os.cpu_count() or 1)
    cname = _cpu_name()
    cap = ""
    if torch is not None:
        try:
            cap = str(torch.backends.cpu.get_cpu_capability())
        except Exception:
            cap = ""
    cpu_notes = [x for x in (cap, f"{cores} 线程", f"内存 {_mem_gb()} GB" if _mem_gb() else "") if x]
    if torch is None:
        devices.append(_dev("cpu", "cpu", f"{cname}（{cores} 线程）", True, False, f"PyTorch 无法导入（{terr}），CPU 也无法推理。"))
    else:
        usable = True
        reason = ""
        if cores < 4:
            reason = f"CPU 线程数较少（{cores}），换声推理会非常慢；建议使用支持 CUDA 的 NVIDIA 显卡。"
        devices.append(_dev("cpu", "cpu", f"{cname}（{cores} 线程）", True, usable, reason,
                            capability=cap, note=" · ".join(cpu_notes) + " · CPU 推理比 GPU 慢约 5–15 倍"))

    # 排序：可用设备按优先级排列
    devices.sort(key=lambda d: (_KIND_ORDER.index(d["kind"]) if d["kind"] in _KIND_ORDER else 99))

    pref = _load_pref()
    preference = str(pref.get("device") or "auto")
    chosen = None
    pref_ignored = ""
    if preference != "auto":
        m = _match_device(devices, preference)
        if m is not None and m.get("usable"):
            chosen = m
        else:
            why = (m or {}).get("reason") or f"未找到设备 {preference}"
            pref_ignored = f"已保存的推理设备「{preference}」当前不可用：{why} 已自动回退到可用设备。"
    if chosen is None:
        for d in devices:
            if d.get("usable"):
                chosen = d
                break
    for d in devices:
        d["selected"] = bool(chosen and d["id"] == chosen["id"])
    opts = _apply_torch_optimizations(torch, chosen)
    usable_chain = [d["id"] for d in devices if d.get("usable")]
    res = {
        "ok": True,
        "at": time.time(),
        "platform": f"{platform.system()} {platform.release()} ({platform.machine()})",
        "python": platform.python_version(),
        "torch": torch_ver,
        "torchCuda": cuda_ver,
        "torchHip": hip_ver,
        "cudnn": cudnn_ver,
        "cpu": {"name": cname, "threads": cores, "capability": cap, "memGb": _mem_gb()},
        "devices": devices,
        "preference": preference,
        "selected": chosen["id"] if chosen else None,
        "selectedKind": chosen["kind"] if chosen else None,
        "selectedName": chosen["name"] if chosen else None,
        "selectedLabel": (chosen.get("kindLabel") if chosen else None),
        "torchDevice": "cpu" if (not chosen or chosen["kind"] == "cpu") else ("cuda" if chosen["kind"] in ("cuda", "rocm") else "cpu"),
        "fallbackChain": usable_chain,
        "preferenceIgnored": pref_ignored,
        "unusable": [{"id": d["id"], "kind": d["kind"], "name": d["name"], "reason": d["reason"]} for d in devices if not d.get("usable")],
        "optimizations": opts,
        "nvidiaSmi": nv_gpus,
        "pnp": pnp,
    }
    if chosen:
        res["summary"] = f"推理设备：{chosen['name']}（{chosen.get('kindLabel') or chosen['kind']}）"
    else:
        res["summary"] = "没有可用于推理的设备"
    _CACHE = res
    return res


def _match_device(devices, key):
    key = str(key or "").strip()
    if not key:
        return None
    low = key.lower()
    for d in devices:
        if d["id"].lower() == low:
            return d
    for d in devices:
        if d["kind"].lower() == low:
            return d
    if low in ("gpu", "cuda", "nvidia"):
        for d in devices:
            if d["kind"] in ("cuda", "rocm"):
                return d
    return None


def pick_device(refresh=False):
    d = detect(refresh=refresh)
    return {
        "deviceId": d["selected"], "kind": d["selectedKind"], "torchDevice": d["torchDevice"],
        "name": d["selectedName"], "preferenceIgnored": d.get("preferenceIgnored") or "",
        "unusable": d.get("unusable") or [], "summary": d.get("summary") or "",
    }


def set_preference(device, refresh=False):
    """保存推理设备偏好（"auto" 或设备 id / 类型）。设备不可用时抛出 ValueError 且不写入。"""
    key = str(device or "auto").strip() or "auto"
    d = detect(refresh=refresh)
    if key != "auto":
        m = _match_device(d["devices"], key)
        if m is None:
            raise ValueError(f"未知的推理设备：{key}")
        if not m.get("usable"):
            raise ValueError(f"设备「{m['name']}」（{m['id']}）不能用于换声推理：{m.get('reason') or '不可用'}")
        key = m["id"]
    os.makedirs(config.WORK, exist_ok=True)
    with open(pref_path(), "w", encoding="utf-8") as f:
        json.dump({"device": key, "updated": time.time()}, f, ensure_ascii=False, indent=1)
    global _CACHE
    _CACHE = None
    return detect(refresh=False)
