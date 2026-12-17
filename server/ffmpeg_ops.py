# -*- coding: utf-8 -*-
"""FFmpeg 音频工坊（v0.9）：滤镜处理 / 深度分析 / 多格式转码。

所有滤镜处理与分析都直接调用内置 FFmpeg（imageio-ffmpeg 自带 9.x 二进制），
元数据（ops / analysis / formats）由 `/api/ffmpeg/ops` 下发给前端动态生成界面，单一事实来源。
"""
import base64
import os
import re
import time
import uuid

import numpy as np

from server import config, ffmpeg_util
from server.ffmpeg_formats import GROUPS as _FMT_GROUPS


def _n(v):
    """数字 → 滤镜参数字符串（最多 6 位小数，去掉多余的 0）。"""
    try:
        f = float(v)
    except Exception:
        f = 0.0
    s = f"{f:.6f}".rstrip("0").rstrip(".")
    return s if s not in ("", "-0") else "0"


def _i(v):
    return str(int(round(float(v))))


def _db2lin(db):
    return 10.0 ** (float(db) / 20.0)


def _clamp(v, lo, hi):
    return max(lo, min(hi, float(v)))


EQ_FREQS = [65, 92, 131, 185, 262, 370, 523, 740, 1047, 1480, 2093, 2960, 4186, 5920, 8372, 11840, 16744, 20000]

