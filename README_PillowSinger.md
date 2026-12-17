# PillowSinger Studio v0.13.0 · 多轨歌声合成工作站

一个跑在本机的「编曲 + 钢琴卷帘 + Audacity 风格音频编辑 + 导唱 + 换声 + 插件效果 + 转录 + 训练」一站式歌声合成软件。
在编排区堆叠多条人声 / 音频轨，在钢琴卷帘里画旋律、填歌词、打换气标记、加长音 / 倚音 / 转音 / 滑音 / yi 音技巧并选择 14 种唱法，右侧挂上效果链，点一下合成就能得到由 **MiaoOut（MOREVits 14000 步）** 或任意 so-vits-svc / VITS 音色唱出来的多轨成品，并导出 WAV / MP3 / FLAC / OGG / Opus / M4A、分轨、专辑 ZIP 或 `.PLNP` 音色包。
v0.7 起内置 **3 种界面语言**（简体中文 / English / 日本語）、**9 分类设置中心**，并可接入任意 **OpenAI 兼容大模型**（OpenAI / DeepSeek / 本地网关…）：在设置里填入 API Key 后，AI Agent 会读取工程上下文，用自然语言替你编辑音符、改写旋律、生成音频、套用效果并整批撤销。
v0.8 借鉴新版 Audacity 与 Adobe 系列启动体验：**启动屏**（分步加载状态 + 可跳过）、**插件管理器**（7 项权限声明、启动自检、冲突检测、插件试运行）、效果器 / 生成器 / 分析器三类插件、**现代 / 经典 / 精简三种工作区**、时间码格式切换、吸附开关与编排区竖向 L/R 电平表。
v0.9 把 **FFmpeg 能做的音频处理全部搬进界面**：**30 个 FFmpeg 滤镜**（响度 / 动态、音色 / 空间、时间 / 修复 3 类）、**6 项深度分析与频谱图 / 波形图**、**71 种格式 / 7 大类转码导出**（覆盖内置 FFmpeg 中实际可用的全部音频编码器，可带质量、采样率、声道与 EBU R128 响度标准化）；同时补齐 **硬件兼容性**：探测 CUDA / ROCm / Intel XPU / Apple MPS / NPU / DirectML / CPU，对**不能推理的设备逐个写明原因**，可在设置中心切换推理设备（初始化失败自动回退 CPU），并启用 cuDNN benchmark / TF32 / CPU 线程 / inference_mode 等推理优化。
v0.9 编码器扩展：转码导出从 14 种扩充到 **71 种格式**（**55 个编码器**，7 大类：常用有损音乐 / 无损压缩 / PCM 与未压缩容器 / 裸流 PCM / 语音 · 电话 · 蓝牙 / 影院 · 广播 / 游戏 · 复古 · 实验），界面侧栏按分组列出全部格式，弹窗按 optgroup 分组选择并逐项提示编码器、质量档位、采样率与声道限制；10 个实测损坏或不适合单独导出的编码器在目录中写明未收录原因。
v0.9 桌面封装：启动方式改为**双击即用**——`PillowSinger Studio.exe` 弹出原生无边框窗口，启动画面直接沿用原版启动图（`app/icons/splash.jpg` + 品牌信息 + 分步进度，窗口 880×520 即卡片本身、无黑边）；外壳在后台拉起本地引擎并等音色模型加载完成后直接打开已就绪的工作台（`?desktop=1` 跳过页内启动屏）；桌面与开始菜单快捷方式、侧脸猫娘封装图标（由 `favicon-package (1).zip` 生成的 16–256 多尺寸 `icon.ico` 与全套 PNG）。
v0.10 打通「**效果器直接作用于 AI 合成人声**」：人声轨检查器新增「**AI 合成人声 → 音频素材…**」，把当前人声轨的导唱 / 换声（含合唱团 / 卡农 / 声场 / 音量声像）结果存为「音频工具」里的素材，弹窗可选**合成时直接应用轨道效果链**（混响 / 压缩 / 均衡等插件在导唱 → 换声之后、声场之前直接处理人声）；音频工具新增「**插件效果器链**」分组，可从下拉框添加内置 8 个效果器 + 扩展效果器、滑块调参、旁通 / 上移 / 下移 / 移除 / 清空，点「应用效果链到当前素材」即生成带效果的新素材（含 AI 人声素材），之后还可继续套用 34 项原生处理、30 个 FFmpeg 滤镜、6 项分析与 71 种格式导出。
v0.11 把**声音剪辑做顺手、全覆盖**：波形编辑器拖出选区后一键「裁剪到选区 / 删除选区 / 静音选区 / 复制选区 / 剪切 / 粘贴 / 在播放头拆分」，带剪贴板素材提示、Shift+点击定位播放头、区间操作弹窗自动按选区预填起点 / 终点；编排区时间线的音频片段支持**直接拖动移动、拖左右边缘裁剪、在播放头拆分、恢复整段素材**（渲染时 `audio.start / trimStart / trimEnd` 真正生效）；多声道素材不再被效果链拒绝——**1–8 声道**素材与多声道音频轨都能直接套插件效果器链并保留声道数。
v0.12 借鉴 Photoshop / Premiere / IntelliJ 的启动方式：**默认不打开任何工程**，启动后先显示**欢迎页（未选择页面）**——「新建工程」「打开工程…」两张主操作卡、三个带迷你钢琴卷帘缩略图的示例模板（示例歌曲 / 合唱团 / 卡农）、右侧**最近工程**列表（记录工程名 / BPM / 轨数 / 音符数 / 更新时间，可单条移除或清空）与**磁盘自动保存条目**（断电保护工程标注「可恢复 / 比本机记录更新」）；点「文件 → 关闭工程（返回欢迎页）」或按 `Ctrl+N / Ctrl+O` 随时新建 / 打开，拖入 `.psproj` 直接打开、未打开工程时拖入音频 / MIDI 自动新建空白工程并加入轨道；同时把界面上的**每个图标按钮**统一打磨：81 个 24×24 重绘 SVG 图标、统一的描边 / 圆角 / 尺寸（走带 18、侧栏 18、Audacity 工具 16、编排头部 15、带文字按钮 13 px）、统一的悬停 / 按下 / `:focus-visible` 焦点环 / 禁用 / 选中内描边样式，全部 `type="button"`、图标 `aria-hidden`、纯图标按钮自动补 `aria-label` 并随语言切换同步。
v0.13 把软件做成**可审计、可自检、可定制**：**日志审计**自动记录界面操作与 API 调用（落盘 `logs/audit.jsonl`，重启可查，按类别/状态/关键字筛选、导出 JSONL、清空）；**工作检查**一键体检本地服务、合成引擎、推理设备、FFmpeg、音色模型、插件、目录权限、磁盘自动保存与审计模块，逐项状态 / 修复建议 / 导出报告；**快捷键自定义** 28 个动作可点击改键（录制式）、添加最多 3 个绑定、冲突检测、导入导出、恢复默认，帮助页快捷键表实时跟随，无工程时仍严格守卫。
v0.13 长按修复：**外接 MIDI 键盘与钢琴卷帘左侧琴键现在都是真正的「按下出声、按住持续、松开才停」**。发声引擎新增 `noteOn / noteOff / activeNotes / releaseAll`：attack 后进入保持包络，不再被固定 0.3 秒短音截断；松键做 40 ms 释放收尾，避免咔哒与粘音；同一音高重复按下不会叠加，关闭「弹奏时发声试听」仍保留按键高亮与录音，失焦 / 切后台 / 停走带 / 关工程会统一释放所有长按键。
v0.13 本地 TTS：新增 **IndexTTS-2.5 本地部署**（独立桥接 + RTX GPU 推理，音色克隆 / 语速 / 情感），导唱链路**本地优先、失败自动回退 EdgeTTS**，设置中心可切换引擎 / 选本地音色或自定义参考音频、启动服务 / 试听 / 查看状态，工作检查新增 `tts` 项；一键部署脚本 `tools/setup_indextts.py`。
v0.13 最近工程右键：**欢迎页「最近工程」列表支持右键菜单**——打开工程 / 查看文件信息（路径 / 大小 / 标题 / BPM / 轨数）/ 重命名工程与磁盘文件名（同步改本地列表与 doc.title）/ 在资源管理器中显示所在目录（桌面端 Tauri `reveal_path`）/ 从列表移除 / 删除磁盘文件（**移入 `work/trash` 可恢复**，需二次确认）。从磁盘打开或另存为的工程会记录 `filePath` 并显示「磁盘文件」标记；后端 `server/filemgr.py` + `/api/project-file/{info,rename,delete}` 严格限定工程扩展名、拒绝路径分隔符与覆盖，所有写操作写入审计日志。
v0.13 原创示例曲：欢迎页新增**四首全部自编旋律 + 原创歌词**的示例工程——《夜航线》（A 小调五声 · 轻柔流行 · 88 BPM · 48 音符）、《晴天邮差》（G 大调 · 轻快民谣 · 104 BPM · 48 音符）、《月亮邮局》（F 大调 · 三拍子抒情 · 92 BPM · 49 音符）、《山海之间》（D 大调 · 空灵民谣 · 96 BPM · 49 音符）。旋律按人声导唱友好音域（MIDI 62–76）设计：级进动机重复 + 句尾长音、副歌推到高音区再回到主音收尾，音符不重叠、每字一音歌词完整。欢迎页模板从 3 张增至 7 张（四首原创曲排在前面），「新建工程」弹窗的初始内容下拉也同步可选，选择示例曲时速度框自动填成该曲 BPM。原有《晚风与星》/ 合唱 / 卡农模板保留不变。
v0.13 试听合成器：左侧「MIDI 控制」面板新增**可调音色的简易合成器**，作用于钢琴卷帘琴键、走带预览与 MIDI 键盘的发声试听（**不改变 AI 导唱音频**）。可切换正弦 / 三角 / 锯齿 / 方波四种波形，调节低通亮度与共振、二次谐波量，以及起音 / 衰减 / 延音 / 释音（ADSR）和音量共 8 个参数；拖动即时生效并持久化到本机偏好，「试听 C4」一键听当前音色，「恢复默认音色」回到原发声设置。参数默认值与旧发声完全一致，长按琴键持续发声、松键释放与防粘音行为不变。
v0.13.2 单声部卷帘：**同一人声轨同一时刻只发一个音**——新增 / 拖动 / 拉伸 / 检查器修改 / MIDI 录入 / 导入工程时，后写入的音符会**覆盖**旧音符的重叠部分（旧音符被截断成两段时保留歌词与演唱技巧），不再叠加成“一人同时唱两个音”。卷帘新增**乐句与换气可视化**：蓝色虚线 +「句」是根据音符空隙（≥0.35 拍）自动识别的乐句边界，实心旗标 +「吸」是手动换气；工具条「乐句标记」可开关。卷帘**右键改为真正的菜单**：插入 / 删除换气、在此断句（自动切分音符并换气）、编辑歌词、删除音符、清空本轨换气标记；原来的右键直接删除已取消。撤销 / 重做照常可用。
v0.13.3 全局右键：在工作区几乎所有位置右键都弹**应用自己的上下文菜单**，不再出现截图里的浏览器默认菜单（输入框 / 内容可编辑区保留系统文本菜单）。**编排区轨道行**：轨道信息 / 重命名 / 复制 / 删除 / 上移下移 / 静音独奏 / 增删人声或音频轨，音频轨额外有片段信息 / 替换素材 / 恢复整段 / 在播放头拆分。**编排标尺**：在此设置播放头 / 循环 / 换气 / 片段声道 / 缩放 / 拆分音频轨。**侧栏**：一键直达全部面板（音色 / 插件 / 音频 / MIDI / 转录 / 训练 / 专辑 / AI）与工作检查 / 日志审计。**检查器、欢迎页空白区、通用工作区**也各有对应菜单。**钢琴卷帘右键**再扩展音符剪贴板（复制所选 / 粘贴到此处）、全选、量化到 1/4 拍、人性化润色。所有动作复用既有撤销 / 审计链路，右键的那条轨道会先自动选中再执行。

v0.13.4 节拍器与录制倒数：**运输栏音符按钮**一键开关节拍器，播放时按工程 BPM 打拍、每小节第一拍重音，按钮随拍点闪烁；点击声由 Web Audio 按 AudioContext 时间精确排程，不受 JS 定时器抖动影响，也不改变 AI 导唱音频。**设置中心 → 音频**可事先设置每小节拍数（2 / 3 / 4 / 6）、音色（短促点击 / 电子提示音 / 木质轻击）、节拍音量，以及「录制前倒数」「倒数小节数（1 / 2 / 4）」「倒数时播放节拍」三个开关，并有「试听节拍器」按钮。点 MIDI 录音或麦克风录音后先走倒数，走完自动开始录制；倒数中再点录音按钮即可取消。暂停 / 继续 / 停止与节拍器状态同步，所有偏好持久化到本机。

v0.13.5 录制模式：**设置中心 → 音频 → 录制模式**可选「直接录制（手动停止）」与「按小节录制（自动停止）」，小节数可选 1 / 2 / 4 / 8，偏好持久化。修复两个录音缺陷：① **空轨原地录制**——原先录制时长依赖工程已有内容的结束拍，空人声轨没有可播放层就启动不了走带时钟，播放头卡在原地、所有音符叠在同一拍；现在录制强制启动独立走带时钟（`startPreview(..., {clock:true})`），空轨也能正常推进播放头。② **录一小节就停**——原先用 `playbackEndBeat()` 决定录多久，工程已有内容短就被提前截断；现在结束拍只由「模式 × 设置」决定：直接录制不限时长（再点录音 / 停止才停），按小节录制到设定小节数自动停止并收尾（关闭所有录音中音符、标记 dirty、状态栏提示）。MIDI 与麦克风录音都支持两种模式，走带栏右侧显示录制进度（按小节：第几小节 / 第几拍；直接：已录秒数）。录制时若节拍器开启会同步打拍。

- 位置：`E:\PillowSinger`（从 `E:\MOREVits` 复制重构而来，**原项目未改动**；大权重用硬链接共享，不额外占空间）
- 形态：**FastAPI 本地服务 + 无构建步骤的纯静态前端 + Tauri 2 桌面外壳（Rust）**
- 许可：AGPL-3.0（继承自 so-vits-svc / MOREVits）

---

## 1. v0.3 新特性一览

| 方向 | 实现 |
| --- | --- |
| **平面简约 UI** | 重写 `app/app.css`：纯色平面（无任何渐变 / 投影装饰）、圆角、紧凑的专业工作站布局；品牌 logo 仅占标题栏一角，不挤占操作区 |
| **自绘窗口** | Tauri 无边框窗口，标题栏 / 菜单 / 走带栏 / 工作区 / 状态栏全部自绘；最小化 / 最大化 / 关闭按钮只在 Tauri 模式下出现，拖拽区用 `data-tauri-drag-region`，不使用系统原生拖拽栏或缩放栏 |
| **SVG 图标库** | `app/index.html` 内置 67 个 24×24 线性 `<symbol>` 图标（`#i-play` … `#i-flag`），`app/icons.js` 提供 `Icons.ic(name)` / `hydrate()`；站内所有图标统一来自该库，不依赖外部字体或图片 |
| **多轨编排** | 最多 16 条轨道（人声轨 / 音频轨混排）：轨道头（名称内联重命名、M 静音、S 独奏）、片段块、迷你音符、换气旗标、音频波形 + 峰值、点击标尺 / 轨道拖动定位播放头、Ctrl+滚轮缩放、横向滚动同步 |
| **独立编辑每条轨道** | 每轨独立：移调（±24）、音量（−48…+24 dB）、声像、静音 / 独奏、音色模型、合成方式、导唱声音、颤音、噪声比例、自动换气 / 呼吸强度 / 呼吸时长、手动换气点、效果链 |
| **换气** | **自动换气**（乐句间自动插入呼吸）+ **手动换气**（卷帘工具条「换气」或检查器「在播放头加换气」插入旗标，重复位置自动去重，可「清空手动」） |
| **效果器即插件** | 8 个内置插件（混响、延迟、合唱、3 段均衡、压缩、限幅、噪声门、饱和）+ `plugins/example_gain` 示例扩展；轨道效果链与母带效果链均按顺序处理，可旁通 / 上移 / 下移 / 删除，参数滑块实时生效 |
| **插件热加载** | 第三方插件放进 `plugins/<id>/`（`manifest.json` + `main.py`），在「插件与效果」面板点「重新扫描」即刻生效，无需重启 |
| **VITS 系模型** | 支持 **MOREVits**、**so-vits-svc 4.x（VITS）** 与通用 VITS 歌声模型的导入（`config.json` + `G_*.pth`，或单文件 `.PLNP`），多说话人自动识别 |
| **模型库 / 导入 / 导出** | 「音色模型」面板：查看模型卡片、设为当前轨音色、一键导出 `.PLNP`、导入模型、删除；导入 `.PLNP` 时可用对话框自定义名称 / 说明 / 说话人 |
| **`.PLNP` 音色包** | 本质是 ZIP，后缀 `.PLNP`：`manifest.json` + `model/config.json` + 权重（+ 可选封面 `cover.*`）。面板训练后可一键「安装并导出 .PLNP」 |
| **训练与导出** | 「训练音色」面板读取 GPU / Python / `logs/` 实验列表，可填实验名、数据集目录、步数、批大小开始训练或仅预处理；训练中可取消；已有实验可直接导出 `.PLNP`（底层为 `train.py` 的 VITS 训练流程） |
| **人声转录** | 上传干声 → faster-whisper 识别歌词与语言 + CREPE 提取音高 + 逐字对齐 + **pypinyin 标注拼音** → 直接填入新 / 当前人声轨成为 MIDI 音符，并可一键「添加伴奏轨」（按识别出的和弦与低音生成对应伴奏 WAV，自动对齐 BPM） |
| **MIDI 控制器自定义** | Web MIDI 连接 + 播放型键盘录音（按吸附量化）+ 实时试听；**CC 映射可自定义**：任意 CC（0–127）→ 轨道音量 / 声像 / 移调 / 混响湿声 / 颤音深度 / 换气强度 / 母带总音量，映射保存在本机偏好中 |
| **音频工具（Audacity 风格剪辑）** | 上传任意常见格式（由内置 FFmpeg 统一转 44.1 kHz，**保留 1–8 声道**，v0.4 起扩到 28 项 Audition / Audacity 风格操作）；生成新素材并保留原素材；分析峰值 / RMS / 左右平衡 / BPM / 静音段 / 调性；可添加为新音频轨或替换当前音频轨素材（详见 v0.4 特性） |
| **专辑导出** | 封面图片（自动居中裁成 1000×1000 `cover.jpg`）、专辑名 / 艺术家 / 年份、整体混音或单轨曲目、多格式批量导出为 ZIP（`cover.jpg` + `audio/` 曲目 + `album.json` + `tracklist.txt` + `README.txt`，曲目写入 ID3 / Vorbis 元数据） |
| **简化 FFmpeg** | 后端 `server/ffmpeg_util.py` 自动发现 `imageio_ffmpeg` 自带的 FFmpeg，提供 WAV / MP3 / FLAC / OGG / Opus / M4A 编解码、响度统计（峰值 / RMS）、格式转换与降噪等滤镜 |
| **Tauri + Rust** | `src-tauri/` 是 Tauri 2 桌面外壳：无边框窗口、自动拉起 / 托管 Python 后端（退出时回收子进程）、`backend_url` / `backend_status` / `restart_backend` 命令；另含零依赖 Rust 工具 `ps-audio-stats`（WAV 电平 / 峰值统计） |
| **系统原生交互（v0.3.2）** | Tauri 2 + `tauri-plugin-dialog`：选音频 / MIDI / 模型 / 人声 / 封面 / 工程、选文件夹（训练数据集、模型目录）、**另存为**（工程 `.psproj`、`.PLNP`、专辑 ZIP、混音 / 分轨、MIDI）全部走 Windows 原生对话框；**拖放**文件或文件夹进窗口即按类型自动分派（音频→新音频轨、`.psproj`→打开工程、MIDI→新人声轨、`.PLNP` / 模型文件夹→导入音色、图片→专辑封面、文件夹→训练数据集）；拖入时显示全窗口提示层。浏览器模式自动回退为隐藏 `<input type=file>` + HTML5 拖放 |

---

## 1A. v0.4 新特性一览（合唱团 / 卡农 / 多声道 / 音频编辑）

| 方向 | 实现 |
| --- | --- |
| **虚拟合唱团** | 每条人声轨可开启「合唱」：主唱 + 最多 11 个虚拟歌手（默认 4 声部 = 主唱 + 3 个扰动声部）。每个声部有独立的**八度（±2）、音分扰动（±50¢）、进入延迟（0–200 ms，先后扰动）、增益（-18…+12 dB）、声像、输出声道、音色模型、导唱声音**；「重新随机」换种子重掷音分 / 先后 / 音量 / 声像扰动（确定性 PRNG，随工程保存、跨机器可复现） |
| **合唱联动** | 勾选合唱或点「联动调节」展开声部列表逐个微调；声部头实时摘要（如 `+1 八度 · +12.0 音分 · 30 ms · -2.0 dB · 右40% · CH3`）；手动改过的声部在调整声部总数时保留；声部数选「1（关闭团唱）」仅保留主唱；细分滑块：音分扰动 / 先后延迟 / 抖动 / 音量扰动 / 声像展开 |
| **卡农 / 多声部** | 每条人声轨可开启卡农：2–6 声部、进入间隔 0.25–16 拍、音程 -24…+24 半音、逐部衰减与声像展开。合成与试听按 `延迟 k×间隔`、`移调 k×音程` 生成多声部（主唱与合唱团整体叠加）；时间线角标显示 `卡农×N` |
| **升降八度** | 轨道八度 -2…+2（检查器 `−` / `+` 按钮；时间线角标 `±N八度`），作用于导唱、换声与试听 |
| **虚拟位置** | 轨道「空间 X」（左右 -1…+1）/「空间 Y」（远近 0–100%）：X 与声像联动，Y 控制远近感（更远 = 略衰减 + 低通 + 轻微延迟）；角标 `空间x/y`；可取值为负以偏移中心 |
| **声道（轨道 / 歌手 / 片段 / 项目）** | 项目输出声道 1–8（混音导出面板）；轨道可指定输出声道（0 = 自动按素材声道分配）；**合唱声部 / 卡农声部可各自指定声道**（指定后不进入主混音，只出现在该声道）；**片段声道**：在播放头处添加片段（起始 / 结束拍、声道、增益），片段区间内覆盖轨道与声部的声道与增益；时间线以半透明色块 + 顶部色条 + `CHx ±dB` 标签显示 |
| **多声道导入导出** | 素材探测真实声道数（1–8）；上传、原生拖入、任意路径导入均保留原声道（转码不再强制立体声）。导出 1–8 声道：WAV / FLAC 保留声道布局，MP3 / OGG 等立体声编码自动折叠为「立体声折叠版」；结果面板标注声道数；素材面板新增「拆分声道」（多声道 → 多个单声道素材）与「合并声道」（最近 2–8 个单声道素材 → 多声道） |
| **MIDI CC 扩展** | 映射目标从 7 项扩到 31 项：轨道音量 / 声像 / 移调 / 八度 / 表情 / 虚拟位置 X·Y / 颤音 / 换气强度 / 混响 / 延迟（湿声·时间·反馈）/ 合唱效果器 / 均衡低中高 / 压缩（阈值·压缩比）/ 饱和驱动 / 合唱团（音分·先后·音量扰动·声像展开）/ 卡农（间隔·音程·衰减）/ 母带（音量·混响·限幅·压缩）。内置 18 个 GM 习惯默认映射（CC 1 颤音、2 换气、7 音量、10 声像、11 表情、71 混响、72 延迟、73 合唱音分、74/75 空间 X·Y、76 移调、77 八度、78 合唱声像、91 母带音量、92 合唱音量、93/94 卡农间隔·音程）；面板提供「恢复默认映射」「清空全部」；CC 驱动合唱 / 卡农目标时自动开启对应功能 |
| **音频编辑（Audition / Audacity 风格，28 项操作 / 6 组）** | **基础**：裁剪、淡入淡出、增益、归一化、反转、静音裁剪、变速、变调、降噪、转单声道 / 立体声；**声道**：拆分声道、合并声道、虚拟位置；**时间 / 音高**：变调、变速、插入静音、插入素材（插入 / 覆盖，可选素材起止与增益）；**滤波 / 音色**：高通、低通、带通、陷波、高低音搁架、颤音、回声、失真；**修复**：降噪、去咔哒声（去点击）；**区间编辑**：删除区间、静音区间、区间增益；**分析**：峰值 / RMS / 左右平衡 / BPM / 静音段 / 调性 + 声道数 |
| **时间线增强** | 轨道角标追加：`合唱×N`、`卡农×N`、`±N八度`、`CHn`、`空间x/y`、`±N半音`；片段声道色块（8 色 + 自动灰） |
| **存档** | 工程文档升级 `version: 4`（向下兼容 v3），新增字段随 `.psproj` 与自动保存落盘；撤销 / 重做覆盖所有新参数 |

## 1B. v0.5 新特性一览（唱法 / 演唱技巧 / 轨道标记 / 窗口拖拽缩放）

