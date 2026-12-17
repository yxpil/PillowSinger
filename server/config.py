# -*- coding: utf-8 -*-
"""PillowSinger 全局路径与常量。"""
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP_DIR = os.path.join(ROOT, "app")
WORK = os.path.join(ROOT, "work")
JOBS_DIR = os.path.join(WORK, "jobs")
AUDIO_DIR = os.path.join(WORK, "audio")
RENDER_DIR = os.path.join(WORK, "render")
TRAIN_DIR = os.path.join(WORK, "train")
PROJECTS_DIR = os.path.join(WORK, "projects")
MODELS_DIR = os.path.join(ROOT, "models")
VOICES_DIR = os.path.join(MODELS_DIR, "voices")
PLUGINS_DIR = os.path.join(ROOT, "plugins")
LOGS_DIR = os.path.join(ROOT, "logs")

APP_NAME = "PillowSinger"
VERSION = "0.14.0"
PLNP_FORMAT = "PLNP"
PLNP_VERSION = 1

for _d in (WORK, JOBS_DIR, AUDIO_DIR, RENDER_DIR, TRAIN_DIR, PROJECTS_DIR, VOICES_DIR, PLUGINS_DIR, LOGS_DIR):
    os.makedirs(_d, exist_ok=True)


def rel(path):
    """把绝对路径转成相对项目根的 posix 风格路径（给前端/压缩包用）。"""
    try:
        return os.path.relpath(path, ROOT).replace("\\", "/")
    except Exception:
        return path


def abs_in_root(p):
    """把前端传来的相对路径限制在项目根内，防止越权。"""
    if not p:
        return None
    p = p.replace("\\", "/")
    full = os.path.abspath(os.path.join(ROOT, p))
    if not full.startswith(os.path.abspath(ROOT)):
        return None
    return full