# ---------------------------------------------------------------------- 滤镜操作定义
# 每个操作：id / cat / label / desc / params（与前端表单字段一致）/ build(params, sr, ch) -> 滤镜字符串列表
FILTER_OPS = [
    # ================= 响度 / 动态
    {
        "id": "loudnorm", "cat": "FFmpeg 响度 / 动态", "label": "响度标准化 EBU R128",
        "desc": "两遍 loudnorm：先测量再线性标准化到目标响度 / 真峰值 / 响度范围（播客、流媒体交付标准）",
        "special": "loudnorm",
        "params": [
            {"key": "I", "label": "目标响度 Integrated（LUFS）", "def": -16, "min": -30, "max": -9, "step": 0.5},
            {"key": "TP", "label": "真峰值上限 True Peak（dBTP）", "def": -1.5, "min": -9, "max": 0, "step": 0.5},
            {"key": "LRA", "label": "响度范围 LRA（LU）", "def": 11, "min": 1, "max": 30, "step": 1},
        ],
    },
    {
        "id": "dynaudnorm", "cat": "FFmpeg 响度 / 动态", "label": "动态归一 Dynaudnorm",
        "desc": "逐帧自适应增益，把忽大忽小的语音 / 人声压到接近一致（比压缩器更透明）",
        "params": [
            {"key": "framelen", "label": "帧长（ms）", "def": 500, "min": 10, "max": 8000, "step": 10},
            {"key": "gausssize", "label": "高斯窗大小", "def": 31, "min": 3, "max": 301, "step": 2},
            {"key": "peak", "label": "峰值上限 0–1", "def": 0.9, "min": 0.1, "max": 1, "step": 0.05},
            {"key": "maxgain", "label": "最大增益（倍）", "def": 10, "min": 1, "max": 30, "step": 1},
            {"key": "targetrms", "label": "目标 RMS（0=自动）", "def": 0, "min": 0, "max": 1, "step": 0.05},
            {"key": "threshold", "label": "压缩阈值 0–1（0=关闭）", "def": 0, "min": 0, "max": 1, "step": 0.05},
        ],
    },
    {
        "id": "speechnorm", "cat": "FFmpeg 响度 / 动态", "label": "语音归一 Speechnorm",
        "desc": "面向语音的峰值归一 / 动态扩展压缩，让轻声更清晰、整体更均匀",
        "params": [
            {"key": "peak", "label": "目标峰值 0–1", "def": 0.9, "min": 0.5, "max": 1, "step": 0.05},
            {"key": "expansion", "label": "最大扩展倍数", "def": 2, "min": 1, "max": 10, "step": 0.5},
            {"key": "compression", "label": "最大压缩倍数", "def": 2.5, "min": 1, "max": 10, "step": 0.5},
            {"key": "threshold", "label": "阈值 0–1", "def": 0, "min": 0, "max": 0.5, "step": 0.01},
        ],
    },
    {
        "id": "agate", "cat": "FFmpeg 响度 / 动态", "label": "噪声门 Agate",
        "desc": "向下扩展式噪声门：低于阈值的声音按比例压低，消除底噪与尾音残留",
        "params": [
            {"key": "threshold_db", "label": "阈值（dB）", "def": -45, "min": -80, "max": 0, "step": 1},
            {"key": "ratio", "label": "压缩比（1–20）", "def": 2, "min": 1, "max": 20, "step": 0.5},
            {"key": "attack", "label": "启动时间（ms）", "def": 20, "min": 0.1, "max": 500, "step": 1},
            {"key": "release", "label": "释放时间（ms）", "def": 250, "min": 5, "max": 4000, "step": 10},
            {"key": "range_db", "label": "最大衰减（dB）", "def": -24, "min": -80, "max": 0, "step": 1},
            {"key": "knee", "label": "拐点（dB）", "def": 2.8, "min": 1, "max": 8, "step": 0.1},
        ],
    },
    {
        "id": "acompressor", "cat": "FFmpeg 响度 / 动态", "label": "压缩器 Acompressor",
        "desc": "FFmpeg 前馈压缩器：阈值 / 压缩比 / 启动 / 释放 / 补偿增益 / 拐点",
        "params": [
            {"key": "threshold_db", "label": "阈值（dB）", "def": -20, "min": -60, "max": 0, "step": 0.5},
            {"key": "ratio", "label": "压缩比（1–20）", "def": 3, "min": 1, "max": 20, "step": 0.5},
            {"key": "attack", "label": "启动时间（ms）", "def": 20, "min": 0.1, "max": 200, "step": 1},
            {"key": "release", "label": "释放时间（ms）", "def": 250, "min": 5, "max": 4000, "step": 10},
            {"key": "makeup_db", "label": "补偿增益（dB）", "def": 0, "min": 0, "max": 36, "step": 0.5},
            {"key": "knee", "label": "拐点（dB）", "def": 2.8, "min": 1, "max": 8, "step": 0.1},
        ],
    },
    {
        "id": "alimiter", "cat": "FFmpeg 响度 / 动态", "label": "限幅器 Alimiter",
        "desc": "前视限幅器（lookahead）：严格把峰值压到天花板以下，防止削波",
        "params": [
            {"key": "ceiling_db", "label": "天花板（dBTP）", "def": -1, "min": -24, "max": 0, "step": 0.5},
            {"key": "attack", "label": "前视攻击时间（ms）", "def": 5, "min": 0.1, "max": 80, "step": 0.5},
            {"key": "release", "label": "释放时间（ms）", "def": 50, "min": 1, "max": 8000, "step": 1},
            {"key": "auto_level", "label": "自动电平", "type": "select", "def": "0",
             "options": [{"v": "0", "l": "关闭（只限幅不拉高）"}, {"v": "1", "l": "开启（FFmpeg 默认）"}]},
        ],
    },
    {
        "id": "asoftclip", "cat": "FFmpeg 响度 / 动态", "label": "软削波 Softclip",
        "desc": "多种软削波曲线（tanh / atan / cubic…）+ 过采样，脏响且不刺耳",
        "params": [
            {"key": "type", "label": "曲线类型", "type": "select", "def": "tanh",
             "options": [{"v": "tanh", "l": "tanh"}, {"v": "atan", "l": "atan"}, {"v": "cubic", "l": "cubic"}, {"v": "exp", "l": "exp"},
                         {"v": "alg", "l": "alg"}, {"v": "quintic", "l": "quintic"}, {"v": "sin", "l": "sin"}, {"v": "erf", "l": "erf"}]},
            {"key": "threshold", "label": "阈值（1=1.0 满刻度）", "def": 1, "min": 0.05, "max": 1, "step": 0.05},
            {"key": "output", "label": "输出增益", "def": 1, "min": 0.05, "max": 4, "step": 0.05},
            {"key": "param", "label": "曲线参数", "def": 1, "min": 0.01, "max": 3, "step": 0.01},
            {"key": "oversample", "label": "过采样倍数", "type": "select", "def": "1",
             "options": [{"v": "1", "l": "1×"}, {"v": "2", "l": "2×"}, {"v": "4", "l": "4×"}, {"v": "8", "l": "8×"}]},
        ],
    },
    {
        "id": "aexciter", "cat": "FFmpeg 响度 / 动态", "label": "高频激励器 Aexciter",
        "desc": "为高频添加谐波（空气感 / 明亮度），适合人声与伴奏的临场感提升",
        "params": [
            {"key": "amount", "label": "激励量", "def": 1, "min": 0, "max": 10, "step": 0.1},
            {"key": "drive", "label": "谐波驱动", "def": 8.5, "min": 0.1, "max": 10, "step": 0.1},
            {"key": "blend", "label": "混合（-10–10）", "def": 0, "min": -10, "max": 10, "step": 0.5},
            {"key": "freq", "label": "作用频率下限（Hz）", "def": 7500, "min": 2000, "max": 12000, "step": 100},
        ],
    },
    {
        "id": "deesser", "cat": "FFmpeg 响度 / 动态", "label": "去齿音 Deesser",
        "desc": "自动衰减齿音频段（s / sh / z 的刺耳高频），人声后期常用",
        "params": [
            {"key": "intensity", "label": "强度 0–1", "def": 0.3, "min": 0, "max": 1, "step": 0.05},
            {"key": "max", "label": "最大去齿量 0–1", "def": 0.5, "min": 0, "max": 1, "step": 0.05},
            {"key": "freq", "label": "检测频率 0–1", "def": 0.5, "min": 0, "max": 1, "step": 0.05},
        ],
    },
    {
        "id": "dialogue", "cat": "FFmpeg 响度 / 动态", "label": "对白增强 Dialoguenhance",
        "desc": "提取并增强中置对白成分，让影视 / 采访人声在复杂背景中更清楚",
        "out_ch": 2,
        "params": [
            {"key": "original", "label": "原始信号比例", "def": 1, "min": 0, "max": 1, "step": 0.05},
            {"key": "enhance", "label": "对白增强倍数", "def": 1.5, "min": 0, "max": 3, "step": 0.1},
            {"key": "voice", "label": "语音检测因子（2–32）", "def": 2, "min": 2, "max": 32, "step": 1},
        ],
    },
    # ================= 音色 / 空间
    {
        "id": "ff_eq", "cat": "FFmpeg 音色 / 空间", "label": "18 段图示均衡",
        "desc": "superequalizer 18 段固定频点均衡（65 Hz–20 kHz，每段 -24…+12 dB），内置流行 / 摇滚 / 人声等预设",
        "params": [
            {"key": "gains", "label": "频段增益（dB）", "type": "bands", "freqs": EQ_FREQS, "def": [0] * 18, "min": -24, "max": 12, "step": 0.5},
        ],
    },
    {
        "id": "aecho", "cat": "FFmpeg 音色 / 空间", "label": "多抽头回声 Aecho",
        "desc": "带输入 / 输出增益的延迟回声（FFmpeg aecho），比单回声更适合营造空间",
        "params": [
            {"key": "in_gain", "label": "输入增益", "def": 0.6, "min": 0, "max": 1, "step": 0.05},
            {"key": "out_gain", "label": "输出增益", "def": 0.5, "min": 0, "max": 1, "step": 0.05},
            {"key": "delay_ms", "label": "延迟（ms）", "def": 300, "min": 10, "max": 2000, "step": 5},
            {"key": "decays", "label": "衰减系数 0–0.95", "def": 0.4, "min": 0, "max": 0.95, "step": 0.05},
        ],
    },
    {
        "id": "chorus_ff", "cat": "FFmpeg 音色 / 空间", "label": "合唱 Chorus（FFmpeg）",
        "desc": "双声部延迟调制合唱，声音更宽、更厚",
        "params": [
            {"key": "in_gain", "label": "输入增益", "def": 0.5, "min": 0, "max": 1, "step": 0.05},
            {"key": "out_gain", "label": "输出增益", "def": 0.7, "min": 0, "max": 1, "step": 0.05},
            {"key": "delay_ms", "label": "基础延迟（ms）", "def": 55, "min": 10, "max": 100, "step": 1},
            {"key": "decay", "label": "衰减", "def": 0.4, "min": 0, "max": 1, "step": 0.05},
            {"key": "speed", "label": "调制速度（Hz）", "def": 0.3, "min": 0.05, "max": 5, "step": 0.05},
            {"key": "depth", "label": "调制深度", "def": 0.4, "min": 0, "max": 1, "step": 0.05},
        ],
    },
    {
        "id": "flanger", "cat": "FFmpeg 音色 / 空间", "label": "镶边 Flanger",
        "desc": "短延迟扫频 + 反馈，产生金属扫掠 / 喷气机式音色",
        "params": [
            {"key": "delay", "label": "基础延迟（ms）", "def": 0, "min": 0, "max": 30, "step": 0.5},
            {"key": "depth", "label": "扫频深度（ms）", "def": 2, "min": 0, "max": 10, "step": 0.1},
            {"key": "regen", "label": "反馈（-95–95%）", "def": 0, "min": -95, "max": 95, "step": 1},
            {"key": "width", "label": "湿声比例（0–100%）", "def": 71, "min": 0, "max": 100, "step": 1},
            {"key": "speed", "label": "扫频速度（Hz）", "def": 0.5, "min": 0.1, "max": 10, "step": 0.1},
            {"key": "phase", "label": "声道相位差（0–100%）", "def": 25, "min": 0, "max": 100, "step": 1},
        ],
    },
    {
        "id": "aphaser", "cat": "FFmpeg 音色 / 空间", "label": "相位器 Aphaser",
        "desc": "全通滤波器扫频，制造旋转 / 迷幻的相位移动感",
        "params": [
            {"key": "in_gain", "label": "输入增益", "def": 0.4, "min": 0, "max": 1, "step": 0.05},
            {"key": "out_gain", "label": "输出增益", "def": 0.74, "min": 0, "max": 2, "step": 0.05},
            {"key": "delay", "label": "延迟（ms）", "def": 3, "min": 0, "max": 5, "step": 0.1},
            {"key": "decay", "label": "衰减（0–0.99）", "def": 0.4, "min": 0, "max": 0.99, "step": 0.01},
            {"key": "speed", "label": "调制速度（0.1–2）", "def": 0.5, "min": 0.1, "max": 2, "step": 0.05},
        ],
    },
    {
        "id": "vibrato_ff", "cat": "FFmpeg 音色 / 空间", "label": "颤动 Vibrato（FFmpeg）",
        "desc": "周期性延迟调制（FFmpeg vibrato），适合吉他 / 弦乐的柔和颤动",
        "params": [
            {"key": "f", "label": "频率（Hz）", "def": 5, "min": 0.1, "max": 14, "step": 0.1},
            {"key": "d", "label": "深度 0–1", "def": 0.5, "min": 0, "max": 1, "step": 0.05},
        ],
    },
    {
        "id": "apulsator", "cat": "FFmpeg 音色 / 空间", "label": "脉冲声像 Apulsator",
        "desc": "自动左右声像摆动 / 颤音效果（需立体声，单声道会自动转立体声）",
        "stereo": True,
        "params": [
            {"key": "hz", "label": "频率（Hz）", "def": 2, "min": 0.01, "max": 20, "step": 0.01},
            {"key": "width", "label": "脉冲宽度 0–2", "def": 1, "min": 0, "max": 2, "step": 0.05},
            {"key": "mode", "label": "波形", "type": "select", "def": "sine",
             "options": [{"v": "sine", "l": "正弦"}, {"v": "square", "l": "方波"}, {"v": "triangle", "l": "三角"},
                         {"v": "sawup", "l": "锯齿上"}, {"v": "sawdown", "l": "锯齿下"}]},
            {"key": "amount", "label": "调制量 0–1", "def": 1, "min": 0, "max": 1, "step": 0.05},
            {"key": "offset_r", "label": "右声道相位偏移 0–1", "def": 0.5, "min": 0, "max": 1, "step": 0.05},
        ],
    },
    {
        "id": "stereowiden", "cat": "FFmpeg 音色 / 空间", "label": "立体声展宽 Stereowiden",
        "desc": "带反馈 / 交叉馈送的立体声展宽（需立体声，单声道自动转立体声）",
        "stereo": True,
        "params": [
            {"key": "delay", "label": "延迟（ms）", "def": 20, "min": 1, "max": 100, "step": 1},
            {"key": "feedback", "label": "反馈 0–0.9", "def": 0.3, "min": 0, "max": 0.9, "step": 0.05},
            {"key": "crossfeed", "label": "交叉馈送 0–0.8", "def": 0.3, "min": 0, "max": 0.8, "step": 0.05},
            {"key": "drymix", "label": "干声混合 0–1", "def": 0.8, "min": 0, "max": 1, "step": 0.05},
        ],
    },
    {
        "id": "extrastereo", "cat": "FFmpeg 音色 / 空间", "label": "超立体声 Extrastereo",
        "desc": "增大左右声道差值，让声场更宽（需立体声）",
        "stereo": True,
        "params": [
            {"key": "m", "label": "声道差值系数（1=原样）", "def": 1.5, "min": 0, "max": 4, "step": 0.1},
            {"key": "c", "label": "削波保护", "type": "select", "def": "1", "options": [{"v": "1", "l": "开启"}, {"v": "0", "l": "关闭"}]},
        ],
    },
    {
        "id": "haas", "cat": "FFmpeg 音色 / 空间", "label": "Haas 展宽 Haas",
        "desc": " Haas 效应：把中置/侧声道以微小时间差送入左右，制造宽阔声场（需立体声）".strip(),
        "stereo": True,
        "params": [
            {"key": "side_gain", "label": "侧声道增益", "def": 1, "min": 0.1, "max": 4, "step": 0.1},
            {"key": "middle_source", "label": "中置来源", "type": "select", "def": "mid",
             "options": [{"v": "mid", "l": "中置混合"}, {"v": "left", "l": "左声道"}, {"v": "right", "l": "右声道"}]},
            {"key": "left_delay", "label": "左延迟（ms）", "def": 2, "min": 0, "max": 40, "step": 0.05},
            {"key": "right_delay", "label": "右延迟（ms）", "def": 12, "min": 0, "max": 40, "step": 0.05},
        ],
    },
    {
        "id": "crossfeed", "cat": "FFmpeg 音色 / 空间", "label": "耳机交叉馈送 Crossfeed",
        "desc": "把左右声道少量互馈，减轻耳机听感的头中效应（需立体声）",
        "stereo": True,
        "params": [
            {"key": "strength", "label": "强度 0–1", "def": 0.2, "min": 0, "max": 1, "step": 0.05},
            {"key": "range", "label": "声场宽度 0–1", "def": 0.5, "min": 0, "max": 1, "step": 0.05},
            {"key": "slope", "label": "曲线斜率 0.01–1", "def": 0.5, "min": 0.01, "max": 1, "step": 0.05},
            {"key": "level_in", "label": "输入电平", "def": 0.9, "min": 0, "max": 1, "step": 0.05},
            {"key": "level_out", "label": "输出电平", "def": 1, "min": 0, "max": 1, "step": 0.05},
        ],
    },
    {
        "id": "crystalizer", "cat": "FFmpeg 音色 / 空间", "label": "水晶增强 Crystalizer",
        "desc": "对瞬态与高频做动态增强，提升清晰度与亮度（强度正负可调）",
        "params": [
            {"key": "i", "label": "强度（-10–10）", "def": 2, "min": -10, "max": 10, "step": 0.5},
            {"key": "c", "label": "削波保护", "type": "select", "def": "1", "options": [{"v": "1", "l": "开启"}, {"v": "0", "l": "关闭"}]},
        ],
    },
    {
        "id": "ff_pan", "cat": "FFmpeg 音色 / 空间", "label": "声道重映射 Pan",
        "desc": "左右声道互换 / 仅保留左或右 / 中置混合（需立体声或多声道素材，输出立体声）",
        "require_multi": True, "out_ch": 2,
        "params": [
            {"key": "mode", "label": "模式", "type": "select", "def": "swap",
             "options": [{"v": "swap", "l": "左右互换"}, {"v": "left", "l": "仅保留左声道 → 双声道"}, {"v": "right", "l": "仅保留右声道 → 双声道"},
                         {"v": "mid", "l": "中置混合（L+R）/2 → 双声道"}]},
        ],
    },
    # ================= 时间 / 修复
    {
        "id": "ff_tempo", "cat": "FFmpeg 时间 / 修复", "label": "变速不变调 ATempo",
        "desc": "FFmpeg WSOLA 变速（保持音高），0.25–4 倍自动串联多级 atempo",
        "params": [{"key": "tempo", "label": "速度倍率（>1 加速）", "def": 1.25, "min": 0.25, "max": 4, "step": 0.01}],
    },
    {
        "id": "rubberband", "cat": "FFmpeg 时间 / 修复", "label": "高保真变速变调 Rubber Band",
        "desc": "Rubber Band 算法：可同时独立调节速度与音高，音质优于普通重采样（适合人声微调）",
        "params": [
            {"key": "pitch_st", "label": "变调（半音，±12）", "def": 0, "min": -12, "max": 12, "step": 1},
            {"key": "tempo", "label": "速度倍率（0.25–4）", "def": 1, "min": 0.25, "max": 4, "step": 0.01},
        ],
    },
    {
        "id": "ff_pitch", "cat": "FFmpeg 时间 / 修复", "label": "变调不变速（重采样）",
        "desc": "asetrate 重采样 + atempo 补偿时长：变调同时保持时长（±12 半音）",
        "params": [{"key": "semitones", "label": "变调（半音，±12）", "def": 2, "min": -12, "max": 12, "step": 1}],
    },
    {
        "id": "ff_silenceremove", "cat": "FFmpeg 时间 / 修复", "label": "去静音 Silenceremove",
        "desc": "FFmpeg silenceremove：裁掉首尾静音；「中段」模式还会删除句子之间的长静音",
        "params": [
            {"key": "mode", "label": "模式", "type": "select", "def": "both",
             "options": [{"v": "both", "l": "仅首尾静音"}, {"v": "middle", "l": "首尾 + 中段长静音"}]},
            {"key": "threshold_db", "label": "静音阈值（dB）", "def": -45, "min": -80, "max": -10, "step": 1},
            {"key": "min_dur", "label": "最短静音时长（秒）", "def": 0.25, "min": 0.05, "max": 5, "step": 0.05},
        ],
    },
    {
        "id": "adeclip", "cat": "FFmpeg 时间 / 修复", "label": "去削波修复 Adeclip",
        "desc": "自回归插值修复已经削波的波峰（录音过载爆音修复）",
        "params": [
            {"key": "threshold", "label": "检测阈值 1–100", "def": 10, "min": 1, "max": 100, "step": 1},
            {"key": "window", "label": "窗口大小（ms）", "def": 55, "min": 10, "max": 100, "step": 1},
            {"key": "overlap", "label": "窗口重叠（%）", "def": 75, "min": 50, "max": 95, "step": 1},
            {"key": "arorder", "label": "自回归阶数 0–25", "def": 8, "min": 0, "max": 25, "step": 1},
        ],
    },
    {
        "id": "afftdn", "cat": "FFmpeg 时间 / 修复", "label": "频谱降噪 Afftdn（细化）",
        "desc": "FFT 频域降噪：可控制降噪量 / 噪声底 / 跟踪噪声 / 增益平滑，比默认更干净或更保留细节",
        "params": [
            {"key": "nr", "label": "降噪量（dB，6–60）", "def": 12, "min": 6, "max": 60, "step": 1},
            {"key": "nf", "label": "噪声底（dB，-80…-20）", "def": -50, "min": -80, "max": -20, "step": 1},
            {"key": "tn", "label": "跟踪噪声变化", "type": "select", "def": "0", "options": [{"v": "0", "l": "关闭"}, {"v": "1", "l": "开启"}]},
            {"key": "gs", "label": "增益平滑半径（0–50）", "def": 0, "min": 0, "max": 50, "step": 1},
        ],
    },
    {
        "id": "anlmdn", "cat": "FFmpeg 时间 / 修复", "label": "非局部均值降噪 Anlmdn",
        "desc": "非局部均值降噪，擅长处理持续的嘶嘶声而不过度涂抹（FFmpeg 9.0.2 Windows 构建下该滤镜存在随机内存崩溃缺陷，已自动停用；推荐改用「FFT 降噪 afftdn」或「门限降噪 agate」）",
        "disabled": True,
        "disabled_reason": "当前内置的 FFmpeg 9.0.2 Windows 构建中 anlmdn 滤镜存在随机内存崩溃缺陷（实测大多数素材直接以 0xC0000005 / 0xC0000374 退出，属 FFmpeg 上游问题），为避免处理后端或损坏音频已自动停用；请改用「FFT 降噪 afftdn」或「门限降噪 agate」，二者同样能处理宽带嘶嘶声。",
        "params": [
            {"key": "strength", "label": "降噪强度（0.00001–0.005）", "def": 0.0002, "min": 0.00001, "max": 0.005, "step": 0.00001},
            {"key": "patch_ms", "label": "块时长（ms）", "def": 2, "min": 1, "max": 20, "step": 0.5},
            {"key": "research_ms", "label": "搜索时长（ms）", "def": 6, "min": 2, "max": 40, "step": 0.5},
            {"key": "smooth", "label": "平滑系数（1–1000）", "def": 11, "min": 1, "max": 1000, "step": 1},
        ],
    },
]


