/* PillowSinger Studio v0.3 · 主应用：多轨工程 / 面板 / 走带 / 合成任务 / 转录 / 训练 / 专辑 / MIDI CC */
(() => {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const round3 = (v) => Math.round(Number(v || 0) * 1000) / 1000;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const ic = (name) => (window.Icons ? Icons.ic(name) : '');
  const ts = (x, vars) => (window.I18n ? I18n.t(x, vars) : String(x == null ? '' : x));

  const STORAGE_KEY = 'pillowsinger.project.v3';
  const RECENT_KEY = 'pillowsinger.recent.v1';
  const RECENT_MAX = 8;
  const UI_KEY = 'pillowsinger.ui.v3';
  const MIN_PITCH = 36, MAX_PITCH = 96;
  const MAX_TRACKS = 16, MAX_NOTES = 600;
  const AUDIO_ACCEPT = 'audio/*,.wav,.mp3,.flac,.ogg,.oga,.opus,.m4a,.aac,.wma,.aiff,.aif';
  const ENABLED_FORMATS_FALLBACK = [{ id: 'wav', label: 'WAV（无损）' }, { id: 'mp3', label: 'MP3' }, { id: 'flac', label: 'FLAC（无损）' }];

  let idSeq = 1;
  const uid = (p) => `${p || 'x'}${(idSeq++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

  function fmtBytes(n) {
    n = Number(n) || 0;
    if (n < 1024) return `${Math.round(n)} B`;
    if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / 1048576).toFixed(1)} MB`;
  }
  function fmtTime(sec) {
    const t = Math.max(0, Math.round((Number(sec) || 0) * 1000));
    const m = Math.floor(t / 60000), s = Math.floor((t % 60000) / 1000), ms = t % 1000;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
  }
  function safeName(s) {
    return String(s || 'untitled').replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48) || 'untitled';
  }
  function panLabel(p) {
    p = Number(p) || 0;
    if (Math.abs(p) < 0.01) return '居中';
    return `${p < 0 ? '左' : '右'} ${Math.round(Math.abs(p) * 100)}%`;
  }
  function fmtParam(v, q) {
    const st = String((q && q.step) != null ? q.step : '0.01');
    const dec = Math.min(3, st.includes('.') ? st.split('.')[1].replace(/0+$/, '').length || 0 : 0);
    let str = Number(v).toFixed(dec);
    if (str.includes('.')) str = str.replace(/0+$/, '').replace(/\.$/, '');
    return str + (q && q.unit ? ' ' + q.unit : '');
  }

  // ------------------------------------------------------------------ 示例旋律《晚风与星》
  const DEMO_PHRASES = [
    [['晚', 67, 1], ['风', 71, 0.5], ['吹', 74, 0.5], ['过', 72, 1], ['山', 69, 0.5], ['岗', 67, 0.5]],
    [['星', 67, 0.5], ['星', 69, 0.5], ['落', 71, 1], ['在', 69, 0.5], ['手', 72, 0.5], ['掌', 71, 1]],
    [['你', 74, 1], ['把', 72, 0.5], ['灯', 71, 0.5], ['火', 69, 1], ['点', 67, 0.5], ['亮', 71, 0.5]],
    [['照', 67, 1], ['亮', 69, 0.5], ['我', 71, 0.5], ['回', 74, 1], ['家', 72, 0.5], ['的', 71, 0.5], ['方', 69, 1.5], ['向', 67, 2.5]],
    [['如', 74, 1], ['果', 74, 0.5], ['云', 76, 0.5], ['会', 74, 1], ['歌', 71, 0.5], ['唱', 69, 0.5]],
    [['就', 71, 0.5], ['让', 69, 0.5], ['它', 71, 1], ['带', 74, 1], ['我', 76, 1], ['飞', 74, 1.5], ['翔', 71, 1.5]],
    [['穿', 72, 1], ['过', 71, 0.5], ['夜', 69, 0.5], ['的', 67, 1], ['漫', 69, 0.5], ['长', 71, 0.5]],
    [['在', 67, 1], ['你', 69, 0.5], ['的', 71, 0.5], ['梦', 74, 1], ['里', 72, 0.5], ['停', 71, 0.5], ['航', 67, 3]],
  ];

  // ------------------------------------------------------------------ v0.13.1：原创示例曲（全部自编旋律 + 原创歌词，无外部版权素材）
  // 每句：[歌词, MIDI 音高, 时值（拍）]；句间自动留呼吸。调式/音域按人声导唱friendly范围设计（62–76）。
  const DEMO_SONGS = [
    {
      id: 'nightline', name: '夜航线', bpm: 88, gap: 0.75,
      desc: '原创 · 轻柔流行 · 48 音符 · 88 BPM', track: '主唱 · 夜航线',
      phrases: [
        [['路', 69, 0.5], ['灯', 72, 0.5], ['把', 72, 1], ['夜', 69, 0.5], ['色', 67, 0.5], ['亮', 64, 1]],
        [['像', 67, 0.5], ['星', 69, 0.5], ['子', 72, 1], ['落', 69, 0.5], ['进', 67, 0.5], ['窗', 64, 1]],
        [['我', 72, 0.5], ['随', 74, 0.5], ['着', 76, 1], ['车', 74, 0.5], ['窗', 72, 0.5], ['摇', 69, 1]],
        [['晃', 69, 0.5], ['到', 67, 0.5], ['你', 64, 1], ['等', 67, 0.5], ['我', 69, 0.5], ['的', 69, 1.5]],
        [['风', 72, 0.5], ['从', 74, 0.5], ['耳', 76, 1], ['边', 74, 0.5], ['吹', 72, 0.5], ['过', 69, 1]],
        [['带', 69, 0.5], ['走', 67, 0.5], ['了', 64, 1], ['白', 67, 0.5], ['天', 69, 0.5], ['的', 72, 1]],
        [['剩', 72, 0.5], ['下', 72, 0.5], ['一', 69, 1], ['些', 67, 0.5], ['温', 64, 0.5], ['柔', 64, 1]],
        [['在', 69, 0.5], ['这', 67, 0.5], ['条', 64, 1], ['夜', 67, 0.5], ['航', 69, 0.5], ['线', 69, 2]],
      ],
    },
    {
      id: 'sunnypost', name: '晴天邮差', bpm: 104, gap: 0.5,
      desc: '原创 · 轻快民谣 · 48 音符 · 104 BPM', track: '主唱 · 晴天邮差',
      phrases: [
        [['清', 67, 0.5], ['晨', 69, 0.5], ['把', 71, 1], ['窗', 72, 0.5], ['推', 71, 0.5], ['开', 67, 1]],
        [['阳', 69, 0.5], ['光', 71, 0.5], ['像', 74, 1], ['邮', 72, 0.5], ['差', 71, 0.5], ['来', 67, 1]],
        [['送', 74, 0.5], ['一', 76, 0.5], ['封', 74, 1], ['写', 72, 0.5], ['满', 71, 0.5], ['爱', 69, 1]],
        [['今', 71, 0.5], ['天', 72, 0.5], ['值', 74, 1], ['得', 72, 0.5], ['等', 71, 0.5], ['待', 69, 1.5]],
        [['街', 74, 0.5], ['角', 76, 0.5], ['的', 74, 1], ['咖', 72, 0.5], ['啡', 71, 0.5], ['香', 69, 1]],
        [['路', 71, 0.5], ['过', 72, 0.5], ['每', 74, 1], ['一', 72, 0.5], ['个', 71, 0.5], ['转', 69, 1]],
        [['角', 67, 0.5], ['把', 69, 0.5], ['好', 71, 1], ['心', 72, 0.5], ['情', 71, 0.5], ['留', 69, 1]],
        [['给', 71, 0.5], ['下', 69, 0.5], ['一', 67, 1], ['个', 69, 0.5], ['晴', 71, 0.5], ['天', 67, 2]],
      ],
    },
    {
      id: 'moonmail', name: '月亮邮局', bpm: 92, gap: 0.5,
      desc: '原创 · 三拍子抒情 · 49 音符 · 92 BPM', track: '主唱 · 月亮邮局',
      phrases: [
        [['晚', 69, 1], ['风', 70, 0.5], ['替', 72, 0.5], ['我', 69, 1], ['敲', 67, 1], ['门', 65, 1]],
        [['月', 67, 1], ['亮', 69, 0.5], ['在', 70, 0.5], ['云', 72, 1], ['里', 70, 1], ['等', 69, 1]],
        [['把', 72, 1], ['想', 74, 0.5], ['说', 76, 0.5], ['的', 74, 1], ['话', 72, 1], ['折', 70, 1]],
        [['成', 69, 1], ['一', 70, 0.5], ['只', 72, 0.5], ['小', 69, 1], ['小', 67, 1], ['船', 65, 1.5]],
        [['寄', 72, 1], ['到', 74, 0.5], ['你', 76, 0.5], ['睡', 74, 1], ['前', 72, 1], ['的', 70, 1]],
        [['窗', 69, 1], ['台', 70, 0.5], ['愿', 72, 0.5], ['它', 69, 1], ['落', 67, 1], ['在', 65, 1]],
        [['梦', 67, 1], ['的', 69, 0.5], ['左', 70, 0.5], ['边', 72, 1], ['像', 70, 1], ['一', 69, 1]],
        [['封', 72, 1], ['没', 70, 0.5], ['有', 69, 0.5], ['署', 67, 1], ['名', 69, 1], ['的', 65, 1], ['信', 65, 2]],
      ],
    },
    {
      id: 'seamountain', name: '山海之间', bpm: 96, gap: 0.75,
      desc: '原创 · 空灵民谣 · 49 音符 · 96 BPM', track: '主唱 · 山海之间',
      phrases: [
        [['我', 69, 0.5], ['从', 71, 0.5], ['山', 74, 1], ['的', 71, 0.5], ['另', 69, 0.5], ['一', 66, 1]],
        [['面', 64, 0.5], ['看', 66, 0.5], ['见', 69, 1], ['海', 71, 0.5], ['把', 69, 0.5], ['天', 66, 1]],
        [['染', 71, 0.5], ['成', 74, 0.5], ['温', 76, 1], ['暖', 74, 0.5], ['的', 71, 0.5], ['蓝', 69, 1]],
        [['云', 71, 0.5], ['在', 69, 0.5], ['脚', 66, 1], ['下', 64, 0.5], ['慢', 66, 0.5], ['慢', 69, 1.5]],
        [['走', 71, 0.5], ['过', 74, 0.5], ['那', 76, 1], ['片', 74, 0.5], ['没', 71, 0.5], ['有', 69, 1]],
        [['名', 66, 0.5], ['字', 64, 0.5], ['的', 66, 1], ['草', 69, 0.5], ['原', 71, 0.5], ['和', 74, 1]],
        [['风', 76, 0.5], ['把', 74, 0.5], ['远', 71, 1], ['方', 69, 0.5], ['吹', 66, 0.5], ['到', 64, 1]],
        [['耳', 66, 0.5], ['边', 69, 0.5], ['像', 71, 1], ['一', 69, 0.5], ['句', 66, 0.5], ['晚', 64, 0.5], ['安', 62, 2]],
      ],
    },
  ];
  const DEMO_SONG_IDS = DEMO_SONGS.map((s) => s.id);

  const AUDIO_OPS = [
    // ---- 基础
    { op: 'trim', cat: '基础', label: '裁剪', desc: '按秒裁剪片段', params: [{ key: 'start', label: '起点（秒）', def: 0, step: 0.01, min: 0 }, { key: 'end', label: '终点（秒，留空=末尾）', def: '', step: 0.01, min: 0, optional: true }] },
    { op: 'fade', cat: '基础', label: '淡入淡出', desc: '首尾淡入淡出', params: [{ key: 'in', label: '淡入（秒）', def: 0.5, step: 0.05, min: 0 }, { key: 'out', label: '淡出（秒）', def: 0.5, step: 0.05, min: 0 }] },
    { op: 'gain', cat: '基础', label: '增益', desc: '整体调整音量（dB）', params: [{ key: 'db', label: '增益（dB）', def: 0, step: 0.5, min: -60, max: 60 }] },
    { op: 'normalize', cat: '基础', label: '峰值归一', desc: '峰值归一到指定 dB', params: [{ key: 'peak_db', label: '目标峰值（dB）', def: -1, step: 0.5, min: -24, max: 0 }] },
    { op: 'rms_normalize', cat: '基础', label: '响度归一', desc: '整体 RMS 归一到目标响度（dB）', params: [{ key: 'target_db', label: '目标 RMS（dB）', def: -16, step: 0.5, min: -40, max: 0 }] },
    { op: 'reverse', cat: '基础', label: '反转', desc: '倒放', params: [] },
    { op: 'silence_trim', cat: '基础', label: '静音裁剪', desc: '去掉首尾静音', params: [{ key: 'threshold_db', label: '静音阈值（dB）', def: -40, step: 1, min: -80, max: -10 }, { key: 'pad', label: '保留边距（秒）', def: 0.04, step: 0.01, min: 0 }] },
    { op: 'invert', cat: '基础', label: '反相', desc: '波形反相（180° 相位）', params: [] },
    // ---- 声道
    { op: 'mono', cat: '声道', label: '转单声道', desc: '合并为单声道', params: [] },
    { op: 'stereo', cat: '声道', label: '转立体声', desc: '复制为立体声；多声道素材会保留声像为立体声', params: [] },
    // ---- 时间 / 音高
    { op: 'change_tempo', cat: '时间 / 音高', label: '变速', desc: '改变速度（保持音高）', params: [{ key: 'rate', label: '速率（>1 加速）', def: 1, step: 0.01, min: 0.25, max: 4 }] },
    { op: 'pitch', cat: '时间 / 音高', label: '变调', desc: '改变音高（保持时长）', params: [{ key: 'semitones', label: '半音数（±12）', def: 0, step: 1, min: -12, max: 12 }] },
    { op: 'tremolo', cat: '时间 / 音高', label: '颤音 Tremolo', desc: '周期性音量调制', params: [{ key: 'rate', label: '速率（Hz）', def: 4, step: 0.5, min: 0.5, max: 20 }, { key: 'depth', label: '深度 0–1', def: 0.5, step: 0.05, min: 0, max: 1 }] },
    { op: 'echo', cat: '时间 / 音高', label: '回声 Echo', desc: '延迟反馈回声（空间感）', params: [{ key: 'delay', label: '延迟（秒）', def: 0.28, step: 0.01, min: 0.02, max: 2 }, { key: 'feedback', label: '反馈 0–0.9', def: 0.35, step: 0.05, min: 0, max: 0.9 }, { key: 'mix', label: '湿声 0–1', def: 0.3, step: 0.05, min: 0, max: 1 }] },
    // ---- 滤波 / 音色
    { op: 'highpass', cat: '滤波 / 音色', label: '高通', desc: '切除低频（低切）', params: [{ key: 'freq', label: '截止频率（Hz）', def: 80, step: 5, min: 10, max: 12000 }, { key: 'order', label: '阶数（1–4）', def: 2, step: 1, min: 1, max: 4 }] },
    { op: 'lowpass', cat: '滤波 / 音色', label: '低通', desc: '切除高频（高切）', params: [{ key: 'freq', label: '截止频率（Hz）', def: 8000, step: 100, min: 100, max: 20000 }, { key: 'order', label: '阶数（1–4）', def: 2, step: 1, min: 1, max: 4 }] },
    { op: 'bandpass', cat: '滤波 / 音色', label: '带通', desc: '只保留某频段（电话/收音机感）', params: [{ key: 'freq', label: '中心频率（Hz）', def: 1000, step: 50, min: 50, max: 12000 }, { key: 'q', label: 'Q 值（宽度）', def: 1, step: 0.1, min: 0.2, max: 12 }, { key: 'gain_db', label: '增益（dB）', def: 0, step: 0.5, min: -24, max: 24 }] },
    { op: 'notch', cat: '滤波 / 音色', label: '陷波', desc: '精确切除某个频率（去啸叫/哼声）', params: [{ key: 'freq', label: '中心频率（Hz）', def: 1000, step: 10, min: 20, max: 12000 }, { key: 'q', label: 'Q 值（越窄越大）', def: 4, step: 0.5, min: 0.5, max: 30 }] },
    { op: 'bass_treble', cat: '滤波 / 音色', label: '低音 / 高音', desc: '低架 + 高架均衡（类似 Audition 图示均衡）', params: [{ key: 'bass_db', label: '低音（dB，220Hz 以下）', def: 0, step: 0.5, min: -18, max: 18 }, { key: 'treble_db', label: '高音（dB，3.5kHz 以上）', def: 0, step: 0.5, min: -18, max: 18 }] },
    { op: 'distortion', cat: '滤波 / 音色', label: '失真', desc: '软削波饱和失真', params: [{ key: 'drive_db', label: '驱动（dB）', def: 12, step: 1, min: 0, max: 36 }, { key: 'mix', label: '湿声 0–1', def: 0.5, step: 0.05, min: 0, max: 1 }] },
    { op: 'virtual_pos', cat: '滤波 / 音色', label: '虚拟位置', desc: '把素材摆到空间某处（X 左右 / Y 远近）', params: [{ key: 'x', label: 'X 左右（-1 左 ~ 1 右）', def: 0, step: 0.05, min: -1, max: 1 }, { key: 'y', label: 'Y 远近（0 近 ~ 1 远）', def: 0, step: 0.05, min: 0, max: 1 }] },
    // ---- 修复
    { op: 'denoise', cat: '修复', label: '降噪', desc: 'FFmpeg 频谱降噪', params: [{ key: 'strength', label: '强度', def: 6, step: 0.5, min: 0.5, max: 24 }] },
    { op: 'declick', cat: '修复', label: '去爆音', desc: '抑制瞬态爆音/咔嗒声', params: [{ key: 'strength', label: '强度 0–1', def: 0.5, step: 0.05, min: 0, max: 1 }] },
    // ---- 区间编辑（Audition / Audacity 风格）
    { op: 'delete', cat: '区间编辑', label: '删除区间', desc: '删除 start–end 秒之间的音频并自动接合', params: [{ key: 'start', label: '起点（秒）', def: 0, step: 0.01, min: 0 }, { key: 'end', label: '终点（秒）', def: 1, step: 0.01, min: 0 }] },
    { op: 'silence', cat: '区间编辑', label: '静音区间', desc: '把 start–end 秒之间变为静音（保留时长）', params: [{ key: 'start', label: '起点（秒）', def: 0, step: 0.01, min: 0 }, { key: 'end', label: '终点（秒）', def: 1, step: 0.01, min: 0 }] },
    { op: 'gain_range', cat: '区间编辑', label: '选区增益', desc: '只对 start–end 秒区间调整增益', params: [{ key: 'start', label: '起点（秒）', def: 0, step: 0.01, min: 0 }, { key: 'end', label: '终点（秒）', def: 1, step: 0.01, min: 0 }, { key: 'db', label: '增益（dB）', def: -6, step: 0.5, min: -48, max: 24 }] },
    { op: 'insert_silence', cat: '区间编辑', label: '插入静音', desc: '在指定秒处插入一段静音（后续音频后移）', params: [{ key: 'at', label: '位置（秒）', def: 0, step: 0.01, min: 0 }, { key: 'dur', label: '静音时长（秒）', def: 1, step: 0.1, min: 0.05, max: 30 }] },
    { op: 'insert_audio', cat: '区间编辑', label: '插入 / 混入素材', desc: '把另一个素材插入当前素材（或覆盖混入）', params: [{ key: 'srcId', label: '素材', type: 'audio', def: '' }, { key: 'at', label: '插入位置（秒）', def: 0, step: 0.01, min: 0 }, { key: 'src_start', label: '源起点（秒）', def: 0, step: 0.01, min: 0 }, { key: 'src_end', label: '源终点（秒，留空=末尾）', def: '', step: 0.01, min: 0, optional: true }, { key: 'gain_db', label: '增益（dB）', def: 0, step: 0.5, min: -36, max: 24 }, { key: 'mode', label: '方式', type: 'select', options: [{ v: 'insert', l: '插入（后续后移）' }, { v: 'overwrite', l: '覆盖混入（不改变长度）' }], def: 'insert' }] },
  ];
  // ---- v0.7：动态 / 空间 / 调制（压缩、限幅、混响、合唱、声场宽度、音高颤动）
  AUDIO_OPS.push(
    { op: 'compressor', cat: '动态 / 空间', label: '压缩器', desc: '压缩动态范围：超过阈值的部分按压缩比衰减，再补偿增益', params: [
      { key: 'threshold_db', label: '阈值（dB）', def: -18, step: 1, min: -60, max: 0 }, { key: 'ratio', label: '压缩比（1–20）', def: 4, step: 0.5, min: 1, max: 20 },
      { key: 'attack_ms', label: '启动时间（ms）', def: 8, step: 1, min: 0.1, max: 200 }, { key: 'release_ms', label: '释放时间（ms）', def: 120, step: 5, min: 5, max: 2000 },
      { key: 'makeup_db', label: '补偿增益（dB）', def: 0, step: 0.5, min: -12, max: 24 }] },
    { op: 'limiter', cat: '动态 / 空间', label: '限幅器', desc: '把峰值限制在天花板以下，避免削波', params: [
      { key: 'ceiling_db', label: '天花板（dB）', def: -1, step: 0.5, min: -24, max: 0 }, { key: 'release_ms', label: '释放时间（ms）', def: 60, step: 5, min: 1, max: 1000 }] },
    { op: 'reverb', cat: '动态 / 空间', label: '混响', desc: '算法混响：房间大小 / 衰减 / 湿声 / 预延迟', params: [
      { key: 'room', label: '房间大小 0–1', def: 0.6, step: 0.05, min: 0, max: 1 }, { key: 'damp', label: '高频衰减 0–1', def: 0.4, step: 0.05, min: 0, max: 1 },
      { key: 'wet', label: '湿声 0–1', def: 0.25, step: 0.05, min: 0, max: 1 }, { key: 'predelay_ms', label: '预延迟（ms）', def: 20, step: 5, min: 0, max: 200 }] },
    { op: 'chorus_fx', cat: '动态 / 空间', label: '合唱效果', desc: '多个 LFO 调制延迟叠加，声音更宽更厚', params: [
      { key: 'rate', label: '速率（Hz）', def: 0.8, step: 0.1, min: 0.05, max: 8 }, { key: 'depth_ms', label: '深度（ms）', def: 4, step: 0.5, min: 0.2, max: 12 },
      { key: 'mix', label: '湿声 0–1', def: 0.5, step: 0.05, min: 0, max: 1 }, { key: 'voices', label: '叠加层数（1–6）', def: 2, step: 1, min: 1, max: 6 }] },
    { op: 'stereo_width', cat: '动态 / 空间', label: '立体声宽度', desc: '中/侧（M/S）调节声场宽度：<1 收窄，>1 展宽', params: [
      { key: 'width', label: '宽度（0–4，1=原样）', def: 1.5, step: 0.05, min: 0, max: 4 }] },
    { op: 'vibrato_fx', cat: '动态 / 空间', label: '音高颤动 Vibrato', desc: '周期性音高调制（调制延迟实现）', params: [
      { key: 'rate', label: '速率（Hz）', def: 5.5, step: 0.1, min: 0.5, max: 14 }, { key: 'depth_cents', label: '深度（音分）', def: 30, step: 5, min: 0, max: 300 },
      { key: 'mix', label: '干湿比 0–1', def: 1, step: 0.05, min: 0, max: 1 }] },
  );
  const AUDIO_OP_CATS = ['基础', '声道', '时间 / 音高', '滤波 / 音色', '修复', '区间编辑', '动态 / 空间'];

  // MIDI CC 可映射参数（v0.4 大幅扩展：轨道/八度/表情/虚拟位置/合唱/卡农/效果器参数/母带）
  const CC_TARGETS = [
    { value: '', label: '（未启用）' },
    { value: 'track.volume', label: '轨道音量' },
    { value: 'track.pan', label: '轨道声像' },
    { value: 'track.transpose', label: '轨道移调（半音）' },
    { value: 'track.octave', label: '轨道八度（-2~+2）' },
    { value: 'track.expression', label: '轨道表情（增益）' },
    { value: 'track.posX', label: '虚拟位置 · 左右' },
    { value: 'track.posY', label: '虚拟位置 · 远近' },
    { value: 'track.vibrato', label: '颤音深度' },
    { value: 'breath.strength', label: '换气强度' },
    { value: 'track.reverb', label: '轨道混响湿声' },
    { value: 'track.delay.mix', label: '延迟 · 湿声' },
    { value: 'track.delay.time', label: '延迟 · 时间' },
    { value: 'track.delay.feedback', label: '延迟 · 反馈' },
    { value: 'track.chorusFx.mix', label: '合唱效果器 · 湿声' },
    { value: 'track.eq.low', label: '均衡 · 低频 dB' },
    { value: 'track.eq.mid', label: '均衡 · 中频 dB' },
    { value: 'track.eq.high', label: '均衡 · 高频 dB' },
    { value: 'track.comp.threshold', label: '压缩器 · 阈值' },
    { value: 'track.comp.ratio', label: '压缩器 · 压缩比' },
    { value: 'track.sat.drive', label: '饱和器 · 驱动' },
    { value: 'track.chorus.detune', label: '合唱团 · 音分扰动' },
    { value: 'track.chorus.delay', label: '合唱团 · 先后延迟' },
    { value: 'track.chorus.gain', label: '合唱团 · 音量扰动' },
    { value: 'track.chorus.spread', label: '合唱团 · 声像展开' },
    { value: 'track.canon.delay', label: '卡农 · 进入间隔' },
    { value: 'track.canon.interval', label: '卡农 · 音程' },
    { value: 'track.canon.atten', label: '卡农 · 衰减' },
    { value: 'master.volume', label: '母带总音量' },
    { value: 'master.reverb', label: '母带混响湿声' },
    { value: 'master.limiter', label: '母带限幅上限' },
    { value: 'master.comp', label: '母带压缩阈值' },
  ];
  const CC_DEFAULT_MAP = {
    '1': 'track.vibrato', '2': 'breath.strength', '7': 'track.volume', '10': 'track.pan', '11': 'track.expression',
    '71': 'track.reverb', '72': 'track.delay.mix', '73': 'track.chorus.detune', '74': 'track.posX', '75': 'track.posY',
    '76': 'track.transpose', '77': 'track.octave', '78': 'track.chorus.spread', '91': 'master.volume', '92': 'track.chorus.gain',
    '93': 'track.canon.delay', '94': 'track.canon.interval', '95': 'track.posX',
  };

  // ------------------------------------------------------------------ 状态
  // v0.13.1：试听合成器默认音色直接取自 AudioEngine，避免两处默认值漂移
  const SYNTH_DEFAULT = (window.AudioEngine && AudioEngine.SYNTH_DEFAULT)
    ? Object.assign({}, AudioEngine.SYNTH_DEFAULT)
    : { wave: 'triangle', cutoff: 5200, resonance: 0.6, harmonic: 0.2, attack: 0.012, decay: 0.12, sustain: 0.72, release: 0.16, level: 1 };
  const prefs = { side: 'voices', sideOpen: true, inspTab: 'track', inspOpen: true, arrangeCollapsed: false, midiSound: true, midiQuant: true, chorusLinked: false, masterVol: 80, ccMap: {}, synth: null, lyricsDraft: '', snap: 0.25, sideW: 300, inspW: 296, arrH: 162, laneH: 44, loop: false, recGain: 80, inputDevice: '', outputDevice: '', lang: 'zh-CN', accent: 'blue', density: 'standard', confirmDelete: true, keybinds: null, workspace: 'modern', timeFormat: 'clock', snapOn: true, showMarks: true, metro: false, metroBeats: 4, metroSound: 'click', metroVol: 55, recCountIn: true, recCountBars: 1, recCountClick: true, recMode: 'free', recBars: 2 };
  // ================================================================== v0.13：快捷键自定义（动作表 / 组合键规范化）
  // 每个动作：id / 中文标签（同时作 i18n key）/ 分组 / 默认组合 / 说明 / 是否需工程 / 欢迎页是否放行
  const SHORTCUT_DEFS = [
    { id: 'new', label: '新建工程', group: '文件', keys: ['Ctrl+N'], desc: '打开新建工程弹窗', any: true },
    { id: 'open', label: '打开工程', group: '文件', keys: ['Ctrl+O'], desc: '选择 .psproj / .json 工程打开', any: true },
    { id: 'save', label: '保存工程', group: '文件', keys: ['Ctrl+S'], desc: '保存工程到本机与磁盘自动保存' },
    { id: 'render', label: '合成混音并试听', group: '文件', keys: ['Ctrl+Enter'], desc: '导出全部勾选格式并试听' },
    { id: 'settings', label: '设置中心', group: '文件', keys: ['Ctrl+,'], desc: '打开设置中心', any: true },
    { id: 'undo', label: '撤销', group: '编辑', keys: ['Ctrl+Z'], desc: '撤销上一步编辑' },
    { id: 'redo', label: '重做', group: '编辑', keys: ['Ctrl+Y', 'Ctrl+Shift+Z'], desc: '重做已撤销的编辑' },
    { id: 'selectAll', label: '全选音符', group: '编辑', keys: ['Ctrl+A'], desc: '全选当前人声轨音符' },
    { id: 'delete', label: '删除选中音符', group: '编辑', keys: ['Delete', 'Backspace'], desc: '删除当前选中的音符' },
    { id: 'zoomIn', label: '横向放大', group: '视图', keys: ['Ctrl+='], desc: '时间线横向放大' },
    { id: 'zoomOut', label: '横向缩小', group: '视图', keys: ['Ctrl+-'], desc: '时间线横向缩小' },
    { id: 'zoomReset', label: '重置缩放', group: '视图', keys: ['Ctrl+0'], desc: '恢复默认缩放' },
    { id: 'play', label: '播放 / 暂停', group: '播放', keys: ['Space'], desc: '播放或暂停' },
    { id: 'pause', label: '暂停 / 恢复', group: '播放', keys: ['P'], desc: '暂停或恢复播放' },
    { id: 'loop', label: '开关循环播放', group: '播放', keys: ['L'], desc: '切换循环播放' },
    { id: 'goStart', label: '播放头回到开头', group: '播放', keys: ['Home'], desc: '播放头跳到开头' },
    { id: 'goEnd', label: '播放头跳到末尾', group: '播放', keys: ['End'], desc: '播放头跳到末尾' },
    { id: 'record', label: '开始 / 停止录音', group: '播放', keys: ['Ctrl+Shift+R'], desc: '麦克风录音（同时生成音频轨）' },
    { id: 'toolSelect', label: '选择工具', group: '工具', keys: ['V'], desc: '切换到选择工具' },
    { id: 'toolPencil', label: '画笔工具', group: '工具', keys: ['B'], desc: '切换到画笔工具' },
    { id: 'toolEraser', label: '橡皮工具', group: '工具', keys: ['E'], desc: '切换到橡皮工具' },
    { id: 'toolEnvelope', label: '包络工具', group: '工具', keys: ['N'], desc: '切换到包络工具' },
    { id: 'toolDraw', label: '绘制工具', group: '工具', keys: ['D'], desc: '切换到绘制工具' },
    { id: 'toolMulti', label: '多工具', group: '工具', keys: ['M'], desc: '切换到多工具' },
    { id: 'transposeUp', label: '选中音符升半音', group: '音符', keys: ['↑'], desc: '选中音符 +1 半音；未选中时独奏该轨' },
    { id: 'transposeDown', label: '选中音符降半音', group: '音符', keys: ['↓'], desc: '选中音符 −1 半音；未选中时静音该轨' },
    { id: 'nudgeRight', label: '向右移动 / 播放头前进', group: '音符', keys: ['→'], desc: '选中音符按吸附右移；未选中时播放头 +1 拍' },
    { id: 'nudgeLeft', label: '向左移动 / 播放头后退', group: '音符', keys: ['←'], desc: '选中音符按吸附左移；未选中时播放头 −1 拍' },
  ];
  const SHORTCUT_GROUPS = ['文件', '编辑', '视图', '播放', '工具', '音符'];
  const KEYBIND_KEY = 'pillowsinger.keybinds.v1';
  const KEY_MAP = { ' ': 'Space', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
    Control: '', Shift: '', Alt: '', Meta: '', Escape: 'Esc', '': 'Backspace' };

  function comboFromEvent(e) {
    const parts = [];
    if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
    if (e.altKey) parts.push('Alt');
    let k = Object.prototype.hasOwnProperty.call(KEY_MAP, e.key) ? KEY_MAP[e.key] : e.key;
    if (!k || k === 'Unidentified' || k === 'Dead' || k === 'Process') return '';
    if (/^[a-z]$/i.test(k)) k = k.toUpperCase();
    // 符号键由 Shift 产生时不重复记 Shift，保证 Ctrl+Shift+= 与“Ctrl+=”一致
    const shiftSymbol = /^[^A-Za-z0-9]$/.test(k);
    if (e.shiftKey && !shiftSymbol) parts.push('Shift');
    if (shiftSymbol && parts.indexOf('Shift') >= 0) parts.splice(parts.indexOf('Shift'), 1);
    parts.push(k);
    return parts.join('+');
  }
  function comboValid(c) {
    if (typeof c !== 'string' || !c || c.length > 32) return false;
    const bits = c.split('+');
    if (!bits.length || bits.length > 4) return false;
    return bits.every((b) => /^(Ctrl|Alt|Shift|Esc|Enter|Space|Home|End|Delete|Backspace|Tab|↑|↓|←|→|[A-Z0-9]|F([1-9]|1[0-2])|[,.\-=/\\;'"`\[\]{}])$/.test(b));
  }
  function keybinds() {
    if (!state.keybinds) state.keybinds = {};
    return state.keybinds;
  }
  function keysOf(id) {
    const def = SHORTCUT_DEFS.find((d) => d.id === id);
    if (!def) return [];
    const k = keybinds()[id];
    if (Array.isArray(k)) return k.filter(comboValid);
    return def.keys.slice();
  }
  function loadKeybinds() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(KEYBIND_KEY) || 'null'); } catch (e) { raw = null; }
    state.keybinds = {};
    if (raw && typeof raw === 'object') {
      for (const d of SHORTCUT_DEFS) {
        if (Array.isArray(raw[d.id])) {
          const list = raw[d.id].filter(comboValid).slice(0, 3);
          if (list.length) state.keybinds[d.id] = list;
        }
      }
    }
  }
  function saveKeybinds() {
    try { localStorage.setItem(KEYBIND_KEY, JSON.stringify(state.keybinds || {})); } catch (e) { /* noop */ }
  }
  function resetKeybinds(id) {
    if (id) delete keybinds()[id];
    else state.keybinds = {};
    saveKeybinds();
  }
  function findShortcut(combo) {
    if (!combo) return null;
    for (const d of SHORTCUT_DEFS) if (keysOf(d.id).indexOf(combo) >= 0) return d.id;
    return null;
  }
  function comboOwner(combo, exceptId) {
    for (const d of SHORTCUT_DEFS) {
      if (d.id === exceptId) continue;
      if (keysOf(d.id).indexOf(combo) >= 0) return d;
    }
    return null;
  }
  function comboLabel(c) {
    return String(c || '').replace(/\+/g, ' + ');
  }
  function auditEvent(category, action, detail) {
    try {
      apiPost('/api/audit/event', { category: category || 'ui', action: action || '', detail: detail || '' }).catch(() => {});
    } catch (e) { /* noop */ }
  }

  const state = {
    hasProject: false, welcomeDisk: null,
    title: '未命名工程', bpm: 84, transpose: 0, snap: 0.25, snapOn: true, tool: 'select',
    tracks: [], activeTrackId: null, nextNoteId: 1,
    selection: new Set(), playhead: 0, pxPerBeat: 96, rowH: 16, scrollX: 0, scrollY: 0,
    master: { volume: 0, effects: [] }, formats: ['wav', 'mp3'], channels: 2,
    transport: { playing: false, paused: false, loop: false, mode: null, recording: false, recActive: new Map(), startBeat: 0 },
    render: { status: 'idle', jobId: null, url: null, dirty: true, result: null, progress: 0, stage: '', error: null, duration: 0 },
    library: { models: [], tts: [], ttsStatus: null, ttsCfg: null, formats: [], plugins: [], pluginErrors: [], pluginDir: 'plugins', health: null, ff: null, hardware: null },
    audio: { current: null, recent: [], analysis: null, sel: null, env: [], draw: [], ffAn: null, ffExport: null, fxChain: [], clipboard: null, sep: { running: false, jobId: null, progress: 0, stage: '', error: null, result: null, model: 'htdemucs' } },
    selectionStore: null,
    agent: { messages: [], busy: false, config: null, lastUsage: null },
    transcribe: { file: null, mode: 'midi', makeMusic: true, jobId: null, running: false, progress: 0, stage: '', error: null, result: null, modelId: '', tran: 0, noiceScale: 0.05, vcResult: null },
    train: { jobId: null, running: false, exp: '', status: 'idle', stage: '', progress: 0, log: '', error: null, result: null, lastExport: null },
    trainForm: { name: 'myvoice', datasetDir: '', steps: 1000, batchSize: 4, preprocessOnly: false },
    trainInfo: null,
    album: { title: '', artist: 'PillowSinger', year: String(new Date().getFullYear()), cover: '', formats: ['mp3', 'wav'], sel: new Set(['__mix__']), titles: {}, running: false, jobId: null, progress: 0, stage: '', result: null, error: null },
    ccMap: {},
    synth: Object.assign({}, SYNTH_DEFAULT),
    countIn: { active: false, kind: '', left: 0, total: 0 },
    ui: { side: 'voices', sideOpen: true, inspTab: 'track', inspOpen: true, arrangeCollapsed: false, midiSound: true, midiQuant: true, chorusLinked: false, showMarks: true, sideW: 300, inspW: 296, arrH: 162, laneH: 44 },
  };

  let editor = null, timeline = null;
  let undoStack = [], redoStack = [];
  let saveTimer = 0, prefsTimer = 0;
  let filePick = null;
  // 工程压缩包（.psproj）与磁盘自动保存（断电保护）
  let projectId = '';
  let projectFilePath = ''; // 当前工程关联的磁盘 .psproj 路径（打开 / 另存为时记录，供右键菜单用）
  let diskSaveTimer = 0, diskSaveBusy = false, diskSaveAgain = false;
  const diskInfo = { savedAt: 0, serverSavedAt: 0, size: 0, state: 'idle', error: null, skipped: false, savedFile: '', recovered: '' };
  function newProjectId() { let s = ''; for (let i = 0; i < 8; i++) s += '0123456789abcdef'[Math.floor(Math.random() * 16)]; return s; }
  function ensureProjectId(v) { return /^[a-f0-9]{6,16}$/.test(String(v || '')) ? String(v) : newProjectId(); }
  function hhmmss(d) { const p = (n) => String(n).padStart(2, '0'); return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; }
  let renderToken = 0, trToken = 0, trainToken = 0, albToken = 0;
  let healthOk = false, healthSig = '', healthSigNew = '', healthTimer = 0;
  let modalEsc = null;
  const midi = new MIDI.WebMidiInput();
  const midiHeld = new Set();
  const midiLive = new Map(); // 音高 → AudioEngine 持续音 handle（真 MIDI / 界面琴键共用）

  // ------------------------------------------------------------------ 桌面端（Tauri 2）桥接
  // 在 withGlobalTauri 下 window.__TAURI__.core.invoke 调用 Rust 命令：
  //   pick_files / pick_save_path（tauri-plugin-dialog 系统原生对话框）、probe_paths、read_local_file、write_local_file、reveal_path、open_path
  // 浏览器里 isTauri 为 false，自动回退到隐藏 <input type=file> / HTML5 拖放。
  const TAURI = (typeof window !== 'undefined' && window.__TAURI__) ? window.__TAURI__ : null;
  const isTauri = !!(TAURI && TAURI.core && typeof TAURI.core.invoke === 'function');
  async function invokeTauri(cmd, args) { return await TAURI.core.invoke(cmd, args || {}); }
  const baseName = (p) => String(p == null ? '' : p).split(/[\\/]/).filter(Boolean).pop() || String(p == null ? '' : p);
  const NATIVE_AUDIO_EXTS = ['wav', 'mp3', 'flac', 'ogg', 'oga', 'opus', 'm4a', 'aac', 'wma', 'aiff', 'aif', 'amr', 'webm', 'mp4', 'mkv', 'mov', 'avi', 'ts', 'mka', 'caf', 'wv', 'ape', '3gp'];
  const NATIVE_MODEL_EXTS = ['plnp', 'pth', 'pt', 'ckpt', 'safetensors', 'yaml', 'yml', 'bin', 'txt'];
  const NATIVE_IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'];
  const NATIVE_FILTERS = {
    project: [{ name: 'PillowSinger 工程', extensions: ['psproj', 'json'] }],
    audio: [{ name: '音频文件', extensions: NATIVE_AUDIO_EXTS }],
    midi: [{ name: 'MIDI 文件', extensions: ['mid', 'midi'] }],
    model: [{ name: '音色模型 / .PLNP', extensions: ['plnp', 'json', 'pth', 'pt', 'ckpt', 'safetensors', 'yaml', 'yml', 'bin', 'txt'] }],
    image: [{ name: '图片', extensions: NATIVE_IMAGE_EXTS }],
  };
  const AUDIO_EXT_SET = new Set(NATIVE_AUDIO_EXTS);
  const MODEL_EXT_SET = new Set(NATIVE_MODEL_EXTS);
  const IMAGE_EXT_SET = new Set(NATIVE_IMAGE_EXTS);

  // ------------------------------------------------------------------ 工具
  async function api(url, opts) {
    let r;
    try { r = await fetch(url, opts); } catch (e) { throw new Error('无法连接后端服务（请确认 server 已启动）'); }
    let data = null;
    try { data = await r.json(); } catch (e) { data = null; }
    if (!r.ok) {
      let msg = data && (data.error || data.detail);
      if (msg && typeof msg !== 'string') msg = JSON.stringify(msg);
      throw new Error(msg || `请求失败（HTTP ${r.status}）`);
    }
    return data || {};
  }
  const apiGet = (u) => api(u, { cache: 'no-store' });
  const apiPost = (u, body) => api(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  function toast(msg, kind) {
    const root = $('#toastRoot');
    if (!root) return;
    while (root.children.length >= 4) root.removeChild(root.firstChild);
    const el = document.createElement('div');
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.textContent = String(msg);
    root.appendChild(el);
    setTimeout(() => { try { el.remove(); } catch (e) { /* noop */ } }, kind === 'err' ? 4200 : 2800);
  }
  function setStatus(msg) { const el = $('#statusMsg'); if (el) el.textContent = String(msg || ''); }
  function setSaveState(t) { const el = $('#saveState'); if (el) el.textContent = t; }
  function updateDocTitle() { const el = $('#tbDocTitle'); if (el) el.textContent = state.hasProject ? (state.title || '未命名工程') : ts('未打开工程'); }

  function triggerDownload(url, filename) {
    const a = document.createElement('a');
    a.href = url;
    if (filename) a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  function downloadBlob(name, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) { /* noop */ } }, 4000);
  }

  // ------------------------------------------------------------------ 弹窗
  function openModal(title, html) {
    const root = $('#modalRoot');
    root.classList.remove('hidden');
    root.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><div class="modal-head"><h3>${esc(title)}</h3><button class="btn icon sm ghost" data-modal-close title="关闭">${ic('close')}</button></div><div class="modal-body">${html}</div></div>`;
    const m = {
      root,
      close() { root.classList.add('hidden'); root.innerHTML = ''; modalEsc = null; },
      busy(on) { root.querySelectorAll('[data-modal-go]').forEach((b) => { b.disabled = !!on; }); },
    };
    modalEsc = () => m.close();
    root.onclick = (e) => {
      if (e.target === root) { m.close(); return; }
      if (e.target.closest('[data-modal-close]')) m.close();
    };
    return m;
  }
  function closeModal() { const root = $('#modalRoot'); if (root) { root.classList.add('hidden'); root.innerHTML = ''; } modalEsc = null; }
  function confirmModal(title, html, okText, danger) {
    return new Promise((resolve) => {
      const m = openModal(title, `${html}<div class="btn-row" style="justify-content:flex-end;margin-bottom:0"><button class="btn" data-modal-cancel>取消</button><button class="btn ${danger ? 'danger' : 'primary'}" data-modal-ok>${esc(okText || '确定')}</button></div>`);
      m.root.querySelector('[data-modal-cancel]').onclick = () => { m.close(); resolve(false); };
      m.root.querySelector('[data-modal-ok]').onclick = () => { m.close(); resolve(true); };
    });
  }

  // ------------------------------------------------------------------ 轨道 / 文档规范化
  function firstTts() {
    const t = state.library.tts || [];
    if (prefs.ttsVoice) { const hit = t.find((x) => x.id === prefs.ttsVoice); if (hit) return hit.id; }
    const local = t.find((x) => x.engine === 'indextts' && x.available);
    return (local && local.id) || (t[0] && t[0].id) || 'zh-CN-XiaoyiNeural';
  }
  function defaultModelId() {
    const ms = state.library.models || [];
    if (prefs.modelId) { const hit = ms.find((x) => x.id === prefs.modelId); if (hit) return hit.id; }
    const m = ms.find((x) => x.builtin && x.kind === 'svc') || ms.find((x) => x.kind === 'svc') || ms.find((x) => x.kind === 'vits') || ms[0];
    return m ? m.id : null;
  }
  function normalizeFx(list) {
    return (Array.isArray(list) ? list : []).filter((e) => e && typeof e.plugin === 'string').slice(0, 24).map((e) => {
      const params = {};
      if (e.params && typeof e.params === 'object') for (const k of Object.keys(e.params)) { const v = Number(e.params[k]); if (Number.isFinite(v)) params[k] = v; }
      return { plugin: e.plugin, enabled: e.enabled !== false, params };
    });
  }
  // ---------------------------------------------------------------- v0.4：合唱 / 卡农 / 声道 / 空间 规范化
  const MAX_CHANNELS = 8, MAX_CHORUS_VOICES = 12, MAX_CANON_PARTS = 6, MAX_SEGMENTS = 64;
  const cl = (v, lo, hi, def) => { const n = (v == null || v === '') ? def : Number(v); return Number.isFinite(n) ? clamp(n, lo, hi) : def; };
  // ---------------------------------------------------------------- v0.5：唱法预设 / 演唱技巧（与 server/styles.py 规则一致）
  const STYLES = [
    { id: 'pop', label: '流行', desc: '自然流行唱腔：标准颤音、轻起音滑入' },
    { id: 'soft', label: '轻声', desc: '轻声细语：起音柔、音色偏暗、少量气声' },
    { id: 'air', label: '气声', desc: '气声唱法：大量气声与呼吸噪声、柔和起音' },
    { id: 'falsetto', label: '假声', desc: '假声：共振峰上移、音色薄而亮、带气声' },
    { id: 'belcanto', label: '美声', desc: '美声：宽颤音、稳定起音、明亮共鸣' },
    { id: 'folk', label: '民族', desc: '民族唱法：明亮靠前、颤音较密、起音干脆' },
    { id: 'opera', label: '戏腔', desc: '戏腔 / 戏曲：高共振峰、很亮的音色、快速颤音与甩腔' },
    { id: 'child', label: '童声', desc: '童声：共振峰明显上移、音色清亮、颤音轻' },
    { id: 'husky', label: '烟嗓', desc: '烟嗓 / 沙哑：嗓音抖动、少量驱动与气声、共振峰略低' },
    { id: 'cry', label: '哭腔', desc: '哭腔：较深颤音、抽泣式音量起伏、明显起音下滑与气声' },
    { id: 'belt', label: '力量', desc: '高音爆发：强起音、驱动饱和、更亮的音色' },
    { id: 'rap', label: '念白', desc: '念白 / 说唱：无颤音、起音短促、音高平直' },
    { id: 'mountain', label: '山歌', desc: '原生态山歌：高亢明亮、起音甩腔、颤音密' },
    { id: 'dream', label: '梦喃', desc: '梦喃 / 耳语感：强气声、慢颤音、柔起音' },
  ];
  const STYLE_MAP = {}; for (const st of STYLES) STYLE_MAP[st.id] = st;
  const STYLE_IDS = STYLES.map((x) => x.id);
  const SUSTAIN_KINDS = ['', 'hold', 'cresc', 'dim', 'swell'];
  const SUSTAIN_LABELS = { '': '', hold: '长音·保持', cresc: '长音·渐强', dim: '长音·渐弱', swell: '长音·枣核' };
  const GRACE_KINDS = ['single', 'double', 'mordent'];
  const GRACE_KIND_LABELS = { single: '单倚音', double: '复倚音', mordent: '波音' };
  const DIR_ARROW = { up: '↑', down: '↓' };
  const SLIDE_KINDS = ['up', 'down', 'fall', 'rise'];
  const SLIDE_LABELS = { up: '上滑入', down: '下滑入', fall: '尾音下滑', rise: '尾音上滑' };
  const YI_VOWELS = ['yi', 'a', 'o', 'e', 'u'];
  const YI_VOWEL_LABELS = { yi: 'yi（衣）', a: 'a（啊）', o: 'o（哦）', e: 'e（诶）', u: 'u（呜）' };
  function normStyle(raw) { const v = String(raw || '').trim().toLowerCase(); return STYLE_MAP[v] ? v : 'pop'; }
  function normSustain(v) { const x = String(v || '').trim().toLowerCase(); return SUSTAIN_KINDS.includes(x) ? x : ''; }
  function normGrace(raw) {
    if (!raw || typeof raw !== 'object' || !raw.dir) return null;
    const kind = String(raw.kind || 'single').toLowerCase();
    return {
      dir: String(raw.dir).toLowerCase() === 'down' ? 'down' : 'up',
      kind: GRACE_KINDS.includes(kind) ? kind : 'single',
      semis: Math.round(cl(raw.semis, 1, 7, 2)),
      ms: Math.round(cl(raw.ms, 30, 300, 70)),
    };
  }
  function normRun(raw) {
    if (!raw || typeof raw !== 'object' || !raw.dir) return null;
    return {
      dir: String(raw.dir).toLowerCase() === 'down' ? 'down' : 'up',
      steps: Math.round(cl(raw.steps, 2, 8, 4)),
      semis: Math.round(cl(raw.semis, 1, 3, 2)),
      frac: round3(cl(raw.frac, 0.2, 0.75, 0.45)),
    };
  }
  function normSlide(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const kind = String(raw.kind || raw.type || '').toLowerCase();
    if (!SLIDE_KINDS.includes(kind)) return null;
    const tail = kind === 'fall' || kind === 'rise';
    return {
      kind,
      semis: Math.round(cl(raw.semis, 0.5, 12, tail ? 3 : 2) * 100) / 100,
      ms: Math.round(cl(raw.ms, 30, 500, tail ? 180 : 120)),
    };
  }
  function normYi(raw) {
    if (raw == null || raw === false || raw === 0) return null;
    if (raw === true) return { ms: 320, vowel: 'yi' };
    if (typeof raw === 'number') return raw > 0 ? { ms: Math.round(cl(raw, 80, 1200, 320)), vowel: 'yi' } : null;
    if (typeof raw !== 'object') return null;
    if ('on' in raw || 'enabled' in raw) {
      const on = ('on' in raw) ? raw.on : raw.enabled;
      if (!on) return null;
    }
    if ('ms' in raw) { const m = Number(raw.ms); if (!Number.isFinite(m) || m <= 0) return null; }
    const vw = String(raw.vowel || 'yi').trim().toLowerCase();
    return { ms: Math.round(cl(raw.ms, 80, 1200, 320)), vowel: YI_VOWELS.includes(vw) ? vw : 'yi' };
  }
  function noteTech(n) {
    const o = n && typeof n === 'object' ? n : {};
    return { sustain: normSustain(o.sustain), grace: normGrace(o.grace), run: normRun(o.run), slide: normSlide(o.slide), yi: normYi(o.yi) };
  }
  function hasTech(n) { return !!(n && (normSustain(n.sustain) || normGrace(n.grace) || normRun(n.run) || normSlide(n.slide) || normYi(n.yi))); }
  function noteTechLabels(n) {
    const out = []; if (!n) return out;
    const s = normSustain(n.sustain), g = normGrace(n.grace), r = normRun(n.run), sl = normSlide(n.slide), yi = normYi(n.yi);
    if (s) out.push(SUSTAIN_LABELS[s]);
    if (g) out.push(`${GRACE_KIND_LABELS[g.kind] || '倚音'}${DIR_ARROW[g.dir] || ''}${g.semis}`);
    if (r) out.push(`转音${DIR_ARROW[r.dir] || '↑'}${r.steps}级`);
    if (sl) out.push(SLIDE_LABELS[sl.kind] || '滑音');
    if (yi) out.push(`yi音·${yi.vowel} ${yi.ms}ms`);
    return out;
  }
  function normPos(p) { const o = p && typeof p === 'object' ? p : {}; return { x: round3(cl(o.x, -1, 1, 0)), y: round3(cl(o.y, 0, 1, 0)) }; }
  function normSegments(list) {
    const out = [];
    for (let i = 0; i < (Array.isArray(list) ? list.length : 0) && out.length < MAX_SEGMENTS; i++) {
      const s = list[i]; if (!s || typeof s !== 'object') continue;
      const st = Number(s.start), en = Number(s.end);
      if (!Number.isFinite(st) || !Number.isFinite(en) || st < 0 || en <= st + 1e-4) continue;
      out.push({ id: String(s.id || ('s' + (i + 1))).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 16) || ('s' + (i + 1)), start: round3(st), end: round3(en), channel: clamp(Math.round(cl(s.channel, 0, MAX_CHANNELS, 0)), 0, MAX_CHANNELS), gain: round3(cl(s.gain, -24, 12, 0)) });
    }
    return out.sort((a, b) => a.start - b.start);
  }
  function normVoice(v) {
    const o = v && typeof v === 'object' ? v : {};
    return { octave: clamp(Math.round(cl(o.octave, -2, 2, 0)), -2, 2), detune: round3(cl(o.detune, -50, 50, 0)), delay: clamp(Math.round(cl(o.delay, 0, 200, 0)), 0, 200), gain: round3(cl(o.gain, -18, 12, 0)), pan: round3(cl(o.pan, -1, 1, 0)), channel: clamp(Math.round(cl(o.channel, 0, MAX_CHANNELS, 0)), 0, MAX_CHANNELS), modelId: String(o.modelId || '').slice(0, 64), ttsVoice: String(o.ttsVoice || '').slice(0, 64) };
  }
  // 确定性伪随机（与后端 ensemble.py 的算法相互独立：声部参数由前端生成后随工程保存，后端只做规范化）
  function chorusRng(seed) { let a = (Math.imul((Number(seed) || 1) + 0x9e3779b9, 0x85ebca6b) ^ 0x5bd1e995) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function genChorusVoices(count, seed, detune, delay, jitter, gainVar, spread) {
    const n = clamp(Math.round(Number(count) || 2), 1, MAX_CHORUS_VOICES) - 1;
    const rng = chorusRng(seed);
    const out = [];
    for (let i = 0; i < n; i++) {
      const sgn = i % 2 === 0 ? 1 : -1;
      out.push(normVoice({
        octave: 0,
        detune: sgn * (0.35 + 0.65 * rng()) * Number(detune || 0),
        delay: Math.max(0, Number(delay || 0) + (rng() * 2 - 1) * Number(jitter || 0)),
        gain: -rng() * Number(gainVar || 0),
        pan: sgn * (0.4 + 0.6 * rng()) * Number(spread || 0),
      }));
    }
    return out;
  }
  function normChorus(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const seed = Math.max(1, Math.min(999999, Math.round(cl(r.seed, 1, 999999, 20260101))));
    const base = {
      enabled: !!r.enabled, seed,
      detune: Math.round(cl(r.detune, 0, 50, 8)), delay: Math.round(cl(r.delay, 0, 120, 14)),
      jitter: Math.round(cl(r.jitter, 0, 60, 8)), gainVar: round3(cl(r.gainVar, 0, 12, 3)), spread: round3(cl(r.spread, 0, 1, 0.7)),
      voices: [],
    };
    if (Array.isArray(r.voices)) {
      base.voices = r.voices.slice(0, MAX_CHORUS_VOICES - 1).map(normVoice);
      base.count = clamp(Math.round(Number(r.count) || (base.voices.length + 1)), 1, MAX_CHORUS_VOICES);
      if (base.voices.length > base.count - 1) base.voices = base.voices.slice(0, base.count - 1);
      while (base.voices.length < base.count - 1) base.voices.push(normVoice({}));
    } else {
      base.count = clamp(Math.round(cl(r.count, 1, MAX_CHORUS_VOICES, 1)), 1, MAX_CHORUS_VOICES);
      if (base.count > 1) base.voices = genChorusVoices(base.count, seed, base.detune, base.delay, base.jitter, base.gainVar, base.spread);
    }
    return base;
  }
  function normCanon(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    return {
      enabled: !!r.enabled, parts: clamp(Math.round(cl(r.parts, 2, MAX_CANON_PARTS, 3)), 2, MAX_CANON_PARTS),
      delay: round3(cl(r.delay, 0.25, 16, 2)), interval: clamp(Math.round(cl(r.interval, -24, 24, 0)), -24, 24),
      atten: round3(cl(r.atten, 0, 12, 3)), spread: round3(cl(r.spread, 0, 1, 0.4)),
    };
  }
  function canonParts(c) {
    if (!c || !c.enabled || c.parts < 2) return [];
    const out = [];
    for (let k = 1; k < c.parts; k++) out.push({ index: k, delay: c.delay * k, semis: c.interval * k, gain: -c.atten * k, pan: c.spread * (k % 2 ? 1 : -1) * Math.min(1, 0.6 + 0.2 * k) });
    return out;
  }

  // v0.11：音频轨片段剪辑（start=时间线起始拍；trimStart/trimEnd=素材内裁剪秒数）
  function ensureAudioClip(au) {
    if (!au) return null;
    const dur = Math.max(0, Number(au.duration) || 0);
    let ts = clamp(Number(au.trimStart) || 0, 0, dur);
    const teIn = au.trimEnd == null ? dur : Number(au.trimEnd);
    let te = dur > 0 ? clamp(Number.isFinite(teIn) ? teIn : dur, Math.min(dur, ts + Math.min(0.02, dur)), dur) : 0;
    if (dur > 0 && te - ts < 0.02) { ts = Math.max(0, Math.min(ts, dur - Math.min(0.02, dur))); te = Math.min(dur, ts + Math.min(0.02, dur)); }
    au.duration = dur;
    au.start = round3(clamp(Number(au.start) || 0, 0, 4096));
    au.trimStart = round3(ts);
    au.trimEnd = round3(te);
    au.channels = clamp(Math.round(cl(au.channels, 1, MAX_CHANNELS, 2)), 1, MAX_CHANNELS);
    return au;
  }
  function audioClipOf(t) {
    const a = t && t.audio; if (!a || !a.id) return null;
    const dur = Math.max(0, Number(a.duration) || 0);
    const ts = clamp(Number(a.trimStart) || 0, 0, dur);
    const teRaw = a.trimEnd == null ? dur : Number(a.trimEnd);
    const te = dur > 0 ? clamp(Number.isFinite(teRaw) ? teRaw : dur, Math.min(dur, ts + Math.min(0.02, dur)), dur) : 0;
    const clipSec = Math.max(0, te - ts);
    return { dur, ts, te, clipSec, start: Math.max(0, Number(a.start) || 0), clipBeats: clipSec * state.bpm / 60 };
  }
  function normalizeTrack(t) {
    if (!t || typeof t !== 'object') return null;
    const kind = t.kind === 'audio' ? 'audio' : 'vocal';
    const out = {
      id: String(t.id || uid('t')), kind,
      name: (String(t.name == null ? '' : t.name).trim().slice(0, 40)) || (kind === 'vocal' ? '人声' : '音频'),
      volume: clamp(Number(t.volume) || 0, -48, 24), pan: clamp(Number(t.pan) || 0, -1, 1),
      expression: cl(t.expression, 0, 1.5, 1), octave: clamp(Math.round(cl(t.octave, -2, 2, 0)), -2, 2),
      channel: clamp(Math.round(cl(t.channel, 0, MAX_CHANNELS, 0)), 0, MAX_CHANNELS),
      pos: normPos(t.pos), segments: normSegments(t.segments),
      muted: !!t.muted, solo: !!t.solo, transpose: clamp(Math.round(Number(t.transpose) || 0), -24, 24),
      effects: normalizeFx(t.effects),
      chorus: kind === 'vocal' ? normChorus(t.chorus) : undefined,
      canon: kind === 'vocal' ? normCanon(t.canon) : undefined,
    };
    if (kind !== 'vocal') { delete out.chorus; delete out.canon; }
    if (kind === 'vocal') {
      const raw = Array.isArray(t.notes) ? t.notes.slice(0, MAX_NOTES) : [];
      let mx = 0;
      for (const n of raw) { const id = Number(n && n.id); if (Number.isFinite(id) && id > mx) mx = id; }
      let auto = mx + 1;
      const used = new Set();
      out.notes = raw.map((n) => {
        let id = Number(n && n.id);
        if (!Number.isFinite(id) || id <= 0 || used.has(id)) id = auto++;
        used.add(id);
        return { id, start: Math.max(0, round3(Number(n.start) || 0)), dur: clamp(round3(Number(n.dur) || 0.5), 0.06, 64), pitch: clamp(Math.round(Number(n.pitch) || 60), MIN_PITCH, MAX_PITCH), vel: clamp(Math.round(Number(n.vel) || 100), 1, 127), lyric: String(n.lyric == null ? '' : n.lyric).slice(0, 12), ...noteTech(n) };
      }).sort((a, b) => a.start - b.start || a.pitch - b.pitch || a.id - b.id);
      out._maxNoteId = Math.max(mx, 0, ...out.notes.map((n) => n.id));
      out.style = normStyle(t.style);
      out.modelId = t.modelId ? String(t.modelId) : null;
      out.backEngine = t.backEngine === 'guide' ? 'guide' : 'svc';
      out.ttsVoice = String(t.ttsVoice || firstTts());
      out.vibrato = clamp(t.vibrato == null ? 0.6 : Number(t.vibrato) || 0, 0, 1.5);
      out.noiceScale = clamp(t.noiceScale == null ? 0.05 : Number(t.noiceScale) || 0, 0, 1);
      const br = t.breath && typeof t.breath === 'object' ? t.breath : {};
      out.breath = { auto: br.auto !== false, strength: clamp(br.strength == null ? 0.8 : Number(br.strength) || 0, 0, 2), length: clamp(br.length == null ? 0.3 : Number(br.length) || 0.3, 0.08, 0.8) };
      out.breaths = (Array.isArray(t.breaths) ? t.breaths : []).map(Number).filter((b) => Number.isFinite(b) && b >= 0).map((b) => round3(b)).slice(0, 200).sort((a, b) => a - b);
    } else {
      let au = null;
      if (t.audio && typeof t.audio.id === 'string' && /^[a-f0-9]{6,32}$/.test(t.audio.id)) {
        au = ensureAudioClip({
          id: t.audio.id, name: String(t.audio.name || '音频').slice(0, 80),
          duration: Math.max(0, Number(t.audio.duration) || 0),
          channels: clamp(Math.round(cl(t.audio.channels, 1, MAX_CHANNELS, 2)), 1, MAX_CHANNELS),
          peaks: Array.isArray(t.audio.peaks) ? t.audio.peaks.slice(0, 900).map((v) => clamp(Number(v) || 0, 0, 1)) : null,
          start: t.audio.start, trimStart: t.audio.trimStart, trimEnd: t.audio.trimEnd == null ? (Number(t.audio.duration) || 0) : t.audio.trimEnd,
        });
      }
      out.audio = au;
    }
    return out;
  }
  function normalizeTracks(list, minNextId) {
    const out = []; const seen = new Set(); let nid = Math.max(1, Number(minNextId) || 1);
    for (const raw of Array.isArray(list) ? list.slice(0, MAX_TRACKS) : []) {
      const t = normalizeTrack(raw);
      if (!t) continue;
      if (seen.has(t.id)) t.id = uid('t');
      seen.add(t.id);
      if (t.kind === 'vocal') { const mx = t._maxNoteId || 0; delete t._maxNoteId; if (mx + 1 > nid) nid = mx + 1; }
      out.push(t);
    }
    return { tracks: out, nextId: nid };
  }
  function makeVocalTrack(name, notes) {
    const t = normalizeTrack({ kind: 'vocal', name: name || '人声', notes: notes || [], modelId: defaultModelId(), ttsVoice: firstTts() });
    delete t._maxNoteId;
    return t;
  }
  function makeAudioTrack(meta, name) {
    const t = normalizeTrack({ kind: 'audio', name: name || (meta && meta.name) || '音频', audio: meta ? { id: meta.id, name: meta.name, duration: meta.duration, channels: meta.channels || 2, peaks: meta.peaks } : null });
    return t;
  }
  function ensureTrackDefaults() {
    const ms = state.library.models || [], ts = state.library.tts || [], dm = defaultModelId();
    for (const t of state.tracks) {
      if (t.kind !== 'vocal') continue;
      if (!t.modelId || (ms.length && !ms.some((m) => m.id === t.modelId))) t.modelId = dm;
      if (ts.length && !ts.some((v) => v.id === t.ttsVoice)) t.ttsVoice = ts[0].id;
    }
  }

  function buildDemoDoc() {
    const notes = []; let id = 1, cursor = 0;
    for (const ph of DEMO_PHRASES) {
      let t = cursor;
      for (const [ly, pitch, dur] of ph) { notes.push({ id: id++, start: t, dur, pitch, lyric: ly, vel: 100 }); t += dur; }
      cursor = t + 1;
    }
    const vt = makeVocalTrack('主唱 · 晚风与星', notes);
    return { title: '晚风与星 · 示例', bpm: 84, transpose: 0, snap: 0.25, master: { volume: 0, effects: [] }, formats: ['wav', 'mp3'], tracks: [vt], nextNoteId: id, activeTrackId: vt.id, pxPerBeat: 96, rowH: 16, playhead: 0 };
  }
  function findDemoSong(id) { return DEMO_SONGS.find((s) => s.id === id) || null; }
  function buildSongDoc(id) {
    const song = findDemoSong(id) || DEMO_SONGS[0];
    const notes = []; let noteId = 1, cursor = 0;
    for (const ph of song.phrases) {
      let t = cursor;
      for (const [ly, pitch, dur] of ph) { notes.push({ id: noteId++, start: t, dur, pitch, lyric: ly, vel: 100 }); t += dur; }
      cursor = t + (song.gap || 0.5);
    }
    const vt = makeVocalTrack(song.track, notes);
    return { title: song.name + ' · 示例', bpm: song.bpm, transpose: 0, snap: 0.25, master: { volume: 0, effects: [] }, formats: ['wav', 'mp3'], tracks: [vt], nextNoteId: noteId, activeTrackId: vt.id, pxPerBeat: 96, rowH: 16, playhead: 0 };
  }
  function buildEmptyDoc() {
    const vt = makeVocalTrack('主唱', []);
    return { title: '未命名工程', bpm: 84, transpose: 0, snap: 0.25, master: { volume: 0, effects: [] }, formats: ['wav', 'mp3'], tracks: [vt], nextNoteId: 1, activeTrackId: vt.id, pxPerBeat: 96, rowH: 16, playhead: 0 };
  }
  function sanitizeDoc(p) {
    if (!p || typeof p !== 'object' || !Array.isArray(p.tracks)) return null;
    const { tracks, nextId } = normalizeTracks(p.tracks, p.nextNoteId);
    if (!tracks.length) return null;
    const okSnap = [1, 0.5, 0.25, 0.125].includes(Number(p.snap)) ? Number(p.snap) : 0.25;
    return {
      title: String(p.title || '未命名工程').slice(0, 80),
      bpm: clamp(Math.round(Number(p.bpm) || 84), 40, 220),
      transpose: clamp(Math.round(Number(p.transpose) || 0), -24, 24),
      snap: okSnap,
      master: { volume: clamp(Number(p.master && p.master.volume) || 0, -24, 12), effects: normalizeFx(p.master && p.master.effects) },
      formats: Array.isArray(p.formats) ? p.formats.filter((f) => typeof f === 'string') : [],
      channels: clamp(Math.round(cl(p.channels, 1, MAX_CHANNELS, 2)), 1, MAX_CHANNELS),
      tracks, nextNoteId: Math.max(nextId, Number(p.nextNoteId) || 1),
      activeTrackId: tracks.some((t) => t.id === p.activeTrackId) ? p.activeTrackId : tracks[0].id,
      pxPerBeat: clamp(Number(p.pxPerBeat) || 96, 28, 240), rowH: clamp(Number(p.rowH) || 16, 10, 30),
      playhead: Math.max(0, Number(p.playhead) || 0),
      projectId: /^[a-f0-9]{6,16}$/.test(String(p.projectId || '')) ? String(p.projectId) : '',
      updated: Number(p.updated) || 0,
    };
  }
  function serializeDoc() {
    if (!projectId) projectId = newProjectId();
    return {
      version: 5, title: state.title, bpm: state.bpm, transpose: state.transpose, snap: state.snap,
      master: clone(state.master), formats: state.formats.slice(), channels: state.channels || 2, tracks: clone(state.tracks),
      activeTrackId: state.activeTrackId, nextNoteId: state.nextNoteId, playhead: round3(state.playhead),
      pxPerBeat: state.pxPerBeat, rowH: state.rowH,
      projectId, updated: Date.now(),
    };
  }

  // ------------------------------------------------------------------ app（供编辑器 / 时间线 / 面板调用）
  function activeTrack() { return state.tracks.find((t) => t.id === state.activeTrackId) || null; }
  function activeVocal() { const t = activeTrack(); return t && t.kind === 'vocal' ? t : null; }
  function selectedNotes() {
    const t = activeVocal(); if (!t) return [];
    return [...state.selection].map((id) => t.notes.find((n) => n.id === id)).filter(Boolean);
  }
  function totalBeats() {
    let mx = 0;
    for (const t of state.tracks) {
      if (t.kind === 'vocal') {
        for (const n of t.notes) mx = Math.max(mx, n.start + n.dur);
        for (const b of t.breaths || []) mx = Math.max(mx, b);
        if (t.canon && t.canon.enabled && t.canon.parts > 1) mx += (t.canon.parts - 1) * t.canon.delay;
      } else {
        const c = audioClipOf(t);
        if (c && c.dur > 0) mx = Math.max(mx, c.start + c.clipBeats);
      }
    }
    return Math.max(64, Math.ceil((mx + 4) / 4) * 4);
  }
  function redrawAll() { if (editor) editor.redraw(); if (timeline) timeline.redraw(); }

  // ------------------------------------------------------------------ 持续音（长按发声 / 松键释放）
  // 同一音高重复 noteOn 先释放旧音，避免叠加粘音；失焦 / 停走带 / 关工程时统一清掉。
  function startLiveNote(pitch, vel, sound) {
    const p = clamp(Math.round(Number(pitch) || 0), 0, 127);
    const prev = midiLive.get(p);
    if (prev) { try { AudioEngine.noteOff(prev); } catch (e) { /* noop */ } midiLive.delete(p); }
    if (sound !== false) {
      try {
        AudioEngine.unlock();
        midiLive.set(p, AudioEngine.noteOn(p, state.transpose, vel == null ? 100 : vel));
      } catch (e) { /* noop */ }
    }
    midiHeld.add(p);
  }
  function endLiveNote(pitch) {
    const p = clamp(Math.round(Number(pitch) || 0), 0, 127);
    const h = midiLive.get(p);
    if (h) { try { AudioEngine.noteOff(h); } catch (e) { /* noop */ } midiLive.delete(p); }
    midiHeld.delete(p);
  }
  function stopLiveNotes() {
    for (const h of midiLive.values()) { try { AudioEngine.noteOff(h); } catch (e) { /* noop */ } }
    midiLive.clear(); midiHeld.clear();
    try { AudioEngine.releaseAll(); } catch (e) { /* noop */ }
    if (editor) { editor.heldKeys.clear(); editor.redraw(); }
  }

  const app = {
    state,
    STYLE_MAP,
    get editor() { return editor; },
    get timeline() { return timeline; },
    get midiHeldKeys() { return midiHeld; },
    activeTrack,
    notes() { const t = activeVocal(); return t ? t.notes : []; },
    getNote(id) { const t = activeVocal(); return t ? (t.notes.find((n) => n.id === id) || null) : null; },
    totalBeats,

    snapshot() {
      return JSON.stringify({
        title: state.title, bpm: state.bpm, transpose: state.transpose, snap: state.snap,
        master: clone(state.master), formats: state.formats.slice(), channels: state.channels || 2, tracks: state.tracks,
        activeTrackId: state.activeTrackId, selection: [...state.selection], nextNoteId: state.nextNoteId,
        playhead: state.playhead, pxPerBeat: state.pxPerBeat, rowH: state.rowH,
      });
    },
    restoreSnapshot(str) {
      let p; try { p = JSON.parse(str); } catch (e) { return; }
      if (!p || typeof p !== 'object') return;
      const norm = normalizeTracks(p.tracks, 1);
      state.title = p.title || state.title; state.bpm = clamp(Number(p.bpm) || 84, 40, 220);
      state.transpose = clamp(Math.round(Number(p.transpose) || 0), -24, 24);
      state.snap = [1, 0.5, 0.25, 0.125].includes(Number(p.snap)) ? Number(p.snap) : state.snap;
      state.master = { volume: Number(p.master && p.master.volume) || 0, effects: normalizeFx(p.master && p.master.effects) };
      state.formats = Array.isArray(p.formats) && p.formats.length ? p.formats.slice() : state.formats;
      state.channels = clamp(Math.round(cl(p.channels, 1, MAX_CHANNELS, 2)), 1, MAX_CHANNELS);
      state.tracks = norm.tracks;
      state.nextNoteId = Math.max(Number(p.nextNoteId) || 1, norm.nextId);
      state.activeTrackId = state.tracks.some((t) => t.id === p.activeTrackId) ? p.activeTrackId : (state.tracks[0] ? state.tracks[0].id : null);
      const at = activeVocal();
      state.selection = new Set((p.selection || []).filter((id) => at && at.notes.some((n) => n.id === id)));
      state.playhead = Math.max(0, Number(p.playhead) || 0);
      for (const tr of state.tracks) if (tr.kind === 'vocal') app.enforceMonophonic(null, tr);
      ensureTrackDefaults();
      syncInputsFromState(); updateDocTitle(); refreshInspector(); updateInfo(); updateTransportUI();
      if (editor) { editor.clampScroll(); editor.redraw(); }
      if (timeline) timeline.redraw();
    },
    pushUndoSnapshot(snap) {
      undoStack.push(snap);
      if (undoStack.length > 150) undoStack.shift();
      redoStack = [];
      updateHistoryUI();
    },

    // v0.13.2 人声单声部：同一时刻只能有一个音符。新音符覆盖旧音符的重叠部分，
    // 旧音符被cut成两段时保留歌词与演唱技巧（后半段给新 id）。默认后写入者（id 大）优先。
    enforceMonophonic(priorityIds, track) {
      const t = track || activeVocal();
      if (!t || !t.notes.length) return 0;
      const pri = new Set((Array.isArray(priorityIds) ? priorityIds : [priorityIds]).filter((x) => x != null));
      const all = t.notes.slice();
      const overlap = (a, b) => a.start < b.start + b.dur - 1e-6 && b.start < a.start + a.dur - 1e-6;
      const winners = [];
      const ordered = all.slice().sort((a, b) => ((pri.has(b.id) ? 1 : 0) - (pri.has(a.id) ? 1 : 0)) || b.id - a.id);
      for (const n of ordered) if (!winners.some((w) => overlap(w, n))) winners.push(n);
      const winIds = new Set(winners.map((n) => n.id));
      const ivs = winners.map((n) => [n.start, n.start + n.dur]).sort((a, b) => a[0] - b[0]);
      const out = winners.slice();
      let changed = 0;
      for (const n of all) {
        if (winIds.has(n.id)) continue;
        let segs = [[n.start, n.start + n.dur]];
        for (const [a, b] of ivs) {
          const nx = [];
          for (const [s, e] of segs) {
            if (e <= a + 1e-6 || s >= b - 1e-6) { nx.push([s, e]); continue; }
            if (s < a - 1e-6) nx.push([s, a]);
            if (e > b + 1e-6) nx.push([b, e]);
          }
          segs = nx;
        }
        const kept = segs.filter(([s, e]) => e - s >= 0.06 - 1e-6).map(([s, e]) => [round3(s), round3(e - s)]);
        if (kept.length === 1 && Math.abs(kept[0][0] - n.start) < 1e-6 && Math.abs(kept[0][1] - n.dur) < 1e-6) { out.push(n); continue; }
        changed++;
        for (let i = 0; i < kept.length; i++) {
          if (out.length >= MAX_NOTES) break;
          const [s, d] = kept[i];
          out.push(i === 0 ? Object.assign(n, { start: s, dur: d }) : Object.assign({}, n, { id: state.nextNoteId++, start: s, dur: d }));
        }
      }
      const sig = (list) => list.slice().sort((a, b) => a.id - b.id).map((n) => `${n.id}:${n.start}:${n.dur}`).join('|');
      if (sig(out) === sig(all)) return 0;
      out.sort((a, b) => a.start - b.start || a.pitch - b.pitch || a.id - b.id);
      t.notes = out;
      state.selection = new Set([...state.selection].filter((id) => t.notes.some((n) => n.id === id)));
      updateInfo(); if (timeline) timeline.redraw(); if (editor) editor.redraw();
      return changed;
    },
    addNote(def) {
      const t = activeVocal();
      if (!t) return null;
      if (t.notes.length >= MAX_NOTES) { toast(`单轨最多 ${MAX_NOTES} 个音符`, 'err'); return null; }
      const note = {
        id: state.nextNoteId++,
        start: Math.max(0, round3(Number(def.start) || 0)),
        dur: clamp(round3(Number(def.dur) || 1), 0.06, 64),
        pitch: clamp(Math.round(Number(def.pitch) == null ? 60 : Number(def.pitch)), MIN_PITCH, MAX_PITCH),
        lyric: typeof def.lyric === 'string' ? def.lyric.slice(0, 12) : '',
        vel: clamp(Math.round(Number(def.vel) || 100), 1, 127),
        ...noteTech(def),
      };
      t.notes.push(note);
      t.notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch || a.id - b.id);
      app.enforceMonophonic([note.id]);
      updateInfo(); if (timeline) timeline.redraw();
      return note;
    },
    deleteNote(note) {
      const t = activeVocal(); if (!t) return;
      const id = typeof note === 'object' && note ? note.id : note;
      t.notes = t.notes.filter((n) => n.id !== id);
      state.selection.delete(id);
      refreshInspector(); updateInfo(); redrawAll();
    },
    selectOnly(id) { state.selection = new Set([id]); refreshInspector(); updateInfo(); redrawAll(); },
    toggleSelect(id) { if (state.selection.has(id)) state.selection.delete(id); else state.selection.add(id); refreshInspector(); updateInfo(); redrawAll(); },
    setSelection(set) { state.selection = new Set(set); refreshInspector(); updateInfo(); redrawAll(); },
    clearSelection() {
      if (!state.selection.size) return;
      state.selection = new Set(); refreshInspector(); updateInfo(); redrawAll();
    },
    setPlayhead(b) {
      if (state.transport.playing) stopTransport();
      state.playhead = Math.max(0, Number(b) || 0);
      updateInfo();
      if (editor) editor.redraw();
      if (timeline) { timeline.redraw(); timeline.updatePlayhead(); }
    },
    markDirty() { markDirty(); },
    autoBreathBeats, setBreathAt, splitNoteAtBeat, nearestBreath,
    copySelectedNotes, pasteNotesAt, quantizeActiveTrack,
    openRollMenu: (x, y, info) => openRollMenu(x, y, info),
    closeRollMenu,
    refreshInspector() { refreshInspector(); },
    focusLyricInput() {
      setInspTab('notes'); refreshInspector();
      const el = $('#inpNoteLyric'); if (el) { el.focus(); el.select(); }
    },
    audioUnlock() { try { AudioEngine.unlock(); } catch (e) { /* noop */ } },
    auditionPitch(p) { try { AudioEngine.unlock(); AudioEngine.audition(p, state.transpose, 0.28, 100); } catch (e) { /* noop */ } },
    // v0.13：琴键按下 / 松开用真正的持续音；短促试听仍走 auditionPitch
    noteOn(p, vel) { startLiveNote(p, vel, true); if (editor) editor.redraw(); },
    noteOff(p) { endLiveNote(p); if (editor) editor.redraw(); },
    onViewChanged() { syncScrollUI(); syncZoomUI(); if (timeline) timeline.redraw(); },
    syncScrollUI() { syncScrollUI(); },
    syncZoomUI() { syncZoomUI(); },

    selectTrack(id) {
      if (state.transport.recording) { toast('录音中不能切换轨道', 'err'); return; }
      if (!state.tracks.some((t) => t.id === id)) return;
      const changed = state.activeTrackId !== id;
      if (changed) {
        state.activeTrackId = id; state.selection = new Set(); state.scrollY = 0;
        const t = activeTrack();
        if (editor) {
          let p = 67;
          if (t && t.kind === 'vocal' && t.notes.length) { const ps = t.notes.map((n) => n.pitch).sort((a, b) => a - b); p = ps[Math.floor(ps.length / 2)]; }
          editor.scrollToPitchCenter(p); editor.clampScroll(); editor.redraw();
        }
        if (timeline) timeline.redraw();
        updateInfo();
      }
      refreshInspector();
    },
    toggleTrackFlag(id, key) { toggleTrackFlag(id, key); },
    renameTrack(id, name) { const t = state.tracks.find((x) => x.id === id); if (!t) return; t.name = String(name || '').trim().slice(0, 40) || t.name; markDirty(); if (id === state.activeTrackId) refreshInspector(); if (timeline) timeline.redraw(); },
    openRenameTrack(id) { openRenameTrack(id); },
    onArrangeScrolled() { onArrangeScrolled(); },
    afterZoom() { afterZoom(); },
    // ---- v0.11：音频轨片段剪辑（拖动过程只改数据不记撤销；结束时统一提交）
    audioClip(t) { return audioClipOf(t); },
    patchAudioClip(tid, patch) {
      const t = state.tracks.find((x) => x.id === tid);
      if (!t || t.kind !== 'audio' || !t.audio) return null;
      const a = ensureAudioClip(t.audio);
      if (patch && patch.start != null) a.start = round3(clamp(Number(patch.start) || 0, 0, 4096));
      if (patch && patch.trimStart != null) a.trimStart = round3(clamp(Number(patch.trimStart) || 0, 0, Math.max(0, a.trimEnd - 0.02)));
      if (patch && patch.trimEnd != null) a.trimEnd = round3(clamp(Number(patch.trimEnd) || 0, Math.min(a.duration, a.trimStart + 0.02), a.duration));
      if (a.duration > 0 && a.trimEnd - a.trimStart < 0.02) {
        a.trimStart = Math.max(0, Math.min(a.trimStart, a.duration - 0.02));
        a.trimEnd = Math.min(a.duration, a.trimStart + 0.02);
      }
      return a;
    },
    setAudioClip(tid, patch, opts) {
      const t = state.tracks.find((x) => x.id === tid);
      if (!t || t.kind !== 'audio' || !t.audio) return null;
      const before = (opts && opts.noUndo) ? null : app.snapshot();
      const a = app.patchAudioClip(tid, patch || {});
      if (!a) return null;
      if (before) app.pushUndoSnapshot(before);
      markDirty(); refreshInspector(); updateInfo(); updateHistoryUI(); redrawAll();
      if (timeline) timeline.redraw();
      setStatus(`音频片段：起点 ${Number(a.start).toFixed(2)} 拍 · 裁剪 ${Number(a.trimStart).toFixed(2)}–${Number(a.trimEnd).toFixed(2)} s（${Math.max(0, Number(a.trimEnd) - Number(a.trimStart)).toFixed(2)} s）`);
      return a;
    },
    finishAudioClipEdit(tid, beforeSnap, msg) {
      const t = state.tracks.find((x) => x.id === tid);
      if (!t || t.kind !== 'audio' || !t.audio) return;
      ensureAudioClip(t.audio);
      if (beforeSnap) app.pushUndoSnapshot(beforeSnap);
      markDirty(); refreshInspector(); updateInfo(); updateHistoryUI(); redrawAll();
      if (timeline) timeline.redraw();
      if (msg) setStatus(msg);
    },
  };

  // ------------------------------------------------------------------ 文档加载 / 保存
  function resetAlbumForDoc() {
    const a = state.album;
    a.title = state.title; a.sel = new Set(['__mix__']); a.titles = { __mix__: state.title };
    a.result = null; a.error = null; a.running = false; a.jobId = null; a.progress = 0; a.stage = '';
    albToken++;
  }
  function loadDoc(doc) {
    try { auditEvent('project', '打开工程', (doc && doc.title) || ''); } catch (e) { /* noop */ }
    stopLiveNotes();
    try { AudioEngine.stopAll(); } catch (e) { /* noop */ }
    state.hasProject = true;
    document.body.classList.remove('welcome-mode');
    { const w = $('#welcome'); if (w) w.classList.add('hidden'); }
    renderToken++;
    state.transport = { playing: false, paused: false, loop: !!prefs.loop, mode: null, recording: false, recActive: new Map(), startBeat: 0 };
    state.audio.sel = null; state.audio.env = []; state.audio.draw = [];
    state.render = { status: 'idle', jobId: null, url: null, dirty: true, result: null, progress: 0, stage: '', error: null, duration: 0 };
    state.title = doc.title || '未命名工程';
    projectId = ensureProjectId(doc.projectId);
    state.bpm = clamp(Math.round(Number(doc.bpm) || 84), 40, 220);
    state.transpose = clamp(Math.round(Number(doc.transpose) || 0), -24, 24);
    state.snap = doc.snap || 0.25;
    state.master = { volume: clamp(Number(doc.master && doc.master.volume) || 0, -24, 12), effects: normalizeFx(doc.master && doc.master.effects) };
    state.formats = Array.isArray(doc.formats) && doc.formats.length ? doc.formats.slice() : ['wav', 'mp3'];
    state.channels = clamp(Math.round(cl(doc.channels, 1, MAX_CHANNELS, 2)), 1, MAX_CHANNELS);
    state.tracks = doc.tracks.map((t) => clone(t));
    state.activeTrackId = state.tracks.some((t) => t.id === doc.activeTrackId) ? doc.activeTrackId : (state.tracks[0] ? state.tracks[0].id : null);
    let nid = Math.max(1, Number(doc.nextNoteId) || 1);
    for (const t of state.tracks) if (t.kind === 'vocal') for (const n of t.notes) nid = Math.max(nid, n.id + 1);
    state.nextNoteId = nid;
    state.selection = new Set();
    state.playhead = Math.max(0, Number(doc.playhead) || 0);
    state.pxPerBeat = clamp(Number(doc.pxPerBeat) || 96, 28, 240);
    state.rowH = clamp(Number(doc.rowH) || 16, 10, 30);
    state.scrollX = 0; state.scrollY = 0;
    ensureTrackDefaults();
    resetAlbumForDoc();
    undoStack = []; redoStack = [];
    prefs.lyricsDraft = '';
    const lyr = $('#inpLyrics'); if (lyr) lyr.value = '';
    const sn = $('#selSnap'); if (sn) sn.value = String(state.snap);
    syncInputsFromState(); updateDocTitle(); fillFxSelects(); refreshInspector(); updateInfo(); updateTransportUI(); updateHistoryUI();
    if (editor) { editor.drag = null; editor.scrollToPitchCenter(67); editor.clampScroll(); editor.redraw(); }
    if (timeline) { timeline._rulerW = 0; timeline.redraw(); }
    setSaveState('已保存');
    saveNow(false);
    noteRecent(true);
    setStatus('就绪 · 空格播放 / Ctrl+Enter 合成 / 左侧切换面板');
  }
  async function initDoc() {
    // v0.12：默认不打开工程。启动后先进入欢迎页（未选择页面），由用户新建 / 打开 / 从最近或示例开始
    enterWelcome();
  }
  function saveNow(announce) {
    if (!state.hasProject) return;
    if (announce) auditEvent('project', '保存工程', state.title || '');
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(serializeDoc()));
      setSaveState('已保存');
      scheduleDiskSave();
      if (announce) { toast('工程已保存到本机', 'ok'); setStatus('工程已保存（磁盘自动保存同步中）'); }
    } catch (e) {
      setSaveState('保存失败');
      if (announce) toast('保存失败：' + (e.message || e), 'err');
      scheduleDiskSave();
    }
  }
  function saveSoon() {
    if (!state.hasProject) return;
    setSaveState('未保存…');
    if (saveTimer) return;
    saveTimer = setTimeout(() => { saveTimer = 0; saveNow(false); }, 450);
  }
  // --- 磁盘自动保存（原子写入 work/projects/autosave.psproj，断电也不丢） ---
  function scheduleDiskSave(delay) {
    if (!state.hasProject) return;
    if (diskSaveTimer) clearTimeout(diskSaveTimer);
    diskSaveTimer = setTimeout(() => { diskSaveTimer = 0; diskAutosaveNow('debounce'); }, delay == null ? 1500 : delay);
  }
  async function diskAutosaveNow(reason) {
    if (!state.hasProject) return diskInfo;
    if (diskSaveBusy) { diskSaveAgain = true; return diskInfo; }
    diskSaveBusy = true;
    try {
      const res = await apiPost('/api/project/autosave', { project: serializeDoc() });
      diskInfo.serverSavedAt = Number(res.savedAt) || 0;
      diskInfo.savedAt = diskInfo.serverSavedAt || Date.now();
      diskInfo.size = Number(res.size) || 0;
      diskInfo.skipped = !!res.skipped;
      diskInfo.savedFile = res.file || '';
      diskInfo.state = 'ok'; diskInfo.error = null;
      setSaveState(`已保存 · 磁盘 ${hhmmss(new Date(diskInfo.savedAt))}`);
      noteRecent(false);
      const st = document.querySelector('#saveState'); if (st) st.title = `工程已自动保存到磁盘：${diskInfo.savedFile || 'work/projects/autosave.psproj'}（${fmtBytes(diskInfo.size)}）`;
      return diskInfo;
    } catch (e) {
      diskInfo.state = 'error'; diskInfo.error = String((e && e.message) || e);
      setSaveState('磁盘自动保存失败（本机已保存）');
      return diskInfo;
    } finally {
      diskSaveBusy = false;
      if (diskSaveAgain) { diskSaveAgain = false; scheduleDiskSave(600); }
    }
  }
  function flushAutosaveBeacon() {
    // 关闭/刷新/切走页面时用 sendBeacon 尽力再落一次盘（不阻塞卸载）
    if (!state.hasProject) return;
    try {
      if (!navigator.sendBeacon) return;
      const blob = new Blob([JSON.stringify({ project: serializeDoc() })], { type: 'application/json' });
      navigator.sendBeacon('/api/project/autosave', blob);
    } catch (e) { /* noop */ }
  }
  function markDirty() {
    if (!state.hasProject) return;
    state.render.dirty = true;
    saveSoon();
    updateInfo();
    updateRenderUI();
  }
  function applyImportedProject(res) {
    const doc = sanitizeDoc(res.project);
    if (!doc) { toast('工程文件内容无效：缺少轨道数据', 'err'); return false; }
    loadDoc(doc);
    const a = res.audio || {};
    const nAu = (a.ids || []).length, nNew = (a.imported || []).length;
    toast(`已打开工程${res.source === 'zip' ? '压缩包' : ''}：${state.title}${nAu ? `（含 ${nAu} 个音频素材${nNew ? `，已还原 ${nNew} 个` : ''}）` : ''}`, 'ok');
    return true;
  }
  async function openProjectFromPath(p) {
    // 桌面端：文件关联 (.psproj)、单实例转发、命令行参数 —— 由后端读取本机磁盘文件并解包
    try {
      const res = await apiPost('/api/project/import-path', { path: p });
      const ok = applyImportedProject(res);
      if (ok) { projectFilePath = p; noteRecent(true); }
      return ok;
    } catch (e) {
      toast('打开工程失败：' + ((e && e.message) || e), 'err');
      return false;
    }
  }
  async function saveProjectFile() {
    try {
      if (isTauri) {
        // 桌面端：系统原生“另存为”对话框 → 后端原子写入用户选定路径
        const dest = await nativeSaveDialog({ title: '工程另存为压缩包 (.psproj)', defaultName: `${safeName(state.title) || '未命名工程'}.psproj`, filters: [{ name: 'PillowSinger 工程', extensions: ['psproj'] }] });
        if (!dest) { setStatus('已取消另存为'); return null; }
        setStatus('正在打包工程压缩包…');
        const res = await apiPost('/api/project/export-to', { project: serializeDoc(), path: dest });
        const na = (res.audio || []).length;
        projectFilePath = res.path || dest;
        noteRecent(true);
        toast(`工程已保存：${res.path}（${fmtBytes(res.size)}${na ? `，含 ${na} 个音频素材` : ''}）`, 'ok');
        setStatus(`工程已另存为：${res.path}`);
        return res;
      }
      // 浏览器：打包到 work/projects/ 并触发下载
      setStatus('正在打包工程压缩包…');
      const res = await apiPost('/api/project/pack', { project: serializeDoc() });
      triggerDownload(res.url, res.filename);
      const na = (res.audio || []).length;
      toast(`工程压缩包已生成并开始下载：${res.filename}（${fmtBytes(res.size)}${na ? `，含 ${na} 个音频素材` : ''}）`, 'ok');
      setStatus(`工程已另存为压缩包：${res.filename}（work/projects/ 已保留一份）`);
      return res;
    } catch (e) {
      toast('工程另存失败：' + ((e && e.message) || e), 'err');
      return null;
    }
  }

  // ------------------------------------------------------------------ 撤销 / 重做
  function updateHistoryUI() { /* 菜单中动态显示，无固定按钮 */ }
  function undo() {
    if (!undoStack.length) { setStatus('没有可撤销的操作'); return; }
    redoStack.push(app.snapshot());
    app.restoreSnapshot(undoStack.pop());
    markDirty(); setStatus('已撤销');
  }
  function redo() {
    if (!redoStack.length) { setStatus('没有可重做的操作'); return; }
    undoStack.push(app.snapshot());
    app.restoreSnapshot(redoStack.pop());
    markDirty(); setStatus('已重做');
  }
  function selectAll() {
    const t = activeVocal();
    if (!t || !t.notes.length) { setStatus('当前轨没有音符可选'); return; }
    app.setSelection(new Set(t.notes.map((n) => n.id)));
    setStatus(`已全选 ${t.notes.length} 个音符`);
  }
  function deleteSelected() {
    const sel = selectedNotes();
    if (!sel.length) { setStatus('没有选中的音符'); return; }
    const before = app.snapshot(); const t = activeVocal();
    t.notes = t.notes.filter((n) => !state.selection.has(n.id));
    state.selection = new Set();
    app.pushUndoSnapshot(before); markDirty(); refreshInspector(); updateInfo(); redrawAll();
    setStatus(`已删除 ${sel.length} 个音符`);
  }
  function transposeSelected(d) {
    const sel = selectedNotes(); if (!sel.length) return;
    const before = app.snapshot();
    for (const n of sel) n.pitch = clamp(n.pitch + d, MIN_PITCH, MAX_PITCH);
    app.pushUndoSnapshot(before); markDirty(); refreshInspector(); updateInfo(); redrawAll();
    if (editor) editor.ensurePitchVisible(sel[0].pitch);
    setStatus(`已移调 ${d > 0 ? '+' : ''}${d} 半音`);
  }
  function moveSelected(dBeats) {
    const sel = selectedNotes(); if (!sel.length) return;
    const minStart = Math.min(...sel.map((n) => n.start));
    const dd = minStart + dBeats < 0 ? -minStart : dBeats;
    if (!dd) return;
    const before = app.snapshot();
    for (const n of sel) n.start = Math.max(0, round3(n.start + dd));
    app.enforceMonophonic(sel.map((n) => n.id));
    activeVocal().notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
    app.pushUndoSnapshot(before); markDirty(); refreshInspector(); updateInfo(); redrawAll();
    setStatus(`已平移 ${dd.toFixed(2)} 拍`);
  }
  // v0.13.3：音符剪贴板 / 量化（卷帘右键与菜单共用）
  let noteClipboard = [];
  function copySelectedNotes() {
    const sel = selectedNotes(); if (!sel.length) { toast('请先选中音符再复制', 'err'); return 0; }
    noteClipboard = sel.map((n) => JSON.parse(JSON.stringify(n)));
    toast(`已复制 ${noteClipboard.length} 个音符`, 'ok');
    return noteClipboard.length;
  }
  function pasteNotesAt(beat) {
    const t = activeVocal(); if (!t) { toast('请先选中一个人声轨', 'err'); return 0; }
    if (!noteClipboard.length) { toast('音符剪贴板为空', 'err'); return 0; }
    const min = Math.min(...noteClipboard.map((n) => n.start));
    const at = Math.max(0, round3(Number(beat) || 0));
    const before = app.snapshot(), ids = [];
    for (const src of noteClipboard) {
      const def = Object.assign({}, src, { id: undefined, start: round3(at + src.start - min) });
      const n = app.addNote(def); if (n) ids.push(n.id);
    }
    if (!ids.length) return 0;
    app.setSelection(new Set(ids));
    app.pushUndoSnapshot(before); markDirty(); refreshInspector(); redrawAll();
    toast(`已粘贴 ${ids.length} 个音符 @ ${at.toFixed(2)} 拍`, 'ok');
    return ids.length;
  }
  function quantizeActiveTrack(grid) {
    const t = activeVocal(); if (!t || !t.notes.length) { toast('当前轨没有音符', 'err'); return 0; }
    const g = clamp(Number(grid) || state.snap || 0.25, 0.0625, 4);
    const before = app.snapshot();
    for (const n of t.notes) { n.start = Math.max(0, round3(Math.round(n.start / g) * g)); n.dur = Math.max(0.06, round3(Math.round(n.dur / g) * g)); }
    app.enforceMonophonic(null, t);
    t.notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch || a.id - b.id);
    app.pushUndoSnapshot(before); markDirty(); refreshInspector(); redrawAll();
    setStatus(`已量化到 ${g} 拍`); toast(`已量化到 ${g} 拍`, 'ok');
    return t.notes.length;
  }
  function fillLyrics(lala) {
    const t = activeVocal();
    if (!t) { toast('请先选中一个人声轨', 'err'); return; }
    let targets = selectedNotes().sort((a, b) => a.start - b.start);
    if (!targets.length) targets = [...t.notes].sort((a, b) => a.start - b.start);
    if (!targets.length) { toast('当前轨没有音符', 'err'); return; }
    const inp = $('#inpLyrics');
    const chars = lala ? [] : Array.from((inp && inp.value || '').match(/[\u4e00-\u9fffA-Za-z0-9]/g) || []);
    if (!lala && !chars.length) { toast('歌词框是空的：先输入歌词，再点「逐字填词」', 'err'); return; }
    const before = app.snapshot();
    let i = 0;
    for (const n of targets) n.lyric = lala ? '啦' : (i < chars.length ? chars[i++] : '啦');
    app.pushUndoSnapshot(before); markDirty(); refreshInspector(); redrawAll();
    setStatus(lala ? `已把 ${targets.length} 个音符填成「啦」` : `已把 ${Math.min(chars.length, targets.length)} 个字填入 ${targets.length} 个音符`);
  }

  // ------------------------------------------------------------------ 轨道操作
  function toggleTrackFlag(id, key) {
    const t = state.tracks.find((x) => x.id === id); if (!t) return;
    t[key] = !t[key];
    markDirty(); if (timeline) timeline.redraw(); if (id === state.activeTrackId) refreshInspector();
    setStatus(`${t.name}：${key === 'muted' ? (t.muted ? '已静音' : '取消静音') : (t.solo ? '独奏开启' : '独奏关闭')}`);
  }
  function openRenameTrack(id) {
    app.selectTrack(id);
    const r = timeline && timeline.rows.get(id);
    if (!r || !r.name) return;
    r.name.focus();
    try {
      const range = document.createRange(); range.selectNodeContents(r.name);
      const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
    } catch (e) { /* noop */ }
  }
  function addVocalTrack(opts) {
    if (state.tracks.length >= MAX_TRACKS) { toast(`轨道已达上限 ${MAX_TRACKS}`, 'err'); return null; }
    const o = opts || {};
    const count = state.tracks.filter((t) => t.kind === 'vocal').length;
    const t = makeVocalTrack(o.name || `人声 ${count + 1}`, o.notes || []);
    if (o.patch) Object.assign(t, o.patch);
    const cur = activeTrack();
    const idx = cur ? state.tracks.indexOf(cur) : state.tracks.length - 1;
    state.tracks.splice(idx + 1, 0, t);
    state.activeTrackId = t.id; state.selection = new Set();
    markDirty(); refreshInspector(); updateInfo(); redrawAll();
    return t;
  }
  function addAudioTrack(meta, name) {
    if (!meta || !meta.id) { toast('没有可用的音频素材：请先在「音频工具」上传', 'err'); return null; }
    if (state.tracks.length >= MAX_TRACKS) { toast(`轨道已达上限 ${MAX_TRACKS}`, 'err'); return null; }
    const cur = activeTrack();
    const count = state.tracks.filter((t) => t.kind === 'audio').length;
    const t = makeAudioTrack(meta, name || meta.name || `音频 ${count + 1}`);
    const idx = cur ? state.tracks.indexOf(cur) : state.tracks.length - 1;
    state.tracks.splice(idx + 1, 0, t);
    state.activeTrackId = t.id; state.selection = new Set();
    markDirty(); refreshInspector(); updateInfo(); redrawAll();
    setStatus(`已添加音频轨：${t.name}`);
    return t;
  }
  function addAudioFromTool() {
    const cur = state.audio.current;
    if (!cur) {
      // 还没有素材：直接用系统文件对话框选音频，转码后插入新音频轨（不必先去「音频工具」）
      pickFiles({ mode: 'audio-track', multiple: true, accept: AUDIO_ACCEPT });
      return;
    }
    const t = addAudioTrack(cur);
    if (t) toast(`已添加音频轨：${t.name}`, 'ok');
  }
  function duplicateActiveTrack() {
    const t = activeTrack(); if (!t) return;
    if (state.tracks.length >= MAX_TRACKS) { toast(`轨道已达上限 ${MAX_TRACKS}`, 'err'); return; }
    const before = app.snapshot();
    const copy = normalizeTrack(clone(t));
    delete copy._maxNoteId;
    copy.id = uid('t'); copy.name = (t.name + ' 副本').slice(0, 40);
    copy.muted = false; copy.solo = false;
    if (copy.kind === 'vocal') for (const n of copy.notes) n.id = state.nextNoteId++;
    state.tracks.splice(state.tracks.indexOf(t) + 1, 0, copy);
    state.activeTrackId = copy.id; state.selection = new Set();
    app.pushUndoSnapshot(before); markDirty(); refreshInspector(); updateInfo(); redrawAll();
    setStatus(`已复制轨道：${copy.name}`);
  }
  async function deleteActiveTrack() {
    const t = activeTrack(); if (!t) return;
    const ok = await confirmModal('删除轨道', `<p>确定删除轨道 <b>${esc(t.name)}</b> 吗？</p><p class="hint">轨道上的${t.kind === 'vocal' ? '音符、换气标记' : '音频引用'}与效果链会一并移除；可用 Ctrl+Z 撤销。</p>`, '删除', true);
    if (!ok) return;
    if (state.transport.playing || state.transport.recording) stopTransport();
    const before = app.snapshot();
    const idx = state.tracks.indexOf(t);
    state.tracks.splice(idx, 1);
    const next = state.tracks[Math.min(idx, state.tracks.length - 1)] || null;
    state.activeTrackId = next ? next.id : null;
    state.selection = new Set();
    app.pushUndoSnapshot(before); markDirty(); refreshInspector(); updateInfo(); redrawAll();
    setStatus(`已删除轨道：${t.name}`);
  }
  function renameProjectDialog() {
    const m = openModal('重命名工程', `<div class="form-row"><label>工程名称</label><input id="projTitleInput" maxlength="80" value="${esc(state.title)}"></div><div class="btn-row" style="justify-content:flex-end;margin-bottom:0"><button class="btn" data-modal-close>取消</button><button class="btn primary" data-modal-go id="projTitleGo">确定</button></div>`);
    const inp = $('#projTitleInput', m.root); inp.focus(); inp.select();
    const go = () => {
      const v = inp.value.trim().slice(0, 80); if (!v) { toast('工程名不能为空', 'err'); return; }
      state.title = v; updateDocTitle(); markDirty();
      const a = state.album; if (a.titles.__mix__ === oldTitle || !a.titles.__mix__) a.titles.__mix__ = v;
      m.close(); setStatus('工程已重命名为：' + v);
    };
    const oldTitle = state.title;
    $('#projTitleGo', m.root).onclick = go;
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
  }
  async function newProject() { return newProjectDialog(); }
  function newProjectDialog() {
    const m = openModal(ts('新建工程'), `
      <div class="field"><label>${esc(ts('工程名称'))}</label><input id="newProjName" maxlength="80" value="${esc(ts('未命名工程'))}"></div>
      <div class="grid2">
        <div class="field"><label>${esc(ts('初始内容'))}</label><select id="newProjTpl"><option value="blank">${esc(ts('空白工程（1 条空人声轨）'))}</option><option value="demo">${esc(ts('示例旋律《晚风与星》'))}</option>${DEMO_SONGS.map((s) => `<option value="${s.id}">${esc(ts('示例歌曲《' + s.name + '》'))}</option>`).join('')}</select></div>
        <div class="field"><label>${esc(ts('速度（BPM）'))}</label><input id="newProjBpm" type="number" min="40" max="220" step="1" value="84"></div>
      </div>
      <div class="hint">${esc(ts('新建后自动进入工作区；工程会立即出现在欢迎页「最近工程」里，下次启动可一键继续。'))}</div>
      <div class="btn-row" style="justify-content:flex-end;margin-bottom:0"><button class="btn" data-modal-cancel>${esc(ts('取消'))}</button><button class="btn primary" id="newProjGo" data-modal-ok>${esc(ts('新建'))}</button></div>`);
    const inp = $('#newProjName', m.root); inp.focus(); inp.select();
    const tplEl = $('#newProjTpl', m.root), bpmEl = $('#newProjBpm', m.root);
    if (tplEl) tplEl.onchange = () => {
      const song = findDemoSong(tplEl.value);
      if (song && bpmEl) bpmEl.value = String(song.bpm);
    };
    const go = () => {
      const title = String(inp.value || '').trim().slice(0, 80) || ts('未命名工程');
      const v = tplEl ? tplEl.value : 'blank';
      const tpl = v === 'demo' || v === 'blank' || DEMO_SONG_IDS.includes(v) ? v : 'blank';
      const bpm = clamp(Math.round(Number(bpmEl && bpmEl.value) || 84), 40, 220);
      m.close();
      createNewProject({ title, template: tpl, bpm });
    };
    $('#newProjGo', m.root).onclick = go;
    m.root.querySelector('[data-modal-cancel]').onclick = () => m.close();
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    return m;
  }
  function createNewProject(opts) {
    opts = opts || {};
    const rawTpl = String(opts.template || 'blank');
    const tpl = rawTpl === 'demo' || rawTpl === 'blank' || DEMO_SONG_IDS.includes(rawTpl) ? rawTpl : 'blank';
    const base = tpl === 'demo' ? buildDemoDoc() : DEMO_SONG_IDS.includes(tpl) ? buildSongDoc(tpl) : buildEmptyDoc();
    if (opts.title) base.title = String(opts.title).slice(0, 80);
    base.bpm = clamp(Math.round(Number(opts.bpm) || base.bpm || 84), 40, 220);
    base.projectId = newProjectId();
    const doc = sanitizeDoc(base);
    if (!doc) { toast(ts('新建工程失败'), 'err'); return false; }
    projectId = doc.projectId;
    projectFilePath = '';
    loadDoc(doc);
    auditEvent('project', '新建工程', (base.title || '') + ' · ' + base.bpm + ' BPM · ' + tpl);
    toast(ts('已新建工程') + '：' + state.title, 'ok');
    setStatus(ts('已新建工程') + '：' + state.title + ' · ' + state.bpm + ' BPM');
    return true;
  }
  function closeProject() {
    if (!state.hasProject) { enterWelcome(); return true; }
    try { saveNow(false); } catch (e) { /* noop */ }
    auditEvent('project', '关闭工程', state.title || '');
    enterWelcome();
    toast(ts('已关闭工程，返回欢迎页'), 'ok');
    return true;
  }

  // ------------------------------------------------------------------ v0.12：欢迎页（未选择页面）/ 最近工程 / 图标按钮装饰
  const WELCOME_TEMPLATES = [
    ...DEMO_SONGS.map((s) => ({ id: s.id, name: '示例歌曲《' + s.name + '》', desc: s.desc })),
    { id: 'demo', name: '示例歌曲《晚风与星》', desc: '单轨人声 · 52 音符 · 84 BPM · 流行唱法' },
    { id: 'chorus', name: '合唱团 · 晚风与星', desc: '8 声部虚拟合唱 · 音分 / 延迟 / 声像展开' },
    { id: 'canon', name: '卡农轮唱 · 晚风与星', desc: '3 声部轮唱 · 进入间隔 2 拍 · 每部递减 3 dB' },
  ];
  function loadRecentList() {
    try {
      const raw = localStorage.getItem(RECENT_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(arr)) return [];
      return arr.filter((e) => e && typeof e === 'object' && e.projectId
        && ((e.doc && Array.isArray(e.doc.tracks)) || e.filePath)).slice(0, RECENT_MAX);
    } catch (e) { return []; }
  }
  function writeRecentList(arr) {
    try { localStorage.setItem(RECENT_KEY, JSON.stringify((arr || []).slice(0, RECENT_MAX))); return true; }
    catch (e) { return false; }
  }
  let recentSyncAt = 0;
  function noteRecent(force) {
    if (!state.hasProject) return;
    const now = Date.now();
    if (!force && now - recentSyncAt < 3500) return;
    recentSyncAt = now;
    try {
      if (!projectId) projectId = newProjectId();
      const noteCount = state.tracks.reduce((n, t) => n + (t.kind === 'vocal' && t.notes ? t.notes.length : 0), 0);
      const prev = loadRecentList().find((e) => e.projectId === projectId);
      const entry = { projectId, title: state.title || '未命名工程', bpm: state.bpm, trackCount: state.tracks.length, noteCount, updated: now,
        filePath: projectFilePath || (prev && prev.filePath) || '', doc: serializeDoc() };
      const list = loadRecentList().filter((e) => e.projectId !== entry.projectId);
      list.unshift(entry);
      writeRecentList(list);
    } catch (e) { /* 存储配额不足时忽略：不影响正在编辑的工程 */ }
  }
  function removeRecent(pid) { writeRecentList(loadRecentList().filter((e) => e.projectId !== pid)); renderWelcome(); }
  function clearRecent() { writeRecentList([]); renderWelcome(); setStatus(ts('已清空列表')); }
  function fmtRelative(t) {
    t = Number(t) || 0; if (!t) return ts('从未');
    const d = Date.now() - t;
    if (d < 60000) return ts('刚刚');
    if (d < 3600000) return Math.floor(d / 60000) + ' ' + ts('分钟前');
    if (d < 86400000) return Math.floor(d / 3600000) + ' ' + ts('小时前');
    if (d < 172800000) return ts('昨天');
    if (d < 7 * 86400000) return Math.floor(d / 86400000) + ' ' + ts('天前');
    const dt = new Date(t); const p2 = (n) => String(n).padStart(2, '0');
    return `${dt.getFullYear()}-${p2(dt.getMonth() + 1)}-${p2(dt.getDate())} ${p2(dt.getHours())}:${p2(dt.getMinutes())}`;
  }
  function buildWelcomeDoc(kind) {
    if (DEMO_SONG_IDS.includes(kind)) return sanitizeDoc(buildSongDoc(kind));
    const d = buildDemoDoc();
    if (kind === 'chorus') {
      d.title = '合唱团 · 晚风与星'; d.tracks[0].name = '合唱团 · 晚风与星';
      d.tracks[0].chorus = { enabled: true, count: 8, seed: 20260101, detune: 10, delay: 16, jitter: 10, gainVar: 4, spread: 0.8 };
    } else if (kind === 'canon') {
      d.title = '卡农轮唱 · 晚风与星'; d.tracks[0].name = '卡农 · 晚风与星';
      d.tracks[0].canon = { enabled: true, parts: 3, delay: 2, interval: 0, atten: 3, spread: 0.4 };
    }
    return sanitizeDoc(d);
  }
  function miniRollSvg(tracks) {
    const ns = [];
    for (const t of tracks || []) if (t && t.kind !== 'audio' && Array.isArray(t.notes)) for (const n of t.notes) ns.push(n);
    if (!ns.length) return '<svg viewBox="0 0 64 44" aria-hidden="true"><path d="M6 22h4M14 22h3M21 22h5M30 22h3M37 22h4M45 22h4M53 22h5" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none" opacity="0.5"/></svg>';
    let minS = Infinity, maxE = 1, lo = Infinity, hi = -Infinity;
    for (const n of ns) {
      const st = Number(n.start) || 0, du = Number(n.dur) || 0.5, pi = Number(n.pitch) || 60;
      minS = Math.min(minS, st); maxE = Math.max(maxE, st + du); lo = Math.min(lo, pi); hi = Math.max(hi, pi);
    }
    const spanT = Math.max(0.5, maxE - minS), spanP = Math.max(6, hi - lo + 4);
    const bars = ns.slice(0, 140).map((n) => {
      const st = (Number(n.start) || 0) - minS, du = Math.max(0.12, Number(n.dur) || 0.5);
      const x = 3 + (st / spanT) * 58, w = Math.max(1.6, (du / spanT) * 58 - 0.5);
      const y = 4 + ((hi + 2 - (Number(n.pitch) || 60)) / spanP) * 36;
      return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="2.4" rx="1.1"/>`;
    }).join('');
    return `<svg viewBox="0 0 64 44" aria-hidden="true"><g fill="currentColor">${bars}</g></svg>`;
  }
  function renderWelcomeStatus() {
    const pill = $('#wlEngine'), txt = $('#wlEngineTxt'), tip = $('#wlFootTip');
    if (txt) {
      if (!healthOk) { if (pill) pill.className = 'wl-pill warn'; txt.textContent = ts('正在连接本地服务…'); }
      else {
        const h = state.library.health || {}; const eng = h.engine || {};
        const isCpu = (eng.deviceId === 'cpu') || (eng.device === 'cpu');
        let t = ts('本地服务已连接') + ' · v' + (h.version || '') + ' · ' + ((h.gpu && !isCpu) ? 'GPU' : 'CPU');
        if (!isCpu && eng.deviceName && String(eng.deviceName) !== 'CPU') t += `（${eng.deviceName}）`;
        if (eng.model && eng.model.name) t += ' · ' + eng.model.name;
        t += ` · ${(h.plugins != null ? h.plugins : (state.library.plugins || []).length)} ${ts('插件')}`;
        if (pill) pill.className = 'wl-pill' + (eng.error || eng.fallback ? ' warn' : ' ok');
        txt.textContent = t;
      }
    }
    if (tip) tip.textContent = ts('未打开工程 · 新建 / 打开工程后开始编辑（Ctrl+N 新建 · Ctrl+O 打开）');
  }
  function renderWelcome() {
    const root = $('#welcome'); if (!root) return;
    const tpls = $('#wlTpls');
    if (tpls) {
      const docs = {};
      for (const tp of WELCOME_TEMPLATES) docs[tp.id] = buildWelcomeDoc(tp.id);
      tpls.innerHTML = WELCOME_TEMPLATES.map((tp) => {
        const d = docs[tp.id] || docs.demo;
        return `<button class="wl-tpl" data-welcome-tpl="${tp.id}" title="${esc(ts('打开示例：'))}${esc(ts(tp.name))}">
          <span class="wl-tpl-thumb">${miniRollSvg(d ? d.tracks : [])}</span>
          <span class="wl-tpl-t"><b>${esc(ts(tp.name))}</b><small>${esc(ts(tp.desc))}</small></span>
          <svg class="ic wl-tpl-go" aria-hidden="true"><use href="#i-arrow-right"/></svg>
        </button>`;
      }).join('');
    }
    const box = $('#wlRecent');
    if (box) {
      const recents = loadRecentList();
      const disk = state.welcomeDisk;
      let html = '';
      if (disk && disk.doc) {
        const hit = recents.find((e) => e.projectId === disk.doc.projectId);
        if (!hit) {
          const dc = disk.doc;
          const nn = (dc.tracks || []).reduce((n, t) => n + (t.notes ? t.notes.length : 0), 0);
          html += `<div class="wl-recent-item disk"><button class="wl-recent-open" data-welcome-disk="1" title="${esc(ts('从磁盘自动保存恢复（断电 / 崩溃保护）'))}">
            <span class="wl-recent-thumb">${miniRollSvg(dc.tracks || [])}</span>
            <span class="wl-recent-t"><b>${esc(dc.title || ts('未命名工程'))}</b><small>${dc.bpm || 84} BPM · ${(dc.tracks || []).length} 轨 · ${nn} 音符 · ${esc(fmtRelative(disk.savedAt))}</small><em class="wl-badge">${esc(ts('磁盘自动保存 · 可恢复'))}</em></span>
          </button></div>`;
        }
      }
      if (!recents.length && !html) {
        html = `<div class="wl-empty"><svg class="ic" aria-hidden="true"><use href="#i-clock"/></svg><b>${esc(ts('还没有最近工程'))}</b><span>${esc(ts('新建或打开工程后，会自动出现在这里，下次启动可一键继续。'))}</span></div>`;
      } else {
        html += recents.map((e) => {
          const diskNewer = disk && disk.doc && disk.doc.projectId === e.projectId && (Number(disk.savedAt) || 0) > (Number(e.updated) || 0) + 3000;
          const meta = `${e.bpm || 84} BPM · ${e.trackCount || 1} 轨 · ${e.noteCount || 0} 音符 · ${ts(fmtRelative(e.updated))}`;
          const fp = String(e.filePath || '');
          const fileHint = fp ? `<em class="wl-badge file" title="${esc(fp)}">${esc(ts('磁盘文件'))}</em>` : '';
          return `<div class="wl-recent-item" data-recent-id="${esc(e.projectId)}" data-recent-path="${esc(fp)}" title="${esc(ts('右键：打开 / 重命名 / 打开所在目录 / 查看信息 / 删除文件'))}"><button class="wl-recent-open" data-welcome-recent="${esc(e.projectId)}" title="${esc(ts('打开工程：'))}${esc(e.title || ts('未命名工程'))}">
            <span class="wl-recent-thumb">${miniRollSvg(e.doc && e.doc.tracks || [])}</span>
            <span class="wl-recent-t"><b>${esc(e.title || ts('未命名工程'))}</b><small>${esc(meta)}</small>${fileHint}${diskNewer ? `<em class="wl-badge">${esc(ts('磁盘自动保存 · 比本机记录更新'))}</em>` : ''}</span>
          </button><button class="wl-recent-del" data-welcome-del="${esc(e.projectId)}" title="${esc(ts('从列表移除'))}" aria-label="${esc(ts('从列表移除'))}"><svg class="ic" aria-hidden="true"><use href="#i-close"/></svg></button></div>`;
        }).join('');
      }
      box.innerHTML = html;
    }
    renderWelcomeStatus();
    decorateIconButtons(root);
  }
  async function refreshWelcomeDisk() {
    try {
      const r = await fetch('/api/project/autosave', { cache: 'no-store' });
      if (!r.ok) state.welcomeDisk = null;
      else {
        const disk = await r.json();
        const dd = disk && disk.exists && disk.project ? sanitizeDoc(disk.project) : null;
        state.welcomeDisk = dd ? { doc: dd, savedAt: Number(disk.savedAt) || 0, source: disk.source || 'main' } : null;
      }
    } catch (e) { state.welcomeDisk = null; }
    if (!state.hasProject) renderWelcome();
  }
  function enterWelcome() {
    stopLiveNotes();
    try { AudioEngine.stopAll(); } catch (e) { /* noop */ }
    renderToken++;
    state.hasProject = false;
    state.title = '未命名工程';
    state.tracks = []; state.activeTrackId = null; state.nextNoteId = 1;
    state.selection = new Set(); state.playhead = 0; state.scrollX = 0; state.scrollY = 0;
    state.transport = { playing: false, paused: false, loop: !!prefs.loop, mode: null, recording: false, recActive: new Map(), startBeat: 0 };
    state.render = { status: 'idle', jobId: null, url: null, dirty: true, result: null, progress: 0, stage: '', error: null, duration: 0 };
    state.audio.sel = null; state.audio.env = []; state.audio.draw = [];
    projectId = ''; projectFilePath = '';
    undoStack = []; redoStack = [];
    closeMenus(); closeModal();
    document.body.classList.add('welcome-mode');
    const w = $('#welcome'); if (w) w.classList.remove('hidden');
    updateDocTitle(); setSaveState(''); setStatus(ts('欢迎使用 PillowSinger Studio · 新建或打开工程开始'));
    updateInfo(); refreshInspector(); updateHistoryUI();
    if (editor) { editor.drag = null; editor.clampScroll(); editor.redraw(); }
    if (timeline) { timeline._rulerW = 0; timeline.redraw(); }
    renderWelcome();
    refreshWelcomeDisk();
  }
  function openWelcomeTemplate(kind) {
    const id = ['demo', 'chorus', 'canon'].includes(kind) || DEMO_SONG_IDS.includes(kind) ? kind : 'demo';
    const doc0 = id === 'demo' ? sanitizeDoc(Object.assign(buildDemoDoc(), { title: '晚风与星 · 示例', projectId: newProjectId() })) : Object.assign(buildWelcomeDoc(id) || {}, { projectId: newProjectId() });
    const doc = sanitizeDoc(doc0);
    if (!doc) { toast(ts('新建工程失败'), 'err'); return false; }
    projectId = doc.projectId;
    projectFilePath = '';
    loadDoc(doc);
    toast(ts('已打开示例工程') + '：' + state.title, 'ok');
    setStatus(ts('已打开示例工程') + '：' + state.title + ' · ' + state.bpm + ' BPM');
    return true;
  }
  function openRecent(pid) {
    const list = loadRecentList();
    const hit = list.find((e) => e.projectId === pid);
    const disk = state.welcomeDisk;
    let doc = hit ? sanitizeDoc(hit.doc) : null, fromDisk = false;
    if (disk && disk.doc && disk.doc.projectId === pid && (!hit || (Number(disk.savedAt) || 0) > (Number(hit.updated) || 0) + 3000)) {
      const dd = sanitizeDoc(disk.doc);
      if (dd) { doc = dd; fromDisk = true; }
    }
    if (!doc) { toast(ts('最近工程数据已失效，无法打开'), 'err'); removeRecent(pid); return false; }
    if (fromDisk) diskInfo.recovered = disk.source === 'backup' ? 'backup' : 'disk';
    projectFilePath = (hit && hit.filePath) || '';
    loadDoc(doc);
    toast(ts('已打开最近工程') + '：' + state.title, 'ok');
    return true;
  }
  function openWelcomeDisk() {
    const disk = state.welcomeDisk;
    const doc = disk && sanitizeDoc(disk.doc);
    if (!doc) { toast(ts('磁盘自动保存已失效'), 'err'); refreshWelcomeDisk(); return false; }
    diskInfo.recovered = disk.source === 'backup' ? 'backup' : 'disk';
    projectFilePath = '';
    loadDoc(doc);
    toast('已从磁盘自动保存恢复工程：' + state.title, 'ok');
    setStatus('已从磁盘自动保存恢复：' + state.title);
    return true;
  }
  // ------------------------------------------------------------------ 钢琴卷帘右键菜单（v0.13.2）
  let rollCtx = null;
  function closeRollMenu() { const m = $('#rollMenu'); if (m) m.classList.add('hidden'); rollCtx = null; }
  function openRollMenu(clientX, clientY, info) {
    const m = $('#rollMenu'); if (!m) return;
    const t = activeVocal(); if (!t) return;
    closeCtxMenu();
    rollCtx = info || {};
    const breathHere = nearestBreath(t, rollCtx.beat || 0, 0.18) != null;
    const rows = [
      ['breath', 'i-wind', ts(breathHere ? '删除此处换气标记' : '在此插入换气标记')],
      ['split', 'i-scissors', ts('在此断句（切分并换气）')],
      ['sep'],
      ['copy', 'i-copy', ts('复制所选音符')],
      ['paste', 'i-file-plus', ts('粘贴到此处')],
      ['selall', 'i-select', ts('全选本轨音符')],
      ['quant', 'i-grid', ts('量化到 1/4 拍')],
      ['humanize', 'i-sparkle', ts('自动润色（人性化）')],
      ['sep'],
    ];
    if (rollCtx.noteId != null) rows.push(['lyric', 'i-pencil', ts('编辑歌词')]);
    if (rollCtx.noteId != null) rows.push(['delnote', 'i-trash', ts('删除音符')]);
    rows.push(['clear', 'i-close', ts('清空本轨换气标记')]);
    rows.forEach((r) => {
      if (r[0] === 'sep') return;
      if (r[2].indexOf('删除') >= 0 || r[0] === 'clear') r.push(' danger');
    });
    m.innerHTML = rows.map((r) => {
      if (r[0] === 'sep') return '<div class="ctx-sep"></div>';
      return `<button class="ctx-item${r[3] || ''}" data-roll="${r[0]}"><svg class="ic" aria-hidden="true"><use href="#${r[1]}"/></svg><span>${esc(r[2])}</span></button>`;
    }).join('');
    m.classList.remove('hidden');
    const w = m.offsetWidth || 220, h = m.offsetHeight || 200;
    m.style.left = Math.max(6, Math.min(clientX, window.innerWidth - w - 8)) + 'px';
    m.style.top = Math.max(6, Math.min(clientY, window.innerHeight - h - 8)) + 'px';
    m.onclick = (e) => {
      const it = e.target.closest('[data-roll]'); if (!it) return;
      const act = it.dataset.roll, ctx = rollCtx; closeRollMenu();
      rollMenuAction(act, ctx);
    };
  }
  function rollMenuAction(act, ctx) {
    const t = activeVocal(); if (!t) return;
    const before = app.snapshot();
    let ok = false;
    if (act === 'breath') ok = setBreathAt(ctx.beat || 0, nearestBreath(t, ctx.beat || 0, 0.18) == null);
    else if (act === 'split') ok = splitNoteAtBeat(ctx.beat || 0, ctx.noteId);
    else if (act === 'lyric') { app.selectOnly(ctx.noteId); app.focusLyricInput(); ok = true; }
    else if (act === 'delnote') {
      const n = ctx.noteId != null && app.getNote(ctx.noteId);
      if (n) { app.deleteNote(n); ok = true; }
    } else if (act === 'clear') {
      if ((t.breaths || []).length) { t.breaths = []; ok = true; setStatus('已清空手动换气标记'); }
      else toast('没有手动换气标记');
    } else if (act === 'copy') ok = copySelectedNotes() > 0;
    else if (act === 'paste') ok = pasteNotesAt(ctx.beat || 0) > 0;
    else if (act === 'selall') { app.setSelection(new Set(t.notes.map((n) => n.id))); ok = true; setStatus(`已全选 ${t.notes.length} 个音符`); }
    else if (act === 'quant') ok = quantizeActiveTrack(0.25) > 0;
    else if (act === 'humanize') { humanizeActiveTrack(); ok = true; }
    if (ok && !['split', 'breath', 'paste', 'quant', 'humanize', 'copy', 'selall'].includes(act)) { app.pushUndoSnapshot(before); markDirty(); refreshInspector(); redrawAll(); }
  }

  // ------------------------------------------------------------------ 全局上下文右键菜单（v0.13.3）
  let appCtx = null;
  function closeAppMenu() { const m = $('#appMenu'); if (m) m.classList.add('hidden'); appCtx = null; }
  function openAppMenu(clientX, clientY, rows, ctx) {
    const m = $('#appMenu'); if (!m || !rows.length) return;
    closeCtxMenu(); closeRollMenu(); closeMenus();
    appCtx = ctx || {};
    m.innerHTML = rows.map((r) => {
      if (r[0] === 'sep') return '<div class="ctx-sep"></div>';
      return `<button class="ctx-item${r[3] ? ' danger' : ''}" data-appctx="${esc(r[0])}"${r[4] ? ' disabled' : ''}><svg class="ic" aria-hidden="true"><use href="#${r[1]}"/></svg><span>${esc(r[2])}</span></button>`;
    }).join('');
    m.classList.remove('hidden');
    const w = m.offsetWidth || 220, h = m.offsetHeight || 240;
    m.style.left = Math.max(6, Math.min(clientX, window.innerWidth - w - 8)) + 'px';
    m.style.top = Math.max(6, Math.min(clientY, window.innerHeight - h - 8)) + 'px';
    m.onclick = async (e) => {
      const it = e.target.closest('[data-appctx]'); if (!it || it.disabled) return;
      const id = it.dataset.appctx, c = appCtx; closeAppMenu();
      try { await appCtxAction(id, c); }
      catch (err) { toast(ts('操作失败') + '：' + ((err && err.message) || err), 'err'); }
    };
  }
  function trackInfoModal(t) {
    if (!t) return;
    const info = t.kind === 'vocal'
      ? `${t.notes.length} 音符 · 音域 ${t.notes.length ? MIDI.noteName(Math.min(...t.notes.map((n) => n.pitch))) + '–' + MIDI.noteName(Math.max(...t.notes.map((n) => n.pitch))) : '—'} · 换气 ${(t.breaths || []).length}`
      : `${t.audio ? esc(String(t.audio.name || '')) : '未指定素材'} · ${t.audio ? Number(t.audio.duration || 0).toFixed(2) + ' s' : '—'}`;
    openModal('轨道信息', `<div class="kv-list"><div><b>名称</b><span>${esc(t.name)}</span></div><div><b>类型</b><span>${t.kind === 'vocal' ? '人声轨' : '音频轨'}</span></div><div><b>编号</b><span>${esc(t.id)}</span></div><div><b>状态</b><span>${t.muted ? '静音' : '正常'}${t.solo ? ' · 独奏' : ''}</span></div><div><b>内容</b><span>${info}</span></div></div>`);
  }
  function clipInfoModal(t) {
    if (!t || t.kind !== 'audio') return;
    const c = timeline && timeline._audioClip ? timeline._audioClip(t) : null;
    const a = t.audio || {};
    openModal('音频片段信息', `<div class="kv-list"><div><b>轨道</b><span>${esc(t.name)}</span></div><div><b>素材</b><span>${esc(String(a.name || '—'))}</span></div><div><b>总时长</b><span>${Number(a.duration || 0).toFixed(2)} s</span></div><div><b>片段起止</b><span>${Number(c ? c.ts : 0).toFixed(2)} – ${Number(c ? c.te : 0).toFixed(2)} s</span></div><div><b>时间线起点</b><span>${Number(a.start || 0).toFixed(2)} 拍</span></div></div>`);
  }
  async function appCtxAction(id, ctx) {
    if (!id) return;
    if (ctx && ctx.trackId) app.selectTrack(ctx.trackId);
    if (ctx && ctx.beat != null && id === 'ctx-playhead') { app.setPlayhead(ctx.beat); setStatus(`播放头已移到 ${ctx.beat.toFixed(2)} 拍`); return; }
    if (id === 'ctx-track-info') { trackInfoModal(findTrackById(ctx && ctx.trackId)); return; }
    if (id === 'ctx-clip-info') { clipInfoModal(findTrackById(ctx && ctx.trackId)); return; }
    if (id === 'ctx-audio-replace') { pickFiles({ mode: 'audio-replace', accept: AUDIO_ACCEPT }); return; }
    if (id === 'ctx-breath') { setBreathAt(ctx && ctx.beat != null ? ctx.beat : state.playhead, true); return; }
    if (id === 'ctx-seg') { addSegmentAtPlayhead(); return; }
    if (id.startsWith('side-')) { setSide(id.slice(5)); return; }
    await runAction(id);
  }
  function findTrackById(id) { return (state.tracks || []).find((t) => t.id === id) || null; }
  function ctxBeatFrom(e, node) {
    if (!node) return Math.max(0, Math.round(state.playhead * 4) / 4);
    const r = node.getBoundingClientRect(), pad = timeline ? timeline.PAD : 12;
    return Math.max(0, Math.round(Math.max(0, (e.clientX - r.left - pad) / (state.pxPerBeat || 96)) * 4) / 4);
  }
  function buildAppCtx(e) {
    const el = e.target;
    const R = (id, icon, label, danger, disabled) => [id, icon, ts(label), !!danger, !!disabled];
    const sep = ['sep'];
    const rows = [], ctx = { beat: 0, trackId: null };
    const arrRow = el.closest && el.closest('#arrRows .arr-row');
    if (arrRow) {
      const tid = arrRow.dataset.tid, t = findTrackById(tid);
      ctx.trackId = tid; ctx.beat = Math.max(0, Math.round(state.playhead * 4) / 4);
      const canAudio = !!(t && t.kind === 'audio' && t.audio);
      rows.push(
        R('ctx-track-info', 'i-info', '轨道信息…'),
        R('track-rename', 'i-pencil', '重命名轨道…'),
        sep,
        R('dup-track', 'i-copy', '复制此轨'),
        R('del-track', 'i-trash', '删除此轨', true),
        sep,
        R('track-up', 'i-chevron-up', '上移轨道'),
        R('track-down', 'i-chevron-down', '下移轨道'),
        R('track-mute', 'i-volume', t && t.muted ? '取消静音' : '静音此轨'),
        R('track-solo', 'i-headphones', t && t.solo ? '取消独奏' : '独奏此轨'),
        sep,
        R('add-vocal', 'i-mic', '添加人声轨'),
        R('add-audio', 'i-file-plus', '添加音频轨'),
      );
      if (t && t.kind === 'vocal') rows.push(R('track-align', 'i-fit-width', '首个音符对齐到播放头'), R('harmony-track', 'i-layers', '生成三度和声轨'));
      if (canAudio) rows.push(sep, R('ctx-clip-info', 'i-info', '音频片段信息…'), R('ctx-audio-replace', 'i-upload', '替换素材…'), R('audio-clip-reset', 'i-restore', '恢复整段素材'), R('audio-split-playhead', 'i-scissors', '在播放头拆分音频轨'));
      return { rows, ctx };
    }
    if (el.closest && (el.closest('#arrRuler') || el.closest('.arr-ruler-row'))) {
      ctx.beat = ctxBeatFrom(e, $('#arrRuler'));
      rows.push(R('ctx-playhead', 'i-play', '在此设置播放头'), R('toggle-loop', 'i-loop', '循环播放开关'), R('ctx-breath', 'i-wind', '在此插入换气标记'), R('ctx-seg', 'i-layers', '添加片段声道'), sep,
        R('zoom-h-in', 'i-zoom-in', '横向放大'), R('zoom-h-out', 'i-zoom-out', '横向缩小'), R('zoom-fit', 'i-zoom-fit', '缩放到适配'), sep, R('audio-split-playhead', 'i-scissors', '在播放头拆分音频轨'));
      return { rows, ctx };
    }
    if (el.closest && el.closest('#sidePane')) {
      rows.push(R('side-voices', 'i-mic', '音色模型'), R('side-plugins', 'i-plug', '插件与效果'), R('side-audio', 'i-waveform', '音频工具'), R('side-midi', 'i-keyboard', 'MIDI 控制'), R('side-transcribe', 'i-sparkle', '人声转录'), R('side-train', 'i-graduation', '训练音色'), R('side-album', 'i-disc', '专辑导出'), R('side-agent', 'i-help', 'AI 助手'), sep,
        R('toggle-side', 'i-panel-left', '显示 / 隐藏侧栏'), R('toggle-insp', 'i-panel-right', '显示 / 隐藏检查器'), sep, R('diagnostics', 'i-shield', '工作检查'), R('audit', 'i-list', '日志审计'));
      return { rows, ctx };
    }
    if (el.closest && el.closest('#inspector')) {
      rows.push(R('track-rename', 'i-pencil', '重命名当前轨'), R('dup-track', 'i-copy', '复制当前轨'), R('del-track', 'i-trash', '删除当前轨', true), sep,
        R('select-all', 'i-select', '全选本轨音符'), R('delete-selected', 'i-trash', '删除所选音符', true), sep, R('toggle-insp', 'i-panel-right', '显示 / 隐藏检查器'));
      return { rows, ctx };
    }
    if (el.closest && el.closest('#welcome')) {
      rows.push(R('new', 'i-file-plus', '新建工程'), R('open-project', 'i-folder-open', '打开工程…'), sep, R('settings', 'i-settings', '设置中心…'), R('help', 'i-help', '快捷键与使用说明'), R('audit', 'i-list', '日志审计'), R('diagnostics', 'i-shield', '工作检查'));
      return { rows, ctx };
    }
    // 编排区空白 / 工具栏 / 其他工作区：通用菜单
    rows.push(R('undo', 'i-undo', '撤销'), R('redo', 'i-redo', '重做'), sep,
      R('save', 'i-save', '保存工程'), R('save-file', 'i-download', '另存为 .psproj'), sep,
      R('add-vocal', 'i-mic', '添加人声轨'), R('add-audio', 'i-file-plus', '添加音频轨'), sep,
      R('toggle-side', 'i-panel-left', '显示 / 隐藏侧栏'), R('toggle-insp', 'i-panel-right', '显示 / 隐藏检查器'), R('toggle-arrange', 'i-chevron-up', '折叠 / 展开编排区'), sep,
      R('settings', 'i-settings', '设置中心…'), R('help', 'i-help', '快捷键与使用说明'), R('diagnostics', 'i-shield', '工作检查'));
    return { rows, ctx };
  }

  // ------------------------------------------------------------------ 最近工程右键菜单（查 / 改 / 删 / 打开目录）
  let ctxTarget = null;
  function closeCtxMenu() { const m = $('#ctxMenu'); if (m) m.classList.add('hidden'); ctxTarget = null; }
  function openCtxMenu(x, y, entry) {
    const m = $('#ctxMenu'); if (!m) return;
    ctxTarget = entry;
    const hasFile = !!entry.filePath;
    const isDesk = !!isTauri;
    const rows = [
      ['open', 'i-folder-open', ts('打开工程')],
      ['info', 'i-info', ts('查看文件信息')],
      ['sep'],
      ['rename', 'i-pencil', ts('重命名工程 / 文件')],
      ['reveal', 'i-folder', hasFile ? ts('在资源管理器中显示') : ts('在资源管理器中显示（需先另存为）')],
      ['sep'],
      ['remove', 'i-close', ts('从列表移除')],
      ['delete', 'i-trash', ts('删除磁盘文件（移入回收站）')],
    ];
    m.innerHTML = rows.map((r) => {
      if (r[0] === 'sep') return '<div class="ctx-sep"></div>';
      const dis = (r[0] === 'reveal' && (!hasFile || !isDesk)) || (r[0] === 'delete' && !hasFile);
      const danger = r[0] === 'delete' ? ' danger' : '';
      return `<button class="ctx-item${danger}" data-ctx="${r[0]}"${dis ? ' disabled' : ''} title="${esc(ts(r[2]))}"><svg class="ic" aria-hidden="true"><use href="#${r[1]}"/></svg><span>${esc(ts(r[2]))}</span></button>`;
    }).join('');
    m.classList.remove('hidden');
    const w = m.offsetWidth || 220, h = m.offsetHeight || 260;
    m.style.left = Math.max(6, Math.min(x, window.innerWidth - w - 8)) + 'px';
    m.style.top = Math.max(6, Math.min(y, window.innerHeight - h - 8)) + 'px';
    m.onclick = async (e) => {
      const it = e.target.closest('[data-ctx]'); if (!it || it.disabled) return;
      const act = it.dataset.ctx, target = ctxTarget; closeCtxMenu();
      if (!target) return;
      try { await recentFileAction(act, target); }
      catch (err) { toast(ts('操作失败') + '：' + ((err && err.message) || err), 'err'); }
    };
  }
  async function recentFileAction(act, entry) {
    const pid = entry.projectId, fp = entry.filePath || '';
    if (act === 'open') { openRecent(pid); return; }
    if (act === 'remove') { removeRecent(pid); setStatus(ts('已从列表移除')); return; }
    if (act === 'reveal') {
      if (!fp) { toast(ts('该工程尚未另存为磁盘文件'), 'err'); return; }
      await nativeReveal(fp); return;
    }
    if (act === 'info') {
      let info = null;
      if (fp) { try { info = await apiPost('/api/project-file/info', { path: fp }); } catch (e) { /* 用列表信息兜底 */ } }
      const lines = [
        `<div class="set-row"><span>${esc(ts('工程名称'))}</span><b>${esc(entry.title || ts('未命名工程'))}</b></div>`,
        `<div class="set-row"><span>${esc(ts('工程编号'))}</span><b>${esc(pid)}</b></div>`,
        `<div class="set-row"><span>${esc(ts('规格'))}</span><b>${esc(String(entry.bpm || 84))} BPM · ${esc(String(entry.trackCount || 0))} ${esc(ts('轨'))} · ${esc(String(entry.noteCount || 0))} ${esc(ts('音符'))}</b></div>`,
        `<div class="set-row"><span>${esc(ts('最近更新'))}</span><b>${esc(fmtRelative(entry.updated))}</b></div>`,
      ];
      if (info && info.ok) {
        lines.push(`<div class="set-row"><span>${esc(ts('磁盘文件'))}</span><b style="word-break:break-all;font-size:11px">${esc(info.path)}</b></div>`);
        lines.push(`<div class="set-row"><span>${esc(ts('文件大小'))}</span><b>${esc(fmtBytes(info.size))}</b></div>`);
      } else if (fp) {
        lines.push(`<div class="set-row"><span>${esc(ts('磁盘文件'))}</span><b style="word-break:break-all;font-size:11px">${esc(fp)}</b></div>`);
        lines.push(`<div class="set-row"><span>${esc(ts('状态'))}</span><b style="color:var(--warn)">${esc(ts('文件不可用（可能已移动或删除）'))}</b></div>`);
      } else {
        lines.push(`<div class="hint">${esc(ts('该工程仅保存在本机列表中；使用「文件 → 另存为」生成磁盘文件后即可重命名为文件、打开所在目录或删除文件。'))}</div>`);
      }
      openModal(ts('文件信息'), lines.join(''));
      return;
    }
    if (act === 'rename') {
      const ok = await new Promise((resolve) => {
        const m = openModal(ts('重命名工程'), `<div class="hint">${esc(ts('修改工程名称；若已另存为磁盘文件，可同时重命名文件。'))}</div>
          <label class="set-row"><span>${esc(ts('工程名称'))}</span><input id="ctxRenameTitle" type="text" maxlength="80" value="${esc(entry.title || '')}" style="flex:1"></label>
          ${fp ? `<label class="set-row"><span>${esc(ts('文件名'))}</span><input id="ctxRenameFile" type="text" maxlength="120" value="${esc(baseName(fp))}" style="flex:1"></label>` : ''}
          <div class="btn-row" style="justify-content:flex-end"><button class="btn" data-modal-cancel>${esc(ts('取消'))}</button><button class="btn primary" data-modal-ok>${esc(ts('确定'))}</button></div>`);
        m.root.querySelector('[data-modal-cancel]').onclick = () => { m.close(); resolve(false); };
        m.root.querySelector('[data-modal-ok]').onclick = () => {
          const t = (m.root.querySelector('#ctxRenameTitle') || {}).value || '';
          const f = (m.root.querySelector('#ctxRenameFile') || {}).value || '';
          m.close(); resolve({ title: t.trim(), file: f.trim() });
        };
      });
      if (!ok) return;
      const list = loadRecentList();
      const hit = list.find((e) => e.projectId === pid); if (!hit) return;
      let newPath = fp;
      if (ok.file && fp && ok.file !== baseName(fp)) {
        const res = await apiPost('/api/project-file/rename', { path: fp, name: ok.file });
        if (!res.ok) { toast(res.error || ts('重命名文件失败'), 'err'); return; }
        newPath = res.path || fp;
      }
      if (ok.title) {
        hit.title = ok.title;
        if (hit.doc && typeof hit.doc === 'object') hit.doc.title = ok.title;
      }
      hit.filePath = newPath; hit.updated = Date.now();
      writeRecentList(list);
      if (state.hasProject && projectId === pid) { state.title = ok.title || state.title; updateDocTitle(); updateInfo(); }
      renderWelcome();
      auditEvent('project', '重命名最近工程', ok.title || baseName(newPath || pid));
      toast(ts('已重命名'), 'ok');
      return;
    }
    if (act === 'delete') {
      if (!fp) { toast(ts('该工程没有关联的磁盘文件'), 'err'); return; }
      const yes = await confirmModal(ts('删除磁盘文件'), `<div class="hint">${esc(ts('文件将被移入回收站（work/trash），不会永久删除，可随时手动恢复：'))}<br><b style="word-break:break-all">${esc(fp)}</b></div>`, ts('移入回收站'), true);
      if (!yes) return;
      const res = await apiPost('/api/project-file/delete', { path: fp });
      if (!res.ok) { toast(res.error || ts('删除失败'), 'err'); return; }
      removeRecent(pid);
      if (state.hasProject && projectFilePath === fp) { projectFilePath = ''; }
      toast(ts('已移入回收站') + '：' + res.trash, 'ok');
      setStatus(ts('工程文件已移入回收站'));
    }
  }

  function bindWelcome() {
    const w = $('#welcome'); if (!w) return;
    w.addEventListener('contextmenu', (e) => {
      const item = e.target.closest('[data-recent-id]');
      if (!item) return;
      e.preventDefault(); e.stopPropagation();
      closeMenus();
      const pid = item.dataset.recentId || '';
      const entry = loadRecentList().find((x) => x.projectId === pid) || { projectId: pid, filePath: item.dataset.recentPath || '' };
      openCtxMenu(e.clientX, e.clientY, entry);
    });
    w.addEventListener('click', (e) => {
      const tpl = e.target.closest('[data-welcome-tpl]');
      if (tpl) { openWelcomeTemplate(tpl.dataset.welcomeTpl); return; }
      const del = e.target.closest('[data-welcome-del]');
      if (del) { e.stopPropagation(); removeRecent(del.dataset.welcomeDel); return; }
      const dk = e.target.closest('[data-welcome-disk]');
      if (dk) { openWelcomeDisk(); return; }
      const rec = e.target.closest('[data-welcome-recent]');
      if (rec) { openRecent(rec.dataset.welcomeRecent); return; }
      const act = e.target.closest('[data-welcome-act]');
      if (!act) return;
      const a = act.dataset.welcomeAct;
      if (a === 'new') newProjectDialog();
      else if (a === 'open') pickFiles({ mode: 'project', accept: '.psproj,.zip,.json' });
      else if (a === 'settings') openSettingsCenter();
      else if (a === 'help') openHelp();
      else if (a === 'clear-recent') clearRecent();
    });
  }
  // 图标按钮装饰：补 type="button"、给纯图标按钮补 aria-label（随语言切换同步）、装饰 <svg class="ic">
  function decorateIconButtons(root) {
    const r = root || document;
    if (!r.querySelectorAll) return;
    r.querySelectorAll('button').forEach((b) => {
      if (!b.getAttribute('type')) b.type = 'button';
      const svgs = b.querySelectorAll('svg.ic');
      if (!svgs.length) return;
      svgs.forEach((s) => { if (s.getAttribute('aria-hidden') !== 'true') s.setAttribute('aria-hidden', 'true'); });
      if (!b.getAttribute('aria-label')) {
        const src = b.getAttribute('title') || b.getAttribute('data-i18n-title') || (b.textContent || '').trim();
        if (src) { b.setAttribute('aria-label', src); b.dataset.ariaAuto = 'title'; }
      }
    });
  }
  function watchIconButtons() {
    if (!window.MutationObserver) return;
    let pending = false;
    const mo = new MutationObserver((muts) => {
      let need = false;
      for (const m of muts) { if (m.addedNodes && m.addedNodes.length) { need = true; break; } }
      if (!need || pending) return;
      pending = true;
      requestAnimationFrame(() => { pending = false; try { decorateIconButtons(document); } catch (e) { /* noop */ } });
    });
    mo.observe(document.body, { childList: true, subtree: true });
  }

  // ------------------------------------------------------------------ 信息 / 同步
  function updateInfo() {
    const t = activeTrack();
    const cnt = $('#infoCount');
    if (cnt) {
      let s = `${state.tracks.length} 轨`;
      if (t && t.kind === 'vocal') s += ` · ${t.notes.length} 音符${state.selection.size ? ` · 已选 ${state.selection.size}` : ''}`;
      else if (t) s += ' · 音频轨';
      cnt.textContent = s;
    }
    const sec = state.playhead * 60 / Math.max(1, state.bpm);
    const pos = $('#infoPos'); if (pos) pos.textContent = `播放头 ${state.playhead.toFixed(2)} 拍 / ${sec.toFixed(2)} s`;
    const time = $('#lblTime'); if (time) time.textContent = fmtTimecode(sec);
    const bb = $('#lblBarBeat');
    if (bb) {
      const bar = Math.floor(state.playhead / 4 + 1e-9) + 1;
      const beat = Math.floor((state.playhead % 4) + 1e-9) + 1;
      bb.textContent = `${String(bar).padStart(3, '0')} | ${String(beat).padStart(2, '0')}`;
    }
  }
  function syncRangeOnly() {
    const range = $('#scrollX');
    if (!range || !editor) return;
    const maxS = Math.max(0, editor.totalBeats() * state.pxPerBeat - editor.gridW + 48);
    range.max = String(Math.round(maxS));
    range.value = String(Math.round(state.scrollX));
    range.disabled = maxS <= 0;
  }
  function syncScrollUI() {
    if (editor) { editor.clampScroll(); syncRangeOnly(); }
    if (timeline) timeline.syncScroll();
  }
  function onArrangeScrolled() {
    if (editor) { editor.clampScroll(); syncRangeOnly(); editor.redraw(); }
    if (timeline) timeline.syncScroll();
  }
  function afterZoom() {
    if (editor) { editor.clampScroll(); editor.redraw(); }
    syncRangeOnly(); syncZoomUI();
    if (timeline) timeline.redraw();
  }
  function syncZoomUI() {
    const h = $('#rngZoomH'), v = $('#rngZoomV');
    if (h) h.value = String(Math.round(state.pxPerBeat));
    if (v) v.value = String(Math.round(state.rowH));
  }
  // ---- v0.5 面板尺寸 / 分隔条 / 行高 / 窗口布局
  function applyLayoutSizes() {
    const u = state.ui;
    const side = $('#sidePane'); if (side) { side.style.width = u.sideW + 'px'; side.classList.toggle('hidden', !state.ui.sideOpen); }
    const insp = $('#inspector'); if (insp) { insp.style.width = u.inspW + 'px'; insp.classList.toggle('hidden', !state.ui.inspOpen); }
    const ab = $('#arrBody'); if (ab) ab.style.height = u.arrH + 'px';
    const ss = $('#splitSide'); if (ss) ss.style.display = state.ui.sideOpen ? '' : 'none';
    const si = $('#splitInsp'); if (si) si.style.display = state.ui.inspOpen ? '' : 'none';
    const sa = $('#splitArrange'); if (sa) sa.style.display = state.ui.arrangeCollapsed ? 'none' : '';
    const ro = $('#rail'); if (ro) ro.style.width = '';
  }
  function setLaneH(v) {
    state.ui.laneH = clamp(Math.round(Number(v) || 44), 30, 96);
    prefs.laneH = state.ui.laneH;
    savePrefsSoon();
    if (timeline) timeline.redraw();
    if (editor) editor.clampScroll();
    syncScrollUI();
  }
  function resetLayoutSizes() {
    state.ui.sideW = 300; state.ui.inspW = 296; state.ui.arrH = 162; state.ui.laneH = 44;
    applyLayoutSizes(); savePrefs();
    if (timeline) timeline.redraw();
    if (editor) { editor.clampScroll(); editor.redraw(); }
    setStatus('已恢复默认面板尺寸');
  }
  function bindSplitters() {
    const setup = (el, moveFn, resetFn) => {
      if (!el) return;
      let drag = null;
      el.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        drag = { id: e.pointerId };
        el.classList.add('drag');
        document.body.classList.add('resizing');
        try { el.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
      });
      el.addEventListener('pointermove', (e) => { if (drag) { e.preventDefault(); moveFn(e); } });
      const end = () => {
        if (!drag) return;
        drag = null;
        el.classList.remove('drag');
        document.body.classList.remove('resizing');
        savePrefs();
        if (editor) editor.resize();
        if (timeline) timeline.redraw();
      };
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
      el.addEventListener('dblclick', () => { if (resetFn) { resetFn(); savePrefs(); if (editor) editor.resize(); if (timeline) timeline.redraw(); } });
    };
    setup($('#splitSide'), (e) => {
      const railEl = $('#rail'); const railW = railEl ? railEl.getBoundingClientRect().width : 48;
      state.ui.sideW = Math.round(clamp(e.clientX - railW, 220, 620));
      prefs.sideW = state.ui.sideW;
      const p = $('#sidePane'); if (p) p.style.width = state.ui.sideW + 'px';
      if (timeline) timeline.redraw();
    }, () => { state.ui.sideW = 300; prefs.sideW = 300; applyLayoutSizes(); });
    setup($('#splitInsp'), (e) => {
      const w = Math.round(clamp(window.innerWidth - e.clientX, 240, 640));
      state.ui.inspW = w; prefs.inspW = w;
      const p = $('#inspector'); if (p) p.style.width = w + 'px';
      if (timeline) timeline.redraw();
    }, () => { state.ui.inspW = 296; prefs.inspW = 296; applyLayoutSizes(); });
    setup($('#splitArrange'), (e) => {
      const body = $('#arrBody'); if (!body) return;
      const top = body.getBoundingClientRect().top;
      const maxH = Math.max(120, window.innerHeight - top - 160);
      const h = Math.round(clamp(e.clientY - top, 60, maxH));
      state.ui.arrH = h; prefs.arrH = h;
      body.style.height = h + 'px';
      if (timeline) timeline.redraw();
      if (editor) editor.resize();
    }, () => { state.ui.arrH = 162; prefs.arrH = 162; applyLayoutSizes(); if (editor) editor.resize(); });
  }
  function syncInputsFromState() {
    const b = $('#inpBpm'); if (b) b.value = state.bpm;
    const tr = $('#inpTranspose'); if (tr) tr.value = state.transpose;
    const sn = $('#selSnap'); if (sn) sn.value = String(state.snap);
    $$('#toolSeg [data-tool]').forEach((el) => el.classList.toggle('active', el.dataset.tool === state.tool));
    updateInfo();
  }
  function updateTransportUI() {
    const playing = state.transport.playing, rec = state.transport.recording, paused = !!state.transport.paused;
    const bp = $('#btnPlay');
    if (bp) {
      bp.classList.toggle('on', playing && !paused);
      bp.title = playing ? (paused ? '继续播放（空格）' : '暂停（空格）') : '播放（空格）';
      const use = bp.querySelector('use'); if (use) use.setAttribute('href', playing && !paused ? '#i-pause' : '#i-play');
    }
    const br = $('#btnRecord');
    if (br) { br.classList.toggle('on', rec); br.title = rec ? '录音中：再点一次停止' : 'MIDI 录音：从播放头走带，用 MIDI 键盘录入活动人声轨'; }
    updatePauseUI();
    const lp = $('#btnLoop'); if (lp) lp.classList.toggle('on', !!state.transport.loop);
  }
  function updatePauseUI() {
    const b = $('#btnPause');
    if (b) { b.classList.toggle('on', !!state.transport.paused); b.title = state.transport.paused ? '继续播放 (P)' : '暂停 (P)'; }
  }
  function setTool(name) {
    state.tool = ['select', 'pencil', 'eraser', 'envelope', 'draw', 'multi'].includes(name) ? name : 'select';
    $$('#toolSeg [data-tool]').forEach((el) => el.classList.toggle('active', el.dataset.tool === state.tool));
    $$('#audTools [data-atool]').forEach((el) => el.classList.toggle('active', el.dataset.atool === state.tool));
    const msg = {
      select: '工具：选择（拖动音符改音高/位置，拖右缘改时长，双击改歌词；音频波形上拖动选择区间）',
      pencil: '工具：画笔（在空白处点击创建音符，拖动定长度；Shift 临时框选）',
      eraser: '工具：橡皮（点击音符删除）',
      envelope: '工具：包络（在「音频工具」波形上点击 / 拖动绘制音量包络折点，再点「应用包络」）',
      draw: '工具：绘制（在「音频工具」波形上按住拖动手绘幅度，再点「应用绘制」）',
      multi: '工具：多工具（选择 / 移动 / 框选通用；Alt + 点击音符直接删除）',
    }[state.tool] || '工具：选择';
    setStatus(msg);
    if (state.ui.side === 'audio' && state.ui.sideOpen) drawAudioPeaks();
  }
  function zoomBy(f) {
    if (!editor) return;
    const anchor = state.playhead;
    state.pxPerBeat = clamp(state.pxPerBeat * f, 28, 240);
    state.scrollX = Math.max(0, editor.KEY_W + anchor * state.pxPerBeat - editor.gridW / 2);
    afterZoom();
  }
  function toggleArrange() {
    state.ui.arrangeCollapsed = !state.ui.arrangeCollapsed;
    const ap = $('#arrangePane'); if (ap) ap.classList.toggle('collapsed', state.ui.arrangeCollapsed);
    const use = $('#btnArrCollapse use'); if (use) use.setAttribute('href', state.ui.arrangeCollapsed ? '#i-chevron-down' : '#i-chevron-up');
    applyLayoutSizes();
    if (editor) editor.resize();
    savePrefs();
  }
  function toggleInspector() {
    state.ui.inspOpen = !state.ui.inspOpen;
    applyLayoutSizes();
    if (editor) editor.resize();
    savePrefs();
  }
  function setBpm(v) {
    const b = Math.round(clamp(Number(v) || state.bpm, 40, 220));
    const el = $('#inpBpm'); if (el) el.value = b;
    if (b === state.bpm) return;
    if (state.transport.playing || state.transport.recording) stopTransport();
    state.bpm = b; markDirty(); updateInfo(); refreshInspector(); redrawAll();
  }
  function setTranspose(v) {
    const t = clamp(Math.round(Number(v) || 0), -24, 24);
    state.transpose = t; const el = $('#inpTranspose'); if (el) el.value = t;
    markDirty(); setStatus(`全局移调 ${t > 0 ? '+' : ''}${t} 半音（合成与试听生效）`);
  }
  function bumpTrackTranspose(d) {
    const t = activeTrack(); if (!t) return;
    t.transpose = clamp((t.transpose || 0) + d, -24, 24);
    markDirty(); refreshInspector(); setStatus(`轨道「${t.name}」移调 ${t.transpose > 0 ? '+' : ''}${t.transpose} 半音`);
  }
  function bumpTrackOctave(d) {
    const t = activeTrack(); if (!t) return;
    t.octave = clamp((t.octave || 0) + d, -2, 2);
    markDirty(); refreshInspector(); if (timeline) timeline.redraw();
    setStatus(`轨道「${t.name}」八度 ${t.octave > 0 ? '+' : ''}${t.octave}（${t.octave > 0 ? '升高' : t.octave < 0 ? '降低' : '原调'} ${Math.abs(t.octave)} 个八度）`);
  }
  function regenChorusVoices(t) {
    const c = t.chorus; if (!c) return;
    if (c.enabled && c.count > 1) c.voices = genChorusVoices(c.count, c.seed, c.detune, c.delay, c.jitter, c.gainVar, c.spread);
    else if (c.count <= 1) c.voices = [];
  }
  function chorusPatch(t, patch, regen) {
    const c = t.chorus; if (!c) return;
    const before = app.snapshot();
    Object.assign(c, patch || {});
    if (regen !== false) regenChorusVoices(t);
    app.pushUndoSnapshot(before); markDirty(); refreshInspector(); if (timeline) timeline.redraw();
  }
  function addSegmentAtPlayhead() {
    const t = activeTrack(); if (!t) { toast('请先选中一条轨道', 'err'); return; }
    if ((t.segments || []).length >= MAX_SEGMENTS) { toast(`每条轨道最多 ${MAX_SEGMENTS} 个片段`, 'err'); return; }
    const before = app.snapshot();
    const start = Math.max(0, Math.round(state.playhead * 4) / 4);
    const ch = Math.min(MAX_CHANNELS, Math.max(1, Number(t.channel) || 1));
    const seg = { id: uid('sg'), start, end: start + 4, channel: ch, gain: 0 };
    t.segments = normSegments([...(t.segments || []), seg]);
    app.pushUndoSnapshot(before); markDirty(); refreshInspector(); if (timeline) timeline.redraw();
    setStatus(`已为「${t.name}」添加片段声道：${start}–${start + 4} 拍 → CH${ch}`);
  }
  function setInspTab(name) {
    if (!['track', 'notes', 'mix'].includes(name)) name = 'track';
    state.ui.inspTab = name;
    $$('#inspTabs .tab').forEach((b) => b.classList.toggle('active', b.dataset.itab === name));
    $$('#inspector [data-ipane]').forEach((sec) => sec.classList.toggle('hidden', sec.dataset.ipane !== name));
    savePrefs();
    if (name === 'mix') updateRenderUI();
  }

  // ------------------------------------------------------------------ 效果链
  function addFx(chain, pid) {
    const p = (state.library.plugins || []).find((x) => x.id === pid);
    const params = {};
    if (p) for (const q of p.params || []) params[q.id] = q.default;
    chain.push({ plugin: pid, enabled: true, params });
    return p;
  }
  function setFxParam(chain, pluginId, pid, value) {
    const fx = (chain || []).find((e) => e.plugin === pluginId);
    if (!fx) return false;
    fx.params = fx.params || {}; fx.params[pid] = value;
    return true;
  }
  function addFxToActive(pid) {
    const t = activeTrack();
    if (!t) { toast('没有可添加效果的轨道', 'err'); return; }
    const before = app.snapshot();
    const p = addFx(t.effects, pid);
    app.pushUndoSnapshot(before); markDirty(); refreshInspector();
    toast(`已添加效果：${p ? p.name : pid}`, 'ok');
  }
  function renderFxSelect(el, placeholder, onlyKind = 'effect') {
    if (!el) return;
    const plugs = (state.library.plugins || []).filter((p) => p && (p.kind || 'effect') === onlyKind);
    const sig = plugs.map((p) => p.id).join(',') + '|' + placeholder;
    if (el.dataset.sig !== sig) {
      el.dataset.sig = sig;
      el.innerHTML = `<option value="">${esc(placeholder)}</option>` + plugs.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}${p.builtin ? '' : ' · 扩展'}</option>`).join('');
    }
  }
  function fillFxSelects() {
    renderFxSelect($('#selAddFx'), '添加效果…');
    renderFxSelect($('#selAddMasterFx'), '添加母带效果…');
    renderFxSelect($('#selAddAudioFx'), '添加效果器…');
  }
  function renderFxChain(container, chain, kind) {
    if (!container) return;
    if (!chain || !chain.length) {
      container.innerHTML = `<div class="hint">还没有效果器。在上方选择插件后点「添加」；拖动滑块实时调参，${kind === 'audio' ? '添加后点下方「应用效果链到当前素材」生效（与轨道效果链同一套插件）' : '合成时按从上到下顺序处理' + (kind === 'master' ? '（母带效果在混音之后）' : '')}。</div>`;
      return;
    }
    const plugs = state.library.plugins || [];
    container.innerHTML = chain.map((fx, idx) => {
      const p = plugs.find((x) => x.id === fx.plugin);
      const name = p ? p.name : fx.plugin;
      const cat = p ? (p.builtin ? '内置' : '扩展') : '缺失';
      let rows = '';
      if (p) {
        for (const q of p.params || []) {
          let v = fx.params && fx.params[q.id] != null ? Number(fx.params[q.id]) : q.default;
          if (!Number.isFinite(v)) v = q.default;
          v = clamp(v, q.min, q.max);
          rows += `<div class="fx-prow"><label title="${esc(q.label)}">${esc(q.label)}</label><input type="range" data-fx="param" data-pid="${esc(q.id)}" min="${q.min}" max="${q.max}" step="${q.step}" value="${v}"><span class="val">${esc(fmtParam(v, q))}</span></div>`;
        }
      } else {
        rows = '<div class="hint">插件当前未加载（可能已被移除或 manifest 有误），请检查 plugins 目录后重新扫描。</div>';
      }
      const off = fx.enabled === false;
      return `<div class="fx-item ${off ? 'disabled' : ''}" data-idx="${idx}">
        <div class="fx-item-head">
          <button class="fx-mini" data-fx="toggle" title="${off ? '已旁通，点击启用' : '启用中，点击旁通'}">${off ? '○' : '●'}</button>
          <span class="fx-name">${esc(name)} <span class="badge">${cat}</span></span>
          <button class="fx-mini" data-fx="up" title="上移" ${idx === 0 ? 'disabled' : ''}>↑</button>
          <button class="fx-mini" data-fx="down" title="下移" ${idx === chain.length - 1 ? 'disabled' : ''}>↓</button>
          <button class="fx-mini" data-fx="del" title="移除">✕</button>
        </div>${rows}</div>`;
    }).join('');
  }
  function fxChainTarget(container) {
    if (container.id === 'masterFxChain') return state.master.effects;
    if (container.id === 'audioFxChain') { if (!Array.isArray(state.audio.fxChain)) state.audio.fxChain = []; return state.audio.fxChain; }
    return activeTrack() ? activeTrack().effects : null;
  }
  function afterFxChainEdit(container) {
    if (container && container.id === 'audioFxChain') {
      state.audio.fxChain = state.audio.fxChain || [];
      renderFxChain(container, state.audio.fxChain, 'audio');
      return;
    }
    markDirty(); refreshInspector();
  }
  function bindFxChain(container) {
    if (!container) return;
    container.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-fx]'); if (!btn) return;
      const kind = btn.dataset.fx; if (kind === 'param') return;
      const chain = fxChainTarget(container); if (!chain) return;
      const item = btn.closest('.fx-item'); const idx = Number(item && item.dataset.idx);
      if (!(idx >= 0 && idx < chain.length)) return;
      if (kind === 'toggle') chain[idx].enabled = chain[idx].enabled === false;
      else if (kind === 'del') chain.splice(idx, 1);
      else if (kind === 'up' && idx > 0) { const a = chain[idx - 1]; chain[idx - 1] = chain[idx]; chain[idx] = a; }
      else if (kind === 'down' && idx < chain.length - 1) { const a = chain[idx + 1]; chain[idx + 1] = chain[idx]; chain[idx] = a; }
      afterFxChainEdit(container);
    });
    container.addEventListener('input', (e) => {
      const inp = e.target.closest('input[data-fx="param"]'); if (!inp) return;
      const chain = fxChainTarget(container); if (!chain) return;
      const item = inp.closest('.fx-item'); const idx = Number(item && item.dataset.idx); const fx = chain[idx];
      if (!fx) return;
      const v = Number(inp.value); if (!Number.isFinite(v)) return;
      fx.params = fx.params || {}; fx.params[inp.dataset.pid] = v;
      const p = (state.library.plugins || []).find((x) => x.id === fx.plugin);
      const q = p && (p.params || []).find((x) => x.id === inp.dataset.pid);
      const lbl = inp.parentElement.querySelector('.val');
      if (lbl) lbl.textContent = fmtParam(v, q || {});
      if (container.id !== 'audioFxChain') markDirty();
    });
  }

  // ------------------------------------------------------------------ 检查器
  function setOptions(el, html, sig, value) {
    if (!el) return;
    if (el.dataset.sig !== sig) { el.innerHTML = html; el.dataset.sig = sig; }
    if (value != null && el.value !== value) el.value = value;
  }
  function setRangeValue(el, v, onChange) {
    if (el && document.activeElement !== el) el.value = String(v);
    if (onChange) onChange();
  }
  function formatsList() {
    const fs = state.library.formats || [];
    return fs.length ? fs : ENABLED_FORMATS_FALLBACK;
  }
  function renderFmtChecks() {
    const box = $('#fmtChecks'); if (!box) return;
    const fmts = formatsList();
    const valid = fmts.map((f) => f.id);
    let changed = false;
    for (const f of state.formats.slice()) if (!valid.includes(f)) { state.formats = state.formats.filter((x) => x !== f); changed = true; }
    if (!state.formats.length) { state.formats = ['wav']; changed = true; }
    if (changed) saveSoon();
    const sig = fmts.map((f) => f.id).join(',') + '|' + state.formats.join(',') + '|' + fmts.map((f) => f.label).join(',');
    if (box.dataset.sig === sig) return;
    box.dataset.sig = sig;
    box.innerHTML = fmts.map((f) => `<label><input type="checkbox" data-fmt="${esc(f.id)}" ${state.formats.includes(f.id) ? 'checked' : ''}><span>${esc(f.label || f.id.toUpperCase())}</span></label>`).join('');
  }
  function channelOptions(cur, withAuto) {
    let h = withAuto ? `<option value="0" ${!cur ? 'selected' : ''}>自动</option>` : '';
    for (let c = 1; c <= MAX_CHANNELS; c++) h += `<option value="${c}" ${c === Number(cur) ? 'selected' : ''}>${c}</option>`;
    return h;
  }
  function segChannelOptions(cur) {
    let h = `<option value="0" ${!cur ? 'selected' : ''}>自动</option>`;
    for (let c = 1; c <= MAX_CHANNELS; c++) h += `<option value="${c}" ${c === Number(cur) ? 'selected' : ''}>CH${c}</option>`;
    return h;
  }
  function voiceSummary(v) {
    const parts = [];
    if (v.octave) parts.push(`${v.octave > 0 ? '+' : ''}${v.octave} 八度`);
    parts.push(`${v.detune > 0 ? '+' : ''}${Number(v.detune).toFixed(1)} 音分`);
    parts.push(`${Math.round(v.delay)} ms`);
    parts.push(`${v.gain > 0 ? '+' : ''}${Number(v.gain).toFixed(1)} dB`);
    if (Math.abs(v.pan) > 0.01) parts.push(v.pan < 0 ? `左${Math.round(-v.pan * 100)}%` : `右${Math.round(v.pan * 100)}%`);
    if (v.channel) parts.push(`CH${v.channel}`);
    return parts.join(' · ');
  }
  function chorusVoicesHtml(t) {
    const ms = state.library.models || [], ts = state.library.tts || [];
    const curModel = t.modelId || '';
    const mOpts = (sel) => `<option value="" ${!sel ? 'selected' : ''}>跟随主唱音色</option>` + ms.map((m) => `<option value="${esc(m.id)}" ${m.id === sel ? 'selected' : ''}>${esc(m.name)}</option>`).join('');
    const tOpts = (sel) => `<option value="" ${!sel ? 'selected' : ''}>跟随主唱导唱</option>` + (ts.length ? ts : [{ id: 'zh-CN-XiaoyiNeural', name: '晓伊（活泼女声）' }]).map((v) => `<option value="${esc(v.id)}" ${v.id === sel ? 'selected' : ''}>${esc(v.name || v.id)}</option>`).join('');
    return t.chorus.voices.map((v, i) => `<div class="voice-row" data-vi="${i}">
      <div class="v-head"><b>声部 ${i + 2}</b><span data-vsum="${i}">${esc(voiceSummary(v))}</span></div>
      <div class="voice-grid">
        <label title="升降八度"><span>8va</span><input type="number" data-vi="${i}" data-vf="octave" min="-2" max="2" step="1" value="${v.octave}"></label>
        <label title="音分扰动（±50 音分）"><span>¢</span><input type="number" data-vi="${i}" data-vf="detune" min="-50" max="50" step="1" value="${v.detune}"></label>
        <label title="进入延迟（毫秒）"><span>ms</span><input type="number" data-vi="${i}" data-vf="delay" min="0" max="200" step="1" value="${v.delay}"></label>
        <label title="增益（dB）"><span>dB</span><input type="number" data-vi="${i}" data-vf="gain" min="-18" max="12" step="0.5" value="${v.gain}"></label>
        <label title="声像（-1 左 ~ 1 右）"><span>LR</span><input type="number" data-vi="${i}" data-vf="pan" min="-1" max="1" step="0.05" value="${v.pan}"></label>
        <label title="输出声道（自动 = 跟随轨道声道）"><span>CH</span><select data-vi="${i}" data-vf="channel">${channelOptions(v.channel, true)}</select></label>
        <label style="grid-column:1/3" title="该声部使用不同音色模型（需要换声模式）"><span>音</span><select data-vi="${i}" data-vf="modelId">${mOpts(v.modelId)}</select></label>
        <label style="grid-column:1/3" title="该声部使用不同导唱声音"><span>导</span><select data-vi="${i}" data-vf="ttsVoice">${tOpts(v.ttsVoice)}</select></label>
      </div></div>`).join('') || '';
  }
  function segmentsHtml(t) {
    if (!t.segments || !t.segments.length) return '<div class="hint">没有片段声道：整条轨道送入上面的「声道」。</div>';
    let h = '<div class="seg-head"><span>起始拍</span><span>结束拍</span><span>声道</span><span>增益dB</span><span></span></div>';
    for (let i = 0; i < t.segments.length; i++) {
      const s = t.segments[i];
      h += `<div class="seg-row">
        <input type="number" data-si="${i}" data-sf="start" min="0" step="0.25" value="${s.start}">
        <input type="number" data-si="${i}" data-sf="end" min="0" step="0.25" value="${s.end}">
        <select data-si="${i}" data-sf="channel">${segChannelOptions(s.channel)}</select>
        <input type="number" data-si="${i}" data-sf="gain" min="-24" max="12" step="0.5" value="${s.gain}">
        <button class="x" data-seg-del="${i}" title="删除该片段">✕</button></div>`;
    }
    return h;
  }

  function refreshInspector() {
    const t = activeTrack();
    const isVocal = !!(t && t.kind === 'vocal');
    const isAudio = !!(t && t.kind === 'audio');
    const rollLabel = $('#rollTrackLabel');
    if (rollLabel) rollLabel.textContent = t ? (isVocal ? `钢琴卷帘 · ${t.name}（${t.notes.length} 音符 · 唱法：${(STYLE_MAP[normStyle(t.style)] || STYLE_MAP.pop).label}）` : `音频轨 · ${t.name}（在编排区选择人声轨编辑卷帘）`) : '没有轨道';

    // ---------- 轨道面板
    const nameInp = $('#inpTrackName');
    if (nameInp) { if (document.activeElement !== nameInp) nameInp.value = t ? t.name : ''; nameInp.disabled = !t; }
    const vo = $('#trackVocalOpts'); if (vo) vo.classList.toggle('hidden', !isVocal);
    const ao = $('#trackAudioOpts'); if (ao) ao.classList.toggle('hidden', !isAudio);
    if (isVocal) {
      const ms = state.library.models || [];
      setOptions($('#selModel'), ms.length ? ms.map((m) => `<option value="${esc(m.id)}">${esc(m.name)} · ${esc(m.kindLabel || m.kind)}</option>`).join('') : '<option value="">（没有可用音色模型）</option>', ms.map((m) => m.id + ':' + m.name).join(','), t.modelId || '');
      const ts = state.library.tts || [];
      setOptions($('#selTts'), ts.length ? ts.map((v) => `<option value="${esc(v.id)}">${esc(v.name)}</option>`).join('') : '<option value="zh-CN-XiaoyiNeural">晓伊（活泼女声）</option>', ts.map((v) => v.id).join(','), t.ttsVoice || firstTts());
      const sb = $('#selBack'); if (sb && sb.value !== t.backEngine) sb.value = t.backEngine;
      setRangeValue($('#rngVib'), t.vibrato, () => { const l = $('#lblVib'); if (l) l.textContent = Number(t.vibrato).toFixed(2); });
      const ca = $('#chkBreathAuto'); if (ca) ca.checked = t.breath.auto !== false;
      setRangeValue($('#rngBreathAmt'), t.breath.strength, () => { const l = $('#lblBreathAmt'); if (l) l.textContent = `${Math.round(t.breath.strength * 100)}%`; });
      setRangeValue($('#rngBreathLen'), t.breath.length, () => { const l = $('#lblBreathLen'); if (l) l.textContent = `${Number(t.breath.length).toFixed(2)} s`; });
      const ss = $('#selStyle');
      if (ss) {
        const sig = STYLE_IDS.join(',');
        if (ss.dataset.sig !== sig) { ss.innerHTML = STYLES.map((x) => `<option value="${x.id}">${esc(x.label)}</option>`).join(''); ss.dataset.sig = sig; }
        const want = normStyle(t.style);
        if (ss.value !== want) ss.value = want;
        const sd = $('#styleDesc'); if (sd) sd.textContent = (STYLE_MAP[want] || STYLE_MAP.pop).desc;
      }
    }
    if (isAudio) {
      const info = $('#audioInfoText');
      if (info) {
        if (t.audio && t.audio.id) {
          const c = audioClipOf(t);
          const clipTxt = c ? ` · 起点 ${Number(c.start).toFixed(2)} 拍 · 片段 ${c.clipSec.toFixed(2)} s（裁剪 ${Number(c.ts).toFixed(2)}–${Number(c.te).toFixed(2)} s）` : '';
          info.textContent = `素材：${t.audio.name || '音频'} · ${Number(t.audio.duration || 0).toFixed(2)} s · ${Number(t.audio.channels) || 1} 声道${clipTxt} · ID ${t.audio.id}`;
        } else info.textContent = '尚未绑定音频素材：在左侧「音频工具」上传，或点下方按钮选择文件。拖动轨道上的音频片段可移动，拖左右边缘可裁剪。';
      }
    }
    const trv = $('#valTr'); if (trv) trv.textContent = t ? `${t.transpose > 0 ? '+' : ''}${t.transpose || 0}` : '0';
    const ocv = $('#valOct'); if (ocv) ocv.textContent = t ? `${t.octave > 0 ? '+' : ''}${t.octave || 0}` : '0';
    setRangeValue($('#rngTrExpr'), t ? t.expression : 1, () => { const l = $('#lblTrExpr'); if (l) l.textContent = t ? `${Math.round(t.expression * 100)}%` : '—'; });
    const sch = $('#selTrCh');
    if (sch) {
      if (sch.dataset.sig !== 'ch') { sch.innerHTML = channelOptions(0, true); sch.dataset.sig = 'ch'; }
      const want = t ? String(t.channel || 0) : '0';
      if (sch.value !== want) sch.value = want;
    }
    const rv = $('#rngTrVol'), lv = $('#lblTrVol');
    if (rv && document.activeElement !== rv) rv.value = t ? String(t.volume) : '-48';
    if (lv) lv.textContent = t ? `${Number(t.volume).toFixed(1)} dB` : '—';
    const rp = $('#rngTrPan'), lp = $('#lblTrPan');
    if (rp && document.activeElement !== rp) rp.value = t ? String(t.pan) : '0';
    if (lp) lp.textContent = t ? panLabel(t.pan) : '—';
    setRangeValue($('#rngPosX'), t ? t.pos.x : 0, () => { const l = $('#lblPosX'); if (l) l.textContent = t ? panLabel(t.pos.x) : '—'; });
    setRangeValue($('#rngPosY'), t ? t.pos.y : 0, () => { const l = $('#lblPosY'); if (l) l.textContent = t ? `${Math.round(t.pos.y * 100)}%` : '—'; });
    // ---- 合唱 / 卡农（仅人声轨）
    if (isVocal) {
      const c = t.chorus, cn = t.canon;
      const chk = $('#chkChorus'); if (chk) chk.checked = !!c.enabled;
      const cp = $('#chorusParams'); if (cp) cp.classList.toggle('hidden', !c.enabled);
      const cv = $('#chorusVoices'); if (cv) {
        cv.classList.toggle('hidden', !(c.enabled && state.ui.chorusLinked));
        c.voices = c.voices || [];
        // 保留当前聚焦的输入框（避免拖动其他滑块时打断编辑）
        cv.innerHTML = c.enabled ? chorusVoicesHtml(t) : '';
      }
      const bl = $('#btnChorusLink'); if (bl) { bl.classList.toggle('active', !!state.ui.chorusLinked); bl.textContent = state.ui.chorusLinked ? '收起声部 ▴' : '联动调节 ▾'; }
      const ci = $('#lblChorusInfo'); if (ci) ci.textContent = c.enabled ? `${Math.max(1, (c.voices || []).length + 1)} 声部（含主唱）` : '';
      const scc = $('#selChorusCount');
      if (scc) {
        const sig = 'cc';
        if (scc.dataset.sig !== sig) {
          let o = ''; for (let i = 2; i <= MAX_CHORUS_VOICES; i++) o += `<option value="${i}">${i} 声部</option>`;
          o += '<option value="1">1（关闭团唱）</option>'; scc.innerHTML = o; scc.dataset.sig = sig;
        }
        const want = String(Math.max(1, c.count || 1)); if (scc.value !== want) scc.value = want;
      }
      const cs = $('#lblChorusSeed'); if (cs) cs.textContent = `种子 ${c.seed}`;
      setRangeValue($('#rngChorusDetune'), c.detune, () => { const l = $('#lblChorusDetune'); if (l) l.textContent = `±${Math.round(c.detune)} 音分`; });
      setRangeValue($('#rngChorusDelay'), c.delay, () => { const l = $('#lblChorusDelay'); if (l) l.textContent = `${Math.round(c.delay)} ms`; });
      setRangeValue($('#rngChorusJitter'), c.jitter, () => { const l = $('#lblChorusJitter'); if (l) l.textContent = `±${Math.round(c.jitter)} ms`; });
      setRangeValue($('#rngChorusGainVar'), c.gainVar, () => { const l = $('#lblChorusGainVar'); if (l) l.textContent = `${Number(c.gainVar).toFixed(1)} dB`; });
      setRangeValue($('#rngChorusSpread'), c.spread, () => { const l = $('#lblChorusSpread'); if (l) l.textContent = `${Math.round(c.spread * 100)}%`; });
      const ck = $('#chkCanon'); if (ck) ck.checked = !!cn.enabled;
      const cnp = $('#canonParams'); if (cnp) cnp.classList.toggle('hidden', !cn.enabled);
      setRangeValue($('#rngCanonParts'), cn.parts, () => { const l = $('#lblCanonParts'); if (l) l.textContent = `${Math.round(cn.parts)} 声部`; });
      setRangeValue($('#rngCanonDelay'), cn.delay, () => { const l = $('#lblCanonDelay'); if (l) l.textContent = `${Number(cn.delay).toFixed(2)} 拍`; });
      setRangeValue($('#rngCanonInterval'), cn.interval, () => { const l = $('#lblCanonInterval'); if (l) l.textContent = `${cn.interval > 0 ? '+' : ''}${Math.round(cn.interval)} 半音`; });
      setRangeValue($('#rngCanonAtten'), cn.atten, () => { const l = $('#lblCanonAtten'); if (l) l.textContent = `-${Number(cn.atten).toFixed(1)} dB/声部`; });
      setRangeValue($('#rngCanonSpread'), cn.spread, () => { const l = $('#lblCanonSpread'); if (l) l.textContent = `${Math.round(cn.spread * 100)}%`; });
    }
    const sl = $('#segList'); if (sl) sl.innerHTML = t ? segmentsHtml(t) : '';
    const bm = $('#btnMute'), bs = $('#btnSolo');
    if (bm) bm.classList.toggle('active', !!(t && t.muted));
    if (bs) bs.classList.toggle('active', !!(t && t.solo));
    for (const id of ['btnTrDown', 'btnTrUp', 'btnOctDown', 'btnOctUp', 'rngTrVol', 'rngTrPan', 'rngTrExpr', 'selTrCh', 'rngPosX', 'rngPosY', 'btnAddSeg', 'btnMute', 'btnSolo', 'btnDupTrack', 'btnDelTrack', 'btnAddFx', 'selAddFx']) {
      const el = document.getElementById(id); if (el) el.disabled = !t;
    }
    renderFxSelect($('#selAddFx'), '添加效果…');
    renderFxChain($('#fxChain'), t ? (t.effects || []) : [], 'track');

    // ---------- 音符面板
    const single = $('#noteSingle'), multi = $('#noteMulti');
    const sel = isVocal ? selectedNotes() : [];
    const selCnt = $('#selCount');
    if (selCnt) selCnt.textContent = isVocal ? (sel.length ? `已选 ${sel.length} 个` : '未选中') : '当前不是人声轨';
    for (const id of ['btnFillLyrics', 'btnFillLala']) { const el = document.getElementById(id); if (el) el.disabled = !isVocal; }
    if (isVocal && sel.length === 1) {
      if (single) single.classList.remove('hidden');
      if (multi) multi.classList.add('hidden');
      const n = sel[0];
      const setVal = (id, v) => { const el = document.getElementById(id); if (el && document.activeElement !== el) el.value = v; };
      setVal('inpNoteLyric', n.lyric || '');
      setVal('inpNotePitch', n.pitch);
      setVal('inpNoteStart', round3(n.start));
      setVal('inpNoteDur', round3(n.dur));
      setVal('inpNoteVel', n.vel);
      const nm = $('#lblNoteName'); if (nm) nm.textContent = `${MIDI.noteName(n.pitch)} · MIDI ${n.pitch}`;
      const np = $('#lblNotePinyin'); if (np) np.textContent = '合成时自动注音';
      // ---- v0.5 演唱技巧控件
      const tc = noteTech(n);
      setVal('selSustain', tc.sustain || '');
      setVal('selGraceKind', tc.grace ? tc.grace.kind : '');
      setVal('selGraceDir', tc.grace ? tc.grace.dir : 'up');
      setVal('inpGraceSemis', tc.grace ? tc.grace.semis : 2);
      setVal('inpGraceMs', tc.grace ? tc.grace.ms : 70);
      setVal('selRunDir', tc.run ? tc.run.dir : '');
      setVal('inpRunSteps', tc.run ? tc.run.steps : 4);
      setVal('inpRunSemis', tc.run ? tc.run.semis : 2);
      setVal('inpRunFrac', tc.run ? tc.run.frac : 0.45);
      setVal('selSlideKind', tc.slide ? tc.slide.kind : '');
      setVal('inpSlideSemis', tc.slide ? tc.slide.semis : 2);
      setVal('inpSlideMs', tc.slide ? tc.slide.ms : 120);
      setVal('selYi', tc.yi ? tc.yi.vowel : '');
      setVal('inpYiMs', tc.yi ? tc.yi.ms : 320);
      const techOff = (ids, off) => { for (const id of ids) { const el = document.getElementById(id); if (el) el.disabled = !!off; } };
      techOff(['selGraceDir', 'inpGraceSemis', 'inpGraceMs'], !tc.grace);
      techOff(['inpRunSteps', 'inpRunSemis', 'inpRunFrac'], !tc.run);
      techOff(['inpSlideSemis', 'inpSlideMs'], !tc.slide);
      techOff(['inpYiMs'], !tc.yi);
      const tsum = $('#techSummary'); if (tsum) { const ls = noteTechLabels(n); tsum.textContent = ls.length ? ls.join(' · ') : '无'; }
    } else if (isVocal && sel.length > 1) {
      if (single) single.classList.add('hidden');
      if (multi) multi.classList.remove('hidden');
    } else {
      if (single) single.classList.add('hidden');
      if (multi) multi.classList.add('hidden');
    }

    // ---------- 混音面板
    const mv = $('#rngMasterVol'), ml = $('#lblMasterVol');
    if (mv && document.activeElement !== mv) mv.value = String(state.master.volume);
    if (ml) ml.textContent = `${Number(state.master.volume).toFixed(1)} dB`;
    renderFxSelect($('#selAddMasterFx'), '添加母带效果…');
    renderFxChain($('#masterFxChain'), state.master.effects || [], 'master');
    const fn = $('#ffmpegNote');
    if (fn) {
      const f = state.library.health && state.library.health.ffmpeg;
      fn.textContent = f ? (f.ok ? `FFmpeg ${f.version || ''}` : 'FFmpeg 不可用') : '';
    }
    renderFmtChecks();
    const sCh = $('#selChannels'); if (sCh) { const want = String(clamp(Math.round(Number(state.channels) || 2), 1, MAX_CHANNELS)); if (sCh.value !== want) sCh.value = want; }
    updateRenderUI();
    if (timeline) timeline.redraw();
  }
  function setChannels(v) {
    state.channels = clamp(Math.round(Number(v) || 2), 1, MAX_CHANNELS);
    const sCh = $('#selChannels'); if (sCh) sCh.value = String(state.channels);
    if (state.channels > 2) toast(`项目输出声道：${state.channels}（WAV/FLAC 多声道原样导出，其余格式自动立体声折叠）`);
    markDirty();
    refreshInspector();
  }

  // ------------------------------------------------------------------ 渲染任务
  function projectHasContent(project) {
    return (project.tracks || []).some((t) => (t.kind === 'vocal' ? t.notes && t.notes.length : t.audio && t.audio.id));
  }
  function buildProject() {
    return {
      title: state.title, bpm: state.bpm, transpose: state.transpose,
      channels: clamp(Math.round(Number(state.channels) || 2), 1, MAX_CHANNELS),
      master: { volume: state.master.volume, effects: normalizeFx(state.master.effects) },
      formats: state.formats.slice(),
      tracks: state.tracks.map((t) => {
        const base = {
          id: t.id, kind: t.kind, name: t.name, volume: t.volume, pan: t.pan, muted: !!t.muted, solo: !!t.solo,
          transpose: t.transpose, expression: t.expression == null ? 1 : t.expression, octave: t.octave || 0,
          channel: t.channel || 0, pos: normPos(t.pos), segments: normSegments(t.segments), effects: normalizeFx(t.effects),
        };
        if (t.kind === 'vocal') {
          return {
            ...base,
            notes: t.notes.map((n) => ({ start: n.start, dur: n.dur, pitch: n.pitch, vel: n.vel, lyric: n.lyric || '', ...noteTech(n) })),
            style: normStyle(t.style),
            modelId: t.modelId || defaultModelId(), backEngine: t.backEngine, ttsVoice: t.ttsVoice,
            vibrato: t.vibrato, noiceScale: t.noiceScale, breath: { ...t.breath }, breaths: (t.breaths || []).slice(),
            chorus: normChorus(t.chorus), canon: normCanon(t.canon),
          };
        }
        return { ...base, audio: t.audio ? {
          id: t.audio.id, name: t.audio.name || '', channels: t.audio.channels || 2,
          duration: Number(t.audio.duration) || 0, start: Number(t.audio.start) || 0,
          trimStart: Number(t.audio.trimStart) || 0,
          trimEnd: t.audio.trimEnd == null ? (Number(t.audio.duration) || 0) : Number(t.audio.trimEnd),
        } : { id: '' } };
      }),
    };
  }
  function updateRenderUI() {
    const r = state.render; const running = r.status === 'running';
    const tp = $('#topProgress');
    if (tp) {
      tp.classList.toggle('on', running);
      const i = tp.querySelector('i'); if (i) i.style.width = `${Math.round(clamp(Number(r.progress) || 0, 0, 1) * 100)}%`;
    }
    const lbl = $('#lblSynth'); if (lbl) lbl.textContent = running ? '合成中…' : '合成';
    const bsy = $('#btnSynth'); if (bsy) bsy.disabled = running;
    const bstop = $('#btnStopSynth'); if (bstop) bstop.disabled = !running;
    const st = $('#synthStatus');
    if (st) {
      let txt;
      if (running) txt = `${r.stage || '合成中'} · ${Math.round((r.progress || 0) * 100)}%`;
      else if (r.status === 'done' && r.result) {
        const L = r.result.loudness || {};
        const ch = r.result.channels || 2;
        txt = `完成 · 时长 ${Number(r.result.duration || 0).toFixed(1)} s · ${ch} 声道${r.result.multichannel ? '（多声道 WAV/FLAC）' : ''} · 峰值 ${L.peak_db != null ? L.peak_db : '—'} dB · RMS ${L.rms_db != null ? L.rms_db : '—'} dB`;
        if (r.dirty) txt += ' · 工程已修改，重新合成后生效';
      } else if (r.status === 'error') txt = `合成失败：${r.error || '未知错误'}`;
      else if (r.status === 'done' && r.dirty) txt = '工程已修改，重新合成后生效';
      else txt = '选择导出格式后点击「合成混音并试听」；渲染完成后自动播放成品。';
      st.textContent = txt;
      st.style.color = r.status === 'error' ? 'var(--danger)' : '';
    }
    const dl = $('#synthDownloads');
    if (dl) {
      if (r.status === 'done' && r.result) {
        const res = r.result; let h = '';
        for (const d of res.downloads || []) h += `<a class="dl-item" href="${esc(d.url)}" download><span>${esc(d.label)} · 混音${d.channels > 2 ? ` · ${d.channels} 声道` : ''}</span><small>${fmtBytes(d.size)}</small></a>`;
        for (const t of res.tracks || []) h += `<a class="dl-item" href="${esc(t.stem)}" download><span>分轨 · ${esc(t.name)}${t.info && t.info.layers ? `（${t.info.layers.chorus || 1} 声部${t.info.layers.canon ? ' · 卡农 ' + t.info.layers.parts + ' 部' : ''}）` : ''}</span><small>WAV</small></a>`;
        dl.innerHTML = h || '<div class="hint">没有可下载的文件</div>';
      } else if (dl.innerHTML) dl.innerHTML = '';
    }
  }
  async function renderProject() {
    if (!state.hasProject) { toast(ts('请先新建或打开工程'), 'err'); return; }
    const r = state.render;
    if (r.status === 'running') { toast('正在合成中，请稍候…'); return; }
    const project = buildProject();
    if (!projectHasContent(project)) { toast('没有可合成的内容：请先在至少一条轨道上写音符或添加音频素材', 'err'); return; }
    if (state.transport.playing || state.transport.recording) stopTransport();
    AudioEngine.unlock();
    const token = ++renderToken;
    Object.assign(r, { status: 'running', jobId: null, progress: 0, stage: '提交任务', error: null, dirty: false, result: null, url: null });
    updateRenderUI();
    setStatus('正在提交合成任务…');
    try {
      const res = await apiPost('/api/render', { project });
      if (token !== renderToken) return;
      r.jobId = res.job_id;
      while (token === renderToken) {
        await sleep(420);
        if (token !== renderToken) return;
        let j;
        try { j = await apiGet(`/api/jobs/${res.job_id}`); } catch (e) { continue; }
        if (token !== renderToken) return;
        if (j.status === 'running' || j.status === 'queued') {
          r.progress = j.progress || 0; r.stage = j.stage || '';
          updateRenderUI(); setStatus(`合成中：${r.stage} · ${Math.round(r.progress * 100)}%`);
          continue;
        }
        if (j.status === 'done') {
          r.status = 'done'; r.progress = 1; r.stage = '完成'; r.result = j.result; r.url = j.result.stereo || j.result.wav; r.duration = j.result.duration; r.dirty = false;
          updateRenderUI();
          setStatus(`合成完成：${(j.result.downloads || []).map((d) => d.fmt).join('/')} · 时长 ${Number(j.result.duration || 0).toFixed(1)} s`);
          toast('合成完成，开始试听', 'ok');
          setTimeout(() => { if (token === renderToken && r.status === 'done') playFromStart(); }, 40);
          return;
        }
        r.status = 'error'; r.error = j.error || j.stage || '未知错误';
        updateRenderUI(); toast('合成失败：' + r.error, 'err'); setStatus('合成失败：' + r.error);
        return;
      }
    } catch (e) {
      if (token !== renderToken) return;
      r.status = 'error'; r.error = e.message || String(e); updateRenderUI();
      toast('合成失败：' + r.error, 'err'); setStatus('合成失败：' + r.error);
    }
  }
  function stopSynth() {
    if (state.render.status === 'running') {
      renderToken++;
      state.render.status = 'idle'; state.render.stage = ''; state.render.progress = 0;
      updateRenderUI(); toast('已取消等待（后台任务可能仍会执行完毕，但不会再自动播放）');
    }
  }

  // ------------------------------------------------------------------ 走带 / 播放
  function trackEndBeat(t) {
    if (t.kind === 'vocal') {
      let mx = 0; for (const n of t.notes) mx = Math.max(mx, n.start + n.dur);
      if (t.canon && t.canon.enabled && t.canon.parts > 1) mx += (t.canon.parts - 1) * t.canon.delay;
      return mx;
    }
    if (t.kind === 'audio') {
      const c = audioClipOf(t);
      return c ? c.start + c.clipBeats : 0;
    }
    return t.audio ? (Number(t.audio.duration) || 0) * state.bpm / 60 : 0;
  }
  function playbackEndBeat() {
    let mx = 0;
    for (const t of state.tracks) mx = Math.max(mx, trackEndBeat(t));
    return mx;
  }
  function audibleTracks() {
    const solo = state.tracks.filter((t) => t.solo);
    return solo.length ? solo : state.tracks.filter((t) => !t.muted);
  }
  function followPlayhead(beat) {
    if (!editor) return;
    const x = editor.beatToX(beat);
    if (x > editor.w - 28) {
      state.scrollX = Math.max(0, editor.KEY_W + beat * state.pxPerBeat - 80);
      editor.clampScroll(); syncRangeOnly();
      if (timeline) timeline.syncScroll();
    }
  }
  function onPlayTick(beat) {
    state.playhead = Math.max(0, beat);
    followPlayhead(state.playhead);
    renderRecProgress(state.playhead);
    updateInfo();
    if (editor) editor.redraw();
    if (timeline) timeline.updatePlayhead();
  }
  function onPlayEnd() {
    const wasRec = state.transport.recording;
    const wantLoop = !!(state.transport.loop && !wasRec && state.transport.playing);
    if (wasRec) closeAllRecNotes(state.playhead);
    { const rp = $('#recProgress'); if (rp) rp.classList.add('hidden'); }
    stopLiveNotes(); metroStop();
    try { AudioEngine.stopAll(); } catch (e) { /* noop */ }
    state.transport.recording = false; state.transport.playing = false; state.transport.paused = false; state.transport.mode = null; state.transport.recActive = new Map();
    state.playhead = Math.max(0, state.transport.startBeat || 0);
    updateTransportUI(); updatePauseUI(); updateInfo();
    if (editor) editor.redraw();
    if (timeline) timeline.redraw();
    if (wasRec) { markDirty(); setStatus(prefs.recMode === 'bars' ? `按小节录制完成（${recordBars()} 小节），已自动停止` : '录音已停止'); return; }
    if (wantLoop) {
      // v0.6：循环播放——到末尾后回到开头继续
      setTimeout(() => {
        if (!state.transport.playing && !state.transport.recording && state.transport.loop) {
          state.playhead = 0;
          startPlayback();
          setStatus('循环播放：从头继续');
        }
      }, 60);
    }
  }
  // 人声轨 → 试听声部层（复音）：「主唱 + 合唱团 + 卡农声部」，带移调/八度/音分/延迟/增益/声像
  function vocalPreviewLayers(t) {
    const layers = [];
    const baseVol = clamp(Math.pow(10, (t.volume || 0) / 20) * (t.expression == null ? 1 : t.expression), 0, 1.5);
    const baseTr = state.transpose + (t.transpose || 0) + (t.octave || 0) * 12;
    const c = t.chorus;
    const chOn = !!(c && c.enabled && c.voices && c.voices.length);
    const parts = [null, ...canonParts(t.canon)];
    const total = parts.length;
    for (const spec of parts) {
      const delayBeats = spec ? spec.delay : 0;
      const tr = baseTr + (spec ? spec.semis : 0);
      const pGain = spec ? Math.pow(10, spec.gain / 20) : 1;
      const pPan = clamp(spec ? spec.pan : (t.pan || 0), -1, 1);
      const v0 = clamp(baseVol * pGain * (total > 1 ? 0.8 : 1), 0, 1.5);
      layers.push({ notes: t.notes, transpose: tr, vol: v0 * (chOn ? 0.75 : 1), pan: pPan, delayBeats });
      if (chOn) {
        for (const v of c.voices) {
          const vGain = Math.pow(10, (v.gain || 0) / 20);
          layers.push({
            notes: t.notes, transpose: tr + (v.octave || 0) * 12 + (v.detune || 0) / 100,
            vol: clamp(baseVol * pGain * vGain * 0.55, 0, 1), pan: clamp(v.pan || 0, -1, 1),
            delayBeats: delayBeats + (v.delay || 0) / 1000 * state.bpm / 60,
          });
        }
      }
    }
    return layers;
  }
  function startPreview(from, endBeat, opt) {
    const audible = audibleTracks();
    const vocals = audible.filter((t) => t.kind === 'vocal' && t.notes.length);
    const audios = audible.filter((t) => t.kind === 'audio' && t.audio && t.audio.id);
    const layers = [];
    for (const t of vocals) { for (const ly of vocalPreviewLayers(t)) { if (layers.length < 48) layers.push(ly); } }
    let primaryDone = false;
    // opt.clock：录音时用空 layers 也启动走带时钟，空轨也能正常推进播放头（修复「原地录制」）
    if (layers.length || (opt && opt.clock)) {
      AudioEngine.playMix(layers, state.bpm, from, onPlayTick, onPlayEnd, { volume: 1, endBeat: Math.max(endBeat, from + 0.5) });
      primaryDone = true;
    }
    for (const a of audios) {
      const vol = clamp(Math.pow(10, (a.volume || 0) / 20) * (a.expression == null ? 1 : a.expression) * 0.9, 0, 1.2);
      const url = `/api/audio/${a.audio.id}/wav`;
      if (a.audio.duration && from * 60 / state.bpm >= a.audio.duration - 0.03) continue;
      if (!primaryDone) {
        AudioEngine.playAudio(url, state.bpm, from, onPlayTick, onPlayEnd, { volume: Math.min(1, vol) });
        primaryDone = true;
      } else {
        AudioEngine.playBacking(url, from * 60 / state.bpm, Math.min(1, vol));
      }
    }
    return primaryDone;
  }
  function startPlayback() {
    if (!state.hasProject) return;
    AudioEngine.unlock();
    const endB = playbackEndBeat();
    if (endB <= 0 && !(state.render.status === 'done' && state.render.url && !state.render.dirty)) { toast('还没有可播放的内容：先写音符或添加音频素材', 'err'); return; }
    let from = state.playhead;
    if (endB > 0 && from >= endB - 0.02) from = 0;
    const useWav = state.render.status === 'done' && !!state.render.url && !state.render.dirty;
    state.transport.playing = true; state.transport.paused = false; state.transport.startBeat = from;
    if (useWav) {
      state.transport.mode = 'audio';
      AudioEngine.playAudio(state.render.url, state.bpm, from, onPlayTick, onPlayEnd, { volume: 1 });
      setStatus('播放成品混音（' + (state.render.result && state.render.result.downloads ? '已渲染' : 'WAV') + '）');
    } else {
      state.transport.mode = 'preview';
      const started = startPreview(from, Math.max(endB, from + 0.5));
      if (!started) { state.transport.playing = false; state.transport.mode = null; updateTransportUI(); toast('没有可播放的未静音轨道', 'err'); return; }
      setStatus(state.render.status === 'done' ? '工程已修改：当前播放谱面试听（Web Audio 合成音），重新合成后播放成品' : '播放谱面试听（Web Audio 合成音）');
    }
    if (prefs.metro) metroStart({ from });
    updateTransportUI();
  }
  function stopTransport() {
    if (countIn.active) cancelCountIn();
    metroStop();
    const wasRec = state.transport.recording;
    if (wasRec) closeAllRecNotes(state.playhead);
    state.transport.recording = false; state.transport.playing = false; state.transport.paused = false; state.transport.mode = null; state.transport.recActive = new Map();
    { const rp = $('#recProgress'); if (rp) rp.classList.add('hidden'); }
    stopLiveNotes();
    try { AudioEngine.stopAll(); } catch (e) { /* noop */ }
    updateTransportUI(); updatePauseUI(); updateInfo();
    if (editor) editor.redraw();
    if (timeline) timeline.updatePlayhead();
    if (wasRec) { markDirty(); setStatus('录音已停止'); }
  }
  function togglePlay() { if (state.transport.playing) stopTransport(); else startPlayback(); }
  function playFromStart() {
    if (state.transport.playing || state.transport.recording) stopTransport();
    state.playhead = 0; updateInfo();
    startPlayback();
  }
  function goToStart() {
    if (state.transport.playing || state.transport.recording) stopTransport();
    app.setPlayhead(0);
    setStatus('播放头回到开头');
  }
  function goToEnd() {
    if (state.transport.playing || state.transport.recording) stopTransport();
    const endB = playbackEndBeat();
    app.setPlayhead(Math.max(0, endB));
    setStatus(`播放头已跳到末尾（第 ${endB.toFixed(2)} 拍）`);
  }
  // v0.6：暂停 / 继续（Audacity 运输工具栏）
  function togglePause() {
    const tr = state.transport;
    if (!tr.playing) { setStatus('当前没有在播放，无法暂停'); toast('当前没有在播放：按空格或播放键开始'); return; }
    if (tr.paused) {
      try { AudioEngine.resumeAll(); } catch (e) { /* noop */ }
      tr.paused = false;
      if (prefs.metro) metroStart({ from: state.playhead });
      updatePauseUI(); updateTransportUI();
      setStatus('继续播放'); return;
    }
    try { AudioEngine.pauseAll(); } catch (e) { /* noop */ }
    metroStop();
    tr.paused = true; updatePauseUI(); updateTransportUI();
    setStatus('已暂停（再点暂停按钮或按 P 继续）');
  }
  // v0.6：循环播放开关
  function toggleLoop(force) {
    state.transport.loop = force == null ? !state.transport.loop : !!force;
    prefs.loop = state.transport.loop; savePrefsSoon();
    const b = $('#btnLoop'); if (b) b.classList.toggle('on', !!state.transport.loop);
    setStatus(state.transport.loop ? '循环播放：已开启（播放到末尾自动回到开头继续）' : '循环播放：已关闭');
  }
  // ------------------------------------------------------------------ v0.13.4 节拍器 / 录制倒数
  // 声音由 AudioContext 精确定时；JS 定时器只负责提前排程与 UI 提示。
  const metro = { timer: 0, uiTimer: 0, nextBeat: 0, nextTime: 0, total: 0, done: null, silent: false, firstBeat: 0 };
  const countIn = { active: false, kind: '', left: 0, total: 0, endAt: 0, uiTimer: 0, done: null };
  function metroBeats() { return clamp(Math.round(Number(prefs.metroBeats) || 4), 2, 12); }
  function beatSeconds() { return 60 / clamp(Number(state.bpm) || 84, 40, 220); }
  function metroStop() {
    if (metro.timer) { clearInterval(metro.timer); metro.timer = 0; }
    if (metro.uiTimer) { clearInterval(metro.uiTimer); metro.uiTimer = 0; }
    metro.total = 0; metro.done = null; metro.silent = false;
    const b = $('#btnMetronome'); if (b) b.classList.remove('pulse');
  }
  function metroPulse() {
    const b = $('#btnMetronome'); if (!b) return;
    b.classList.add('pulse');
    setTimeout(() => b.classList.remove('pulse'), 110);
  }
  function metroStart(opt) {
    metroStop();
    AudioEngine.unlock();
    const c = AudioEngine.ensureCtx();
    const from = opt && Number.isFinite(Number(opt.from)) ? Number(opt.from) : state.playhead;
    const total = opt && opt.total ? Math.max(1, Math.round(opt.total)) : 0;
    metro.total = total;
    metro.done = (opt && opt.done) || null;
    metro.silent = !!(opt && opt.silent);
    metro.firstBeat = Math.ceil(from);
    metro.nextBeat = metro.firstBeat;
    metro.nextTime = c.currentTime + 0.06 + Math.max(0, metro.firstBeat - from) * beatSeconds();
    const spb = beatSeconds();
    const tick = () => {
      const ctx = AudioEngine.ensureCtx();
      while (metro.nextTime < ctx.currentTime + 0.16) {
        const when = metro.nextTime;
        if (!metro.silent) {
          const accent = ((metro.nextBeat % metroBeats()) + metroBeats()) % metroBeats() === 0;
          AudioEngine.metroClick(when, accent, prefs.metroSound, (clamp(Number(prefs.metroVol), 0, 100) / 100) * 0.55);
        }
        setTimeout(metroPulse, Math.max(0, (when - ctx.currentTime) * 1000));
        metro.nextBeat++;
        metro.nextTime += beatSeconds();
        if (total && metro.nextBeat >= metro.firstBeat + total) {
          const fn = metro.done;
          const wait = Math.max(0, (metro.nextTime - ctx.currentTime) * 1000);
          metroStop();
          setTimeout(() => { if (fn) fn(); }, wait + 35);
          return;
        }
      }
    };
    metro.timer = setInterval(tick, 25);
    tick();
  }
  function renderCountIn() {
    const el = $('#recCount'); if (!el) return;
    if (!countIn.active) { el.classList.add('hidden'); el.textContent = ''; return; }
    const left = clamp(Math.ceil((countIn.endAt - AudioEngine.ctxTime()) / beatSeconds()), 1, countIn.total || 1);
    countIn.left = left;
    state.countIn.left = left;
    el.textContent = `${countIn.kind === 'audio' ? '音频' : 'MIDI'} · ${left}`;
    el.classList.remove('hidden');
  }
  function countInFinish() {
    if (countIn.uiTimer) { clearInterval(countIn.uiTimer); countIn.uiTimer = 0; }
    countIn.active = false; countIn.done = null; countIn.left = 0; countIn.kind = '';
    state.countIn.active = false; state.countIn.left = 0; state.countIn.kind = '';
    renderCountIn();
  }
  function cancelCountIn() {
    if (!countIn.active) return false;
    countInFinish(); metroStop();
    if (prefs.metro && state.transport.playing && !state.transport.paused) metroStart({ from: state.playhead });
    setStatus('已取消录制倒数'); toast('已取消录制倒数', 'ok');
    updateTransportUI(); syncAudioUI();
    return true;
  }
  function armRecording(kind, done) {
    if (!prefs.recCountIn || typeof done !== 'function') { done(); return; }
    AudioEngine.unlock();
    const bars = clamp(Math.round(Number(prefs.recCountBars) || 1), 1, 8);
    const total = bars * metroBeats();
    countIn.active = true; countIn.kind = kind; countIn.total = total; countIn.left = total; countIn.done = done;
    countIn.endAt = AudioEngine.ctxTime() + 0.06 + total * beatSeconds();
    state.countIn.active = true; state.countIn.kind = kind; state.countIn.total = total; state.countIn.left = total;
    renderCountIn();
    countIn.uiTimer = setInterval(() => {
      if (!countIn.active) { clearInterval(countIn.uiTimer); countIn.uiTimer = 0; return; }
      renderCountIn();
    }, 80);
    setStatus(`录制倒数：${bars} 小节 / ${total} 拍后开始${kind === 'audio' ? '音频' : 'MIDI'}录音（再点录音可取消）`);
    metroStart({ from: state.playhead, total, silent: !prefs.recCountClick, done: () => {
      const fn = countIn.done;
      countInFinish();
      if (fn) fn();
    } });
  }
  function toggleMetronome(force) {
    if (countIn.active) { toast('录制倒数进行中，暂不能切换节拍器'); return prefs.metro; }
    prefs.metro = force == null ? !prefs.metro : !!force;
    syncMetronomeUI();
    if (state.transport.playing && !state.transport.paused) metroStart({ from: state.playhead });
    else metroStop();
    savePrefs();
    setStatus(prefs.metro ? `节拍器：已开启（${state.bpm} BPM · 每 ${metroBeats()} 拍一小节，第一拍重音）` : '节拍器：已关闭');
    return prefs.metro;
  }
  function syncMetronomeUI() {
    const b = $('#btnMetronome');
    if (b) {
      b.classList.toggle('on', !!prefs.metro);
      b.title = `${prefs.metro ? '关闭' : '开启'}节拍器（${state.bpm} BPM · 每 ${metroBeats()} 拍一小节）`;
      if (b.dataset && b.dataset.i18nTitle) b.dataset.i18nTitle = b.title;
    }
    const s = $('#setMetro'); if (s) s.checked = !!prefs.metro;
  }
  function metroDebugState() {
    return { on: !!prefs.metro, beats: metroBeats(), sound: prefs.metroSound, vol: prefs.metroVol,
      timer: !!metro.timer, nextBeat: metro.nextBeat, countIn: Object.assign({}, state.countIn),
      countClick: !!prefs.recCountClick };
  }
  // v0.13.5：录制模式 —— bars 按小节自动停止 / free 直接录制（手动停止）
  // 录制时长只由「模式 × 设置」决定，不再受工程已有内容长度影响（修复空轨原地录制 / 录一小节就停）。
  function recordBars() { return clamp(Math.round(Number(prefs.recBars) || 2), 1, 8); }
  function recordEndBeat(from) {
    return prefs.recMode === 'bars' ? from + recordBars() * metroBeats() : from + 1e7;
  }
  function renderRecProgress(beat) {
    const el = $('#recProgress'); if (!el) return;
    const tr = state.transport;
    if (!tr.recording || tr.paused) { el.classList.add('hidden'); return; }
    const from = tr.startBeat || 0;
    if (prefs.recMode === 'bars') {
      const total = recordBars() * metroBeats();
      const done = Math.max(0, Math.min(total, (Number.isFinite(beat) ? beat : state.playhead) - from));
      const bar = Math.min(recordBars(), Math.floor(done / metroBeats()) + 1);
      el.textContent = `录音 ${bar}/${recordBars()} 小节 · ${done.toFixed(1)}/${total.toFixed(1)} 拍`;
    } else {
      const secs = Math.max(0, (Number.isFinite(beat) ? beat : state.playhead) - from) * beatSeconds();
      el.textContent = `录音中 · 手动停止 · ${secs.toFixed(1)} s`;
    }
    el.classList.remove('hidden');
  }
  // v0.6：麦克风监听 / 音频录制（Audacity 风格录音电平与 Record）
  const micState = { stream: null, ctx: null, src: null, an: null, gainNode: null, dest: null, monitorOn: false, recOn: false, recorder: null, chunks: [], autoStopTimer: 0 };
  async function ensureMicStream() {
    if (micState.stream && micState.stream.active) return micState.stream;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('当前环境不支持麦克风录音（需要 localhost / https 与麦克风权限）');
    const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
    if (prefs.inputDevice) audio.deviceId = { exact: prefs.inputDevice };
    micState.stream = await navigator.mediaDevices.getUserMedia({ audio });
    return micState.stream;
  }
  async function ensureMicMonitor() {
    const stream = await ensureMicStream();
    if (!micState.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      micState.ctx = new AC();
      micState.src = micState.ctx.createMediaStreamSource(stream);
      micState.an = micState.ctx.createAnalyser(); micState.an.fftSize = 512;
      micState.gainNode = micState.ctx.createGain();
      micState.gainNode.gain.value = clamp((prefs.recGain == null ? 80 : prefs.recGain) / 80, 0, 2);
      micState.dest = micState.ctx.createMediaStreamDestination();
      micState.src.connect(micState.an);
      micState.src.connect(micState.gainNode);
      micState.gainNode.connect(micState.dest);
    }
    if (micState.ctx.state === 'suspended') { try { await micState.ctx.resume(); } catch (e) { /* noop */ } }
    micState.monitorOn = true;
    const b = $('#btnAudMic'); if (b) b.classList.add('on');
    return stream;
  }
  function stopMicMonitor() {
    micState.monitorOn = false;
    const b = $('#btnAudMic'); if (b) b.classList.remove('on');
    if (micState.stream && !micState.recOn) {
      try { micState.stream.getTracks().forEach((t) => t.stop()); } catch (e) { /* noop */ }
      micState.stream = null;
      try { if (micState.ctx) micState.ctx.close(); } catch (e) { /* noop */ }
      micState.ctx = null; micState.src = null; micState.an = null; micState.gainNode = null; micState.dest = null;
    }
  }
  function toggleMicMonitor() {
    if (micState.monitorOn) { stopMicMonitor(); setStatus('麦克风电平监听：已关闭'); return; }
    ensureMicMonitor().then(() => setStatus('麦克风电平监听：已开启（Audacity 工具条左侧电平表显示输入）'))
      .catch((e) => { toast('麦克风不可用：' + ((e && e.message) || e), 'err'); setStatus('麦克风监听启动失败'); });
  }
  async function toggleAudioRecord() {
    if (micState.recOn) { stopAudioRecord(); return; }
    if (countIn.active) { cancelCountIn(); return; }
    try {
      await ensureMicMonitor();
      if (!window.MediaRecorder) throw new Error('当前环境不支持 MediaRecorder 音频录制');
      armRecording('audio', () => { beginAudioRecording(); });
    } catch (e) {
      toast('无法开始音频录制：' + ((e && e.message) || e), 'err');
      setStatus('音频录制启动失败');
    }
  }
  async function beginAudioRecording() {
    try {
      micState.chunks = [];
      let opts;
      try { if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) opts = { mimeType: 'audio/webm;codecs=opus' }; } catch (e) { /* noop */ }
      const rec = opts ? new MediaRecorder(micState.dest.stream, opts) : new MediaRecorder(micState.dest.stream);
      micState.recorder = rec;
      rec.ondataavailable = (ev) => { if (ev.data && ev.data.size) micState.chunks.push(ev.data); };
      rec.onstop = async () => {
        const blob = new Blob(micState.chunks, { type: rec.mimeType || 'audio/webm' });
        micState.chunks = [];
        if (!blob.size) { toast('录音为空（没有捕获到声音）', 'err'); setStatus('录音为空'); return; }
        const t = blob.type || '';
        const ext = t.includes('ogg') ? 'ogg' : (t.includes('mp4') ? 'm4a' : (t.includes('wav') ? 'wav' : 'webm'));
        const now = new Date();
        const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
        const file = new File([blob], `录音_${stamp}.${ext}`, { type: blob.type || 'audio/webm' });
        setStatus('正在上传麦克风录音并转码…');
        try {
          let res = await uploadAudio(file, {});
          if (res) {
            // MediaRecorder/Opus 会在开头塞入编码器预滚静音；自动裁掉首尾静音，避免"从头录却前面一段空白"。
            try {
              setStatus('正在裁掉录音首尾静音…');
              const cleaned = await apiPost('/api/audio/process', {
                audioId: res.id, name: `${res.name}_去静音`,
                ops: [{ op: 'silence_trim', threshold_db: -45, pad: 0.06 }],
              });
              if (cleaned && cleaned.id) res = cleaned;
            } catch (e) { toast('自动去静音失败，已保留原始录音', 'err'); }
            pushToRecent(res); setCurrentAudio(res, true);
            const tr = addAudioTrack(res, `录音 ${stamp}`);
            toast(`录音已完成并添加为新音频轨：${tr ? tr.name : res.name}（${Number(res.duration).toFixed(1)} s）`, 'ok');
            setStatus('录音已添加为新音频轨');
          }
        } catch (e) { toast('上传录音失败：' + ((e && e.message) || e), 'err'); setStatus('上传录音失败'); }
      };
      rec.start(250);
      micState.recOn = true;
      const b = $('#btnAudRec'); if (b) b.classList.add('on');
      if (prefs.recMode === 'bars') {
        const ms = recordBars() * metroBeats() * beatSeconds() * 1000;
        micState.autoStopTimer = setTimeout(() => { micState.autoStopTimer = 0; if (micState.recOn) { toast(`按小节录制已到 ${recordBars()} 小节，自动停止`, 'ok'); stopAudioRecord(); } }, ms);
        setStatus(`● 正在录制音频：按小节录制 ${recordBars()} 小节后自动停止`);
        toast(`开始录制音频：按小节录制 ${recordBars()} 小节后自动停止`, 'ok');
      } else {
        setStatus('● 正在录制音频（麦克风）… 再点红色圆点停止并生成新音频轨');
        toast('开始录制音频（麦克风）：手动停止', 'ok');
      }
      const mb = $('#btnAudMic'); if (mb) mb.classList.add('on');
    } catch (e) {
      toast('无法开始音频录制：' + ((e && e.message) || e), 'err');
      setStatus('音频录制启动失败');
    }
  }
  function stopAudioRecord() {
    if (micState.autoStopTimer) { clearTimeout(micState.autoStopTimer); micState.autoStopTimer = 0; }
    if (!micState.recOn) return;
    micState.recOn = false;
    const rp = $('#recProgress'); if (rp) rp.classList.add('hidden');
    const b = $('#btnAudRec'); if (b) b.classList.remove('on');
    try { if (micState.recorder && micState.recorder.state !== 'inactive') micState.recorder.stop(); } catch (e) { /* noop */ }
    micState.recorder = null;
    setStatus('正在结束录音…');
  }
  function playTestTone() {
    try { AudioEngine.unlock(); AudioEngine.audition(69, 0, 0.5, 110); setStatus('测试音：440 Hz（0.5 s）'); }
    catch (e) { toast('无法播放测试音', 'err'); }
  }
  function setMeterBar(id, rms) {
    const el = document.getElementById(id); if (!el) return;
    const db = rms > 1e-5 ? 20 * Math.log10(rms) : -60;
    const pct = clamp((db + 60) / 60, 0, 1) * 100;
    el.style.width = `${Math.round(pct)}%`;
    el.classList.toggle('hot', db > -3);
  }
  function setMeterDb(id, rms) {
    const el = document.getElementById(id); if (!el) return;
    const db = rms > 1e-5 ? 20 * Math.log10(rms) : -Infinity;
    el.textContent = Number.isFinite(db) ? String(Math.max(-60, Math.round(db))) : '-48';
  }
  function updateMeters() {
    let pl = 0, pr = 0;
    if (state.transport.playing && !state.transport.paused) {
      try { const lv = AudioEngine.getLevels(); pl = lv[0] || 0; pr = lv[1] || 0; } catch (e) { /* noop */ }
    }
    setMeterBar('audSpkL', pl); setMeterBar('audSpkR', pr); setMeterDb('audSpkDb', Math.max(pl, pr));
    updateVMeter(pl, pr);
    let ml = 0, mr = 0;
    if (micState.monitorOn && micState.an) {
      try {
        const buf = new Float32Array(micState.an.fftSize);
        micState.an.getFloatTimeDomainData(buf);
        let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
        ml = mr = Math.sqrt(s / buf.length) * (micState.gainNode ? micState.gainNode.gain.value : 1);
      } catch (e) { /* noop */ }
    }
    setMeterBar('audMicL', ml); setMeterBar('audMicR', mr); setMeterDb('audMicDb', Math.max(ml, mr));
  }
  function startMeterLoop() {
    const tick = () => { try { updateMeters(); } catch (e) { /* noop */ } requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }
  function syncAudioUI() {
    const mg = $('#audMicGain'); if (mg) mg.value = String(prefs.recGain == null ? 80 : prefs.recGain);
    const sg = $('#audSpkGain'); if (sg) sg.value = String(Number(state.master.volume) || 0);
    const lp = $('#btnLoop'); if (lp) lp.classList.toggle('on', !!state.transport.loop);
    const mp = $('#btnAudMic'); if (mp) mp.classList.toggle('on', !!micState.monitorOn);
    const rp = $('#btnAudRec'); if (rp) rp.classList.toggle('on', !!micState.recOn);
    $$('#audTools [data-atool]').forEach((b) => b.classList.toggle('active', b.dataset.atool === state.tool));
    syncMetronomeUI(); updatePauseUI();
  }

  // ------------------------------------------------------------------ MIDI 录音 / CC
  // 用设备事件自带的高精度到达时间换算拍号；收不到时间戳时才退回 rAF 采样的 playhead。
  // 关键：clamp 到本次录音起点，避免走带时钟尚未起步（或 playhead 残留旧位置）时首音落到后面，形成"前面空白"。
  function recBeatOf(ev) {
    const from = Math.max(0, Number(state.transport.startBeat) || 0);
    let b = state.playhead;
    if (state.transport.recording && typeof AudioEngine.beatAtPerfTime === 'function') {
      const mapped = AudioEngine.beatAtPerfTime(ev && ev.time);
      if (Number.isFinite(mapped)) b = mapped;
    }
    return Math.max(from, b);
  }
  function recNoteOn(ev) {
    const t = activeVocal(); if (!t) return;
    if (state.transport.recActive.has(ev.note)) recNoteOff({ note: ev.note });
    const snap = snapVal();
    let sBeat = recBeatOf(ev);
    sBeat = state.ui.midiQuant ? Math.round(sBeat / snap) * snap : Math.round(sBeat * 100) / 100;
    sBeat = Math.max(0, sBeat);
    const before = app.snapshot();
    const note = app.addNote({ start: sBeat, dur: Math.max(0.25, snap), pitch: clamp(ev.note, MIN_PITCH, MAX_PITCH), lyric: '', vel: ev.velocity || 100 });
    if (!note) return;
    state.transport.recActive.set(ev.note, { id: note.id, before });
    refreshInspector(); redrawAll(); updateInfo();
  }
  function recNoteOff(ev) {
    const rec = state.transport.recActive.get(ev.note); if (!rec) return;
    state.transport.recActive.delete(ev.note);
    const n = app.getNote(rec.id); if (!n) return;
    const snap = snapVal();
    let d = recBeatOf(ev) - n.start;
    d = state.ui.midiQuant ? Math.max(snap, Math.round(d / snap) * snap) : Math.max(0.05, Math.round(d * 100) / 100);
    n.dur = clamp(d, 0.06, 64);
    // 注意：不能把刚松开的旧音设为优先，否则它会反砍掉弹在前面的新音（快速弹奏时表现为丢音）。
    // 当前仍按住的音符优先；没有按住音符时让默认规则（id 大者 / 后写入者）胜出。
    const held = Array.from(state.transport.recActive.values()).map((r) => r.id);
    app.enforceMonophonic(held.length ? held : null);
    app.pushUndoSnapshot(rec.before); markDirty(); refreshInspector(); redrawAll(); updateInfo();
  }
  function closeAllRecNotes(atBeat) {
    const snap = snapVal();
    for (const p of [...state.transport.recActive.keys()]) {
      const rec = state.transport.recActive.get(p); if (!rec) continue;
      state.transport.recActive.delete(p);
      const n = app.getNote(rec.id); if (!n) continue;
      const d = atBeat - n.start;
      n.dur = clamp(state.ui.midiQuant ? Math.max(snap, Math.round(d / snap) * snap) : Math.max(0.05, d), 0.06, 64);
      app.pushUndoSnapshot(rec.before);
    }
    // 收尾统一按"后写入者优先"消解重叠，避免逐个把旧音设为优先而砍掉新音。
    app.enforceMonophonic(null);
    if (state.transport.recActive.size === 0) markDirty();
  }
  function toggleRecording() {
    if (state.transport.recording) { stopTransport(); return; }
    if (countIn.active) { cancelCountIn(); return; }
    const t = activeVocal();
    if (!t) { toast('MIDI 录音只写入人声轨：请先选中一个人声轨', 'err'); return; }
    if (!midi.access) { toast('请先在「MIDI 控制」面板连接 MIDI 输入设备', 'err'); setSide('midi'); return; }
    armRecording('midi', beginMidiRecording);
  }
  function beginMidiRecording() {
    const t = activeVocal();
    if (!t || !midi.access) { toast('录音条件已变化，已取消录音', 'err'); return; }
    AudioEngine.unlock();
    if (state.transport.playing) stopTransport();
    let from = state.playhead;
    // 仅在「按小节录制」且播放头已越过工程内容时才从头开始；直接录制不重置。
    if (prefs.recMode === 'bars') { const pb = playbackEndBeat(); if (pb > 0 && from >= pb - 0.02) from = 0; }
    const endB = recordEndBeat(from);
    state.transport.recording = true; state.transport.recActive = new Map();
    state.transport.playing = true; state.transport.mode = 'preview'; state.transport.startBeat = from;
    // clock:true 保证空轨也有走带时钟；endBeat 只由录制模式决定，不被工程内容截断。
    startPreview(from, endB, { clock: true });
    if (prefs.metro) metroStart({ from });
    updateTransportUI(); renderRecProgress(from);
    const modeTxt = prefs.recMode === 'bars' ? `按小节录制 ${recordBars()} 小节后自动停止` : '直接录制（手动停止）';
    setStatus(`● MIDI 录音中：弹奏键盘录入音符 · ${modeTxt}`);
    toast(`开始 MIDI 录音：${modeTxt}`, 'ok');
  }
  function fxSetAuto(chain, plugin, key, val) {
    if (!setFxParam(chain, plugin, key, val)) { addFx(chain, plugin); setFxParam(chain, plugin, key, val); }
  }
  function regenIfAuto(t) {
    const c = t.chorus; if (!c || !c.enabled || c.count <= 1) return;
    if (c.voices.some((v) => v._edited)) return;
    c.voices = genChorusVoices(c.count, c.seed, c.detune, c.delay, c.jitter, c.gainVar, c.spread);
  }
  function applyControlTarget(t, target, norm) {
    const r2 = (v) => Math.round(v * 2) / 2;
    const pc = (v) => `${Math.round(v * 100)}%`;
    let applied = '';
    if (target === 'master.volume') { state.master.volume = r2(-24 + norm * 36); applied = `母带总音量 ${state.master.volume.toFixed(1)} dB`; }
    else if (target === 'master.reverb') { const v = Math.round(norm * 100) / 100; fxSetAuto(state.master.effects, 'reverb', 'mix', v); applied = `母带混响 ${pc(v)}`; }
    else if (target === 'master.limiter') { const v = Math.round((-12 + norm * 12) * 10) / 10; fxSetAuto(state.master.effects, 'limiter', 'ceiling_db', v); applied = `母带限幅上限 ${v.toFixed(1)} dB`; }
    else if (target === 'master.comp') { const v = Math.round((-50 + norm * 50) * 2) / 2; fxSetAuto(state.master.effects, 'compressor', 'threshold_db', v); applied = `母带压缩阈值 ${v.toFixed(1)} dB`; }
    else if (!t) applied = '';
    else {
      switch (target) {
        case 'track.volume': t.volume = r2(-48 + norm * 72); applied = `${t.name} 音量 ${t.volume.toFixed(1)} dB`; break;
        case 'track.pan': t.pan = Math.round((-1 + norm * 2) * 50) / 50; applied = `${t.name} 声像 ${panLabel(t.pan)}`; break;
        case 'track.transpose': t.transpose = clamp(Math.round(-12 + norm * 24), -24, 24); applied = `${t.name} 移调 ${t.transpose > 0 ? '+' : ''}${t.transpose}`; break;
        case 'track.octave': t.octave = clamp(Math.round(-2 + norm * 4), -2, 2); applied = `${t.name} 八度 ${t.octave > 0 ? '+' : ''}${t.octave}`; break;
        case 'track.expression': t.expression = Math.round(norm * 150) / 100; applied = `${t.name} 表情 ${Math.round(t.expression * 100)}%`; break;
        case 'track.posX': t.pos.x = Math.round((-1 + norm * 2) * 100) / 100; applied = `${t.name} 空间 X ${panLabel(t.pos.x)}`; break;
        case 'track.posY': t.pos.y = Math.round(norm * 100) / 100; applied = `${t.name} 空间 Y ${pc(t.pos.y)}`; break;
        case 'track.vibrato': if (t.kind === 'vocal') { t.vibrato = Math.round(norm * 150) / 100; applied = `${t.name} 颤音 ${t.vibrato.toFixed(2)}`; } break;
        case 'breath.strength': if (t.kind === 'vocal') { t.breath.strength = Math.round(norm * 200) / 100; applied = `${t.name} 换气强度 ${t.breath.strength.toFixed(2)}`; } break;
        case 'track.reverb': { const v = Math.round(norm * 100) / 100; fxSetAuto(t.effects, 'reverb', 'mix', v); applied = `${t.name} 混响 ${pc(v)}`; break; }
        case 'track.delay.mix': { const v = Math.round(norm * 100) / 100; fxSetAuto(t.effects, 'delay', 'mix', v); applied = `${t.name} 延迟湿声 ${pc(v)}`; break; }
        case 'track.delay.time': { const v = Math.round((0.04 + norm * 0.86) * 1000) / 1000; fxSetAuto(t.effects, 'delay', 'time', v); applied = `${t.name} 延迟时间 ${Math.round(v * 1000)} ms`; break; }
        case 'track.delay.feedback': { const v = Math.round(norm * 88) / 100; fxSetAuto(t.effects, 'delay', 'feedback', v); applied = `${t.name} 延迟反馈 ${pc(v)}`; break; }
        case 'track.chorusFx.mix': { const v = Math.round(norm * 100) / 100; fxSetAuto(t.effects, 'chorus', 'mix', v); applied = `${t.name} 合唱效果器 ${pc(v)}`; break; }
        case 'track.eq.low': { const v = Math.round((-18 + norm * 36) * 2) / 2; fxSetAuto(t.effects, 'eq3', 'low_db', v); applied = `${t.name} 均衡低频 ${v.toFixed(1)} dB`; break; }
        case 'track.eq.mid': { const v = Math.round((-18 + norm * 36) * 2) / 2; fxSetAuto(t.effects, 'eq3', 'mid_db', v); applied = `${t.name} 均衡中频 ${v.toFixed(1)} dB`; break; }
        case 'track.eq.high': { const v = Math.round((-18 + norm * 36) * 2) / 2; fxSetAuto(t.effects, 'eq3', 'high_db', v); applied = `${t.name} 均衡高频 ${v.toFixed(1)} dB`; break; }
        case 'track.comp.threshold': { const v = Math.round((-50 + norm * 50) * 2) / 2; fxSetAuto(t.effects, 'compressor', 'threshold_db', v); applied = `${t.name} 压缩阈值 ${v.toFixed(1)} dB`; break; }
        case 'track.comp.ratio': { const v = Math.round((1 + norm * 19) * 10) / 10; fxSetAuto(t.effects, 'compressor', 'ratio', v); applied = `${t.name} 压缩比 ${v.toFixed(1)}:1`; break; }
        case 'track.sat.drive': { const v = Math.round(norm * 48) / 2; fxSetAuto(t.effects, 'saturation', 'drive_db', v); applied = `${t.name} 饱和驱动 ${v.toFixed(1)} dB`; break; }
        case 'track.chorus.detune': if (t.kind === 'vocal') { t.chorus.detune = Math.round(norm * 50); if (!t.chorus.enabled) t.chorus.enabled = true; regenIfAuto(t); applied = `${t.name} 合唱音分扰动 ±${t.chorus.detune}`; } break;
        case 'track.chorus.delay': if (t.kind === 'vocal') { t.chorus.delay = Math.round(norm * 120); if (!t.chorus.enabled) t.chorus.enabled = true; regenIfAuto(t); applied = `${t.name} 合唱先后延迟 ${t.chorus.delay} ms`; } break;
        case 'track.chorus.gain': if (t.kind === 'vocal') { t.chorus.gainVar = Math.round(norm * 24) / 2; if (!t.chorus.enabled) t.chorus.enabled = true; regenIfAuto(t); applied = `${t.name} 合唱音量扰动 ${t.chorus.gainVar.toFixed(1)} dB`; } break;
        case 'track.chorus.spread': if (t.kind === 'vocal') { t.chorus.spread = Math.round(norm * 100) / 100; if (!t.chorus.enabled) t.chorus.enabled = true; regenIfAuto(t); applied = `${t.name} 合唱声像展开 ${pc(t.chorus.spread)}`; } break;
        case 'track.canon.delay': if (t.kind === 'vocal') { t.canon.delay = Math.round((0.25 + norm * 15.75) * 4) / 4; if (!t.canon.enabled) t.canon.enabled = true; applied = `${t.name} 卡农间隔 ${t.canon.delay} 拍`; } break;
        case 'track.canon.interval': if (t.kind === 'vocal') { t.canon.interval = clamp(Math.round(-24 + norm * 48), -24, 24); if (!t.canon.enabled) t.canon.enabled = true; applied = `${t.name} 卡农音程 ${t.canon.interval > 0 ? '+' : ''}${t.canon.interval}`; } break;
        case 'track.canon.atten': if (t.kind === 'vocal') { t.canon.atten = Math.round(norm * 24) / 2; if (!t.canon.enabled) t.canon.enabled = true; applied = `${t.name} 卡农衰减 -${t.canon.atten.toFixed(1)} dB/声部`; } break;
        default: break;
      }
    }
    return applied;
  }
  function onControlChange(ev) {
    const el = document.getElementById('ccLast');
    const cc = Number(ev.cc), val = clamp(Number(ev.value) || 0, 0, 127);
    const target = state.ccMap[String(cc)];
    if (!target) { if (el) el.textContent = `最近 CC：CC ${cc} = ${val}（未映射）`; return; }
    const t = activeTrack();
    const norm = val / 127;
    const applied = applyControlTarget(t, target, norm);
    if (!applied) { if (el) el.textContent = `最近 CC：CC ${cc} = ${val}（目标不可用）`; return; }
    if (el) el.textContent = `最近 CC：CC ${cc} = ${val} → ${applied}`;
    refreshInspector(); markDirty(); if (timeline) timeline.redraw();
  }
  async function connectMidi() {
    try {
      const list = await midi.connect();
      setStatus(`MIDI 已连接：${list.length} 个输入设备`);
      toast(list.length ? `已连接 MIDI：发现 ${list.length} 个输入设备` : 'MIDI 权限已获得，但未发现输入设备（请检查 USB 连接后点重新扫描）', list.length ? 'ok' : 'err');
      if (state.ui.side === 'midi') renderSide();
    } catch (e) { toast('连接 MIDI 失败：' + (e.message || e), 'err'); }
  }
  function bindMidi() {
    midi.onNoteOn = (ev) => {
      // 长按持续发声：按下建音，松键才释放；「弹奏时发声试听」关闭时只记录按键用于录音 / 高亮
      startLiveNote(ev.note, ev.velocity, state.ui.midiSound !== false);
      if (editor) editor.redraw();
      if (state.transport.recording) recNoteOn(ev);
    };
    midi.onNoteOff = (ev) => {
      endLiveNote(ev.note);
      if (editor) editor.redraw();
      if (state.transport.recording) recNoteOff(ev);
    };
    midi.onControlChange = onControlChange;
    midi.onDevicesChange = () => { if (state.ui.side === 'midi') renderSide(); };
  }

  // ------------------------------------------------------------------ 文件选择（桌面端原生对话框 / 浏览器回退）
  // 系统原生“打开”对话框（Tauri）：返回选中路径数组；取消则空数组
  async function nativePick(opts) {
    if (!isTauri) return [];
    try {
      const paths = await invokeTauri('pick_files', { opts: {
        title: (opts && opts.title) || '', multiple: !!(opts && opts.multiple), directory: !!(opts && opts.directory),
        filters: (opts && opts.filters) || [], defaultPath: (opts && opts.defaultPath) || '',
      } });
      return Array.isArray(paths) ? paths.filter(Boolean) : [];
    } catch (e) { toast('打开系统文件对话框失败：' + ((e && e.message) || e), 'err'); return []; }
  }
  // 系统原生“另存为”对话框（Tauri）：返回目标完整路径；取消则空字符串
  async function nativeSaveDialog(opts) {
    if (!isTauri) return '';
    try {
      const p = await invokeTauri('pick_save_path', { opts: {
        title: (opts && opts.title) || '另存为', defaultName: (opts && opts.defaultName) || '',
        defaultPath: (opts && opts.defaultPath) || '', filters: (opts && opts.filters) || [],
      } });
      return typeof p === 'string' ? p : '';
    } catch (e) { toast('打开系统保存对话框失败：' + ((e && e.message) || e), 'err'); return ''; }
  }
  async function nativeReveal(path) {
    if (!path) return;
    if (!isTauri) { toast('在资源管理器中显示需要桌面端'); return; }
    try { await invokeTauri('reveal_path', { path }); }
    catch (e) { toast('无法在资源管理器中显示：' + ((e && e.message) || e), 'err'); }
  }
  async function readLocalFileAsFile(path) {
    const lf = await invokeTauri('read_local_file', { path, maxBytes: 32 * 1024 * 1024 });
    return new File([new Uint8Array(lf.bytes || [])], lf.name || baseName(path), { type: '' });
  }
  // 桌面端通用“另存为”：拦截 .dl-item 下载链接（混音 / 分轨 / 专辑 ZIP / .PLNP / 转录伴奏），走系统保存框 + 后端原子复制
  async function nativeSaveLink(url, filename) {
    const u = String(url || '');
    const jobM = /^\/api\/jobs\/([a-f0-9]+)\/(?:file\/(.+)|audio\/([a-z0-9_]+)(?:\.wav)?)$/.exec(u);
    const plnpM = /^\/api\/models\/([^/]+)\/plnp$/.exec(u);
    const projM = /^\/api\/project\/files\/([^/]+)$/.exec(u);
    if (!jobM && !plnpM && !projM) { triggerDownload(u, filename); return null; }
    let defName = filename || '';
    if (!defName) {
      if (jobM) defName = decodeURIComponent((jobM[2] || (jobM[3] + '.wav')).split('/').pop() || 'download');
      else if (projM) defName = decodeURIComponent(projM[1]);
      else if (plnpM) defName = decodeURIComponent(plnpM[1]) + '.PLNP';
    }
    const ext = (/\.([^.]+)$/.exec(defName) || [])[1] || '';
    if (!isTauri) { triggerDownload(u, filename); return null; }
    const dest = await nativeSaveDialog({ title: '另存为', defaultName: defName, filters: ext ? [{ name: ext.toUpperCase() + ' 文件', extensions: [ext.toLowerCase()] }] : [] });
    if (!dest) { setStatus('已取消保存'); return null; }
    try {
      let res;
      if (jobM) {
        const rel = jobM[2] || ((jobM[3] || 'audio') + '.wav');
        res = await apiPost(`/api/jobs/${jobM[1]}/save-copy`, { relpath: rel, path: dest });
      } else if (plnpM) {
        res = await apiPost(`/api/models/${encodeURIComponent(plnpM[1])}/plnp-to`, { path: dest });
      } else {
        res = await apiPost('/api/project/save-copy', { name: decodeURIComponent(projM[1]), path: dest });
      }
      toast(`已保存：${res.path}（${fmtBytes(res.size)}）`, 'ok');
      setStatus('已保存到：' + res.path);
      return res;
    } catch (e) {
      toast('保存失败：' + ((e && e.message) || e), 'err');
      return null;
    }
  }

  // 统一文件选择入口：桌面端走系统原生对话框，浏览器回退隐藏 <input type=file>
  function pickFiles(opts) {
    if (isTauri) {
      const map = {
        project: { title: '打开工程', filters: NATIVE_FILTERS.project },
        'audio-upload': { title: '选择音频素材（可多选）', multiple: true, filters: NATIVE_FILTERS.audio },
        'audio-track': { title: '选择要插入新音频轨的音频（可多选）', multiple: true, filters: NATIVE_FILTERS.audio },
        'audio-replace': { title: '选择要替换的音频素材', filters: NATIVE_FILTERS.audio },
        midi: { title: '导入 MIDI 文件', filters: NATIVE_FILTERS.midi },
        'model-import': { title: '选择模型文件（.PLNP 或 config.json + 权重）', multiple: true, filters: NATIVE_FILTERS.model },
        'model-import-dir': { title: '选择模型文件夹', directory: true, filters: [] },
        transcribe: { title: '选择人声文件', filters: NATIVE_FILTERS.audio },
        'album-cover': { title: '选择专辑封面图片', filters: NATIVE_FILTERS.image },
        'train-dataset': { title: '选择训练数据集文件夹', directory: true, filters: [] },
      };
      const spec = map[opts && opts.mode] || { title: '选择文件' };
      (async () => {
        const paths = await nativePick(spec);
        if (paths.length) await handlePaths(opts.mode, paths);
      })().catch((e) => toast((e && e.message) || String(e), 'err'));
      return;
    }
    const inp = $('#hiddenFile'); if (!inp) return;
    inp.value = '';
    inp.accept = (opts && opts.accept) || '';
    inp.multiple = !!(opts && opts.multiple);
    const dirMode = !!(opts && opts.mode === 'model-import-dir');
    if ('webkitdirectory' in inp) inp.webkitdirectory = dirMode;
    filePick = dirMode ? Object.assign({}, opts, { mode: 'model-import', multiple: true }) : opts;
    inp.click();
  }
  // 处理从原生对话框 / 拖放拿到的本机路径（桌面端）
  async function handlePaths(mode, paths) {
    if (!paths || !paths.length) return null;
    const p0 = paths[0];
    if (mode === 'model-import' || mode === 'model-import-dir') { openModelImportModal(null, paths); return null; }
    if (mode === 'project') { return await openProjectFromPath(p0); }
    if (mode === 'midi') { await importMidiFromPath(p0); return null; }
    if (mode === 'audio-upload') {
      let last = null;
      for (const p of paths) {
        const r = await uploadAudioPath(p, {});
        if (r) last = r;
      }
      return last;
    }
    if (mode === 'audio-track') {
      let added = 0;
      for (const p of paths) {
        const r = await uploadAudioPath(p, {});
        if (r) { const t = addAudioTrack(r); if (t) { added++; toast(`已添加音频轨：${t.name}`, 'ok'); } }
      }
      return added;
    }
    if (mode === 'audio-replace') { return await uploadAudioPath(p0, { replace: true }); }
    if (mode === 'transcribe') {
      state.transcribe.file = { path: p0, name: baseName(p0), size: 0, native: true };
      state.transcribe.error = null;
      if (state.ui.side === 'transcribe') renderSide();
      setStatus(`已选择人声文件：${baseName(p0)}（本机路径）`);
      return state.transcribe.file;
    }
    if (mode === 'album-cover') {
      try {
        const f = await readLocalFileAsFile(p0);
        state.album.cover = await fileToSquareDataURL(f, 1000);
        if (state.ui.side === 'album') renderSide();
        toast('已设置专辑封面', 'ok');
      } catch (e) { toast('封面读取失败：' + ((e && e.message) || e), 'err'); }
      return null;
    }
    if (mode === 'train-dataset') {
      state.trainForm.datasetDir = p0;
      const el = document.getElementById('trDir'); if (el) el.value = p0;
      if (state.ui.side === 'train') renderSide();
      toast('已选择数据集目录：' + p0, 'ok');
      setStatus('训练数据集目录：' + p0);
      return p0;
    }
    return null;
  }
  // 把系统拖入的一组路径按类型分派（桌面端能拿到真实磁盘路径）
  async function handleDropPaths(paths) {
    if (!paths || !paths.length) return;
    let infos = paths.map((p) => {
      const nm = baseName(p);
      const m = /\.([^./\\]+)$/.exec(nm);
      return { path: p, name: nm, ext: m ? m[1].toLowerCase() : '', isDir: false, isFile: true, hasConfig: false, size: 0 };
    });
    if (isTauri) {
      try { const r = await invokeTauri('probe_paths', { paths }); if (Array.isArray(r) && r.length) infos = r; } catch (e) { /* 用基础信息继续 */ }
    }
    const modelPaths = [], audioPaths = [], midiPaths = [], projectPaths = [], imagePaths = [];
    for (const it of infos) {
      if (it.isDir) {
        if (it.hasConfig) modelPaths.push(it.path); // 含 config.json 的文件夹 → 音色模型目录
        else {
          state.trainForm.datasetDir = it.path;
          if (state.ui.side === 'train') renderSide();
          toast('已把文件夹设为训练数据集目录：' + it.name, 'ok');
          setStatus('训练数据集目录：' + it.path);
        }
        continue;
      }
      const ext = it.ext || '';
      const low = String(it.name || '').toLowerCase();
      if (ext === 'psproj' || low.endsWith('.psproj.json')) projectPaths.push(it.path);
      else if (AUDIO_EXT_SET.has(ext)) audioPaths.push(it.path);
      else if (ext === 'mid' || ext === 'midi') midiPaths.push(it.path);
      else if (MODEL_EXT_SET.has(ext) || (ext === 'json' && low === 'config.json')) modelPaths.push(it.path);
      else if (ext === 'json') projectPaths.push(it.path);
      else if (IMAGE_EXT_SET.has(ext)) imagePaths.push(it.path);
      else toast('不支持的文件类型：' + it.name, 'err');
    }
    if (projectPaths.length) {
      await openProjectFromPath(projectPaths[0]);
      if (projectPaths.length > 1) toast('一次只能打开一个工程，已打开：' + baseName(projectPaths[0]));
    }
    if (!state.hasProject && (audioPaths.length || midiPaths.length)) createNewProject({ title: '未命名工程', template: 'blank' });
    if (modelPaths.length) openModelImportModal(null, modelPaths);
    for (const p of midiPaths) await importMidiFromPath(p);
    if (imagePaths.length) await handlePaths('album-cover', [imagePaths[0]]);
    if (audioPaths.length) {
      let added = 0;
      for (const p of audioPaths) {
        const res = await uploadAudioPath(p, {});
        if (res && addAudioTrack(res)) added++;
      }
      if (added) { toast(`已从拖入的音频插入 ${added} 条音频轨`, 'ok'); setStatus(`已插入 ${added} 条音频轨`); }
    }
  }
  // 浏览器回退：HTML5 拖放只拿得到 File 对象（没有磁盘路径）
  async function handleDroppedFiles(files) {
    if (!files || !files.length) return;
    const audio = [], midi = [], model = [], project = [], image = [];
    for (const f of files) {
      const low = String(f.name || '').toLowerCase();
      const ext = ((/\.([^.]+)$/.exec(low) || [])[1] || '');
      if (ext === 'psproj' || low.endsWith('.psproj.json') || ext === 'json') project.push(f);
      else if (AUDIO_EXT_SET.has(ext)) audio.push(f);
      else if (ext === 'mid' || ext === 'midi') midi.push(f);
      else if (MODEL_EXT_SET.has(ext) || (ext === 'json' && low === 'config.json')) model.push(f);
      else if (IMAGE_EXT_SET.has(ext)) image.push(f);
      else { audio.push(f); } // 未知类型按音频尝试（后端会给出明确报错）
    }
    if (project.length) await handleFiles('project', [project[0]]);
    if (!state.hasProject && (audio.length || midi.length)) createNewProject({ title: '未命名工程', template: 'blank' });
    if (model.length) openModelImportModal(model);
    for (const f of midi) await importMidiFile(f);
    if (image.length) await handleFiles('album-cover', [image[0]]);
    for (const f of audio) {
      try { const res = await uploadAudio(f, {}); if (res) addAudioTrack(res); }
      catch (e) { toast('导入音频失败（' + f.name + '）：' + ((e && e.message) || e), 'err'); }
    }
  }
  function showDropOverlay(on) {
    const el = $('#dropOverlay'); if (el) el.classList.toggle('hidden', !on);
  }
  function bindDragDrop() {
    // 桌面端（Tauri 2）：onDragDropEvent 原生拖放，payload.paths 为真实磁盘路径（v2.tauri.org.cn/webview/webview）
    if (isTauri) {
      try {
        const w = TAURI.webviewWindow && TAURI.webviewWindow.getCurrentWebviewWindow ? TAURI.webviewWindow.getCurrentWebviewWindow() : null;
        if (w && typeof w.onDragDropEvent === 'function') {
          w.onDragDropEvent((event) => {
            const p = (event && event.payload) || {};
            if (p.type === 'enter' || p.type === 'over') showDropOverlay(true);
            else if (p.type === 'leave') showDropOverlay(false);
            else if (p.type === 'drop') {
              showDropOverlay(false);
              const paths = Array.isArray(p.paths) ? p.paths : [];
              if (paths.length) handleDropPaths(paths).catch((e) => toast('拖放处理失败：' + ((e && e.message) || e), 'err'));
            }
          });
          return;
        }
        if (TAURI.event && TAURI.event.listen) {
          TAURI.event.listen('tauri://drag-enter', () => showDropOverlay(true));
          TAURI.event.listen('tauri://drag-over', () => showDropOverlay(true));
          TAURI.event.listen('tauri://drag-leave', () => showDropOverlay(false));
          TAURI.event.listen('tauri://drag-drop', (ev) => {
            showDropOverlay(false);
            const paths = (ev && ev.payload && ev.payload.paths) || [];
            if (paths.length) handleDropPaths(paths).catch((e) => toast('拖放处理失败：' + ((e && e.message) || e), 'err'));
          });
          return;
        }
      } catch (e) { /* noop */ }
    }
    // 浏览器回退：HTML5 拖放
    let depth = 0;
    const hasFiles = (e) => !!(e.dataTransfer && Array.from(e.dataTransfer.types || []).indexOf('Files') >= 0);
    window.addEventListener('dragenter', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault(); depth++; showDropOverlay(true);
    });
    window.addEventListener('dragover', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
    });
    window.addEventListener('dragleave', (e) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1); if (!depth) showDropOverlay(false);
    });
    window.addEventListener('drop', (e) => {
      if (!e.dataTransfer) return;
      const files = Array.from(e.dataTransfer.files || []);
      if (!files.length) return;
      e.preventDefault(); depth = 0; showDropOverlay(false);
      handleDroppedFiles(files).catch((err) => toast('拖放处理失败：' + ((err && err.message) || err), 'err'));
    });
  }

  async function handleFiles(mode, files) {
    const f = files[0];
    if (mode === 'model-import') { openModelImportModal(files); return; }
    if (mode === 'project') {
      const head = new Uint8Array(await f.slice(0, 4).arrayBuffer());
      const isZip = head[0] === 0x50 && head[1] === 0x4b; // "PK"：.psproj 工程压缩包
      if (isZip) {
        try {
          const fd = new FormData();
          fd.append('file', f, f.name || '工程.psproj');
          const res = await api('/api/project/import', { method: 'POST', body: fd });
          applyImportedProject(res);
          return;
        } catch (e) {
          toast('打开工程压缩包失败：' + ((e && e.message) || e), 'err');
          return;
        }
      }
      const txt = await f.text();
      let doc = null;
      try { doc = sanitizeDoc(JSON.parse(txt)); } catch (e) { doc = null; }
      if (!doc) { toast('不是有效的 PillowSinger 工程文件', 'err'); return; }
      loadDoc(doc); toast(`已打开工程：${state.title}`, 'ok'); return;
    }
    if (mode === 'midi') { if (!state.hasProject) createNewProject({ title: '未命名工程', template: 'blank' }); await importMidiFile(f); return; }
    if (mode === 'audio-upload') { for (const ff of files) await uploadAudio(ff, {}); return; }
    if (mode === 'audio-replace') { await uploadAudio(f, { replace: true }); return; }
    if (mode === 'audio-track') {
      for (const ff of files) {
        try { const res = await uploadAudio(ff, {}); if (res) { const t = addAudioTrack(res); if (t) toast(`已添加音频轨：${t.name}`, 'ok'); } }
        catch (e) { toast('导入音频失败（' + ff.name + '）：' + ((e && e.message) || e), 'err'); }
      }
      return;
    }
    if (mode === 'transcribe') { state.transcribe.file = f; state.transcribe.error = null; if (state.ui.side === 'transcribe') renderSide(); setStatus(`已选择人声文件：${f.name}（${fmtBytes(f.size)}）`); return; }
    if (mode === 'album-cover') {
      try { state.album.cover = await fileToSquareDataURL(f, 1000); if (state.ui.side === 'album') renderSide(); toast('已设置专辑封面', 'ok'); }
      catch (e) { toast('封面读取失败：' + (e.message || e), 'err'); }
      return;
    }
  }
  function fileToSquareDataURL(file, size) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const c = document.createElement('canvas'); c.width = size; c.height = size;
          const ctx = c.getContext('2d');
          const s = Math.min(img.width, img.height);
          ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
          resolve(c.toDataURL('image/jpeg', 0.9));
        } catch (e) { reject(e); } finally { URL.revokeObjectURL(url); }
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('图片读取失败')); };
      img.src = url;
    });
  }

  // ------------------------------------------------------------------ 音频工具
  function pushToRecent(a) {
    if (!a || !a.id) return;
    const rec = state.audio.recent.filter((x) => x.id !== a.id);
    rec.unshift(a);
    state.audio.recent = rec.slice(0, 8);
  }
  function setCurrentAudio(a, silent) {
    if (!a) return;
    if (!state.audio.current || state.audio.current.id !== a.id) { state.audio.sel = null; state.audio.env = []; state.audio.draw = []; }
    state.audio.current = a; state.audio.analysis = null; pushToRecent(a);
    if (state.ui.side === 'audio') renderSide();
    if (!silent) setStatus(`当前音频素材：${a.name || a.id}（${Number(a.duration || 0).toFixed(2)} s）`);
  }
  function finishUploadAudio(res, opts) {
    pushToRecent(res);
    if (opts && opts.replace) {
      const t = activeTrack();
      if (t && t.kind === 'audio') {
        t.audio = { id: res.id, name: res.name, duration: res.duration, channels: res.channels || 2, peaks: res.peaks, start: 0, trimStart: 0, trimEnd: res.duration };
        markDirty(); refreshInspector(); redrawAll();
        toast(`已替换音频素材：${res.name}`, 'ok'); setStatus('音频素材已替换（片段已重置为整段）');
        if (state.ui.side === 'audio') renderSide();
        return res;
      }
      toast('当前选中的不是音频轨，无法替换', 'err');
      return res;
    }
    state.audio.current = res; state.audio.analysis = null;
    if (state.ui.side === 'audio') renderSide();
    toast(`已上传：${res.name}（${Number(res.duration).toFixed(1)} s）`, 'ok');
    return res;
  }
  async function uploadAudio(file, opts) {
    if (!file) return null;
    setStatus('正在上传并转码音频：' + file.name);
    const fd = new FormData(); fd.append('file', file, file.name);
    const res = await api('/api/audio/upload', { method: 'POST', body: fd });
    return finishUploadAudio(res, opts);
  }
  // 桌面端：本机任意位置的音频文件（原生对话框 / 拖放得到路径）直接由后端 FFmpeg 读取并转码入库
  async function uploadAudioPath(path, opts) {
    if (!path) return null;
    const name = baseName(path);
    setStatus('正在读取本机音频并转码：' + name);
    try {
      const res = await apiPost('/api/audio/from-local', { path, name });
      return finishUploadAudio(res, opts);
    } catch (e) {
      toast('导入音频失败（' + name + '）：' + ((e && e.message) || e), 'err');
      setStatus('导入音频失败：' + name);
      return null;
    }
  }
  function audioBaseName(name) { return String(name || 'audio').replace(/\.[^.]+$/, ''); }
  // ------------------------------------------------------------------ 乐器拆分（分轨）
  let sepToken = 0;
  async function startSeparate() {
    const cur = state.audio.current;
    const sep = state.audio.sep;
    if (!cur) { toast('请先在「音频工具」选择或导入一个素材', 'err'); return; }
    if (sep.running) return;
    sep.running = true; sep.error = null; sep.result = null; sep.progress = 0; sep.stage = '上传任务'; sep.jobId = null;
    const token = ++sepToken;
    if (state.ui.side === 'audio') renderSide();
    setStatus(`正在拆分「${cur.name || cur.id}」（${sep.model === 'dsp' ? '内置 DSP' : 'Demucs'}）…`);
    try {
      const res = await apiPost('/api/audio/separate', { audioId: cur.id, model: sep.model, name: cur.name || '音频素材' });
      if (token !== sepToken) return;
      sep.jobId = res.job_id;
      while (token === sepToken) {
        await sleep(600);
        if (token !== sepToken) return;
        let j;
        try { j = await apiGet(`/api/jobs/${res.job_id}`); } catch (e) { continue; }
        if (token !== sepToken) return;
        if (j.status === 'running' || j.status === 'queued') {
          sep.progress = j.progress || 0; sep.stage = j.stage || '';
          const p = document.getElementById('sepProg'); if (p) p.style.width = `${Math.round(sep.progress * 100)}%`;
          const s = document.getElementById('sepStage'); if (s) s.textContent = `${sep.stage} · ${Math.round(sep.progress * 100)}%`;
          continue;
        }
        if (j.status === 'done') {
          sep.running = false; sep.progress = 1; sep.result = j.result || null; sep.stage = '完成';
          for (const a of (sep.result && sep.result.stems) || []) pushToRecent(a);
          if (state.ui.side === 'audio') renderSide();
          const n = (sep.result && sep.result.stems || []).length;
          toast(`乐器拆分完成：${n} 条分轨（${(sep.result && sep.result.engine) === 'demucs' ? 'Demucs' : '内置 DSP'}）`, 'ok');
          setStatus(`乐器拆分完成：${n} 条分轨，可逐条添加为音频轨`);
          return;
        }
        sep.running = false; sep.error = j.error || j.stage || '拆分失败';
        if (state.ui.side === 'audio') renderSide();
        toast('乐器拆分失败：' + sep.error, 'err');
        return;
      }
    } catch (e) {
      if (token !== sepToken) return;
      sep.running = false; sep.error = e.message || String(e);
      if (state.ui.side === 'audio') renderSide();
      toast('乐器拆分失败：' + sep.error, 'err');
    }
  }
  function addSeparateStem(id) {
    const sep = state.audio.sep;
    const a = ((sep.result && sep.result.stems) || []).find((x) => x.id === id);
    if (!a) { toast('找不到这条分轨', 'err'); return; }
    pushToRecent(a);
    const t = addAudioTrack(a, `${a.stemLabel || '分轨'} · ${audioBaseName(a.name || '')}`.slice(0, 40));
    if (t) { markDirty(); toast(`已添加音频轨：${t.name}`, 'ok'); }
  }
  function addAllSeparateStems() {
    const sep = state.audio.sep;
    const list = (sep.result && sep.result.stems) || [];
    if (!list.length) { toast('还没有拆分结果', 'err'); return; }
    // 批量时按 人声 → 鼓 → 贝斯 → 其他 顺序，插在一次撤销快照里
    const before = app.snapshot();
    let n = 0;
    for (const a of list) {
      pushToRecent(a);
      const t = addAudioTrack(a, `${a.stemLabel || '分轨'} · ${audioBaseName(a.name || '')}`.slice(0, 40));
      if (t) n += 1;
    }
    if (n) { app.pushUndoSnapshot(before); markDirty(); toast(`已添加 ${n} 条分轨为音频轨`, 'ok'); }
  }
  function audioSelRange() {
    const cur = state.audio.current; if (!cur) return null;
    const sl = state.audio.sel; if (!sl) return null;
    const dur = Math.max(0, Number(cur.duration) || 0);
    const s = clamp(Math.min(Number(sl.start) || 0, Number(sl.end) || 0), 0, dur);
    const e = clamp(Math.max(Number(sl.start) || 0, Number(sl.end) || 0), 0, dur);
    if (!(e - s > 0.01)) return null;
    return { start: round3(s), end: round3(e), dur: round3(e - s) };
  }
  async function audioOpWith(spec, obj, opts) {
    const cur = state.audio.current; if (!cur) { toast('请先选择音频素材（人声轨可点右侧「AI 合成人声 → 音频素材…」把 AI 人声存为素材）', 'err'); return null; }
    const o = opts || {};
    const name = o.name || `${audioBaseName(cur.name)}_${spec.op}`;
    setStatus(o.busy || `正在处理音频：${spec.label}…`);
    try {
      const res = await apiPost('/api/audio/process', { audioId: cur.id, name, ops: [{ op: spec.op, ...obj }] });
      pushToRecent(res);
      const msg = typeof o.toast === 'function' ? o.toast(res) : (o.toast || `已生成新素材：${res.name}（${Number(res.duration).toFixed(2)} s）`);
      if (!o.keepCurrent) {
        state.audio.current = res; state.audio.analysis = null; state.audio.ffAn = null; state.audio.ffExport = null;
        state.audio.sel = null; state.audio.env = []; state.audio.draw = [];
      }
      if (state.ui.side === 'audio') renderSide();
      toast(msg, 'ok');
      setStatus(o.status || `处理完成：${spec.label}`);
      return res;
    } catch (e) { toast((o.errPrefix || '处理失败：') + ((e && e.message) || e), 'err'); setStatus(o.errStatus || '处理失败'); return null; }
  }
  async function runAudioOp(spec, obj) {
    return await audioOpWith(spec, obj, {});
  }
  async function quickAudioEdit(kind) {
    const cur = state.audio.current;
    if (!cur) { toast('请先选择音频素材（人声轨可点右侧「AI 合成人声 → 音频素材…」把 AI 人声存为素材）', 'err'); return null; }
    const r = audioSelRange();
    const base = audioBaseName(cur.name);
    if (kind === 'copy') {
      if (!r) { toast('请先在波形上拖出选区（至少 0.02 s）', 'err'); return null; }
      return await audioOpWith({ op: 'trim', label: '复制选区' }, { start: r.start, end: r.end }, {
        name: `${base}_选区`, keepCurrent: true,
        toast: (x) => { state.audio.clipboard = { id: x.id, name: x.name, duration: x.duration }; return `已复制选区 ${r.start.toFixed(2)}–${r.end.toFixed(2)} s 为素材「${x.name}」（已放入剪贴板）`; },
        status: `已复制选区为素材（剪贴板 ${r.dur.toFixed(2)} s）`, errPrefix: '复制选区失败：', errStatus: '复制选区失败',
      });
    }
    if (kind === 'cut') {
      if (!r) { toast('请先在波形上拖出选区（至少 0.02 s）', 'err'); return null; }
      let copy;
      setStatus(`正在剪切选区 ${r.start.toFixed(2)}–${r.end.toFixed(2)} s…`);
      try {
        copy = await apiPost('/api/audio/process', { audioId: cur.id, name: `${base}_选区`, ops: [{ op: 'trim', start: r.start, end: r.end }] });
        pushToRecent(copy); state.audio.clipboard = { id: copy.id, name: copy.name, duration: copy.duration };
      } catch (e) { toast('剪切失败：' + ((e && e.message) || e), 'err'); setStatus('剪切失败'); return null; }
      return await audioOpWith({ op: 'delete', label: '剪切选区' }, { start: r.start, end: r.end }, {
        name: `${base}_剪切`,
        toast: (x) => `已剪切 ${r.start.toFixed(2)}–${r.end.toFixed(2)} s 到剪贴板（${copy.name}），并生成新素材：${x.name}（${Number(x.duration).toFixed(2)} s）`,
        status: `已剪切选区 ${r.start.toFixed(2)}–${r.end.toFixed(2)} s（剪贴板素材 ${copy.name}）`, errPrefix: '剪切失败：', errStatus: '剪切失败',
      });
    }
    if (kind === 'paste') {
      const cb = state.audio.clipboard;
      if (!cb || !cb.id) { toast('剪贴板为空：先用「复制选区」或「剪切」把一段音频放进剪贴板', 'err'); return null; }
      const dur = Math.max(0, Number(cur.duration) || 0);
      const at = r ? r.start : round3(clamp(headSec(), 0, dur));
      return await audioOpWith({ op: 'insert_audio', label: '粘贴' }, { srcId: cb.id, at, src_start: 0, gain_db: 0, mode: 'overwrite' }, {
        name: `${base}_粘贴`,
        toast: (x) => `已把剪贴板素材「${cb.name}」粘贴到 ${Number(at).toFixed(2)} s（覆盖模式）→ 新素材：${x.name}`,
        status: `粘贴完成：${cb.name} @ ${Number(at).toFixed(2)} s`, errPrefix: '粘贴失败：', errStatus: '粘贴失败',
      });
    }
    if (kind === 'split') return await splitAudioCurrentAtPlayhead();
    if (!r) { toast('请先在波形上拖出选区（至少 0.02 s）', 'err'); return null; }
    const map = {
      trim: { op: 'trim', label: '裁剪到选区', suffix: '_裁剪选区' },
      delete: { op: 'delete', label: '删除选区', suffix: '_删除选区' },
      silence: { op: 'silence', label: '静音选区', suffix: '_静音选区' },
    };
    const m = map[kind]; if (!m) return null;
    return await audioOpWith({ op: m.op, label: m.label }, { start: r.start, end: r.end }, {
      name: `${base}${m.suffix}`,
      toast: (x) => `已${m.label} ${r.start.toFixed(2)}–${r.end.toFixed(2)} s → 新素材：${x.name}（${Number(x.duration).toFixed(2)} s）`,
      status: `${m.label}完成（${r.start.toFixed(2)}–${r.end.toFixed(2)} s）`, errPrefix: `${m.label}失败：`, errStatus: `${m.label}失败`,
    });
  }
  async function splitAudioCurrentAtPlayhead() {
    const cur = state.audio.current; if (!cur) { toast('请先选择音频素材', 'err'); return null; }
    const dur = Math.max(0, Number(cur.duration) || 0);
    const at = round3(clamp(headSec(), 0, dur));
    if (!(at > 0.02 && at < dur - 0.02)) { toast(`播放头需在素材内部（0.02 s ~ ${Math.max(0, dur - 0.02).toFixed(2)} s），当前位置 ${at.toFixed(2)} s`, 'err'); return null; }
    const base = audioBaseName(cur.name);
    setStatus(`正在 ${at.toFixed(2)} s 处拆分素材…`);
    try {
      const a = await apiPost('/api/audio/process', { audioId: cur.id, name: `${base}_A`, ops: [{ op: 'trim', start: 0, end: at }] });
      const b = await apiPost('/api/audio/process', { audioId: cur.id, name: `${base}_B`, ops: [{ op: 'trim', start: at }] });
      pushToRecent(b); pushToRecent(a);
      state.audio.current = a; state.audio.analysis = null; state.audio.ffAn = null; state.audio.ffExport = null;
      state.audio.sel = null; state.audio.env = []; state.audio.draw = [];
      if (state.ui.side === 'audio') renderSide();
      toast(`已在 ${at.toFixed(2)} s 拆分：A 段 ${Number(a.duration).toFixed(2)} s / B 段 ${Number(b.duration).toFixed(2)} s（两段均存入最近素材）`, 'ok');
      setStatus(`拆分完成：${a.name}（前）+ ${b.name}（后）`);
      return { a, b, at };
    } catch (e) { toast('拆分失败：' + ((e && e.message) || e), 'err'); setStatus('拆分失败'); return null; }
  }
  // ------------------------------------------------------------------ v0.10：素材插件效果器链 / AI 合成人声 → 音频素材
  async function applyAudioFxChain() {
    const cur = state.audio.current;
    if (!cur) { toast('请先选择音频素材（人声轨可点右侧「AI 合成人声 → 音频素材…」）', 'err'); return; }
    const plugs = state.library.plugins || [];
    const chain = normalizeFx(state.audio.fxChain || []).filter((e) => e.enabled !== false && plugs.some((p) => p && p.id === e.plugin && p.kind === 'effect'));
    if (!chain.length) { toast('效果链为空：请先添加至少一个未旁通的效果器插件', 'err'); return; }
    setStatus(`正在应用效果链（${chain.length} 个效果器）到「${cur.name || cur.id}」…`);
    try {
      const res = await apiPost('/api/audio/effect-chain', { audioId: cur.id, chain, name: `${String(cur.name || 'audio').replace(/\.[^.]+$/, '')}_效果链` });
      pushToRecent(res); state.audio.current = res; state.audio.analysis = null; state.audio.ffAn = null; state.audio.ffExport = null;
      state.audio.sel = null; state.audio.env = []; state.audio.draw = [];
      if (state.ui.side === 'audio') renderSide();
      toast(`已应用效果链：${(res.effects || []).join(' → ')} → 新素材「${res.name}」（${Number(res.duration || 0).toFixed(2)} s）`, 'ok');
      setStatus(`效果链完成：${(res.effects || []).join(' → ') || '已处理'}`);
    } catch (e) { toast('应用效果链失败：' + ((e && e.message) || e), 'err'); setStatus('应用效果链失败'); }
  }
  let synthVocalToken = 0;
  function synthVocalDialog() {
    const t = activeVocal();
    if (!t) { toast('请先选中一个人声轨', 'err'); return; }
    if (!t.notes.length) { toast('该人声轨还没有音符：请先在钢琴卷帘里写音符再合成人声', 'err'); return; }
    const plugs = state.library.plugins || [];
    const fx = normalizeFx(t.effects || []).filter((e) => e.enabled !== false && plugs.some((p) => p && p.id === e.plugin && p.kind === 'effect'));
    const fxNames = fx.map((e) => { const p = plugs.find((x) => x.id === e.plugin); return p ? p.name : e.plugin; });
    const defName = `${t.name} · AI人声`;
    const m = openModal('AI 合成人声 → 音频素材', `<div class="hint">把当前人声轨「${esc(t.name)}」的 AI 合成结果（${t.backEngine === 'guide' ? '仅导唱' : '导唱 → 换声'} · ${t.notes.length} 个音符${t.chorus && t.chorus.enabled ? ' · 合唱团' : ''}${t.canon && t.canon.enabled ? ' · 卡农' : ''}）保存为「音频工具」里的素材。之后点左侧「音频工具」就能对它直接套用全部效果器（34 项原生处理 + 插件效果器链 + 30 个 FFmpeg 滤镜 + 分析 + 71 种格式导出）。</div>
      <div class="form-row"><label>素材名称</label><input id="svName" maxlength="60" value="${esc(defName)}" spellcheck="false"></div>
      <label class="check-line"><input type="checkbox" id="svApplyFx" ${fx.length ? 'checked' : ''} ${fx.length ? '' : 'disabled'}><span>合成时直接应用轨道效果链${fx.length ? `（${esc(fxNames.join(' → '))}）` : '（当前没有启用的轨道效果器）'}</span></label>
      <div class="hint">勾选：轨道效果链在 AI 合成人声时直接处理人声（导唱 → 换声 → 合唱 / 卡农 → 效果链 → 声场），输出即为带效果的成品人声；不勾选：输出纯干声，之后仍可在音频工具里继续加效果器 / 插件效果链 / FFmpeg 滤镜。合成在后台进行（约数秒到数十秒，取决于时长与 GPU）。</div>
      <div class="btn-row" style="justify-content:flex-end;margin-bottom:0"><button class="btn" data-modal-close>取消</button><button class="btn primary" id="svGo">开始合成</button></div>`);
    $('#svGo', m.root).onclick = async () => {
      const nm = String($('#svName', m.root).value || '').trim() || defName;
      const applyFx = !!($('#svApplyFx', m.root).checked && fx.length);
      m.close();
      await synthVocalToAsset(t.id, nm, applyFx);
    };
  }
  async function synthVocalToAsset(trackId, name, applyFx) {
    const project = buildProject();
    const tr = (project.tracks || []).find((x) => x.id === trackId);
    if (!tr) { toast('当前人声轨不在工程里', 'err'); return; }
    if (state.transport.playing || state.transport.recording) stopTransport();
    const token = ++synthVocalToken;
    setStatus('正在提交 AI 合成人声任务…');
    try {
      const res = await apiPost('/api/audio/synth-vocal', { track: tr, bpm: state.bpm, transpose: state.transpose, applyFx, name });
      const jobId = res.job_id;
      if (token !== synthVocalToken) return;
      while (token === synthVocalToken) {
        await sleep(450);
        if (token !== synthVocalToken) return;
        let j;
        try { j = await apiGet(`/api/jobs/${jobId}`); } catch (e) { continue; }
        if (token !== synthVocalToken) return;
        if (j.status === 'running' || j.status === 'queued') {
          setStatus(`AI 合成人声：${j.stage || '处理中'} · ${Math.round((j.progress || 0) * 100)}%`);
          continue;
        }
        if (j.status === 'done') {
          const a = j.result || {};
          pushToRecent(a);
          state.audio.current = a; state.audio.analysis = null; state.audio.ffAn = null; state.audio.ffExport = null;
          state.audio.sel = null; state.audio.env = []; state.audio.draw = [];
          if (state.ui.side === 'audio' && state.ui.sideOpen) renderSide(); else setSide('audio');
          const fxTxt = (a.source && a.source.effects && a.source.effects.length) ? `已应用轨道效果链：${a.source.effects.join(' → ')}` : '干声（未套效果器）';
          toast(`AI 合成人声完成：素材「${a.name}」（${Number(a.duration || 0).toFixed(2)} s）已存入音频工具，可直接套效果器`, 'ok');
          setStatus(`AI 合成人声完成 → 音频素材「${a.name}」· ${fxTxt}`);
          return;
        }
        toast('AI 合成人声失败：' + (j.error || j.stage || '未知错误'), 'err');
        setStatus('AI 合成人声失败：' + (j.error || ''));
        return;
      }
    } catch (e) { toast('AI 合成人声失败：' + ((e && e.message) || e), 'err'); setStatus('AI 合成人声失败'); }
  }
  async function splitChannels() {
    const cur = state.audio.current; if (!cur) { toast('请先选择音频素材', 'err'); return; }
    if ((Number(cur.channels) || 1) < 2) { toast('该素材不是多声道，无需拆分', 'err'); return; }
    setStatus('正在拆分声道…');
    try {
      const res = await apiPost('/api/audio/split-channels', { audioId: cur.id, name: String(cur.name || '素材').replace(/\.[^.]+$/, '') });
      const items = res.items || [];
      for (const it of items) pushToRecent(it);
      if (items.length) { state.audio.current = items[0]; state.audio.analysis = null; }
      if (state.ui.side === 'audio') renderSide();
      toast(`已拆分为 ${items.length} 个单声道素材`, 'ok'); setStatus(`已拆分为 ${items.length} 个单声道素材`);
    } catch (e) { toast('拆分声道失败：' + (e.message || e), 'err'); setStatus('拆分声道失败'); }
  }
  function joinChannelsDialog() {
    const recs = (state.audio.recent || []).slice(0, 24);
    if (recs.length < 2) { toast('至少需要 2 个素材才能合并为多声道', 'err'); return; }
    const rows = recs.map((a) => `<label class="check-line"><input type="checkbox" class="join-pick" value="${esc(a.id)}"><span>${esc(a.name || a.id)} · ${Number(a.duration || 0).toFixed(2)} s · ${Number(a.channels) || 1} 声道</span></label>`).join('');
    const m = openModal('合并多声道素材', `<div class="hint">勾选 2–8 个素材，按勾选顺序依次作为 CH1、CH2… 合并为一个多声道素材（立体声素材会先混成单声道）。</div><div style="max-height:240px;overflow:auto;margin:6px 0">${rows}</div><div class="form-row"><label>新素材名</label><input id="joinName" maxlength="60" value="多声道合并"></div><div class="btn-row" style="justify-content:flex-end;margin-bottom:0"><button class="btn" data-modal-close>取消</button><button class="btn primary" data-modal-go id="joinGo">合并</button></div>`);
    $('#joinGo', m.root).onclick = async () => {
      const ids = $$('.join-pick', m.root).filter((c) => c.checked).slice(0, MAX_CHANNELS).map((c) => c.value);
      if (ids.length < 2) { toast('请至少勾选 2 个素材', 'err'); return; }
      const nm = ($('#joinName', m.root) && $('#joinName', m.root).value.trim()) || '多声道合并';
      m.close();
      setStatus('正在合并声道…');
      try {
        const res = await apiPost('/api/audio/join-channels', { audioIds: ids, name: nm });
        pushToRecent(res); state.audio.current = res; state.audio.analysis = null;
        if (state.ui.side === 'audio') renderSide();
        toast(`已合并为 ${res.channels} 声道素材：${res.name}`, 'ok'); setStatus(`已合并为 ${res.channels} 声道素材`);
      } catch (e) { toast('合并失败：' + (e.message || e), 'err'); }
    };
  }
  function startAudioOp(opName) {
    const cur = state.audio.current; if (!cur) { toast('请先选择音频素材（人声轨可点右侧「AI 合成人声 → 音频素材…」把 AI 人声存为素材）', 'err'); return; }
    const spec = AUDIO_OPS.find((o) => o.op === opName); if (!spec) return;
    if (!spec.params.length) { runAudioOp(spec, {}); return; }
    const recs = state.audio.recent || [];
    const selR = audioSelRange();
    const durOp = Math.max(0.01, audioDur());
    const opDef = (p) => {
      if (p.type) return p.def === '' ? '' : p.def;
      if (selR && p.key === 'start') return selR.start;
      if (selR && p.key === 'end') return selR.end;
      if (p.key === 'start') return p.def;
      if (p.key === 'end') return p.optional ? '' : round3(durOp);
      if (p.key === 'at') return selR ? selR.start : round3(clamp(headSec(), 0, durOp));
      return p.def === '' ? '' : p.def;
    };
    const rows = spec.params.map((p) => {
      if (p.type === 'audio') {
        const opts = recs.map((a) => `<option value="${esc(a.id)}">${esc(a.name || a.id)} · ${Number(a.duration || 0).toFixed(1)} s${a.id === cur.id ? '（当前）' : ''}</option>`).join('');
        return `<div class="form-row"><label>${esc(p.label)}</label><select id="op_${esc(p.key)}">${opts || '<option value="">（没有可用素材）</option>'}</select></div>`;
      }
      if (p.type === 'select') return `<div class="form-row"><label>${esc(p.label)}</label><select id="op_${esc(p.key)}">${(p.options || []).map((o) => `<option value="${esc(o.v)}" ${o.v === p.def ? 'selected' : ''}>${esc(o.l)}</option>`).join('')}</select></div>`;
      return `<div class="form-row"><label>${esc(p.label)}</label><input id="op_${esc(p.key)}" type="${p.optional ? 'text' : 'number'}" step="${p.step}" ${p.min != null ? `min="${p.min}"` : ''} ${p.max != null ? `max="${p.max}"` : ''} value="${opDef(p)}" ${p.optional ? 'placeholder="留空 = 末尾"' : ''}></div>`;
    }).join('');
    const m = openModal(`${spec.label} · ${cur.name || ''}`, `${rows}<div class="hint">当前素材时长 ${Number(cur.duration || 0).toFixed(2)} s · ${Number(cur.channels) || 1} 声道。${selR ? `已按波形选区 ${selR.start.toFixed(2)}–${selR.end.toFixed(2)} s 填入起点 / 终点；` : ''}${esc(spec.desc || '')}。处理后会生成一个新素材（原素材保留），可在「最近素材」里切回。</div><div class="btn-row" style="justify-content:flex-end;margin-bottom:0"><button class="btn" data-modal-close>取消</button><button class="btn primary" data-modal-go id="opGo">应用</button></div>`);
    $('#opGo', m.root).onclick = async () => {
      const obj = {};
      for (const p of spec.params) {
        const el = document.getElementById('op_' + p.key); if (!el) continue;
        if (p.type === 'audio' || p.type === 'select') {
          const v = String(el.value || '');
          if (p.type === 'audio' && !v) { toast('请选择要插入的素材', 'err'); return; }
          obj[p.key] = v; continue;
        }
        const raw = String(el.value).trim();
        if (raw === '') { if (p.optional) continue; obj[p.key] = Number(p.def); continue; }
        const v = Number(raw); if (!Number.isFinite(v)) { toast(`参数「${p.label}」不是有效数字`, 'err'); return; }
        obj[p.key] = v;
      }
      m.close();
      await runAudioOp(spec, obj);
    };
  }
  // ------------------------------------------------------------------ v0.9：FFmpeg 音频工坊（滤镜 / 分析 / 转码导出）与推理设备
  const FF_EQ_PRESETS = {
    flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    pop: [3, 2.5, 2, 1, 0, -1, 0, 1.5, 2, 2.5, 3, 3, 2.5, 2, 2, 1.5, 1, 0],
    rock: [4, 3.5, 3, 2, -1, -1, 0, 1.5, 2.5, 3, 3.5, 3, 2.5, 2, 1.5, 1.5, 1, 0],
    vocal: [-3, -2.5, -1.5, 0, 1, 2, 3, 3.5, 3, 2, 1, 0.5, 1, 2, 2.5, 2, 1.5, 0.5],
    bass: [6, 5.5, 5, 4, 3, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    treble: [0, 0, 0, 0, 0, 0, 0, 0, 0.5, 1, 2, 3, 4, 4.5, 5, 5, 5.5, 5],
  };
  async function ensureFfCatalog(force) {
    if (state.library.ff && !force) return state.library.ff;
    try {
      const ff = await apiGet('/api/ffmpeg/ops');
      state.library.ff = ff;
      try { syncFfMenus(); } catch (e) { /* noop */ }
      if (state.ui.side === 'audio') renderSide();
      return ff;
    } catch (e) { return null; }
  }
  function ffOpSpec(id) { const ff = state.library.ff; return ff ? (ff.ops || []).find((o) => o.id === id) : null; }
  function ffAnSpec(id) { const ff = state.library.ff; return ff ? (ff.analysis || []).find((o) => o.id === id) : null; }
  function ffAnResultHtml(r, idx) {
    if (r.error) return `<div class="ff-an-item" data-ff-an="${esc(r.op || '')}"><div class="card-title" style="font-size:12px">${esc(r.label || r.op || '')} <span class="badge danger">失败</span></div><div class="hint" style="color:var(--danger)">${esc(r.error)}</div></div>`;
    const d = r.data || {};
    let body = '';
    if (r.op === 'loudness') {
      body = `<div class="ff-kv"><b>Integrated</b><span>${d.integrated_lufs} LUFS</span><b>True Peak</b><span>${d.true_peak_db} dBFS</span><b>LRA</b><span>${d.lra_lu} LU（${d.lra_low_lufs} ~ ${d.lra_high_lufs} LUFS）</span><b>Threshold</b><span>${d.threshold_lufs} LUFS</span></div>`;
    } else if (r.op === 'volumedetect') {
      body = `<div class="ff-kv"><b>平均电平</b><span>${d.mean_db} dB</span><b>最大电平</b><span>${d.max_db} dB</span><b>采样数</b><span>${d.samples == null ? '—' : d.samples}</span></div>`;
    } else if (r.op === 'astats') {
      const rows = [['峰值 Peak', d.peak_db, 'dB'], ['RMS', d.rms_db, 'dB'], ['RMS 峰值', d.rms_peak_db, 'dB'], ['RMS 波谷', d.rms_trough_db, 'dB'], ['峰值因数 Crest', d.crest_factor_db, 'dB'], ['平顶因数 Flat', d.flat_factor, ''], ['直流偏移 DC', d.dc_offset, ''], ['噪声底', d.noise_floor_db, 'dB'], ['熵 Entropy', d.entropy, ''], ['样本数', d.samples, '']].filter((x) => x[1] != null);
      body = `<div class="ff-kv">` + rows.map(([k, v, u]) => `<b>${esc(k)}</b><span>${esc(String(v))}${u ? ' ' + u : ''}</span>`).join('') + `</div>`;
    } else if (r.op === 'silencedetect') {
      const sil = d.silences || [];
      body = `<div class="card-sub">阈值 ${d.threshold_db} dB · 最短 ${d.min_dur} s · 检测到 <b>${d.count || 0}</b> 段静音</div>` + (sil.length ? `<div class="ff-sil-list">` + sil.slice(0, 30).map((s) => `<span class="badge">${Number(s.start).toFixed(2)}–${s.end == null ? '末尾' : Number(s.end).toFixed(2)} s（${s.duration == null ? '…' : Number(s.duration).toFixed(2)} s）</span>`).join(' ') + `</div>` : '');
    } else if (r.op === 'spectrum' || r.op === 'waves') {
      body = `<div class="ff-an-img-wrap"><img class="ff-an-img" src="${d.image || ''}" alt="${esc(r.label || r.op)}" width="${d.width || 0}" height="${d.height || 0}"></div>
        <div class="card-sub">${d.width}×${d.height} px · ${fmtBytes(d.bytes || 0)}</div>
        <div class="card-row"><button class="btn sm" data-act="ff-an-download" data-idx="${idx}">${ic('download')}下载 PNG（${esc(r.op)}.png）</button></div>`;
    } else {
      body = `<pre class="ff-pre">${esc(JSON.stringify(d, null, 1))}</pre>`;
    }
    return `<div class="ff-an-item" data-ff-an="${esc(r.op || '')}"><div class="card-title" style="font-size:12px">${esc(r.label || r.op || '')} <span class="badge">${r.ms != null ? r.ms + ' ms' : ''}</span></div>${body}</div>`;
  }
  async function runFfOp(spec, obj) {
    const cur = state.audio.current; if (!cur) { toast('请先选择音频素材', 'err'); return null; }
    setStatus(`正在用 FFmpeg 处理：${spec.label}…`);
    try {
      const res = await apiPost('/api/audio/ffmpeg-process', { audioId: cur.id, name: `${String(cur.name || 'audio').replace(/\.[^.]+$/, '')}_ff_${spec.id}`, ops: [{ op: spec.id, ...(obj || {}) }] });
      pushToRecent(res); state.audio.current = res; state.audio.analysis = null; state.audio.ffAn = null;
      state.audio.sel = null; state.audio.env = []; state.audio.draw = [];
      if (state.ui.side === 'audio') renderSide();
      const inf = (res.ffmpeg && res.ffmpeg[0]) || {};
      const flt = (inf.filters && inf.filters.length) ? ` · ${String(inf.filters[0]).slice(0, 90)}` : '';
      toast(`FFmpeg 处理完成：${spec.label}（${Number(res.duration || 0).toFixed(2)} s）`, 'ok');
      setStatus(`FFmpeg 处理完成：${spec.label}${flt}`);
      return res;
    } catch (e) { toast('FFmpeg 处理失败：' + ((e && e.message) || e), 'err'); setStatus('FFmpeg 处理失败'); return null; }
  }
  function startFfOp(opId) {
    const cur = state.audio.current; if (!cur) { toast('请先选择音频素材', 'err'); return; }
    const spec = ffOpSpec(opId); if (!spec) { toast('FFmpeg 滤镜目录尚未加载，请稍候重试', 'err'); ensureFfCatalog(); return; }
    if (spec.disabled) { toast(`「${spec.label}」已停用：${spec.reason || '当前 FFmpeg 构建不可用'}`, 'err'); setStatus(`FFmpeg 滤镜已停用：${spec.label}`); return; }
    if (!spec.params || !spec.params.length) { runFfOp(spec, {}); return; }
    const rows = spec.params.map((p) => {
      if (p.type === 'select') return `<div class="form-row"><label>${esc(p.label)}</label><select id="ff_${esc(p.key)}">${(p.options || []).map((o) => `<option value="${esc(o.v)}" ${String(o.v) === String(p.def) ? 'selected' : ''}>${esc(o.l)}</option>`).join('')}</select></div>`;
      if (p.type === 'bands') {
        const freqs = p.freqs || [], defs = p.def || [];
        const bands = freqs.map((f, i) => `<div class="ff-band-row"><span class="ff-band-f">${f >= 1000 ? (f % 1000 === 0 ? (f / 1000) + 'k' : (f / 1000).toFixed(1) + 'k') : f}</span><input type="range" data-ff-band="${esc(p.key)}" data-idx="${i}" min="${p.min}" max="${p.max}" step="${p.step || 0.5}" value="${defs[i] || 0}" title="${f} Hz"><span class="ff-band-v" data-ff-band-v="${esc(p.key)}_${i}">${Number(defs[i] || 0).toFixed(1)}</span></div>`).join('');
        const names = { flat: '平直', pop: '流行', rock: '摇滚', vocal: '人声', bass: '低音', treble: '高音' };
        const presetBtns = Object.keys(FF_EQ_PRESETS).map((k) => `<button type="button" class="btn sm ghost" data-ff-eq-preset="${k}">${names[k] || k}</button>`).join('');
        return `<div class="form-row ff-bands-row"><label>${esc(p.label)}</label><div class="ff-bands" data-ff-bands="${esc(p.key)}">${bands}</div><div class="btn-row" style="margin:6px 0 0">${presetBtns}</div></div>`;
      }
      return `<div class="form-row"><label>${esc(p.label)}</label><input id="ff_${esc(p.key)}" type="number" step="${p.step != null ? p.step : 'any'}" ${p.min != null ? `min="${p.min}"` : ''} ${p.max != null ? `max="${p.max}"` : ''} value="${p.def}"></div>`;
    }).join('');
    const m = openModal(`${spec.label} · ${cur.name || ''}`, `${rows}<div class="hint" style="margin-top:6px">${esc(spec.desc || '')}${spec.stereo ? ' · 单声道素材会自动转为立体声处理' : ''}${spec.require_multi ? ' · 需要立体声 / 多声道素材' : ''}<br>当前素材 ${Number(cur.duration || 0).toFixed(2)} s · ${Number(cur.channels) || 1} 声道。处理由 FFmpeg 完成并生成新素材（原素材保留）。</div><div class="btn-row" style="justify-content:flex-end;margin-bottom:0"><button class="btn" data-modal-close>取消</button><button class="btn primary" data-modal-go id="ffGo">应用</button></div>`);
    m.root.querySelectorAll('[data-ff-band]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const el = m.root.querySelector(`[data-ff-band-v="${inp.dataset.ffBand}_${inp.dataset.idx}"]`);
        if (el) el.textContent = Number(inp.value).toFixed(1);
      });
    });
    m.root.querySelectorAll('[data-ff-eq-preset]').forEach((b) => {
      b.addEventListener('click', () => {
        const arr = FF_EQ_PRESETS[b.dataset.ffEqPreset] || [];
        m.root.querySelectorAll('[data-ff-band]').forEach((inp) => {
          const i = Number(inp.dataset.idx) || 0;
          inp.value = String(arr[i] || 0);
          const el = m.root.querySelector(`[data-ff-band-v="${inp.dataset.ffBand}_${inp.dataset.idx}"]`);
          if (el) el.textContent = Number(inp.value).toFixed(1);
        });
      });
    });
    $('#ffGo', m.root).onclick = async () => {
      const obj = {};
      for (const p of spec.params) {
        if (p.type === 'bands') {
          const arr = [];
          m.root.querySelectorAll(`[data-ff-band="${p.key}"]`).forEach((inp) => arr.push(Number(inp.value)));
          obj[p.key] = arr; continue;
        }
        const el = m.root.querySelector('#ff_' + p.key); if (!el) continue;
        if (p.type === 'select') { obj[p.key] = String(el.value); continue; }
        const v = Number(String(el.value).trim());
        if (!Number.isFinite(v)) { toast(`参数「${p.label}」不是有效数字`, 'err'); return; }
        obj[p.key] = v;
      }
      m.close();
      await runFfOp(spec, obj);
    };
  }
  async function runFfAnalyze(ids) {
    const cur = state.audio.current; if (!cur) { toast('请先选择音频素材', 'err'); return null; }
    let list = (Array.isArray(ids) ? ids : (ids ? [ids] : [])).filter(Boolean);
    if (!list.length) {
      const ff = state.library.ff || await ensureFfCatalog();
      list = ((ff && ff.analysis) || []).map((a) => a.id);
    }
    if (!list.length) { toast('FFmpeg 分析目录尚未加载', 'err'); return null; }
    setStatus(`正在运行 FFmpeg 分析（${list.length} 项）…`);
    try {
      const res = await apiPost('/api/audio/ffmpeg-analyze', { audioId: cur.id, ops: list.map((op) => ({ op })) });
      state.audio.ffAn = { forId: cur.id, results: res.results || [] };
      if (state.ui.side === 'audio') renderSide();
      const bad = (res.results || []).filter((r) => r.error).length;
      toast(`FFmpeg 分析完成：${(res.results || []).length} 项${bad ? `（${bad} 项失败）` : ''}`, bad ? 'err' : 'ok');
      setStatus('FFmpeg 分析完成');
      return res;
    } catch (e) { toast('FFmpeg 分析失败：' + ((e && e.message) || e), 'err'); setStatus('FFmpeg 分析失败'); return null; }
  }
  function downloadFfAnImage(idx) {
    const fa = state.audio.ffAn; const r = fa && fa.results && fa.results[idx];
    if (!r || !r.data || !r.data.image) { toast('没有可下载的图像', 'err'); return; }
    const fname = `${r.op || 'ffmpeg'}_${(state.audio.current && state.audio.current.id) || 'audio'}.png`;
    fetch(r.data.image).then((x) => x.blob()).then((b) => { downloadBlob(fname, b); toast('已下载 PNG 图像', 'ok'); }).catch((e) => toast('下载失败：' + ((e && e.message) || e), 'err'));
  }
  async function ffExportDialog() {
    const cur = state.audio.current; if (!cur) { toast('请先选择音频素材', 'err'); return; }
    const ff = state.library.ff || await ensureFfCatalog();
    if (!ff) { toast('FFmpeg 目录尚未加载', 'err'); return; }
    const fmts = ff.formats || [], srs = ff.sampleRates || [44100];
    const qLabel = { low: '低 / 快速', standard: '标准', high: '高', best: '最佳' };
    const grpOrder = [], grpMap = {};
    for (const f of fmts) { const g = f.group || '其它格式'; if (!grpMap[g]) { grpMap[g] = []; grpOrder.push(g); } grpMap[g].push(f); }
    const fmtOpts = grpOrder.map((g) => `<optgroup label="${esc(g)}">` + grpMap[g].map((f) => `<option value="${esc(f.id)}">${esc(f.label)}${f.label.includes('.' + f.ext) ? '' : `（.${esc(f.ext)}）`}</option>`).join('') + '</optgroup>').join('');
    const m = openModal(`FFmpeg 转码导出 · ${cur.name || ''}`, `
      <div class="form-row"><label>导出格式（${fmts.length} 种 · ${grpOrder.length} 类）</label><select id="ffExpFmt">${fmtOpts}</select></div>
      <div class="form-row"><label>编码质量</label><select id="ffExpQ">${Object.keys(qLabel).map((q) => `<option value="${q}" ${q === 'high' ? 'selected' : ''}>${qLabel[q]}</option>`).join('')}</select></div>
      <div class="form-row"><label>采样率</label><select id="ffExpSr"><option value="0">自动（保持源 44100 Hz）</option>${srs.map((x) => `<option value="${x}">${x} Hz</option>`).join('')}</select></div>
      <div class="form-row"><label>声道</label><select id="ffExpCh"><option value="0">自动（保持源声道数）</option><option value="1">单声道（1）</option><option value="2">立体声（2）</option></select></div>
      <label class="check-line"><input type="checkbox" id="ffExpLoud"><span>同时做 EBU R128 响度标准化（-16 LUFS / -1.5 dBTP）</span></label>
      <div class="hint" id="ffExpHint"></div>
      <div class="hint">当前素材：${esc(cur.name || '')} · ${Number(cur.duration || 0).toFixed(2)} s · ${cur.sr || 44100} Hz · ${Number(cur.channels) || 1} 声道。支持 ${fmts.length} 种格式；导出文件保存在 work/exports/ 并可直接下载。</div>
      <div class="btn-row" style="justify-content:flex-end;margin-bottom:0"><button class="btn" data-modal-close>取消</button><button class="btn primary" data-modal-go id="ffExpGo">开始转码</button></div>`);
    const fmtSel = $('#ffExpFmt', m.root), qSel = $('#ffExpQ', m.root), hint = $('#ffExpHint', m.root), srSel = $('#ffExpSr', m.root);
    const upd = () => {
      const f = fmts.find((x) => x.id === fmtSel.value);
      if (srSel) {
        for (const o of [...srSel.options]) {
          const v = Number(o.value);
          o.disabled = v !== 0 && !!(f && f.sr && f.sr.length && !f.sr.includes(v));
        }
        if (srSel.selectedOptions[0] && srSel.selectedOptions[0].disabled) srSel.value = '0';
      }
      if (!hint) return;
      if (!f) { hint.textContent = ''; return; }
      const ql = f.qualityLabels || {};
      const parts = [
        (f.lossy ? '有损' : '无损') + (f.encoder ? ' · 编码器 ' + f.encoder : '') + ' · 质量档位：' + ['low', 'standard', 'high', 'best'].map((k) => qLabel[k] + '=' + (ql[k] || '默认')).join(' / '),
        (f.sr && f.sr.length) ? '采样率仅支持 ' + f.sr.join(' / ') + ' Hz（自动档选源采样率或合规档）' : '采样率自动保持源采样率（可选 7 档）',
        (f.ch && f.ch.length) ? '声道仅支持 ' + f.ch.map((x) => (x === 1 ? '单声道' : x === 2 ? '立体声' : x + ' 声道')).join(' / ') + '（自动档按编码器要求处理）' : '声道支持单声道 / 立体声（自动保持源声道）',
      ];
      if (f.note) parts.push(f.note);
      hint.textContent = parts.join('。') + '。';
    };
    if (fmtSel) fmtSel.onchange = upd;
    upd();
    $('#ffExpGo', m.root).onclick = async () => {
      const body = { audioId: cur.id, format: fmtSel.value, quality: qSel.value, sr: Number($('#ffExpSr', m.root).value) || 0, channels: Number($('#ffExpCh', m.root).value) || 0, loudnorm: !!$('#ffExpLoud', m.root).checked };
      const btn = $('#ffExpGo', m.root); if (btn) btn.disabled = true;
      setStatus('正在用 FFmpeg 转码导出…');
      try {
        const res = await apiPost('/api/audio/ffmpeg-export', body);
        state.audio.ffExport = res;
        m.close();
        if (state.ui.side === 'audio') renderSide();
        toast(`FFmpeg 导出完成：${res.label}（${fmtBytes(res.size || 0)}）`, 'ok');
        setStatus(`FFmpeg 导出完成：${res.filename}`);
        try { triggerDownload(res.url, res.filename); } catch (e) { /* noop */ }
      } catch (e) { if (btn) btn.disabled = false; toast('导出失败：' + ((e && e.message) || e), 'err'); setStatus('FFmpeg 导出失败'); }
    };
  }
  async function setEngineDevice(dev, warm) {
    const res = await apiPost('/api/engine/device', { device: dev || 'auto', warm: !!warm });
    state.library.hardware = res.hardware || state.library.hardware;
    await refreshHealth(true);
    return res;
  }
  async function analyzeCurrentAudio() {
    const cur = state.audio.current; if (!cur) { toast('请先选择音频素材', 'err'); return; }
    setStatus('正在分析音频…');
    try {
      const res = await apiPost('/api/audio/analyze', { audioId: cur.id });
      state.audio.analysis = { forId: cur.id, data: res };
      if (state.ui.side === 'audio') renderSide();
      setStatus('分析完成');
    } catch (e) { toast('分析失败：' + (e.message || e), 'err'); }
  }
  function drawAudioPeaks() {
    const cv = document.getElementById('auPeaks'); if (!cv) return;
    const cur = state.audio.current;
    const W = Math.max(180, Math.round(cv.clientWidth || 276));
    const H = 96;
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#14171c'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fillRect(0, H / 2, W, 1);
    const dur = cur ? Math.max(0.01, Number(cur.duration) || 0) : 0;
    const tToX = (t) => clamp(t / dur, 0, 1) * W;
    // 选区
    const sel = state.audio.sel;
    if (sel && dur && cur) {
      const x0 = tToX(sel.start), x1 = tToX(sel.end);
      ctx.fillStyle = 'rgba(91,141,239,0.24)'; ctx.fillRect(x0, 0, Math.max(1, x1 - x0), H);
      ctx.fillStyle = '#5b8def'; ctx.fillRect(x0, 0, 1, H); ctx.fillRect(Math.max(0, x1 - 1), 0, 1, H);
    }
    // 峰值波形
    const peaks = cur && cur.peaks;
    if (peaks && peaks.length) {
      ctx.fillStyle = '#5fa8d3';
      for (let x = 0; x < W; x++) {
        const idx = Math.min(peaks.length - 1, Math.floor(x / W * peaks.length));
        const a = Math.max(0.7, Number(peaks[idx]) * (H / 2 - 5));
        ctx.fillRect(x, H / 2 - a, 1, a * 2);
      }
    }
    // 包络曲线（绿色，折点可直接拖动）
    const env = state.audio.env || [];
    if (env.length && dur && cur) {
      const yOf = (g) => H - clamp(g / 2, 0, 1) * H;
      ctx.strokeStyle = '#6fd0a0'; ctx.lineWidth = 1.6; ctx.beginPath();
      ctx.moveTo(0, yOf(env[0][1]));
      for (const p of env) ctx.lineTo(tToX(p[0]), yOf(p[1]));
      ctx.lineTo(W, yOf(env[env.length - 1][1]));
      ctx.stroke();
      for (const p of env) {
        ctx.beginPath(); ctx.arc(tToX(p[0]), yOf(p[1]), 3.2, 0, Math.PI * 2);
        ctx.fillStyle = '#6fd0a0'; ctx.fill(); ctx.strokeStyle = '#0e1a14'; ctx.lineWidth = 1; ctx.stroke();
      }
      ctx.fillStyle = 'rgba(111,208,160,0.85)'; ctx.font = '9px monospace'; ctx.fillText('ENV', 4, 11);
    }
    // 手绘幅度曲线（橙色）
    const dw = state.audio.draw || [];
    if (dw.length && dur && cur) {
      const yOf = (a) => H - clamp(a, 0, 1) * (H - 4) - 2;
      ctx.strokeStyle = '#e6a15a'; ctx.lineWidth = 1.6; ctx.beginPath();
      ctx.moveTo(0, yOf(dw[0][1]));
      for (const p of dw) ctx.lineTo(tToX(p[0]), yOf(p[1]));
      ctx.lineTo(W, yOf(dw[dw.length - 1][1]));
      ctx.stroke();
      for (const p of dw) { ctx.beginPath(); ctx.arc(tToX(p[0]), yOf(p[1]), 2.2, 0, Math.PI * 2); ctx.fillStyle = '#e6a15a'; ctx.fill(); }
      ctx.fillStyle = 'rgba(230,161,90,0.85)'; ctx.font = '9px monospace'; ctx.fillText('DRAW', 4, H - 4);
    }
    if (cur && dur > 0) {
      // v0.11：播放头标记（Shift+点击波形 可定位）+ 素材总时长
      const hs = clamp(headSec(), 0, dur);
      const hx = Math.round(tToX(hs)) + 0.5;
      ctx.fillStyle = '#f0b35a'; ctx.fillRect(hx, 0, 1, H);
      ctx.beginPath(); ctx.moveTo(hx - 4, 0); ctx.lineTo(hx + 4, 0); ctx.lineTo(hx, 6); ctx.closePath(); ctx.fill();
      ctx.font = '9px monospace'; ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillText(dur.toFixed(2) + ' s', W - 4, 10); ctx.textAlign = 'left';
    }
    if (!cur) { ctx.fillStyle = '#646c79'; ctx.font = '11px sans-serif'; ctx.fillText('没有音频素材', 12, H / 2 + 4); }
    updateWaveInfo();
  }

  // ------------------------------------------------------------------ 转录
  function notesFromTranscribe(result) {
    const bpm = clamp(Math.round(Number(result.bpm) || state.bpm), 40, 220);
    const notes = (result.notes || []).slice(0, MAX_NOTES).map((n) => ({
      start: Math.max(0, round3((Number(n.start) || 0) * bpm / 60)),
      dur: Math.max(0.06, round3(Math.max(0.06, Number(n.dur) || 0.1) * bpm / 60)),
      pitch: clamp(Math.round(Number(n.pitch) || 60), MIN_PITCH, MAX_PITCH),
      vel: clamp(Math.round(Number(n.vel) || 100), 1, 127),
      lyric: String(n.lyric == null ? '' : n.lyric).slice(0, 12),
    }));
    return { bpm, notes };
  }
  async function startTranscribe() {
    const tr = state.transcribe;
    if (tr.mode === 'vc') return startVoiceChange();
    if (tr.running) return;
    if (!tr.file) { toast('请先选择人声文件', 'err'); return; }
    const nativeSrc = !!(tr.file && tr.file.path);
    tr.running = true; tr.error = null; tr.result = null; tr.jobId = null; tr.progress = 0; tr.stage = nativeSrc ? '读取音频' : '上传音频';
    const token = ++trToken;
    if (state.ui.side === 'transcribe') renderSide();
    setStatus((nativeSrc ? '正在读取并转录：' : '正在上传并转录：') + tr.file.name);
    try {
      let res;
      if (nativeSrc) {
        // 桌面端：直接告诉后端本机路径（原生对话框 / 拖放），不再经网页上传
        res = await apiPost('/api/transcribe-path', { path: tr.file.path, makeMusic: !!tr.makeMusic });
      } else {
        const fd = new FormData();
        fd.append('file', tr.file, tr.file.name);
        fd.append('makeMusic', tr.makeMusic ? 'true' : 'false');
        res = await api('/api/transcribe', { method: 'POST', body: fd });
      }
      if (token !== trToken) return;
      tr.jobId = res.job_id;
      while (token === trToken) {
        await sleep(500);
        if (token !== trToken) return;
        let j;
        try { j = await apiGet(`/api/jobs/${res.job_id}`); } catch (e) { continue; }
        if (token !== trToken) return;
        if (j.status === 'running' || j.status === 'queued') {
          tr.progress = j.progress || 0; tr.stage = j.stage || '';
          const p = document.getElementById('trProg'); if (p) p.style.width = `${Math.round(tr.progress * 100)}%`;
          const s = document.getElementById('trStage'); if (s) s.textContent = `${tr.stage} · ${Math.round(tr.progress * 100)}%`;
          setStatus(`转录中：${tr.stage} · ${Math.round(tr.progress * 100)}%`);
          continue;
        }
        if (j.status === 'done') {
          tr.running = false; tr.progress = 1; tr.result = j.result || null; tr.stage = '完成';
          if (state.ui.side === 'transcribe') renderSide();
          const n = tr.result ? tr.result.notes.length : 0;
          setStatus(`转录完成：${n} 个音符 · ${Math.round(tr.result ? tr.result.bpm : state.bpm)} BPM`);
          toast(`转录完成：识别到 ${n} 个音符与拼音`, 'ok');
          return;
        }
        tr.running = false; tr.error = j.error || j.stage || '转录失败';
        if (state.ui.side === 'transcribe') renderSide();
        toast('转录失败：' + tr.error, 'err'); setStatus('转录失败：' + tr.error);
        return;
      }
    } catch (e) {
      if (token !== trToken) return;
      tr.running = false; tr.error = e.message || String(e);
      if (state.ui.side === 'transcribe') renderSide();
      toast('转录失败：' + tr.error, 'err');
    }
  }
  // 干声直接换声：不走 MIDI / 歌词识别，直接以原演唱（音高 / 节奏 / 咬字）换成目标音色
  async function startVoiceChange() {
    const tr = state.transcribe;
    if (tr.running) return;
    if (!tr.file) { toast('请先选择干声文件', 'err'); return; }
    const models = state.library.models || [];
    if (!models.length) { toast('还没有可用音色模型，请先训练或导入模型', 'err'); return; }
    const modelId = tr.modelId || models[0].id;
    const nativeSrc = !!(tr.file && tr.file.path);
    tr.running = true; tr.error = null; tr.vcResult = null; tr.jobId = null; tr.progress = 0;
    tr.stage = nativeSrc ? '读取干声' : '上传干声';
    const token = ++trToken;
    if (state.ui.side === 'transcribe') renderSide();
    setStatus((nativeSrc ? '正在读取干声并换声：' : '正在上传干声并换声：') + tr.file.name);
    try {
      let res;
      if (nativeSrc) {
        res = await apiPost('/api/voice-convert-path', {
          path: tr.file.path, modelId, tran: Number(tr.tran) || 0, noiceScale: Number(tr.noiceScale) || 0,
        });
      } else {
        const fd = new FormData();
        fd.append('file', tr.file, tr.file.name);
        fd.append('modelId', modelId);
        fd.append('tran', String(Number(tr.tran) || 0));
        fd.append('noiceScale', String(Number(tr.noiceScale) || 0));
        res = await api('/api/voice-convert', { method: 'POST', body: fd });
      }
      if (token !== trToken) return;
      tr.jobId = res.job_id;
      while (token === trToken) {
        await sleep(500);
        if (token !== trToken) return;
        let j;
        try { j = await apiGet(`/api/jobs/${res.job_id}`); } catch (e) { continue; }
        if (token !== trToken) return;
        if (j.status === 'running' || j.status === 'queued') {
          tr.progress = j.progress || 0; tr.stage = j.stage || '';
          const p = document.getElementById('trProg'); if (p) p.style.width = `${Math.round(tr.progress * 100)}%`;
          const s = document.getElementById('trStage'); if (s) s.textContent = `${tr.stage} · ${Math.round(tr.progress * 100)}%`;
          setStatus(`换声中：${tr.stage} · ${Math.round(tr.progress * 100)}%`);
          continue;
        }
        if (j.status === 'done') {
          tr.running = false; tr.progress = 1; tr.stage = '完成'; tr.vcResult = j.result || null;
          if (state.ui.side === 'transcribe') renderSide();
          const d = tr.vcResult ? Number(tr.vcResult.duration || 0) : 0;
          setStatus(`换声完成：${d.toFixed(1)} s · ${(tr.vcResult && (tr.vcResult.modelName || tr.vcResult.modelId)) || modelId}`);
          toast('换声完成，可试听或添加为新音频轨', 'ok');
          return;
        }
        tr.running = false; tr.error = j.error || j.stage || '换声失败';
        if (state.ui.side === 'transcribe') renderSide();
        toast('换声失败：' + tr.error, 'err'); setStatus('换声失败：' + tr.error);
        return;
      }
    } catch (e) {
      if (token !== trToken) return;
      tr.running = false; tr.error = e.message || String(e);
      if (state.ui.side === 'transcribe') renderSide();
      toast('换声失败：' + tr.error, 'err');
    }
  }
  // 把换声结果加为音频轨（后端已登记素材库；asset 缺失时按任务路径补登记）
  async function addVoiceChangeResult() {
    const tr = state.transcribe;
    const r = tr.vcResult;
    if (!r || !r.url) { toast('还没有换声结果', 'err'); return; }
    let meta = r.asset || null;
    if (!meta) {
      const m = /\/api\/jobs\/([a-f0-9]+)\//.exec(r.url);
      if (!m) { toast('换声结果地址无效', 'err'); return; }
      try {
        meta = await apiPost('/api/audio/from-path', { path: `work/jobs/${m[1]}/vocal.wav`, name: '换声人声' });
      } catch (e) { toast('添加换声结果失败：' + (e.message || e), 'err'); return; }
    }
    pushToRecent(meta);
    const t = addAudioTrack(meta, '换声人声');
    if (t) { markDirty(); toast(`已添加音频轨「${t.name}」`, 'ok'); }
  }
  function applyTranscribe(mode) {
    const tr = state.transcribe, r = tr.result;
    if (!r || !r.notes || !r.notes.length) { toast('没有可填入的音符', 'err'); return; }
    const conv = notesFromTranscribe(r);
    if (mode === 'replace' && !activeVocal()) { toast('请先选中一个人声轨，再填入', 'err'); return; }
    if (mode !== 'replace' && state.tracks.length >= MAX_TRACKS) { toast(`轨道已达上限 ${MAX_TRACKS}`, 'err'); return; }
    const before = app.snapshot();
    if (state.transport.playing || state.transport.recording) stopTransport();
    state.bpm = conv.bpm;
    const syncBpm = () => { const el = $('#inpBpm'); if (el) el.value = state.bpm; };
    // 转录音符通常从歌曲第一句才开始（前面是间奏），自动滚到首个音符，
    // 否则钢琴卷帘 / 编排区停在 0 拍看起来像“空的”。
    const firstBeat = conv.notes.length ? Math.min(...conv.notes.map((n) => Number(n.start) || 0)) : 0;
    const firstPitch = conv.notes.length ? Math.round(conv.notes.reduce((a, n) => a + (Number(n.pitch) || 60), 0) / conv.notes.length) : 60;
    const focusFirstNote = () => {
      state.playhead = Math.max(0, firstBeat);
      if (editor) {
        state.scrollX = Math.max(0, editor.KEY_W + state.playhead * state.pxPerBeat - 80);
        editor.scrollToPitchCenter(firstPitch);
        editor.clampScroll();
      }
      if (timeline) timeline.syncScroll();
      syncScrollUI();
      updateInfo();
    };
    if (mode === 'replace') {
      const t = activeVocal();
      t.notes = conv.notes.map((n) => ({ id: state.nextNoteId++, ...n }));
      t.breaths = [];
      state.selection = new Set();
      syncBpm(); app.pushUndoSnapshot(before); markDirty(); refreshInspector(); focusFirstNote(); redrawAll();
      toast(`已填入当前人声轨「${t.name}」：${t.notes.length} 个音符（BPM ${state.bpm}）`, 'ok');
    } else {
      const t = addVocalTrack({ name: '转录人声', notes: [] });
      if (!t) return;
      t.notes = conv.notes.map((n) => ({ id: state.nextNoteId++, ...n }));
      t.breaths = []; state.selection = new Set();
      syncBpm(); app.pushUndoSnapshot(before); markDirty(); refreshInspector(); focusFirstNote(); if (editor) { editor.clampScroll(); editor.redraw(); } redrawAll();
      toast(`已新建人声轨「${t.name}」：${t.notes.length} 个音符（BPM ${state.bpm}）`, 'ok');
    }
  }
  async function addTranscribeMusic() {
    const r = state.transcribe.result;
    if (!r || !r.music || !r.music.url) { toast('本次转录没有生成伴奏', 'err'); return; }
    const m = /\/api\/jobs\/([a-f0-9]+)\//.exec(r.music.url);
    if (!m) { toast('伴奏地址无效', 'err'); return; }
    try {
      const rel = `work/jobs/${m[1]}/music.wav`;
      const meta = await apiPost('/api/audio/from-path', { path: rel, name: '转录伴奏' });
      pushToRecent(meta);
      const t = addAudioTrack(meta, '转录伴奏');
      if (t) { markDirty(); toast('已添加伴奏轨：转录伴奏（与转录人声按 BPM 对齐）', 'ok'); }
    } catch (e) { toast('添加伴奏失败：' + (e.message || e), 'err'); }
  }
  function playTranscribeMusic() {
    const r = state.transcribe.result;
    if (!r || !r.music || !r.music.url) return;
    if (state.transport.playing) { stopTransport(); return; }
    AudioEngine.unlock();
    state.transport.recording = false; state.transport.playing = true; state.transport.mode = 'audio'; state.transport.startBeat = 0;
    state.playhead = 0;
    AudioEngine.playAudio(r.music.url, state.bpm, 0, onPlayTick, onPlayEnd, { volume: 1 });
    updateTransportUI(); setStatus('试听转录生成的伴奏');
  }

  // ------------------------------------------------------------------ 训练
  async function loadTrainInfo(force) {
    if (state.trainInfo && !force) return;
    try {
      const info = await apiGet('/api/train/info');
      state.trainInfo = info || {};
      const f = state.trainForm, d = (info && info.defaults) || {};
      if (!f.datasetDir) f.datasetDir = d.datasetDir || '';
      if (!f.name) f.name = d.name || 'myvoice';
      if (!f.steps) f.steps = d.steps || 1000;
      if (!f.batchSize) f.batchSize = d.batchSize || 4;
      if (state.ui.side === 'train') renderSide();
    } catch (e) {
      state.trainInfo = { error: e.message || String(e), exps: [], tips: [], defaults: {} };
      if (state.ui.side === 'train') renderSide();
    }
  }
  function trainJobHtml() {
    const tj = state.train;
    if (!tj.jobId && !tj.lastExport) return '';
    const pct = Math.round(clamp(Number(tj.progress) || 0, 0, 1) * 100);
    const running = tj.running;
    let h = `<div class="progress"><i id="trainProg" style="width:${pct}%"></i></div>`;
    let st = '';
    if (running) st = `训练中 · ${esc(tj.stage || '准备中')} · ${pct}%`;
    else if (tj.status === 'done') st = '训练完成';
    else if (tj.status === 'cancelled' || tj.status === 'canceled' || tj.status === 'cancel') st = '训练已取消（已保存的权重仍可导出）';
    else if (tj.status === 'error') st = '训练失败：' + esc(tj.error || tj.stage || '未知错误');
    else st = esc(tj.stage || '');
    h += `<div class="hint" id="trainStatusText" style="${tj.status === 'error' ? 'color:var(--danger)' : ''}">${st}</div>`;
    if (tj.result) {
      const cps = (tj.result.checkpoints || []).join('、') || '无';
      h += `<div class="card-sub">实验目录：${esc(tj.result.expDir || '')} · 已保存检查点：${esc(cps)}</div>`;
      if (tj.status === 'done' && !running) h += `<div class="card-row"><button class="btn sm primary" data-act="train-export" data-exp="${esc(tj.result.expName || tj.exp || '')}">${ic('download')}安装并导出 .PLNP</button></div>`;
    }
    if (tj.log) h += `<div class="log-box" id="trainLog">${esc(tj.log)}</div>`;
    if (tj.lastExport) {
      const le = tj.lastExport;
      if (le.savedTo) {
        h += `<div class="saved-path" style="margin-top:6px">已保存到：${esc(le.savedTo)}</div><div class="card-row"><button class="btn sm ghost" data-act="reveal" data-id="${esc(le.savedTo)}">${ic('folder')}在资源管理器中显示</button></div>`;
      } else {
        h += `<a class="dl-item" href="${esc(le.plnpUrl)}" download="${esc(le.filename || '')}" style="margin-top:6px"><span>${ic('download')} ${esc(le.modelName)}.PLNP</span><small>点击下载</small></a>`;
      }
    }
    return h;
  }
  function updateTrainJobBox() {
    const box = $('#trainJobBox');
    if (box) { box.innerHTML = trainJobHtml(); const log = $('#trainLog'); if (log) log.scrollTop = log.scrollHeight; }
    const bs = $('#btnTrainStart'), bc = $('#btnTrainCancel');
    if (bs) bs.disabled = !!state.train.running;
    if (bc) bc.disabled = !state.train.running;
  }
  async function startTrain() {
    const tf = state.trainForm;
    const name = String(tf.name || '').trim(), datasetDir = String(tf.datasetDir || '').trim();
    if (!name) { toast('请填写实验名称', 'err'); return; }
    if (!datasetDir) { toast('请选择数据集目录（点「选择…」或把文件夹拖进窗口）', 'err'); return; }
    if (state.train.running) { toast('已有训练任务在运行，请等待完成或取消'); return; }
    const body = { name, datasetDir, steps: Math.max(1, Math.min(200000, Math.round(Number(tf.steps) || 1000))), batchSize: Math.max(1, Math.min(32, Math.round(Number(tf.batchSize) || 4))), preprocessOnly: !!tf.preprocessOnly };
    try {
      const res = await apiPost('/api/train/start', body);
      const token = ++trainToken;
      state.train = { jobId: res.job_id, running: true, exp: '', status: 'queued', stage: '排队中', progress: 0, log: '', error: null, result: null, lastExport: state.train.lastExport };
      updateTrainJobBox();
      setStatus('训练任务已启动：' + name);
      toast('训练任务已启动', 'ok');
      pollTrain(res.job_id, token);
    } catch (e) { toast('启动训练失败：' + (e.message || e), 'err'); }
  }
  async function pollTrain(jobId, token) {
    while (token === trainToken) {
      await sleep(1200);
      if (token !== trainToken) return;
      let j;
      try { j = await apiGet(`/api/train/jobs/${jobId}`); } catch (e) { continue; }
      if (token !== trainToken) return;
      const tj = state.train;
      tj.exp = j.exp || tj.exp; tj.status = j.status || tj.status; tj.stage = j.stage || ''; tj.progress = j.progress || 0;
      tj.log = j.log || tj.log; tj.error = j.error || null; tj.result = j.result || tj.result;
      const active = j.status === 'queued' || j.status === 'running';
      tj.running = active;
      if (state.ui.side === 'train') updateTrainJobBox();
      if (active) { setStatus(`训练中：${tj.stage} · ${Math.round((tj.progress || 0) * 100)}%`); continue; }
      if (tj.status === 'done') { setStatus('训练完成，可安装并导出 .PLNP'); toast('训练完成，可点击「安装并导出 .PLNP」', 'ok'); }
      else if (tj.status === 'error') { setStatus('训练失败：' + (tj.error || '')); toast('训练失败：' + (tj.error || '未知错误'), 'err'); }
      else { setStatus('训练已取消'); toast('训练已取消（已保存的权重仍可导出）'); }
      await loadTrainInfo(true);
      return;
    }
  }
  async function cancelTrain() {
    const tj = state.train;
    if (!tj.jobId || !tj.running) return;
    try { await apiPost(`/api/train/jobs/${tj.jobId}/cancel`, {}); toast('已请求取消训练，等待进程结束…'); }
    catch (e) { toast('取消失败：' + (e.message || e), 'err'); }
  }
  async function exportExp(exp, btn) {
    if (!exp) { toast('缺少实验名称', 'err'); return; }
    // 桌面端：先弹系统原生“另存为”选位置，再安装并直接写到该路径
    let dest = '';
    if (isTauri) {
      dest = await nativeSaveDialog({ title: '导出 .PLNP 音色包', defaultName: `${exp}.PLNP`, filters: [{ name: 'PillowSinger 音色包', extensions: ['plnp'] }] });
      if (!dest) { setStatus('已取消导出'); return; }
    }
    if (btn) { btn.disabled = true; btn.dataset.txt = btn.innerHTML; btn.innerHTML = '正在安装并打包…'; }
    try {
      const body = { exp, name: exp, description: '', speaker: '' };
      if (dest) body.destPath = dest;
      const res = await apiPost('/api/train/export', body);
      state.train.lastExport = { exp, modelName: res.model ? res.model.name : exp, plnpUrl: res.plnpUrl, filename: res.filename || '', savedTo: res.savedTo || '' };
      await refreshModels();
      if (state.ui.side === 'train') renderSide();
      else if (btn) { btn.disabled = false; btn.innerHTML = btn.dataset.txt || '安装并导出 .PLNP'; }
      if (dest && res.savedTo) {
        toast(`已安装并导出「${state.train.lastExport.modelName}」：${res.savedTo}`, 'ok');
        setStatus('音色已安装到模型库并保存为：' + res.savedTo);
      } else {
        triggerDownload(res.plnpUrl, res.filename);
        toast(`已安装并导出「${state.train.lastExport.modelName}」：${state.train.lastExport.filename || ''}（开始下载）`, 'ok');
        setStatus('音色已安装到模型库并导出 .PLNP');
      }
    } catch (e) {
      if (btn) { btn.disabled = false; btn.innerHTML = btn.dataset.txt || '安装并导出 .PLNP'; }
      toast('导出失败：' + ((e && e.message) || e), 'err');
    }
  }

  // ------------------------------------------------------------------ 专辑导出
  async function startAlbumExport() {
    const alb = state.album;
    if (alb.running) { toast('专辑正在导出中…'); return; }
    const project = buildProject();
    if (!projectHasContent(project)) { toast('工程里没有可导出的内容', 'err'); return; }
    const validFmt = formatsList().map((f) => f.id);
    const formats = validFmt.filter((id) => alb.formats.includes(id));
    if (!formats.length) { toast('请至少选择一种专辑导出格式', 'err'); return; }
    const entries = [];
    if (alb.sel.has('__mix__')) entries.push({ title: String(alb.titles.__mix__ == null || alb.titles.__mix__ === '' ? state.title : alb.titles.__mix__).trim() || state.title, trackId: null });
    for (const t of state.tracks) {
      if (alb.sel.has(t.id) && trackEndBeat(t) > 0) entries.push({ title: String(alb.titles[t.id] == null || alb.titles[t.id] === '' ? t.name : alb.titles[t.id]).trim() || t.name, trackId: t.id });
    }
    if (!entries.length) { toast('请至少勾选一个曲目（整体混音或某条轨道）', 'err'); return; }
    const title = String(alb.title || state.title).trim() || '未命名专辑';
    const spec = { title, artist: String(alb.artist || 'PillowSinger').trim() || 'PillowSinger', year: String(alb.year || '').trim(), cover: alb.cover || '', formats, project, entries };
    const token = ++albToken;
    Object.assign(alb, { running: true, jobId: null, progress: 0, stage: '提交任务', result: null, error: null });
    if (state.ui.side === 'album') renderSide();
    setStatus('正在提交专辑导出任务…');
    try {
      const res = await apiPost('/api/album/export', spec);
      if (token !== albToken) return;
      alb.jobId = res.job_id;
      while (token === albToken) {
        await sleep(450);
        if (token !== albToken) return;
        let j;
        try { j = await apiGet(`/api/jobs/${res.job_id}`); } catch (e) { continue; }
        if (token !== albToken) return;
        if (j.status === 'running' || j.status === 'queued') {
          alb.progress = j.progress || 0; alb.stage = j.stage || '';
          const p = document.getElementById('albProg'); if (p) p.style.width = `${Math.round(alb.progress * 100)}%`;
          const s = document.getElementById('albStage'); if (s) s.textContent = `${alb.stage} · ${Math.round(alb.progress * 100)}%`;
          setStatus(`专辑导出中：${alb.stage} · ${Math.round(alb.progress * 100)}%`);
          continue;
        }
        alb.running = false;
        if (j.status === 'done') {
          alb.result = j.result || null; alb.progress = 1; alb.stage = '完成';
          if (state.ui.side === 'album') renderSide();
          setStatus(`专辑导出完成：${alb.result ? alb.result.filename : ''}`);
          toast('专辑导出完成，可点击下载 ZIP', 'ok');
        } else {
          alb.error = j.error || j.stage || '导出失败';
          if (state.ui.side === 'album') renderSide();
          toast('专辑导出失败：' + alb.error, 'err'); setStatus('专辑导出失败');
        }
        return;
      }
    } catch (e) {
      if (token !== albToken) return;
      alb.running = false; alb.error = e.message || String(e);
      if (state.ui.side === 'album') renderSide();
      toast('专辑导出失败：' + alb.error, 'err');
    }
  }

  // ------------------------------------------------------------------ 模型 / 插件 / 健康检查
  async function refreshModels() {
    try {
      const res = await apiGet('/api/models');
      state.library.models = res.models || [];
      ensureTrackDefaults();
      fillModelSelects();
      refreshInspector();
      if (state.ui.side === 'voices') renderSide();
    } catch (e) { toast('刷新模型列表失败：' + (e.message || e), 'err'); }
  }
  function fillModelSelects() {
    const ms = state.library.models || [];
    setOptions($('#selModel'), ms.length ? ms.map((m) => `<option value="${esc(m.id)}">${esc(m.name)} · ${esc(m.kindLabel || m.kind)}</option>`).join('') : '<option value="">（没有可用音色模型）</option>', ms.map((m) => m.id + ':' + m.name).join(','), (activeVocal() && activeVocal().modelId) || '');
  }
  async function refreshPlugins() {
    try {
      const res = await apiGet('/api/plugins');
      state.library.plugins = res.plugins || [];
      state.library.pluginErrors = res.errors || [];
      state.library.pluginDir = res.dir || 'plugins';
      state.library.pluginDiag = res.diagnostics || null;
      if (res.diagnostics && res.diagnostics.permissions) state.library.pluginPerms = res.diagnostics.permissions;
      if (res.diagnostics && res.diagnostics.kinds) state.library.pluginKinds = res.diagnostics.kinds;
      fillFxSelects();
      if (state.ui.side === 'plugins') renderSide();
      refreshInspector();
    } catch (e) { /* 后端可能未就绪，由健康轮询兜底 */ }
  }
  function modelsKey() { return (state.library.models || []).map((m) => m.id + ':' + m.kind).join(','); }
  function updateEnginePill() {
    const el = $('#enginePill'); if (!el) return;
    if (!healthOk) { el.textContent = '后端未连接'; el.className = 'status-pill err'; return; }
    const h = state.library.health || {}; const eng = h.engine || {};
    const isCpu = (eng.deviceId === 'cpu') || (eng.device === 'cpu');
    let text = `引擎就绪 · ${(h.gpu && !isCpu) ? 'GPU' : 'CPU'}`;
    if (isCpu) text += '（CPU 推理）';
    else if (eng.deviceName && String(eng.deviceName) !== 'CPU') text += `（${eng.deviceName}${eng.deviceId ? ' · ' + eng.deviceId : ''}）`;
    else if (h.hardware && h.hardware.selectedName) text += `（${h.hardware.selectedName}）`;
    if (eng.fallback) text += ' · 已回退 CPU';
    if (eng.model && eng.model.name) text += ` · ${eng.model.name}${eng.model.step ? ' ' + eng.model.step + ' 步' : ''}`;
    else if (eng.error) text += ' · 引擎错误';
    text += ` · ${(h.plugins != null ? h.plugins : (state.library.plugins || []).length)} 插件`;
    el.textContent = text;
    el.className = 'status-pill' + (eng.error || eng.fallback ? ' warn' : '');
  }
  function applyHealth(h) {
    state.library.health = h;
    state.library.models = h.models || [];
    state.library.tts = h.tts_voices || [];
    state.library.ttsStatus = h.tts || null;
    state.library.formats = h.formats || [];
    if (h.hardware) state.library.hardware = h.hardware;
    ensureTrackDefaults();
    fillModelSelects();
    renderFmtChecks();
    refreshInspector();
    if (state.ui.side === 'voices') renderSide();
    renderWelcomeStatus();
  }
  let ttsCfgLoading = false;
  async function ensureTtsConfig(force) {
    if (state.library.ttsCfg && !force) return state.library.ttsCfg;
    if (ttsCfgLoading) return null;
    ttsCfgLoading = true;
    try {
      const r = await apiGet('/api/tts');
      state.library.ttsCfg = Object.assign({}, r.config || {}, { status: r.status || {}, voices: r.voices || [] });
    } catch (e) {
      state.library.ttsCfg = state.library.ttsCfg || { engine: 'indextts', installed: false, fallback: true,
        lang: 'ZH', bf16: true, refAudio: '', status: { online: false, error: String((e && e.message) || e) }, voices: [] };
    } finally { ttsCfgLoading = false; }
    return state.library.ttsCfg;
  }
  async function refreshTtsConfig(m) {
    await ensureTtsConfig(true);
    if (m) rerenderSettingsPane(m, 'engine');
  }

  async function refreshHealth(first) {
    clearTimeout(healthTimer);
    try {
      const h = await apiGet('/api/health');
      healthOk = true;
      if (!state.library.ttsCfg) ensureTtsConfig();
      const sig = [h.version, h.gpu, (h.engine && h.engine.modelId) || '', (h.engine && h.engine.model && h.engine.model.step) || '', (h.engine && h.engine.error) || '', (h.engine && h.engine.deviceId) || '', (h.engine && h.engine.fallback) || '', (h.engine && h.engine.loaded) || '', (h.models || []).map((m) => m.id + ':' + m.kind).join(','), (h.formats || []).map((f) => f.id).join(','), (h.tts_voices || []).map((v) => v.id).join(','), h.plugins].join('|');
      if (sig !== healthSig || first) {
        const modelsChanged = modelsKey() !== ((state.library.health && state.library.models || []).map((m) => m.id + ':' + m.kind).join(','));
        healthSig = sig;
        applyHealth(h);
        if (!state.library.ff) ensureFfCatalog();
        if (first) {
          fillFxSelects();
          refreshPlugins();
          ensureFfCatalog();
          if (state.ui.side === 'train' && !state.trainInfo) loadTrainInfo();
        }
      }
    } catch (e) {
      healthOk = false;
    }
    updateEnginePill();
    renderWelcomeStatus();
    healthTimer = setTimeout(() => refreshHealth(false), 3200);
  }

  // ------------------------------------------------------------------ 面板定义
  const PANEL_TITLES = { voices: '音色模型', plugins: '插件与效果', audio: '音频工具', transcribe: '人声转录', train: '训练音色', album: '专辑导出', midi: 'MIDI 控制', agent: 'AI Agent' };
  const SIDE_IDS = Object.keys(PANEL_TITLES);

  function htmlVoices() {
    const ms = state.library.models || [];
    const cur = activeVocal();
    const curId = cur ? cur.modelId : null;
    let h = `<div class="card"><div class="card-title">${ic('mic')} 音色模型库</div>
      <div class="card-sub">支持 <b>so-vits-svc 4.x</b>、<b>MOREVits</b> 等 VITS 系换声模型（config.json + 权重），也支持 <b>.PLNP</b> 音色包。.PLNP 本质是 zip 压缩包，内含全部配置文件、权重与封面；面板导出的 .PLNP 可在任意机器上导入。</div>
      <div class="card-row"><button class="btn sm" data-act="model-import">${ic('upload')}选择模型文件…</button><button class="btn sm" data-act="model-import-dir">${ic('folder')}选择模型文件夹…</button><button class="btn sm ghost" data-act="model-refresh">${ic('refresh')}刷新</button></div>
      <div class="drop-hint">桌面端使用系统原生文件对话框；也可以把 <b>.PLNP</b>、模型文件（config.json + 权重）或整个模型文件夹直接拖进窗口，拖入后在这里确认名称即可安装。</div></div>`;
    if (!ms.length) h += `<div class="empty">还没有可用模型${healthOk ? '' : '（后端连接中…）'}</div>`;
    for (const m of ms) {
      const used = m.id === curId;
      const initial = esc((m.name || '?').trim().slice(0, 1).toUpperCase());
      const cover = m.coverUrl ? `<img src="${esc(m.coverUrl)}" alt="" onerror="this.style.display='none'">` : initial;
      const kindBadge = m.kind === 'vits' ? '<span class="badge ok">VITS</span>' : (m.kind === 'svc' ? '<span class="badge accent">SVC 换声</span>' : `<span class="badge">${esc(m.kindLabel || m.kind || '')}</span>`);
      const meta = [m.step ? `${m.step} 步` : '', m.speaker ? `说话人 ${m.speaker}` : '', m.sampleRate ? `${m.sampleRate} Hz` : '', m.relDir || ''].filter(Boolean).join(' · ');
      h += `<div class="card" data-model-id="${esc(m.id)}">
        <div class="model-card"><div class="model-cover">${cover}</div>
          <div style="flex:1;min-width:0">
            <div class="card-title">${esc(m.name || m.id)} ${kindBadge}${m.builtin ? '<span class="badge amber">内置</span>' : ''}</div>
            <div class="card-sub">${esc(m.description || '（无说明）')}</div>
            <div class="card-sub" style="font-family:var(--mono);font-size:10.5px">${esc(meta)}</div>
          </div></div>
        <div class="card-row">
          <button class="btn sm ${used ? 'primary' : ''}" data-act="model-use" data-id="${esc(m.id)}">${used ? ic('check') + '当前轨使用中' : '设为当前轨音色'}</button>
          <button class="btn sm ghost" data-act="model-plnp" data-id="${esc(m.id)}">${ic('download')}导出 .PLNP</button>
          ${m.builtin ? '' : `<button class="btn sm danger" data-act="model-del" data-id="${esc(m.id)}">${ic('trash')}删除</button>`}
        </div></div>`;
    }
    return h;
  }

  function htmlPlugins() {
    const plugs = state.library.plugins || [], errs = state.library.pluginErrors || [];
    const dir = state.library.pluginDir || 'plugins';
    let h = `<div class="card"><div class="card-title">${ic('plug')} 插件与效果器</div>
      <div class="card-sub">所有效果器都是插件：内置 8 个常用效果器（混响、延迟、合唱、均衡、压缩、限幅、噪声门、饱和），第三方插件放在 <b>${esc(dir)}/&lt;id&gt;/</b>（<b>manifest.json</b> + <b>main.py</b> 的 process 函数），点重新扫描即可热加载。<br>插件可用于任意轨道效果链与母带效果链，也可在编排区右侧检查器里添加。</div>
      <div class="card-row"><button class="btn sm" data-act="plugins-reload">${ic('refresh')}重新扫描插件目录</button><button class="btn sm" data-act="plugin-manager">${ic('lock')}插件管理器（自检 / 权限 / 冲突）…</button></div>
      ${pmDiagLine()}</div>`;
    if (errs.length) {
      h += `<div class="card"><div class="card-title">加载失败的插件 <span class="badge danger">${errs.length}</span></div>` + errs.map((e) => `<div class="card-sub">${esc(e.dir)}：${esc(e.error)}</div>`).join('') + '</div>';
    }
    if (!plugs.length) h += '<div class="empty">正在读取插件列表…</div>';
    const t = activeTrack();
    for (const p of plugs) {
      const params = (p.params || []).map((q) => q.label).join(' · ');
      h += `<div class="card">
        <div class="card-title">${esc(p.name)} ${p.builtin ? '<span class="badge">内置</span>' : '<span class="badge ok">扩展</span>'}<span class="badge">${esc(p.category || '效果')}</span><span class="badge">v${esc(p.version || '1.0.0')}</span></div>
        <div class="card-sub">${esc(p.description || '')}</div>
        <div class="card-sub" style="font-size:10.5px">${esc(params || '无可调参数')}${p.builtin ? '' : ` · 来源：${esc(p.source || '')}`}</div>
        <div class="card-row"><button class="btn sm" data-act="fx-quick-add" data-id="${esc(p.id)}" ${t ? '' : 'disabled'}>${ic('plus')}添加到当前轨${t ? '「' + esc(t.name) + '」' : ''}</button></div>
      </div>`;
    }
    return h;
  }

  function htmlAudio() {
    const cur = state.audio.current, an = state.audio.analysis, recent = state.audio.recent || [];
    const clipA = state.audio.clipboard;
    const t = activeTrack();
    let h = `<div class="card"><div class="card-title">${ic('waveform')} 音频素材</div>
      <div class="card-sub">上传任意常见格式（WAV / MP3 / FLAC / OGG / Opus / M4A / AAC…），由内置 FFmpeg 统一转 44.1 kHz，并保留最多 8 声道（自动探测单声道 / 立体声 / 5.1 / 7.1 等）。可做 Audition / Audacity 风格编辑：裁剪、淡入淡出、增益、峰值/响度归一、反转/反相、静音裁剪、变速变调、回声/颤音、高通/低通/带通/陷波、高低音均衡、失真、虚拟位置、降噪/去爆音，以及区间删除 / 静音 / 选区增益 / 插入静音 / 插入或混入另一素材；在波形上拖出选区后可直接「裁剪 / 删除 / 静音 / 复制 / 剪切 / 粘贴 / 在播放头拆分」。多声道素材还可拆分声道、合并，且可套插件效果器链。处理生成新素材，原素材保留。</div>
      <div class="card-row"><button class="btn sm" data-act="audio-upload">${ic('upload')}导入音频…</button></div>
      <div class="drop-hint">点击弹出系统文件对话框（可多选）；或把任意音频文件（WAV / MP3 / FLAC / OGG / M4A…）拖进窗口，前端会直接读取本机文件交给 FFmpeg 转码，并自动插入为新的音频轨。</div></div>`;
    if (cur) {
      const curCh = Number(cur.channels) || 1;
      h += `<div class="card">
        <div class="card-title">${esc(cur.name || '未命名')} <span class="badge accent">${Number(cur.duration || 0).toFixed(2)} s</span><span class="badge ${curCh > 2 ? 'ok' : ''}">${curCh} 声道</span>${cur.ops && cur.ops.length ? `<span class="badge ok">已处理</span>` : ''}</div>
        <div class="card-sub">${cur.sr || 44100} Hz · ${curCh} 声道${cur.bpm ? ` · ~${Math.round(cur.bpm)} BPM` : ''}${cur.ops && cur.ops.length ? ` · 处理：${cur.ops.map(esc).join(' → ')}` : ''}</div>
        <canvas id="auPeaks" width="276" height="96" style="width:100%;height:96px;margin-top:6px;display:block;border-radius:6px;border:1px solid var(--line);cursor:crosshair;touch-action:none"></canvas>
        <div class="hint" id="auWaveInfo">波形编辑器：拖动选择 · Shift+点击 定位播放头 · 包络工具(N) · 绘制工具(D)</div>
        <div class="btn-row wave-clip-row" data-wave-clip="1" style="margin:4px 0 2px;flex-wrap:wrap">
          <button class="btn sm" data-act="audio-q-trim" title="把波形选区裁成新素材（只保留选区部分）">裁剪到选区</button>
          <button class="btn sm" data-act="audio-q-delete" title="删除波形选区并自动接合（生成新素材）">删除选区</button>
          <button class="btn sm" data-act="audio-q-silence" title="把波形选区变为静音（保留时长）">静音选区</button>
          <button class="btn sm" data-act="audio-q-copy" title="把波形选区复制为素材并放入剪贴板">复制选区</button>
          <button class="btn sm" data-act="audio-q-cut" title="剪切波形选区（复制到剪贴板并删除，生成新素材）">剪切</button>
          <button class="btn sm" data-act="audio-q-paste" title="把剪贴板素材粘贴到选区起点（无选区则到播放头），覆盖模式">粘贴</button>
          <button class="btn sm" data-act="audio-q-split" title="在播放头处把素材拆成前后两个素材">在播放头拆分</button>
        </div>
        <div class="hint" id="auClipInfo">剪贴板：${clipA ? esc(clipA.name || clipA.id) + `（${Number(clipA.duration || 0).toFixed(2)} s）` : '空（先「复制选区」或「剪切」）'}</div>
        <div class="btn-row" style="margin:4px 0 2px">
          <button class="btn sm" data-act="audio-env-apply" title="把当前包络折点应用到素材（生成新素材）">应用包络</button>
          <button class="btn sm" data-act="audio-draw-apply" title="把当前手绘幅度应用到素材（生成新素材）">应用绘制</button>
          <button class="btn sm ghost" data-act="audio-wave-clear" title="清除波形上的选区 / 包络 / 绘制">清除</button>
        </div>
        <div class="card-row">
          <button class="btn sm primary" data-act="audio-add-track">${ic('plus')}添加到新音频轨</button>
          <button class="btn sm" data-act="audio-replace" ${t && t.kind === 'audio' ? '' : 'disabled'} title="替换当前选中的音频轨素材">替换当前轨素材</button>
          <button class="btn sm ghost" data-act="audio-analyze">${ic('activity')}分析</button>
        </div>
        <div class="card-row">
          <button class="btn sm" data-act="audio-split" ${curCh > 1 ? '' : 'disabled'} title="把多声道素材按声道拆成若干单声道素材">拆分声道（${curCh}）</button>
          <button class="btn sm ghost" data-act="audio-join" title="选择多个素材合并为一个多声道素材（最多 8 声道）">合并多声道…</button>
        </div>
      </div>`;
      // ---- 乐器拆分（分轨）：Demucs 四轨 / 内置 DSP 快速拆分
      const sep = state.audio.sep || {};
      const sepInfo = (state.library.health && state.library.health.separation) || null;
      const sepModels = (sepInfo && sepInfo.models) || [
        { id: 'htdemucs', label: 'Demucs htdemucs（4 轨 · 高质量）' },
        { id: 'dsp', label: '内置快速拆分（4 轨 · 离线 / 无需模型）' },
      ];
      const demucsOk = sepInfo ? !!sepInfo.demucs : true;
      if (!sepModels.some((m) => m.id === sep.model)) sep.model = sepModels[0].id;
      const sepPct = Math.round(clamp(Number(sep.progress) || 0, 0, 1) * 100);
      const sr = sep.result;
      h += `<div class="op-group sep-group" data-stem-sep="1"><div class="sec-label">乐器拆分（分轨 · 人声 / 鼓 / 贝斯 / 其他）</div>
        <div class="card-sub">把当前素材拆成 4 条轨，每条都可以继续编辑、加效果器、单独导出。Demucs 为开源分轨模型（首次使用自动下载权重，GPU 推理）；未安装或失败时自动回退内置 DSP 快速拆分。</div>
        <div class="field"><label>拆分引擎</label><select id="sepModel">${sepModels.map((m) => `<option value="${esc(m.id)}" ${m.id === sep.model ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}</select></div>
        ${demucsOk ? '' : '<div class="hint" style="color:var(--amber)">未检测到 Demucs，将使用内置快速拆分（质量较粗；安装 demucs 后可获得高质量 4 轨）。</div>'}
        <div class="card-row"><button class="btn sm primary" data-act="sep-start" ${sep.running ? 'disabled' : ''}>${ic('layers')}拆分当前素材</button></div>
        ${sep.running ? `<div class="progress"><i id="sepProg" style="width:${sepPct}%"></i></div><div class="hint" id="sepStage">${esc(sep.stage || '')} · ${sepPct}%</div>` : ''}
        ${sep.error ? `<div class="hint" style="color:var(--danger)">${esc(sep.error)}</div>` : ''}`;
      if (sr && (sr.stems || []).length) {
        h += `<div class="sec-label" style="margin-top:6px">拆分结果 <span class="badge ok">${(sr.stems || []).length} 轨</span><span class="badge">${sr.engine === 'demucs' ? 'Demucs' : '内置 DSP'}</span></div>`;
        for (const a of sr.stems) {
          h += `<div class="list-row"><div class="grow"><div>${esc(a.stemLabel || a.name || a.id)} <span class="badge">${Number(a.duration || 0).toFixed(2)} s</span></div><div class="card-sub" style="margin:0">${esc(a.name || '')}</div></div>
            <button class="btn sm" data-act="sep-add" data-id="${esc(a.id)}">${ic('plus')}添加为音频轨</button></div>`;
        }
        h += `<div class="card-row"><button class="btn sm primary" data-act="sep-add-all">${ic('plus')}全部添加为音频轨</button></div>`;
      }
      h += '</div>';
      h += AUDIO_OP_CATS.map((cat) => {
        const ops = AUDIO_OPS.filter((o) => o.cat === cat);
        return `<div class="op-group"><div class="sec-label">处理 · ${esc(cat)}（生成新素材）</div><div class="op-grid">` + ops.map((o) => `<button class="btn sm" data-act="audio-op" data-op="${o.op}" title="${esc(o.desc)}">${esc(o.label)}</button>`).join('') + '</div></div>';
      }).join('');
      // ---- v0.10：插件效果器链（与轨道效果链同一套插件）直接作用于当前素材（含 AI 合成人声）
      const plugsFx = (state.library.plugins || []).filter((p) => p && p.kind === 'effect');
      h += `<div class="op-group audio-fx-group" data-audio-fx="1"><div class="sec-label">插件效果器链（${plugsFx.length} 个效果器 · 直接作用于当前素材）</div>
        <div class="card-sub">与轨道效果链同一套插件：内置混响 / 延迟 / 合唱 / 三段均衡 / 压缩 / 限幅 / 噪声门 / 饱和 + 扩展效果器。支持 1–8 声道素材（立体声直接处理；单声道 / 多声道按声道依次处理并保留声道数）。在下拉框选中后点「添加」，拖动滑块调参，点「应用效果链到当前素材」生成新素材（原素材保留）。AI 合成人声可先在右侧人声轨点「AI 合成人声 → 音频素材…」。</div>
        <div class="fx-add" style="margin:4px 0"><select id="selAddAudioFx" class="mini-sel"></select><button class="btn sm" data-act="audio-fx-add">${ic('plus')}添加</button><button class="btn sm ghost" data-act="audio-fx-clear" title="清空当前素材的效果链">清空</button></div>
        <div id="audioFxChain" class="fx-chain"></div>
        <div class="btn-row" style="margin:6px 0 0"><button class="btn sm primary" data-act="audio-fx-apply">${ic('check')}应用效果链到当前素材</button></div></div>`;
      // ---- v0.9：FFmpeg 音频工坊（滤镜 / 分析 / 转码导出，全部由 /api/ffmpeg/ops 动态生成）
      const ff = state.library.ff;
      if (!ff) {
        h += `<div class="op-group ff-group" data-ff-group="loading"><div class="sec-label">FFmpeg 音频工坊</div><div class="card-sub">正在加载 FFmpeg 滤镜目录…（后端就绪后自动出现）</div></div>`;
      } else {
        const ffOps = ff.ops || [], ffAn = ff.analysis || [], ffFmt = ff.formats || [];
        const caps = ff.capabilities || {};
        const ffUsable = ffOps.filter((o) => !o.disabled).length, ffOff = ffOps.filter((o) => o.disabled);
        h += `<div class="op-group ff-group" data-ff-group="filters"><div class="sec-label">FFmpeg 音频工坊 · 滤镜处理（${ffOps.length} 项 · 生成新素材）</div><div class="card-sub">内置 FFmpeg ${esc(caps.version || '')} · ${esc(String(caps.filters || 0))} 个音频滤镜可用${(caps.missingKeys || []).length ? ` · 缺少：${esc((caps.missingKeys || []).join(', '))}` : ''}。点任一滤镜弹出参数面板，结果生成新素材，原素材保留。${ffOff.length ? `<br><span class="ff-off-note">可用 ${ffUsable} 项 · 已停用 ${ffOff.length} 项：${ffOff.map((o) => esc(o.label) + '（' + esc(o.reason || '当前构建不可用') + '）').join('；')}</span>` : ''}</div></div>`;
        for (const cat of (ff.categories || [])) {
          const ops = ffOps.filter((o) => o.cat === cat);
          h += `<div class="op-group ff-op-group" data-ff-cat="${esc(cat)}"><div class="sec-label">${esc(cat)}（${ops.length} 项）</div><div class="op-grid">` + ops.map((o) => `<button class="btn sm${o.disabled ? ' ff-off' : ''}" data-act="ff-op" data-ff="${esc(o.id)}"${o.disabled ? ` data-ff-off="1" title="${esc(o.desc)}"` : ` title="${esc(o.desc)}"`}>${esc(o.label)}${o.disabled ? '（停用）' : ''}</button>`).join('') + '</div></div>';
        }
        h += `<div class="op-group ff-an-group"><div class="sec-label">FFmpeg · 深度分析 / 频谱图（${ffAn.length} 项）</div><div class="op-grid">` + ffAn.map((a) => `<button class="btn sm" data-act="ff-analyze" data-ff="${esc(a.id)}" title="${esc(a.desc)}">${esc(a.label)}</button>`).join('') + `<button class="btn sm primary" data-act="ff-analyze-all" title="一次运行全部 FFmpeg 分析项（含频谱图 / 波形图）">全部运行</button></div></div>`;
        const ffGrpOrder = [], ffGrpMap = {};
        for (const f of ffFmt) { const g = f.group || '其它格式'; if (!ffGrpMap[g]) { ffGrpMap[g] = []; ffGrpOrder.push(g); } ffGrpMap[g].push(f); }
        h += `<div class="op-group ff-export-group"><div class="sec-label">FFmpeg · 多格式转码导出（${ffFmt.length} 种格式 · ${new Set(ffFmt.map((f) => f.encoder)).size} 个编码器）</div><div class="card-row" style="margin-top:0"><button class="btn sm primary" data-act="ff-export-open" title="选择格式 / 质量 / 采样率 / 声道 / 响度标准化后转码导出">${ic('download')}转码导出…</button></div><div class="ff-fmt-groups">` + ffGrpOrder.map((g) => `<div class="ff-fmt-g" data-ff-fmt-group="${esc(g)}"><span class="ff-fmt-gname">${esc(g)}（${ffGrpMap[g].length}）</span>` + ffGrpMap[g].map((f) => `<span class="ff-fmt-chip" data-ff-fmt="${esc(f.id)}" title="${esc(f.note || f.label)}">${esc(f.label)}</span>`).join('') + `</div>`).join('') + `</div><div class="hint">共 ${ffFmt.length} 种格式 / ${ffGrpOrder.length} 类，全部可在「转码导出…」弹窗按分组选择；质量 / 采样率 / 声道与编码器限制在弹窗内逐项提示。</div></div>`;
      }
      if (an && an.forId === cur.id) {
        const d = an.data || {};
        const sil = (d.silences || []).length;
        h += `<div class="card" style="margin-top:8px"><div class="card-title">分析结果</div>
          <div class="card-sub">峰值 ${d.peak_db} dB · RMS ${d.rms_db} dB · 左右平衡 ${d.balance_db} dB</div>
          <div class="card-sub">时长 ${Number(d.duration || 0).toFixed(2)} s · ${fmtBytes(d.size)}${d.bpm ? ` · ~${Math.round(d.bpm)} BPM` : ''}${d.key ? ` · 调性 ${esc(d.key)}（置信 ${d.key_conf}）` : ''}</div>
          <div class="card-sub">静音段：${sil ? sil + ' 处（' + (d.silences || []).slice(0, 4).map((s) => s[0] + '–' + s[1] + 's').join('、') + (sil > 4 ? '…' : '') + '）' : '未检测到'}</div></div>`;
      }
      const fa = state.audio.ffAn;
      if (fa && fa.forId === cur.id && (fa.results || []).length) {
        h += `<div class="card ff-an-card" style="margin-top:8px" data-ff-analyzed="1"><div class="card-title">${ic('activity')} FFmpeg 分析结果 <span class="badge">${(fa.results || []).length} 项</span></div>` + (fa.results || []).map((r, idx) => ffAnResultHtml(r, idx)).join('') + `</div>`;
      }
      const fx = state.audio.ffExport;
      if (fx && fx.ok) {
        h += `<div class="card ff-export-card" style="margin-top:8px" data-ff-exported="1"><div class="card-title">${ic('check')} FFmpeg 导出完成 <span class="badge ok">${fmtBytes(fx.size || 0)}</span></div>
          <div class="card-sub">${esc(fx.label || fx.format)} · ${esc(String(fx.codec || ''))} · ${fx.sr || ''} Hz · ${fx.channels || ''} 声道 · ${Number(fx.duration || 0).toFixed(2)} s${fx.loudnorm ? ' · EBU R128 响度标准化' : ''} · 质量 ${esc(fx.quality || '')}</div>
          <div class="card-row"><a class="btn sm primary" style="text-decoration:none" href="${esc(fx.url)}" download="${esc(fx.filename || '')}">${ic('download')}下载 ${esc(fx.filename || '')}</a></div></div>`;
      }
    } else {
      h += '<div class="empty">还没有素材：点上方「导入音频…」开始，或把音频文件拖进窗口<br>导入后可添加到新音频轨，或替换当前音频轨的素材<br>人声轨可在右侧检查器点「AI 合成人声 → 音频素材…」，把 AI 合成人声直接存到这里再用效果器 / 插件效果链 / FFmpeg 滤镜处理</div>';
    }
    if (recent.length) {
      h += '<div class="sec-label">最近素材</div>';
      for (const a of recent) {
        const on = cur && cur.id === a.id;
        h += `<div class="list-row"><div class="grow"><div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(a.name || a.id)} ${on ? '<span class="badge accent">当前</span>' : ''}</div><div class="card-sub" style="margin:0">${Number(a.duration || 0).toFixed(2)} s${a.ops && a.ops.length ? ' · ' + a.ops.map(esc).join('→') : ''}</div></div>
          <button class="btn sm ghost" data-act="audio-pick" data-id="${esc(a.id)}">选择</button>
          <button class="btn sm ghost" data-act="audio-recent-add" data-id="${esc(a.id)}" title="添加到新音频轨">${ic('plus')}</button></div>`;
      }
    }
    return h;
  }

  function htmlTranscribe() {
    const tr = state.transcribe;
    const models = state.library.models || [];
    if (!tr.modelId && models.length) tr.modelId = models[0].id;
    const vc = tr.mode === 'vc';
    const pct = Math.round(clamp(Number(tr.progress) || 0, 0, 1) * 100);
    let h = `<div class="card"><div class="card-title">${ic('activity')} 人声处理 · 转录 / 干声换声</div>
      <div class="card-sub">两种模式：<b>转录成 MIDI + 歌词</b>（识别歌词 / 音高 / 拼音，可继续在钢琴卷帘编辑）或 <b>干声直接换声</b>（保留原演唱的音高、节奏与表情，只换成目标音色，不做 MIDI / 歌词识别）。建议 10 秒～3 分钟的清晰人声。</div>
      <div class="field"><label>模式</label><select id="trMode">
        <option value="midi" ${vc ? '' : 'selected'}>转录成 MIDI + 歌词（可编辑）</option>
        <option value="vc" ${vc ? 'selected' : ''}>干声直接换声（保留原演唱）</option>
      </select></div>
      <div class="card-sub" id="trFile" style="color:${tr.file ? 'var(--text)' : 'var(--muted)'}">${tr.file ? `已选择：${esc(tr.file.name)}（${tr.file.path ? '本机文件' : fmtBytes(tr.file.size)}）` : '尚未选择人声文件'}</div>
      <div class="card-row"><button class="btn sm" data-act="tr-pick">${ic('folder')}选择人声文件…</button></div>
      <div class="drop-hint">桌面端：点击弹出系统文件对话框选择本机人声；也可以把音频文件直接拖进窗口（现有素材里自动插入为新音频轨）。</div>`;
    if (vc) {
      h += `<div class="field"><label>音色模型</label><select id="trVcModel">${models.length ? models.map((m) => `<option value="${esc(m.id)}" ${m.id === tr.modelId ? 'selected' : ''}>${esc(m.name)} · ${esc(m.kindLabel || m.kind)}</option>`).join('') : '<option value="">（没有可用音色模型）</option>'}</select></div>
        <div class="field row"><label>移调（半音）</label><input id="trTran" type="number" min="-24" max="24" step="1" value="${esc(tr.tran)}"></div>
        <div class="field row"><label>噪声比例 <output id="trNoiseOut">${Number(tr.noiceScale || 0).toFixed(2)}</output></label><input id="trNoise" type="range" min="0" max="1" step="0.01" value="${esc(tr.noiceScale)}"></div>
        <div class="hint">换声只改音色，保留原干声的咬字、颤音、滑音与呼吸；噪声比例越高气声越多（建议 0.03–0.20）。</div>`;
    } else {
      h += `<label class="check-line"><input type="checkbox" id="trMusic" ${tr.makeMusic ? 'checked' : ''}><span>同时生成对应伴奏（和弦铺底 + 低音）</span></label>
        <div class="hint">音高识别使用 RMVPE（歌声专用模型，比 CREPE 更稳），失败时自动回退 CREPE / librosa。</div>`;
    }
    h += `<div class="card-row"><button class="btn sm primary" data-act="tr-start" ${tr.running || !tr.file ? 'disabled' : ''}>${ic('sparkle')}${vc ? '开始换声' : '开始转录'}</button></div>
      ${tr.running ? `<div class="progress"><i id="trProg" style="width:${pct}%"></i></div><div class="hint" id="trStage">${esc(tr.stage || '')}</div>` : ''}
      ${tr.error ? `<div class="hint" style="color:var(--danger)">${esc(tr.error)}</div>` : ''}
    </div>`;
    if (vc && tr.vcResult) {
      const r = tr.vcResult;
      h += `<div class="card"><div class="card-title">换声完成 <span class="badge ok">${Number(r.duration || 0).toFixed(2)} s</span></div>
        <div class="card-sub">${esc(r.modelName || r.modelId || '')} · 移调 ${Number(r.tran || 0) >= 0 ? '+' : ''}${Number(r.tran || 0)} 半音 · 噪声 ${Number(r.noiceScale || 0).toFixed(2)}</div>
        <audio controls src="${esc(r.url)}" style="width:100%;margin-top:6px"></audio>
        <div class="card-row"><button class="btn sm primary" data-act="tr-vc-add">${ic('plus')}添加为新音频轨</button><a class="btn sm" style="text-decoration:none" href="${esc(r.url)}" download="${esc(r.filename || 'vocal.wav')}">${ic('download')}下载</a></div>
        <div class="hint">换声结果已同时登记到「音频工具」素材库，可继续套效果器链 / FFmpeg 滤镜，或直接导出。</div>
      </div>`;
    }
    if (!vc && tr.result) {
      const r = tr.result;
      const music = r.music;
      h += `<div class="card"><div class="card-title">识别结果 <span class="badge ok">${(r.notes || []).length} 音符</span>${music ? '<span class="badge accent">含伴奏</span>' : ''}</div>
        <div class="card-sub">时长 ${Number(r.duration || 0).toFixed(1)} s · ${Math.round(r.bpm || state.bpm)} BPM${music && music.key ? ' · ' + esc(music.key) : ''}${r.language ? ' · 语言 ' + esc(r.language) : ''}</div>
        <div class="card-sub" style="color:var(--text)">歌词：${esc(r.lyrics || '（未识别到歌词）')}</div>
        <div class="card-sub">拼音：${esc(r.pinyin || '—')}</div>
        <div class="card-row"><button class="btn sm primary" data-act="tr-apply-new">填入新的人声轨</button><button class="btn sm" data-act="tr-apply-replace" ${activeVocal() ? '' : 'disabled'}>填入当前人声轨</button></div>
        ${music && music.url ? `<div class="card-row"><button class="btn sm" data-act="tr-add-music">${ic('plus')}添加伴奏轨</button><button class="btn sm ghost" data-act="tr-play">${ic('play')}试听伴奏</button><a class="btn sm ghost" style="text-decoration:none" href="${esc(music.url)}" download="${esc(music.filename || 'music.wav')}">${ic('download')}下载</a></div>` : ''}
        <div class="hint">填入后工程 BPM 会设为 ${Math.round(r.bpm || state.bpm)} 以与伴奏对齐；识别歌词可在钢琴卷帘里继续修改，拼音在合成时自动注音。</div>
      </div>`;
    }
    return h;
  }

  function htmlTrain() {
    const ti = state.trainInfo, tf = state.trainForm, tj = state.train;
    const infoCard = ti && ti.error
      ? `<div class="card"><div class="card-title">训练环境</div><div class="hint" style="color:var(--danger)">无法读取训练信息：${esc(ti.error)}</div><div class="card-row"><button class="btn sm" data-act="train-refresh">${ic('refresh')}重试</button></div></div>`
      : `<div class="card"><div class="card-title">${ic('cpu')} 训练环境</div>
          <div class="card-sub">GPU：${ti ? (ti.gpu ? esc(ti.gpu_name || 'CUDA 可用') : '不可用（CPU 训练很慢）') : '读取中…'}</div>
          <div class="card-sub">Python：${esc((ti && ti.python) || '—')}</div>
          <div class="card-sub">日志目录：${esc((ti && ti.relLogsDir) || 'logs')}/&lt;实验名&gt; · 导出格式 .PLNP</div>
          <div class="card-row"><button class="btn sm ghost" data-act="train-refresh">${ic('refresh')}刷新环境与实验</button></div>
        </div>`;
    const formCard = `<div class="card"><div class="card-title">${ic('graduation')} 新训练 / 续训</div>
      <div class="form-row"><label>实验名称</label><input id="trName" maxlength="40" value="${esc(tf.name)}" placeholder="myvoice" spellcheck="false"></div>
      <div class="form-row"><label>数据集目录</label><input id="trDir" value="${esc(tf.datasetDir)}" placeholder="点「选择…」或把文件夹拖进来" spellcheck="false"><button class="btn sm" data-act="train-dir" title="弹出系统文件夹选择框">${ic('folder')}选择…</button></div>
      <div class="drop-hint">数据集目录里放切片前的干净人声（wav / mp3 等）。桌面端点「选择…」用系统文件夹对话框，或直接把文件夹拖进窗口。</div>
      <div class="form-row"><label>训练步数</label><input id="trSteps" type="number" min="1" max="200000" step="100" value="${esc(tf.steps)}"></div>
      <div class="form-row"><label>批大小</label><input id="trBatch" type="number" min="1" max="32" step="1" value="${esc(tf.batchSize)}"></div>
      <label class="check-line"><input type="checkbox" id="trPre" ${tf.preprocessOnly ? 'checked' : ''}><span>仅预处理（切分 / 特征，不训练）</span></label>
      <div class="card-row"><button class="btn sm primary" id="btnTrainStart" data-act="train-start" ${tj.running ? 'disabled' : ''}>${ic('sparkle')}开始训练</button><button class="btn sm danger" id="btnTrainCancel" data-act="train-cancel" ${tj.running ? '' : 'disabled'}>取消训练</button></div>
      <div id="trainJobBox">${trainJobHtml()}</div>
    </div>`;
    let expsCard = `<div class="card"><div class="card-title">${ic('layers')} 已有实验（logs/）</div>`;
    const exps = (ti && ti.exps) || [];
    if (!exps.length) expsCard += '<div class="card-sub">还没有训练实验。完成一次训练后，这里会列出 logs/ 下的实验，可一键「安装并导出 .PLNP」。</div>';
    for (const e of exps) {
      expsCard += `<div class="list-row"><div class="grow"><div>${esc(e.name)} <span class="badge">${e.steps} 步</span></div><div class="card-sub" style="margin:0">${e.sizeMB} MB · 更新于 ${esc(e.updated || '')}</div></div>
        <button class="btn sm" data-act="train-export" data-exp="${esc(e.name)}">${ic('download')}安装并导出 .PLNP</button></div>`;
    }
    expsCard += '</div>';
    const tips = (ti && ti.tips) || [];
    const tipsCard = tips.length ? `<div class="card"><div class="card-title">${ic('info')} 说明</div><ul class="tip-list">${tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>` : '';
    return infoCard + formCard + expsCard + tipsCard;
  }

  function htmlAlbum() {
    const alb = state.album, fmtList = formatsList();
    const tracks = state.tracks.filter((t) => trackEndBeat(t) > 0);
    const cover = alb.cover || '/app/icons/cover_art.jpg';
    let h = `<div class="card"><div class="card-title">${ic('disc')} 专辑封面</div>
      <div class="cover-preview"><img src="${esc(cover)}" alt="cover"></div>
      <div class="card-row"><button class="btn sm" data-act="album-cover">${ic('upload')}选择封面图片…</button><button class="btn sm ghost" data-act="album-cover-clear">用默认封面</button></div>
      <div class="hint">任意比例图片会居中裁成 1000×1000 的 cover.jpg 放进压缩包；不选则使用内置封面。系统原生文件框选图，或把图片直接拖进窗口也可以。</div></div>
      <div class="card"><div class="card-title">${ic('type')} 专辑信息</div>
      <div class="form-row"><label>专辑名</label><input id="albTitle" maxlength="80" value="${esc(alb.title || state.title)}"></div>
      <div class="form-row"><label>艺术家</label><input id="albArtist" maxlength="80" value="${esc(alb.artist)}"></div>
      <div class="form-row"><label>年份</label><input id="albYear" maxlength="10" value="${esc(alb.year)}"></div>
      <div class="sec-label">导出格式（每首曲目各生成一份）</div>
      <div class="chk-grid">${fmtList.map((f) => `<label><input type="checkbox" data-alb-fmt="${esc(f.id)}" ${alb.formats.includes(f.id) ? 'checked' : ''}><span>${esc(f.label || f.id.toUpperCase())}</span></label>`).join('')}</div></div>
      <div class="card"><div class="card-title">${ic('list')} 曲目</div>
      <label class="check-line"><input type="checkbox" data-alb-entry="__mix__" ${alb.sel.has('__mix__') ? 'checked' : ''}><span>整体混音</span></label>
      <div class="field-inline"><input data-alb-entry-title="__mix__" maxlength="80" value="${esc(alb.titles.__mix__ == null || alb.titles.__mix__ === '' ? state.title : alb.titles.__mix__)}" placeholder="曲目名"></div>`;
    if (!tracks.length) h += '<div class="hint">工程里还没有可导出的曲目（人声轨需要音符、音频轨需要素材）。</div>';
    for (const t of tracks) {
      h += `<div style="margin-top:8px;border-top:1px solid var(--line);padding-top:8px">
        <label class="check-line"><input type="checkbox" data-alb-entry="${esc(t.id)}" ${alb.sel.has(t.id) ? 'checked' : ''}><span>${esc(t.name)} <span class="badge ${t.kind === 'audio' ? 'accent' : 'amber'}">${t.kind === 'audio' ? '音频轨' : '人声轨'}</span></span></label>
        <div class="field-inline"><input data-alb-entry-title="${esc(t.id)}" maxlength="80" value="${esc(alb.titles[t.id] == null || alb.titles[t.id] === '' ? t.name : alb.titles[t.id])}" placeholder="曲目名"></div></div>`;
    }
    h += `<div class="hint">勾选「整体混音」会把所有未静音轨道（独奏优先）按母带效果链混成一首；勾选单条轨道会以该轨分轨（同样经过母带效果链）各生成一首曲目，文件编号按上方顺序。</div>
      <div class="card-row"><button class="btn primary" data-act="album-export" ${alb.running ? 'disabled' : ''}>${ic('disc')}导出专辑 ZIP</button></div></div>`;
    h += '<div id="albBox">';
    if (alb.running) {
      h += `<div class="card"><div class="card-title">正在导出…</div><div class="progress"><i id="albProg" style="width:${Math.round(clamp(alb.progress, 0, 1) * 100)}%"></i></div><div class="hint" id="albStage">${esc(alb.stage || '')}</div></div>`;
    } else if (alb.error) {
      h += `<div class="card"><div class="card-title">导出失败</div><div class="hint" style="color:var(--danger)">${esc(alb.error)}</div></div>`;
    } else if (alb.result) {
      const r = alb.result;
      h += `<div class="card"><div class="card-title">${ic('check')} 专辑导出完成 <span class="badge ok">${fmtBytes(r.size)}</span></div>
        <div class="card-sub">${esc(r.title)} — ${esc(r.artist)} · ${(r.entries || []).length} 首 · 格式 ${esc((r.formats || []).join(' / '))}</div>
        <div class="cover-preview" style="max-width:150px;margin-top:8px">${r.cover ? `<img src="${esc(r.cover)}" alt="cover">` : ''}</div>
        ${isTauri
          ? `<div class="card-row"><button class="btn sm primary" data-act="album-save">${ic('download')}另存专辑 ZIP…</button></div><div class="saved-path">将用系统保存对话框选择位置</div>`
          : `<a class="dl-item" href="${esc(r.zip)}" download="${esc(r.filename || '')}"><span>${ic('download')} ${esc(r.filename || 'album.zip')}</span><small>${fmtBytes(r.size)}</small></a>`}
        <div class="card-sub" style="margin-top:8px">${(r.entries || []).map((e, i) => `${String(i + 1).padStart(2, '0')}. ${esc(e.title)}（${Number(e.duration || 0).toFixed(1)}s）`).join('<br>')}</div>
        <div class="hint">压缩包内含：cover.jpg、audio/ 曲目文件、album.json、tracklist.txt、README.txt（曲目文件已写入 title / artist / album / track 元数据）。</div></div>`;
    }
    h += '</div>';
    return h;
  }

  const SYNTH_SLIDER_META = {
    cutoff: [0, ' Hz'], resonance: [1, ''], harmonic: [2, ''], attack: [3, ' s'],
    decay: [2, ' s'], sustain: [2, ''], release: [2, ' s'], level: [2, ''],
  };
  function synthSliderHtml(key, label, min, max, step, unit, digits) {
    const v = Number(state.synth[key]) || 0;
    const shown = digits ? v.toFixed(digits) : String(Math.round(v));
    return `<div class="field row"><label>${esc(label)} <output data-synth-out="${key}">${shown}${esc(unit || '')}</output></label><input type="range" min="${min}" max="${max}" step="${step}" value="${v}" data-synth="${key}"></div>`;
  }
  function htmlMidi() {
    const sup = midi.supported();
    const devs = midi.list();
    const connected = !!midi.access;
    let h = `<div class="card"><div class="card-title">${ic('cable')} MIDI 输入设备 <span class="badge ${connected ? 'ok' : ''}">${connected ? '已连接' : (sup ? '未连接' : '不支持')}</span></div>
      <div class="card-sub">${sup ? 'MIDI 键盘用于录音（音符写入当前选中的人声轨）与实时发声试听：按住琴键持续发声、松开才停止；控制器旋钮可通过下方 CC 映射到软件参数。' : '当前环境不支持 Web MIDI（请使用 Chrome / Edge）；仍可在浏览器外连接 MIDI 设备，或导入 MIDI 文件。'}</div>
      <div class="field" style="margin-top:6px"><label>输入设备</label><select id="midiDev">${devs.length ? devs.map((d) => `<option value="${esc(d.id)}" ${d.id === midi.selectedId ? 'selected' : ''}>${esc(d.name)}${d.manufacturer ? ' · ' + esc(d.manufacturer) : ''}</option>`).join('') : '<option value="">未发现输入设备</option>'}</select></div>
      <div class="card-row"><button class="btn sm primary" data-act="midi-connect">${ic('cable')}${connected ? '重新扫描设备' : '连接 MIDI 设备'}</button></div>
      <label class="check-line"><input type="checkbox" id="chkMidiSound" ${state.ui.midiSound ? 'checked' : ''}><span>弹奏时发声试听</span></label>
      <label class="check-line"><input type="checkbox" id="chkMidiQuant" ${state.ui.midiQuant ? 'checked' : ''}><span>录音时按吸附量化</span></label>
      <div class="hint">${connected ? (devs.length ? '设备已就绪：选中轨道后点走带栏录音按钮，从播放头开始走带并录入音符。' : 'MIDI 权限已获得，但没有输入设备：检查 USB 连接后点「重新扫描设备」。') : '点击上方按钮授权并连接 MIDI 输入设备。'}</div>
    </div>`;
    h += `<div class="card"><div class="card-title">${ic('waveform')} ${esc(ts('试听合成器'))}</div>
      <div class="card-sub">${esc(ts('钢琴卷帘琴键、走带预览与 MIDI 键盘的发声试听共用这套音色；不影响 AI 导唱音频。'))}</div>
      <div class="field row"><label>${esc(ts('波形'))}</label><select id="synthWave" data-synth="wave">${[['sine', '正弦'], ['triangle', '三角'], ['sawtooth', '锯齿'], ['square', '方波']].map(([v, l]) => `<option value="${v}" ${state.synth.wave === v ? 'selected' : ''}>${esc(ts(l))}</option>`).join('')}</select></div>
      ${synthSliderHtml('cutoff', ts('亮度'), 200, 12000, 50, ' Hz', 0)}
      ${synthSliderHtml('resonance', ts('共振'), 0.1, 16, 0.1, '', 1)}
      ${synthSliderHtml('harmonic', ts('谐波'), 0, 1, 0.01, '', 2)}
      ${synthSliderHtml('attack', ts('起音时间'), 0.001, 0.5, 0.001, ' s', 3)}
      ${synthSliderHtml('decay', ts('衰减时间'), 0.01, 1, 0.01, ' s', 2)}
      ${synthSliderHtml('sustain', ts('延音电平'), 0.05, 1, 0.01, '', 2)}
      ${synthSliderHtml('release', ts('释音时间'), 0.02, 1.5, 0.01, ' s', 2)}
      ${synthSliderHtml('level', ts('音量'), 0.1, 1.5, 0.01, '', 2)}
      <div class="card-row"><button class="btn sm primary" data-act="synth-preview">${ic('play')}${esc(ts('试听 C4'))}</button><button class="btn sm ghost" data-act="synth-reset">${ic('refresh')}${esc(ts('恢复默认音色'))}</button></div>
      <div class="hint">${esc(ts('调节后立刻生效：在钢琴卷帘按住琴键，或用「试听 C4」听当前音色。'))}</div>
    </div>`;
    h += `<div class="card"><div class="card-title">${ic('sliders')} CC 控制器自定义映射</div>
      <div class="card-sub">把 MIDI 控制器上的 CC 旋钮映射到参数：左侧选择目标，右侧填写 CC 编号（0–127，留空表示不启用）。映射实时生效，作用于当前选中的轨道（母带参数除外）。已覆盖音量 / 声像 / 移调 / 八度 / 表情 / 虚拟位置 / 衰减与延迟 / 均衡 / 压缩 / 饱和 / 合唱团 / 卡农 / 母带等大多数参数。</div>
      <div class="map-defaults"><button class="btn sm" data-act="cc-defaults">${ic('refresh')}恢复默认映射</button><button class="btn sm ghost" data-act="cc-clear">清空全部</button></div>`;
    const usedCc = {};
    for (const k of Object.keys(state.ccMap || {})) usedCc[state.ccMap[k]] = k;
    for (const tg of CC_TARGETS) {
      if (!tg.value) continue;
      h += `<div class="map-row"><select data-cc-target="${esc(tg.value)}">${CC_TARGETS.map((o) => `<option value="${esc(o.value)}" ${o.value === tg.value ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select><input type="number" min="0" max="127" step="1" data-cc-for="${esc(tg.value)}" value="${usedCc[tg.value] != null ? esc(usedCc[tg.value]) : ''}" placeholder="CC"></div>`;
    }
    h += `<div class="hint" id="ccLast">最近 CC：—（已映射 ${Object.keys(state.ccMap || {}).length} 个控制器）</div>
      <div class="hint">默认映射（GM 习惯）：CC 1 颤音 · CC 2 换气强度 · CC 7 轨道音量 · CC 10 声像 · CC 11 表情 · CC 71 混响 · CC 72 延迟湿声 · CC 73 合唱音分 · CC 74/75 空间 X/Y · CC 76 移调 · CC 77 八度 · CC 78 合唱声像 · CC 91 母带音量 · CC 92 合唱音量扰动 · CC 93/94 卡农间隔/音程。清空编号并重新输入即可修改或取消映射。</div></div>`;
    h += `<div class="card"><div class="card-title">${ic('file')} MIDI 文件</div>
      <div class="card-sub">导入的 MIDI 会新建一条人声轨（同时采用文件里的 BPM）；导出的 MIDI 来自当前选中的人声轨（含轨道移调与全局移调）。</div>
      <div class="card-row"><button class="btn sm" data-act="import-midi">${ic('folder')}导入 MIDI…</button><button class="btn sm" data-act="export-midi">${ic('download')}导出当前轨 MIDI</button></div></div>`;
    return h;
  }

  const PANEL_BUILDERS = { voices: htmlVoices, plugins: htmlPlugins, audio: htmlAudio, transcribe: htmlTranscribe, train: htmlTrain, album: htmlAlbum, midi: htmlMidi, agent: htmlAgent };

  function setSide(id) {
    if (!SIDE_IDS.includes(id)) return;
    state.ui.side = id; state.ui.sideOpen = true;
    savePrefs(); renderSide();
    if (id === 'train' && !state.trainInfo) loadTrainInfo();
  }
  function renderSide() {
    if (!SIDE_IDS.includes(state.ui.side)) state.ui.side = 'voices';
    const open = !!(state.ui.sideOpen && state.ui.side);
    const pane = $('#sidePane'); if (pane) pane.classList.toggle('hidden', !open);
    applyLayoutSizes();
    $$('#rail .rail-btn').forEach((b) => b.classList.toggle('active', b.dataset.side === state.ui.side && state.ui.sideOpen));
    if (!open) return;
    const st = $('#sideTitle'); if (st) st.textContent = ts(PANEL_TITLES[state.ui.side] || '');
    const body = $('#sideBody'); if (!body) return;
    const keep = body.dataset.side === state.ui.side ? body.scrollTop : 0;
    body.dataset.side = state.ui.side;
    try { body.innerHTML = (PANEL_BUILDERS[state.ui.side] || (() => ''))(); } catch (e) { console.error('[side]', e); body.innerHTML = `<div class="empty">面板渲染失败：${esc(e.message || e)}</div>`; }
    body.scrollTop = keep;
    if (state.ui.side === 'audio') {
      drawAudioPeaks();
      renderFxSelect($('#selAddAudioFx'), '添加效果器…');
      renderFxChain($('#audioFxChain'), state.audio.fxChain || [], 'audio');
      bindFxChain($('#audioFxChain'));
    }
    if (state.ui.side === 'agent') bindAgentPanel();
    if (state.ui.side === 'train' && !state.trainInfo && !state._trainLoading) {
      state._trainLoading = true;
      loadTrainInfo().finally(() => { state._trainLoading = false; });
    }
  }

  // ------------------------------------------------------------------ 侧栏事件
  async function onSideAct(act, id, el) {
    switch (act) {
      // ---- 音色
      case 'model-import': pickFiles({ mode: 'model-import', multiple: true, accept: '.plnp,.json,.pth,.pt,.ckpt,.yaml,.yml,.bin,.txt' }); break;
      case 'model-import-dir': pickFiles({ mode: 'model-import-dir' }); break;
      case 'model-refresh': await refreshModels(); toast('模型列表已刷新'); break;
      case 'model-use': useModel(id); break;
      case 'model-plnp': {
        const mm = (state.library.models || []).find((x) => x.id === id);
        const fname = ((mm && mm.name) || id) + '.PLNP';
        if (isTauri) {
          const dest = await nativeSaveDialog({ title: '导出 .PLNP 音色包', defaultName: fname, filters: [{ name: 'PillowSinger 音色包', extensions: ['plnp'] }] });
          if (!dest) { setStatus('已取消导出'); break; }
          try {
            const res = await apiPost(`/api/models/${encodeURIComponent(id)}/plnp-to`, { path: dest });
            toast(`已导出 .PLNP 音色包：${res.path}（${fmtBytes(res.size)}）`, 'ok');
            setStatus('已导出 .PLNP：' + res.path);
          } catch (e) { toast('导出失败：' + ((e && e.message) || e), 'err'); }
        } else {
          triggerDownload(`/api/models/${encodeURIComponent(id)}/plnp`, fname);
          toast('开始下载 .PLNP 音色包');
        }
        break;
      }
      case 'reveal': await nativeReveal(id); break;
      case 'model-del': await deleteModel(id); break;
      // ---- 插件
      case 'plugins-reload': {
        const res = await apiPost('/api/plugins/reload', {});
        state.library.plugins = res.plugins || []; state.library.pluginErrors = res.errors || [];
        state.library.pluginDiag = res.diagnostics || null;
        fillFxSelects(); refreshInspector(); renderSide();
        const dsm = (res.diagnostics || {}).summary || {};
        toast(`插件已重新扫描：${state.library.plugins.length} 个${state.library.pluginErrors.length ? `，${state.library.pluginErrors.length} 个加载失败` : ''}${dsm.conflicts ? `，${dsm.conflicts} 个冲突` : ''}`, (state.library.pluginErrors.length || dsm.conflicts) ? 'err' : 'ok');
        break;
      }
      case 'fx-quick-add': addFxToActive(id); break;
      // ---- 音频
      case 'audio-upload': pickFiles({ mode: 'audio-upload', multiple: true, accept: AUDIO_ACCEPT }); break;
      case 'audio-pick': { const a = (state.audio.recent || []).find((x) => x.id === id); if (a) setCurrentAudio(a); break; }
      case 'audio-recent-add': {
        const a = (state.audio.recent || []).find((x) => x.id === id);
        if (a) { const t = addAudioTrack(a); if (t) { pushToRecent(a); toast(`已添加音频轨：${t.name}`, 'ok'); } }
        break;
      }
      case 'audio-add-track': { const cur = state.audio.current; if (!cur) { toast('请先上传或选择音频素材', 'err'); break; } const t = addAudioTrack(cur); if (t) toast(`已添加音频轨：${t.name}`, 'ok'); break; }
      case 'audio-replace': { const cur = state.audio.current; const t = activeTrack(); if (!cur) { toast('请先选择音频素材', 'err'); break; } if (!t || t.kind !== 'audio') { toast('请先在编排区选中一个音频轨', 'err'); break; } t.audio = { id: cur.id, name: cur.name, duration: cur.duration, channels: cur.channels || 2, peaks: cur.peaks, start: 0, trimStart: 0, trimEnd: cur.duration }; markDirty(); refreshInspector(); redrawAll(); renderSide(); toast(`已用「${cur.name}」替换轨道素材（片段已重置为整段）`, 'ok'); break; }
      case 'audio-analyze': await analyzeCurrentAudio(); break;
      case 'audio-env-apply': await applyWaveEdit('env'); break;
      case 'audio-draw-apply': await applyWaveEdit('draw'); break;
      case 'audio-wave-clear': state.audio.sel = null; state.audio.env = []; state.audio.draw = []; drawAudioPeaks(); setStatus('已清除波形选区 / 包络 / 绘制'); break;
      // ---- v0.11：选区快捷剪辑 / 剪贴板 / 拆分
      case 'audio-q-trim': await quickAudioEdit('trim'); break;
      case 'audio-q-delete': await quickAudioEdit('delete'); break;
      case 'audio-q-silence': await quickAudioEdit('silence'); break;
      case 'audio-q-copy': await quickAudioEdit('copy'); break;
      case 'audio-q-cut': await quickAudioEdit('cut'); break;
      case 'audio-q-paste': await quickAudioEdit('paste'); break;
      case 'audio-q-split': await quickAudioEdit('split'); break;
      case 'audio-op': startAudioOp(el.dataset.op); break;
      // ---- v0.10：素材插件效果器链
      case 'audio-fx-add': {
        const sel = $('#selAddAudioFx'); const pid = sel ? sel.value : '';
        if (!pid) { toast('先在下拉框选择一个效果器插件', 'err'); break; }
        const p = addFx(state.audio.fxChain = state.audio.fxChain || [], pid);
        if (state.ui.side === 'audio') renderSide();
        toast(`已添加效果器：${p ? p.name : pid}（调好参数后点「应用效果链到当前素材」生效）`, 'ok');
        break;
      }
      case 'audio-fx-clear': state.audio.fxChain = []; if (state.ui.side === 'audio') renderSide(); toast('已清空素材效果链'); break;
      case 'audio-fx-apply': await applyAudioFxChain(); break;
      // ---- v0.9：FFmpeg 音频工坊
      case 'ff-op': startFfOp(el.dataset.ff || ''); break;
      case 'ff-analyze': await runFfAnalyze([el.dataset.ff || '']); break;
      case 'ff-analyze-all': await runFfAnalyze(null); break;
      case 'ff-export-open': await ffExportDialog(); break;
      case 'ff-an-download': downloadFfAnImage(Number(el.dataset.idx) || 0); break;
      case 'audio-split': await splitChannels(); break;
      case 'audio-join': joinChannelsDialog(); break;
      // ---- 乐器拆分
      case 'sep-start': await startSeparate(); break;
      case 'sep-add': addSeparateStem(el.dataset.id); break;
      case 'sep-add-all': addAllSeparateStems(); break;
      // ---- 转录
      case 'tr-pick': pickFiles({ mode: 'transcribe', accept: AUDIO_ACCEPT }); break;
      case 'tr-start': await startTranscribe(); break;
      case 'tr-apply-new': applyTranscribe('new'); break;
      case 'tr-apply-replace': applyTranscribe('replace'); break;
      case 'tr-add-music': await addTranscribeMusic(); break;
      case 'tr-vc-add': await addVoiceChangeResult(); break;
      case 'tr-play': playTranscribeMusic(); break;
      // ---- 训练
      case 'train-refresh': await loadTrainInfo(true); toast('训练信息已刷新'); break;
      case 'train-dir': pickFiles({ mode: 'train-dataset' }); break;
      case 'train-start': await startTrain(); break;
      case 'train-cancel': await cancelTrain(); break;
      case 'train-export': await exportExp(el.dataset.exp || (state.train.result && state.train.result.expName) || state.train.exp, el); break;
      // ---- 专辑
      case 'album-cover': pickFiles({ mode: 'album-cover', accept: 'image/*' }); break;
      case 'album-cover-clear': state.album.cover = ''; renderSide(); break;
      case 'album-export': await startAlbumExport(); break;
      case 'album-save': {
        const r = state.album.result;
        if (!r || !r.zip) { toast('专辑还没有导出完成', 'err'); break; }
        await nativeSaveLink(r.zip, r.filename || 'album.zip');
        break;
      }
      // ---- MIDI
      case 'midi-connect': await connectMidi(); break;
      case 'synth-preview': if (window.AudioEngine) AudioEngine.audition(60, 0, 0.7, 100); break;
      case 'synth-reset': state.synth = window.AudioEngine ? AudioEngine.setSynth(SYNTH_DEFAULT) : Object.assign({}, SYNTH_DEFAULT); savePrefs(); renderSide(); toast(ts('已恢复默认试听音色'), 'ok'); break;
      case 'cc-defaults': state.ccMap = Object.assign({}, CC_DEFAULT_MAP); prefs.ccMap = state.ccMap; savePrefs(); renderSide(); toast(`已恢复默认 CC 映射（${Object.keys(CC_DEFAULT_MAP).length} 个）`, 'ok'); break;
      case 'cc-clear': state.ccMap = {}; prefs.ccMap = {}; savePrefs(); renderSide(); toast('已清空全部 CC 映射'); break;
      case 'import-midi': pickFiles({ mode: 'midi', accept: '.mid,.midi' }); break;
      case 'export-midi': exportMidi(); break;
      default: break;
    }
  }
  function onSideChange(e) {
    const el = e.target; if (!el) return;
    const ds = el.dataset || {};
    if (ds.synth) {
      const v = ds.synth === 'wave' ? String(el.value || 'triangle') : Number(el.value);
      const cfg = setSynthConfig({ [ds.synth]: v });
      const out = $(`[data-synth-out="${ds.synth}"]`);
      if (out && ds.synth !== 'wave') {
        const meta = SYNTH_SLIDER_META[ds.synth] || [2, ''];
        const nv = Number(cfg[ds.synth]);
        out.textContent = (meta[0] ? nv.toFixed(meta[0]) : String(Math.round(nv))) + meta[1];
      }
      return;
    }
    if (ds.albFmt) {
      const id = ds.albFmt; const alb = state.album;
      if (!formatsList().some((f) => f.id === id)) { el.checked = false; return; }
      if (el.checked) { if (!alb.formats.includes(id)) alb.formats.push(id); }
      else alb.formats = alb.formats.filter((x) => x !== id);
      if (!alb.formats.length) { alb.formats = [id]; el.checked = true; toast('至少保留一种专辑导出格式', 'err'); }
      return;
    }
    if (ds.albEntry) {
      const key = ds.albEntry; const alb = state.album;
      if (el.checked) alb.sel.add(key); else alb.sel.delete(key);
      return;
    }
    if (ds.ccTarget || ds.ccFor) { rebuildCcMap(); return; }
    if (el.id === 'sepModel') { state.audio.sep.model = el.value; return; }
    if (el.id === 'trMode') {
      state.transcribe.mode = el.value === 'vc' ? 'vc' : 'midi';
      state.transcribe.error = null;
      renderSide();
      return;
    }
    if (el.id === 'trVcModel') { state.transcribe.modelId = el.value; return; }
    if (el.id === 'trMusic') { state.transcribe.makeMusic = el.checked; return; }
    if (el.id === 'trPre') { state.trainForm.preprocessOnly = el.checked; return; }
    if (el.id === 'chkMidiSound') { state.ui.midiSound = el.checked; savePrefs(); return; }
    if (el.id === 'chkMidiQuant') { state.ui.midiQuant = el.checked; savePrefs(); return; }
    if (el.id === 'midiDev') { midi.select(el.value); return; }
  }
  function onSideInput(e) {
    const el = e.target; if (!el) return;
    const ds = el.dataset || {};
    if (el.id === 'trName') state.trainForm.name = el.value;
    else if (el.id === 'trDir') state.trainForm.datasetDir = el.value;
    else if (el.id === 'trSteps') state.trainForm.steps = el.value;
    else if (el.id === 'trBatch') state.trainForm.batchSize = el.value;
    else if (el.id === 'trTran') { state.transcribe.tran = clamp(Math.round(Number(el.value) || 0), -24, 24); }
    else if (el.id === 'trNoise') {
      state.transcribe.noiceScale = clamp(Number(el.value) || 0, 0, 1);
      const out = document.getElementById('trNoiseOut');
      if (out) out.textContent = state.transcribe.noiceScale.toFixed(2);
    }
    else if (el.id === 'albTitle') state.album.title = el.value;
    else if (el.id === 'albArtist') state.album.artist = el.value;
    else if (el.id === 'albYear') state.album.year = el.value;
    else if (ds.albEntryTitle) state.album.titles[ds.albEntryTitle] = el.value;
    else if (ds.ccFor) rebuildCcMap();
  }
  function rebuildCcMap() {
    const map = {};
    for (const row of $$('#sideBody .map-row')) {
      const sel = row.querySelector('[data-cc-target]'); const inp = row.querySelector('[data-cc-for]');
      if (!sel || !inp) continue;
      const target = sel.value; const raw = String(inp.value).trim();
      if (!target || raw === '') continue;
      const cc = Number(raw);
      if (!Number.isInteger(cc) || cc < 0 || cc > 127) continue;
      map[String(cc)] = target;
    }
    state.ccMap = map; prefs.ccMap = map; savePrefs();
    const el = document.getElementById('ccLast'); if (el) el.textContent = `最近 CC：—（已映射 ${Object.keys(map).length} 个控制器）`;
  }
  function useModel(id) {
    const m = (state.library.models || []).find((x) => x.id === id); if (!m) return;
    const t = activeVocal();
    if (!t) { toast('请先选中一个人声轨，再设置音色模型', 'err'); return; }
    t.modelId = id; markDirty(); refreshInspector(); renderSide();
    setStatus(`轨道「${t.name}」音色已切换为：${m.name}`);
    toast(`当前人声轨「${t.name}」已切换音色：${m.name}`, 'ok');
  }
  async function deleteModel(id) {
    const m = (state.library.models || []).find((x) => x.id === id);
    if (!m || m.builtin) { toast('内置模型不可删除', 'err'); return; }
    const ok = await confirmModal('删除音色模型', `<p>确定从模型库删除 <b>${esc(m.name || id)}</b> 吗？</p><p class="hint">会删除 models/voices/${esc(id)} 目录（含 PLNP 源文件与权重）；引用它的轨道会自动回退到默认音色。</p>`, '删除', true);
    if (!ok) return;
    try {
      await api(`/api/models/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await refreshModels();
      refreshInspector(); renderSide();
      toast(`已删除模型：${m.name || id}`, 'ok');
    } catch (e) { toast('删除失败：' + (e.message || e), 'err'); }
  }
  function openModelImportModal(files, paths) {
    const byPaths = Array.isArray(paths) && paths.length > 0;
    const names = byPaths ? paths.map((p) => baseName(p)) : (files || []).map((f) => f.name);
    const m = openModal('导入音色模型 / .PLNP', `
      <div class="form-row"><label>名称</label><input id="miName" maxlength="60" placeholder="留空自动识别（或使用 .PLNP 包内名称）"></div>
      <div class="form-row"><label>说明</label><input id="miDesc" maxlength="120" placeholder="可选"></div>
      <div class="form-row"><label>说话人</label><input id="miSpk" maxlength="40" placeholder="可选（多说话人模型）"></div>
      <div class="hint">已选${byPaths ? '本机路径' : '文件'}：${names.map(esc).join('、')}</div>
      <div class="hint">· 单个 .PLNP 文件：直接导入音色包<br>· so-vits-svc 4.x：选择 config.json + G_*.pth（+ 可选 cover 图片）<br>· MOREVits：选择模型目录里的 config.json 与权重<br>· 也可直接选整个模型文件夹，或把模型文件夹拖进窗口</div>
      <div class="btn-row" style="justify-content:flex-end;margin-bottom:0"><button class="btn" data-modal-close>取消</button><button class="btn primary" data-modal-go id="miGo">导入</button></div>`);
    $('#miGo', m.root).onclick = async () => {
      const meta = { name: $('#miName', m.root).value.trim(), description: $('#miDesc', m.root).value.trim(), speaker: $('#miSpk', m.root).value.trim() };
      m.busy(true);
      try {
        let res;
        if (byPaths) {
          res = await apiPost('/api/models/import-path', { paths, name: meta.name, description: meta.description, speaker: meta.speaker, kind: '' });
        } else {
          const fd = new FormData();
          for (const f of files) fd.append('files', f, f.name);
          fd.append('name', meta.name);
          fd.append('description', meta.description);
          fd.append('speaker', meta.speaker);
          fd.append('kind', '');
          res = await api('/api/models/import', { method: 'POST', body: fd });
        }
        m.close();
        await refreshModels();
        const nm = res.model || {};
        const t = activeVocal();
        if (t && nm.id) { t.modelId = nm.id; markDirty(); }
        refreshInspector(); renderSide();
        toast(`已导入并安装音色「${nm.name || nm.id}」`, 'ok');
        setStatus(`音色模型已安装：${nm.name || nm.id}（${nm.kindLabel || nm.kind || ''}）`);
      } catch (e) { m.busy(false); toast('导入失败：' + ((e && e.message) || e), 'err'); }
    };
  }

  // ------------------------------------------------------------------ MIDI 文件
  async function importMidiFile(file) {
    if (!file) return;
    let score;
    try { score = MIDI.parseMidi(await file.arrayBuffer()); } catch (e) { toast('MIDI 读取失败：' + (e.message || e), 'err'); return; }
    if (!score.notes || !score.notes.length) { toast('MIDI 文件里没有音符', 'err'); return; }
    if (state.tracks.length >= MAX_TRACKS) { toast(`轨道已达上限 ${MAX_TRACKS}`, 'err'); return; }
    const before = app.snapshot();
    const notes = score.notes.slice(0, MAX_NOTES).map((n) => ({ start: Math.max(0, round3(n.start)), dur: clamp(round3(n.dur), 0.06, 64), pitch: clamp(Math.round(n.pitch), MIN_PITCH, MAX_PITCH), vel: clamp(Math.round(n.vel || 100), 1, 127), lyric: '' }));
    state.bpm = clamp(Math.round(score.bpm), 40, 220);
    const t = addVocalTrack({ name: ('MIDI · ' + file.name.replace(/\.[^.]+$/, '')).slice(0, 40), notes: [] });
    if (!t) return;
    t.notes = notes.map((n) => ({ id: state.nextNoteId++, ...n })).sort((a, b) => a.start - b.start || a.pitch - b.pitch);
    app.pushUndoSnapshot(before);
    markDirty(); syncInputsFromState(); refreshInspector(); updateInfo(); timeline.redraw();
    if (editor) { editor.clampScroll(); editor.redraw(); }
    toast(`已导入 MIDI：${t.notes.length} 个音符 · ${state.bpm} BPM`, 'ok');
    setStatus(`已从 ${file.name} 导入 ${t.notes.length} 个音符到新轨道「${t.name}」`);
  }
  async function importMidiFromPath(p) {
    if (!p) return;
    if (!isTauri) {
      // 浏览器没有读取本机路径的能力，退回到文件选择框
      pickFiles({ mode: 'midi', accept: '.mid,.midi' });
      return;
    }
    try {
      const f = await readLocalFileAsFile(p);
      await importMidiFile(f);
    } catch (e) { toast('导入 MIDI 失败：' + ((e && e.message) || e), 'err'); }
  }
  function exportMidi() {
    const t = activeVocal();
    if (!t || !t.notes.length) { toast('当前轨没有可导出的音符（请选中有人声音符的轨道）', 'err'); return; }
    const bytes = MIDI.writeMidi({ bpm: state.bpm, transpose: state.transpose + (t.transpose || 0), notes: t.notes, trackName: t.name });
    const fname = `${safeName(state.title)}_${safeName(t.name)}.mid`;
    if (isTauri) {
      (async () => {
        const dest = await nativeSaveDialog({ title: '导出当前轨 MIDI', defaultName: fname, filters: [{ name: 'MIDI 文件', extensions: ['mid'] }] });
        if (!dest) { setStatus('已取消导出 MIDI'); return; }
        try {
          const saved = await invokeTauri('write_local_file', { path: dest, bytes: Array.from(bytes) });
          toast('已导出 MIDI：' + saved, 'ok'); setStatus('已导出 MIDI：' + saved);
        } catch (e) { toast('导出 MIDI 失败：' + ((e && e.message) || e), 'err'); }
      })().catch((e) => toast('导出 MIDI 失败：' + ((e && e.message) || e), 'err'));
      return;
    }
    downloadBlob(fname, new Blob([bytes], { type: 'audio/midi' }));
    toast('已导出 MIDI 文件', 'ok');
  }

  // ------------------------------------------------------------------ 应用控制
  function toggleSidePane() { state.ui.sideOpen = !state.ui.sideOpen; savePrefs(); renderSide(); }
  function buildRail() {
    const rail = $('#rail'); if (!rail) return;
    const items = [
      { side: 'voices', icon: 'mic', title: '音色模型' },
      { side: 'plugins', icon: 'plug', title: '插件与效果' },
      { side: 'audio', icon: 'waveform', title: '音频工具（上传 / 处理 / 分析）' },
      { side: 'transcribe', icon: 'activity', title: '人声转录（歌词 / 拼音 / MIDI / 伴奏）' },
      { side: 'train', icon: 'graduation', title: '训练音色（训练后导出 .PLNP）' },
      { side: 'album', icon: 'disc', title: '专辑导出' },
      { side: 'agent', icon: 'sparkle', title: 'AI Agent 编曲助手' },
      { sep: true },
      { side: 'midi', icon: 'cable', title: 'MIDI 设备与 CC 映射' },
      { spacer: true },
      { side: '__settings', icon: 'sliders', title: '设置中心（语言 / 音频 / 模型 / AI Agent）' },
      { side: 'help', icon: 'help', title: '快捷键与使用说明' },
    ];
    rail.innerHTML = items.map((it) => {
      if (it.sep) return '<div class="rail-sep"></div>';
      if (it.spacer) return '<div class="rail-spacer"></div>';
      return `<button class="rail-btn" data-side="${it.side}" title="${esc(ts(it.title))}">${ic(it.icon)}</button>`;
    }).join('');
  }
  const FX_MENU = [];
  for (const cat of AUDIO_OP_CATS) {
    FX_MENU.push(['§' + cat, '']);
    for (const o of AUDIO_OPS.filter((x) => x.cat === cat)) FX_MENU.push([o.label + (o.params && o.params.length ? '…' : ''), 'op:' + o.op, '', o.desc || '']);
  }
  // v0.9：FFmpeg 滤镜 / 分析目录加载后，把 FFmpeg 分组追加进「效果器」与「分析」菜单（就地更新，不替换数组）
  function syncFfMenus() {
    const ff = state.library.ff;
    for (let i = FX_MENU.length - 1; i >= 0; i--) {
      const a = String((FX_MENU[i] && FX_MENU[i][1]) || '');
      if (a.startsWith('ffop:')) FX_MENU.splice(i, 1);
    }
    const anMenu = MENUS && MENUS['分析'];
    if (Array.isArray(anMenu)) {
      for (let i = anMenu.length - 1; i >= 0; i--) {
        const a = String((anMenu[i] && anMenu[i][1]) || '');
        if (a.startsWith('ffan:')) anMenu.splice(i, 1);
      }
    }
    if (!ff) return;
    for (const cat of (ff.categories || [])) {
      FX_MENU.push(['§' + cat, '']);
      for (const o of (ff.ops || []).filter((x) => x.cat === cat)) FX_MENU.push([o.label + (o.disabled ? '（停用）' : ((o.params && o.params.length) ? '…' : '')), 'ffop:' + o.id, '', (o.desc || '') + (o.disabled && o.reason ? ' — ' + o.reason : '')]);
    }
    if (Array.isArray(anMenu)) {
      while (anMenu.length && anMenu[anMenu.length - 1] && anMenu[anMenu.length - 1][0] === '-') anMenu.pop();
      anMenu.push(['-']);
      anMenu.push(['§FFmpeg 分析 / 频谱图', '']);
      for (const a of (ff.analysis || [])) anMenu.push([a.label, 'ffan:' + a.id, '', a.desc || '']);
    }
  }
  // v0.6：完整 11 个 Audacity 风格菜单（文件 / 编辑 / 选择 / 视图 / 录音 / 轨道 / 生成 / 效果器 / 分析 / 工具 / 帮助）
  const MENUS = {
    文件: [
      ['新建工程', 'new', 'Ctrl+N'], ['打开工程 (.psproj)…', 'open-project', 'Ctrl+O'], ['关闭工程（返回欢迎页）', 'close-project'], ['-'], ['保存工程', 'save', 'Ctrl+S'], ['工程另存为压缩包 (.psproj)…', 'save-file'], ['-'],
      ['重命名工程…', 'rename-project'], ['设置中心…', 'settings', 'Ctrl+,'], ['-'], ['导入 MIDI…', 'import-midi'], ['导出当前轨 MIDI', 'export-midi'], ['导入音频…', 'audio-upload'], ['-'],
      ['导入音色模型 / .PLNP…', 'import-model'], ['导出专辑…', 'goto-album'], ['导出混音设置…', 'goto-export'],
    ],
    编辑: [
      ['撤销', 'undo', 'Ctrl+Z'], ['重做', 'redo', 'Ctrl+Y'], ['-'], ['全选音符（当前轨）', 'select-all', 'Ctrl+A'], ['删除所选音符', 'delete-selected', 'Delete'], ['-'],
      ['添加人声轨', 'add-vocal'], ['添加音频轨', 'add-audio'], ['复制当前轨', 'dup-track'], ['删除当前轨', 'del-track'], ['-'],
      ['逐字填词（歌词框 → 音符）', 'fill-lyrics'], ['填入「啦」', 'fill-lala'], ['-'],
      ['合唱联动（展开 / 收起声部调节）', 'chorus-link'], ['添加片段声道（播放头起 4 拍）', 'add-seg'], ['在播放头拆分当前音频轨', 'audio-split-playhead'], ['-'],
      ['音频设置（输入 / 输出设备）…', 'audio-setup'], ['获取效果（重新扫描插件）…', 'get-effects'], ['-'],
      ['自动润色（人性化时值与力度）', 'humanize'],
    ],
    选择: [
      ['全选音符（当前轨）', 'select-all', 'Ctrl+A'], ['取消选择', 'sel-none'], ['-'],
      ['选择播放头之后的音符', 'sel-after'], ['选择播放头之前的音符', 'sel-before'], ['按时间范围选择…', 'sel-range'], ['-'],
      ['存储选区', 'sel-store'], ['恢复选区', 'sel-recall'], ['-'],
      ['音频选区：开始 → 播放头', 'aud-sel-start'], ['音频选区：播放头 → 结束', 'aud-sel-end'], ['音频选区：整段素材', 'aud-sel-all'], ['清除音频选区', 'aud-sel-none'],
    ],
    视图: [
      ['显示 / 隐藏侧栏', 'toggle-side'], ['显示 / 隐藏检查器', 'toggle-insp'], ['折叠 / 展开编排区', 'toggle-arrange'], ['-'],
      ['横向放大', 'zoom-h-in', 'Ctrl+='], ['横向缩小', 'zoom-h-out', 'Ctrl+-'], ['纵向放大', 'zoom-v-in'], ['纵向缩小', 'zoom-v-out'], ['-'],
      ['缩放到选区', 'zoom-to-sel'], ['缩放切换', 'zoom-toggle'], ['缩放到适配', 'zoom-fit'], ['选区适配宽度', 'fit-sel-w'], ['选区适配高度', 'fit-sel-h'], ['-'],
      ['轨道行高放大', 'rowh-in'], ['轨道行高缩小', 'rowh-out'], ['重置缩放', 'zoom-reset', 'Ctrl+0'], ['重置面板尺寸', 'reset-layout'], ['-'],
      ['工作区：现代', 'ws:modern'], ['工作区：经典', 'ws:classic'], ['工作区：精简', 'ws:minimal'], ['切换时间码格式（时:分.毫秒 / 时h分m秒s / 秒 / 采样）', 'cycle-timefmt'], ['-'],
      ['选择工具', 'tool-select', 'V'], ['包络工具', 'tool-envelope', 'N'], ['绘制工具', 'tool-draw', 'D'], ['多工具', 'tool-multi', 'M'], ['画笔工具', 'tool-pencil', 'B'], ['橡皮工具', 'tool-eraser', 'E'],
    ],
    录音: [
      ['开始 / 停止音频录制（麦克风）', 'rec-audio', 'Ctrl+Shift+R'], ['录制 MIDI（当前人声轨）', 'record'], ['停止', 'stop'], ['-'],
      ['循环播放（开关）', 'toggle-loop', 'L'], ['-'],
      ['音频设置（输入 / 输出设备、采样率）…', 'audio-setup'], ['麦克风电平监听（开关）', 'toggle-mic'], ['生成测试音（440 Hz）', 'test-tone'],
    ],
    轨道: [
      ['添加人声轨', 'add-vocal'], ['添加音频轨', 'add-audio'], ['-'],
      ['复制当前轨', 'dup-track'], ['删除当前轨', 'del-track'], ['重命名轨道…', 'track-rename'], ['-'],
      ['上移轨道', 'track-up'], ['下移轨道', 'track-down'], ['选择上一轨', 'track-prev'], ['选择下一轨', 'track-next'], ['-'],
      ['静音当前轨', 'track-mute'], ['独奏当前轨', 'track-solo'], ['-'],
      ['对齐到播放头（首个音符移到播放头）', 'track-align'], ['生成三度和声轨', 'harmony-track'], ['-'],
      ['在播放头拆分当前音频轨', 'audio-split-playhead'], ['音频轨：恢复整段素材（重置起点 / 裁剪）', 'audio-clip-reset'],
    ],
    生成: [
      ['静音 Silence…', 'gen:silence'], ['音调 Tone…', 'gen:tone'], ['Chirp 扫频…', 'gen:chirp'], ['噪声 Noise…', 'gen:noise'],
      ['DTMF 双音…', 'gen:dtmf'], ['节拍节奏…', 'gen:rhythm'], ['拨弦 Pluck…', 'gen:pluck'], ['-'],
      ['生成并添加为新音频轨…', 'gen-track'], ['自动伴奏（生成和弦伴奏轨）', 'auto-accomp'],
    ],
    效果器: FX_MENU,
    分析: [
      ['分析当前音频素材', 'analyze-audio'], ['检测 BPM 并写入工程', 'detect-bpm'], ['-'],
      ['在侧栏查看分析结果', 'goto-audio'], ['工程统计（音符 / 音域 / 调性）', 'project-stats'],
    ],
    工具: [
      ['合成并试听', 'render', 'Ctrl+Enter'], ['播放 / 暂停', 'play', 'Space'], ['暂停 / 继续', 'pause', 'P'], ['回到开头', 'home', 'Home'], ['跳到末尾', 'end', 'End'], ['MIDI 录音', 'record'], ['音频录制（麦克风）', 'rec-audio'], ['-'],
      ['选择工具', 'tool-select'], ['包络工具', 'tool-envelope'], ['绘制工具', 'tool-draw'], ['多工具', 'tool-multi'], ['-'],
      ['音频设置…', 'audio-setup'], ['分享音频…', 'share-audio'], ['获取效果…', 'get-effects'], ['-'],
      ['插件管理器（自检 / 权限 / 冲突）…', 'plugin-manager'], ['-'],
      ['音色模型…', 'side-voices'], ['插件与效果…', 'side-plugins'], ['音频工具…', 'side-audio'], ['人声转录…', 'side-transcribe'],
      ['训练音色…', 'side-train'], ['专辑导出…', 'side-album'], ['MIDI 控制与 CC 映射…', 'side-midi'], ['AI Agent 助手…', 'side-agent'], ['-'],
      ['设置中心…', 'settings', 'Ctrl+,'], ['切换界面语言（中 / EN / 日本語）', 'cycle-locale'],
    ],
    帮助: [['快捷键与使用说明', 'help'], ['日志审计…', 'audit'], ['工作检查…', 'diagnostics'], ['关于 PillowSinger Studio', 'about']],
  };
  function buildMenus() {
    const bar = $('#menubar'); if (!bar) return;
    bar.innerHTML = Object.keys(MENUS).map((name) => `<button class="menu-btn" data-menu="${esc(name)}">${esc(ts(name))}</button>`).join('');
  }
  function closeMenus() {
    const pop = $('#menuPop'); if (pop) pop.classList.add('hidden');
    const ctx = $('#ctxMenu'); if (ctx) ctx.classList.add('hidden');
    const rm = $('#rollMenu'); if (rm) rm.classList.add('hidden');
    const am = $('#appMenu'); if (am) am.classList.add('hidden');
    $$('#menubar .menu-btn').forEach((b) => b.classList.remove('open'));
  }
  function openMenu(name, btn) {
    const pop = $('#menuPop'); if (!pop) return;
    if (!pop.classList.contains('hidden') && btn.classList.contains('open')) { closeMenus(); return; }
    const items = MENUS[name] || [];
    pop.innerHTML = items.map((it) => {
      if (it[0] === '-') return '<div class="menu-sep"></div>';
      if (String(it[0]).charAt(0) === '§') return `<div class="menu-label">${esc(ts(String(it[0]).slice(1)))}</div>`;
      return `<button class="menu-item" data-act="${esc(it[1])}"${it[3] ? ` title="${esc(ts(it[3]))}"` : ''}><span>${esc(ts(it[0]))}</span>${it[2] ? `<span class="k">${esc(it[2])}</span>` : ''}</button>`;
    }).join('');
    pop.classList.remove('hidden');
    $$('#menubar .menu-btn').forEach((b) => b.classList.toggle('open', b === btn));
    const r = btn.getBoundingClientRect();
    const w = pop.offsetWidth || 210;
    let left = r.left; const maxL = window.innerWidth - w - 6;
    if (left > maxL) left = Math.max(6, maxL);
    pop.style.left = left + 'px'; pop.style.top = (r.bottom + 2) + 'px';
  }
  const NO_PROJECT_ACTS = new Set(['new', 'open-project', 'settings', 'help', 'about', 'cycle-locale', 'plugin-manager', 'audio-setup', 'get-effects', 'audit', 'diagnostics', 'side-voices', 'side-plugins', 'side-audio', 'side-transcribe', 'side-train', 'side-album', 'side-midi', 'side-agent', 'toggle-side', 'toggle-insp', 'toggle-arrange', 'zoom-fit', 'zoom-reset']);
  async function runAction(act) {
    if (!state.hasProject && !NO_PROJECT_ACTS.has(act)) { toast(ts('请先新建或打开工程'), 'err'); return; }
    auditEvent('ui', '菜单动作', String(act || ''));
    switch (act) {
      case 'new': await newProject(); break;
      case 'close-project': closeProject(); break;
      case 'open-project': pickFiles({ mode: 'project', accept: '.psproj,.zip,.json' }); break;
      case 'save': saveNow(true); break;
      case 'save-file': saveProjectFile(); break;
      case 'rename-project': renameProjectDialog(); break;
      case 'import-midi': pickFiles({ mode: 'midi', accept: '.mid,.midi' }); break;
      case 'export-midi': exportMidi(); break;
      case 'import-model': pickFiles({ mode: 'model-import', multiple: true, accept: '.plnp,.json,.pth,.pt,.ckpt,.yaml,.yml,.bin,.txt' }); break;
      case 'goto-album': setSide('album'); break;
      case 'goto-export': openMixTab(); break;
      case 'undo': undo(); break;
      case 'redo': redo(); break;
      case 'select-all': selectAll(); break;
      case 'delete-selected': deleteSelected(); break;
      case 'add-vocal': { const t = addVocalTrack(); if (t) setStatus('已添加人声轨：' + t.name); break; }
      case 'add-audio': addAudioFromTool(); break;
      case 'dup-track': duplicateActiveTrack(); break;
      case 'del-track': await deleteActiveTrack(); break;
      case 'fill-lyrics': fillLyrics(false); break;
      case 'fill-lala': fillLyrics(true); break;
      case 'chorus-link': { const b = $('#btnChorusLink'); if (b) b.click(); break; }
      case 'add-seg': addSegmentAtPlayhead(); break;
      case 'audio-split-playhead': splitAudioTrackAtPlayhead(); break;
      case 'audio-clip-reset': {
        const t = activeTrack();
        if (!t || t.kind !== 'audio' || !t.audio || !t.audio.id) { toast('请先选中一个已有素材的音频轨', 'err'); break; }
        app.setAudioClip(t.id, { start: 0, trimStart: 0, trimEnd: Number(t.audio.duration) || 0 });
        toast('已恢复为整段素材（起点 0 拍，保留全部时长）', 'ok');
        break;
      }
      case 'toggle-side': toggleSidePane(); break;
      case 'toggle-insp': toggleInspector(); break;
      case 'toggle-arrange': toggleArrange(); break;
      case 'zoom-h-in': zoomBy(1.22); break;
      case 'zoom-h-out': zoomBy(0.82); break;
      case 'zoom-v-in': state.rowH = clamp(state.rowH + 2, 10, 30); if (editor) { editor.clampScroll(); editor.redraw(); } syncScrollUI(); break;
      case 'zoom-v-out': state.rowH = clamp(state.rowH - 2, 10, 30); if (editor) { editor.clampScroll(); editor.redraw(); } syncScrollUI(); break;
      case 'rowh-in': setLaneH(state.ui.laneH + 4); break;
      case 'rowh-out': setLaneH(state.ui.laneH - 4); break;
      case 'zoom-reset': state.pxPerBeat = 96; state.rowH = 16; afterZoom(); if (editor) { editor.clampScroll(); editor.redraw(); } break;
      case 'reset-layout': resetLayoutSizes(); break;
      case 'tool-select': setTool('select'); break;
      case 'tool-pencil': setTool('pencil'); break;
      case 'tool-eraser': setTool('eraser'); break;
      case 'render': renderProject(); break;
      case 'play': togglePlay(); break;
      case 'home': goToStart(); break;
      case 'record': toggleRecording(); break;
      case 'side-voices': case 'side-plugins': case 'side-audio': case 'side-transcribe': case 'side-train': case 'side-album': case 'side-midi': setSide(act.slice(5)); break;
      case 'help': openHelp(); break;
      case 'about': openAbout(); break;
      // ---- v0.6：Audacity 风格菜单项
      case 'audio-upload': pickFiles({ mode: 'audio-upload', multiple: true, accept: AUDIO_ACCEPT }); break;
      case 'sel-none': app.clearSelection(); if (editor) editor.redraw(); refreshInspector(); setStatus('已取消选择'); break;
      case 'sel-after': selectNotesBy((n) => n.start >= state.playhead - 1e-6, '选择播放头之后的音符'); break;
      case 'sel-before': selectNotesBy((n) => n.start < state.playhead - 1e-6, '选择播放头之前的音符'); break;
      case 'sel-range': selectRangeDialog(); break;
      case 'sel-store': storeSelection(); break;
      case 'sel-recall': recallSelection(); break;
      case 'aud-sel-start': setAudioSel('start'); break;
      case 'aud-sel-end': setAudioSel('end'); break;
      case 'aud-sel-all': setAudioSel('all'); break;
      case 'aud-sel-none': setAudioSel('none'); break;
      case 'zoom-to-sel': zoomToSelection(); break;
      case 'zoom-toggle': zoomToggle(); break;
      case 'zoom-fit': zoomFitAll(true); break;
      case 'fit-sel-w': fitSelWidth(true); break;
      case 'fit-sel-h': fitSelHeight(true); break;
      case 'tool-envelope': setTool('envelope'); break;
      case 'tool-draw': setTool('draw'); break;
      case 'tool-multi': setTool('multi'); break;
      case 'rec-audio': toggleAudioRecord(); break;
      case 'toggle-loop': toggleLoop(); break;
      case 'pause': togglePause(); break;
      case 'end': goToEnd(); break;
      case 'stop': stopTransport(); setStatus('已停止'); break;
      case 'toggle-mic': toggleMicMonitor(); break;
      case 'test-tone': playTestTone(); break;
      case 'metronome': toggleMetronome(); break;
      case 'audio-setup': openAudioSetup(); break;
      case 'share-audio': openShareDialog(); break;
      case 'get-effects': getEffects(); break;
      case 'track-up': moveActiveTrack(-1); break;
      case 'track-down': moveActiveTrack(1); break;
      case 'track-rename': renameTrackDialog(); break;
      case 'track-mute': { const tm = activeTrack(); if (tm) toggleTrackFlag(tm.id, 'muted'); break; }
      case 'track-solo': { const ts = activeTrack(); if (ts) toggleTrackFlag(ts.id, 'solo'); break; }
      case 'track-align': alignTrackToPlayhead(); break;
      case 'track-prev': selectTrackByStep(-1); break;
      case 'track-next': selectTrackByStep(1); break;
      case 'gen-track': generateDialog('tone', true); break;
      // ---- v0.7：设置中心 / AI Agent / 多语言 / 润色 / 和声 / 伴奏 / 统计
      case 'settings': openSettingsCenter(); break;
      case 'settings-lang': openSettingsCenter('general'); break;
      case 'audit': openSettingsCenter('audit'); break;
      case 'diagnostics': openSettingsCenter('diagnostics'); break;
      case 'shortcuts': openSettingsCenter('shortcuts'); break;
      case 'side-agent': setSide('agent'); break;
      case 'cycle-locale': cycleLocale(); break;
      case 'humanize': humanizeActiveTrack(); break;
      case 'harmony-track': createHarmonyTrack(); break;
      case 'auto-accomp': createAutoAccompaniment(); break;
      case 'project-stats': showProjectStats(); break;
      case 'plugin-manager': openPluginManager(); break;
      case 'ws:modern': applyWorkspace('modern'); break;
      case 'ws:classic': applyWorkspace('classic'); break;
      case 'ws:minimal': applyWorkspace('minimal'); break;
      case 'cycle-timefmt': cycleTimeFormat(); break;
      case 'analyze-audio': analyzeAudioFromMenu(); break;
      case 'detect-bpm': detectBpmFromAudio(); break;
      case 'goto-audio': setSide('audio'); break;
      default:
        if (String(act).startsWith('op:')) startAudioOp(String(act).slice(3));
        else if (String(act).startsWith('ffop:')) startFfOp(String(act).slice(5));
        else if (String(act).startsWith('ffan:')) runFfAnalyze([String(act).slice(5)]);
        else if (String(act).startsWith('gen:')) generateDialog(String(act).slice(4), false);
        break;
    }
  }
  // ================================================================== v0.6：Audacity 风格菜单 / 工具条 / 波形编辑器 / 缩放
  // ------------------------------------------------------------------ 选择菜单
  function selectNotesBy(pred, label) {
    const t = activeVocal(); if (!t) { toast('请先选中一个人声轨', 'err'); return; }
    const ids = t.notes.filter(pred).map((n) => n.id);
    app.setSelection(new Set(ids));
    if (editor) editor.redraw();
    refreshInspector();
    setStatus(`${label}：${ids.length} 个音符`);
    if (!ids.length) toast(`${label}：没有符合条件的音符`);
  }
  function selectRangeDialog() {
    const t = activeVocal(); if (!t) { toast('请先选中一个人声轨', 'err'); return; }
    const from = Math.max(0, Math.round(state.playhead * 4) / 4);
    const m = openModal('按时间范围选择音符', `<div class="form-row"><label>起始拍</label><input id="srFrom" type="number" step="0.25" value="${from}"></div>
      <div class="form-row"><label>结束拍</label><input id="srTo" type="number" step="0.25" value="${from + 4}"></div>
      <div class="hint">选中与 [起始拍, 结束拍) 有交集的音符。</div>
      <div class="btn-row" style="justify-content:flex-end;margin-bottom:0"><button class="btn" data-modal-close>取消</button><button class="btn primary" data-modal-go id="srGo">选择</button></div>`);
    const a0 = $('#srFrom', m.root), a1 = $('#srTo', m.root);
    [a0, a1].forEach((el) => el.addEventListener('keydown', (ev) => ev.stopPropagation()));
    $('#srGo', m.root).onclick = () => {
      const a = Number(a0.value), b = Number(a1.value);
      if (!Number.isFinite(a) || !Number.isFinite(b)) { toast('请输入有效的拍数', 'err'); return; }
      const lo = Math.min(a, b), hi = Math.max(a, b);
      m.close();
      selectNotesBy((n) => n.start + n.dur > lo && n.start < hi, `选择 ${lo.toFixed(2)}–${hi.toFixed(2)} 拍内音符`);
    };
  }
  function storeSelection() {
    const t = activeVocal(); if (!t) { toast('请先选中一个人声轨', 'err'); return; }
    state.selectionStore = { trackId: t.id, ids: [...state.selection] };
    setStatus(`已存储选区：${state.selection.size} 个音符`);
    toast(`已存储选区（${state.selection.size} 个音符）`);
  }
  function recallSelection() {
    const st = state.selectionStore; if (!st) { toast('还没有存储过选区', 'err'); return; }
    const owner = state.tracks.find((x) => x.id === st.trackId || (x.kind === 'vocal' && x.notes.some((n) => st.ids.includes(n.id))));
    if (!owner) { toast('存储选区里的音符已不存在', 'err'); return; }
    if (owner.id !== state.activeTrackId) app.selectTrack(owner.id);
    const valid = (owner.notes || []).filter((n) => st.ids.includes(n.id)).map((n) => n.id);
    app.setSelection(new Set(valid));
    if (editor) editor.redraw();
    refreshInspector();
    setStatus(`已恢复选区：${valid.length} 个音符（${owner.name}）`);
  }
  // ------------------------------------------------------------------ 音频选区（波形编辑）
  function audioDur() { const cur = state.audio.current; return cur ? Math.max(0, Number(cur.duration) || 0) : 0; }
  function headSec() { return state.playhead * 60 / Math.max(1, state.bpm); }
  function setAudioSel(kind) {
    const cur = state.audio.current; if (!cur) { toast('请先在「音频工具」导入或选择音频素材', 'err'); setSide('audio'); return; }
    const dur = audioDur();
    const h = clamp(headSec(), 0, dur);
    if (kind === 'all') state.audio.sel = { start: 0, end: dur };
    else if (kind === 'none') state.audio.sel = null;
    else if (kind === 'start') state.audio.sel = h > 0.01 ? { start: 0, end: h } : null;
    else if (kind === 'end') state.audio.sel = h < dur - 0.01 ? { start: h, end: dur } : null;
    if (state.ui.side !== 'audio' || !state.ui.sideOpen) setSide('audio'); else { drawAudioPeaks(); updateWaveInfo(); }
    const sl = state.audio.sel;
    setStatus(sl ? `音频选区：${sl.start.toFixed(2)} – ${sl.end.toFixed(2)} s（${(sl.end - sl.start).toFixed(2)} s）` : '已清除音频选区');
  }
  function updateWaveInfo() {
    const el = $('#auWaveInfo'); if (!el) return;
    const cur = state.audio.current;
    if (!cur) { el.textContent = '波形编辑器：先导入或选择一个音频素材'; return; }
    const sel = state.audio.sel, env = state.audio.env || [], dw = state.audio.draw || [];
    const toolName = { select: '选择', envelope: '包络', draw: '绘制', multi: '多工具', pencil: '画笔', eraser: '橡皮' }[state.tool] || state.tool;
    const parts = [`工具：${toolName}`];
    if (sel) parts.push(`选区 ${sel.start.toFixed(2)}–${sel.end.toFixed(2)} s（${(sel.end - sel.start).toFixed(2)} s）`);
    if (env.length) parts.push(`包络 ${env.length} 点`);
    if (dw.length) parts.push(`绘制 ${dw.length} 点`);
    if (!sel && !env.length && !dw.length) parts.push('拖动选择 · Shift+点击 播放头 · N 包络 · D 绘制');
    parts.push(`播放头 ${clamp(headSec(), 0, audioDur()).toFixed(2)} s`);
    el.textContent = parts.join(' · ');
  }
  const waveDrag = { active: false, mode: '', idx: -1, cur: '', t0: 0 };
  function bindWaveEditor() {
    const body = $('#sideBody'); if (!body) return;
    const evPos = (cv, e) => {
      const r = cv.getBoundingClientRect();
      const dur = Math.max(0.01, audioDur());
      const rx = clamp((e.clientX - r.left) / Math.max(1, r.width), 0, 1);
      const ry = clamp((e.clientY - r.top) / Math.max(1, r.height), 0, 1);
      return { t: rx * dur, rx, ry, px: e.clientX - r.left, py: e.clientY - r.top, r };
    };
    body.addEventListener('pointerdown', (e) => {
      const cv = (e.target && e.target.id === 'auPeaks') ? e.target : null;
      if (!cv || e.button === 2) return;
      const cur = state.audio.current; if (!cur) return;
      const dur = audioDur(); if (dur <= 0) return;
      e.preventDefault();
      try { cv.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
      const { t, ry, px, py, r } = evPos(cv, e);
      const tool = state.tool;
      waveDrag.cur = cur.id;
      // v0.11：Shift + 点击波形 = 定位播放头（橙色线）；不改变选区
      if (e.shiftKey && tool !== 'envelope' && tool !== 'draw') {
        const tt = clamp(t, 0, dur);
        const beat = Math.round((tt * state.bpm / 60) * 100) / 100;
        if (typeof app !== 'undefined' && app && app.setPlayhead) app.setPlayhead(beat); else state.playhead = beat;
        drawAudioPeaks();
        setStatus(`播放头：${tt.toFixed(2)} s（${beat} 拍）`);
        return;
      }
      if (tool === 'envelope') {
        const env = state.audio.env || (state.audio.env = []);
        let hit = -1, best = 14;
        env.forEach((p, i) => {
          const qx = clamp(p[0] / dur, 0, 1) * r.width;
          const qy = (1 - clamp(p[1] / 2, 0, 1)) * r.height;
          const d = Math.hypot(qx - px, qy - py);
          if (d < best) { best = d; hit = i; }
        });
        if (hit >= 0) waveDrag.idx = hit;
        else {
          let k = env.findIndex((p) => p[0] > t); if (k < 0) k = env.length;
          env.splice(k, 0, [Math.round(t * 1000) / 1000, Math.round(clamp(2 * (1 - ry), 0, 2) * 100) / 100]);
          waveDrag.idx = k;
          if (env.length > 64) { env.splice(32, 1); waveDrag.idx = Math.min(waveDrag.idx, env.length - 1); }
        }
        waveDrag.active = true; waveDrag.mode = 'env';
        drawAudioPeaks(); setStatus(`包络折点：${state.audio.env.length} 个（点击「应用包络」生成新素材）`);
        return;
      }
      if (tool === 'draw') {
        const dw = state.audio.draw || (state.audio.draw = []);
        dw.push([Math.round(t * 1000) / 1000, Math.round(clamp(1 - ry, 0, 1) * 100) / 100]);
        if (dw.length > 400) dw.shift();
        waveDrag.active = true; waveDrag.mode = 'draw';
        drawAudioPeaks(); setStatus(`手绘幅度：${dw.length} 点（按住拖动连续绘制，再点「应用绘制」）`);
        return;
      }
      waveDrag.active = true; waveDrag.mode = 'sel'; waveDrag.t0 = t;
      state.audio.sel = { start: t, end: t };
      drawAudioPeaks();
    });
    body.addEventListener('pointermove', (e) => {
      if (!waveDrag.active) return;
      const cv = document.getElementById('auPeaks'); if (!cv) return;
      const cur = state.audio.current; if (!cur || cur.id !== waveDrag.cur) return;
      const dur = audioDur(); if (dur <= 0) return;
      const { t, ry } = evPos(cv, e);
      if (waveDrag.mode === 'env') {
        const env = state.audio.env || []; const i = waveDrag.idx; if (!env[i]) return;
        const p = env[i];
        p[0] = Math.round(clamp(t, 0, dur) * 1000) / 1000; p[1] = Math.round(clamp(2 * (1 - ry), 0, 2) * 100) / 100;
        env.sort((a, b) => a[0] - b[0]);
        waveDrag.idx = env.indexOf(p);
        drawAudioPeaks();
      } else if (waveDrag.mode === 'draw') {
        const dw = state.audio.draw || []; const last = dw[dw.length - 1];
        const amp = Math.round(clamp(1 - ry, 0, 1) * 100) / 100;
        if (!last || Math.abs(t - last[0]) > dur * 0.008) { dw.push([Math.round(clamp(t, 0, dur) * 1000) / 1000, amp]); if (dw.length > 400) dw.shift(); }
        else last[1] = amp;
        drawAudioPeaks();
      } else if (waveDrag.mode === 'sel') {
        state.audio.sel = { start: Math.min(waveDrag.t0, t), end: Math.max(waveDrag.t0, t) };
        drawAudioPeaks();
      }
    });
    const end = () => {
      if (!waveDrag.active) return;
      waveDrag.active = false;
      if (waveDrag.mode === 'sel') {
        const sl = state.audio.sel;
        if (sl && sl.end - sl.start < 0.02) state.audio.sel = null;
        else if (sl) setStatus(`音频选区：${sl.start.toFixed(2)} – ${sl.end.toFixed(2)} s`);
      }
      waveDrag.mode = ''; waveDrag.idx = -1;
      drawAudioPeaks();
    };
    body.addEventListener('pointerup', end);
    body.addEventListener('pointercancel', end);
  }
  async function applyWaveEdit(kind) {
    const cur = state.audio.current; if (!cur) { toast('请先选择音频素材', 'err'); return; }
    const pts = kind === 'env' ? (state.audio.env || []) : (state.audio.draw || []);
    if (!pts.length) { toast(kind === 'env' ? '还没有包络折点：切到包络工具(N)后在波形上点击 / 拖动绘制' : '还没有手绘点：切到绘制工具(D)后在波形上按住拖动', 'err'); return; }
    const spec = kind === 'env' ? { op: 'envelope', label: '应用包络' } : { op: 'draw_wave', label: '手绘波形' };
    await runAudioOp(spec, { points: pts.map((q) => [Math.round(q[0] * 1000) / 1000, Math.round(q[1] * 1000) / 1000]) });
    if (kind === 'env') state.audio.env = []; else state.audio.draw = [];
    state.audio.sel = null;
    if (state.ui.side === 'audio') renderSide();
  }
  // ------------------------------------------------------------------ 生成（Audacity Generate）
  function getGenerator(id) { return ((state.library.health && state.library.health.generators) || []).find((g) => g.id === id) || null; }
  function generateDialog(type, andTrack) {
    const gens = (state.library.health && state.library.health.generators) || [];
    if (!gens.length) { toast('后端还没有提供生成器（请确认后端为 v0.6）', 'err'); return; }
    let typ = gens.some((g) => g.id === type) ? type : 'tone';
    let addTrack = !!andTrack;
    const renderBody = () => {
      const g = gens.find((x) => x.id === typ) || gens[0];
      const typeOpts = gens.map((x) => `<option value="${x.id}" ${x.id === g.id ? 'selected' : ''}>${esc(x.label)}</option>`).join('');
      const rows = (g.params || []).map((q) => {
        if (q.options) return `<div class="form-row"><label>${esc(q.label)}</label><select id="gen_${esc(q.key)}">${q.options.map((o) => `<option value="${esc(o[0])}" ${o[0] === q.def ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select></div>`;
        if (q.type === 'text') return `<div class="form-row"><label>${esc(q.label)}</label><input id="gen_${esc(q.key)}" type="text" value="${esc(q.def)}"></div>`;
        return `<div class="form-row"><label>${esc(q.label)}</label><input id="gen_${esc(q.key)}" type="number" step="${q.step}" min="${q.min}" max="${q.max}" value="${q.def}"></div>`;
      }).join('');
      return `<div class="form-row"><label>生成类型</label><select id="genType">${typeOpts}</select></div>
        <div class="hint" id="genDesc">${esc(g.desc || '')}</div>${rows}
        <div class="form-row"><label>素材名称（可选）</label><input id="genName" type="text" placeholder="${esc(g.label)}" maxlength="60"></div>
        <label class="check-line"><input type="checkbox" id="genTrack" ${addTrack ? 'checked' : ''}><span>生成后立即添加为新音频轨</span></label>`;
    };
    const m = openModal('生成 · Audacity 风格信号', `<div id="genBody">${renderBody()}</div>
      <div class="hint">与 Audacity「生成」菜单一致：静音 / 音调 / Chirp 扫频 / 噪声 / DTMF 双音 / 节拍节奏 / 拨弦。生成结果会出现在「音频工具」的最近素材里，可继续选择 / 包络 / 绘制，或添加到音频轨。</div>
      <div class="btn-row" style="justify-content:flex-end;margin-bottom:0"><button class="btn" data-modal-close>取消</button><button class="btn primary" data-modal-go id="genGo">生成</button></div>`);
    const bindType = () => {
      const sel = $('#genType', m.root); if (!sel) return;
      sel.onchange = () => { typ = sel.value; const body = $('#genBody', m.root); if (body) { body.innerHTML = renderBody(); bindType(); } };
    };
    bindType();
    $('#genGo', m.root).onclick = async () => {
      const g = gens.find((x) => x.id === typ) || gens[0];
      const payload = { type: g.id };
      for (const q of g.params || []) {
        const el = document.getElementById('gen_' + q.key); if (!el) continue;
        if (q.options || q.type === 'text') payload[q.key] = String(el.value || '');
        else { const v = Number(el.value); if (!Number.isFinite(v)) { toast(`参数「${q.label}」不是有效数字`, 'err'); return; } payload[q.key] = v; }
      }
      const nm = ($('#genName', m.root) && $('#genName', m.root).value.trim()) || '';
      if (nm) payload.name = nm;
      const willTrack = !!($('#genTrack', m.root) && $('#genTrack', m.root).checked);
      m.close();
      setStatus(`正在生成：${g.label}…`);
      try {
        const res = await apiPost('/api/audio/generate', payload);
        pushToRecent(res); state.audio.current = res; state.audio.analysis = null; state.audio.sel = null; state.audio.env = []; state.audio.draw = [];
        if (willTrack) addAudioTrack(res);
        if (state.ui.side === 'audio') renderSide();
        toast(`已生成：${res.name}（${Number(res.duration).toFixed(2)} s · ${res.channels} 声道）`, 'ok');
        setStatus(`生成完成：${res.name}`);
      } catch (e) { toast('生成失败：' + ((e && e.message) || e), 'err'); setStatus('生成失败'); }
    };
  }
  // ------------------------------------------------------------------ 音频设置（Audacity Audio Setup）
  async function openAudioSetup() {
    const h = state.library.health || {};
    let devices = []; let devErr = '';
    try { if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) devices = await navigator.mediaDevices.enumerateDevices(); }
    catch (e) { devErr = (e && e.message) || String(e); }
    const outs = devices.filter((d) => d.kind === 'audiooutput');
    const ins = devices.filter((d) => d.kind === 'audioinput');
    let sr = null; try { sr = AudioEngine.getSampleRate(); } catch (e) { /* noop */ }
    const outOpts = outs.map((d, i) => `<option value="${esc(d.deviceId)}" ${prefs.outputDevice === d.deviceId ? 'selected' : ''}>${esc(d.label || `输出设备 ${i + 1}`)}</option>`).join('');
    const inOpts = ins.map((d, i) => `<option value="${esc(d.deviceId)}" ${prefs.inputDevice === d.deviceId ? 'selected' : ''}>${esc(d.label || `输入设备 ${i + 1}`)}</option>`).join('');
    const m = openModal('音频设置（Audacity 风格）', `
      <div class="card"><div class="card-title">${ic('volume')} 输出</div>
        <div class="card-sub">音频接口采样率：${sr || '未初始化'} Hz · 引擎：${esc((h.engine && h.engine.loaded) ? '已就绪' : '未就绪')}${h.gpu ? '（GPU）' : '（CPU）'} · 输出声道：${esc(String(state.channels || 2))}</div>
        <div class="form-row"><label>输出设备</label><select id="asOut">${outOpts || '<option value="">（系统默认输出设备）</option>'}</select><button class="btn sm ghost" id="asTestTone">测试音 440 Hz</button></div>
        <div class="form-row"><label>输出增益（dB）</label><input id="asOutGain" type="number" min="-24" max="12" step="0.5" value="${Number(state.master.volume) || 0}"></div></div>
      <div class="card"><div class="card-title">${ic('mic')} 输入（录音）</div>
        <div class="form-row"><label>输入设备</label><select id="asIn">${inOpts || '<option value="">（系统默认输入设备）</option>'}</select><button class="btn sm ghost" id="asRefresh">刷新设备</button></div>
        <div class="form-row"><label>输入增益（0–100）</label><input id="asInGain" type="number" min="0" max="100" step="1" value="${Number(prefs.recGain == null ? 80 : prefs.recGain)}"></div>
        <div class="hint">${devErr ? '设备枚举失败：' + esc(devErr) + '（需要麦克风权限 / localhost）' : `发现 ${outs.length} 个输出设备、${ins.length} 个输入设备。设备选择与增益保存在本机偏好；录音音量也可用工具条上的麦克风滑块实时调整。`}</div>
        <div class="btn-row"><button class="btn sm" id="asMicToggle">${micState.monitorOn ? '停止麦克风电平监听' : '开始麦克风电平监听'}</button><button class="btn sm ghost" id="asRecToggle">${micState.recOn ? '停止音频录制' : '开始录制音频（麦克风）'}</button></div></div>
      <div class="hint">浏览器 / WebView 通过 Web Audio 与 MediaDevices 访问音频设备；导入 / 导出 / 降噪等文件处理由本机 FFmpeg 完成。</div>
      <div class="btn-row" style="justify-content:flex-end;margin-bottom:0"><button class="btn" data-modal-close>关闭</button><button class="btn primary" data-modal-go id="asSave">保存设置</button></div>`);
    const q = (id) => $('#' + id, m.root);
    if (q('asTestTone')) q('asTestTone').onclick = () => playTestTone();
    if (q('asRefresh')) q('asRefresh').onclick = () => { m.close(); openAudioSetup(); };
    if (q('asMicToggle')) q('asMicToggle').onclick = async () => {
      try { if (micState.monitorOn) stopMicMonitor(); else await ensureMicMonitor(); q('asMicToggle').textContent = micState.monitorOn ? '停止麦克风电平监听' : '开始麦克风电平监听'; }
      catch (e) { toast('麦克风不可用：' + ((e && e.message) || e), 'err'); }
    };
    if (q('asRecToggle')) q('asRecToggle').onclick = async () => { await toggleAudioRecord(); if (q('asRecToggle')) q('asRecToggle').textContent = micState.recOn ? '停止音频录制' : '开始录制音频（麦克风）'; };
    if (q('asSave')) q('asSave').onclick = async () => {
      prefs.outputDevice = q('asOut') ? q('asOut').value : '';
      prefs.inputDevice = q('asIn') ? q('asIn').value : '';
      const og = Number(q('asOutGain') && q('asOutGain').value); if (Number.isFinite(og)) state.master.volume = clamp(og, -24, 12);
      const ig = Number(q('asInGain') && q('asInGain').value); if (Number.isFinite(ig)) prefs.recGain = clamp(Math.round(ig), 0, 100);
      if (micState.gainNode) micState.gainNode.gain.value = clamp((prefs.recGain == null ? 80 : prefs.recGain) / 80, 0, 2);
      try { AudioEngine.setSinkId(prefs.outputDevice); } catch (e) { /* noop */ }
      savePrefs(); syncAudioUI(); refreshInspector(); markDirty();
      m.close(); toast('音频设置已保存', 'ok'); setStatus('音频设置已保存');
    };
  }
  // ------------------------------------------------------------------ 分享音频 / 获取效果
  function shareLinksHtml() {
    const res = state.render.result;
    if (!res || !res.downloads || !res.downloads.length) return '<div class="hint">尚未合成：点下方「合成并生成分享链接」。</div>';
    return `<div class="dl-list">${res.downloads.map((d) => `<a class="dl-item" href="${esc(d.url)}" download="${esc(d.filename)}"><span>${esc(String(d.fmt || '').toUpperCase())} · ${esc(d.filename)}</span><span class="k">${fmtBytes(d.size)}</span></a>`).join('')}</div>`;
  }
  function openShareDialog() {
    const r = state.render;
    const fmts = (state.formats && state.formats.length ? state.formats : (formatsList()[0] ? [formatsList()[0].id] : ['wav']));
    const ready = r.status === 'done' && !r.dirty && r.result;
    const m = openModal('分享音频（Audacity Share Audio）', `
      <div class="card"><div class="card-title">${ic('share')} 生成分享链接</div>
        <div class="card-sub">合成当前工程的多轨混音（${fmts.map((f) => esc(String(f).toUpperCase())).join(' / ')}），生成可下载的成品链接；桌面端点击链接会弹出系统「另存为」保存到任意位置。</div>
        <div class="card-sub">当前状态：${ready ? `已合成（${(r.result.downloads || []).length} 个文件，时长 ${Number(r.duration || 0).toFixed(1)} s）` : '尚未合成或工程已修改，需要重新合成'}。</div></div>
      <div id="shareLinks">${shareLinksHtml()}</div>
      <div class="btn-row" style="justify-content:flex-end;margin-bottom:0"><button class="btn" data-modal-close>关闭</button><button class="btn primary" id="shareGo">${ready ? '重新合成并刷新链接' : '合成并生成分享链接'}</button></div>`);
    $('#shareGo', m.root).onclick = async () => {
      m.close();
      setStatus('正在合成用于分享的混音…');
      await renderProject();
      if (state.render.status === 'done' && state.render.result) openShareDialog();
      else toast('合成未完成，无法生成分享链接', 'err');
    };
  }
  async function getEffects() {
    setSide('plugins');
    try {
      const res = await apiPost('/api/plugins/reload', {});
      state.library.plugins = res.plugins || []; state.library.pluginErrors = res.errors || [];
      state.library.pluginDiag = res.diagnostics || null;
      fillFxSelects(); refreshInspector(); if (state.ui.side === 'plugins') renderSide();
      const n = state.library.plugins.length, e = (state.library.pluginErrors || []).length;
      toast(`已获取效果：${n} 个可用效果器${e ? `（${e} 个加载失败）` : ''}`, e ? 'err' : 'ok');
      setStatus(`获取效果完成：${n} 个效果器（内置 8 + 扩展）`);
    } catch (e) {
      await refreshPlugins();
      if (state.ui.side === 'plugins') renderSide();
      toast('获取效果：已刷新列表（重新扫描失败：' + ((e && e.message) || e) + '）', 'err');
    }
  }
  // ------------------------------------------------------------------ 分析菜单
  async function analyzeAudioFromMenu() {
    setSide('audio');
    if (!state.audio.current) { const a = (state.audio.recent || [])[0]; if (a) setCurrentAudio(a, true); }
    if (!state.audio.current) { toast('请先在「音频工具」导入或选择音频素材', 'err'); return; }
    await analyzeCurrentAudio();
  }
  async function detectBpmFromAudio() {
    if (!state.audio.current) { const a = (state.audio.recent || [])[0]; if (a) setCurrentAudio(a, true); }
    if (!state.audio.current) { toast('请先在「音频工具」导入或选择音频素材', 'err'); setSide('audio'); return; }
    setSide('audio');
    await analyzeCurrentAudio();
    const d = (state.audio.analysis && state.audio.analysis.data) || {};
    const b = Math.round(Number(d.bpm) || 0);
    if (!b || b < 40 || b > 220) { toast('未能从该素材检测到有效 BPM（需要节奏明显的音乐）', 'err'); setStatus('分析：未检测到有效 BPM'); return; }
    if (state.transport.playing || state.transport.recording) stopTransport();
    state.bpm = b; const el = $('#inpBpm'); if (el) el.value = b;
    markDirty(); updateInfo(); refreshInspector(); redrawAll();
    toast(`检测到 BPM ≈ ${b}，已写入工程速度`, 'ok');
    setStatus(`分析：检测到 BPM ≈ ${b} 并写入工程`);
  }
  // ------------------------------------------------------------------ 轨道菜单
  function moveActiveTrack(dir) {
    const t = activeTrack(); if (!t) { toast('请先选中一条轨道', 'err'); return; }
    const i = state.tracks.indexOf(t); const j = clamp(i + dir, 0, state.tracks.length - 1);
    if (i === j) { setStatus(dir < 0 ? '当前轨已经在最上面' : '当前轨已经在最下面'); return; }
    const before = app.snapshot();
    state.tracks.splice(i, 1); state.tracks.splice(j, 0, t);
    app.pushUndoSnapshot(before); markDirty(); refreshInspector(); redrawAll();
    setStatus(`轨道「${t.name}」已${dir < 0 ? '上移' : '下移'}`);
  }
  function renameTrackDialog() {
    const t = activeTrack(); if (!t) { toast('请先选中一条轨道', 'err'); return; }
    const m = openModal('重命名轨道', `<div class="form-row"><label>轨道名称</label><input id="trRenameInput" maxlength="40" value="${esc(t.name)}"></div><div class="btn-row" style="justify-content:flex-end;margin-bottom:0"><button class="btn" data-modal-close>取消</button><button class="btn primary" data-modal-go id="trRenameGo">确定</button></div>`);
    const inp = $('#trRenameInput', m.root); inp.focus(); inp.select();
    inp.addEventListener('keydown', (ev) => ev.stopPropagation());
    const go = () => {
      const v = inp.value.trim().slice(0, 40); if (!v) { toast('轨道名不能为空', 'err'); return; }
      const before = app.snapshot(); t.name = v; app.pushUndoSnapshot(before); markDirty(); refreshInspector(); if (timeline) timeline.redraw();
      m.close(); setStatus('轨道已重命名为：' + v);
    };
    $('#trRenameGo', m.root).onclick = go;
  }
  function alignTrackToPlayhead() {
    const t = activeVocal(); if (!t) { toast('对齐到播放头只作用于人声轨；音频轨可在编排区拖动片段移动、拖左右边缘裁剪，或用「编辑 → 在播放头拆分当前音频轨」', 'err'); return; }
    if (!t.notes.length) { toast('当前轨没有音符', 'err'); return; }
    const first = Math.min(...t.notes.map((n) => n.start));
    const delta = Math.round((state.playhead - first) * 1000) / 1000;
    if (!delta) { setStatus('首个音符已经在播放头处'); return; }
    const before = app.snapshot();
    for (const n of t.notes) n.start = Math.max(0, round3(n.start + delta));
    t.notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch || a.id - b.id);
    app.pushUndoSnapshot(before); markDirty(); refreshInspector(); updateInfo(); redrawAll();
    setStatus(`轨道「${t.name}」已对齐到播放头（移动 ${delta > 0 ? '+' : ''}${delta.toFixed(2)} 拍）`);
  }
  // v0.11：在播放头处拆分当前音频轨为前后两段（各成一条音频轨，保留效果 / 音量 / 声像 / 声道）
  function splitAudioTrackAtPlayhead() {
    const t = activeTrack();
    if (!t || t.kind !== 'audio' || !t.audio || !t.audio.id) { toast('请先选中一个已有素材的音频轨，并把播放头移到片段内部再拆分', 'err'); return null; }
    if (state.tracks.length >= MAX_TRACKS) { toast(`轨道已达上限 ${MAX_TRACKS}，无法拆分为两条音频轨`, 'err'); return null; }
    const c = audioClipOf(t);
    const h = Math.max(0, Number(state.playhead) || 0);
    const secPerBeat = 60 / Math.max(1, state.bpm);
    const relBeat = h - c.start;
    const relSec = relBeat * secPerBeat;
    const cut = c.ts + relSec;
    if (!(c.clipSec > 0.05) || relSec < 0.02 || c.clipSec - relSec < 0.02 || cut < c.ts + 0.02 || cut > c.te - 0.02) {
      toast(`播放头不在当前音频片段内部：片段位于 ${c.start.toFixed(2)}–${round3(c.start + c.clipBeats).toFixed(2)} 拍（${c.clipSec.toFixed(2)} s），请把播放头移到中间`, 'err');
      return null;
    }
    const before = app.snapshot();
    const a = ensureAudioClip(t.audio);
    const cutR = round3(cut), tsR = round3(c.ts), teR = round3(c.te);
    a.trimEnd = cutR;
    const tb = normalizeTrack({
      ...clone(t), id: uid('t'), name: (String(t.name || '音频') + ' · B').slice(0, 40),
      audio: { ...clone(t.audio), start: round3(h), trimStart: cutR, trimEnd: teR },
    });
    if (!tb) { toast('拆分失败：无法创建后半段轨道', 'err'); return null; }
    const i = state.tracks.indexOf(t);
    state.tracks.splice(i + 1, 0, tb);
    state.activeTrackId = tb.id; state.selection = new Set();
    app.pushUndoSnapshot(before); markDirty(); refreshInspector(); updateInfo(); updateHistoryUI(); redrawAll();
    if (timeline) timeline.redraw();
    toast(`已在 ${relSec.toFixed(2)} s 处拆分音频轨：前段 ${(cutR - tsR).toFixed(2)} s + 后段 ${(teR - cutR).toFixed(2)} s`, 'ok');
    setStatus(`已拆分为「${t.name}」与「${tb.name}」`);
    return tb;
  }
  function selectTrackByStep(dir) {
    if (!state.tracks.length) return;
    const cur = activeTrack(); const i = cur ? state.tracks.indexOf(cur) : 0;
    const j = clamp(i + dir, 0, state.tracks.length - 1);
    app.selectTrack(state.tracks[j].id);
    setStatus(`当前轨道：${state.tracks[j].name}`);
  }
  // ------------------------------------------------------------------ 缩放工具条（Audacity Zoom：缩放选区 / 切换 / 适配 / 适配宽 / 适配高）
  function fitSelectionInfo() {
    const sel = selectedNotes();
    if (sel.length) return sel;
    const t = activeVocal();
    return (t && t.notes.length) ? t.notes.slice() : [];
  }
  function applyZoomView(v) {
    state.pxPerBeat = clamp(v.px, 28, 240);
    state.rowH = clamp(v.rh, 10, 30);
    state.scrollX = Math.max(0, v.sx);
    state.scrollY = Math.max(0, v.sy);
    if (editor) { editor.clampScroll(); editor.redraw(); }
    syncZoomUI(); syncScrollUI(); if (timeline) timeline.redraw();
  }
  function zoomFitAll(storePrev) {
    if (!editor) return;
    if (storePrev) state.ui.zoomPrev = { px: state.pxPerBeat, rh: state.rowH, sx: state.scrollX, sy: state.scrollY };
    const notes = fitSelectionInfo();
    const total = Math.max(app.totalBeats(), 8);
    const px = clamp(Math.floor((editor.gridW - 24) / total), 28, 240);
    let rh = 16;
    if (notes.length) {
      const ps = notes.map((n) => n.pitch); const lo = Math.min(...ps), hi = Math.max(...ps);
      rh = clamp(Math.floor(editor.gridH / Math.max(10, hi - lo + 4)), 10, 30);
    }
    state.pxPerBeat = px; state.rowH = rh; state.scrollX = 0; state.scrollY = 0;
    if (notes.length) {
      const ps = notes.map((n) => n.pitch);
      editor.scrollToPitchCenter((Math.min(...ps) + Math.max(...ps)) / 2);
    } else state.scrollY = 0;
    if (editor) { editor.clampScroll(); editor.redraw(); }
    syncZoomUI(); syncScrollUI(); if (timeline) timeline.redraw();
    setStatus(`缩放到适配：${total} 拍 · 横向 ${px} px/拍 · 纵向 ${rh} px/行`);
  }
  function fitSelWidth(storePrev) {
    if (!editor) return;
    const notes = fitSelectionInfo();
    if (!notes.length) { toast('当前轨没有音符：无法适配选区', 'err'); return; }
    if (storePrev) state.ui.zoomPrev = { px: state.pxPerBeat, rh: state.rowH, sx: state.scrollX, sy: state.scrollY };
    const b0 = Math.min(...notes.map((n) => n.start));
    const b1 = Math.max(...notes.map((n) => n.start + n.dur));
    const span = Math.max(0.5, b1 - b0);
    const px = clamp((editor.gridW - 28) / span, 28, 240);
    applyZoomView({ px, rh: state.rowH, sx: Math.max(0, b0 * px - 14), sy: state.scrollY });
    setStatus(`选区适配宽度：${b0.toFixed(2)}–${b1.toFixed(2)} 拍 → ${Math.round(px)} px/拍`);
  }
  function fitSelHeight(storePrev) {
    if (!editor) return;
    const notes = fitSelectionInfo();
    if (!notes.length) { toast('当前轨没有音符：无法适配选区', 'err'); return; }
    if (storePrev) state.ui.zoomPrev = { px: state.pxPerBeat, rh: state.rowH, sx: state.scrollX, sy: state.scrollY };
    const ps = notes.map((n) => n.pitch); const lo = Math.min(...ps), hi = Math.max(...ps);
    const rh = clamp(Math.floor(editor.gridH / Math.max(6, hi - lo + 3)), 10, 30);
    state.rowH = rh;
    editor.scrollToPitchCenter((lo + hi) / 2);
    editor.clampScroll(); editor.redraw();
    syncZoomUI(); syncScrollUI();
    setStatus(`选区适配高度：${lo}–${hi} 号音 → ${rh} px/行`);
  }
  function zoomToSelection() {
    if (!editor) return;
    const notes = fitSelectionInfo();
    if (!notes.length) { zoomFitAll(true); return; }
    const sel = selectedNotes();
    if (sel.length) state.ui.zoomPrev = { px: state.pxPerBeat, rh: state.rowH, sx: state.scrollX, sy: state.scrollY };
    const b0 = Math.min(...notes.map((n) => n.start)), b1 = Math.max(...notes.map((n) => n.start + n.dur));
    const ps = notes.map((n) => n.pitch); const lo = Math.min(...ps), hi = Math.max(...ps);
    const span = Math.max(0.5, b1 - b0);
    const px = clamp((editor.gridW - 28) / span, 28, 240);
    const rh = clamp(Math.floor(editor.gridH / Math.max(8, hi - lo + 4)), 10, 30);
    state.pxPerBeat = px; state.rowH = rh;
    state.scrollX = Math.max(0, b0 * px - 14);
    editor.scrollToPitchCenter((lo + hi) / 2);
    editor.clampScroll(); editor.redraw();
    syncZoomUI(); syncScrollUI(); if (timeline) timeline.redraw();
    setStatus(`缩放到选区：${sel.length ? '选中 ' : '当前轨 '}${notes.length} 个音符 · ${Math.round(px)} px/拍 · ${rh} px/行`);
  }
  function zoomToggle() {
    if (!editor) return;
    if (!state.ui.zoomPrev) { zoomFitAll(true); setStatus('缩放切换：已适配全部（再点一次返回）'); return; }
    const cur = { px: state.pxPerBeat, rh: state.rowH, sx: state.scrollX, sy: state.scrollY };
    const prev = state.ui.zoomPrev; state.ui.zoomPrev = cur;
    applyZoomView(prev);
    setStatus('缩放切换：已恢复上次缩放');
  }
  // ------------------------------------------------------------------ Audacity 工具条绑定
  function bindAudBar() {
    const tools = $('#audTools');
    if (tools) tools.addEventListener('click', (e) => { const b = e.target.closest('[data-atool]'); if (b) setTool(b.dataset.atool); });
    const on = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', (e) => { try { e.currentTarget.blur(); } catch (err) { /* noop */ } fn(e); }); };
    on('btnAudZoomIn', () => zoomBy(1.22));
    on('btnAudZoomOut', () => zoomBy(0.82));
    on('btnAudZoomSel', zoomToSelection);
    on('btnAudZoomToggle', zoomToggle);
    on('btnAudZoomFit', () => zoomFitAll(true));
    on('btnAudFitW', () => fitSelWidth(true));
    on('btnAudFitH', () => fitSelHeight(true));
    on('btnAudUndo', () => undo());
    on('btnAudRedo', () => redo());
    on('btnAudioSetup', openAudioSetup);
    on('btnShareAudio', openShareDialog);
    on('btnGetEffects', getEffects);
    on('btnAudMic', toggleMicMonitor);
    on('btnAudSpk', playTestTone);
    on('btnAudRec', toggleAudioRecord);
    const mg = $('#audMicGain');
    if (mg) mg.addEventListener('input', () => {
      prefs.recGain = clamp(Math.round(Number(mg.value) || 0), 0, 100);
      if (micState.gainNode) micState.gainNode.gain.value = clamp(prefs.recGain / 80, 0, 2);
      savePrefsSoon();
    });
    const sg = $('#audSpkGain');
    if (sg) sg.addEventListener('input', () => {
      const v = clamp(Math.round(Number(sg.value) * 2) / 2, -24, 12);
      state.master.volume = v;
      const mr = $('#rngMasterVol'); if (mr) mr.value = String(v);
      const lb = $('#lblMasterVol'); if (lb) lb.textContent = `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`;
      markDirty();
    });
  }
  function openMixTab() {
    if (!state.ui.inspOpen) toggleInspector();
    setInspTab('mix');
    setStatus('混音导出：勾选格式后点「合成混音并试听」');
  }
  const HELP_EXTRA_ROWS = [
    ['双击音符', '编辑歌词（右侧「音符」面板）'], ['右键音符', '删除该音符'], ['Ctrl + 滚轮', '横向缩放（钢琴卷帘 / 编排区）'], ['滚轮 / Shift+滚轮', '纵向 / 横向滚动'],
    ['Esc', '取消当前拖动 / 关闭菜单与弹窗'], ['双击轨道名', '重命名轨道'],
    ['拖动分隔条', '调整侧栏宽度 / 检查器宽度 / 编排区高度（双击分隔条恢复默认）'],
    ['拖入窗口', '音频 → 新音频轨 / 替换素材；.psproj → 打开工程；MIDI → 新人声轨；.PLNP 或模型文件夹 → 导入音色；图片 → 专辑封面；文件夹 → 训练数据集'],
  ];
  function shortcutHelpRows() {
    return SHORTCUT_DEFS.map((d) => [keysOf(d.id).map(comboLabel).join(' / ') || ts('未绑定'), ts(d.desc)]).concat(HELP_EXTRA_ROWS);
  }
  function renderShortcutHelpRows() {
    const el = document.querySelector('#helpShortcutGrid');
    if (!el) return;
    el.innerHTML = shortcutHelpRows().map(([k, v]) => `<div class="k">${k.split(' / ').map((x) => `<span class="kbd">${esc(x)}</span>`).join('')}</div><div>${esc(v)}</div>`).join('');
  }
  function openHelp() {
    const rows = shortcutHelpRows();
    openModal('快捷键与使用说明', `
      <div class="shortcut-grid" id="helpShortcutGrid">${rows.map(([k, v]) => `<div class="k">${k.split(' / ').map((x) => `<span class="kbd">${esc(x)}</span>`).join('')}</div><div>${esc(v)}</div>`).join('')}</div>
      <div class="hint" style="margin-top:8px">${esc(ts('以上为当前生效的快捷键（含自定义绑定）。到「设置中心 → 快捷键」可点击按键帽改键、添加绑定、恢复默认。'))}</div>
      <div class="sec-title" style="margin-top:14px">工作流速览</div>
      <ul class="tip-list">
        <li><b>文件与拖放</b>：桌面端（Tauri 2）所有选文件 / 选文件夹 / 另存为都用系统原生对话框；也可以把文件直接从资源管理器拖进窗口：.psproj 打开工程、音频插入为新音频轨、MIDI 新建人声轨、.PLNP / 模型文件夹导入音色、图片设为专辑封面、普通文件夹设为训练数据集目录。</li>
        <li><b>编曲</b>：编排区添加人声轨 / 音频轨；点击轨道切换编辑对象；M / S 静音 / 独奏；轨道头可重命名。</li>
        <li><b>人声轨</b>：钢琴卷帘中画音符并填歌词；右侧「轨道」面板选择音色模型（so-vits-svc / MOREVits / 导入的 VITS）、导唱声音、颤音、移调、八度、表情、声道、虚拟位置（空间 X/Y）、音量、声像与效果链（混响等）。</li>
        <li><b>合唱团</b>：右侧「轨道」→「合唱」勾选开启（或直接点「合唱联动」自动开启并展开）。可调声部数（2–12，含主唱）、随机种子 / 重新随机、音分扰动、先后延迟、抖动、音量扰动与声像展开；点「联动调节」后逐个声部可单独设置升降八度（±2）、音分、进入延迟（ms）、增益、声像、输出声道，甚至换用不同音色模型 / 导唱声音（换声模式下会为该声部单独导唱 + 换声）。</li>
        <li><b>卡农</b>：右侧「轨道」→「卡农」勾选开启，设置卡农声部（2–6）、进入间隔（拍）、音程（半音）、衰减与声像展开；每个后续声部按间隔依次进入并可选逐步移调。</li>
        <li><b>声道与虚拟位置</b>：每轨可选轨道声道（自动或 CH1–CH8），「片段声道」可为任意拍区间指定单独声道与增益；「空间 X / Y」把整轨摆到声场的左右与远近（远近带距离衰减与高频吸收）。项目输出声道在「混音导出」里选 1–8 声道：WAV / FLAC 多声道原样导出，MP3 / OGG / Opus / M4A 自动用立体声折叠版，试听也自动用折叠版。</li>
        <li><b>音频编辑（Audition / Audacity 风格）</b>：左侧「音频工具」导入素材后，支持裁剪 / 淡入淡出 / 增益 / 峰值归一 / 响度归一 / 反转 / 反相 / 静音裁剪、变速 / 变调 / 颤音 / 回声、高通 / 低通 / 带通 / 陷波 / 高低音均衡 / 失真 / 虚拟位置、降噪 / 去爆音，以及区间删除 / 静音区间 / 选区增益 / 插入静音 / 插入或混入另一素材；多声道素材可一键拆分声道，也可把多个素材合并为多声道素材（最多 8 声道）。<b>AI 合成人声 → 音频素材（v0.10）</b>：右侧人声轨检查器点「AI 合成人声 → 音频素材…」把当前人声轨的 AI 合成结果（导唱 → 换声，含合唱 / 卡农 / 声场 / 音量声像）存入音频工具；弹窗可勾选「合成时直接应用轨道效果链」，让混响 / 压缩 / 均衡等效果器在 AI 合成人声时直接作用于人声。<b>插件效果器链（v0.10）</b>：音频工具里可直接给当前素材（含 AI 合成人声）添加内置 8 个效果器（混响 / 延迟 / 合唱 / 三段均衡 / 压缩 / 限幅 / 噪声门 / 饱和）与扩展效果器，滑块调参后点「应用效果链到当前素材」生成新素材；此外全部 34 项原生处理、30 个 FFmpeg 滤镜、6 项分析与 ${(((state.library.health || {}).features || {}).ffmpegFormats) || 71} 种格式导出都可直接作用于该素材。<b>音频剪辑更顺手（v0.11）</b>：在波形上拖出选区后可直接点「裁剪到选区 / 删除选区 / 静音选区 / 复制选区 / 剪切 / 粘贴 / 在播放头拆分」，复制 / 剪切会把选区放进剪贴板；Shift+点击波形定位播放头；区间操作弹窗自动按选区填入起点 / 终点；编排区时间线的音频片段可拖动移动、拖左右边缘裁剪、在播放头拆分成两条轨或一键恢复整段素材（渲染时片段起点插入前导静音、裁剪区间只渲染选中的部分）；1–8 声道素材与多声道音频轨直接套插件效果器链并保留声道数。</li>
        <li><b>唱法（14 种预设）</b>：右侧「轨道 → 唱法」可选流行 / 轻声 / 气声 / 假声 / 美声 / 民族 / 戏腔 / 童声 / 烟嗓 / 哭腔 / 力量 / 念白 / 山歌 / 梦喃；每种唱法自带颤音深度与速率、起音滑入、起音/收尾时长、频谱明暗（倾斜与共振峰偏移）、气声与呼吸噪声、驱动、哭腔起伏与嗓音抖动，合成与试听时生效，轨道右侧会显示「唱法·XX」角标。</li>
        <li><b>演唱技巧（长音 / 倚音 / 转音 / 滑音 / yi 音）</b>：选中一个音符后在右侧「音符 → 演唱技巧」里设置：长音形态（保持 / 渐强 / 渐弱 / 枣核）；倚音（单倚音 / 复倚音 / 波音，上行或下行，1–7 半音，30–300 ms）；转音（上行或下行、2–8 级、每步 1–3 半音、占音符尾部 20%–75%）；滑音（上滑入 / 下滑入 / 尾音下滑 / 尾音上滑，0.5–12 半音，30–500 ms）；yi 音（音符尾部追加 yi / a / o / e / u 元音延展 80–1200 ms）。轨道与钢琴卷帘上都会画出对应标记，帮助里可随时「清除全部技巧」。</li>
        <li><b>面板与缩放</b>：拖动侧栏右缘、检查器左缘、编排区与钢琴卷帘之间的分隔条可自由调整面板宽度与编排区高度（双击恢复默认）；编排区头部可调轨道行高与时间线缩放；钢琴卷帘工具条可调横向/纵向缩放与吸附，Ctrl+滚轮缩放、Ctrl+= / Ctrl+- / Ctrl+0 快捷缩放，底部滚动条与 Shift+滚轮横向滚动。</li>
        <li><b>窗口拖拽与缩放（桌面端）</b>：按住标题栏空白处拖动窗口；拖到窗口四边 / 四角 6px 内按住即可拉伸窗口大小（光标随之变化）；双击标题栏空白处最大化 / 还原；右上角自绘按钮对应最小化 / 最大化 / 关闭。</li>
        <li><b>单声部卷帘</b>：一条人声轨同一时刻只唱一个音——新画的音符会覆盖旧音符的重叠部分（不叠加），被截断的旧音符保留歌词与技巧；右键音符/空白处可插入/删除换气、在此断句切分音符、编辑歌词或删除音符。</li>
        <li><b>换气</b>：勾选「自动换气」会在乐句间自动加呼吸；卷帘上的蓝色虚线 +「句」是自动识别的乐句边界，实心旗标 +「吸」是手动换气。点「在播放头加换气」或卷帘工具条「换气」按钮可手动插入；右上「乐句标记」可开关显示。</li>
        <li><b>转录</b>：左侧「人声转录」上传干声 → 自动识别歌词 / 拼音 / 音高 → 填入人声轨，并可一键添加对应伴奏轨。</li>
        <li><b>MIDI</b>：左侧「MIDI 控制」连接 MIDI 键盘录音；CC 映射可把旋钮映射到音量、声像、移调、八度、表情、虚拟位置、混响 / 延迟 / 均衡 / 压缩 / 饱和、合唱团与卡农参数、母带等（提供 GM 习惯默认映射，可一键恢复默认）。同页「试听合成器」可调波形 / 亮度 / 共振 / 谐波 / ADSR / 音量，实时作用于钢琴卷帘琴键、走带预览与 MIDI 键盘试听（不影响 AI 导唱音频）。</li>
        <li><b>音色 / 插件</b>：左侧「音色模型」导入模型或 .PLNP 包；「插件与效果」热加载 plugins/ 下的第三方插件。</li>
        <li><b>训练</b>：左侧「训练音色」点「选择…」用系统对话框挑数据集文件夹（或直接把文件夹拖进窗口），填步数开始训练，完成后「安装并导出 .PLNP」并在地点保存；也可从已有实验导出。</li>
        <li><b>Audacity 风格菜单与工具条（v0.6）</b>：顶部 11 个菜单（文件 / 编辑 / 选择 / 视图 / 录音 / 轨道 / 生成 / 效果器 / 分析 / 工具 / 帮助）；运输栏含暂停、播放、停止、回到开头、跳到末尾、录制、循环；工具条含选择 / 包络 / 绘制 / 多工具、放大 / 缩小 / 缩放到选区 / 缩放切换 / 适配 / 选区适配宽 / 选区适配高 / 撤销 / 重做，以及音频设置、分享音频、获取效果与录音 / 播放电平表（带增益滑块）。多工具下可拖动音符、点击空白画音符、Alt+点击删除。</li>
        <li><b>生成（Generate）</b>：菜单「生成」可合成静音、正弦 / 方波 / 锯齿 / 三角波音调、扫频 Chirp、白 / 粉 / 棕噪声、DTMF 拨号音、节奏点击与拨弦音，可选直接生成到新音频轨。</li>
        <li><b>波形包络与手绘</b>：左侧「音频工具」的波形编辑器里：选择工具在波形上拖动定义选区；包络工具点击 / 拖动添加与移动增益折点（绿色）；绘制工具按住拖动直接改写波形幅度（橙色）；「应用包络」「应用绘制」调用后端 DSP 落成新素材，「清除波形编辑」清空折点。此外「选择」菜单支持全选 / 取消 / 选播放头之前 / 之后 / 指定范围（秒）/ 存储与恢复选区。</li>
        <li><b>麦克风录制与电平表</b>：点录制按钮（或 Ctrl+Shift+R）会请求麦克风权限，按录音增益采集并实时显示录音 / 播放电平；停止后自动上传为音频素材并新建音频轨。麦克风图标按钮可切换监听，扬声器图标按钮播放 440 Hz 测试音；「音频设置」可选择输入 / 输出设备、调节测试音与增益。</li>
        <li><b>节拍器与录制倒数（v0.13.4）</b>：运输栏音符图标按钮可开关节拍器，播放时按工程 BPM 打拍、每小节第一拍重音，按钮会跟着拍点闪。设置中心 → 音频可设每小节拍数（2/3/4/6）、音色（点击 / 电子音 / 木质）、音量，并事先开关「录制前倒数」与「倒数时播放节拍」、选择倒数 1/2/4 小节。点 MIDI 录音或麦克风录音后先走倒数，走完自动开始录制；倒数中再点录音按钮即可取消。<b>录制模式</b>可选「直接录制」（手动停止，时长不限）或「按小节录制」（1/2/4/8 小节，到点自动停止并收尾），走带栏右侧显示录制进度（第几小节 / 已录秒数）。这些偏好都保存在本机。</li>
        <li><b>多语言（v0.7）</b>：左侧栏底部设置按钮（或 Ctrl+,）打开「设置中心 → 通用 → 界面语言」，可切换 简体中文 / English / 日本語；工具菜单「切换界面语言」可快速轮换。菜单、面板标题、工具条提示、设置中心与 AI Agent 面板随之切换，偏好持久保存。</li>
        <li><b>设置中心（v0.7）</b>：左侧栏底部齿轮按钮 / 文件→设置中心（Ctrl+,）：通用（语言、默认吸附、删除确认）、外观（强调色、密度、面板尺寸）、音频（设备、母带音量、录音增益、测试音）、引擎与合成（默认模型 / 导唱）、编辑器（缩放、MIDI）、插件（列表与重扫）、AI Agent（Base URL / Key / 模型 / 温度 / 附加提示 / 测试连接）、存储与路径、关于。</li>
        <li><b>AI Agent（v0.7）</b>：左侧「AI Agent」面板 → 打开设置填写 OpenAI API Key（或任意 OpenAI 兼容接口 Base URL / 模型）→ 用自然语言让 Agent 编曲、改写、移调、量化、生成音频、加效果。Agent 只返回结构化 JSON 动作，由前端校验后写入工程并进入撤销栈（Ctrl+Z 可整体撤销）。未配置 Key 时可用「本地演示：C 大调旋律 + 节奏」体验。Key 仅保存在本机 work/agent_config.json。</li>
        <li><b>新增音频处理（v0.7）</b>：效果器菜单新增「动态 / 空间」分组：压缩器、限幅器、混响、合唱效果、立体声宽度、音高颤动 Vibrato；「编辑 → 自动润色」随机微调时值与力度，「轨道 → 生成三度和声轨」，「生成 → 自动伴奏」，「分析 → 工程统计」输出音符数 / 音域 / 调性。</li>
        <li><b>导出</b>：右侧「混音导出」合成多轨混音并导出多种格式（由内置 FFmpeg 编码）；「专辑导出」打包封面 + 多曲目 + 元数据为 ZIP。</li>
      </ul>`);
  }
  function openAbout() {
    const h = state.library.health || {};
    openModal('关于 PillowSinger Studio', `
      <p style="margin-top:0"><b>PillowSinger Studio ${esc(h.version || '0.13.0')}</b> · 多轨歌声合成工作站</p>
      <p class="hint">MIPIIL / MOREVits 编曲 · 导唱 · 换声 · VITS / so-vits-svc 音色 · 14 种唱法与长音 / 倚音 / 转音 / 滑音 / yi 音 · 合唱团与卡农多声部 · 多声道空间混音 · 插件化效果器 · 人声转录 · 训练与 .PLNP 音色包 · 专辑导出 · Audacity 风格 11 菜单工具条 / 音频生成器 / 波形包络与手绘 / 麦克风录制与电平表 · 多语言 中文 / English / 日本語 · 设置中心 · AI Agent（OpenAI 兼容接口）· 压缩 / 限幅 / 混响 / 合唱 / 声场 / 音高颤动 · v0.8：启动屏（Adobe 系列风格）· 插件管理器（权限声明 / 启动自检 / 冲突检测 / 加载状态 / 试运行；效果器 · 生成器 · 分析器）· 工作区 现代 / 经典 / 精简 · 时间码格式切换 · 吸附开关 · 竖向 L/R 电平表 · v0.9：FFmpeg 音频工坊（30 个 FFmpeg 滤镜 / 6 项深度分析与频谱图 / 全部可用音频编码器转码导出，7 大类 ${(h.features && h.features.ffmpegFormats) || 71} 种格式，全部界面化）· 硬件兼容性探测（CUDA / ROCm / Intel XPU / Apple MPS / NPU / DirectML / CPU，不可用设备写清原因）· 推理设备选择与回退 · 推理优化（cuDNN benchmark / TF32 / CPU 线程 / inference_mode）· v0.10：AI 合成人声 → 音频素材（把导唱 / 换声 + 合唱 / 卡农结果直接存入音频工具，可在合成时直接应用轨道效果链）· 音频素材插件效果器链（与轨道同一套效果器插件直接作用于当前素材，含 AI 合成人声）· v0.11：波形选区快捷剪辑（裁剪到选区 / 删除选区 / 静音选区 / 复制选区 / 剪切 / 粘贴 / 在播放头拆分 + 剪贴板）、Shift+点击波形定位播放头、区间操作弹窗按选区自动预填起点 / 终点、时间线音频片段拖动 / 边缘裁剪 / 按播放头拆分 / 恢复整段素材（渲染支持片段起点与裁剪）、1–8 声道素材与多声道音频轨直接套插件效果器链并保留声道数</p>
      <div class="card"><div class="card-title">运行环境</div>
        <div class="card-sub">GPU：${h.gpu ? esc(h.gpu_name || 'CUDA') : '不可用（CPU）'}</div>
        <div class="card-sub">推理设备：${esc(((h.engine && h.engine.deviceName) || '—') + ((h.engine && h.engine.deviceId) ? '（' + h.engine.deviceId + '）' : '') + ((h.engine && h.engine.fallback) ? ' · 已回退 CPU' : ''))}</div>
        <div class="card-sub">FFmpeg：${h.ffmpeg && h.ffmpeg.ok ? esc(h.ffmpeg.version || '可用') : '不可用'}${h.features && h.features.ffmpegFilters ? ` · ${h.features.ffmpegFilters} 个滤镜 / ${h.features.ffmpegAnalysis || 0} 项分析 / ${h.features.ffmpegFormats || 0} 种导出格式` : ''}</div>
        <div class="card-sub">插件：${(state.library.plugins || []).length} 个（内置 + 扩展）</div>
        <div class="card-sub">音色模型：${(state.library.models || []).length} 个</div>
        <div class="card-sub">前端：平面简约 UI · 原生 SVG 图标 · Tauri / 浏览器双端</div>
      </div>
      <p class="hint">工程文件 .psproj 本质是 ZIP 压缩包（project.json + manifest.json + assets 音频素材 + 可选封面）。工作时每次编辑都会自动原子落盘到 work/projects/autosave.psproj（保留上一版 .bak），断电/崩溃后重新打开会自动恢复；旧版 .psproj.json 仍可打开。</p>`);
  }

  // ------------------------------------------------------------------ 偏好 / 界面初始化
  function loadPrefs() {
    try {
      const p = JSON.parse(localStorage.getItem(UI_KEY) || 'null');
      if (p && typeof p === 'object') { for (const k of Object.keys(prefs)) if (k in p) prefs[k] = p[k]; }
    } catch (e) { /* noop */ }
    state.ui = {
      side: SIDE_IDS.includes(prefs.side) ? prefs.side : 'voices',
      sideOpen: prefs.sideOpen !== false,
      inspTab: ['track', 'notes', 'mix'].includes(prefs.inspTab) ? prefs.inspTab : 'track',
      inspOpen: prefs.inspOpen !== false,
      arrangeCollapsed: !!prefs.arrangeCollapsed,
      midiSound: prefs.midiSound !== false,
      midiQuant: prefs.midiQuant !== false,
      chorusLinked: !!prefs.chorusLinked,
      showMarks: prefs.showMarks !== false,
      sideW: clamp(Math.round(cl(prefs.sideW, 220, 620, 300)), 220, 620),
      inspW: clamp(Math.round(cl(prefs.inspW, 240, 640, 296)), 240, 640),
      arrH: clamp(Math.round(cl(prefs.arrH, 60, 900, 162)), 60, 900),
      laneH: clamp(Math.round(cl(prefs.laneH, 30, 96, 44)), 30, 96),
    };
    state.synth = window.AudioEngine ? AudioEngine.setSynth(prefs.synth || SYNTH_DEFAULT) : Object.assign({}, SYNTH_DEFAULT);
    state.transport.loop = !!prefs.loop;
    prefs.lang = (window.I18n && I18n.has(prefs.lang)) ? prefs.lang : 'zh-CN';
    if (window.I18n) I18n.setLocale(prefs.lang);
    prefs.accent = ['blue', 'green', 'purple', 'orange', 'pink', 'teal'].includes(prefs.accent) ? prefs.accent : 'blue';
    prefs.density = prefs.density === 'compact' ? 'compact' : 'standard';
    prefs.confirmDelete = prefs.confirmDelete !== false;
    prefs.workspace = WORKSPACES[prefs.workspace] ? prefs.workspace : 'modern';
    prefs.timeFormat = TIME_FORMATS.some((f) => f.id === prefs.timeFormat) ? prefs.timeFormat : 'clock';
    prefs.snapOn = prefs.snapOn !== false;
    state.snapOn = prefs.snapOn;
    prefs.metro = !!prefs.metro;
    prefs.metroBeats = clamp(Math.round(cl(prefs.metroBeats, 2, 12, 4)), 2, 12);
    prefs.metroSound = ['click', 'beep', 'wood'].includes(prefs.metroSound) ? prefs.metroSound : 'click';
    prefs.metroVol = clamp(Math.round(cl(prefs.metroVol, 0, 100, 55)), 0, 100);
    prefs.recCountIn = prefs.recCountIn !== false;
    prefs.recCountBars = [1, 2, 4].includes(Number(prefs.recCountBars)) ? Number(prefs.recCountBars) : 1;
    prefs.recCountClick = prefs.recCountClick !== false;
    prefs.recMode = prefs.recMode === 'bars' ? 'bars' : 'free';
    prefs.recBars = [1, 2, 4, 8].includes(Number(prefs.recBars)) ? Number(prefs.recBars) : 2;
    prefs.recGain = clamp(Math.round(cl(prefs.recGain, 0, 100, 80)), 0, 100);
    prefs.inputDevice = String(prefs.inputDevice || '');
    prefs.outputDevice = String(prefs.outputDevice || '');
    loadKeybinds();
    state.ccMap = {};
    if (prefs.ccMap && typeof prefs.ccMap === 'object') for (const k of Object.keys(prefs.ccMap)) { const cc = Number(k); if (Number.isInteger(cc) && cc >= 0 && cc <= 127 && typeof prefs.ccMap[k] === 'string') state.ccMap[String(cc)] = prefs.ccMap[k]; }
  }
  function savePrefs() {
    prefs.side = state.ui.side; prefs.sideOpen = state.ui.sideOpen; prefs.inspTab = state.ui.inspTab; prefs.inspOpen = state.ui.inspOpen;
    prefs.arrangeCollapsed = state.ui.arrangeCollapsed; prefs.midiSound = state.ui.midiSound; prefs.midiQuant = state.ui.midiQuant;
    prefs.chorusLinked = !!state.ui.chorusLinked;
    prefs.showMarks = state.ui.showMarks !== false;
    prefs.sideW = state.ui.sideW; prefs.inspW = state.ui.inspW; prefs.arrH = state.ui.arrH; prefs.laneH = state.ui.laneH;
    prefs.ccMap = state.ccMap;
    prefs.synth = Object.assign({}, state.synth);
    prefs.loop = !!state.transport.loop;
    prefs.lang = (window.I18n && I18n.has(prefs.lang)) ? prefs.lang : 'zh-CN';
    prefs.accent = prefs.accent || 'blue';
    prefs.density = prefs.density === 'compact' ? 'compact' : 'standard';
    prefs.confirmDelete = prefs.confirmDelete !== false;
    prefs.snapOn = state.snapOn !== false;
    prefs.metroBeats = clamp(Math.round(Number(prefs.metroBeats) || 4), 2, 12);
    prefs.metroSound = ['click', 'beep', 'wood'].includes(prefs.metroSound) ? prefs.metroSound : 'click';
    prefs.metroVol = clamp(Math.round(Number(prefs.metroVol) || 0), 0, 100);
    prefs.recCountBars = [1, 2, 4].includes(Number(prefs.recCountBars)) ? Number(prefs.recCountBars) : 1;
    prefs.recMode = prefs.recMode === 'bars' ? 'bars' : 'free';
    prefs.recBars = [1, 2, 4, 8].includes(Number(prefs.recBars)) ? Number(prefs.recBars) : 2;
    prefs.recGain = clamp(Math.round(Number(prefs.recGain) || 0), 0, 100);
    try { localStorage.setItem(UI_KEY, JSON.stringify(prefs)); } catch (e) { /* noop */ }
  }
  function savePrefsSoon() { if (prefsTimer) return; prefsTimer = setTimeout(() => { prefsTimer = 0; savePrefs(); }, 300); }
  // v0.13.1：试听合成器参数即时生效 + 本机持久化（不影响工程文档与 AI 导唱）
  function setSynthConfig(patch) {
    state.synth = window.AudioEngine ? AudioEngine.setSynth(Object.assign({}, state.synth, patch || {})) : Object.assign({}, state.synth, patch || {});
    savePrefsSoon();
    return Object.assign({}, state.synth);
  }
  function applyUiPrefs() {
    const ap = $('#arrangePane'); if (ap) ap.classList.toggle('collapsed', !!state.ui.arrangeCollapsed);
    const use = $('#btnArrCollapse use'); if (use) use.setAttribute('href', state.ui.arrangeCollapsed ? '#i-chevron-down' : '#i-chevron-up');
    const insp = $('#inspector'); if (insp) insp.classList.toggle('hidden', state.ui.inspOpen === false);
    setInspTab(state.ui.inspTab || 'track');
    const tv = $('#rngTopVol'); if (tv) tv.value = String(prefs.masterVol);
    try { AudioEngine.setMasterVolume((Number(prefs.masterVol) || 80) / 100); } catch (e) { /* noop */ }
    const lyr = $('#inpLyrics'); if (lyr) lyr.value = prefs.lyricsDraft || '';
    const sm = $('#chkShowMarks'); if (sm) sm.checked = state.ui.showMarks !== false;
    applyLayoutSizes();
    try { if (prefs.outputDevice) AudioEngine.setSinkId(prefs.outputDevice); } catch (e) { /* noop */ }
    applyTheme();
    syncSnapUI();
    syncAudioUI();
  }
  // ---- v0.7：强调色 / 密度主题 + 多语言刷新
  function applyTheme() {
    try {
      document.body.dataset.accent = ['blue', 'green', 'purple', 'orange', 'pink', 'teal'].includes(prefs.accent) ? prefs.accent : 'blue';
      document.body.classList.toggle('density-compact', prefs.density === 'compact');
      document.body.dataset.workspace = WORKSPACES[prefs.workspace] ? prefs.workspace : 'modern';
    } catch (e) { /* noop */ }
  }
  function applyLocaleUI(lang) {
    if (window.I18n) {
      I18n.setLocale(lang || prefs.lang || 'zh-CN');
      I18n.apply(document);
    }
    buildMenus();
    buildRail();
    renderSide();
    renderWelcome();
    updateDocTitle();
    updateTransportUI();
    if (state.library.health) updateEnginePill();
    decorateIconButtons(document);
    updateInfo();
  }
  function cycleLocale() {
    const list = window.I18n ? I18n.locales().map((x) => x.id) : ['zh-CN'];
    const i = list.indexOf(prefs.lang || 'zh-CN');
    const next = list[(i + 1) % list.length];
    prefs.lang = next; savePrefs(); applyLocaleUI(next);
    if (state.ui.side === 'agent') renderSide();
    const label = (I18n.locales().find((x) => x.id === next) || {}).label || next;
    toast('语言 / Language：' + label, 'ok');
    setStatus(ts('界面语言') + '：' + label);
  }

  // ------------------------------------------------------------------ 事件绑定
  function bindTitlebar() {
    const t = $('#tbDocTitle'); if (t) t.addEventListener('click', renameProjectDialog);
    $$('#winControls .wbtn').forEach((b) => b.addEventListener('click', async () => {
      const act = b.dataset.win;
      try {
        const w = window.__TAURI__ && window.__TAURI__.window && window.__TAURI__.window.getCurrentWindow ? window.__TAURI__.window.getCurrentWindow() : null;
        if (w) { if (act === 'min') await w.minimize(); else if (act === 'max') await w.toggleMaximize(); else await w.close(); }
        else if (window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke) {
          const cmd = act === 'min' ? 'plugin:window|minimize' : act === 'max' ? 'plugin:window|toggle_maximize' : 'plugin:window|close';
          await window.__TAURI_INTERNALS__.invoke(cmd);
        }
      } catch (e) { /* noop */ }
    }));
  }
  function detectTauri() {
    if (window.__TAURI_INTERNALS__ || window.__TAURI__) document.body.classList.add('tauri');
  }
  // ---- v0.5：无边框窗口（Tauri）的边缘拖拽缩放 + 双击标题栏最大化 / 还原
  function tauriWindowObj() {
    try { return (window.__TAURI__ && window.__TAURI__.window && window.__TAURI__.window.getCurrentWindow) ? window.__TAURI__.window.getCurrentWindow() : null; } catch (e) { return null; }
  }
  async function tauriWinInvoke(cmd, args) {
    try {
      if (window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke) return await window.__TAURI_INTERNALS__.invoke(cmd, args || {});
      if (window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke) return await window.__TAURI__.core.invoke(cmd, args || {});
    } catch (e) { /* noop */ }
    return null;
  }
  function bindWindowResize() {
    if (!document.body.classList.contains('tauri')) return; // 浏览器模式：页面本身在窗口里，无需处理
    const EDGE = 6;
    const zoneOf = (e) => {
      const w = window.innerWidth, h = window.innerHeight, x = e.clientX, y = e.clientY;
      const L = x <= EDGE, R = x >= w - EDGE, T = y <= EDGE, B = y >= h - EDGE;
      if (T && L) return 'NorthWest'; if (T && R) return 'NorthEast'; if (B && L) return 'SouthWest'; if (B && R) return 'SouthEast';
      if (L) return 'West'; if (R) return 'East'; if (T) return 'North'; if (B) return 'South';
      return '';
    };
    const CUR = { North: 'ns-resize', South: 'ns-resize', East: 'ew-resize', West: 'ew-resize', NorthEast: 'nesw-resize', SouthWest: 'nesw-resize', NorthWest: 'nwse-resize', SouthEast: 'nwse-resize' };
    window.addEventListener('pointermove', (e) => {
      if (document.body.classList.contains('resizing')) return;
      const z = zoneOf(e); document.body.style.cursor = z ? CUR[z] : '';
    }, true);
    window.addEventListener('pointerdown', async (e) => {
      if (e.button !== 0) return;
      const z = zoneOf(e); if (!z) return;
      e.preventDefault(); e.stopPropagation();
      try {
        const w = tauriWindowObj();
        if (w && w.startResizeDragging) await w.startResizeDragging(z);
        else await tauriWinInvoke('plugin:window|start_resize_dragging', { label: 'main', value: z });
      } catch (err) { /* noop */ }
    }, true);
    const tb = document.querySelector('.titlebar');
    if (tb) tb.addEventListener('dblclick', (e) => {
      if (e.target.closest('button, input, select, textarea, .wbtn, .tb-doc, .menu-btn, [data-menu]')) return;
      const w = tauriWindowObj();
      if (w && w.toggleMaximize) w.toggleMaximize();
      else tauriWinInvoke('plugin:window|toggle_maximize', { label: 'main' });
    });
  }
  function bindTransport() {
    const on = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', (e) => { try { e.currentTarget.blur(); } catch (err) { /* noop */ } fn(e); }); };
    on('btnRewind', goToStart);
    on('btnSkipEnd', goToEnd);
    on('btnPause', togglePause);
    on('btnLoop', () => toggleLoop());
    on('btnMetronome', () => toggleMetronome());
    on('btnPlay', togglePlay);
    on('btnStop', () => { stopTransport(); setStatus('已停止'); });
    on('btnRecord', toggleRecording);
    on('btnOpenExport', openMixTab);
    on('btnSynth', renderProject);
    on('btnRender', renderProject);
    on('btnStopSynth', stopSynth);
    $('#inpBpm').addEventListener('change', (e) => setBpm(e.target.value));
    $('#inpTranspose').addEventListener('change', (e) => setTranspose(e.target.value));
    on('btnGlobalTrDown', () => setTranspose(state.transpose - 1));
    on('btnGlobalTrUp', () => setTranspose(state.transpose + 1));
    $('#rngTopVol').addEventListener('input', (e) => { prefs.masterVol = clamp(Number(e.target.value) || 0, 0, 100); try { AudioEngine.setMasterVolume(prefs.masterVol / 100); } catch (err) { /* noop */ } savePrefsSoon(); });
    const sTgl = $('#btnSnapTgl'); if (sTgl) sTgl.addEventListener('click', (e) => { e.currentTarget.blur(); toggleSnap(); });
    const sTp = $('#selSnapTp'); if (sTp) sTp.addEventListener('change', (e) => { setSnapUnit(e.target.value); e.currentTarget.blur(); });
    const wsSel = $('#selWorkspace'); if (wsSel) wsSel.addEventListener('change', (e) => { applyWorkspace(e.target.value); e.currentTarget.blur(); });
    const lt = $('#lblTime'); if (lt) lt.addEventListener('click', () => cycleTimeFormat());
  }
  function bindArrangement() {
    $('#btnAddVocalTrack').addEventListener('click', () => { const t = addVocalTrack(); if (t) { setStatus('已添加人声轨：' + t.name); toast('已添加人声轨', 'ok'); } });
    $('#btnAddAudioTrack').addEventListener('click', addAudioFromTool);
    $('#btnArrZoomOut').addEventListener('click', () => zoomBy(0.82));
    $('#btnArrZoomIn').addEventListener('click', () => zoomBy(1.22));
    const brm = $('#btnArrRowMinus'); if (brm) brm.addEventListener('click', () => setLaneH(state.ui.laneH - 4));
    const brp = $('#btnArrRowPlus'); if (brp) brp.addEventListener('click', () => setLaneH(state.ui.laneH + 4));
    $('#btnArrCollapse').addEventListener('click', toggleArrange);
    $('#rail').addEventListener('click', (e) => {
      const b = e.target.closest('.rail-btn'); if (!b) return;
      const side = b.dataset.side;
      if (side === 'help') { openHelp(); return; }
      if (side === '__settings') { openSettingsCenter(); return; }
      if (state.ui.side === side && state.ui.sideOpen) state.ui.sideOpen = false;
      else { state.ui.side = side; state.ui.sideOpen = true; }
      savePrefs(); renderSide();
      if (state.ui.sideOpen && side === 'train' && !state.trainInfo) loadTrainInfo();
    });
    $('#btnSideClose').addEventListener('click', () => { state.ui.sideOpen = false; savePrefs(); renderSide(); });
  }
  function bindRollToolbar() {
    $('#toolSeg').addEventListener('click', (e) => { const b = e.target.closest('[data-tool]'); if (b) setTool(b.dataset.tool); });
    $('#selSnap').addEventListener('change', (e) => { setSnapUnit(e.target.value); });
    $('#rngZoomH').addEventListener('input', (e) => { state.pxPerBeat = clamp(Number(e.target.value) || 96, 28, 240); afterZoom(); });
    $('#rngZoomV').addEventListener('input', (e) => { state.rowH = clamp(Number(e.target.value) || 16, 10, 30); if (editor) { editor.clampScroll(); editor.redraw(); } syncScrollUI(); });
    $('#btnInsertBreath').addEventListener('click', addBreathAtPlayhead);
    const smEl = $('#chkShowMarks');
    if (smEl) smEl.addEventListener('change', () => { state.ui.showMarks = smEl.checked; savePrefsSoon(); if (editor) editor.redraw(); });
    $('#scrollX').addEventListener('input', (e) => { state.scrollX = Math.max(0, Number(e.target.value) || 0); if (editor) editor.redraw(); if (timeline) timeline.syncScroll(); });
  }
  // v0.13.2：乐句边界自动识别（音符间空档 >= 0.35 拍即视为断句换气）
  function autoBreathBeats(t) {
    if (!t || t.kind !== 'vocal' || (t.breath && t.breath.auto === false) || !t.notes.length) return [];
    const ns = t.notes.slice().sort((a, b) => a.start - b.start);
    const out = [];
    for (let i = 1; i < ns.length; i++) {
      const gap = ns[i].start - (ns[i - 1].start + ns[i - 1].dur);
      if (gap >= 0.35) {
        const b = round3(ns[i - 1].start + ns[i - 1].dur + gap / 2);
        if (!out.some((x) => Math.abs(x - b) < 0.2)) out.push(b);
      }
    }
    return out;
  }
  function nearestBreath(t, beat, tol) {
    let best = null, dist = tol == null ? 0.18 : tol;
    for (const b of (t && t.breaths) || []) {
      const d = Math.abs(b - beat);
      if (d <= dist) { best = b; dist = d; }
    }
    return best;
  }
  function setBreathAt(beat, on) {
    const t = activeVocal();
    if (!t) { toast('请先选中一个人声轨（换气只作用于人声轨）', 'err'); return false; }
    const b = Math.max(0, round3(Number(beat) || 0));
    t.breaths = t.breaths || [];
    const before = app.snapshot();
    if (on) {
      if (nearestBreath(t, b, 0.011) != null) { toast('此处已有换气标记'); return false; }
      t.breaths.push(b); t.breaths.sort((a, c) => a - c);
      setStatus(`已在第 ${b.toFixed(2)} 拍插入换气标记（合成时生效）`);
      toast(`已插入换气标记 @ ${b.toFixed(2)} 拍`, 'ok');
    } else {
      const old = nearestBreath(t, b, 0.18);
      if (old == null) { toast('附近没有换气标记'); return false; }
      t.breaths = t.breaths.filter((x) => x !== old);
      setStatus(`已删除第 ${old.toFixed(2)} 拍的换气标记`);
      toast('已删除换气标记', 'ok');
    }
    app.pushUndoSnapshot(before); markDirty(); refreshInspector(); redrawAll();
    return true;
  }
  // 在指定拍断句：把覆盖该拍的音符一分为二并插入换气标记
  function splitNoteAtBeat(beat, noteId) {
    const t = activeVocal(); if (!t) return false;
    const b = Math.max(0, round3(Number(beat) || 0));
    const n = (noteId != null && app.getNote(noteId)) || t.notes.find((x) => b > x.start + 1e-6 && b < x.start + x.dur - 1e-6);
    if (!n) { setBreathAt(b, true); return false; }
    const end = round3(n.start + n.dur);
    if (b - n.start < 0.06 || end - b < 0.06) { toast('此处太靠近音符边缘，无法断句；已改插入换气标记'); setBreathAt(b, true); return false; }
    const before = app.snapshot();
    n.dur = round3(b - n.start);
    const tail = Object.assign({}, n, { id: state.nextNoteId++, start: b, dur: round3(end - b) });
    t.notes.push(tail);
    t.notes.sort((a, c) => a.start - c.start || a.pitch - c.pitch || a.id - c.id);
    app.enforceMonophonic([n.id, tail.id], t);
    if (nearestBreath(t, b, 0.011) == null) t.breaths = (t.breaths || []).concat([b]).sort((x, y) => x - y);
    app.pushUndoSnapshot(before); markDirty(); refreshInspector(); redrawAll();
    setStatus(`已在第 ${b.toFixed(2)} 拍断句并换气`); toast('已断句并在此换气', 'ok');
    return true;
  }
  function addBreathAtPlayhead() {
    const t = activeVocal();
    if (!t) { toast('请先选中一个人声轨（换气只作用于人声轨）', 'err'); return; }
    if (state.transport.playing) stopTransport();
    setBreathAt(Math.max(0, Math.round(state.playhead * 4) / 4), true);
  }
  function bindInspectorEvents() {
    $('#inspTabs').addEventListener('click', (e) => { const b = e.target.closest('[data-itab]'); if (b) setInspTab(b.dataset.itab); });
    const nameInp = $('#inpTrackName');
    nameInp.addEventListener('input', () => { const t = activeTrack(); if (!t) return; t.name = nameInp.value.slice(0, 40); if (timeline) timeline.redraw(); });
    nameInp.addEventListener('change', () => {
      const t = activeTrack(); if (!t) return;
      const v = nameInp.value.trim().slice(0, 40) || '未命名轨道';
      t.name = v; nameInp.value = v; markDirty(); if (timeline) timeline.redraw(); setStatus('轨道已重命名为：' + v);
    });
    $('#selModel').addEventListener('change', (e) => { const t = activeVocal(); if (!t) return; t.modelId = e.target.value; markDirty(); setStatus('音色已切换：' + e.target.value); });
    $('#selBack').addEventListener('change', (e) => { const t = activeVocal(); if (!t) return; t.backEngine = e.target.value === 'guide' ? 'guide' : 'svc'; markDirty(); setStatus(t.backEngine === 'guide' ? '合成方式：仅导唱（快，不做换声）' : '合成方式：换声（导唱 → 音色模型）'); });
    $('#selTts').addEventListener('change', (e) => { const t = activeVocal(); if (!t) return; t.ttsVoice = e.target.value; markDirty(); });
    const bindSlider = (id, apply) => {
      const el = document.getElementById(id); if (!el) return;
      el.addEventListener('input', () => { const t = activeTrack(); if (!t) return; apply(t, Number(el.value)); markDirty(); });
    };
    $('#selStyle').addEventListener('change', (e) => {
      const t = activeVocal(); if (!t) return;
      const before = app.snapshot();
      t.style = normStyle(e.target.value);
      app.pushUndoSnapshot(before); markDirty(); refreshInspector(); if (timeline) timeline.redraw();
      setStatus(`唱法：${(STYLE_MAP[t.style] || STYLE_MAP.pop).label} — ${(STYLE_MAP[t.style] || STYLE_MAP.pop).desc}`);
    });
    bindSlider('rngVib', (t, v) => { if (t.kind !== 'vocal') return; t.vibrato = clamp(v, 0, 1.5); const l = $('#lblVib'); if (l) l.textContent = t.vibrato.toFixed(2); });
    bindSlider('rngBreathAmt', (t, v) => { if (t.kind !== 'vocal') return; t.breath.strength = clamp(v, 0, 2); const l = $('#lblBreathAmt'); if (l) l.textContent = `${Math.round(t.breath.strength * 100)}%`; });
    bindSlider('rngBreathLen', (t, v) => { if (t.kind !== 'vocal') return; t.breath.length = clamp(v, 0.08, 0.8); const l = $('#lblBreathLen'); if (l) l.textContent = `${Number(t.breath.length).toFixed(2)} s`; });
    bindSlider('rngTrVol', (t, v) => { t.volume = clamp(v, -48, 24); const l = $('#lblTrVol'); if (l) l.textContent = `${t.volume.toFixed(1)} dB`; });
    bindSlider('rngTrPan', (t, v) => { t.pan = clamp(v, -1, 1); const l = $('#lblTrPan'); if (l) l.textContent = panLabel(t.pan); });
    // ---- v0.4：表情 / 虚拟位置 / 八度 / 声道 / 合唱 / 卡农 / 片段声道
    bindSlider('rngTrExpr', (t, v) => { t.expression = clamp(v, 0, 1.5); const l = $('#lblTrExpr'); if (l) l.textContent = `${Math.round(t.expression * 100)}%`; if (timeline) timeline.redraw(); });
    bindSlider('rngPosX', (t, v) => { t.pos.x = round3(clamp(v, -1, 1)); const l = $('#lblPosX'); if (l) l.textContent = panLabel(t.pos.x); if (timeline) timeline.redraw(); });
    bindSlider('rngPosY', (t, v) => { t.pos.y = round3(clamp(v, 0, 1)); const l = $('#lblPosY'); if (l) l.textContent = `${Math.round(t.pos.y * 100)}%`; if (timeline) timeline.redraw(); });
    $('#btnOctDown').addEventListener('click', () => bumpTrackOctave(-1));
    $('#btnOctUp').addEventListener('click', () => bumpTrackOctave(1));
    $('#selTrCh').addEventListener('change', (e) => {
      const t = activeTrack(); if (!t) return;
      const before = app.snapshot();
      t.channel = clamp(Math.round(Number(e.target.value) || 0), 0, MAX_CHANNELS);
      app.pushUndoSnapshot(before); markDirty(); if (timeline) timeline.redraw();
      setStatus(t.channel ? `轨道「${t.name}」送入声道 CH${t.channel}` : `轨道「${t.name}」按素材声道自动分配`);
    });
    $('#btnAddSeg').addEventListener('click', addSegmentAtPlayhead);
    // 合唱
    $('#chkChorus').addEventListener('change', (e) => {
      const t = activeVocal(); if (!t) return;
      const c = t.chorus; const before = app.snapshot();
      c.enabled = !!e.target.checked;
      if (c.enabled) {
        if (!c.voices || !c.voices.length) { if (c.count < 2) c.count = 4; regenChorusVoices(t); }
        state.ui.chorusLinked = true;
      }
      app.pushUndoSnapshot(before); savePrefs(); markDirty(); refreshInspector(); if (timeline) timeline.redraw();
      setStatus(c.enabled ? `合唱已开启：${c.voices.length + 1} 声部（含主唱），可在「联动调节」里逐个声部微调` : '合唱已关闭');
    });
    $('#btnChorusLink').addEventListener('click', () => {
      const t = activeVocal(); if (!t) { toast('合唱只作用于人声轨：请先选中一条人声轨', 'err'); return; }
      const c = t.chorus; const before = app.snapshot();
      state.ui.chorusLinked = !state.ui.chorusLinked;
      if (state.ui.chorusLinked && !c.enabled) {
        c.enabled = true;
        if (c.count < 2) c.count = 4;
        if (!c.voices || !c.voices.length) regenChorusVoices(t);
        app.pushUndoSnapshot(before); markDirty();
      }
      savePrefs(); refreshInspector(); if (timeline) timeline.redraw();
      setStatus(state.ui.chorusLinked ? '合唱联动已展开：可逐个声部调节八度 / 音分 / 延迟 / 增益 / 声像 / 声道 / 音色' : '合唱联动已收起');
    });
    $('#selChorusCount').addEventListener('change', (e) => {
      const t = activeVocal(); if (!t) return;
      const c = t.chorus; const cnt = clamp(Math.round(Number(e.target.value) || 2), 1, MAX_CHORUS_VOICES);
      const before = app.snapshot();
      const old = c.voices.slice();
      c.count = cnt;
      if (cnt <= 1) c.voices = [];
      else {
        const gen = genChorusVoices(cnt, c.seed, c.detune, c.delay, c.jitter, c.gainVar, c.spread);
        // 保留用户已手动微调过的声部，只补齐/裁剪数量
        c.voices = gen.map((g, i) => (old[i] && old[i]._edited ? old[i] : g)).slice(0, cnt - 1);
      }
      app.pushUndoSnapshot(before); markDirty(); refreshInspector(); if (timeline) timeline.redraw();
      setStatus(`合唱声部数：${cnt}（含主唱）`);
    });
    $('#btnChorusSeed').addEventListener('click', () => {
      const t = activeVocal(); if (!t) return;
      chorusPatch(t, { seed: Math.floor(Math.random() * 999999) + 1 });
      setStatus(`合唱随机种子已更新：${t.chorus.seed}`);
    });
    const chorusSlider = (id, key, fmt) => {
      const el = document.getElementById(id); if (!el) return;
      el.addEventListener('input', () => {
        const t = activeVocal(); if (!t) return;
        t.chorus[key] = key === 'detune' || key === 'delay' || key === 'jitter' ? Math.round(Number(el.value)) : round3(Number(el.value));
        const l = document.getElementById('lbl' + id.slice(3)); if (l) l.textContent = fmt(t.chorus[key]);
        t.chorus.voices.forEach((v) => { delete v._edited; });
      });
      el.addEventListener('change', () => {
        const t = activeVocal(); if (!t) return;
        const before = app.snapshot();
        regenChorusVoices(t);
        app.pushUndoSnapshot(before); markDirty(); refreshInspector(); if (timeline) timeline.redraw();
      });
    };
    chorusSlider('rngChorusDetune', 'detune', (v) => `±${Math.round(v)} 音分`);
    chorusSlider('rngChorusDelay', 'delay', (v) => `${Math.round(v)} ms`);
    chorusSlider('rngChorusJitter', 'jitter', (v) => `±${Math.round(v)} ms`);
    chorusSlider('rngChorusGainVar', 'gainVar', (v) => `${Number(v).toFixed(1)} dB`);
    chorusSlider('rngChorusSpread', 'spread', (v) => `${Math.round(v * 100)}%`);
    // 合唱各声部逐项微调（联动区）
    const cvBox = $('#chorusVoices');
    if (cvBox) {
      const applyVoice = (el, commit) => {
        const t = activeVocal(); if (!t || !t.chorus) return;
        const i = Number(el.dataset.vi), f = el.dataset.vf; const v = t.chorus.voices[i]; if (!v) return;
        const before = commit ? app.snapshot() : null;
        if (f === 'modelId' || f === 'ttsVoice') v[f] = String(el.value || '');
        else if (f === 'channel') v.channel = clamp(Math.round(Number(el.value) || 0), 0, MAX_CHANNELS);
        else {
          const num = Number(el.value); if (!Number.isFinite(num)) { if (commit) refreshInspector(); return; }
          if (f === 'octave') v.octave = clamp(Math.round(num), -2, 2);
          else if (f === 'detune') v.detune = round3(clamp(num, -50, 50));
          else if (f === 'delay') v.delay = clamp(Math.round(num), 0, 200);
          else if (f === 'gain') v.gain = round3(clamp(num, -18, 12));
          else if (f === 'pan') v.pan = round3(clamp(num, -1, 1));
        }
        v._edited = true;
        const sum = cvBox.querySelector(`[data-vsum="${i}"]`); if (sum) sum.textContent = voiceSummary(v);
        if (commit) { app.pushUndoSnapshot(before); markDirty(); refreshInspector(); if (timeline) timeline.redraw(); }
        else { markDirty(); if (timeline) timeline.redraw(); }
      };
      cvBox.addEventListener('input', (e) => { const el = e.target.closest('[data-vf]'); if (el && el.tagName !== 'SELECT') applyVoice(el, false); });
      cvBox.addEventListener('change', (e) => { const el = e.target.closest('[data-vf]'); if (el) applyVoice(el, true); });
    }
    // 卡农
    $('#chkCanon').addEventListener('change', (e) => {
      const t = activeVocal(); if (!t) return;
      const before = app.snapshot(); t.canon.enabled = !!e.target.checked;
      app.pushUndoSnapshot(before); markDirty(); refreshInspector(); if (timeline) timeline.redraw();
      setStatus(t.canon.enabled ? `卡农已开启：${t.canon.parts} 声部，每 ${t.canon.delay} 拍进入一个新声部` : '卡农已关闭');
    });
    const canonSlider = (id, key, int) => {
      const el = document.getElementById(id); if (!el) return;
      el.addEventListener('input', () => {
        const t = activeVocal(); if (!t) return;
        t.canon[key] = int ? Math.round(Number(el.value)) : round3(Number(el.value));
        const l = document.getElementById('lbl' + id.slice(3));
        const c = t.canon;
        if (l) l.textContent = key === 'parts' ? `${c.parts} 声部` : key === 'delay' ? `${Number(c.delay).toFixed(2)} 拍` : key === 'interval' ? `${c.interval > 0 ? '+' : ''}${c.interval} 半音` : key === 'atten' ? `-${Number(c.atten).toFixed(1)} dB/声部` : `${Math.round(c.spread * 100)}%`;
        markDirty(); if (timeline) timeline.redraw();
      });
      el.addEventListener('change', () => { const t = activeVocal(); if (t && (key === 'parts' || state.transport.playing)) { refreshInspector(); } });
    };
    canonSlider('rngCanonParts', 'parts', true);
    canonSlider('rngCanonDelay', 'delay', false);
    canonSlider('rngCanonInterval', 'interval', true);
    canonSlider('rngCanonAtten', 'atten', false);
    canonSlider('rngCanonSpread', 'spread', false);
    // 片段声道
    const segBox = $('#segList');
    if (segBox) {
      const applySeg = (el, commit) => {
        const t = activeTrack(); if (!t || !t.segments) return;
        const i = Number(el.dataset.si), f = el.dataset.sf; const s = t.segments[i]; if (!s) return;
        const before = commit ? app.snapshot() : null;
        if (f === 'channel') s.channel = clamp(Math.round(Number(el.value) || 0), 0, MAX_CHANNELS);
        else { const num = Number(el.value); if (!Number.isFinite(num)) { if (commit) refreshInspector(); return; } s[f] = f === 'gain' ? round3(clamp(num, -24, 12)) : round3(Math.max(0, num)); }
        if (commit) {
          if (s.end <= s.start + 1e-4) s.end = round3(s.start + 0.25);
          t.segments = normSegments(t.segments);
          app.pushUndoSnapshot(before); markDirty(); refreshInspector(); if (timeline) timeline.redraw();
        } else { markDirty(); if (timeline) timeline.redraw(); }
      };
      segBox.addEventListener('input', (e) => { const el = e.target.closest('[data-sf]'); if (el && el.tagName !== 'SELECT') applySeg(el, false); });
      segBox.addEventListener('change', (e) => { const el = e.target.closest('[data-sf]'); if (el) applySeg(el, true); });
      segBox.addEventListener('click', (e) => {
        const b = e.target.closest('[data-seg-del]'); if (!b) return;
        const t = activeTrack(); if (!t) return;
        const i = Number(b.dataset.segDel); const before = app.snapshot();
        t.segments = (t.segments || []).filter((_, k) => k !== i);
        app.pushUndoSnapshot(before); markDirty(); refreshInspector(); if (timeline) timeline.redraw();
      });
    }
    $('#chkBreathAuto').addEventListener('change', (e) => { const t = activeVocal(); if (!t) return; t.breath.auto = e.target.checked; markDirty(); setStatus(e.target.checked ? '自动换气已开启' : '自动换气已关闭'); });
    $('#btnAddBreath').addEventListener('click', addBreathAtPlayhead);
    const bsx = $('#btnSynthVocal'); if (bsx) bsx.addEventListener('click', synthVocalDialog);
    $('#btnClearBreath').addEventListener('click', () => {
      const t = activeVocal(); if (!t) return;
      if (!(t.breaths || []).length) { setStatus('没有手动换气标记'); return; }
      const before = app.snapshot(); t.breaths = [];
      app.pushUndoSnapshot(before); markDirty(); refreshInspector(); redrawAll(); setStatus('已清空手动换气标记');
    });
    $('#btnReplaceAudio').addEventListener('click', () => { const t = activeTrack(); if (!t || t.kind !== 'audio') { toast('请先选中一个音频轨', 'err'); return; } pickFiles({ mode: 'audio-replace', accept: AUDIO_ACCEPT }); });
    $('#btnTrDown').addEventListener('click', () => bumpTrackTranspose(-1));
    $('#btnTrUp').addEventListener('click', () => bumpTrackTranspose(1));
    $('#btnMute').addEventListener('click', () => { const t = activeTrack(); if (t) toggleTrackFlag(t.id, 'muted'); });
    $('#btnSolo').addEventListener('click', () => { const t = activeTrack(); if (t) toggleTrackFlag(t.id, 'solo'); });
    $('#btnDupTrack').addEventListener('click', duplicateActiveTrack);
    $('#btnDelTrack').addEventListener('click', deleteActiveTrack);
    $('#btnAddFx').addEventListener('click', () => {
      const t = activeTrack(); if (!t) { toast('没有可添加效果的轨道', 'err'); return; }
      const sel = $('#selAddFx'); const pid = sel ? sel.value : '';
      if (!pid) { toast('先在下拉框选择一个效果插件', 'err'); return; }
      const before = app.snapshot(); const p = addFx(t.effects, pid);
      app.pushUndoSnapshot(before); markDirty(); refreshInspector();
      setStatus(`已添加效果：${p ? p.name : pid} → ${t.name}`);
    });
    $('#btnAddMasterFx').addEventListener('click', () => {
      const sel = $('#selAddMasterFx'); const pid = sel ? sel.value : '';
      if (!pid) { toast('先在下拉框选择一个母带效果插件', 'err'); return; }
      const before = app.snapshot(); const p = addFx(state.master.effects, pid);
      app.pushUndoSnapshot(before); markDirty(); refreshInspector();
      setStatus(`已添加母带效果：${p ? p.name : pid}`);
    });
    bindFxChain($('#fxChain')); bindFxChain($('#masterFxChain'));
    $('#rngMasterVol').addEventListener('input', (e) => { state.master.volume = clamp(Number(e.target.value) || 0, -24, 12); const l = $('#lblMasterVol'); if (l) l.textContent = `${state.master.volume.toFixed(1)} dB`; markDirty(); });
    $('#fmtChecks').addEventListener('change', (e) => {
      const cb = e.target.closest('input[data-fmt]'); if (!cb) return;
      const id = cb.dataset.fmt;
      if (cb.checked) { if (!state.formats.includes(id)) state.formats.push(id); }
      else state.formats = state.formats.filter((x) => x !== id);
      if (!state.formats.length) { state.formats = [id]; cb.checked = true; toast('至少保留一种导出格式', 'err'); }
      saveSoon(); renderFmtChecks();
    });
    $('#selChannels').addEventListener('change', (e) => setChannels(e.target.value));

    // ---------- 音符面板
    const lyr = $('#inpLyrics');
    lyr.addEventListener('input', () => { prefs.lyricsDraft = lyr.value; savePrefsSoon(); });
    lyr.addEventListener('keydown', (e) => e.stopPropagation());
    $('#btnFillLyrics').addEventListener('click', () => fillLyrics(false));
    $('#btnFillLala').addEventListener('click', () => fillLyrics(true));
    $('#btnNoteUp').addEventListener('click', () => transposeSelected(1));
    $('#btnNoteDown').addEventListener('click', () => transposeSelected(-1));
    $('#btnNoteDel').addEventListener('click', deleteSelected);
    $('#btnMultiUp').addEventListener('click', () => transposeSelected(1));
    $('#btnMultiDown').addEventListener('click', () => transposeSelected(-1));
    $('#btnMultiLeft').addEventListener('click', () => moveSelected(-snapVal()));
    $('#btnMultiRight').addEventListener('click', () => moveSelected(snapVal()));
    $('#btnMultiDel').addEventListener('click', deleteSelected);

    const bindNoteField = (id, apply) => {
      const el = document.getElementById(id); if (!el) return;
      let before = null;
      const one = () => { const s = selectedNotes(); return s.length === 1 ? s[0] : null; };
      el.addEventListener('focus', () => { before = app.snapshot(); });
      el.addEventListener('keydown', (e) => e.stopPropagation());
      el.addEventListener('input', () => {
        const n = one(); if (!n) return;
        apply(n, el, false);
        if (id === 'inpNoteStart' || id === 'inpNoteDur') app.enforceMonophonic([n.id]);
        markDirty();
        if (editor) editor.redraw();
        if (timeline) timeline.redraw();
        const nm = $('#lblNoteName'); if (nm) nm.textContent = `${MIDI.noteName(n.pitch)} · MIDI ${n.pitch}`;
      });
      el.addEventListener('change', () => {
        const n = one(); if (!n) return;
        apply(n, el, true);
        if (id === 'inpNoteStart' || id === 'inpNoteDur') app.enforceMonophonic([n.id]);
        const now = app.snapshot();
        if (before && now !== before) app.pushUndoSnapshot(before);
        before = now;
        markDirty(); refreshInspector(); updateInfo();
        if (editor) editor.redraw();
        if (timeline) timeline.redraw();
      });
    };
    // ---- v0.5 演唱技巧（长音 / 倚音 / 转音 / 滑音 / yi 音）
    const applyTech = (n, commit) => {
      const gk = $('#selGraceKind').value, rd = $('#selRunDir').value, sk = $('#selSlideKind').value, yv = $('#selYi').value;
      n.sustain = normSustain($('#selSustain').value);
      if (gk) {
        const dir = $('#selGraceDir').value === 'down' ? 'down' : 'up';
        const prev = n.grace && typeof n.grace === 'object' ? n.grace : {};
        n.grace = normGrace({ dir, kind: gk, semis: Number($('#inpGraceSemis').value) || prev.semis || 2, ms: Number($('#inpGraceMs').value) || prev.ms || 70 });
      } else n.grace = null;
      if (rd) {
        const prev = n.run && typeof n.run === 'object' ? n.run : {};
        n.run = normRun({ dir: rd, steps: Number($('#inpRunSteps').value) || prev.steps || 4, semis: Number($('#inpRunSemis').value) || prev.semis || 2, frac: Number($('#inpRunFrac').value) || prev.frac || 0.45 });
      } else n.run = null;
      if (sk) {
        const prev = n.slide && typeof n.slide === 'object' ? n.slide : {};
        n.slide = normSlide({ kind: sk, semis: Number($('#inpSlideSemis').value) || prev.semis || (sk === 'fall' || sk === 'rise' ? 3 : 2), ms: Number($('#inpSlideMs').value) || prev.ms || (sk === 'fall' || sk === 'rise' ? 180 : 120) });
      } else n.slide = null;
      if (yv) {
        const prev = n.yi && typeof n.yi === 'object' ? n.yi : {};
        n.yi = normYi({ vowel: yv, ms: Number($('#inpYiMs').value) || prev.ms || 320 });
      } else n.yi = null;
      if (commit) markDirty();
      if (editor) editor.redraw();
      if (timeline) timeline.redraw();
    };
    const techIds = ['selSustain', 'selGraceKind', 'selGraceDir', 'inpGraceSemis', 'inpGraceMs', 'selRunDir', 'inpRunSteps', 'inpRunSemis', 'inpRunFrac', 'selSlideKind', 'inpSlideSemis', 'inpSlideMs', 'selYi', 'inpYiMs'];
    for (const id of techIds) {
      const el = document.getElementById(id); if (!el) continue;
      el.addEventListener('keydown', (e) => e.stopPropagation());
      el.addEventListener('change', () => {
        const n = selectedNotes()[0]; if (!n || selectedNotes().length !== 1) return;
        const before = app.snapshot();
        // 切换滑音类型时自动套用该类型的默认音程与时长
        if (id === 'selSlideKind') {
          const k = el.value;
          if (k === 'fall' || k === 'rise') { const sm = document.getElementById('inpSlideSemis'), ms = document.getElementById('inpSlideMs'); if (sm && Number(sm.value) === 2) sm.value = '3'; if (ms && Number(ms.value) === 120) ms.value = '180'; }
          else if (k === 'up' || k === 'down') { const sm = document.getElementById('inpSlideSemis'), ms = document.getElementById('inpSlideMs'); if (sm && Number(sm.value) === 3) sm.value = '2'; if (ms && Number(ms.value) === 180) ms.value = '120'; }
        }
        if (id === 'selYi' && el.value) { const ym = document.getElementById('inpYiMs'); if (ym && !(Number(ym.value) > 0)) ym.value = '320'; }
        applyTech(n, true);
        const now = app.snapshot();
        if (now !== before) app.pushUndoSnapshot(before);
        refreshInspector();
        setStatus('已更新选中音符的演唱技巧');
      });
    }
    $('#btnClearTech').addEventListener('click', () => {
      const n = selectedNotes()[0]; if (!n || selectedNotes().length !== 1) return;
      const before = app.snapshot();
      n.sustain = ''; n.grace = null; n.run = null; n.slide = null; n.yi = null;
      app.pushUndoSnapshot(before); markDirty(); refreshInspector(); redrawAll();
      setStatus('已清除选中音符的全部演唱技巧');
    });
    bindNoteField('inpNoteLyric', (n, el) => { n.lyric = String(el.value || '').replace(/\s+/g, '').slice(0, 12); });
    bindNoteField('inpNotePitch', (n, el) => { n.pitch = clamp(Math.round(Number(el.value) || n.pitch), MIN_PITCH, MAX_PITCH); });
    bindNoteField('inpNoteStart', (n, el, commit) => {
      const v = Number(el.value); if (!Number.isFinite(v)) return;
      n.start = Math.max(0, round3(v));
      const t = activeVocal(); if (t && commit) t.notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch || a.id - b.id);
    });
    bindNoteField('inpNoteDur', (n, el) => { const v = Number(el.value); if (Number.isFinite(v)) n.dur = clamp(round3(v), 0.06, 64); });
    bindNoteField('inpNoteVel', (n, el) => { n.vel = clamp(Math.round(Number(el.value) || 100), 1, 127); });
  }
  function bindSide() {
    const body = $('#sideBody'); if (!body) return;
    body.addEventListener('click', async (e) => {
      const el = e.target.closest('[data-act]'); if (!el || el.disabled) return;
      e.preventDefault();
      try { await onSideAct(el.dataset.act, el.dataset.id || '', el); }
      catch (err) { console.error('[side act]', err); toast(err.message || String(err), 'err'); }
    });
    body.addEventListener('change', onSideChange);
    body.addEventListener('input', onSideInput);
  }
  function bindHiddenFile() {
    $('#hiddenFile').addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []); const mode = filePick && filePick.mode;
      e.target.value = '';
      if (!files.length || !mode) return;
      try { await handleFiles(mode, files); } catch (err) { console.error('[files]', err); toast(err.message || String(err), 'err'); }
    });
  }
  function isTyping(e) {
    const t = e.target;
    if (!t || !t.tagName) return false;
    const tag = t.tagName.toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || t.isContentEditable;
  }
  function dispatchShortcut(id, e) {
    switch (id) {
      case 'new': newProject(); break;
      case 'open': pickFiles({ mode: 'project', accept: '.psproj,.zip,.json' }); break;
      case 'save': saveNow(true); break;
      case 'render': renderProject(); break;
      case 'settings': openSettingsCenter(); break;
      case 'undo': undo(); break;
      case 'redo': redo(); break;
      case 'selectAll': selectAll(); break;
      case 'delete': deleteSelected(); break;
      case 'zoomIn': zoomBy(1.22); break;
      case 'zoomOut': zoomBy(0.82); break;
      case 'zoomReset':
        state.pxPerBeat = 96; state.rowH = 16; afterZoom();
        if (editor) { editor.clampScroll(); editor.redraw(); }
        break;
      case 'play': togglePlay(); break;
      case 'pause': togglePause(); break;
      case 'loop': toggleLoop(); break;
      case 'goStart': goToStart(); break;
      case 'goEnd': goToEnd(); break;
      case 'record': toggleAudioRecord(); break;
      case 'toolSelect': setTool('select'); break;
      case 'toolPencil': setTool('pencil'); break;
      case 'toolEraser': setTool('eraser'); break;
      case 'toolEnvelope': setTool('envelope'); break;
      case 'toolDraw': setTool('draw'); break;
      case 'toolMulti': setTool('multi'); break;
      case 'transposeUp': case 'transposeDown': {
        const up = id === 'transposeUp';
        const sel = selectedNotes();
        if (sel.length) transposeSelected(up ? 1 : -1);
        else { const t = activeVocal() || activeTrack(); if (t) toggleTrackFlag(t.id, up ? 'solo' : 'muted'); }
        break;
      }
      case 'nudgeRight': case 'nudgeLeft': {
        const dir = id === 'nudgeRight' ? 1 : -1;
        const sel = selectedNotes();
        if (sel.length) moveSelected(dir * snapVal());
        else app.setPlayhead(Math.max(0, state.playhead + dir));
        break;
      }
      default: return false;
    }
    return true;
  }

  function bindGlobal() {
    // 失焦 / 切后台时释放所有长按音，避免切走窗口后一直响
    window.addEventListener('blur', stopLiveNotes);
    document.addEventListener('visibilitychange', () => { if (document.hidden) stopLiveNotes(); });
    // 桌面端：所有下载链接（混音 / 分轨 / 专辑 ZIP / 转录伴奏 / .PLNP）改走系统原生“另存为”对话框
    document.addEventListener('click', (e) => {
      if (!isTauri) return;
      const a = e.target && e.target.closest ? e.target.closest('a.dl-item[download]') : null;
      if (!a) return;
      e.preventDefault(); e.stopPropagation();
      nativeSaveLink(a.getAttribute('href') || '', a.getAttribute('download') || '').catch((err) => toast('保存失败：' + ((err && err.message) || err), 'err'));
    }, true);
    document.addEventListener('click', (e) => {
      const mb = e.target.closest('#menubar .menu-btn');
      if (mb) { openMenu(mb.dataset.menu, mb); return; }
      const pop = $('#menuPop');
      if (pop && !pop.classList.contains('hidden')) {
        const it = e.target.closest('.menu-item');
        if (it) { const act = it.dataset.act; closeMenus(); runAction(act); return; }
        if (!e.target.closest('#menuPop')) closeMenus();
      }
      const ctx = $('#ctxMenu');
      if (ctx && !ctx.classList.contains('hidden') && !e.target.closest('#ctxMenu')) closeCtxMenu();
      const rm = $('#rollMenu');
      if (rm && !rm.classList.contains('hidden') && !e.target.closest('#rollMenu')) closeRollMenu();
      const am = $('#appMenu');
      if (am && !am.classList.contains('hidden') && !e.target.closest('#appMenu')) closeAppMenu();
    });
    // 全局右键：除文本输入框 / 已处理的卷帘与最近工程外，一律弹出上下文菜单，不再出现浏览器默认菜单
    window.addEventListener('contextmenu', (e) => {
      if (e.defaultPrevented) return;
      const el = e.target;
      // 轨道名是 contenteditable；右键它应该出轨道菜单（信息/重命名/复制/删除/上下移/静音独奏），
      // 而不是 WebView2 的文本编辑菜单。其它输入框 / 可编辑区保留原生文本菜单。
      const editable = el.closest && el.closest('input, textarea, select, [contenteditable="true"]');
      const onTrackName = !!(editable && editable.closest && editable.closest('#arrRows .arr-row'));
      if (editable && !onTrackName) return;
      if (el.closest && (el.closest('#rollCanvas') || el.closest('#welcome [data-recent-id]'))) return;
      e.preventDefault();
      const built = buildAppCtx(e);
      if (!built.rows.length) return;
      openAppMenu(e.clientX, e.clientY, built.rows, built.ctx);
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (modalEsc) { modalEsc(); return; }
        const pop = $('#menuPop'); if (pop && !pop.classList.contains('hidden')) { closeMenus(); return; }
        const rm = $('#rollMenu'); if (rm && !rm.classList.contains('hidden')) { closeRollMenu(); return; }
        const am = $('#appMenu'); if (am && !am.classList.contains('hidden')) { closeAppMenu(); return; }
        if (editor && editor.drag) { editor.cancelDrag(); return; }
        return;
      }
      // Enter 在弹窗内不拦截；输入框内不触发全局快捷键
      if (isTyping(e)) return;
      if (state.kbRecording) return; // 正在录制快捷键：由捕获阶段处理
      const combo = comboFromEvent(e);
      const sid = findShortcut(combo);
      if (sid) {
        const def = SHORTCUT_DEFS.find((d) => d.id === sid);
        if (!state.hasProject && !def.any) return; // 欢迎页守卫
        e.preventDefault();
        dispatchShortcut(sid, e);
      }
    });
    // 快捷键录制：捕获阶段优先，Esc 取消录制 / 删除该绑定
    window.addEventListener('keydown', (e) => {
      if (!state.kbRecording) return;
      e.preventDefault(); e.stopPropagation();
      const rec = state.kbRecording;
      state.kbRecording = null;
      document.body.classList.remove('kb-recording');
      if (e.key === 'Escape') {
        const list = keysOf(rec.id).filter((_, i) => i !== rec.index);
        keybinds()[rec.id] = list;
        saveKeybinds();
        toast(list.length ? '已删除该快捷键绑定' : '已禁用该动作快捷键', 'ok');
      } else {
        const combo = comboFromEvent(e);
        if (!combo || !comboValid(combo)) { toast('该组合键不可用，请换一个', 'err'); return; }
        const owner = comboOwner(combo, rec.id);
        if (owner) { toast('快捷键冲突：' + comboLabel(combo) + ' 已用于「' + owner.label + '」', 'err'); return; }
        const list = keysOf(rec.id).slice();
        if (list.indexOf(combo) < 0) list[rec.index] = combo;
        keybinds()[rec.id] = list;
        saveKeybinds();
        toast('快捷键已更新：' + comboLabel(combo), 'ok');
      }
      if (state.settingsModal) rerenderSettingsPane(state.settingsModal, 'shortcuts');
      renderShortcutHelpRows();
    }, true);
    window.addEventListener('beforeunload', () => { try { saveNow(false); savePrefs(); flushAutosaveBeacon(); } catch (e) { /* noop */ } });
    window.addEventListener('pagehide', () => { try { flushAutosaveBeacon(); } catch (e) { /* noop */ } });
  }

  // ================================================================== v0.7：设置中心（多标签） / 多语言 / AI Agent
  const SETTINGS_TABS = [
    { id: 'general', label: '通用', icon: 'sliders' },
    { id: 'appearance', label: '外观', icon: 'panel-right' },
    { id: 'audio', label: '音频', icon: 'volume' },
    { id: 'engine', label: '引擎与合成', icon: 'cpu' },
    { id: 'editor', label: '编辑器', icon: 'piano' },
    { id: 'shortcuts', label: '快捷键', icon: 'keyboard' },
    { id: 'audit', label: '日志审计', icon: 'list' },
    { id: 'diagnostics', label: '工作检查', icon: 'check' },
    { id: 'plugins', label: '插件', icon: 'plug' },
    { id: 'agent', label: 'AI Agent', icon: 'sparkle' },
    { id: 'storage', label: '存储与路径', icon: 'folder' },
    { id: 'about', label: '关于', icon: 'info' },
  ];
  const ACCENT_LIST = [['blue', '#5b8def'], ['green', '#4fb286'], ['purple', '#8b7bea'], ['orange', '#d98b4a'], ['pink', '#d46c9a'], ['teal', '#3fa9b5']];

  function setRow(label, ctl) {
    return `<div class="set-row"><label>${esc(ts(label))}</label><div class="set-ctl">${ctl}</div></div>`;
  }
  function setSel(id, opts, val) {
    return `<select id="${id}">${opts.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(val) ? ' selected' : ''}>${esc(ts(l))}</option>`).join('')}</select>`;
  }
  function setRange(id, min, max, step, val, unit) {
    return `<input type="range" id="${id}" data-unit="${esc(unit || '')}" min="${min}" max="${max}" step="${step}" value="${val}"><span class="set-val" id="${id}_v">${val}${esc(unit || '')}</span>`;
  }

  function settingsGeneralHtml() {
    const langs = (window.I18n ? I18n.locales() : [{ id: 'zh-CN', label: '简体中文' }]).map((x) => [x.id, x.label]);
    return `<h4>${ic('sliders')} ${esc(ts('通用'))}</h4><div class="hint">${esc(ts('界面语言 / 默认吸附 / 确认选项。所有偏好保存在本机浏览器存储中，不上传。'))}</div>
      <div class="set-sec">${esc(ts('语言与交互'))}</div>
      ${setRow('界面语言', setSel('setLang', langs, prefs.lang))}
      ${setRow('默认吸附', setSel('setSnap', [['1', '1 拍'], ['0.5', '1/2'], ['0.25', '1/4'], ['0.125', '1/8']], prefs.snap))}
      ${setRow('删除前确认', `<label class="chk"><input type="checkbox" id="setConfirm"${prefs.confirmDelete ? ' checked' : ''}><span>${esc(ts('删除前确认'))}</span></label>`)}
      <div class="set-foot"><button class="btn primary sm" data-set-apply="general">${esc(ts('应用'))}</button><button class="btn sm" data-set-act="open-agent">${ic('sparkle')}${esc(ts('打开 AI Agent 面板'))}</button><button class="btn sm ghost" data-set-act="cycle-lang">${esc(ts('切换界面语言（中 / EN / 日本語）'))}</button></div>`;
  }

  function settingsAppearanceHtml() {
    const dots = ACCENT_LIST.map(([id, hex]) => `<button class="accent-dot${prefs.accent === id ? ' active' : ''}" data-set-accent="${id}" style="background:${hex}" title="${id}"></button>`).join('');
    return `<h4>${ic('panel-right')} ${esc(ts('外观'))}</h4><div class="hint">${esc(ts('平面纯色界面（无渐变）：强调色、密度与面板尺寸。'))}</div>
      <div class="set-sec">${esc(ts('主题'))}</div>
      ${setRow('强调色', dots)}
      ${setRow('界面密度', setSel('setDensity', [['standard', '标准'], ['compact', '紧凑']], prefs.density))}
      <div class="set-sec">${esc(ts('布局尺寸'))}</div>
      ${setRow('侧栏宽度', setRange('setSideW', 220, 620, 2, state.ui.sideW, 'px'))}
      ${setRow('检查器宽度', setRange('setInspW', 240, 640, 2, state.ui.inspW, 'px'))}
      ${setRow('编排区高度', setRange('setArrH', 60, 420, 2, state.ui.arrH, 'px'))}
      ${setRow('轨道行高', setRange('setLaneH', 30, 96, 2, state.ui.laneH, 'px'))}
      <div class="set-foot"><button class="btn primary sm" data-set-apply="appearance">${esc(ts('应用'))}</button><button class="btn sm" data-set-act="reset-layout">${esc(ts('恢复默认尺寸'))}</button></div>`;
  }

  function settingsAudioHtml() {
    return `<h4>${ic('volume')} ${esc(ts('音频'))}</h4><div class="hint">${esc(ts('输出 / 输入设备、母带总音量、录音增益与测试音。设备列表来自浏览器 enumerateDevices（需要麦克风权限才会显示完整名称）。'))}</div>
      ${setRow('输出设备', `<select id="setOutDev"><option value="">${esc(ts('系统默认'))}</option></select>`)}
      ${setRow('输入设备', `<select id="setInDev"><option value="">${esc(ts('系统默认'))}</option></select>`)}
      ${setRow('录音增益', setRange('setRecGain', 0, 100, 1, prefs.recGain, ''))}
      ${setRow('总音量', setRange('setMasterVol', -24, 12, 0.5, state.master.volume, ' dB'))}
      <div class="set-sec">${esc(ts('节拍器与录制倒数'))}</div>
      ${setRow('播放时节拍器', `<label class="chk"><input type="checkbox" id="setMetro"${prefs.metro ? ' checked' : ''}><span>${esc(ts('播放时节拍器'))}</span></label>`)}
      ${setRow('每小节拍数', setSel('setMetroBeats', [['2', '2 拍'], ['3', '3 拍'], ['4', '4 拍'], ['6', '6 拍']], prefs.metroBeats))}
      ${setRow('节拍音色', setSel('setMetroSound', [['click', '短促点击'], ['beep', '电子提示音'], ['wood', '木质轻击']], prefs.metroSound))}
      ${setRow('节拍音量', setRange('setMetroVol', 0, 100, 1, prefs.metroVol, '%'))}
      ${setRow('录制前倒数', `<label class="chk"><input type="checkbox" id="setRecCountIn"${prefs.recCountIn ? ' checked' : ''}><span>${esc(ts('录制前倒数'))}</span></label>`)}
      ${setRow('倒数小节数', setSel('setRecCountBars', [['1', '1 小节'], ['2', '2 小节'], ['4', '4 小节']], prefs.recCountBars))}
      ${setRow('倒数时播放节拍', `<label class="chk"><input type="checkbox" id="setRecCountClick"${prefs.recCountClick ? ' checked' : ''}><span>${esc(ts('倒数时播放节拍'))}</span></label>`)}
      <div class="set-sec">${esc(ts('录制模式'))}</div>
      ${setRow('录制模式', setSel('setRecMode', [['free', '直接录制（手动停止）'], ['bars', '按小节录制（自动停止）']], prefs.recMode))}
      ${setRow('录制小节数', setSel('setRecBars', [['1', '1 小节'], ['2', '2 小节'], ['4', '4 小节'], ['8', '8 小节']], prefs.recBars))}
      <div class="hint">${esc(ts('直接录制：点录音开始，再点一次停止，时长不限；按小节录制：到设定小节数后自动停止并收尾（MIDI 与麦克风录音均适用）。'))}</div>
      <div class="set-foot"><button class="btn primary sm" data-set-apply="audio">${esc(ts('应用'))}</button><button class="btn sm" data-set-act="test-tone">${ic('volume')}${esc(ts('测试音（440 Hz）'))}</button><button class="btn sm" data-set-act="metro-test">${ic('music')}${esc(ts('试听节拍器'))}</button><button class="btn sm ghost" data-set-act="refresh-dev">${esc(ts('重新枚举设备'))}</button></div>`;
  }

  function hwDevHtml(d) {
    const eng = (state.library.health && state.library.health.engine) || {};
    const isCur = !!eng.deviceId && d.id === eng.deviceId && !eng.fallback;
    const badge = !d.usable ? '<span class="set-badge warn">不可用</span>' : (isCur ? '<span class="set-badge ok">当前使用</span>' : '<span class="set-badge ok">可用</span>');
    const meta = [d.kindLabel || d.kind, d.vramGb ? d.vramGb + ' GB 显存' : '', d.compute || '', d.note || ''].filter(Boolean).join(' · ');
    const reason = d.reason ? `<div class="hw-reason">${d.usable ? '' : '不能推理原因：'}${esc(d.reason)}</div>` : '';
    return `<div class="hw-dev ${d.usable ? 'ok' : 'no'}" data-hw-id="${esc(d.id)}" data-hw-usable="${d.usable ? '1' : '0'}">
      <div class="hw-head"><span class="hw-name">${esc(d.name)}</span><span class="set-badge">${esc(d.kindLabel || d.kind)}</span><span class="set-badge">${esc(d.id)}</span>${badge}</div>
      <div class="hw-meta">${esc(meta)}</div>${reason}</div>`;
  }
  function localTtsHtml() {
    const c = state.library.ttsCfg || {};
    const s = c.status || {};
    const installed = !!c.installed, online = !!s.online;
    const badge = installed ? (online ? '<span class="badge ok">服务在线</span>' : '<span class="badge warn">服务未启动</span>') : '<span class="badge warn">未安装</span>';
    const nLocal = (c.voices || state.library.tts || []).filter((v) => v.engine === 'indextts').length;
    const statusLine = [badge, installed ? ('本地音色 ' + nLocal + ' 个') : '当前使用 EdgeTTS 在线合成',
      s.modelLoaded ? '模型已加载' : (installed ? '模型按需加载' : ''), s.device || '',
      s.error ? ('错误：' + String(s.error).slice(0, 90)) : ''].filter(Boolean).join(' · ');
    return `<div class="set-sec">${ic('mic')} ${esc(ts('本地导唱 TTS（IndexTTS-2.5）'))}</div>
      <div class="hint">${esc(ts('本机 zero-shot 语音合成，支持参考音频音色克隆、语速与情感控制；未安装或服务异常时自动回退 EdgeTTS。'))}</div>
      ${setRow('导唱引擎', setSel('setTtsEngine', [['indextts', '本地 IndexTTS-2.5（推荐）'], ['edge', 'EdgeTTS 在线']], c.engine || 'indextts'))}
      ${setRow('自定义参考音频', `<input type="text" id="setTtsRef" value="${esc(c.refAudio || '')}" placeholder="可选：本机 .wav 路径，留空用内置参考音频" spellcheck="false">`)}
      ${setRow('合成语言', setSel('setTtsLang', [['ZH', '中文'], ['EN', 'English'], ['JA', '日本語'], ['ES', 'Español'], ['AR', 'العربية']], c.lang || 'ZH'))}
      <div class="set-row"><label>${esc(ts('容错与精度'))}</label><div class="set-ctl">
        <label class="chk"><input type="checkbox" id="setTtsFallback"${c.fallback !== false ? ' checked' : ''}><span>${esc(ts('本地失败时回退 EdgeTTS'))}</span></label>
        <label class="chk"><input type="checkbox" id="setTtsBf16"${c.bf16 !== false ? ' checked' : ''}><span>${esc(ts('BF16 半精度（更快省显存）'))}</span></label>
      </div></div>
      <div class="hint" id="ttsStatusLine">${esc(statusLine)}</div>
      <div class="set-foot"><button class="btn sm" data-set-act="tts-start">${ic('play')}${esc(ts('启动本地服务'))}</button><button class="btn sm" data-set-act="tts-probe">${ic('refresh')}${esc(ts('检测状态'))}</button><button class="btn sm" data-set-act="tts-test">${ic('volume')}${esc(ts('试听一句'))}</button><button class="btn sm ghost" data-set-act="tts-help">${esc(ts('安装说明'))}</button></div>`;
  }

  function settingsEngineHtml() {
    const h = state.library.health || {};
    const hw = h.hardware || state.library.hardware || {};
    const eng = h.engine || {};
    const ms = state.library.models || [];
    const tts = state.library.tts || [];
    const modelOpts = [['', ts('按模型类型自动')]].concat(ms.map((x) => [x.id, (x.name || x.id) + (x.kind ? ' · ' + x.kind : '')]));
    const ttsOpts = tts.map((x) => [x.id, x.label || x.name || x.id]);
    if (!ttsOpts.length) ttsOpts.push(['zh-CN-XiaoyiNeural', 'zh-CN-XiaoyiNeural']);
    const feat = h.features || {};
    const devs = hw.devices || [];
    const usable = devs.filter((d) => d.usable), unusable = devs.filter((d) => !d.usable);
    const curPref = hw.preference || 'auto';
    const devOpts = [`<option value="auto"${curPref === 'auto' ? ' selected' : ''}>自动选择（优先 CUDA / ROCm → CPU）</option>`]
      .concat(usable.map((d) => `<option value="${esc(d.id)}"${curPref === d.id ? ' selected' : ''}>${esc(d.id)} · ${esc(d.name)}（${esc(d.kindLabel || d.kind)}）</option>`))
      .concat(unusable.map((d) => `<option value="${esc(d.id)}" disabled>${esc(d.id)} · ${esc(d.name)}（不能推理：${esc(String(d.reason || '不可用').slice(0, 90))}）</option>`))
      .join('');
    const optChips = (hw.optimizations || []).map((x) => `<span class="badge ok">${esc(x)}</span>`).join(' ') || '<span class="hint">无</span>';
    const fallbackLine = eng.fallback ? `<div class="hw-warn">引擎已回退到 CPU：${esc(eng.fallbackReason || '设备初始化失败')}</div>` : '';
    const ignoredLine = hw.preferenceIgnored ? `<div class="hw-warn">${esc(hw.preferenceIgnored)}</div>` : '';
    const kv = [
      ['版本', h.version || '0.13.0'], ['GPU', h.gpu ? (h.gpu_name || 'CUDA') : '不可用（CPU）'],
      ['推理设备', (eng.deviceName || hw.selectedName || '—') + (eng.deviceId ? `（${eng.deviceId}）` : '') + (eng.fallback ? ' · 已回退 CPU' : '')],
      ['引擎', h.engine && h.engine.loaded ? ((h.engine.model && h.engine.model.name) || '已加载') : '未加载'],
      ['FFmpeg', h.ffmpeg && h.ffmpeg.ok ? (h.ffmpeg.version || '可用') : '不可用'],
      ['插件', String((state.library.plugins || []).length) + ' 个'], ['功能特性', Object.keys(feat).filter((k) => feat[k]).join(' · ') || '—'],
    ];
    const envKv = [
      ['PyTorch', (hw.torch || '—') + (hw.torchCuda ? ' · CUDA ' + hw.torchCuda : '') + (hw.cudnn ? ' · cuDNN ' + hw.cudnn : '')],
      ['CPU', hw.cpu ? `${hw.cpu.name} · ${hw.cpu.threads} 线程${hw.cpu.capability ? ' · ' + hw.cpu.capability : ''}${hw.cpu.memGb ? ' · 内存 ' + hw.cpu.memGb + ' GB' : ''}` : '—'],
      ['可用设备', usable.map((d) => d.id).join('、') || '无'],
      ['不能推理的设备', unusable.length ? unusable.map((d) => d.id + '（' + (d.kindLabel || d.kind) + '）').join('、') : '无'],
    ];
    return `<h4>${ic('cpu')} ${esc(ts('引擎与合成'))}</h4><div class="hint">${esc(ts('新建人声轨时使用的默认音色模型与导唱声音；以及当前引擎 / 环境状态。'))}</div>
      ${setRow('默认音色模型', setSel('setModel', modelOpts, prefs.modelId || ''))}
      ${setRow('导唱声音', setSel('setTts', ttsOpts, prefs.ttsVoice || (ttsOpts[0] && ttsOpts[0][0])) )}
      ${localTtsHtml()}
      <div class="set-sec">${esc(ts('推理设备（换声引擎 / 硬件兼容性）'))}</div>
      <div class="hint">${esc(ts('切换换声推理设备后，引擎会卸载旧模型并立即在新设备上重新加载（约 1–3 秒）；GPU 初始化失败或显存不足时会自动回退 CPU 并说明原因。不能推理的设备已在下方列出具体原因。'))}</div>
      <div class="set-row"><label>${esc(ts('推理设备'))}</label><div class="set-ctl"><select id="setHwDev" style="max-width:100%">${devOpts}</select></div></div>
      <div class="hint">${esc(hw.summary || '正在探测硬件…')}${eng.fallback ? ' · 当前已回退 CPU' : ''}</div>
      ${fallbackLine}${ignoredLine}
      <div class="hw-list" id="hwDevList">${devs.length ? devs.map((d) => hwDevHtml(d)).join('') : '<div class="hint">尚未探测到硬件信息，点下方「重新探测硬件」。</div>'}</div>
      <div class="set-sec">${esc(ts('已应用的推理优化'))}</div>
      <div class="hw-opts">${optChips}</div>
      <div class="set-sec">${esc(ts('运行环境与版本'))}</div>
      <div class="set-kv">${kv.map(([k, v]) => `<b>${esc(k)}</b><span>${esc(v)}</span>`).join('')}</div>
      <div class="set-kv">${envKv.map(([k, v]) => `<b>${esc(k)}</b><span>${esc(v)}</span>`).join('')}</div>
      <div class="set-foot"><button class="btn primary sm" data-set-apply="engine">${ic('save')}${esc(ts('应用'))}</button><button class="btn sm" data-set-act="hw-refresh">${ic('refresh')}${esc(ts('重新探测硬件'))}</button><button class="btn sm" data-set-act="refresh-health">${ic('refresh')}${esc(ts('刷新'))}</button></div>`;
  }

  function settingsEditorHtml() {
    return `<h4>${ic('piano')} ${esc(ts('编辑器'))}</h4><div class="hint">${esc(ts('钢琴卷帘缩放、吸附与 MIDI 输入行为。'))}</div>
      ${setRow('横向缩放默认值', setRange('setPxBeat', 28, 240, 1, state.pxPerBeat, ' px/拍'))}
      ${setRow('纵向缩放默认值', setRange('setRowH', 10, 30, 1, state.rowH, ' px'))}
      ${setRow('默认吸附', setSel('setSnap2', [['1', '1 拍'], ['0.5', '1/2'], ['0.25', '1/4'], ['0.125', '1/8']], state.snap))}
      ${setRow('MIDI 发声', `<label class="chk"><input type="checkbox" id="setMidiSound"${state.ui.midiSound !== false ? ' checked' : ''}><span>${esc(ts('MIDI 发声'))}</span></label>`)}
      ${setRow('MIDI 量化', `<label class="chk"><input type="checkbox" id="setMidiQuant"${state.ui.midiQuant !== false ? ' checked' : ''}><span>${esc(ts('MIDI 量化'))}</span></label>`)}
      <div class="set-foot"><button class="btn primary sm" data-set-apply="editor">${esc(ts('应用'))}</button><button class="btn sm" data-set-act="reset-zoom">${esc(ts('重置缩放'))}</button></div>`;
  }

  function settingsShortcutsHtml() {
    const groups = SHORTCUT_GROUPS.map((g) => {
      const rows = SHORTCUT_DEFS.filter((d) => d.group === g).map((d) => {
        const keys = keysOf(d.id);
        const custom = !!keybinds()[d.id];
        const btns = keys.map((c, i) => `<button class="kbd kbd-record${custom ? ' custom' : ''}" data-kb-id="${d.id}" data-kb-index="${i}" title="${esc(ts('点击后按下新组合键；Esc 删除该绑定'))}">${esc(comboLabel(c))}</button>`).join('');
        return `<div class="kb-row" data-kb-row="${d.id}"><div class="kb-name"><b>${esc(ts(d.label))}</b><small>${esc(ts(d.desc))}</small></div><div class="kb-keys">${btns}<button class="kb-add" data-kb-add="${d.id}" title="${esc(ts('添加绑定'))}">＋</button></div><button class="btn sm ghost" data-kb-reset="${d.id}">${esc(ts('恢复默认'))}</button></div>`;
      }).join('');
      return `<div class="set-sec">${esc(ts(g))}</div><div class="kb-list">${rows}</div>`;
    }).join('');
    return `<h4>${ic('keyboard')} ${esc(ts('快捷键自定义'))}</h4><div class="hint">${esc(ts('点击按键帽后直接按下新组合键；Esc 删除该绑定。支持一个动作多个绑定，冲突会提示。设置只保存在本机，随时可恢复默认。'))}</div>
      <div class="kb-tools"><button class="btn sm" data-kb-export>${ic('download')}${esc(ts('导出配置'))}</button><button class="btn sm" data-kb-import>${ic('upload')}${esc(ts('导入配置'))}</button><button class="btn sm danger" data-kb-reset-all>${esc(ts('全部恢复默认'))}</button><span class="kb-tip">${esc(ts('共'))} ${SHORTCUT_DEFS.length} ${esc(ts('个可自定义动作'))}</span></div>${groups}`;
  }

  function settingsAuditHtml() {
    return `<h4>${ic('list')} ${esc(ts('日志审计'))}</h4><div class="hint">${esc(ts('本机自动记录界面操作与 API 调用（不含工程内容 / 密钥），落盘到 logs/audit.jsonl，重启后仍可查询。高频轮询默认折叠。'))}</div>
      <div class="audit-bar">
        <input type="text" id="auditQ" placeholder="${esc(ts('搜索动作 / 路径 / 详情…'))}" spellcheck="false">
        <select id="auditCat"><option value="">${esc(ts('全部类别'))}</option></select>
        <select id="auditStatus"><option value="">${esc(ts('全部状态'))}</option><option value="ok">ok</option><option value="warn">warn</option><option value="error">error</option></select>
        <label class="chk"><input type="checkbox" id="auditQuiet"><span>${esc(ts('含轮询'))}</span></label>
        <button class="btn sm primary" data-audit-refresh>${ic('refresh')}${esc(ts('刷新'))}</button>
        <button class="btn sm" data-audit-export>${ic('download')}${esc(ts('导出 JSONL'))}</button>
        <button class="btn sm danger" data-audit-clear>${ic('trash')}${esc(ts('清空'))}</button>
      </div>
      <div class="audit-stats" id="auditStats">${esc(ts('正在读取审计统计…'))}</div>
      <div class="audit-list" id="auditList">${esc(ts('正在读取日志…'))}</div>`;
  }

  function settingsDiagnosticsHtml() {
    return `<h4>${ic('check')} ${esc(ts('工作检查'))}</h4><div class="hint">${esc(ts('一键检查本地服务、合成引擎、推理设备、FFmpeg、模型插件、存储权限、自动保存与审计模块，并给出修复建议。检查结果仅用于诊断，不会修改工程。'))}</div>
      <div class="diag-bar"><button class="btn sm primary" data-diag-run>${ic('refresh')}${esc(ts('开始全面检查'))}</button><button class="btn sm" data-diag-export>${ic('download')}${esc(ts('导出检查报告'))}</button><span id="diagSummary" class="diag-summary">${esc(ts('尚未检查'))}</span></div>
      <div class="diag-list" id="diagList"><div class="hint">${esc(ts('点「开始全面检查」运行自检。'))}</div></div>`;
  }

  function settingsPluginsHtml() {
    const pls = state.library.plugins || [];
    const rows = pls.map((p) => `<div class="plugin-list-item"><span><b>${esc(p.name || p.id)}</b><small>${esc(p.id)}${p.params && p.params.length ? ' · ' + p.params.length + ' 参数' : ''}</small></span><span class="set-badge ok">${esc(p.category || p.kind || 'fx')}</span></div>`).join('') || `<div class="hint">${esc(ts('尚未加载插件。'))}</div>`;
    const errs = (state.library.pluginErrors || []).length;
    return `<h4>${ic('plug')} ${esc(ts('插件'))}</h4><div class="hint">${esc(ts('插件目录'))}：<b>${esc(state.library.pluginDir || 'plugins')}</b> · ${esc(ts('已加载插件'))} ${pls.length} 个${errs ? ' · 失败 ' + errs : ''}</div>${pmDiagLine()}
      <div class="set-foot" style="border-top:none;padding-top:0;margin-top:0"><button class="btn primary sm" data-set-act="rescan-plugins">${ic('refresh')}${esc(ts('重新扫描插件'))}</button><button class="btn sm" data-set-act="open-plugins">${esc(ts('插件与效果…'))}</button><button class="btn sm" data-set-act="open-plugin-manager">${esc(ts('插件管理器…'))}</button></div>
      <div class="set-sec">${esc(ts('已加载插件'))}</div>
      <div style="max-height:340px;overflow:auto">${rows}</div>`;
  }

  function settingsAgentHtml() {
    const cfg = state.agent.config || (state.library.health && state.library.health.agent) || {};
    const presets = [['', '— ' + ts('自定义') + ' —'], ['openai', 'OpenAI · gpt-4o-mini'], ['openai-41', 'OpenAI · gpt-4.1-mini'], ['deepseek', 'DeepSeek · deepseek-chat']];
    return `<h4>${ic('sparkle')} ${esc(ts('AI Agent 设置'))}</h4><div class="hint">${esc(ts('接入 OpenAI 或任何兼容 /chat/completions 接口的大模型，让 Agent 通过结构化动作编辑、谱写与润色工程。Key 只保存在本机 work/agent_config.json，不会上传到别处。'))}</div>
      ${setRow('启用 AI Agent', `<label class="chk"><input type="checkbox" id="asEnabled"${cfg.enabled !== false ? ' checked' : ''}><span>${esc(ts('启用 AI Agent'))}</span></label>`)}
      ${setRow('预设', `<select id="asPreset">${presets.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('')}</select>`)}
      ${setRow('接口地址 Base URL', `<input type="text" id="asBaseUrl" value="${esc(cfg.baseUrl || 'https://api.openai.com/v1')}" placeholder="https://api.openai.com/v1" spellcheck="false">`)}
      ${setRow('模型 Model', `<input type="text" id="asModel" value="${esc(cfg.model || 'gpt-4o-mini')}" placeholder="gpt-4o-mini" spellcheck="false">`)}
      ${setRow('API Key', `<input type="password" id="asKey" autocomplete="off" placeholder="${esc(cfg.hasKey ? (cfg.keyMask || '••••••••') + ' · ' + ts('已配置') : 'sk-...')}" spellcheck="false"><label class="chk"><input type="checkbox" id="asShowKey"><span>${esc(ts('显示'))}</span></label>`)}
      ${setRow('温度 Temperature', setRange('asTemp', 0, 2, 0.1, cfg.temperature != null ? cfg.temperature : 0.4, ''))}
      ${setRow('最大输出 Tokens', `<input type="number" id="asMaxTok" min="64" max="16384" step="64" value="${esc(cfg.maxTokens || 2048)}" style="max-width:140px">`)}
      ${setRow('附加系统提示', `<textarea id="asSys" placeholder="${esc(ts('例如：你是一位擅长华语流行的编曲师…'))}">${esc(cfg.systemExtra || '')}</textarea>`)}
      <div class="agent-status" id="asState">${cfg.hasKey ? esc(ts('已配置')) + ' · ' + esc(cfg.keyMask || '') : esc(ts('未配置'))}</div>
      <div class="set-foot"><button class="btn primary sm" id="asSaveAgent">${ic('save')}${esc(ts('保存 AI 配置'))}</button><button class="btn sm" id="asTestAgent">${esc(ts('测试连接'))}</button><button class="btn sm ghost" id="asClearKey">${esc(ts('清除 Key'))}</button><button class="btn sm ghost" data-set-act="open-agent">${esc(ts('打开 AI Agent 面板'))}</button></div>`;
  }

  function settingsStorageHtml() {
    const p = (state.library.health && state.library.health.paths) || {};
    const kv = [['root', p.root], ['work', p.work], ['audio', p.audio], ['render', p.render], ['projects', p.projects], ['plugins', p.plugins], ['logs', p.logs]]
      .map(([k, v]) => `<b>${esc(k)}</b><span>${esc(v || '（未知，刷新健康检查后显示）')}</span>`).join('');
    return `<h4>${ic('folder')} ${esc(ts('存储与路径'))}</h4><div class="hint">${esc(ts('所有工程、音频素材、渲染与插件目录都在本机项目根目录内，不会写入系统盘用户目录。'))}</div>
      <div class="set-kv">${kv}</div>
      <div class="set-foot"><button class="btn sm" data-set-act="export-prefs">${ic('download')}${esc(ts('导出偏好设置'))}</button><button class="btn sm danger" data-set-act="reset-prefs">${esc(ts('重置全部偏好（需刷新页面）'))}</button></div>`;
  }

  function settingsAboutHtml() {
    const h = state.library.health || {};
    const feat = h.features || {};
    const names = Object.keys(feat).filter((k) => feat[k]);
    const langs = (h.languages || (window.I18n ? I18n.locales() : [])).map((x) => x.label).join(' / ');
    return `<h4>${ic('info')} ${esc(ts('关于'))}</h4>
      <p style="margin-top:0"><b>PillowSinger Studio ${esc(h.version || '0.13.0')}</b> · ${esc(ts('多轨歌声合成工作站'))}</p>
      <p class="hint">v0.11 新增：音频剪辑更顺手（波形选区快捷剪辑 / 剪贴板 / Shift+点击定位播放头 / 区间弹窗选区预填；时间线音频片段拖动 · 边缘裁剪 · 按播放头拆分 · 恢复整段素材，渲染支持片段起点与裁剪）· 1–8 声道素材与多声道音频轨直接套插件效果器链并保留声道数。v0.10 新增：AI 合成人声 → 音频素材（人声轨检查器一键把「导唱 → 换声」的 AI 人声存为音频工具素材，可勾选合成时直接应用轨道效果链，让效果器直接作用于 AI 合成人声；之后可在音频工具里继续套用全部效果器 / 插件效果器链 / FFmpeg 滤镜 / 分析 / 71 种格式导出）· 音频素材插件效果器链（内置 8 个效果器 + 扩展插件，滑块调参后「应用效果链到当前素材」生成新素材）。v0.9 新增：FFmpeg 音频工坊（30 个可直接调用的 FFmpeg 滤镜：响度标准化 EBU R128 / 动态归一 / 语音归一 / 噪声门 / 压缩器 / 限幅器 / 软削波 / 激励器 / 去齿音 / 对白增强 / 18 段图示均衡 / 多抽头回声 / 合唱 / 镶边 / 相位器 / 颤动 / 脉冲声像 / 立体声展宽 / 超立体声 / Haas / 交叉馈送 / 水晶增强 / 声道重映射 / 变速不变调 / Rubber Band 变速变调 / 变调不变速 / 去静音 / 去削波 / 频谱降噪 / 非局部均值降噪；6 项深度分析：EBU R128 响度 / 峰值电平 / Astats 统计 / 静音检测 / 频谱图 / 波形图；全编码器转码导出（${(h.features && h.features.ffmpegFormats) || 71} 种格式 / 7 大类：MP3 / MP2 / AAC / OGG / Opus / WMA / FLAC / WavPack / TTA / ALAC / WAV · AIFF · CAF · W64 · AU · SoX · VOC 的 PCM 与 ADPCM / 裸流 PCM / AMR / GSM / G.722 / G.723.1 / G.726 / Speex / SBC / aptX / aptX HD / DFPWM / Nellymoser / AC-3 / E-AC-3 / DTS / TrueHD / MLP / SMPTE 302M / ADX / APM / Argo 等；弹窗按分组列出并逐项提示编码器 / 采样率 / 声道限制），可选质量 / 采样率 / 声道 / 响度标准化）· 硬件兼容性：自动探测 CUDA / ROCm / Intel XPU / Apple MPS / NPU / DirectML / CPU 并说明每个设备能否用于推理及原因 · 推理设备选择与回退 CPU · 推理优化（cuDNN benchmark / TF32 / CPU 线程数 / inference_mode / 显存不足提示）。v0.8 已有：Adobe 系列风格启动屏、插件权限声明（7 项）、启动自检与冲突检测、插件管理器、效果器 / 生成器 / 分析器三类插件、工作区、时间码格式、吸附开关、竖向 L/R 电平表。</p>
      <div class="set-kv">
        <b>${esc(ts('支持语言'))}</b><span>${esc(langs || '简体中文 / English / 日本語')}</span>
        <b>${esc(ts('功能特性'))}</b><span>${esc(names.join(' · ') || '—')}</span>
        <b>${esc(ts('运行环境'))}</b><span>${esc((h.gpu ? (h.gpu_name || 'CUDA') : 'CPU') + ' · ' + ((h.ffmpeg && h.ffmpeg.ok) ? 'FFmpeg ' + (h.ffmpeg.version || '') : 'FFmpeg 不可用'))}</span>
      </div>`;
  }

  function settingsPaneHtml(tab) {
    switch (tab) {
      case 'general': return settingsGeneralHtml();
      case 'appearance': return settingsAppearanceHtml();
      case 'audio': return settingsAudioHtml();
      case 'engine': return settingsEngineHtml();
      case 'editor': return settingsEditorHtml();
      case 'shortcuts': return settingsShortcutsHtml();
      case 'audit': return settingsAuditHtml();
      case 'diagnostics': return settingsDiagnosticsHtml();
      case 'plugins': return settingsPluginsHtml();
      case 'agent': return settingsAgentHtml();
      case 'storage': return settingsStorageHtml();
      case 'about': return settingsAboutHtml();
      default: return settingsGeneralHtml();
    }
  }

  async function fillDeviceSelects(root) {
    if (!root) return;
    const outSel = root.querySelector('#setOutDev'), inSel = root.querySelector('#setInDev');
    if (!outSel && !inSel) return;
    let devs = [];
    try { if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) devs = await navigator.mediaDevices.enumerateDevices(); } catch (e) { devs = []; }
    const fill = (sel, kind, cur) => {
      if (!sel) return;
      const list = (devs || []).filter((d) => d.kind === kind);
      sel.innerHTML = `<option value="">${esc(ts('系统默认'))}</option>` + list.map((d) => `<option value="${esc(d.deviceId)}"${d.deviceId === cur ? ' selected' : ''}>${esc(d.label || ((kind === 'audioinput' ? '输入设备' : '输出设备') + ' ' + String(d.deviceId || '').slice(0, 6)))}</option>`).join('');
    };
    fill(outSel, 'audiooutput', prefs.outputDevice);
    fill(inSel, 'audioinput', prefs.inputDevice);
  }

  function openSettingsCenter(tab) {
    let curTab = tab || 'general';
    if (!SETTINGS_TABS.some((x) => x.id === curTab)) curTab = 'general';
    const m = openModal(ts('设置中心'), `<div class="settings-wrap"><nav class="settings-nav" id="setNav"></nav><div class="settings-pane" id="setPane"></div></div>`);
    state.settingsModal = m;
    const modal = m.root.querySelector('.modal');
    if (modal) modal.classList.add('settings-modal');
    const nav = m.root.querySelector('#setNav'), pane = m.root.querySelector('#setPane');
    const renderNav = () => {
      if (!nav) return;
      nav.innerHTML = SETTINGS_TABS.map((t) => `<button type="button" data-stab="${t.id}" class="${t.id === curTab ? 'active' : ''}">${ic(t.icon)}<span>${esc(ts(t.label))}</span></button>`).join('');
    };
    const show = (id) => {
      curTab = id;
      renderNav();
      if (!pane) return;
      pane.innerHTML = settingsPaneHtml(id);
      pane.scrollTop = 0;
      bindSettingsPane(id, m);
    };
    if (nav) nav.onclick = (e) => { const b = e.target.closest('[data-stab]'); if (b) show(b.dataset.stab); };
    show(curTab);
    return m;
  }

  function rerenderSettingsPane(m, id) {
    if (!m || !m.root) return;
    const pane = m.root.querySelector('#setPane');
    if (!pane) return;
    pane.innerHTML = settingsPaneHtml(id);
    bindSettingsPane(id, m);
  }

  async function saveAgentConfigFromPane(pane) {
    const q = (s) => pane.querySelector(s);
    const payload = {
      enabled: !!(q('#asEnabled') && q('#asEnabled').checked),
      baseUrl: (q('#asBaseUrl') && q('#asBaseUrl').value || '').trim(),
      model: (q('#asModel') && q('#asModel').value || '').trim(),
      temperature: Number(q('#asTemp') && q('#asTemp').value),
      maxTokens: Number(q('#asMaxTok') && q('#asMaxTok').value) || 2048,
      systemExtra: (q('#asSys') && q('#asSys').value) || '',
    };
    const keyEl = q('#asKey');
    if (keyEl && keyEl.value.trim()) payload.apiKey = keyEl.value.trim();
    const res = await apiPost('/api/agent/config', payload);
    state.agent.config = res.config || null;
    if (state.library.health) state.library.health.agent = res.config || null;
    if (keyEl) { keyEl.value = ''; keyEl.placeholder = res.config && res.config.hasKey ? (res.config.keyMask || '••••••••') + ' · ' + ts('已配置') : 'sk-...'; }
    const st = q('#asState');
    if (st) st.textContent = res.config && res.config.hasKey ? ts('已配置') + ' · ' + (res.config.keyMask || '') : ts('未配置');
    toast('AI 配置已保存', 'ok');
    if (state.ui.side === 'agent') renderSide();
    return res.config;
  }

  async function testAgentConnectionFromPane(pane) {
    const q = (s) => pane.querySelector(s);
    const st = q('#asState');
    if (st) st.textContent = ts('测试连接') + '…';
    const body = { baseUrl: (q('#asBaseUrl') && q('#asBaseUrl').value || '').trim(), model: (q('#asModel') && q('#asModel').value || '').trim() };
    const keyEl = q('#asKey');
    if (keyEl && keyEl.value.trim()) body.apiKey = keyEl.value.trim();
    try {
      const res = await apiPost('/api/agent/test', body);
      if (st) st.textContent = ts('测试连接') + ' ✓ ' + (res.model || '') + ' · ' + (res.latencyMs || 0) + ' ms · ' + String(res.reply || '').slice(0, 40);
      toast('连接成功：' + (res.model || '') + '（' + (res.latencyMs || 0) + ' ms）', 'ok');
    } catch (e) {
      if (st) st.textContent = ts('测试连接') + ' ✗ ' + ((e && e.message) || e);
      toast('连接失败：' + ((e && e.message) || e), 'err');
    }
  }

  function bindShortcutsPane(pane, m) {
    pane.querySelectorAll('[data-kb-id]').forEach((b) => {
      b.onclick = () => {
        state.kbRecording = { id: b.dataset.kbId, index: Number(b.dataset.kbIndex) || 0 };
        document.body.classList.add('kb-recording');
        b.classList.add('recording');
        b.textContent = ts('按下组合键…');
        setStatus(ts('正在录制快捷键：') + comboLabel(keysOf(b.dataset.kbId)[Number(b.dataset.kbIndex) || 0] || '') + ' · Esc 删除绑定');
      };
    });
    pane.querySelectorAll('[data-kb-add]').forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.kbAdd;
        const list = keysOf(id).slice();
        if (list.length >= 3) { toast('每个动作最多 3 个绑定', 'err'); return; }
        list.push('');
        keybinds()[id] = list;
        saveKeybinds();
        rerenderSettingsPane(m, 'shortcuts');
        const target = pane.querySelector('[data-kb-id="' + id + '"][data-kb-index="' + (list.length - 1) + '"]');
        if (target) target.click();
      };
    });
    pane.querySelectorAll('[data-kb-reset]').forEach((b) => {
      b.onclick = () => { resetKeybinds(b.dataset.kbReset); rerenderSettingsPane(m, 'shortcuts'); toast(ts('已恢复默认') + '：' + b.dataset.kbReset, 'ok'); renderShortcutHelpRows(); };
    });
    const rst = pane.querySelector('[data-kb-reset-all]');
    if (rst) rst.onclick = async () => {
      const ok = await confirmModal(ts('全部恢复默认'), '<p>' + ts('将清除所有自定义快捷键，恢复内置默认绑定。此操作不影响工程文件。') + '</p>', ts('恢复默认'), true);
      if (ok) { resetKeybinds(); rerenderSettingsPane(m, 'shortcuts'); toast(ts('已恢复全部默认快捷键'), 'ok'); renderShortcutHelpRows(); }
    };
    const exp = pane.querySelector('[data-kb-export]');
    if (exp) exp.onclick = () => {
      downloadBlob('pillowsinger_keybinds.json', new Blob([JSON.stringify(state.keybinds || {}, null, 2)], { type: 'application/json' }));
      toast(ts('已导出快捷键配置'), 'ok');
    };
    const imp = pane.querySelector('[data-kb-import]');
    if (imp) imp.onclick = () => {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = '.json,application/json';
      inp.onchange = async () => {
        const f = inp.files && inp.files[0];
        if (!f) return;
        try {
          const raw = JSON.parse(await f.text());
          if (!raw || typeof raw !== 'object') throw new Error('bad json');
          const clean = {};
          for (const d of SHORTCUT_DEFS) {
            if (Array.isArray(raw[d.id])) {
              const list = raw[d.id].filter(comboValid).slice(0, 3);
              if (list.length) clean[d.id] = list;
            }
          }
          state.keybinds = clean; saveKeybinds();
          rerenderSettingsPane(m, 'shortcuts'); renderShortcutHelpRows();
          toast(ts('已导入快捷键配置') + '：' + Object.keys(clean).length + ' ' + ts('个动作'), 'ok');
        } catch (e) { toast(ts('导入失败：') + ((e && e.message) || e), 'err'); }
      };
      inp.click();
    };
  }

  function fmtAuditTime(tsSec) {
    try { const d = new Date(tsSec * 1000); return d.toLocaleTimeString('zh-CN', { hour12: false }) + '.' + String(d.getMilliseconds()).padStart(3, '0'); } catch (e) { return '—'; }
  }
  async function refreshAuditPane(pane) {
    const q = (pane.querySelector('#auditQ') || {}).value || '';
    const cat = (pane.querySelector('#auditCat') || {}).value || '';
    const status = (pane.querySelector('#auditStatus') || {}).value || '';
    const quiet = !!(pane.querySelector('#auditQuiet') || {}).checked;
    const qs = new URLSearchParams({ limit: '200', category: cat, status: status, q: q, includeQuiet: String(quiet) });
    try {
      const [data, st] = await Promise.all([apiGet('/api/audit?' + qs.toString()), apiGet('/api/audit/stats')]);
      const sel = pane.querySelector('#auditCat');
      if (sel && data.categories) {
        const cur = sel.value;
        sel.innerHTML = '<option value="">' + esc(ts('全部类别')) + '</option>' + Object.keys(data.categories).map((k) => '<option value="' + esc(k) + '">' + esc(ts(data.categories[k])) + '</option>').join('');
        sel.value = cur;
      }
      const statsEl = pane.querySelector('#auditStats');
      if (statsEl) statsEl.innerHTML = [
        ['总记录', st.total], ['可见记录', st.visible], ['异常', st.errors],
        ['类别数', Object.keys(st.byCategory || {}).length], ['文件', st.file || '—'],
      ].map(([k, v]) => '<span class="audit-stat"><b>' + esc(String(v)) + '</b><small>' + esc(ts(k)) + '</small></span>').join('');
      const listEl = pane.querySelector('#auditList');
      if (listEl) {
        const items = data.items || [];
        listEl.innerHTML = items.length ? items.map((r) => `<div class="audit-row ${esc(r.status)}"><span class="audit-time">${esc(fmtAuditTime(r.ts))}</span><span class="audit-cat">${esc(r.category)}</span><span class="audit-act">${esc(r.action)}</span><span class="audit-detail" title="${esc(r.detail || '')}">${esc(r.detail || '—')}</span><span class="audit-ms">${r.ms ? Number(r.ms).toFixed(1) + 'ms' : '—'}</span></div>`).join('')
          : '<div class="hint">' + esc(ts('没有符合条件的日志。')) + '</div>';
      }
    } catch (e) {
      const el = pane.querySelector('#auditList');
      if (el) el.innerHTML = '<div class="hint">' + esc(ts('读取审计日志失败：')) + esc(String((e && e.message) || e)) + '</div>';
    }
  }
  function bindAuditPane(pane, m) {
    const refresh = () => refreshAuditPane(pane);
    const btn = pane.querySelector('[data-audit-refresh]'); if (btn) btn.onclick = refresh;
    const q = pane.querySelector('#auditQ');
    if (q) { let t = 0; q.oninput = () => { clearTimeout(t); t = setTimeout(refresh, 260); }; }
    ['#auditCat', '#auditStatus', '#auditQuiet'].forEach((s) => { const el = pane.querySelector(s); if (el) el.onchange = refresh; });
    const exp = pane.querySelector('[data-audit-export]');
    if (exp) exp.onclick = async () => {
      try {
        const res = await apiGet('/api/audit/export?limit=3000');
        downloadBlob('pillowsinger_audit.jsonl', new Blob([res.text || ''], { type: 'application/x-ndjson' }));
        toast(ts('已导出') + ' ' + (res.lines || 0) + ' ' + ts('条审计日志'), 'ok');
      } catch (e) { toast(ts('导出失败：') + ((e && e.message) || e), 'err'); }
    };
    const clr = pane.querySelector('[data-audit-clear]');
    if (clr) clr.onclick = async () => {
      const ok = await confirmModal(ts('清空审计日志'), '<p>' + ts('将清空本机全部审计记录与落盘文件。此操作不可撤销，不影响工程文件。') + '</p>', ts('清空'), true);
      if (ok) {
        try { await fetch('/api/audit', { method: 'DELETE', cache: 'no-store' }); } catch (e) { /* noop */ }
        toast(ts('审计日志已清空'), 'ok'); refresh();
      }
    };
    refresh();
  }
  function diagStatusText(s) { return s === 'ok' ? ts('通过') : (s === 'warn' ? ts('提示') : ts('异常')); }
  function renderDiagReport(pane, res) {
    const list = pane.querySelector('#diagList'), sum = pane.querySelector('#diagSummary');
    if (!list) return;
    const groups = {};
    (res.items || []).forEach((it) => { (groups[it.group] = groups[it.group] || []).push(it); });
    const gnames = res.groups || {};
    list.innerHTML = Object.keys(groups).map((g) => `<div class="set-sec">${esc(ts(gnames[g] || g))}</div><div class="diag-group">` + groups[g].map((it) => `<div class="diag-row ${esc(it.status)}"><span class="diag-badge ${esc(it.status)}">${esc(diagStatusText(it.status))}</span><div class="diag-main"><b>${esc(ts(it.name))}</b><span>${esc(it.detail)}</span>${it.hint ? '<small>' + esc(ts('建议：')) + esc(it.hint) + '</small>' : ''}</div></div>`).join('') + '</div>').join('');
    if (sum) {
      const c = res.counts || {};
      sum.className = 'diag-summary ' + (res.overall || 'ok');
      sum.textContent = ts('检查完成') + '：' + (c.ok || 0) + ' ' + ts('通过') + ' / ' + (c.warn || 0) + ' ' + ts('提示') + ' / ' + (c.error || 0) + ' ' + ts('异常');
    }
    state.diagReport = res;
  }
  function bindDiagnosticsPane(pane, m) {
    const run = async () => {
      const btn = pane.querySelector('[data-diag-run]');
      if (btn) { btn.disabled = true; btn.textContent = ts('检查中…'); }
      const sum = pane.querySelector('#diagSummary'); if (sum) sum.textContent = ts('正在检查本机环境…');
      try { renderDiagReport(pane, await apiGet('/api/diagnostics')); }
      catch (e) { if (sum) sum.textContent = ts('检查失败：') + ((e && e.message) || e); }
      if (btn) { btn.disabled = false; btn.innerHTML = ic('refresh') + esc(ts('重新检查')); }
    };
    const btn = pane.querySelector('[data-diag-run]'); if (btn) btn.onclick = run;
    const exp = pane.querySelector('[data-diag-export]');
    if (exp) exp.onclick = () => {
      const r = state.diagReport;
      if (!r) { toast(ts('请先运行工作检查'), 'err'); return; }
      const text = ['PillowSinger Studio 工作检查报告', '版本：' + r.version, '时间：' + new Date(r.checkedAt * 1000).toLocaleString('zh-CN'), '']
        .concat((r.items || []).map((it) => '[' + diagStatusText(it.status) + '] ' + it.name + '：' + it.detail + (it.hint ? '\n  建议：' + it.hint : '')))
        .join('\n');
      downloadBlob('pillowsinger_diagnostics.txt', new Blob([text], { type: 'text/plain;charset=utf-8' }));
      toast(ts('已导出检查报告'), 'ok');
    };
    run();
  }

  function bindSettingsPane(id, m) {
    const pane = m && m.root ? m.root.querySelector('#setPane') : null;
    if (!pane) return;
    pane.querySelectorAll('input[type="range"][id]').forEach((r) => {
      r.addEventListener('input', () => { const v = pane.querySelector('#' + r.id + '_v'); if (v) v.textContent = String(r.value) + (r.dataset.unit || ''); });
    });
    pane.querySelectorAll('[data-set-apply]').forEach((b) => { b.onclick = () => applySettingsPane(id, m); });
    pane.querySelectorAll('[data-set-accent]').forEach((b) => {
      b.onclick = () => {
        prefs.accent = b.dataset.setAccent; applyTheme(); savePrefs();
        pane.querySelectorAll('[data-set-accent]').forEach((x) => x.classList.toggle('active', x === b));
        setStatus('强调色：' + prefs.accent);
      };
    });
    pane.querySelectorAll('[data-set-act]').forEach((b) => {
      b.onclick = async () => {
        const act = b.dataset.setAct;
        if (act === 'open-agent') { m.close(); setSide('agent'); }
        else if (act === 'cycle-lang') { cycleLocale(); openSettingsCenter('general'); }
        else if (act === 'reset-layout') { resetLayoutSizes(); rerenderSettingsPane(m, 'appearance'); }
        else if (act === 'test-tone') { playTestTone(); }
        else if (act === 'metro-test') {
          AudioEngine.unlock();
          const spb = beatSeconds();
          const t0 = AudioEngine.ctxTime() + 0.05;
          for (let i = 0; i < metroBeats(); i++) {
            AudioEngine.metroClick(t0 + i * spb, i === 0, prefs.metroSound, (clamp(Number(prefs.metroVol), 0, 100) / 100) * 0.55);
            setTimeout(metroPulse, (t0 + i * spb - AudioEngine.ctxTime()) * 1000);
          }
          toast(`试听节拍器：${metroBeats()} 拍 / ${state.bpm} BPM`, 'ok');
          setStatus(`节拍器试听：${metroBeats()} 拍（第一拍重音）`);
        }
        else if (act === 'refresh-dev') { await fillDeviceSelects(pane); toast('已重新枚举音频设备'); }
        else if (act === 'refresh-health') { await refreshHealth(true); await refreshTtsConfig(m); }
        else if (act === 'tts-probe') { await refreshTtsConfig(m); toast(ts('本地 TTS 状态已刷新'), 'ok'); }
        else if (act === 'tts-start') {
          b.disabled = true;
          try {
            const r = await apiPost('/api/tts/start', {});
            toast(r.status && r.status.online ? ts('本地 TTS 服务已启动') : ts('本地 TTS 服务未就绪'), r.status && r.status.online ? 'ok' : 'err');
          } catch (e) { toast(ts('启动失败：') + ((e && e.message) || e), 'err'); }
          await refreshTtsConfig(m);
        }
        else if (act === 'tts-test') {
          b.disabled = true;
          try {
            const r = await apiPost('/api/tts/test', { voice: firstTts() });
            if (!r.ok) throw new Error(r.error || 'test failed');
            const au = new Audio(r.url + '?t=' + Date.now());
            await au.play();
            toast(ts('试听已播放') + (r.fallback ? '（已回退 EdgeTTS：' + String(r.reason || '').slice(0, 50) + '）' : '（' + r.engine + '）'), r.fallback ? 'warn' : 'ok');
          } catch (e) { toast(ts('试听失败：') + ((e && e.message) || e), 'err'); }
          b.disabled = false;
        }
        else if (act === 'tts-help') {
          openModal(ts('本地 TTS 安装说明'), `<div class="hint" style="line-height:1.9">在项目根目录执行 <code>python tools/setup_indextts.py</code>，脚本会用 uv 建独立环境并下载 IndexTTS-2.5 权重（约 5.5 GB）。<br>需要 NVIDIA 显卡、约 6 GB 显存、Python 3.10/3.11 与 uv。安装完成后回到这里点「检测状态」即可。<br>也可以在设置里指定自己的参考音频 wav，实现音色克隆。</div>`);
        }
        else if (act === 'hw-refresh') {
          b.disabled = true;
          try {
            const hwx = await apiPost('/api/hardware/refresh', {});
            state.library.hardware = hwx;
            if (state.library.health) state.library.health.hardware = hwx;
            toast('硬件已重新探测：' + (hwx.summary || ''), 'ok');
          } catch (e) { toast('硬件探测失败：' + ((e && e.message) || e), 'err'); }
          rerenderSettingsPane(m, 'engine');
        }
        else if (act === 'reset-zoom') { state.pxPerBeat = 96; state.rowH = 16; afterZoom(); if (editor) { editor.clampScroll(); editor.redraw(); } syncZoomUI(); rerenderSettingsPane(m, 'editor'); toast('已重置缩放', 'ok'); }
        else if (act === 'rescan-plugins') { try { await apiPost('/api/plugins/reload', {}); } catch (e) { /* noop */ } await refreshPlugins(); rerenderSettingsPane(m, 'plugins'); toast('插件已重新扫描', 'ok'); }
        else if (act === 'open-plugins') { m.close(); setSide('plugins'); }
        else if (act === 'open-plugin-manager') { m.close(); openPluginManager(); }
        else if (act === 'export-prefs') {
          const blob = new Blob([JSON.stringify(prefs, null, 2)], { type: 'application/json' });
          downloadBlob('pillowsinger_prefs.json', blob); toast('已导出偏好设置 JSON', 'ok');
        } else if (act === 'reset-prefs') {
          const ok = await confirmModal('重置全部偏好', '<p>将清空本机界面偏好（语言、布局尺寸、音频设备、CC 映射等），并刷新界面。工程文件不受影响。</p>', '重置', true);
          if (ok) { try { localStorage.removeItem(UI_KEY); } catch (e) { /* noop */ } location.reload(); }
        }
      };
    });
    if (id === 'shortcuts') bindShortcutsPane(pane, m);
    if (id === 'audit') bindAuditPane(pane, m);
    if (id === 'diagnostics') bindDiagnosticsPane(pane, m);
    if (id === 'audio') fillDeviceSelects(pane);
    if (id === 'agent') {
      const q = (s) => pane.querySelector(s);
      const presetMap = { openai: ['https://api.openai.com/v1', 'gpt-4o-mini'], 'openai-41': ['https://api.openai.com/v1', 'gpt-4.1-mini'], deepseek: ['https://api.deepseek.com/v1', 'deepseek-chat'] };
      const preset = q('#asPreset');
      if (preset) preset.onchange = () => {
        const cfgp = presetMap[preset.value];
        if (cfgp) { if (q('#asBaseUrl')) q('#asBaseUrl').value = cfgp[0]; if (q('#asModel')) q('#asModel').value = cfgp[1]; }
      };
      const showKey = q('#asShowKey'), keyEl = q('#asKey');
      if (showKey && keyEl) showKey.onchange = () => { keyEl.type = showKey.checked ? 'text' : 'password'; };
      const saveBtn = q('#asSaveAgent');
      if (saveBtn) saveBtn.onclick = async () => { try { await saveAgentConfigFromPane(pane); } catch (e) { toast('保存失败：' + ((e && e.message) || e), 'err'); } };
      const testBtn = q('#asTestAgent');
      if (testBtn) testBtn.onclick = () => testAgentConnectionFromPane(pane);
      const clearBtn = q('#asClearKey');
      if (clearBtn) clearBtn.onclick = async () => {
        try {
          const res = await apiPost('/api/agent/config', { clearKey: true });
          state.agent.config = res.config || null;
          if (state.library.health) state.library.health.agent = res.config || null;
          if (keyEl) { keyEl.value = ''; keyEl.placeholder = 'sk-...'; }
          const st = q('#asState'); if (st) st.textContent = ts('未配置');
          toast('已清除本机保存的 API Key', 'ok');
          if (state.ui.side === 'agent') renderSide();
        } catch (e) { toast('清除失败：' + ((e && e.message) || e), 'err'); }
      };
      apiGet('/api/agent/config').then((res) => {
        const cfg = (res && res.config) || {};
        state.agent.config = cfg;
        if (q('#asEnabled')) q('#asEnabled').checked = cfg.enabled !== false;
        if (q('#asBaseUrl')) q('#asBaseUrl').value = cfg.baseUrl || '';
        if (q('#asModel')) q('#asModel').value = cfg.model || '';
        if (q('#asTemp')) { q('#asTemp').value = String(cfg.temperature != null ? cfg.temperature : 0.4); const v = q('#asTemp_v'); if (v) v.textContent = String(q('#asTemp').value); }
        if (q('#asMaxTok')) q('#asMaxTok').value = String(cfg.maxTokens || 2048);
        if (q('#asSys')) q('#asSys').value = cfg.systemExtra || '';
        if (keyEl) keyEl.placeholder = cfg.hasKey ? ((cfg.keyMask || '••••••••') + ' · ' + ts('已配置')) : 'sk-...';
        const st = q('#asState'); if (st) st.textContent = cfg.hasKey ? ts('已配置') + ' · ' + (cfg.keyMask || '') : ts('未配置');
      }).catch(() => { /* 后端不可达时保持默认 */ });
    }
  }

  function applySettingsPane(id, m) {
    const pane = m && m.root ? m.root.querySelector('#setPane') : null;
    if (!pane) return;
    const q = (s) => pane.querySelector(s);
    if (id === 'general') {
      const lang = q('#setLang') ? q('#setLang').value : prefs.lang;
      prefs.lang = (window.I18n && I18n.has(lang)) ? lang : 'zh-CN';
      if (q('#setSnap')) prefs.snap = Number(q('#setSnap').value) || 0.25;
      if (q('#setConfirm')) prefs.confirmDelete = !!q('#setConfirm').checked;
      savePrefs(); applyLocaleUI(prefs.lang);
      toast('设置已保存', 'ok');
      openSettingsCenter('general');
      return;
    }
    if (id === 'appearance') {
      if (q('#setDensity')) prefs.density = q('#setDensity').value === 'compact' ? 'compact' : 'standard';
      if (q('#setSideW')) state.ui.sideW = clamp(Math.round(Number(q('#setSideW').value) || 300), 220, 620);
      if (q('#setInspW')) state.ui.inspW = clamp(Math.round(Number(q('#setInspW').value) || 296), 240, 640);
      if (q('#setArrH')) state.ui.arrH = clamp(Math.round(Number(q('#setArrH').value) || 162), 60, 900);
      if (q('#setLaneH')) state.ui.laneH = clamp(Math.round(Number(q('#setLaneH').value) || 44), 30, 96);
      applyTheme(); applyLayoutSizes(); savePrefs();
      if (editor) { editor.clampScroll(); editor.redraw(); }
      if (timeline) timeline.redraw();
      toast('外观设置已应用', 'ok'); setStatus('外观设置已应用');
      return;
    }
    if (id === 'audio') {
      prefs.outputDevice = q('#setOutDev') ? q('#setOutDev').value : prefs.outputDevice;
      prefs.inputDevice = q('#setInDev') ? q('#setInDev').value : prefs.inputDevice;
      if (q('#setRecGain')) prefs.recGain = clamp(Math.round(Number(q('#setRecGain').value) || 0), 0, 100);
      if (q('#setMasterVol')) state.master.volume = clamp(Number(q('#setMasterVol').value) || 0, -24, 12);
      if (q('#setMetro')) prefs.metro = q('#setMetro').checked;
      if (q('#setMetroBeats')) prefs.metroBeats = clamp(Math.round(Number(q('#setMetroBeats').value) || 4), 2, 12);
      if (q('#setMetroSound')) prefs.metroSound = ['click', 'beep', 'wood'].includes(q('#setMetroSound').value) ? q('#setMetroSound').value : 'click';
      if (q('#setMetroVol')) prefs.metroVol = clamp(Math.round(Number(q('#setMetroVol').value) || 0), 0, 100);
      if (q('#setRecCountIn')) prefs.recCountIn = q('#setRecCountIn').checked;
      if (q('#setRecCountBars')) prefs.recCountBars = [1, 2, 4].includes(Number(q('#setRecCountBars').value)) ? Number(q('#setRecCountBars').value) : 1;
      if (q('#setRecCountClick')) prefs.recCountClick = q('#setRecCountClick').checked;
      if (q('#setRecMode')) prefs.recMode = q('#setRecMode').value === 'bars' ? 'bars' : 'free';
      if (q('#setRecBars')) prefs.recBars = [1, 2, 4, 8].includes(Number(q('#setRecBars').value)) ? Number(q('#setRecBars').value) : 2;
      savePrefs();
      if (state.transport.playing && !state.transport.paused && prefs.metro) metroStart({ from: state.playhead });
      else metroStop();
      try { AudioEngine.setSinkId(prefs.outputDevice || ''); } catch (e) { /* noop */ }
      const mv = $('#rngMasterVol'); if (mv) mv.value = String(state.master.volume);
      const lv = $('#lblMasterVol'); if (lv) lv.textContent = Number(state.master.volume).toFixed(1) + ' dB';
      if (q('#setRecGain') && $('#audMicGain')) $('#audMicGain').value = String(prefs.recGain);
      syncAudioUI(); markDirty();
      toast('音频设置已应用', 'ok'); setStatus('音频设置已应用');
      return;
    }
    if (id === 'engine') {
      prefs.modelId = q('#setModel') ? q('#setModel').value : '';
      prefs.ttsVoice = q('#setTts') ? q('#setTts').value : '';
      savePrefs();
      const ttsPatch = {
        engine: q('#setTtsEngine') ? q('#setTtsEngine').value : (state.library.ttsCfg && state.library.ttsCfg.engine),
        refAudio: q('#setTtsRef') ? q('#setTtsRef').value.trim() : (state.library.ttsCfg && state.library.ttsCfg.refAudio) || '',
        lang: q('#setTtsLang') ? q('#setTtsLang').value : 'ZH',
        fallback: q('#setTtsFallback') ? q('#setTtsFallback').checked : true,
        bf16: q('#setTtsBf16') ? q('#setTtsBf16').checked : true,
      };
      apiPost('/api/tts', ttsPatch).then((r) => {
        if (state.library.ttsCfg) Object.assign(state.library.ttsCfg, r.config || {}, { voices: r.voices || state.library.ttsCfg.voices });
        toast('TTS 配置已保存', 'ok');
      }).catch((e) => toast('TTS 配置保存失败：' + ((e && e.message) || e), 'err'));
      const hwSel = q('#setHwDev') ? q('#setHwDev').value : 'auto';
      const curHw = (state.library.health && state.library.health.hardware) || state.library.hardware || {};
      if (String(hwSel) !== String(curHw.preference || 'auto')) {
        (async () => {
          setStatus('正在切换推理设备：' + hwSel + '…');
          try {
            const res = await apiPost('/api/engine/device', { device: hwSel, warm: true });
            state.library.hardware = res.hardware || state.library.hardware;
            await refreshHealth(true);
            rerenderSettingsPane(m, 'engine');
            toast('推理设备已切换：' + ((res.engine && res.engine.deviceName) || hwSel) + (res.engine && res.engine.loaded ? '（模型已在新设备上就绪）' : ''), 'ok');
            setStatus('推理设备已切换：' + ((res.engine && res.engine.deviceName) || hwSel));
          } catch (e) {
            toast('切换推理设备失败：' + ((e && e.message) || e), 'err');
            setStatus('切换推理设备失败');
            rerenderSettingsPane(m, 'engine');
          }
        })();
      } else {
        toast('引擎默认值已保存', 'ok'); setStatus('引擎默认值已保存');
      }
      return;
    }
    if (id === 'editor') {
      if (q('#setPxBeat')) state.pxPerBeat = clamp(Math.round(Number(q('#setPxBeat').value) || 96), 28, 240);
      if (q('#setRowH')) state.rowH = clamp(Math.round(Number(q('#setRowH').value) || 16), 10, 30);
      if (q('#setSnap2')) { state.snap = Number(q('#setSnap2').value) || 0.25; prefs.snap = state.snap; }
      if (q('#setMidiSound')) state.ui.midiSound = !!q('#setMidiSound').checked;
      if (q('#setMidiQuant')) state.ui.midiQuant = !!q('#setMidiQuant').checked;
      const ss = $('#selSnap'); if (ss) ss.value = String(state.snap);
      savePrefs(); afterZoom();
      if (editor) { editor.clampScroll(); editor.redraw(); }
      syncZoomUI();
      toast('编辑器设置已应用', 'ok'); setStatus('编辑器设置已应用');
    }
  }

  // ------------------------------------------------------------------ v0.7：AI Agent 面板与动作
  const AGENT_QUICK = [
    { label: '写一段轻快的 8 小节旋律（C 大调，新建人声轨）', prompt: '请用 C 大调帮我写一段轻快的 8 小节旋律：新建一条人声轨，添加 8–16 个音符（MIDI 音高 60–84），歌词用「啦」或合适的字，并说明你的编排思路。' },
    { label: '把工程速度改为 100 BPM，并自动润色当前轨', prompt: '请把工程速度改为 100 BPM，并对当前人声轨执行 humanize 自动润色（轻微时值与力度随机化）。' },
    { label: '为当前旋律生成三度和声并新建轨道', prompt: '请为当前人声轨生成三度和声：新建一条名为「和声」的人声轨，音符与主旋律对齐并降低三度（必要时改为上方四度）。' },
    { label: '生成 120 BPM 节奏点击并添加为音频轨', prompt: '请用生成器生成 120 BPM、2 小节、4 拍的节奏点击（addTrack=true），并命名「Agent 节奏」。' },
    { label: '分析工程并给出编曲建议', prompt: '请分析当前工程的调性、音域与节奏，给出 3 条具体的编曲改进建议；如需修改可用动作直接应用。' },
  ];

  function agentNoteName(p) {
    const n = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
    p = Math.round(Number(p) || 60);
    return n[((p % 12) + 12) % 12] + (Math.floor(p / 12) - 1);
  }

  function AGENT_SYSTEM_PROMPT() {
    return [
      'You control PillowSinger Studio (a multi-track singing synthesis & audio workstation) ONLY by returning one JSON object:',
      '{"reply": "<concise reply in the user\'s language>", "actions": [ { "action": "...", ... }, ... ]}',
      'No markdown, no code fences, no extra text. Units: start / dur in beats, pitch is MIDI note number (C4 = 60, range 36..96). Empty actions array if nothing to change.',
      'Available actions:',
      '- {"action":"set_bpm","bpm":40..220}',
      '- {"action":"set_transpose","semitones":-24..24}',
      '- {"action":"set_title","title":"..."}',
      '- {"action":"set_master_volume","db":-24..12}',
      '- {"action":"add_track","kind":"vocal|audio","name":"...","style":"pop|soft|air|falsetto|belcanto|folk|opera|child|husky|cry|power|spoken|mountain|dreamy","notes":[{"pitch":60,"start":0,"dur":1,"lyric":"啦","vel":100}]}',
      '- {"action":"remove_track","track":"<track name>"}',
      '- {"action":"rename_track","track":"<old name>","name":"<new name>"}',
      '- {"action":"set_style","track":"<name optional>","style":"<style id>"}',
      '- {"action":"add_notes","track":"<name optional, creates vocal track if missing>","notes":[{"pitch":60,"start":0,"dur":1,"lyric":"字","vel":100,"sustain":"hold|cresc|dim|swell","grace":"single|double|mordent","graceDir":"up|down","run":"up|down","slide":"up|down|fall|rise","yi":"yi|a|o|e|u"}]}',
      '- {"action":"replace_notes","track":"<name>","notes":[...]}  (clears the track then adds notes)',
      '- {"action":"delete_notes","track":"<name>","ids":[..]} or {"action":"delete_notes","track":"<name>","after":beat} or {"before":beat} or {"pitch_gte":n,"pitch_lte":n}',
      '- {"action":"transpose","track":"<name optional>","semitones":-24..24}',
      '- {"action":"quantize","track":"<name optional>","grid":0.125|0.25|0.5|1}',
      '- {"action":"set_lyrics","track":"<name optional>","text":"逐字歌词"}',
      '- {"action":"humanize","track":"<name optional>","timing":0.02,"velocity":8}',
      '- {"action":"generate_audio","type":"silence|tone|chirp|noise|dtmf|rhythm|pluck","params":{...},"addTrack":true,"name":"..."} (tone: freq,duration,wave,amp,channels; rhythm: bpm,bars,beatsPerBar,amp,channels; pluck: freq,duration,amp; noise: kind,duration,amp; chirp: f0,f1,duration,wave)',
      '- {"action":"audio_op","op":"compressor|limiter|reverb|chorus_fx|stereo_width|vibrato_fx|gain|fade|normalize|highpass|lowpass|bandpass|notch|bass_treble|echo|tremolo|distortion|pitch|change_tempo|denoise|...","params":{...}} (applies to the current audio clip)',
      'Prefer creating musically sensible content: keep melody within C4–C6, chord tones on strong beats, durations ≥ 0.25 beats. Reply briefly describing what you changed.',
    ].join('\n');
  }

  function buildAgentContext() {
    const h = state.library.health || {};
    const tracks = state.tracks.map((t) => {
      if (t.kind === 'vocal') return {
        id: t.id, name: t.name, kind: 'vocal', style: t.style, transpose: t.transpose, octave: t.octave,
        notesCount: t.notes.length,
        notes: t.notes.slice(0, 160).map((n) => ({ pitch: n.pitch, name: agentNoteName(n.pitch), start: n.start, dur: n.dur, lyric: n.lyric || '' })),
      };
      return { id: t.id, name: t.name, kind: 'audio', audio: t.audio ? { name: t.audio.name, duration: t.audio.duration, channels: t.audio.channels } : null };
    });
    const cur = state.audio.current;
    const ctx = {
      title: state.title, bpm: state.bpm, transpose: state.transpose, activeTrack: (activeTrack() || {}).name || null,
      tracks, currentAudio: cur ? { id: cur.id, name: cur.name, duration: cur.duration, channels: cur.channels, ops: cur.ops || [] } : null,
      styles: STYLES.map((s) => s.id + '(' + s.label + ')'),
      generators: (h.generators || []).map((g) => g.id + (g.params ? '(' + g.params.map((p) => p.key).join(',') + ')' : '')),
      audioOps: AUDIO_OPS.map((o) => o.op),
      maxTracks: MAX_TRACKS, maxNotesPerTrack: MAX_NOTES,
    };
    return JSON.stringify(ctx).slice(0, 20000);
  }

  async function sendAgentMessage(text) {
    text = String(text || '').trim();
    if (!text || state.agent.busy) return;
    state.agent.messages.push({ role: 'user', content: text });
    state.agent.busy = true;
    renderSide();
    try {
      const history = state.agent.messages.filter((mm) => mm.role === 'user' || mm.role === 'assistant').slice(-16).map((mm) => ({ role: mm.role, content: mm.content }));
      const langCode = (window.I18n ? I18n.locale() : 'zh-CN').slice(0, 2);
      const res = await apiPost('/api/agent/chat', { messages: history, system: AGENT_SYSTEM_PROMPT(), context: buildAgentContext(), lang: langCode });
      let applied = [], errors = [];
      if (res.actions && res.actions.length) {
        const r = await applyAgentActions(res.actions);
        applied = r.applied; errors = r.errors;
      }
      state.agent.lastUsage = res.usage || null;
      state.agent.messages.push({
        role: 'assistant', content: res.reply || '（无回复）', actions: applied, errors,
        meta: [res.model || '', res.latencyMs ? res.latencyMs + ' ms' : '', res.usage && res.usage.total_tokens ? res.usage.total_tokens + ' tok' : ''].filter(Boolean).join(' · '),
      });
      state.agent.busy = false;
      renderSide();
      setStatus('Agent 已回复' + (applied.length ? `，已应用 ${applied.length} 项修改（Ctrl+Z 可撤销）` : ''));
    } catch (e) {
      state.agent.busy = false;
      state.agent.messages.push({ role: 'assistant', content: String((e && e.message) || e), error: true });
      renderSide();
      toast('Agent 调用失败：' + ((e && e.message) || e), 'err');
    }
  }

  async function applyAgentActions(actions) {
    const list = Array.isArray(actions) ? actions : [];
    if (!list.length) return { applied: [], errors: [] };
    const before = app.snapshot();
    const applied = [], errors = [];
    let modified = false;
    const findTrack = (name, kind) => {
      if (!name) { const t = activeTrack(); return (!kind || (t && t.kind === kind)) ? t : null; }
      const n = String(name).trim().toLowerCase();
      const hit = state.tracks.find((t) => t.id === name) || state.tracks.find((t) => String(t.name).toLowerCase() === n)
        || state.tracks.find((t) => String(t.name).toLowerCase().includes(n));
      return hit && (!kind || hit.kind === kind) ? hit : null;
    };
    const needVocal = (name, create) => {
      let t = findTrack(name, 'vocal');
      if (!t && create) {
        const nm = name ? String(name).slice(0, 40) : `人声 ${state.tracks.filter((x) => x.kind === 'vocal').length + 1}`;
        t = addVocalTrack({ name: nm });
        modified = true;
      }
      if (t) state.activeTrackId = t.id;
      return t;
    };
    const noteDef = (n) => ({
      start: Math.max(0, Number(n.start != null ? n.start : n.beat) || 0), dur: Number(n.dur != null ? n.dur : n.duration) || 1,
      pitch: Math.round(Number(n.pitch != null ? n.pitch : n.midi) || 60), lyric: String(n.lyric != null ? n.lyric : (n.text || '')).slice(0, 12),
      vel: Number(n.vel) || 100,
      ...(n.sustain ? { sustain: n.sustain } : {}), ...(n.grace ? { grace: n.grace } : {}), ...(n.graceDir ? { graceDir: n.graceDir } : {}),
      ...(n.run ? { run: n.run } : {}), ...(n.slide ? { slide: n.slide } : {}), ...(n.yi ? { yi: n.yi } : {}),
    });

    for (const raw of list) {
      const a = raw || {};
      const type = String(a.action || a.type || '').trim();
      try {
        if (type === 'set_bpm' || type === 'set_tempo') {
          const v = Number(a.bpm != null ? a.bpm : a.value); if (!Number.isFinite(v)) throw new Error('缺少 bpm');
          state.bpm = clamp(Math.round(v), 40, 220); modified = true; applied.push(`BPM → ${state.bpm}`);
        } else if (type === 'set_transpose') {
          state.transpose = clamp(Math.round(Number(a.semitones != null ? a.semitones : a.value) || 0), -24, 24); modified = true; applied.push(`移调 → ${state.transpose}`);
        } else if (type === 'set_title') {
          const v = String(a.title || '').trim().slice(0, 80); if (!v) throw new Error('标题为空');
          state.title = v; updateDocTitle(); modified = true; applied.push(`标题 → ${v}`);
        } else if (type === 'set_master_volume') {
          state.master.volume = clamp(Number(a.db != null ? a.db : a.volume) || 0, -24, 12); modified = true; applied.push(`母带音量 → ${state.master.volume} dB`);
        } else if (type === 'add_track') {
          const kind = a.kind === 'audio' ? 'audio' : 'vocal';
          if (kind === 'audio') {
            const au = a.audioId ? (state.audio.recent || []).find((x) => x.id === a.audioId) : state.audio.current;
            if (!au) throw new Error('没有可用的音频素材作为音频轨');
            const t = addAudioTrack(au, a.name || au.name); if (!t) throw new Error('无法添加音频轨（轨道已达上限）');
            modified = true; applied.push(`添加音频轨「${t.name}」`);
          } else {
            if (state.tracks.length >= MAX_TRACKS) throw new Error('轨道已达上限');
            const t = addVocalTrack({ name: a.name || undefined, notes: Array.isArray(a.notes) ? a.notes.map(noteDef) : [] });
            if (!t) throw new Error('无法添加人声轨');
            if (a.style) t.style = normStyle(a.style);
            modified = true; applied.push(`添加人声轨「${t.name}」· ${t.notes.length} 音符`);
          }
        } else if (type === 'remove_track') {
          const t = findTrack(a.track || a.name); if (!t) throw new Error('找不到轨道：' + (a.track || a.name || ''));
          if (state.tracks.length <= 1) throw new Error('至少保留一条轨道');
          const idx = state.tracks.indexOf(t); state.tracks.splice(idx, 1);
          if (state.activeTrackId === t.id) { const nx = state.tracks[Math.min(idx, state.tracks.length - 1)]; state.activeTrackId = nx ? nx.id : null; }
          state.selection = new Set(); modified = true; applied.push(`删除轨道「${t.name}」`);
        } else if (type === 'rename_track') {
          const t = findTrack(a.track || a.old || a.oldName); if (!t) throw new Error('找不到轨道');
          const nm = String(a.name || a.newName || '').trim().slice(0, 40); if (!nm) throw new Error('新名称为空');
          t.name = nm; modified = true; applied.push(`轨道重命名 → ${nm}`);
        } else if (type === 'set_style') {
          const t = findTrack(a.track || a.name, 'vocal'); if (!t) throw new Error('找不到人声轨');
          t.style = normStyle(a.style); modified = true; applied.push(`唱法「${t.name}」→ ${t.style}`);
        } else if (type === 'set_voice' || type === 'set_model') {
          const t = findTrack(a.track, 'vocal'); if (!t) throw new Error('找不到人声轨');
          if (a.style) t.style = normStyle(a.style);
          if (a.modelId) t.modelId = String(a.modelId);
          if (a.ttsVoice) t.ttsVoice = String(a.ttsVoice);
          modified = true; applied.push(`音色「${t.name}」已更新`);
        } else if (type === 'add_notes') {
          if (!Array.isArray(a.notes) || !a.notes.length) throw new Error('notes 为空');
          const t = needVocal(a.track || a.name, true); if (!t) throw new Error('无法创建人声轨');
          let n = 0; for (const rawN of a.notes) { const note = app.addNote(noteDef(rawN || {})); if (note) n++; }
          modified = true; applied.push(`「${t.name}」添加 ${n} 个音符`);
        } else if (type === 'replace_notes') {
          if (!Array.isArray(a.notes)) throw new Error('notes 必须是数组');
          const t = findTrack(a.track || a.name, 'vocal'); if (!t) throw new Error('找不到人声轨');
          state.activeTrackId = t.id; t.notes = [];
          let n = 0; for (const rawN of a.notes) { const note = app.addNote(noteDef(rawN || {})); if (note) n++; }
          modified = true; applied.push(`「${t.name}」重写为 ${n} 个音符`);
        } else if (type === 'delete_notes') {
          const t = findTrack(a.track || a.name, 'vocal'); if (!t) throw new Error('找不到人声轨');
          const n0 = t.notes.length; const ids = Array.isArray(a.ids) ? new Set(a.ids.map(Number)) : null;
          t.notes = t.notes.filter((n) => {
            if (ids && ids.size) return !ids.has(n.id);
            if (a.after != null && n.start < Number(a.after) - 1e-6) return true;
            if (a.before != null && n.start >= Number(a.before) - 1e-6) return true;
            if (a.pitch_gte != null && n.pitch < Number(a.pitch_gte)) return true;
            if (a.pitch_lte != null && n.pitch > Number(a.pitch_lte)) return true;
            if (ids && ids.size === 0) return true;
            return false;
          });
          const removed = n0 - t.notes.length; if (!removed) throw new Error('没有匹配到要删除的音符');
          modified = true; applied.push(`「${t.name}」删除 ${removed} 个音符`);
        } else if (type === 'transpose') {
          const t = findTrack(a.track || a.name, 'vocal'); if (!t) throw new Error('找不到人声轨');
          const s = clamp(Math.round(Number(a.semitones != null ? a.semitones : a.value) || 0), -24, 24);
          if (!s) throw new Error('semitones 为 0');
          for (const n of t.notes) n.pitch = clamp(n.pitch + s, MIN_PITCH, MAX_PITCH);
          modified = true; applied.push(`「${t.name}」移调 ${s > 0 ? '+' : ''}${s} 半音`);
        } else if (type === 'quantize') {
          const t = findTrack(a.track || a.name, 'vocal'); if (!t) throw new Error('找不到人声轨');
          const g = clamp(Number(a.grid) || 0.25, 0.0625, 4);
          for (const n of t.notes) { n.start = Math.max(0, Math.round(n.start / g) * g); n.dur = Math.max(g, Math.round(n.dur / g) * g); }
          app.enforceMonophonic(null, t);
          t.notes.sort((x, y) => x.start - y.start || x.pitch - y.pitch || x.id - y.id);
          modified = true; applied.push(`「${t.name}」量化到 ${g} 拍`);
        } else if (type === 'set_lyrics') {
          const t = findTrack(a.track || a.name, 'vocal'); if (!t) throw new Error('找不到人声轨');
          const chars = Array.from(String(a.text || '')).filter((ch) => !/\s/.test(ch));
          if (!chars.length) throw new Error('歌词为空');
          const sorted = t.notes.slice().sort((x, y) => x.start - y.start || x.id - y.id);
          sorted.forEach((n, i) => { n.lyric = chars[i % chars.length]; });
          modified = true; applied.push(`「${t.name}」填入 ${sorted.length} 个音符歌词`);
        } else if (type === 'humanize') {
          const t = findTrack(a.track || a.name, 'vocal'); if (!t) throw new Error('找不到人声轨');
          const timing = clamp(Number(a.timing != null ? a.timing : 0.02), 0, 0.25);
          const vel = clamp(Math.round(Number(a.velocity != null ? a.velocity : 8) || 0), 0, 40);
          for (const n of t.notes) {
            n.start = Math.max(0, round3(n.start + (Math.random() * 2 - 1) * timing));
            n.vel = clamp(Math.round(n.vel + (Math.random() * 2 - 1) * vel), 1, 127);
          }
          app.enforceMonophonic(null, t);
          t.notes.sort((x, y) => x.start - y.start || x.pitch - y.pitch || x.id - y.id);
          modified = true; applied.push(`「${t.name}」人性化润色（±${timing} 拍 / ±${vel} 力度）`);
        } else if (type === 'generate_audio') {
          const typ = String(a.type || a.gen || 'tone');
          const params = Object.assign({}, a.params || {});
          if (a.freq != null && params.freq == null) params.freq = a.freq;
          if (a.bpm != null && params.bpm == null) params.bpm = a.bpm;
          params.type = typ;
          if (a.name || a.title) params.name = a.name || a.title;
          const res = await apiPost('/api/audio/generate', params);
          pushToRecent(res); setCurrentAudio(res, true);
          if (a.addTrack !== false) { const t = addAudioTrack(res, a.trackName || a.name || res.name); if (!t) throw new Error('无法添加音频轨（轨道已达上限）'); }
          modified = true; applied.push(`生成 ${typ}「${res.name}」(${Number(res.duration).toFixed(2)} s)`);
        } else if (type === 'audio_op') {
          const opName = String(a.op || a.name || '').trim();
          const spec = AUDIO_OPS.find((o) => o.op === opName); if (!spec) throw new Error('未知音频操作：' + opName);
          const cur = state.audio.current; if (!cur) throw new Error('当前没有音频素材（先用 generate_audio 生成或上传素材）');
          const params = Object.assign({}, a.params || {});
          for (const k of Object.keys(a)) { if (!['action', 'type', 'op', 'params'].includes(k) && params[k] == null) params[k] = a[k]; }
          const res = await apiPost('/api/audio/process', { audioId: cur.id, name: `${String(cur.name || 'audio').replace(/\.[^.]+$/, '')}_${opName}`, ops: [Object.assign({ op: opName }, params)] });
          pushToRecent(res); state.audio.current = res; state.audio.analysis = null; state.audio.sel = null; state.audio.env = []; state.audio.draw = [];
          modified = true; applied.push(`音频处理 ${spec.label}「${res.name}」`);
        } else {
          errors.push(`未知动作：${type || '(空)'}`);
        }
      } catch (e) {
        errors.push(`${type || '?'}：${(e && e.message) || e}`);
      }
    }
    if (modified) {
      app.pushUndoSnapshot(before);
      try { syncInputsFromState(); } catch (e) { /* noop */ }
      updateDocTitle();
      markDirty(); refreshInspector(); updateInfo(); updateTransportUI(); redrawAll();
      if (state.ui.side === 'audio') renderSide();
    }
    return { applied, errors };
  }

  function htmlAgent() {
    const h = state.library.health || {};
    const cfg = state.agent.config || h.agent || {};
    const hasKey = !!(cfg.hasKey || (cfg.apiKey && String(cfg.apiKey).length));
    const messages = state.agent.messages || [];
    let htm = `<div class="card"><div class="agent-head"><div class="card-title">${ic('sparkle')} ${esc(ts('AI Agent 编曲助手'))}</div><span class="set-badge ${hasKey ? 'ok' : 'warn'}">${esc(ts(hasKey ? '已配置' : '未配置'))}</span></div>
      <div class="agent-status">${esc(ts('接口地址 Base URL'))}：${esc(cfg.baseUrl || 'https://api.openai.com/v1')}<br>${esc(ts('模型 Model'))}：${esc(cfg.model || 'gpt-4o-mini')}${cfg.keyMask ? '<br>API Key：' + esc(cfg.keyMask) : ''}${cfg.enabled === false ? '<br><b>' + esc(ts('启用 AI Agent')) + '：✗</b>' : ''}</div>
      <div class="card-row" style="margin-top:6px"><button class="btn sm" data-agent-act="open-settings">${ic('sliders')}${esc(ts('打开设置填写 Key'))}</button><button class="btn sm ghost" data-agent-act="local-demo">${ic('magic')}${esc(ts('本地演示：C 大调旋律 + 节奏'))}</button></div>
      ${hasKey ? '' : `<div class="hint" style="margin-top:6px">${esc(ts('尚未配置大模型 Key。到「设置中心 → AI Agent」填入 OpenAI Key（或兼容接口）即可开始。'))}</div>`}
    </div>
    <div class="card"><div class="card-title">${ic('magic')} ${esc(ts('快速指令'))}</div><div class="chip-row">${AGENT_QUICK.map((q, i) => `<button class="chip" data-agent-quick="${i}">${esc(ts(q.label))}</button>`).join('')}</div></div>
    <div class="agent-log" id="agentLog">`;
    if (!messages.length) htm += `<div class="hint">${esc(ts('还没有对话。填写 OpenAI Key 后即可让 Agent 修改与谱写工程，或点击上方快速指令。'))}</div>`;
    for (const msg of messages) {
      const cls = msg.role === 'user' ? 'user' : (msg.error ? 'err' : '');
      const pills = (msg.actions || []).map((x) => `<span class="agent-pill">${esc(x)}</span>`).join('')
        + (msg.errors || []).map((x) => `<span class="agent-pill err">${esc(x)}</span>`).join('');
      htm += `<div class="agent-msg ${cls}">${esc(msg.content || '')}${pills ? `<div class="agent-actions">${pills}</div>` : ''}${msg.meta ? `<div class="meta">${esc(msg.meta)}</div>` : ''}</div>`;
    }
    htm += `</div>
    <div class="card"><textarea class="agent-input" id="agentInput" placeholder="${esc(ts('发送消息给 Agent…（Enter 发送，Shift+Enter 换行）'))}"></textarea>
      <div class="card-row" style="margin-top:6px"><button class="btn primary sm" id="agentSend" data-agent-act="send">${ic('sparkle')}${esc(ts(state.agent.busy ? 'Agent 正在思考…' : '发送'))}</button><button class="btn sm ghost" data-agent-act="clear">${esc(ts('清空对话'))}</button></div>
      <div id="agentState" class="agent-status">${state.agent.busy ? esc(ts('Agent 正在思考…')) : (state.agent.lastUsage ? 'Tokens: ' + Number(state.agent.lastUsage.total_tokens || 0) : '')}</div></div>`;
    return htm;
  }

  function bindAgentPanel() {
    const root = $('#sideBody'); if (!root) return;
    root.querySelectorAll('[data-agent-quick]').forEach((b) => {
      b.onclick = () => { const q = AGENT_QUICK[Number(b.dataset.agentQuick)]; if (q) sendAgentMessage(q.prompt); };
    });
    root.querySelectorAll('[data-agent-act]').forEach((b) => {
      b.onclick = async () => {
        const act = b.dataset.agentAct;
        if (act === 'open-settings') openSettingsCenter('agent');
        else if (act === 'local-demo') runAgentLocalDemo();
        else if (act === 'clear') { state.agent.messages = []; state.agent.lastUsage = null; renderSide(); }
        else if (act === 'send') {
          const ta = $('#agentInput'); const v = ta ? ta.value : '';
          if (v.trim() && !state.agent.busy) { if (ta) ta.value = ''; await sendAgentMessage(v); }
        }
      };
    });
    const ta = $('#agentInput');
    if (ta) ta.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        const v = ta.value;
        if (v.trim() && !state.agent.busy) { ta.value = ''; sendAgentMessage(v); }
      }
    });
    const log = $('#agentLog'); if (log) log.scrollTop = log.scrollHeight;
  }

  async function runAgentLocalDemo() {
    if (state.agent.busy) return;
    state.agent.messages.push({ role: 'user', content: ts('本地演示：C 大调旋律 + 节奏') });
    const melody = [
      { pitch: 72, start: 0, dur: 1, lyric: '啦' }, { pitch: 74, start: 1, dur: 0.5, lyric: '啦' }, { pitch: 76, start: 1.5, dur: 0.5, lyric: '啦' },
      { pitch: 79, start: 2, dur: 1, lyric: '啦' }, { pitch: 76, start: 3, dur: 0.5, lyric: '啦' }, { pitch: 74, start: 3.5, dur: 0.5, lyric: '啦' },
      { pitch: 72, start: 4, dur: 1, lyric: '啦' }, { pitch: 74, start: 5, dur: 1, lyric: '啦' }, { pitch: 76, start: 6, dur: 0.5, lyric: '啦' },
      { pitch: 74, start: 6.5, dur: 0.5, lyric: '啦' }, { pitch: 72, start: 7, dur: 1, lyric: '啦' },
    ];
    const demoActions = [
      { action: 'set_bpm', bpm: 110 },
      { action: 'add_track', kind: 'vocal', name: 'Agent 旋律', style: 'pop', notes: melody },
      { action: 'generate_audio', type: 'rhythm', params: { bpm: 110, bars: 2, beatsPerBar: 4, amp: 0.7, channels: 1 }, addTrack: true, name: 'Agent 节奏' },
    ];
    const r = await applyAgentActions(demoActions);
    state.agent.messages.push({ role: 'assistant', content: ts('已按本地模板创建 C 大调旋律轨与节奏音频轨（无需联网、不需要 Key；可 Ctrl+Z 撤销）。'), actions: r.applied, errors: r.errors, meta: 'local-template' });
    renderSide(); setStatus('本地演示已应用');
  }

  // ------------------------------------------------------------------ v0.7：自动润色 / 三度和声 / 自动伴奏 / 工程统计
  function humanizeActiveTrack() {
    const t = activeVocal(); if (!t || !t.notes.length) { toast('请先选中一条有音符的人声轨', 'err'); return; }
    const before = app.snapshot();
    const timing = 0.025, dv = 7;
    for (const n of t.notes) {
      n.start = Math.max(0, round3(n.start + (Math.random() * 2 - 1) * timing));
      n.vel = clamp(Math.round(n.vel + (Math.random() * 2 - 1) * dv), 1, 127);
    }
    app.enforceMonophonic(null, t);
    t.notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch || a.id - b.id);
    app.pushUndoSnapshot(before); markDirty(); refreshInspector(); updateInfo(); redrawAll();
    toast(`已自动润色「${t.name}」：时值 ±${timing} 拍、力度 ±${dv}`, 'ok'); setStatus('自动润色完成');
  }

  function createHarmonyTrack() {
    const t = activeVocal(); if (!t || !t.notes.length) { toast('请先选中一条有音符的人声轨', 'err'); return; }
    if (state.tracks.length >= MAX_TRACKS) { toast(`轨道已达上限 ${MAX_TRACKS}`, 'err'); return; }
    const before = app.snapshot();
    const notes = t.notes.map((n) => {
      const down = n.pitch - 3 >= MIN_PITCH;
      return { start: n.start, dur: n.dur, pitch: down ? n.pitch - 3 : n.pitch + 4, lyric: n.lyric, vel: clamp(n.vel - 10, 1, 127) };
    });
    const copy = addVocalTrack({ name: (t.name + ' 和声').slice(0, 40), notes });
    if (!copy) return;
    copy.style = t.style || 'pop'; copy.volume = clamp((t.volume || 0) - 4, -48, 24); copy.pan = 0.35;
    app.pushUndoSnapshot(before); markDirty(); refreshInspector(); updateInfo(); redrawAll();
    toast(`已生成三度和声轨「${copy.name}」`, 'ok'); setStatus('已生成三度和声轨');
  }

  function createAutoAccompaniment() {
    if (state.tracks.length >= MAX_TRACKS) { toast(`轨道已达上限 ${MAX_TRACKS}`, 'err'); return; }
    const before = app.snapshot();
    const prog = [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]]; // C - Am - F - G
    const notes = [];
    for (let bar = 0; bar < 4; bar++) {
      const ch = prog[bar % prog.length];
      for (let rep = 0; rep < 2; rep++) {
        for (const p of ch) notes.push({ start: bar * 4 + rep * 2, dur: 1.6, pitch: p + (rep ? 12 : 0), lyric: '', vel: rep ? 78 : 92 });
      }
    }
    const t = addVocalTrack({ name: '自动伴奏（C-Am-F-G）', notes });
    if (!t) return;
    t.style = 'soft'; t.volume = -6; t.expression = 0.85;
    app.pushUndoSnapshot(before); markDirty(); refreshInspector(); updateInfo(); redrawAll();
    toast('已生成和弦伴奏轨（C–Am–F–G，共 16 拍）', 'ok'); setStatus('已生成自动伴奏轨');
  }

  function showProjectStats() {
    const vocal = state.tracks.filter((t) => t.kind === 'vocal');
    let totalNotes = 0, lo = 999, hi = -999; const pc = new Array(12).fill(0);
    const trackRows = [];
    for (const t of state.tracks) {
      if (t.kind === 'vocal') {
        const ps = (t.notes || []).map((n) => n.pitch);
        totalNotes += ps.length;
        let mn = 0, mx = 0;
        if (ps.length) { mn = Math.min(...ps); mx = Math.max(...ps); lo = Math.min(lo, mn); hi = Math.max(hi, mx); }
        ps.forEach((p) => { pc[((p % 12) + 12) % 12]++; });
        trackRows.push(`${esc(t.name)}：${ps.length} 音符${ps.length ? ` · ${agentNoteName(mn)}–${agentNoteName(mx)}` : ''} · 唱法 ${esc(t.style || 'pop')}`);
      } else {
        const d = t.audio && t.audio.duration ? Number(t.audio.duration).toFixed(1) + ' s' : '无素材';
        trackRows.push(`${esc(t.name)}：音频 ${esc(d)}`);
      }
    }
    const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
    const top = pc.map((c, i) => [c, names[i]]).sort((a, b) => b[0] - a[0]);
    const keyHint = totalNotes ? `${top[0][1]}（出现 ${top[0][0]} 次；前三位：${top.slice(0, 3).map((x) => x[1] + '×' + x[0]).join(' / ')}）` : '—';
    const kb = Math.round(totalNotes) + ' 音符 / ' + state.tracks.length + ' 轨';
    openModal(ts('工程统计（音符 / 音域 / 调性）'), `
      <div class="set-kv">
        <b>${esc(ts('工程'))}</b><span>${esc(state.title)} · ${state.bpm} BPM · ${esc(ts('移调'))} ${state.transpose}</span>
        <b>${esc(ts('统计'))}</b><span>${esc(kb)}</span>
        <b>${esc(ts('音域'))}</b><span>${totalNotes ? esc(agentNoteName(lo) + ' – ' + agentNoteName(hi)) : '—'}</span>
        <b>${esc(ts('调性'))}</b><span>${esc(keyHint)}</span>
      </div>
      <div class="set-sec">${esc(ts('轨道明细'))}</div>
      <ul style="margin:0;padding-left:18px;line-height:1.8;user-select:text">${trackRows.map((r) => `<li>${r}</li>`).join('')}</ul>`);
    setStatus('已生成工程统计');
  }

  function refreshAgentConfig() {
    return apiGet('/api/agent/config').then((res) => {
      state.agent.config = (res && res.config) || null;
      if (state.ui.side === 'agent') renderSide();
      return state.agent.config;
    }).catch(() => null);
  }

  // ------------------------------------------------------------------ v0.8：启动屏 / 工作区 / 时间码 / 吸附 / 竖向电平 / 插件管理器
  const BOOT_STEPS = ['ui', 'server', 'plugins', 'engine', 'ready'];
  const bootState = { done: false, skipped: false, started: performance.now(), steps: {}, finishedAt: 0 };

  function bootStep(id, status, detail) {
    bootState.steps[id] = { status: status, detail: String(detail || '') };
    const li = document.querySelector('#bootSteps li[data-step="' + id + '"]');
    if (li) {
      li.className = status;
      const d = li.querySelector('.bst-detail');
      if (d) d.textContent = detail ? String(detail) : '';
    }
    const doneN = BOOT_STEPS.filter((k) => (bootState.steps[k] || {}).status === 'done').length;
    const bar = $('#bootBar'); if (bar) bar.style.width = Math.round(doneN / BOOT_STEPS.length * 100) + '%';
    if (status === 'active' && id !== 'ready') {
      const st = $('#bootStatus');
      const nameEl = document.querySelector('#bootSteps li[data-step="' + id + '"] .bst-name');
      if (st) st.textContent = ts('正在初始化…') + ' ' + ((nameEl && nameEl.textContent) || '');
    }
  }
  function bootFinish(force) {
    if (bootState.done) return;
    bootState.done = true; bootState.finishedAt = Date.now();
    bootStep('ready', 'done', ts('就绪'));
    const st = $('#bootStatus'); if (st) st.textContent = ts('准备就绪');
    const bar = $('#bootBar'); if (bar) bar.style.width = '100%';
    const el = $('#bootSplash');
    if (el) {
      el.classList.add('hide');
      setTimeout(() => { el.classList.add('hidden'); }, force ? 0 : 260);
    }
  }
  async function fetchPluginDiag() {
    try {
      const res = await apiGet('/api/plugins');
      state.library.plugins = res.plugins || [];
      state.library.pluginErrors = res.errors || [];
      state.library.pluginDir = res.dir || 'plugins';
      state.library.pluginDiag = res.diagnostics || null;
      if (!state.library.pluginPerms) {
        try {
          const pm = await apiGet('/api/plugins/permissions');
          state.library.pluginPerms = pm.permissions || [];
          state.library.pluginKinds = pm.kinds || [];
        } catch (e) { /* noop */ }
      }
      fillFxSelects();
      refreshInspector();
      if (state.ui.side === 'plugins') renderSide();
      return res;
    } catch (e) { return null; }
  }
  async function bootSequence() {
    bootStep('ui', 'done', ts('偏好与界面已载入'));
    bootStep('server', 'active', '127.0.0.1:7865');
    let h = null;
    try { h = await apiGet('/api/health'); } catch (e) { h = null; }
    if (h) {
      healthOk = true; healthSig = '';
      applyHealth(h); fillFxSelects();
      bootStep('server', 'done', 'v' + (h.version || '') + ' · ' + Math.round(performance.now() - bootState.started) + ' ms');
    } else {
      bootStep('server', 'warn', ts('未连接本地服务（稍后自动重试）'));
    }
    bootStep('plugins', 'active', ts('校验清单 / 权限 / 入口 / 冲突…'));
    const pres = await fetchPluginDiag();
    if (pres && pres.diagnostics) {
      const d = pres.diagnostics, sm = d.summary || {};
      const bad = (sm.error || 0) + (sm.conflicts || 0);
      const detail = `${sm.total || 0} 个 · ${sm.ok || 0} 正常${sm.warn ? ' · ' + sm.warn + ' 警告' : ''}${sm.error ? ' · ' + sm.error + ' 失败' : ''}${sm.conflicts ? ' · ' + sm.conflicts + ' 冲突' : ''} · ${d.durationMs || 0} ms`;
      bootStep('plugins', (bad > 0 || (sm.warn || 0) > 0) ? 'warn' : 'done', detail);
      if (d.conflicts && d.conflicts.length) { const bm = $('#bootMsg'); if (bm) bm.textContent = ts('发现插件冲突：') + d.conflicts[0].message; }
    } else {
      bootStep('plugins', 'warn', ts('插件列表不可用'));
    }
    bootStep('engine', 'active', ts('加载音色模型…'));
    let eng = (h && h.engine) || {};
    const deadline = Date.now() + 15000;
    while (!bootState.skipped && !eng.loaded && !eng.error && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 300));
      try {
        const hh = await apiGet('/api/health');
        healthOk = true; healthSig = '';
        applyHealth(hh);
        eng = hh.engine || eng;
      } catch (e) { /* retry */ }
    }
    if (bootState.skipped) { bootFinish(true); return; }
    if (eng.loaded) {
      const nm = (eng.model && eng.model.name) || eng.modelId || 'MiaoOut';
      bootStep('engine', 'done', nm + (eng.model && eng.model.step ? ' · ' + eng.model.step + ' 步' : '') + (eng.device ? ' · ' + eng.device : ''));
    } else if (eng.error) {
      bootStep('engine', 'warn', ts('加载失败：') + String(eng.error).slice(0, 60));
    } else {
      bootStep('engine', 'warn', ts('模型仍在加载，已先行进入'));
    }
    bootStep('ready', 'active', '');
    await new Promise((r) => setTimeout(r, 120));
    bootFinish();
  }

  // ---- 工作区（现代 / 经典 / 精简，参考新版 Audacity 4 的工作区概念）
  const WORKSPACES = {
    modern: { label: '现代', density: 'standard', inspOpen: true, audBar: true },
    classic: { label: '经典', density: 'standard', inspOpen: true, audBar: true, arrH: 230, laneH: 48 },
    minimal: { label: '精简', density: 'compact', inspOpen: false, audBar: false, arrH: 140, laneH: 38 },
  };
  function applyWorkspace(name, silent) {
    if (!WORKSPACES[name]) name = 'modern';
    const w = WORKSPACES[name];
    prefs.workspace = name;
    prefs.density = w.density;
    state.ui.inspOpen = w.inspOpen;
    if (w.arrH) state.ui.arrH = w.arrH;
    if (w.laneH) state.ui.laneH = w.laneH;
    document.body.dataset.workspace = name;
    applyTheme();
    const insp = $('#inspector'); if (insp) insp.classList.toggle('hidden', state.ui.inspOpen === false);
    applyLayoutSizes();
    if (editor) editor.resize();
    if (timeline) timeline.redraw();
    const sel = $('#selWorkspace'); if (sel) sel.value = name;
    savePrefs();
    if (!silent) {
      const label = ts(w.label);
      toast(`${ts('工作区')}：${label}`, 'ok');
      setStatus(`${ts('工作区')}：${label}`);
    }
  }

  // ---- 时间码格式（参考新版 Audacity 4 的大号时间显示）
  const TIME_FORMATS = [
    { id: 'clock', label: '时:分.毫秒' },
    { id: 'hms', label: '时h分m秒s' },
    { id: 'sec', label: '秒' },
    { id: 'samples', label: '采样' },
  ];
  function fmtTimecode(sec) {
    sec = Math.max(0, Number(sec) || 0);
    const fmt = prefs.timeFormat || 'clock';
    if (fmt === 'hms') {
      const t = Math.round(sec * 100) / 100;
      const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
      return `${String(h).padStart(2, '0')}h${String(m).padStart(2, '0')}m${s.toFixed(2).padStart(5, '0')}s`;
    }
    if (fmt === 'sec') return sec.toFixed(2) + ' s';
    if (fmt === 'samples') return String(Math.round(sec * 44100)) + ' smp';
    return fmtTime(sec);
  }
  function cycleTimeFormat() {
    const i = TIME_FORMATS.findIndex((f) => f.id === (prefs.timeFormat || 'clock'));
    const next = TIME_FORMATS[(i + 1) % TIME_FORMATS.length];
    prefs.timeFormat = next.id; savePrefs(); updateInfo();
    toast(`${ts('时间码格式')}：${ts(next.label)}`, 'ok');
    setStatus(`${ts('时间码格式')}：${ts(next.label)}`);
  }

  // ---- 吸附开关
  function snapVal() {
    if (state.snapOn === false) return 0.001;
    return state.snap || 0.25;
  }
  function syncSnapUI() {
    const on = state.snapOn !== false;
    const b = $('#btnSnapTgl');
    if (b) { b.classList.toggle('on', on); b.classList.toggle('off', !on); b.title = ts('吸附开关') + '：' + (on ? 'ON' : 'OFF'); }
    const s1 = $('#selSnap'), s2 = $('#selSnapTp');
    if (s1) { s1.value = String(state.snap); s1.disabled = !on; }
    if (s2) { s2.value = String(state.snap); }
  }
  function toggleSnap() {
    state.snapOn = state.snapOn === false;
    prefs.snapOn = state.snapOn;
    syncSnapUI(); savePrefs();
    toast(`${ts('吸附')}：${state.snapOn ? 'ON' : 'OFF'}`, 'ok');
    setStatus(`${ts('吸附')}：${state.snapOn ? 'ON' : 'OFF'} · ${ts('吸附单位')} ${state.snap} 拍`);
  }
  function setSnapUnit(v) {
    const n = Number(v);
    state.snap = [1, 0.5, 0.25, 0.125].includes(n) ? n : 0.25;
    if (state.snapOn === false) { state.snapOn = true; prefs.snapOn = true; }
    syncSnapUI(); savePrefs(); setStatus(`吸附：${state.snap} 拍`);
  }

  // ---- 竖向 L/R 电平表（编排区右侧）
  function updateVMeter(l, r) {
    for (const [id, v] of [['vmL', l], ['vmR', r]]) {
      const el = document.getElementById(id); if (!el) continue;
      const db = 20 * Math.log10(Math.max(1e-5, Number(v) || 0));
      const pct = Math.max(0, Math.min(100, (db + 60) / 60 * 100));
      el.style.height = pct.toFixed(1) + '%';
      el.style.background = db > -1 ? 'var(--danger)' : db > -6 ? 'var(--warn)' : 'var(--ok)';
    }
  }

  // ---- 插件管理器（自检 / 权限 / 冲突 / 加载状态 / 试运行）
  function pmDiag() { return state.library.pluginDiag || { summary: {}, items: [], conflicts: [], permissions: [] }; }
  function pluginManagerHtml() {
    const d = pmDiag(), s = d.summary || {};
    const perms = (d.permissions && d.permissions.length) ? d.permissions : (state.library.pluginPerms || []);
    const kinds = (d.kinds && d.kinds.length) ? d.kinds : (state.library.pluginKinds || []);
    const items = d.items || [];
    const conflicts = d.conflicts || [];
    const statusLabel = { ok: ts('正常'), warn: ts('警告'), error: ts('失败') };
    let h = `<div class="card-sub" style="margin-top:0">启动时与每次「重新扫描」都会执行自检：校验 manifest / API 版本 / 入口函数 / 权限声明，并检测 ID 重复、名称重复、保留前缀等冲突。结果同时写入 <b>work/plugin_boot.log</b>。</div>
      <div class="pm-sum">
        <div class="pm-stat"><b>${s.total || 0}</b><span>${esc(ts('插件总数'))}</span></div>
        <div class="pm-stat ok"><b>${s.ok || 0}</b><span>${esc(ts('正常'))}</span></div>
        <div class="pm-stat warn"><b>${s.warn || 0}</b><span>${esc(ts('警告'))}</span></div>
        <div class="pm-stat err"><b>${s.error || 0}</b><span>${esc(ts('失败'))}</span></div>
        <div class="pm-stat conf"><b>${s.conflicts || 0}</b><span>${esc(ts('冲突'))}</span></div>
      </div>
      <div class="btn-row" style="margin:0 0 8px;align-items:center">
        <button class="btn primary sm" data-pm-act="rescan">${ic('refresh')}${esc(ts('重新扫描并自检'))}</button>
        <button class="btn sm" data-pm-act="open-side">${ic('plug')}${esc(ts('打开「插件与效果」面板'))}</button>
        <span class="card-sub" style="margin:0 0 0 auto">${esc(d.dir || state.library.pluginDir || 'plugins')} · ${esc(ts('已加载'))} ${s.loaded != null ? s.loaded : items.filter((x) => x.loaded).length} · ${esc(ts('自检耗时'))} ${d.durationMs || 0} ms${d.apiVersion ? ' · API v' + d.apiVersion : ''}</span>
      </div>`;
    if (conflicts.length) {
      h += `<div class="pm-sec">${ic('info')}${esc(ts('冲突检测'))} <span class="badge danger">${conflicts.length}</span></div>
        <div class="pm-row err">${conflicts.map((c) => `<div class="pm-issue">[${esc(c.type)}] ${esc(c.message)}</div>`).join('')}</div>`;
    }
    h += `<div class="pm-sec">${ic('plug')}${esc(ts('插件列表与加载状态'))}</div>`;
    if (!items.length) h += `<div class="card-sub">${esc(ts('尚未加载插件。'))}</div>`;
    for (const it of items) {
      const st = it.status === 'error' ? 'err' : it.status === 'warn' ? 'warn' : 'ok';
      const badge = st === 'ok' ? 'ok' : st === 'warn' ? 'amber' : 'danger';
      const permsTxt = (it.permissions || []).length ? it.permissions : (it.builtin ? [] : ['(默认)']);
      h += `<div class="pm-row ${st === 'ok' ? '' : st}" data-pm-row="${esc(it.id)}" data-pm-status="${esc(it.status || 'ok')}">
        <div class="pm-head">
          <span class="pm-name">${esc(it.name || it.id)}</span>
          <span class="badge ${it.builtin ? '' : 'ok'}">${it.builtin ? esc(ts('内置')) : esc(ts('扩展'))}</span>
          <span class="badge accent">${esc(ts((kinds.find((k) => k.id === it.kind) || {}).label || it.kind || '效果器'))}</span>
          <span class="badge ${badge}">${esc(statusLabel[it.status] || it.status)}</span>
          ${it.builtin ? '' : `<button class="btn sm" data-pm-act="test" data-id="${esc(it.id)}">${esc(ts('试运行'))}</button><span class="pm-test-out" data-for="${esc(it.id)}"></span>`}
          <span class="pm-meta">${esc(it.id)} · v${esc(it.version || '1.0.0')}${it.loaded ? '' : ' · ' + esc(ts('未加载'))}</span>
        </div>
        <div class="pm-chips">${permsTxt.map((p) => `<span class="pm-chip perm">${esc(p)}</span>`).join('')}${(it.params || []).length ? `<span class="pm-chip">${(it.params || []).length} ${esc(ts('参数'))}</span>` : ''}${it.source && it.source !== 'builtin' ? `<span class="pm-chip">${esc(it.source)}/</span>` : ''}</div>
        ${(it.issues || []).map((x) => `<div class="pm-issue">✗ ${esc(x)}</div>`).join('')}
        ${(it.warnings || []).map((x) => `<div class="pm-warn">! ${esc(x)}</div>`).join('')}
      </div>`;
    }
    if (perms.length) {
      h += `<div class="pm-sec">${ic('lock')}${esc(ts('插件权限清单'))} <span class="badge">${perms.length}</span></div>
        <div class="pm-perm-list">${perms.map((p) => `<div><code>${esc(p.id)}</code> · ${esc(ts(p.label))}</div>`).join('')}</div>
        <div class="card-sub" style="margin-top:6px">${esc(ts('权限说明：效果器必需 dsp.read + dsp.write；生成器必需 dsp.write；分析器必需 dsp.read。未声明的权限在运行时调用受保护接口（ctx.request / ctx.read_file / ctx.write_temp）会抛出 PermissionError。'))}</div>`;
    }
    if (kinds.length) {
      h += `<div class="pm-sec">${ic('cpu')}${esc(ts('插件类型（入口函数）'))}</div>
        <div class="pm-perm-list">${kinds.map((k) => `<div><b>${esc(ts(k.label))}</b> <code>${esc(k.id)}</code> · <code>${esc(k.signature)}</code></div>`).join('')}</div>`;
    }
    return h;
  }
  function renderPluginManager(m) {
    if (!m || !m.root) return;
    const body = m.root.querySelector('.modal-body'); if (!body) return;
    body.innerHTML = pluginManagerHtml();
    body.onclick = async (e) => {
      const b = e.target.closest('[data-pm-act]'); if (!b) return;
      const act = b.dataset.pmAct;
      if (act === 'rescan') {
        b.disabled = true;
        try {
          const res = await apiPost('/api/plugins/selfcheck', {});
          state.library.plugins = res.plugins || [];
          state.library.pluginErrors = res.errors || [];
          state.library.pluginDiag = res.diagnostics || null;
          fillFxSelects(); refreshInspector(); if (state.ui.side === 'plugins') renderSide();
          const sm = (res.diagnostics || {}).summary || {};
          toast(`插件自检完成：${sm.total || 0} 个 · 正常 ${sm.ok || 0}${sm.warn ? ' · 警告 ' + sm.warn : ''}${sm.error ? ' · 失败 ' + sm.error : ''}${sm.conflicts ? ' · 冲突 ' + sm.conflicts : ''}`, ((sm.error || 0) + (sm.conflicts || 0)) ? 'err' : 'ok');
        } catch (err) { toast('插件自检失败：' + (err.message || err), 'err'); }
        renderPluginManager(m);
      } else if (act === 'test') {
        const id = b.dataset.id; b.disabled = true;
        const out = m.root.querySelector(`.pm-test-out[data-for="${id}"]`);
        try {
          const r = await apiPost('/api/plugins/test', { id });
          if (out) { out.textContent = r.ok ? `✓ ${r.kind} · ${r.ms} ms${r.detail && r.detail.peak != null ? ' · peak ' + r.detail.peak : ''}` : `✗ ${r.error || '失败'}`; out.className = 'pm-test-out' + (r.ok ? '' : ' err'); }
        } catch (err) { if (out) { out.textContent = '✗ ' + (err.message || err); out.className = 'pm-test-out err'; } }
        b.disabled = false;
      } else if (act === 'open-side') {
        m.close(); setSide('plugins');
      }
    };
  }
  function pmDiagLine() {
    const d = state.library.pluginDiag; if (!d || !d.summary) return `<div class="card-sub">${esc(ts('启动自检：修改插件后点「重新扫描插件目录」即可热加载并重新检测冲突。'))}</div>`;
    const s = d.summary;
    return `<div class="card-sub">${esc(ts('启动自检'))}：${s.total} 个 · ${esc(ts('正常'))} ${s.ok} · ${esc(ts('警告'))} ${s.warn} · ${esc(ts('失败'))} ${s.error} · ${esc(ts('冲突'))} ${s.conflicts} · ${d.durationMs} ms（work/plugin_boot.log）</div>`;
  }
  async function openPluginManager() {
    const m = openModal(ts('插件管理器'), '<div class="card-sub">' + esc(ts('正在读取插件自检结果…')) + '</div>');
    const modal = m.root.querySelector('.modal'); if (modal) modal.classList.add('pm-modal');
    if (!state.library.pluginDiag) await fetchPluginDiag();
    renderPluginManager(m);
    return m;
  }

  // ------------------------------------------------------------------ 初始化
  async function init() {
    detectTauri();
    const skBtn = $('#bootSkip'); if (skBtn) skBtn.onclick = () => { bootState.skipped = true; bootFinish(true); };
    loadPrefs();
    buildRail();
    buildMenus();
    bindTitlebar();
    bindWindowResize();
    bindTransport();
    bindArrangement();
    bindAudBar();
    bindWaveEditor();
    bindRollToolbar();
    bindInspectorEvents();
    bindSide();
    bindSplitters();
    bindHiddenFile();
    bindGlobal();
    bindDragDrop();
    bindMidi();
    bindWelcome();

    await initDoc(); // v0.12：不再自动打开工程 —— 进入欢迎页（此时 editor/timeline 尚未创建，内部有空值保护）

    editor = new PianoRoll($('#rollCanvas'), app);
    window.__editor = editor;
    editor.totalBeats = () => app.totalBeats();
    // 初次进入把卷帘纵向滚动到当前轨音高的中位数附近
    {
      const at = activeVocal();
      let p = 69;
      if (at && at.notes.length) { const ps = at.notes.map((n) => n.pitch).sort((a, b) => a - b); p = ps[Math.floor(ps.length / 2)]; }
      editor.scrollToPitchCenter(p); editor.clampScroll(); editor.redraw();
    }
    timeline = new Timeline(app);
    window.__timeline = timeline;

    applyUiPrefs();
    if (window.I18n) I18n.apply(document);
    applyTheme();
    syncInputsFromState(); updateDocTitle(); syncZoomUI(); updateInfo(); updateTransportUI();
    fillFxSelects(); renderFmtChecks();
    refreshInspector();
    if (editor) { editor.clampScroll(); editor.redraw(); }
    timeline.redraw();
    renderSide();
    updateEnginePill();
    renderWelcome();
    decorateIconButtons(document);
    watchIconButtons();

    window.__PillowSinger = {
      app, state, api, apiGet, apiPost, prefs,
      get editor() { return editor; }, get timeline() { return timeline; },
      midi, onControlChange, recNoteOn, recNoteOff,
      // 长按持续音：对外暴露实音与 MIDI 模拟入口（端到端测试 / 外部集成）
      startLiveNote, endLiveNote, stopLiveNotes,
      liveNotes: () => AudioEngine.activeNotes(),
      midiNoteOn: (note, velocity) => { if (midi.onNoteOn) midi.onNoteOn({ note, velocity: velocity == null ? 100 : velocity, channel: 0, time: performance.now() }); },
      midiNoteOff: (note) => { if (midi.onNoteOff) midi.onNoteOff({ note, velocity: 0, channel: 0, time: performance.now() }); },
      renderSide, setSide, refreshInspector, refreshModels, refreshPlugins, refreshHealth,
      addVocalTrack, addAudioTrack, selectTrack: app.selectTrack, setTool, setInspTab, setInspector: () => {}, setCurrentAudio,
      renderProject, stopSynth, startPlayback, stopTransport, togglePlay, setPlayhead: app.setPlayhead,
      undo, redo, fillLyrics, addBreathAtPlayhead, autoBreathBeats, setBreathAt, splitNoteAtBeat, copySelectedNotes, pasteNotesAt, quantizeActiveTrack, applyTranscribe, startTranscribe, startAlbumExport, startTrain, exportExp,
      buildProject, serializeDoc, loadDoc, sanitizeDoc, saveNow, goToStart, addFx, addFxToActive, setSideOpen: (v) => { state.ui.sideOpen = !!v; savePrefs(); renderSide(); },
      enterWelcome, renderWelcome, refreshWelcomeDisk, openWelcomeTemplate, openRecent, openWelcomeDisk, closeProject, createNewProject, newProject, newProjectDialog, loadRecentList, writeRecentList, clearRecent, removeRecent, decorateIconButtons, buildWelcomeDoc, WELCOME_TEMPLATES, DEMO_SONGS, DEMO_SONG_IDS, buildSongDoc, noteRecent,
      openCtxMenu, closeCtxMenu, recentFileAction, getProjectFilePath: () => projectFilePath,
      openAppMenu, closeAppMenu, buildAppCtx, appCtxAction,
      setSynthConfig, getSynthConfig: () => Object.assign({}, state.synth),
      saveProjectFile, handleFiles, openProjectFromPath, diskAutosaveNow, scheduleDiskSave, diskInfo: () => Object.assign({}, diskInfo, { projectId }), getProjectId: () => projectId,
      isTauri, invokeTauri, nativePick, nativeSaveDialog, nativeSaveLink, nativeReveal, handlePaths, handleDropPaths, handleDroppedFiles, uploadAudioPath, importMidiFromPath, addAudioFromTool,
      AUDIO_OPS, AUDIO_OP_CATS, CC_TARGETS, CC_DEFAULT_MAP, setChannels, splitChannels, applyControlTarget,
      genChorusVoices, normChorus, normCanon, canonParts, normSegments, normPos, regenChorusVoices, addSegmentAtPlayhead, vocalPreviewLayers,
      startAudioOp, runAudioOp, applyAudioFxChain, synthVocalDialog, synthVocalToAsset,
      quickAudioEdit, splitAudioCurrentAtPlayhead, splitAudioTrackAtPlayhead, audioSelRange, audioClipOf,
      startFfOp, runFfOp, runFfAnalyze, ffExportDialog, downloadFfAnImage, ensureFfCatalog, ffOpSpec, ffAnSpec, ffAnResultHtml, hwDevHtml, setEngineDevice, syncFfMenus, FF_EQ_PRESETS,
      togglePause, toggleLoop, goToEnd, toggleAudioRecord, stopAudioRecord, toggleMicMonitor, playTestTone, micState,
      toggleMetronome, metroDebugState, metroStart, metroStop, armRecording, cancelCountIn, syncMetronomeUI, savePrefs,
      recordBars, recordEndBeat, renderRecProgress,
      openAudioSetup, openShareDialog, getEffects, generateDialog, getGenerator, applyWaveEdit, drawAudioPeaks, updateWaveInfo,
      zoomFitAll, zoomToSelection, zoomToggle, fitSelWidth, fitSelHeight, zoomBy,
      moveActiveTrack, renameTrackDialog, alignTrackToPlayhead, selectTrackByStep,
      selectNotesBy, selectRangeDialog, storeSelection, recallSelection, setAudioSel,
      bindAudBar, bindWaveEditor, syncAudioUI, startMeterLoop, activeTrack, activeVocal, selectedNotes,
      openSettingsCenter, applySettingsPane, rerenderSettingsPane, applyLocaleUI, cycleLocale, applyTheme,
      SHORTCUT_DEFS, SHORTCUT_GROUPS, KEYBIND_KEY, keybinds, keysOf, loadKeybinds, saveKeybinds, resetKeybinds,
      comboFromEvent, comboValid, comboLabel, findShortcut, comboOwner, dispatchShortcut, shortcutHelpRows, renderShortcutHelpRows,
      auditEvent, refreshAuditPane, renderDiagReport, settingsShortcutsHtml, settingsAuditHtml, settingsDiagnosticsHtml,
      bootStep, bootFinish, bootState, BOOT_STEPS, bootSequence, fetchPluginDiag, applyWorkspace, WORKSPACES,
      fmtTimecode, cycleTimeFormat, TIME_FORMATS, snapVal, syncSnapUI, toggleSnap, setSnapUnit, updateVMeter,
      openPluginManager, renderPluginManager, pluginManagerHtml, pmDiag,
      SETTINGS_TABS, ACCENT_LIST,
      htmlAgent, bindAgentPanel, sendAgentMessage, applyAgentActions, buildAgentContext, AGENT_SYSTEM_PROMPT, AGENT_QUICK,
      runAgentLocalDemo, refreshAgentConfig, humanizeActiveTrack, createHarmonyTrack, createAutoAccompaniment, showProjectStats,
      agentNoteName, I18n: window.I18n,
      MENUS, FX_MENU,
      STYLES, STYLE_MAP, SUSTAIN_LABELS, SLIDE_LABELS, GRACE_KIND_LABELS, YI_VOWEL_LABELS, noteTechLabels,
      normStyle, normSustain, normGrace, normRun, normSlide, normYi, noteTech, hasTech, setLaneH, resetLayoutSizes, applyLayoutSizes, bindSplitters, bindWindowResize,
    };

    // Tauri 桌面端（v2.tauri.org.cn）：文件关联 / 单实例 / 命令行参数传入的 .psproj → 打开工程
    if (isTauri) {
      const takeArg = async () => {
        try {
          const p = await invokeTauri('take_project_arg');
          if (p) { const ok = await openProjectFromPath(p); if (ok) setStatus('已打开工程：' + state.title); }
        } catch (e) { /* noop */ }
      };
      takeArg();
      try { if (TAURI.event && TAURI.event.listen) TAURI.event.listen('ps://open-project', () => setTimeout(takeArg, 150)); } catch (e) { /* noop */ }
    }

    syncAudioUI();
    startMeterLoop();
    await bootSequence();
    refreshHealth(false);
    if (!state.hasProject) refreshWelcomeDisk();
    if (!state.library.plugins.length) refreshPlugins();
    setInterval(() => { if (!healthOk) refreshHealth(false); }, 4000);
    if (state.hasProject) setStatus('就绪 · 空格播放 / Ctrl+Enter 合成 / 左侧切换面板');
    else setStatus(ts('欢迎使用 PillowSinger Studio · 新建或打开工程开始'));
    console.log('[PillowSinger] v0.13.0 UI ready');
  }

  const bootRun = () => { init().catch((e) => { console.error('[PillowSinger] init failed', e); try { bootFinish(true); } catch (err) { /* noop */ } }); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootRun);
  else bootRun();
})();
