# -*- coding: utf-8 -*-
"""音色模型注册表：内置 MiaoOut + 导入的 MOREVits / so-vits-svc (VITS) 模型 + .PLNP 音色包。"""
import hashlib
import json
import os
import re
import shutil
import stat
import time
import zipfile
from datetime import datetime

from server import config

BUILTIN_ID = "morevits-44k"
SAFE_EXTS = {".json", ".pth", ".pt", ".ckpt", ".npy", ".txt", ".yaml", ".yml", ".bin", ".safetensors", ".index", ".png", ".jpg", ".jpeg", ".md"}
KINDS = {"svc": "MOREVits (SVC)", "vits": "so-vits-svc (VITS)", "vits-tts": "VITS TTS（不支持唱歌）"}


def _load_json(path):
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def detect_kind(cfg):
    """根据 config.json 判断模型类型。"""
    m = cfg.get("model") or {}
    if "n_vocab" in m or "phoneme_id_map" in cfg:
        return "vits-tts"
    if any(k in m for k in ("use_conv_branch", "n_experts", "use_ngram_embed", "moe_top_k", "lookahead_steps")):
        return "svc"
    if any(k in m for k in ("speech_encoder", "ssl_dim", "gin_channels", "inter_channels")):
        return "vits"
    return "unknown"


def _pick_checkpoint(dirpath, prefer=None):
    cands = []
    try:
        names = os.listdir(dirpath)
    except Exception:
        return None
    if prefer and prefer in names:
        return prefer
    for f in names:
        if not f.lower().endswith((".pth", ".pt", ".ckpt")):
            continue
        if f.startswith("D_") or "discriminator" in f.lower() or f.lower().startswith("checkpoint_best"):
            # checkpoint_best_legacy_500.pt 等是底部 encoder，排除
            if f.startswith("D_") or "discriminator" in f.lower():
                continue
        digits = re.findall(r"(\d+)", f)
        step = int(digits[-1]) if digits else 0
        if f.startswith("G_") and f.endswith("_infer.pth"):
            score = (3, step)
        elif f.startswith("G_"):
            score = (2, step)
        elif f.lower().endswith((".pth", ".pt", ".ckpt")) and not f.startswith("D_"):
            score = (1, step)
        else:
            continue
        cands.append((score, f))
    if not cands:
        return None
    cands.sort()
    return cands[-1][1]


def entry_from_dir(dirpath, model_id=None):
    """读取目录里的模型元数据；不是合法歌声模型返回 None。"""
    cfg_path = os.path.join(dirpath, "config.json")
    meta_path = os.path.join(dirpath, "model.json")
    meta = {}
    if os.path.exists(meta_path):
        try:
            meta = _load_json(meta_path)
        except Exception:
            meta = {}
    if not os.path.exists(cfg_path):
        return None
    try:
        cfg = _load_json(cfg_path)
    except Exception:
        return None
    kind = meta.get("kind") or detect_kind(cfg)
    if kind not in ("svc", "vits"):
        return None
    ckpt = _pick_checkpoint(dirpath, meta.get("checkpoint"))
    if not ckpt:
        return None
    spk = cfg.get("spk") or {}
    speakers = list(spk.keys()) if isinstance(spk, dict) else []
    mid = model_id or meta.get("id") or os.path.basename(dirpath)
    step = 0
    digits = re.findall(r"(\d+)", ckpt)
    if digits:
        step = int(digits[-1])
    sr = int(((cfg.get("data") or {}).get("sampling_rate")) or 44100)
    name = meta.get("name") or ("MiaoOut" if mid == BUILTIN_ID else mid)
    return {
        "id": mid,
        "name": name,
        "kind": kind,
        "kindLabel": KINDS.get(kind, kind),
        "description": meta.get("description") or ("内置 MOREVits 14000 步音色（MiaoOut）" if mid == BUILTIN_ID else ""),
        "dir": dirpath,
        "relDir": config.rel(dirpath),
        "checkpoint": ckpt,
        "config": cfg_path,
        "speaker": meta.get("speaker") or (speakers[0] if speakers else ""),
        "speakers": speakers,
        "sampleRate": sr,
        "step": step,
        "builtin": (mid == BUILTIN_ID and os.path.abspath(dirpath) == os.path.abspath(os.path.join(config.MODELS_DIR, BUILTIN_ID))),
        "created": meta.get("created") or "",
        "cover": meta.get("cover") or "",
        "params": meta.get("params") or {},
    }