def _build_eq(p, sr, ch):
    gains = p.get("gains") or []
    parts = []
    for i in range(18):
        db = float(gains[i]) if i < len(gains) else 0.0
        lin = _clamp(10.0 ** (db / 20.0), 0.0, 20.0)
        parts.append(f"{i + 1}b={lin:.4f}")
    return ["superequalizer=" + ":".join(parts)]


def _build_loudnorm(p, sr, ch):
    return [f"loudnorm=I={_n(p['I'])}:TP={_n(p['TP'])}:LRA={_n(p['LRA'])}"]  # special 分支不会用到


def _build_dynaudnorm(p, sr, ch):
    return [f"dynaudnorm=framelen={_i(p['framelen'])}:gausssize={_i(p['gausssize'])}:peak={_n(p['peak'])}:maxgain={_n(p['maxgain'])}:targetrms={_n(p['targetrms'])}:threshold={_n(p['threshold'])}"]


def _build_speechnorm(p, sr, ch):
    return [f"speechnorm=peak={_n(p['peak'])}:expansion={_n(p['expansion'])}:compression={_n(p['compression'])}:threshold={_n(p['threshold'])}"]


def _build_agate(p, sr, ch):
    th = _clamp(_db2lin(p["threshold_db"]), 0.000001, 1.0)
    rng = _clamp(_db2lin(p["range_db"]), 0.000001, 1.0)
    return [f"agate=threshold={th:.6f}:ratio={_n(p['ratio'])}:attack={_n(p['attack'])}:release={_n(p['release'])}:range={rng:.6f}:knee={_n(p['knee'])}"]


