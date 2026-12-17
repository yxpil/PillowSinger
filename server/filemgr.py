# -*- coding: utf-8 -*-
"""最近工程文件管理（右键菜单：查 / 改 / 删）。

安全约束：
- 只处理工程文件扩展名 .psproj / .psproj.json / .json；
- 删除采用「移入 work/trash」而不是直接删除，随时可恢复；
- 重命名仅改文件名（不跨目录），保留扩展名，拒绝覆盖已有文件；
- 只读 info 不改动任何磁盘数据。
"""
import json
import os
import shutil
import time
import zipfile

from server import config

OK_EXT = (".psproj", ".psproj.json", ".json")
TRASH_DIR = os.path.join(config.WORK, "trash")


def _clean(path):
    p = str(path or "").strip().strip('"')
    return os.path.abspath(os.path.expanduser(p)) if p else ""


def _valid(path):
    p = _clean(path)
    low = p.lower()
    if not p or not any(low.endswith(x) for x in OK_EXT):
        return None, "只支持工程文件（.psproj / .psproj.json / .json）"
    if not os.path.isfile(p):
        return None, "找不到工程文件：" + p
    return p, None


def _brief(p):
    """读取工程包的标题与概要（只读，不导入音频）。"""
    out = {"title": "", "projectId": "", "bpm": 0, "tracks": 0, "notes": 0}
    try:
        low = p.lower()
        doc = None
        if low.endswith(".psproj") and zipfile.is_zipfile(p):
            with zipfile.ZipFile(p) as z:
                if "project.json" in z.namelist():
                    doc = json.loads(z.read("project.json").decode("utf-8"))
        elif os.path.getsize(p) <= 32 * 1024 * 1024:
            with open(p, "rb") as f:
                doc = json.loads(f.read().decode("utf-8-sig"))
        if isinstance(doc, dict):
            out["title"] = str(doc.get("title") or "")[:120]
            out["projectId"] = str(doc.get("projectId") or "")[:40]
            try:
                out["bpm"] = int(doc.get("bpm") or 0)
            except Exception:
                pass
            tr = doc.get("tracks") if isinstance(doc.get("tracks"), list) else []
            out["tracks"] = len(tr)
            out["notes"] = sum(len(t.get("notes") or []) for t in tr if isinstance(t, dict))
    except Exception:
        pass
    return out


def info(path):
    p, err = _valid(path)
    if err:
        return {"ok": False, "error": err}
    st = os.stat(p)
    return {"ok": True, "path": p, "name": os.path.basename(p),
            "dir": os.path.dirname(p), "size": st.st_size,
            "modified": int(st.st_mtime * 1000), "brief": _brief(p)}


def rename(path, new_name):
    p, err = _valid(path)
    if err:
        return {"ok": False, "error": err}
    name = str(new_name or "").strip().strip('"')
    if not name or name in (".", "..") or "/" in name or "\\" in name:
        return {"ok": False, "error": "新文件名不能包含路径分隔符"}
    low = name.lower()
    if not any(low.endswith(x) for x in OK_EXT):
        # 自动补全原扩展名
        ext = os.path.splitext(p)[1]
        name += ext
    dest = os.path.join(os.path.dirname(p), name)
    if os.path.abspath(dest) == p:
        return {"ok": True, "path": p, "name": os.path.basename(p), "unchanged": True}
    if os.path.exists(dest):
        return {"ok": False, "error": "同名文件已存在：" + name}
    try:
        os.rename(p, dest)
    except Exception as ex:
        return {"ok": False, "error": f"重命名失败：{type(ex).__name__}: {ex}"}
    return {"ok": True, "path": dest, "name": name, "oldPath": p}


def delete(path):
    """移入回收站目录（同名冲突时加时间戳），可从文件系统自行恢复。"""
    p, err = _valid(path)
    if err:
        return {"ok": False, "error": err}
    try:
        os.makedirs(TRASH_DIR, exist_ok=True)
        base = os.path.basename(p)
        stem, ext = os.path.splitext(base)
        dest = os.path.join(TRASH_DIR, base)
        if os.path.exists(dest):
            dest = os.path.join(TRASH_DIR, f"{stem}_{int(time.time() * 1000)}{ext}")
        shutil.move(p, dest)
    except Exception as ex:
        return {"ok": False, "error": f"移除失败：{type(ex).__name__}: {ex}"}
    return {"ok": True, "path": p, "trash": dest, "name": base}
