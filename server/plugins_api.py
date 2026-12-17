# -*- coding: utf-8 -*-
"""插件系统（v0.8）：内置效果器 + plugins/ 目录下的第三方 Python 插件。

第三方插件目录结构：
    plugins/<id>/manifest.json
    plugins/<id>/main.py

manifest.json 字段：
    id          必填，唯一（字母 / 数字 / _ . -），不能与内置或其他插件重复
    name        显示名（重复会触发「名称冲突」警告）
    version     版本号
    kind        effect（默认，效果器）/ generator（生成器）/ analyzer（分析器）
    apiVersion  插件 API 版本，目前为 1
    category    分类
    description 说明
    permissions 权限声明（见 PERMISSIONS）；省略时按 kind 给最小默认集合
    params      参数定义 [{id,label,min,max,step,default,unit}]（效果器必须非空）

main.py 入口函数（按 kind）：
    effect:    process(audio, sr, params, ctx) -> numpy 数组（1D 或 (n,2)）
    generator: generate(params, sr, ctx) -> numpy 数组
    analyzer:  analyze(audio, sr, params, ctx) -> dict

ctx（权限受限上下文）：
    root / workdir / plugin_dir / sample_rate / id / permissions / has(perm) / require(perm)
    / read_file(rel) [fs.read] / write_temp(name, bytes) [fs.temp]
    / request(url, ...) [net] / log(*a) [log] / tmpdir [fs.temp]
"""
import importlib.util
import json
import os
import time
import traceback
import urllib.request

import numpy as np

from server import config
from server.builtin_plugins import BUILTIN_PLUGINS

API_VERSION = 1

# 权限清单：id -> 说明
PERMISSIONS = {
    "dsp.read": "读取输入音频（效果器 process 的 audio、分析器 analyze 的 audio）",
    "dsp.write": "输出音频（效果器 / 生成器返回 numpy 数组）",
    "params": "接收界面传入的可调参数 params",
    "fs.read": "只读项目目录内的文件（经 ctx.read_file，禁止越界路径）",
    "fs.temp": "读写插件专属临时目录 work/plugin_tmp/<id>（经 ctx.write_temp / ctx.tmpdir）",
    "net": "发起网络请求（经 ctx.request / ctx.require('net')）",
    "log": "写调试日志（经 ctx.log）",
}
ALL_PERMS = list(PERMISSIONS.keys())

KINDS = {
    "effect": {"fn": "process", "label": "效果器", "requires": ["dsp.read", "dsp.write"], "sig": "process(audio, sr, params, ctx)"},
    "generator": {"fn": "generate", "label": "生成器", "requires": ["dsp.write"], "sig": "generate(params, sr, ctx)"},
    "analyzer": {"fn": "analyze", "label": "分析器", "requires": ["dsp.read"], "sig": "analyze(audio, sr, params, ctx)"},
}

_ID_CHARS = set("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_.-")


def _valid_id(pid):
    return bool(pid) and all(c in _ID_CHARS for c in pid) and not pid.startswith(".")