| 方向 | 实现 |
| --- | --- |
| **14 种唱法预设** | 轨道「唱法」下拉：`pop` 流行、`soft` 轻声、`air` 气声、`falsetto` 假声、`belcanto` 美声、`folk` 民族、`opera` 戏腔、`child` 童声、`husky` 烟嗓、`cry` 哭腔、`belt` 力量、`rap` 念白、`mountain` 山歌、`dream` 梦喃。每种唱法自带 15 项参数（颤音深度倍率 / 速率 / 延迟 / 起振、起音 / 收尾时长、电平、频谱倾斜、共振峰偏移、气声、噪声、驱动饱和、起音滑入、哭腔起伏、抖动）；非法值回退 `pop`；前后端同一套表（`server/styles.py` 与 `app/main.js` 镜像） |
| **长音（sustain）** | 每音符可选 保持 `hold` / 渐强 `cresc` / 渐弱 `dim` / 枣核 `swell`（长音形态包络；卷帘音符内画出对应曲线） |
| **倚音（grace）** | 单倚音 `single` / 复倚音 `double` / 波音 `mordent`，上行或下行 1–7 半音，30–300 ms；在音符起音前沿写入音高轨迹 |
| **转音（run）** | 一字多音的音阶式转音：上行 / 下行，2–8 级，每步 1–3 半音，占音符尾部 20%–75%；尾段按阶梯逐级过渡（带滑连） |
| **滑音（slide）** | 上滑入 `up` / 下滑入 `down` / 尾音下滑 `fall` / 尾音上滑 `rise`，0.5–12 半音，30–500 ms；入声段从偏移音高滑到主音，尾段从主音甩出 |
| **yi 音** | 每音符可选在尾部追加元音延展（`yi` / `a` / `o` / `e` / `u`，80–1200 ms）：把该音符的元音韵母再延展一段（一字多音 / 拖腔），实际延长该音符的发声与整首导唱时长 |
| **轨道标记** | 编排区：① 轨道角标 `唱法·戏腔` 等（非 `pop` 时显示，琥珀色）；② 片段标题行右侧的技巧摘要（`长音⌒` / `复倚↑3` / `转音↗5` / `滑尾↘` / `yi·yi` 等）；③ 迷你音符下方的技巧色条（紫=倚音 绿=长音 红=滑音 蓝=转音 黄=yi）。钢琴卷帘：音符底部五色技巧条 + 长音形态曲线 + 角标文字（`倚↗` / `滑尾↘` / `转↗` / `yi` 等），歌词自动避让 |
| **检查器技巧面板** | 「音符」页新增「演唱技巧」区（长音 / 倚音 3 项 / 转音 4 项 / 滑音 3 项 / yi 音 2 项 + 「清除全部技巧」），与音符双向同步，未启用的子项自动置灰；滑音切尾音类型自动套用 3 半音 / 180 ms 默认值 |
| **面板拖拽与窗口缩放** | 侧栏右缘、检查器左缘两条竖向分隔条（拖动调宽 220–620 / 240–640 px），编排区与钢琴卷帘之间的横向分隔条（拖动调高 60 px–窗口余量）；双击任一分隔条恢复默认 300 / 296 / 162；编排区头部新增「轨道行高 −/+」按钮（30–96 px，画布、行高、行头同步）；面板尺寸与行高写入本机偏好 `pillowsinger.ui.v3` |
| **缩放与快捷键** | 视图菜单新增：轨道行高放大 / 缩小、重置缩放（`Ctrl+0`）、重置面板尺寸；`Ctrl+=` / `Ctrl+-` 时间线横向缩放；原有编排区缩放 / 折叠按钮、卷帘工具条横纵缩放、`Ctrl+滚轮`、底部滚动条、Shift+滚轮横滚全部保留 |
| **桌面窗口拖拽缩放** | 无边框窗口：标题栏空白处按住拖动窗口、**双击标题栏最大化 / 还原**；鼠标移到窗口四边 / 四角 6px 内光标变为缩放箭头，按住拖动即调用 Tauri `startResizeDragging` 拉伸窗口（新增权限 `core:window:allow-start-resize-dragging`；浏览器模式下自动不启用） |
| **合成链路** | `render_guide` 读取唱法与技巧：唱法改颤音、起音 / 收尾、频谱倾斜与共振峰（`sp_t`）、气声 / 噪声（`ap_t`）、驱动（tanh）、起音滑入、抽泣起伏与抖动；技巧写 `logf` 音高轨迹与长音包络；yi 音在尾部追加延展音（延长导唱时长）；`info` 记录 `style` / `style_label` / `tech` 统计；`/api/render` 每轨渲染信息记录 `layers.style` 与 `guide.style / tech` |
| **存档** | 工程文档升级 `version: 5`（向下兼容 v4 / v3）；轨道 `style` 与音符 `sustain / grace / run / slide / yi` 随 `.psproj`、自动保存、撤销快照完整往返；`/api/health` 新增 `styles`（14 项）、`sustain_kinds`、`yi_vowels` 与 `features.styles / vocalTech / yi` |

## 1C. v0.6 新特性一览（Audacity 风格菜单 / 工具条 / 生成器 / 波形编辑 / 录音电平）

对应 Audacity 的菜单栏与四条工具条，全部接入现有编曲 / 音频工具：

| 方向 | 实现 |
| --- | --- |
| **11 个 Audacity 风格菜单** | 菜单栏扩为 **文件 / 编辑 / 选择 / 视图 / 录音 / 轨道 / 生成 / 效果器 / 分析 / 工具 / 帮助**（共 139 个菜单项，纯色下拉、超长可滚动）：文件（工程 / MIDI / 音频 / 模型 / 导出）、编辑（撤销重做 / 增删轨 / 合唱联动 / 片段 / 音频设置 / 获取效果）、选择（全选 / 取消 / 播放头前后 / 按时间范围弹窗 / 存储与恢复选区 / 音频选区四种）、视图（面板显隐 / 缩放 / 适配 / 行高 / 重置 / 四种工具）、录音（音频录制 / MIDI 录音 / 停止 / 循环 / 音频设置 / 麦克风监听 / 测试音）、轨道（添加 / 复制 / 删除 / 重命名弹窗 / 上移下移 / 上一轨下一轨 / 静音独奏 / 对齐到播放头）、生成（7 种生成器 + 生成并添加轨）、效果器（6 组 28 个音频处理，带描述提示）、分析（分析素材 / 检测 BPM 写回工程 / 查看结果）、工具（合成 / 播放 / 暂停 / 首尾 / 录音 / 工具切换 / 音频设置 / 分享 / 获取效果 / 各侧栏）、帮助 |
| **Audacity 运输栏** | 走带栏按 Audacity 顺序排列：**暂停**、播放、停止、回到开头、**跳到末尾**、MIDI 录音、**循环播放**（`L` 键 / 按钮开关，写到末尾自动从头循环，偏好持久化），另有录制按钮与原有 BPM / 拍号 / 移调 / 试听音量 / 导出 / 合成 |
| **工具条（工具组）** | **选择工具 (V)**、**包络工具 (N)**、**绘制工具 (D)**、**多工具 (M)**：前三个作用于「音频工具」波形编辑器；多工具 = 选择 / 移动 / 框选通用（点击空白画音符），**Alt+点击音符直接删除**（可撤销）；与原有卷帘 选择 / 画笔 / 橡皮 工具条双向同步高亮 |
| **缩放与撤销工具条** | 放大、缩小、**缩放到选区**（横纵同时适配选中 / 当前轨音符）、**缩放切换**（在「上次视图」与「适配」之间切换）、**缩放到适配**（整工程横向充满 + 音域纵向适配）、**选区适配宽度**、**选区适配高度**、撤销、重做 共 9 个按钮，全部有状态栏反馈 |
| **音频设置 / 分享音频 / 获取效果** | 「音频设置」弹窗：输出 / 输入设备下拉（`enumerateDevices`，可刷新）、采样率与引擎状态、输出增益（写母带音量 dB）、输入增益（录音增益 0–100）、440 Hz 测试音、麦克风监听 / 录制开关，保存写入本机偏好；「分享音频」弹窗显示当前合成状态与格式，一键重新合成并列出成品下载链接（桌面端走「另存为」）；「获取效果」重新扫描 `plugins/` 并切到「插件与效果」面板 |
| **录音 / 播放电平表** | 工具条右侧两组电平表：**录音表**（麦克风监听图标、L/R 条形表、录音增益滑块 0–100、dB 读数、红色录制按钮）与**播放表**（测试音按钮、L/R 条形表、输出增益滑块 −24…+12 dB 联动母带音量、dB 读数），rAF 实时刷新，输出取自主音频分析节点（`AudioEngine.getLevels`） |
| **麦克风录制** | 录制按钮 / `Ctrl+Shift+R`：请求麦克风（可选指定输入设备）→ 增益节点 → `MediaRecorder`（audio/webm;opus 优先）→ 停止后上传转码为素材（`录音_YYYYMMDD_HHMMSS.webm`）→ 自动添加为新音频轨并设为当前素材；无权限 / 无设备时 toast 提示不崩溃 |
| **生成 Generate（7 种）** | 后端 `POST /api/audio/generate` + `dsp.py` 生成器：**静音 Silence、音调 Tone**（正弦 / 方波 / 锯齿 / 三角，频率 + 时长 + 幅度 + 声道）、**Chirp 扫频**（f0→f1，正弦 / 锯齿）、**噪声 Noise**（白 / 粉红 / 布朗）、**DTMF 双音**（0–9 A–D * #，单音 / 间隔 ms）、**节拍节奏 Rhythm**（BPM / 小节数 / 每小节拍数 / 幅度，强拍 1320 Hz + 弱拍 880 Hz 点击）、**拨弦 Pluck**（基频 + 8 次衰减泛音）；弹窗表单随生成类型重建，可命名并可选「生成后立即添加为新音频轨」 |
| **波形编辑器（选择 / 包络 / 绘制）** | 「音频工具」当前素材卡新增 96px 高波形画布：**选择工具**拖动出时间选区（蓝色半透明 + 边线，秒数提示）；**包络工具**在波形上点击 / 拖动增益折点（绿色折线 0–2 倍，最多 64 点，可拖动已有折点，按时间自动排序）；**绘制工具**按住拖动手绘幅度（橙色折线 0–1，最多 400 点，按住连续采样）；「应用包络」/「应用绘制」调用后端 `envelope` / `draw_wave` 生成新素材并保留原素材，「清除」一键清空选区与折点；「选择」菜单另提供音频选区：整段 / 开始→播放头 / 播放头→结束 / 清除 |
| **后端波形 DSP** | `server/dsp.py` 新增 `envelope`（分段线性增益，`np.interp`，首尾点外取端值，保留多声道）与 `draw_wave`（手绘幅度点 → 20 ms 局部峰值包络 → 目标/包络增益曲线 → 汉宁核平滑 → 乘入并限幅，保留多声道）；`/api/audio/process` 新增同名 op；`/api/health` 新增 `generators`（7 项含 `params` 定义）与 `features.generate / waveEdit / audioRecord / audacityTools` |
| **快捷键与帮助** | 新增 `P` 暂停 / 继续、`L` 循环、`End` 跳到末尾、`N` 包络工具、`D` 绘制工具、`M` 多工具、`Ctrl+Shift+R` 麦克风录制；帮助弹窗补充「Audacity 风格菜单与工具条」「生成」「波形包络与手绘」「麦克风录制与电平表」四段；关于弹窗版本 0.6.0 |
| **测试** | 后端 `tools/api_test.py` **105 / 105**、前端 `tools/cdp_test_v3.mjs` **154 / 154** 全部通过（见 §10） |

---
## 1D. v0.7 新特性一览（多语言 / 设置中心 / AI Agent / 效果器扩展）

| 方向 | 实现 |
| --- | --- |
| **多语言界面（3 种）** | 新增 `app/i18n.js`（`window.I18n = { t, setLocale, locale, locales, has, apply, DICT }`）：**简体中文 `zh-CN` / English `en-US` / 日本語 `ja-JP`**；菜单栏 11 个菜单与 153 个菜单项、侧栏标题与 rail 提示、面板标题、走带栏按钮、设置中心 9 个分类全部标签与控件说明、AI Agent 面板、效果器 7 个分组与 34 项操作名、常用状态 / toast 消息均有英文与日文词条（英文约 300 条、日文约 200 条）；`data-i18n` / `data-i18n-title` 标记 + `I18n.apply(root)` 批量替换；切语言即时重建菜单、rail、侧栏、标题、走带与引擎胶囊并写偏好 `lang`（刷新后保留），`<html lang>` 同步；「工具 → 切换界面语言（中 / EN / 日本語）」或设置中心「通用 → 界面语言」；工程标题、歌词、轨道名等用户数据不翻译 |
| **设置中心（9 分类）** | `Ctrl+,`、菜单「文件 / 工具 → 设置中心…」或 rail 底部设置图标打开（`settings-modal` 宽 940 / 高 660，左导航右内容）：**① 通用**（界面语言、默认吸附 1 / 1/2 / 1/4 / 1/8 拍、删除前确认、一键打开 AI Agent、切换语言）；**② 外观**（6 种强调色 blue / green / purple / orange / pink / teal 改 CSS 变量 `--accent*` 仍保持纯色无渐变、界面密度 标准 / 紧凑、侧栏宽度 220–620 / 检查器宽度 240–640 / 编排区高度 60–420 / 轨道行高 30–96 四个滑块、恢复默认尺寸）；**③ 音频**（输出 / 输入设备下拉来自 `enumerateDevices`、重新枚举、录音增益 0–100、总音量 −24…+12 dB 联动母带与工具条、440 Hz 测试音）；**④ 引擎与合成**（默认音色模型、默认导唱声音、刷新；版本 / GPU / 引擎 / FFmpeg / 插件数 / 全部 features 状态表）；**⑤ 编辑器**（横向缩放 28–240 px/拍、纵向缩放 10–30 px、默认吸附、MIDI 发声 / MIDI 量化开关、重置缩放）；**⑥ 插件**（插件目录、已加载列表含参数数量与分类徽标、重新扫描、跳转「插件与效果」）；**⑦ AI Agent**（见下）；**⑧ 存储与路径**（root / work / audio / render / projects / plugins / logs 七条只读路径、导出偏好 `pillowsinger_prefs.json`、重置全部偏好）；**⑨ 关于**（版本、支持语言、功能特性、运行环境） |
| **AI Agent 接入大模型** | 后端新模块 `server/agent.py`：OpenAI 兼容 `POST {baseUrl}/chat/completions` 代理；配置存 `work/agent_config.json`（`enabled / baseUrl / model / temperature / maxTokens / apiKey / systemExtra`）；`GET /api/agent/config` 永不返回明文 Key，只回 `hasKey` 与掩码（`sk-••••••••7890`），保存时回传掩码不会覆盖真实 Key，`clearKey:true` 清除；4 个预设：OpenAI `gpt-4o-mini`、OpenAI `gpt-4.1-mini`、DeepSeek `deepseek-chat`、自定义；`POST /api/agent/test` 发 ping 期望 pong 验证连通性；`POST /api/agent/chat` 把内置动作规范 system + 附加系统提示 + 工程上下文 JSON（标题 / BPM / 移调 / 活动轨 / 每轨前 160 音符 / 当前素材与 ops / 可用唱法 / 生成器 / 操作列表 / 上限）+ 最近 24 条对话发给模型，模型返回 `{"reply", "actions"}`（容错解析 ```json 代码块与前后夹杂文本），后端透传 `usage / model / latencyMs`；上游 401/403/404/429 → 本地 400 并附错误信息，超时 504，连接失败 502；未配 Key 或 Agent 被关闭 → 400 中文提示 |
| **Agent 面板（17 种结构化动作）** | rail 新增 **AI Agent**（sparkle）：配置卡（已配置 / 未配置徽标、Base URL、Model、掩码、打开设置、本地演示）+ 5 条快速指令 chip + 对话记录（用户 / 助手气泡、已应用动作胶囊、错误胶囊、`model · 延迟 · tokens` 元信息）+ 输入框（Enter 发送，Shift+Enter 换行）+ 清空对话；动作：`set_bpm`、`set_transpose`、`set_title`、`set_master_volume`、`add_track`、`remove_track`、`rename_track`、`set_style`、`add_notes`（可带 sustain / grace / run / slide / yi 技巧字段，无匹配轨自动建人声轨）、`replace_notes`、`delete_notes`（按 ids / after / before / 音高区间）、`transpose`、`quantize`、`set_lyrics`、`humanize`、`generate_audio`（7 种生成器，可 `addTrack`）、`audio_op`（对当前音频素材套用 34 项处理之一）；整条回复的全部动作合并为**一次 Ctrl+Z 撤销**；模型只回文本（无 actions）时不改工程；「本地演示」无需 Key 走内置模板（110 BPM + 3 音符人声轨 + 2 小节节奏音频轨）验证面板与撤销 |
| **6 个新音频效果（动态 / 空间）** | `server/dsp.py` 新增：**压缩器** `compressor`（threshold_db −18 / ratio 4 / attack_ms 8 / release_ms 120 / makeup_db 0，RMS 检波 + 快启慢放包络 + 自动补偿 + 软限幅）、**限幅器** `limiter`（ceiling_db −1 / release_ms 60）、**混响** `reverb`（room 0.6 / damp 0.4 / wet 0.25 / predelay_ms 20，合成衰减噪声 IR 的 FFT 卷积）、**合唱效果** `chorus_fx`（rate 0.8 / depth_ms 4 / mix 0.5 / voices 2）、**立体声宽度** `stereo_width`（width 1.5，M/S 处理，单声道自动复制为立体声）、**音高颤动** `vibrato_fx`（rate 5.5 Hz / depth_cents 30 / mix 1.0）；全部保留多声道；`/api/audio/process` 同名 op；效果器菜单扩为 **7 组 34 项**（新增第 7 组「动态 / 空间」），带参数弹窗 |
| **新菜单命令（4 个）** | **编辑 → 自动润色**（当前人声轨音符时值 ±0.025 拍、力度 ±7 随机微调，可撤销）；**轨道 → 生成三度和声轨**（复制当前人声轨为「原名 和声」，音高 −3 半音、低于低音域下限时改 +4，声像 +0.35、音量 −4 dB、力度 −10）；**生成 → 自动伴奏**（新建「自动伴奏（C-Am-F-G）」人声轨：24 个和弦音符铺满 16 拍，`soft` 唱法、音量 −6 dB、表情 85%）；**分析 → 工程统计**（弹窗：工程 BPM / 移调、音符与轨道总数、音域、调性音级出现次数前三位、逐轨明细）；以上均入撤销栈 |
| **菜单规模** | 153 项：文件 12 / 编辑 15 / 选择 11 / 视图 22 / 录音 7 / 轨道 13 / 生成 9 / 效果器 34 / 分析 4 / 工具 24 / 帮助 2；新增「设置中心…」「切换界面语言」「AI Agent 助手…」「自动润色」「生成三度和声轨」「自动伴奏」「工程统计」 |
| **测试** | 后端 `tools/api_test.py` **121 / 121**、前端 `tools/cdp_test_v3.mjs` **182 / 182** 全部通过（见 §10） |

---

## 1E. 与主流剪辑 / 歌唱软件的功能对照（v0.8）

| 能力域 | 主流软件对应 | PillowSinger v0.8 现状 |
| --- | --- | --- |
| 多轨编排、片段、吸附、缩放、拖拽面板 | Audacity / Audition / Logic / Cubase | 16 轨混排（人声 + 音频）、轨道头 M/S、片段声道与增益、吸附网格与吸附开关、时间线 / 卷帘缩放与快捷键、三条可拖拽分隔条、行高调节、Audacity 风格 11 菜单、**现代 / 经典 / 精简三种工作区**、**时间码 4 种格式** |
| 音频剪辑与效果 | Audacity 效果菜单、Audition 效果机架 | 音频工具 **34 项 / 7 组**处理（基础 / 声道 / 时间·音高 / 滤波·音色 / 修复 / 区间编辑 / 动态·空间），波形选区、包络、手绘；轨道与母带 8 个内置效果插件 + 热加载扩展（效果器 / 生成器 / 分析器三类） |
| 插件体系 | Audacity 模块 / VST·LV3 插件管理、Adobe 插件管理 | **插件权限声明 7 项**、**启动自检 + 冲突检测**（重复 ID / 重复名称 / 保留前缀 / 权限 / 入口函数）、`work/plugin_boot.log` 启动自检日志、**插件管理器**（统计 / 明细 / 权限清单 / 冲突 / 试运行 / 重新扫描）、3 类插件（effect / generator / analyzer）+ 3 个示例插件 |
| 性能与电平可视化 | Audacity 竖向 L/R 电平表 | 编排区右侧**竖向 L/R 电平表**（0 / −12 / −24 / −48 刻度、峰值警示变色）+ 工具条录音 / 播放横向电平表 |
| 启动与加载体验 | Adobe 系列启动屏 | **启动屏**：左侧品牌 + 5 步加载状态（界面 / 后端 / 插件自检 / 引擎 / 就绪）+ 进度条 + 可跳过，右侧启动图 `app/icons/splash.jpg`，纯色平面无渐变 |
| 录音、电平表、循环、暂停 | 各 DAW 走带 | 麦克风录制（MediaRecorder → 自动入库成音频轨）、MIDI 播放型录音、循环播放、暂停 / 继续、跳到末尾 |
| 生成与分析 | Audacity Generate / Analyze、Audition 分析 | 7 种信号生成器、BPM / 调性 / 峰值 / RMS / 静音段 / 左右平衡 / 声道数分析、工程统计弹窗、自动伴奏 / 和声 / 润色、插件分析器示例 |
| 歌声合成与演唱表现 | Vocaloid / Synthesizer V / ACE Studio / Audition 变声 | **14 种唱法**、长音 4 种 / 倚音 3 种 / 转音 / 滑音 4 种 / yi 音延展、自动与手动换气、虚拟合唱团（最多 12 声部）、卡农（最多 6 声部）、虚拟位置、人声转 MIDI + 歌词 + 拼音、MOREVits / so-vits-svc / VITS 换声、训练与 `.PLNP` 音色包 |
| 工程、自动保存、导出 | AUP3 / Audition 会话、多格式导出 | `.psproj` 压缩包（含素材）+ 后端自动保存与断电回退、WAV / MP3 / FLAC / OGG / Opus / M4A、1–8 声道与立体声折叠、分轨、专辑 ZIP（封面 + 曲目 + 列表 + 元数据） |
| 设置与偏好 | 首选项中心（外观 / 音频设备 / 插件 / 路径 / 关于） | **设置中心 9 分类**：语言、外观（6 强调色 / 密度 / 4 项尺寸）、音频设备与增益、引擎与合成、编辑器、插件（含自检摘要与插件管理器入口）、AI Agent、存储路径与偏好导入导出、关于 |
| 多语言 | 语言包切换 | 3 种界面语言即时切换并持久化（菜单 / 面板 / 提示 / 设置 / Agent / 启动屏 / 插件管理器） |
| AI 助手 | 商业软件内置生成式助手（云端） | 自带 Key 接入任意 OpenAI 兼容接口，Agent 读取工程上下文，以 **17 种白名单动作**直接编辑工程且整批可撤销；无 Key 时可用本地演示 |
| 尚未覆盖 | — | VST3 / LV2 / AU 宿主与插件扫描、视频轨与音画同步、时间线内自由切割的多个音频片段（当前为素材级编辑 + 每条音频轨一个素材）、ASIO / WASAPI 独占驱动、云协作与账号体系 |

---

## 1F. v0.8 新特性一览（启动屏 / 插件权限与自检 / 工作区 / 时间码 / 吸附 / 竖向电平表）

| 方向 | 实现 |
| --- | --- |
| **Adobe 风格启动屏** | `app/index.html` 的 `#bootSplash.boot-splash`：左侧 `.boot-left` 为品牌行 + 版本版本号 + 状态胶囊 + 进度条 + **5 步加载状态**（`ui` 界面就绪 → `server` 后端连接 → `plugins` 插件自检 → `engine` 引擎加载 → `ready` 准备就绪）+ `#bootMsg` 提示 + 底部「跳过启动动画」`#bootSkip`；右侧 `.boot-right` 显示启动图 `app/icons/splash.jpg`（由用户提供的启动图转存为 900×900 JPG）。已完成后 `body.booted` / `#bootSplash.hide` 隐藏；纯色平面无渐变。`bootSequence()` 按步推进并实时更新每步 `data-step` 的 `active / done / warn / err` 与详情文字（如 `v0.8.0 · 41 ms`、`11 个 · 11 正常 · 3.5 ms`、`MiaoOut · 14000 步 · cuda`）；引擎最长等待 15 秒；`bootFinish(force)` 收尾并暴露 `bootState / BOOT_STEPS / bootStep / bootFinish / bootSequence` |
| **插件权限（7 项）** | `PERMISSIONS`：`dsp.read`（读输入音频）、`dsp.write`（输出音频）、`params`（调整参数）、`fs.read`（经 `ctx.read_file` 只读项目目录内文件，越界抛 `PermissionError`）、`fs.temp`（`work/plugin_tmp/<id>` 临时目录，`ctx.write_temp` / `ctx.tmpdir`）、`net`（`ctx.request` 仅 http/https）、`log`（`ctx.log`）。manifest 新增 `permissions` 字段：缺省按 kind 自动给「必需权限 + `params` + `log`」；含未知权限或缺少必需权限 → 加载失败；运行时 `ctx.require(perm)` / 各能力调用均做声明校验 |
| **三类插件** | `kind`（或 `type`）：`effect` 效果器（`process(audio, sr, params, ctx)`，必需 `dsp.read + dsp.write`）、`generator` 生成器（`generate(params, sr, ctx)`，必需 `dsp.write`）、`analyzer` 分析器（`analyze(audio, sr, params, ctx)` 返回 dict，必需 `dsp.read`）；`apiVersion` 仅支持 `1`；新增示例插件 `plugins/example_sub`（Sub 低音生成器）、`plugins/example_meter`（电平 / 立体声相关性分析器），`example_gain` 适配新 manifest；插件总数 11 个 |
| **启动自检与冲突检测** | `PluginManager.reload()` 生成完整 `diagnostics`：`{checkedAt, durationMs, apiVersion, summary:{total, loaded, ok, warn, error, conflicts}, items[], conflicts[], permissions[], kinds[], dir}`；每个插件含 `kind / kindLabel / apiVersion / permissions / status(ok/warn/error) / issues / warnings / conflicts / loaded`。冲突类型 `duplicate_id`（后者不加载）、`duplicate_name`（仅警告）、`reserved_id`（`_` 或 `builtin.` 前缀）；警告：缺 `manifest.json`（跳过）、缺 `id` / `apiVersion`、参数 id 重复、`min > max` 自动交换、`default` 越界夹取；失败：非法 kind / apiVersion / 权限、缺必需权限、缺 `main.py`、缺入口函数（报错含期望签名）。后端启动时执行自检并写入 `work/plugin_boot.log`（汇总行 + 每插件 `[OK]/[WARN]/[FAIL]/[CONFLICT:类型]`）；`/api/health` 新增 `pluginHealth`，`features` 新增 `pluginPermissions / pluginSelfcheck / pluginKinds / pluginManager / workspaces / splash` |
| **插件管理器** | 菜单「工具 → 插件管理器（自检 / 权限 / 冲突）…」或「插件与效果」面板 / 设置中心「插件」的「插件管理器…」按钮打开 `pm-modal`（宽 880px）：5 项统计（总计 / 已加载 / 正常 / 警告·失败 / 冲突）、自检时间与耗时、每个插件一行（名称、id、类型徽标、版本、API 版本、来源 / 内置、状态、权限 chip、警告与冲突文字、**试运行**按钮）、权限清单 7 项与说明、3 种插件类型签名、冲突列表、「重新扫描并自检」按钮（`POST /api/plugins/selfcheck`）；试运行调用 `POST /api/plugins/test {id}` 并用示例信号展示结果（effect：输出形状与峰值；generator：时长与峰值；analyzer：返回键值）|
| **插件接口扩展** | 新增 `GET /api/plugins/permissions`（7 权限 + 默认权限 + 3 种 kind `{id,label,requires,signature}`）、`POST /api/plugins/selfcheck`、`POST /api/plugins/test {id}`（不存在 404）；`GET /api/plugins` 与 `POST /api/plugins/reload` 返回体新增 `diagnostics`；列表项新增 `kind / kindLabel / apiVersion / permissions / status / warnings / conflicts` |
| **三种工作区** | 走带栏 `#selWorkspace`（现代 `modern` / 经典 `classic` / 精简 `minimal`）与视图菜单 `工作区：现代 / 经典 / 精简`：`modern` 默认；`classic` 编排区 230px、行高 48px；`minimal` 密度紧凑、收起检查器、隐藏 Audacity 工具条、编排区 140px、行高 38px；同步 `body[data-workspace]` 与偏好 `workspace / density` |
| **时间码 4 种格式** | 点击走带栏时间显示 `#lblTime`（或菜单「视图 → 切换时间码格式…」）循环：`clock` 时:分.毫秒（默认）→ `hms` `00h00m02.86s` → `sec` `2.86 s` → `samples` `126000 smp` → 回到 `clock`；`TIME_FORMATS / fmtTimecode(sec) / cycleTimeFormat()`，偏好 `timeFormat` |
| **吸附开关与单位** | 走带栏新增吸附按钮 `#btnSnapTgl`（on/off）与单位下拉 `#selSnapTp`（1 / 1/2 / 1/4 / 1/8 拍）；关闭时吸附值取 `0.001` 拍（等价自由移动），卷帘下拉显示禁用；关闭状态下修改单位会自动重新开启吸附；编辑器 `snapBeat` 与拖动同步读取 `state.snapOn`；偏好 `snapOn` |
| **竖向 L/R 电平表** | 编排区右侧 `#vMeter.v-meter`：两列竖向柱（`#vmL / #vmR`）与刻度 `0 / −12 / −24 / −48`，由 `updateVMeter(l, r)` 把主输出左右电平（`updateMeters` → `AudioEngine.getLevels`）映射为高度百分比，> −1 dB 红、> −6 dB 琥珀、其余绿色 |
| **菜单与多语言** | 视图菜单新增 4 项（3 个工作区 + 切换时间码格式）、工具菜单新增「插件管理器（自检 / 权限 / 冲突）…」；菜单总数 **158**（视图 26 / 工具 25）；`app/i18n.js` 为启动屏、工作区、时间码、吸附、插件管理器等新增英文约 70 条、日文约 50 条 |
| **版本与关于** | `server/config.py VERSION = "0.8.0"`；关于弹窗 / 设置中心关于更新为 0.8.0 与 v0.8 新特性文案；健康检查版本 0.8.0 |
| **测试** | 后端 `tools/api_test.py` **131 / 131**、前端 `tools/cdp_test_v3.mjs` **193 / 193** 全部通过（见 §10） |

