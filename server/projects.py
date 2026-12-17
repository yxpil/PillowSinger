# -*- coding: utf-8 -*-
"""工程压缩包（.psproj）：本质为 ZIP 压缩包，自包含工程文档、音频素材与封面。

目录结构：
    manifest.json     格式/版本/标题/统计/时间戳/文件清单
    project.json      工程文档（v3，与旧版 .psproj.json 同构）
    cover.<ext>       可选封面（dataURL 传入）
    assets/<id>.wav   工程引用的音频素材（来自 work/audio）
    assets/index.json 音频素材清单（id / name / bytes）

断电保护：所有落盘都经 `_atomic_write`（写临时文件 → fsync → 读回校验 → 轮换 .bak → os.replace 原子替换），
工作期间自动保存写入 work/projects/autosave.psproj，上一版保留为 autosave.psproj.bak，损坏时自动回退。
"""
import base64
import binascii
import hashlib
import io
import json
import os
import re
import shutil
import time
import uuid
import zipfile
from datetime import datetime

from server import config

PROJ_FORMAT = "PSPROJ"
PROJ_VERSION = 1
AUTOSAVE_NAME = "autosave.psproj"
MAX_JSON = 16 * 1024 * 1024          # 单个 project.json 上限
MAX_ZIP = 600 * 1024 * 1024          # 上传包上限
MAX_ASSET = 256 * 1024 * 1024        # 单个音频素材上限
MAX_TOTAL_ASSET = 600 * 1024 * 1024  # 包内素材总量上限
MAX_MEMBERS = 400
AUDIO_RE = re.compile(r"[a-f0-9]{8,32}")
NAME_RE = re.compile(r"[^A-Za-z0-9_.\-\u4e00-\u9fff]+")
COVER_RE = re.compile(r"^data:image/(png|jpe?g|webp);base64,(.+)$", re.S)


# ------------------------------------------------------------------ 基础工具
def projects_dir():
    os.makedirs(config.PROJECTS_DIR, exist_ok=True)
    return config.PROJECTS_DIR


def _now_ms():
    return int(time.time() * 1000)


def _iso_now():
    return datetime.now().isoformat(timespec="seconds")


def _safe_slug(s, n=36):
    """把工程标题转成适合文件名的片段（保留中文）。"""
    s = NAME_RE.sub("_", str(s or "")).strip("._-")
    return s[:n] or "project"


