#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""批量转换：一个文件夹里所有干声 → MiaoOut，可一次出多档升降调。

特点：模型只加载一次，逐文件推理，已存在的输出自动跳过（可断点续跑）。

用法：
    python examples/batch_convert.py --input-dir raw --out-dir out
    python examples/batch_convert.py --input-dir raw --out-dir out --keys 0 5 12
    python examples/batch_convert.py --input-dir raw --out-dir out --no-enhance --recursive
"""
import argparse
import glob
import os
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
os.chdir(ROOT)

EXTS = (".wav", ".flac")


def find_checkpoint(model_dir):
    import re

    cands = []
    for p in glob.glob(os.path.join(model_dir, "G_*_infer.pth")):
        digits = re.sub(r"\D", "", os.path.basename(p))
        if digits:
            cands.append((int(digits), p))
    if not cands:
        sys.exit(f"[err] {model_dir} 下没有 G_*_infer.pth，请先下载模型")
    return sorted(cands)[-1]


def list_inputs(input_dir, recursive):
    pat = "**/*" if recursive else "*"
    files = []
    for p in glob.glob(os.path.join(input_dir, pat), recursive=recursive):
        if os.path.isfile(p) and p.lower().endswith(EXTS):
            files.append(p)
    return sorted(files)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--input-dir", required=True)
    ap.add_argument("--out-dir", default="out")
    ap.add_argument("--model-dir", default="models/morevits-44k")
    ap.add_argument("--spk", default="MiaoOut")
    ap.add_argument("--keys", type=int, nargs="+", default=[0], help="一档或多档升降调")
    ap.add_argument("--ns", type=float, default=0.2)
    ap.add_argument("--f0", default="rmvpe")
    ap.add_argument("--no-enhance", action="store_true")
    ap.add_argument("--recursive", action="store_true")
    ap.add_argument("--device", default="cuda")
    ap.add_argument("--overwrite", action="store_true", help="不跳过已存在的输出")
    a = ap.parse_args()

    files = list_inputs(a.input_dir, a.recursive)
    if not files:
        sys.exit(f"[err] {a.input_dir} 里没有 {EXTS} 文件")

    import soundfile as sf
    from inference.infer_tool import Svc

    step, ckpt = find_checkpoint(a.model_dir)
    os.makedirs(a.out_dir, exist_ok=True)
    print(f"[info] {os.path.basename(ckpt)}（{step} 步）· {len(files)} 个输入 · keys={a.keys}")

    svc = Svc(net_g_path=ckpt,
              config_path=os.path.join(a.model_dir, "config.json"),
              device=a.device, cluster_model_path="",
              nsf_hifigan_enhance=not a.no_enhance)

    ok = fail = skip = 0
    t_all = time.time()
    for i, src in enumerate(files, 1):
        stem = os.path.splitext(os.path.relpath(src, a.input_dir))[0].replace("\\", "_").replace("/", "_")
        for key in a.keys:
            dst = os.path.join(a.out_dir, f"{stem}_{key}key.wav")
            if os.path.exists(dst) and not a.overwrite:
                print(f"[{i}/{len(files)}] skip {os.path.basename(dst)}")
                skip += 1
                continue
            t0 = time.time()
            try:
                audio = svc.slice_inference(
                    raw_audio_path=src, spk=a.spk, tran=key,
                    slice_db=-40, cluster_infer_ratio=0, auto_predict_f0=False,
                    noice_scale=a.ns, pad_seconds=0.5, clip_seconds=0,
                    lg_num=0, lgr_num=0.75, f0_predictor=a.f0,
                )
                sf.write(dst, audio, svc.target_sample)
                dur = len(audio) / svc.target_sample
                print(f"[{i}/{len(files)}] ok  {os.path.basename(dst)}  "
                      f"{dur:.1f}s / {time.time() - t0:.1f}s")
                ok += 1
            except Exception as e:                      # 单条失败不影响整批
                print(f"[{i}/{len(files)}] FAIL {src}: {type(e).__name__}: {e}")
                fail += 1
            finally:
                svc.clear_empty()

    print(f"\n[done] 成功 {ok} · 跳过 {skip} · 失败 {fail} · "
          f"总耗时 {(time.time() - t_all) / 60:.1f} min → {a.out_dir}")


if __name__ == "__main__":
    main()
