# `inference_main.py` 参数速查

原生命令行入口，最接近训练时的推理路径。**`-n` 只写文件名**，音频必须先放进 `raw/`。

## 三条常用命令

```bash
# 1) 原调 + 增强（本模型推荐起点）
python inference_main.py \
  -m models/morevits-44k/G_14000_infer.pth -c models/morevits-44k/config.json \
  -n song.wav -t 0 -s MiaoOut -f0p rmvpe -eh -ns 0.2 -cr 0 -wf wav

# 2) 一次出多档调性（-t 接受多个值，与 -n 数量对齐）
python inference_main.py \
  -m models/morevits-44k/G_14000_infer.pth -c models/morevits-44k/config.json \
  -n song.wav -t 0 5 12 -s MiaoOut -f0p rmvpe -eh -ns 0.2 -cr 0 -wf wav

# 3) 关闭增强做对照
python inference_main.py \
  -m models/morevits-44k/G_14000_infer.pth -c models/morevits-44k/config.json \
  -n song.wav -t 0 -s MiaoOut -f0p rmvpe -ns 0.2 -cr 0 -wf wav
```

输出：`results/<文件名>_<调性>key_MiaoOut_sovits_rmvpe.<格式>`

## 参数表

### 必填 / 核心

| 参数 | 说明 | 本模型建议 |
|---|---|---|
| `-m` | 生成器权重 | `G_*_infer.pth`（步数越大越好） |
| `-c` | 配置文件 | 与权重配对，必须是本模型发布的 `config.json` |
| `-n` | 输入文件名（放 `raw/`） | 可多个 |
| `-t` | 升降调（半音），多个值与 `-n` 对齐 | 先 `0`；输出中位 F0 低于 290 Hz 再 `+3 ~ +7` |
| `-s` | 目标说话人 | 只有 `MiaoOut` |

### 音质 / 稳定性

| 参数 | 说明 | 建议 |
|---|---|---|
| `-eh` | NSF-HiFiGAN 增强 | **当前步数开**：压掉 5.6–6.5 kHz 谐波毛刺；步数更高后可能关掉更自然 |
| `-ns` | noice_scale，音色随机性 | `0.2`（默认 0.4 偏“毛”） |
| `-f0p` | F0 预测器 `pm/dio/harvest/crepe/rmvpe/fcpe` | `rmvpe`：颤音、滑音最稳 |
| `-a` | 自动预测 F0 | **歌声必须关**，开了会严重跑调 |
| `-sd` | 切片静音阈值 dB | 干声 `-40`；保呼吸 `-50`；嘈杂 `-30` |
| `-cl` | 强制切片秒数 | `0` = 自动切片（推荐） |
| `-lg` / `-lgr` | 切片交叉淡入长度 / 保留比例 | `0` / `0.75`；切片处人声不连贯时调 `-lg` |
| `-p` | 首尾 pad 秒数 | `0.5`（避免首尾异响） |
| `-lea` | 响度包络融合比例 | `1`（越接近 1 越用输出包络） |
| `-wf` | 输出格式 | `wav` / `flac` |

### 聚类 / 检索 / 扩散（本模型不可用）

| 参数 | 说明 | 本模型 |
|---|---|---|
| `-cm` | 聚类模型或检索索引路径 | 无需 |
| `-cr` | 聚类/检索占比 0–1 | **必须 0** |
| `-fr` | 特征检索模式 | 不支持 |
| `-usm` | 角色融合 | 不支持（单说话人） |
| `-shd` / `-dm` / `-dc` / `-ks` | 浅层扩散 | 未提供扩散模型 |
| `-od` | 纯扩散模式 | 不支持 |
| `-se` | 二次编码（浅扩散前） | 不适用 |

### 设备

| 参数 | 说明 |
|---|---|
| `-d` | `cuda` / `cpu`，留空自动选 |

## 输出文件名规则

```
results/<输入名>_<auto|Nkey>_<说话人>[_<聚类比例>]_<sovits|sovdiff|diff>_<f0预测器>.<格式>
```

例：`results/song.wav_12key_MiaoOut_sovits_rmvpe.wav`

## WebUI（等价入口）

```bash
start_webui.bat          # Windows，可带端口：start_webui.bat 7861
./start_webui.sh         # Linux / macOS
```

界面里直接选模型目录（自动挑最大步数权重）、拖入音频、选「音色优先」预设即可，参数与本表一一对应。