## 1G. v0.9 新特性一览（FFmpeg 音频工坊 / 硬件兼容性 / 推理设备 / 推理优化）

> 主题：「操控 FFmpeg 改音频能干的事情都加进去，界面里都加上；提高各种显卡和 CPU 的兼容性并尽量优化；不能推理的设备写清楚什么原因」。

| 模块 | 内容 |
| --- | --- |
| **FFmpeg 音频工坊（单一事实来源 `server/ffmpeg_ops.py`）** | `GET /api/ffmpeg/ops` 一键下发目录；`run_filters()` 把音频写成临时 WAV → 套 FFmpeg 滤镜链 → 读回并生成新素材（原素材保留）。**30 个滤镜、3 个分类**：① **FFmpeg 响度 / 动态（10）**：`loudnorm`（EBU R128 两遍：先测量再应用，I=-16 LUFS / TP=-1.5 dBTP / LRA=11）、`dynaudnorm`、`speechnorm`、`agate`、`acompressor`、`alimiter`、`asoftclip`、`aexciter`、`deesser`、`dialoguenhance`（原为 3 声道输出，链尾自动 `aformat=channel_layouts=stereo` 收回立体声）；② **FFmpeg 音色 / 空间（13）**：`ff_eq`（18 段 `superequalizer`，65 Hz–20 kHz，弹窗 18 条滑块 + 平直 / 流行 / 摇滚 / 人声 / 低音 / 高音 6 个预设）、`aecho`、`chorus_ff`（命名选项 `delays / decays / speeds / depths`）、`flanger`、`aphaser`、`vibrato_ff`、`apulsator`、`stereowiden`、`extrastereo`、`haas`、`crossfeed`、`crystalizer`、`ff_pan`（需立体声 / 多声道）；③ **FFmpeg 时间 / 修复（7）**：`ff_tempo`（atempo 变速不变调）、`rubberband`（高质量变速变调）、`ff_pitch`（asetrate + aresample + atempo 变调不变速）、`ff_silenceremove`、`adeclip`、`afftdn`（频谱降噪）、`anlmdn`（**已停用**，见下） |
| **停用滤镜：写明原因** | 内置 FFmpeg 9.0.2 Windows 构建的 `anlmdn` 存在**随机内存崩溃缺陷**（实测多数素材直接以 0xC0000005 / 0xC0000374 退出；与参数、采样率、声道、线程数均无关，属上游问题）。目录中保留该项（`disabled: true` + `reason`）；前端按钮加删除线样式并标注「（停用）」，FFmpeg 工坊标题下方用琥珀色文字写明停用原因并推荐 `afftdn` / `agate`；点击只弹 toast「已停用…」不弹参数窗；API 调用返回 **400** 并说明原因与替代方案 |
| **FFmpeg 深度分析 / 频谱图（6 项）** | `loudness`（ebur128：Integrated LUFS / True Peak dBFS / LRA / Threshold）、`volumedetect`（平均 / 最大电平，`n_samples` 取最大值）、`astats`（DC 偏移、RMS / RMS peak / RMS trough、Peak level、Flat factor、Peak count、Abs Peak count、Noise floor、Entropy、Bit depth、样本数；FFmpeg 9 不再输出 Crest factor 时由 peak − rms 补算 `crest_factor_db`）、`silencedetect`（阈值 / 最短时长 / 静音段列表）、`spectrum`（`showspectrumpic` PNG，默认 1200×420，可选 log / lin 频率轴与宽高）、`waves`（`showwavespic` PNG，默认 1200×240）。结果逐项成卡；频谱 / 波形图以 PNG dataURL 直接预览并可**下载 PNG**（toast 提示已下载） |
| **FFmpeg 转码导出（14 种格式）** | `wav16`（pcm_s16le）/ `wav24`（pcm_s24le）/ `wav32f`（pcm_f32le）/ `aiff` / `caf` / `flac` / `mp3`（libmp3lame）/ `ogg`（libvorbis）/ `opus`（libopus）/ `m4a`（AAC）/ `alac` / `wma`（wmav2）/ `ac3` / `eac3`；4 档质量（low / standard / high / best；无损格式映射为压缩级别）、采样率自动 + 7 档（8000 / 16000 / 22050 / 32000 / 44100 / 48000 / 96000）、声道自动 / 单声道 / 立体声、可选 **EBU R128 响度标准化**（两遍 loudnorm）。产物写到 `work/exports/ff_<时间>_<hex>.<ext>`，用 `GET /api/audio/ffmpeg-export/<文件名>` 下载（文件名正则白名单，非法 / 目录穿越 400，不存在 404）。**Opus 仅支持 48 kHz 系**，自动采样率固定 48000；开启 loudnorm 且未指定采样率时先探测源采样率并显式保持（避免 loudnorm 内部重采样改变采样率）；导出卡展示格式、体积、采样率、声道、响度数值与下载按钮 |
| **界面化（全部进界面）** | 音频工具侧栏在 7 组内建处理之后追加 **FFmpeg 音频工坊**：3 个滤镜分组（10 / 13 / 7 = 30 按钮，点开参数弹窗；字段由 `/api/ffmpeg/ops` 动态生成：select / number / 18 段 bands）、6 项分析 + 「全部运行」、转码导出入口与 14 格式列表；结果生成新素材并保留原素材；分析结果卡 `[data-ff-analyzed]`、导出卡 `[data-ff-exported]` 带下载链接。效果器菜单追加 3 个分组 30 项（合计 **10 组 64 项**），分析菜单追加 6 项（合计 **10 项**）—— **全部由目录动态同步**，后端新增滤镜前端自动出现 |
| **硬件兼容性探测（`server/hardware.py`）** | `GET /api/hardware`、`POST /api/hardware/refresh` 按优先级 cuda → rocm → xpu → mps → npu → directml → cpu 探测，每项含 `{id, kind, kindLabel, name, available, usable, selected, reason, note, vramGb, compute}`。本机实测：`cuda:0` NVIDIA GeForce RTX 5060 Ti（15.9 GB / sm_120 / CUDA 12.8 / cuDNN 90701）可用并选中；`cpu` Intel Core Ultra 5 225F（AVX2 · 10 线程）可用；**xpu / mps / npu / directml 均 `usable=false` 并写明中文原因**——XPU：当前 PyTorch 2.7.1+cu128 未启用 Intel XPU 后端；MPS：仅支持 macOS + Apple Silicon（M 系列），当前 Windows AMD64；NPU：检测到 `Intel(R) AI Boost`（另检测到 `Intel(R) GNA Scoring Accelerator module`），但 PyTorch 无 NPU 后端（未装 torch_npu / OpenVINO 等）且换声算子没有 NPU 实现；DirectML：未装 torch-directml 且换声管线算子兼容性不足；即使运行时自检通过（XPU / MPS / 昇腾 NPU）也因「换声管线未适配」写明原因。`torchDevice` 仅 cuda / rocm → `"cuda"`，其余 → `"cpu"` |
| **推理设备选择与回退** | 偏好写入 `work/engine_config.json`。`POST /api/engine/device {device, warm?}`：`auto` / `cuda:0` / `cpu` …；切换到不可用设备返回 **400** 且错误信息与该设备 `reason` 一致；GPU 初始化失败或显存不足自动回退 CPU（`fallback / fallbackReason`）；手动写入不可用偏好则自动回退并给出 `preferenceIgnored`。切换后卸载旧模型，界面切换用 `warm:true` 立即在新设备重新加载（实测 CPU 1.6 s / GPU 1.8 s）；健康胶囊按 `deviceId` 显示「引擎就绪 · GPU（RTX 5060 Ti · cuda:0）」或「引擎就绪 · CPU（CPU 推理）」，回退时追加「 · 已回退 CPU」 |
| **推理优化** | CUDA：`torch.backends.cudnn.benchmark = True`、TF32 矩阵 / 卷积；CPU：`torch.set_num_threads` 合理线程数；推理全程 `torch.inference_mode()`；OOM 给出中文提示并回退 CPU；`/api/health` 的 `hardware` 摘要含 `optimizations`、`fallbackChain`、`unusable` 以及 PyTorch / CUDA / cuDNN / CPU 信息与 `torchDevice` |
| **设置中心 · 引擎与合成** | 新增「推理设备（换声引擎 / 硬件兼容性）」下拉（自动 + 可用设备 + 不可用设备 disabled 项，选项文字「不能推理：原因（截断 90 字）」）、摘要行、fallback / preferenceIgnored 警告、6 张设备诊断卡（`.hw-dev`：可用 / 当前使用 / 不可用徽标；不可用卡以琥珀色写「不能推理原因：…」）、已应用优化徽标（cuDNN benchmark / TF32 矩阵/卷积）、运行环境表（PyTorch / CUDA / cuDNN、CPU 型号与线程数、可用设备、不能推理的设备）、「重新探测硬件」与「应用」按钮；关于弹窗、启动屏与健康检查更新到 0.9.0 |
| **版本与关于** | `server/config.py VERSION = "0.9.0"`；`/api/health` 新增 `hardware` 摘要与 features：`ffmpegSuite / ffmpegFilters: 30 / ffmpegAnalysis: 6 / ffmpegFormats: 14 / hardwareProbe / devicePicker / deviceFallback / torchOptimizations`；前端资源全部 `?v=0.9.0`，启动屏版本 `v0.9.0` |
| **测试** | 后端 `tools/api_test.py` **164 / 164**（v0.9 第 14 节 33 项）、前端 `tools/cdp_test_v3.mjs` **211 / 211**（v0.9 最后一组 20 项）全部通过（见 §10） |
| **已知限制** | ① `anlmdn` 因上游缺陷停用，宽带嘶嘶声请用 `afftdn` / `agate`；② xpu / mps / npu / directml 目前只完成探测与原因说明，换声管线（MOREVits / so-vits-svc 的 rmvpe + NSF-HiFiGAN）只有 CUDA / CPU 路径；③ Opus 导出固定 48 kHz 系（格式限制）；④ 频谱图 / 波形图为静态 PNG，不随播放头联动 |

---

## 1H. v0.10 新特性一览（AI 合成人声 → 音频素材 / 素材插件效果器链）

> 主题：「效果器之类的居然不能直接作用于 AI 合成人声吗？建议支持，不行就在转出后按照计划加」——两条路都做了：合成时直接应用轨道效果链 + 转出为音频素材后在音频工具里随时套效果器。

| 模块 | 内容 |
| --- | --- |
| **AI 合成人声 → 音频素材（`POST /api/audio/synth-vocal`）** | 请求体 `{track, bpm?, transpose?, applyFx?（默认 true，仅 `false` 关闭）, name?}`；后端把该人声轨交给与多轨合成相同的 `render._render_vocal()`（导唱 → 换声 → 合唱团 / 卡农 → 轨道效果链 → 声场 / 音量声像），收集合唱 / 卡农专属声部后通过 `_save_asset()` 写为 44.1 kHz / PCM_16 WAV 素材（保留 1–8 声道、峰值包络、时长），返回 `job_id / notes / applyFx / effects` 并进入任务队列（`GET /api/jobs/{id}` 轮询）。完成后素材记录带 `ops`（`导唱` 或 `换声`，若应用效果链追加 `效果链：压缩器 Compressor → 混响 Reverb`）与 `source`：`{kind:"ai-vocal", mode:"guide"|"svc", modelId, applyFx, effects[], layers:{parts, chorus, canon, style, tech}, jobId}`。错误：缺少 track / 非人声轨 / 空音符 400（中文提示原因）。 |
| **合成时直接应用轨道效果链** | 勾选「合成时直接应用轨道效果链」时，`_render_vocal(..., apply_fx=True)` 在换声 / 合唱之后、声场之前对整条人声（以及合唱 / 卡农的每个专属声部）执行 `PLUGINS.process_chain(audio, SR, t["effects"], …)`，与轨道效果链同一套内置 8 个效果器 + 扩展效果器，旁通（`enabled:false`）自动跳过；不勾选则输出纯干声（`source.effects=[]`、`applyFx=false`）。 |
| **前端入口（人声轨检查器）** | 选中人声轨 → 右侧「轨道」面板人声选项（`#trackVocalOpts`，唱法 / 合唱团 / 卡农参数之后）出现「**AI 合成人声 → 音频素材…**」按钮；弹窗 `AI 合成人声 → 音频素材`：素材名称（默认「音轨名 · AI人声」）、勾选框「合成时直接应用轨道效果链（效果器名列表）」（当前有启用的效果器时默认勾选，无则禁用）、流程说明；点「开始合成」后台执行并轮询，状态栏逐阶段显示（导唱 / 换声 / 效果链 / 整理人声 / 写入音频素材），完成后自动切到「音频工具」并设为当前素材，toast 提示「AI 合成人声完成…可直接套效果器」，状态栏提示「已应用轨道效果链：…」或「干声（未套效果器）」。 |
| **素材插件效果器链（`POST /api/audio/effect-chain`）** | 请求体 `{audioId, chain:[{plugin, enabled?, params?}], name?}`；对任意素材（含 AI 合成人声素材）读取 WAV → 过滤启用且存在的 effect 插件（跳过旁通 / 未知 / 非 effect，最多 24 项）→ `PLUGINS.process_chain()` → 写新素材（原素材保留）。返回新素材记录：`ops` = `effects` = 启用的效果器显示名（按链顺序）、`srcId`（源素材 id）、`chainLen`（链长度）；输出强制 2 声道（单声道自动复制），显存 / 声道保护：多于 2 声道返回 400「当前素材是 N 声道…请先拆分为单声道或转立体声」；空链 / 全旁通 / 仅非效果器插件 400「没有可用的效果器插件…」；素材不存在 404、非法素材 ID 400。 |
| **音频工具 · 插件效果器链分组** | 音频工具面板（`htmlAudio`，有当前素材时）在 7 组内建处理之后新增「插件效果器链（9 个效果器 · 直接作用于当前素材）」分组（`.op-group.audio-fx-group`）：`#selAddAudioFx` 下拉框（仅列出 9 个 effect 插件：8 内置 + `example_gain`，轨道 / 母带效果下拉同样只列 effect 插件）、「添加」/「清空」按钮、`#audioFxChain` 效果链列表（与轨道效果链相同的 `.fx-item` 行：旁通切换 ●○ / 上移 ↑ / 下移 ↓ / 移除 ✕ / 每个参数滑块实时调参并更新数值标签，不污染工程 dirty 状态）、「应用效果链到当前素材」按钮；应用后生成 `_效果链` 新素材并保留效果链便于连续处理；空素材提示同步说明可在人声轨把 AI 合成人声存为素材。 |
| **健康检查与版本** | `server/config.py VERSION = "0.10.0"`；`/api/health` features 新增 `vocalSynthAsset: true` 与 `audioEffectChain: true`；前端资源全部 `?v=0.10.0`，启动屏 / 桌面启动页版本 `v0.10.0`，关于弹窗与帮助文案同步 v0.10 说明。 |
| **测试** | 后端 `tools/api_test.py` **178 / 178**（新增第 15 节「v0.10 AI 合成人声 → 音频素材 / 素材插件效果器链」11 项）；前端 `tools/cdp_test_v3.mjs` 通过数见 §10。 |

---

## 1I. v0.11 新特性一览（音频剪辑更顺手 / 多声道效果链）

> 主题：「细节打磨一下，声音的剪辑也要支持，反正要顺手，别我用的时候又说不支持」——把「会说不支持」的地方全部补齐：多声道素材 / 多声道音频轨直接走效果链、音频轨按片段裁剪与定位渲染、波形选区快捷剪辑与剪贴板、时间线拖拽与拆分，并保持全链路撤销。

| 模块 | 内容 |
| --- | --- |
| **多声道素材效果链（1–8 声道）** | `POST /api/audio/effect-chain` 不再拒绝 >2 声道素材：新增 `plugins_api.apply_chain_any(audio, sr, chain, ctx, max_ch=8)`——1 声道复制为立体声处理后取双声道均值、2 声道直接 `process_chain`、3–8 声道按声道对依次处理（奇数末尾单声道单独处理），输出长度与输入一致并**保留原声道数**；渲染音频轨 >2 声道同样套完整效果链（`_render_audio_track`：音量增益，声像 / 虚拟位置作用于前两声道的立体声像，其余声道整体增益，混音保持多声道）。`/api/health` features 新增 `multichannelFx: true`。 |
| **音频轨片段数据模型（`audio.start / trimStart / trimEnd`）** | 音频轨的 `audio` 字段在 `{id, name, channels, duration}` 之外新增：`start`（时间线起始拍 0–4096，渲染时在前面插入对应拍数的静音定位）、`trimStart` / `trimEnd`（素材内的裁剪秒数，`trimEnd` 缺省或 `null` 为整段末尾）。`render._sanitize_track` 规整全部字段（负值夹 0、超出时长夹到时长、倒置区间自动补足 ≥0.02 s、缺少 `duration` 时用素材文件实际时长兜底）；`_render_audio_track` 先按裁剪区间切出片段（不足 8 采样报「音频轨片段为空：请检查裁剪起点 / 裁剪终点是否超出素材时长」），再做变调 → 效果链 → 按 `start` 拍插入前导静音；渲染结果 `tracks[].info` 新增 `source / channels / start / trimStart / trimEnd / offsetSamples`。前端 `buildProject` / `normalizeTrack` / `loadDoc` 完整保留与往返这些字段，`totalBeats` / `trackEndBeat` 按片段实际结束拍计算。 |
| **波形编辑器 · 选区快捷剪辑栏** | 「音频工具」当前素材卡的波形画布下方新增 7 个按钮（`[data-wave-clip]`）：**裁剪到选区**（trim）、**删除选区**（delete）、**静音选区**（silence）、**复制选区**（生成 `_选区` 素材放入剪贴板，当前素材不变）、**剪切**（复制到剪贴板并删除选区，生成 `_剪切`）、**粘贴**（把剪贴板素材按覆盖模式粘贴到选区起点——无选区时到播放头，生成 `_粘贴`）、**在播放头拆分**（素材拆成 `_A / _B` 两段并都存入最近素材，当前切到 A）。下方 `#auClipInfo` 实时显示剪贴板素材名与时长；选区不足 0.02 s / 剪贴板为空 / 播放头不在素材内部都有中文提示。 |
| **波形编辑器 · 播放头与选区预填** | 波形画布绘制橙色播放头标记线与素材总时长；**Shift+点击波形**直接把播放头定位到点击时间（不改变选区），状态栏显示秒数与拍数，`#auWaveInfo` 追加「播放头 X s」。带 `start / end` 参数的区间操作弹窗（删除区间 / 静音区间 / 区间增益 / 裁剪…）打开时自动用当前波形选区填入起点 / 终点（`at` 类参数用选区起点或播放头），提示语标注「已按波形选区填入起点 / 终点」。 |
| **编排区时间线 · 音频片段拖拽 / 裁剪 / 拆分** | 音频轨片段按 `start` 与 `trimStart / trimEnd` 绘制（波形峰值按裁剪区间映射、标签显示片段时长 / `✂ts–te s` / 起点拍数、选中轨高亮左右裁剪缘）：拖动片段中部 = 移动起点（按吸附网格），拖左缘 = 同步改变 `start` 与 `trimStart`（左缘保持不动），拖右缘 = 改变 `trimEnd`（≥ trimStart+0.02 s）；松手后统一提交撤销，拖动中不刷撤销栈；鼠标悬停显示 `grab` / `col-resize`。菜单「编辑 / 轨道 → 在播放头拆分当前音频轨」把片段拆成原轨前段 + 同名 `… · B` 新轨（继承音量 / 声像 / 效果链等，起点为播放头、裁剪从切点开始）；菜单「轨道 → 音频轨：恢复整段素材（重置起点 / 裁剪）」一键还原；「替换当前轨素材」时自动重置片段为整段。全部操作可 `Ctrl+Z` 撤销。 |
| **健康检查与版本** | `server/config.py VERSION = "0.11.0"`；`/api/health` features 新增 `audioClipEdit: true` 与 `multichannelFx: true`；前端资源全部 `?v=0.11.0`，启动屏 / 桌面启动页 `v0.11.0`，关于弹窗与帮助文案同步 v0.11 说明。 |
| **测试** | 后端 `tools/api_test.py` **188 / 188**（新增第 16 节「v0.11 音频剪辑 / 多声道效果链 / 音频轨片段渲染」8 项，并更新多声道 4 声道 effect-chain 原 400 断言为成功保留 4 声道）；前端 `tools/cdp_test_v3.mjs` 新增两组「v0.11 音频剪辑」「v0.11 时间线音频片段」（详见 §10）。 |

## 1K. v0.13 新特性一览（日志审计 / 工作检查 / 快捷键自定义）

> 主题：「日志审计工作检查都有吧，软件要详细可用，快捷键自定义之类也要」。

| 模块 | 内容 |
| --- | --- |
| **操作审计日志** | 后端新增 `server/audit.py`：JSONL 落盘 `logs/audit.jsonl`（最多 3000 条，重启自动恢复最近记录），记录 `{id, ts, category, action, detail, status, ms, path, method, quiet}`；HTTP 中间件自动记录所有 `/api/*` 调用（5xx 归 error、4xx 归 warn，高频轮询 `/api/jobs` / `/api/health` 标 `quiet` 默认折叠）；`POST /api/audit/event` 接收前端界面操作（菜单动作统一打点，只记动作名 / 短说明，不采工程内容与密钥）。 |
| **审计面板** | 设置中心新增「日志审计」标签：`/api/audit` 查询（搜索动作 / 路径 / 详情、类别 / 状态 / 含轮询筛选、分页）、统计卡（总记录 / 可见 / 异常 / 类别 / 文件）、逐条时间 / 类别 / 动作 / 详情 / 耗时、导出 JSONL、确认后清空。 |
| **工作检查（自检）** | `GET /api/diagnostics` 聚合 10 项检查（服务版本、合成引擎、推理设备、FFmpeg 与编码器数、音色模型、插件加载、6 个目录读写、磁盘自动保存、审计模块、前端资源），每项 `ok / warn / error` + 说明 + 修复建议，分 4 组展示，汇总通过 / 提示 / 异常，可重复执行与导出纯文本报告；检查全程只读，不修改工程。 |
| **快捷键自定义** | 前端统一动作表 `SHORTCUT_DEFS`（28 动作 / 6 分组：文件 / 编辑 / 视图 / 播放 / 工具 / 音符），`comboFromEvent()` 规范化 `Ctrl / Alt / Shift` + 主键（方向键显示为 ↑↓←→，符号键自动去重 Shift）；全局 keydown 改为按绑定表分派（`dispatchShortcut`），无工程时只放行 `any` 动作；设置中心「快捷键」标签点击按键帽进入录制态（Esc 删除绑定）、每动作最多 3 绑定、冲突检测拒绝、单项 / 全部恢复默认、导出 / 导入 JSON（`pillowsinger.keybinds.v1`）；帮助页快捷键表读取当前绑定实时更新。 |
| **版本与测试** | 全项目 `0.13.0`；`/api/health` features 增 `auditLog / workCheck / keybindings`；`tools/api_test.py` 新增审计统计 / 查询 / 上报 / 检索 / 导出与自检聚合 / 重复执行断言；`tools/cdp_test_v3.mjs` 新增 v0.13 组（面板渲染、改键录制、冲突、持久化、Esc 删除、真实按键触发、守卫、帮助页同步、审计筛选与清空、自检 10 项）。 |

---

## 1L. v0.13.0 增补：本地 TTS 引擎（IndexTTS-2.5）

> 主题：「建议使用 IndexTTS2.5 本地 TTS 部署，会好一些，而不是 EdgeTTS」。

| 模块 | 内容 |
| --- | --- |
| **本地优先的导唱调度** | `server/tts.py` 统一接管 `fetch_tts()`：按音色 ID 区分本地 / 在线引擎，默认优先 IndexTTS-2.5，本地未安装或服务异常时自动回退 EdgeTTS（可在设置里关闭回退）。缓存键包含引擎 / 音色 / 文本 / 语速 / 情感 / 参考音频，避免重复合成；导唱结果 `info` 新增 `tts_engine / tts_fallback / tts_fallback_reason`，便于排查。 |
| **独立桥接服务** | `tools/indextts_bridge.py` 运行在 IndexTTS 自己的 uv 环境（不污染 PillowSinger 主环境），提供 `/health`、`/synth`：支持参考音频音色克隆、`lang`（ZH/EN/JA/ES/AR）、`duration_factor` 0.5–2.0、`use_emo_text` + `emo_alpha` 情感描述、BF16 半精度；模型按需加载，主线程不会阻塞。主程序通过 HTTP 调用，避免 torch / numpy / transformers 版本冲突。 |
| **一键部署脚本** | `tools/setup_indextts.py`：git 克隆官方仓库到 `E:/index-tts`、`uv sync --extra webui`（Windows 跳过 deepspeed / flash-attn 这类易失败的 extra）、ModelScope 下载 `IndexTeam/IndexTTS-2.5` 权重到 `checkpoints/`，写入 `work/indextts_config.json`。需要 NVIDIA GPU（约 6 GB 显存）、Python 3.10/3.11 与 uv；权重约 5.5 GB。脚本还会下载官方参考音频并预热一次模型（w2v-bert / semantic codec / CAMPPlus / BigVGAN 辅助模型会在安装阶段落盘，避免首次合成卡住）；uv 缓存目录固定在 `work/uv_cache`，规避 Windows 默认大文件缓存改名权限问题。 |
| **设置与自检** | 设置中心「引擎与合成」新增本地 TTS 面板：引擎选择、内置本地音色 / 自定义参考 wav、合成语言、回退开关、BF16、启动服务 / 检测状态 / 试听一句 / 安装说明；`GET/POST /api/tts`、`POST /api/tts/start`、`POST /api/tts/test`、`GET /api/tts/test.wav`；`/api/diagnostics` 新增第 11 项 `tts`，`/api/health` features 增 `localTTS`。音色表随安装状态动态变化，新轨默认选本地音色。 |
| **安全边界** | 桥接服务只绑定 `127.0.0.1`；参考音频路径在桥接端校验存在性；文本限 400 字、情感描述限 160 字；本地失败才回退，且回退原因会显示在试听提示与导唱信息里。 |

---

---

## 1J. v0.12 新特性一览（欢迎页 / 未选择页面 + 最近工程 + 图标按钮统一打磨）