def public(entry):
    out = {k: v for k, v in entry.items() if k not in ("dir", "config")}
    out["coverUrl"] = f"/api/models/{entry['id']}/cover" if entry.get("cover") else ""
    return out


def list_models():
    res = []
    builtin_dir = os.path.join(config.MODELS_DIR, BUILTIN_ID)
    if os.path.isdir(builtin_dir):
        e = entry_from_dir(builtin_dir, BUILTIN_ID)
        if e:
            res.append(e)
    if os.path.isdir(config.VOICES_DIR):
        for name in sorted(os.listdir(config.VOICES_DIR)):
            d = os.path.join(config.VOICES_DIR, name)
            if not os.path.isdir(d):
                continue
            if name.startswith("."):
                # 删除隔离区（.trash-*）：顺带尽力清掉
                if name.startswith(".trash-"):
                    _rmtree_force(d, tries=1)
                continue
            e = entry_from_dir(d, name)
            if e:
                res.append(e)
    return res


def get_model(model_id):
    if not model_id:
        model_id = BUILTIN_ID
    if model_id == BUILTIN_ID:
        d = os.path.join(config.MODELS_DIR, BUILTIN_ID)
        if os.path.isdir(d):
            e = entry_from_dir(d, BUILTIN_ID)
            if e:
                return e
    d = os.path.join(config.VOICES_DIR, re.sub(r"[^A-Za-z0-9_.-]", "", model_id))
    if os.path.isdir(d):
        return entry_from_dir(d, model_id)
    return None


def _safe_extract_name(name):
    name = name.replace("\\", "/")
    parts = [p for p in name.split("/") if p not in ("", ".", "..")]
    if not parts or any(p.startswith(".") for p in parts if p == ".."):
        return None
    if ".." in parts:
        return None
    return "/".join(parts)


def _rmtree_force(path, tries=6):
    """尽量彻底删除目录：处理只读文件，Windows 上文件被占用时短暂重试。返回是否已删除。"""
    if not os.path.exists(path):
        return True

    def _onerr(func, p, _exc):
        try:
            os.chmod(p, stat.S_IWRITE | stat.S_IREAD)
            func(p)
        except Exception:
            pass

    for i in range(max(1, tries)):
        try:
            shutil.rmtree(path, onerror=_onerr)
        except Exception:
            pass
        if not os.path.exists(path):
            return True
        time.sleep(0.12 * (i + 1))
    return not os.path.exists(path)


def _unique_dir(base):
    base = re.sub(r"[^A-Za-z0-9_-]", "", base)[:40] or ("voice-" + hashlib.md5(str(time.time()).encode()).hexdigest()[:8])
    cand = base
    k = 2
    while cand == BUILTIN_ID or os.path.exists(os.path.join(config.VOICES_DIR, cand)):
        p = os.path.join(config.VOICES_DIR, cand)
        # 之前删除失败残留的无效目录（缺少有效权重/配置）：清掉后复用该 id，避免出现 VITS-2 这类后缀
        if cand != BUILTIN_ID and entry_from_dir(p, cand) is None and _rmtree_force(p, tries=2):
            return cand
        # 不能与内置模型（models/<BUILTIN_ID>）撞 id，否则导入的 .PLNP 会与内置音色重名
        cand = f"{base}-{k}"
        k += 1
    return cand