def _doc_json(doc):
    if not isinstance(doc, dict) or not isinstance(doc.get("tracks"), list):
        raise ValueError("不是合法的工程文档（缺少 tracks）")
    try:
        raw = json.dumps(doc, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    except ValueError:
        raw = json.dumps(doc, ensure_ascii=False, separators=(",", ":"))
    b = raw.encode("utf-8")
    if len(b) > MAX_JSON:
        raise ValueError(f"工程文档过大（{len(b)} 字节，上限 {MAX_JSON}）")
    if len(doc["tracks"]) > 64:
        raise ValueError("轨道数量过多（上限 64）")
    return b


def _doc_brief(doc):
    tracks = doc.get("tracks") or []
    notes = 0
    audio = []
    seen = set()
    for t in tracks:
        if not isinstance(t, dict):
            continue
        if t.get("kind") == "audio":
            a = t.get("audio") or {}
            aid = str(a.get("id") or "")
            if AUDIO_RE.fullmatch(aid) and aid not in seen:
                seen.add(aid)
                audio.append({"id": aid, "name": str(a.get("name") or "")[:80]})
        else:
            ns = t.get("notes") or []
            notes += len(ns) if isinstance(ns, list) else 0
    return {"tracks": len(tracks), "notes": notes, "audio": audio}


def _audio_path(aid):
    return os.path.join(config.AUDIO_DIR, f"{aid}.wav")


def _asset_ids(doc):
    """工程实际引用、且本机存在的音频素材 id 列表。"""
    out = []
    for a in _doc_brief(doc)["audio"]:
        if os.path.isfile(_audio_path(a["id"])) and a["id"] not in out:
            out.append(a["id"])
    return out


def _parse_cover(cover):
    """dataURL → (ext, bytes) 或 None。"""
    if not cover or not isinstance(cover, str):
        return None
    m = COVER_RE.match(cover.strip())
    if not m:
        return None
    ext = m.group(1).lower()
    ext = "jpg" if ext in ("jpg", "jpeg") else ext
    try:
        data = base64.b64decode(m.group(2), validate=False)
    except (binascii.Error, ValueError):
        return None
    if not data or len(data) > 8 * 1024 * 1024:
        return None
    return ext, data


# ------------------------------------------------------------------ 原子写盘
def _sha256(data):
    return hashlib.sha256(data).hexdigest()


def _atomic_write(path, data, keep_bak=True):
    """写临时文件 → fsync → 读回校验 → 轮换旧版 .bak → 原子替换。"""
    d = os.path.dirname(os.path.abspath(path))
    os.makedirs(d, exist_ok=True)
    tmp = os.path.join(d, "." + os.path.basename(path) + ".tmp-" + uuid.uuid4().hex[:8])
    want = _sha256(data)
    try:
        with open(tmp, "wb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        with open(tmp, "rb") as f:
            if _sha256(f.read()) != want:
                raise IOError("写入校验失败（读回内容不一致）")
        if keep_bak and os.path.exists(path):
            bak = path + ".bak"
            btmp = bak + ".tmp-" + uuid.uuid4().hex[:6]
            try:
                with open(path, "rb") as sf, open(btmp, "wb") as df:
                    shutil.copyfileobj(sf, df)
                    df.flush()
                    os.fsync(df.fileno())
                os.replace(btmp, bak)
            except Exception:
                try:
                    if os.path.exists(btmp):
                        os.remove(btmp)
                except Exception:
                    pass
        os.replace(tmp, path)
    finally:
        try:
            if os.path.exists(tmp):
                os.remove(tmp)
        except Exception:
            pass


# ------------------------------------------------------------------ 打包
def build_zip(doc, cover=None, saved_at=None):
    """把工程文档（+ 引用的音频素材 + 可选封面）打成 ZIP 字节。返回 (bytes, manifest)。"""
    doc_bytes = _doc_json(doc)
    brief = _doc_brief(doc)
    saved_at = int(saved_at or _now_ms())
    audio_entries = []
    buf = io.BytesIO()
    files = ["manifest.json", "project.json"]
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        z.writestr("project.json", doc_bytes)
        for a in brief["audio"]:
            p = _audio_path(a["id"])
            data = b""
            if os.path.isfile(p) and os.path.getsize(p) <= MAX_ASSET:
                with open(p, "rb") as f:
                    data = f.read()
            if data[:4] != b"RIFF":
                continue
            z.writestr(zipfile.ZipInfo(f"assets/{a['id']}.wav", date_time=time.localtime()[:6]), data, compress_type=zipfile.ZIP_STORED)
            audio_entries.append({"id": a["id"], "name": a["name"], "bytes": len(data)})
            files.append(f"assets/{a['id']}.wav")
        if audio_entries:
            idx = json.dumps({"audio": audio_entries}, ensure_ascii=False, indent=1).encode("utf-8")
            z.writestr("assets/index.json", idx)
            files.append("assets/index.json")
        cov = _parse_cover(cover)
        if cov:
            ext, data = cov
            z.writestr(zipfile.ZipInfo(f"cover.{ext}", date_time=time.localtime()[:6]), data, compress_type=zipfile.ZIP_STORED)
            files.append(f"cover.{ext}")
        manifest = {
            "format": PROJ_FORMAT,
            "version": PROJ_VERSION,
            "app": config.APP_NAME,
            "appVersion": config.VERSION,
            "title": str(doc.get("title") or "未命名工程")[:80],
            "bpm": doc.get("bpm"),
            "tracks": brief["tracks"],
            "notes": brief["notes"],
            "audio": audio_entries,
            "cover": f"cover.{cov[0]}" if cov else "",
            "projectId": str(doc.get("projectId") or ""),
            "docSha256": _sha256(doc_bytes),
            "savedAt": saved_at,
            "savedAtText": datetime.fromtimestamp(saved_at / 1000).isoformat(timespec="seconds"),
            "createdAt": _iso_now(),
            "files": files,
        }
        z.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False, indent=1).encode("utf-8"))
    data = buf.getvalue()
    # 完整性自检
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        if z.testzip() is not None:
            raise IOError("工程压缩包自检失败")
    return data, manifest


# ------------------------------------------------------------------ 自动保存（断电保护）
_AUTO_CACHE = {"sig": None, "result": None}
_AUTO_LOCK = __import__("threading").Lock()


def autosave(doc, cover=None):
    """原子写入自动保存工程包（失败不影响内存里的工程）。返回状态字典。"""
    doc_bytes = _doc_json(doc)
    brief = _doc_brief(doc)
    sig = _sha256(doc_bytes)
    cover_sig = _sha256(str(cover).encode("utf-8")) if cover else ""
    with _AUTO_LOCK:
        cached = _AUTO_CACHE.get("result")
        if cached and _AUTO_CACHE.get("sig") == sig + "|" + cover_sig and os.path.exists(os.path.join(projects_dir(), AUTOSAVE_NAME)):
            res = dict(cached)
            res["skipped"] = True
            return res
        data, man = build_zip(doc, cover=cover, saved_at=_now_ms())
        path = os.path.join(projects_dir(), AUTOSAVE_NAME)
        _atomic_write(path, data, keep_bak=True)
        res = {"ok": True, "saved": True, "skipped": False, "savedAt": man["savedAt"], "savedAtText": man["savedAtText"],
               "size": len(data), "tracks": brief["tracks"], "notes": brief["notes"],
               "audio": [{"id": a["id"], "name": a["name"]} for a in man["audio"]],
               "projectId": man["projectId"], "title": man["title"], "file": config.rel(path)}
        _AUTO_CACHE["sig"] = sig + "|" + cover_sig
        _AUTO_CACHE["result"] = res
        return res


