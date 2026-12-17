# -*- coding: utf-8 -*-
"""模型资源自动下载（安装包内不含模型，首次启动/缺失时自动补齐）。

来源：
- 魔搭 ModelScope：Yxpilow/MOREVits-44k-base 主模型 G_14000_infer.pth + config.json
- HF 镜像（hf-mirror.com）：HuBERT 内容编码器、RMVPE 音高模型

特性：断点续传（HTTP Range）、多来源回退、逐块进度、失败重试。
"""
import os
import threading
import time
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

MS = "https://modelscope.cn/models/Yxpilow/MOREVits-44k-base/resolve/master/"
HF = "https://hf-mirror.com/lj1995/VoiceConversionWebUI/resolve/main/"

# size 为服务端 total（字节），用于完整性校验；0 表示不校验长度
# optional=True：拿不到也不阻塞（缺 RMVPE 时换声自动回退 praat/PM 音高提取）
TARGETS = [
    {"id": "morevits-config", "label": "MOREVits 配置", "dest": "models/morevits-44k/config.json",
     "urls": [MS + "config.json"], "size": 0},
    {"id": "morevits-ckpt", "label": "MOREVits 44k 主模型", "dest": "models/morevits-44k/G_14000_infer.pth",
     "urls": [MS + "G_14000_infer.pth"], "size": 369539403},
    {"id": "hubert", "label": "HuBERT 内容编码器", "dest": "pretrain/checkpoint_best_legacy_500.pt",
     "urls": [HF + "hubert_base.pt"], "size": 189507909},
    # 魔搭仓库里放了 rmvpe.pt 就会自动补；HF 上的同名权重是缺 unet.tf 的旧版，装载会失败，故不采用
    {"id": "rmvpe", "label": "RMVPE 音高模型（可选）", "dest": "pretrain/rmvpe.pt",
     "urls": [MS + "rmvpe.pt"], "size": 0, "optional": True, "verify": "rmvpe"},
]

CHUNK = 1 << 20          # 1 MB
TIMEOUT = 30             # 单次连接超时（秒）
RETRY = 4                # 单个来源的重试次数
UA = "PillowSinger/0.14 (+https://github.com/yxpil/PillowSinger)"

_LOCK = threading.RLock()
_ITEMS = {}
_THREAD = None
_ERR = None
_T0 = 0.0


def _path(dest):
    return os.path.join(ROOT, dest.replace("/", os.sep))


def _size_of(p):
    try:
        return os.path.getsize(p)
    except OSError:
        return 0


def _is_done(t, p):
    """文件已就绪：有校验长度时按 99.9% 容差比对，否则只要非空。"""
    n = _size_of(p)
    if t["size"]:
        return n >= int(t["size"] * 0.999)
    return n > 0


def _verify(t, p):
    """可选目标的结构校验：RMVPE 需要 unet.tf 层，否则 E2E0 装载失败。"""
    if t.get("verify") != "rmvpe":
        return True
    try:
        import torch
        sd = torch.load(p, map_location="cpu", weights_only=False)
        sd = sd.get("model") if isinstance(sd, dict) and "model" in sd else sd
        return isinstance(sd, dict) and "unet.tf.layers.0.conv.0.weight" in sd
    except Exception:
        return False


def _fresh():
    """（重新）建立条目状态。"""
    items = {}
    for t in TARGETS:
        p = _path(t["dest"])
        done = _is_done(t, p)
        items[t["id"]] = {
            "id": t["id"], "label": t["label"], "dest": t["dest"], "urls": t["urls"],
            "optional": bool(t.get("optional")),
            "total": t["size"] or 0, "got": _size_of(p) if not done else (_size_of(p) or t["size"]),
            "state": "done" if done else "pending", "error": None,
        }
    return items


def _snapshot():
    with _LOCK:
        items = [dict(v) for v in _ITEMS.values()]
        running = bool(_THREAD and _THREAD.is_alive())
        err = _ERR
    known = [i for i in items if i["total"]]
    tot = sum(i["total"] for i in known)
    got = sum(min(i["got"], i["total"]) for i in known)
    done = 0
    need = 0
    for i in items:
        if i["state"] == "done":
            done += 1
            need += 1
        elif not i.get("optional"):
            need += 1
    return {
        "ok": bool(items) and done >= need,
        "running": running,
        "error": err,
        "totalBytes": tot,
        "gotBytes": got,
        "percent": round(100.0 * got / tot, 1) if tot else 0.0,
        "items": items,
    }


def status():
    if not _ITEMS:
        with _LOCK:
            _ITEMS.update(_fresh())
    return _snapshot()


def brief():
    """health 里用的精简视图。"""
    st = _snapshot() if _ITEMS else status()
    return {
        "ok": st["ok"], "running": st["running"], "percent": st["percent"], "error": st["error"],
        "items": [{k: i[k] for k in ("id", "label", "state", "got", "total", "error")} for i in st["items"]],
    }


def ready():
    """必需模型都已就绪（不触发下载）。"""
    return all(t.get("optional") or _is_done(t, _path(t["dest"])) for t in TARGETS)