def _build_acompressor(p, sr, ch):
    th = _clamp(_db2lin(p["threshold_db"]), 0.000976563, 1.0)
    mk = _clamp(_db2lin(p["makeup_db"]), 1.0, 64.0)
    return [f"acompressor=threshold={th:.6f}:ratio={_n(p['ratio'])}:attack={_n(p['attack'])}:release={_n(p['release'])}:makeup={mk:.4f}:knee={_n(p['knee'])}"]


def _build_alimiter(p, sr, ch):
    lim = _clamp(_db2lin(p["ceiling_db"]), 0.0625, 1.0)
    lvl = "1" if str(p.get("auto_level", "0")) == "1" else "0"
    return [f"alimiter=limit={lim:.6f}:attack={_n(p['attack'])}:release={_n(p['release'])}:level={lvl}"]


def _build_asoftclip(p, sr, ch):
    return [f"asoftclip=type={p['type']}:threshold={_n(p['threshold'])}:output={_n(p['output'])}:param={_n(p['param'])}:oversample={_i(p['oversample'])}"]


def _build_aexciter(p, sr, ch):
    return [f"aexciter=amount={_n(p['amount'])}:drive={_n(p['drive'])}:blend={_n(p['blend'])}:freq={_n(p['freq'])}"]


def _build_deesser(p, sr, ch):
    return [f"deesser=i={_n(p['intensity'])}:m={_n(p['max'])}:f={_n(p['freq'])}"]


def _build_dialogue(p, sr, ch):
    # dialoguenhance 固定输出 3 声道（L/R/C），这里在滤镜链里显式下混回立体声
    return [f"dialoguenhance=original={_n(p['original'])}:enhance={_n(p['enhance'])}:voice={_n(p['voice'])},aformat=channel_layouts=stereo"]