def _validate_cfg_bytes(data, label="config.json"):
    try:
        cfg = json.loads(data.decode("utf-8"))
    except Exception as e:
        raise ValueError(f"{label} 不是合法 JSON：{e}")
    kind = detect_kind(cfg)
    if kind not in ("svc", "vits"):
        if kind == "vits-tts":
            raise ValueError("这是 VITS 语音合成(TTS)模型，不能用于歌声转换；请导入 so-vits-svc (VITS) 或 MOREVits 歌声模型")
        raise ValueError("无法识别的模型配置（既不是 MOREVits / so-vits-svc，也不是 VITS 歌声模型）")
    return cfg, kind


def _install_files(entries, name=None, description="", speaker=None, kind_hint=None):
    """entries: list of (filename, bytes)。自动识别 config.json + 权重。"""
    cfg_pair = None
    ckpt_pair = None
    others = []
    for fn, data in entries:
        base = os.path.basename(fn.replace("\\", "/"))
        low = base.lower()
        if low.endswith(".json"):
            try:
                j = json.loads(data.decode("utf-8"))
            except Exception:
                continue
            if isinstance(j, dict) and ("model" in j and ("spk" in j or "data" in j)) and ("speech_encoder" in (j.get("model") or {}) or "ssl_dim" in (j.get("model") or {}) or "n_vocab" in (j.get("model") or {}) or "use_conv_branch" in (j.get("model") or {})):
                if cfg_pair is None or low == "config.json":
                    cfg_pair = (base, data)
                continue
        if low.endswith((".pth", ".pt", ".ckpt", ".safetensors")):
            if base.startswith("D_") or "discriminator" in low:
                continue
            ckpt_pair = (base, data)
            continue
        if os.path.splitext(low)[1] in SAFE_EXTS:
            others.append((base, data))
    if not cfg_pair:
        raise ValueError("缺少模型配置：请同时上传 config.json 与权重文件，或直接导入 .PLNP 音色包")
    if not ckpt_pair:
        raise ValueError("缺少模型权重：请上传 .pth 权重文件（如 G_10000_infer.pth），或直接导入 .PLNP 音色包")
    cfg, kind = _validate_cfg_bytes(cfg_pair[1], cfg_pair[0])
    if kind_hint in ("svc", "vits") and kind_hint != kind:
        kind = kind_hint
    spk = cfg.get("spk") or {}
    speakers = list(spk.keys()) if isinstance(spk, dict) else []
    mid = _unique_dir(name or os.path.splitext(os.path.basename(ckpt_pair[0]))[0])
    d = os.path.join(config.VOICES_DIR, mid)
    os.makedirs(d, exist_ok=True)
    try:
        with open(os.path.join(d, "config.json"), "wb") as f:
            f.write(cfg_pair[1])
        with open(os.path.join(d, ckpt_pair[0]), "wb") as f:
            f.write(ckpt_pair[1])
        for base, data in others:
            if base == "config.json":
                continue
            with open(os.path.join(d, base), "wb") as f:
                f.write(data)
        meta = {
            "id": mid,
            "name": name or mid,
            "kind": kind,
            "description": description or "",
            "checkpoint": ckpt_pair[0],
            "speaker": speaker or (speakers[0] if speakers else ""),
            "created": datetime.now().isoformat(timespec="seconds"),
        }
        with open(os.path.join(d, "model.json"), "w", encoding="utf-8") as f:
            json.dump(meta, f, ensure_ascii=False, indent=2)
        e = entry_from_dir(d, mid)
        if not e:
            raise ValueError("模型安装后校验失败")
        return e
    except Exception:
        shutil.rmtree(d, ignore_errors=True)
        raise


