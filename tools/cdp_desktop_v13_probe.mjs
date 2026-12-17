// 桌面端 v0.13 功能探针：在已启动的 pillowsinger-studio.exe（调试端口 9335）里验证
// 日志审计 / 工作检查 / 快捷键自定义三块功能。
// 用法：PS_DESKTOP_CDP=9335 node tools/cdp_desktop_v13_probe.mjs
const PORT = process.env.PS_DESKTOP_CDP || '9335';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getTargets() {
  const r = await fetch(`http://127.0.0.1:${PORT}/json`);
  return await r.json();
}
let page = null;
for (let i = 0; i < 40 && !page; i++) {
  try {
    const ts = await getTargets();
    page = ts.find((t) => t.type === 'page' && /127\.0\.0\.1:7865/.test(t.url || '')) || null;
  } catch (e) { /* waiting */ }
  if (!page) await sleep(500);
}
if (!page) { console.error('未找到桌面 WebView2 页面'); process.exit(2); }

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
let seq = 0; const pending = new Map();
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const p = pending.get(m.id); pending.delete(m.id);
    m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result);
  }
});
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params }));
});
async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error('eval: ' + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text));
  return r.result.value;
}

let pass = 0, fail = 0;
const check = (name, cond, detail = '') => {
  if (cond) { pass++; console.log('PASS  ' + name); }
  else { fail++; console.log('FAIL  ' + name + '  ' + String(detail).slice(0, 400)); }
};

for (let i = 0; i < 40; i++) {
  const ready = await evaluate(`(async () => { try { return !!(window.__PillowSinger && window.__PillowSinger.state.library.health && window.__PillowSinger.state.library.health.version); } catch (e) { return false; } })()`);
  if (ready) break;
  await sleep(500);
}

// 探针可重复运行：先回到干净的欢迎页，避免上一轮遗留工程影响首项断言
await evaluate(`(async () => { const P = window.__PillowSinger; P.closeProject(); P.enterWelcome(); await new Promise(r => setTimeout(r, 300)); return true; })()`);
const info = await evaluate(`(() => { const P = window.__PillowSinger; const h = P.state.library.health || {}; return {
  version: h.version, tauri: !!P.isTauri, v13: !!(h.features && h.features.auditLog && h.features.workCheck && h.features.keybindings),
  defs: P.SHORTCUT_DEFS.length, welcome: !document.querySelector('#welcome').classList.contains('hidden'),
  verText: (document.querySelector('.wl-ver') || {}).textContent || '',
}; })()`);
check('桌面端 v0.13：Tauri 外壳内版本 0.13.0、features 齐备、28 动作快捷键表加载、默认停在欢迎页',
  info.version === '0.13.0' && info.tauri && info.v13 && info.defs === 28 && info.welcome && info.verText === 'v0.13.0', JSON.stringify(info));

const panels = await evaluate(`(async () => { const P = window.__PillowSinger; const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  P.openSettingsCenter('shortcuts'); await sleep(300);
  const a = { rows: document.querySelectorAll('#setPane [data-kb-row]').length, tabs: document.querySelectorAll('#setNav [data-stab]').length };
  document.querySelector('#setNav [data-stab="diagnostics"]').click(); await sleep(2200);
  const b = { rows: document.querySelectorAll('#diagList .diag-row').length, sum: (document.querySelector('#diagSummary') || {}).textContent || '' };
  document.querySelector('#setNav [data-stab="audit"]').click(); await sleep(700);
  const c = { rows: document.querySelectorAll('#auditList .audit-row').length, filters: !!document.querySelector('#auditQ') };
  document.querySelector('#modalRoot').classList.add('hidden');
  return { a, b, c }; })()`);
check('桌面端 v0.13：设置中心 12 标签 / 28 行快捷键清单，工作检查 11 项完成，审计面板可查询且有筛选框',
  panels.a.rows === 28 && panels.a.tabs === 12 && panels.b.rows >= 11 && /检查完成/.test(panels.b.sum)
  && panels.c.rows >= 1 && panels.c.filters, JSON.stringify(panels));

