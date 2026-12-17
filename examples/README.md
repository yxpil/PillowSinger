# 调用示例

四个可直接运行的示例，覆盖「一条命令 / 批量 / Python 集成 / HTTP 服务」。

## 前置准备

```bash
# 1. 代码（必须用这个仓库，官方 so-vits-svc 4.0 加载不了本权重）
git clone https://github.com/yxpil/MOREVits.git && cd MOREVits

# 2. 权重：下载到 models/morevits-44k/
pip install modelscope
modelscope download --model Yxpilow/MOREVits-44k-base --local_dir ./models/morevits-44k
#   目录里应有：G_<步数>_infer.pth、config.json

# 3. 上游冻结组件（体积原因未随模型发布）
#    pretrain/checkpoint_best_legacy_500.pt   ContentVec
#    pretrain/rmvpe.pt                        RMVPE
#    pretrain/nsf_hifigan/model/              NSF-HiFiGAN（-eh 时用）
```

## 示例一览

| 文件 | 用途 | 命令 |
|---|---|---|
| `quick_start.py` | 单文件转换，最短可用路径 | `python examples/quick_start.py --input raw/song.wav --output out.wav` |
| `batch_convert.py` | 整目录批量，支持多档升降调、断点续跑 | `python examples/batch_convert.py --input-dir raw --out-dir out --keys 0 5 12` |
| `http_server.py` | 包成 HTTP 接口 `/convert` | `python examples/http_server.py --port 8000` |
| `cli_cheatsheet.md` | 原生 `inference_main.py` 参数速查 | 见文件 |

脚本都会**自动挑步数最大的 `G_*_infer.pth`**，模型更新后不用改代码。

## 单文件

```bash
# 原调
python examples/quick_start.py --input raw/song.wav --output out_0key.wav

# 升 12 半音（输出约 450Hz，偏尖，仅作对照）
python examples/quick_start.py --input raw/song.wav --key 12 --output out_12key.wav

# 关闭增强（对比用）
python examples/quick_start.py --input raw/song.wav --no-enhance --output out_noeh.wav
```

## 批量

```bash
# 一个目录，一档调性
python examples/batch_convert.py --input-dir raw --out-dir out

# 一次出 0/5/12 三档；已存在的自动跳过，中断后重跑会接着来
python examples/batch_convert.py --input-dir raw --out-dir out --keys 0 5 12

# 递归子目录，覆盖重跑
python examples/batch_convert.py --input-dir dataset_raw --out-dir out --recursive --overwrite
```

输出命名：`<原文件名去掉扩展名>_<调性>key.wav`，子目录层级用 `_` 连接。

## HTTP 服务

```bash
python examples/http_server.py --port 8000            # 启动（模型常驻显存约 2.5 GB）
curl http://127.0.0.1:8000/health                     # 查看步数/设备/采样率

curl -X POST http://127.0.0.1:8000/convert \
     -F "file=@raw/song.wav" -F "key=0" -F "ns=0.2" -o out.wav
```

响应头带 `X-Duration`（音频时长）与 `X-Cost`（推理耗时）。服务内部**单卡串行**（`asyncio.Lock`），并发请求会排队，不会 OOM。

## 输出与注意

| 项目 | 说明 |
|---|---|
| 格式 | 44100 Hz、单声道、float 写出的 WAV（`sf.write` 默认 PCM_16） |
| 首尾 | **不含淡入淡出**，需要的话自行加 5–10 ms ramp |
| 长音频 | 内部自动切片拼接，整首 4–5 分钟约 1–2 分钟，显存峰值 ~3 GB |
| 采样率 | 输入任意采样率都行，内部会重采样到 44.1k |
| 模型常驻 | 加载一次约 5–10 s，之后每次推理只算前向 |
| 释放 | 每次推理后调用 `svc.clear_empty()`；长期服务务必保留 |

## 常见问题

| 现象 | 原因 / 处理 |
|---|---|
| `FileNotFoundError: pretrain/checkpoint_best_legacy_500.pt` | 组件没放齐，见上面第 3 步 |
| `No such file: logs/44k/kmeans_10000.pt` | `cluster_model_path` 没传空串；本示例已处理 |
| 声音发闷、齿音糊 | 当前检查点欠拟合的正常表现，等更高步数权重 |
| 高频“沙沙”电流声 | 加 `-eh` / `nsf_hifigan_enhance=True`；已默认开 |
| 跑调 | 检查 `auto_predict_f0=False`、`f0_predictor="rmvpe"` |
| `CUDA out of memory` | 关掉与训练共卡，或 `--device cpu`（慢 10–20 倍） |
