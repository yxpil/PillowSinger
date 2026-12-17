# -*- coding: utf-8 -*-
"""PillowSinger 操作审计日志：JSONL 落盘 + 内存索引 + 查询/统计/导出。

设计目标：
- 只记录本机操作与本机 API 调用，不采集任何文件内容、密钥或个人信息；
- 高频轮询（job 进度 / health）单独归类，前端可一键过滤，避免刷屏；
- 服务重启后从 logs/audit.jsonl 恢复最近若干条，满足「断电/重启仍可审计」。
"""
import json
import os
import threading
import time
import uuid
from collections import Counter

from server import config

AUDIT_FILE = os.path.join(config.LOGS_DIR, "audit.jsonl")
MAX_RECORDS = 3000

# 类别：既用于筛选，也用于前端着色
CATEGORIES = {
    "api": "接口调用",
    "ui": "界面操作",
    "project": "工程",
    "audio": "音频",
    "engine": "引擎",
    "render": "渲染",
    "settings": "设置",
    "error": "异常",
}

# 这些路径属于轮询，默认在审计面板里折叠
QUIET_PATHS = (
    "/api/jobs/", "/api/health", "/api/train/jobs/", "/api/audio/ffmpeg-export/",
)

_LOCK = threading.RLock()
_RECORDS = []
_LOADED = False


def _ensure_loaded():
    global _LOADED
    with _LOCK:
        if _LOADED:
            return
        _LOADED = True
        try:
            if os.path.isfile(AUDIT_FILE):
                with open(AUDIT_FILE, "r", encoding="utf-8") as f:
                    for line in f:
                        line = line.strip()
                        if not line:
                            continue
                        try:
                            rec = json.loads(line)
                        except Exception:
                            continue
                        if isinstance(rec, dict):
                            _RECORDS.append(rec)
            if len(_RECORDS) > MAX_RECORDS:
                del _RECORDS[:-MAX_RECORDS]
        except Exception:
            pass


def log(category, action, detail="", status="ok", actor="local", ms=0,
        path="", method="", extra=None):
    """追加一条审计记录。永不抛异常，绝不影响业务请求。"""
    try:
        category = str(category or "ui")
        if category not in CATEGORIES:
            CATEGORIES[category] = category
        rec = {
            "id": uuid.uuid4().hex[:12],
            "ts": round(time.time(), 3),
            "category": category,
            "action": str(action or "")[:160],
            "detail": str(detail or "")[:600],
            "status": str(status or "ok")[:32],
            "actor": str(actor or "local")[:64],
            "ms": round(float(ms or 0), 2),
            "path": str(path or "")[:240],
            "method": str(method or "")[:16],
            "quiet": bool(path) and str(path).startswith(QUIET_PATHS),
        }
        if extra:
            try:
                rec["extra"] = {str(k): str(v)[:200] for k, v in dict(extra).items()}
            except Exception:
                pass
        with _LOCK:
            _ensure_loaded()
            _RECORDS.append(rec)
            if len(_RECORDS) > MAX_RECORDS:
                del _RECORDS[:-MAX_RECORDS]
            try:
                os.makedirs(config.LOGS_DIR, exist_ok=True)
                with open(AUDIT_FILE, "a", encoding="utf-8") as f:
                    f.write(json.dumps(rec, ensure_ascii=False) + "\n")
            except Exception:
                pass
        return rec
    except Exception:
        return None


def query(limit=200, category="", status="", q="", include_quiet=False, offset=0):
    _ensure_loaded()
    try:
        limit = max(1, min(int(limit or 200), MAX_RECORDS))
    except Exception:
        limit = 200
    try:
        offset = max(0, int(offset or 0))
    except Exception:
        offset = 0
    needle = str(q or "").strip().lower()
    with _LOCK:
        items = list(_RECORDS)
    if category:
        items = [r for r in items if r.get("category") == category]
    if status:
        items = [r for r in items if r.get("status") == status]
    if not include_quiet:
        items = [r for r in items if not r.get("quiet")]
    if needle:
        items = [r for r in items if needle in " ".join(
            str(r.get(k) or "") for k in ("action", "detail", "path", "status", "category")
        ).lower()]
    total = len(items)
    slice_ = items[::-1][offset:offset + limit]
    return {"total": total, "offset": offset, "limit": limit, "items": slice_,
            "categories": dict(CATEGORIES)}


def stats():
    _ensure_loaded()
    with _LOCK:
        items = list(_RECORDS)
    active = [r for r in items if not r.get("quiet")]
    return {
        "total": len(items),
        "visible": len(active),
        "errors": sum(1 for r in active if r.get("status") in ("error", "fail", "failed", "5xx")),
        "byCategory": dict(Counter(r.get("category") or "ui" for r in active)),
        "byStatus": dict(Counter(r.get("status") or "ok" for r in active)),
        "lastTs": max([r.get("ts") or 0 for r in items], default=0),
        "file": AUDIT_FILE,
        "maxRecords": MAX_RECORDS,
    }


def export_text(limit=MAX_RECORDS, category="", q=""):
    data = query(limit=limit, category=category, q=q, include_quiet=True)
    return "\n".join(json.dumps(r, ensure_ascii=False) for r in data["items"])


def clear():
    global _RECORDS
    with _LOCK:
        _RECORDS = []
        try:
            if os.path.isfile(AUDIT_FILE):
                os.remove(AUDIT_FILE)
        except Exception:
            pass
    return True