> 主题：「每个图标按钮都打磨一下，还有加入未选择页面——默认不打开工程，除非选择或新建，就像 PS / PR / IDEA 刚打开那样」。

| 模块 | 内容 |
| --- | --- |
| **欢迎页（未选择页面）** | `app/index.html` 新增 `#welcome`（`.wl-head` 品牌头 / `.wl-cols` 左右两栏 / `.wl-foot` 服务状态条）：左侧两张 `.wl-action` 主操作卡「**新建工程** Ctrl+N」「**打开工程…** Ctrl+O」+「示例模板」三张卡（示例歌曲《晚风与星》/ 合唱团 / 卡农，各带按真实音符渲染的 `miniRollSvg()` 迷你卷帘缩略图）+ 拖放提示；右侧「最近工程」列表 + 「清空列表」。`body.welcome-mode` 隐藏走带 / Audacity 工具条 / 工作区 / 状态栏，欢迎页覆盖工作区（顶栏菜单仍可用）。启动时 `initDoc()` 只调用 `enterWelcome()`：`state.hasProject = false`、清空 tracks / selection / undo、标题栏显示「未打开工程」、播放头与渲染状态复位，默认不读取任何工程。 |
| **进入 / 离开工作区** | `loadDoc()` 置 `hasProject = true`、移除 `welcome-mode` 并隐藏 `#welcome`；`closeProject()` 先保存本机存储再 `enterWelcome()` 并 toast「已关闭工程，返回欢迎页」；文件菜单新增「关闭工程（返回欢迎页）」（文件菜单 12 → **13 项**，全菜单共 **198 项**）。全局 `keydown` 在无工程时只响应 `Ctrl+N`（新建弹窗）、`Ctrl+O`（打开工程）、`Ctrl+,`（设置中心）；`runAction` 的 `NO_PROJECT_ACTS` 只放行新建 / 打开 / 设置 / 帮助 / 关于 / 语言切换 / 插件管理 / 音频设置 / 获取效果，其余动作 toast「请先新建或打开工程」；`saveNow / saveSoon / scheduleDiskSave / diskAutosaveNow / flushAutosaveBeacon / markDirty / renderProject / startPlayback` 在无工程时直接返回。 |
| **新建工程弹窗** | `newProject()` 改为打开 `newProjectDialog()`：工程名称（默认「未命名工程」、聚焦全选、`maxlength=80`）、初始内容（空白工程 1 条空人声轨 / 示例旋律《晚风与星》）、BPM（默认 84，40–220）；确认调用 `createNewProject({title, template, bpm})`：`buildEmptyDoc()` 或 `buildDemoDoc()` → 新 `projectId` → `sanitizeDoc` → `loadDoc` → toast「已新建工程：…」。弹窗确认钮带 `data-modal-ok`、取消钮 `data-modal-cancel`，回车提交。 |
| **示例模板** | `buildWelcomeDoc(kind)` 在示例旋律上套用预设：`chorus` → 合唱 `{enabled:true,count:8,seed:20260101,detune:10,delay:16,jitter:10,gainVar:4,spread:0.8}`（1 轨 52 音符，自动生成 7 个扰动声部，标题 / 轨名「合唱团 · 晚风与星」）；`canon` → 卡农 `{enabled:true,parts:3,delay:2,interval:0,atten:3,spread:0.4}`（轨名「卡农 · 晚风与星」，标题「卡农轮唱 · 晚风与星」）。`openWelcomeTemplate(kind)` 用新 `projectId` 载入并 toast「已打开示例工程：…」。 |
| **最近工程** | 本机 `localStorage` 键 `pillowsinger.recent.v1`（最多 8 条）：`noteRecent()` 在 `loadDoc` 与磁盘自动保存成功时记录 `{projectId, title, bpm, trackCount, noteCount, updated, doc}`（3.5 s 节流、按 projectId 去重置顶，`doc` 为完整 `serializeDoc()` 快照，可离线直接重开）；`fmtRelative()` 输出「刚刚 / N 分钟前 / N 小时前 / 昨天 / N 天前 / 日期时间」。点最近卡片 → `openRecent(pid)`：优先用本机快照，若磁盘 `autosave.psproj` 属于同一工程且比本机记录新 > 3 s 则改用磁盘版并标记 `diskInfo.recovered`；悬停才显示单条「从列表移除」`[data-welcome-del]`，「清空列表」`[data-welcome-act="clear-recent"]`。 |
| **磁盘自动保存恢复条目** | 欢迎页调用 `refreshWelcomeDisk()` 读取 `GET /api/project/autosave`：若自动保存工程不在最近列表里（例如断电后本机存储丢失），作为独立 `.wl-recent-item.disk` 卡片显示（徽标「磁盘自动保存 · 可恢复」）；若与某条最近记录同一工程且磁盘更新，则在该条上显示「磁盘自动保存 · 比本机记录更新」。点磁盘卡片 → `openWelcomeDisk()` 载入，`diskInfo.recovered = 'disk' | 'backup'`，toast 与状态栏提示「已从磁盘自动保存恢复工程：…」。 |
| **快捷方式 & 拖放** | 欢迎页与工作区均可拖入：`.psproj` / `.json` 立即打开；未打开工程时拖入音频 / MIDI（`handleDropPaths`、`handleDroppedFiles`、`handleFiles('midi')` 均先 `createNewProject({title:'未命名工程', template:'blank'})`）自动新建工程并上传 / 导入为轨道。 |
| **81 个重绘 SVG 图标** | `app/index.html` 内联图标库替换为 **81 个** `<symbol id="i-…" viewBox="0 0 24 24">`：统一 24×24 网格、`stroke-width="1.75"`、圆头圆角描边、`currentColor`；走带（播放 / 暂停 / 停止 / 录音 / 跳头 / 跳尾）为实心几何，其余为线性轮廓；新增 `i-file-plus / i-folder-open / i-home / i-clock / i-arrow-right / i-search / i-chevron-down / i-chevron-right / i-chevron-up / i-menu / i-external / i-flag / i-mixer / i-headphones / i-reverb / i-scissors / i-close / i-minus / i-check / i-edit / i-eraser / i-restore` 等。`Icons.ic(name)` 仍按名引用 `<use href="#i-name">`。 |
| **图标按钮统一打磨（CSS）** | `app/app.css` 末尾新增约 300 行规范样式：`button` 统一过渡（background-color / color / border-color / opacity / box-shadow 0.12 s）、`:focus-visible` 2 px 强调色外环、`svg.ic` 渲染 `shape-rendering: geometricPrecision`；分组图标尺寸与热区——走带 `.tbtn .ic` 17 px（播放 18 / 录音 15 / 吸附 28 px 热区）、Audacity 工具 `.aud-btn .ic` 16 px（电平表小按钮 26 px、激活态内描边 `inset 0 0 0 1px` 强调色）、编排头部 `.arr-head .btn.icon.sm` 26 px / 图标 15 px、侧栏 `.rail-btn .ic` 18 px（激活时 `::before` 左侧 3 px 强调竖条）、钢琴卷帘工具段 `.segbtn` 28×25 px（激活内描边）、带文字按钮 `.btn .ic` 15 px、`.btn.sm .ic` 13.5 px（主操作卡 / 新建人声轨按钮实测 13 px）、效果器小按钮 22 px、轨道头 M/S 按钮 19 px、侧栏关闭 26 px；`button:disabled` 统一 `opacity .38`；`.menu-pop { z-index: 150 }` 浮于欢迎页之上。 |
| **图标按钮可访问性与同步** | `decorateIconButtons(root)` 给所有 `<button>` 补 `type="button"`、给 `svg.ic` 补 `aria-hidden="true"`、为纯图标按钮从 `title` / `data-i18n-title` / 文本取 `aria-label` 并标记 `data-aria-auto="title"`；`watchIconButtons()` 用 `MutationObserver(body, childList+subtree)` + `requestAnimationFrame` 自动装饰动态插入的按钮；`I18n.apply()` 同步更新 `aria-label` 随语言切换（实测欢迎页「设置中心 (Ctrl+,)」→ EN「Settings Center (Ctrl+,)」→ JA「設定センター (Ctrl+,)」）。 |
| **多语言** | `app/i18n.js` 新增 `EN_V12` / `JA_V12`（约 50 条）：欢迎页副标题 / 两张主操作卡 / 三模板名与描述 / 最近工程 / 磁盘自动保存 / 新建弹窗 / 关闭工程 / 未打开工程 / 相对时间等，并以 `Object.assign(EN, EN_V12)` / `Object.assign(JA, JA_V12)` 合并；`applyLocaleUI` 重新 `renderWelcome()` 与 `decorateIconButtons()`，底部状态胶囊 `renderWelcomeStatus()` 随健康检查更新。 |
| **健康检查与版本** | `server/config.py VERSION = "0.12.0"`；`/api/health` features 新增 `welcomeScreen: true`、`recentProjects: true`、`iconPolish: true`；前端资源全部 `?v=0.12.0`，启动屏 / 桌面启动页 / `Cargo.toml` / `tauri.conf.json` / 关于弹窗 / 启动日志 `v0.12.0`。`window.__PillowSinger` 暴露 `enterWelcome / renderWelcome / refreshWelcomeDisk / openWelcomeTemplate / openRecent / openWelcomeDisk / closeProject / createNewProject / newProjectDialog / loadRecentList / clearRecent / removeRecent / decorateIconButtons / buildWelcomeDoc / WELCOME_TEMPLATES / noteRecent` 便于测试。 |
| **测试** | 后端 `tools/api_test.py` **189 / 189**（新增 v0.12 health features 断言）；前端 `tools/cdp_test_v3.mjs` 更新启动 / 持久化 / 断电恢复 / 菜单计数等用例并新增最后一组「v0.12 欢迎页与最近工程」（详见 §10）。 |

---

## 2. 快速开始


```bat
:: 方式 A：桌面端（推荐）——双击桌面 / 开始菜单的 PillowSinger Studio 快捷方式，
:: 或直接双击 src-tauri\target\release\pillowsinger-studio.exe，无需浏览器、无需手动开服务。
start_desktop.bat                :: 等价于启动桌面外壳（自带启动画面，自动在后台拉起本地引擎）
start_singer.bat                 :: 无参数时同样启动桌面窗口（带参数时才回退浏览器调试模式）
build_tauri.bat                  :: 改过 Rust 外壳后重新构建（cargo build --release --features tauri/custom-protocol）

:: 方式 B：浏览器模式（仅开发 / 调试用）
start_singer.bat --port 7870     :: 换端口
start_singer.bat --no-open       :: 不自动打开浏览器
```

手动启动（在 `E:\PillowSinger` 下）：

```bash
PYTHONUTF8=1 E:/workenv311/Scripts/python.exe server/main.py --port 7865
```

- 首次加载模型约 5–20 秒，状态栏右下角胶囊变为 `● 引擎就绪 · GPU · MiaoOut 14000 步 · 11 插件` 即就绪；启动时先显示启动屏（5 步加载状态，可点「跳过启动动画」），完成后自动进入主界面。
- 导唱（TTS）需要联网；换声、转录、训练、FFmpeg、专辑导出完全在本机完成。
- 依赖环境：`E:\workenv311`（torch 2.7.1+cu128、fastapi、uvicorn、faster-whisper、imageio-ffmpeg、librosa、pypinyin、pyworld、torchcrepe、soundfile、scipy、numpy、pillow 等）；FFmpeg 不在 PATH 也可用。
- 服务默认只监听 `127.0.0.1`，不对外网开放。

---

## 3. 界面布局

```
┌ 标题栏（自绘）：[logo] PillowSinger Studio │ 文件 编辑 选择 视图 录音 轨道 生成 效果器 分析 工具 帮助 │ 工程名 │ 已保存 │ [─][□][✕] ┐
├ 走带栏：⏸ ▶ ■ ⏮ ⏭ ● │ 循环 │ 00:00.000 001|01 │ 吸附[on] 1/4 │ 工作区[现代] │ BPM 84 · 4/4 · 移调 0 │ 🔊试听音量 │    [导出] [✦ 合成] │
├ Audacity 工具条：选择 包络 绘制 多工具 │ 放大 缩小 缩放选区 缩放切换 适应 适配宽 适配高 撤销 重做 │ 音频设置 分享音频 获取效果 │ [🎤 ▮▮ ━ 65 -48 ●] [🔊 ▮▮ ━ 0 -48] ┤
├────┬─────────────────────┬──────────────────────────────────────────────────┬───────────────────┤
│ 侧 │ 侧栏面板（可收起）     │ 编排区：轨道头(名称/M/S) + 片段块/迷你音符/换气/波形 │ 检查器：轨道 / 音符 / 混音导出 │
│ 栏 │ 音色模型 · 插件与效果  ├──────────────────────────────────────────────────┤ 轨道：模型/导唱/颤音/换气     │
│ 10 │ 音频工具 · 人声转录    │ 卷帘工具条：选择 画笔 橡皮 │ 吸附 │ 横/纵缩放 │ 换气 │ 音符：歌词/音高/起止/力度 │
│ 个 │ 训练音色 · 专辑导出    │ 钢琴卷帘：琴键 C2–C7 + 小节标尺 + 音符 + 换气旗标 + 播放头 │ 混音：导出格式/母带/效果链/合成 │
│ 入 │ MIDI 控制 · 帮助      │ 底部水平滚动条                          │ 竖向L/R电平表 │                              │
│ 口 │ AI Agent · 设置中心   ├─────────────────────┴──────────────────────────────────────────────────┴───────────────────┤
│    │ 状态栏：提示消息 │ 轨道/音符/已选计数 │ 拍/秒位置 │ 引擎胶囊                                   │
└────┴──────────────────────────────────────────────────────────────────────────────────────────────┘
```

- **走带栏**：暂停 / 播放 / 停止 / 回到开头 / 跳到末尾 / MIDI 录音 / 循环、时间与小节拍显示（v0.8 可点击循环 4 种时间码格式）、**吸附开关与单位下拉**（v0.8）、**工作区下拉**（v0.8 现代 / 经典 / 精简）、BPM、4/4、全局移调（−/+ 或输入）、试听音量、导出（跳到混音导出）、合成（Ctrl+Enter）。合成进度条贴在走带栏下沿。
- **Audacity 工具条（v0.6）**：位于走带栏下方、工作区上方的一整行：左侧 4 个工具（选择 / 包络 / 绘制 / 多工具）、9 个缩放与撤销 / 重做按钮、3 个服务按钮（音频设置 / 分享音频 / 获取效果）、右侧录音与播放电平表（各带增益滑块与 dB 读数）；窗口较窄时服务按钮文字自动收起，≤1240 px 可横向滚动。
- **侧栏**（左）：10 个 rail 入口 = 8 个面板 + **AI Agent**（sparkle）+ **设置中心**（sliders）；前 8 个与 AI Agent 再次点击当前图标可收起 / 展开；底部两枚固定入口点击后分别打开 AI Agent 面板与 9 分类设置弹窗（v0.7）。
- **编排区**：`+ 人声轨` / `+ 音频轨`、时间线缩放、折叠；点轨道头切换活动轨，双击轨道名重命名，M / S 直接切换静音 / 独奏；标尺或轨道空白处点击 / 拖动设置播放头；**音频片段（v0.11）**：拖动中部移动起点、拖左右边缘裁剪素材、轨道菜单在播放头拆分 / 恢复整段素材。
- **钢琴卷帘**：只编辑当前活动的人声轨（音频轨会显示提示并禁用编辑）；左侧琴键按住可试听，顶部标尺点击 / 拖动定位播放头。
- **检查器**（右）：三个标签页，所有控件双向同步到当前活动轨 / 选中音符 / 母带。
- **可拖拽分隔条（v0.5）**：侧栏与主区之间、主区与检查器之间、编排区与钢琴卷帘之间各有一条分隔条（悬停高亮），拖动即可调整面板宽度 / 编排区高度，双击恢复默认；编排区头部 `−` / `+` 按钮调整轨道行高。
- **多语言与设置中心（v0.7）**：`Ctrl+,`、菜单「设置中心…」或 rail 底部设置图标打开设置中心（9 分类，见 §4.19）；「工具 → 切换界面语言」在 简体中文 / English / 日本語 间即时切换，偏好写入本机存储并在刷新后保留；全部界面保持纯色平面（6 种强调色仅替换 CSS 颜色变量，不引入渐变）。
- **启动屏（v0.8）**：页面加载后先显示全屏遮罩 `#bootSplash`（左信息 / 右启动图），依次推进「界面 / 后端 / 插件自检 / 引擎 / 就绪」5 步并显示进度条与状态文字；点「跳过启动动画」立即进入主界面。引擎就绪（或超时 15 s）后自动淡出隐藏。
- **竖向电平表（v0.8）**：编排区最右侧固定一条 44px 宽 `#vMeter`，两列竖向 L/R 柱按主输出电平实时升降，附 0 / −12 / −24 / −48 刻度；峰值接近 0 dB 时变红警示。
- **欢迎页（v0.12，v0.13 扩充示例曲）**：启动后默认显示 `#welcome`（不是空白工程）：左侧「新建工程」「打开工程…」大卡、七个示例模板卡（四首原创示例曲 + 《晚风与星》/ 合唱 / 卡农，各带迷你钢琴卷帘缩略图）；右侧「最近工程」+「清空列表」；底部左侧服务胶囊（本地服务 / 版本 / GPU / 模型 / 插件数），右侧提示条「未打开工程 · 新建 / 打开工程后开始编辑（Ctrl+N 新建 · Ctrl+O 打开）」。工程关闭后也回到此页。

---

## 4. 工作流程

### 4.1 编曲与音符编辑
- 工具：**选择 (V)**、**画笔 (B)**、**橡皮 (E)**；吸附可选 1、1/2、1/4、1/8 拍。
- 画笔在空白处按下即创建音符并右拖定长；选择工具拖动音符改音高 / 起点，拖右缘改时长；右键音符删除；双击音符打开「音符」面板并聚焦歌词框；双击空白处新建音符。
- 多选（框选 / Shift 点击 / Ctrl+A）：检查器出现批量移调、左右平移、删除；`↑ ↓` 移调 ±1，`← →` 按吸附平移（没有选中音符时为移动播放头 1 拍）；`Delete / Backspace` 删除选中。
- 「音符」面板：逐字填词（整段歌词按顺序逐个填入音符，多余位置自动补「啦」）、一键填「啦」、歌词 / 音高 / 起点 / 时长 / 力度 / 拼音显示。
- 撤销 / 重做最多 150 步，跨轨道、换气、效果、母带与工程设置统一生效。

### 4.2 换气
- 每轨 `breath = { auto, strength, length }`：勾选「自动换气」后合成时在乐句之间自动加入呼吸。
- 手动换气：把播放头放到目标拍，点卷帘工具条「换气」或检查器「在播放头加换气」；卷帘上显示蓝色旗标「吸」；同一点重复添加会提示「已有换气标记」；「清空手动」可一次清除（可撤销）。

### 4.3 效果链（插件）
- 检查器「轨道」页或「混音导出」页：选择插件 → 添加 → 拖动参数滑块实时调参 → `●/○` 旁通、`↑ ↓` 调整顺序、`✕` 移除。
- 轨道效果链在换声 / 导唱之后逐条处理（立体声 float32）；母带效果链在混音之后处理。合成时按列表从上到下生效。

### 4.4 合成与导出
- 「混音导出」页：勾选导出格式（最多 6 种：WAV / MP3 / FLAC / OGG / Opus / M4A）→ 点「合成混音并试听」（或走带栏「合成」/ Ctrl+Enter）。
- 完成后自动播放成品，并列出**混音下载（全部勾选格式）+ 每条轨道分轨 WAV**，以及响度（峰值 / RMS）信息；桌面端点任意下载项会弹出系统「另存为」对话框，把文件直接保存到所选位置（浏览器模式则直接下载）。
- 修改谱面、效果、母带等会标记工程为 dirty，提示「工程已修改，重新合成后生效」。
- 「取消」按钮停止等待并忽略后台结果（后端任务仍会自行结束）。

### 4.5 人声转录（歌词 / 拼音 / MIDI / 对应伴奏）
1. 左侧「人声转录」→ 点「选择人声文件…」用系统原生文件对话框选干净的单人干声（建议 10 秒 – 3 分钟）；桌面端也可以把音频文件直接拖进窗口（拖入的音频会插入为新音频轨）。
2. 可勾选「同时生成对应伴奏（和弦铺底 + 低音）」；点「开始转录」。
3. 完成后显示：音符数、时长、BPM、调性、语言、**歌词**、**拼音**（带声调）。
4. 「填入新的人声轨」或「填入当前人声轨」：把识别结果转为钢琴卷帘音符（秒 → 拍换算，工程 BPM 自动对齐伴奏），歌词写入音符，合成时按拼音注音。
5. 「添加伴奏轨」：把生成的伴奏 WAV 加到新的音频轨，与转录人声按同一 BPM 对齐；也可「试听伴奏」或直接下载。

### 4.6 音频工具
- 「导入音频…」→ 系统原生文件对话框（可多选）→ 后端 FFmpeg 直接读取本机文件转 44.1 kHz 立体声并计算峰值包络与估算 BPM；也可以把音频文件**直接从资源管理器拖进窗口**：释放后自动转码并插入为新的音频轨（编排区「+ 音频轨」在没有当前素材时同样会弹出系统选择框）。
- 处理操作（每次都生成新素材，原素材保留在「最近素材」里），v0.4 共 28 项，按 6 组展示：
  - **基础**：裁剪、淡入淡出、增益、归一化、反转、静音裁剪、变速（保持音高）、变调（保持时长）、降噪、转单声道、转立体声；
  - **声道**：拆分声道（多声道素材 → 多个单声道素材）、合并声道（最近 2–8 个素材 → 多声道）、虚拟位置（左右 / 远近）；
  - **时间 / 音高**：变调、变速、插入静音（在指定时间插入若干秒静音）、插入素材（从「最近素材」选一段，按插入 / 覆盖方式写入当前素材，可选素材起止时间与增益）；
  - **滤波 / 音色**：高通、低通、带通、陷波、高低音（低 / 高搁架）、颤音、回声、失真；
  - **修复**：降噪、去咔哒声（去点击）；
  - **区间编辑**：删除区间、静音区间、区间增益（按秒数起止）。
- 上传 / 拖入 / 路径导入均探测并保留真实声道数（1–8）；处理链对 1–8 声道逐声道生效。
- 「分析」：峰值 dB、RMS dB、左右平衡、时长、大小、BPM、调性置信度、静音区间。
- 「添加到新音频轨」/「替换当前轨素材」（先选中音频轨）；音频轨同样有移调 / 音量 / 声像 / 效果链，参与混音与专辑导出。
- **v0.10 AI 合成人声 → 音频素材**：选中人声轨 → 右侧检查器「AI 合成人声 → 音频素材…」→ 填名称并选择是否「合成时直接应用轨道效果链」→「开始合成」。完成后素材自动进入「音频工具」，可继续用下面任意方式处理。
- **v0.10 插件效果器链**：音频工具的当前素材卡下方「插件效果器链」分组 → 下拉框选效果器（8 内置 + 扩展）→「添加」→ 拖滑块调参（可旁通 / 上下移 / 移除 / 清空）→「应用效果链到当前素材」生成带效果的新素材（原素材保留，效果链保留）。同一套效果器既可在人声轨合成时直接作用，也可在素材转出后反复套用，还可叠加 34 项原生处理、30 个 FFmpeg 滤镜、分析与转码导出。
- **v0.11 波形选区快捷剪辑**：在波形上拖出选区（或 Shift+点击定位播放头）→ 点波形下方快捷栏：「裁剪到选区」「删除选区」「静音选区」「复制选区」「剪切」「粘贴」「在播放头拆分」。复制 / 剪切把选区素材放进剪贴板（`#auClipInfo` 显示名称与时长），粘贴按覆盖模式写入选区起点（无选区则播放头）；区间操作弹窗会自动把选区填入起点 / 终点。
- **v0.11 多声道效果链**：1–8 声道素材均可直接「应用效果链到当前素材」，处理结果保留原声道数（按声道对处理），不再提示拆成立体声。
- **v0.11 时间线音频片段**：编排区音频轨片段可拖动移动起点、拖左右边缘在素材内裁剪、按播放头拆分成两条音频轨、恢复整段素材；渲染时片段起点会插入前导静音定位，裁剪区间只渲染选中的部分。

### 4.7 音色模型与 `.PLNP`
- 模型来源：内置 MOREVits（MiaoOut）、`models/voices/` 下由训练导出的模型、导入的 so-vits-svc / VITS 模型与 `.PLNP`。
- 导入方式：面板「选择模型文件…」/「选择模型文件夹…」，或菜单「文件 → 导入音色模型」，或**把 `.PLNP` / 模型文件夹直接拖进窗口**：
  - 单个 `.PLNP` 文件：直接安装；对话框中填写的名称 / 说明 / 说话人会覆盖包内默认值。
  - `config.json` + `G_*.pth`（可加封面图片）：适配 so-vits-svc 4.x 与 MOREVits；可一次多选整个模型文件夹内的文件，或直接选 / 拖整个模型文件夹（含 `config.json` 的文件夹会被识别为模型目录）。
- 导出：任意模型卡片「导出 .PLNP」→ 系统「另存为」对话框直接保存到所选路径（后端 `/api/models/{id}/plnp-to` 原子复制）；浏览器模式下载 `/api/models/<id>/plnp`（ZIP 结构：`manifest.json`、`model/config.json`、权重、可选 `cover.*`）。
- `.PLNP` 结构示意：

```
manifest.json          # format/version/id/name/kind/description/speaker/speakers/sampleRate/checkpoint/files
model/config.json      # 模型配置（so-vits-svc / MOREVits / VITS）
model/G_xxxx.pth       # 权重
cover.jpg (可选)
```

### 4.8 训练并导出
- 「训练音色」→ 填实验名，点数据集目录右侧「选择…」用系统文件夹对话框选目录（或把文件夹直接拖进窗口）、填步数、批大小 → 「开始训练」；可「仅预处理」。
- 训练面板显示进度、阶段、日志尾部；可取消（已保存的检查点仍可导出）；同实验名再次训练会自动续训。
- 完成后或从「已有实验（logs/）」列表点「安装并导出 .PLNP」：先弹出系统「另存为」选定位置，模型安装到 `models/voices/<id>/` 的同时把 `.PLNP` 直接写入该路径（面板显示保存路径与「在资源管理器中显示」按钮）。

### 4.9 专辑导出
- 「专辑导出」→ 选择封面（系统原生文件框选图，或把图片拖进窗口；自动裁成 1000×1000）、填专辑名 / 艺术家 / 年份、勾选导出格式。
- 勾选曲目：「整体混音」（所有未静音轨道，独奏优先，经过母带效果链）和 / 或任意轨道（以该轨独奏渲染为单独曲目），每首可自定义曲名。
- 「导出专辑 ZIP」→ 完成后显示曲目清单、大小与「另存专辑 ZIP…」（桌面端弹系统保存框，直接保存到所选路径）；ZIP 内包含 `cover.jpg`、`audio/NN_曲名_格式.ext`、`album.json`、`tracklist.txt`、`README.txt`。

