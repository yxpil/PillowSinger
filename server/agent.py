# -*- coding: utf-8 -*-
"""PillowSinger v0.7 · AI Agent：OpenAI 兼容大模型代理 + 本机配置（Key 只保存在 work/agent_config.json）。"""
import json
import os
import re
import time
import urllib.error
import urllib.request

from server import config

CONFIG_PATH = os.path.join(config.WORK, "agent_config.json")
DEFAULTS = {
    "enabled": True,
    "baseUrl": "https://api.openai.com/v1",
    "model": "gpt-4o-mini",
    "temperature": 0.4,
    "maxTokens": 2048,
    "apiKey": "",
    "systemExtra": "",
}

BASE_RULES = {
    "zh": "你是 PillowSinger Studio 的编曲助手 Agent。你只能通过返回 JSON 来操作工程：{\"reply\":\"给用户的简短中文说明\",\"actions\":[{...}]}。不要输出 JSON 以外的任何文字，不要使用 Markdown 代码块。没有需要修改工程时 actions 返回空数组。",
    "en": "You are the arrangement Agent inside PillowSinger Studio. You operate the project ONLY by returning JSON: {\"reply\":\"short reply in English\",\"actions\":[{...}]}. Output nothing except the JSON object, no Markdown code fences. Return an empty actions array when no edit is needed.",
    "ja": "あなたは PillowSinger Studio の編曲アシスタント Agent です。プロジェクトは JSON のみで操作します：{\"reply\":\"短い日本語の説明\",\"actions\":[{...}]}。JSON 以外の文字や Markdown コードブロックは出力しないでください。編集が不要なら actions は空配列にしてください。",
}


class AgentError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def load_config():
    cfg = dict(DEFAULTS)
    try:
        if os.path.isfile(CONFIG_PATH):
            with open(CONFIG_PATH, "r", encoding="utf-8") as fh:
                raw = json.load(fh)
            if isinstance(raw, dict):
                for k in DEFAULTS:
                    if k in raw:
                        cfg[k] = raw[k]
    except Exception:
        pass
    cfg["enabled"] = bool(cfg.get("enabled", True))
    cfg["baseUrl"] = str(cfg.get("baseUrl") or DEFAULTS["baseUrl"]).strip().rstrip("/")
    cfg["model"] = str(cfg.get("model") or DEFAULTS["model"]).strip() or DEFAULTS["model"]
    try:
        cfg["temperature"] = max(0.0, min(2.0, float(cfg.get("temperature"))))
    except Exception:
        cfg["temperature"] = DEFAULTS["temperature"]
    try:
        cfg["maxTokens"] = max(64, min(16384, int(cfg.get("maxTokens"))))
    except Exception:
        cfg["maxTokens"] = DEFAULTS["maxTokens"]
    cfg["apiKey"] = str(cfg.get("apiKey") or "").strip()
    cfg["systemExtra"] = str(cfg.get("systemExtra") or "")
    if not cfg["baseUrl"]:
        cfg["baseUrl"] = DEFAULTS["baseUrl"]
    return cfg


def save_config(patch):
    cfg = load_config()
    if isinstance(patch, dict):
        if "enabled" in patch:
            cfg["enabled"] = bool(patch.get("enabled"))
        if "baseUrl" in patch:
            v = str(patch.get("baseUrl") or "").strip().rstrip("/")
            cfg["baseUrl"] = v or DEFAULTS["baseUrl"]
        if "model" in patch:
            v = str(patch.get("model") or "").strip()
            cfg["model"] = v or DEFAULTS["model"]
        if "temperature" in patch:
            try:
                cfg["temperature"] = max(0.0, min(2.0, float(patch.get("temperature"))))
            except Exception:
                pass
        if "maxTokens" in patch:
            try:
                cfg["maxTokens"] = max(64, min(16384, int(patch.get("maxTokens"))))
            except Exception:
                pass
        if "systemExtra" in patch:
            cfg["systemExtra"] = str(patch.get("systemExtra") or "")[:4000]
        if patch.get("clearKey"):
            cfg["apiKey"] = ""
        elif "apiKey" in patch:
            key = str(patch.get("apiKey") or "").strip()
            if key and "•" not in key and "***" not in key:
                cfg["apiKey"] = key[:4096]
    os.makedirs(os.path.dirname(CONFIG_PATH), exist_ok=True)
    tmp = CONFIG_PATH + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(cfg, fh, ensure_ascii=False, indent=2)
    try:
        os.replace(tmp, CONFIG_PATH)
    except Exception:
        with open(CONFIG_PATH, "w", encoding="utf-8") as fh:
            json.dump(cfg, fh, ensure_ascii=False, indent=2)
    return cfg


