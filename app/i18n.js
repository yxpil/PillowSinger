/* PillowSinger Studio v0.7 · 多语言（简体中文 / English / 日本語）
 * 约定：I18n.t(中文原文, vars) 返回当前语言文本；未翻译的条目回落到英文（ja）或中文。
 * 菜单 / 面板用中文原文作 key，保证动作 id 与 data-* 属性不随语言变化。 */
(() => {
  'use strict';

  const LOCALES = [
    { id: 'zh-CN', label: '简体中文', short: '中' },
    { id: 'en-US', label: 'English', short: 'EN' },
    { id: 'ja-JP', label: '日本語', short: '日' },
  ];

  const EN = {
    // ---- 菜单名
    '文件': 'File', '编辑': 'Edit', '选择': 'Select', '视图': 'View', '录音': 'Record', '轨道': 'Track',
    '生成': 'Generate', '效果器': 'Effects', '分析': 'Analyze', '工具': 'Tools', '帮助': 'Help',
    // ---- 文件
    '新建工程': 'New Project', '打开工程 (.psproj)…': 'Open Project (.psproj)…', '保存工程': 'Save Project',
    '工程另存为压缩包 (.psproj)…': 'Save Project As (.psproj)…', '重命名工程…': 'Rename Project…',
    '导入 MIDI…': 'Import MIDI…', '导出当前轨 MIDI': 'Export Current Track MIDI', '导入音频…': 'Import Audio…',
    '导入音色模型 / .PLNP…': 'Import Voice Model / .PLNP…', '导出专辑…': 'Export Album…', '导出混音设置…': 'Export Mix Settings…',
    '设置中心…': 'Settings Center…',
    // ---- 编辑
    '撤销': 'Undo', '重做': 'Redo', '全选音符（当前轨）': 'Select All Notes (Track)', '删除所选音符': 'Delete Selected Notes',
    '添加人声轨': 'Add Vocal Track', '添加音频轨': 'Add Audio Track', '复制当前轨': 'Duplicate Track', '删除当前轨': 'Delete Track',
    '逐字填词（歌词框 → 音符）': 'Fill Lyrics (box → notes)', '填入「啦」': 'Fill with “La”',
    '合唱联动（展开 / 收起声部调节）': 'Chorus Link (expand / collapse voices)', '添加片段声道（播放头起 4 拍）': 'Add Segment Channel (4 beats from playhead)',
    '音频设置（输入 / 输出设备）…': 'Audio Setup (input / output devices)…', '获取效果（重新扫描插件）…': 'Get Effects (rescan plugins)…',
    '自动润色（人性化时值与力度）': 'Auto Humanize (timing & velocity)', '自动伴奏（生成和弦伴奏轨）': 'Auto Accompaniment (chord track)',
    // ---- 选择
    '取消选择': 'Deselect', '选择播放头之后的音符': 'Select Notes After Playhead', '选择播放头之前的音符': 'Select Notes Before Playhead',
    '按时间范围选择…': 'Select by Time Range…', '存储选区': 'Store Selection', '恢复选区': 'Recall Selection',
    '音频选区：开始 → 播放头': 'Audio Selection: Start → Playhead', '音频选区：播放头 → 结束': 'Audio Selection: Playhead → End',
    '音频选区：整段素材': 'Audio Selection: Whole Clip', '清除音频选区': 'Clear Audio Selection',
    // ---- 视图
    '显示 / 隐藏侧栏': 'Toggle Sidebar', '显示 / 隐藏检查器': 'Toggle Inspector', '折叠 / 展开编排区': 'Collapse / Expand Arrangement',
    '横向放大': 'Zoom In (Horizontal)', '横向缩小': 'Zoom Out (Horizontal)', '纵向放大': 'Zoom In (Vertical)', '纵向缩小': 'Zoom Out (Vertical)',
    '缩放到选区': 'Zoom to Selection', '缩放切换': 'Zoom Toggle', '缩放到适配': 'Zoom to Fit', '选区适配宽度': 'Fit Selection Width',
    '选区适配高度': 'Fit Selection Height', '轨道行高放大': 'Increase Track Height', '轨道行高缩小': 'Decrease Track Height',
    '重置缩放': 'Reset Zoom', '重置面板尺寸': 'Reset Panel Sizes', '选择工具': 'Select Tool', '包络工具': 'Envelope Tool',
    '绘制工具': 'Draw Tool', '多工具': 'Multi-Tool', '画笔工具': 'Pencil Tool', '橡皮工具': 'Eraser Tool',
    // ---- 录音
    '开始 / 停止音频录制（麦克风）': 'Start / Stop Audio Recording (Mic)', '录制 MIDI（当前人声轨）': 'Record MIDI (current vocal track)',
    '停止': 'Stop', '循环播放（开关）': 'Loop Playback (toggle)', '音频设置（输入 / 输出设备、采样率）…': 'Audio Setup (devices, sample rate)…',
    '麦克风电平监听（开关）': 'Mic Monitoring (toggle)', '生成测试音（440 Hz）': 'Play Test Tone (440 Hz)',
    // ---- 轨道
    '重命名轨道…': 'Rename Track…', '上移轨道': 'Move Track Up', '下移轨道': 'Move Track Down', '选择上一轨': 'Previous Track',
    '选择下一轨': 'Next Track', '静音当前轨': 'Mute Track', '独奏当前轨': 'Solo Track', '对齐到播放头（首个音符移到播放头）': 'Align to Playhead (first note to playhead)',
    '生成三度和声轨': 'Create Third-Harmony Track', '按播放头切分片段音频': 'Split Clip at Playhead',
    // ---- 生成
    '静音 Silence…': 'Silence…', '音调 Tone…': 'Tone…', 'Chirp 扫频…': 'Chirp Sweep…', '噪声 Noise…': 'Noise…',
    'DTMF 双音…': 'DTMF Dial Tones…', '节拍节奏…': 'Rhythm Clicks…', '拨弦 Pluck…': 'Pluck…', '生成并添加为新音频轨…': 'Generate and Add as New Audio Track…',
    // ---- 分析
    '分析当前音频素材': 'Analyze Current Audio Clip', '检测 BPM 并写入工程': 'Detect BPM and Apply to Project', '在侧栏查看分析结果': 'Show Analysis in Sidebar',
    '工程统计（音符 / 音域 / 调性）': 'Project Statistics (notes / range / key)',
    // ---- 工具
    '合成并试听': 'Render & Audition', '播放 / 暂停': 'Play / Pause', '暂停 / 继续': 'Pause / Resume', '回到开头': 'Go to Start', '跳到末尾': 'Go to End',
    'MIDI 录音': 'MIDI Record', '音频录制（麦克风）': 'Audio Recording (Mic)', '音频设置…': 'Audio Setup…', '分享音频…': 'Share Audio…',
    '获取效果…': 'Get Effects…', '音色模型…': 'Voice Models…', '插件与效果…': 'Plugins & Effects…', '音频工具…': 'Audio Tools…',
    '人声转录…': 'Vocal Transcription…', '训练音色…': 'Train Voice…', '专辑导出…': 'Album Export…', 'MIDI 控制与 CC 映射…': 'MIDI Control & CC Mapping…',
    'AI Agent 助手…': 'AI Agent Assistant…', '切换界面语言（中 / EN / 日本語）': 'Switch Language (中文 / EN / 日本語)',
    // ---- 帮助
    '快捷键与使用说明': 'Shortcuts & Guide', '关于 PillowSinger Studio': 'About PillowSinger Studio',
    // ---- 面板标题
    '音色模型': 'Voice Models', '插件与效果': 'Plugins & Effects', '音频工具': 'Audio Tools', '人声转录': 'Vocal Transcription',
    '训练音色': 'Train Voice', '专辑导出': 'Album Export', 'MIDI 控制': 'MIDI Control', 'AI Agent': 'AI Agent',
    // ---- 工具条提示
    '暂停 / 继续 (P)': 'Pause / Resume (P)', '播放 / 暂停 (空格)': 'Play / Pause (Space)', '停止': 'Stop',
    '跳到开头 (Home)': 'Skip to Start (Home)', '跳到末尾 (End)': 'Skip to End (End)', '循环播放：播放到末尾后回到开头继续': 'Loop: restart from start at end',
    'MIDI 录音（麦克风音频录制见 Audacity 工具条红色圆点）': 'MIDI Record (mic recording is the red dot on the Audacity bar)',
    'Audacity 工具：选择 / 包络 / 绘制 / 多工具': 'Audacity tools: Select / Envelope / Draw / Multi-Tool',
    '选择工具 (V)': 'Select Tool (V)', '包络工具 (N)：在音频波形上拖动绘制音量包络折点': 'Envelope Tool (N): click/drag gain points on the waveform',
    '绘制工具 (D)：在音频波形上按住拖动手绘幅度': 'Draw Tool (D): hold and drag to draw waveform amplitude',
    '多工具 (M)：选择 / 移动 / 框选，Alt+点击音符删除': 'Multi-Tool (M): select / move / box-select; Alt+click deletes a note',
    'Audacity 缩放工具条': 'Audacity zoom toolbar', '放大 (Ctrl+=)': 'Zoom In (Ctrl+=)', '缩小 (Ctrl+-)': 'Zoom Out (Ctrl+-)',
    '缩放到选区：横向 + 纵向适配选中的音符': 'Zoom to Selection: fit selected notes in both axes',
    '缩放切换：在适配全部与上次缩放之间切换': 'Zoom Toggle: switch between fit-all and last zoom',
    '缩放到适配：完整显示整个工程': 'Zoom to Fit: show the whole project', '选区适配宽度（横向铺满选区）': 'Fit selection width',
    '选区适配高度（纵向铺满选中音符音域）': 'Fit selection height', '撤销 (Ctrl+Z)': 'Undo (Ctrl+Z)', '重做 (Ctrl+Y)': 'Redo (Ctrl+Y)',
    '音频设置：输出 / 输入设备、采样率、缓冲延迟与测试音': 'Audio Setup: output/input devices, sample rate, latency, test tone',
    '分享音频：合成混音并生成下载链接 / 本机路径': 'Share Audio: render mix and get download links / local paths',
    '获取效果：重新扫描插件目录并打开插件与效果面板': 'Get Effects: rescan plugins and open Plugins & Effects',
    '音频设置': 'Audio Setup', '分享音频': 'Share Audio', '获取效果': 'Get Effects',
    '编排': 'Arrangement', '人声轨': 'Vocal', '音频轨': 'Audio', '小节': 'Bar', '吸附': 'Snap', '换气': 'Breath',
    '轨道': 'Track', '音符': 'Notes', '混音导出': 'Mix & Export', '收起侧栏': 'Collapse sidebar',
    '拖动调整侧栏宽度（双击恢复默认）': 'Drag to resize sidebar (double-click to reset)',
    '拖动调整检查器宽度（双击恢复默认）': 'Drag to resize inspector (double-click to reset)',
    '拖动调整编排区高度（双击恢复默认）': 'Drag to resize arrangement height (double-click to reset)',
    '最小化': 'Minimize', '最大化': 'Maximize', '关闭': 'Close', '未命名工程': 'Untitled Project', '已保存': 'Saved',
    '试听音量': 'Monitor Volume', '拍号': 'Time Signature', '速度 BPM': 'Tempo BPM', '全局移调（半音）': 'Global Transpose (semitones)',
    '导出设置': 'Export Settings', '合成并试听 (Ctrl+Enter)': 'Render and audition (Ctrl+Enter)', '合成': 'Render', '导出': 'Export',
    '移调': 'Transpose', '轨道名称': 'Track Name', '音色模型': 'Voice Models', '合成方式': 'Synthesis Mode', '导唱声音': 'Guide Voice',
    '唱法': 'Singing Style', '颤音': 'Vibrato', '自动换气': 'Auto Breath', '呼吸强度': 'Breath Amount', '呼吸时长': 'Breath Length',
    '在播放头加换气': 'Add breath at playhead', '清空手动': 'Clear manual', '开启': 'Enable', '合唱（虚拟歌手团）': 'Chorus (virtual singers)',
    '合唱联动': 'Chorus Link', '声部数': 'Voices', '重新随机': 'Reseed', '音分扰动': 'Detune (cents)', '先后延迟': 'Stagger Delay',
    '抖动': 'Jitter', '音量扰动': 'Gain Variation', '声像展开': 'Stereo Spread', '卡农（多声部轮唱）': 'Canon (rounds)', '卡农声部': 'Canon Parts',
    '进入间隔': 'Entry Interval', '音程': 'Interval', '衰减': 'Attenuation', '轨道参数': 'Track Parameters', '八度': 'Octave',
    '表情': 'Expression', '声道': 'Channel', '音量': 'Volume', '声像': 'Pan', '空间 X': 'Space X', '空间 Y': 'Space Y',
    '片段声道': 'Segment Channels', '＋ 添加片段': '+ Add segment', '静音': 'Mute', '独奏': 'Solo', '复制': 'Duplicate', '删除': 'Delete',
    '效果链': 'Effect Chain', '添加': 'Add', '替换音频素材…': 'Replace audio clip…', '歌词（粘贴整段，逐字填到音符）': 'Lyrics (paste, fill per note)',
    '逐字填词': 'Fill Lyrics', '选中音符': 'Selected Notes', '音高': 'Pitch', '音名': 'Note Name', '起点 (拍)': 'Start (beats)',
    '时长 (拍)': 'Duration (beats)', '力度': 'Velocity', '拼音': 'Pinyin', '演唱技巧': 'Vocal Techniques', '长音': 'Sustain',
    '倚音': 'Grace Note', '倚音方向': 'Grace Direction', '倚音半音': 'Grace Semitones', '倚音时长 ms': 'Grace ms', '转音': 'Run',
    '转音级数': 'Run Steps', '每步半音': 'Semitones / Step', '转音占比': 'Run Fraction', '滑音': 'Slide', '滑音半音': 'Slide Semitones',
    '滑音时长 ms': 'Slide ms', 'yi 音': 'Yi Vowel', 'yi 时长 ms': 'Yi ms', '清除全部技巧': 'Clear All Techniques',
    '导出格式': 'Export Formats', '项目声道': 'Project Channels', '输出声道': 'Output Channels', '母带': 'Master', '总音量': 'Master Volume',
    '母带效果链': 'Master Effect Chain', '合成混音并试听': 'Render Mix & Audition', '取消': 'Cancel', '确定': 'OK', '应用': 'Apply',
    '保存': 'Save', '关闭': 'Close', '刷新': 'Refresh', '重置': 'Reset', '测试连接': 'Test Connection', '发送': 'Send',
    // ---- 设置中心
    '设置中心': 'Settings Center', '通用': 'General', '外观': 'Appearance', '音频': 'Audio', '引擎与合成': 'Engine & Synthesis',
    '编辑器': 'Editor', '插件': 'Plugins', '存储与路径': 'Storage & Paths', '关于': 'About',
    '界面语言': 'Interface Language', '默认工具': 'Default Tool', '默认吸附': 'Default Snap', '删除前确认': 'Confirm before delete',
    '强调色': 'Accent Color', '界面密度': 'Interface Density', '紧凑': 'Compact', '舒适': 'Comfortable', '标准': 'Standard',
    '侧栏宽度': 'Sidebar Width', '检查器宽度': 'Inspector Width', '编排区高度': 'Arrangement Height', '轨道行高': 'Track Row Height',
    '恢复默认尺寸': 'Reset Panel Sizes', '输出设备': 'Output Device', '输入设备': 'Input Device', '系统默认': 'System Default',
    '录音增益': 'Recording Gain', '测试音（440 Hz）': 'Test Tone (440 Hz)', '采样率': 'Sample Rate', '重新枚举设备': 'Refresh Devices',
    '默认音色模型': 'Default Voice Model', '默认合成方式': 'Default Synthesis Mode', '导唱声音': 'Guide Voice', '默认唱法': 'Default Style',
    '横向缩放默认值': 'Default Horizontal Zoom', '纵向缩放默认值': 'Default Vertical Zoom', 'MIDI 发声': 'MIDI Sound', 'MIDI 量化': 'MIDI Quantize',
    '重置缩放': 'Reset Zoom', '插件目录': 'Plugin Folder', '重新扫描插件': 'Rescan Plugins', '已加载插件': 'Loaded Plugins',
    'AI Agent 设置': 'AI Agent Settings', '启用 AI Agent': 'Enable AI Agent', '接口地址 Base URL': 'API Base URL', 'API Key': 'API Key',
    '模型 Model': 'Model', '温度 Temperature': 'Temperature', '最大输出 Tokens': 'Max Output Tokens', '附加系统提示': 'Extra System Prompt',
    '测试连接': 'Test Connection', '保存 AI 配置': 'Save AI Config', '清除 Key': 'Clear Key', '未配置': 'Not configured',
    '已配置': 'Configured', '打开 AI Agent 面板': 'Open AI Agent Panel', 'Key 只保存在本机 work/agent_config.json，不会上传到别处。': 'The key is stored only locally in work/agent_config.json.',
    '导出偏好设置': 'Export Preferences', '重置全部偏好（需刷新页面）': 'Reset All Preferences (reloads page)', '运行环境与版本': 'Runtime & Version',
    // ---- AI Agent 面板
    'AI Agent 编曲助手': 'AI Agent Arranger', '快速指令': 'Quick Prompts', '对话记录': 'Conversation', '发送消息给 Agent…（Enter 发送，Shift+Enter 换行）': 'Message the Agent… (Enter to send, Shift+Enter for newline)',
    '还没有对话。填写 OpenAI Key 后即可让 Agent 修改与谱写工程，或点击上方快速指令。': 'No messages yet. Configure an OpenAI key to let the Agent edit and compose your project, or try a quick prompt above.',
    '本地演示：C 大调旋律 + 节奏': 'Local demo: C-major melody + rhythm', '打开设置填写 Key': 'Open settings to enter key',
    '尚未配置大模型 Key。到「设置中心 → AI Agent」填入 OpenAI Key（或兼容接口）即可开始。': 'No LLM key configured. Go to Settings Center → AI Agent and enter an OpenAI key (or compatible endpoint).',
    '清空对话': 'Clear Chat', 'Agent 正在思考…': 'Agent is thinking…',
    // ---- 效果器分组与操作
    '基础': 'Basic', '声道': 'Channels', '时间 / 音高': 'Time / Pitch', '滤波 / 音色': 'Filter / Tone', '修复': 'Repair',
    '区间编辑': 'Range Editing', '动态 / 空间': 'Dynamics / Space',
    '裁剪': 'Trim', '淡入淡出': 'Fade In/Out', '增益': 'Gain', '峰值归一': 'Peak Normalize', '响度归一': 'Loudness Normalize',
    '反转': 'Reverse', '静音裁剪': 'Trim Silence', '反相': 'Invert', '转单声道': 'To Mono', '转立体声': 'To Stereo', '变速': 'Change Tempo',
    '变调': 'Pitch Shift', '颤音 Tremolo': 'Tremolo', '回声 Echo': 'Echo', '高通': 'High-Pass', '低通': 'Low-Pass', '带通': 'Band-Pass',
    '陷波': 'Notch', '低音 / 高音': 'Bass / Treble', '失真': 'Distortion', '虚拟位置': 'Virtual Position', '降噪': 'Noise Reduction',
    '去爆音': 'Declick', '删除区间': 'Delete Range', '静音区间': 'Silence Range', '选区增益': 'Gain Range', '插入静音': 'Insert Silence',
    '插入 / 混入素材': 'Insert / Mix Audio', '压缩器': 'Compressor', '限幅器': 'Limiter', '混响': 'Reverb', '合唱效果': 'Chorus',
    '立体声宽度': 'Stereo Width', '音高颤动 Vibrato': 'Vibrato (Pitch)',
    // ---- 常见状态 / 消息
    '就绪': 'Ready', '就绪 · 空格播放 / Ctrl+Enter 合成 / 左侧切换面板': 'Ready · Space to play / Ctrl+Enter to render / switch panels on the left',
    '没有在播放，无法暂停': 'Not playing — cannot pause', '已暂停': 'Paused', '继续播放': 'Resumed',
    '已停止': 'Stopped', '已取消选择': 'Selection cleared', '正在处理音频…': 'Processing audio…', '处理完成': 'Done',
    '设备枚举失败': 'Device enumeration failed', '加载中…': 'Loading…',
    '新建工程': 'New Project', '重命名工程': 'Rename Project', '打开设置': 'Open Settings',
    // ---- v0.7 新增
    '自动润色（人性化时值与力度）': 'Auto Humanize (timing & velocity)', '自动伴奏（生成和弦伴奏轨）': 'Auto Accompaniment (chord track)',
    '工程统计（音符 / 音域 / 调性）': 'Project Statistics (notes / range / key)', '生成三度和声轨': 'Create Third-Harmony Track',
    '写一段轻快的 8 小节旋律（C 大调，新建人声轨）': 'Write a bright 8-bar melody (C major, new vocal track)',
    '把工程速度改为 100 BPM，并自动润色当前轨': 'Set tempo to 100 BPM and humanize current track',
    '为当前旋律生成三度和声并新建轨道': 'Add a third-harmony track for the current melody',
    '生成 120 BPM 节奏点击并添加为音频轨': 'Generate 120 BPM rhythm clicks as an audio track',
    '分析工程并给出编曲建议': 'Analyze the project and suggest arrangement ideas',
    '已按本地模板创建 C 大调旋律轨与节奏音频轨（无需联网、不需要 Key；可 Ctrl+Z 撤销）。': 'Created a C-major melody track and a rhythm audio track from the local template (offline, no key needed; Ctrl+Z to undo).',
    '显示': 'Show', '打开设置填写 Key': 'Open settings to enter key', '本地演示：C 大调旋律 + 节奏': 'Local demo: C-major melody + rhythm',
    'Agent 正在思考…': 'Agent is thinking…', '发送消息给 Agent…（Enter 发送，Shift+Enter 换行）': 'Message the Agent… (Enter to send, Shift+Enter for newline)',
    '还没有对话。填写 OpenAI Key 后即可让 Agent 修改与谱写工程，或点击上方快速指令。': 'No messages yet. Configure an OpenAI key to let the Agent edit and compose your project, or try a quick prompt above.',
    '已配置': 'Configured', '未配置': 'Not configured',
    '界面语言 / 默认吸附 / 确认选项。所有偏好保存在本机浏览器存储中，不上传。': 'Language / default snap / confirmation. All preferences are stored locally and never uploaded.',
    '平面纯色界面（无渐变）：强调色、密度与面板尺寸。': 'Flat solid-color UI (no gradients): accent color, density and panel sizes.',
    '输出 / 输入设备、母带总音量、录音增益与测试音。设备列表来自浏览器 enumerateDevices（需要麦克风权限才会显示完整名称）。': 'Output / input devices, master volume, recording gain and test tone. Device list comes from enumerateDevices (full names need mic permission).',
    '新建人声轨时使用的默认音色模型与导唱声音；以及当前引擎 / 环境状态。': 'Default voice model & guide voice for new vocal tracks, plus current engine / environment status.',
    '钢琴卷帘缩放、吸附与 MIDI 输入行为。': 'Piano-roll zoom, snap and MIDI input behavior.',
    '接入 OpenAI 或任何兼容 /chat/completions 接口的大模型，让 Agent 通过结构化动作编辑、谱写与润色工程。Key 只保存在本机 work/agent_config.json，不会上传到别处。': 'Connect OpenAI or any /chat/completions-compatible LLM so the Agent can edit, compose and refine the project through structured actions. The key is stored only in local work/agent_config.json.',
    '所有工程、音频素材、渲染与插件目录都在本机项目根目录内，不会写入系统盘用户目录。': 'Projects, audio clips, renders and plugins all live under the local project root — nothing is written to the system user folder.',
    '多轨歌声合成工作站': 'Multi-track Singing Synthesis Workstation', '支持语言': 'Languages', '功能特性': 'Features',
    '按模型类型自动': 'Auto by model type', '界面语言': 'Interface Language',
    '导出偏好设置': 'Export Preferences', '重置全部偏好（需刷新页面）': 'Reset All Preferences (reloads page)', '测试与工具': 'Test & Tools',
    '语言与交互': 'Language & Interaction', '主题': 'Theme', '布局尺寸': 'Layout Sizes', '语言与交互': 'Language & Interaction',
    '例如：你是一位擅长华语流行的编曲师…': 'e.g. You are an arranger specializing in Mandopop…',
    '尚未加载插件。': 'No plugins loaded.', '统计': 'Statistics', '工程': 'Project', '音域': 'Range', '调性': 'Key', '轨道明细': 'Track Details',
    'MIPIIL / MOREVits 编曲 · 导唱 · 换声 · VITS / so-vits-svc 音色 · 14 种唱法与长音 / 倚音 / 转音 / 滑音 / yi 音 · 合唱团与卡农多声部 · 多声道空间混音 · 插件化效果器 · 人声转录 · 训练与 .PLNP 音色包 · 专辑导出 · Audacity 风格 11 菜单工具条 / 音频生成器 / 波形包络与手绘 / 麦克风录制与电平表': 'MIPIIL / MOREVits arrangement · guide vocal · voice conversion · VITS / so-vits-svc voices · 14 styles with sustain / grace / run / slide / yi · chorus & canon · multichannel spatial mix · plugin effects · transcription · training & .PLNP · album export · Audacity-style 11 menus & toolbar / generators / waveform envelope & draw / mic recording & meters',
  };

  const JA = {
    '文件': 'ファイル', '编辑': '編集', '选择': '選択', '视图': '表示', '录音': '録音', '轨道': 'トラック',
    '生成': '生成', '效果器': 'エフェクト', '分析': '解析', '工具': 'ツール', '帮助': 'ヘルプ',
    '新建工程': '新規プロジェクト', '打开工程 (.psproj)…': 'プロジェクトを開く (.psproj)…', '保存工程': 'プロジェクトを保存',
    '工程另存为压缩包 (.psproj)…': '別名で保存 (.psproj)…', '重命名工程…': 'プロジェクト名を変更…', '导入 MIDI…': 'MIDI を読み込み…',
    '导出当前轨 MIDI': '現在のトラックを MIDI 出力', '导入音频…': '音声を読み込み…', '导入音色模型 / .PLNP…': '音色モデル / .PLNP を読み込み…',
    '导出专辑…': 'アルバムを出力…', '导出混音设置…': 'ミックス出力設定…', '设置中心…': '設定センター…',
    '撤销': '元に戻す', '重做': 'やり直し', '全选音符（当前轨）': '全ての音符を選択（現在のトラック）', '删除所选音符': '選択した音符を削除',
    '添加人声轨': 'ボーカルトラックを追加', '添加音频轨': 'オーディオトラックを追加', '复制当前轨': 'トラックを複製', '删除当前轨': 'トラックを削除',
    '逐字填词（歌词框 → 音符）': '歌詞を割り当て（入力欄 → 音符）', '填入「啦」': '「ラ」を填入', '音频设置（输入 / 输出设备）…': 'オーディオ設定…',
    '获取效果（重新扫描插件）…': 'エフェクトを取得（プラグイン再スキャン）…', '取消选择': '選択を解除', '选择播放头之后的音符': '再生位置より後の音符を選択',
    '选择播放头之前的音符': '再生位置より前の音符を選択', '按时间范围选择…': '時間範囲で選択…', '存储选区': '選択範囲を保存', '恢复选区': '選択範囲を復元',
    '显示 / 隐藏侧栏': 'サイドバーを表示 / 非表示', '显示 / 隐藏检查器': 'インスペクタを表示 / 非表示', '重置缩放': 'ズームをリセット',
    '选择工具': '選択ツール', '包络工具': 'エンベロープツール', '绘制工具': '描画ツール', '多工具': 'マルチツール', '画笔工具': 'ペンツール', '橡皮工具': '消しゴムツール',
    '停止': '停止', '循环播放（开关）': 'ループ再生（切替）', '音频设置…': 'オーディオ設定…', '分享音频…': '音声を共有…', '获取效果…': 'エフェクトを取得…',
    '音色模型…': '音色モデル…', '插件与效果…': 'プラグインとエフェクト…', '音频工具…': 'オーディオツール…', '人声转录…': 'ボーカル文字起こし…',
    '训练音色…': '音色をトレーニング…', '专辑导出…': 'アルバム出力…', 'MIDI 控制与 CC 映射…': 'MIDI コントロールと CC マッピング…',
    'AI Agent 助手…': 'AI Agent アシスタント…', '快捷键与使用说明': 'ショートカットと使い方', '关于 PillowSinger Studio': 'PillowSinger Studio について',
    '音色模型': '音色モデル', '插件与效果': 'プラグインとエフェクト', '音频工具': 'オーディオツール', '人声转录': 'ボーカル文字起こし',
    '训练音色': '音色トレーニング', '专辑导出': 'アルバム出力', 'MIDI 控制': 'MIDI コントロール', 'AI Agent': 'AI Agent',
    '音频设置': 'オーディオ設定', '分享音频': '音声を共有', '获取效果': 'エフェクトを取得', '编排': 'アレンジ', '人声轨': 'ボーカル', '音频轨': 'オーディオ',
    '轨道': 'トラック', '音符': '音符', '混音导出': 'ミックス出力', '未命名工程': '無題のプロジェクト', '已保存': '保存済み', '合成': 'レンダリング', '导出': '出力',
    '设置中心': '設定センター', '通用': '一般', '外观': '外観', '音频': 'オーディオ', '引擎与合成': 'エンジンと合成', '编辑器': 'エディタ', '插件': 'プラグイン',
    '存储与路径': '保存先とパス', '关于': 'このアプリについて', '界面语言': '表示言語', '默认工具': '既定のツール', '默认吸附': '既定のスナップ',
    '删除前确认': '削除前に確認', '强调色': 'アクセントカラー', '界面密度': '表示密度', '紧凑': 'コンパクト', '舒适': 'ゆったり', '标准': '標準',
    '侧栏宽度': 'サイドバー幅', '检查器宽度': 'インスペクタ幅', '编排区高度': 'アレンジ領域の高さ', '轨道行高': 'トラック行の高さ',
    '恢复默认尺寸': '既定のサイズに戻す', '输出设备': '出力デバイス', '输入设备': '入力デバイス', '系统默认': 'システム既定', '录音增益': '録音ゲイン',
    '测试音（440 Hz）': 'テスト音（440 Hz）', '采样率': 'サンプルレート', '重新枚举设备': 'デバイスを再取得', '默认音色模型': '既定の音色モデル',
    '默认合成方式': '既定の合成方式', '导唱声音': 'ガイド音声', '默认唱法': '既定の歌唱スタイル', '测试连接': '接続テスト', '保存': '保存', '关闭': '閉じる',
    '应用': '適用', '取消': 'キャンセル', '确定': 'OK', '刷新': '更新', '重置': 'リセット', '发送': '送信',
    'AI Agent 编曲助手': 'AI Agent アレンジアシスタント', '快速指令': 'クイック指示', '对话记录': '会話履歴', '清空对话': '会話をクリア',
    '启用 AI Agent': 'AI Agent を有効化', '接口地址 Base URL': 'API Base URL', '模型 Model': 'モデル Model', '温度 Temperature': '温度 Temperature',
    '最大输出 Tokens': '最大出力 Tokens', '附加系统提示': '追加システムプロンプト', '保存 AI 配置': 'AI 設定を保存', '清除 Key': 'Key を消去',
    '未配置': '未設定', '已配置': '設定済み', '打开 AI Agent 面板': 'AI Agent パネルを開く', '基础': '基本', '声道': 'チャンネル',
    '时间 / 音高': '時間 / ピッチ', '滤波 / 音色': 'フィルタ / 音色', '修复': '修復', '区间编辑': '区間編集', '动态 / 空间': 'ダイナミクス / 空間',
    '已暂停': '一時停止中', '继续播放': '再開', '已停止': '停止しました', '就绪': '準備完了', '没有在播放，无法暂停': '再生していないため一時停止できません',
    '压缩器': 'コンプレッサー', '限幅器': 'リミッター', '混响': 'リバーブ', '合唱效果': 'コーラス', '立体声宽度': 'ステレオ幅', '音高颤动 Vibrato': 'ビブラート',
  };

  Object.assign(JA, {
    '自动润色（人性化时值与力度）': '自動ヒューマナイズ', '自动伴奏（生成和弦伴奏轨）': '自動伴奏（コード進行トラック）', '工程统计（音符 / 音域 / 调性）': 'プロジェクト統計（音符 / 音域 / 調性）',
    '生成三度和声轨': '三度和声トラックを作成', '写一段轻快的 8 小节旋律（C 大调，新建人声轨）': '明るい 8 小節のメロディ（C メジャー、新規ボーカルトラック）',
    '把工程速度改为 100 BPM，并自动润色当前轨': 'テンポを 100 BPM にして現在のトラックをヒューマナイズ',
    '为当前旋律生成三度和声并新建轨道': '現在のメロディに三度和声トラックを追加', '生成 120 BPM 节奏点击并添加为音频轨': '120 BPM のリズムクリックを生成してオーディオトラックに追加',
    '分析工程并给出编曲建议': 'プロジェクトを分析してアレンジの提案', '显示': '表示', '打开设置填写 Key': '設定で Key を入力',
    '本地演示：C 大调旋律 + 节奏': 'ローカルデモ：C メジャーのメロディ + リズム', 'Agent 正在思考…': 'Agent が思考中…', '已配置': '設定済み', '未配置': '未設定',
    '界面语言': '表示言語', '发送': '送信', '清空对话': '会話をクリア',
  });

  Object.assign(EN, {
  "正在初始化…": "Initializing…",
  "准备就绪": "Ready",
  "偏好与界面已载入": "Preferences & UI loaded",
  "未连接本地服务（稍后自动重试）": "Local service not connected (retrying)",
  "校验清单 / 权限 / 入口 / 冲突…": "Checking manifests / permissions / entry points / conflicts…",
  "发现插件冲突：": "Plugin conflict detected: ",
  "插件列表不可用": "Plugin list unavailable",
  "加载音色模型…": "Loading voice model…",
  "加载失败：": "Load failed: ",
  "模型仍在加载，已先行进入": "Model still loading — continuing",
  "就绪": "Ready",
  "工作区": "Workspace",
  "现代": "Modern",
  "经典": "Classic",
  "精简": "Minimal",
  "工作区布局": "Workspace layout",
  "时:分.毫秒": "hh:mm.mmm",
  "时h分m秒s": "hh:mm:ss.ss",
  "秒": "Seconds",
  "采样": "Samples",
  "时间码格式": "Timecode format",
  "点击切换时间码格式（时间码 / 时h分m秒s / 秒 / 采样）": "Click to cycle timecode format (clock / hms / seconds / samples)",
  "切换时间码格式（时:分.毫秒 / 时h分m秒s / 秒 / 采样）": "Cycle timecode format (clock / hms / seconds / samples)",
  "吸附开关": "Snap toggle",
  "吸附单位": "Snap grid",
  "吸附开关与吸附单位": "Snap toggle & grid",
  "吸附开关（开启 / 关闭）": "Snap on / off",
  "吸附单位（1 / 1/2 / 1/4 / 1/8 拍）": "Snap grid (1 / 1/2 / 1/4 / 1/8 beat)",
  "关闭（自由移动）": "Off (free move)",
  "自由移动": "Free move",
  "单位": "grid unit",
  "插件管理器": "Plugin Manager",
  "插件管理器…": "Plugin Manager…",
  "插件管理器（自检 / 权限 / 冲突）…": "Plugin Manager (self-check / permissions / conflicts)…",
  "正在读取插件自检结果…": "Loading plugin self-check results…",
  "插件总数": "Plugins",
  "正常": "OK",
  "警告": "Warnings",
  "失败": "Failed",
  "冲突": "Conflicts",
  "重新扫描并自检": "Rescan & Self-check",
  "打开「插件与效果」面板": "Open Plugins & Effects panel",
  "已加载": "Loaded",
  "自检耗时": "Self-check time",
  "冲突检测": "Conflict detection",
  "插件列表与加载状态": "Plugins & load status",
  "尚未加载插件。": "No plugins loaded yet.",
  "试运行": "Test run",
  "未加载": "Not loaded",
  "参数": "params",
  "插件权限清单": "Plugin permissions",
  "权限说明：效果器必需 dsp.read + dsp.write；生成器必需 dsp.write；分析器必需 dsp.read。未声明的权限在运行时调用受保护接口（ctx.request / ctx.read_file / ctx.write_temp）会抛出 PermissionError。": "Permission rules: effects require dsp.read + dsp.write; generators require dsp.write; analyzers require dsp.read. Calling protected helpers (ctx.request / ctx.read_file / ctx.write_temp) without declaring the permission raises PermissionError at runtime.",
  "插件类型（入口函数）": "Plugin kinds (entry points)",
  "内置": "Built-in",
  "扩展": "Extension",
  "启动自检": "Startup self-check",
  "启动自检：修改插件后点「重新扫描插件目录」即可热加载并重新检测冲突。": "Startup self-check runs on boot; click Rescan after editing plugins to hot-reload and re-check conflicts.",
  "生成器": "Generator",
  "分析器": "Analyzer",
  "读取输入音频（效果器 process 的 audio、分析器 analyze 的 audio）": "Read input audio (effect process audio / analyzer analyze audio)",
  "输出音频（效果器 / 生成器返回 numpy 数组）": "Output audio (effect / generator returns a numpy array)",
  "接收界面传入的可调参数 params": "Receive user-tunable params",
  "只读项目目录内的文件（经 ctx.read_file，禁止越界路径）": "Read files inside the project directory via ctx.read_file (no path traversal)",
  "读写插件专属临时目录 work/plugin_tmp/<id>（经 ctx.write_temp / ctx.tmpdir）": "Read/write the plugin temp dir work/plugin_tmp/<id> via ctx.write_temp / ctx.tmpdir",
  "发起网络请求（经 ctx.request / ctx.require('net')）": "Make network requests via ctx.request / ctx.require('net')",
  "写调试日志（经 ctx.log）": "Write debug logs via ctx.log",
  "插件自检完成：": "Plugin self-check finished: ",
  "插件自检失败：": "Plugin self-check failed: "
});
  Object.assign(JA, {
  "正在初始化…": "初期化中…",
  "准备就绪": "準備完了",
  "偏好与界面已载入": "設定と UI を読み込みました",
  "未连接本地服务（稍后自动重试）": "ローカルサービスに未接続（後で再試行）",
  "校验清单 / 权限 / 入口 / 冲突…": "マニフェスト / 権限 / エントリ / 競合を検証中…",
  "发现插件冲突：": "プラグイン競合を検出：",
  "插件列表不可用": "プラグイン一覧を取得できません",
  "加载音色模型…": "音色モデルを読み込み中…",
  "加载失败：": "読み込み失敗：",
  "模型仍在加载，已先行进入": "モデルは読み込み中です（先に進みます）",
  "就绪": "準備完了",
  "工作区": "ワークスペース",
  "现代": "モダン",
  "经典": "クラシック",
  "精简": "シンプル",
  "工作区布局": "ワークスペース",
  "时:分.毫秒": "時:分.ミリ秒",
  "时h分m秒s": "時h分m秒s",
  "秒": "秒",
  "采样": "サンプル",
  "时间码格式": "タイムコード形式",
  "点击切换时间码格式（时间码 / 时h分m秒s / 秒 / 采样）": "クリックでタイムコード形式を切替（タイムコード / 時h分m秒s / 秒 / サンプル）",
  "切换时间码格式（时:分.毫秒 / 时h分m秒s / 秒 / 采样）": "タイムコード形式を切替（時:分.ミリ秒 / 時h分m秒s / 秒 / サンプル）",
  "吸附开关": "スナップ切替",
  "吸附单位": "スナップ単位",
  "吸附开关与吸附单位": "スナップ切替と単位",
  "吸附开关（开启 / 关闭）": "スナップ ON / OFF",
  "吸附单位（1 / 1/2 / 1/4 / 1/8 拍）": "スナップ単位（1 / 1/2 / 1/4 / 1/8 拍）",
  "关闭（自由移动）": "OFF（自由移動）",
  "自由移动": "自由移動",
  "单位": "単位",
  "插件管理器": "プラグインマネージャー",
  "插件管理器…": "プラグインマネージャー…",
  "插件管理器（自检 / 权限 / 冲突）…": "プラグインマネージャー（自己診断 / 権限 / 競合）…",
  "正在读取插件自检结果…": "プラグイン自己診断結果を読み込み中…",
  "插件总数": "プラグイン数",
  "正常": "正常",
  "警告": "警告",
  "失败": "失敗",
  "冲突": "競合",
  "重新扫描并自检": "再スキャンして自己診断",
  "打开「插件与效果」面板": "「プラグインとエフェクト」を開く",
  "已加载": "読込済",
  "自检耗时": "自己診断時間",
  "冲突检测": "競合検出",
  "插件列表与加载状态": "プラグイン一覧と読み込み状態",
  "尚未加载插件。": "プラグインはまだありません。",
  "试运行": "試運転",
  "未加载": "未読込",
  "参数": "パラメータ",
  "插件权限清单": "プラグイン権限一覧",
  "插件类型（入口函数）": "プラグイン種別（エントリ関数）",
  "内置": "内蔵",
  "扩展": "拡張",
  "启动自检": "起動時自己診断",
  "生成器": "ジェネレーター",
  "分析器": "アナライザー",
  "插件自检完成：": "プラグイン自己診断完了：",
  "插件自检失败：": "プラグイン自己診断に失敗："
});

  // ---- v0.9：FFmpeg 音频工坊 / 推理设备
  Object.assign(EN, {
    'FFmpeg 响度 / 动态': 'FFmpeg Loudness / Dynamics',
    'FFmpeg 音色 / 空间': 'FFmpeg Tone / Space',
    'FFmpeg 时间 / 修复': 'FFmpeg Time / Restore',
    'FFmpeg 分析 / 频谱图': 'FFmpeg Analysis / Spectrogram',
    '推理设备（换声引擎 / 硬件兼容性）': 'Inference Device (Voice Engine / Hardware Compatibility)',
    '推理设备': 'Inference Device',
    '切换换声推理设备后，引擎会卸载旧模型并在下次使用时加载到新设备；GPU 初始化失败或显存不足时会自动回退 CPU。不能推理的设备已在下方列出具体原因。':
      'Switching the inference device unloads the old model and loads it on the new device next time it is used; the engine falls back to CPU automatically if GPU init fails or VRAM runs out. Devices that cannot run inference are listed below with the exact reason.',
    '已应用的推理优化': 'Applied Inference Optimizations',
    '重新探测硬件': 'Probe Hardware Again',
    'FFmpeg 音频工坊 · 滤镜处理': 'FFmpeg Audio Lab · Filter Processing',
    'FFmpeg · 深度分析 / 频谱图': 'FFmpeg · Deep Analysis / Spectrogram',
    'FFmpeg · 多格式转码导出': 'FFmpeg · Multi-format Transcode Export',
  });
  Object.assign(JA, {
    'FFmpeg 响度 / 动态': 'FFmpeg ラウドネス / ダイナミクス',
    'FFmpeg 音色 / 空间': 'FFmpeg 音色 / 空間',
    'FFmpeg 时间 / 修复': 'FFmpeg 時間 / 修復',
    'FFmpeg 分析 / 频谱图': 'FFmpeg 解析 / スペクトログラム',
    '推理设备（换声引擎 / 硬件兼容性）': '推論デバイス（声質変換エンジン / ハードウェア互換性）',
    '推理设备': '推論デバイス',
    '切换换声推理设备后，引擎会卸载旧模型并在下次使用时加载到新设备；GPU 初始化失败或显存不足时会自动回退 CPU。不能推理的设备已在下方列出具体原因。':
      '推論デバイスを切り替えると旧モデルを解放し、次回使用時に新しいデバイスへ読み込みます。GPU 初期化失敗や VRAM 不足時は自動的に CPU へフォールバックします。推論できないデバイスは理由を下に明記しています。',
    '已应用的推理优化': '適用済みの推論最適化',
    '重新探测硬件': 'ハードウェアを再検出',
    'FFmpeg 音频工坊 · 滤镜处理': 'FFmpeg オーディオ工房 · フィルター処理',
    'FFmpeg · 深度分析 / 频谱图': 'FFmpeg · 詳細解析 / スペクトログラム',
    'FFmpeg · 多格式转码导出': 'FFmpeg · 多形式トランスコード書き出し',
  });

  // ---- v0.12：欢迎页（未选择页面）/ 图标按钮 aria / 关闭工程
  const EN_V12 = {
    '关闭工程（返回欢迎页）': 'Close Project (back to Home)',
    '未打开工程': 'No Project Open',
    '请先新建或打开工程': 'Create or open a project first',
    '欢迎使用 PillowSinger Studio · 新建或打开工程开始': 'Welcome to PillowSinger Studio · Create or open a project to begin',
    '已关闭工程，返回欢迎页': 'Project closed · back to Home',
    '多轨歌声合成工作站 · 编曲 / 剪辑 / AI 合成人声 / 插件效果器 / FFmpeg 音频工坊': 'Multitrack singing workstation · Arrangement / Editing / AI vocals / Plugin effects / FFmpeg audio suite',
    '设置': 'Settings', '帮助': 'Help',
    '设置中心 (Ctrl+,)': 'Settings Center (Ctrl+,)', '快捷键与使用说明': 'Shortcuts & Guide',
    '新建工程 (Ctrl+N)': 'New Project (Ctrl+N)', '空白工程或示例旋律，可设置名称与速度': 'Blank project or demo melody, with name and tempo',
    '打开工程…': 'Open Project…', '打开工程 (.psproj)… (Ctrl+O)': 'Open Project (.psproj)… (Ctrl+O)',
    '选择 .psproj 工程压缩包或旧版 .json 工程文件': 'Choose a .psproj archive or a legacy .json project',
    '示例模板': 'Example Templates', '一键体验不同编曲形态': 'One-click demo arrangements',
    '也可以把 .psproj / 音频 / MIDI 直接拖进窗口：工程立即打开，音频与 MIDI 自动新建工程并加入轨道。': 'Drop a .psproj / audio / MIDI file anywhere: projects open instantly; with no project open, audio & MIDI create one and add tracks.',
    '最近工程': 'Recent Projects', '清空列表': 'Clear List',
    '还没有最近工程': 'No recent projects yet', '新建或打开工程后，会自动出现在这里，下次启动可一键继续。': 'Projects you create or open show up here, ready to reopen on next launch.',
    '磁盘自动保存 · 可恢复': 'Disk autosave · recoverable', '磁盘自动保存 · 比本机记录更新': 'Disk autosave · newer than local record',
    '从磁盘自动保存恢复（断电 / 崩溃保护）': 'Recover from disk autosave (power-loss / crash protection)',
    '从列表移除': 'Remove from list', '打开工程：': 'Open project: ', '打开示例：': 'Open example: ',
    '未打开工程 · 新建 / 打开工程后开始编辑（Ctrl+N 新建 · Ctrl+O 打开）': 'No project open · Create or open a project to start (Ctrl+N new · Ctrl+O open)',
    '本地服务已连接': 'Local service connected', '插件': 'plugins', '正在连接本地服务…': 'Connecting to local service…',
    '示例歌曲《晚风与星》': 'Demo Song “Evening Wind & Stars”', '单轨人声 · 52 音符 · 84 BPM · 流行唱法': 'Single vocal · 52 notes · 84 BPM · Pop style',
    '示例歌曲《夜航线》': 'Demo Song “Night Route”', '原创 · 轻柔流行 · 48 音符 · 88 BPM': 'Original · Soft pop · 48 notes · 88 BPM',
    '示例歌曲《晴天邮差》': 'Demo Song “Sunny Postman”', '原创 · 轻快民谣 · 48 音符 · 104 BPM': 'Original · Upbeat folk · 48 notes · 104 BPM',
    '示例歌曲《月亮邮局》': 'Demo Song “Moon Post Office”', '原创 · 三拍子抒情 · 49 音符 · 92 BPM': 'Original · Waltz ballad · 49 notes · 92 BPM',
    '示例歌曲《山海之间》': 'Demo Song “Between Mountains & Sea”', '原创 · 空灵民谣 · 49 音符 · 96 BPM': 'Original · Airy folk · 49 notes · 96 BPM',
    '合唱团 · 晚风与星': 'Choir · Evening Wind & Stars', '8 声部虚拟合唱 · 音分 / 延迟 / 声像展开': '8-voice virtual choir · detune / delay / stereo spread',
    '卡农轮唱 · 晚风与星': 'Canon · Evening Wind & Stars', '3 声部轮唱 · 进入间隔 2 拍 · 每部递减 3 dB': '3-part canon · 2-beat entry · −3 dB per part',
    '工程名称': 'Project Name', '初始内容': 'Start With', '空白工程（1 条空人声轨）': 'Blank project (one empty vocal track)',
    '示例旋律《晚风与星》': 'Demo melody “Evening Wind & Stars”', '速度（BPM）': 'Tempo (BPM)',
    '新建后自动进入工作区；工程会立即出现在欢迎页「最近工程」里，下次启动可一键继续。': 'Opens straight into the workspace; the project is added to Recent Projects on the Home screen.',
    '取消': 'Cancel', '新建': 'Create', '已新建工程': 'New project created', '新建工程失败': 'Could not create project',
    '最近工程数据已失效，无法打开': 'Recent project data is no longer valid', '已打开最近工程': 'Opened recent project',
    '已打开示例工程': 'Opened example project', '磁盘自动保存已失效': 'Disk autosave is no longer available',
    '刚刚': 'just now', '昨天': 'yesterday', '从未': 'never',
  };
  Object.assign(EN, EN_V12);

  // ---- v0.13：快捷键自定义 / 日志审计 / 工作检查
  const EN_V13 = {
    '快捷键': 'Shortcuts', '日志审计': 'Audit Log', '工作检查': 'System Check',
    '快捷键自定义': 'Customize Shortcuts', '共': '', '个可自定义动作': 'customizable actions',
    '点击按键帽后直接按下新组合键；Esc 删除该绑定。支持一个动作多个绑定，冲突会提示。设置只保存在本机，随时可恢复默认。': 'Click a keycap and press a new combination; Esc removes the binding. Multiple bindings per action are supported and conflicts are flagged. Stored locally and always resettable.',
    '点击后按下新组合键；Esc 删除该绑定': 'Click, then press a new combination; Esc removes it', '添加绑定': 'Add binding',
    '恢复默认': 'Reset', '全部恢复默认': 'Reset All', '导出配置': 'Export', '导入配置': 'Import',
    '按下组合键…': 'Press combination…', '正在录制快捷键：': 'Recording shortcut: ', '已删除该快捷键绑定': 'Shortcut binding removed',
    '已禁用该动作快捷键': 'Shortcut disabled for this action', '该组合键不可用，请换一个': 'That combination is unavailable; try another',
    '快捷键冲突：': 'Shortcut conflict: ', ' 已用于「': ' is already used for "', '快捷键已更新：': 'Shortcut updated: ',
    '每个动作最多 3 个绑定': 'At most 3 bindings per action', '已恢复默认：': 'Reset to default: ', '已恢复全部默认快捷键': 'All shortcuts reset to default',
    '已导出快捷键配置': 'Shortcuts exported', '已导入快捷键配置': 'Shortcuts imported', '导入失败：': 'Import failed: ',
    '将清除所有自定义快捷键，恢复内置默认绑定。此操作不影响工程文件。': 'This clears all custom shortcuts and restores built-in defaults. Project files are unaffected.',
    '未绑定': 'Unbound', '以上为当前生效的快捷键（含自定义绑定）。到「设置中心 → 快捷键」可点击按键帽改键、添加绑定、恢复默认。': 'These are the shortcuts currently in effect (including custom bindings). In Settings → Shortcuts you can click a keycap to rebind, add bindings, or reset to defaults.',
    '本机自动记录界面操作与 API 调用（不含工程内容 / 密钥），落盘到 logs/audit.jsonl，重启后仍可查询。高频轮询默认折叠。': 'Local UI actions and API calls are recorded (no project content or keys) to logs/audit.jsonl and survive restarts. High-frequency polling is collapsed by default.',
    '搜索动作 / 路径 / 详情…': 'Search action / path / detail…', '全部类别': 'All categories', '全部状态': 'All statuses', '含轮询': 'Include polling',
    '刷新': 'Refresh', '导出 JSONL': 'Export JSONL', '清空': 'Clear', '正在读取审计统计…': 'Loading audit stats…', '正在读取日志…': 'Loading log…',
    '没有符合条件的日志。': 'No matching entries.', '读取审计日志失败：': 'Failed to read audit log: ', '总记录': 'Total', '可见记录': 'Visible',
    '异常': 'Errors', '类别数': 'Categories', '文件': 'File', '条审计日志': 'audit entries', '导出失败：': 'Export failed: ',
    '将清空本机全部审计记录与落盘文件。此操作不可撤销，不影响工程文件。': 'This permanently deletes all local audit records and the log file. Project files are unaffected.',
    '审计日志已清空': 'Audit log cleared', '一键检查本地服务、合成引擎、推理设备、FFmpeg、模型插件、存储权限、自动保存与审计模块，并给出修复建议。检查结果仅用于诊断，不会修改工程。': 'Checks the local service, synthesis engine, inference device, FFmpeg, models/plugins, storage permissions, autosave and audit module, with fix hints. Diagnostic only; no project changes.',
    '开始全面检查': 'Run Full Check', '重新检查': 'Re-check', '导出检查报告': 'Export Report', '尚未检查': 'Not checked yet', '尚未运行检查': 'Run a check first',
    '正在检查本机环境…': 'Checking local environment…', '检查完成': 'Check complete', '通过': 'Pass', '提示': 'Notice',
    '建议：': 'Hint: ', '检查失败：': 'Check failed: ', '请先运行工作检查': 'Run a system check first', '已导出检查报告': 'Report exported',
    '本地服务与版本': 'Local service & version', '合成引擎': 'Synthesis engine', '推理设备': 'Inference device',
    'FFmpeg 音频工坊': 'FFmpeg audio suite', '效果器插件': 'Effect plugins',
    '本机存储与权限': 'Local storage & permissions', '工程自动保存': 'Project autosave', '操作审计日志': 'Audit log', '界面资源': 'UI assets',
    '服务': 'Service', '引擎与设备': 'Engine & devices', '模型与插件': 'Models & plugins', '存储与数据': 'Storage & data',
    '日志审计…': 'Audit Log…', '工作检查…': 'System Check…', '菜单动作': 'Menu action', '界面操作': 'UI action',
    '新建工程': 'New Project', '打开工程': 'Open Project', '保存工程': 'Save Project', '设置中心': 'Settings Center',
    '编辑': 'Edit', '视图': 'View', '播放': 'Playback', '工具': 'Tools', '音符': 'Notes', '文件': 'File',
  };
  Object.assign(EN, EN_V13);
  const JA_V12 = {
    '关闭工程（返回欢迎页）': 'プロジェクトを閉じる（ホームへ戻る）',
    '未打开工程': 'プロジェクト未選択',
    '请先新建或打开工程': '先にプロジェクトを新規作成または開いてください',
    '欢迎使用 PillowSinger Studio · 新建或打开工程开始': 'PillowSinger Studio へようこそ · 新規作成またはプロジェクトを開いて開始',
    '已关闭工程，返回欢迎页': 'プロジェクトを閉じてホームへ戻りました',
    '多轨歌声合成工作站 · 编曲 / 剪辑 / AI 合成人声 / 插件效果器 / FFmpeg 音频工坊': 'マルチトラック歌声合成ワークステーション · 編曲 / 編集 / AI 歌声合成 / プラグインエフェクト / FFmpeg オーディオ工房',
    '设置': '設定', '帮助': 'ヘルプ',
    '设置中心 (Ctrl+,)': '設定センター (Ctrl+,)', '快捷键与使用说明': 'ショートカットと使い方',
    '新建工程 (Ctrl+N)': '新規プロジェクト (Ctrl+N)', '空白工程或示例旋律，可设置名称与速度': '空のプロジェクトまたはサンプル旋律、名前とテンポを設定',
    '打开工程…': 'プロジェクトを開く…', '打开工程 (.psproj)… (Ctrl+O)': 'プロジェクトを開く (.psproj)… (Ctrl+O)',
    '选择 .psproj 工程压缩包或旧版 .json 工程文件': '.psproj アーカイブまたは旧形式の .json プロジェクトを選択',
    '示例模板': 'サンプルテンプレート', '一键体验不同编曲形态': 'ワンクリックで編曲パターンを体験',
    '也可以把 .psproj / 音频 / MIDI 直接拖进窗口：工程立即打开，音频与 MIDI 自动新建工程并加入轨道。': '.psproj / オーディオ / MIDI をウィンドウへドロップ：プロジェクトは即開き、未選択時はオーディオと MIDI が新しいプロジェクトを作成してトラックに追加します。',
    '最近工程': '最近のプロジェクト', '清空列表': 'リストをクリア',
    '还没有最近工程': '最近のプロジェクトはまだありません', '新建或打开工程后，会自动出现在这里，下次启动可一键继续。': '新規作成・オープンしたプロジェクトはここに表示され、次回起動時にすぐ再開できます。',
    '磁盘自动保存 · 可恢复': 'ディスク自動保存 · 復元可能', '磁盘自动保存 · 比本机记录更新': 'ディスク自動保存 · ローカル記録より新しい',
    '从磁盘自动保存恢复（断电 / 崩溃保护）': 'ディスク自動保存から復元（停電 / クラッシュ保護）',
    '从列表移除': 'リストから削除', '打开工程：': 'プロジェクトを開く：', '打开示例：': 'サンプルを開く：',
    '未打开工程 · 新建 / 打开工程后开始编辑（Ctrl+N 新建 · Ctrl+O 打开）': 'プロジェクト未選択 · 新規作成または開いて編集開始（Ctrl+N 新規 · Ctrl+O 開く）',
    '本地服务已连接': 'ローカルサービス接続済み', '插件': 'プラグイン', '正在连接本地服务…': 'ローカルサービスへ接続中…',
    '示例歌曲《晚风与星》': 'サンプル曲「夕風と星」', '单轨人声 · 52 音符 · 84 BPM · 流行唱法': '単一ボーカル · 52 音符 · 84 BPM · ポップス唱法',
    '示例歌曲《夜航线》': 'サンプル曲「夜航路」', '原创 · 轻柔流行 · 48 音符 · 88 BPM': 'オリジナル · やさしいポップ · 48 音符 · 88 BPM',
    '示例歌曲《晴天邮差》': 'サンプル曲「晴れの郵便屋」', '原创 · 轻快民谣 · 48 音符 · 104 BPM': 'オリジナル · 軽快なフォーク · 48 音符 · 104 BPM',
    '示例歌曲《月亮邮局》': 'サンプル曲「月の郵便局」', '原创 · 三拍子抒情 · 49 音符 · 92 BPM': 'オリジナル · ワルツバラード · 49 音符 · 92 BPM',
    '示例歌曲《山海之间》': 'サンプル曲「山と海のあいだ」', '原创 · 空灵民谣 · 49 音符 · 96 BPM': 'オリジナル · エアリーフォーク · 49 音符 · 96 BPM',
    '合唱团 · 晚风与星': '合唱団 · 夕風と星', '8 声部虚拟合唱 · 音分 / 延迟 / 声像展开': '8 声バーチャル合唱 · デチューン / ディレイ / ステレオ展開',
    '卡农轮唱 · 晚风与星': 'カノン · 夕風と星', '3 声部轮唱 · 进入间隔 2 拍 · 每部递减 3 dB': '3 声カノン · 2 拍ごとに入場 · 声部ごとに −3 dB',
    '工程名称': 'プロジェクト名', '初始内容': '初期内容', '空白工程（1 条空人声轨）': '空のプロジェクト（空のボーカルトラック 1 本）',
    '示例旋律《晚风与星》': 'サンプル旋律「夕風と星」', '速度（BPM）': 'テンポ（BPM）',
    '新建后自动进入工作区；工程会立即出现在欢迎页「最近工程」里，下次启动可一键继续。': '作成後はそのままワークスペースへ。プロジェクトはホームの「最近のプロジェクト」に追加されます。',
    '取消': 'キャンセル', '新建': '作成', '已新建工程': '新規プロジェクトを作成しました', '新建工程失败': 'プロジェクトの作成に失敗しました',
    '最近工程数据已失效，无法打开': '最近のプロジェクトデータが無効です', '已打开最近工程': '最近のプロジェクトを開きました',
    '已打开示例工程': 'サンプルプロジェクトを開きました', '磁盘自动保存已失效': 'ディスク自動保存は利用できません',
    '刚刚': 'たった今', '昨天': '昨日', '从未': 'なし',
  };
  Object.assign(JA, JA_V12);

  // ---- v0.13：快捷键 / 审计 / 自检
  const JA_V13 = {
    '快捷键': 'ショートカット', '日志审计': '操作監査ログ', '工作检查': 'システムチェック',
    '快捷键自定义': 'ショートカットのカスタマイズ', '个可自定义动作': '件のカスタマイズ可能アクション',
    '添加绑定': 'バインドを追加', '恢复默认': '既定に戻す', '全部恢复默认': 'すべて既定に戻す', '导出配置': '設定を書き出し', '导入配置': '設定を読み込み',
    '按下组合键…': 'キーの組み合わせを押してください…', '刷新': '更新', '导出 JSONL': 'JSONL を書き出し', '清空': 'クリア',
    '通过': '合格', '提示': '注意', '异常': '異常', '建议：': '提案：', '开始全面检查': '全体チェックを開始', '导出检查报告': 'レポートを書き出し',
    '尚未检查': '未チェック', '检查完成': 'チェック完了', '日志审计…': '操作監査ログ…', '工作检查…': 'システムチェック…',
    '以上为当前生效的快捷键（含自定义绑定）。到「设置中心 → 快捷键」可点击按键帽改键、添加绑定、恢复默认。': '表示中は現在有効なショートカット（カスタム含む）です。「設定 → ショートカット」でキーキャップをクリックして変更・追加・既定復元ができます。',
  };
  Object.assign(JA, JA_V13);
  // ---- 本地 TTS（IndexTTS-2.5）
  const EN_TTS = {
    '本地导唱 TTS（IndexTTS-2.5）': 'Local Guide TTS (IndexTTS-2.5)',
    '本机 zero-shot 语音合成，支持参考音频音色克隆、语速与情感控制；未安装或服务异常时自动回退 EdgeTTS。': 'On-device zero-shot TTS with reference-audio voice cloning, speed and emotion control. Falls back to EdgeTTS when unavailable.',
    '导唱引擎': 'Guide TTS engine',
    '自定义参考音频': 'Custom reference audio',
    '合成语言': 'Synthesis language',
    '容错与精度': 'Fallback & precision',
    '本地失败时回退 EdgeTTS': 'Fall back to EdgeTTS on local failure',
    'BF16 半精度（更快省显存）': 'BF16 half precision (faster, less VRAM)',
    '服务在线': 'Service online', '服务未启动': 'Service stopped', '未安装': 'Not installed',
    '本地音色 ': 'Local voices: ', '模型按需加载': 'Model loads on demand', '模型已加载': 'Model loaded',
    '启动本地服务': 'Start local service', '检测状态': 'Check status', '试听一句': 'Preview',
    '安装说明': 'Install guide', '本地 TTS 状态已刷新': 'Local TTS status refreshed',
    '试听已播放': 'Preview played', '本地 TTS 服务已启动': 'Local TTS service started',
    '本地 TTS 服务未就绪': 'Local TTS service not ready',
    '本地 TTS 安装说明': 'Local TTS installation',
    'TTS 配置已保存': 'TTS settings saved',
  };
  Object.assign(EN, EN_TTS);
  const JA_TTS = {
    '本地导唱 TTS（IndexTTS-2.5）': 'ローカルガイド TTS（IndexTTS-2.5）',
    '本机 zero-shot 语音合成，支持参考音频音色克隆、语速与情感控制；未安装或服务异常时自动回退 EdgeTTS。': 'ローカル zero-shot 音声合成。参照音声による音色クローン、速度・感情制御に対応。未導入時は EdgeTTS に自動フォールバック。',
    '导唱引擎': 'ガイド TTS エンジン', '自定义参考音频': 'カスタム参照音声', '合成语言': '合成言語',
    '容错与精度': 'フォールバックと精度', '本地失败时回退 EdgeTTS': 'ローカル失敗時に EdgeTTS へ切り替え',
    'BF16 半精度（更快省显存）': 'BF16 半精度（高速・省 VRAM）',
    '服务在线': 'サービス稼働中', '服务未启动': 'サービス未起動', '未安装': '未インストール',
    '本地音色 ': 'ローカル音色：', '模型按需加载': 'モデルは必要時に読込', '模型已加载': 'モデル読み込み済み',
    '启动本地服务': 'ローカルサービスを起動', '检测状态': '状態を確認', '试听一句': '試聴',
    '安装说明': '導入方法', '本地 TTS 状态已刷新': 'ローカル TTS の状態を更新しました',
    '试听已播放': '試聴を再生しました', '本地 TTS 服务已启动': 'ローカル TTS サービスを起動しました',
    '本地 TTS 服务未就绪': 'ローカル TTS サービスが未準備です', '本地 TTS 安装说明': 'ローカル TTS 導入方法',
    'TTS 配置已保存': 'TTS 設定を保存しました',
  };
  Object.assign(JA, JA_TTS);
  const EN_CTX = {
    '右键：打开 / 重命名 / 打开所在目录 / 查看信息 / 删除文件': 'Right-click: open / rename / show in folder / info / delete file',
    '磁盘文件': 'Disk file', '查看文件信息': 'File info', '重命名工程 / 文件': 'Rename project / file',
    '在资源管理器中显示': 'Show in File Explorer', '在资源管理器中显示（需先另存为）': 'Show in File Explorer (save to disk first)',
    '删除磁盘文件（移入回收站）': 'Delete disk file (to Recycle Bin)', '从列表移除': 'Remove from list',
    '该工程尚未另存为磁盘文件': 'This project has not been saved to disk',
    '该工程仅保存在本机列表中；使用「文件 → 另存为」生成磁盘文件后即可重命名为文件、打开所在目录或删除文件。': 'This project is only in the local list. Use File > Save As to create a disk file, then you can rename, open its folder, or delete it.',
    '文件将被移入回收站（work/trash），不会永久删除，可随时手动恢复：': 'The file will be moved to the Recycle Bin (work/trash), not permanently deleted, and can be restored manually:',
    '移入回收站': 'Move to Recycle Bin', '重命名工程': 'Rename project',
    '修改工程名称；若已另存为磁盘文件，可同时重命名文件。': 'Change the project name; if saved to disk, the file can be renamed too.',
    '文件名': 'File name', '已移入回收站': 'Moved to Recycle Bin', '工程文件已移入回收站': 'Project file moved to Recycle Bin',
    '文件不可用（可能已移动或删除）': 'File unavailable (may have moved or been deleted)',
    '重命名最近工程': 'Rename recent project', '已重命名': 'Renamed',
  };
  const JA_CTX = {
    '右键：打开 / 重命名 / 打开所在目录 / 查看信息 / 删除文件': '右クリック：開く / 名前変更 / フォルダを表示 / 情報 / 削除',
    '磁盘文件': 'ディスクファイル', '查看文件信息': 'ファイル情報', '重命名工程 / 文件': 'プロジェクト / ファイル名変更',
    '在资源管理器中显示': 'エクスプローラーで表示', '在资源管理器中显示（需先另存为）': 'エクスプローラーで表示（先に保存）',
    '删除磁盘文件（移入回收站）': 'ディスクファイルを削除（ごみ箱へ）', '从列表移除': 'リストから削除',
    '该工程尚未另存为磁盘文件': 'このプロジェクトはまだディスクに保存されていません',
    '该工程仅保存在本机列表中；使用「文件 → 另存为」生成磁盘文件后即可重命名为文件、打开所在目录或删除文件。': 'このプロジェクトはローカルリストにのみ保存されています。「ファイル → 名前を付けて保存」でディスクファイルを作成すると、名前変更・フォルダ表示・削除ができます。',
    '文件将被移入回收站（work/trash），不会永久删除，可随时手动恢复：': 'ファイルはごみ箱（work/trash）に移動され、完全削除されません。手動で復元できます：',
    '移入回收站': 'ごみ箱へ移動', '重命名工程': 'プロジェクト名変更',
    '修改工程名称；若已另存为磁盘文件，可同时重命名文件。': 'プロジェクト名を変更します。ディスクに保存済みならファイル名も変更できます。',
    '文件名': 'ファイル名', '已移入回收站': 'ごみ箱に移動しました', '工程文件已移入回收站': 'プロジェクトファイルをごみ箱に移動しました',
    '文件不可用（可能已移动或删除）': 'ファイルが利用できません（移動または削除された可能性）',
    '重命名最近工程': '最近プロジェクト名変更', '已重命名': '名前を変更しました',
  };
  Object.assign(EN, EN_CTX); Object.assign(JA, JA_CTX);
  // ---- v0.13.1：试听合成器（钢琴卷帘 / MIDI 键盘试听音色）
  const EN_SYNTH = {
    '试听合成器': 'Audition Synth',
    '钢琴卷帘琴键、走带预览与 MIDI 键盘的发声试听共用这套音色；不影响 AI 导唱音频。': 'Piano-roll keys, transport preview and MIDI keyboard audition share this tone; AI vocal rendering is unaffected.',
    '波形': 'Waveform', '正弦': 'Sine', '三角': 'Triangle', '锯齿': 'Saw', '方波': 'Square',
    '亮度': 'Brightness', '共振': 'Resonance', '谐波': 'Harmonic',
    '起音时间': 'Attack', '衰减时间': 'Decay', '延音电平': 'Sustain', '释音时间': 'Release',
    '试听 C4': 'Audition C4', '恢复默认音色': 'Reset Tone', '已恢复默认试听音色': 'Audition tone reset',
    '调节后立刻生效：在钢琴卷帘按住琴键，或用「试听 C4」听当前音色。': 'Changes apply instantly: hold a piano-roll key or use “Audition C4”.',
  };
  const JA_SYNTH = {
    '试听合成器': '試聴シンセサイザー',
    '钢琴卷帘琴键、走带预览与 MIDI 键盘的发声试听共用这套音色；不影响 AI 导唱音频。': 'ピアノロール鍵盤・走帯プレビュー・MIDIキーボードの試聴で共通する音色です。AI歌声合成には影響しません。',
    '波形': '波形', '正弦': '正弦波', '三角': '三角波', '锯齿': 'ノコギリ波', '方波': '矩形波',
    '亮度': '明るさ', '共振': 'レゾナンス', '谐波': 'ハーモニック',
    '起音时间': 'アタック', '衰减时间': 'ディケイ', '延音电平': 'サステイン', '释音时间': 'リリース',
    '试听 C4': 'C4 を試聴', '恢复默认音色': '音色をリセット', '已恢复默认试听音色': '試聴音色をリセットしました',
    '调节后立刻生效：在钢琴卷帘按住琴键，或用「试听 C4」听当前音色。': '変更は即時反映されます。ピアノロールで鍵盤を押すか「C4 を試聴」で確認できます。',
  };
  Object.assign(EN, EN_SYNTH); Object.assign(JA, JA_SYNTH);
  // ---- v0.13.2：单声部覆盖 / 乐句换气标记 / 卷帘右键菜单
  const EN_V132 = {
    '乐句标记': 'Phrase marks', '显示自动乐句边界与手动换气标记': 'Show automatic phrase breaks and manual breath marks',
    '在此插入换气标记': 'Insert breath here', '删除此处换气标记': 'Remove breath here',
    '在此断句（切分并换气）': 'Break phrase here (split + breath)',
    '编辑歌词': 'Edit lyric', '删除音符': 'Delete note', '清空本轨换气标记': 'Clear all breaths on this track',
    '单声部覆盖：新音符覆盖旧音符的重叠部分，同一时刻只唱一个音。': 'Monophonic: a new note overwrites overlapping parts of earlier notes, so only one pitch sounds at a time.',
  };
  const JA_V132 = {
    '乐句标记': 'フレーズ記号', '显示自动乐句边界与手动换气标记': '自動フレーズ境界と手動ブレス記号を表示',
    '在此插入换气标记': 'ここにブレス挿入', '删除此处换气标记': 'ここのブレス削除',
    '在此断句（切分并换气）': 'ここでフレーズを切る（分割＋ブレス）',
    '编辑歌词': '歌詞を編集', '删除音符': 'ノートを削除', '清空本轨换气标记': 'このトラックのブレスを全削除',
    '单声部覆盖：新音符覆盖旧音符的重叠部分，同一时刻只唱一个音。': '単音声部：新しいノートが重なった部分を上書きし、同時に鳴る音は一つだけです。',
  };
  Object.assign(EN, EN_V132); Object.assign(JA, JA_V132);
  // ---- v0.13.3：全局上下文右键菜单
  const EN_V133 = {
    '轨道信息…': 'Track info…', '音频片段信息…': 'Audio clip info…',
    '复制此轨': 'Duplicate track', '删除此轨': 'Delete track',
    '静音此轨': 'Mute track', '取消静音': 'Unmute track', '独奏此轨': 'Solo track', '取消独奏': 'Unsolo track',
    '上移轨道': 'Move track up', '下移轨道': 'Move track down',
    '在此设置播放头': 'Set playhead here', '添加片段声道': 'Add segment lane',
    '循环播放开关': 'Toggle loop', 'AI 助手': 'AI assistant',
    '复制所选音符': 'Copy selected notes', '粘贴到此处': 'Paste here', '全选本轨音符': 'Select all notes on track',
    '量化到 1/4 拍': 'Quantize to 1/4 beat', '自动润色（人性化）': 'Humanize timing & velocity',
    '首个音符对齐到播放头': 'Align first note to playhead', '替换素材…': 'Replace audio…',
    '恢复整段素材': 'Reset clip to full audio', '在播放头拆分音频轨': 'Split audio track at playhead',
  };
  const JA_V133 = {
    '轨道信息…': 'トラック情報…', '音频片段信息…': 'オーディオクリップ情報…',
    '复制此轨': 'トラックを複製', '删除此轨': 'トラックを削除',
    '静音此轨': 'ミュート', '取消静音': 'ミュート解除', '独奏此轨': 'ソロ', '取消独奏': 'ソロ解除',
    '上移轨道': 'トラックを上へ', '下移轨道': 'トラックを下へ',
    '在此设置播放头': 'ここに再生ヘッド', '添加片段声道': 'セグメントレーン追加',
    '循环播放开关': 'ループ切替', 'AI 助手': 'AI アシスタント',
    '复制所选音符': '選択ノートをコピー', '粘贴到此处': 'ここに貼り付け', '全选本轨音符': 'トラックのノートを全選択',
    '量化到 1/4 拍': '1/4 拍にクオンタイズ', '自动润色（人性化）': 'ヒューマナイズ',
    '首个音符对齐到播放头': '先頭ノートを再生ヘッドへ', '替换素材…': '音源を差し替え…',
    '恢复整段素材': 'クリップを全体に戻す', '在播放头拆分音频轨': '再生ヘッドで音声トラックを分割',
  };
  Object.assign(EN, EN_V133); Object.assign(JA, JA_V133);

  const EN_V134 = {
    '节拍器开关（播放时按 BPM 打拍，第一拍重音）': 'Metronome (clicks on BPM while playing, accent on beat 1)',
    '节拍器与录制倒数': 'Metronome & record count-in',
    '播放时节拍器': 'Metronome while playing',
    '每小节拍数': 'Beats per bar',
    '节拍音色': 'Click sound',
    '短促点击': 'Short click',
    '电子提示音': 'Electronic beep',
    '木质轻击': 'Wood tap',
    '节拍音量': 'Click volume',
    '录制前倒数': 'Count-in before recording',
    '倒数小节数': 'Count-in bars',
    '倒数时播放节拍': 'Play clicks during count-in',
    '试听节拍器': 'Preview metronome',
    '1 小节': '1 bar', '2 小节': '2 bars', '4 小节': '4 bars',
    '2 拍': '2 beats', '3 拍': '3 beats', '4 拍': '4 beats', '6 拍': '6 beats',
  };
  const JA_V134 = {
    '节拍器开关（播放时按 BPM 打拍，第一拍重音）': 'メトロノーム（再生中にBPMでクリック、1拍目は強拍）',
    '节拍器与录制倒数': 'メトロノームと録音カウントイン',
    '播放时节拍器': '再生中メトロノーム',
    '每小节拍数': '小節の拍数',
    '节拍音色': 'クリック音',
    '短促点击': '短いクリック',
    '电子提示音': '電子ビープ',
    '木质轻击': '木のタップ',
    '节拍音量': 'クリック音量',
    '录制前倒数': '録音前カウントイン',
    '倒数小节数': 'カウントイン小節数',
    '倒数时播放节拍': 'カウントイン中にクリック',
    '试听节拍器': 'メトロノーム試聴',
    '1 小节': '1 小節', '2 小节': '2 小節', '4 小节': '4 小節',
    '2 拍': '2 拍', '3 拍': '3 拍', '4 拍': '4 拍', '6 拍': '6 拍',
  };
  const EN_V135 = {
    '录制模式': 'Recording mode',
    '直接录制（手动停止）': 'Direct recording (stop manually)',
    '按小节录制（自动停止）': 'Bar-based recording (auto stop)',
    '录制小节数': 'Recording bars',
    '直接录制：点录音开始，再点一次停止，时长不限；按小节录制：到设定小节数后自动停止并收尾（MIDI 与麦克风录音均适用）。': 'Direct recording: press record to start, press again to stop, no time limit. Bar-based recording: stops automatically after the set number of bars (for both MIDI and microphone).',
  };
  const JA_V135 = {
    '录制模式': '録音モード',
    '直接录制（手动停止）': '直接録音（手動停止）',
    '按小节录制（自动停止）': '小節録音（自動停止）',
    '录制小节数': '録音小節数',
    '直接录制：点录音开始，再点一次停止，时长不限；按小节录制：到设定小节数后自动停止并收尾（MIDI 与麦克风录音均适用）。': '直接録音：録音ボタンで開始／再押しで停止、時間制限なし。小節録音：設定した小節数で自動停止します（MIDI・マイク録音とも対応）。',
  };
  Object.assign(EN, EN_V134); Object.assign(JA, JA_V134);
  Object.assign(EN, EN_V135); Object.assign(JA, JA_V135);
  const DICT = { 'zh-CN': {}, 'en-US': EN, 'ja-JP': JA };
  let current = 'zh-CN';

  function t(text, vars) {
    if (text == null) return '';
    const s = String(text);
    let out = s;
    if (current === 'en-US') out = EN[s] || s;
    else if (current === 'ja-JP') out = JA[s] || EN[s] || s;
    if (vars) out = out.replace(/\{(\w+)\}/g, (_, k) => (vars[k] != null ? String(vars[k]) : ''));
    return out;
  }

  function setLocale(id) {
    current = DICT[id] ? id : 'zh-CN';
    try { document.documentElement.lang = current; } catch (e) { /* noop */ }
    return current;
  }

  function locale() { return current; }
  function locales() { return LOCALES.slice(); }

  /** 把 data-i18n / data-i18n-title 属性的静态文本替换为当前语言。 */
  function apply(root) {
    const r = root || document;
    r.querySelectorAll('[data-i18n]').forEach((el) => {
      const k = el.getAttribute('data-i18n');
      el.textContent = t(k);
    });
    r.querySelectorAll('[data-i18n-title]').forEach((el) => {
      const v = t(el.getAttribute('data-i18n-title'));
      el.title = v;
      if (el.dataset && el.dataset.ariaAuto === 'title') el.setAttribute('aria-label', v);
    });
  }

  window.I18n = { t, setLocale, locale, locales, apply, has: (id) => !!DICT[id], DICT };
})();