### 4.10 MIDI 设备与 CC 映射
- 「MIDI 控制」→ 连接 MIDI 设备 → 弹奏试听；选中人声轨后点走带栏录音按钮，从播放头走带并录制，按吸附量化（起点 / 时长）。
- **CC 映射**：左侧选目标，右侧填 CC 编号（0–127，留空取消）。映射实时生效并写入偏好；CC 驱动混响 / 延迟 / 效果器目标时会自动在当前轨效果链挂载对应插件；驱动合唱 / 卡农目标时会自动开启该功能；面板提供「恢复默认映射」（18 个 GM 习惯默认值）与「清空全部」。v0.4 可映射目标共 31 项（见 §1A）。

### 4.11 工程文件（.psproj 压缩包）与断电保护
- **工程文件 `.psproj` 本质是 ZIP 压缩包**：`manifest.json`（格式 `PSPROJ` / 版本 / 标题 / 轨道·音符统计 / 时间戳 / `docSha256` / 文件清单）、`project.json`（工程文档 v3）、`assets/<音频id>.wav` 与 `assets/index.json`（工程引用的全部音频素材）、可选 `cover.<ext>` 封面。自包含、可拷贝到另一台机器直接打开。
- **另存为**：「文件 → 工程另存为压缩包 (.psproj)…」→ 桌面端弹出系统**另存为**对话框直接写到用户选定路径（后端 `POST /api/project/export-to`，同目录临时文件 + `fsync` + 原子替换）；浏览器模式在 `work/projects/<标题>_<projectId>.psproj` 生成并下载。
- **打开**：「文件 → 打开工程 (.psproj)…」（`Ctrl+O`）→ 桌面端用系统原生文件框选 `.psproj`（或直接把 `.psproj` 拖进窗口 / 在资源管理器双击关联文件 / 命令行传入）→ 后端按本机路径解包：工程文档回填，包内 `assets/*.wav` 自动还原到 `work/audio/`（缺失的素材会重建并重映射）；**旧版 `*.psproj.json` 纯 JSON 工程仍可打开**。浏览器模式回退为 `<input type=file>` 上传。
- **工作时的自动工程文件（断电保护）**：每次编辑后（约 1.5 s 防抖，以及切换/关闭页面时用 `sendBeacon` 再落一次）后端把当前工程打包成压缩包，**原子写入** `work/projects/autosave.psproj`：写临时文件 → `fsync` → 读回 SHA-256 校验 → 上一版轮换为 `autosave.psproj.bak` → `os.replace` 原子替换；任何时刻断电，磁盘上要么是旧版、要么是新版，不会出现半个文件。
- **日志与自检（v0.13）**：「帮助 → 日志审计…」查看操作审计（含磁盘自动保存恢复记录），「帮助 → 工作检查…」一键体检本机环境；两者均在欢迎页可用。
- **自动恢复（v0.12 起改为欢迎页确认式）**：重新打开时**默认不再自动进入工程**，而是显示欢迎页；上次工程从本机 `localStorage` 进入「最近工程」列表（点卡片一键继续）；若本机存储为空 / 损坏而磁盘 `autosave.psproj` 仍在（断电 / 崩溃），它以独立的「磁盘自动保存 · 可恢复」条目出现在欢迎页右侧（主文件损坏回退 `.bak`），点一下即可恢复并提示「已从磁盘自动保存恢复工程：…」；同一工程的磁盘版比本机记录新 > 3 s 时卡片标注「磁盘自动保存 · 比本机记录更新」。状态栏仍显示「已保存 · 磁盘 时:分:秒」，悬停可看自动保存文件路径与大小。
- 本机 `localStorage`（`pillowsinger.project.v3`）仍作为第一层快速缓存，界面偏好单独保存在 `pillowsinger.ui.v3`；MIDI 可导入为新人声轨或导出当前轨（桌面端导出 MIDI 也弹系统另存框）。还可从「文件 → 导出当前轨 MIDI / 导入 MIDI…」操作。

### 4.12 系统原生交互与拖放（桌面端 v0.3.2）
- **原生文件 / 文件夹对话框**（Rust 侧封装 `tauri-plugin-dialog`，Windows 原生 rfd 对话框，无需手填路径）：
  - 打开工程、导入音频（多选）、替换当前音频轨素材、导入 MIDI、选择人声、选择专辑封面、选择模型文件（多选）/ 模型文件夹（选目录）、选择训练数据集文件夹（选目录）、导出当前轨 MIDI。
  - **原生「另存为」**：工程另存 `.psproj`、导出音色 `.PLNP`（单模型 / 训练完成导出）、专辑 ZIP、任意渲染产物（混音各格式 / 分轨 / 转录伴奏，点击下载项即弹保存框）。训练完成后导出的 `.PLNP` 会显示保存路径并提供「在资源管理器中显示」。
- **拖放分派**（把资源管理器里的文件 / 文件夹直接拖到窗口任意位置，桌面端通过 Tauri 原生拖放事件拿到真实磁盘路径）：
  | 拖入内容 | 行为 |
  | --- | --- |
  | 音频文件（wav / mp3 / flac / ogg / opus / m4a / aac / wma / aiff…） | 后端按路径直接转码（不经网页上传），自动插入为一条新的音频轨；**当前在欢迎页（未打开工程）时先自动新建空白工程** |
  | `.psproj` / `.psproj.json` / `.json` | 打开工程压缩包（还原工程 + 素材） |
  | `.mid` / `.midi` | 解析后新建人声轨（沿用文件 BPM）；**当前在欢迎页时先自动新建空白工程** |
  | `.plnp`、`config.json` + 权重（`.pth` / `.pt` / `.ckpt` 等） | 弹出导入确认框（可填名称 / 说明 / 说话人）→ 安装音色 |
  | 模型文件夹（内含 `config.json`） | 同上，直接按整个目录导入 |
  | 图片（png / jpg / jpeg / webp / bmp / gif） | 设为专辑封面（自动居中裁成 1000×1000） |
  | 其他文件夹 | 设为训练数据集目录（训练面板输入框同步） |
  - 拖入悬停时显示全窗口平面提示层（无渐变），松开后自动隐藏并按上表分派；一次拖入多个音频会逐条插入。
- **调试 / 测试**：前端 `window.__PillowSinger` 暴露 `isTauri`、`invokeTauri`、`nativePick`、`nativeSaveDialog`、`nativeReveal`、`handlePaths(mode, paths)`、`handleDropPaths(paths)`、`handleDroppedFiles(files)`、`uploadAudioPath`、`importMidiFromPath`；浏览器环境 `isTauri === false`，自动回退 `<input type=file>` 与 HTML5 拖放（DataTransfer）。

### 4.13 合唱团与卡农（v0.4）
- 选中人声轨 → 检查器「人声」页 → 勾选「合唱」：默认 4 声部（主唱 + 3 个扰动声部），`联动调节` 自动展开；点「重新随机」重掷种子；滑块调整 音分扰动 / 先后延迟 / 抖动 / 音量扰动 / 声像展开 后，未手动改过的声部会立即按新参数重算。
- 声部列表（合唱联动区）：每个声部一行，可调 八度 / 音分 / 延迟 ms / 增益 dB / 声像 / 声道 / 音色模型 / 导唱声音；行首显示 `声部 2 · +1 八度 · +12.0 音分 · 30 ms · -2.0 dB · 右40% · CH3` 摘要。手动改过的声部会被保留（改声部总数时不覆盖）。
- 卡农：勾选「卡农」后设置 声部数（2–6）、进入间隔（拍）、音程（半音）、衰减（dB/声部）、声像展开（%）。试听与渲染都会把 主唱 + 合唱团 整体按卡农参数复制延迟进入。
- 轨道八度、表情、空间 X / Y、轨道声道、片段声道均在同一个检查器「人声」页；菜单「编辑 → 合唱联动」「编辑 → 添加片段声道」与检查器按钮等价。

### 4.14 声道与虚拟位置（v0.4）
- 项目输出声道：检查器「混音导出」页「输出声道」下拉 1–8。
- 轨道输出声道：「自动」（按素材 / 引擎默认分配）或 CH1–CH8；片段声道按拍数区间覆盖轨道声道并附加区间增益（`片段声道` 列表里编辑 起止拍 / 声道 / 增益 / 删除）。
- 合唱声部 / 卡农声部声道：声部行里的 CH 选择；选择非「自动」时该声部不进入主混音，而是只送入指定声道（可用于多声道分轨、声场摆位预混）。
- 虚拟位置：空间 X（左右）与空间 Y（远近）；合成时按 X 做声像、按 Y 做衰减 + 低通 + 轻延迟，轨道与声部声道均生效。
- 导出多声道：WAV / FLAC 保留 1–8 声道；MP3 / OGG 等按立体声折叠（结果面板与下载项会注明声道数与「立体声折叠版」）。

### 4.15 音频编辑增强（v0.4）
- 左侧「音频工具」：当前素材卡（时长 / 声道 / 峰值波形）、「拆分声道」「合并声道」按钮、按 6 组排列的 28 个操作按钮；每个操作弹窗说明当前素材时长与声道数，可调参数按 `参数类型` 渲染（数值 / 下拉 / 素材选择）。
- 「合并声道」：弹窗里勾选最近的 2–8 个素材（按勾选顺序作为声道顺序），后端用 libsndfile 写出多声道 WAV 并入库为新素材。
- 「拆分声道」：把多声道素材拆成 N 个单声道素材，逐个进入「最近素材」，当前素材切到第 1 个声道。
- 所有操作生成新素材、原素材保留；操作记录在素材的 `ops` 中，可追溯。

### 4.16 唱法、长音、倚音、转音、滑音与 yi 音（v0.5）
- **唱法**：选中人声轨 → 检查器「轨道」页 → 「唱法」下拉（14 种，带一句话说明）。切换后卷帘标题显示 `唱法：戏腔`，轨道角标出现 `唱法·戏腔`；渲染 / 试听时生效。
- **演唱技巧**：选中**单个**音符 → 检查器「音符」页 → 「演唱技巧」区：
  - 长音形态：无 / 保持 / 渐强 / 渐弱 / 枣核；
  - 倚音：无 / 单倚音 / 复倚音 / 波音 + 方向（上行 / 下行）+ 半音（1–7）+ 时长 ms（30–300）；
  - 转音：无 / 上行 / 下行 + 级数（2–8）+ 每步半音（1–3）+ 占比（0.2–0.75）；
  - 滑音：无 / 上滑入 / 下滑入 / 尾音下滑 / 尾音上滑 + 半音（0.5–12）+ 时长 ms（30–500）；
  - yi 音：关 / `yi` / `a` / `o` / `e` / `u` + 时长 ms（80–1200）；
  - 「清除全部技巧」一键清空当前音符的五类技巧（可 `Ctrl+Z` 撤销）。
- 技巧可叠加在同一音符上（如 复倚音 + 转音 + 尾音下滑 + yi 音），汇总显示在面板标题右侧，同步绘制在卷帘音符与编排区片段上。
- 说明：唱法 / 技巧作用于「导唱引擎」（guide 合成，含 MiaoOut 编曲与换声的源波形）；VITS / so-vits-svc 等以导唱波形为输入做音色转换，因此技巧先体现在导唱上再随音色迁移。

### 4.17 面板拖拽与缩放（v0.5）
- 拖动 `侧栏 | 主区` 分隔条调整侧栏宽度（220–620 px）；拖动 `主区 | 检查器` 分隔条调整检查器宽度（240–640 px）；拖动编排区与卷帘之间的横向分隔条调整编排区高度（最小 60 px，卷帘自动让出空间）。
- 双击分隔条恢复默认（侧栏 300 / 检查器 296 / 编排区 162）；视图菜单「重置面板尺寸」一次恢复全部。
- 编排区头部：`−` / `+` 调整轨道行高（30–96 px，默认 44）；折叠按钮收起编排区时横向分隔条自动隐藏。
- 缩放：`Ctrl+=` 放大 / `Ctrl+-` 缩小 / `Ctrl+0` 重置；编排区头部缩放按钮、卷帘工具条横纵缩放滑块、`Ctrl+滚轮`（以鼠标为锚点）全部可用；底部滚动条与 `Shift+滚轮` 横向滚动。
- 所有面板尺寸、行高写入本机偏好，刷新后保持。
- 桌面端（Tauri 无边框窗口）：标题栏空白处按住拖动窗口，双击标题栏空白处最大化 / 还原；把鼠标移到窗口四边或四角（6px 内）光标会变为拉伸箭头，按住拖动即可改变窗口大小（`startResizeDragging`）；右上角自绘按钮为最小化 / 最大化 / 关闭。

### 4.18 Audacity 风格菜单、工具条、生成器与波形编辑器（v0.6）
- **菜单栏**：11 个菜单与 Audacity 对齐（文件 / 编辑 / 选择 / 视图 / 录音 / 轨道 / 生成 / 效果器 / 分析 / 工具 / 帮助）；「效果器」菜单把音频工具的 28 项处理按 6 组列出（带 `…` 的项会弹参数框），「工具」菜单聚合播放 / 暂停 / 首尾跳转 / 工具切换 / 各侧栏入口。
- **走带栏与工具条**：暂停（仅播放中可用，再点继续）、循环（`L`）、跳到末尾（`End`）、回到开头（`Home`）；工具条 4 工具 + 9 缩放 / 撤销 / 重做 + 3 服务按钮 + 两组电平表。多工具下拖动音符 / 框选 / 点击空白画音符与选择 / 画笔一致，`Alt+点击音符` 直接删除。
- **缩放按钮**：「缩放到选区」按选中音符（未选中则当前轨）同时适配横向与纵向；「缩放切换」在「上次缩放」与「适配」之间反复切换；「选区适配宽度 / 高度」只调整一个方向；状态栏会显示当前的 px/拍与 px/行。
- **生成（Generate）**：菜单「生成」→ 选择类型 → 弹窗填写参数（切换类型时表单重建）→ 生成。结果写入「最近素材」并设为当前素材，勾选「生成后立即添加为新音频轨」则同时创建音频轨。全部由后端 `POST /api/audio/generate` 合成 44.1 kHz WAV。
- **波形编辑器**：「音频工具」当前素材卡中的波形画布：选择工具拖动 = 时间选区（蓝色）；包络工具点击空白加折点、拖动折点移动（绿色 0–2 倍增益，最多 64 点）；绘制工具按住拖动连续落点（橙色 0–1 幅度，最多 400 点）。「应用包络」/「应用绘制」将折点发给 `/api/audio/process` 的 `envelope` / `draw_wave` 生成新素材（原素材保留在最近素材）；「清除」清空选区与折点。
- **音频选区（选择菜单）**：整段素材、开始→播放头、播放头→结束、清除选区；播放头按工程 BPM 换算为秒；配合「应用包络 / 应用绘制」与后续区间操作使用。
- **音频设置 / 分享音频 / 获取效果**：见 §1C；音频设置保存后同步母带音量、工具条输出滑块、录音增益与本机偏好。
- **麦克风录制与电平表**：浏览器 / WebView 通过 `getUserMedia` + Web Audio + `MediaRecorder` 采集；电平表由 `AudioEngine.getLevels()`（主输出左右声道分析节点）与麦克风分析节点驱动。录制结束后自动上传并新建音频轨（名称 `录音 YYYYMMDD-HHMMSS`）。
- **分析菜单**：「分析当前音频素材」切到音频面板并显示峰值 / RMS / 平衡 / 静音段 / 调性 / BPM；「检测 BPM 并写入工程」把检测结果（40–220）四舍五入写入工程速度与 BPM 输入框。
- **轨道 / 选择菜单**：选择菜单支持播放头之后 / 之前 / 按时间范围弹窗 / 存储选区 / 恢复选区；轨道菜单支持重命名弹窗、上移下移、上一轨下一轨、静音、对齐到播放头（首个音符移到播放头，可撤销）。

### 4.19 设置中心、多语言与 AI Agent（v0.7）
- **设置中心**（`Ctrl+,` / 文件·工具菜单 / rail 底部设置按钮）：弹窗左侧 9 个分类导航，右侧内容滚动；每次切换分类按当前偏好与后端 health 现算表单。所有偏好写入浏览器 / WebView 本机存储（`pillowsinger.*`），不上传服务器。
  - **通用**：界面语言（简体中文 / English / 日本語）、默认吸附、删除前确认；底部可「打开 AI Agent 面板」「切换界面语言」。
  - **外观**：6 个强调色圆点（blue / green / purple / orange / pink / teal，写 `body[data-accent]` 覆盖 `--accent / --accent-2 / --accent-soft`）、界面密度（标准 / 紧凑 `body.density-compact`）、侧栏宽度 / 检查器宽度 / 编排区高度 / 轨道行高四个滑块（拖动实时反映到主界面），「应用」写偏好，「恢复默认尺寸」回到默认布局。
  - **音频**：输出 / 输入设备下拉（`enumerateDevices`，需麦克风权限才能看到完整设备名）、「重新枚举设备」、录音增益 0–100、总音量 −24…+12 dB（与母带音量、工具条电平表增益滑块联动）、「测试音（440 Hz）」。
  - **引擎与合成**：新建人声轨默认使用的音色模型与导唱声音、刷新；下方状态表列出版本 / GPU / 引擎 / FFmpeg / 插件数 / 所有已启用 features。
  - **编辑器**：默认横向缩放（28–240 px/拍）、纵向缩放（10–30 px）、默认吸附、MIDI 发声、MIDI 量化开关；「重置缩放 / 重置默认」恢复，并把吸附同步到卷帘工具条吸附下拉。
  - **插件**：插件目录、已加载数量与失败数、每个插件的 id / 参数数量 / 分类徽标、「重新扫描插件」「插件与效果…」。
  - **存储与路径**：显示 `root / work / audio / render / projects / plugins / logs` 七个本机目录；「导出偏好设置」下载 `pillowsinger_prefs.json`；「重置全部偏好（需刷新页面）」。
  - **关于**：版本、支持语言、已启用 features、GPU / FFmpeg 运行环境。
- **多语言**：`app/i18n.js` 以中文原文为键（`I18n.t(text, vars)` 支持 `{name}` 插值），`en-US` 约 300 条、`ja-JP` 约 200 条；`I18n.setLocale(lang)` 写偏好并触发 `applyLocaleUI(lang)` —— 重建 11 菜单（菜单名与菜单项）、rail 提示与侧栏标题、面板标题、走带栏按钮、工具条提示、引擎胶囊，同步 `<html lang>`；已打开的面板返回时自动重绘。语言偏好 `prefs.lang` 持久化，刷新或下次启动直接以所选语言渲染。用户工程数据（工程名、轨道名、歌词、生成器名称等）不翻译。
- **AI Agent（OpenAI 兼容大模型）**：在「设置中心 → AI Agent」或 Agent 面板「打开设置填写 Key」配置：启用开关、预设（OpenAI `gpt-4o-mini` / OpenAI `gpt-4.1-mini` / DeepSeek `deepseek-chat` / 自定义）、接口地址 Base URL（默认 `https://api.openai.com/v1`）、模型名、API Key（密码框，可勾选显示）、温度 0–2、最大输出 Tokens（64–16384）、附加系统提示；「保存 AI 配置」「测试连接」「清除 Key」。Key 只保存在本机 `work/agent_config.json`，健康检查与 `GET /api/agent/config` 仅返回掩码（如 `sk-••••••••7890`）。
  - **面板**（rail 的 AI Agent 图标）：配置卡（已配置 / 未配置徽标、Base URL、Model、掩码）+ 5 条快速指令 + 对话区 + 输入框 + 清空对话。消息下方以胶囊列出本条回复实际应用的每个动作（`BPM → 96`、`添加人声轨 "…" · 3 音符`、`生成 tone "…" (1.0 s)`、`音频处理 增益 "…"`），失败动作显示红色错误胶囊；元信息显示 `模型 · 延迟 ms · tokens`。
  - **一次回复 = 一次撤销**：Agent 应用动作前先取快照，全部动作执行完只入栈一次，`Ctrl+Z` 一次性回到对话前状态。
  - **本地演示**：未配置 Key 也能点「本地演示」，使用内置模板（`110 BPM` + 3 音符人声轨 + 2 小节节奏音频轨）演示动作应用与撤销，不访问网络。
  - **17 种动作白名单**：`set_bpm`（40–220）、`set_transpose`（±24）、`set_title`、`set_master_volume`（−24…+12 dB）、`add_track`（人声 / 音频，可带初始音符）、`remove_track`、`rename_track`、`set_style`、`add_notes`（可带 sustain / grace / run / slide / yi 技巧；轨道不存在时自动新建人声轨）、`replace_notes`、`delete_notes`（ids / after / before / 音高区间）、`transpose`、`quantize`（1 / 1/2 / 1/4 / 1/8）、`set_lyrics`（逐字歌词）、`humanize`、`generate_audio`（silence / tone / chirp / noise / dtmf / rhythm / pluck，可选自动加为音频轨）、`audio_op`（对当前音频素材套用处理 op 并更新当前素材）。
  - **上下文与格式**：后端用内置动作规范 system（中 / 英 / 日提示由界面语言决定）+ 附加系统提示 + 「工程上下文（JSON）」（标题、BPM、移调、活动轨、每轨前 160 个音符的音高 / 起音 / 时值 / 歌词、当前素材与 ops、14 种唱法、生成器参数、可用音频操作）组装请求；模型应只返回一个 JSON `{reply, actions}`，后端能从 ```json 代码块或夹带说明文字的回复中容错提取；纯文本回复不产生动作。
  - **错误提示**：未配置 Key、Agent 已关闭、上游 401/403/404/429（Key 无效 / 模型不存在 / 限流等）本地返回 400 并透传原因，超时 504，无法连接 502，面板以错误气泡 + toast 呈现，不中断工程。
- **新菜单命令**：编辑 → 自动润色（当前人声轨时值 ±0.025 拍、力度 ±7）；轨道 → 生成三度和声轨（新轨「原名 和声」，−3 半音，过低时 +4，声像 0.35、音量 −4 dB、力度 −10）；生成 → 自动伴奏（「自动伴奏（C-Am-F-G）」，24 音符 / 16 拍，soft、−6 dB、表情 85%）；分析 → 工程统计（工程信息、音符与轨道数、音域、调性音级次数前三位、逐轨明细弹窗）。
- **动态 / 空间效果**（效果器菜单第 7 组，同时出现在音频工具 34 项中）：压缩器（阈值 / 压缩比 / 启动 / 释放 / 补偿）、限幅器（上限 / 释放）、混响（房间 / 阻尼 / 湿声 / 预延迟）、合唱效果（速率 / 深度 / 混合 / 声部数）、立体声宽度（宽度）、音高颤动（速率 / 音分 / 混合）。

### 4.20 启动屏、插件管理器与工作区（v0.8）
- **启动屏流程**：打开页面 → ① 界面初始化（语言 / 主题 / 偏好恢复）→ ② 请求 `/api/health` → ③ 请求 `/api/plugins`（自检 11 个插件，显示 `N 个 · N 正常 · X ms`；有冲突 / 失败会在状态行提示）→ ④ 轮询引擎加载（最长 15 秒，显示模型 / 步数 / 设备）→ ⑤ 就绪，启动屏隐藏。任意时刻可点右下「跳过启动动画」（`#bootSkip`）。
- **插件管理器**：菜单「工具 → 插件管理器（自检 / 权限 / 冲突）…」、rail「插件与效果」面板顶部按钮或设置中心「插件」页的「插件管理器…」。弹窗顶部 5 项统计（总计 / 已加载 / 正常 / 警告·失败 / 冲突）与自检时间 / 耗时；下方逐插件卡片显示名称、id、类型（效果器 / 生成器 / 分析器）、版本、API 版本、内置或扩展来源、状态、权限 chip、警告与冲突说明；每行有「试运行」按钮，用 0.5 秒示例信号跑一次入口函数并展示输出（形状 / 峰值 / 分析键值）。底部列出自检日志路径 `work/plugin_boot.log`、7 项权限清单、3 种插件类型与签名、冲突列表，以及「重新扫描并自检」按钮。
- **插件与效果面板**：顶部显示自检摘要行（`启动自检：N 个 · 正常 N · 警告 N · 失败 N · 冲突 N · X ms（work/plugin_boot.log）`）、「重新扫描」与「插件管理器…」入口；重新扫描后 toast 会附带冲突数量提示。
- **工作区**：
  - `modern`（默认）：标准布局；
  - `classic`（经典）：编排区 230px、轨道行高 48px；
  - `minimal`（精简）：界面密度紧凑、默认收起右侧检查器、隐藏 Audacity 工具条、编排区 140px、行高 38px。
  可在走带栏 `#selWorkspace` 或视图菜单切换，写入本机偏好（`workspace / density`）并即时生效，底部 toast 说明当前工作区。
- **时间码格式**：点击走带栏时间显示（或「视图 → 切换时间码格式…」）在 `时:分.毫秒`（`00:01.429`）、`时h分m秒s`（`00h00m01.43s`）、`秒`（`1.43 s`）、`采样`（`63000 smp`）之间循环，写入偏好 `timeFormat`。
- **吸附开关**：走带栏磁铁按钮切换吸附开 / 关，下拉选择 1 / 1/2 / 1/4 / 1/8 拍；关闭时卷帘下拉置灰，此时在卷帘拖动 / 画笔定长均按 0.001 拍（自由）处理；关闭状态下改单位会自动重新打开吸附（toast 提示）。偏好 `snapOn`。
- **竖向电平表**：编排区右侧 `#vMeter` 实时显示主输出左右声道电平，`updateVMeter(l, r)` 由工具条电平表同一份 `AudioEngine.getLevels()` 驱动：低于 −24 dB 绿色、高于 −6 dB 橙色、高于 −1 dB 红色，刻度标 0 / −12 / −24 / −48。

---

## 5. 快捷键

| 按键 | 功能 |
| --- | --- |
| `Space` | 播放 / 暂停（清洁的合成结果直接播放成品，否则谱面试听） |
| `Ctrl + Enter` | 合成混音并试听 |
| `Ctrl + Z` / `Ctrl + Y` / `Ctrl + Shift + Z` | 撤销 / 重做 |
| `Ctrl + ,` | 打开设置中心（v0.7） |
| `Ctrl + S` / `Ctrl + O` / `Ctrl + N` | 保存工程 / 打开工程文件 / 新建工程 |
| `Ctrl + A` | 全选当前人声轨音符 |
| `Delete` / `Backspace` | 删除选中音符 |
| `Home` / `End` | 播放头回到开头 / 跳到末尾（`End` 为 v0.6） |
| `P` / `L` | 暂停与继续 / 开关循环播放（v0.6） |
| `V` / `B` / `E` | 选择 / 画笔 / 橡皮工具 |
| `N` / `D` / `M` | 包络工具 / 绘制工具 / 多工具（v0.6） |
| `Ctrl + Shift + R` | 开始 / 停止麦克风录制（v0.6） |
| `↑` `↓` | 选中音符移调 ±1 半音；未选中时开启独奏 / 静音当前轨 |
| `←` `→` | 选中音符按吸附平移；未选中时移动播放头 1 拍 |
| 双击音符 | 打开「音符」面板并聚焦歌词 |
| 右键音符 | 删除该音符 |
| `Esc` | 关闭弹窗 / 菜单 / 取消当前拖动 |
| `Ctrl + 滚轮` | 卷帘 / 编排区横向缩放（以鼠标位置为锚点） |
| `Ctrl + =` / `Ctrl + -` / `Ctrl + 0` | 时间线横向放大 / 缩小 / 重置缩放（v0.5） |
| 滚轮 / `Shift + 滚轮` | 纵向 / 横向滚动 |
| 拖动分隔条 / 双击分隔条 | 调整侧栏 / 检查器宽度、编排区高度 / 恢复默认（v0.5） |