def missing():
    return [t["label"] for t in TARGETS if not t.get("optional") and not _is_done(t, _path(t["dest"]))]


# ------------------------------------------------------------------ 下载
def _content_range_total(resp):
    cr = resp.headers.get("Content-Range") or ""
    if "/" in cr:
        tail = cr.rsplit("/", 1)[-1].strip()
        if tail.isdigit():
            return int(tail)
    cl = resp.headers.get("Content-Length") or ""
    return int(cl) if cl.isdigit() else 0


def _fetch(t, it):
    """单文件下载；多来源依次尝试。成功返回 True。"""
    dest = _path(t["dest"])
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    with _LOCK:
        it["state"] = "downloading"
        it["error"] = None
    for url in t["urls"]:
        for attempt in range(RETRY):
            have = _size_of(dest)
            if t["size"] and have >= t["size"]:
                break
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
            if have > 0:
                req.add_header("Range", "bytes=%d-" % have)
            try:
                with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
                    total = _content_range_total(resp)
                    if have > 0 and resp.status != 206:
                        # 服务端不支持续传：从头写
                        have = 0
                        mode = "wb"
                    else:
                        mode = "ab"
                    with _LOCK:
                        if total:
                            it["total"] = total
                        it["got"] = have
                    with open(dest, mode) as f:
                        while True:
                            buf = resp.read(CHUNK)
                            if not buf:
                                break
                            f.write(buf)
                            have += len(buf)
                            with _LOCK:
                                it["got"] = have
                # 本轮结束：长度达标即完成，否则继续重试（可能被截断）
                if not t["size"] or _size_of(dest) >= t["size"]:
                    break
            except urllib.error.HTTPError as ex:
                with _LOCK:
                    it["error"] = "HTTP %s" % ex.code
                if ex.code in (401, 403, 404):
                    break  # 该来源没有这个文件，直接换下一个
                time.sleep(1.5 * (attempt + 1))
            except (urllib.error.URLError, OSError, TimeoutError) as ex:
                with _LOCK:
                    it["error"] = "%s: %s" % (type(ex).__name__, str(ex)[:160])
                time.sleep(1.5 * (attempt + 1))
        if not t["size"] or _size_of(dest) >= t["size"]:
            break
        # 该来源没拿全：删掉重来，换下一个来源
        try:
            os.remove(dest)
        except OSError:
            pass
    ok = _is_done(t, dest)
    if ok and not _verify(t, dest):
        # 拿到了但结构不兼容（例如 HF 上缺 unet.tf 的旧版 RMVPE）：删掉，避免推理时装载失败
        try:
            os.remove(dest)
        except OSError:
            pass
        ok = False
        with _LOCK:
            it["error"] = "权重与当前模型结构不兼容"
    with _LOCK:
        it["state"] = "done" if ok else ("skip" if t.get("optional") else "error")
        it["got"] = _size_of(dest)
        if not ok and not it["error"]:
            it["error"] = "下载未完成"
    return ok


def _run(force):
    global _ERR
    try:
        if force:
            for t in TARGETS:
                p = _path(t["dest"])
                if _size_of(p) > 0 and not _is_done(t, p):
                    try:
                        os.remove(p)
                    except OSError:
                        pass
        with _LOCK:
            _ITEMS.clear()
            _ITEMS.update(_fresh())
        for t in TARGETS:
            with _LOCK:
                it = _ITEMS[t["id"]]
                skip = it["state"] == "done"
            if skip:
                continue
            ok = _fetch(t, it)
            if not ok and not t.get("optional"):
                with _LOCK:
                    _ERR = "「%s」下载失败，请检查网络后重试" % t["label"]
                return
        with _LOCK:
            _ERR = None
    finally:
        with _LOCK:
            globals()["_THREAD"] = None


def start(force=False):
    """开始下载（幂等：已在下载则直接返回状态）。"""
    global _THREAD, _ERR, _T0
    with _LOCK:
        if _THREAD and _THREAD.is_alive():
            return _snapshot()
        if not force and ready():
            with _LOCK:
                _ITEMS.clear()
                _ITEMS.update(_fresh())
            return _snapshot()
        _ERR = None
        _T0 = time.time()
        th = threading.Thread(target=_run, args=(force,), daemon=True, name="models-download")
        _THREAD = th
    th.start()
    return status()


def ensure_auto():
    """后端启动时调用：缺模型就后台补齐（可用 PILLOWSINGER_NO_AUTODOWNLOAD=1 关闭）。"""
    if os.environ.get("PILLOWSINGER_NO_AUTODOWNLOAD"):
        return None
    if ready():
        return None
    return start()


_F0_CHOICE = None


def f0_predictor():
    """换声用的音高提取器：RMVPE 权重齐全就用 rmvpe，否则回退 praat/PM（换声仍可用，仅音高线条略差）。"""
    global _F0_CHOICE
    if _F0_CHOICE is None:
        t = next(x for x in TARGETS if x["id"] == "rmvpe")
        p = _path(t["dest"])
        _F0_CHOICE = "rmvpe" if _is_done(t, p) and _verify(t, p) else "pm"
        print("[models] f0 predictor =", _F0_CHOICE, flush=True)
    return _F0_CHOICE
