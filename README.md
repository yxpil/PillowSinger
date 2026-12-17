<div align="center">
<h1>MOREVits</h1>

<p><b>M</b>oE + <b>R</b>etrieval n-gram + <b>E</b>nhanced attention — 一个在单张消费级显卡上从头训练的歌声转换（SVC）框架</p>

<p>基于 <a href="https://github.com/svc-develop-team/so-vits-svc">so-vits-svc 4.0</a> 深度改造 · 训练与推理同源 · 附带重写的 WebUI</p>

<p>
<a href="LICENSE"><img src="https://img.shields.io/badge/License-AGPL--3.0-green.svg" alt="License"></a>
<a href="https://www.modelscope.cn/models/Yxpilow/MOREVits-44k-base"><img src="https://img.shields.io/badge/权重-ModelScope-624aff?logo=alibabacloud" alt="ModelScope"></a>
<img src="https://img.shields.io/badge/Python-3.11-3776ab.svg" alt="Python">
<img src="https://img.shields.io/badge/PyTorch-2.7.1%2Bcu128-ee4c2c.svg" alt="PyTorch">
<img src="https://img.shields.io/badge/GPU-sm__120%20%2F%20Blackwell-76b900.svg" alt="GPU">
</p>

<img src="docs/images/architecture.png" alt="MOREVits pipeline" width="100%">

</div>

---

## Windows 安装包（PillowSinger Studio）