---

## 6. 目录结构

```
E:\PillowSinger
├─ app\                    前端（无构建步骤，全部原生 JS + Canvas）
│  ├─ index.html           ｜结构 + SVG symbol 图标库 + v0.8 启动屏 `#bootSplash`、走带吸附 / 工作区控件、编排区竖向电平表 `#vMeter`
│  ├─ app.css              ｜平面简约主题（纯色变量、圆角、无渐变；v0.7 强调色 / 密度 / 设置中心 / Agent 面板；v0.8 启动屏 / 插件管理器 / 工作区 / 竖向电平表 / 吸附开关）
│  ├─ i18n.js              ｜v0.7 多语言词典（zh-CN / en-US / ja-JP）与 I18n.t / setLocale / apply；v0.8 追加启动屏 / 工作区 / 时间码 / 吸附 / 插件管理器词条
│  ├─ icons.js             ｜Icons.ic()/hydrate()
│  ├─ midi.js              ｜MIDI 文件解析/写入 + WebMidiInput
│  ├─ audio.js             ｜AudioEngine：谱面试听、成品播放、伴奏同步、主音量
│  ├─ editor.js            ｜PianoRoll 钢琴卷帘（v0.8 吸附支持 `snapOn` 开关）
│  ├─ timeline.js          ｜Timeline 多轨编排区
│  ├─ main.js              ｜状态、撤销、检查器、侧栏面板、渲染/转录/训练/专辑/MIDI 逻辑；v0.8 启动序列、插件管理器、工作区、时间码、吸附、竖向电平表
│  └─ icons\               ｜软件图标素材（favicon / png / cover_art.jpg / v0.8 启动图 splash.jpg）
├─ server\                 后端（FastAPI）
│  ├─ main.py              ｜HTTP API 与任务队列（后台线程池 + 进度/阶段）
│  ├─ config.py            ｜路径、版本、端口、限制
│  ├─ ffmpeg_util.py       ｜FFmpeg 发现、编解码、响度、格式转换、滤镜
│  ├─ builtin_plugins.py   ｜8 个内置效果器（DSP 实现）
│  ├─ plugins_api.py       ｜插件发现 / 加载 / 热重载；v0.8 权限校验、3 类插件（effect/generator/analyzer）、启动自检与冲突诊断、试运行
│  ├─ dsp.py               ｜DSP：生成器、包络、手绘、压缩 / 限幅 / 混响 / 合唱 / 立体声宽度 / 音高颤动
│  ├─ styles.py            ｜14 种唱法参数表
│  ├─ agent.py             ｜v0.7 AI Agent：配置存取（work/agent_config.json）、OpenAI 兼容代理、回复解析
│  ├─ models.py            ｜模型库、config 校验、PLNP 导入导出
│  ├─ voice_engine.py      ｜MOREVits / so-vits-svc 推理封装
│  ├─ render.py            ｜多轨合成、效果链、混音、母带、多格式导出、专辑 ZIP
│  ├─ guide.py             ｜TTS 导唱：分句、对齐、WORLD 调音、颤音、自动/手动换气
│  ├─ transcribe.py        ｜faster-whisper + CREPE + 拼音 + 伴奏生成
│  └─ train.py             ｜训练 / 预处理任务管理、实验扫描
├─ plugins\                插件目录（README.md v0.8 + example_gain 效果器 + example_sub 生成器 + example_meter 分析器）
├─ models\                 模型库：morevits-44k\（内置）与 voices\<id>\
├─ logs\                   训练实验目录（logs\<实验名>\）
├─ work\                   运行时产物：uploads / audio / jobs / exports / plugin_tmp / plugin_boot.log / 日志
├─ src-tauri\              Tauri 2 桌面外壳（Rust）
│  ├─ Cargo.toml · build.rs · tauri.conf.json
│  ├─ capabilities\default.json   ｜本地页面 IPC 权限（窗口控制）
│  ├─ icons\                      ｜打包图标
│  └─ src\main.rs · src\bin\ps_audio_stats.rs
├─ tools\                  测试与调试脚本（api_test.py、cdp_test_v3.mjs、make_fixture.mjs、cdp_snap.mjs、cdp_eval.mjs…）
├─ start_singer.bat        浏览器模式启动
├─ start_desktop.bat       优先启动 Tauri 外壳，未构建则回退浏览器
└─ build_tauri.bat         构建 Tauri 外壳（cargo build --release）
```

---

## 7. 后端 API 速览

| 方法 & 路径 | 说明 |
| --- | --- |
| `GET /api/health` | 版本、GPU、引擎加载状态与模型信息、模型列表、导唱声音、**唱法预设 `styles`（14 项 `{id,label,desc}`）、`sustain_kinds`、`yi_vowels`**、**生成器 `generators`（7 项 `{id,label,desc,params[]}`）**、插件数、FFmpeg 版本与可用编码、支持格式、`features`（含 `styles / vocalTech / yi / generate / waveEdit / audioRecord / audacityTools`、v0.7 的 `i18n / settingsCenter / agent` 与 **v0.8 的 `pluginPermissions / pluginSelfcheck / pluginKinds / pluginManager / workspaces / splash`**）、v0.7：`languages`（3 项 `{id,label}`）、`paths`（root / work / audio / render / projects / plugins / logs）、`agent`（`public_config()`：启用状态 / Base URL / 模型 / 温度 / 最大 tokens / `hasKey` 与掩码，绝不含明文 Key）、**v0.8：`pluginHealth`（插件自检摘要 `{total, loaded, ok, warn, error, conflicts, durationMs, checkedAt}`）**、**v0.9：`hardware`（推理设备摘要：selected / selectedKind / selectedName / selectedLabel / summary / torch / torchCuda / cudnn / cpu / torchDevice / preference / preferenceIgnored / optimizations / fallbackChain / devices 精简 / unusable）与 features 增 `ffmpegSuite / ffmpegFilters:30 / ffmpegAnalysis:6 / ffmpegFormats:14 / hardwareProbe / devicePicker / deviceFallback / torchOptimizations`；`engine` 增 `deviceId / deviceName / fallback / fallbackReason / preferenceIgnored / unusable / loaded / loading`** |
| `GET /api/models` · `POST /api/models/import` · `POST /api/models/import-path` · `POST /api/models/{id}/plnp-to` · `GET /api/models/{id}/plnp` · `GET /api/models/{id}/cover` · `DELETE /api/models/{id}` | 模型库；上传导入 / 按本机路径（文件或文件夹）导入；`.PLNP` 下载或直接另存到本机路径 |
| `GET /api/plugins` · `POST /api/plugins/reload` · `POST /api/plugins/selfcheck` · `GET /api/plugins/permissions` · `POST /api/plugins/test` `{id}` | 插件列表（含 `kind / kindLabel / apiVersion / permissions / status / warnings / conflicts` 与 `diagnostics`：`checkedAt / durationMs / apiVersion / summary / items / conflicts / permissions / kinds / dir`）、热重载 / 自检（返回 `{ok, plugins, errors, diagnostics}`，并写 `work/plugin_boot.log`）、权限与插件类型清单（7 项权限 + 默认权限 + 3 种 kind `{id,label,requires,signature}`）、试运行指定插件（返回 `{ok, id, kind, ms, detail, error}`；不存在 404） |
| `POST /api/render` `{project}` | 多轨合成任务（`formats`、`tracks[]`、`master`），结果含 `downloads` / `tracks` 分轨 / `loudness`；音频轨 `tracks[].audio` 支持 `start`（起始拍）/ `trimStart` / `trimEnd`（素材内裁剪秒数）/ `duration` / `channels`，片段越界或不足 0.02 s 返回任务错误「音频轨片段为空」；音轨 `info` 含 `source / channels / start / trimStart / trimEnd / offsetSamples`（多声道素材套完整效果链并保留声道数） |
| `POST /api/sing` `{score, options}` | 兼容旧接口：单谱面导唱 / 换声；`score.style` 或 `options.style` 指定唱法，音符可带 `sustain / grace / run / slide / yi` 技巧，结果 `info` 含 `style / style_label / tech` 统计 |
| `POST /api/transcribe`（multipart `file`, `makeMusic`） · `POST /api/transcribe-path` `{path, makeMusic}` | 人声转录任务：`notes`（含 `pinyin*`）、`lyrics`、`pinyin`、`bpm`、`music`；`transcribe-path` 供桌面端按本机路径读取人声 |
| `POST /api/album/export` `{title, artist, year, cover, formats, project, entries[]}` | 专辑 ZIP 导出任务 |
| `GET /api/jobs/{id}` · `/api/jobs/{id}/audio/{kind}` · `/api/jobs/{id}/file/{relpath}` · `POST /api/jobs/{id}/save-copy` `{relpath, path}` | 任务状态、产物下载、把产物另存到用户选定路径 |
| `POST /api/audio/upload` · `POST /api/audio/from-path` · `POST /api/audio/from-local` `{path}` · `GET /api/audio/{aid}/wav` · `POST /api/audio/process` · `POST /api/audio/analyze` | 音频素材：上传、根目录内路径引用、本机任意路径直接转码入库（原生对话框 / 拖放）；保留 1–8 声道，返回真实 `channels`；处理链（v0.4 共 28 项操作，v0.6 新增 `envelope` `{points:[[t_sec,gain0..2],…]}` 与 `draw_wave` `{points:[[t_sec,amp0..1],…]}`，v0.7 新增 `compressor` `{threshold_db,ratio,attack_ms,release_ms,makeup_db}`、`limiter` `{ceiling_db,release_ms}`、`reverb` `{room,damp,wet,predelay_ms}`、`chorus_fx` `{rate,depth_ms,mix,voices}`、`stereo_width` `{width}`、`vibrato_fx` `{rate,depth_cents,mix}`，均保留多声道）；分析（含声道数） |
| `POST /api/audio/generate` `{type, …params, name?}` | v0.6 信号生成器：`type` 为 `silence / tone / chirp / noise / dtmf / rhythm / pluck`，返回新音频素材（`id / name / url / duration / peaks / sr / channels`）且 `ops = ["generate:<type>"]`；未知类型返回 400 |
| `POST /api/audio/split-channels` `{audioId, name?}` · `POST /api/audio/join-channels` `{audioIds[], name?, downmix?}` | 拆分多声道素材为多个单声道素材（返回 `{ok, count, items[]}`）；把 2–8 个素材合并为一个多声道素材 |
| `POST /api/chorus/voices` `{count, seed, detune, delay, jitter, gainVar, spread}` | 服务端确定性生成合唱声部扰动参数（用于脚本 / 测试；前端实际使用自带的等价 PRNG，并随工程保存声部） |
| `POST /api/project/autosave` · `GET/DELETE /api/project/autosave` · `POST /api/project/pack` · `POST /api/project/export-to` `{project, cover, path}` · `POST /api/project/save-copy` · `POST /api/project/import` · `POST /api/project/import-path` · `GET /api/project/files/{name}` | 工程压缩包 `.psproj`：自动落盘 / 读取 / 清理、命名打包、按路径另存、另存已有包、上传导入、按路径打开、下载 |
| `GET /api/train/info` · `POST /api/train/start` · `GET /api/train/jobs/{id}` · `POST /api/train/jobs/{id}/cancel` · `GET /api/train/exps` · `POST /api/train/export`（可选 `destPath`） | 训练、实验与 `.PLNP` 导出（`destPath` 直接写到用户选定路径并返回 `savedTo`） |
| `GET /api/agent/config` · `POST /api/agent/config` | v0.7 AI Agent 配置：GET 返回 `{ok, config(掩码), presets}`（presets：openai / openai-41 / deepseek / custom）；POST 保存 `{enabled, baseUrl, model, temperature, maxTokens, apiKey?, systemExtra, clearKey?}`，`apiKey` 为空或含 `•` / `***`（掩码回传）时保留原 Key，`clearKey:true` 清空；写入 `work/agent_config.json` |
| `POST /api/agent/test` | 用当前（或 body 临时覆盖的 baseUrl / model / apiKey，不落盘）配置请求 `chat/completions` 发 ping 期待 pong；返回 `{ok, reply, model, latencyMs}` 或映射后的错误 |
| `POST /api/agent/chat` `{messages, system?, context?, lang?}` | 代理调用大模型：组装 system（按 `lang` 选中文 / 英文 / 日文基础规则 + `system` + 附加系统提示 + 工程上下文）+ 最近对话，发送 Bearer Key 与 `temperature / max_tokens`（部分兼容网关拒绝 `max_tokens` 时自动去掉重试）；解析 `{reply, actions}` 并返回 `{ok, reply, actions, raw, usage, model, latencyMs}`；未配 Key / 已关闭 / 上游 401·403·404·429 → 400，超时 504，连接失败 502 |
| `GET /api/ffmpeg/ops` | v0.9 FFmpeg 音频工坊目录（单一事实来源）：`categories`（3 类）、`ops`（30 项，含 `id / cat / label / desc / params[] / stereo / require_multi / disabled / reason`）、`analysis`（6 项）、`formats`（14 种，含 `ext / mime / lossy / qualityLabels`）、`capabilities`（FFmpeg 版本、音频滤镜总数、35 个关键滤镜可用性与 `missingKeys`）、`sampleRates`（7 档） |
| `POST /api/audio/ffmpeg-process` `{audioId, ops:[{op, …params}], name?}` | 按顺序执行 FFmpeg 滤镜链并生成新素材（返回素材 JSON + `ops` + `ffmpeg` 每步 `filters` 与实际滤镜链、loudnorm `stats` + `srcId`）；未知 / 已停用滤镜、空 ops、素材不存在返回 400 并说明原因 |
| `POST /api/audio/ffmpeg-analyze` `{audioId, ops?:[{op, …}]}` | 运行 FFmpeg 分析（loudness / volumedetect / astats / silencedetect / spectrum / waves），返回 `{ok, audioId, results:[{op, label, data \| error, ms}]}`；spectrum / waves 的 `data.image` 为 PNG dataURL |
| `POST /api/audio/ffmpeg-export` `{audioId, format, quality?, sr?, channels?, loudnorm?}` | 转码导出到 `work/exports/ff_<ts>_<hex>.<ext>`，返回 `{ok, format, ext, filename, url, size, sr, channels, loudnorm, …}`；未知格式 / 采样率 / 声道 400 |
| `GET /api/audio/ffmpeg-export/{name}` | 下载导出文件（文件名正则白名单，非法 / 目录穿越 400，不存在 404） |
| `GET /api/hardware` · `POST /api/hardware/refresh` | v0.9 硬件探测：设备列表（含 `usable / reason / note / vramGb / compute`）、`selected`、`preference`、`preferenceIgnored`、`optimizations`、`fallbackChain`、`unusable`、`torchDevice` 与 PyTorch / CUDA / cuDNN / CPU 信息 |
| `POST /api/engine/device` `{device, warm?}` | 切换换声推理设备（`auto` / `cuda:0` / `cpu`…）：写入偏好、卸载旧模型、可选立即预热；不可用 / 未知设备 400 并给出原因；返回 `{ok, device, engine, hardware}` |
| `POST /api/audio/synth-vocal` `{track, bpm?, transpose?, applyFx?, name?}` | v0.10 把一条人声轨的 AI 合成结果（导唱 → 换声，含合唱 / 卡农 / 声场）写成音频素材：返回 `{job_id, notes, applyFx, effects}`，任务完成后 `result` 为素材记录（含 `ops` 与 `source:{kind:"ai-vocal", mode, modelId, applyFx, effects, layers, jobId}`）；`applyFx` 默认 `true`，为 `true` 时轨道效果链直接作用于合成人声；缺少 track / 非人声轨 / 空音符返回 400 |
| `POST /api/audio/effect-chain` `{audioId, chain:[{plugin, enabled?, params?}], name?}` | v0.10/v0.11 对任意音频素材（含 AI 合成人声素材）应用插件效果器链并生成新素材：返回素材记录 + `ops`（启用效果器显示名，按链顺序）、`effects`、`srcId`、`chainLen`；**支持 1–8 声道素材并保留原声道数**（2 声道直接处理、1 声道以双声道处理后取均值为单声道、3–8 声道按声道对依次处理）；空链 / 无可用 effect 插件返回 400，素材不存在 404，非法素材 ID 400 |
| `GET /` · `/app/*` | 前端静态文件 |

---

## 8. 插件开发（v0.8）

完整规范见 `plugins/README.md`。把插件放进 `plugins/<id>/`：

```
plugins/my_fx/
  manifest.json   # 元数据 + kind + permissions + params
  main.py         # 入口函数（按 kind）
```

```json
{
  "id": "my_fx",
  "name": "我的效果器",
  "category": "扩展",
  "version": "1.0.0",
  "apiVersion": 1,
  "kind": "effect",
  "description": "一句话说明",
  "permissions": ["dsp.read", "dsp.write", "params", "log"],
  "params": [
    {"id": "amount", "label": "强度", "min": 0, "max": 1, "step": 0.01, "default": 0.5, "unit": ""}
  ]
}
```

```python
import numpy as np

def process(audio, sr, params, ctx):
    # audio: float32 numpy，形状 (n, 2)；sr: 采样率；params: 已夹取的参数字典
    # ctx: dict —— id / root / workdir / plugin_dir / sample_rate / permissions
    #      / has(perm) / require(perm) / read_file(rel) [fs.read]
    #      / write_temp(name, data) / tmpdir [fs.temp] / request(url,…) [net] / log(…) [log]
    return (audio * float(params.get("amount", 0.5))).astype(np.float32)
```

- **三种插件类型**：`effect`（`process(audio, sr, params, ctx)`，必需 `dsp.read + dsp.write`）、`generator`（`generate(params, sr, ctx)` 返回 `(n, 2)` float32，必需 `dsp.write`）、`analyzer`（`analyze(audio, sr, params, ctx)` 返回 dict，必需 `dsp.read`）。`apiVersion` 目前仅支持 `1`。
- **权限（7 项）**：`dsp.read / dsp.write / params / fs.read / fs.temp / net / log`；缺省自动给「必需权限 + `params` + `log`」，未知权限或缺少必需权限会加载失败；运行时由 `ctx.require(perm)` / 各能力入口校验。
- **自检与冲突**：后端启动及每次重新扫描都会自检并写 `work/plugin_boot.log`；冲突 `duplicate_id`（后者不加载）、`duplicate_name`（警告）、`reserved_id`（`_` / `builtin.` 前缀）；警告如缺 `manifest.json`（跳过）、缺 `id` / `apiVersion`、参数 id 重复；失败如非法 kind / apiVersion / 权限、缺 `main.py` 或入口函数。结果在「工具 → 插件管理器」与「插件与效果」面板中查看。
- **试运行**：插件管理器中每个插件可「试运行」，对应 `POST /api/plugins/test {id}`；`example_gain`（effect）、`example_sub`（generator）、`example_meter`（analyzer）为三个自带示例。
- 保存后在「插件与效果」面板点「重新扫描」或插件管理器点「重新扫描并自检」即可热加载，无需重启；内置 8 个效果器也走同一套 `process(audio, sr, params, ctx)` 接口（权限为全部 7 项）。

---

## 9. Tauri 2 桌面外壳与 Rust 组件（按 v2.tauri.org.cn 文档实现）

> 接入方式对照 Tauri 2 官方中文文档：配置字段见 <https://v2.tauri.org.cn/reference/config/>，单实例插件见 <https://v2.tauri.org.cn/plugin/single-instance/>，原生对话框插件见 <https://v2.tauri.org.cn/plugin/dialog/>，拖放事件见 <https://v2.tauri.org.cn/webview/webview/>，capabilities 见 <https://v2.tauri.org.cn/security/capabilities/>。

- **窗口**：`tauri.conf.json` 定义两个无边框窗口，由 Tauri 自身按配置自动创建（`Builder` 在事件循环的 `Ready` 阶段对各窗口配置执行 `WebviewWindowBuilder::from_config(...).build()`）：① `splash`（880×520，`alwaysOnTop` / `skipTaskbar`，页面为内嵌的 `desktop_boot.html`——与原版启动屏同一套卡片布局：品牌 + 本地引擎 / 插件自检 / 音色模型 / 进入工作区 5 步进度 + `icons/splash.jpg` 启动图，窗口尺寸就是卡片尺寸，不出现黑底大边框）；② `main`（1440×900，最小 1120×720，初始 `about:blank` 且隐藏）。线程等 7865 端口与 `/api/health` 的 `engine.loaded=true` 后，把 `main` 导航到 `http://127.0.0.1:7865/?desktop=1` 再显示并关闭 `splash`；前端见 `desktop=1` 立即隐藏页内启动屏（内联样式 + `desk-preload`），直接进入已就绪的工作台。**不要**在 `run_on_main_thread` 回调或自建线程里手动 `build()` 懒创建：那样主线程/WebView2 初始化互相等待，表现为窗口弹出但永远空白、IPC 不可用。`withGlobalTauri: true` 让前端通过 `window.__TAURI__.window.getCurrentWindow()` 或 `__TAURI_INTERNALS__.invoke('plugin:window|…')` 控制最小化 / 最大化 / 关闭；标题栏拖拽用 `data-tauri-drag-region`。
- **WebView2 沙箱兼容**：Chromium 渲染/工具进程的沙箱在部分受限环境（嵌套沙箱、远程/管理员会话）里初始化失败时，主窗口会空白且 IPC 全部超时。`main()` 开头会在 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` 未包含 `--no-sandbox` 时自动追加（保留已有参数，如 `--remote-debugging-port=9333`）；本应用只加载 `http://127.0.0.1:7865` 本机页面。想恢复沙箱可设 `PS_WEBVIEW_SANDBOX=1`。
- **权限**：`build.rs` 用 `tauri_build::Attributes::new().app_manifest(AppManifest::new().commands(&[…12 个应用命令…]))` 生成 `allow-*` 权限；`capabilities/default.json` 授予 `core:default` + 窗口控制 + 12 个 `allow-*`（`allow-backend-url` / `allow-backend-status` / `allow-restart-backend` / `allow-take-project-arg` / `allow-ps-diag` / `allow-pick-files` / `allow-pick-save-path` / `allow-reveal-path` / `allow-open-path` / `allow-read-local-file` / `allow-write-local-file` / `allow-probe-paths`），并把远程来源限定为 `http://127.0.0.1:7865` 及其子路径。**生产构建必须启用 `tauri/custom-protocol`**（否则 `dev` 判定为真、资源走 devUrl、`127.0.0.1:7865` 被当成本地来源，到了生产环境会因 ACL 拒绝自定义命令——`probe_paths not allowed by ACL`）。
- **工程文件关联与单实例**（`.psproj`）：
  - `bundle.fileAssociations` 注册 `.psproj`（`name: PillowSinger Project`、`role: Editor`、`mimeType: application/x-pillowsinger-project`），安装包（NSIS）安装后可在资源管理器双击 `.psproj` 直接打开；
  - `tauri-plugin-single-instance = "2"` 作为**第一个注册的插件**：第二次启动时聚焦已有主窗口（`unminimize/show/set_focus`），把新实例参数里的 `.psproj` 路径入队并 `emit("ps://open-project")` 通知前端；
  - 首次启动的命令行参数（`pillowsinger-studio.exe 某工程.psproj`）同样入队；前端启动后调用自定义命令 `take_project_arg()` 取路径 → `POST /api/project/import-path` → 后端解包（含素材还原）→ 回填工程。
- **系统原生交互（`tauri-plugin-dialog = "2"`，v0.3.2）**：
  - 依赖 `tauri-plugin-dialog`（编译解析为 2.9.x，底层 rfd 原生 Windows 对话框），在 `Builder` 上 `.plugin(tauri_plugin_dialog::init())`。
  - 因 `withGlobalTauri` 只注入 `@tauri-apps/api` 核心模块（不含插件各自的 JS 包），前端不依赖 npm 包，而是统一调用 **Rust 自定义命令**（`src/main.rs` 内用 `DialogExt` 封装，并在独立线程执行阻塞式对话框、以主窗口为父窗口）：
    - `pick_files(opts)`：`{title, multiple, directory, filters:[{name, extensions}], defaultPath}` → 返回选中绝对路径数组（取消为空）；支持多选、选文件夹、扩展名过滤。
    - `pick_save_path(opts)`：`{title, defaultName, defaultPath, filters}` → 返回另存目标完整路径（取消为空串）。
    - `probe_paths(paths)`：拖放后批量探测类型（文件 / 目录 / 扩展名 / 大小 / 目录内是否有 `config.json`），供前端按类型分派。
    - `read_local_file(path, maxBytes)` / `write_local_file(path, bytes)`：读取本机文件字节（MIDI 解析、封面裁切）与写回（导出 MIDI）。
    - `reveal_path(path)`：在资源管理器里选中文件（`explorer /select,`）或打开文件夹；`open_path(path)`：用系统默认程序打开。
  - 这些命令直接写在应用 `invoke_handler` 里，无需额外 capabilities 权限（仍仅对 `http://127.0.0.1:7865/*` 远程来源开放）。
  - **拖放**：`tauri.conf.json` 的 `dragDropEnabled: true`；前端用 `window.__TAURI__.webviewWindow.getCurrentWebviewWindow().onDragDropEvent(({ payload }) => …)` 订阅 `enter / over / drop / leave`，其中 `payload.paths` 是拖入文件的**真实磁盘路径**（也兼容直接 `event.listen('tauri://drag-drop')`）。
- **后端托管**：`src/main.rs` 启动时先检查 7865 端口；没有监听则用 `E:\workenv311\Scripts\python.exe -u server/main.py --port 7865`（可用环境变量 `PILLOWSINGER_PYTHON` / `PILLOWSINGER_ROOT` 覆盖）以 `CREATE_NO_WINDOW` 隐藏窗口方式拉起，日志写入 `work/desktop_backend.log`；`main()` 不再阻塞等端口，而是立刻进入事件循环显示 `splash`，后台线程轮询端口 → `/api/health` 直到 `engine.loaded=true`（最长 180 秒，超时把失败原因写回启动画面/日志）→ 打开主窗口并关闭 `splash`。若已有服务在运行则直接复用。引擎子进程被加入 Windows **Job 对象**（`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`，`backend_job::attach`）：外壳正常退出时 `RunEvent::Exit` 调 `stop_backend()` 回收，外壳被任务管理器 / `taskkill /F` 强杀时 Job 句柄随进程关闭，后端（及 FFmpeg 子进程）也会被系统一并回收，不留孤儿 Python 占着 7865 和显存。
- **命令**：`backend_url()`、`backend_status()`、`restart_backend()`、`take_project_arg()`、`ps_diag()`（自检用）、`pick_files()`、`pick_save_path()`、`probe_paths()`、`read_local_file()`、`write_local_file()`、`reveal_path()`、`open_path()`。
- **自检**：设 `PS_SELFTEST=<目录>` 启动 exe：`setup` 会在真实外壳里调用 `probe_paths` / `read_local_file` / `write_local_file` 写 `<目录>/selftest.json`；等主窗口出现 4 秒后从 Rust 侧 `eval` 诊断脚本，把 `isTauri`、`__TAURI__` 全局键、桥接函数表经 `ps_diag` 打到 stderr（`work/desktop_shell.log`）。`take_project_arg` 被调用时也会打印一行「前端已连通」，证明 WebView 内 JS ↔ Rust IPC 可用。
- **ps-audio-stats**（`src-tauri/src/bin/ps_audio_stats.rs`）：零第三方依赖的 WAV 分析 CLI，输出 `{duration, sr, channels, bits, frames, peak_db, rms_db, peaks[]}`，与后端 `/api/audio/analyze` 指标一致，可用于批量 / 离线计算或替换 Python 波形统计。
- **构建**：`build_tauri.bat`（即 `cd src-tauri && cargo build --release --features tauri/custom-protocol`，把 `app/` 前端资源与 `desktop_boot.html` 内嵌进 exe，约 9.2 MB；约 1 分 10 秒增量）。产物 `src-tauri/target/release/pillowsinger-studio.exe` 与 `ps-audio-stats.exe`；生产版已用真实 WebView2 验证（`tools/cdp_desktop_probe.mjs` 8/8，见 §10）；`ps-audio-stats.exe work/test_guide_v3.wav` 输出 `duration 6.971 / sr 44100 / channels 1 / bits 16 / peak_db -7.2 / rms_db -24.31 / peaks 420`。**封装图标**：`src-tauri/icons/` 由 `favicon-package (1).zip` 的 512px 侧脸版生成（`icon.ico` 含 16/24/32/48/64/128/256，`32x32.png` / `128x128.png` / `128x128@2x.png` / `icon.png`）；正脸版图标原本已是 `app/icons/` 的站内 favicon。桌面与开始菜单快捷方式：`C:\Users\Admin\OneDrive\Desktop\PillowSinger Studio.lnk`、`C:\Users\Admin\AppData\Roaming\Microsoft\Windows\Start Menu\Programs\PillowSinger Studio.lnk`（目标 exe + 图标 + 工作目录 `E:\PillowSinger`）。`start_desktop.bat` 在 exe 缺失时只提示先构建（不再自动回退浏览器）。

---

## 10. 测试与调试

| 脚本 | 用途 |
| --- | --- |
| `python tools/api_test.py` | 后端回归（健康检查、前端禁缓存、插件、音频上传/处理/分析、sing、多轨渲染、转录、专辑、训练校验、PLNP 导入导出、工程压缩包 autosave/pack/import/import-path 与断电回退、v0.3.2 按本机路径接口、v0.4 多声道素材与合唱卡农、v0.5 唱法预设 + 长音/倚音/转音/滑音/yi 音（`/api/sing`、`/api/render`、非法唱法与技巧规整、yi 延展时长、`info.style / tech` 统计）、**v0.6 生成器 7 种（时长 / 声道 / 峰值 / 波形 RMS / DTMF / 节拍）+ `envelope` / `draw_wave` op（分段 RMS 变化与多声道保留）+ 非法生成类型 400**；**v0.7 第 12 节「效果器 6 新 op / AI Agent」：health v0.7 字段（languages / paths / agent / features.i18n·settingsCenter·agent）、compressor / limiter / reverb / chorus_fx / stereo_width / vibrato_fx（电平、峰值与声道断言）、GET 配置与 4 预设、保存 Key 后仅回掩码且不泄露明文、chat 转发（Bearer / model / temperature / max_tokens / system 含动作规范 + 上下文 + 附加提示 + 助手中文规则 / usage / model / latencyMs / 解析 2 动作）、掩码回传不覆盖 Key、```json 代码块解析、纯文本 actions=[]、连接测试 pong、上游 401 → 400 透传、未配置 Key 400、Agent 关闭 400（内置本地 `_MockLLM` HTTP 服务）**；**v0.8 第 13 节：插件权限（7 项）/ 3 种插件类型 / 启动自检与冲突检测（12 个临时插件覆盖 duplicate_id / duplicate_name / reserved_id / 非法 kind / 未知权限 / 缺必需权限 / 缺入口函数 / 缺 manifest / 默认 apiVersion 与权限 / read_file 与 net 运行时守卫）/ 三个示例试运行 / 自检日志**；**v0.9 第 14 节（33 项）：health 新字段与版本 0.9.0、/api/hardware 6+ 设备与不可用原因（每个 usable=false 设备 reason 长度 > 20 且含具体原因，unusable 列表一致，xpu/mps/npu/directml 本机不可用）、refresh、/api/ffmpeg/ops 目录（3 分类 / 30 滤镜顺序 / 6 分析 / 71 种格式 · 7 个 formatGroups 计数之和一致 · 覆盖原 14 种 + 新增 57 种 · 至少 40 个不同编码器 · 全部含 qualityLabels 4 档 / capabilities 35 键 missing 为空 / 音频滤镜 ≥ 150 / 采样率 7 档 / skippedEncoders ≥ 5）、上传 2 s 立体声素材、可用 29 个滤镜逐个默认参数处理成功（新素材 / 时长 / 声道 / 滤镜链）、anlmdn 停用元数据 + 调用 400 含「已停用」与 afftdn、关键行为（loudnorm output_i ≈ −16 LUFS、atempo 1.5 时长、ff_pitch 时长不变、dialogue 2 声道、ff_eq +6 dB 后 RMS 提升 > 3 dB、ff_tempo 1.5 倍时长）、错误路径（未知 op / 空 ops / 素材不存在 / 单声道 ff_pan 400 / stereowiden 单声道自动立体声）、6 项分析数据校验（loudness 字段、volumedetect、astats 含补算 crest、silencedetect 段数、spectrum 1200×420、waves 1200×240 且为 PNG dataURL）、分析参数生效（spectrum 800×300 fscale=lin、silencedetect −20 dB / 0.1 s）、全部 71 种格式逐一自动档导出下载校验（字节与 size 一致、新老格式魔数 WavPack=wvpk / AMR=#!AMR / FLAC=fLaC / TTA=TTA1 / AAC ADTS / OGG=OggS / MP3；采样率与声道按各编码器约束期望：Opus 48000、AMR 8000 单声道、aptx 48000 立体声、裸流 S16LE 44100/2ch 等；时长 2.0 s ± 0.45）、编码器约束错误（AMR-NB 44100 / aptx 单声道 / MP3 96000 / Opus 44100 → 400 且提示支持范围）、裸流与 G.726 时长探测、DTS 48000/2ch、导出参数（mp3 best 单声道 + loudnorm 保持 44100、flac 48000、wav24 22050 且 codec=pcm_s24le）、导出错误（未知格式 / 采样率 / 声道 400）、下载安全（目录穿越 / 不存在 404）、/api/engine/device 切换 CPU → 显式 cpu 保留偏好 → auto 回到原设备并列出优化项 → 显式 GPU 再 auto → 不可用设备 400 且原因与 /api/hardware 一致 → 未知设备 400 → 手动写不可用偏好自动回退 + preferenceIgnored；finally 恢复偏好并重新预热**） |
| `node tools/make_fixture.mjs` | 生成浏览器测试夹具：用导唱引擎合成 7 秒带歌词人声并上传（`work/v3_fixture.json`） |
| `node tools/cdp_test_v3.mjs` | 前端端到端测试（通过 CDP 驱动无头 Chrome；v0.3 部分：启动 UI、轨道/编排、卷帘、换气、检查器、效果链、MIDI 与 CC 映射、真实多轨合成导出、音频工具、人声转录、专辑导出、训练校验、PLNP 导入导出、菜单快捷键、文件导入导出、刷新持久化、拖放提示层与 HTML5 拖放回退、按路径导入；v0.4 组：合唱开启 / 联动 / 重新随机 / 逐声部调节、卡农参数与公式、轨道八度 / 表情 / 虚拟位置 / 声道、片段声道、`buildProject` 与存档往返、试听声部层、28 项音频操作分组与弹窗参数、CC 31 项目标 + 默认映射 + CC 驱动各参数；**v0.5 最后一组「v0.5 唱法 / 演唱技巧 / 面板拖拽」19 项：14 种唱法下拉与说明、切戏腔的角标与卷帘标题、音符面板技巧区、滑音默认参数、五类技巧写入与汇总、`buildProject` / version 5 文档往返 / 快照恢复、时间线与卷帘重绘与标记、清除全部技巧与撤销、面板初始尺寸与分隔条可见、拖拽侧栏 +90 / 检查器 −70 / 编排区 +60 与偏好持久化、双击分隔条恢复、行高 ± 按钮、视图菜单行高与重置、`Ctrl+= / - / 0` 缩放、帮助与关于弹窗 0.5.0；**v0.6 最后一组「v0.6 Audacity 工具栏」24 项：11 菜单与各菜单项数量 / 展开不溢出、7 运输按钮、4 工具 + 9 缩放撤销 + 3 服务 + 11 电平控件且无渐变、工具按钮与 N/D/M/V 同步、多工具 Alt+点击删除与撤销、缩放工具条 9 按钮语义、撤销重做按钮、循环与 `L` 写偏好、末尾 / 开头按钮与 `End` / `Home`、播放 / 暂停 / 继续 / 停止与 `P` 提示、选择菜单条件 / 范围弹窗 / 存储恢复选区、轨道菜单增移改对齐、生成弹窗表单重建与生成节奏 120 添加音频轨、分析菜单与 BPM 120 写回、波形编辑器选区 / 包络 / 手绘 / 应用包络 / 应用绘制 / 清除、音频选区菜单、音频设置保存、分享音频弹窗、获取效果；帮助 / 关于更新到 0.6.0**；**v0.7 三组：① 多语言与设置中心（cycleLocale 中→EN→日→中：11 菜单、rail 标题、`html lang`、偏好 lang、侧栏标题、英文菜单与 7 组效果器分组；English 刷新持久化；`Ctrl+,` 开设置中心 9 分类、逐面板渲染无横向溢出与关键控件数；面板内切 EN 再回中文；外观 green / compact / 侧栏 340 持久化；编辑器 px120 / 行高 20 / 吸附 0.5 / MIDI 发声关闭并同步卷帘；重置缩放；音频录音增益 70 / 总音量 −2 联动工具条；引擎默认模型与导唱声音；插件重扫 9 个；导出 `pillowsinger_prefs.json` 与 7 条路径；关闭弹窗）；② AI Agent 面板与结构化动作（进程内 mock 模型 17902；未配 Key 发送报错；设置页保存 Base URL / 模型 / Key → 已配置 + 掩码尾 7890；测试连接 pong + Bearer；发送后 4 动作应用：BPM 96、+2 轨、3 音符 soft 唱法、音频轨 `_gain` 与当前素材、4 个动作胶囊、元信息含模型与 tokens；请求含动作规范与工程上下文；`Ctrl+Z` 一次整体撤销；纯文本回复不改工程；本地演示 +2 轨 / 110 BPM / 11 音符 / 3 胶囊并可撤销；清除 Key 恢复默认）；③ 新功能（效果器菜单 7 组 34 项含 6 新 op 且可滚动、压缩器弹窗 5 字段默认值；自动润色 52 音符全部微调且 Ctrl+Z 精确还原；三度和声新轨 −3 半音 / 声像 0.35 / 音量 −4 / 可撤销；自动伴奏 24 音符铺满 16 拍 / soft / −6 dB / 可撤销；工程统计弹窗含 BPM / 音域 / 调性 / 轨道明细并可关闭）**；**v0.8 最后一组 11 项：启动屏 5 步与跳过、工作区 modern/classic/minimal、时间码 4 格式循环、吸附开关与单位、竖向 L/R 电平表、插件管理器（统计 / 权限 / 冲突 / 试运行 / 重扫）**；**v0.9 最后一组 20 项（含 2 项编码器约束联动断言）：生成 2 声道 1.5 s 素材 → 音频工具面板动态渲染 FFmpeg 工坊（3 组 10 + 13 + 7 = 30 按钮、6 分析 + 全部运行、导出入口、文案含 30 项 / FFmpeg 9. / 71 种格式、7 组格式 chips 共 71 个且标题含编码器数）→ 停用滤镜 anlmdn 按钮带 `.ff-off` 与「停用」、面板说明含「已停用 1 项」/ 崩溃 / afftdn、点击只提示不停留弹窗 → 点 `ff_eq` 弹窗 18 滑块 + 6 预设 + 标题 + 65 Hz / 0.0 → 预设「摇滚」生效（4 / −1 / 3 / 0）→ 应用生成 `_ff_ff_eq` 素材、弹窗关闭、按钮仍 30 → `aecho` 弹窗 4 字段、改延迟 120 ms 应用后时长延长且仍 2 声道 → loudness 单项结果卡（Integrated / LUFS / True Peak / dBFS / Threshold）→ 全部运行 6 项 6 块 + 2 张 PNG（dataURL）+ 2 个下载按钮、文本含 EBU R128 / 平均电平 / 峰值 / 静音 → 下载 PNG 提示 → 转码导出弹窗 71 种格式 / 7 个 optgroup / 4 质量 / 8 采样率 / 3 声道 / 响度勾选 / 新格式齐全 → 切换 AMR-NB 校验约束提示与 6 档采样率禁用并回退自动 → 切换 aptX 校验 48 kHz 立体声提示 → 回 MP3 high + loudnorm 导出卡（大小 / 44100 Hz / 2 声道 / EBU R128 / 下载链接 200 / 弹窗关闭）→ 设置中心→引擎与合成：`#setHwDev` 7 选项（4 个 disabled 含「不能推理：」）、6 张 `.hw-dev` 卡 / 4 张不可用卡带「不能推理原因：」、NPU 卡含 AI Boost 与「没有 NPU 后端」、MPS 卡含 macOS、CUDA 卡含当前使用 / RTX / sm_120、优化徽标 cuDNN benchmark + TF32 矩阵/卷积、环境表含 PyTorch 2.7.1 / CUDA 12.8 / cuDNN / CPU 型号 / 不能推理的设备 → 「重新探测硬件」后 6 卡仍在并 toast → 界面切 CPU（偏好 / 选中 / engine.deviceId 均 cpu 且已加载，胶囊「引擎就绪 · CPU（CPU 推理）」，CPU 卡当前使用）→ 切回自动恢复 GPU 与胶囊；截图 `ui_v9_ffmpeg.png / ui_v9_ff_export.png / ui_v9_settings_hw.png`**） |
| `node tools/cdp_snap.mjs <url> <名称[::js]>…` | 快速截图 + 控制台错误检查 |
| `node tools/cdp_eval.mjs "<js>"` | 在运行中的页面里求值一段 JS（调试用） |
| `node tools/cdp_desktop_probe.mjs` | **桌面外壳探针**：连到运行中的 Tauri / WebView2 窗口（调试端口默认 9333，`PS_DESKTOP_CDP` 可改），验证 `isTauri` / 自绘标题栏 / `onDragDropEvent` / 拖放提示层，经真实 IPC 调用 `probe_paths`、`read_local_file`、`write_local_file`（中文路径与内容），以及 `handleDropPaths` 拖入模型文件夹 → 弹窗、拖入未知类型 → toast、`handlePaths('train-dataset')` 设目录 |

最近一次实测（v0.13.5 + 长按持续音修复 + 本地 TTS 接入 + 最近工程右键菜单 + 四首原创示例曲 + 试听合成器 + 单声部 / 换气标记 + 全局右键菜单 + 节拍器 / 录制倒数 + 两种录制模式，均 EXIT=0）：
- `tools/api_test.py`：**206 / 206** 通过（`work/api_metro_test.log`；在原 201 项之上新增 5 项：导出样本、文件信息、重命名保留扩展名、非工程扩展名安全拒绝、删除移入可恢复回收站；另将 TTS 工作检查断言改为「已安装 ok / 未安装 warn+建议」双态，避免本机装好 IndexTTS 后误判）。
- `tools/cdp_test_v3.mjs`：**332 / 332** 通过（`work/cdp_recmode_final.log`；在原 325 项之上新增 7 项：录制模式接口 / 设置面板两种模式与小节数 / 应用即生效并持久化、空轨按小节录制播放头推进与进度显示、到小节自动停止收尾、直接录制超过 1 小节仍继续与手动停止；原节拍器组 8 项：节拍器按钮 / 引擎排程接口、开关点亮与偏好持久化、设置面板 8 个控件与拍数 / 音色 / 音量 / 倒数开关应用生效、倒数启动与显示、倒数中取消、倒数走完自动触发录制回调；原 MIDI 录音项改为先关闭倒数验证传统即时路径）。页面错误仅两条预期 400（`/api/train/start` 非法参数用例、未配 Key 的 `/api/agent/chat`）。
- 本地 TTS 双路径已实测：① 未安装 / 服务未就绪时自动走 EdgeTTS 并生成可播放的 RIFF/WAVE（`work/tts_probe.json`）；② 部署完成后桥接服务在 RTX 5060 Ti 上加载 2.5 模型，`POST /api/tts/test` 返回 `engine=indextts / fallback=false`，`tools/check_local_guide.py` 完整导唱返回 `tts_engine=indextts / tts_voice=it25:voice_01 / fallback=false`。IndexTTS-2.5 权重与辅助模型位于 `E:/index-tts/checkpoints`，隔离环境安装脚本为 `tools/setup_indextts.py`。
- `PS_DESKTOP_CDP=9335 node tools/cdp_desktop_v13_probe.mjs`：**12 / 12** 通过（`work/desktop_recmode_probe.log`；桌面外壳 features / 28 动作改键 / 工作检查 11 项 / 审计面板 / 本地 TTS 面板，琴键长按持续发声与关工程释放，最近工程右键菜单 6 项动作与桌面端「显示目录 / 删除文件」可用，Tauri 外壳内打开《夜航线》48 音符 / 88 BPM，试听合成器 9 个控件与波形 / 亮度即时生效，单声部覆盖 / 卷帘右键菜单 / 换气标记接口，编排区轨道与侧栏的全局右键菜单，以及 Tauri 外壳内的节拍器按钮 / 倒数提示 / 点击声接口、录制模式进度条与按小节结束拍）。release exe 已重建（`src-tauri/target/release/pillowsinger-studio.exe`）。

历史实测（v0.11.0，均 EXIT=0）：
- `tools/api_test.py`：**188 / 188** 通过（版本断言 0.11.0；`/api/health` features 新增 `audioClipEdit / multichannelFx` 并保留 `vocalSynthAsset / audioEffectChain`；原 v0.10 多声道 4 声道 effect-chain 400 用例改为成功保留 4 声道；新增第 16 节「v0.11 音频剪辑 / 多声道效果链 / 音频轨片段渲染」8 项：1 / 6 / 8 声道上传后直接套 [混响, 压缩器] 效果链（声道数保留、时长 ≈0.8 s、ops/effects 记录、WAV 与源不同）；音频轨整段渲染基线（3.0 s 素材 → 3.12 s、info 含 source/channels/start/trimStart/trimEnd/offsetSamples）；trimStart=0.5 / trimEnd=2.0 裁剪切段（时长 ≈1.62 s、info 记录）；start=4 拍（bpm120 → 2 s 前导静音）+ 裁剪 0.5–1.5 s（时长 ≈3.12 s、offsetSamples=88200、stem 为 RIFF WAV）；非法字段规整（start=-3 / trimStart=-2.5 / trimEnd=99 → 0/0/3.0；倒置 2.0..0.2 → 2.0..2.02，时长 ≈0.14 s）；越界片段（声称 9 s 实际 3 s、trimStart=5）任务报错「音频轨片段为空」；4 声道音频轨 + 混响 / 压缩器 + 起点 2 拍 + 裁剪 0.5–1.5 s + 4 声道工程 → 混音 WAV 头 4 声道、时长 2.12 s、offsetSamples=44100；冷启动先等待后台引擎预热）。
- `tools/cdp_test_v3.mjs`：**249 / 249** 通过（启动 / 关于 / 帮助 / 设置关于 / 启动屏等项目版本断言更新到 0.11.0；菜单计数更新为 编辑 16 / 轨道 15 / 共 197 项；新增两组「v0.11 音频剪辑」10 项 +「v0.11 时间线音频片段」9 项 = 19 项：波形快捷剪辑栏 7 按钮顺序与剪贴板提示初始为空；拖选区 0.30–1.50 s → 裁剪到选区（`_裁剪选区`、≈1.20 s、ops=[trim]）；复制选区（`_选区` 剪贴板 ≈0.60 s、当前素材不变、#auClipInfo 显示名称与时长）；粘贴覆盖（`_粘贴`、≈1.20 s、ops=[insert_audio]）；删除选区（`_删除选区`、≈0.60 s）；静音选区（时长不变）；剪切（剪贴板 `_选区` ≈0.24 s、`_剪切` ≈0.36 s）；播放头拆分素材（`_A / _B` 各 ≈0.18 s）；Shift+点击波形定位播放头（≈0.09 s / 0.18 拍、选区不变）；区间操作弹窗自动按选区预填（#op_start / #op_end 与「已按波形选区」提示）；4 声道素材在音频工具添加混响并应用生成 `四声道测试_效果链` 保留 4 声道、无错误 toast；时间线：3 s 音频轨默认整段（buildProject 的 audio 含 start/trimStart/trimEnd/duration）；拖动片段中部移动起点 1 拍 + 撤销；拖右缘裁剪 trimEnd 2.75 s + 撤销；拖左缘同步 start 0.5 拍 / trimStart 0.25 s + 撤销；轨道菜单在播放头（1.0 s）拆分 → 原轨前段 trimEnd 1.0 s + `… · B` 轨（start 2 拍 / trimStart 1.0 s / trimEnd 3.0 s，新轨成为选中轨）+ 撤销；「恢复整段素材」重置 0/0/3.0；「替换当前轨素材」后片段自动重置为整段；截图 `ui_v11_wave_clip.png`、`ui_v11_timeline_clip.png`）。页面错误仅两条预期 400：`/api/train/start`（非法参数用例）与未配 Key 的 `/api/agent/chat`（用例）。

v0.10.0 实测记录（归档）：
- `tools/api_test.py`：**178 / 178** 通过（版本断言 0.10.0；`/api/health` features 新增 `vocalSynthAsset / audioEffectChain`；新增第 15 节「v0.10 AI 合成人声 → 音频素材 / 素材插件效果器链」11 项：`synth-vocal` 导唱 + `applyFx:false` 干声（返回 job_id / notes / applyFx / effects，素材 `ops=[导唱]`、`source.kind=ai-vocal / applyFx=false / effects=[]`、真实 RIFF WAV、source.layers / sr=44100 / peaks）；导唱 + 默认 `applyFx` 直接应用轨道效果链（`effects=[压缩器 Compressor, 混响 Reverb]`，旁通 delay 跳过，`ops=[导唱, 效果链：压缩器 Compressor → 混响 Reverb]`，成品与干声内容不同）；换声 svc + 效果链（`mode=svc / modelId=morevits-44k / ops[0]=换声`）；`synth-vocal` 错误（空音符 / 非人声轨 / 缺 track 400）；`effect-chain` 立体声素材 + 混响 / 延迟 / 旁通噪声门（新素材、时长不变、2 声道、`ops=effects=[混响 Reverb, 延迟 Delay]`、srcId / chainLen=3、输出与源不同）；AI 导唱干声素材直接套 [压缩器, 混响] 效果链成功（srcId=AI 人声 id）；`effect-chain` 错误路径（空链 / 全旁通 / 非效果器插件 / 未知插件 400 含「没有可用的效果器」，素材不存在 404，非法素材 ID 400，4 声道素材 400 提示拆分或转立体声，缺 chain 400））。
- `tools/cdp_test_v3.mjs`：**227 / 227** 通过（启动 / 启动屏 / 设置中心 / 关于弹窗 / 帮助弹窗版本与文案更新到 0.10.0，关于弹窗校验「AI 合成人声 → 音频素材与插件效果器链」；音频工具分组断言由 13 更新为 14 组；新增最后一组「v0.10 AI 合成人声 → 音频素材与素材效果器链」14 项：音频工具 `.audio-fx-group` 分组（9 个 effect 插件下拉，仅 effect、不含生成器 / 分析器、添加 / 清空 / 应用按钮与空链提示）；添加混响（4 个参数滑块）、滑块改 mix 0.28 → 0.5 并同步标签且不改变工程 dirty 标记；添加延迟为 [reverb, delay]；旁通 / 启用切换；上移 / 移除 / 重新添加；清空；应用效果链生成 `_效果链` 新素材（1.50 s / 2 声道、ops=effects=[混响 Reverb, 延迟 Delay]、srcId、chainLen=2、原素材保留、效果链保留、卡片显示处理记录、toast 与状态栏提示）；人声轨检查器 `#btnSynthVocal` 可见；弹窗标题 / 默认名 / 默认勾选直接应用轨道效果链（混响 Reverb）/ 说明文案；取消勾选并改名；干声合成（`ops=[导唱]`、`source.applyFx=false`、自动切到音频工具、toast 提示已存入、状态栏提示干声未套效果器）；带效果合成（`ops=[导唱, 效果链：混响 Reverb]`、`source.applyFx=true`、状态栏提示已应用轨道效果链、卡片显示处理记录）；随后对 AI 人声素材清空链 → 添加压缩器 → 应用生成 `_效果链` 新素材（ops=effects=[压缩器 Compressor]、srcId=AI 人声 id、chainLen=1、时长不变）；截图 `ui_v10_audio_fx.png`、`ui_v10_synth_vocal_modal.png`、`ui_v10_synth_vocal_modal2.png`、`ui_v10_ai_vocal_asset.png`、`ui_v10_audio_fx_result.png`）。页面错误仅两条预期 400：`/api/train/start`（非法参数用例）与未配 Key 的 `/api/agent/chat`（用例）。

历史实测（v0.9.0 + 全编码器扩展，均 EXIT=0）：
- `tools/api_test.py`：**167 / 167** 通过（版本断言 0.9.0；第 14 节「v0.9 FFmpeg 音频工坊 / 硬件兼容性与推理设备」36 项，见 §7 与 §10 上表）。本机实测要点：FFmpeg 9.0.2 (essentials) `capabilities.missingKeys == []`、与音频流交互的滤镜 164 个、目录 35 个关键滤镜全部可用、音频编码器 86 个；导出格式 **71 种 / 7 组 / 55 个不同编码器**全部自动档导出下载成功（WAV 16/24/32f/32/64f/U8/A-law/μ-law + ADPCM×3、AIFF×6、CAF×2、W64、AU×2、SoX、VOC、裸流 PCM×8、FLAC、WavPack、TTA、ALAC、MP3、MP2×2、AAC×2、AAC_MF、OGG、原生 Vorbis、Opus、原生 Opus、WMA×2、AMR-NB/WB、GSM、G.722、G.723.1、G.726/LE、Speex、SBC、aptX/HD、DFPWM、Nellymoser、AC-3×2、E-AC-3、DTS、TrueHD、MLP、SMPTE 302M、ADX、APM、Argo）；约束与自动档（AMR 8000 单声道、aptX 48000 立体声、Opus 48000、裸流 S16LE 44100/2ch、G.726 8000/1ch 2.0 s）与 400 错误提示全部通过；29 个可用滤镜默认参数处理成功；loudnorm 两遍输出 ≈ −16 LUFS；`spectrum` 1200×420 / `waves` 1200×240 PNG；硬件探测 `cuda:0`（RTX 5060 Ti 15.9 GB / sm_120）可用并选中，`cpu` 可用，xpu / mps / npu / directml 不可用且原因完整；切换 CPU ↔ auto 与不可用设备 400、偏好回退均通过。
- `tools/cdp_test_v3.mjs`：**213 / 213** 通过（启动断言 0.9.0、胶囊含 GPU 与 cuda:0、关于弹窗含「FFmpeg 音频工坊 / 30 个 FFmpeg 滤镜 / 硬件兼容性」、效果器菜单 10 组 64 项、分析菜单 10 项、设置关于 0.9.0；v0.9 最后一组 20 项见上表；新增校验：侧栏 71 个格式 chip / 7 组、弹窗 71 个 option 按 7 个 optgroup 分组且新格式齐全、AMR-NB 提示与 6 档采样率禁用回退、aptX 约束提示；截图 `ui_v9_ffmpeg.png`、`ui_v10_formats_panel.png`、`ui_v10_formats_dialog.png`、`ui_v9_ff_export.png`、`ui_v9_settings_hw.png`、`ui_v8…` 等）。页面错误仅两条预期 400：`/api/train/start`（非法参数用例）与未配 Key 的 `/api/agent/chat`（用例）。
- 说明：`anlmdn` 在实测中确认会随机触发 0xC0000005 / 0xC0000374 崩溃（换参数、采样率、声道、帧大小、单线程滤镜均无法稳定），因此以 `disabled` + 原因说明的方式停用，未从目录删除，便于日后 FFmpeg 修复后直接恢复。另有 10 个编码器实测不可用（见 §1G「未收录编码器及原因」）。

历史实测（v0.8.0，均 EXIT=0）：
- `tools/api_test.py`：**131 / 131** 通过（版本断言改为 0.8.0；新增第 13 节「v0.8 插件权限 / 类型 / 启动自检与冲突检测」10 项 + health 1 项：`/api/health` 含 v0.8 `features` 与 `pluginHealth`；`GET /api/plugins/permissions` 返回 7 项权限、默认权限与 3 种 kind；`POST /api/plugins/selfcheck` 11 个插件全部正常（`example_gain` effect、`example_sub` generator、`example_meter` analyzer 权限各自正确）；`POST /api/plugins/test` 三个示例试运行（gain 输出形状 `[22050, 2]` 峰值 0.4；sub 形状 `[22050, 2]`；meter 返回键含 `rms_db / stereo_corr`），不存在的插件 404；临时插件 12 个（`_mkplug` 写入 `plugins/` 并在 finally 清理）：重复 id（`tmpv8_dup_a/b`，`duplicate_id` 仅加载一次）、重复名称（`duplicate_name` 仅警告仍加载）、保留前缀 `_hidden`（`reserved_id`）、未知权限 `root.evil`、缺少必需权限、非法 kind `visualizer`、分析器缺 `analyze`、缺 `manifest.json`（警告跳过）、生成器缺 `apiVersion`（默认 1 警告 + 默认权限 `["dsp.write","log","params"]`）、缺必需 `fs.read` 的插件调用 `read_file` 正常读 `plugins/README.md`、未声明 `net` 的插件 `require('net')` 抛「未声明权限」——自检汇总 `total 23 / ok 15 / warn 2 / error 6 / conflicts 3 / loaded 16`，`work/plugin_boot.log` 含「插件自检完成」「[FAIL]」「[CONFLICT:duplicate_id]」「[WARN]」；finally 删除临时插件后自检恢复 11 个全正常）。
- `tools/cdp_test_v3.mjs`：**193 / 193** 通过（启动断言 0.8.0 且引擎胶囊含 `11 插件`；菜单总数 **158**：视图 26 / 工具 25；插件面板 11 个、重扫 toast「11 个」；关于 / 设置关于 0.8.0 + 新文案；新增最后一组「v0.8 启动屏 / 插件管理器 / 工作区 / 时间码 / 吸附 / 竖向电平」11 项：启动屏 5 步全 done 且 `splash.jpg` 加载成功、完成后 hidden、无背景渐变、重显截图后点 `#bootSkip` 立即结束；工作区 `minimal`（密度紧凑、检查器收起、Audacity 工具条隐藏、编排区 140 / 行高 38、偏好同步、toast）、`classic`（230 / 48）、`modern` 复原；点击 `#lblTime` 循环显示 `00:01.429 → 00h00m01.43s → 1.43 s → 63000 smp → 00:01.429` 且偏好 `clock`；吸附开关 on(0.25)→off(0.001)、卷帘下拉禁用、偏好 `snapOn:false`、关闭时改单位 0.125 自动重开并同步；`#vMeter` 2 柱 / 刻度 `0,-12,-24,-48` / 宽 44 / `updateVMeter(0.99,0.5)` 左红右绿；插件管理器 880px 弹窗 5 项统计、11 行全 `ok`、3 个试运行按钮、7 项权限清单、3 种 kind、冲突 0、无横向溢出，试运行 `example_meter` 输出含分析器结果，重扫 toast「插件自检完成：11 个」「正常 11」，截图 `ui_v8_plugin_manager.png`；插件与效果面板含自检摘要 / `work/plugin_boot.log` / 插件管理器入口；截图 `ui_v8_splash.png / ui_v8_plugins.png`）。页面错误仅两条预期 400：`/api/train/start`（非法参数用例）与未配 Key 的 `/api/agent/chat`（用例）。

历史实测（v0.7.0，均 EXIT=0）：
- `tools/api_test.py`：**121 / 121** 通过（版本断言改为 0.7.0；新增 2 项 health v0.7 字段与 6 个新 op 断言；第 12 节「v0.7 效果器扩展 / AI Agent」内置 `_MockLLM` 本地 HTTP 服务 17 项：compressor 压缩后 RMS 降到原来的 75% 以下且保持 2 声道；limiter 峰值 ≤ 0.505（约 −6 dBFS）；reverb 干湿 RMS 差 > 0.02；chorus_fx 差 > 0.03；vibrato_fx 单声道差 > 0.03；stereo_width 单声道输入输出为立体声且 L/R 相同、立体声 width=2 时 L/R 差 > 1.6 倍；GET `/api/agent/config` 返回 4 个预设且 `hasKey=false`；POST 保存 Key `sk-…abcd` 后仅见 `hasKey / keyMask`（尾 `abcd`），响应与 GET 均不含明文；chat 请求带 `Authorization: Bearer`、model、temperature、max_tokens，system 含动作规范 + 上下文 + 附加提示 + 中文规则，返回 `reply / actions(2) / usage / model / latencyMs`；掩码回传不覆盖真实 Key，新模型名生效；```json 代码块回复可解析出 `set_bpm 88`；纯文本回复 `actions=[]`；`/api/agent/test` 返回 pong；上游 401 透传为 400 且含 invalid api key；未配置 Key → 400「尚未配置」；`enabled=false` → 400「关闭」；finally 恢复默认配置并清除 Key）。
- `tools/cdp_test_v3.mjs`：**182 / 182** 通过（启动断言 0.7.0 / 10 个 rail 入口 / 关于弹窗 0.7.0 新文案；菜单数量断言更新为效果器 7 组 34 项、文件 12 / 编辑 15 / 视图 22 / 轨道 13 / 生成 9 / 分析 4 / 工具 24 / 帮助 2；旧「音频工具 28 项 6 组」断言更新为 34 项 7 组；新增 28 项分三组——多语言与设置中心、AI Agent 面板 / 结构化动作 / 本地演示、v0.7 新功能，详见下表）。

历史实测（v0.6.0，均 EXIT=0）：
- `tools/api_test.py`：**105 / 105** 通过（health 版本改为 0.6.0，新增生成器清单 / 参数结构与 `features.generate / waveEdit / audioRecord / audacityTools` 断言 2 项；第 11 节「v0.6 Audacity 生成器 / 波形包络与手绘」10 项：7 种生成器一次生成（静音 1.0 s / 锯齿 440 Hz 立体声 / Chirp 1.0 s / 粉红噪声 2 声道 / DTMF `123` 0.45 s / 节拍 120 BPM 1 小节 2.0 s / 拨弦 330 Hz）并校验时长 / 声道 / 峰值 / `ops=generate:<type>`；生成静音 WAV RMS 为 0；立体声音调左右声道都有信号；DTMF 0.45 s 且有声；节拍拍点有声、拍间静音；`envelope` 中段 0.08 增益使 0.9–1.1 s RMS 降到首尾的 17.6% 且保持 2 声道；`draw_wave` 在 1.0 s 处压低幅度到两侧的 25% 以下且保持 2 声道；拨弦单声道素材连续 `envelope + draw_wave` 组合 `ops` 顺序正确；非法生成类型返回 400「未知生成类型」）。
- `tools/cdp_test_v3.mjs`：**154 / 154** 通过（启动改为 0.6.0 / 11 菜单 / 70+ symbol；新增最后一组「v0.6 Audacity 工具栏」24 项：菜单栏 11 项顺序、7 运输按钮、Audacity 工具条 4 工具 / 9 缩放撤销 / 3 服务 / 11 电平控件 / 高 38px 纯色无渐变无溢出；11 菜单逐个展开均不溢出视口，效果器 6 组 28 项（692px 可滚动），文件 11 / 编辑 14 / 选择 11 / 视图 22 / 录音 7 / 轨道 12 / 生成 8 / 分析 3 / 工具 21 / 帮助 2 项；包络按钮与 `N/D/M/V` 快捷键同步高亮；多工具 Alt+点击音符 52 → 51 并 `Ctrl+Z` 恢复；缩放放大 96 → 117、缩小回 96、适配记录 `zoomPrev` 并记录状态、切换回到 96 / 行高 16；选区适配宽 / 高 / 缩放到选区三个按钮生效；撤销 / 重做按钮完成删除 → 撤销 → 重做 → 撤销；循环按钮与 `L` 写偏好；跳到末尾 49 拍 / `End` 一致、回到开头 / `Home` 归零；播放 → 暂停（`paused=true` 按钮高亮）→ 继续 → 停止，未播放按 `P` 提示；选择菜单播放头之后 / 之前 / 范围弹窗 2–6 拍 / 存储 / 恢复选区全部匹配；轨道菜单加轨、上移、下移、上一轨、下一轨、静音、重命名「改名测试轨」、对齐到播放头 2.0 拍并撤销回 0；生成弹窗 7 类型切换（音调 → 节奏）表单重建，生成「节奏120」4.0 s / 1 声道 / `generate:rhythm` 并自动添加音频轨；分析菜单出峰值 / RMS 面板，检测 BPM 120 写回工程；波形编辑器拖选 0.8–2.4 s 选区、3 个包络折点（中间 1.5）、5 个手绘点，应用包络生成 `_envelope`（0.0–4.0 s 不变、折点清空），再手绘 4 点应用绘制生成 `_draw_wave`，清除按钮清空选区与折点；音频选区菜单整段 / 0→1.00 s / 1.00→4.00 s / 清除；音频设置弹窗 9 个控件、测试音状态、保存 −3 dB / 增益 65 并同步工具条滑块与偏好；分享音频弹窗与获取效果 9 个效果器 0 失败；帮助弹窗新增 4 段说明与 ≥ 28 个 kbd，关于弹窗 0.6.0 与 v0.6 特性）。
- 说明：测试日志中唯一的 `400 /api/train/start` 是「训练面板非法参数校验」既有用例故意触发的请求，非前端异常。

桌面封装实测（v0.11.0 · 2026-12-16，生产构建 `--features tauri/custom-protocol`）：
- `src-tauri/Cargo.toml` 与 `tauri.conf.json` 版本升至 0.11.0 后重新 `cargo build --release --features tauri/custom-protocol`（1 分 15 秒增量，exe 9,432,576 字节，内嵌最新前端资源与桌面启动页 v0.11.0）。
- 真实 `pillowsinger-studio.exe` + WebView2（调试端口 9335）启动，桌面外壳探针 `tools/cdp_desktop_probe.mjs` **8 / 8** 通过（`work/desktop_probe_v6.log`；isTauri / body.tauri、自绘窗口按钮、核心 API、`probe_paths` / `read_local_file` / `write_local_file` IPC 往返、`handlePaths` 训练目录、拖入模型文件夹弹原生导入窗、不支持类型 toast、前端桥接）；`/api/health` 返回 `version=0.11.0 / engine.loaded=True / deviceId=cuda:0 / features.audioClipEdit=True / multichannelFx=True / vocalSynthAsset=True / audioEffectChain=True / ffmpegFormats=71`。

历史桌面封装实测（v0.10.0 · 2026-12-16，生产构建 `--features tauri/custom-protocol`）：
- `src-tauri/Cargo.toml` 与 `tauri.conf.json` 版本升至 0.10.0 后重新 `cargo build --release --features tauri/custom-protocol`（1 分 15 秒增量，exe 9,427,456 字节，内嵌最新前端资源与桌面启动页 v0.10.0）。
- 真实 `pillowsinger-studio.exe` + WebView2（调试端口 9335）启动，桌面外壳探针 `tools/cdp_desktop_probe.mjs` **8 / 8** 通过（`work/desktop_probe_v5.log`；isTauri / body.tauri、自绘窗口按钮、核心 API、`probe_paths` / `read_local_file` / `write_local_file` IPC 往返、`handlePaths` 训练目录、拖入模型文件夹弹原生导入窗、不支持类型 toast、前端桥接）；`/api/health` 返回 `version=0.10.0 / engine.loaded=True / deviceId=cuda:0 / features.vocalSynthAsset=True / audioEffectChain=True / ffmpegFormats=71`。

历史桌面封装实测（v0.9.0 · 2026-12-16，生产构建 `--features tauri/custom-protocol`）：
- 冷启动（无后端在运行）：`splash` 在 **28 ms** 出现，展示原版启动图 + 5 步进度；工作台在 **12.0 s** 以就绪状态打开（含外壳拉起 Python 后端、载入 MiaoOut 音色模型），页内 `#bootSplash` 未再出现（截图 `work/ui_v11_splash.png`、`work/ui_v11_desktop.png`）。
- `tools/cdp_desktop_probe.mjs`：**8 / 8**（生产版自定义命令 ACL 放行：`probe_paths` / `read_local_file` / `write_local_file` 正常往返；`isTauri:true`、`body.tauri`、引擎就绪）。
- 桌面快捷方式启动（`os.startfile` 快捷方式，16 秒后检查）：`pillowsinger-studio.exe` 运行中、7865 正常、`/api/health` 返回 `version=0.9.0 / engine.loaded=True / deviceId=cuda:0 / model=MiaoOut`，无浏览器进程被拉起。
- 强制结束测试：`taskkill /F` 杀掉 `pillowsinger-studio.exe` 后 7865 立即释放、无 Python 残留（Job 对象生效）。
- `apps/icons` 与 exe 资源图标已换为侧脸版猫娘封装图标（16–256 全尺寸 `icon.ico`，exe 约 9.2 MB）。

历史实测（v0.5.0）：
- `tools/api_test.py`：**93 / 93** 通过（新增第 10 节「v0.5 唱法 / 长音 / 倚音 / 转音 / 滑音 / yi 音」11 项 + health 1 项：`/api/health` 版本 0.5.0、14 种唱法预设与技巧枚举、`features.styles/vocalTech/yi`；`/api/sing` 戏腔 + 全部技巧（乱填的越界参数被规整、非法子字段被丢弃）渲染完成，`info.style=opera`、`style_label=戏腔`、`tech={sustain:1,grace:1,run:1,slide:1,yi:1}`，yi 延展使导唱时长 > 5.0 s（无延展约 4.38 s），WAV 有效；非法唱法 `not-a-style` 回退 `pop`；`/api/render` 双轨工程（戏腔主唱带长音/倚音/转音/滑音/yi，第二轨非法唱法 `???`）渲染完成，`layers.style=opera / pop`、`guide.style=opera`、`guide.tech` 五类各 1、导唱时长 ≥ 2.1 s（无延展约 1.9 s）、回退轨 `guide.style=pop`、混音 WAV 有效）。
- `tools/cdp_test_v3.mjs`：**130 / 130** 通过（启动版本改为 0.5.0；新增最后一组「v0.5 唱法 / 演唱技巧 / 面板拖拽」19 项：14 种预设渲染进 `#selStyle` 默认 pop 带说明；切戏腔后 `style=opera`、说明更新、`timeline.badgeList` 含 `唱法·戏腔`、卷帘标题含 `唱法：戏腔`；切到「音符」标签选中音符显示技巧区汇总「无」；选「尾音下滑」自动套用 3 半音 / 180 ms；依次设置长音枣核 + 复倚音↑3/90 ms + 转音↑5级/2 半音/50% + 尾音下滑 4 半音/200 ms + yi 音 400 ms 后音符字段、`noteTechLabels` 5 项与汇总文字全部一致且子项启用；`buildProject` / `serializeDoc`（version 5）/ `sanitizeDoc` 往返保留 `style` 与五类技巧、快照恢复；时间线/卷帘重绘无异常、`_techCompact` 输出五类标签；「清除全部技巧」清空字段与汇总、`Ctrl+Z` 恢复；初始布局 300/296/162/44 且三条分隔条可见；真实鼠标拖拽侧栏分隔条 +90 → 390px、检查器 −70 → 约 366px、编排区分隔条 +60 → 约 222px 且写入 `pillowsinger.ui.v3` 偏好、拖拽后清除 `resizing`；双击三条分隔条恢复默认；行高按钮 +2 次 → 52（画布 51）写入偏好、−3 次 → 40（画布 39）；视图菜单含四项新增动作，点「重置面板尺寸」恢复 300/296/162/44；`Ctrl+=` 96 → 约 117、`Ctrl+-` 回落、`Ctrl+0` 重置 96 / 行高 16；帮助弹窗含 14 种唱法、演唱技巧、分隔条与缩放快捷键（22+ 个 kbd 徽标）；关于弹窗显示 0.5.0 与「14 种唱法」且可关闭）。

历史实测（v0.4.0）：
- `tools/api_test.py`：**81 / 81** 通过（新增第 9 节「v0.4 多声道 · 合唱 · 卡农」：4 声道 WAV 上传返回 `channels=4`；`audio/analyze` 返回声道数；12 项扩展效果链在 4 声道素材上执行后仍保留 4 声道；区间编辑（删除 / 静音 / 增益 / 插入静音 / 插入素材）时长正确；`split-channels` 4 声道 → 4 个单声道素材、`join-channels` 4 个单声道 → 4 声道素材；`/api/chorus/voices` 同种子确定性、手动 `voices` 保留；渲染工程（合唱 ×3 + 卡农 ×2 + 片段声道 + 虚拟位置 + 4 声道素材）返回 `channels=4 / multichannel / stereo`，下载项声道 WAV 4 / FLAC 4 / MP3 2，混音 WAV 头确为 4 声道、FLAC 头 `fLaC`，2 声道工程折叠版为 2 声道，渲染信息 `layers.parts=2 / chorus=3 / canon=true`；另单独验证合唱声部指定 CH4 只进 CH4、片段区间覆盖声道进入 CH3）。
- `tools/cdp_test_v3.mjs`：**111 / 111** 通过（新增最后一组「v0.4 合唱卡农与多声道」14 项：控件齐全且默认收起；开启合唱默认 4 声部并自动展开联动区；声部数 5；重新随机改变种子与声部；联动收起 / 展开；逐声部调节 八度 +1 / 音分 12 / 延迟 30 ms / 声道 3 / 增益 -2 / 声像 0.4 写入模型并摘要显示；卡农 3 声部 / 1.5 拍 / +5 半音与 `canonParts` 公式；轨道八度按钮 +1→+2→+1；表情 80% / 空间 X=0.5 / Y=0.4 / 声道 CH2；片段声道添加（2–6 拍）与编辑为 2–8 拍 / CH4 / -3 dB；`buildProject` 字段与存档往返；试听声部层 15 层含 0/1.5/3 拍延迟与 +12/+17 移调；28 项音频操作 6 组与插入素材 / 回声 / 高低音弹窗参数、拆分 / 合并声道按钮；CC 面板 31 目标、恢复默认 18 项、CC77→八度 +2、CC74→空间 X=1、CC71→混响 50%、CC94→卡农音程 +24、CC91→母带音量、CC7→音量 +24）。
- v0.3.2 的桌面端回归仍保持通过：`tools/cdp_desktop_probe.mjs` **8 / 8**（真实 `pillowsinger-studio.exe` + WebView2，`--remote-debugging-port=9335`）；外壳自检 `selftest.json` 往返正确。
- `tools/cdp_desktop_probe.mjs`（真实 `pillowsinger-studio.exe` + WebView2，`--remote-debugging-port=9335`）：**8 / 8** 通过；日志确认 `isTauri:true`、`__TAURI__` 全局键含 `core/event/webviewWindow/window`、`body.tauri`、引擎就绪「MiaoOut 14000 步 · 9 插件」；另验证命令行参数 `pillowsinger-studio.exe 路径测试工程_abcdef12.psproj` 启动后工程标题/轨道回填，以及第二次启动（单实例）携带另一 `.psproj` 时已运行窗口切换为该工程。
- 桌面外壳自检（`PS_SELFTEST=...`、默认无任何 WebView2 环境变量启动）输出 `[ps] 前端已连通（take_project_arg）` 与前端诊断 JSON，`selftest.json` 中 `probe_paths` / `read_local_file` / `write_local_file` 往返正确。

桌面探针复现步骤（在 `E:\PillowSinger`）：
```bash
# 1) 后端已在 7865 运行（或直接让外壳自己拉起）
# 2) 带调试端口启动桌面外壳（--no-sandbox 会被外壳自动追加）
WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=9335 --remote-allow-origins=*" \
  ./src-tauri/target/release/pillowsinger-studio.exe &
# 3) 准备探测目录 work/tmp_desktop_probe（含 config.json / note.txt / 拖放.wav）后运行
PS_DESKTOP_CDP=9335 node tools/cdp_desktop_probe.mjs
# 可选：外壳自检（把 Rust 命令结果写到目录下 selftest.json 并打印前端诊断）
PS_SELFTEST="E:/PillowSinger/work/tmp_desktop_probe" ./src-tauri/target/release/pillowsinger-studio.exe
```

CDP 测试前置：后端运行在 7865；无头 Chrome 运行在 9222：

```bash
"/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --remote-debugging-port=9222 \
  --user-data-dir=E:/PillowSinger/work/chrome_prof --window-size=1440,900 --no-first-run --disable-gpu \
  --autoplay-policy=no-user-gesture-required
```

---

## 11. 限制与说明

- 轨道上限 16 条、单轨音符上限 600 个；合唱最多 12 声部（主唱 + 11 个扰动声部）；卡农最多 6 声部；嵌套片段声道单轨最多 64 段；项目输出声道 1–8。工程自动保存依赖 WebView / 浏览器本地存储，清理站点数据会丢失未另存为文件的工程。
- MP3 / OGG / Opus / M4A 编码只支持立体声：多声道工程导出这些格式时会额外生成「立体声折叠版」；需要真正多声道请选 WAV 或 FLAC。
- 导唱使用 edge-tts，需要联网；离线时仍可对**音频轨**与已有导唱缓存做混音、效果、导出。
- 人声转录需要干声里至少有 3 个可识别歌词 token；纯哼唱 / 纯器乐会被拒绝并提示「没有识别到歌词」。
- 训练面板只负责提交与监控任务，实际训练耗时取决于步数与数据量；取消后已保存检查点仍可导出。
- Tauri 外壳需要本机安装 WebView2 与 MSVC 构建工具（`cargo build --release` 首次编译约数分钟）；未构建时使用浏览器模式也可用（系统原生对话框与真实路径拖放仅在桌面端生效，浏览器回退为 `<input type=file>` 与 HTML5 拖放）。
- 桌面外壳默认给 WebView2 追加 `--no-sandbox`（仅加载本机 127.0.0.1 页面，换取受限环境下的可用性）；如需沙箱可设 `PS_WEBVIEW_SANDBOX=1`（若在受限环境里出现空白窗口，说明沙箱无法初始化，请去掉该变量）。
- 无边框窗口在 Windows 上最大化时任务栏遮挡行为由 WebView2 / Tauri 版本决定，可在 `tauri.conf.json` 调整窗口参数。
- 唱法与演唱技巧在导唱（guide / WORLD）阶段生效：它们改变的是导唱波形的颤音、包络、音高轨迹、频谱与气声；换声 / 编曲引擎以该波形为源，不会重新生成「一字多音」的歌词分段。yi 音属于同音符尾部的元音延展（延长发声时长），不是新增歌词音符；单音符叠加多项技巧时，总延展时长受限（导唱整体上限 240 秒）。
- 面板宽度 / 编排区高度 / 轨道行高只保存在浏览器 / WebView 本机偏好中（不写入 `.psproj` 工程文件）；小窗口（≤1560 px）下服务按钮文字自动收起，(≤1240 px) Audacity 工具条可横向滚动。
- v0.6 的「Audacity 风格」为菜单结构、运输按钮、工具条按钮与核心工具（生成 / 包络 / 绘制 / 选区 / 缩放 / 电平表）的等价实现，不等于完整移植 Audacity 的全部效果器（Nyquist / LV2 / VST 等）。波形编辑的包络 / 手绘点只作用于当前素材并生成新素材，撤销走素材版本（最近素材切换），不进入工程级撤销栈；手绘 / 包络每次应用后折点清空。
- 麦克风录制需要浏览器 / WebView 授予麦克风权限（本机 127.0.0.1 属安全上下文）；无麦克风或无权限时录制按钮只弹提示不报错。循环播放仅在播放到末尾时自动回到第 0 拍继续（不做选区间循环）。
- **v0.7 AI Agent**：API Key 以明文保存在本机 `work/agent_config.json`（服务只监听 127.0.0.1，接口只回掩码），请勿把该文件提交或分享；对话历史只保留在当前页面内存中，刷新后清空（配置与 Key 持久化）；Agent 只能执行上述 17 种白名单动作，不能改插件代码或访问本机文件；模型需具备较好的 JSON 指令遵循能力，回复不是合法 JSON 时仅显示文本不改工程；是否可用、效果与计费取决于所选模型服务商，部分模型不支持 `max_tokens` 时后端会自动去掉重试；`generate_audio` 生成与 `audio_op` 处理在本地完成，不需要额外联网。
- **v0.7 多语言**：翻译覆盖界面文案（菜单、面板、设置中心、Agent 面板、效果器分组与操作名、主要提示与状态）；插件自带的名称 / 描述、后端错误原文、生成器参数标签、部分长说明弹窗与用户工程数据保持原文（中文）；新增文案若未在 `app/i18n.js` 中登记会回退为中文原文。
- **v0.7 设置中心**：部分偏好（如界面语言、强调色、密度）即时生效；默认吸附 / 默认模型 / 导唱声音等在点击「应用」后生效；「重置全部偏好」需手动刷新页面；「导出偏好设置」不包含 API Key。
- **v0.8 插件管理器与权限**：权限是「协作式守卫」—— 插件与后端同进程运行在 Python 解释器里，`ctx` 的 `require` / `read_file` 越界检查 / `write_temp` 路径清洗 / `request` 协议限制会拒绝未声明或越权调用，但无法阻止插件代码直接 `import os` 操作文件系统或自行联网；请只安装可信来源的自定义插件（当前没有签名校验）。`generator` / `analyzer` 插件目前可在插件管理器中试运行并通过 `/api/plugins/test` 调用，前端尚未把自定义生成器接入「生成」菜单或把自定义分析器接入音频分析结果面板（内置 7 种生成器与 34 项分析 / 处理不受影响）。
- **v0.8 启动屏 / 工作区 / 时间码 / 吸附**：启动屏最长等待引擎 15 秒（超时后直接进入主界面），随时可点「跳过启动动画」；`minimal` 工作区只隐藏 Audacity 工具条并收起检查器，不会修改工程内容；工作区、时间码格式与吸附开关只保存在本机偏好（`pillowsinger.ui.v3`），不写入 `.psproj`；关闭吸附后卷帘拖动按 0.001 拍自由定位，此时 `← →` 微移同样按吸附值处理。

---

*PillowSinger Studio v0.8.0 · 由 Yxpilow 与 AI 协作开发 · AGPL-3.0*