const kbd = await evaluate(`(async () => { const P = window.__PillowSinger; const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  P.openSettingsCenter('shortcuts'); await sleep(250);
  const cap = document.querySelector('[data-kb-id="toolPencil"][data-kb-index="0"]'); cap.click(); await sleep(80);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', bubbles: true })); await sleep(240);
  const keys = P.keysOf('toolPencil'); const stored = JSON.parse(localStorage.getItem(P.KEYBIND_KEY) || '{}').toolPencil;
  document.querySelector('#modalRoot').classList.add('hidden'); P.resetKeybinds('toolPencil');
  return { keys, stored }; })()`);
check('桌面端 v0.13：录制式改键真实写入并持久化（画笔工具改为 K），可恢复默认',
  kbd.keys.join(',') === 'K' && kbd.stored.join(',') === 'K', JSON.stringify(kbd));

const tts = await evaluate(`(async () => { const P = window.__PillowSinger, sl = (ms) => new Promise(r => setTimeout(r, ms));
  const h = (P.state.library.health || {}); const r = await P.apiGet('/api/tts');
  P.openSettingsCenter('engine'); await sl(500);
  const ui = { engine: !!document.getElementById('setTtsEngine'), ref: !!document.getElementById('setTtsRef'),
    acts: [...document.querySelectorAll('#setPane [data-set-act]')].map(b => b.dataset.setAct) };
  document.querySelector('#modalRoot').classList.add('hidden');
  return { feature: !!(h.features && h.features.localTTS), health: h.tts || null, cfg: !!r.config,
    voices: (r.voices || []).length, ui }; })()`);
check('桌面端 · 本地 TTS：features 标记 / 健康摘要 / 配置接口 / 设置面板控件齐备',
  tts.feature && !!tts.health && tts.cfg && tts.voices >= 4 && tts.ui.engine && tts.ui.ref &&
  ['tts-start', 'tts-probe', 'tts-test'].every(a => tts.ui.acts.includes(a)), JSON.stringify(tts));

const sustain = await evaluate(`(async () => { const P = window.__PillowSinger, sl = (ms) => new Promise(r => setTimeout(r, ms));
  P.openWelcomeTemplate('demo'); await sl(600);
  P.app.noteOn(60, 100); const on = P.liveNotes().length;
  await sl(700); const held = P.liveNotes();
  P.app.noteOff(60); await sl(280); const off = P.liveNotes().length;
  P.closeProject(); await sl(250);
  return { on, held: held.length, pitch: held[0] && held[0].pitch, gain: held[0] && held[0].gain, off }; })()`);
check('桌面端 · 琴键长按持续发声：按下建音、0.7 秒仍在响、松键释放，关工程无粘音',
  sustain.on === 1 && sustain.held === 1 && sustain.pitch === 60 && sustain.gain > 0.12 && sustain.off === 0, JSON.stringify(sustain));