def install_plnp_bytes(data, name=None, description="", speaker=None, kind_hint=None):
    import io
    try:
        z = zipfile.ZipFile(io.BytesIO(data))
    except Exception as e:
        raise ValueError("不是合法的 .PLNP 压缩包")
    if "manifest.json" not in z.namelist():
        raise ValueError(".PLNP 包缺少 manifest.json")
    man = json.loads(z.read("manifest.json").decode("utf-8"))
    if man.get("format") not in (None, config.PLNP_FORMAT):
        raise ValueError("不是 PillowSinger 音色包（format 字段不符）")
    files = {}
    cover_name = None
    for n in z.namelist():
        if n.endswith("/"):
            continue
        sn = _safe_extract_name(n)
        if not sn:
            continue
        if sn == "manifest.json":
            continue
        if sn.startswith("model/"):
            rel = sn[len("model/"):]
            if "/" in rel:
                # 保留子目录为扁平文件名有冲突风险：这里只保留文件名
                rel = rel.replace("/", "__")
            ext = os.path.splitext(rel)[1].lower()
            if ext in SAFE_EXTS or rel == "model.json":
                files[rel] = z.read(n)
        elif sn.startswith("cover."):
            cover_name = sn
    cfg_entry = None
    ckpt_entry = None
    for rel, blob in files.items():
        low = rel.lower()
        if low == "config.json" or (low.endswith(".json") and cfg_entry is None):
            try:
                j = json.loads(blob.decode("utf-8"))
                if isinstance(j, dict) and "model" in j and "spk" in j:
                    cfg_entry = (rel, blob)
            except Exception:
                pass
        if low.endswith((".pth", ".pt", ".ckpt", ".safetensors")) and not rel.startswith("D_"):
            ckpt_entry = (rel, blob)
    if not cfg_entry or not ckpt_entry:
        raise ValueError(".PLNP 包内容不完整（缺少 config.json 或权重文件）")
    cfg, kind = _validate_cfg_bytes(cfg_entry[1], cfg_entry[0])
    speakers = list((cfg.get("spk") or {}).keys())
    want_id = man.get("id") or "voice"
    mid = _unique_dir(want_id)
    d = os.path.join(config.VOICES_DIR, mid)
    os.makedirs(d, exist_ok=True)
    try:
        for rel, blob in files.items():
            if rel == "model.json":
                continue
            safe = re.sub(r"[^A-Za-z0-9_.\-\u4e00-\u9fff]", "_", rel)
            with open(os.path.join(d, safe), "wb") as f:
                f.write(blob)
        if cover_name and cover_name in z.namelist():
            with open(os.path.join(d, "cover" + os.path.splitext(cover_name)[1].lower()), "wb") as f:
                f.write(z.read(cover_name))
        kind = man.get("kind") if man.get("kind") in ("svc", "vits") else kind
        if kind_hint in ("svc", "vits"):
            kind = kind_hint
        meta = {
            "id": mid,
            "name": (str(name).strip() if name else "") or man.get("name") or mid,
            "kind": kind,
            "description": (str(description).strip() if description else "") or man.get("description") or "",
            "checkpoint": os.path.basename(ckpt_entry[0]),
            "speaker": (str(speaker).strip() if speaker else "") or man.get("speaker") or (speakers[0] if speakers else ""),
            "cover": ("cover" + os.path.splitext(cover_name)[1].lower()) if cover_name else "",
            "created": datetime.now().isoformat(timespec="seconds"),
            "source": "PLNP",
        }
        with open(os.path.join(d, "model.json"), "w", encoding="utf-8") as f:
            json.dump(meta, f, ensure_ascii=False, indent=2)
        e = entry_from_dir(d, mid)
        if not e:
            raise ValueError(".PLNP 安装后校验失败（找不到有效权重）")
        return e
    except Exception:
        shutil.rmtree(d, ignore_errors=True)
        raise