def mask_key(key):
    key = str(key or "")
    if not key:
        return ""
    if len(key) <= 8:
        return "•" * len(key)
    return key[:3] + "•" * min(8, max(4, len(key) - 7)) + key[-4:]


def public_config(cfg=None):
    cfg = cfg or load_config()
    return {
        "enabled": bool(cfg["enabled"]),
        "baseUrl": cfg["baseUrl"],
        "model": cfg["model"],
        "temperature": cfg["temperature"],
        "maxTokens": cfg["maxTokens"],
        "systemExtra": cfg.get("systemExtra", ""),
        "hasKey": bool(cfg.get("apiKey")),
        "keyMask": mask_key(cfg.get("apiKey", "")),
    }


def _endpoint(base_url):
    b = str(base_url or "").strip().rstrip("/")
    if b.endswith("/chat/completions"):
        return b
    return b + "/chat/completions"


def _extract_message(data):
    choices = data.get("choices") if isinstance(data, dict) else None
    if not choices:
        raise AgentError("大模型返回中没有 choices 字段", 502)
    msg = choices[0].get("message") if isinstance(choices[0], dict) else None
    content = ""
    if isinstance(msg, dict):
        content = msg.get("content")
    if content is None:
        content = choices[0].get("text", "")
    if isinstance(content, list):
        parts = []
        for p in content:
            if isinstance(p, dict):
                parts.append(str(p.get("text") or ""))
            else:
                parts.append(str(p))
        content = "".join(parts)
    return str(content or "")


def _extract_error(body, status):
    msg = ""
    try:
        j = json.loads(body)
        if isinstance(j, dict):
            e = j.get("error")
            if isinstance(e, dict):
                msg = str(e.get("message") or "")
            elif isinstance(e, str):
                msg = e
            if not msg:
                msg = str(j.get("message") or j.get("detail") or "")
    except Exception:
        msg = ""
    if not msg:
        msg = str(body or "")[:300]
    return f"大模型接口返回 HTTP {status}：{msg or '未知错误'}"