const ctxMenu = await evaluate(`(() => { const P = window.__PillowSinger;
  const hasRoot = !!document.querySelector('#ctxMenu');
  const api = { open: typeof P.openCtxMenu, close: typeof P.closeCtxMenu, act: typeof P.recentFileAction, write: typeof P.writeRecentList };
  P.enterWelcome();
  const doc = { title: '桌面右键探针', bpm: 88, projectId: 'ctxdesk1', tracks: [{ id:'v1', kind:'vocal', name:'人声', notes:[] }] };
  const list = P.loadRecentList().filter(x => x.projectId !== 'ctxdesk1');
  list.unshift({ projectId:'ctxdesk1', title:'桌面右键探针', bpm:88, trackCount:1, noteCount:0, updated:Date.now(),
    filePath:'E:/PillowSinger/README_PillowSinger.md', doc });
  P.writeRecentList(list); P.renderWelcome();
  const item = document.querySelector('[data-recent-id="ctxdesk1"]');
  const rect = item && item.getBoundingClientRect();
  P.openCtxMenu(rect ? rect.left + 40 : 100, rect ? rect.top + 12 : 100, list[0]);
  const m = document.querySelector('#ctxMenu');
  const items = m ? [...m.querySelectorAll('[data-ctx]')].map(b => ({ id:b.dataset.ctx, dis:b.disabled })) : [];
  const reveal = items.find(x => x.id === 'reveal');
  const del = items.find(x => x.id === 'delete');
  P.closeCtxMenu(); P.writeRecentList([]); P.renderWelcome();
  return { hasRoot, api, count: items.length, revealEnabled: reveal && !reveal.dis, delEnabled: del && !del.dis,
    badge: !!item && !!item.querySelector('.wl-badge.file'), hidden: m && m.classList.contains('hidden') }; })()`);
check('桌面端 · 最近工程右键菜单：菜单根节点 / 6 项动作 / 桌面端「显示目录」「删除文件」可用 / 磁盘文件标记 / 接口齐备',
  ctxMenu.hasRoot && ctxMenu.count === 6 && ctxMenu.revealEnabled && ctxMenu.delEnabled && ctxMenu.badge && ctxMenu.hidden
  && ['open','close','act','write'].every(k => ctxMenu.api[k] === 'function'), JSON.stringify(ctxMenu));

const demoSongs = await evaluate(`(() => { const P = window.__PillowSinger; P.enterWelcome(); P.openWelcomeTemplate('nightline'); const t = P.state.tracks[0];
  const r = { songs: P.DEMO_SONGS.length, tpls: P.WELCOME_TEMPLATES.length, dom: document.querySelectorAll('#welcome [data-welcome-tpl]').length,
    n: t.notes.length, bpm: P.state.bpm, title: P.state.title, names: P.DEMO_SONGS.map(s => s.name) }; P.closeProject(); return r; })()`);
check('桌面端 · 原创示例曲：欢迎页 7 个模板（4 首自编曲在列），Tauri 外壳内可打开《夜航线》（48 音符 / 88 BPM）',
  demoSongs.songs === 4 && demoSongs.tpls === 7 && demoSongs.dom === 7 && demoSongs.n === 48 && demoSongs.bpm === 88 && demoSongs.title.includes('夜航线'), JSON.stringify(demoSongs));

const synthDesk = await evaluate(`(() => { const P = window.__PillowSinger; P.setSide('midi');
  const r = { sliders: document.querySelectorAll('#sideBody [data-synth]').length, wave: (document.querySelector('#synthWave') || {}).value || '' };
  P.setSynthConfig({ wave: 'square', cutoff: 2200 }); r.applied = AudioEngine.getSynth();
  P.setSynthConfig({ wave: 'triangle', cutoff: 5200 }); return r; })()`);
check('桌面端 · 试听合成器：MIDI 面板 9 个控件，波形 / 亮度参数即时作用于 Web Audio 引擎',
  synthDesk.sliders === 9 && synthDesk.wave === 'triangle' && synthDesk.applied.wave === 'square' && synthDesk.applied.cutoff === 2200, JSON.stringify(synthDesk));

const monoDesk = await evaluate(`(() => { const P = window.__PillowSinger;
  P.createNewProject({ template: 'blank', title: '桌面单声部' });
  P.app.addNote({ start: 0, dur: 3, pitch: 60, lyric: '一' });
  P.app.addNote({ start: 1, dur: 1, pitch: 64, lyric: '二' });
  const ns = P.app.notes().slice().sort((a, b) => a.start - b.start);
  let overlap = 0; for (let i = 1; i < ns.length; i++) if (ns[i].start < ns[i - 1].start + ns[i - 1].dur - 1e-6) overlap++;
  const r = { n: ns.length, overlap, menu: !!document.querySelector('#rollMenu'),
    api: [typeof P.app.openRollMenu, typeof P.autoBreathBeats, typeof P.setBreathAt, typeof P.splitNoteAtBeat],
    markToggle: !!document.querySelector('#chkShowMarks') };
  P.closeProject(); return r; })()`);
