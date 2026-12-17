#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""最小可用示例：一段音频 → MiaoOut 音色，一次函数调用。

前置：已把本模型（G_*_infer.pth + config.json）放进 models/morevits-44k/，
      并在 MOREVits 仓库根目录准备好 pretrain/ 下的 ContentVec / RMVPE / nsf_hifigan。

用法：
    python examples/quick_start.py --input raw/song.wav --output out.wav
    python examples/quick_start.py --input raw/song.wav --key 12 --no-enhance
"""
import argparse
import glob
import os
import re
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
os.chdir(ROOT)  # ContentVec / RMVPE / 增强器都按仓库相对路径加载


def find_checkpoint(model_dir):
    """挑步数最大的推理权重，避免写死 G_4000_infer.pth"""
    cands = []
    for p in glob.glob(os.path.join(model_dir, "G_*_infer.pth")):
        digits = re.sub(r"\D", "", os.path.basename(p))
        if digits:
            cands.append((int(digits), p))
    if not cands:
        sys.exit(f"[err] {model_dir} 下没有 G_*_infer.pth，请先下载模型")
    return sorted(cands)[-1]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--input", required=True, help="输入干声/人声（wav/flac）")
    ap.add_argument("--output", default="out.wav")
    ap.add_argument("--model-dir", default="models/morevits-44k")
    ap.add_argument("--spk", default="MiaoOut", help="本模型只有这一个说话人")
    ap.add_argument("--key", type=int, default=0, help="升降调（半音），让输出中位 F0 落在 290-350Hz")
    ap.add_argument("--ns", type=float, default=0.2, help="noice_scale，默认 0.2")
    ap.add_argument("--f0", default="rmvpe", help="F0 预测器：rmvpe/harvest/fcpe")
    ap.add_argument("--no-enhance", action="store_true", help="关闭 NSF-HiFiGAN 增强（= -eh 关）")
    ap.add_argument("--device", default="cuda", help="cuda 或 cpu")
    a = ap.parse_args()

    if not os.path.exists(a.input):
        sys.exit(f"[err] 找不到输入文件：{a.input}")
    out_dir = os.path.dirname(os.path.abspath(a.output))
    os.makedirs(out_dir, exist_ok=True)

    import soundfile as sf
    from inference.infer_tool import Svc

    step, ckpt = find_checkpoint(a.model_dir)
    print(f"[info] 使用 {os.path.basename(ckpt)}（{step} 步）")
    t0 = time.time()
    svc = Svc(
        net_g_path=ckpt,
        config_path=os.path.join(a.model_dir, "config.json"),
        device=a.device,
        cluster_model_path="",          # 本模型无聚类/检索，必须传空串
        nsf_hifigan_enhance=not a.no_enhance,
    )
    print(f"[info] 模型加载 {time.time() - t0:.1f}s")

    t1 = time.time()
    audio = svc.slice_inference(
        raw_audio_path=a.input,
        spk=a.spk,
        tran=a.key,
        slice_db=-40,                  # 干声保呼吸可 -50；嘈杂音频 -30
        cluster_infer_ratio=0,         # 无聚类，固定 0
        auto_predict_f0=False,         # 歌声必须 False，否则跑调
        noice_scale=a.ns,
        pad_seconds=0.5,
        clip_seconds=0,                # 0 = 自动切片
        lg_num=0,
        lgr_num=0.75,
        f0_predictor=a.f0,
    )
    sf.write(a.output, audio, svc.target_sample)   # 44100 Hz 单声道
    svc.clear_empty()

    dur = len(audio) / svc.target_sample
    print(f"[ok] {a.output}  {dur:.1f}s / {svc.target_sample}Hz  "
          f"耗时 {time.time() - t1:.1f}s（{dur / max(1e-9, time.time() - t1):.1f}x 实时）")


if __name__ == "__main__":
    main()