def request_chat(messages, cfg=None, temperature=None, max_tokens=None, timeout=90):
    """调用 OpenAI 兼容 /chat/completions，返回 (content, usage, model)。"""
    cfg = cfg or load_config()
    key = cfg.get("apiKey") or ""
    if not key:
        raise AgentError("尚未配置 API Key：请到「设置中心 → AI Agent」填写 OpenAI Key（或兼容接口的 Key）后再试。", 400)
    if not cfg.get("enabled", True):
        raise AgentError("AI Agent 已在设置中关闭，请先在「设置中心 → AI Agent」启用。", 400)
    url = _endpoint(cfg["baseUrl"])
    payload = {
        "model": cfg["model"],
        "messages": messages,
        "temperature": float(cfg["temperature"] if temperature is None else temperature),
        "max_tokens": int(cfg["maxTokens"] if max_tokens is None else max_tokens),
        "stream": False,
    }
    headers = {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + key,
        "Accept": "application/json",
        "User-Agent": "PillowSinger/0.7",
    }
    last = None
    for attempt in range(2):
        data = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(url, data=data, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read().decode("utf-8", "replace")
            j = json.loads(raw)
            content = _extract_message(j)
            usage = j.get("usage") if isinstance(j, dict) else None
            model = j.get("model") if isinstance(j, dict) and j.get("model") else payload["model"]
            return content, (usage or {}), str(model)
        except urllib.error.HTTPError as ex:
            body = ""
            try:
                body = ex.read().decode("utf-8", "replace")
            except Exception:
                pass
            last = AgentError(_extract_error(body, ex.code), 400 if ex.code in (400, 401, 403, 404, 429) else 502)
            # 某些兼容服务不支持 max_tokens / response_format 字段：去掉后重试一次
            if attempt == 0 and ex.code in (400, 422):
                payload.pop("max_tokens", None)
                continue
            break
        except urllib.error.URLError as ex:
            last = AgentError(f"无法连接大模型接口（{url}）：{getattr(ex, 'reason', ex)}", 502)
            break
        except TimeoutError:
            last = AgentError("大模型接口请求超时，请检查网络 / Base URL 或稍后重试", 504)
            break
        except Exception as ex:
            last = AgentError(f"调用大模型失败：{type(ex).__name__}: {ex}", 502)
            break
    raise last or AgentError("调用大模型失败", 502)


def parse_agent_content(text):
    """从模型输出中提取 {reply, actions}；兼容 ```json 代码块与前后多余文字。"""
    raw = str(text or "").strip()
    if not raw:
        return "", []
    s = raw
    m = re.match(r"^```(?:json)?\s*([\s\S]*?)\s*```$", s, flags=re.I)
    if m:
        s = m.group(1).strip()
    candidates = [s]
    i, j = s.find("{"), s.rfind("}")
    if i >= 0 and j > i and s[i:j + 1] != s:
        candidates.append(s[i:j + 1])
    for c in candidates:
        try:
            obj = json.loads(c)
        except Exception:
            continue
        if isinstance(obj, dict):
            actions = obj.get("actions")
            if actions is None:
                actions = obj.get("commands") or obj.get("ops") or []
            if not isinstance(actions, list):
                actions = []
            reply = obj.get("reply")
            if reply is None:
                reply = obj.get("message") or obj.get("answer") or ""
            return str(reply), [a for a in actions if isinstance(a, dict)]
    # 不是 JSON：当作纯文本回复
    return raw, []


def build_messages(body, cfg):
    lang = str(body.get("lang") or "zh").lower()
    if lang.startswith("en"):
        base = BASE_RULES["en"]
    elif lang.startswith("ja"):
        base = BASE_RULES["ja"]
    else:
        base = BASE_RULES["zh"]
    system_parts = [base]
    extra_sys = str(body.get("system") or "").strip()
    if extra_sys:
        system_parts.append(extra_sys[:12000])
    extra_cfg = str(cfg.get("systemExtra") or "").strip()
    if extra_cfg:
        system_parts.append("用户补充指令：\n" + extra_cfg[:4000])
    ctx = str(body.get("context") or "").strip()
    if ctx:
        system_parts.append("以下是当前工程上下文（JSON）：\n" + ctx[:24000])
    msgs = [{"role": "system", "content": "\n\n".join(system_parts)}]
    history = body.get("messages") or []
    for m in history[-24:]:
        if not isinstance(m, dict):
            continue
        role = m.get("role")
        if role not in ("user", "assistant"):
            continue
        content = str(m.get("content") or "")[:16000]
        if content:
            msgs.append({"role": role, "content": content})
    return msgs


def chat(body):
    cfg = load_config()
    msgs = build_messages(body or {}, cfg)
    if not any(m.get("role") == "user" for m in msgs):
        raise AgentError("缺少用户消息", 400)
    t0 = time.time()
    content, usage, model = request_chat(msgs, cfg)
    reply, actions = parse_agent_content(content)
    return {
        "ok": True,
        "reply": reply,
        "actions": actions,
        "raw": content,
        "usage": usage,
        "model": model,
        "latencyMs": int((time.time() - t0) * 1000),
    }


def test_connection(body=None):
    cfg = load_config()
    body = body or {}
    if body.get("baseUrl") or body.get("model"):
        patch = {}
        for k in ("baseUrl", "model", "temperature", "maxTokens", "apiKey"):
            if k in body and body[k] not in (None, ""):
                patch[k] = body[k]
        if patch:
            cfg = dict(cfg)
            for k, v in patch.items():
                if k == "apiKey" and ("•" in str(v) or "***" in str(v)):
                    continue
                cfg[k] = v
    msgs = [
        {"role": "system", "content": "You are a connection test. Reply with the single word: pong"},
        {"role": "user", "content": "ping"},
    ]
    t0 = time.time()
    content, usage, model = request_chat(msgs, cfg, temperature=0, max_tokens=16, timeout=30)
    return {"ok": True, "reply": str(content)[:200], "model": model, "usage": usage or {}, "latencyMs": int((time.time() - t0) * 1000)}