def _build_aecho(p, sr, ch):
    return [f"aecho={_n(p['in_gain'])}:{_n(p['out_gain'])}:{_i(p['delay_ms'])}:{_n(p['decays'])}"]


def _build_chorus(p, sr, ch):
    ig, og = _n(p["in_gain"]), _n(p["out_gain"])
    d = float(p["delay_ms"]); d2 = min(100.0, d + 9.0)
    dy = float(p["decay"]); dy2 = max(0.0, min(1.0, dy * 0.9))
    sp = float(p["speed"]); sp2 = min(5.0, sp * 1.15)
    dep = max(0.0, min(1.0, float(p["depth"])))
    dep2 = max(0.0, min(1.0, dep * 0.8))
    # chorus 必须使用命名选项（位置参数写法 v9 会报 No option name）
    return [f"chorus=in_gain={ig}:out_gain={og}:delays={_n(d)}|{_n(d2)}:decays={_n(dy)}|{_n(dy2)}:speeds={_n(sp)}|{_n(sp2)}:depths={_n(dep)}|{_n(dep2)}"]


def _build_flanger(p, sr, ch):
    return [f"flanger=delay={_n(p['delay'])}:depth={_n(p['depth'])}:regen={_n(p['regen'])}:width={_n(p['width'])}:speed={_n(p['speed'])}:phase={_n(p['phase'])}"]


def _build_aphaser(p, sr, ch):
    return [f"aphaser=in_gain={_n(p['in_gain'])}:out_gain={_n(p['out_gain'])}:delay={_n(p['delay'])}:decay={_n(p['decay'])}:speed={_n(p['speed'])}"]


def _build_vibrato(p, sr, ch):
    return [f"vibrato=f={_n(p['f'])}:d={_n(p['d'])}"]


def _build_apulsator(p, sr, ch):
    return [f"apulsator=hz={_n(p['hz'])}:mode={p['mode']}:amount={_n(p['amount'])}:width={_n(p['width'])}:offset_r={_n(p['offset_r'])}"]


def _build_stereowiden(p, sr, ch):
    return [f"stereowiden=delay={_n(p['delay'])}:feedback={_n(p['feedback'])}:crossfeed={_n(p['crossfeed'])}:drymix={_n(p['drymix'])}"]


def _build_extrastereo(p, sr, ch):
    c = "1" if str(p.get("c", "1")) == "1" else "0"
    return [f"extrastereo=m={_n(p['m'])}:c={c}"]


def _build_haas(p, sr, ch):
    return [f"haas=side_gain={_n(p['side_gain'])}:middle_source={p['middle_source']}:left_delay={_n(p['left_delay'])}:right_delay={_n(p['right_delay'])}"]


def _build_crossfeed(p, sr, ch):
    return [f"crossfeed=strength={_n(p['strength'])}:range={_n(p['range'])}:slope={_n(p['slope'])}:level_in={_n(p['level_in'])}:level_out={_n(p['level_out'])}"]


def _build_crystalizer(p, sr, ch):
    c = "1" if str(p.get("c", "1")) == "1" else "0"
    return [f"crystalizer=i={_n(p['i'])}:c={c}"]


def _build_pan(p, sr, ch):
    m = p.get("mode", "swap")
    if m == "left":
        return ["pan=stereo|c0=c0|c1=c0"]
    if m == "right":
        return ["pan=stereo|c0=c1|c1=c1"]
    if m == "mid":
        return ["pan=stereo|c0=0.5*c0+0.5*c1|c1=0.5*c0+0.5*c1"]
    return ["pan=stereo|c0=c1|c1=c0"]


def _build_tempo(p, sr, ch):
    t = float(p["tempo"])
    if abs(t - 1.0) < 1e-4:
        return ["anull"]
    steps = []
    rem = t
    while rem > 2.0:
        steps.append("atempo=2")
        rem /= 2.0
    while rem < 0.5:
        steps.append("atempo=0.5")
        rem /= 0.5
    steps.append(f"atempo={_n(rem)}")
    return steps


def _build_rubberband(p, sr, ch):
    st = float(p["pitch_st"]); tempo = float(p["tempo"])
    pitch = 2.0 ** (st / 12.0)
    return [f"rubberband=tempo={_n(tempo)}:pitch={_n(pitch)}"]


def _build_pitch(p, sr, ch):
    st = float(p["semitones"])
    if abs(st) < 1e-6:
        return ["anull"]
    ratio = 2.0 ** (st / 12.0)
    return [f"asetrate={int(round(sr * ratio))},aresample={int(sr)},atempo={_n(1.0 / ratio)}"]


def _build_silenceremove(p, sr, ch):
    th = _clamp(_db2lin(p["threshold_db"]), 1e-6, 1.0)
    d = _n(p["min_dur"])
    one = f"silenceremove=start_periods=1:start_duration={d}:start_threshold={th:.6f}:detection=rms"
    both = f"{one},areverse,{one},areverse"
    if p.get("mode") == "middle":
        both += f",silenceremove=stop_periods=-1:stop_duration={d}:stop_threshold={th:.6f}:detection=rms"
    return [both]


def _build_adeclip(p, sr, ch):
    return [f"adeclip=window={_i(p['window'])}:overlap={_i(p['overlap'])}:arorder={_i(p['arorder'])}:threshold={_n(p['threshold'])}"]


def _build_afftdn(p, sr, ch):
    tn = "1" if str(p.get("tn", "0")) == "1" else "0"
    return [f"afftdn=nr={_n(p['nr'])}:nf={_n(p['nf'])}:tn={tn}:gs={_i(p['gs'])}"]


def _build_anlmdn(p, sr, ch):
    # 时长参数必须带单位后缀（如 0.002s）；写成裸小数在 v9 默认写法下可能触发访问违例崩溃
    pms = _clamp(p["patch_ms"], 1.0, 20.0)
    rms = max(_clamp(p["research_ms"], 2.0, 40.0), pms * 2.0)
    return [f"anlmdn=s={_n(p['strength'])}:p={_n(pms * 0.001)}s:r={_n(rms * 0.001)}s:m={_i(p['smooth'])}"]


_BUILDERS = {
    "loudnorm": _build_loudnorm, "dynaudnorm": _build_dynaudnorm, "speechnorm": _build_speechnorm,
    "agate": _build_agate, "acompressor": _build_acompressor, "alimiter": _build_alimiter,
    "asoftclip": _build_asoftclip, "aexciter": _build_aexciter, "deesser": _build_deesser,
    "dialogue": _build_dialogue, "ff_eq": _build_eq, "aecho": _build_aecho, "chorus_ff": _build_chorus,
    "flanger": _build_flanger, "aphaser": _build_aphaser, "vibrato_ff": _build_vibrato,
    "apulsator": _build_apulsator, "stereowiden": _build_stereowiden, "extrastereo": _build_extrastereo,
    "haas": _build_haas, "crossfeed": _build_crossfeed, "crystalizer": _build_crystalizer, "ff_pan": _build_pan,
    "ff_tempo": _build_tempo, "rubberband": _build_rubberband, "ff_pitch": _build_pitch,
    "ff_silenceremove": _build_silenceremove, "adeclip": _build_adeclip, "afftdn": _build_afftdn, "anlmdn": _build_anlmdn,
}