def install_uploaded(files, name=None, description="", speaker=None, kind_hint=None):
    """files: list of (filename, bytes)。单文件 .PLNP 或（config.json + pth）集合。"""
    if not files:
        raise ValueError("没有收到文件")
    if len(files) == 1 and files[0][0].lower().endswith(".plnp"):
        return install_plnp_bytes(files[0][1], name=name, description=description, speaker=speaker, kind_hint=kind_hint)
    for fn, data in files:
        if fn.lower().endswith(".plnp"):
            return install_plnp_bytes(data, name=name, description=description, speaker=speaker, kind_hint=kind_hint)
        if fn.lower().endswith(".zip") and data[:2] == b"PK":
            # zip 中若含 manifest.json 也当作 PLNP 处理
            import io
            try:
                z = zipfile.ZipFile(io.BytesIO(data))
                if "manifest.json" in z.namelist():
                    return install_plnp_bytes(data, name=name, description=description, speaker=speaker, kind_hint=kind_hint)
            except ValueError:
                raise
            except Exception:
                pass
    return _install_files(files, name=name, description=description, speaker=speaker, kind_hint=kind_hint)


def export_plnp(model_id):
    e = get_model(model_id)
    if not e:
        raise FileNotFoundError("模型不存在")
    out_dir = os.path.join(config.WORK, "exports")
    os.makedirs(out_dir, exist_ok=True)
    safe_name = re.sub(r"[^A-Za-z0-9_.\-\u4e00-\u9fff]+", "_", e["name"]) or e["id"]
    zpath = os.path.join(out_dir, f"{e['id']}_{safe_name}.PLNP")
    out_files = []
    with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        for root, _dirs, names in os.walk(e["dir"]):
            for fn in sorted(names):
                full = os.path.join(root, fn)
                rel = os.path.relpath(full, e["dir"]).replace("\\", "/")
                if rel in ("model.json",) or rel.startswith("cover."):
                    continue
                ext = os.path.splitext(fn)[1].lower()
                if ext not in SAFE_EXTS:
                    continue
                z.write(full, "model/" + rel)
                out_files.append(rel)
        cover = e.get("cover")
        if cover and os.path.exists(os.path.join(e["dir"], cover)):
            z.write(os.path.join(e["dir"], cover), cover)
        man = {
            "format": config.PLNP_FORMAT,
            "version": config.PLNP_VERSION,
            "app": config.APP_NAME,
            "appVersion": config.VERSION,
            "id": e["id"],
            "name": e["name"],
            "kind": e["kind"],
            "kindLabel": e["kindLabel"],
            "description": e["description"],
            "speaker": e["speaker"],
            "speakers": e["speakers"],
            "sampleRate": e["sampleRate"],
            "checkpoint": e["checkpoint"],
            "config": "config.json",
            "files": out_files,
            "exportedAt": datetime.now().isoformat(timespec="seconds"),
        }
        z.writestr("manifest.json", json.dumps(man, ensure_ascii=False, indent=2))
    return zpath, os.path.basename(zpath)


def delete_model(model_id):
    e = get_model(model_id)
    if not e:
        raise FileNotFoundError("模型不存在")
    if e.get("builtin"):
        raise ValueError("内置音色不能删除")
    d = e["dir"]
    if _rmtree_force(d):
        return True
    # 仍有文件被占用（如模型正在加载/试听）：改名隔离，释放原 id，后续扫描时再清理
    trash = os.path.join(config.VOICES_DIR, ".trash-%s-%d" % (re.sub(r"[^A-Za-z0-9_-]", "", str(model_id))[:24], int(time.time())))
    try:
        os.replace(d, trash)
    except Exception:
        raise RuntimeError("模型文件正在使用中，暂时无法删除，请关闭占用该模型的合成任务后重试")
    _rmtree_force(trash, tries=2)
    return True


def install_from_local_dir(src_dir, name, description="", speaker=None):
    """把本地训练好的目录（config.json + G_*.pth 等）安装为音色模型。"""
    if not os.path.isdir(src_dir):
        raise FileNotFoundError("训练目录不存在")
    files = []
    for root, _d, names in os.walk(src_dir):
        for fn in names:
            if os.path.splitext(fn)[1].lower() in SAFE_EXTS:
                full = os.path.join(root, fn)
                if os.path.getsize(full) > 4 * 1024 * 1024 * 1024:
                    continue
                with open(full, "rb") as f:
                    files.append((fn, f.read()))
    return _install_files(files, name=name, description=description, speaker=speaker)