class PluginManager:
    def __init__(self):
        self.plugins = {}
        self.errors = []
        self.diagnostics = {}
        self.loaded_at = None
        self.reload()

    # -------------------------------------------------------------- helpers
    def _norm_params(self, params, allow_empty=False):
        out, warns, seen = [], [], set()
        for p in params or []:
            try:
                pid = str(p["id"]).strip()
                if not pid:
                    raise ValueError("空参数 id")
                if pid in seen:
                    warns.append(f"参数 id 重复：{pid}（已忽略重复项）")
                    continue
                seen.add(pid)
                mn, mx = float(p.get("min", 0)), float(p.get("max", 1))
                if mx < mn:
                    mn, mx = mx, mn
                dv = float(p.get("default", mn))
                dv = max(mn, min(mx, dv))
                out.append({
                    "id": pid, "label": str(p.get("label") or pid),
                    "min": mn, "max": mx,
                    "step": float(p.get("step", 0.01)) or 0.01,
                    "default": dv, "unit": str(p.get("unit") or ""),
                })
            except Exception:
                warns.append("参数定义格式不正确，已忽略一项")
                continue
        if not out and not allow_empty:
            raise ValueError("params 为空或格式不正确")
        return out, warns

    def _base_item(self, **kw):
        it = {
            "id": "", "name": "", "dir": "", "kind": "effect", "category": "扩展", "version": "1.0.0",
            "apiVersion": API_VERSION, "permissions": [], "params": [], "source": "", "builtin": False,
            "loaded": False, "status": "ok", "issues": [], "warnings": [], "conflicts": [],
        }
        it.update(kw)
        return it

    def _default_perms(self, kind):
        s = set(KINDS[kind]["requires"]) | {"params", "log"}
        if kind == "effect":
            s.add("dsp.read")
        return sorted(s)

    # -------------------------------------------------------------- load
    def reload(self):
        t0 = time.time()
        self.loaded_at = time.time()
        plugins = {}
        items = []
        conflicts = []
        errors = []

        # 1) 内置效果器
        for p in BUILTIN_PLUGINS:
            pid = p["id"]
            params, warns = self._norm_params(p.get("params"), allow_empty=True)
            entry = {
                "id": pid, "name": p.get("name") or pid, "category": p.get("category") or "内置",
                "version": str(p.get("version") or "1.0.0"), "description": p.get("description") or "",
                "params": params, "kind": "effect", "kindLabel": KINDS["effect"]["label"], "apiVersion": API_VERSION,
                "permissions": list(ALL_PERMS), "process": p["process"], "builtin": True, "source": "builtin",
                "status": "warn" if warns else "ok", "issues": [], "warnings": list(warns), "conflicts": [],
            }
            plugins[pid] = entry
            items.append(self._base_item(
                id=pid, name=entry["name"], dir="builtin", kind="effect", category=entry["category"], version=entry["version"],
                apiVersion=API_VERSION, permissions=list(ALL_PERMS), params=params, source="builtin", builtin=True,
                loaded=True, status=entry["status"], warnings=list(warns),
            ))

        # 2) plugins/ 目录
        names_lower = {p["name"].strip().lower(): p["id"] for p in plugins.values()}
        if os.path.isdir(config.PLUGINS_DIR):
            for dname in sorted(os.listdir(config.PLUGINS_DIR)):
                d = os.path.join(config.PLUGINS_DIR, dname)
                if not os.path.isdir(d) or dname.startswith(".") or dname == "__pycache__":
                    continue
                mf = os.path.join(d, "manifest.json")
                main_py = os.path.join(d, "main.py")
                item = self._base_item(id=dname, name=dname, dir=dname, source=dname, kind="-", category="扩展")
                if not os.path.exists(mf):
                    msg = "缺少 manifest.json，已跳过"
                    item.update(status="warn", warnings=[msg], issues=[])
                    items.append(item)
                    errors.append({"dir": dname, "error": msg})
                    continue

                # ---- 解析 manifest
                try:
                    with open(mf, "r", encoding="utf-8") as f:
                        man = json.load(f)
                    if not isinstance(man, dict):
                        raise ValueError("manifest 顶层必须是 JSON 对象")
                except Exception as e:
                    msg = f"manifest.json 解析失败：{type(e).__name__}: {e}"
                    item.update(status="error", issues=[msg])
                    items.append(item)
                    errors.append({"dir": dname, "error": msg})
                    continue

                issues, warns = [], []
                try:
                    pid = str(man.get("id") or "").strip()
                    if not pid:
                        pid = dname
                        if not _valid_id(pid):
                            raise ValueError("manifest 缺少合法 id")
                        warns.append(f"manifest 未声明 id，已使用目录名「{dname}」")
                    if not _valid_id(pid):
                        raise ValueError(f"id 含非法字符：{pid!r}（仅允许字母 / 数字 / _ . -）")
                    item["id"] = pid
                    item["name"] = str(man.get("name") or pid)
                    item["version"] = str(man.get("version") or "1.0.0")
                    item["category"] = str(man.get("category") or "扩展")

                    # 保留 id 与 ID 冲突
                    if pid.startswith("_") or pid.startswith("builtin."):
                        conflicts.append({"type": "reserved_id", "ids": [pid, dname], "message": f"插件 ID「{pid}」使用了保留前缀（_ 或 builtin.）"})
                        raise ValueError(f"插件 ID「{pid}」使用了保留前缀（_ 或 builtin.）")
                    if pid in plugins:
                        other = plugins[pid]
                        where = "内置插件" if other.get("builtin") else f"目录 {other.get('source')}/"
                        conflicts.append({"type": "duplicate_id", "ids": [pid, dname], "message": f"插件 ID「{pid}」重复：{where} 与 {dname}/ 冲突，后者未加载"})
                        raise ValueError(f"插件 ID「{pid}」与已有插件冲突（{where}），已跳过并标记冲突")

                    # apiVersion
                    av = man.get("apiVersion", None)
                    if av is None:
                        warns.append(f"manifest 未声明 apiVersion（按 {API_VERSION} 处理）")
                        av = API_VERSION
                    try:
                        av = int(av)
                    except Exception:
                        raise ValueError(f"apiVersion 非整数：{man.get('apiVersion')!r}")
                    if av < 1 or av > API_VERSION:
                        raise ValueError(f"不支持的 apiVersion={av}（当前支持 1–{API_VERSION}）")
                    item["apiVersion"] = av

                    # kind
                    kind = str(man.get("kind") or man.get("type") or "effect").strip().lower()
                    if kind not in KINDS:
                        raise ValueError(f"不支持的插件类型 kind={kind!r}（支持 effect / generator / analyzer）")
                    item["kind"] = kind
                    kdef = KINDS[kind]
                    item["category"] = str(man.get("category") or kdef["label"])

                    # 权限
                    raw_perms = man.get("permissions", None)
                    if raw_perms is None:
                        perms = self._default_perms(kind)
                    elif not isinstance(raw_perms, list) or not all(isinstance(x, str) for x in raw_perms):
                        raise ValueError("permissions 必须是字符串数组")
                    else:
                        unknown = [x for x in raw_perms if x not in PERMISSIONS]
                        if unknown:
                            raise ValueError("未知权限：" + ", ".join(unknown) + "（可用：" + ", ".join(ALL_PERMS) + "）")
                        missing = [x for x in kdef["requires"] if x not in raw_perms]
                        if missing:
                            raise ValueError(f"kind={kind} 缺少必需权限：{', '.join(missing)}")
                        perms = sorted(set(raw_perms))
                    item["permissions"] = perms

                    # params
                    params, pw = self._norm_params(man.get("params"), allow_empty=(kind != "effect"))
                    warns.extend(pw)
                    item["params"] = params

                    # 入口文件与函数
                    if not os.path.exists(main_py):
                        raise FileNotFoundError("缺少 main.py")
                    modname = f"ps_plugin_{pid.replace('-', '_').replace('.', '_')}_{int(time.time() * 1000) % 1000000}"
                    spec = importlib.util.spec_from_file_location(modname, main_py)
                    mod = importlib.util.module_from_spec(spec)
                    spec.loader.exec_module(mod)
                    fn = getattr(mod, kdef["fn"], None)
                    if not callable(fn):
                        raise ValueError(f"main.py 未定义入口函数 {kdef['sig']}（kind={kind}）")

                    # 名称冲突（仅警告，仍加载）
                    nl = item["name"].strip().lower()
                    if nl in names_lower and names_lower[nl] != pid:
                        other_id = names_lower[nl]
                        cmsg = f"插件名称「{item['name']}」与 {other_id} 重复"
                        conflicts.append({"type": "duplicate_name", "ids": [pid, other_id], "message": cmsg})
                        warns.append(cmsg + "（仍已加载）")
                        item["conflicts"].append(cmsg)
                    names_lower[nl] = pid

                    entry = {
                        "id": pid, "name": item["name"], "category": item["category"], "version": item["version"],
                        "description": str(man.get("description") or ""), "params": params, "kind": kind,
                        "kindLabel": kdef["label"], "apiVersion": av, "permissions": perms, "builtin": False,
                        "source": dname, kdef["fn"]: fn,
                        "status": "warn" if warns else "ok", "issues": [], "warnings": list(warns), "conflicts": list(item["conflicts"]),
                    }
                    plugins[pid] = entry
                    item.update(loaded=True, status=entry["status"], issues=[], warnings=list(warns))
                    items.append(item)
                except Exception as e:
                    msg = f"{type(e).__name__}: {e}" if not isinstance(e, ValueError) else str(e)
                    item.update(status="error", loaded=False, issues=issues + [msg], warnings=warns)
                    items.append(item)
                    errors.append({"dir": dname, "id": item.get("id") or dname, "error": msg})
                finally:
                    pass

        self.plugins = plugins
        self.errors = errors
        loaded_ok = [it for it in items if it["status"] == "ok"]
        loaded_warn = [it for it in items if it["status"] == "warn"]
        failed = [it for it in items if it["status"] == "error"]
        summary = {
            "total": len(items), "loaded": len(plugins), "ok": len(loaded_ok), "warn": len(loaded_warn),
            "error": len(failed), "conflicts": len(conflicts),
        }
        dur = round((time.time() - t0) * 1000, 1)
        self.diagnostics = {
            "checkedAt": self.loaded_at, "durationMs": dur, "apiVersion": API_VERSION,
            "summary": summary, "items": items, "conflicts": conflicts,
            "permissions": [{"id": k, "label": v} for k, v in PERMISSIONS.items()],
            "kinds": [{"id": k, "label": v["label"], "requires": v["requires"], "signature": v["sig"]} for k, v in KINDS.items()],
            "dir": config.rel(config.PLUGINS_DIR),
        }
        self._write_boot_log(items, summary, conflicts, dur)
        return self.list()

    def _write_boot_log(self, items, summary, conflicts, dur):
        try:
            os.makedirs(config.WORK, exist_ok=True)
            lines = [
                time.strftime("[%Y-%m-%d %H:%M:%S]") + f" 插件自检完成（{dur} ms）：共 {summary['total']} 个 · 正常 {summary['ok']} · 警告 {summary['warn']} · 失败 {summary['error']} · 冲突 {summary['conflicts']}",
            ]
            for it in items:
                tag = {"ok": "OK", "warn": "WARN", "error": "FAIL"}.get(it["status"], "?")
                perms = ",".join(it.get("permissions") or []) or "-"
                lines.append(f"  [{tag}] {it.get('id')} ({it.get('kind')} · v{it.get('version')} · {it.get('source')}) 权限: {perms}")
                for w in it.get("warnings") or []:
                    lines.append(f"        ! {w}")
                for e in it.get("issues") or []:
                    lines.append(f"        x {e}")
            for c in conflicts:
                lines.append(f"  [CONFLICT:{c['type']}] {c['message']}")
            logp = os.path.join(config.WORK, "plugin_boot.log")
            with open(logp, "w", encoding="utf-8") as f:
                f.write("\n".join(lines) + "\n")
            print(lines[0], flush=True)
        except Exception:
            pass

    def diag(self):
        return self.diagnostics

    def summary(self):
        d = self.diagnostics or {}
        return {"summary": d.get("summary", {}), "durationMs": d.get("durationMs", 0), "checkedAt": d.get("checkedAt", 0),
                "conflicts": d.get("conflicts", [])}

    def list(self):
        res = []
        for pid, p in self.plugins.items():
            res.append({k: p.get(k) for k in (
                "id", "name", "category", "version", "description", "params", "builtin", "source",
                "kind", "kindLabel", "apiVersion", "permissions", "status", "warnings", "conflicts",
            )})
        res.sort(key=lambda x: (not x["builtin"], x["category"], x["name"]))
        return res

    def get(self, pid):
        return self.plugins.get(pid)

    # -------------------------------------------------------------- context
    def _ctx(self, p, sr):
        perms = set(p.get("permissions") or [])
        pid = p["id"]
        tmpdir = os.path.join(config.WORK, "plugin_tmp", pid)

        def has(perm):
            return perm in perms

        def require(perm):
            if perm not in perms:
                raise PermissionError(f"插件「{pid}」未声明权限 {perm}（请在 manifest.json 的 permissions 中声明）")
            return True

        def read_file(rel, max_bytes=8 * 1024 * 1024):
            require("fs.read")
            base = os.path.realpath(config.ROOT)
            full = os.path.realpath(os.path.join(base, str(rel)))
            if not (full == base or full.startswith(base + os.sep)):
                raise PermissionError("read_file 仅允许读取项目目录内的文件")
            if not os.path.isfile(full):
                raise FileNotFoundError(str(rel))
            with open(full, "rb") as f:
                return f.read(int(max_bytes))

        def write_temp(name, data):
            require("fs.temp")
            safe = os.path.basename(str(name).replace("\\", "_").replace("/", "_")) or "tmp.bin"
            os.makedirs(tmpdir, exist_ok=True)
            full = os.path.join(tmpdir, safe)
            mode = "wb" if isinstance(data, (bytes, bytearray)) else "w"
            with open(full, mode) as f:
                f.write(data)
            return full

        def request(url, data=None, headers=None, timeout=10, max_bytes=2 * 1024 * 1024):
            require("net")
            if not str(url).lower().startswith(("http://", "https://")):
                raise ValueError("request 仅支持 http / https")
            req = urllib.request.Request(str(url), data=data, headers=headers or {})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read(int(max_bytes))

        def log(*a, **k):
            if "log" in perms:
                print("[plugin]", pid, *a, flush=True)

        pdir = config.PLUGINS_DIR if p.get("builtin") else os.path.join(config.PLUGINS_DIR, p.get("source", ""))
        return {
            "id": pid, "root": config.ROOT, "workdir": config.WORK, "plugin_dir": pdir, "sample_rate": sr,
            "permissions": sorted(perms), "has": has, "require": require,
            "tmpdir": tmpdir if "fs.temp" in perms else None,
            "read_file": read_file, "write_temp": write_temp, "request": request, "log": log,
        }

    def _merge_params(self, p, params):
        out = self.defaults(p["id"])
        for k, v in (params or {}).items():
            if k in out:
                try:
                    fv = float(v)
                    if np.isfinite(fv):
                        q = next(x for x in p["params"] if x["id"] == k)
                        out[k] = max(q["min"], min(q["max"], fv))
                except Exception:
                    pass
        return out

    # -------------------------------------------------------------- process
    def defaults(self, pid):
        p = self.plugins.get(pid)
        if not p:
            return {}
        return {q["id"]: q["default"] for q in p["params"]}

    def process_chain(self, audio, sr, chain, ctx=None):
        """按顺序应用效果链。chain: [{plugin|id, enabled, params}]。"""
        out = dsp_to_stereo(audio)
        for eff in chain or []:
            if eff.get("enabled") is False:
                continue
            pid = eff.get("plugin") or eff.get("id")
            p = self.plugins.get(pid)
            if not p or p.get("kind") != "effect":
                continue
            params = self._merge_params(p, eff.get("params"))
            c = self._ctx(p, sr)
            if ctx:
                c.update(ctx)
            try:
                y = p["process"](out.copy(), sr, params, c)
                y = np.asarray(y, dtype=np.float32)
                if y.ndim == 1:
                    y = np.stack([y, y], axis=1)
                if y.ndim != 2 or y.shape[1] != 2:
                    raise ValueError(f"插件输出形状异常 {y.shape}")
                if len(y) < len(out):
                    y = np.pad(y, ((0, len(out) - len(y)), (0, 0)))
                y = y[: len(out)]
                if not np.all(np.isfinite(y)):
                    raise ValueError("插件输出含 NaN/Inf")
                out = y.astype(np.float32)
            except Exception as e:
                print(f"[plugin] {pid} 处理失败，跳过：{type(e).__name__}: {e}", flush=True)
                traceback.print_exc()
        return out

    # -------------------------------------------------------------- generator / analyzer
    def generate(self, pid, sr, params=None, duration=2.0, channels=2):
        p = self.plugins.get(pid)
        if not p or p.get("kind") != "generator":
            raise KeyError(f"生成器插件不存在：{pid}")
        c = self._ctx(p, sr)
        merged = self._merge_params(p, params)
        y = np.asarray(p["generate"](merged, sr, c), dtype=np.float32)
        if y.ndim == 1:
            y = np.stack([y, y], axis=1) if channels >= 2 else y.reshape(-1, 1)
        if y.ndim != 2 or y.shape[1] not in (1, 2):
            raise ValueError(f"生成器输出形状异常 {y.shape}")
        if not np.all(np.isfinite(y)):
            raise ValueError("生成器输出含 NaN/Inf")
        n = max(1, int(float(duration) * sr))
        if len(y) < n:
            y = np.pad(y, ((0, n - len(y)), (0, 0)))
        return y[:n].astype(np.float32)

    def analyze(self, pid, audio, sr, params=None):
        p = self.plugins.get(pid)
        if not p or p.get("kind") != "analyzer":
            raise KeyError(f"分析器插件不存在：{pid}")
        c = self._ctx(p, sr)
        merged = self._merge_params(p, params)
        res = p["analyze"](dsp_to_stereo(audio), sr, merged, c)
        if not isinstance(res, dict):
            raise ValueError("分析器必须返回 dict")
        return res

    # -------------------------------------------------------------- self-test
    def test(self, pid, sr=44100):
        p = self.plugins.get(pid)
        if not p:
            raise KeyError(pid)
        t0 = time.time()
        kind = p.get("kind", "effect")
        res = {"ok": False, "id": pid, "kind": kind, "ms": 0, "detail": None, "error": None}
        try:
            ctx = self._ctx(p, sr)
            params = self.defaults(pid)
            if kind == "effect":
                x = _demo_signal(sr, 0.5)
                y = np.asarray(p["process"](x, sr, params, ctx), dtype=np.float32)
                if y.ndim == 1:
                    y = np.stack([y, y], axis=1)
                if y.ndim != 2 or y.shape[1] != 2 or len(y) == 0:
                    raise ValueError(f"输出形状异常 {y.shape}")
                if not np.all(np.isfinite(y)):
                    raise ValueError("输出含 NaN/Inf")
                res.update(ok=True, detail={"shape": list(y.shape), "peak": round(float(np.max(np.abs(y))), 4)})
            elif kind == "generator":
                y = self.generate(pid, sr, params, duration=0.5)
                res.update(ok=True, detail={"shape": list(y.shape), "peak": round(float(np.max(np.abs(y))), 4)})
            elif kind == "analyzer":
                out = self.analyze(pid, _demo_signal(sr, 0.5), sr, params)
                res.update(ok=True, detail={"keys": sorted(out.keys())})
        except Exception as e:
            res["error"] = f"{type(e).__name__}: {e}"
        res["ms"] = round((time.time() - t0) * 1000, 1)
        return res