for _op in FILTER_OPS:
    _op["build"] = _BUILDERS[_op["id"]]

_BY_ID = {o["id"]: o for o in FILTER_OPS}
FF_CATS = []
for _o in FILTER_OPS:
    if _o["cat"] not in FF_CATS:
        FF_CATS.append(_o["cat"])

# ---------------------------------------------------------------------- 分析操作
ANALYSIS_OPS = [
    {"id": "loudness", "cat": "响度", "label": "EBU R128 响度分析",
     "desc": "FFmpeg ebur128：Integrated（LUFS）/ LRA / 真峰值 / 门限（广播与流媒体交付标准）", "params": []},
    {"id": "volumedetect", "cat": "峰值", "label": "峰值 / 平均电平",
     "desc": "FFmpeg volumedetect：平均电平（mean_volume）与最大电平（max_volume）", "params": []},
    {"id": "astats", "cat": "统计", "label": "音频统计 Astats",
     "desc": "FFmpeg astats：峰值 / RMS / 峰值因数 / 平顶因数 / 直流偏移 / 动态范围 / 噪声底", "params": []},
    {"id": "silencedetect", "cat": "静音", "label": "静音检测 Silencedetect",
     "desc": "FFmpeg silencedetect：列出低于阈值的静音区间（起点 / 终点 / 时长）",
     "params": [
         {"key": "threshold_db", "label": "静音阈值（dB）", "def": -45, "min": -80, "max": -10, "step": 1},
         {"key": "min_dur", "label": "最短静音时长（秒）", "def": 0.3, "min": 0.05, "max": 5, "step": 0.05},
     ]},
    {"id": "spectrum", "cat": "图像", "label": "频谱图 Showspectrumpic",
     "desc": "生成 PNG 频谱图（时间 × 频率 × 能量，对数刻度），可在面板中预览并下载",
     "params": [
         {"key": "width", "label": "宽度（px）", "def": 1200, "min": 600, "max": 1600, "step": 50},
         {"key": "height", "label": "高度（px）", "def": 420, "min": 200, "max": 800, "step": 20},
         {"key": "fscale", "label": "频率轴", "type": "select", "def": "log", "options": [{"v": "log", "l": "对数"}, {"v": "lin", "l": "线性"}]},
     ]},
    {"id": "waves", "cat": "图像", "label": "波形图 Showwavespic",
     "desc": "生成 PNG 波形图（可选分声道显示不同颜色）",
     "params": [
         {"key": "width", "label": "宽度（px）", "def": 1200, "min": 600, "max": 1600, "step": 50},
         {"key": "height", "label": "高度（px）", "def": 240, "min": 120, "max": 600, "step": 20},
         {"key": "split", "label": "声道显示", "type": "select", "def": "1", "options": [{"v": "1", "l": "分声道"}, {"v": "0", "l": "合并"}]},
     ]},
]
_AN_BY_ID = {o["id"]: o for o in ANALYSIS_OPS}

# ---------------------------------------------------------------------- 转码导出格式
# 完整编码器目录在 server/ffmpeg_formats.py（覆盖内置 FFmpeg 所有可用音频编码器）
from server.ffmpeg_formats import EXPORT_FORMATS, FMT_BY_ID as _FMT_BY_ID, SKIPPED_ENCODERS, quality_labels
_SR_CHOICES = [8000, 16000, 22050, 32000, 44100, 48000, 96000]


def available_formats():
    """当前 FFmpeg 构建实际具备编码器的导出格式。"""
    enc = ffmpeg_util.audio_encoders()
    return [f for f in EXPORT_FORMATS if f.get("encoder") in enc]


def export_ext_mimes():
    """扩展名 -> MIME（供导出下载路由返回正确的 Content-Type）。"""
    out = {}
    for f in available_formats():
        out.setdefault(f["ext"], f["mime"])
    return out


def _coerce_params(schema, raw):
    out = {}
    raw = raw or {}
    for p in schema or []:
        k = p["key"]
        typ = p.get("type", "number")
        v = raw.get(k, p.get("def"))
        if typ == "select":
            opts = [o["v"] for o in (p.get("options") or [])]
            s = str(v if v is not None else p.get("def"))
            if s not in opts:
                s = str(p.get("def") or (opts[0] if opts else ""))
            out[k] = s
        elif typ == "bands":
            arr = v if isinstance(v, (list, tuple)) else (p.get("def") or [])
            n = len(p.get("freqs") or [])
            vals = []
            for i in range(n):
                try:
                    x = float(arr[i]) if i < len(arr) else 0.0
                except Exception:
                    x = 0.0
                if x != x:
                    x = 0.0
                vals.append(max(float(p.get("min", -24)), min(float(p.get("max", 12)), x)))
            out[k] = vals
        else:
            try:
                x = float(v)
                if x != x:
                    raise ValueError
            except Exception:
                x = float(p.get("def", 0) or 0)
            if p.get("min") is not None:
                x = max(float(p["min"]), x)
            if p.get("max") is not None:
                x = min(float(p["max"]), x)
            out[k] = x
    return out


def catalog():
    """供 /api/ffmpeg/ops 下发的元数据（单一事实来源）。"""
    caps = ffmpeg_util.capabilities()
    fmts = available_formats()
    return {
        "ok": True,
        "categories": list(FF_CATS),
        "ops": [{"id": o["id"], "cat": o["cat"], "label": o["label"], "desc": o["desc"],
                 "params": o.get("params", []), "stereo": bool(o.get("stereo")), "require_multi": bool(o.get("require_multi")),
                 "disabled": bool(o.get("disabled")), "reason": o.get("disabled_reason", "")}
                for o in FILTER_OPS],
        "analysis": [dict(o) for o in ANALYSIS_OPS],
        "formatGroups": [{"id": gid, "label": glabel, "count": sum(1 for f in fmts if f["groupId"] == gid)}
                         for gid, glabel in _FMT_GROUPS if any(f["groupId"] == gid for f in fmts)],
        "formats": [{"id": f["id"], "label": f["label"], "group": f["group"], "groupId": f["groupId"],
                     "ext": f["ext"], "mime": f["mime"], "lossy": f["lossy"], "encoder": f["encoder"],
                     "note": f.get("note", ""), "sr": f.get("sr"), "srAuto": f.get("srAuto"), "ch": f.get("ch"),
                     "qualityLabels": quality_labels(f)} for f in fmts],
        "skippedEncoders": list(SKIPPED_ENCODERS),
        "capabilities": caps,
        "sampleRates": _SR_CHOICES,
    }