def _read_zip_project(path):
    """读取工程包：返回 (project, manifest)。损坏时抛异常。"""
    with zipfile.ZipFile(path) as z:
        names = z.namelist()
        if "project.json" not in names:
            raise ValueError("不是 PillowSinger 工程压缩包（缺少 project.json）")
        man = {}
        if "manifest.json" in names:
            try:
                man = json.loads(z.read("manifest.json").decode("utf-8"))
            except Exception:
                man = {}
            fmt = man.get("format")
            if fmt not in (None, PROJ_FORMAT):
                raise ValueError("不是 PillowSinger 工程压缩包（format 字段不符）")
        doc = json.loads(z.read("project.json").decode("utf-8"))
        if not isinstance(doc, dict):
            raise ValueError("工程文档损坏")
        return doc, man


def read_autosave():
    """读取自动保存工程；主文件损坏时自动回退 .bak。"""
    d = projects_dir()
    main = os.path.join(d, AUTOSAVE_NAME)
    bak = main + ".bak"
    errors = []
    for label, p in (("main", main), ("bak", bak)):
        if not os.path.isfile(p):
            continue
        try:
            doc, man = _read_zip_project(p)
            st = os.stat(p)
            saved_at = int(man.get("savedAt") or st.st_mtime * 1000)
            return {
                "exists": True, "project": doc, "manifest": man,
                "savedAt": saved_at, "updated": max(saved_at, int(st.st_mtime * 1000)),
                "size": st.st_size, "source": "backup" if label == "bak" else "main",
                "recoveredFromBackup": label == "bak",
                "file": config.rel(p),
            }
        except Exception as ex:
            errors.append(f"{os.path.basename(p)}: {type(ex).__name__}: {ex}")
    return {"exists": False, "errors": errors}


def clear_autosave():
    d = projects_dir()
    removed = []
    for p in (os.path.join(d, AUTOSAVE_NAME), os.path.join(d, AUTOSAVE_NAME + ".bak")):
        try:
            if os.path.exists(p):
                os.remove(p)
                removed.append(os.path.basename(p))
        except Exception:
            pass
    with _AUTO_LOCK:
        _AUTO_CACHE["sig"] = None
        _AUTO_CACHE["result"] = None
    return {"ok": True, "removed": removed}


# ------------------------------------------------------------------ 另存 / 命名文件
def pack_named(doc, cover=None):
    """另存为命名工程包：写入 work/projects/<标题>_<projectId>.psproj（原子），返回下载信息。"""
    doc_bytes = _doc_json(doc)
    pid = str(doc.get("projectId") or "").strip()
    if not re.fullmatch(r"[A-Za-z0-9_-]{4,24}", pid):
        pid = uuid.uuid4().hex[:8]
    fname = f"{_safe_slug(doc.get('title'))}_{pid}.psproj"
    data, man = build_zip(doc, cover=cover, saved_at=_now_ms())
    path = os.path.join(projects_dir(), fname)
    _atomic_write(path, data, keep_bak=True)
    return {"ok": True, "filename": fname, "size": len(data), "url": f"/api/project/files/{fname}",
            "file": config.rel(path), "sha256": _sha256(data), "savedAt": man["savedAt"],
            "savedAtText": man["savedAtText"], "tracks": man["tracks"], "notes": man["notes"],
            "audio": [a["id"] for a in man["audio"]], "title": man["title"]}


def export_to(doc, cover=None, dest=""):
    """把工程压缩包直接写到用户选定的路径（桌面端原生“另存为”对话框 / 另存到任意目录）。
    先写同目录临时文件并 fsync，再原子替换，不额外生成 .bak。"""
    dest = str(dest or "").strip().strip('"')
    if not dest:
        raise ValueError("缺少保存路径")
    dest = os.path.abspath(os.path.expanduser(dest))
    if os.path.isdir(dest):
        raise ValueError("保存路径是一个目录，请给出 .psproj 文件名")
    if not dest.lower().endswith(".psproj"):
        dest += ".psproj"
    parent = os.path.dirname(dest)
    if not parent:
        raise ValueError("保存路径非法")
    os.makedirs(parent, exist_ok=True)
    data, man = build_zip(doc, cover=cover, saved_at=_now_ms())
    _atomic_write(dest, data, keep_bak=False)
    return {"ok": True, "path": dest, "filename": os.path.basename(dest), "size": len(data),
            "sha256": _sha256(data), "savedAt": man["savedAt"], "savedAtText": man["savedAtText"],
            "tracks": man["tracks"], "notes": man["notes"], "title": man["title"], "projectId": man["projectId"],
            "audio": [{"id": a["id"], "name": a["name"]} for a in man["audio"]]}