def _demo_signal(sr, seconds=0.5):
    """测试用立体声正弦（220 Hz + 330 Hz，幅度 0.4）。"""
    n = int(sr * seconds)
    t = np.arange(n, dtype=np.float32) / sr
    l = 0.4 * np.sin(2 * np.pi * 220.0 * t)
    r = 0.4 * np.sin(2 * np.pi * 330.0 * t)
    return np.stack([l, r], axis=1).astype(np.float32)


def dsp_to_stereo(a):
    a = np.asarray(a, dtype=np.float32)
    if a.ndim == 1:
        return np.stack([a, a], axis=1)
    if a.shape[1] == 1:
        return np.repeat(a, 2, axis=1)
    return a


PLUGINS = PluginManager()


def apply_chain_any(audio, sr, chain, ctx=None, max_ch=8):
    """v0.11：对任意 1..max_ch 声道音频套用同一插件效果链，并保留声道数。

    - 2 声道：原样交给 process_chain（一次处理左右声道）。
    - 1 声道：复制为立体声交给效果链，再取双声道均值为单声道结果。
    - 3..8 声道：按声道对依次交给效果链（多出的单声道单独处理），保留全部声道。
    输出长度始终与输入一致。
    """
    x = np.asarray(audio, dtype=np.float32)
    if x.ndim == 1:
        x = x[:, None]
    if x.ndim != 2:
        raise ValueError(f"音频形状异常：{x.shape}")
    n, ch = x.shape
    if ch < 1 or ch > max_ch:
        raise ValueError(f"声道数 {ch} 超出支持范围（1–{max_ch}）")
    if ch == 2:
        return PLUGINS.process_chain(x, sr, chain, ctx).astype(np.float32)
    out = np.empty((n, ch), dtype=np.float32)
    for i in range(0, ch, 2):
        if i + 1 < ch:
            y = PLUGINS.process_chain(x[:, i:i + 2].copy(), sr, chain, ctx)
            m = min(n, len(y))
            out[:m, i] = y[:m, 0]
            out[:m, i + 1] = y[:m, 1]
            if m < n:
                out[m:, i:i + 2] = 0.0
        else:
            col = x[:, i]
            y = PLUGINS.process_chain(np.stack([col, col], axis=1), sr, chain, ctx)
            m = min(n, len(y))
            out[:m, i] = y[:m].mean(axis=1)
            if m < n:
                out[m:, i] = 0.0
    return out