# ---------------------------------------------------------------------- 滤镜处理
def run_filters(audio, sr, ops):
    """按顺序对 numpy 音频套用 FFmpeg 滤镜操作。返回 (新音频, [每步信息])。"""
    import soundfile as sf

    tmpdir = os.path.join(config.WORK, "fftmp")
    os.makedirs(tmpdir, exist_ok=True)
    cur = np.asarray(audio, dtype=np.float32)
    infos = []
    for step in ops or []:
        op_id = str((step or {}).get("op") or "")
        meta = _BY_ID.get(op_id)
        if not meta:
            raise ValueError(f"未知 FFmpeg 操作：{op_id}")
        if meta.get("disabled"):
            raise ValueError(f"「{meta['label']}」已停用：{meta.get('disabled_reason') or '当前 FFmpeg 构建不支持'}")
        params = _coerce_params(meta.get("params"), step)
        ch = 1 if cur.ndim == 1 else int(cur.shape[1])
        if meta.get("require_multi"):
            if ch < 2:
                raise ValueError(f"「{meta['label']}」需要立体声或多声道素材（当前为单声道）")
        elif meta.get("stereo"):
            if ch == 1:
                cur = np.stack([cur, cur], axis=1)
                ch = 2
            elif ch != 2:
                raise ValueError(f"「{meta['label']}」仅支持单声道或立体声素材（当前 {ch} 声道）")
        token = uuid.uuid4().hex[:10]
        fin = os.path.join(tmpdir, f"{token}_in.wav")
        fout = os.path.join(tmpdir, f"{token}_out.wav")
        sf.write(fin, cur, sr, subtype="FLOAT")
        info = {"op": op_id, "label": meta["label"], "filters": []}
        try:
            if meta.get("special") == "loudnorm":
                I, TP, LRA = params["I"], params["TP"], params["LRA"]
                meas = ffmpeg_util.loudnorm_measure(fin, I, TP, LRA)
                stats = ffmpeg_util.loudnorm_apply(fin, fout, I, TP, LRA, meas)
                info["filters"] = [f"loudnorm=I={I}:TP={TP}:LRA={LRA}（两遍：测量 + 应用）"]
                info["stats"] = {k: stats.get(k) for k in ("input_i", "output_i", "input_tp", "output_tp", "input_lra", "output_lra", "normalization_type") if k in stats}
            else:
                filters = meta["build"](params, sr, ch)
                if isinstance(filters, str):
                    filters = [filters]
                af = ",".join(filters)
                ffmpeg_util.apply_filter(fin, fout, af, sr=sr, ch=meta.get("out_ch"), timeout=900)
                info["filters"] = filters
            y, _osr = sf.read(fout, dtype="float32", always_2d=False)
            y = np.asarray(y, dtype=np.float32)
            if cur.ndim == 2 and cur.shape[1] == 1 and y.ndim == 1:
                y = y.reshape(-1, 1)
            cur = y
        finally:
            for p in (fin, fout):
                try:
                    os.remove(p)
                except Exception:
                    pass
        infos.append(info)
    return cur, infos


# ---------------------------------------------------------------------- 分析
def _parse_loudness(err):
    txt = err
    idx = txt.rfind("Summary:")
    seg = txt[idx:] if idx >= 0 else txt

    def grab(pat):
        m = re.search(pat, seg)
        if not m:
            return None
        try:
            return float(m.group(1))
        except Exception:
            return None

    # 实际格式（v9）：
    #   Integrated loudness:\r\n    I:         -14.1 LUFS
    #   True peak:\r\n    Peak:       -9.3 dBFS
    return {
        "integrated_lufs": grab(r"Integrated loudness:\s*I:\s*(-?[\d.]+)\s*LUFS"),
        "threshold_lufs": grab(r"Threshold:\s*(-?[\d.]+)\s*LUFS"),
        "lra_lu": grab(r"LRA:\s*(-?[\d.]+)\s*LU"),
        "lra_low_lufs": grab(r"LRA low:\s*(-?[\d.]+)\s*LUFS"),
        "lra_high_lufs": grab(r"LRA high:\s*(-?[\d.]+)\s*LUFS"),
        "true_peak_db": grab(r"True peak:\s*Peak:\s*(-?[\d.]+)\s*dBFS"),
    }


def _fnum(s):
    try:
        return float(s)
    except Exception:
        return None


def _run_analysis(op_id, src, params):
    if op_id == "loudness":
        rc, err = ffmpeg_util.run_capture(["-i", src, "-filter_complex", "ebur128=peak=true", "-f", "null", "-"], timeout=600)
        if rc != 0:
            raise RuntimeError(f"ebur128 失败（{rc}）：{err[-200:]}")
        d = _parse_loudness(err)
        if d.get("integrated_lufs") is None:
            raise RuntimeError("未能解析 ebur128 统计输出")
        return d
    if op_id == "volumedetect":
        rc, err = ffmpeg_util.run_capture(["-i", src, "-af", "volumedetect", "-f", "null", "-"], timeout=600)
        if rc != 0:
            raise RuntimeError(f"volumedetect 失败（{rc}）：{err[-200:]}")
        mean = re.search(r"mean_volume:\s*(-?[\d.]+)\s*dB", err)
        mx = re.search(r"max_volume:\s*(-?[\d.]+)\s*dB", err)
        nss = re.findall(r"n_samples:\s*(\d+)", err)
        samples = max((int(x) for x in nss), default=None) if nss else None
        return {"mean_db": float(mean.group(1)) if mean else None, "max_db": float(mx.group(1)) if mx else None,
                "samples": samples}
    if op_id == "astats":
        rc, err = ffmpeg_util.run_capture(["-i", src, "-af", "astats=metadata=0:reset=0", "-f", "null", "-"], timeout=600)
        if rc != 0:
            raise RuntimeError(f"astats 失败（{rc}）：{err[-200:]}")
        idx = err.rfind("Overall")
        seg = err[idx:] if idx >= 0 else err
        # FFmpeg 9 的 astats 输出字段（已移除旧版 Crest factor / Dynamic range / Zero crossings 行）
        fields = {
            "dc_offset": "DC offset", "min_level": "Min level", "max_level": "Max level",
            "min_diff": "Min difference", "max_diff": "Max difference",
            "mean_diff": "Mean difference", "rms_diff": "RMS difference",
            "peak_db": "Peak level dB", "rms_db": "RMS level dB", "rms_peak_db": "RMS peak dB",
            "rms_trough_db": "RMS through dB", "crest_factor_db": "Crest factor",
            "flat_factor": "Flat factor", "peak_count": "Peak count", "abs_peak_count": "Abs Peak count",
            "noise_floor_db": "Noise floor dB", "entropy": "Entropy",
            "dynamic_range_db": "Dynamic range", "zero_crossings_rate": "Zero crossings rate",
            "samples": "Number of samples",
        }
        out = {}
        for key, label in fields.items():
            m = re.search(re.escape(label) + r":\s*(-?[\d.]+|inf|-inf)", seg)
            if not m:
                continue
            v = m.group(1)
            out[key] = v if v in ("inf", "-inf") else _fnum(v)
        if "peak_db" in out and "rms_db" in out and out.get("crest_factor_db") is None:
            # FFmpeg 9 不再输出 Crest factor，按定义（峰值 dBFS − RMS dBFS）补算
            try:
                out["crest_factor_db"] = round(float(out["peak_db"]) - float(out["rms_db"]), 3)
            except Exception:
                pass
        if not out:
            raise RuntimeError("未能解析 astats 输出")
        return out
    if op_id == "silencedetect":
        th = float(params["threshold_db"]); dur = float(params["min_dur"])
        rc, err = ffmpeg_util.run_capture(["-i", src, "-af", f"silencedetect=noise={_n(th)}dB:d={_n(dur)}", "-f", "null", "-"], timeout=600)
        if rc != 0:
            raise RuntimeError(f"silencedetect 失败（{rc}）：{err[-200:]}")
        starts = [float(x) for x in re.findall(r"silence_start:\s*(-?[\d.]+)", err)]
        ends = re.findall(r"silence_end:\s*(-?[\d.]+)\s*\|\s*silence_duration:\s*(-?[\d.]+)", err)
        sil = []
        for i, e in enumerate(ends):
            st = starts[i] if i < len(starts) else None
            end = float(e[0]); d = float(e[1])
            if st is None:
                st = max(0.0, end - d)
            sil.append({"start": round(st, 3), "end": round(end, 3), "duration": round(d, 3)})
        if len(starts) > len(ends):
            st = starts[-1]
            sil.append({"start": round(st, 3), "end": None, "duration": None})
        return {"threshold_db": th, "min_dur": dur, "count": len(sil), "silences": sil[:200]}
    if op_id in ("spectrum", "waves"):
        w = int(params["width"]); h = int(params["height"])
        out_dir = os.path.join(config.WORK, "ffimg")
        os.makedirs(out_dir, exist_ok=True)
        png = os.path.join(out_dir, f"{op_id}_{uuid.uuid4().hex[:10]}.png")
        if op_id == "spectrum":
            lavfi = f"showspectrumpic=s={w}x{h}:legend=1:scale=log:fscale={params.get('fscale', 'log')}"
        else:
            split = "1" if str(params.get("split", "1")) == "1" else "0"
            lavfi = f"showwavespic=s={w}x{h}:split_channels={split}:colors=#5b8def|#6fd0a0|#e6a15a|#c77dff"
        try:
            rc, err = ffmpeg_util.run_capture(["-i", src, "-lavfi", lavfi, "-frames:v", "1", "-update", "1", png], timeout=600)
            if rc != 0 or not os.path.exists(png):
                raise RuntimeError(f"{op_id} 生成失败（{rc}）：{err[-220:]}")
            with open(png, "rb") as f:
                raw = f.read()
            return {"image": "data:image/png;base64," + base64.b64encode(raw).decode("ascii"),
                    "width": w, "height": h, "bytes": len(raw), "mime": "image/png", "ext": "png", "filter": lavfi}
        finally:
            try:
                os.remove(png)
            except Exception:
                pass
    raise ValueError(f"未知 FFmpeg 分析：{op_id}")