def named_path(name):
    name = str(name or "").strip()
    if not name or "/" in name or "\\" in name or ".." in name or not name.lower().endswith(".psproj"):
        raise ValueError("工程文件名非法")
    if not re.fullmatch(r"[A-Za-z0-9_.\-\u4e00-\u9fff]{1,120}\.psproj", name):
        raise ValueError("工程文件名非法")
    p = os.path.join(projects_dir(), name)
    if not os.path.isfile(p):
        raise FileNotFoundError("工程文件不存在")
    return p


# ------------------------------------------------------------------ 导入
def import_bytes(data, filename=""):
    """导入 .psproj 压缩包或旧版 .psproj.json 文本；压缩包内的音频素材还原到 work/audio。"""
    if not data:
        raise ValueError("文件为空")
    if len(data) > MAX_ZIP:
        raise ValueError("工程文件过大")
    fn = str(filename or "").lower()
    is_zip = data[:2] == b"PK"
    if is_zip:
        try:
            z = zipfile.ZipFile(io.BytesIO(data))
        except Exception:
            raise ValueError("工程压缩包损坏，无法打开")
        with z:
            names = z.namelist()
            if len(names) > MAX_MEMBERS:
                raise ValueError("工程压缩包内文件过多")
            if "project.json" not in names:
                raise ValueError("不是 PillowSinger 工程压缩包（缺少 project.json）")
            man = {}
            if "manifest.json" in names:
                try:
                    man = json.loads(z.read("manifest.json").decode("utf-8"))
                except Exception:
                    man = {}
                if man.get("format") not in (None, PROJ_FORMAT):
                    raise ValueError("不是 PillowSinger 工程压缩包（format 字段不符）")
                if int(man.get("version") or 1) > PROJ_VERSION:
                    raise ValueError(f"工程包版本过新（v{man.get('version')}），请升级 PillowSinger")
            pj = z.read("project.json")
            if len(pj) > MAX_JSON:
                raise ValueError("工程文档过大")
            try:
                doc = json.loads(pj.decode("utf-8"))
            except Exception:
                raise ValueError("工程文档不是合法 JSON")
            if not isinstance(doc, dict) or not isinstance(doc.get("tracks"), list):
                raise ValueError("工程文档损坏（缺少 tracks）")
            assets = []
            total = 0
            imported, existed, skipped = [], [], []
            for n in names:
                if not n.startswith("assets/") or not n.lower().endswith(".wav"):
                    continue
                aid = n[len("assets/"):-len(".wav")]
                if not AUDIO_RE.fullmatch(aid):
                    skipped.append(n)
                    continue
                info = z.getinfo(n)
                if info.file_size > MAX_ASSET or total + info.file_size > MAX_TOTAL_ASSET:
                    skipped.append(n)
                    continue
                blob = z.read(n)
                if blob[:4] != b"RIFF":
                    skipped.append(n)
                    continue
                total += len(blob)
                dst = _audio_path(aid)
                if os.path.exists(dst):
                    existed.append(aid)
                else:
                    _atomic_write(dst, blob, keep_bak=False)
                    imported.append(aid)
                assets.append(aid)
            return {"ok": True, "source": "zip", "project": doc, "manifest": man,
                    "audio": {"ids": assets, "imported": imported, "existed": existed, "skipped": skipped},
                    "filename": os.path.basename(str(filename or "工程.psproj"))}
    # 旧版纯 JSON
    if len(data) > MAX_JSON:
        raise ValueError("工程文件过大")
    try:
        doc = json.loads(data.decode("utf-8-sig"))
    except Exception:
        raise ValueError("不是有效的 PillowSinger 工程文件（既不是 .psproj 压缩包，也不是工程 JSON）")
    if not isinstance(doc, dict) or not isinstance(doc.get("tracks"), list):
        raise ValueError("不是有效的 PillowSinger 工程文件（缺少 tracks）")
    return {"ok": True, "source": "json", "project": doc, "manifest": {},
            "audio": {"ids": [], "imported": [], "existed": [], "skipped": []},
            "filename": os.path.basename(str(filename or "工程.json"))}
