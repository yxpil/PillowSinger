#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
发布 Miao 音色案例：从最新（或指定）检查点导出推理权重 → 生成多档试听 → 写案例说明 →（可选）上传魔搭。

用法（在 so-vits-svc 仓库根目录）：
    python tools/publish_voice_case.py                 # 用步数最大的 G_*.pth，0/5/12 key + 对照
    python tools/publish_voice_case.py --step 10000
    python tools/publish_voice_case.py --duration 25 --keys 0 12
    python tools/publish_voice_case.py --upload        # 需环境变量 MS_TOKEN，上传到模型仓库 voice_case/

产物：
    voice_case_miao/miao_<step>_<key>key_eh.wav        开启增强
    voice_case_miao/miao_<step>_0key_noeh.wav          关闭增强（对照）
    voice_case_miao/README.md                          案例表（自动生成）
"""
import argparse
import glob
import os
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOG_DIR = os.path.join(ROOT, "logs", "44k")
OUT_DIR = os.path.join(ROOT, "voice_case_miao")
RAW_DIR = os.path.join(ROOT, "raw")
RES_DIR = os.path.join(ROOT, "results")
SRC_NAME = "_voice_case_src"
SPK = "MiaoOut"


def pick_checkpoint(step=None):
    pat = os.path.join(LOG_DIR, "G_*.pth")
    cands = []
    for p in glob.glob(pat):
        name = os.path.basename(p)
        if name.endswith("_infer.pth"):
            continue
        digits = "".join(ch for ch in name[2:-4] if ch.isdigit())
        if digits:
            cands.append((int(digits), p))
    if not cands:
        sys.exit("[err] logs/44k 下没有 G_*.pth")
    cands.sort()
    if step is None:
        return cands[-1]
    hit = [c for c in cands if c[0] == step]
    if not hit:
        sys.exit(f"[err] 找不到 G_{step}.pth，现有：{[c[0] for c in cands]}")
    return hit[0]


def export_infer(step, ckpt_path):
    import torch

    out = os.path.join(LOG_DIR, f"G_{step}_infer.pth")
    if os.path.exists(out) and os.path.getmtime(out) >= os.path.getmtime(ckpt_path):
        print(f"[skip] 已有推理权重 {os.path.basename(out)}")
        return out
    ck = torch.load(ckpt_path, map_location="cpu", weights_only=False)
    slim = {
        "model": ck["model"],
        "iteration": ck.get("iteration", step),
        # utils.load_checkpoint 会读这个键，缺了会 KeyError
        "learning_rate": float(ck.get("learning_rate", 0.0)),
    }
    tmp = out + ".tmp"
    torch.save(slim, tmp)
    os.replace(tmp, out)
    print(f"[ok] 导出推理权重 {os.path.basename(out)} "
          f"{os.path.getsize(out)/2**20:.1f} MB（训练权重 {os.path.getsize(ckpt_path)/2**20:.1f} MB）")
    return out


def prepare_clip(src, duration, start):
    import soundfile as sf

    data, sr = sf.read(src, dtype="float32", always_2d=True)
    data = data.mean(axis=1)
    if sr != 44100:
        import librosa

        data = librosa.resample(data, orig_sr=sr, target_sr=44100)
        sr = 44100
    a = int(start * sr)
    seg = data[a:a + int(duration * sr)]
    if len(seg) < sr:
        seg = data[: int(duration * sr)]
    os.makedirs(RAW_DIR, exist_ok=True)
    dst = os.path.join(RAW_DIR, SRC_NAME + ".wav")
    sf.write(dst, seg, sr)
    print(f"[ok] 案例输入 {duration}s @ {sr}Hz → raw/{SRC_NAME}.wav")
    return dst


def run_one(model_path, key, enhance, fmt="wav"):
    """跑一次推理，返回结果路径"""
    cmd = [
        sys.executable, "-u", "inference_main.py",
        "-m", model_path, "-c", os.path.join(ROOT, "configs", "config.json"),
        "-n", SRC_NAME + ".wav", "-t", str(key), "-s", SPK,
        "-cl", "0", "-cr", "0", "-f0p", "rmvpe", "-ns", "0.2",
        "-d", "cuda", "-wf", fmt,
    ]
    if enhance:
        cmd.append("-eh")
    print("[run]", " ".join(cmd[1:]))
    r = subprocess.run(cmd, cwd=ROOT)
    if r.returncode != 0:
        sys.exit(f"[err] 推理失败 exit={r.returncode}")
    out = os.path.join(RES_DIR, f"{SRC_NAME}.wav_{key}key_{SPK}_sovits_rmvpe.{fmt}")
    if not os.path.exists(out):
        alt = sorted(glob.glob(os.path.join(RES_DIR, f"{SRC_NAME}*{key}key*.{fmt}")),
                     key=os.path.getmtime)
        if not alt:
            sys.exit("[err] 未找到推理输出")
        out = alt[-1]
    return out


def write_readme(step, rows):
    os.makedirs(OUT_DIR, exist_ok=True)
    lines = [
        f"# Miao 音色案例（{step} 步）",
        "",
        f"说话人：`{SPK}` · 采样率 44100 Hz · 检查点：`G_{step}_infer.pth`",
        "",
        "| 文件 | 内容 | 参数 |",
        "|---|---|---|",
    ]
    for name, desc, param in rows:
        lines.append(f"| `{name}` | {desc} | `{param}` |")
    lines += [
        "",
        "## 复现命令",
        "",
        "```bash",
        f"python inference_main.py -m logs/44k/G_{step}_infer.pth -c configs/config.json \\",
        f"  -n {SRC_NAME}.wav -t 0 -s {SPK} -f0p rmvpe -eh -ns 0.2 -cr 0 -wf wav",
        "```",
        "",
        "## 说明",
        "",
        "- 案例输入为同一段华语流行男声干声，仅改升降调与增强开关，便于对比",
        "- `-eh` 关闭版用于观察欠拟合阶段声码器谐波毛刺（5.6–6.5 kHz）是否随步数消失",
        "- 代码：https://github.com/yxpil/MOREVits · 权重：https://www.modelscope.cn/models/Yxpilow/MOREVits-44k-base",
        "",
    ]
    p = os.path.join(OUT_DIR, "README.md")
    with open(p, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines))
    print(f"[ok] 写入 {p}")


def upload(files):
    token = os.environ.get("MS_TOKEN", "").strip()
    if not token:
        print("[skip] 未设置 MS_TOKEN，跳过上传（案例已在本地 voice_case_miao/）")
        return
    from modelscope.hub.api import HubApi

    api = HubApi()
    api.login(token)
    for local, remote in files:
        api.upload_file(repo_id="Yxpilow/MOREVits-44k-base",
                        path_or_fileobj=local, path_in_repo=remote)
        print(f"[up] {remote}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--step", type=int, default=None, help="指定检查点步数，默认取最新")
    ap.add_argument("--keys", type=int, nargs="+", default=[0, 5, 12])
    ap.add_argument("--duration", type=float, default=25.0, help="案例片段长度（秒），只用一小段")
    ap.add_argument("--start", type=float, default=75.0, help="从原曲第几秒开始截")
    ap.add_argument("--src", default=os.path.join(ROOT, "raw", "test_tongzhuo.wav"))
    ap.add_argument("--no-compare", action="store_true", help="不生成 -eh 关闭的对照版")
    ap.add_argument("--upload", action="store_true", help="上传到魔搭 voice_case/")
    args = ap.parse_args()

    step, ckpt = pick_checkpoint(args.step)
    print(f"[info] 使用检查点 G_{step}.pth")
    if not os.path.exists(args.src):
        sys.exit(f"[err] 找不到案例输入 {args.src}（用 --src 指定一段干声）")
    prepare_clip(args.src, args.duration, args.start)
    model = export_infer(step, ckpt)

    os.makedirs(OUT_DIR, exist_ok=True)
    rows, files = [], []
    for key in args.keys:
        out = run_one(model, key, enhance=True)
        name = f"miao_{step}_{key}key_eh.wav"
        dst = os.path.join(OUT_DIR, name)
        shutil.move(out, dst)
        rows.append((name, f"原调 + 增强" if key == 0 else f"升 {key} 半音 + 增强",
                     f"-t {key} -eh -ns 0.2"))
        files.append((dst, f"voice_case/{name}"))
        print(f"[ok] {name} {os.path.getsize(dst)/2**20:.1f} MB")

    if not args.no_compare:
        out = run_one(model, 0, enhance=False)
        name = f"miao_{step}_0key_noeh.wav"
        dst = os.path.join(OUT_DIR, name)
        shutil.move(out, dst)
        rows.append((name, "原调 + 关闭增强（对照）", "-t 0 -ns 0.2"))
        files.append((dst, f"voice_case/{name}"))
        print(f"[ok] {name} {os.path.getsize(dst)/2**20:.1f} MB")

    write_readme(step, rows)
    files.append((os.path.join(OUT_DIR, "README.md"), "voice_case/README.md"))
    if args.upload:
        upload(files)
    print("[done] 案例目录：", OUT_DIR)


if __name__ == "__main__":
    main()