def analyze_asset(src, ops):
    results = []
    for step in ops or []:
        op_id = str((step or {}).get("op") or "")
        meta = _AN_BY_ID.get(op_id)
        if not meta:
            raise ValueError(f"未知 FFmpeg 分析：{op_id}")
        params = _coerce_params(meta.get("params"), step)
        t0 = time.time()
        try:
            data = _run_analysis(op_id, src, params)
            results.append({"op": op_id, "label": meta["label"], "data": data, "ms": int((time.time() - t0) * 1000)})
        except Exception as e:
            results.append({"op": op_id, "label": meta["label"], "error": f"{type(e).__name__}: {e}", "data": {}, "ms": int((time.time() - t0) * 1000)})
    return results


# ---------------------------------------------------------------------- 转码导出
def convert_asset(src, fmt="mp3", quality="standard", sr=0, channels=0, loudnorm=False):
    f = _FMT_BY_ID.get(str(fmt or "mp3").lower())
    if not f:
        raise ValueError(f"未知导出格式：{fmt}（支持：{', '.join(_FMT_BY_ID)}）")
    if f["encoder"] not in ffmpeg_util.audio_encoders():
        raise ValueError(f"当前 FFmpeg 构建不包含编码器 {f['encoder']}（格式：{f['label']}）")
    q = str(quality or "standard")
    args = f["qualities"].get(q) or f["qualities"].get("standard") or list(f["qualities"].values())[0]
    try:
        sr = int(sr or 0)
        channels = int(channels or 0)
    except Exception:
        raise ValueError("采样率 / 声道数参数非法")
    if sr and sr not in _SR_CHOICES:
        raise ValueError(f"不支持的采样率：{sr}（支持 {', '.join(str(x) for x in _SR_CHOICES)} 或 0=自动）")
    if channels and channels not in (1, 2):
        raise ValueError("声道数仅支持 0（自动）/ 1 / 2")

    # ---- 采样率 / 声道约束（各编码器硬件 / 规范限制）
    fsr = f.get("sr")
    fch = f.get("ch")
    if fsr and sr and sr not in fsr:
        raise ValueError(f"「{f['label']}」不支持 {sr} Hz 采样率（仅支持 {' / '.join(str(x) for x in fsr)} Hz，或选自动）")
    if fch and channels and channels not in fch:
        raise ValueError(f"「{f['label']}」仅支持 {' / '.join(str(c) for c in fch)} 声道（当前请求 {channels} 声道）")

    src_info = None

    def _src():
        nonlocal src_info
        if src_info is None:
            src_info = ffmpeg_util.probe(src)
        return src_info

    if not sr and fsr:
        ss = int(_src().get("sr") or 44100)
        if ss in fsr:
            sr = ss
        else:
            sr = int(f.get("srAuto") or (48000 if 48000 in fsr else max(fsr)))
    elif not sr and loudnorm:
        # loudnorm 内部会重采样；未指定采样率时显式保持源采样率
        try:
            sr = int(_src().get("sr") or 0)
        except Exception:
            sr = 0
    if not channels and fch:
        if len(fch) == 1:
            channels = int(fch[0])
        else:
            sc = int(_src().get("channels") or 2)
            channels = sc if sc in fch else int(fch[0])

    af = "loudnorm=I=-16:TP=-1.5:LRA=11" if loudnorm else None
    out_dir = os.path.join(config.WORK, "exports")
    os.makedirs(out_dir, exist_ok=True)
    name = f"ff_{time.strftime('%Y%m%d_%H%M%S')}_{uuid.uuid4().hex[:6]}.{f['ext']}"
    out = os.path.join(out_dir, name)
    try:
        ffmpeg_util.encode_export(src, out, args, sr=sr or None, ch=channels or None, af=af, timeout=900)
    except Exception as ex:
        raise ValueError(f"导出失败（{f['label']}）：{str(ex)[:300]}")
    # 裸流（无文件头）需要显式指定输入格式与参数才能探测
    if f.get("probe_fmt"):
        si = _src()
        sr_eff = sr or int(si.get("sr") or 44100)
        ch_eff = channels or int(si.get("channels") or 2)
        probe = ffmpeg_util.probe(out, fmt=f["probe_fmt"], sr=sr_eff, ch=ch_eff)
        if f.get("probe_duration") == "bitrate" and "-b:a" in args:
            try:
                v = str(args[args.index("-b:a") + 1]).lower()
                bps = float(v[:-1]) * 1000.0 if v.endswith("k") else float(v)
                if bps > 0:
                    probe["duration"] = round(os.path.getsize(out) * 8.0 / bps, 3)
            except Exception:
                pass
    else:
        probe = ffmpeg_util.probe(out)
    return {
        "ok": True, "format": f["id"], "label": f["label"], "group": f["group"], "encoder": f["encoder"],
        "filename": name, "ext": f["ext"], "mime": f["mime"],
        "size": os.path.getsize(out), "duration": probe.get("duration"), "sr": probe.get("sr"),
        "channels": probe.get("channels"), "codec": probe.get("codec"), "quality": q, "loudnorm": bool(loudnorm),
        "note": f.get("note", ""),
        "url": f"/api/audio/ffmpeg-export/{name}",
    }