check('桌面端 · v0.13.2 单声部覆盖 / 卷帘右键菜单 / 换气标记：重叠音符被切分且无叠加，菜单与接口齐备',
  monoDesk.n === 3 && monoDesk.overlap === 0 && monoDesk.menu && monoDesk.markToggle && monoDesk.api.every((x) => x === 'function'), JSON.stringify(monoDesk));

const ctxAny = await evaluate(`(async () => { const P = window.__PillowSinger;
  P.createNewProject({ template: 'blank', title: '桌面全局右键探针' });
  await new Promise(r => setTimeout(r, 400));
  const row = document.querySelector('#arrRows .arr-row');
  const side = document.querySelector('#sidePane');
  const b1 = row ? P.buildAppCtx({ target: row, clientX: 420, clientY: 320 }) : { rows: [] };
  const b2 = P.buildAppCtx({ target: side, clientX: 180, clientY: 300 });
  return { root: !!document.querySelector('#appMenu'), api: typeof P.openAppMenu,
    track: b1.rows.map(r => r[0]), side: b2.rows.map(r => r[0]) }; })()`);
check('桌面端 · v0.13.3 全局右键：编排区轨道 / 侧栏菜单在 Tauri 外壳内可用，浏览器默认菜单被接管',
  ctxAny.root && ctxAny.api === 'function'
  && ['ctx-track-info', 'dup-track', 'del-track', 'track-mute'].every((id) => ctxAny.track.includes(id))
  && ['side-midi', 'side-audio', 'diagnostics'].every((id) => ctxAny.side.includes(id)), JSON.stringify(ctxAny));

const metroDesk = await evaluate(`(() => { const P = window.__PillowSinger;
  const r = { btn: !!document.querySelector('#btnMetronome'), rec: !!document.querySelector('#recCount'),
    api: [typeof P.toggleMetronome, typeof P.armRecording, typeof P.cancelCountIn, typeof P.metroDebugState],
    click: typeof AudioEngine.metroClick };
  const before = P.metroDebugState().on; P.toggleMetronome(true); r.on = P.metroDebugState().on; P.toggleMetronome(before);
  return r; })()`);
check('桌面端 · v0.13.4 节拍器与录制倒数：Tauri 外壳内按钮 / 倒数提示 / 点击声接口可用',
  metroDesk.btn && metroDesk.rec && metroDesk.on === true && metroDesk.click === 'function'
  && metroDesk.api.every((x) => x === 'function'), JSON.stringify(metroDesk));

const recModeDesk = await evaluate(`(() => { const P = window.__PillowSinger;
  const prog = document.querySelector('#recProgress');
  const before = { mode: P.prefs.recMode, bars: P.prefs.recBars };
  P.prefs.recMode = 'bars'; P.prefs.recBars = 4;
  const end = P.recordEndBeat(10);
  P.prefs.recMode = before.mode; P.prefs.recBars = before.bars;
  return { prog: !!prog, api: [typeof P.recordBars, typeof P.recordEndBeat, typeof P.renderRecProgress], end }; })()`);
check('桌面端 · v0.13.5 录制模式：Tauri 外壳内进度条 / 模式接口可用，按小节结束拍正确',
  recModeDesk.prog && recModeDesk.api.every((x) => x === 'function') && Math.abs(recModeDesk.end - 26) < 0.01, JSON.stringify(recModeDesk));

console.log(`\n==== 桌面 v0.13 探针：通过 ${pass} / ${pass + fail} ====`);
ws.close();
process.exit(fail ? 1 : 0);