在 [Releases](https://github.com/yxpil/PillowSinger/releases) 下载 `PillowSinger Studio_x.y.z_x64-setup.exe`（NSIS，约 15 MB，逐用户安装，无需管理员）。

安装包**只含程序本体**（桌面外壳 + 前端 + Python 后端源码），模型与 Python 依赖都不打包：

| 首次启动阶段 | 做什么 | 体积 |
| --- | --- | --- |
| 运行环境 | `tools/bootstrap_runtime.ps1` 创建 `runtime\` 便携 Python 3.11 并安装依赖（有 NVIDIA 卡时装 CUDA 版 torch） | 约 1–3 GB |
| 模型 | 后端启动后自动从魔搭 / HF 镜像补齐：`G_14000_infer.pth`(352 MB)、`config.json`、`checkpoint_best_legacy_500.pt`(181 MB)、`rmvpe.pt`（可选） | 约 530 MB |

- 下载支持断点续传，失败会自动重试；进度见 `GET /api/models/download`，日志在安装目录 `work\bootstrap.log`。
- `rmvpe.pt` 只在魔搭仓库 `Yxpilow/MOREVits-44k-base` 里存在对应版本时自动下载：HF 上的同名权重缺 `unet.tf` 层，装载会失败，因此程序在缺 RMVPE 时自动回退到 praat/PM 音高提取，换声仍然可用（音高线条略逊）。
- 开发环境（直接用源码跑）不受影响：`python server/main.py` 仍会读取本地 `models\`、`pretrain\`。

---

## 这是什么

MOREVits 不是一个新模型，而是把 so-vits-svc 4.0 里**和“声音活不活、像不像”直接相关的部分**重做了一遍：

- 训练片段从 0.232 s 拉到 **2.97 s**，模型终于能听到完整乐句，而不是一个音节；
- FFN 换成**单专家路由的 MoE**，注意力换成**全局滑窗 + 局部带状 + 深度卷积的混合结构**；
- 在 ContentVec 连续特征上叠一层**离散单元 n-gram 查表**，补上局部音素组合的先验；
- 用 **lookahead 辅助损失**替代 MTP（VITS 并行非自回归，投机解码没有落点）；
- 全链路切到 **BF16 + torch 2.7.1/cu128**，让 RTX 50 系（sm_120）能真正跑起来；
- 推理端 WebUI 用 **Gradio 6 重写**，显存、训练状态、试听、批量、历史结果都在一页里。

仓库只放**代码**：数据集、训练权重、预训练编码器都不包含（见 [快速开始](#快速开始)）。

## 已发布权重（ModelScope）

训练好的推理权重发在魔搭，**本仓库只放代码，权重在那边**：

**https://www.modelscope.cn/models/Yxpilow/MOREVits-44k-base**

| 项目 | 内容 |
| --- | --- |
| 当前检查点 | `G_14000_infer.pth`，**14000 步**，352 MB（已剥优化器状态，训练权重 1.06 GB） |
| 配套文件 | `config.json`（结构 + 训练配置，推理必须一起用） |
| 音色案例 | 4 段 25.00 秒片段（0 / 5 / 12 key + 关闭增强对照，各 2.1 MB）放在 `voice_case/`；另有 `demo_eh_0key.wav`（原调增强）、`demo_congcong_60s_0key_eh.wav`（女声整曲 60 秒，5.0 MB）与 `demo_huxia_30s_3key_eh.wav`（男声《同桌的你》30 秒，+3 key，2.5 MB） |
| 说话人 | `MiaoOut`，单说话人，44.1 kHz |
| 许可证 | AGPL-3.0 |

```bash
# 下载（SDK）
pip install modelscope
modelscope download --model Yxpilow/MOREVits-44k-base --local_dir ./models/morevits-44k

# 或直接 HTTP 下载到仓库根目录
curl -L -o G_14000_infer.pth https://www.modelscope.cn/models/Yxpilow/MOREVits-44k-base/resolve/master/G_14000_infer.pth
curl -L -o config.json       https://www.modelscope.cn/models/Yxpilow/MOREVits-44k-base/resolve/master/config.json
```

> 权重与代码**必须配对**：MoE / 混合注意力 / n-gram 都在本仓库的 `models.py` 里，官方 so-vits-svc 4.0 加载不了这份权重，反之亦然。

## 音色案例：Miao

模型学到的唯一音色是 `MiaoOut`，案例音频都放在模型仓库（GitHub 不放二进制音频，只给链接）：

| 编号 | 内容 | 参数 | 试听 |
| --- | --- | --- | --- |
| 001 | 华语流行男声干声 → MiaoOut（原调 + 增强，25.00 秒 / 2.1 MB） | `-t 0 -eh -ns 0.2` | [demo_eh_0key.wav](https://www.modelscope.cn/models/Yxpilow/MOREVits-44k-base/resolve/master/demo_eh_0key.wav) |
| 002 | 同一段干声，升 5 半音 + 增强（25.00 秒） | `-t 5 -eh -ns 0.2` | [case_14000_5key_eh.wav](https://www.modelscope.cn/models/Yxpilow/MOREVits-44k-base/resolve/master/voice_case/case_14000_5key_eh.wav) |
| 003 | 同一段干声，升 12 半音 + 增强（25.00 秒） | `-t 12 -eh -ns 0.2` | [case_14000_12key_eh.wav](https://www.modelscope.cn/models/Yxpilow/MOREVits-44k-base/resolve/master/voice_case/case_14000_12key_eh.wav) |
| 004 | 同一段干声，原调 + **关闭增强**（对照，25.00 秒） | `-t 0 -ns 0.2` | [case_14000_0key_noeh.wav](https://www.modelscope.cn/models/Yxpilow/MOREVits-44k-base/resolve/master/voice_case/case_14000_0key_noeh.wav) |
| 005 | 王菲《匆匆那年》整曲 2:30–3:30 → MiaoOut（60 秒连续段，5.0 MB） | `-t 0 -eh -ns 0.2` | [demo_congcong_60s_0key_eh.wav](https://www.modelscope.cn/models/Yxpilow/MOREVits-44k-base/resolve/master/demo_congcong_60s_0key_eh.wav) |
| 006 | 胡夏《同桌的你》干声 2:50–3:20 → MiaoOut（+3 key，30 秒连续段，2.5 MB） | `-t 3 -eh -ns 0.2` | [demo_huxia_30s_3key_eh.wav](https://www.modelscope.cn/models/Yxpilow/MOREVits-44k-base/resolve/master/demo_huxia_30s_3key_eh.wav) |

> 001–004 都是 **14000 步**权重（`G_14000_infer.pth`，352 MB）生成的 **25.00 秒**片段，输入是同一段 25 秒华语流行男声干声，只改升降调与 `-eh` 开关，可直接横向对比；`case_14000_0key_eh.wav` 与 `demo_eh_0key.wav` 是同一次生成的两个文件名（前者在 `voice_case/`）。
>
> 14000 步的听感：长乐句尾音不再塌；相比 8000 步混入了 873 段 TTS 朗读（约 1.3 小时，edge-tts Xiaoyi / Xiaoxiao，单说话人 id 共用），**说话转换**可用了——新闻稿 32 个关键词的 Whisper 命中 2/32 → 14/32（源 26/32），但带口音。
>
> **已知缺陷**：爆破音 `p / b` 等双唇塞音几乎发不出。006 的 2:50–3:20 里「谁把你的长发**盘起**」（约 3:06–3:08）的 `p` 听不出来，像「án 起」，Whisper 转写为「承担远情」。间奏静音段会填入低电平气声，属模型特性而非文件损坏；长样本边界落在乐句中间，已加 80 ms 淡入淡出。

## 相比上游改了什么

### 1. 硬件：让 Blackwell（sm_120）不再报 “CUDA capability is not compatible”

| 项目 | 上游 4.0 | MOREVits |
| --- | --- | --- |
| Python | 3.8 | **3.11.15** |
| PyTorch | 1.13.1 + cu117 | **2.7.1 + cu128**（原生 sm_120） |
| 混合精度 | fp16 + `GradScaler` | **BF16 autocast**（Blackwell 原生，无缩放器、无溢出重试） |
| 单卡训练 | 强制包一层 DDP | **单卡不包 DDP**；多卡才启用 `find_unused_parameters=True` |

MoE 的 top-1 路由天然每步都有未被激活的专家，DDP 会因此报 “unused parameters”。单卡直接不包 DDP，比给每个专家塞假梯度更干净。

### 2. 模型结构

| 模块 | 做法 | 目的 |
| --- | --- | --- |
| **MoE FFN** | 4 个专家、`top_k=1`、损失 `0.01 ×` 负载均衡；路由 logits 沿时间轴做 `k=9` 的平滑 | 不同声部/音色/嗓音自动分流到不同专家，容量上去而单步计算量基本不变 |
| **混合注意力** | 8 层交替：全局滑窗（`window_size=32`）+ 局部带状 mask（`local_window=64`）+ Conformer 式深度卷积分支 | 全局层管长程音高走向，局部层管咬字细节，卷积补回相位/瞬态 |
| **单元 n-gram 嵌入** | ContentVec 768-d 用 faiss k-means 聚成 **128 个质心**；把连续特征量化成单元 id，查 **1/2/3-gram**（**4096** 桶哈希）后门控注入 | 给模型一个“局部音素怎么组合”的离散先验，缓解糊字 |
| **lookahead 辅助损失** | 额外预测后 2 帧的单元分布，权重 `0.02` | 在非自回归结构里获得“看远一点”的监督，推理端零开销 |

> **为什么不是 MTP**：投机解码（MTP / draft-verify）要求自回归生成，而 VITS 是一次性并行吐出整段梅尔谱，没有“草稿”可验证。强行套用只会多一个不参与推理的头，因此改成对后 k 帧的预测监督——同样是“逼模型学更长的上下文”，但不增加推理成本。

### 3. 训练与数据

- **片段长度**：`segment_size` 131072（= 2.97 s @ 44.1 kHz / hop 512）。上游默认约 0.23 s 的片段是“声音不活泛”的主因——模型从没在一个窗口里见过完整的换气与拖腔。
- **显存溢出根因修复**：`data_utils.py` 原来只截断超过 800 帧的样本，其余样本靠 padding 对齐，长样本直接把 16 GB 撑爆；改为**按 `max_speclen=256` 固定截断**后，batch 4 稳定在 **12.1–12.5 GB**、功耗 109–124 W（真实计算，不是空转）。
- **存盘策略**：`eval_interval=1000`、`keep_ckpts=3`，每 1000 步存一次并保护底模 `*_0.pth`。
- **预处理幂等**：`preprocess_hubert_f0.py` 里 F0 预测器只构建一次，已有 `*.soft.pt` 的样本跳过重复编码，中断可续跑。
- **切片越界钳制**：`slice_segments` / `rand_slice_segments` 加边界保护，短样本不再随 batch 崩溃。

### 4. 生态兼容补丁

跑通 Python 3.11 + 新 torch 还需要四处“止血”，其中 fairseq 的两处已经脚本化到 [`patches/fairseq_py311.py`](patches/fairseq_py311.py)：

| 症状 | 根因 | 处理 |
| --- | --- | --- |
| `ValueError: mutable default ... for field ...` | fairseq 大量使用 `cfg: Cfg = Cfg()`，Py3.11 的 dataclasses 拒绝不可哈希默认值 | 在 `fairseq/__init__.py` 注入 `_get_field` 兼容层 |
| `Weights only load failed` / `UnpicklingError` | torch ≥ 2.6 把 `torch.load` 的 `weights_only` 默认改为 `True` | `checkpoint_utils.py` 强制 `weights_only=False` |
| `module 'matplotlib.cbook' has no attribute 'tostring_rgb'` | matplotlib 3.10 移除旧 API | 改用 `buffer_rgba()` / `tobytes()` |
| `No module named 'pkg_resources'` | librosa 0.9.1 依赖 setuptools 旧接口 | `setuptools==69.5.1` |

### 5. WebUI（Gradio 6 重写）

<img src="docs/images/webui.png" alt="MOREVits WebUI" width="100%">

- 顶部状态条 **每 5 秒自刷新**：Python/torch 版本、GPU、显存占用条、训练是否在跑、模型是否已加载——训练与推理抢同一张卡时不会再“莫名 OOM”。
- 模型区：本地目录扫描（`logs/44k`、`trained`、`checkpoints`、`models`）+ 上传两路切换；同目录自动取**步数最大**的 `G_*.pth`；加载前检查剩余显存，不足给三条出路（等训练 / 切 CPU / 强行加载）。
- 参数区：**快速预设**（均衡 / 音色优先 / 咬字优先 / 清唱干转）联动变调、聚类比例、noise、扩散步数、F0 预测器；高级参数收进折叠区。
- 结果区：批量转换、下拉即试听、历史文件批量下载、一键打开输出目录。
- **“这一版模型改了什么”**：直接读 `config.json` 显示当前权重的专家数、注意力窗口、n-gram 桶、lookahead 步数、训练片段长度——用来确认跑出来的确实是这一版。
- 所有异常统一弹人话提示，完整堆栈写 `logs/webui_error.log`；推理串行执行，避免单卡并发 OOM。

启动：Windows 双击 `start_webui.bat`（可带端口参数），Linux/macOS `./start_webui.sh`。

## 实测

| 指标 | 数值 |
| --- | --- |
| 训练数据 | 1666 条歌曲切片（**4.5 小时**，单人女声，抽样中位 F0 ≈330 Hz）+ 873 段 edge-tts 朗读（约 1.3 小时，407 条文本，重复 2 倍混排，占比 51.2%） |
| 生成器 / 判别器 | **92.20 M** / 46.75 M 参数 |
| 训练配置 | batch 4 · BF16 · 2.97 s 片段 · 单卡 RTX 5060 Ti 16 GB |
| 显存 / 功耗 | 12.1–12.5 GB / 109–124 W（约 5.7 分钟一个 epoch） |
| 训练稳定性 | **14000 步**无 NaN、无 OOM，`reference_loss` 590 → **39.78**（8000 步）→ **36.71**（第 14000 步，末段 36–45 震荡） |
| 推理速度 | 7.06 s 音频端到端 **4.0 s**（其中 VITS 前向 0.82 s） |

<img src="docs/images/train_loss.png" alt="training loss" width="100%">

> 曲线开头的 590 是 `reference_loss` 的 EMA 预热期，不是真实损失尖峰；第 3 个采样点后进入平台。8000 步时 39.78；混入朗读并 `shuffle=True` 后 10000 步 40.46、14000 步 36.71（末段 36–45 震荡，batch 只有 4，属正常区间）。

## 快速开始

```bash
# 0. Python 3.11 环境（推荐 uv / venv）
uv venv --python 3.11 .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate

# 1. 先装 CUDA 12.8 版 torch（Blackwell 必需）
uv pip install --index-url https://download.pytorch.org/whl/cu128 torch==2.7.1 torchaudio==2.7.1

# 2. 其余依赖
uv pip install -r requirements.txt

# 3. 打 fairseq 的 Py3.11 / torch2.6+ 补丁
python patches/fairseq_py311.py
```

数据放到 `dataset_raw/<说话人>/*.wav`，然后：

```bash
python resample.py                        # 重采样 + 响度匹配 → dataset/44k
python preprocess_flist_config.py --speech_encoder vec768l12
python preprocess_hubert_f0.py --f0_predictor rmvpe --num_processes 8
python tools/build_units.py 128           # 生成 n-gram 用的单元质心表
python train.py -c configs/config.json -m 44k
```

预训练资源需要自己下载（体积原因未入库）：

| 文件 | 放置位置 | 说明 |
| --- | --- | --- |
| `checkpoint_best_legacy_500.pt` | `pretrain/` | ContentVec 768L12（fairseq 格式） |
| `rmvpe.pt` | `pretrain/` | RMVPE F0 预测器 |
| `nsf_hifigan/model/` | `pretrain/nsf_hifigan/model/` | NSF-HiFiGAN 声码器权重 |

推理/试听（三种方式，效果一致）：

```bash
# A. 命令行：文件先放进 raw/，-n 只写文件名
python inference_main.py -m logs/44k/G_xxxx.pth -c configs/config.json \
       -n input.wav -s MiaoOut -cr 0 -f0p rmvpe -t 0 -eh -ns 0.2 -wf wav

# B. WebUI：双击直开，模型目录自动识别步数最大的 G_*.pth
start_webui.bat        # Windows，可传端口：start_webui.bat 7861
./start_webui.sh       # Linux / macOS
```

```python
# C. Python API
from inference.infer_tool import Svc
import soundfile as sf

svc = Svc("logs/44k/G_xxxx.pth", "configs/config.json", device="cuda",
          cluster_model_path="", nsf_hifigan_enhance=True)
audio = svc.slice_inference(raw_audio_path="input.wav", spk="MiaoOut", tran=0,
                            slice_db=-40, cluster_infer_ratio=0, auto_predict_f0=False,
                            noice_scale=0.2, f0_predictor="rmvpe")
sf.write("out.wav", audio, svc.target_sample)   # 44100 Hz 单声道
svc.clear_empty()
```

完整参数说明（每个开关建议值、显存、注意事项）见模型卡：
[**ModelScope · MOREVits-44k-base**](https://www.modelscope.cn/models/Yxpilow/MOREVits-44k-base)。

## 调用示例（`examples/`）

四个可直接运行的脚本，比复制 README 片段更省事：

| 文件 | 用途 | 命令 |
| --- | --- | --- |
| `examples/quick_start.py` | 单文件转换 | `python examples/quick_start.py --input raw/song.wav --output out.wav` |
| `examples/batch_convert.py` | 整目录批量、多档调性、断点续跑 | `python examples/batch_convert.py --input-dir raw --out-dir out --keys 0 5 12` |
| `examples/http_server.py` | HTTP 接口 `/convert`（单卡串行） | `python examples/http_server.py --port 8000` |
| `examples/cli_cheatsheet.md` | `inference_main.py` 参数速查表 | 文档 |

说明见 [`examples/README.md`](examples/README.md)；示例会自动挑步数最大的 `G_*_infer.pth`，换权重不用改代码。


关键配置（`configs/config.example.json`）：

```jsonc
"train": {
  "segment_size": 131072,   // 2.97 s，短片段是“不活泛”的元凶
  "batch_size": 4,
  "fp16_run": false,        // BF16 走 autocast，不要开 fp16
  "half_type": "bf16",
  "max_speclen": 256,       // 固定截断，避免 padding 撑爆显存
  "eval_interval": 1000,
  "keep_ckpts": 3,
  "moe_aux_weight": 0.01,
  "lookahead_weight": 0.02
},
"model": {
  "n_experts": 4, "moe_top_k": 1, "moe_smooth": 9,
  "window_size": 32, "local_window": 64,
  "use_conv_branch": true,
  "use_ngram_embed": true, "ngram_orders": [1, 2, 3],
  "ngram_buckets": 4096, "ngram_centroids": "pretrain/units_k128.npy",
  "lookahead_steps": 2
}
```

## 与上游的差异一览

| 维度 | so-vits-svc 4.0 | MOREVits |
| --- | --- | --- |
| 训练片段 | ≈0.23 s | **2.97 s** |
| FFN | 稠密 | **MoE（4×top-1，时间平滑 + 均衡损失）** |
| 注意力 | 全局全连接 | **全局滑窗 32 / 局部带状 64 / 深度卷积 交替** |
| 单元表示 | 连续特征 | 连续 + **量化 n-gram 嵌入（1/2/3-gram, 4096 桶）** |
| 辅助监督 | 无 | **lookahead 2 步（替代不可用的 MTP）** |
| 数值精度 | fp16 + GradScaler | **BF16 autocast** |
| 推理前端 | Gradio 3.x | **Gradio 6 重写 + 状态面板 / 批量 / 历史** |
| 启动脚本 | `setup.py` 当场装依赖 | **解释器探测 + 端口参数 + 错误日志** |

## 已知限制

- **MoE 路由均衡仍在观察**：若专家利用明显倾斜，把 `moe_aux_weight` 从 0.01 调到 0.03。
- **n-gram 需要质心表**：`pretrain/units_k128.npy` 由 `tools/build_units.py` 生成，换数据集要重建（门控初值 0.1，训练中自行学习权重）。
- **没有发布权重**：仓库只含代码，训练产出（`logs/44k/G_*.pth`）请自行训练得到。
- **ONNX / 扩散分支**：保留了上游代码，但这一版没有针对新结构做导出验证。
- 单人声、单卡场景为主；多说话人（`spk` 映射）与 `use_spk_mix` 未重点测试。

## 致谢与许可证

本项目是 [**so-vits-svc 4.0**](https://github.com/svc-develop-team/so-vits-svc)（作者：**svc-develop-team / SvcDevelopTeam**，协议 **AGPL-3.0**）的衍生作品，模型代码、数据管线与推理框架均来自该项目。上游 README 原文保留在 [`docs/upstream/`](docs/upstream/)。

| 依赖 | 作者 / 项目 | 用途 |
| --- | --- | --- |
| so-vits-svc 4.0 | [svc-develop-team](https://github.com/svc-develop-team/so-vits-svc) | 基座：VITS-SVC、管线、推理 |
| ContentVec | [auspicious3000](https://github.com/auspicious3000/contentvec) | 768 维内容编码器 |
| HiFi-GAN / NSF | [jik876](https://github.com/jik876/hifi-gan) | 声码器 |
| RMVPE | [yxlllc](https://github.com/yxlllc/RMVPE) | F0 提取 |
| fairseq | [facebookresearch](https://github.com/facebookresearch/fairseq) (MIT) | ContentVec 运行时 |
| Gradio | [gradio-app](https://github.com/gradio-app/gradio) (Apache-2.0) | WebUI |

以上各组件的许可证以各自仓库为准。

**许可证**：因衍生自 so-vits-svc 4.0，本项目整体按 **GNU AGPL-3.0** 发布，全文见 [LICENSE](LICENSE)。分发修改版、或把它作为网络服务对外提供，都必须以同一协议开源对应源码。

**使用规约**（沿用上游）：

1. 仅用于学术交流与学习，不得用于未经授权的真人声音；数据集授权请自行解决，由此产生的一切后果由使用者承担。
2. 发布由本项目生成的音频/视频时，必须注明输入源音频的出处与授权情况。
3. 本项目完全离线运行，不收集任何用户输入；仓库不附带任何预训练人声模型。

## English summary

MOREVits is a from-scratch-friendly remake of **so-vits-svc 4.0** for single-GPU singing voice conversion:

- **Longer segments** (2.97 s vs 0.232 s) so the model actually sees phrases, not single syllables.
- **MoE FFN** (4 experts, top-1, temporal smoothing, load-balancing aux loss) for capacity without proportional compute.
- **Hybrid attention**: alternating global sliding-window (32) and local banded (64) layers plus depthwise conv.
- **Quantized unit n-gram embedding** (128 centroids, 1/2/3-gram, 4096 buckets, gated) to sharpen articulation.
- **Lookahead auxiliary loss** instead of MTP — VITS is non-autoregressive, so draft-and-verify has no target; predicting the next k frames gives similar context pressure at zero inference cost.
- **BF16 + torch 2.7.1/cu128** so Blackwell (sm_120) cards work at all; fp16 + GradScaler removed.
- **Rewritten Gradio 6 WebUI** with live VRAM/training status, presets, batch conversion and result history.

License: **AGPL-3.0**, inherited from so-vits-svc 4.0 (svc-develop-team). No datasets, checkpoints, or pretrained voices are included.
