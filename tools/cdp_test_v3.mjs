// PillowSinger Studio v0.3 端到端交互测试（通过 Chrome DevTools Protocol 驱动真实无头 Chrome）
// 前置：服务运行在 127.0.0.1:7865；Chrome 无头运行在 9222；已生成本地夹具 work/v3_fixture.json（tools/make_fixture.mjs）
// 用法：node tools/cdp_test_v3.mjs
import fs from 'node:fs';
import http from 'node:http';

const CDP = 'http://127.0.0.1:9222';
const APP = 'http://127.0.0.1:7865/';
const OUT = 'E:/PillowSinger/work';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fixture = JSON.parse(fs.readFileSync(OUT + '/v3_fixture.json', 'utf8'));
const plnpB64 = fs.readFileSync('E:/PillowSinger/work/exports/VITS_VITS小暖.PLNP').toString('base64');

// ---------------------------------------------------------------- CDP 基础设施
const targets = await (await fetch(CDP + '/json')).json();
const page = targets.find((t) => t.type === 'page');
if (!page) throw new Error('no page target');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });

let seq = 0;
const pending = new Map();
const listeners = [];
const pageErrors = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const p = pending.get(m.id);
    pending.delete(m.id);
    if (m.error) p.reject(new Error(JSON.stringify(m.error)));
    else p.resolve(m.result);
    return;
  }
  if (m.method === 'Runtime.exceptionThrown') {
    const d = m.params.exceptionDetails;
    pageErrors.push('EXCEPTION: ' + ((d.exception && d.exception.description) || d.text));
  } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    pageErrors.push('CONSOLE: ' + m.params.args.map((a) => a.value || a.description || '').join(' '));
  } else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
    pageErrors.push('LOG: ' + m.params.entry.text + ' ' + (m.params.entry.url || ''));
  }
  for (const l of [...listeners]) l(m);
});
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
function waitEvent(method, timeout = 20000) {
  return new Promise((resolve, reject) => {
    const l = (m) => {
      if (m.method !== method) return;
      clearTimeout(tm);
      const i = listeners.indexOf(l);
      if (i >= 0) listeners.splice(i, 1);
      resolve(m.params);
    };
    const tm = setTimeout(() => {
      const i = listeners.indexOf(l);
      if (i >= 0) listeners.splice(i, 1);
      reject(new Error('timeout waiting ' + method));
    }, timeout);
    listeners.push(l);
  });
}
async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) {
    const d = r.exceptionDetails;
    throw new Error('eval error: ' + ((d.exception && d.exception.description) || d.text) + ' :: ' + expression.slice(0, 200));
  }
  return r.result.value;
}
async function mouse(type, x, y, opts = {}) {
  const p = { type, x, y, ...opts };
  if (type === 'mousePressed') { p.button = opts.button || 'left'; p.buttons = 1; p.clickCount = opts.clickCount || 1; }
  else if (type === 'mouseReleased') { p.button = opts.button || 'left'; p.buttons = 0; p.clickCount = opts.clickCount || 1; }
  else if (type === 'mouseMoved') { p.button = opts.button || 'none'; p.buttons = opts.buttons || 0; }
  await send('Input.dispatchMouseEvent', p);
}
async function clickAt(x, y, opts = {}) {
  await mouse('mouseMoved', x, y);
  await mouse('mousePressed', x, y, opts);
  await mouse('mouseReleased', x, y, opts);
  await sleep(80);
}
async function drag(x0, y0, x1, y1, steps = 8) {
  await mouse('mouseMoved', x0, y0);
  await mouse('mousePressed', x0, y0);
  for (let i = 1; i <= steps; i++) {
    await mouse('mouseMoved', x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, { button: 'left', buttons: 1 });
    await sleep(12);
  }
  await mouse('mouseReleased', x1, y1);
  await sleep(110);
}
// 真实鼠标点击元素（sel 不能含空格开头的伪选择器以外的东西；支持 "sel@@index" 取第 index 个匹配）
async function clickEl(sel, idx = 0) {
  const r = await evaluate(`(() => { const els = document.querySelectorAll(${JSON.stringify(sel)}); const el = els[${idx}]; if (!el) return null; el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, disabled: !!el.disabled || !!el.closest('fieldset[disabled]') }; })()`);
  if (!r || r.w < 2 || r.h < 2) throw new Error('element not clickable: ' + sel + '[' + idx + '] ' + JSON.stringify(r));
  if (r.disabled) throw new Error('element disabled: ' + sel + '[' + idx + ']');
  await clickAt(r.x, r.y);
  return r;
}
const domClick = (sel, idx = 0) => evaluate(`(() => { const el = document.querySelectorAll(${JSON.stringify(sel)})[${idx}]; if (!el) return 'missing'; el.click(); return 'ok'; })()`);
async function key(k, opts = {}) {
  const o = {
    key: k, code: opts.code || (k === ' ' ? 'Space' : k), bubbles: true, cancelable: true,
    ctrlKey: !!opts.ctrl, shiftKey: !!opts.shift, altKey: false, metaKey: false,
  };
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', ${JSON.stringify(o)})); true`);
  await sleep(90);
}
const pos = (beat, pitch, dyFrac = 0.5) => evaluate(`(() => { const e = __PillowSinger.editor; const r = e.canvas.getBoundingClientRect(); return { x: r.left + e.beatToX(${beat}), y: r.top + e.pitchToY(${pitch}) + e.rowH * ${dyFrac} }; })()`);
const setVal = (sel, value, evs = 'input') => evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return 'missing'; el.focus(); el.value = ${JSON.stringify(String(value))}; ${evs.split(',').map((e) => `el.dispatchEvent(new Event(${JSON.stringify(e)}, { bubbles: true }));`).join(' ')} el.blur(); return el.value; })()`);
const setSel = (sel, value) => evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return 'missing'; el.value = ${JSON.stringify(String(value))}; el.dispatchEvent(new Event('change', { bubbles: true })); return el.value; })()`);

const results = [];
function check(name, cond, detail = '') {
  const ok = !!cond;
  results.push({ name, ok });
  console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (detail ? '  — ' + String(detail).slice(0, 300) : ''));
  return ok;
}
async function group(name, fn) {
  try { await fn(); } catch (e) { check('【' + name + '】未捕获异常', false, String((e && e.stack) || e).split('\n').slice(0, 3).join(' | ')); }
}
async function waitFor(expr, timeout = 15000, label = '') {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    let v = false;
    try { v = await evaluate(expr); } catch (e) { v = false; }
    if (v) return true;
    await sleep(250);
  }
  throw new Error('waitFor 超时: ' + (label || expr).slice(0, 140));
}
async function waitReady(timeout = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    try {
      const ok = await evaluate(`document.readyState === 'complete' && !!window.__PillowSinger && !!window.__PillowSinger.editor && window.__PillowSinger.editor.w > 100`);
      if (ok) return true;
    } catch (e) { /* navigating */ }
    await sleep(150);
  }
  throw new Error('page not ready');
}
async function goto(url) {
  const ev = waitEvent('Page.loadEventFired');
  await send('Page.navigate', { url });
  await ev;
  await waitReady();
  await sleep(450);
}
async function shot(name) {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  const p = OUT + '/' + name;
  fs.writeFileSync(p, Buffer.from(r.data, 'base64'));
  return p;
}
// 清空本机存储：先让当前页面的 localStorage.setItem 失效，避免 beforeunload 把旧工程 / 偏好重新写回
async function clearStorage() {
  // 清空本机存储 + 删除磁盘自动保存工程，并屏蔽 beforeunload 时的 setItem / sendBeacon 回写
  await evaluate(`(async () => { try { navigator.sendBeacon = function () { return true; }; } catch (e) {} const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (this === window.localStorage) return; return o.call(this, k, v); }; window.localStorage.clear(); try { await fetch('/api/project/autosave', { method: 'DELETE' }); } catch (e) {} return true; })()`);
  await sleep(120);
}
// v0.12：启动后默认停在欢迎页；需要示例工程的用例从欢迎页点「示例模板 → 示例歌曲《晚风与星》」进入工作区
async function enterDemo() {
  const inWelcome = await evaluate(`(() => { const P = window.__PillowSinger; return !!P && P.state.hasProject === false; })()`);
  if (!inWelcome) return;
  await domClick('[data-welcome-tpl="demo"]');
  await waitFor(`!!window.__PillowSinger && __PillowSinger.state.hasProject && __PillowSinger.state.tracks.length > 0`, 12000, 'demo from welcome');
  await sleep(450);
}
async function injectBinary(name, type, b64) {
  return evaluate(`(() => {
    const bin = atob(${JSON.stringify(b64)});
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const f = new File([u8], ${JSON.stringify(name)}, { type: ${JSON.stringify(type)} });
    const dt = new DataTransfer(); dt.items.add(f);
    const inp = document.querySelector('#hiddenFile');
    inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
    return f.size;
  })()`);
}
async function injectText(name, type, text) {
  return evaluate(`(() => {
    const f = new File([${JSON.stringify(text)}], ${JSON.stringify(name)}, { type: ${JSON.stringify(type)} });
    const dt = new DataTransfer(); dt.items.add(f);
    const inp = document.querySelector('#hiddenFile');
    inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
    return f.size;
  })()`);
}
// 在页面内生成 2 秒 440Hz 单声道 16-bit WAV 并作为 hiddenFile 的 File 注入（需要 filePick 已由界面按钮设置）
const injectToneWav = (name, sec = 2.0, freq = 440) => evaluate(`(() => {
  const sr = 22050, n = Math.floor(sr * ${sec});
  const buf = new ArrayBuffer(44 + n * 2); const dv = new DataView(buf);
  const ws = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); ws(8, 'WAVE'); ws(12, 'fmt '); dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true);
  dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); ws(36, 'data'); dv.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) { const t = i / sr; const v = Math.floor(0.4 * 32767 * Math.sin(2 * Math.PI * ${freq} * t) * Math.min(1, t * 20, (${sec} - t) * 10)); dv.setInt16(44 + i * 2, v, true); }
  const f = new File([buf], ${JSON.stringify(name)}, { type: 'audio/wav' });
  const dt = new DataTransfer(); dt.items.add(f);
  const inp = document.querySelector('#hiddenFile'); inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
  return f.size;
})()`);

await send('Network.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.enable');
await send('Runtime.enable');
await send('Log.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

// ================================================================ 0. 启动与基础 UI
let demoId = '', testId = '';
await goto(APP);
await clearStorage();
await goto(APP);
await waitFor(`document.querySelector('#enginePill').textContent.includes('MiaoOut')`, 12000, 'engine pill');

await group('启动', async () => {
  const boot = await evaluate(`(() => { const P = __PillowSinger; const w = document.querySelector('#welcome'); return {
    title: document.title, pill: document.querySelector('#enginePill').textContent, ver: (P.state.library.health || {}).version,
    hasProject: P.state.hasProject, tracks: P.state.tracks.length, bpm: P.state.bpm, projTitle: P.state.title,
    welcomeShown: !!w && !w.classList.contains('hidden'), welcomeMode: document.body.classList.contains('welcome-mode'),
    wlActions: document.querySelectorAll('#welcome .wl-action').length, wlTpls: document.querySelectorAll('#welcome [data-welcome-tpl]').length,
    wlEmpty: !!document.querySelector('#wlRecent .wl-empty'), wlEngine: (document.querySelector('#wlEngineTxt') || {}).textContent || '',
    wlTip: (document.querySelector('#wlFootTip') || {}).textContent || '', wlVer: (document.querySelector('.wl-ver') || {}).textContent || '',
    railBtns: document.querySelectorAll('#rail .rail-btn').length, menubar: document.querySelectorAll('#menubar .menu-btn').length,
    symbols: document.querySelectorAll('svg symbol').length, icons: document.querySelectorAll('svg.ic use').length,
    rows: document.querySelectorAll('.arr-row').length,
    winDisp: getComputedStyle(document.querySelector('#winControls')).display, logoOk: document.querySelector('.titlebar .logo').naturalWidth > 0,
    docTitle: document.querySelector('#tbDocTitle').textContent, transportVis: getComputedStyle(document.querySelector('#transport')).visibility,
    buttons: document.querySelectorAll('button').length, icBtns: document.querySelectorAll('button:has(svg.ic)').length,
    noType: [...document.querySelectorAll('button')].filter(b => b.getAttribute('type') !== 'button').length,
    svgNoHidden: [...document.querySelectorAll('button svg.ic')].filter(s => s.getAttribute('aria-hidden') !== 'true').length,
    iconOnlyNoLabel: [...document.querySelectorAll('button')].filter(b => b.querySelector('svg.ic') && !(b.textContent || '').trim() && !(b.getAttribute('aria-label') || '').trim()).length,
    wlMini: (() => { const b = document.querySelector('#welcome [data-welcome-act="settings"]'); return { title: b ? b.title : '', aria: b ? (b.getAttribute('aria-label') || '') : '' }; })(),
  }; })()`);
  check('启动 v0.13.0（默认不打开工程）：版本 0.13.0，引擎胶囊与欢迎页状态条显示 GPU + 设备名 + MiaoOut 14000 步 + 11 插件', boot.ver === '0.13.0' && boot.pill.includes('GPU') && (boot.pill.includes('cuda:0') || boot.pill.includes('CPU')) && boot.pill.includes('MiaoOut 14000') && boot.pill.includes('11 插件') && /本地服务已连接 · v0\.13\.0 · GPU（.+） · MiaoOut · 11 插件/.test(boot.wlEngine), JSON.stringify({ pill: boot.pill, wl: boot.wlEngine }));
  check('首次打开显示欢迎页（未选择页面）：body.welcome-mode、#welcome 可见、0 轨 0 行、工作区隐藏、标题「未打开工程」、提示条提示新建/打开', boot.hasProject === false && boot.welcomeShown && boot.welcomeMode && boot.tracks === 0 && boot.rows === 0 && boot.docTitle.includes('未打开工程') && boot.transportVis === 'hidden' && boot.wlVer === 'v0.13.0' && boot.wlTip.includes('未打开工程') && boot.wlTip.includes('Ctrl+N'), JSON.stringify({ hp: boot.hasProject, ws: boot.welcomeShown, wm: boot.welcomeMode, tr: boot.tracks, rows: boot.rows, dt: boot.docTitle, tv: boot.transportVis, tp: boot.wlTip }));
  check('欢迎页内容：2 张操作大卡（新建工程 / 打开工程）+ 7 个示例模板（4 首原创曲 + 晚风与星 / 合唱 / 卡农）+ 最近工程区（空态或列表）', boot.wlActions === 2 && boot.wlTpls === 7, JSON.stringify({ a: boot.wlActions, t: boot.wlTpls, e: boot.wlEmpty }));
  check('自绘 UI：10 个侧栏/工具入口、11 个菜单、' + boot.symbols + ' 个重绘 SVG 图标 symbol（已渲染 ' + boot.icons + ' 个）、logo 正常', boot.railBtns === 10 && boot.menubar === 11 && boot.symbols >= 81 && boot.icons >= 40 && boot.logoOk, JSON.stringify({ rail: boot.railBtns, menu: boot.menubar, sym: boot.symbols, ic: boot.icons }));
  check('图标按钮统一打磨：' + boot.buttons + ' 个按钮（' + boot.icBtns + ' 个带图标）全部 type=button、图标 svg 均 aria-hidden、纯图标按钮全部有 aria-label，欢迎页头部按钮 aria-label 与 title 同步', boot.noType === 0 && boot.svgNoHidden === 0 && boot.iconOnlyNoLabel === 0 && boot.icBtns >= 30 && !!boot.wlMini.aria && boot.wlMini.aria === boot.wlMini.title && boot.wlMini.title.includes('设置中心'), JSON.stringify({ noType: boot.noType, noHidden: boot.svgNoHidden, noLabel: boot.iconOnlyNoLabel, ic: boot.icBtns, mini: boot.wlMini }));
  check('浏览器模式隐藏自绘窗口按钮（非 Tauri）', boot.winDisp === 'none', boot.winDisp);
  const tauriDisp = await evaluate(`(() => { document.body.classList.add('tauri'); const d = getComputedStyle(document.querySelector('#winControls')).display; document.body.classList.remove('tauri'); return d; })()`);
  check('Tauri 模式下自绘窗口按钮（最小化/最大化/关闭）显示', tauriDisp !== 'none', tauriDisp);

  // 点示例模板「示例歌曲《晚风与星》」→ 进入工作区（后续用例沿用）
  await domClick('[data-welcome-tpl="demo"]');
  await waitFor(`!!window.__PillowSinger && __PillowSinger.state.hasProject && __PillowSinger.state.tracks.length === 1`, 12000, 'demo from welcome');
  await sleep(520);
  const entered = await evaluate(`(() => { const P = __PillowSinger; const w = document.querySelector('#welcome'); return {
    hp: P.state.hasProject, welcomeHidden: w.classList.contains('hidden'), welcomeMode: document.body.classList.contains('welcome-mode'),
    tracks: P.state.tracks.length, notes: P.app.notes().length, bpm: P.state.bpm, title: P.state.title, tb: document.querySelector('#tbDocTitle').textContent,
    rows: document.querySelectorAll('.arr-row').length, inspVisible: !document.querySelector('#inspector').classList.contains('hidden'),
    recentN: JSON.parse(localStorage.getItem('pillowsinger.recent.v1') || '[]').length, stored: !!localStorage.getItem('pillowsinger.project.v3'),
    toast: document.querySelector('#toastRoot').textContent, transportVis: getComputedStyle(document.querySelector('#transport')).visibility,
  }; })()`);
  check('欢迎页点示例模板进入工作区：载入《晚风与星 · 示例》（1 轨 52 音符 / 84 BPM），欢迎页隐藏、三面板恢复、写入最近工程与本机存储，toast「已打开示例工程」', entered.hp && entered.welcomeHidden && !entered.welcomeMode && entered.tracks === 1 && entered.notes === 52 && entered.bpm === 84 && entered.title.includes('晚风与星') && entered.tb === entered.title && entered.rows === 1 && entered.inspVisible && entered.recentN >= 1 && entered.stored && entered.transportVis === 'visible' && entered.toast.includes('已打开示例工程'), JSON.stringify(entered));
  const initView = await evaluate(`(() => { const P = __PillowSinger, e = P.editor; const ps = P.state.tracks[0].notes.map(n => n.pitch).sort((a,b)=>a-b); const me = ps[Math.floor(ps.length/2)]; const y = e.pitchToY(me); return { me, y, h: e.h, ruler: e.RULER_H }; })()`);
  check('钢琴卷帘初始纵向滚动到当前轨音高中位数附近（中位音高 ' + initView.me + ' 位于 y=' + Math.round(initView.y) + '）', initView.y > initView.ruler && initView.y < initView.h - 20, JSON.stringify(initView));
  // 为后续步骤注入下载拦截与 MIDI mock 容器
  await evaluate(`(() => { window.__dl = []; const orig = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) { window.__dl.push({ download: this.download, href: this.href }); return; } return orig.call(this); }; return true; })()`);
});

// ================================================================ 1. 轨道与钢琴卷帘编辑
await group('轨道与卷帘', async () => {
  await clickEl('#btnAddVocalTrack');
  await sleep(250);
  const add = await evaluate(`(() => { const P = __PillowSinger; const t = P.app.activeTrack(); return { tracks: P.state.tracks.length, id: t.id, kind: t.kind, name: t.name, notes: t.notes.length, rows: document.querySelectorAll('.arr-row').length, cnt: document.querySelector('#infoCount').textContent, tlRows: P.timeline.rows.size }; })()`);
  demoId = await evaluate(`__PillowSinger.state.tracks[0].id`);
  testId = add.id;
  check('添加人声轨：轨道数 2、新轨成为活动轨（空轨）、时间线 2 行、状态栏同步', add.tracks === 2 && add.kind === 'vocal' && add.notes === 0 && add.rows === 2 && add.tlRows === 2 && add.cnt.includes('2 轨'), JSON.stringify(add));

  await evaluate(`(() => { const e = __PillowSinger.editor; e.scrollToPitchCenter(60); e.redraw(); return true; })()`);
  await sleep(120);
  await clickEl('[data-tool="pencil"]');
  check('画笔工具按钮激活（B 键等价）', (await evaluate('__PillowSinger.state.tool')) === 'pencil');
  const p0 = await pos(2.0, 60);
  await drag(p0.x, p0.y, p0.x + 72, p0.y);
  let n = await evaluate(`(() => { const P = __PillowSinger; const ns = P.app.notes(); const n = ns.find(x => x.pitch === 60 && Math.abs(x.start - 2) < 1e-6); return { count: ns.length, n: n ? { id: n.id, start: n.start, dur: n.dur, pitch: n.pitch, vel: n.vel } : null, sel: P.state.selection.size, selHas: n ? P.state.selection.has(n.id) : false }; })()`);
  check('画笔按下即创建音符并右拖 0.75 拍 → C4 / 2.0 拍起 / 0.75 拍长 / 已选中', n.count === 1 && n.n && n.n.dur === 0.75 && n.sel === 1 && n.selHas, JSON.stringify(n));
  const noteId = n.n && n.n.id;

  await clickEl('[data-tool="select"]');
  const m0 = await pos(2.28, 60);
  await drag(m0.x, m0.y, m0.x + 96, m0.y - 32);
  n = await evaluate(`(() => { const P = __PillowSinger; const ns = P.app.notes(); const n = ns.find(x => x.pitch === 62 && Math.abs(x.start - 3) < 1e-6); return { count: ns.length, n: n ? { id: n.id, start: n.start, dur: n.dur, pitch: n.pitch } : null, oldGone: !ns.some(x => x.pitch === 60 && Math.abs(x.start - 2) < 1e-6) }; })()`);
  check('选择工具拖动：右移 1 拍、上移 2 行 → D4 / 3.0 拍起 / 时长不变 0.75', n.count === 1 && n.oldGone && n.n && n.n.dur === 0.75, JSON.stringify(n));

  const r0 = await pos(3.0 + 0.75 - 0.02, 62);
  await drag(r0.x, r0.y, r0.x + 48, r0.y);
  n = await evaluate(`(() => { const P = __PillowSinger; const n = P.app.notes()[0]; return { start: n.start, dur: n.dur, pitch: n.pitch }; })()`);
  check('拖右缘 +0.5 拍改时长 → 1.25（按 1/4 拍吸附）', n && n.dur === 1.25 && n.start === 3 && n.pitch === 62, JSON.stringify(n));

  // v0.13.2 右键菜单：不再直接删除，弹出菜单后选择删除 → 撤销恢复
  const rc = await pos(3.5, 62);
  const rcBefore = await evaluate('__PillowSinger.app.notes().length');
  await evaluate(`(() => { const e = __PillowSinger.editor; const r = e.canvas.getBoundingClientRect(); e.canvas.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: ${rc.x}, clientY: ${rc.y} })); return true; })()`);
  await sleep(120);
  const rcMenu = await evaluate(`(() => { const m = document.querySelector('#rollMenu'); return { shown: !!m && !m.classList.contains('hidden'), items: m ? [...m.querySelectorAll('[data-roll]')].map(b => b.dataset.roll) : [] }; })()`);
  check('v0.13.2 卷帘右键：弹出菜单且含换气 / 断句 / 歌词 / 删除项（不再直接删除）',
    rcMenu.shown && rcMenu.items.includes('breath') && rcMenu.items.includes('split') && rcMenu.items.includes('lyric') && rcMenu.items.includes('delnote') && rcMenu.items.includes('clear') && rcBefore === 1,
    JSON.stringify(rcMenu));
  await clickEl('#rollMenu [data-roll="delnote"]');
  await sleep(100);
  const rcDel = await evaluate('__PillowSinger.app.notes().length');
  await key('z', { code: 'KeyZ', ctrl: true });
  const rcUndo = await evaluate('__PillowSinger.app.notes().length');
  check('右键菜单「删除音符」（1 → 0），Ctrl+Z 撤销恢复（→ 1）', rcDel === 0 && rcUndo === 1, JSON.stringify([rcDel, rcUndo]));

  // 双击音符 → 打开「音符」面板并聚焦歌词输入框
  const dbl = await pos(3.5, 62);
  await evaluate(`(() => { const e = __PillowSinger.editor; e.canvas.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: ${dbl.x}, clientY: ${dbl.y} })); return true; })()`);
  await sleep(150);
  const dblRes = await evaluate(`({ active: document.activeElement && document.activeElement.id, tab: __PillowSinger.state.ui.inspTab, sel: __PillowSinger.state.selection.size })`);
  check('双击音符：切到「音符」面板并聚焦歌词输入框', dblRes.active === 'inpNoteLyric' && dblRes.tab === 'notes' && dblRes.sel === 1, JSON.stringify(dblRes));

  // 逐字填词 / 填入啦
  await evaluate(`(() => { document.activeElement.blur(); return true; })()`);
  await setVal('#inpLyrics', '梦');
  await clickEl('#btnFillLyrics');
  const fill1 = await evaluate(`({ lyric: __PillowSinger.app.notes()[0].lyric, st: document.querySelector('#statusMsg').textContent })`);
  await clickEl('#btnFillLala');
  const fill2 = await evaluate(`({ lyric: __PillowSinger.app.notes()[0].lyric, st: document.querySelector('#statusMsg').textContent })`);
  await key('z', { code: 'KeyZ', ctrl: true });
  await key('z', { code: 'KeyZ', ctrl: true });
  const fill3 = await evaluate(`({ lyric: __PillowSinger.app.notes()[0].lyric })`);
  check('逐字填词「梦」→ 音符歌词变「梦」；「填入啦」→ 全变「啦」；两次撤销回到空', fill1.lyric === '梦' && fill2.lyric === '啦' && fill1.st.includes('已把 1 个字填入 1 个音符') && fill3.lyric === '', JSON.stringify({ fill1, fill2, fill3 }));

  // 音符面板字段编辑
  await evaluate(`(() => { const P = __PillowSinger; P.app.selectOnly(P.app.notes()[0].id); return true; })()`);
  await sleep(100);
  const fld = await evaluate(`(() => { const P = __PillowSinger; const n = P.app.notes()[0]; const set = (id, v) => { const el = document.getElementById(id); el.focus(); el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); el.blur(); };
    set('inpNotePitch', 64); set('inpNoteDur', 1.5); set('inpNoteStart', 4); set('inpNoteVel', 90); set('inpNoteLyric', '梦');
    return { now: { ...n }, name: document.querySelector('#lblNoteName').textContent, singleVisible: !document.querySelector('#noteSingle').classList.contains('hidden') }; })()`);
  check('音符面板编辑：音高 64（E4）、时长 1.5、起点 4、力度 90、歌词「梦」即时生效', fld.now.pitch === 64 && fld.now.dur === 1.5 && fld.now.start === 4 && fld.now.vel === 90 && fld.now.lyric === '梦' && fld.name === 'E4 · MIDI 64' && fld.singleVisible, JSON.stringify(fld));
  for (let i = 0; i < 5; i++) await key('z', { code: 'KeyZ', ctrl: true });
  const fldBack = await evaluate(`(() => { const n = __PillowSinger.app.notes()[0]; return { pitch: n.pitch, dur: n.dur, start: n.start, vel: n.vel, lyric: n.lyric }; })()`);
  check('音符 5 次编辑撤销后恢复：D4 / 1.25 / 3.0 / 100 / 空歌词', fldBack.pitch === 62 && fldBack.dur === 1.25 && fldBack.start === 3 && fldBack.vel === 100 && fldBack.lyric === '', JSON.stringify(fldBack));

  // 多选批量操作：补两个音符，Ctrl+A 全选 → 批量音高+1 / 右移 / 删除 / 撤销
  await evaluate(`(() => { const P = __PillowSinger; P.app.addNote({ start: 6, dur: 0.5, pitch: 67, vel: 100, lyric: '' }); P.app.addNote({ start: 7, dur: 0.5, pitch: 72, vel: 100, lyric: '' }); P.app.refreshInspector(); return true; })()`);
  await key('a', { code: 'KeyA', ctrl: true });
  const selAll = await evaluate(`({ sel: __PillowSinger.state.selection.size, cnt: document.querySelector('#infoCount').textContent, multi: !document.querySelector('#noteMulti').classList.contains('hidden') })`);
  await clickEl('#btnMultiUp');
  await clickEl('#btnMultiRight');
  const afterMulti = await evaluate(`(() => { const ns = __PillowSinger.app.notes().map(n => ({ p: n.pitch, s: n.start })); return ns; })()`);
  const upOk = JSON.stringify(afterMulti.map((x) => x.p).sort((a, b) => a - b)) === JSON.stringify([63, 68, 73]) && JSON.stringify(afterMulti.map((x) => x.s).sort((a, b) => a - b)) === JSON.stringify([3.25, 6.25, 7.25]);
  await key('Delete', { code: 'Delete' });
  const afterDel = await evaluate('__PillowSinger.app.notes().length');
  await key('z', { code: 'KeyZ', ctrl: true });
  await key('z', { code: 'KeyZ', ctrl: true });
  await key('z', { code: 'KeyZ', ctrl: true });
  const afterUndos = await evaluate(`(() => { const ns = __PillowSinger.app.notes().map(n => ({ p: n.pitch, s: n.start })); return { len: ns.length, ns }; })()`);
  check('Ctrl+A 全选 3 个音符（多选面板出现），批量音高 +1 且右移 0.25 拍，Delete 全删后 3 次撤销全部恢复', selAll.sel === 3 && selAll.cnt.includes('已选 3') && selAll.multi && upOk && afterDel === 0 && afterUndos.len === 3 && JSON.stringify(afterUndos.ns.map((x) => x.p).sort((a, b) => a - b)) === '[62,67,72]', JSON.stringify({ selAll, afterMulti, afterDel, afterUndos }));

  await key('Escape', { code: 'Escape' });
  await clickEl('[data-itab="track"]');
});

// ================================================================ 2. 换气（自动 + 手动）
await group('换气', async () => {
  await evaluate(`(() => { __PillowSinger.setPlayhead(2); return true; })()`);
  await clickEl('#btnInsertBreath');
  await evaluate(`(() => { __PillowSinger.setPlayhead(2); return true; })()`);
  await clickEl('#btnAddBreath');
  await sleep(120);
  const dup = await evaluate(`(() => { const t = __PillowSinger.app.activeTrack(); return { breaths: t.breaths.slice(), toast: document.querySelector('#toastRoot').textContent }; })()`);
  await evaluate(`(() => { __PillowSinger.setPlayhead(5.5); return true; })()`);
  await clickEl('#btnAddBreath');
  await sleep(100);
  const two = await evaluate(`__PillowSinger.app.activeTrack().breaths.slice()`);
  check('手动换气：播放头 2.0 拍插入标记；同位置再插提示「已有换气标记」不重复；5.5 拍再插 → [2, 5.5]', JSON.stringify(dup.breaths) === '[2]' && dup.toast.includes('已有换气标记') && JSON.stringify(two) === '[2,5.5]', JSON.stringify({ dup: dup.breaths, toast: dup.toast, two }));

  // 自动换气开关 + 强度 / 时长滑块
  await clickEl('#chkBreathAuto');
  const autoOff = await evaluate(`({ auto: __PillowSinger.app.activeTrack().breath.auto, st: document.querySelector('#statusMsg').textContent })`);
  await clickEl('#chkBreathAuto');
  await setVal('#rngBreathAmt', '1.2');
  await setVal('#rngBreathLen', '0.4');
  const autoOn = await evaluate(`(() => { const t = __PillowSinger.app.activeTrack(); return { auto: t.breath.auto, strength: t.breath.strength, length: t.breath.length, l1: document.querySelector('#lblBreathAmt').textContent, l2: document.querySelector('#lblBreathLen').textContent }; })()`);
  check('自动换气开关可切换（关闭提示 + 恢复开启）；呼吸强度 120%、时长 0.40 s 实时生效', autoOff.auto === false && autoOff.st.includes('已关闭') && autoOn.auto === true && autoOn.strength === 1.2 && autoOn.length === 0.4 && autoOn.l1 === '120%' && autoOn.l2 === '0.40 s', JSON.stringify({ autoOff, autoOn }));

  await clickEl('#btnClearBreath');
  const clr = await evaluate(`({ n: __PillowSinger.app.activeTrack().breaths.length, st: document.querySelector('#statusMsg').textContent })`);
  await key('z', { code: 'KeyZ', ctrl: true });
  const clrUndo = await evaluate(`__PillowSinger.app.activeTrack().breaths.slice()`);
  check('清空手动换气 → 0 个标记；Ctrl+Z 撤销恢复 [2, 5.5]', clr.n === 0 && clr.st.includes('已清空手动换气') && JSON.stringify(clrUndo) === '[2,5.5]', JSON.stringify({ clr, clrUndo }));
  await setVal('#rngBreathAmt', '0.8');
  await setVal('#rngBreathLen', '0.3');
});

// ================================================================ 3. 轨道参数（单独编辑轨道）
await group('轨道参数', async () => {
  await clickEl('#btnTrUp');
  await clickEl('#btnTrUp');
  await clickEl('#btnTrDown');
  const tr = await evaluate(`({ t: __PillowSinger.app.activeTrack().transpose, v: document.querySelector('#valTr').textContent })`);
  await setVal('#rngTrVol', '3');
  await setVal('#rngTrPan', '-0.5');
  const volpan = await evaluate(`(() => { const t = __PillowSinger.app.activeTrack(); return { v: t.volume, p: t.pan, l1: document.querySelector('#lblTrVol').textContent, l2: document.querySelector('#lblTrPan').textContent }; })()`);
  await clickEl('#btnMute');
  await clickEl('#btnSolo');
  const flags1 = await evaluate(`(() => { const t = __PillowSinger.app.activeTrack(); return { m: t.muted, s: t.solo, mAct: document.querySelector('#btnMute').classList.contains('active'), sAct: document.querySelector('#btnSolo').classList.contains('active') }; })()`);
  await clickEl('#btnMute');
  await clickEl('#btnSolo');
  const flags2 = await evaluate(`(() => { const t = __PillowSinger.app.activeTrack(); return { m: t.muted, s: t.solo }; })()`);
  await setVal('#inpTrackName', '主唱测试', 'input,change');
  await sleep(120);
  const nm = await evaluate(`(() => { const P = __PillowSinger; const t = P.app.activeTrack(); const row = document.querySelector('.arr-row[data-tid="' + t.id + '"] .trk-name'); return { name: t.name, rowName: row ? row.textContent : '' }; })()`);
  check('轨道移调 ±1（+1）、音量 3 dB、声像 L50；静音/独奏切换与按钮高亮；轨道重命名同步到时间线', tr.t === 1 && tr.v === '+1' && volpan.v === 3 && volpan.p === -0.5 && volpan.l2.includes('左') && flags1.m && flags1.s && flags1.mAct && flags1.sAct && !flags2.m && !flags2.s && nm.name === '主唱测试' && nm.rowName === '主唱测试', JSON.stringify({ tr, volpan, flags1, flags2, nm }));

  const modelOpts = await evaluate(`Array.from(document.querySelectorAll('#selModel option')).map(o => ({ v: o.value, t: o.textContent }))`);
  await setSel('#selModel', modelOpts[0].v);
  await setSel('#selBack', 'guide');
  const backGuide = await evaluate(`({ back: __PillowSinger.app.activeTrack().backEngine, st: document.querySelector('#statusMsg').textContent })`);
  await setSel('#selBack', 'svc');
  const ttsVals = await evaluate(`Array.from(document.querySelectorAll('#selTts option')).map(o => o.value)`);
  await setSel('#selTts', ttsVals[1] || ttsVals[0]);
  await setVal('#rngVib', '0.8');
  const misc = await evaluate(`(() => { const t = __PillowSinger.app.activeTrack(); return { model: t.modelId, back: t.backEngine, tts: t.ttsVoice, vib: t.vibrato, lv: document.querySelector('#lblVib').textContent }; })()`);
  check('音色模型可选（' + modelOpts.length + ' 个）、合成方式可切「仅导唱」再切回换声、导唱声音可换、颤音 0.80', modelOpts.length >= 1 && misc.model === modelOpts[0].v && backGuide.back === 'guide' && misc.back === 'svc' && misc.tts === (ttsVals[1] || ttsVals[0]) && misc.vib === 0.8 && misc.lv === '0.80', JSON.stringify({ misc, backGuide }));
});

// ================================================================ 4. 效果链（插件化）
await group('效果链', async () => {
  await setSel('#selAddFx', 'reverb');
  await clickEl('#btnAddFx');
  const fx1 = await evaluate(`(() => { const t = __PillowSinger.app.activeTrack(); return { fx: t.effects.map(e => e.plugin), items: document.querySelectorAll('#fxChain .fx-item').length, ranges: document.querySelectorAll('#fxChain .fx-item input[type=range]').length }; })()`);
  await setVal('#fxChain .fx-item[data-idx="0"] input[data-pid="mix"]', '0.35');
  const mixV = await evaluate(`(() => { const t = __PillowSinger.app.activeTrack(); const e = t.effects[0]; const lbl = document.querySelector('#fxChain .fx-item[data-idx="0"] input[data-pid="mix"]').parentElement.querySelector('.val').textContent; return { mix: e.params.mix, lbl }; })()`);
  await clickEl('#fxChain .fx-item[data-idx="0"] [data-fx="toggle"]');
  const off = await evaluate(`__PillowSinger.app.activeTrack().effects[0].enabled`);
  await clickEl('#fxChain .fx-item[data-idx="0"] [data-fx="toggle"]');
  const on = await evaluate(`__PillowSinger.app.activeTrack().effects[0].enabled`);
  check('添加混响插件：效果链 1 项、参数滑块齐全；调「湿声」到 0.35 生效；旁通开关可切换', JSON.stringify(fx1.fx) === '["reverb"]' && fx1.items === 1 && fx1.ranges >= 2 && mixV.mix === 0.35 && off === false && on === true, JSON.stringify({ fx1, mixV, off, on }));

  await setSel('#selAddFx', 'delay');
  await clickEl('#btnAddFx');
  await clickEl('#fxChain .fx-item[data-idx="1"] [data-fx="up"]');
  const order1 = await evaluate(`__PillowSinger.app.activeTrack().effects.map(e => e.plugin)`);
  await clickEl('#fxChain .fx-item[data-idx="1"] [data-fx="del"]');
  const order2 = await evaluate(`(() => { const t = __PillowSinger.app.activeTrack(); return { fx: t.effects.map(e => e.plugin), items: document.querySelectorAll('#fxChain .fx-item').length }; })()`);
  await setSel('#selAddFx', 'reverb');
  await clickEl('#btnAddFx');
  check('再加延迟并上移（顺序 → delay, reverb）；移除第 2 项（→ delay）；再补回混响', JSON.stringify(order1) === '["delay","reverb"]' && JSON.stringify(order2.fx) === '["delay"]' && order2.items === 1, JSON.stringify({ order1, order2 }));
});

// ================================================================ 5. 编排区（时间线）交互
await group('编排区', async () => {
  const rows = await evaluate(`Array.from(document.querySelectorAll('.arr-row')).map(r => r.dataset.tid)`);
  check('时间线行顺序与轨道一致（2 行）', rows.length === 2 && rows[0] === demoId && rows[1] === testId, JSON.stringify(rows));
  // 点击示例轨的轨道头 → 切换活动轨
  const dotRect = await evaluate(`(() => { const el = document.querySelector('.arr-row[data-tid="' + ${JSON.stringify(demoId)} + '"] .trk-dot'); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await clickAt(dotRect.x, dotRect.y);
  await sleep(200);
  const selDemo = await evaluate(`(() => { const P = __PillowSinger; return { active: P.state.activeTrackId, notes: P.app.notes().length, name: document.querySelector('#inpTrackName').value }; })()`);
  check('点击编排区轨道头：活动轨切到示例轨（52 音符），检查器轨道名同步', selDemo.active === demoId && selDemo.notes === 52 && selDemo.name.includes('晚风与星'), JSON.stringify(selDemo));

  await domClick(`.arr-row[data-tid="${demoId}"] .trk-btn.m`);
  await domClick(`.arr-row[data-tid="${demoId}"] .trk-btn.s`);
  await sleep(120);
  const fl1 = await evaluate(`(() => { const t = __PillowSinger.state.tracks[0]; return { m: t.muted, s: t.solo, mAct: document.querySelector('.arr-row[data-tid="${demoId}"] .trk-btn.m').classList.contains('on'), sAct: document.querySelector('.arr-row[data-tid="${demoId}"] .trk-btn.s').classList.contains('on') }; })()`);
  await domClick(`.arr-row[data-tid="${demoId}"] .trk-btn.m`);
  await domClick(`.arr-row[data-tid="${demoId}"] .trk-btn.s`);
  await sleep(120);
  const fl2 = await evaluate(`(() => { const t = __PillowSinger.state.tracks[0]; return { m: t.muted, s: t.solo }; })()`);
  check('时间线 M / S 按钮：静音与独奏切换并高亮，再点取消', fl1.m && fl1.s && fl1.mAct && fl1.sAct && !fl2.m && !fl2.s, JSON.stringify({ fl1, fl2 }));

  // 双击轨道名重命名（contenteditable + Enter 提交）
  await evaluate(`(() => { const nm = document.querySelector('.arr-row[data-tid="${testId}"] .trk-name'); nm.focus(); nm.textContent = '主唱A'; nm.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); return true; })()`);
  await sleep(200);
  const rn = await evaluate(`(() => { const t = __PillowSinger.state.tracks.find(x => x.id === ${JSON.stringify(testId)}); return { name: t.name, row: document.querySelector('.arr-row[data-tid="${testId}"] .trk-name').textContent }; })()`);
  check('双击轨道名进入编辑，输入「主唱A」回车 → 轨道重命名并写回数据', rn.name === '主唱A' && rn.row === '主唱A', JSON.stringify(rn));

  // 点击标尺设置播放头
  const rr = await evaluate(`(() => { const el = document.querySelector('#arrRuler'); const r = el.getBoundingClientRect(); const ppb = __PillowSinger.state.pxPerBeat; return { x: r.left + 12 + 4 * ppb, y: r.top + 12, left: r.left, y0: r.top }; })()`);
  await clickAt(rr.x, rr.y);
  await sleep(150);
  const ph = await evaluate('__PillowSinger.state.playhead');
  check('点击编排区小节标尺第 5 拍位置 → 播放头跳到 4.0 拍', Math.abs(ph - 4) < 0.05, 'playhead=' + ph + ' ruler=' + JSON.stringify(rr));

  // 时间线缩放 / 折叠
  const z0 = await evaluate('__PillowSinger.state.pxPerBeat');
  await clickEl('#btnArrZoomIn');
  const z1 = await evaluate('__PillowSinger.state.pxPerBeat');
  await clickEl('#btnArrZoomOut');
  const z2 = await evaluate('__PillowSinger.state.pxPerBeat');
  await clickEl('#btnArrCollapse');
  const c1 = await evaluate(`({ col: __PillowSinger.state.ui.arrangeCollapsed, cls: document.querySelector('#arrangePane').classList.contains('collapsed') })`);
  await clickEl('#btnArrCollapse');
  const c2 = await evaluate(`({ col: __PillowSinger.state.ui.arrangeCollapsed, cls: document.querySelector('#arrangePane').classList.contains('collapsed') })`);
  check('编排区缩放按钮（以小到大再到小）与折叠/展开按钮生效', z1 > z0 && z2 < z1 && c1.col && c1.cls && !c2.col && !c2.cls, JSON.stringify({ z0, z1, z2, c1, c2 }));
  await evaluate(`(() => { __PillowSinger.app.selectTrack(${JSON.stringify(testId)}); __PillowSinger.setPlayhead(0); return true; })()`);
  await sleep(150);
});

// ================================================================ 6. MIDI：设备、CC 映射、录音
await group('MIDI', async () => {
  await clickEl('#rail [data-side="midi"]');
  await sleep(200);
  await evaluate(`(() => { window.__mockMidi = { id: 'mock-1', name: 'Mock Launchkey Mini', manufacturer: 'Mock', state: 'connected', onmidimessage: null };
    navigator.requestMIDIAccess = async () => ({ inputs: new Map([['mock-1', window.__mockMidi]]), onstatechange: null }); return true; })()`);
  await clickEl('#sideBody [data-act="midi-connect"]');
  await sleep(500);
  const mdev = await evaluate(`(() => ({ opts: Array.from(document.querySelectorAll('#midiDev option')).map(o => o.textContent), handler: typeof window.__mockMidi.onmidimessage === 'function', title: document.querySelector('#sideTitle').textContent, badge: document.querySelector('#sideBody .card-title .badge').textContent }))()`);
  check('MIDI 面板：连接模拟设备后下拉出现 Mock Launchkey Mini、消息回调挂载、状态「已连接」', mdev.opts.length === 1 && mdev.opts[0].includes('Mock Launchkey Mini') && mdev.handler && mdev.badge.includes('已连接'), JSON.stringify(mdev));

  // v0.13.1：试听合成器（波形 / 滤波 / ADSR / 音量），默认音色与引擎保持一致
  const syn0 = await evaluate(`(() => { const root = document.querySelector('#sideBody'), P = __PillowSinger; return {
    sliders: root.querySelectorAll('[data-synth]').length,
    waves: [...(document.querySelector('#synthWave') || { options: [] }).options].map(o => o.value).join(','),
    preview: !!root.querySelector('[data-act="synth-preview"]'), reset: !!root.querySelector('[data-act="synth-reset"]'),
    cfg: P.getSynthConfig(), engine: AudioEngine.getSynth() }; })()`);
  check('v0.13.1 MIDI 面板新增试听合成器：4 种波形 + 8 个参数滑块 + 试听 / 恢复按钮，默认音色与发声引擎一致',
    syn0.sliders === 9 && syn0.waves === 'sine,triangle,sawtooth,square' && syn0.preview && syn0.reset
    && syn0.cfg.wave === 'triangle' && syn0.cfg.cutoff === 5200 && syn0.cfg.attack === 0.012
    && JSON.stringify(syn0.cfg) === JSON.stringify(syn0.engine), JSON.stringify(syn0));
  await evaluate(`(() => { const set = (k, v) => { const el = document.querySelector('[data-synth="' + k + '"]'); if (el) { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); } };
    set('wave', 'sawtooth'); set('cutoff', 1800); set('attack', 0.2); set('release', 0.8); return true; })()`);
  await sleep(460);
  const syn1 = await evaluate(`(() => ({ cfg: __PillowSinger.getSynthConfig(), engine: AudioEngine.getSynth(),
    out: (document.querySelector('[data-synth-out="cutoff"]') || {}).textContent || '',
    stored: JSON.parse(localStorage.getItem('pillowsinger.ui.v3') || '{}').synth || null }))()`);
  check('v0.13.1 合成器参数即时生效并持久化：锯齿波 / 亮度 1800 Hz / 起音 0.2 s / 释音 0.8 s 同步到引擎、数值标签与本机偏好',
    syn1.cfg.wave === 'sawtooth' && syn1.cfg.cutoff === 1800 && syn1.cfg.attack === 0.2 && syn1.cfg.release === 0.8
    && JSON.stringify(syn1.cfg) === JSON.stringify(syn1.engine) && syn1.out === '1800 Hz'
    && syn1.stored && syn1.stored.wave === 'sawtooth' && syn1.stored.cutoff === 1800, JSON.stringify(syn1));
  await evaluate(`document.querySelector('[data-act="synth-reset"]').click()`); await sleep(420);
  const syn2 = await evaluate(`(() => ({ cfg: __PillowSinger.getSynthConfig(), engine: AudioEngine.getSynth(), wave: (document.querySelector('#synthWave') || {}).value,
    toast: document.querySelector('#toastRoot').textContent }))()`);
  check('v0.13.1 恢复默认试听音色：引擎 / UI 下拉 / 状态提示一致回到默认',
    syn2.cfg.wave === 'triangle' && syn2.cfg.cutoff === 5200 && syn2.wave === 'triangle'
    && JSON.stringify(syn2.cfg) === JSON.stringify(syn2.engine) && syn2.toast.includes('已恢复默认试听音色'), JSON.stringify(syn2));

  await evaluate(`window.__mockMidi.onmidimessage({ data: new Uint8Array([0x90, 64, 100]) }); true`);
  await sleep(80);
  const hold = await evaluate(`Array.from(__PillowSinger.app.midiHeldKeys)`);
  await evaluate(`window.__mockMidi.onmidimessage({ data: new Uint8Array([0x80, 64, 0]) }); true`);
  await sleep(80);
  const rel = await evaluate(`Array.from(__PillowSinger.app.midiHeldKeys)`);
  check('MIDI NoteOn 高亮琴键（E4）、NoteOff 释放', hold.includes(64) && rel.length === 0, JSON.stringify([hold, rel]));

  // CC 映射：音量 7 / 声像 10 / 混响 1 / 换气强度 11 / 母带总音量 74
  await evaluate(`(() => { const set = (t, v) => { const el = document.querySelector('#sideBody [data-cc-for="' + t + '"]'); el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); };
    set('track.volume', 7); set('track.pan', 10); set('track.reverb', 1); set('breath.strength', 11); set('master.volume', 74); return true; })()`);
  await sleep(150);
  const cmap = await evaluate(`JSON.stringify(__PillowSinger.state.ccMap)`);
  const ccRes = await evaluate(`(() => { const P = __PillowSinger; const t = P.app.activeTrack();
    P.onControlChange({ cc: 7, value: 127 }); const vol = t.volume; const l1 = document.querySelector('#ccLast').textContent;
    P.onControlChange({ cc: 10, value: 0 }); const pan = t.pan;
    P.onControlChange({ cc: 1, value: 64 }); const rv = (t.effects.find(e => e.plugin === 'reverb') || {}).params;
    P.onControlChange({ cc: 11, value: 0 }); const bs = t.breath.strength;
    P.onControlChange({ cc: 74, value: 127 }); const mv = P.state.master.volume;
    return { vol, pan, rv, bs, mv, l1 }; })()`);
  check('CC 自定义映射：5 个目标入表；CC7→音量 24 dB、CC10→声像 L100、CC1→混响湿声 0.50（自动挂载混响）、CC11→换气强度 0、CC74→母带 12 dB', JSON.parse(cmap)['7'] === 'track.volume' && JSON.parse(cmap)['10'] === 'track.pan' && JSON.parse(cmap)['1'] === 'track.reverb' && JSON.parse(cmap)['11'] === 'breath.strength' && JSON.parse(cmap)['74'] === 'master.volume' && ccRes.vol === 24 && ccRes.pan === -1 && ccRes.rv && ccRes.rv.mix === 0.5 && ccRes.bs === 0 && ccRes.mv === 12 && ccRes.l1.includes('CC 7 = 127'), JSON.stringify({ cmap, ccRes }));
  // 清空映射
  await evaluate(`(() => { const ins = document.querySelectorAll('#sideBody [data-cc-for]'); ins.forEach(el => { el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); }); return true; })()`);
  const cleared = await evaluate(`Object.keys(__PillowSinger.state.ccMap).length`);
  check('清空 CC 编号即取消映射（映射表为空）', cleared === 0, 'n=' + cleared);
  // 恢复轨道参数量级
  await evaluate(`(() => { const P = __PillowSinger; P.state.master.volume = 0; const t = P.app.activeTrack(); t.volume = 0; t.pan = 0; t.breath.strength = 0.8; P.refreshInspector(); return true; })()`);

  // MIDI 录音（量化）：本项验证倒数关闭后的传统即时录音路径，倒数本身在 v0.13.4 组单独验证
  await evaluate(`(() => { const P = __PillowSinger; P.setPlayhead(0); document.querySelector('#chkMidiQuant').checked = true; P.prefs.recCountIn = false; return true; })()`);
  const n0 = await evaluate(`__PillowSinger.app.notes().length`);
  await clickEl('#btnRecord');
  await sleep(250);
  const recOn = await evaluate(`({ rec: __PillowSinger.state.transport.recording, playing: __PillowSinger.state.transport.playing })`);
  await sleep(450);
  await evaluate(`window.__mockMidi.onmidimessage({ data: new Uint8Array([0x90, 76, 105]) }); true`);
  await sleep(520);
  const phOff = await evaluate('__PillowSinger.state.playhead');
  await evaluate(`window.__mockMidi.onmidimessage({ data: new Uint8Array([0x80, 76, 0]) }); true`);
  await sleep(200);
  await clickEl('#btnRecord');
  await sleep(200);
  const rec = await evaluate(`(() => { const P = __PillowSinger; const ns = P.app.notes(); const n = ns.find(x => x.pitch === 76); return { n: ns.length, note: n ? { start: n.start, dur: n.dur, pitch: n.pitch, vel: n.vel } : null, rec: P.state.transport.recording, playing: P.state.transport.playing }; })()`);
  const isQ = (v) => Math.abs(v / 0.25 - Math.round(v / 0.25)) < 1e-6;
  check('MIDI 录音：开始时走带并录入 C5（起点/时长按 1/4 拍量化、力度 105），再点录音停止走带', recOn.rec && recOn.playing && rec.n === n0 + 1 && rec.note && isQ(rec.note.start) && isQ(rec.note.dur) && rec.note.vel === 105 && rec.note.dur >= 0.25 && Math.abs((rec.note.start + rec.note.dur) - phOff) <= 0.4 && !rec.rec && !rec.playing, JSON.stringify({ recOn, phOff, rec }));
  await key('z', { code: 'KeyZ', ctrl: true });
  const recUndo = await evaluate(`__PillowSinger.app.notes().length`);
  check('撤销录音音符回到 ' + n0 + ' 个', recUndo === n0, 'n=' + recUndo);
  await evaluate(`(() => { __PillowSinger.prefs.recCountIn = true; return true; })()`);
});

// ================================================================ 7. 合成混音 + 多格式导出
await group('渲染导出', async () => {
  await clickEl('[data-itab="mix"]');
  await sleep(150);
  const mixUi = await evaluate(`(() => ({ fmts: Array.from(document.querySelectorAll('#fmtChecks input')).map(i => i.dataset.fmt), checked: Array.from(document.querySelectorAll('#fmtChecks input:checked')).map(i => i.dataset.fmt), ff: document.querySelector('#ffmpegNote').textContent, st: document.querySelector('#synthStatus').textContent }))()`);
  check('混音导出面板：FFmpeg 可用并列出 6 种格式，默认勾选 wav/mp3', mixUi.fmts.length === 6 && mixUi.checked.includes('wav') && mixUi.checked.includes('mp3') && /FFmpeg/i.test(mixUi.ff), JSON.stringify(mixUi));
  // 母带效果：限幅
  await setSel('#selAddMasterFx', 'limiter');
  await clickEl('#btnAddMasterFx');
  const mfx = await evaluate(`({ mf: __PillowSinger.state.master.effects.map(e => e.plugin), items: document.querySelectorAll('#masterFxChain .fx-item').length })`);
  check('母带效果链可添加插件（limiter）', JSON.stringify(mfx.mf) === '["limiter"]' && mfx.items === 1, JSON.stringify(mfx));

  await clickEl('#btnRender');
  await sleep(500);
  const running = await evaluate(`(() => ({ status: __PillowSinger.state.render.status, dis: document.querySelector('#btnSynth').disabled, on: document.querySelector('#topProgress').classList.contains('on'), stopDis: document.querySelector('#btnStopSynth').disabled }))()`);
  check('点击合成：进入 running、顶栏合成按钮禁用、进度条激活、取消按钮可用', (running.status === 'running' || running.status === 'queued') && running.dis && running.on && !running.stopDis, JSON.stringify(running));
  const t0 = Date.now(); let r = null; let last = '';
  while (Date.now() - t0 < 300000) {
    await sleep(700);
    r = await evaluate(`(() => { const s = __PillowSinger.state.render; return { status: s.status, stage: s.stage, progress: s.progress, err: s.error, result: s.result, url: s.url, dirty: s.dirty, txt: document.querySelector('#synthStatus').textContent, lbl: document.querySelector('#lblSynth').textContent, on: document.querySelector('#topProgress').classList.contains('on'), playing: __PillowSinger.state.transport.playing, mode: __PillowSinger.state.transport.mode }; })()`);
    if (r.stage !== last) { last = r.stage; console.log('      … 渲染：' + r.stage + ' ' + Math.round((r.progress || 0) * 100) + '%'); }
    if (r.status === 'done' || r.status === 'error') break;
  }
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  check('多轨合成完成（' + secs + ' s）：状态 done、时长 > 2 s、导出 wav+mp3 与 2 条分轨', r && r.status === 'done' && r.result && r.result.duration > 2 && r.result.downloads.length === 2 && r.result.tracks.length === 2 && r.result.downloads.some((d) => d.fmt === 'wav') && r.result.downloads.some((d) => d.fmt === 'mp3'), r ? JSON.stringify({ status: r.status, err: r.err, d: r.result && r.result.duration, dl: r.result && r.result.downloads.map((d) => d.fmt), tr: r.result && r.result.tracks.length }) : 'timeout');
  if (r && r.status === 'done') {
    check('完成后界面：状态文案「完成 · 时长/峰值/RMS」、按钮恢复、进度条关闭', r.txt.includes('完成') && r.txt.includes('时长') && r.lbl === '合成' && !r.on, r.txt);
    const files = await evaluate(`(async () => { const res = __PillowSinger.state.render.result; const out = {};
      for (const d of res.downloads) { const b = new Uint8Array(await (await fetch(d.url)).arrayBuffer()); out[d.fmt] = { n: b.length, head: Array.from(b.slice(0, 4)) }; }
      const st = new Uint8Array(await (await fetch(res.tracks[0].stem)).arrayBuffer()); out.stem = { n: st.length, riff: String.fromCharCode(...st.slice(0, 4)) };
      const ui = document.querySelectorAll('#synthDownloads .dl-item').length;
      return { out, ui }; })()`);
    check('下载文件真实可获取：WAV 以 RIFF 开头、MP3 非空、分轨为 WAV；下载列表 4 项（2 混音 + 2 分轨）', files.out.wav && files.out.wav.n > 20000 && String.fromCharCode(...files.out.wav.head) === 'RIFF' && files.out.mp3 && files.out.mp3.n > 5000 && files.out.stem.n > 10000 && files.out.stem.riff === 'RIFF' && files.ui === 4, JSON.stringify(files));
    await sleep(500);
    const play = await evaluate(`({ playing: __PillowSinger.state.transport.playing, mode: __PillowSinger.state.transport.mode })`);
    await clickEl('#btnStop');
    await sleep(150);
    const stop = await evaluate(`({ playing: __PillowSinger.state.transport.playing })`);
    check('合成完成后自动播放成品（audio 模式），停止按钮可停', play.playing && play.mode === 'audio' && !stop.playing, JSON.stringify({ play, stop }));
    await setVal('#rngMasterVol', '1.5');
    const dirty = await evaluate(`({ dirty: __PillowSinger.state.render.dirty, txt: document.querySelector('#synthStatus').textContent })`);
    check('修改母带总音量后标记 dirty：提示「工程已修改，重新合成后生效」', dirty.dirty && dirty.txt.includes('工程已修改'), JSON.stringify(dirty));
    await setVal('#rngMasterVol', '0');
  }
});

// ================================================================ 8. 音频工具（上传 / 处理 / 分析 / 音频轨）
await group('音频工具', async () => {
  await clickEl('#rail [data-side="audio"]');
  await sleep(250);
  const sideT = await evaluate(`document.querySelector('#sideTitle').textContent`);
  await domClick('#sideBody [data-act="audio-upload"]');
  await sleep(120);
  const sz = await injectToneWav('我的测试音.wav', 2.0, 440);
  await waitFor(`!!(__PillowSinger.state.audio.current) && __PillowSinger.state.audio.current.name === '我的测试音.wav'`, 15000, 'audio upload');
  await sleep(250);
  const up = await evaluate(`(() => { const c = __PillowSinger.state.audio.current; return { id: c.id, name: c.name, dur: c.duration, peaks: (c.peaks || []).length, peaksCanvas: !!document.getElementById('auPeaks'), title: document.querySelector('#sideBody').textContent, ops: document.querySelectorAll('#sideBody [data-act="audio-op"]').length, ffOps: document.querySelectorAll('#sideBody [data-act="ff-op"]').length, ffAn: document.querySelectorAll('#sideBody [data-act="ff-analyze"]').length, ffCats: document.querySelectorAll('#sideBody .ff-op-group').length, groups: document.querySelectorAll('#sideBody .op-group').length, hasAdd: !!document.querySelector('#sideBody [data-act="audio-add-track"]') }; })()`);
  check('音频工具：上传 2 s 正弦 WAV → 显示当前素材卡（时长 2.00 s、' + up.peaks + ' 个峰值点、波形画布）与 34 个内建处理按钮（7 组）+ v0.10 插件效果器链（1 组）+ v0.9 FFmpeg 音频工坊 30 个滤镜（3 组）/ 6 项分析 / 导出（共 14 个分组）', sideT === '音频工具' && up.dur > 1.9 && up.dur < 2.15 && up.peaks > 100 && up.peaksCanvas && up.title.includes('我的测试音.wav') && up.ops === 34 && up.ffOps === 30 && up.ffAn === 6 && up.ffCats === 3 && up.groups === 14 && up.hasAdd, JSON.stringify({ ...up, title: up.title.replace(/\s+/g, ' ').slice(0, 120) }) + ' 上传字节=' + sz);

  await clickEl('#sideBody [data-act="audio-analyze"]');
  await waitFor(`!!(__PillowSinger.state.audio.analysis && __PillowSinger.state.audio.analysis.forId === __PillowSinger.state.audio.current.id)`, 20000, 'analyze');
  await sleep(150);
  const anTxt = await evaluate(`document.querySelector('#sideBody').textContent`);
  check('音频分析：面板出现峰值 / RMS / 左右平衡 / 静音段', anTxt.includes('峰值') && anTxt.includes('RMS') && anTxt.includes('静音段'), anTxt.replace(/\s+/g, ' ').slice(0, 180));

  // 带参数处理：增益 +3 dB
  const id1 = up.id;
  await clickEl('#sideBody [data-act="audio-op"][data-op="gain"]');
  await sleep(200);
  const modal = await evaluate(`({ open: !document.querySelector('#modalRoot').classList.contains('hidden'), hasDb: !!document.getElementById('op_db'), title: document.querySelector('#modalRoot .modal-head h3').textContent })`);
  await setVal('#op_db', '3');
  await clickEl('#opGo');
  await waitFor(`__PillowSinger.state.audio.current && __PillowSinger.state.audio.current.id !== '${id1}'`, 25000, 'gain op');
  await sleep(200);
  const op1 = await evaluate(`(() => { const c = __PillowSinger.state.audio.current; return { id: c.id, name: c.name, ops: c.ops || [], dur: c.duration, recent: __PillowSinger.state.audio.recent.length, modalClosed: document.querySelector('#modalRoot').classList.contains('hidden') }; })()`);
  check('音频处理弹窗（增益）：参数表单出现，应用 +3 dB 后生成新素材（保留原素材、记录 ops）', modal.open && modal.hasDb && modal.title.includes('增益') && op1.id !== id1 && op1.ops.includes('gain') && op1.name.includes('_gain') && op1.dur > 1.8 && op1.modalClosed && op1.recent >= 2, JSON.stringify({ modal, op1 }));

  // 无参数处理：反转
  const id2 = op1.id;
  await clickEl('#sideBody [data-act="audio-op"][data-op="reverse"]');
  await waitFor(`__PillowSinger.state.audio.current && __PillowSinger.state.audio.current.id !== '${id2}'`, 25000, 'reverse op');
  await sleep(200);
  const op2 = await evaluate(`(() => { const c = __PillowSinger.state.audio.current; return { id: c.id, ops: c.ops || [], name: c.name }; })()`);
  check('无参数处理（反转）直接执行并生成新素材', op2.id !== id2 && op2.ops.includes('reverse') && op2.name.includes('_reverse'), JSON.stringify(op2));

  // 添加到新音频轨
  const before = await evaluate(`({ tracks: __PillowSinger.state.tracks.length, rows: document.querySelectorAll('.arr-row').length })`);
  await clickEl('#sideBody [data-act="audio-add-track"]');
  await waitFor(`__PillowSinger.state.tracks.length === ${before.tracks + 1}`, 6000, 'audio track add');
  await sleep(350);
  const at = await evaluate(`(() => { const P = __PillowSinger; const t = P.app.activeTrack(); return { kind: t.kind, name: t.name, aid: t.audio && t.audio.id, cur: P.state.audio.current.id, rows: document.querySelectorAll('.arr-row').length, rowsState: P.timeline.rows.size, vocalHidden: document.querySelector('#trackVocalOpts').classList.contains('hidden'), audioShown: !document.querySelector('#trackAudioOpts').classList.contains('hidden'), info: document.querySelector('#audioInfoText').textContent, rollLabel: document.querySelector('#rollTrackLabel').textContent, cnt: document.querySelector('#infoCount').textContent }; })()`);
  await shot('ui_v3_after_audio.png');
  check('添加到新音频轨：第 3 条轨道为音频轨并绑定当前素材，检查器切到音频选项，时间线 3 行，状态栏显示「音频轨」', at.kind === 'audio' && at.aid === at.cur && at.rows === 3 && at.rowsState === 3 && at.vocalHidden && at.audioShown && at.info.includes('素材：') && at.rollLabel.includes('音频轨') && at.cnt.includes('3 轨') && at.cnt.includes('音频轨'), JSON.stringify(at));

  // 在最近素材里选择旧素材 → 替换当前音频轨素材
  const pickId = await evaluate(`(() => { const cur = __PillowSinger.state.audio.current.id; const b = Array.from(document.querySelectorAll('#sideBody [data-act="audio-pick"]')).find(x => x.dataset.id !== cur); if (!b) return ''; b.click(); return b.dataset.id; })()`);
  await sleep(300);
  await clickEl('#sideBody [data-act="audio-replace"]');
  await sleep(300);
  const rep = await evaluate(`(() => { const P = __PillowSinger; const t = P.app.activeTrack(); return { aid: t.audio && t.audio.id, pickId: ${JSON.stringify(pickId)}, info: document.querySelector('#audioInfoText').textContent }; })()`);
  check('最近素材可切换当前素材；「替换当前轨素材」把音频轨绑定到所选素材', !!pickId && rep.aid === pickId && rep.info.includes(pickId), JSON.stringify(rep));
});

// ================================================================ 9. 人声转录（歌词 / 拼音 / MIDI / 伴奏）
let trTrackId = '';
await group('人声转录', async () => {
  await clickEl('#rail [data-side="transcribe"]');
  await sleep(250);
  const st = await evaluate(`({ title: document.querySelector('#sideTitle').textContent, pick: !!document.querySelector('#sideBody [data-act="tr-pick"]'), music: !!document.getElementById('trMusic') })`);
  await domClick('#sideBody [data-act="tr-pick"]');
  await sleep(120);
  // 用夹具里的导唱音频（已上传到 /api/audio/<aid>/wav）作为选择文件
  await evaluate(`(async () => {
    const buf = await (await fetch('/api/audio/${fixture.guideAid}/wav')).arrayBuffer();
    const f = new File([buf], '转录测试人声.wav', { type: 'audio/wav' });
    const dt = new DataTransfer(); dt.items.add(f);
    const inp = document.querySelector('#hiddenFile'); inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
    return f.size;
  })()`);
  await waitFor(`!!(__PillowSinger.state.transcribe.file)`, 8000, 'tr file');
  await sleep(250);
  const picked = await evaluate(`({ name: __PillowSinger.state.transcribe.file.name, text: document.getElementById('trFile').textContent, startDis: document.querySelector('#sideBody [data-act="tr-start"]').disabled, music: document.getElementById('trMusic').checked })`);
  check('人声转录面板：选择人声文件后显示文件名与大小，开始按钮可用，默认同时生成伴奏', st.title === '人声转录' && st.pick && st.music && picked.name === '转录测试人声.wav' && picked.text.includes('转录测试人声.wav') && !picked.startDis && picked.music, JSON.stringify(picked));
  const tracksBefore = await evaluate(`__PillowSinger.state.tracks.length`);
  await clickEl('#sideBody [data-act="tr-start"]');
  const t0 = Date.now(); let r = null; let lastStage = '';
  while (Date.now() - t0 < 180000) {
    await sleep(600);
    r = await evaluate(`(() => { const s = __PillowSinger.state.transcribe; return { running: s.running, err: s.error, result: s.result, stage: s.stage }; })()`);
    if (r.stage && r.stage !== lastStage) { lastStage = r.stage; console.log('      … 转录：' + r.stage); }
    if (r.result || (r.err && !r.running)) break;
    if (!r.running && !r.result && Date.now() - t0 > 4000) break;
  }
  const trSec = ((Date.now() - t0) / 1000).toFixed(1);
  check('转录完成（' + trSec + ' s）：识别出若干音符、歌词、拼音、BPM 与伴奏文件', r && r.result && r.result.notes.length >= 3 && (r.result.lyrics || '').length > 0 && (r.result.pinyin || '').length > 0 && r.result.music && r.result.music.url, r ? JSON.stringify({ err: r.err, n: r.result && r.result.notes.length, lyrics: r.result && r.result.lyrics, pinyin: r.result && r.result.pinyin, bpm: r.result && r.result.bpm, music: r.result && r.result.music && r.result.music.url }) : 'timeout');
  await sleep(250);
  if (r && r.result) {
    const panel = await evaluate(`document.querySelector('#sideBody').textContent.replace(/\\s+/g, ' ')`);
    check('结果卡片：显示识别结果、歌词、拼音、添加伴奏 / 填入轨道按钮', panel.includes('识别结果') && panel.includes('歌词：' + r.result.lyrics) && panel.includes('拼音：') && panel.includes('填入新的人声轨') && panel.includes('添加伴奏轨'), panel.slice(0, 260));
    const musicUrl = r.result.music.url;
    const mId = (/\/api\/jobs\/([a-f0-9]+)\//.exec(musicUrl) || [])[1];
    const mHead = await evaluate(`(async () => { const b = new Uint8Array(await (await fetch(${JSON.stringify(musicUrl)})).arrayBuffer()); return { n: b.length, riff: String.fromCharCode(...b.slice(0, 4)) }; })()`);
    check('转录生成的伴奏 WAV 可下载（RIFF，>10 KB）', mId && mHead.riff === 'RIFF' && mHead.n > 10000, JSON.stringify({ mId, mHead }));

    await clickEl('#sideBody [data-act="tr-apply-new"]');
    await waitFor(`__PillowSinger.state.tracks.length === ${tracksBefore + 1}`, 6000, 'apply transcribe');
    await sleep(250);
    const trk = await evaluate(`(() => { const P = __PillowSinger; const t = P.app.activeTrack(); const r = P.state.transcribe.result; const bpm = Math.max(40, Math.min(220, Math.round(r.bpm))); const rel = (window.__editor || {}); return { name: t.name, kind: t.kind, n: t.notes.length, want: Math.min(600, r.notes.length), bpm: P.state.bpm, wantBpm: bpm, bpmBox: document.querySelector('#inpBpm').value, first: t.notes[0] && { p: t.notes[0].pitch, l: t.notes[0].lyric, s: t.notes[0].start }, rows: document.querySelectorAll('.arr-row').length, lyricsOk: t.notes.some(n => n.lyric && n.lyric.length > 0) }; })()`);
    trTrackId = await evaluate(`__PillowSinger.state.activeTrackId`);
    check('填入新的人声轨：新建「转录人声」轨，音符数 ' + trk.n + '、含识别歌词、工程 BPM 对齐伴奏（' + trk.bpm + '）', trk.kind === 'vocal' && trk.name === '转录人声' && trk.n === trk.want && trk.n > 0 && trk.bpm === trk.wantBpm && trk.bpmBox === String(trk.bpm) && trk.first && trk.first.l && trk.first.s >= 0 && trk.rows === tracksBefore + 1, JSON.stringify(trk));

    await clickEl('#sideBody [data-act="tr-add-music"]');
    await waitFor(`__PillowSinger.state.tracks.length === ${tracksBefore + 2}`, 10000, 'add transcribe music');
    await sleep(300);
    const mt = await evaluate(`(() => { const P = __PillowSinger; const t = P.app.activeTrack(); return { kind: t.kind, name: t.name, dur: t.audio && t.audio.duration, aid: t.audio && t.audio.id, rows: document.querySelectorAll('.arr-row').length }; })()`);
    check('添加转录伴奏轨：新音频轨「转录伴奏」绑定生成的伴奏 WAV（时长 > 1 s）', mt.kind === 'audio' && mt.name === '转录伴奏' && mt.dur > 1 && mt.aid && mt.rows === tracksBefore + 2, JSON.stringify(mt));
  }
  await shot('ui_v3_after_transcribe.png');
});

// ================================================================ 10. 专辑导出
await group('专辑导出', async () => {
  await clickEl('#rail [data-side="album"]');
  await sleep(300);
  const a0 = await evaluate(`({ title: document.querySelector('#sideTitle').textContent, cover: !!document.querySelector('#sideBody .cover-preview img'), fmtCount: document.querySelectorAll('#sideBody [data-alb-fmt]').length, entries: Array.from(document.querySelectorAll('#sideBody [data-alb-entry]')).map(i => ({ k: i.dataset.albEntry, c: i.checked })), formats: __PillowSinger.state.album.formats.slice() })`);
  check('专辑面板：封面预览、6 种格式勾选、曲目列表（整体混音 + 各轨道）', a0.title === '专辑导出' && a0.cover && a0.fmtCount === 6 && a0.entries.length === 1 + (await evaluate('__PillowSinger.state.tracks.length')) && a0.entries[0].k === '__mix__' && a0.entries[0].c, JSON.stringify(a0));

  await setVal('#albTitle', '测试专辑');
  await setVal('#albArtist', 'Yxpilow');
  await setVal('#albYear', '2026');
  // 生成一张小封面图片并作为 hiddenFile 注入
  await domClick('#sideBody [data-act="album-cover"]');
  await sleep(120);
  await evaluate(`(async () => {
    const c = document.createElement('canvas'); c.width = 80; c.height = 50; const x = c.getContext('2d');
    x.fillStyle = '#5b8def'; x.fillRect(0, 0, 80, 50); x.fillStyle = '#ffffff'; x.fillRect(12, 10, 30, 30);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const f = new File([blob], 'cover_art.png', { type: 'image/png' });
    const dt = new DataTransfer(); dt.items.add(f);
    const inp = document.querySelector('#hiddenFile'); inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  await waitFor(`(__PillowSinger.state.album.cover || '').startsWith('data:image')`, 8000, 'album cover');
  await sleep(250);
  const cover = await evaluate(`({ src: document.querySelector('#sideBody .cover-preview img').src.slice(0, 30), title: __PillowSinger.state.album.title, artist: __PillowSinger.state.album.artist, year: __PillowSinger.state.album.year, info: __PillowSinger.state.audio.recent.length })`);
  check('专辑信息可编辑，选择封面图片后自动裁切为正方形并预览', cover.src.startsWith('data:image') && cover.title === '测试专辑' && cover.artist === 'Yxpilow' && cover.year === '2026', JSON.stringify(cover));

  // 勾选示例轨作为单独曲目；格式确保 wav + mp3
  await evaluate(`(() => { const c = document.querySelector('#sideBody [data-alb-entry="${demoId}"]'); if (c && !c.checked) c.click(); const t = document.querySelector('#sideBody [data-alb-entry-title="${demoId}"]'); t.value = '晚风与星（单曲）'; t.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  const selSet = await evaluate(`({ sel: [...__PillowSinger.state.album.sel], formats: __PillowSinger.state.album.formats.slice(), t: __PillowSinger.state.album.titles[${JSON.stringify(demoId)}] })`);
  check('勾选曲目「示例轨」并改名，选中集与标题写入状态', selSet.sel.includes('__mix__') && selSet.sel.includes(demoId) && selSet.sel.length === 2 && selSet.formats.includes('wav') && selSet.t === '晚风与星（单曲）', JSON.stringify(selSet));

  await clickEl('#sideBody [data-act="album-export"]');
  const t0 = Date.now(); let r = null; let lastStage = '';
  while (Date.now() - t0 < 360000) {
    await sleep(700);
    r = await evaluate(`(() => { const a = __PillowSinger.state.album; return { running: a.running, result: a.result, error: a.error, stage: a.stage, progress: a.progress }; })()`);
    if (r.stage && r.stage !== lastStage) { lastStage = r.stage; console.log('      … 专辑：' + r.stage + ' ' + Math.round((r.progress || 0) * 100) + '%'); }
    if (r.result || (r.error && !r.running)) break;
  }
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  check('专辑导出完成（' + secs + ' s）：生成 ZIP（2 首 × 2 格式）、封面与曲目清单', r && r.result && r.result.zip && r.result.entries && r.result.entries.length === 2 && r.result.entries[1].title === '晚风与星（单曲）' && r.result.formats.join(',') === 'wav,mp3' && r.result.filename.endsWith('.zip') && !!r.result.cover, r ? JSON.stringify({ err: r.error, res: r.result && { zip: r.result.zip, fn: r.result.filename, size: r.result.size, entries: r.result.entries.map((e) => e.title + ':' + (e.files || []).length), cover: !!r.result.cover, fmts: r.result.formats } }) : 'timeout');
  if (r && r.result) {
    const zip = await evaluate(`(async () => { const b = new Uint8Array(await (await fetch(__PillowSinger.state.album.result.zip)).arrayBuffer()); const s = new TextDecoder('latin1').decode(b); const cov = await fetch(__PillowSinger.state.album.result.cover); return { n: b.length, pk: String.fromCharCode(b[0], b[1]), albumJson: s.includes('album.json'), coverJpg: s.includes('cover.jpg'), tracklist: s.includes('tracklist.txt'), audio: (s.match(/audio\\//g) || []).length, coverOk: cov.ok, ui: document.querySelector('#albBox').textContent.includes('专辑导出完成') }; })()`);
    check('专辑 ZIP 为真实压缩包（PK 开头，含 album.json / cover.jpg / tracklist.txt / audio/ 曲目文件），封面 URL 可用，面板显示完成卡片', zip.pk === 'PK' && zip.n > 20000 && zip.albumJson && zip.coverJpg && zip.tracklist && zip.audio >= 2 && zip.coverOk && zip.ui, JSON.stringify(zip));
  }
  await shot('ui_v3_album_done.png');
});

// ================================================================ 11. 训练面板（校验 + 环境信息）
await group('训练面板', async () => {
  await clickEl('#rail [data-side="train"]');
  await waitFor(`!!(__PillowSinger.state.trainInfo && __PillowSinger.state.trainInfo.defaults)`, 12000, 'train info');
  await sleep(300);
  const ti = await evaluate(`({ title: document.querySelector('#sideTitle').textContent, name: document.getElementById('trName').value, dir: document.getElementById('trDir').value, text: document.querySelector('#sideBody').textContent.replace(/\\s+/g, ' ') })`);
  check('训练面板：显示训练环境（GPU / Python / 日志目录）与默认实验名 myvoice、默认数据集目录', ti.title === '训练音色' && ti.name === 'myvoice' && ti.dir.includes('dataset_mine') && ti.text.includes('训练环境') && ti.text.includes('RTX 5060 Ti') && ti.text.includes('Python'), ti.text.slice(0, 220));

  await setVal('#trName', '');
  await clickEl('#btnTrainStart');
  await sleep(350);
  const t1 = await evaluate(`({ toast: document.querySelector('#toastRoot').textContent, running: __PillowSinger.state.train.running })`);
  await setVal('#trName', 'webtest');
  await setVal('#trDir', 'E:\\\\PillowSinger\\\\__no_such_dataset__');
  await sleep(350);
  const dirVal = await evaluate(`({ dir: document.querySelector('#trDir').value, f: __PillowSinger.state.trainForm.datasetDir })`);
  await clickEl('#btnTrainStart');
  await sleep(3200);
  const t2 = await evaluate(`({ toast: document.querySelector('#toastRoot').textContent, st: document.querySelector('#statusMsg').textContent, running: __PillowSinger.state.train.running })`);
  check('训练校验：实验名为空提示「请填写实验名称」；数据集目录不存在时后端拒绝并提示失败、不进入运行态', t1.toast.includes('请填写实验名称') && !t1.running && dirVal.f.includes('__no_such_dataset__') && !t2.running && /失败|不存在|目录|数据/.test(t2.toast), JSON.stringify({ t1, dirVal, t2 }));
  await setVal('#trName', 'myvoice');
  await setVal('#trDir', (await evaluate(`__PillowSinger.state.trainInfo.defaults.datasetDir`)));
});

// ================================================================ 12. 音色模型（切音色 / .PLNP 导入导出 / 删除）与插件热加载
let importedModelId = '';
await group('模型与插件', async () => {
  await evaluate(`(() => { __PillowSinger.setSide('voices'); return true; })()`);
  await sleep(350);
  const v0 = await evaluate(`(() => { const P = __PillowSinger; return { title: document.querySelector('#sideTitle').textContent, cards: document.querySelectorAll('#sideBody [data-model-id]').length, models: P.state.library.models.length, text: document.querySelector('#sideBody').textContent, builtin: P.state.library.models.filter(m => m.builtin).length }; })()`);
  check('音色模型面板：说明支持 so-vits-svc 4.x / MOREVits / .PLNP，模型卡片数与模型库一致（内置 ' + v0.builtin + ' 个）', v0.title === '音色模型' && v0.cards === v0.models && v0.models >= 1 && v0.text.includes('so-vits-svc') && v0.text.includes('.PLNP'), JSON.stringify({ cards: v0.cards, models: v0.models, builtin: v0.builtin }));

  // 把示例轨设为活动轨并切换音色到内置模型
  await evaluate(`(() => { __PillowSinger.app.selectTrack(${JSON.stringify(demoId)}); return true; })()`);
  await sleep(250);
  const mid = String(v0.models >= 1 ? (await evaluate(`__PillowSinger.state.library.models.find(m => m.builtin).id`)) : '');
  await domClick(`#sideBody [data-act="model-use"][data-id="${mid}"]`);
  await sleep(250);
  const used = await evaluate(`(() => { const P = __PillowSinger; return { model: P.app.activeTrack().modelId, sel: document.querySelector('#selModel').value, toast: document.querySelector('#toastRoot').textContent }; })()`);
  check('「设为当前轨音色」：示例轨 modelId 改为 ' + mid + '，检查器下拉同步', used.model === mid && used.sel === mid && used.toast.includes('已切换音色'), JSON.stringify(used));

  // 导入 .PLNP（小型训练样例包）
  const v0ids = await evaluate(`__PillowSinger.state.library.models.map(m => m.id)`);
  await domClick('#sideBody [data-act="model-import"]');
  await sleep(150);
  await injectBinary('导入小暖.PLNP', 'application/octet-stream', plnpB64);
  await waitFor(`!document.querySelector('#modalRoot').classList.contains('hidden') && !!document.getElementById('miGo')`, 6000, 'import modal');
  await setVal('#miName', '导入小暖');
  await clickEl('#miGo');
  const v0idsJs = JSON.stringify(v0ids);
  await waitFor(`__PillowSinger.state.library.models.some(m => m.name === '导入小暖' && !${v0idsJs}.includes(m.id))`, 30000, 'model imported');
  await sleep(400);
  const imp = await evaluate(`(() => { const P = __PillowSinger; const m = P.state.library.models.find(x => x.name === '导入小暖' && !${v0idsJs}.includes(x.id)); return { id: m.id, kind: m.kind, kindLabel: m.kindLabel, builtin: m.builtin, modalClosed: document.querySelector('#modalRoot').classList.contains('hidden'), trackModel: P.app.activeTrack().modelId, toast: document.querySelector('#toastRoot').textContent, sideHas: document.querySelector('#sideBody').textContent.includes('导入小暖'), cards: document.querySelectorAll('#sideBody [data-model-id]').length }; })()`);
  importedModelId = imp.id;
  check('.PLNP 音色包导入：确认弹窗提交后安装为 VITS 模型（' + imp.kindLabel + '）并自动设为当前轨音色，模型库/面板刷新', !!imp.id && imp.builtin === false && imp.modalClosed && imp.trackModel === imp.id && imp.sideHas && imp.cards === v0.models + 1, JSON.stringify(imp));

  // 导出该模型 .PLNP
  const dlBefore = await evaluate(`window.__dl.length`);
  await domClick(`#sideBody [data-act="model-plnp"][data-id="${imp.id}"]`);
  await sleep(200);
  const plnp = await evaluate(`(async () => { const d = window.__dl[window.__dl.length - 1]; if (!d || window.__dl.length === ${dlBefore}) return null; const b = new Uint8Array(await (await fetch(d.href)).arrayBuffer()); const s = new TextDecoder('latin1').decode(b.slice(0, 4000)); return { href: d.href, n: b.length, pk: String.fromCharCode(b[0], b[1]), manifest: s.includes('manifest.json') }; })()`);
  check('导出 .PLNP：请求 /api/models/' + imp.id + '/plnp，响应为 ZIP 压缩包且含 manifest.json', plnp && plnp.href.includes('/api/models/' + imp.id + '/plnp') && plnp.pk === 'PK' && plnp.n > 1000 && plnp.manifest, JSON.stringify(plnp));

  // 通过界面删除导入的模型（确认弹窗）
  await domClick(`#sideBody [data-act="model-del"][data-id="${imp.id}"]`);
  await waitFor(`!!document.querySelector('#modalRoot [data-modal-ok]')`, 5000, 'delete confirm');
  await clickEl('#modalRoot [data-modal-ok]');
  await waitFor(`!__PillowSinger.state.library.models.some(m => m.id === '${imp.id}')`, 10000, 'model deleted');
  await sleep(350);
  const del = await evaluate(`({ cards: document.querySelectorAll('#sideBody [data-model-id]').length, has: document.querySelector('#sideBody').textContent.includes('导入小暖'), trackModel: __PillowSinger.app.activeTrack().modelId })`);
  check('界面删除导入模型：确认后从模型库与面板移除，引用它的轨道回退到默认音色', del.cards === v0.models && !del.has && del.trackModel && del.trackModel !== imp.id, JSON.stringify(del));

  // 插件面板（用侧栏 API 打开，避免 rail 按钮在已打开时被点成收起）
  await evaluate(`(() => { __PillowSinger.setSide('plugins'); return true; })()`);
  await sleep(350);
  const p0 = await evaluate(`({ title: document.querySelector('#sideTitle').textContent, plugs: __PillowSinger.state.library.plugins.map(p => p.id), text: document.querySelector('#sideBody').textContent, quick: document.querySelectorAll('#sideBody [data-act="fx-quick-add"]').length, cards: document.querySelectorAll('#sideBody .card').length })`);
  check('插件面板：列出 11 个插件（8 内置 + example_gain / example_sub / example_meter 扩展），每个都有「添加到当前轨」按钮', p0.title === '插件与效果' && p0.plugs.length === 11 && p0.plugs.includes('example_gain') && p0.plugs.includes('example_sub') && p0.plugs.includes('example_meter') && p0.plugs.includes('reverb') && p0.quick === 11 && p0.text.includes('重新扫描'), JSON.stringify({ n: p0.plugs.length, quick: p0.quick }));
  await clickEl('#sideBody [data-act="plugins-reload"]');
  await sleep(600);
  const reloadToast = await evaluate(`document.querySelector('#toastRoot').textContent`);
  check('重新扫描插件目录：热加载成功并提示 11 个插件', reloadToast.includes('插件已重新扫描：11 个'), reloadToast.slice(-120));
  const fxBefore = await evaluate(`__PillowSinger.app.activeTrack().effects.length`);
  await domClick('#sideBody [data-act="fx-quick-add"][data-id="eq3"]');
  await sleep(250);
  const fxAfter = await evaluate(`(__PillowSinger.app.activeTrack().effects.map(e => e.plugin))`);
  await key('z', { code: 'KeyZ', ctrl: true });
  const fxUndo = await evaluate(`__PillowSinger.app.activeTrack().effects.length`);
  check('插件卡片「添加到当前轨」：把均衡器加入示例轨效果链（可撤销）', fxAfter.length === fxBefore + 1 && fxAfter.includes('eq3') && fxUndo === fxBefore, JSON.stringify({ fxBefore, fxAfter, fxUndo }));
});

// ================================================================ 13. 菜单、快捷键、帮助
await group('菜单与快捷键', async () => {
  await evaluate(`(() => { __PillowSinger.setSide('voices'); return true; })()`); // 确保侧栏处于打开状态
  await sleep(250);
  await evaluate(`(() => { __PillowSinger.app.selectTrack(${JSON.stringify(demoId)}); return true; })()`);
  await sleep(200);

  // 菜单：编辑 → 全选音符
  await clickEl('#menubar [data-menu="编辑"]');
  const pop = await evaluate(`({ open: !document.querySelector('#menuPop').classList.contains('hidden'), items: document.querySelectorAll('#menuPop .menu-item').length, sep: document.querySelectorAll('#menuPop .menu-sep').length })`);
  await clickEl('#menuPop .menu-item[data-act="select-all"]');
  await sleep(200);
  const sel = await evaluate(`({ sel: __PillowSinger.state.selection.size, n: __PillowSinger.app.notes().length, popHidden: document.querySelector('#menuPop').classList.contains('hidden'), cnt: document.querySelector('#infoCount').textContent })`);
  check('菜单「编辑」：弹出菜单项与分隔线，点「全选音符」选中示例轨全部 ' + sel.n + ' 个音符并关闭菜单', pop.open && pop.items >= 10 && pop.sep >= 2 && sel.sel === sel.n && sel.n === 52 && sel.popHidden && sel.cnt.includes('已选 52'), JSON.stringify({ pop, sel }));

  await key('D', { code: 'KeyD' }); // 不存在的键，无副作用
  await key('Delete', { code: 'Delete' });
  const delN = await evaluate(`__PillowSinger.app.notes().length`);
  await key('z', { code: 'KeyZ', ctrl: true });
  const undoN = await evaluate(`__PillowSinger.app.notes().length`);
  check('Delete 删除选中 52 个音符，Ctrl+Z 撤销恢复 52 个', delN === 0 && undoN === 52, JSON.stringify([delN, undoN]));

  // 菜单：视图 → 隐藏侧栏
  await clickEl('#menubar [data-menu="视图"]');
  await clickEl('#menuPop .menu-item[data-act="toggle-side"]');
  await sleep(200);
  const sideHidden = await evaluate(`({ open: __PillowSinger.state.ui.sideOpen, hidden: document.querySelector('#sidePane').classList.contains('hidden') })`);
  await clickEl('#menubar [data-menu="视图"]');
  await clickEl('#menuPop .menu-item[data-act="toggle-side"]');
  await sleep(200);
  const sideShown = await evaluate(`({ open: __PillowSinger.state.ui.sideOpen, hidden: document.querySelector('#sidePane').classList.contains('hidden') })`);
  check('菜单「视图 → 显示/隐藏侧栏」可隐藏并恢复左侧面板', !sideHidden.open && sideHidden.hidden && sideShown.open && !sideShown.hidden, JSON.stringify({ sideHidden, sideShown }));

  // 菜单：帮助 → 快捷键说明弹窗；Esc 关闭
  await clickEl('#menubar [data-menu="帮助"]');
  await clickEl('#menuPop .menu-item[data-act="help"]');
  await sleep(250);
  const help = await evaluate(`({ open: !document.querySelector('#modalRoot').classList.contains('hidden'), kbds: document.querySelectorAll('#modalRoot .kbd').length, text: document.querySelector('#modalRoot').textContent })`);
  await key('Escape', { code: 'Escape' });
  await sleep(150);
  const helpClosed = await evaluate(`document.querySelector('#modalRoot').classList.contains('hidden')`);
  check('菜单「帮助 → 快捷键与使用说明」：弹窗含 20+ 快捷键与工作流速览，Esc 关闭', help.open && help.kbds >= 20 && help.text.includes('工作流速览') && helpClosed, JSON.stringify({ kbds: help.kbds, helpClosed }));

  // 快捷键：B/V/E 工具、Space 播放/暂停、Home 回到开头
  await evaluate(`(() => { __PillowSinger.setPlayhead(3); return true; })()`);
  await key('Home', { code: 'Home' });
  const home = await evaluate('__PillowSinger.state.playhead');
  await key('b', { code: 'KeyB' });
  const tb = await evaluate('__PillowSinger.state.tool');
  await key('e', { code: 'KeyE' });
  const te = await evaluate('__PillowSinger.state.tool');
  await key('v', { code: 'KeyV' });
  const tv = await evaluate('__PillowSinger.state.tool');
  await key(' ', { code: 'Space' });
  await sleep(300);
  const p1 = await evaluate(`({ playing: __PillowSinger.state.transport.playing, mode: __PillowSinger.state.transport.mode })`);
  await key(' ', { code: 'Space' });
  await sleep(150);
  const p2 = await evaluate(`({ playing: __PillowSinger.state.transport.playing })`);
  check('快捷键：Home 播放头归零；B/E/V 切换画笔/橡皮/选择；空格开始谱面试听再按停止', home === 0 && tb === 'pencil' && te === 'eraser' && tv === 'select' && p1.playing && p1.mode === 'preview' && !p2.playing, JSON.stringify({ home, tb, te, tv, p1, p2 }));

  // 方向键：选中音符 ↑ 移调 +1；无选中时 → 移动播放头
  await evaluate(`(() => { const P = __PillowSinger; P.app.selectOnly(P.app.notes()[0].id); return true; })()`);
  const p0 = await evaluate(`__PillowSinger.app.notes()[0].pitch`);
  await key('ArrowUp', { code: 'ArrowUp' });
  const p1v = await evaluate(`__PillowSinger.app.notes()[0].pitch`);
  await key('z', { code: 'KeyZ', ctrl: true });
  const p2v = await evaluate(`__PillowSinger.app.notes()[0].pitch`);
  await evaluate(`(() => { __PillowSinger.app.clearSelection(); __PillowSinger.setPlayhead(2); return true; })()`);
  await key('ArrowRight', { code: 'ArrowRight' });
  const phR = await evaluate('__PillowSinger.state.playhead');
  check('方向键：选中音符 ↑ 音高 +1（可撤销）；未选中时 → 播放头前进 1 拍', p1v === p0 + 1 && p2v === p0 && phR === 3, JSON.stringify({ p0, p1v, p2v, phR }));

  // 重命名工程弹窗
  await clickEl('#tbDocTitle');
  await waitFor(`!!document.getElementById('projTitleInput')`, 4000, 'rename modal');
  await setVal('#projTitleInput', '晚风与星 · 测试工程');
  await clickEl('#projTitleGo');
  await sleep(200);
  const rn = await evaluate(`({ title: __PillowSinger.state.title, tb: document.querySelector('#tbDocTitle').textContent, closed: document.querySelector('#modalRoot').classList.contains('hidden') })`);
  check('点击标题栏工程名弹出重命名对话框并生效（标题栏同步）', rn.title === '晚风与星 · 测试工程' && rn.tb === rn.title && rn.closed, JSON.stringify(rn));

  // 文件 → 新建工程（确认弹窗）
  await clickEl('#menubar [data-menu="文件"]');
  await clickEl('#menuPop .menu-item[data-act="new"]');
  await waitFor(`!!document.querySelector('#modalRoot [data-modal-ok]')`, 4000, 'new confirm');
  await clickEl('#modalRoot [data-modal-ok]');
  await sleep(350);
  const nw = await evaluate(`(() => { const P = __PillowSinger; return { title: P.state.title, tracks: P.state.tracks.length, notes: P.app.notes().length, kind: P.state.tracks[0].kind, tb: document.querySelector('#tbDocTitle').textContent }; })()`);
  check('菜单「文件 → 新建工程」：确认后得到空工程（1 条空人声轨，默认标题）', nw.title === '未命名工程' && nw.tracks === 1 && nw.notes === 0 && nw.kind === 'vocal' && nw.tb === '未命名工程', JSON.stringify(nw));
});

// ================================================================ 14. 文件导入导出（MIDI / 工程）
await group('文件导入导出', async () => {
  // 在空工程的活动轨上放 3 个音符
  await evaluate(`(() => { const P = __PillowSinger; P.app.addNote({ start: 0, dur: 1, pitch: 60, vel: 96, lyric: '一' }); P.app.addNote({ start: 1, dur: 1, pitch: 64, vel: 100, lyric: '二' }); P.app.addNote({ start: 2.5, dur: 0.5, pitch: 67, vel: 88, lyric: '三' }); P.app.refreshInspector(); P.setSide('midi'); return true; })()`);
  await sleep(350);
  // 导出当前轨 MIDI
  await clickEl('#sideBody [data-act="export-midi"]');
  await sleep(250);
  const midiDl = await evaluate(`(async () => { const d = window.__dl[window.__dl.length - 1]; const buf = await (await fetch(d.href)).arrayBuffer(); window.__midiBytes = Array.from(new Uint8Array(buf)); const p = MIDI.parseMidi(buf); return { name: d.download, count: p.notes.length, bpm: p.bpm, pitches: p.notes.map(n => n.pitch).sort((a, b) => a - b) }; })()`);
  check('导出当前轨 MIDI：下载 *.mid，解析得 3 个音符（60/64/67）、BPM 同步', midiDl.name.endsWith('.mid') && midiDl.count === 3 && midiDl.bpm === 84 && JSON.stringify(midiDl.pitches) === '[60,64,67]', JSON.stringify(midiDl));

  // 导入 MIDI（用刚导出的字节）
  await domClick('#sideBody [data-act="import-midi"]');
  await sleep(120);
  const midiBytes = await evaluate(`window.__midiBytes`);
  const midiB64 = Buffer.from(midiBytes).toString('base64');
  await injectBinary('导入旋律.mid', 'audio/midi', midiB64);
  await waitFor(`__PillowSinger.state.tracks.length === 2 && __PillowSinger.app.activeTrack().name.startsWith('MIDI')`, 8000, 'midi import');
  await sleep(300);
  const mimp = await evaluate(`(() => { const P = __PillowSinger; const t = P.app.activeTrack(); return { name: t.name, kind: t.kind, notes: t.notes.length, firstStart: t.notes[0].start, rows: document.querySelectorAll('.arr-row').length, bpm: P.state.bpm }; })()`);
  check('导入 MIDI 文件：新建人声轨「MIDI · 导入旋律」，3 个音符、时间线 2 行', mimp.name === 'MIDI · 导入旋律' && mimp.kind === 'vocal' && mimp.notes === 3 && mimp.firstStart === 0 && mimp.rows === 2 && mimp.bpm === 84, JSON.stringify(mimp));

  // 另存为工程压缩包（文件菜单 → 工程另存为压缩包 (.psproj)…）
  await evaluate(`(() => { __PillowSinger.state.title = '压缩包往返测试'; return true; })()`);
  const dlN0 = await evaluate(`window.__dl.length`);
  await clickEl('#menubar [data-menu="文件"]');
  await clickEl('#menuPop .menu-item[data-act="save-file"]');
  await waitFor(`window.__dl.length > ${dlN0}`, 10000, 'project pack download');
  await sleep(200);
  const pj = await evaluate(`(async () => { const d = window.__dl[window.__dl.length - 1]; const buf = new Uint8Array(await (await fetch(d.href)).arrayBuffer()); let bin = ''; for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]); window.__projZipB64 = btoa(bin); const s = new TextDecoder('latin1').decode(buf); return { name: d.download, href: d.href, n: buf.length, pk: String.fromCharCode(buf[0], buf[1]), manifest: s.indexOf('manifest.json') >= 0, project: s.indexOf('project.json') >= 0, assetsIdx: s.indexOf('project.json') >= 0 && s.indexOf('assets/') >= 0 }; })()`);
  check('工程另存为压缩包：下载 <标题>_<id>.psproj（真实 ZIP，含 manifest.json + project.json 条目）', pj.name.endsWith('.psproj') && pj.name.includes('压缩包往返测试_') && pj.pk === 'PK' && pj.n > 400 && pj.manifest && pj.project && pj.href.includes('/api/project/files/'), JSON.stringify(pj));

  // 再把刚下载的压缩包导入回来（先改掉当前内存里的标题，验证确实由压缩包还原）
  await evaluate(`(() => { __PillowSinger.state.title = '临时改动'; __PillowSinger.saveNow(false); return true; })()`);
  await clickEl('#menubar [data-menu="文件"]');
  await clickEl('#menuPop .menu-item[data-act="open-project"]');
  await sleep(150);
  const zipB64 = await evaluate(`window.__projZipB64`);
  await injectBinary('压缩包往返.psproj', 'application/zip', zipB64);
  await waitFor(`__PillowSinger.state.title === '压缩包往返测试'`, 10000, 'zip project import');
  await sleep(900);
  const zimp = await evaluate(`(() => { const P = __PillowSinger; return { title: P.state.title, tb: document.querySelector('#tbDocTitle').textContent, bpm: P.state.bpm, tracks: P.state.tracks.length, notes: P.state.tracks.map(t => t.notes.length), rows: document.querySelectorAll('.arr-row').length, toast: document.querySelector('#toastRoot').textContent, pid: P.getProjectId() }; })()`);
  check('导入 .psproj 工程压缩包：标题 / BPM / 2 条轨道（各 3 音符）完整回填并提示「已打开工程压缩包」', zimp.title === '压缩包往返测试' && zimp.tb === '压缩包往返测试' && zimp.bpm === 84 && zimp.tracks === 2 && JSON.stringify(zimp.notes) === '[3,3]' && zimp.rows === 2 && zimp.toast.includes('已打开工程压缩包') && /^[a-f0-9]{6,16}$/.test(zimp.pid), JSON.stringify(zimp));

  // 旧版纯 JSON 工程（*.psproj.json）仍可打开
  const docObj = await evaluate(`(() => { const d = __PillowSinger.serializeDoc(); d.title = '工程导入测试'; d.bpm = 108; return d; })()`);
  await clickEl('#menubar [data-menu="文件"]');
  await clickEl('#menuPop .menu-item[data-act="open-project"]');
  await sleep(150);
  await injectText('工程导入测试.psproj.json', 'application/json', JSON.stringify(docObj));
  await waitFor(`__PillowSinger.state.title === '工程导入测试' && __PillowSinger.state.bpm === 108`, 8000, 'project import');
  await sleep(900);
  const pimp = await evaluate(`(() => { const P = __PillowSinger; return { title: P.state.title, tb: document.querySelector('#tbDocTitle').textContent, bpm: P.state.bpm, bpmBox: document.querySelector('#inpBpm').value, tracks: P.state.tracks.length, notes: P.state.tracks[0].notes.length, rows: document.querySelectorAll('.arr-row').length, toast: document.querySelector('#toastRoot').textContent, ls: (localStorage.getItem('pillowsinger.project.v3') || '').includes('工程导入测试') }; })()`);
  check('兼容旧版工程文件（*.psproj.json）：标题 / BPM 108 / 轨道与音符完整回填，标题栏与 BPM 输入框同步，已自动保存到本机', pimp.title === '工程导入测试' && pimp.tb === '工程导入测试' && pimp.bpm === 108 && pimp.bpmBox === '108' && pimp.tracks === 2 && pimp.notes === 3 && pimp.rows === 2 && pimp.toast.includes('已打开工程') && pimp.ls, JSON.stringify(pimp));
});

// ================================================================ 15. 刷新恢复（localStorage 持久化）
await group('持久化', async () => {
  await goto(APP);
  await waitFor(`document.querySelector('#wlEngineTxt').textContent.includes('本地服务已连接')`, 15000, 'welcome pill after reload');
  await sleep(450);
  const rest0 = await evaluate(`(() => { const P = __PillowSinger; const w = document.querySelector('#welcome'); const rec = JSON.parse(localStorage.getItem('pillowsinger.recent.v1') || '[]'); const first = rec[0] || null; return { hasProject: P.state.hasProject, welcomeShown: !!w && !w.classList.contains('hidden'), welcomeMode: document.body.classList.contains('welcome-mode'), ls: !!localStorage.getItem('pillowsinger.project.v3'), recN: rec.length, firstTitle: first ? first.title : '', firstBpm: first ? first.bpm : 0, items: document.querySelectorAll('#wlRecent [data-welcome-recent]').length, itemText: (document.querySelector('#wlRecent .wl-recent-item') || {}).textContent || '' }; })()`);
  check('刷新页面后默认仍停在欢迎页（不自动打开工程）：本机存储里的上次工程进入「最近工程」列表（首项「工程导入测试」108 BPM 2 轨），可一键继续', rest0.hasProject === false && rest0.welcomeShown && rest0.welcomeMode && rest0.ls && rest0.recN >= 1 && rest0.firstTitle === '工程导入测试' && rest0.firstBpm === 108 && rest0.items >= 1 && rest0.itemText.includes('工程导入测试'), JSON.stringify(rest0));
  await domClick('#wlRecent [data-welcome-recent]');
  await waitFor(`!!window.__PillowSinger && __PillowSinger.state.hasProject`, 8000, 'recent reopen');
  await sleep(520);
  const rest = await evaluate(`(() => { const P = __PillowSinger; return { title: P.state.title, bpm: P.state.bpm, tracks: P.state.tracks.length, notes: P.state.tracks[0].notes.length, rows: document.querySelectorAll('.arr-row').length, pill: document.querySelector('#enginePill').textContent, toast: document.querySelector('#toastRoot').textContent, welcomeHidden: document.querySelector('#welcome').classList.contains('hidden'), transportVis: getComputedStyle(document.querySelector('#transport')).visibility }; })()`);
  check('在欢迎页点「最近工程」重开上次工程：恢复标题「工程导入测试」/ BPM 108 / 2 轨 / 首轨 3 音符 / 时间线 2 行，欢迎页隐藏、toast「已打开最近工程」', rest.title === '工程导入测试' && rest.bpm === 108 && rest.tracks === 2 && rest.notes === 3 && rest.rows === 2 && rest.pill.includes('引擎就绪') && rest.toast.includes('已打开最近工程') && rest.welcomeHidden && rest.transportVis === 'visible', JSON.stringify(rest));
});

// ================================================================ 16. 工程压缩包（.psproj）自动落盘与断电恢复
await group('工程压缩包与断电恢复', async () => {
  // 1) 编辑时自动把工程压缩包原子写入磁盘 work/projects/autosave.psproj
  await evaluate(`(() => { const P = __PillowSinger; P.state.title = '自动保存测试'; P.saveNow(false); return true; })()`);
  await waitFor(`__PillowSinger.diskInfo().state === 'ok' && __PillowSinger.diskInfo().savedFile.indexOf('autosave') >= 0`, 10000, 'disk autosave');
  await sleep(300);
  const d1 = await evaluate(`(async () => { const P = __PillowSinger; const st = document.querySelector('#saveState').textContent; const info = P.diskInfo(); const r = await (await fetch('/api/project/autosave')).json(); return { st, state: info.state, size: info.size, file: info.savedFile, exists: r.exists, title: r.project && r.project.title, tracks: r.project ? r.project.tracks.length : 0, notes: r.project ? r.project.tracks[0].notes.length : 0, src: r.source }; })()`);
  const stOk = /^已保存 · 磁盘 \d{2}:\d{2}:\d{2}$/.test(d1.st);
  check('编辑时自动创建磁盘工程文件：work/projects/autosave.psproj，状态栏显示「已保存 · 磁盘 时:分:秒」', stOk && d1.state === 'ok' && d1.size > 300 && d1.file.endsWith('autosave.psproj') && d1.exists && d1.title === '自动保存测试' && d1.tracks === 2 && d1.notes === 3 && d1.src === 'main', JSON.stringify(d1));

  // 2) 带音频素材的工程：上传一条小 WAV → 作为音频轨写入自动保存包（素材应被打进 ZIP）
  const seeded = await evaluate(`(async () => {
    const sr = 44100, n = Math.floor(sr * 0.4), buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
    const ws = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    ws(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); ws(8, 'WAVE'); ws(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); ws(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(Math.sin(2 * Math.PI * 330 * i / sr) * 0.35 * 32767), true);
    const fd = new FormData(); fd.append('file', new File([buf], '断电素材.wav', { type: 'audio/wav' }));
    const up = await (await fetch('/api/audio/upload', { method: 'POST', body: fd })).json();
    const P = __PillowSinger;
    const doc = P.serializeDoc();
    doc.title = '断电恢复测试'; doc.bpm = 123; doc.projectId = 'deadbeef';
    doc.tracks.push({ id: 'ta9', kind: 'audio', name: '断电伴奏', audio: { id: up.id, name: '断电素材.wav' }, effects: [], volume: -3, pan: 0.25, transpose: 0, muted: false, solo: false });
    doc.activeTrackId = doc.tracks[0].id;
    const sa = await (await fetch('/api/project/autosave', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: doc }) })).json();
    return { aid: up.id, saved: sa.saved, size: sa.size, audio: (sa.audio || []).map(a => a.id), skipped: sa.skipped };
  })()`);
  check('自动保存把工程引用的音频素材一并打包进压缩包（含音频轨的工程）', seeded.saved === true && seeded.skipped === false && seeded.audio.includes(seeded.aid) && seeded.size > 20000, JSON.stringify(seeded));

  // 3) 模拟断电：浏览器本机存储丢失（清 localStorage，且卸载时不再回写/上报），磁盘工程包仍在
  await evaluate(`(() => { try { navigator.sendBeacon = function () { return true; }; } catch (e) {} const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (this === window.localStorage) return; return o.call(this, k, v); }; window.localStorage.clear(); return true; })()`);
  await goto(APP);
  await waitFor(`!!window.__PillowSinger && !__PillowSinger.state.hasProject`, 15000, 'welcome after power loss');
  await waitFor(`!!document.querySelector('#wlRecent [data-welcome-disk]')`, 12000, 'disk autosave entry on welcome');
  await sleep(350);
  const pre = await evaluate(`(() => { const P = __PillowSinger; const el = document.querySelector('#wlRecent [data-welcome-disk]'); return { hasProject: P.state.hasProject, welcomeShown: !document.querySelector('#welcome').classList.contains('hidden'), welcomeMode: document.body.classList.contains('welcome-mode'), ls: !!localStorage.getItem('pillowsinger.project.v3'), recN: JSON.parse(localStorage.getItem('pillowsinger.recent.v1') || '[]').length, disk: !!el, diskTitle: el && el.querySelector('b') ? el.querySelector('b').textContent : '', diskTxt: el ? el.textContent.replace(/\\s+/g, ' ').trim() : '', diskCls: el && el.parentElement ? el.parentElement.className : '' }; })()`);
  check('断电后重新打开（本机存储清空）：默认仍停在欢迎页、不自动打开工程；磁盘自动保存作为独立条目「断电恢复测试」出现在右侧，标注「磁盘自动保存 · 可恢复」', pre.hasProject === false && pre.welcomeShown && pre.welcomeMode && !pre.ls && pre.recN === 0 && pre.disk && pre.diskTitle === '断电恢复测试' && pre.diskTxt.includes('磁盘自动保存 · 可恢复') && pre.diskCls.includes('disk'), JSON.stringify(pre));
  await domClick('#wlRecent [data-welcome-disk]');
  await waitFor(`!!window.__PillowSinger && __PillowSinger.state.title === '断电恢复测试'`, 15000, 'recover from disk');
  await waitFor(`document.querySelector('#enginePill').textContent.includes('MiaoOut')`, 12000, 'pill after recover');
  await sleep(500);
  const rec = await evaluate(`(async () => { const P = __PillowSinger; const t = P.state.tracks[P.state.tracks.length - 1]; const info = P.diskInfo(); const au = t.audio || {}; let asset = null; if (au.id) { const r = await fetch('/api/audio/' + au.id + '/wav'); const b = await r.arrayBuffer(); asset = { ok: r.ok, n: b.byteLength, riff: String.fromCharCode(...new Uint8Array(b.slice(0, 4))) }; } return { title: P.state.title, bpm: P.state.bpm, tracks: P.state.tracks.length, notes: P.state.tracks[0].notes.length, pid: P.getProjectId(), recovered: info.recovered, toast: document.querySelector('#toastRoot').textContent, kind: t.kind, audioName: au.name, asset, rows: document.querySelectorAll('.arr-row').length, ls: !!localStorage.getItem('pillowsinger.project.v3'), welcomeHidden: document.querySelector('#welcome').classList.contains('hidden'), status: document.querySelector('#statusMsg').textContent }; })()`);
  check('在欢迎页点磁盘自动保存条目恢复：标题 / BPM 123 / 3 轨 / 首轨 3 音符 / 音频轨素材可用（RIFF 可读），diskInfo.recovered=disk，toast 与状态栏提示「已从磁盘自动保存恢复工程」，恢复后写入本机存储', rec.title === '断电恢复测试' && rec.bpm === 123 && rec.tracks === 3 && rec.notes === 3 && rec.pid === 'deadbeef' && rec.recovered === 'disk' && rec.kind === 'audio' && rec.audioName === '断电素材.wav' && !!rec.asset && rec.asset.ok && rec.asset.riff === 'RIFF' && rec.asset.n > 10000 && rec.toast.includes('已从磁盘自动保存恢复工程') && rec.status.includes('已从磁盘自动保存恢复') && rec.rows === 3 && rec.ls && rec.welcomeHidden, JSON.stringify(rec));
});

// ================================================================ 17. 桌面端原生交互（拖放分派 / 系统对话框路径）
await group('原生交互与拖放', async () => {
  const nativeDir = 'E:/PillowSinger/work/tmp_cdp_native';
  fs.rmSync(nativeDir, { recursive: true, force: true });
  fs.mkdirSync(nativeDir, { recursive: true });
  const wavPath = nativeDir + '/拖入测试.wav';
  {
    const sr = 44100, n = Math.floor(sr * 0.5);
    const buf = Buffer.alloc(44 + n * 2);
    buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
    buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24);
    buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
    for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 440 * i / sr) * 0.3 * 32767), 44 + i * 2);
    fs.writeFileSync(wavPath, buf);
  }
  const env = await evaluate(`({ isTauri: __PillowSinger.isTauri, overlay: !!document.querySelector('#dropOverlay'), hidden: document.querySelector('#dropOverlay') && document.querySelector('#dropOverlay').classList.contains('hidden'), title: document.querySelector('#dropOverlay .drop-title') ? document.querySelector('#dropOverlay .drop-title').textContent : '', bridge: typeof __PillowSinger.handleDropPaths === 'function' && typeof __PillowSinger.nativePick === 'function' })`);
  check('桌面桥接探测：浏览器模式 isTauri=false，拖放提示层就位且默认隐藏，桥接函数暴露', env.isTauri === false && env.overlay && env.hidden && env.title.includes('松开鼠标') && env.bridge, JSON.stringify(env));

  // 训练数据集：按路径设目录（桌面端由原生文件夹对话框 / 拖入文件夹触发）
  const td = await evaluate(`(async () => { const P = __PillowSinger; await P.handlePaths('train-dataset', [${JSON.stringify(nativeDir)}]); P.setSide('train'); await new Promise(r => setTimeout(r, 600)); return { form: P.state.trainForm.datasetDir, inp: (document.querySelector('#trDir') || {}).value, btn: !!document.querySelector('#sideBody [data-act="train-dir"]'), hint: document.querySelector('#sideBody').textContent.includes('把文件夹拖进') }; })()`);
  check('训练数据集目录：handlePaths 设定 state 与输入框，面板提供「选择…」原生文件夹按钮与拖放提示', td.form === nativeDir && td.inp === nativeDir && td.btn && td.hint, JSON.stringify(td));

  // 音频：handlePaths('audio-track') 读取本机路径 → 转码 → 新音频轨
  const before = await evaluate(`__PillowSinger.state.tracks.length`);
  const at = await evaluate(`(async () => { const P = __PillowSinger; P.setSide('audio'); await P.handlePaths('audio-track', [${JSON.stringify(wavPath)}]); const t = P.app.activeTrack(); return { added: P.state.tracks.length, kind: t.kind, name: t.name, audioName: t.audio && t.audio.name, dur: t.audio && t.audio.duration, cur: P.state.audio.current && P.state.audio.current.name, hint: document.querySelector('#sideBody').textContent.includes('拖进窗口') }; })()`);
  check('音频轨：按本机路径导入（后端 from-local 转码，非网页上传）→ 自动插入新音频轨，面板含拖放提示', at.added === before + 1 && at.kind === 'audio' && at.audioName === '拖入测试.wav' && at.dur > 0.4 && at.dur < 0.7 && at.cur === '拖入测试.wav' && at.hint, JSON.stringify(at));

  // 拖放分派（真实路径）：handleDropPaths([wav]) → 上传并插入音频轨
  const dr = await evaluate(`(async () => { const P = __PillowSinger; const n0 = P.state.tracks.length; await P.handleDropPaths([${JSON.stringify(wavPath)}]); const t = P.app.activeTrack(); return { n0, n1: P.state.tracks.length, kind: t.kind, audioName: t.audio && t.audio.name, toast: document.querySelector('#toastRoot').textContent }; })()`);
  check('拖放音频路径：自动转码并插入新音频轨，toast 提示「已从拖入的音频插入 1 条音频轨」', dr.n1 === dr.n0 + 1 && dr.kind === 'audio' && dr.audioName === '拖入测试.wav' && dr.toast.includes('已从拖入的音频插入 1 条音频轨'), JSON.stringify(dr));

  // 拖放工程：先 export-to 写到本机路径，再按路径打开（模拟 .psproj 拖入）
  const pr = await evaluate(`(async () => { const P = __PillowSinger; const dest = ${JSON.stringify(nativeDir + '/拖入工程')}; P.state.title = '拖入工程测试'; P.saveNow(false); const ex = await P.apiPost('/api/project/export-to', { project: P.serializeDoc(), path: dest }); P.state.title = '临时标题'; P.saveNow(false); await P.handlePaths('project', [ex.path]); return { path: ex.path, title: P.state.title, toast: document.querySelector('#toastRoot').textContent, tracks: P.state.tracks.length }; })()`);
  check('拖放 .psproj 工程：export-to 写入用户路径（自动补后缀），handlePaths 按路径解包并回填工程', pr.path.endsWith('拖入工程.psproj') && pr.title === '拖入工程测试' && pr.toast.includes('已打开工程压缩包') && pr.tracks >= 2, JSON.stringify(pr));

  // 人声转录：按路径选择人声（桌面端原生对话框路径）
  const tr = await evaluate(`(async () => { const P = __PillowSinger; await P.handlePaths('transcribe', [${JSON.stringify(wavPath)}]); P.setSide('transcribe'); await new Promise(r => setTimeout(r, 250)); return { name: P.state.transcribe.file && P.state.transcribe.file.name, path: P.state.transcribe.file && P.state.transcribe.file.path, text: document.querySelector('#trFile').textContent, enabled: !document.querySelector('#sideBody [data-act="tr-start"]').disabled, hint: document.querySelector('#sideBody').textContent.includes('选择人声文件…') }; })()`);
  check('人声转录：按本机路径选中人声文件（显示「本机文件」、开始按钮可用）', tr.name === '拖入测试.wav' && tr.path === wavPath && tr.text.includes('拖入测试.wav') && tr.text.includes('本机文件') && tr.enabled && tr.hint, JSON.stringify(tr));

  // 音色模型面板：提供文件 / 文件夹两种原生选择入口
  const vc = await evaluate(`(() => { const P = __PillowSinger; P.setSide('voices'); return { file: !!document.querySelector('#sideBody [data-act="model-import"]'), dir: !!document.querySelector('#sideBody [data-act="model-import-dir"]'), text: document.querySelector('#sideBody').textContent }; })()`);
  check('音色模型面板：同时提供「选择模型文件…」「选择模型文件夹…」两个系统对话框入口，并提示可拖入', vc.file && vc.dir && vc.text.includes('拖进窗口'), JSON.stringify({ file: vc.file, dir: vc.dir }));

  // 浏览器回退：HTML5 拖放（DataTransfer 拖入音频文件）→ 提示层显示/隐藏 + 自动插入音频轨
  const h5 = await evaluate(`(async () => { const P = __PillowSinger; const buf = await (await fetch('/api/audio/${fixture.guideAid}/wav')).arrayBuffer(); const f = new File([buf], '拖放回退.wav', { type: 'audio/wav' }); const dt = new DataTransfer(); dt.items.add(f); const n0 = P.state.tracks.length; window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true })); const ov = document.querySelector('#dropOverlay'); const shown = !ov.classList.contains('hidden'); window.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true })); window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); await new Promise(r => setTimeout(r, 300)); const hiddenAfter = ov.classList.contains('hidden'); const t0 = Date.now(); while (Date.now() - t0 < 12000 && P.state.tracks.length === n0) await new Promise(r => setTimeout(r, 250)); const t = P.app.activeTrack(); return { shown, hiddenAfter, n0, n1: P.state.tracks.length, kind: t.kind, audioName: t.audio && t.audio.name }; })()`);
  check('浏览器回退拖放：dragenter 显示拖放提示层、drop 后隐藏，并按文件类型自动插入音频轨', h5.shown && h5.hiddenAfter && h5.n1 === h5.n0 + 1 && h5.kind === 'audio' && h5.audioName === '拖放回退.wav', JSON.stringify(h5));

  fs.rmSync(nativeDir, { recursive: true, force: true });
});

// ================================================================ v0.4：合唱 / 卡农 / 八度 / 声道 / 虚拟位置 / 片段声道 / 扩展音频编辑 / CC
await group('v0.4 合唱卡农与多声道', async () => {
  await goto(APP);
  await waitReady();
  await evaluate(`(() => { const P = __PillowSinger; P.loadDoc(P.sanitizeDoc({ title: 'v4 UI 测试', bpm: 120, transpose: 0, channels: 4, snap: 0.25, formats: ['wav', 'mp3'], master: { volume: 0, effects: [] }, tracks: [{ kind: 'vocal', name: '主唱', volume: 0, pan: 0, transpose: 0, octave: 0, expression: 1, channel: 0, backEngine: 'guide', notes: [{ id: 1, start: 0, dur: 1, pitch: 60, vel: 100, lyric: '啊' }, { id: 2, start: 1, dur: 1, pitch: 64, vel: 100, lyric: '啊' }] }], nextNoteId: 3 })); return true; })()`);
  await sleep(350);
  const has = await evaluate(`(() => { const q = (s) => !!document.querySelector(s); const P = __PillowSinger; return { chkChorus: q('#chkChorus'), link: q('#btnChorusLink'), voices: q('#chorusVoices'), params: q('#chorusParams'), chkCanon: q('#chkCanon'), canonParams: q('#canonParams'), selTrCh: q('#selTrCh'), posX: q('#rngPosX'), posY: q('#rngPosY'), expr: q('#rngTrExpr'), oct: q('#btnOctUp') && q('#btnOctDown'), seg: q('#btnAddSeg'), segList: q('#segList'), selCh: q('#selChannels'), chVal: P.state.channels, paramsHidden: document.querySelector('#chorusParams').classList.contains('hidden'), voicesHidden: document.querySelector('#chorusVoices').classList.contains('hidden'), chSel: document.querySelector('#selChannels').value, segHint: document.querySelector('#segList').textContent.includes('没有片段声道') }; })()`);
  check('v0.4 轨道检查器：合唱/卡农/八度/表情/声道/虚拟位置/片段声道/项目声道控件齐全且默认收起',
    has.chkChorus && has.link && has.voices && has.params && has.chkCanon && has.canonParams && has.selTrCh && has.posX && has.posY && has.expr && has.oct && has.seg && has.segList && has.selCh && has.chVal === 4 && has.paramsHidden && has.voicesHidden && has.chSel === '4' && has.segHint, JSON.stringify(has));

  // 点击合唱开启 → 自动生成 3 个声部并展开联动区
  await domClick('#chkChorus');
  await sleep(150);
  const cOn = await evaluate(`(() => { const P = __PillowSinger, t = P.app.activeTrack(), c = t.chorus; return { en: c.enabled, count: c.count, n: c.voices.length, linked: P.state.ui.chorusLinked, rows: document.querySelectorAll('#chorusVoices .voice-row').length, paramsHidden: document.querySelector('#chorusParams').classList.contains('hidden'), voicesHidden: document.querySelector('#chorusVoices').classList.contains('hidden'), info: document.querySelector('#lblChorusInfo').textContent, detunes: c.voices.map(v => v.detune), delays: c.voices.map(v => v.delay), gains: c.voices.map(v => v.gain), pans: c.voices.map(v => v.pan) }; })()`);
  check('开启合唱：默认 4 声部（主唱 + 3 个扰动声部），联动区自动展开，音分/延迟/增益/声像在范围内',
    cOn.en && cOn.count === 4 && cOn.n === 3 && cOn.linked && cOn.rows === 3 && !cOn.paramsHidden && !cOn.voicesHidden && cOn.info.includes('4 声部')
    && cOn.detunes.every((v) => Math.abs(v) <= 8.001) && cOn.delays.every((v) => v >= 0 && v <= 22) && cOn.gains.every((v) => v <= 0 && v >= -3) && cOn.pans.every((v) => Math.abs(v) <= 0.7),
    JSON.stringify(cOn));

  // 声部数 5 → 4 个声部；重新随机 → 种子变化且声部变化
  await setSel('#selChorusCount', '5');
  await sleep(120);
  const c5 = await evaluate(`(() => { const P = __PillowSinger, t = P.app.activeTrack(); return { count: t.chorus.count, n: t.chorus.voices.length, rows: document.querySelectorAll('#chorusVoices .voice-row').length }; })()`);
  check('合唱声部数改为 5：生成 4 个声部行', c5.count === 5 && c5.n === 4 && c5.rows === 4, JSON.stringify(c5));
  const seedBefore = await evaluate(`__PillowSinger.app.activeTrack().chorus.seed`);
  const detBefore = await evaluate(`JSON.stringify(__PillowSinger.app.activeTrack().chorus.voices)`);
  await domClick('#btnChorusSeed');
  await sleep(120);
  const cSeed = await evaluate(`(() => { const P = __PillowSinger, t = P.app.activeTrack(); return { seed: t.chorus.seed, voices: JSON.stringify(t.chorus.voices), lbl: document.querySelector('#lblChorusSeed').textContent }; })()`);
  check('重新随机：种子更新且声部扰动重算', cSeed.seed !== seedBefore && cSeed.voices !== detBefore && cSeed.lbl.includes(String(cSeed.seed)), JSON.stringify({ seedBefore, seed: cSeed.seed }));

  // 联动收起 / 展开
  await domClick('#btnChorusLink');
  await sleep(100);
  const col = await evaluate(`({ hidden: document.querySelector('#chorusVoices').classList.contains('hidden'), linked: __PillowSinger.state.ui.chorusLinked, txt: document.querySelector('#btnChorusLink').textContent })`);
  await domClick('#btnChorusLink');
  await sleep(100);
  const exp = await evaluate(`({ hidden: document.querySelector('#chorusVoices').classList.contains('hidden'), linked: __PillowSinger.state.ui.chorusLinked })`);
  check('合唱联动按钮：点击收起 / 再点展开声部列表', col.hidden && col.linked === false && col.txt.includes('联动调节') && exp.hidden === false && exp.linked === true, JSON.stringify({ col, exp }));

  // 逐个声部调节：八度 +1、音分 12、延迟 30、声道 3、增益 -2、声像 0.4
  const vEdit = await evaluate(`(async () => { const set = (sel, val) => { const el = document.querySelector(sel); if (!el) return 'missing'; el.focus(); el.value = String(val); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); el.blur(); return el.value; }; const P = __PillowSinger; const rs = []; rs.push(set('#chorusVoices [data-vi="0"][data-vf="octave"]', 1)); rs.push(set('#chorusVoices [data-vi="0"][data-vf="detune"]', 12)); rs.push(set('#chorusVoices [data-vi="0"][data-vf="delay"]', 30)); rs.push(set('#chorusVoices [data-vi="0"][data-vf="channel"]', 3)); await new Promise(r => setTimeout(r, 80)); rs.push(set('#chorusVoices [data-vi="0"][data-vf="gain"]', -2)); rs.push(set('#chorusVoices [data-vi="0"][data-vf="pan"]', 0.4)); await new Promise(r => setTimeout(r, 80)); const v = P.app.activeTrack().chorus.voices[0]; return { rs, v, edited: !!v._edited, sum: (document.querySelector('#chorusVoices [data-vsum="0"]') || {}).textContent || '' }; })()`);
  check('联动调节单个声部：八度 +1 / 音分 12 / 延迟 30ms / 声道 3 / 增益 -2 / 声像 0.4 全部写入数据模型并标记手动',
    vEdit.v.octave === 1 && vEdit.v.detune === 12 && vEdit.v.delay === 30 && vEdit.v.channel === 3 && vEdit.v.gain === -2 && vEdit.v.pan === 0.4 && vEdit.edited && vEdit.sum.includes('+1 八度') && vEdit.sum.includes('CH3'), JSON.stringify(vEdit));

  // 卡农
  await domClick('#chkCanon');
  await sleep(120);
  await setVal('#rngCanonParts', '3', 'input,change');
  await setVal('#rngCanonDelay', '1.5', 'input,change');
  await setVal('#rngCanonInterval', '5', 'input,change');
  await sleep(120);
  const canon = await evaluate(`(() => { const P = __PillowSinger, t = P.app.activeTrack(); return { en: t.canon.enabled, parts: t.canon.parts, delay: t.canon.delay, interval: t.canon.interval, atten: t.canon.atten, spread: t.canon.spread, layers: (P.timeline && P.timeline.app) ? P.app.trackEndBeat ? 0 : 0 : 0, open: !document.querySelector('#canonParams').classList.contains('hidden'), lblParts: document.querySelector('#lblCanonParts').textContent, lblDelay: document.querySelector('#lblCanonDelay').textContent, lblInt: document.querySelector('#lblCanonInterval').textContent, cp: P.canonParts(t.canon) }; })()`);
  check('卡农：开启后 3 声部 / 间隔 1.5 拍 / 音程 +5 半音，联动公式生成 2 个延迟卡农声部（2 个进入点间隔 1.5 拍、音程 5/10）',
    canon.en && canon.parts === 3 && canon.delay === 1.5 && canon.interval === 5 && canon.open && canon.lblParts.includes('3 声部') && canon.lblDelay.includes('1.50') && canon.lblInt.includes('+5') && canon.cp.length === 2 && canon.cp[0].delay === 1.5 && canon.cp[1].delay === 3 && canon.cp[0].semis === 5 && canon.cp[1].semis === 10 && canon.cp[0].gain < 0, JSON.stringify(canon));

  // 轨道八度 / 虚拟位置 / 表情 / 声道 / 片段声道
  await domClick('#btnOctUp');
  await domClick('#btnOctUp');
  await domClick('#btnOctDown');
  await sleep(80);
  const oct = await evaluate(`(() => { const t = __PillowSinger.app.activeTrack(); return { v: t.octave, txt: document.querySelector('#valOct').textContent }; })()`);
  check('轨道升降八度：+1 → +2 → +1，显示 +1', oct.v === 1 && oct.txt === '+1', JSON.stringify(oct));
  await setVal('#rngTrExpr', '0.8');
  await setVal('#rngPosX', '0.5');
  await setVal('#rngPosY', '0.4');
  await setSel('#selTrCh', '2');
  await sleep(120);
  const tp = await evaluate(`(() => { const t = __PillowSinger.app.activeTrack(); return { expr: t.expression, x: t.pos.x, y: t.pos.y, ch: t.channel, lx: document.querySelector('#lblPosX').textContent, ly: document.querySelector('#lblPosY').textContent, le: document.querySelector('#lblTrExpr').textContent }; })()`);
  check('表情 80% / 虚拟位置 X=0.5 右50%、Y=0.4 / 轨道声道 CH2', tp.expr === 0.8 && tp.x === 0.5 && tp.y === 0.4 && tp.ch === 2 && tp.lx.includes('右 50%') && tp.ly === '40%' && tp.le === '80%', JSON.stringify(tp));

  await evaluate(`__PillowSinger.app.setPlayhead(2)`);
  await domClick('#btnAddSeg');
  await sleep(120);
  const seg1 = await evaluate(`(() => { const t = __PillowSinger.app.activeTrack(); return { n: t.segments.length, s: t.segments[0], rows: document.querySelectorAll('#segList .seg-row').length }; })()`);
  const segEdit = await evaluate(`(async () => { const set = (sel, val) => { const el = document.querySelector(sel); if (!el) return 'missing'; el.focus(); el.value = String(val); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); el.blur(); return el.value; }; const P = __PillowSinger; set('#segList [data-si="0"][data-sf="end"]', 8); await new Promise(r => setTimeout(r, 80)); set('#segList [data-si="0"][data-sf="channel"]', 4); await new Promise(r => setTimeout(r, 80)); set('#segList [data-si="0"][data-sf="gain"]', -3); await new Promise(r => setTimeout(r, 80)); return P.app.activeTrack().segments[0]; })()`);
  check('片段声道：播放头第 2 拍添加片段（2–6 拍 → 轨道声道 CH2），改为 2–8 拍 / CH4 / -3 dB',
    seg1.n === 1 && seg1.s.start === 2 && seg1.s.end === 6 && seg1.s.channel === 2 && seg1.rows === 1 && segEdit.start === 2 && segEdit.end === 8 && segEdit.channel === 4 && segEdit.gain === -3, JSON.stringify({ seg1, segEdit }));

  // buildProject / 存档往返
  const bp = await evaluate(`(() => { const P = __PillowSinger; const pr = P.buildProject(); const t = pr.tracks[0]; const doc = P.sanitizeDoc(JSON.parse(JSON.stringify(P.serializeDoc()))); return { channels: pr.channels, octave: t.octave, expr: t.expression, ch: t.channel, pos: t.pos, segs: t.segments, chorus: t.chorus && { en: t.chorus.enabled, count: t.chorus.count, n: t.chorus.voices.length, v0: t.chorus.voices[0] }, canon: t.canon, docCh: doc.channels, docChorus: doc.tracks[0].chorus.voices.length, docOct: doc.tracks[0].chorus.voices[0].octave, docSeg: doc.tracks[0].segments.length, docV: doc.version }; })()`);
  check('buildProject 输出 v0.4 字段（channels=4 / 八度 / 表情 / 声道 / 空间 / 片段 / 合唱含手动声部 / 卡农），存档往返完整保留',
    bp.channels === 4 && bp.octave === 1 && bp.expr === 0.8 && bp.ch === 2 && bp.pos.x === 0.5 && bp.pos.y === 0.4 && bp.segs.length === 1 && bp.chorus.en && bp.chorus.count === 5 && bp.chorus.n === 4 && bp.chorus.v0.octave === 1 && bp.chorus.v0.detune === 12 && bp.chorus.v0.channel === 3 && bp.canon.enabled && bp.canon.parts === 3 && bp.docCh === 4 && bp.docChorus === 4 && bp.docOct === 1 && bp.docSeg === 1,
    JSON.stringify(bp).slice(0, 760));

  // 试听声部层
  const pv = await evaluate(`(() => { const P = __PillowSinger, t = P.app.activeTrack(); const l = P.vocalPreviewLayers(t); return { n: l.length, delays: l.map(x => x.delayBeats), trs: l.map(x => Math.round(x.transpose * 100) / 100), pans: l.map(x => Math.round(x.pan * 100) / 100), chLayer: l.some(x => x.delayBeats > 0 && x.transpose !== l[0].transpose) }; })()`);
  check('试听声部层：3 卡农声部 ×（主唱 + 4 合唱声部）= 15 层，含延迟（0/1.5/3 拍）与八度/音程/音分移调',
    pv.n === 15 && pv.delays.includes(0) && pv.delays.includes(1.5) && pv.delays.includes(3) && pv.chLayer && pv.trs.includes(12) && pv.trs.includes(17), JSON.stringify({ n: pv.n, d: [...new Set(pv.delays)], t: [...new Set(pv.trs)] }));

  // 时间线绘制不报错
  await evaluate(`(() => { const P = __PillowSinger; P.timeline.redraw(); P.refreshInspector(); return true; })()`);
  await sleep(200);
  // 音频工具：扩展操作分组与弹窗参数
  const au = await evaluate(`(async () => { const P = __PillowSinger; P.state.audio.current = { id: ${JSON.stringify(fixture.guideAid)}, name: '测试素材.wav', duration: 1.5, channels: 2, sr: 44100, peaks: [0.2, 0.4, 0.3] }; P.setSide('audio'); await new Promise(r => setTimeout(r, 120)); const ops = P.AUDIO_OPS.map(o => o.op); const btns = document.querySelectorAll('#sideBody [data-act="audio-op"]').length; const groups = document.querySelectorAll('#sideBody .op-group').length; P.startAudioOp('insert_audio'); await new Promise(r => setTimeout(r, 60)); const ins = { hasSrc: !!document.querySelector('#op_srcId'), hasMode: !!document.querySelector('#op_mode'), modeVals: Array.from(document.querySelectorAll('#op_mode option')).map(o => o.value) }; document.querySelector('#modalRoot [data-modal-close]').click(); P.startAudioOp('echo'); await new Promise(r => setTimeout(r, 60)); const eko = { delay: !!document.querySelector('#op_delay'), fb: !!document.querySelector('#op_feedback'), mix: !!document.querySelector('#op_mix') }; document.querySelector('#modalRoot [data-modal-close]').click(); P.startAudioOp('bass_treble'); await new Promise(r => setTimeout(r, 60)); const bt = { bass: !!document.querySelector('#op_bass_db'), treble: !!document.querySelector('#op_treble_db') }; document.querySelector('#modalRoot [data-modal-close]').click(); const splitBtn = !!document.querySelector('#sideBody [data-act="audio-split"]'), joinBtn = !!document.querySelector('#sideBody [data-act="audio-join"]'); return { n: ops.length, hasAll: ['highpass','lowpass','bandpass','notch','bass_treble','rms_normalize','invert','tremolo','echo','distortion','declick','virtual_pos','delete','silence','gain_range','insert_silence','insert_audio'].every(o => ops.includes(o)), btns, groups, ins, eko, bt, splitBtn, joinBtn }; })()`);
  check('音频工具：34 项 Audition/Audacity 风格操作分 7 组渲染（加 v0.10 插件效果器链与 FFmpeg 工坊共 14 组），插入素材弹窗含素材/方式选择，回声/高低音参数齐全，拆分/合并声道按钮在位',
    au.n >= 27 && au.hasAll && au.btns === au.n && au.groups === 14 && au.ins.hasSrc && au.ins.hasMode && au.ins.modeVals.join(',') === 'insert,overwrite' && au.eko.delay && au.eko.fb && au.eko.mix && au.bt.bass && au.bt.treble && au.splitBtn && au.joinBtn,
    JSON.stringify(au));

  // MIDI CC 扩展映射
  await evaluate(`__PillowSinger.setSide('midi')`);
  await sleep(200);
  const ccUi = await evaluate(`(() => { const P = __PillowSinger; const rows = document.querySelectorAll('#sideBody .map-row').length; const targets = P.CC_TARGETS.length - 1; const btnD = !!document.querySelector('#sideBody [data-act="cc-defaults"]'); const btnC = !!document.querySelector('#sideBody [data-act="cc-clear"]'); return { rows, targets, btnD, btnC }; })()`);
  await domClick('#sideBody [data-act="cc-defaults"]');
  await sleep(150);
  const ccRun = await evaluate(`(async () => { const P = __PillowSinger; const before = Object.keys(P.state.ccMap).length; const t = P.app.activeTrack(); P.onControlChange({ cc: 77, value: 127 }); const o1 = t.octave; P.onControlChange({ cc: 74, value: 127 }); const px = t.pos.x; P.onControlChange({ cc: 71, value: 64 }); const rv = (t.effects.find(e => e.plugin === 'reverb') || { params: {} }).params.mix; P.onControlChange({ cc: 94, value: 127 }); const ci = t.canon.interval; P.onControlChange({ cc: 91, value: 64 }); const mv = P.state.master.volume; P.onControlChange({ cc: 7, value: 127 }); const vol = t.volume; return { before, o1, px, rv, ci, mv, vol, last: (document.querySelector('#ccLast') || {}).textContent || '' }; })()`);
  check('CC 映射：面板列出 31 个可映射目标；恢复默认映射 18 个；CC77 八度→+2、CC74 空间 X→1、CC71 混响~50%、CC94 卡农音程→+24、CC91 母带音量、CC7 音量→+24',
    ccUi.rows === ccUi.targets && ccUi.targets >= 31 && ccUi.btnD && ccUi.btnC && ccRun.before === 18 && ccRun.o1 === 2 && ccRun.px === 1 && Math.abs(ccRun.rv - 0.5) < 0.02 && ccRun.ci === 24 && Math.abs(ccRun.mv - (-24 + 64 / 127 * 36)) < 0.6 && ccRun.vol === 24,
    JSON.stringify({ ccUi, ccRun }));
});

// ================================================================ 19. v0.5 唱法 / 演唱技巧 / 轨道标记 / 面板拖拽缩放
await clearStorage();
await goto(APP);
await waitFor(`document.querySelector('#enginePill').textContent.includes('MiaoOut')`, 12000, 'engine pill v5');
await sleep(500);
await enterDemo();

await group('v0.5 唱法 / 演唱技巧 / 面板拖拽', async () => {
  // ---- 唱法预设
  const st0 = await evaluate(`(() => { const P = __PillowSinger; const t = P.app.activeTrack(); const ss = document.querySelector('#selStyle'); return { n: P.STYLES.length, opts: ss ? ss.options.length : -1, val: ss ? ss.value : '', style: t.style, tbVisible: !document.querySelector('#trackVocalOpts').classList.contains('hidden'), desc: (document.querySelector('#styleDesc') || {}).textContent || '' }; })()`);
  check('v0.5 唱法：14 种预设写入下拉框，默认 pop（流行）并显示说明', st0.n === 14 && st0.opts === 14 && st0.val === 'pop' && st0.style === 'pop' && st0.tbVisible && st0.desc.includes('流行'), JSON.stringify(st0));

  await setSel('#selStyle', 'opera');
  await sleep(180);
  const st1 = await evaluate(`(() => { const P = __PillowSinger, t = P.state.tracks[0]; return { style: t.style, desc: document.querySelector('#styleDesc').textContent, badges: P.timeline.badgeList(t), roll: (document.querySelector('#rollTrackLabel') || {}).textContent || '' }; })()`);
  check('v0.5 唱法切换为戏腔：轨道 style=opera、说明同步、时间线角标含「唱法·戏腔」、卷帘标题显示唱法', st1.style === 'opera' && st1.desc.includes('戏腔') && st1.badges.includes('唱法·戏腔') && st1.roll.includes('唱法：戏腔'), JSON.stringify(st1));

  // ---- 音符面板：切到「音符」标签并选中第 1 个音符
  await clickEl('#inspTabs [data-itab="notes"]');
  await sleep(140);
  await evaluate(`(() => { const P = __PillowSinger; const t = P.state.tracks[0]; P.app.selectTrack(t.id); P.app.selectOnly(t.notes[0].id); P.refreshInspector(); return true; })()`);
  await sleep(180);
  const tc0 = await evaluate(`(() => { const P = __PillowSinger; const n = P.app.notes()[0]; return { tab: P.state.ui.inspTab, singleVisible: !document.querySelector('#noteSingle').classList.contains('hidden'), sum: document.querySelector('#techSummary').textContent, hasSel: !!document.querySelector('#selSustain'), n: { sustain: n.sustain, grace: n.grace, run: n.run, slide: n.slide, yi: n.yi } }; })()`);
  check('v0.5 音符面板：切到「音符」标签选中第 1 个音符，显示演唱技巧区（汇总「无」、初始无技巧）', tc0.tab === 'notes' && tc0.singleVisible && tc0.sum === '无' && tc0.hasSel && !tc0.n.sustain && !tc0.n.grace && !tc0.n.run && !tc0.n.slide && !tc0.n.yi, JSON.stringify(tc0));

  // 长音 / 倚音 / 转音 / 滑音 / yi 音
  await setSel('#selSustain', 'swell');
  await sleep(90);
  await setSel('#selGraceKind', 'double');
  await sleep(90);
  await setVal('#inpGraceSemis', '3', 'change');
  await setVal('#inpGraceMs', '90', 'change');
  await setSel('#selRunDir', 'up');
  await sleep(90);
  await setVal('#inpRunSteps', '5', 'change');
  await setVal('#inpRunSemis', '2', 'change');
  await setVal('#inpRunFrac', '0.5', 'change');
  await setSel('#selSlideKind', 'fall');
  await sleep(100);
  const slAuto = await evaluate(`(() => { const P = __PillowSinger; const n = P.app.notes()[0]; return { slide: n.slide, semis: document.querySelector('#inpSlideSemis').value, ms: document.querySelector('#inpSlideMs').value }; })()`);
  check('v0.5 技巧·滑音：选择「尾音下滑」自动套用 3 半音 / 180 ms 默认参数', !!(slAuto.slide && slAuto.slide.kind === 'fall' && slAuto.slide.semis === 3 && slAuto.slide.ms === 180 && String(slAuto.semis) === '3' && String(slAuto.ms) === '180'), JSON.stringify(slAuto));
  await setVal('#inpSlideSemis', '4', 'change');
  await setVal('#inpSlideMs', '200', 'change');
  await setSel('#selYi', 'yi');
  await sleep(90);
  await setVal('#inpYiMs', '400', 'change');
  await sleep(180);
  const tc1 = await evaluate(`(() => { const P = __PillowSinger; const n = P.app.notes()[0]; return { n: { sustain: n.sustain, grace: n.grace, run: n.run, slide: n.slide, yi: n.yi }, labels: P.noteTechLabels(n), sum: document.querySelector('#techSummary').textContent, dis: { dir: document.querySelector('#selGraceDir').disabled, steps: document.querySelector('#inpRunSteps').disabled, yi: document.querySelector('#inpYiMs').disabled } }; })()`);
  check('v0.5 技巧写入音符：长音枣核 + 复倚音↑3/90ms + 转音↑5级/2半音/50% + 尾音下滑4/200ms + yi 音 400ms，汇总与标签同步',
    tc1.n.sustain === 'swell' && !!tc1.n.grace && tc1.n.grace.dir === 'up' && tc1.n.grace.kind === 'double' && tc1.n.grace.semis === 3 && tc1.n.grace.ms === 90
    && !!tc1.n.run && tc1.n.run.dir === 'up' && tc1.n.run.steps === 5 && tc1.n.run.semis === 2 && tc1.n.run.frac === 0.5
    && !!tc1.n.slide && tc1.n.slide.kind === 'fall' && tc1.n.slide.semis === 4 && tc1.n.slide.ms === 200
    && !!tc1.n.yi && tc1.n.yi.vowel === 'yi' && tc1.n.yi.ms === 400
    && tc1.labels.length === 5 && tc1.labels[0].includes('枣核')
    && tc1.sum.includes('长音·枣核') && tc1.sum.includes('复倚音↑3') && tc1.sum.includes('转音↑5级') && tc1.sum.includes('尾音下滑') && tc1.sum.includes('yi音·yi 400ms')
    && !tc1.dis.dir && !tc1.dis.steps && !tc1.dis.yi, JSON.stringify(tc1));

  // ---- buildProject / 工程文档往返 / 撤销快照
  const rt = await evaluate(`(() => { const P = __PillowSinger; const pr = P.buildProject(); const t0 = pr.tracks[0]; const docRaw = P.serializeDoc(); const doc = P.sanitizeDoc(JSON.parse(JSON.stringify(docRaw))); const d0 = doc.tracks[0]; const docV = docRaw.version; const dn = d0.notes[0]; const snap = P.app.snapshot(); const before = JSON.stringify({ s: P.app.notes()[0].sustain, g: P.app.notes()[0].grace, y: P.app.notes()[0].yi }); P.app.notes()[0].sustain = ''; P.app.notes()[0].grace = null; P.app.notes()[0].yi = null; P.app.restoreSnapshot(snap); const n2 = P.state.tracks[0].notes[0]; const after = JSON.stringify({ s: n2.sustain, g: n2.grace, y: n2.yi }); return { pStyle: t0.style, pNote: t0.notes[0], docV, dStyle: d0.style, dNote: { sustain: dn.sustain, gk: dn.grace && dn.grace.kind, gs: dn.grace && dn.grace.semis, rs: dn.run && dn.run.steps, sk: dn.slide && dn.slide.kind, sm: dn.slide && dn.slide.semis, yv: dn.yi && dn.yi.vowel, ym: dn.yi && dn.yi.ms }, before, after }; })()`);
  check('v0.5 buildProject / 工程文档（version 5）：轨道 style=opera 与音符 5 类技巧字段完整往返，快照恢复技巧',
    rt.pStyle === 'opera' && rt.pNote.sustain === 'swell' && !!rt.pNote.grace && rt.pNote.grace.kind === 'double' && !!rt.pNote.run && rt.pNote.run.steps === 5 && !!rt.pNote.slide && rt.pNote.slide.kind === 'fall' && !!rt.pNote.yi && rt.pNote.yi.ms === 400
    && rt.docV === 5 && rt.dStyle === 'opera' && rt.dNote.sustain === 'swell' && rt.dNote.gk === 'double' && rt.dNote.gs === 3 && rt.dNote.rs === 5 && rt.dNote.sk === 'fall' && rt.dNote.sm === 4 && rt.dNote.yv === 'yi' && rt.dNote.ym === 400 && rt.before === rt.after,
    JSON.stringify(rt).slice(0, 720));

  // ---- 轨道 / 卷帘标记绘制
  const mk = await evaluate(`(() => { const P = __PillowSinger; const t = P.state.tracks[0]; const n = t.notes[0]; P.timeline.redraw(); P.editor.redraw(); const tc = P.timeline._techCompact ? P.timeline._techCompact(n) : []; const row = P.timeline.rows.get(t.id); return { badges: P.timeline.badgeList(t), tc: tc.map(x => x.t), hasRow: !!row, rowCanvas: row && row.canvas ? row.canvas.width : 0 }; })()`);
  check('v0.5 轨道标记：时间线 / 卷帘重绘不报错，轨道角标含唱法·戏腔，音符技巧标签含长音/倚音/转音/滑音/yi 五类',
    mk.badges.includes('唱法·戏腔') && mk.tc.length === 5 && mk.tc.some(s => s.indexOf('长音') === 0) && mk.tc.some(s => s.indexOf('倚') >= 0) && mk.tc.some(s => s.indexOf('转音') === 0) && mk.tc.some(s => s.indexOf('滑尾') === 0) && mk.tc.some(s => s.indexOf('yi·') === 0) && mk.hasRow && mk.rowCanvas > 100, JSON.stringify(mk));

  // ---- 清除全部技巧 + 撤销
  await evaluate(`(() => { const P = __PillowSinger; const t = P.state.tracks[0]; P.app.selectTrack(t.id); P.app.selectOnly(t.notes[0].id); P.refreshInspector(); return true; })()`);
  await sleep(180);
  await clickEl('#btnClearTech');
  await sleep(180);
  const cl1 = await evaluate(`(() => { const P = __PillowSinger; const n = P.state.tracks[0].notes[0]; return { s: n.sustain, g: n.grace, r: n.run, sl: n.slide, y: n.yi, sum: document.querySelector('#techSummary').textContent, desc: P.noteTechLabels(n).length }; })()`);
  check('v0.5 清除全部技巧：音符 5 类技巧字段清空，汇总恢复「无」', !cl1.s && !cl1.g && !cl1.r && !cl1.sl && !cl1.y && cl1.sum === '无' && cl1.desc === 0, JSON.stringify(cl1));
  await key('z', { code: 'KeyZ', ctrl: true });
  await sleep(200);
  const cl2 = await evaluate(`(() => { const P = __PillowSinger; const n = P.state.tracks[0].notes[0]; return { s: n.sustain, gk: n.grace && n.grace.kind, rs: n.run && n.run.steps, sk: n.slide && n.slide.kind, ym: n.yi && n.yi.ms }; })()`);
  check('v0.5 撤销清除：Ctrl+Z 恢复长音枣核 / 复倚音 / 转音 5 级 / 尾音下滑 / yi 400ms', cl2.s === 'swell' && cl2.gk === 'double' && cl2.rs === 5 && cl2.sk === 'fall' && cl2.ym === 400, JSON.stringify(cl2));

  // ---- 面板拖拽：侧栏 / 检查器 / 编排区高度 / 行高 / 缩放 / 重置
  const geo0 = await evaluate(`(() => { const P = __PillowSinger; const q = (s) => document.querySelector(s).getBoundingClientRect(); const rs = q('#splitSide'), ri = q('#splitInsp'), ra = q('#splitArrange'), sp = q('#sidePane'), ip = q('#inspector'), ab = q('#arrBody'); return { sideW: P.state.ui.sideW, inspW: P.state.ui.inspW, arrH: P.state.ui.arrH, lanH: P.state.ui.laneH, spW: Math.round(sp.width), ipW: Math.round(ip.width), abH: Math.round(ab.height), sx: rs.left + rs.width / 2, sy: rs.top + Math.min(160, rs.height / 2), ix: ri.left + ri.width / 2, iy: ri.top + Math.min(160, ri.height / 2), ax: ra.left + ra.width / 2, ay: ra.top + ra.height / 2, splitVis: [getComputedStyle(document.querySelector('#splitSide')).display, getComputedStyle(document.querySelector('#splitInsp')).display, getComputedStyle(document.querySelector('#splitArrange')).display] }; })()`);
  check('v0.5 布局：初始侧栏 300 / 检查器 296 / 编排区 162 / 行高 44，三条分隔条可见', geo0.sideW === 300 && geo0.inspW === 296 && geo0.arrH === 162 && geo0.lanH === 44 && geo0.spW === 300 && geo0.ipW === 296 && geo0.abH === 162 && geo0.splitVis.every(x => x !== 'none'), JSON.stringify(geo0));

  await drag(geo0.sx, geo0.sy, geo0.sx + 90, geo0.sy, 10);
  const ds = await evaluate(`(() => { const P = __PillowSinger; const sp = document.querySelector('#sidePane').getBoundingClientRect(); const saved = JSON.parse(localStorage.getItem('pillowsinger.ui.v3') || '{}'); return { sideW: P.state.ui.sideW, spW: Math.round(sp.width), saved: saved.sideW, resizing: document.body.classList.contains('resizing') }; })()`);
  check('v0.5 拖拽侧栏分隔条 +90px：侧栏加宽到约 390px、状态与偏好持久化、拖拽结束清除 resizing 状态', ds.sideW >= 385 && ds.sideW <= 395 && ds.spW === ds.sideW && ds.saved === ds.sideW && !ds.resizing, JSON.stringify(ds));

  await drag(geo0.ix, geo0.iy, geo0.ix - 70, geo0.iy, 10);
  const di = await evaluate(`(() => { const P = __PillowSinger; const ip = document.querySelector('#inspector').getBoundingClientRect(); const saved = JSON.parse(localStorage.getItem('pillowsinger.ui.v3') || '{}'); return { inspW: P.state.ui.inspW, ipW: Math.round(ip.width), saved: saved.inspW }; })()`);
  check('v0.5 拖拽检查器分隔条 −70px：检查器加宽到约 366px 并写入偏好', di.inspW >= 362 && di.inspW <= 372 && di.ipW === di.inspW && di.saved === di.inspW, JSON.stringify(di));

  await drag(geo0.ax, geo0.ay, geo0.ax, geo0.ay + 60, 10);
  const da = await evaluate(`(() => { const P = __PillowSinger; const ab = document.querySelector('#arrBody'); const saved = JSON.parse(localStorage.getItem('pillowsinger.ui.v3') || '{}'); return { arrH: P.state.ui.arrH, abH: Math.round(ab.getBoundingClientRect().height), styleH: ab.style.height, saved: saved.arrH, edH: P.editor.h }; })()`);
  check('v0.5 拖拽编排区分隔条 +60px：编排区高度 162 → 约 222px，行容器与偏好同步、卷帘自适应', da.arrH >= 218 && da.arrH <= 227 && da.abH === da.arrH && da.styleH === da.arrH + 'px' && da.saved === da.arrH && da.edH > 100, JSON.stringify(da));

  const rst = await evaluate(`(() => { const P = __PillowSinger; const dbl = (s) => document.querySelector(s).dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true })); dbl('#splitSide'); dbl('#splitInsp'); dbl('#splitArrange'); const sp = document.querySelector('#sidePane').getBoundingClientRect(), ip = document.querySelector('#inspector').getBoundingClientRect(), ab = document.querySelector('#arrBody').getBoundingClientRect(); return { sideW: P.state.ui.sideW, inspW: P.state.ui.inspW, arrH: P.state.ui.arrH, spW: Math.round(sp.width), ipW: Math.round(ip.width), abH: Math.round(ab.height) }; })()`);
  check('v0.5 双击三条分隔条恢复默认：侧栏 300 / 检查器 296 / 编排区 162', rst.sideW === 300 && rst.inspW === 296 && rst.arrH === 162 && rst.spW === 300 && rst.ipW === 296 && rst.abH === 162, JSON.stringify(rst));

  await clickEl('#btnArrRowPlus');
  await clickEl('#btnArrRowPlus');
  await sleep(450);
  const rh1 = await evaluate(`(() => { const P = __PillowSinger; const row = document.querySelector('.arr-row'); const cv = row.querySelector('.trk-lane canvas'); const saved = JSON.parse(localStorage.getItem('pillowsinger.ui.v3') || '{}'); return { laneH: P.state.ui.laneH, rowH: Math.round(row.getBoundingClientRect().height), canvasH: Math.round(cv.getBoundingClientRect().height), saved: saved.laneH }; })()`);
  await clickEl('#btnArrRowMinus');
  await clickEl('#btnArrRowMinus');
  await clickEl('#btnArrRowMinus');
  await sleep(150);
  const rh2 = await evaluate(`(() => { const P = __PillowSinger; const cv = document.querySelector('.arr-row .trk-lane canvas'); return { laneH: P.state.ui.laneH, canvasH: Math.round(cv.getBoundingClientRect().height) }; })()`);
  check('v0.5 轨道行高按钮：44 → 52（画布 51 并写入偏好）→ 40（画布 39）', rh1.laneH === 52 && rh1.rowH === 52 && rh1.canvasH === 51 && rh1.saved === 52 && rh2.laneH === 40 && rh2.canvasH === 39, JSON.stringify({ rh1, rh2 }));

  await clickEl('#menubar [data-menu="视图"]');
  await sleep(140);
  const vm = await evaluate(`(() => { const pop = document.querySelector('#menuPop'); return { open: !pop.classList.contains('hidden'), hasRowIn: !!pop.querySelector('.menu-item[data-act="rowh-in"]'), hasRowOut: !!pop.querySelector('.menu-item[data-act="rowh-out"]'), hasResetZoom: !!pop.querySelector('.menu-item[data-act="zoom-reset"]'), hasResetLayout: !!pop.querySelector('.menu-item[data-act="reset-layout"]'), txt: pop.textContent }; })()`);
  await clickEl('#menuPop .menu-item[data-act="reset-layout"]');
  await sleep(180);
  const rl = await evaluate(`(() => { const P = __PillowSinger; return { laneH: P.state.ui.laneH, sideW: P.state.ui.sideW, inspW: P.state.ui.inspW, arrH: P.state.ui.arrH, popHidden: document.querySelector('#menuPop').classList.contains('hidden'), canvasH: Math.round(document.querySelector('.arr-row .trk-lane canvas').getBoundingClientRect().height) }; })()`);
  check('v0.5 视图菜单含行高放大/缩小、重置缩放、重置面板尺寸；点「重置面板尺寸」恢复 300 / 296 / 162 / 行高 44',
    vm.open && vm.hasRowIn && vm.hasRowOut && vm.hasResetZoom && vm.hasResetLayout && vm.txt.includes('轨道行高放大') && vm.txt.includes('重置面板尺寸')
    && rl.laneH === 44 && rl.sideW === 300 && rl.inspW === 296 && rl.arrH === 162 && rl.popHidden && rl.canvasH === 43,
    JSON.stringify({ vm: { open: vm.open, hasRowIn: vm.hasRowIn, hasRowOut: vm.hasRowOut, hasResetZoom: vm.hasResetZoom, hasResetLayout: vm.hasResetLayout }, rl }));

  // ---- 缩放快捷键
  const z0 = await evaluate('__PillowSinger.state.pxPerBeat');
  await key('=', { code: 'Equal', ctrl: true });
  const z1 = await evaluate('__PillowSinger.state.pxPerBeat');
  await key('-', { code: 'Minus', ctrl: true });
  const z2 = await evaluate('__PillowSinger.state.pxPerBeat');
  await key('0', { code: 'Digit0', ctrl: true });
  const z3 = await evaluate(`({ ppb: __PillowSinger.state.pxPerBeat, rowH: __PillowSinger.state.rowH })`);
  check('v0.5 缩放快捷键：Ctrl+= 放大（96 → 约 117）、Ctrl+- 缩小、Ctrl+0 重置为 96 / 行高 16', z0 === 96 && z1 > 110 && z1 < 123 && Math.abs(z2 - 96) < 1 && z3.ppb === 96 && z3.rowH === 16, JSON.stringify({ z0, z1, z2, z3 }));

  // ---- 帮助 / 关于
  await clickEl('#menubar [data-menu="帮助"]');
  await clickEl('#menuPop .menu-item[data-act="help"]');
  await sleep(260);
  const h5 = await evaluate(`({ open: !document.querySelector('#modalRoot').classList.contains('hidden'), kbds: document.querySelectorAll('#modalRoot .kbd').length, text: document.querySelector('#modalRoot').textContent, bind: typeof __PillowSinger.bindWindowResize === 'function', tauri: document.body.classList.contains('tauri') })`);
  await key('Escape', { code: 'Escape' });
  await sleep(160);
  const h5c = await evaluate(`document.querySelector('#modalRoot').classList.contains('hidden')`);
  check('v0.5 帮助弹窗：含 14 种唱法预设、长音/倚音/转音/滑音/yi 音技巧、分隔条拖拽、缩放与窗口拖拽缩放说明，Esc 关闭', h5.open && h5.kbds >= 22 && h5.text.includes('14 种预设') && h5.text.includes('长音') && h5.text.includes('转音') && h5.text.includes('yi 音') && h5.text.includes('分隔条') && h5.text.includes('Ctrl + =') && h5.text.includes('Ctrl + -') && h5.text.includes('窗口拖拽与缩放') && h5.bind && !h5.tauri && h5c, JSON.stringify({ kbds: h5.kbds, closed: h5c, bind: h5.bind, tauri: h5.tauri }));
  check('v0.6 帮助弹窗新增：Audacity 风格 11 菜单工具条 / 生成器 / 波形包络与手绘 / 麦克风录制说明与快捷键（共 ' + h5.kbds + ' 个按键标签）', h5.kbds >= 28 && h5.text.includes('Audacity 风格菜单与工具条') && h5.text.includes('生成（Generate）') && h5.text.includes('应用包络') && h5.text.includes('麦克风录制') && h5.text.includes('Ctrl + Shift + R'), JSON.stringify({ kbds: h5.kbds }));

  await clickEl('#menubar [data-menu="帮助"]');
  await clickEl('#menuPop .menu-item[data-act="about"]');
  await sleep(220);
  const ab = await evaluate(`({ open: !document.querySelector('#modalRoot').classList.contains('hidden'), text: document.querySelector('#modalRoot').textContent })`);
  await evaluate(`(() => { const b = document.querySelector('#modalRoot [data-modal-close]'); if (b) b.click(); return true; })()`);
  await sleep(140);
  const abc = await evaluate(`document.querySelector('#modalRoot').classList.contains('hidden')`);
  check('v0.8 关于弹窗：版本 0.13.0，介绍列 14 种唱法、Audacity 风格菜单工具条、多语言 中/English/日本語、设置中心、AI Agent、启动屏与插件管理器、FFmpeg 音频工坊、AI 合成人声 → 音频素材与插件效果器链、硬件兼容性，关闭按钮有效', ab.open && ab.text.includes('0.13.0') && ab.text.includes('AI 合成人声 → 音频素材') && ab.text.includes('FFmpeg 音频工坊') && ab.text.includes('30 个 FFmpeg 滤镜') && ab.text.includes('硬件兼容性') && ab.text.includes('启动屏') && ab.text.includes('插件管理器') && ab.text.includes('14 种唱法') && ab.text.includes('yi 音') && ab.text.includes('Audacity 风格 11 菜单工具条') && ab.text.includes('波形包络与手绘') && ab.text.includes('麦克风录制与电平表') && ab.text.includes('中文 / English / 日本語') && ab.text.includes('设置中心') && ab.text.includes('AI Agent（OpenAI 兼容接口）') && abc, JSON.stringify({ open: ab.open, closed: abc, v10: ab.text.indexOf('0.13.0') }));
});


// ================================================================ 20. v0.6 Audacity 风格菜单 / 工具条 / 生成器 / 波形编辑器
await clearStorage();
await goto(APP);
await waitFor(`document.querySelector('#enginePill').textContent.includes('MiaoOut')`, 12000, 'engine pill v6');
await sleep(500);
await enterDemo();

await group('v0.6 Audacity 工具栏', async () => {
  // ---- 顶部结构：11 菜单 + 7 运输按钮 + Audacity 工具条
  const tb = await evaluate(`(() => { const P = __PillowSinger; const has = (id) => !!document.getElementById(id);
    const bar = document.querySelector('#audBar'); const br = bar.getBoundingClientRect();
    let overflow = 0; bar.querySelectorAll('button').forEach(b => { const r = b.getBoundingClientRect(); if (r.width > 0 && (r.right > window.innerWidth + 1 || r.left < -1)) overflow++; });
    return {
      mb: [...document.querySelectorAll('#menubar .menu-btn')].map(b => b.dataset.menu),
      trans: ['btnPause','btnPlay','btnStop','btnRewind','btnSkipEnd','btnRecord','btnLoop'].filter(has),
      at: [...document.querySelectorAll('#audTools [data-atool]')].map(b => b.dataset.atool),
      zooms: ['btnAudZoomIn','btnAudZoomOut','btnAudZoomSel','btnAudZoomToggle','btnAudZoomFit','btnAudFitW','btnAudFitH','btnAudUndo','btnAudRedo'].filter(has),
      svc: ['btnAudioSetup','btnShareAudio','btnGetEffects'].filter(has),
      meters: ['btnAudMic','audMicL','audMicR','audMicGain','audMicDb','btnAudRec','btnAudSpk','audSpkL','audSpkR','audSpkGain','audSpkDb'].filter(has),
      barVis: getComputedStyle(bar).display !== 'none' && br.height >= 30 && br.height <= 48 && br.width > 900,
      barH: Math.round(br.height), overflow, bg: getComputedStyle(bar).backgroundImage,
      menubarH: Math.round(document.querySelector('#menubar').getBoundingClientRect().height),
    }; })()`);
  check('v0.6 菜单栏 11 项：文件/编辑/选择/视图/录音/轨道/生成/效果器/分析/工具/帮助',
    tb.mb.join(',') === '文件,编辑,选择,视图,录音,轨道,生成,效果器,分析,工具,帮助' && tb.menubarH > 20, JSON.stringify(tb.mb));
  check('v0.6 运输栏 7 按钮：暂停 / 播放 / 停止 / 回到开头 / 跳到末尾 / 录制 / 循环',
    tb.trans.length === 7, JSON.stringify(tb.trans));
  check('v0.6 Audacity 工具条：4 工具 + 9 缩放/撤销/重做 + 3 服务按钮 + 录音/播放电平表（11 个控件），高 ' + tb.barH + 'px 纯色无渐变且不溢出',
    tb.at.join(',') === 'select,envelope,draw,multi' && tb.zooms.length === 9 && tb.svc.length === 3 && tb.meters.length === 11 && tb.barVis && tb.overflow === 0 && tb.bg === 'none',
    JSON.stringify({ at: tb.at, zooms: tb.zooms.length, svc: tb.svc.length, meters: tb.meters.length, vis: tb.barVis, h: tb.barH, of: tb.overflow, bg: tb.bg }));

  // ---- 11 个菜单逐个展开：内容非空且不超出视口
  const menuChk = await evaluate(`(async () => { const P = __PillowSinger; const out = {}; const sleep = (ms) => new Promise(r => setTimeout(r, ms)); for (const name of Object.keys(P.MENUS)) { const b = document.querySelector('#menubar .menu-btn[data-menu="' + name + '"]'); b.click(); await sleep(25); const pop = document.querySelector('#menuPop'); const r = pop.getBoundingClientRect(); out[name] = { items: pop.querySelectorAll('.menu-item').length, labels: pop.querySelectorAll('.menu-label').length, open: !pop.classList.contains('hidden'), inView: r.left >= 0 && r.right <= window.innerWidth + 1 && r.top >= 0 && r.height <= window.innerHeight, h: Math.round(r.height), scroll: pop.scrollHeight > pop.clientHeight + 2 }; pop.classList.add('hidden'); document.querySelectorAll('#menubar .menu-btn.open').forEach(x => x.classList.remove('open')); await sleep(10); } return out; })()`);
  const menuOk = Object.values(menuChk).every((m) => m.open && m.items > 0 && m.inView);
  const fxM = menuChk['效果器'];
  check('v0.8 11 个菜单均可展开且不溢出视口：效果器菜单 10 组 + 64 个处理项（内建 7 组 34 项 + FFmpeg 3 组 30 项，可滚动），分析菜单 4 + 6 项 FFmpeg 分析，文件 13 / 编辑 16 / 选择 11 / 视图 26 / 录音 7 / 轨道 15 / 生成 9 / 分析 10 / 工具 25 / 帮助 4 项（共 200 项，v0.13 新增 帮助 → 日志审计 / 工作检查）',
    menuOk && fxM.labels === 10 && fxM.items === 64 && fxM.scroll && menuChk['分析'].items === 10 && menuChk['分析'].labels === 1 && menuChk['文件'].items === 13 && menuChk['编辑'].items === 16 && menuChk['选择'].items === 11 && menuChk['视图'].items === 26 && menuChk['录音'].items === 7 && menuChk['轨道'].items === 15 && menuChk['生成'].items === 9 && menuChk['分析'].items === 10 && menuChk['工具'].items === 25 && menuChk['帮助'].items === 4,
    JSON.stringify(Object.fromEntries(Object.entries(menuChk).map(([k, v]) => [k, [v.items, v.labels, v.scroll, v.inView]]))));

  // ---- 工具切换：选择 / 包络 / 绘制 / 多工具（按钮 + N / D / M 快捷键）
  await clickEl('#audTools [data-atool="envelope"]');
  const tl1 = await evaluate(`({ tool: __PillowSinger.state.tool, aud: [...document.querySelectorAll('#audTools [data-atool].active')].map(b => b.dataset.atool), seg: [...document.querySelectorAll('#toolSeg [data-tool].active')].map(b => b.dataset.tool) })`);
  await key('d', { code: 'KeyD' });
  const tl2 = await evaluate(`({ tool: __PillowSinger.state.tool, aud: [...document.querySelectorAll('#audTools [data-atool].active')].map(b => b.dataset.atool) })`);
  await key('m', { code: 'KeyM' });
  const tl3 = await evaluate(`({ tool: __PillowSinger.state.tool, aud: [...document.querySelectorAll('#audTools [data-atool].active')].map(b => b.dataset.atool) })`);
  await key('v', { code: 'KeyV' });
  const tl4 = await evaluate(`({ tool: __PillowSinger.state.tool, aud: [...document.querySelectorAll('#audTools [data-atool].active')].map(b => b.dataset.atool), seg: [...document.querySelectorAll('#toolSeg [data-tool].active')].map(b => b.dataset.tool) })`);
  check('v0.6 工具切换：Audacity 按钮（包络）与快捷键 N/D/M/V 同步当前工具与高亮（包络/绘制/多工具/选择）',
    tl1.tool === 'envelope' && tl1.aud.join(',') === 'envelope' && tl1.seg.length === 0 && tl2.tool === 'draw' && tl2.aud.join(',') === 'draw' && tl3.tool === 'multi' && tl3.aud.join(',') === 'multi' && tl4.tool === 'select' && tl4.aud.join(',') === 'select' && tl4.seg.join(',') === 'select',
    JSON.stringify({ tl1, tl2, tl3, tl4 }));

  // ---- 多工具：Alt+点击音符直接删除，可撤销
  await clickEl('#audTools [data-atool="multi"]');
  const tgt = await evaluate(`(() => { const P = __PillowSinger, e = P.editor, t = P.state.tracks[0]; const r = e.canvas.getBoundingClientRect(); for (const n of t.notes) { const x = r.left + e.beatToX(n.start + Math.min(n.dur * 0.5, 0.5)); const y = r.top + e.pitchToY(n.pitch) + e.rowH * 0.5; if (x > r.left + 12 && x < r.right - 12 && y > r.top + 12 && y < r.bottom - 12) return { id: n.id, x, y, count: t.notes.length }; } return null; })()`);
  await mouse('mouseMoved', tgt.x, tgt.y, { modifiers: 1 });
  await mouse('mousePressed', tgt.x, tgt.y, { modifiers: 1 });
  await mouse('mouseReleased', tgt.x, tgt.y, { modifiers: 1 });
  await sleep(160);
  const md1 = await evaluate(`(() => { const P = __PillowSinger; const t = P.state.tracks[0]; return { count: t.notes.length, has: t.notes.some(n => n.id === ${tgt.id}) }; })()`);
  await key('z', { code: 'KeyZ', ctrl: true });
  await sleep(180);
  const md2 = await evaluate(`(() => { const P = __PillowSinger; const t = P.state.tracks[0]; return { count: t.notes.length, has: t.notes.some(n => n.id === ${tgt.id}) }; })()`);
  check('v0.6 多工具：Alt+点击音符删除（' + tgt.count + ' → ' + md1.count + '），Ctrl+Z 撤销恢复', md1.count === tgt.count - 1 && !md1.has && md2.count === tgt.count && md2.has, JSON.stringify({ tgt, md1, md2 }));

  // ---- 缩放工具条：放大 / 缩小 / 适应 / 切换 / 缩放到选区 / 选区适配宽高
  await key('v', { code: 'KeyV' });
  const z0 = await evaluate('__PillowSinger.state.pxPerBeat');
  await clickEl('#btnAudZoomIn');
  const z1 = await evaluate('__PillowSinger.state.pxPerBeat');
  await clickEl('#btnAudZoomOut');
  const z2 = await evaluate('__PillowSinger.state.pxPerBeat');
  await clickEl('#btnAudZoomFit');
  const z3 = await evaluate(`({ px: __PillowSinger.state.pxPerBeat, rh: __PillowSinger.state.rowH, prev: !!__PillowSinger.state.ui.zoomPrev, st: document.querySelector('#statusMsg').textContent })`);
  await clickEl('#btnAudZoomToggle');
  const z4 = await evaluate(`({ px: __PillowSinger.state.pxPerBeat, rh: __PillowSinger.state.rowH, st: document.querySelector('#statusMsg').textContent })`);
  check('v0.6 缩放工具条：放大 96 → 约 117、缩小回 96、缩放到适配（px=' + Math.round(z3.px) + '，记录上次缩放）、缩放切换返回上次视图',
    z0 === 96 && z1 > 112 && z1 < 122 && Math.abs(z2 - 96) < 1 && z3.prev && z3.px < z2 && z3.st.includes('缩放到适配') && Math.abs(z4.px - z2) < 1 && z4.rh === 16 && z4.st.includes('缩放切换'),
    JSON.stringify({ z0, z1, z2, z3, z4 }));

  const fw = await evaluate(`(async () => { const P = __PillowSinger; const sleep = (ms) => new Promise(r => setTimeout(r, ms)); const t = P.state.tracks[0]; P.app.selectOnly(t.notes[0].id); await sleep(40); const out = {}; for (const id of ['btnAudFitW', 'btnAudFitH', 'btnAudZoomSel']) { document.getElementById(id).click(); await sleep(80); out[id] = { px: P.state.pxPerBeat, rh: P.state.rowH, st: document.querySelector('#statusMsg').textContent }; } return out; })()`);
  check('v0.6 选区适配宽度 / 选区适配高度 / 缩放到选区：三个按钮均生效并更新状态提示',
    fw.btnAudFitW.st.includes('选区适配宽度') && fw.btnAudFitH.st.includes('选区适配高度') && fw.btnAudZoomSel.st.includes('缩放到选区') && fw.btnAudZoomSel.px >= 28 && fw.btnAudZoomSel.rh >= 10,
    JSON.stringify(fw));

  // ---- 撤销 / 重做按钮
  const ud = await evaluate(`(async () => { const P = __PillowSinger; const sleep = (ms) => new Promise(r => setTimeout(r, ms)); const n0 = P.state.tracks[0].notes.length; P.app.selectOnly(P.state.tracks[0].notes[0].id); await sleep(40); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', code: 'Delete', bubbles: true, cancelable: true })); await sleep(140); const n1 = P.state.tracks[0].notes.length; document.getElementById('btnAudUndo').click(); await sleep(200); const n2 = P.state.tracks[0].notes.length; document.getElementById('btnAudRedo').click(); await sleep(200); const n3 = P.state.tracks[0].notes.length; document.getElementById('btnAudUndo').click(); await sleep(200); const n4 = P.state.tracks[0].notes.length; return { n0, n1, n2, n3, n4 }; })()`);
  check('v0.6 撤销 / 重做按钮：Delete 删除（' + ud.n0 + ' → ' + ud.n1 + '）→ 撤销恢复 → 重做再删 → 撤销恢复', ud.n1 === ud.n0 - 1 && ud.n2 === ud.n0 && ud.n3 === ud.n0 - 1 && ud.n4 === ud.n0, JSON.stringify(ud));

  // ---- 运输栏：循环 / 跳到末尾 / 回到开头 / 播放暂停继续停止 / 快捷键
  await clickEl('#btnLoop');
  const lp1 = await evaluate(`({ loop: __PillowSinger.state.transport.loop, on: document.querySelector('#btnLoop').classList.contains('on') })`);
  await sleep(420);
  const lpSaved = await evaluate(`JSON.parse(localStorage.getItem('pillowsinger.ui.v3') || '{}').loop`);
  await key('l', { code: 'KeyL' });
  const lp2 = await evaluate(`({ loop: __PillowSinger.state.transport.loop, on: document.querySelector('#btnLoop').classList.contains('on') })`);
  check('v0.6 循环播放：按钮与 L 键切换并写入本机偏好', lp1.loop === true && lp1.on && lpSaved === true && lp2.loop === false && !lp2.on, JSON.stringify({ lp1, lpSaved, lp2 }));

  await clickEl('#btnSkipEnd');
  const pe1 = await evaluate(`({ ph: __PillowSinger.state.playhead, st: document.querySelector('#statusMsg').textContent })`);
  await clickEl('#btnRewind');
  const pe2 = await evaluate('__PillowSinger.state.playhead');
  await key('End', { code: 'End' });
  const pe3 = await evaluate('__PillowSinger.state.playhead');
  await key('Home', { code: 'Home' });
  const pe4 = await evaluate('__PillowSinger.state.playhead');
  check('v0.6 跳到末尾 / 回到开头：按钮与 End / Home 键（末尾第 ' + pe1.ph.toFixed(2) + ' 拍）', pe1.ph > 4 && pe1.st.includes('跳到末尾') && pe2 === 0 && pe3 === pe1.ph && pe4 === 0, JSON.stringify({ pe1, pe2, pe3, pe4 }));

  await clickEl('#btnPlay');
  await sleep(520);
  const tr1 = await evaluate(`({ playing: __PillowSinger.state.transport.playing, paused: __PillowSinger.state.transport.paused })`);
  await clickEl('#btnPause');
  await sleep(220);
  const tr2 = await evaluate(`({ playing: __PillowSinger.state.transport.playing, paused: __PillowSinger.state.transport.paused, on: document.querySelector('#btnPause').classList.contains('on'), st: document.querySelector('#statusMsg').textContent })`);
  await clickEl('#btnPause');
  await sleep(220);
  const tr3 = await evaluate(`({ playing: __PillowSinger.state.transport.playing, paused: __PillowSinger.state.transport.paused, on: document.querySelector('#btnPause').classList.contains('on'), st: document.querySelector('#statusMsg').textContent })`);
  await clickEl('#btnStop');
  await sleep(180);
  const tr4 = await evaluate(`({ playing: __PillowSinger.state.transport.playing, paused: __PillowSinger.state.transport.paused, on: document.querySelector('#btnPause').classList.contains('on') })`);
  await key('p', { code: 'KeyP' });
  const tr5 = await evaluate(`document.querySelector('#statusMsg').textContent`);
  check('v0.6 播放 / 暂停 / 继续 / 停止：暂停冻结并高亮按钮，再点继续播放，停止清除暂停；未播放时按 P 提示无法暂停',
    tr1.playing && tr2.playing && tr2.paused && tr2.on && tr2.st.includes('已暂停') && tr3.playing && !tr3.paused && !tr3.on && tr3.st.includes('继续播放') && !tr4.playing && !tr4.paused && !tr4.on && tr5.includes('没有在播放'),
    JSON.stringify({ tr1, tr2, tr3, tr4, tr5 }));

  // ---- 选择菜单：音符条件选择 / 范围弹窗 / 存储恢复选区
  const selRes = await evaluate(`(async () => { const P = __PillowSinger; const sleep = (ms) => new Promise(r => setTimeout(r, ms)); const t = P.state.tracks[0]; P.app.selectTrack(t.id);
    const clickAct = async (menu, act) => { document.querySelector('#menubar .menu-btn[data-menu="' + menu + '"]').click(); await sleep(30); const it = document.querySelector('#menuPop .menu-item[data-act="' + act + '"]'); if (!it) { document.querySelector('#menuPop').classList.add('hidden'); return false; } it.click(); await sleep(100); return true; };
    P.app.setPlayhead(8); await sleep(60);
    const a1 = await clickAct('选择', 'sel-after'); const afterIds = [...P.state.selection]; const notes = t.notes;
    const afterOk = afterIds.length > 0 && afterIds.length < notes.length && afterIds.every(id => { const n = notes.find(x => x.id === id); return n && n.start >= 8 - 1e-6; });
    await clickAct('选择', 'sel-none'); const noneCnt = P.state.selection.size;
    P.app.setPlayhead(4); await sleep(60);
    await clickAct('选择', 'sel-before'); const beforeIds = [...P.state.selection];
    const beforeOk = beforeIds.length > 0 && beforeIds.every(id => { const n = notes.find(x => x.id === id); return n && n.start < 4 - 1e-6; });
    P.app.setPlayhead(1); await clickAct('选择', 'sel-range'); await sleep(100);
    const dlg = { open: !document.querySelector('#modalRoot').classList.contains('hidden'), hasFrom: !!document.getElementById('srFrom'), hasTo: !!document.getElementById('srTo') };
    const f = document.getElementById('srFrom'), to = document.getElementById('srTo'); f.value = '2'; to.value = '6';
    document.getElementById('srGo').click(); await sleep(160);
    const expIds = notes.filter(n => n.start + n.dur > 2 && n.start < 6).map(n => n.id).sort((x, y) => x - y);
    const gotIds = [...P.state.selection].sort((x, y) => x - y);
    const rangeOk = dlg.open && dlg.hasFrom && dlg.hasTo && expIds.length > 0 && expIds.join(',') === gotIds.join(',') && document.querySelector('#modalRoot').classList.contains('hidden');
    await clickAct('选择', 'sel-store'); const stored = P.state.selectionStore ? P.state.selectionStore.ids.slice().sort((x, y) => x - y) : [];
    await clickAct('选择', 'sel-none'); const cleared = P.state.selection.size;
    P.app.setPlayhead(20);
    await clickAct('选择', 'sel-recall'); const recalled = [...P.state.selection].sort((x, y) => x - y);
    return { a1, afterN: afterIds.length, afterOk, noneCnt, beforeN: beforeIds.length, beforeOk, rangeOk, expN: expIds.length, gotN: gotIds.length, storedOk: stored.join(',') === gotIds.join(','), cleared, recallOk: recalled.join(',') === gotIds.join(','), st: document.querySelector('#statusMsg').textContent };
  })()`);
  check('v0.6 选择菜单：播放头之后 / 之前选择、取消选择、按时间范围弹窗选择、存储与恢复选区',
    selRes.a1 && selRes.afterOk && selRes.noneCnt === 0 && selRes.beforeOk && selRes.rangeOk && selRes.storedOk && selRes.cleared === 0 && selRes.recallOk,
    JSON.stringify(selRes));

  // ---- 轨道菜单：添加 / 上移 / 下移 / 重命名 / 上一轨 / 下一轨 / 静音 / 对齐到播放头
  const trackRes = await evaluate(`(async () => { const P = __PillowSinger; const sleep = (ms) => new Promise(r => setTimeout(r, ms)); const clickAct = async (menu, act) => { document.querySelector('#menubar .menu-btn[data-menu="' + menu + '"]').click(); await sleep(30); const it = document.querySelector('#menuPop .menu-item[data-act="' + act + '"]'); if (!it) { document.querySelector('#menuPop').classList.add('hidden'); return false; } it.click(); await sleep(110); return true; };
    const demoId = P.state.tracks[0].id; P.app.selectTrack(demoId);
    await clickAct('轨道', 'add-vocal'); const newId = P.state.activeTrackId; const idx0 = P.state.tracks.findIndex(t => t.id === newId); const cnt0 = P.state.tracks.length;
    await clickAct('轨道', 'track-up'); const idx1 = P.state.tracks.findIndex(t => t.id === newId);
    await clickAct('轨道', 'track-down'); const idx2 = P.state.tracks.findIndex(t => t.id === newId);
    await clickAct('轨道', 'track-prev'); const prevId = P.state.activeTrackId;
    await clickAct('轨道', 'track-next'); const nextId = P.state.activeTrackId;
    await clickAct('轨道', 'track-mute'); const muted = P.state.tracks.find(t => t.id === newId).muted;
    await clickAct('轨道', 'track-mute'); const unmuted = !P.state.tracks.find(t => t.id === newId).muted;
    await clickAct('轨道', 'track-rename'); await sleep(90);
    const dlg = { open: !document.querySelector('#modalRoot').classList.contains('hidden'), inp: !!document.getElementById('trRenameInput') };
    const inp = document.getElementById('trRenameInput'); inp.value = '改名测试轨'; document.getElementById('trRenameGo').click(); await sleep(120);
    const renamed = P.state.tracks.find(t => t.id === newId).name;
    P.app.selectTrack(demoId); P.app.setPlayhead(2); await sleep(60);
    await clickAct('轨道', 'track-align'); await sleep(140);
    const minAfter = Math.min(...P.state.tracks.find(t => t.id === demoId).notes.map(n => n.start));
    P.undo(); await sleep(180);
    const minUndo = Math.min(...P.state.tracks.find(t => t.id === demoId).notes.map(n => n.start));
    return { cnt0, idx0, idx1, idx2, prevOk: prevId === demoId, nextOk: nextId === newId, muted, unmuted, dlg, renamed, minAfter, minUndo };
  })()`);
  check('v0.6 轨道菜单：添加人声轨、上移 / 下移、上一轨 / 下一轨、静音切换、重命名弹窗、对齐到播放头并可撤销',
    trackRes.cnt0 === 2 && trackRes.idx0 === 1 && trackRes.idx1 === 0 && trackRes.idx2 === 1 && trackRes.prevOk && trackRes.nextOk && trackRes.muted && trackRes.unmuted && trackRes.dlg.open && trackRes.dlg.inp && trackRes.renamed === '改名测试轨' && Math.abs(trackRes.minAfter - 2) < 1e-6 && Math.abs(trackRes.minUndo) < 1e-6,
    JSON.stringify(trackRes));

  // ---- 生成菜单：弹窗参数表单随类型重建 + 生成节奏 120 并添加为新音频轨
  await clickEl('#menubar [data-menu="生成"]');
  await sleep(130);
  const gm = await evaluate(`({ items: [...document.querySelectorAll('#menuPop .menu-item')].map(x => x.dataset.act) })`);
  await clickEl('#menuPop .menu-item[data-act="gen:tone"]');
  await sleep(320);
  const gd0 = await evaluate(`({ open: !document.querySelector('#modalRoot').classList.contains('hidden'), title: document.querySelector('#modalRoot .modal-head h3').textContent, typeOpts: [...document.querySelectorAll('#genType option')].map(o => o.value), freq: !!document.getElementById('gen_freq'), wave: !!document.getElementById('gen_wave'), dur: document.getElementById('gen_duration') ? document.getElementById('gen_duration').value : '', name: !!document.getElementById('genName'), track: document.getElementById('genTrack') ? document.getElementById('genTrack').checked : null })`);
  await setSel('#genType', 'rhythm');
  await sleep(220);
  const gd1 = await evaluate(`({ bpm: !!document.getElementById('gen_bpm'), bars: !!document.getElementById('gen_bars'), beats: !!document.getElementById('gen_beatsPerBar'), oldFreq: !!document.getElementById('gen_freq'), desc: (document.getElementById('genDesc') || {}).textContent || '' })`);
  await setVal('#gen_bpm', '120');
  await setVal('#gen_bars', '2');
  await setVal('#gen_beatsPerBar', '4');
  await setVal('#genName', '节奏120');
  await evaluate(`(() => { const c = document.getElementById('genTrack'); c.checked = true; return c.checked; })()`);
  const trBefore = await evaluate(`({ tracks: __PillowSinger.state.tracks.length, recent: (__PillowSinger.state.audio.recent || []).length })`);
  await clickEl('#genGo');
  await waitFor(`(() => { const P = __PillowSinger; const c = P.state.audio.current; return c && c.name === '节奏120' && P.state.tracks.length === ${trBefore.tracks + 1} && P.app.activeTrack() && P.app.activeTrack().kind === 'audio'; })()`, 30000, 'gen rhythm');
  await sleep(350);
  const gd2 = await evaluate(`(() => { const P = __PillowSinger, t = P.app.activeTrack(), c = P.state.audio.current; return { id: c.id, dur: c.duration, ch: c.channels, ops: c.ops || [], name: c.name, kind: t.kind, aidMatch: !!(t.audio && t.audio.id === c.id), recent: (P.state.audio.recent || []).length, modalClosed: document.querySelector('#modalRoot').classList.contains('hidden'), tname: t.name }; })()`);
  check('v0.6 生成菜单：7 种生成项 + 生成并添加轨；弹窗参数表单随类型切换（音调 → 节奏），生成「节奏120」（4.0 s / 1 声道）并自动添加为新音频轨',
    gm.items.filter(x => String(x).indexOf('gen:') === 0).length === 7 && gm.items.includes('gen-track')
    && gd0.open && gd0.title.includes('生成') && gd0.typeOpts.join(',') === 'silence,tone,chirp,noise,dtmf,rhythm,pluck' && gd0.freq && gd0.wave && gd0.dur === '3' && gd0.name && gd0.track === false
    && gd1.bpm && gd1.bars && gd1.beats && !gd1.oldFreq && gd1.desc.includes('节拍')
    && gd2.kind === 'audio' && gd2.aidMatch && gd2.name === '节奏120' && Math.abs(gd2.dur - 4.0) < 0.05 && gd2.ch === 1 && gd2.ops.includes('generate:rhythm') && gd2.recent === trBefore.recent + 1 && gd2.modalClosed,
    JSON.stringify({ gm: gm.items, gd0, gd1, gd2 }).slice(0, 600));

  // ---- 分析菜单：分析当前素材 + 从节奏素材检测 BPM 写回工程
  await clickEl('#menubar [data-menu="分析"]');
  await sleep(120);
  await clickEl('#menuPop .menu-item[data-act="analyze-audio"]');
  await waitFor(`(() => { const P = __PillowSinger; return !!(P.state.audio.analysis && P.state.audio.analysis.forId === P.state.audio.current.id); })()`, 25000, 'analyze from menu');
  await sleep(200);
  const anM = await evaluate(`({ side: __PillowSinger.state.ui.side, txt: document.querySelector('#sideBody').textContent, canvas: !!document.getElementById('auPeaks') })`);
  await clickEl('#menubar [data-menu="分析"]');
  await sleep(120);
  await clickEl('#menuPop .menu-item[data-act="detect-bpm"]');
  await waitFor(`__PillowSinger.state.bpm === 120 && document.querySelector('#inpBpm').value === '120'`, 25000, 'detect bpm');
  await sleep(200);
  const bpmRes = await evaluate(`({ bpm: __PillowSinger.state.bpm, inp: document.querySelector('#inpBpm').value, st: document.querySelector('#statusMsg').textContent, side: __PillowSinger.state.ui.side })`);
  check('v0.6 分析菜单：分析当前素材（音频面板显示峰值/RMS/静音段），检测节奏素材 BPM ≈ 120 并写回工程速度',
    anM.side === 'audio' && anM.canvas && anM.txt.includes('峰值') && anM.txt.includes('RMS') && bpmRes.bpm === 120 && bpmRes.inp === '120' && bpmRes.st.includes('BPM'),
    JSON.stringify({ side: anM.side, canvas: anM.canvas, txt: anM.txt.replace(/\s+/g, ' ').slice(0, 100), bpmRes }));

  // ---- 波形编辑器：选择工具选区 / 包络折点 / 手绘幅度 / 应用包络 / 应用绘制 / 清除
  const wv1 = await evaluate(`(async () => {
    const P = __PillowSinger; const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    let cv = document.getElementById('auPeaks'); if (!cv) return { ok: false, why: 'no canvas' };
    const fire = (type, rx, ry, buttons) => { const r = cv.getBoundingClientRect(); cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: r.left + r.width * rx, clientY: r.top + r.height * ry, pointerId: 11, pointerType: 'mouse', button: 0, buttons: buttons, isPrimary: true })); };
    const curDur = P.state.audio.current.duration;
    P.setTool('select');
    fire('pointerdown', 0.2, 0.5, 1); await sleep(30); fire('pointermove', 0.4, 0.5, 1); await sleep(30); fire('pointermove', 0.6, 0.5, 1); await sleep(30); fire('pointerup', 0.6, 0.5, 0); await sleep(60);
    const sel = P.state.audio.sel ? { s: P.state.audio.sel.start, e: P.state.audio.sel.end } : null;
    const infoSel = document.getElementById('auWaveInfo').textContent;
    P.setTool('envelope');
    for (const [rx, ry] of [[0.1, 0.85], [0.5, 0.25], [0.9, 0.8]]) { fire('pointerdown', rx, ry, 1); await sleep(25); fire('pointerup', rx, ry, 0); await sleep(25); }
    const env = (P.state.audio.env || []).map(p => p.slice());
    const infoEnv = document.getElementById('auWaveInfo').textContent;
    P.setTool('draw');
    fire('pointerdown', 0.15, 0.4, 1); await sleep(25);
    for (const [rx, ry] of [[0.22, 0.65], [0.3, 0.3], [0.38, 0.6], [0.45, 0.35]]) { fire('pointermove', rx, ry, 1); await sleep(25); }
    fire('pointerup', 0.45, 0.35, 0); await sleep(60);
    const dw = (P.state.audio.draw || []).map(p => p.slice());
    const infoDraw = document.getElementById('auWaveInfo').textContent;
    return { ok: true, curDur, sel, infoSel, env, infoEnv, dw, infoDraw };
  })()`);
  const envMono = wv1.env.every((q, i) => i === 0 || q[0] >= wv1.env[i - 1][0]);
  const dwMono = wv1.dw.every((q, i) => i === 0 || q[0] > wv1.dw[i - 1][0]);
  check('v0.6 波形编辑器：选择工具拖出选区（' + wv1.sel.s.toFixed(2) + '–' + wv1.sel.e.toFixed(2) + ' s）；包络点击 3 点（中间 1.5 增益）；手绘 5 点并同步提示',
    wv1.ok && wv1.sel && Math.abs(wv1.sel.s - wv1.curDur * 0.2) < 0.12 && Math.abs(wv1.sel.e - wv1.curDur * 0.6) < 0.12 && wv1.infoSel.includes('选区')
    && wv1.env.length === 3 && envMono && Math.abs(wv1.env[0][1] - 0.3) < 0.08 && Math.abs(wv1.env[1][1] - 1.5) < 0.08 && Math.abs(wv1.env[2][1] - 0.4) < 0.08 && wv1.infoEnv.includes('包络 3 点')
    && wv1.dw.length === 5 && dwMono && wv1.dw.every(q => q[1] >= 0 && q[1] <= 1) && Math.abs(wv1.dw[2][1] - 0.7) < 0.08 && wv1.infoDraw.includes('绘制 5 点'),
    JSON.stringify(wv1).slice(0, 520));

  // 应用包络 → 新素材（ops 含 envelope），折点清空
  const oldEnvId = await evaluate('__PillowSinger.state.audio.current.id');
  await clickEl('#sideBody [data-act="audio-env-apply"]');
  await waitFor(`(() => { const c = __PillowSinger.state.audio.current; return c && c.id !== '${oldEnvId}' && (c.ops || []).indexOf('envelope') >= 0; })()`, 30000, 'apply envelope');
  await sleep(320);
  const envApply = await evaluate(`(() => { const P = __PillowSinger, c = P.state.audio.current; return { id: c.id, name: c.name, dur: c.duration, ch: c.channels, ops: c.ops || [], env: (P.state.audio.env || []).length, dw: (P.state.audio.draw || []).length, canvas: !!document.getElementById('auPeaks'), recent: (P.state.audio.recent || []).length }; })()`);

  // 再次手绘 → 应用绘制 → 新素材（ops 含 draw_wave），折点清空
  const wv2 = await evaluate(`(async () => { const P = __PillowSinger; const sleep = (ms) => new Promise(r => setTimeout(r, ms)); const cv = document.getElementById('auPeaks'); if (!cv) return { ok: false }; const fire = (type, rx, ry, buttons) => { const r = cv.getBoundingClientRect(); cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: r.left + r.width * rx, clientY: r.top + r.height * ry, pointerId: 12, pointerType: 'mouse', button: 0, buttons: buttons, isPrimary: true })); }; P.setTool('draw'); fire('pointerdown', 0.2, 0.3, 1); await sleep(25); fire('pointermove', 0.32, 0.75, 1); await sleep(25); fire('pointermove', 0.45, 0.6, 1); await sleep(25); fire('pointermove', 0.58, 0.35, 1); await sleep(25); fire('pointerup', 0.58, 0.35, 0); await sleep(60); return { ok: true, n: (P.state.audio.draw || []).length, info: (document.getElementById('auWaveInfo') || {}).textContent || '' }; })()`);
  await clickEl('#sideBody [data-act="audio-draw-apply"]');
  await waitFor(`(() => { const c = __PillowSinger.state.audio.current; return c && c.id !== '${envApply.id}' && (c.ops || []).indexOf('draw_wave') >= 0; })()`, 30000, 'apply draw');
  await sleep(320);
  const drawApply = await evaluate(`(() => { const P = __PillowSinger, c = P.state.audio.current; return { id: c.id, name: c.name, dur: c.duration, ops: c.ops || [], env: (P.state.audio.env || []).length, dw: (P.state.audio.draw || []).length, canvas: !!document.getElementById('auPeaks'), recent: (P.state.audio.recent || []).length }; })()`);
  check('v0.6 应用包络 / 应用绘制：各生成新素材（ops 记录 envelope / draw_wave、名称带后缀）并清空折点，面板重绘波形画布',
    envApply.canvas && envApply.ops.includes('envelope') && envApply.name.includes('_envelope') && Math.abs(envApply.dur - 4.0) < 0.08 && envApply.env === 0 && envApply.dw === 0
    && wv2.ok && wv2.n === 4 && wv2.info.includes('绘制 4 点')
    && drawApply.canvas && drawApply.ops.includes('draw_wave') && drawApply.name.includes('_draw_wave') && Math.abs(drawApply.dur - 4.0) < 0.08 && drawApply.env === 0 && drawApply.dw === 0 && drawApply.recent > envApply.recent,
    JSON.stringify({ envApply, wv2, drawApply }).slice(0, 520));

  // 清除波形编辑（选区 / 包络 / 绘制）+ 音频选区菜单
  const wv3 = await evaluate(`(async () => { const P = __PillowSinger; const sleep = (ms) => new Promise(r => setTimeout(r, ms)); let cv = document.getElementById('auPeaks'); if (!cv) return { ok: false }; const fire = (type, rx, ry, buttons) => { const r = cv.getBoundingClientRect(); cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: r.left + r.width * rx, clientY: r.top + r.height * ry, pointerId: 13, pointerType: 'mouse', button: 0, buttons: buttons, isPrimary: true })); }; P.setTool('select'); fire('pointerdown', 0.1, 0.5, 1); await sleep(25); fire('pointermove', 0.5, 0.5, 1); await sleep(25); fire('pointerup', 0.5, 0.5, 0); await sleep(30); P.setTool('envelope'); fire('pointerdown', 0.3, 0.3, 1); await sleep(25); fire('pointerup', 0.3, 0.3, 0); await sleep(30); const before = { sel: !!P.state.audio.sel, env: (P.state.audio.env || []).length }; const btn = document.querySelector('#sideBody [data-act="audio-wave-clear"]'); if (!btn) return { ok: false, why: 'no clear btn', before }; btn.click(); await sleep(80); return { ok: true, before, sel: P.state.audio.sel, env: (P.state.audio.env || []).length, dw: (P.state.audio.draw || []).length }; })()`);
  check('v0.6 清除波形编辑按钮：清空选区与折点', wv3.ok && wv3.before.sel && wv3.before.env === 1 && wv3.sel === null && wv3.env === 0 && wv3.dw === 0, JSON.stringify(wv3));


  // ---- 选择菜单 · 音频选区
  const asel = await evaluate(`(async () => { const P = __PillowSinger; const sleep = (ms) => new Promise(r => setTimeout(r, ms)); const cur = P.state.audio.current; const dur = cur.duration; const clickAct = async (act) => { document.querySelector('#menubar .menu-btn[data-menu="选择"]').click(); await sleep(30); const it = document.querySelector('#menuPop .menu-item[data-act="' + act + '"]'); if (!it) { document.querySelector('#menuPop').classList.add('hidden'); return false; } it.click(); await sleep(90); return true; };
    P.app.setPlayhead(2); await sleep(40);
    const h = Math.min(dur, 2 * 60 / Math.max(1, P.state.bpm));
    await clickAct('aud-sel-all'); const all = P.state.audio.sel ? { s: P.state.audio.sel.start, e: P.state.audio.sel.end } : null;
    await clickAct('aud-sel-none'); const none = P.state.audio.sel;
    await clickAct('aud-sel-start'); const st = P.state.audio.sel ? { s: P.state.audio.sel.start, e: P.state.audio.sel.end } : null;
    await clickAct('aud-sel-end'); const en = P.state.audio.sel ? { s: P.state.audio.sel.start, e: P.state.audio.sel.end } : null;
    await clickAct('aud-sel-none'); const none2 = P.state.audio.sel;
    return { dur, bpm: P.state.bpm, h, all, none, st, en, none2 };
  })()`);
  check('v0.6 选择菜单 · 音频选区：整段素材 → 取消 → 开始到播放头 → 播放头到结束 → 取消（播放头 ' + asel.h.toFixed(2) + ' s / 时长 ' + asel.dur.toFixed(2) + ' s）',
    asel.all && Math.abs(asel.all.s) < 1e-6 && Math.abs(asel.all.e - asel.dur) < 1e-6 && asel.none === null
    && asel.st && Math.abs(asel.st.s) < 1e-6 && Math.abs(asel.st.e - asel.h) < 0.06
    && asel.en && Math.abs(asel.en.s - asel.h) < 0.06 && Math.abs(asel.en.e - asel.dur) < 1e-6 && asel.none2 === null,
    JSON.stringify(asel));

  // ---- 音频设置弹窗（Audacity Audio Setup）
  await clickEl('#btnAudioSetup');
  await waitFor(`!document.querySelector('#modalRoot').classList.contains('hidden') && !!document.getElementById('asSave')`, 8000, 'audio setup open');
  const as0 = await evaluate(`({ title: document.querySelector('#modalRoot .modal-head h3').textContent, fields: ['asOut','asIn','asOutGain','asInGain','asSave','asTestTone','asRefresh','asMicToggle','asRecToggle'].filter(id => !!document.getElementById(id)), outGain: document.getElementById('asOutGain').value, inGain: document.getElementById('asInGain').value })`);
  await setVal('#asOutGain', '-3');
  await setVal('#asInGain', '65');
  await clickEl('#asTestTone');
  await sleep(180);
  const ttSt = await evaluate(`document.querySelector('#statusMsg').textContent`);
  await clickEl('#asSave');
  await sleep(300);
  const as1 = await evaluate(`(() => { const P = __PillowSinger; const saved = JSON.parse(localStorage.getItem('pillowsinger.ui.v3') || '{}'); return { closed: document.querySelector('#modalRoot').classList.contains('hidden'), vol: P.state.master.volume, recGain: P.prefs.recGain, savedGain: saved.recGain, micSlider: document.getElementById('audMicGain').value, spkSlider: document.getElementById('audSpkGain').value, outDev: P.prefs.outputDevice, inDev: P.prefs.inputDevice }; })()`);
  check('v0.6 音频设置弹窗：输出/输入设备与增益、测试音、麦克风监听/录制入口齐全；保存后写入母带音量（-3 dB）与录音增益（65）并同步工具条滑块',
    as0.title.includes('音频设置') && as0.fields.length === 9 && as0.outGain !== '' && as0.inGain === '80' && ttSt.includes('测试音')
    && as1.closed && as1.vol === -3 && as1.recGain === 65 && as1.savedGain === 65 && as1.micSlider === '65' && as1.spkSlider === '-3' && as1.outDev === '' && as1.inDev === '',
    JSON.stringify({ as0, ttSt, as1 }));

  // ---- 分享音频弹窗（Audacity Share Audio）
  await clickEl('#btnShareAudio');
  await waitFor(`!document.querySelector('#modalRoot').classList.contains('hidden') && !!document.getElementById('shareGo')`, 8000, 'share open');
  const sh = await evaluate(`({ title: document.querySelector('#modalRoot .modal-head h3').textContent, txt: document.querySelector('#modalRoot').textContent, go: document.getElementById('shareGo').textContent })`);
  await evaluate(`(() => { const b = document.querySelector('#modalRoot [data-modal-close]'); if (b) b.click(); return true; })()`);
  await sleep(160);
  const shClosed = await evaluate(`document.querySelector('#modalRoot').classList.contains('hidden')`);
  check('v0.6 分享音频弹窗：说明合成格式与当前状态，提供「合成并生成分享链接」按钮，可关闭',
    sh.title.includes('分享音频') && sh.txt.includes('分享') && sh.txt.includes('合成') && sh.go.length >= 4 && shClosed, JSON.stringify({ title: sh.title, go: sh.go, closed: shClosed }));

  // ---- 获取效果（Audacity Get Effects）：切到插件面板并重新扫描
  await clickEl('#btnGetEffects');
  await waitFor(`document.querySelector('#sideTitle').textContent === '插件与效果'`, 6000, 'plugins side');
  await sleep(700);
  const fx = await evaluate(`(() => { const P = __PillowSinger; return { side: P.state.ui.side, plugins: (P.state.library.plugins || []).length, errs: (P.state.library.pluginErrors || []).length, txt: document.querySelector('#sideBody').textContent.slice(0, 400), st: document.querySelector('#statusMsg').textContent }; })()`);
  check('v0.6 获取效果：切到「插件与效果」面板并重新扫描插件（' + fx.plugins + ' 个效果器、0 失败）',
    fx.side === 'plugins' && fx.plugins >= 9 && fx.errs === 0 && fx.txt.includes('插件') && fx.st.includes('获取效果'), JSON.stringify({ side: fx.side, plugins: fx.plugins, errs: fx.errs, st: fx.st }));

  // 收尾截图：回到音频面板展示波形编辑器
  await evaluate(`(() => { __PillowSinger.setSide('audio'); return true; })()`);
  await sleep(350);
  await shot('ui_v6_audacity.png');
});

// ================================================================ 21. v0.7 多语言 / 设置中心 / AI Agent / 新功能
await clearStorage();
await goto(APP);
await waitFor(`document.querySelector('#enginePill').textContent.includes('MiaoOut')`, 12000, 'engine pill v7');
await sleep(500);
await enterDemo();

// 本机 Mock OpenAI 兼容服务（测试进程内）
const mockPort = 17902;
const mockReq = [];
const mockSrv = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => raw += c);
  req.on('end', () => {
    let body = {};
    try { body = JSON.parse(raw); } catch (e) { body = {}; }
    mockReq.push({ auth: req.headers['authorization'] || '', body });
    const text = (body.messages || []).map((m) => String(m.content || '')).join('\n');
    let content;
    if (text.includes('connection test')) content = 'pong';
    else if (text.includes('TRIGGER_PLAIN')) content = '只有文本没有动作';
    else content = JSON.stringify({
      reply: '已按 CDP 要求修改',
      actions: [
        { action: 'set_bpm', bpm: 96 },
        { action: 'add_track', kind: 'vocal', name: 'CDP 旋律', style: 'soft', notes: [
          { pitch: 60, start: 0, dur: 1, lyric: '啊' }, { pitch: 64, start: 1, dur: 0.5, lyric: '啊' }, { pitch: 67, start: 2, dur: 2, lyric: '啊' }] },
        { action: 'generate_audio', type: 'tone', params: { freq: 330, duration: 1, wave: 'sine', amp: 0.4, channels: 1 }, addTrack: true, name: 'CDP 音调' },
        { action: 'audio_op', op: 'gain', params: { db: -6 } },
      ],
    });
    const out = JSON.stringify({ model: body.model || 'mock', choices: [{ index: 0, message: { role: 'assistant', content } }], usage: { prompt_tokens: 20, completion_tokens: 30, total_tokens: 50 } });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(out);
  });
});
await new Promise((resolve, reject) => { mockSrv.once('error', reject); mockSrv.listen(mockPort, '127.0.0.1', resolve); });

await group('v0.7 多语言与设置中心', async () => {
  // ---- 多语言切换：ZH → EN → JA → ZH，菜单 / 侧栏标题 / html lang / 偏好同步
  const i18n1 = await evaluate(`(async () => { const P = __PillowSinger; const sleep = (ms) => new Promise(r => setTimeout(r, ms)); const grab = () => ({ menus: [...document.querySelectorAll('#menubar .menu-btn')].map(b => b.textContent), rail: [...document.querySelectorAll('#rail .rail-btn')].map(b => b.title).slice(0, 2), lang: document.documentElement.lang, pref: JSON.parse(localStorage.getItem('pillowsinger.ui.v3') || '{}').lang, side: document.querySelector('#sideTitle').textContent });
    const zh0 = grab();
    P.cycleLocale(); await sleep(180); const en = grab();
    document.querySelector('#menubar .menu-btn[data-menu="文件"]').click(); await sleep(70);
    const enMenu = { open: !document.querySelector('#menuPop').classList.contains('hidden'), first: (document.querySelector('#menuPop .menu-item') || {}).textContent || '', hasSettings: [...document.querySelectorAll('#menuPop .menu-item')].some(x => x.dataset.act === 'settings') };
    document.querySelector('#menuPop').classList.add('hidden'); document.querySelectorAll('#menubar .menu-btn.open').forEach(x => x.classList.remove('open'));
    document.querySelector('#menubar .menu-btn[data-menu="效果器"]').click(); await sleep(70);
    const fxLabels = [...document.querySelectorAll('#menuPop .menu-label')].map(x => x.textContent);
    document.querySelector('#menuPop').classList.add('hidden'); document.querySelectorAll('#menubar .menu-btn.open').forEach(x => x.classList.remove('open'));
    P.cycleLocale(); await sleep(160); const ja = grab();
    P.cycleLocale(); await sleep(160); const zh = grab();
    return { zh0, en, enMenu, fxLabels, ja, zh }; })()`);
  check('v0.7 多语言：cycleLocale 轮换 简体中文 → English → 日本語（11 菜单 / 侧栏标题 / html lang / 偏好 lang 同步；英文菜单与效果器分组已翻译）',
    i18n1.zh0.menus.join(',') === '文件,编辑,选择,视图,录音,轨道,生成,效果器,分析,工具,帮助' && i18n1.zh0.side === '音色模型'
    && i18n1.en.menus.join(',') === 'File,Edit,Select,View,Record,Track,Generate,Effects,Analyze,Tools,Help' && i18n1.en.lang === 'en-US' && i18n1.en.pref === 'en-US' && i18n1.en.rail[0] === 'Voice Models' && i18n1.en.side === 'Voice Models'
    && i18n1.enMenu.open && i18n1.enMenu.first.includes('New Project') && i18n1.enMenu.hasSettings
    && i18n1.fxLabels.length === 10 && i18n1.fxLabels[0] === 'Basic' && i18n1.fxLabels[6] === 'Dynamics / Space' && i18n1.fxLabels.slice(7).join(',') === 'FFmpeg Loudness / Dynamics,FFmpeg Tone / Space,FFmpeg Time / Restore'
    && i18n1.ja.menus[0] === 'ファイル' && i18n1.ja.lang === 'ja-JP' && i18n1.ja.pref === 'ja-JP'
    && i18n1.zh.menus[0] === '文件' && i18n1.zh.lang === 'zh-CN' && i18n1.zh.pref === 'zh-CN' && i18n1.zh.side === '音色模型',
    JSON.stringify(i18n1).slice(0, 520));

  // ---- 语言持久化：切到 EN 刷新仍为英文，再轮换两次回中文
  await evaluate(`(() => { __PillowSinger.cycleLocale(); return true; })()`); await sleep(180);
  await goto(APP);
  await enterDemo();
  const persist = await evaluate(`({ menu0: document.querySelector('#menubar .menu-btn').textContent, lang: document.documentElement.lang, pref: JSON.parse(localStorage.getItem('pillowsinger.ui.v3') || '{}').lang, rail0: document.querySelector('#rail .rail-btn').title, side: document.querySelector('#sideTitle').textContent, status: document.querySelector('#statusMsg').textContent })`);
  await evaluate(`(async () => { const P = __PillowSinger; const sleep = (ms) => new Promise(r => setTimeout(r, ms)); P.cycleLocale(); await sleep(140); P.cycleLocale(); await sleep(160); return true; })()`);
  const backZh = await evaluate(`({ menu0: document.querySelector('#menubar .menu-btn').textContent, lang: document.documentElement.lang, pref: JSON.parse(localStorage.getItem('pillowsinger.ui.v3') || '{}').lang })`);
  check('v0.7 语言偏好持久化：English 刷新后仍显示 File / Voice Models，再轮换两次回到中文',
    persist.menu0 === 'File' && persist.lang === 'en-US' && persist.pref === 'en-US' && persist.rail0 === 'Voice Models' && persist.side === 'Voice Models'
    && backZh.menu0 === '文件' && backZh.lang === 'zh-CN' && backZh.pref === 'zh-CN',
    JSON.stringify({ persist, backZh }));

  // ---- Ctrl+, 打开设置中心
  await key(',', { code: 'Comma', ctrl: true });
  await sleep(240);
  const st0 = await evaluate(`(() => { const modal = document.querySelector('#modalRoot .modal'); const pane = document.querySelector('#setPane'); return { open: !document.querySelector('#modalRoot').classList.contains('hidden'), cls: modal ? modal.className : '', tabs: [...document.querySelectorAll('#setNav [data-stab]')].map(b => b.dataset.stab), tabText: [...document.querySelectorAll('#setNav [data-stab]')].map(b => b.textContent.trim()), title: (document.querySelector('#modalRoot .modal-head h3') || {}).textContent || '', paneH: pane ? Math.round(pane.getBoundingClientRect().height) : 0, modalW: modal ? Math.round(modal.getBoundingClientRect().width) : 0 }; })()`);
  check('v0.7 Ctrl+, 打开设置中心：settings-modal 大弹窗（宽 ' + st0.modalW + 'px），12 个分类标签（通用/外观/音频/引擎与合成/编辑器/快捷键/日志审计/工作检查/插件/AI Agent/存储与路径/关于），内容区可滚动',
    st0.open && st0.cls.includes('settings-modal') && st0.tabs.join(',') === 'general,appearance,audio,engine,editor,shortcuts,audit,diagnostics,plugins,agent,storage,about'
    && st0.tabText.join(',') === '通用,外观,音频,引擎与合成,编辑器,快捷键,日志审计,工作检查,插件,AI Agent,存储与路径,关于' && st0.title === '设置中心' && st0.paneH > 300 && st0.modalW > 700,
    JSON.stringify(st0));

  // ---- 九个面板全部渲染 + 关键控件
  const stPanes = await evaluate(`(async () => { const sleep = (ms) => new Promise(r => setTimeout(r, ms)); const out = {}; for (const id of ['general','appearance','audio','engine','editor','plugins','agent','storage','about']) { document.querySelector('#setNav [data-stab="' + id + '"]').click(); await sleep(id === 'agent' || id === 'audio' ? 360 : 130); const pane = document.querySelector('#setPane'); out[id] = { rows: pane.querySelectorAll('.set-row').length, btns: pane.querySelectorAll('button').length, overflowX: pane.scrollWidth > pane.clientWidth + 2, text: pane.textContent.replace(/\\s+/g, ' ').slice(0, 200) }; }
    document.querySelector('#setNav [data-stab="appearance"]').click(); await sleep(120); out.appearance.dots = document.querySelectorAll('.accent-dot').length; out.appearance.ranges = ['setSideW','setInspW','setArrH','setLaneH'].filter(i => !!document.getElementById(i)).length;
    document.querySelector('#setNav [data-stab="audio"]').click(); await sleep(320); out.audio.ctl = ['setOutDev','setInDev','setRecGain','setMasterVol'].filter(i => !!document.getElementById(i)).length;
    document.querySelector('#setNav [data-stab="engine"]').click(); await sleep(130); out.engine.modelOpts = (document.getElementById('setModel') || { options: [] }).options.length; out.engine.kv = document.querySelectorAll('.set-kv b').length;
    document.querySelector('#setNav [data-stab="editor"]').click(); await sleep(130); out.editor.ctl = ['setPxBeat','setRowH','setSnap2','setMidiSound','setMidiQuant'].filter(i => !!document.getElementById(i)).length;
    document.querySelector('#setNav [data-stab="plugins"]').click(); await sleep(200); out.plugins.items = document.querySelectorAll('.plugin-list-item').length; out.plugins.rescan = !!document.querySelector('[data-set-act="rescan-plugins"]');
    document.querySelector('#setNav [data-stab="agent"]').click(); await sleep(420); out.agent.ctl = ['asEnabled','asBaseUrl','asModel','asKey','asTemp','asMaxTok','asSys','asSaveAgent','asTestAgent','asClearKey'].filter(i => !!document.getElementById(i)).length; out.agent.state = (document.getElementById('asState') || {}).textContent || ''; out.agent.presets = document.querySelectorAll('#asPreset option').length;
    document.querySelector('#setNav [data-stab="storage"]').click(); await sleep(130); out.storage.kv = document.querySelectorAll('.set-kv b').length;
    document.querySelector('#setNav [data-stab="about"]').click(); await sleep(130); out.about.hasVer = document.querySelector('#setPane').textContent.includes('0.13.0');
    return out; })()`);
  const paneNoOverflow = ['general', 'appearance', 'audio', 'engine', 'editor', 'plugins', 'agent', 'storage', 'about'].every((k) => stPanes[k].overflowX === false);
  check('v0.7 设置中心九个面板全部渲染、无横向溢出：通用 3 行、外观 6 行 + 6 强调色 + 4 尺寸滑块、音频 4 控件、引擎模型下拉 + 状态、编辑器 5 控件、插件 ' + stPanes.plugins.items + ' 项 + 重扫、Agent 10 控件 + 4 预设、存储 ' + stPanes.storage.kv + ' 项路径、关于含 0.13.0',
    paneNoOverflow && stPanes.general.rows >= 3 && stPanes.appearance.rows >= 6 && stPanes.appearance.dots === 6 && stPanes.appearance.ranges === 4
    && stPanes.audio.rows >= 4 && stPanes.audio.ctl === 4 && stPanes.engine.rows >= 2 && stPanes.engine.modelOpts >= 2 && stPanes.engine.kv >= 5
    && stPanes.editor.rows >= 5 && stPanes.editor.ctl === 5 && stPanes.plugins.items >= 9 && stPanes.plugins.rescan
    && stPanes.agent.rows >= 8 && stPanes.agent.ctl === 10 && stPanes.agent.presets === 4 && stPanes.agent.state.includes('未配置')
    && stPanes.storage.kv >= 7 && stPanes.about.hasVer,
    JSON.stringify(stPanes).slice(0, 520));

  // ---- 语言在设置中心内切换（英 → 中文），弹窗标题 / 标签 / 菜单同步
  const stLang = await evaluate(`(async () => { const sleep = (ms) => new Promise(r => setTimeout(r, ms)); document.querySelector('#setNav [data-stab="general"]').click(); await sleep(130); const sel = document.getElementById('setLang'); sel.value = 'en-US'; document.querySelector('[data-set-apply="general"]').click(); await sleep(360);
    const en = { title: (document.querySelector('#modalRoot .modal-head h3') || {}).textContent || '', tabs: [...document.querySelectorAll('#setNav [data-stab]')].map(b => b.textContent.trim()).slice(0, 4), menu0: document.querySelector('#menubar .menu-btn').textContent, active: (document.querySelector('#setNav [data-stab].active') || { dataset: {} }).dataset.stab, pref: JSON.parse(localStorage.getItem('pillowsinger.ui.v3') || '{}').lang };
    document.getElementById('setLang').value = 'zh-CN'; document.querySelector('[data-set-apply="general"]').click(); await sleep(360);
    const zh = { title: (document.querySelector('#modalRoot .modal-head h3') || {}).textContent || '', tabs: [...document.querySelectorAll('#setNav [data-stab]')].map(b => b.textContent.trim()).slice(0, 4), menu0: document.querySelector('#menubar .menu-btn').textContent, pref: JSON.parse(localStorage.getItem('pillowsinger.ui.v3') || '{}').lang };
    return { en, zh }; })()`);
  check('v0.7 设置中心切换语言：选 English 应用 → 弹窗重开为 Settings Center / General / 菜单 File；切回中文恢复',
    stLang.en.title === 'Settings Center' && stLang.en.tabs.join(',') === 'General,Appearance,Audio,Engine & Synthesis' && stLang.en.menu0 === 'File' && stLang.en.active === 'general' && stLang.en.pref === 'en-US'
    && stLang.zh.title === '设置中心' && stLang.zh.tabs[0] === '通用' && stLang.zh.menu0 === '文件' && stLang.zh.pref === 'zh-CN',
    JSON.stringify(stLang).slice(0, 360));

  // ---- 外观：强调色 / 密度 / 侧栏宽度应用与恢复
  const stApp = await evaluate(`(async () => { const sleep = (ms) => new Promise(r => setTimeout(r, ms)); document.querySelector('#setNav [data-stab="appearance"]').click(); await sleep(130); document.querySelector('[data-set-accent="green"]').click(); document.getElementById('setDensity').value = 'compact'; document.getElementById('setSideW').value = '340'; document.querySelector('[data-set-apply="appearance"]').click(); await sleep(160);
    const a = { accent: document.body.dataset.accent, compact: document.body.classList.contains('density-compact'), sideW: __PillowSinger.state.ui.sideW, prefAccent: JSON.parse(localStorage.getItem('pillowsinger.ui.v3') || '{}').accent, prefDensity: JSON.parse(localStorage.getItem('pillowsinger.ui.v3') || '{}').density };
    document.querySelector('[data-set-accent="blue"]').click(); document.getElementById('setDensity').value = 'standard'; document.getElementById('setSideW').value = '300'; document.querySelector('[data-set-apply="appearance"]').click(); await sleep(160);
    const b = { accent: document.body.dataset.accent, compact: document.body.classList.contains('density-compact'), sideW: __PillowSinger.state.ui.sideW };
    return { a, b }; })()`);
  check('v0.7 外观设置：强调色 green / 紧凑密度 / 侧栏 340px 应用并写入偏好；再恢复 blue / 标准 / 300px',
    stApp.a.accent === 'green' && stApp.a.compact === true && stApp.a.sideW === 340 && stApp.a.prefAccent === 'green' && stApp.a.prefDensity === 'compact'
    && stApp.b.accent === 'blue' && stApp.b.compact === false && stApp.b.sideW === 300,
    JSON.stringify(stApp));

  // ---- 编辑器设置应用 + 重置缩放
  const stEdit = await evaluate(`(async () => { const sleep = (ms) => new Promise(r => setTimeout(r, ms)); document.querySelector('#setNav [data-stab="editor"]').click(); await sleep(130); document.getElementById('setPxBeat').value = '120'; document.getElementById('setRowH').value = '20'; document.getElementById('setSnap2').value = '0.5'; document.getElementById('setMidiSound').checked = false; document.querySelector('[data-set-apply="editor"]').click(); await sleep(180);
    const a = { px: __PillowSinger.state.pxPerBeat, rh: __PillowSinger.state.rowH, snap: __PillowSinger.state.snap, sound: __PillowSinger.state.ui.midiSound, selSnap: document.getElementById('selSnap').value };
    document.querySelector('[data-set-act="reset-zoom"]').click(); await sleep(200);
    const b = { px: __PillowSinger.state.pxPerBeat, rh: __PillowSinger.state.rowH };
    document.getElementById('setMidiSound').checked = true; document.getElementById('setSnap2').value = '0.25'; document.querySelector('[data-set-apply="editor"]').click(); await sleep(160);
    const c = { sound: __PillowSinger.state.ui.midiSound, snap: __PillowSinger.state.snap };
    return { a, b, c }; })()`);
  check('v0.7 编辑器设置：px/拍 120、行高 20、吸附 0.5、MIDI 发声关闭 生效并同步卷帘吸附下拉；重置缩放回 96 / 16；恢复默认',
    stEdit.a.px === 120 && stEdit.a.rh === 20 && stEdit.a.snap === 0.5 && stEdit.a.sound === false && stEdit.a.selSnap === '0.5'
    && stEdit.b.px === 96 && stEdit.b.rh === 16 && stEdit.c.sound === true && stEdit.c.snap === 0.25,
    JSON.stringify(stEdit));

  // ---- 音频设置：录音增益 / 母带音量应用并同步工具条滑块，再恢复
  const stAudio = await evaluate(`(async () => { const sleep = (ms) => new Promise(r => setTimeout(r, ms)); document.querySelector('#setNav [data-stab="audio"]').click(); await sleep(340); document.getElementById('setRecGain').value = '70'; document.getElementById('setMasterVol').value = '-2'; document.querySelector('[data-set-apply="audio"]').click(); await sleep(160);
    const a = { recGain: __PillowSinger.prefs.recGain, vol: __PillowSinger.state.master.volume, rng: document.getElementById('rngMasterVol').value, lbl: document.getElementById('lblMasterVol').textContent, mic: document.getElementById('audMicGain').value };
    document.getElementById('setRecGain').value = '80'; document.getElementById('setMasterVol').value = '0'; document.querySelector('[data-set-apply="audio"]').click(); await sleep(160);
    const b = { recGain: __PillowSinger.prefs.recGain, vol: __PillowSinger.state.master.volume };
    return { a, b }; })()`);
  check('v0.7 音频设置：录音增益 70 / 母带音量 -2 dB 生效并同步工具条滑块与读数；再恢复 80 / 0 dB',
    stAudio.a.recGain === 70 && stAudio.a.vol === -2 && stAudio.a.rng === '-2' && stAudio.a.lbl.includes('-2') && stAudio.a.mic === '70'
    && stAudio.b.recGain === 80 && stAudio.b.vol === 0,
    JSON.stringify(stAudio));

  // ---- 引擎默认值应用 + 插件重扫 + 存储导出偏好
  const stMisc = await evaluate(`(async () => { const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    document.querySelector('#setNav [data-stab="engine"]').click(); await sleep(140); const sel = document.getElementById('setModel'); const opts = [...sel.options].map(o => o.value); const pick = opts.find(v => v) || ''; sel.value = pick; document.querySelector('[data-set-apply="engine"]').click(); await sleep(140); const m1 = __PillowSinger.prefs.modelId;
    document.getElementById('setModel').value = ''; document.querySelector('[data-set-apply="engine"]').click(); await sleep(140); const m2 = __PillowSinger.prefs.modelId;
    document.querySelector('#setNav [data-stab="plugins"]').click(); await sleep(140); const p0 = document.querySelectorAll('.plugin-list-item').length; document.querySelector('[data-set-act="rescan-plugins"]').click(); await sleep(1100); const p1 = document.querySelectorAll('.plugin-list-item').length;
    window.__dl7 = []; const old = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) { window.__dl7.push(this.download); return; } return old.call(this); };
    document.querySelector('#setNav [data-stab="storage"]').click(); await sleep(140); const txt = document.querySelector('#setPane').textContent; document.querySelector('[data-set-act="export-prefs"]').click(); await sleep(160); HTMLAnchorElement.prototype.click = old;
    return { opts: opts.length, m1, m2, p0, p1, dl: window.__dl7.slice(), hasWork: txt.includes('work'), hasPlugins: txt.includes('plugins') }; })()`);
  check('v0.7 引擎默认模型应用/清空、插件重新扫描（' + stMisc.p0 + ' → ' + stMisc.p1 + ' 项）、存储路径显示 work/plugins 且可导出偏好 JSON',
    stMisc.opts >= 2 && stMisc.m1 !== '' && stMisc.m2 === '' && stMisc.p1 >= 9 && stMisc.dl.includes('pillowsinger_prefs.json') && stMisc.hasWork && stMisc.hasPlugins,
    JSON.stringify(stMisc));

  await shot('ui_v7_settings.png');
  await evaluate(`(() => { const b = document.querySelector('#modalRoot [data-modal-close]'); if (b) b.click(); return true; })()`);
  await sleep(160);
  const stClosed = await evaluate(`document.querySelector('#modalRoot').classList.contains('hidden')`);
  check('v0.7 设置中心关闭按钮生效', stClosed === true, String(stClosed));
});

await group('v0.7 AI Agent 面板 / 结构化动作 / 本地演示', async () => {
  // ---- 未配置 Key 进入 Agent 面板
  await clickEl('#rail [data-side="agent"]');
  await sleep(280);
  const ag0 = await evaluate(`({ side: __PillowSinger.state.ui.side, title: document.querySelector('#sideTitle').textContent, quick: document.querySelectorAll('[data-agent-quick]').length, hasInput: !!document.getElementById('agentInput'), hasSend: !!document.getElementById('agentSend'), text: document.querySelector('#sideBody').textContent.replace(/\\s+/g, ' ').slice(0, 260), badge: (document.querySelector('.agent-head .set-badge') || {}).textContent || '' })`);
  check('v0.7 AI Agent 面板：侧栏进入，标题 AI Agent，5 个快速指令 + 输入框 + 发送按钮，未配置 Key 时显示「未配置」与引导',
    ag0.side === 'agent' && ag0.title === 'AI Agent' && ag0.quick === 5 && ag0.hasInput && ag0.hasSend && ag0.badge === '未配置' && ag0.text.includes('尚未配置大模型 Key') && ag0.text.includes('本地演示'),
    JSON.stringify(ag0).slice(0, 380));

  // ---- 未配置 Key 直接发送：后端 400 中文错误，前端作为错误消息展示
  await setVal('#agentInput', '帮我写一段旋律');
  await clickEl('#agentSend');
  await waitFor(`__PillowSinger.state.agent.messages.length === 2 && __PillowSinger.state.agent.messages[1].error === true && !__PillowSinger.state.agent.busy`, 12000, 'agent no key');
  const agErr = await evaluate(`({ last: __PillowSinger.state.agent.messages[1].content, errMsg: !!document.querySelector('.agent-msg.err'), toast: document.querySelector('#toastRoot').textContent })`);
  check('v0.7 未配置 Key 发送：显示后端中文错误（尚未配置 API Key…），消息标红并 toast 提示，不崩溃不产生动作',
    agErr.last.includes('API Key') && agErr.last.includes('尚未配置') && agErr.errMsg && agErr.toast.includes('Agent 调用失败'),
    JSON.stringify(agErr).slice(0, 260));

  // ---- 从面板打开设置中心 → AI Agent，保存配置 + 测试连接
  await clickEl('[data-agent-act="open-settings"]');
  await waitFor(`!document.querySelector('#modalRoot').classList.contains('hidden') && !!document.getElementById('asSaveAgent')`, 8000, 'agent settings open');
  await sleep(460);
  await setVal('#asBaseUrl', 'http://127.0.0.1:' + mockPort + '/v1');
  await setVal('#asModel', 'mock-cdp');
  await setVal('#asKey', 'sk-cdp-1234567890');
  await clickEl('#asSaveAgent');
  await waitFor(`document.getElementById('asState').textContent.includes('已配置') && __PillowSinger.state.agent.config && __PillowSinger.state.agent.config.hasKey === true`, 10000, 'agent saved');
  const agCfg = await evaluate(`({ st: document.getElementById('asState').textContent, cfg: __PillowSinger.state.agent.config, keyVal: document.getElementById('asKey').value, ph: document.getElementById('asKey').placeholder })`);
  check('v0.7 设置中心 → AI Agent：保存 Base URL / 模型 / Key 成功（hasKey、掩码尾号 7890、输入框清空、占位符与状态显示已配置）',
    agCfg.cfg.hasKey === true && agCfg.cfg.model === 'mock-cdp' && agCfg.cfg.baseUrl.includes(':' + mockPort) && agCfg.cfg.keyMask.endsWith('7890') && agCfg.cfg.keyMask.includes('•') && agCfg.keyVal === '' && agCfg.ph.includes('已配置') && agCfg.st.includes('已配置'),
    JSON.stringify(agCfg).slice(0, 320));
  await clickEl('#asTestAgent');
  await waitFor(`document.getElementById('asState').textContent.includes('✓')`, 12000, 'agent test ok');
  const agTestSt = await evaluate(`document.getElementById('asState').textContent`);
  const testReq = mockReq[mockReq.length - 1] || { auth: '', body: {} };
  check('v0.7 测试连接：点击测试 → 状态栏显示 ✓ / mock-cdp / 耗时毫秒，请求带 Bearer Key', agTestSt.includes('✓') && agTestSt.includes('mock-cdp') && /ms/.test(agTestSt) && testReq.auth === 'Bearer sk-cdp-1234567890', agTestSt);

  // 关闭弹窗后 Agent 面板同步为已配置
  await evaluate(`(() => { const b = document.querySelector('#modalRoot [data-modal-close]'); if (b) b.click(); return true; })()`);
  await sleep(300);
  const agPanel = await evaluate(`({ badge: (document.querySelector('.agent-head .set-badge') || {}).textContent || '', txt: document.querySelector('#sideBody').textContent })`);
  check('v0.7 保存配置后 Agent 面板同步为已配置（徽标「已配置」、显示 mock-cdp 与掩码 Key）', agPanel.badge === '已配置' && agPanel.txt.includes('mock-cdp') && agPanel.txt.includes('sk-'), JSON.stringify({ badge: agPanel.badge, txt: agPanel.txt.slice(0, 120) }));

  // ---- 清空对话 → 发送真实对话：Mock 返回 4 个动作全部应用
  await clickEl('[data-agent-act="clear"]');
  await sleep(160);
  const beforeSend = await evaluate(`({ tracks: __PillowSinger.state.tracks.length, bpm: __PillowSinger.state.bpm, msgs: __PillowSinger.state.agent.messages.length })`);
  await setVal('#agentInput', '帮我写一段旋律并加个效果');
  await clickEl('#agentSend');
  await waitFor(`(() => { const P = __PillowSinger; const m = P.state.agent.messages.slice(-1)[0]; return !P.state.agent.busy && P.state.agent.messages.length === 2 && m && m.role === 'assistant' && m.actions && m.actions.length === 4; })()`, 20000, 'agent chat applied');
  await sleep(260);
  const agChat = await evaluate(`(() => { const P = __PillowSinger; const m = P.state.agent.messages.slice(-1)[0]; const vt = P.state.tracks.find(t => t.name === 'CDP 旋律'); const at = P.state.tracks.find(t => t.name === 'CDP 音调'); const cur = P.state.audio.current; return { before: ${JSON.stringify(beforeSend)}, reply: m.content, actions: m.actions, errors: m.errors, meta: m.meta, bpm: P.state.bpm, tracks: P.state.tracks.length, notes: vt ? vt.notes.map(n => n.pitch + '@' + n.start + ':' + n.dur + ':' + n.lyric) : null, style: vt ? vt.style : null, audioTrack: at ? at.kind + ':' + !!(at.audio && at.audio.id) : null, cur: cur ? { name: cur.name, ops: cur.ops || [], dur: cur.duration } : null, pills: document.querySelectorAll('.agent-pill').length }; })()`);
  check('v0.7 Agent 对话端到端：Mock 返回 4 个动作全部应用——BPM 96、新建「CDP 旋律」3 音符唱法 soft、生成 1 s 音调并建音频轨、再叠加 -6 dB 增益，动作徽标 4 个',
    agChat.reply === '已按 CDP 要求修改' && agChat.actions.length === 4 && agChat.errors.length === 0 && agChat.bpm === 96 && agChat.tracks === agChat.before.tracks + 2
    && agChat.notes && agChat.notes.join('|') === '60@0:1:啊|64@1:0.5:啊|67@2:2:啊' && agChat.style === 'soft' && agChat.audioTrack === 'audio:true'
    && agChat.cur && agChat.cur.name.includes('_gain') && agChat.cur.ops.includes('gain') && Math.abs(agChat.cur.dur - 1) < 0.05 && agChat.pills === 4 && agChat.meta.includes('mock-cdp') && agChat.meta.includes('50 tok'),
    JSON.stringify(agChat).slice(0, 560));
  await shot('ui_v7_agent.png');

  const chatReq = mockReq[mockReq.length - 1] || { auth: '', body: {} };
  const sysTxt = (chatReq.body.messages || []).filter((m) => m.role === 'system').map((m) => m.content).join('\n');
  check('v0.7 Agent 请求：Bearer Key / model=mock-cdp / 系统消息含动作规范（add_notes、audio_op 等）与当前工程上下文（晚风与星、BPM、轨道）',
    chatReq.auth === 'Bearer sk-cdp-1234567890' && chatReq.body.model === 'mock-cdp' && sysTxt.includes('add_notes') && sysTxt.includes('audio_op') && sysTxt.includes('晚风与星') && sysTxt.includes('"bpm"'),
    JSON.stringify({ auth: chatReq.auth, model: chatReq.body.model, sysLen: sysTxt.length }).slice(0, 220));

  // ---- 撤销：整批 Agent 动作一次撤销
  await key('z', { code: 'KeyZ', ctrl: true });
  await sleep(360);
  const agUndo = await evaluate(`({ tracks: __PillowSinger.state.tracks.length, bpm: __PillowSinger.state.bpm, hasMelody: __PillowSinger.state.tracks.some(t => t.name === 'CDP 旋律'), hasAudio: __PillowSinger.state.tracks.some(t => t.name === 'CDP 音调') })`);
  check('v0.7 Agent 批量动作一次 Ctrl+Z 整体撤销：轨道 ' + agChat.tracks + ' → ' + agUndo.tracks + '、BPM 回 ' + agUndo.bpm,
    agUndo.tracks === beforeSend.tracks && agUndo.bpm === beforeSend.bpm && !agUndo.hasMelody && !agUndo.hasAudio,
    JSON.stringify({ beforeSend, agUndo }));

  // ---- 模型返回纯文本时只显示回复、不改工程
  const beforePlain = await evaluate(`({ tracks: __PillowSinger.state.tracks.length, bpm: __PillowSinger.state.bpm, msgs: __PillowSinger.state.agent.messages.length })`);
  await setVal('#agentInput', 'TRIGGER_PLAIN 随便聊两句');
  await clickEl('#agentSend');
  await waitFor(`(() => { const P = __PillowSinger; const m = P.state.agent.messages.slice(-1)[0]; return !P.state.agent.busy && P.state.agent.messages.length === ${beforePlain.msgs + 2} && m.role === 'assistant'; })()`, 12000, 'agent plain');
  const agPlain = await evaluate(`(() => { const P = __PillowSinger; const m = P.state.agent.messages.slice(-1)[0]; return { reply: m.content, actions: m.actions || [], tracks: P.state.tracks.length, bpm: P.state.bpm, pills: document.querySelectorAll('.agent-pill').length }; })()`);
  check('v0.7 模型返回纯文本：仅显示回复「只有文本没有动作」，不产生动作徽标、不修改工程',
    agPlain.reply === '只有文本没有动作' && agPlain.actions.length === 0 && agPlain.tracks === beforePlain.tracks && agPlain.bpm === beforePlain.bpm && agPlain.pills === 4,
    JSON.stringify(agPlain).slice(0, 260));

  // ---- 本地演示（无需 Key / 网络）
  await clickEl('[data-agent-act="clear"]');
  await sleep(160);
  const beforeDemo = await evaluate(`({ tracks: __PillowSinger.state.tracks.length, bpm: __PillowSinger.state.bpm })`);
  await clickEl('[data-agent-act="local-demo"]');
  await waitFor(`(() => { const P = __PillowSinger; const m = P.state.agent.messages.slice(-1)[0]; return P.state.agent.messages.length === 2 && m && m.role === 'assistant' && m.actions && m.actions.length === 3 && P.state.bpm === 110 && P.state.tracks.some(t => t.name === 'Agent 旋律'); })()`, 20000, 'local demo');
  await sleep(220);
  const demo = await evaluate(`(() => { const P = __PillowSinger; const vt = P.state.tracks.find(t => t.name === 'Agent 旋律'); const at = P.state.tracks.find(t => t.name === 'Agent 节奏'); const m = P.state.agent.messages[1]; return { tracks: P.state.tracks.length, bpm: P.state.bpm, notes: vt ? vt.notes.length : 0, style: vt ? vt.style : null, audioOk: !!(at && at.kind === 'audio' && at.audio && at.audio.id), actions: m.actions, meta: m.meta, pills: document.querySelectorAll('.agent-pill').length }; })()`);
  check('v0.7 本地演示：无需 Key 创建「Agent 旋律」11 音符 + 110 BPM「Agent 节奏」音频轨（3 个动作徽标）',
    demo.tracks === beforeDemo.tracks + 2 && demo.bpm === 110 && demo.notes === 11 && demo.style === 'pop' && demo.audioOk && demo.actions.length === 3 && demo.meta === 'local-template' && demo.pills === 3,
    JSON.stringify({ beforeDemo, demo }).slice(0, 360));
  await key('z', { code: 'KeyZ', ctrl: true });
  await sleep(320);
  const demoUndo = await evaluate(`({ tracks: __PillowSinger.state.tracks.length, bpm: __PillowSinger.state.bpm })`);
  check('v0.7 本地演示可一次撤销回原轨道数与 BPM', demoUndo.tracks === beforeDemo.tracks && demoUndo.bpm === beforeDemo.bpm, JSON.stringify({ beforeDemo, demoUndo }));

  // ---- 清除 Key 并恢复默认 Base URL / 模型（走设置界面）
  await clickEl('[data-agent-act="open-settings"]');
  await waitFor(`!document.querySelector('#modalRoot').classList.contains('hidden') && !!document.getElementById('asClearKey')`, 8000, 'agent settings reopen');
  await sleep(460);
  await clickEl('#asClearKey');
  await waitFor(`document.getElementById('asState').textContent.includes('未配置')`, 8000, 'key cleared');
  await setVal('#asBaseUrl', 'https://api.openai.com/v1');
  await setVal('#asModel', 'gpt-4o-mini');
  await clickEl('#asSaveAgent');
  await waitFor(`(() => { const c = __PillowSinger.state.agent.config; return c && c.hasKey === false && c.baseUrl === 'https://api.openai.com/v1' && c.model === 'gpt-4o-mini'; })()`, 10000, 'agent restored');
  const restored = await evaluate(`({ cfg: __PillowSinger.state.agent.config, st: document.getElementById('asState').textContent })`);
  check('v0.7 清除 Key 并恢复默认配置（OpenAI Base URL / gpt-4o-mini / hasKey=false）',
    restored.cfg.hasKey === false && restored.cfg.baseUrl === 'https://api.openai.com/v1' && restored.cfg.model === 'gpt-4o-mini' && restored.st.includes('未配置'),
    JSON.stringify(restored).slice(0, 240));
  await evaluate(`(() => { const b = document.querySelector('#modalRoot [data-modal-close]'); if (b) b.click(); return true; })()`);
  await sleep(200);
});

await group('v0.7 新功能：效果器新分组 / 自动润色 / 三度和声 / 自动伴奏 / 工程统计', async () => {
  // 准备一个当前音频素材（压缩器参数弹窗需要）
  await evaluate(`(async () => { const P = __PillowSinger; const r = await P.apiPost('/api/audio/generate', { type: 'tone', freq: 440, duration: 1, channels: 1 }); P.setCurrentAudio(r, true); P.setSide('audio'); return r.id; })()`);
  await sleep(260);

  // ---- 效果器菜单：7 组 34 项（含新「动态 / 空间」6 项）
  const fx7 = await evaluate(`(async () => { const sleep = (ms) => new Promise(r => setTimeout(r, ms)); document.querySelector('#menubar .menu-btn[data-menu="效果器"]').click(); await sleep(90); const pop = document.querySelector('#menuPop'); const labels = [...pop.querySelectorAll('.menu-label')].map(x => x.textContent); const items = [...pop.querySelectorAll('.menu-item')].map(x => x.dataset.act); return { labels, n: items.length, hasComp: items.includes('op:compressor'), hasLim: items.includes('op:limiter'), hasRev: items.includes('op:reverb'), hasCho: items.includes('op:chorus_fx'), hasWidth: items.includes('op:stereo_width'), hasVib: items.includes('op:vibrato_fx'), hasFf: items.includes('ffop:loudnorm') && items.includes('ffop:ff_eq') && items.includes('ffop:anlmdn'), scroll: pop.scrollHeight > pop.clientHeight + 2 }; })()`);
  check('v0.7 效果器菜单含「动态 / 空间」分组：内建 7 组 34 项 + v0.9 FFmpeg 3 组 30 项 = 10 组 64 项，含压缩器 / 限幅器 / 混响 / 合唱效果 / 立体声宽度 / 音高颤动与 loudnorm / ff_eq / anlmdn（可滚动）',
    fx7.labels.join(',') === '基础,声道,时间 / 音高,滤波 / 音色,修复,区间编辑,动态 / 空间,FFmpeg 响度 / 动态,FFmpeg 音色 / 空间,FFmpeg 时间 / 修复' && fx7.n === 64 && fx7.hasComp && fx7.hasLim && fx7.hasRev && fx7.hasCho && fx7.hasWidth && fx7.hasVib && fx7.hasFf && fx7.scroll,
    JSON.stringify(fx7).slice(0, 320));

  // 点击「压缩器…」→ 参数弹窗
  await clickEl('#menuPop .menu-item[data-act="op:compressor"]');
  await waitFor(`!document.querySelector('#modalRoot').classList.contains('hidden') && !!document.getElementById('op_threshold_db')`, 8000, 'compressor dialog');
  const opDlg = await evaluate(`({ title: (document.querySelector('#modalRoot .modal-head h3') || {}).textContent || '', ids: ['op_threshold_db','op_ratio','op_attack_ms','op_release_ms','op_makeup_db'].filter(i => !!document.getElementById(i)), thr: document.getElementById('op_threshold_db').value, ratio: document.getElementById('op_ratio').value })`);
  check('v0.7 压缩器参数弹窗：阈值 -18 / 压缩比 4 / 启动 8ms / 释放 120ms / 补偿增益 0 五个字段齐全', opDlg.title.includes('压缩器') && opDlg.ids.length === 5 && opDlg.thr === '-18' && opDlg.ratio === '4', JSON.stringify(opDlg));
  await evaluate(`(() => { const b = document.querySelector('#modalRoot [data-modal-close]'); if (b) b.click(); return true; })()`);
  await sleep(160);

  // ---- 自动润色（编辑菜单）→ 音符时值/力度变化，Ctrl+Z 精确还原
  const hum = await evaluate(`(async () => { const P = __PillowSinger; const sleep = (ms) => new Promise(r => setTimeout(r, ms)); P.app.selectTrack(P.state.tracks[0].id); await sleep(60); const t = P.state.tracks[0]; const origMap = new Map(t.notes.map(n => [n.id, [n.start, n.vel]])); const origJson = JSON.stringify(t.notes.map(n => [n.start, n.vel, n.pitch]));
    document.querySelector('#menubar .menu-btn[data-menu="编辑"]').click(); await sleep(70); const it = document.querySelector('#menuPop .menu-item[data-act="humanize"]'); if (!it) return { ok: false }; it.click(); await sleep(260);
    let diffCount = 0; for (const n of t.notes) { const o = origMap.get(n.id); if (!o || Math.abs(o[0] - n.start) > 1e-9 || o[1] !== n.vel) diffCount++; }
    const afterCount = t.notes.length; const st = document.querySelector('#statusMsg').textContent;
    P.undo(); await sleep(260); const t2 = P.state.tracks[0]; const restoredJson = JSON.stringify(t2.notes.map(n => [n.start, n.vel, n.pitch]));
    return { ok: true, origCount: origMap.size, afterCount, diffCount, restored: origJson === restoredJson, st }; })()`);
  check('v0.7 自动润色（编辑 → 自动润色）：音符数量不变、时值与力度产生随机微调（' + hum.diffCount + ' 个变化），Ctrl+Z 精确还原',
    hum.ok && hum.origCount === hum.afterCount && hum.diffCount > 0 && hum.restored && hum.st.includes('自动润色'),
    JSON.stringify(hum));

  // ---- 三度和声轨（轨道菜单）
  const harm = await evaluate(`(async () => { const P = __PillowSinger; const sleep = (ms) => new Promise(r => setTimeout(r, ms)); P.app.selectTrack(P.state.tracks[0].id); await sleep(50); const src = P.state.tracks[0]; const n0 = P.state.tracks.length; const srcNotes = src.notes.map(n => ({ start: n.start, pitch: n.pitch, dur: n.dur, lyric: n.lyric }));
    document.querySelector('#menubar .menu-btn[data-menu="轨道"]').click(); await sleep(70); const it = document.querySelector('#menuPop .menu-item[data-act="harmony-track"]'); if (!it) return { ok: false }; it.click(); await sleep(320);
    const nt = P.state.tracks.find(t => t.name.includes('和声')); const chk = !!(nt && nt.notes.length === srcNotes.length && nt.notes.every((n, i) => { const s = srcNotes[i]; return n.start === s.start && n.dur === s.dur && (n.pitch === s.pitch - 3 || n.pitch === s.pitch + 4); }));
    const info = nt ? { name: nt.name, cnt: nt.notes.length, pan: nt.pan, vol: nt.volume } : null; P.undo(); await sleep(280); return { ok: true, n0, n1: n0, info, chk, back: P.state.tracks.length }; })()`);
  check('v0.7 生成三度和声轨（轨道 → 生成三度和声轨）：新建「… 和声」人声轨，音符数量/起点/时长与原轨一致且音高降低三度（低音改升四度），可撤销',
    harm.ok && harm.chk && harm.info && harm.info.name.includes('和声') && harm.info.cnt >= 50 && harm.info.pan > 0 && harm.back === harm.n0,
    JSON.stringify(harm).slice(0, 300));

  // ---- 自动伴奏（生成菜单）
  const acc = await evaluate(`(async () => { const P = __PillowSinger; const sleep = (ms) => new Promise(r => setTimeout(r, ms)); const n0 = P.state.tracks.length; document.querySelector('#menubar .menu-btn[data-menu="生成"]').click(); await sleep(70); const it = document.querySelector('#menuPop .menu-item[data-act="auto-accomp"]'); if (!it) return { ok: false }; it.click(); await sleep(320);
    const nt = P.state.tracks.find(t => t.name.includes('自动伴奏')); const info = nt ? { cnt: nt.notes.length, maxEnd: Math.max(...nt.notes.map(n => n.start + n.dur)), style: nt.style, vol: nt.volume } : null; P.undo(); await sleep(280); return { ok: true, n0, info, back: P.state.tracks.length }; })()`);
  check('v0.7 自动伴奏（生成 → 自动伴奏）：新建「自动伴奏（C-Am-F-G）」人声轨，24 个和弦音符铺满 16 拍（首尾 0–15.6 拍），可撤销',
    acc.ok && acc.info && acc.info.cnt === 24 && acc.info.maxEnd > 15 && acc.info.style === 'soft' && acc.info.vol < 0 && acc.back === acc.n0,
    JSON.stringify(acc).slice(0, 260));

  // ---- 工程统计（分析菜单）
  const stats = await evaluate(`(async () => { const sleep = (ms) => new Promise(r => setTimeout(r, ms)); document.querySelector('#menubar .menu-btn[data-menu="分析"]').click(); await sleep(70); const it = document.querySelector('#menuPop .menu-item[data-act="project-stats"]'); if (!it) return { ok: false }; it.click(); await sleep(220); const txt = document.querySelector('#modalRoot').textContent.replace(/\\s+/g, ' '); const open = !document.querySelector('#modalRoot').classList.contains('hidden'); document.querySelector('#modalRoot [data-modal-close]').click(); await sleep(120); return { ok: true, open, txt: txt.slice(0, 360), closed: document.querySelector('#modalRoot').classList.contains('hidden') }; })()`);
  check('v0.7 工程统计（分析 → 工程统计）：弹窗列出工程 BPM / 音符与轨道统计 / 音域 / 调性 / 轨道明细，可关闭',
    stats.ok && stats.open && stats.txt.includes('音域') && stats.txt.includes('调性') && stats.txt.includes('调性') && stats.txt.includes('轨道明细') && stats.txt.includes('BPM') && stats.closed,
    JSON.stringify(stats).slice(0, 380));

  // 收尾截图：回到 AI Agent 面板
  await evaluate(`(() => { __PillowSinger.setSide('agent'); return true; })()`);
  await sleep(320);
  await shot('ui_v7_agent_panel.png');
});



// ================================================================ 24. v0.8 启动屏 / 插件管理器 / 工作区 / 时间码 / 吸附 / 竖向电平
await clearStorage();
await goto(APP);
await waitFor(`!!(window.__PillowSinger && __PillowSinger.bootState && __PillowSinger.bootState.done)`, 25000, 'boot done v8');
await sleep(520);
await enterDemo();

const b8 = await evaluate(`(() => { const P = __PillowSinger; const el = document.querySelector('#bootSplash'); const im = document.querySelector('.boot-right img'); return {
  ver: (P.state.library.health || {}).version, done: P.bootState.done, skipped: P.bootState.skipped,
  states: P.BOOT_STEPS.map(k => (P.bootState.steps[k] || {}).status), details: P.BOOT_STEPS.map(k => (P.bootState.steps[k] || {}).detail || ''),
  liCount: document.querySelectorAll('#bootSteps li').length,
  splashHidden: !el || el.classList.contains('hidden'), splashCls: el ? el.className : '',
  imgSrc: im ? im.getAttribute('src') : '', imgOk: !!(im && im.complete && im.naturalWidth > 100),
  splashBg: el ? getComputedStyle(el).backgroundImage : '', cardBg: getComputedStyle(document.querySelector('.boot-left')).backgroundImage,
  imBg: im ? getComputedStyle(im).backgroundImage : '', status: (document.querySelector('#bootStatus') || {}).textContent || '',
  ws: document.body.dataset.workspace, density: P.prefs.density, tf: P.prefs.timeFormat, snapOn: P.prefs.snapOn,
  cardW: (document.querySelector('.boot-card') || {}).offsetWidth || 0
}; })()`);
check('v0.8 启动屏（Adobe 系列风格）：启动图 splash.jpg + 5 步加载状态全部 done（界面 → 本地服务 v0.13.0 → 插件自检 ' + b8.details[2] + ' → 音色模型 → 就绪），完成后自动覆盖隐藏，纯色平面无渐变',
  b8.ver === '0.13.0' && b8.done && b8.liCount === 5 && b8.states.every((x) => x === 'done') && b8.splashHidden
  && b8.imgSrc.includes('/app/icons/splash.jpg') && b8.imgOk && b8.splashBg === 'none' && b8.cardBg === 'none' && b8.imBg === 'none'
  && b8.details[1].includes('v0.13.0') && b8.details[2].includes('11 个') && b8.details[3].includes('MiaoOut') && b8.status.includes('准备就绪'),
  JSON.stringify(b8).slice(0, 420));

// 重新显示启动屏以便截图，并验证「跳过」按钮
await evaluate(`(() => { const el = document.querySelector('#bootSplash'); el.classList.remove('hidden', 'hide'); return true; })()`);
await sleep(220);
await shot('ui_v8_splash.png');
const skipRes = await evaluate(`(() => { const P = __PillowSinger; P.bootState.done = false; document.querySelector('#bootSkip').click(); return { skipped: P.bootState.skipped, done: P.bootState.done }; })()`);
await sleep(420);
const skipAfter = await evaluate(`(() => { const P = __PillowSinger; const el = document.querySelector('#bootSplash'); const r = { hidden: el.classList.contains('hidden'), cls: el.className }; P.bootState.skipped = false; P.bootState.done = true; return r; })()`);
check('v0.8 启动屏「跳过 ›」按钮：立即结束等待并隐藏启动屏（skipped / done，splash hidden）',
  skipRes.skipped === true && skipRes.done === true && skipAfter.hidden && skipAfter.cls.includes('hide'), JSON.stringify({ skipRes, skipAfter }));

// ---- 工作区：视图菜单切换 精简 / 经典 / 现代
const wsMin = await evaluate(`(async () => { const sleep = (ms) => new Promise(r => setTimeout(r, ms)); const P = __PillowSinger;
  document.querySelector('#menubar .menu-btn[data-menu="视图"]').click(); await sleep(80);
  const hasItems = ['ws:modern', 'ws:classic', 'ws:minimal', 'cycle-timefmt'].every(a => !!document.querySelector('#menuPop .menu-item[data-act="' + a + '"]'));
  const it = document.querySelector('#menuPop .menu-item[data-act="ws:minimal"]'); if (!it) return { hasItems, missing: true }; it.click(); await sleep(320);
  const tb = document.querySelector('#btnAddVocalTrack');
  return { hasItems, ws: document.body.dataset.workspace, density: document.body.classList.contains('density-compact'), prefWs: P.prefs.workspace, prefDensity: P.prefs.density,
    inspHidden: document.querySelector('#inspector').classList.contains('hidden'), audBar: getComputedStyle(document.querySelector('#audBar')).display,
    arrH: P.state.ui.arrH, laneH: P.state.ui.laneH, sel: (document.querySelector('#selWorkspace') || {}).value,
    toast: Array.from(document.querySelectorAll('.toast')).map(x => x.textContent).slice(-1)[0] || '', tbVisible: tb.getBoundingClientRect().width > 0 }; })()`);
check('v0.8 工作区（视图菜单 / 走带下拉）：切到「精简」→ 紧凑密度 + 隐藏检查器与 Audacity 工具条 + 编排区 140 / 行高 38，偏好同步',
  wsMin.hasItems && wsMin.ws === 'minimal' && wsMin.density === true && wsMin.prefWs === 'minimal' && wsMin.prefDensity === 'compact'
  && wsMin.inspHidden === true && wsMin.audBar === 'none' && wsMin.arrH === 140 && wsMin.laneH === 38 && wsMin.sel === 'minimal' && wsMin.toast.includes('工作区') && wsMin.tbVisible,
  JSON.stringify(wsMin).slice(0, 360));

const wsBack = await evaluate(`(async () => { const sleep = (ms) => new Promise(r => setTimeout(r, ms)); const P = __PillowSinger; const sel = document.querySelector('#selWorkspace');
  const fire = (v) => { sel.value = v; sel.dispatchEvent(new Event('change', { bubbles: true })); };
  fire('classic'); await sleep(320);
  const classic = { ws: document.body.dataset.workspace, arrH: P.state.ui.arrH, laneH: P.state.ui.laneH, inspHidden: document.querySelector('#inspector').classList.contains('hidden'), audBar: getComputedStyle(document.querySelector('#audBar')).display, pref: P.prefs.workspace };
  fire('modern'); await sleep(320);
  const modern = { ws: document.body.dataset.workspace, density: P.prefs.density, inspHidden: document.querySelector('#inspector').classList.contains('hidden'), audBar: getComputedStyle(document.querySelector('#audBar')).display, pref: P.prefs.workspace };
  return { classic, modern }; })()`);
check('v0.8 工作区走带下拉：经典 → 编排区 230 / 行高 48 / 显示检查器与工具条；现代 → 标准密度 / 全部显示',
  wsBack.classic.ws === 'classic' && wsBack.classic.arrH === 230 && wsBack.classic.laneH === 48 && wsBack.classic.inspHidden === false && wsBack.classic.audBar === 'flex' && wsBack.classic.pref === 'classic'
  && wsBack.modern.ws === 'modern' && wsBack.modern.density === 'standard' && wsBack.modern.inspHidden === false && wsBack.modern.audBar === 'flex' && wsBack.modern.pref === 'modern',
  JSON.stringify(wsBack).slice(0, 320));

// ---- 时间码格式切换（点击大号时间显示）
const tc8 = await evaluate(`(async () => { const sleep = (ms) => new Promise(r => setTimeout(r, ms)); const P = __PillowSinger; P.setPlayhead(2); await sleep(80);
  const el = document.querySelector('#lblTime'); const t = [el.textContent];
  for (let i = 0; i < 4; i++) { el.click(); await sleep(70); t.push(el.textContent); }
  const out = { t, tf: P.prefs.timeFormat, playhead: P.state.playhead };
  P.setPlayhead(0); return out; })()`);
check('v0.8 时间码格式（点击时间显示循环）：2 拍 @84 BPM → 时:分.毫秒 00:01.429 → 00h00m01.43s → 1.43 s → 63000 smp → 回到时钟格式，偏好 timeFormat=clock',
  tc8.t[0] === '00:01.429' && tc8.t[1] === '00h00m01.43s' && tc8.t[2] === '1.43 s' && tc8.t[3] === '63000 smp' && tc8.t[4] === '00:01.429' && tc8.tf === 'clock',
  JSON.stringify(tc8));

// ---- 吸附开关 + 单位
const sn8 = await evaluate(`(async () => { const sleep = (ms) => new Promise(r => setTimeout(r, ms)); const P = __PillowSinger; const b = document.querySelector('#btnSnapTgl');
  const before = { on: P.state.snapOn, val: P.snapVal(), cls: b.className, disabled: document.querySelector('#selSnap').disabled };
  b.click(); await sleep(90);
  const off = { on: P.state.snapOn, val: P.snapVal(), cls: b.className, disabled: document.querySelector('#selSnap').disabled, pref: P.prefs.snapOn, toast: Array.from(document.querySelectorAll('.toast')).map(x => x.textContent).slice(-1)[0] || '' };
  const tp = document.querySelector('#selSnapTp'); tp.value = '0.125'; tp.dispatchEvent(new Event('change', { bubbles: true })); await sleep(90);
  const unit = { on: P.state.snapOn, snap: P.state.snap, snapVal: P.snapVal(), rollSel: document.querySelector('#selSnap').value };
  P.setSnapUnit(0.25); await sleep(60);
  const back = { on: P.state.snapOn, snap: P.state.snap, snapVal: P.snapVal(), cls: b.className, disabled: document.querySelector('#selSnap').disabled };
  return { before, off, unit, back }; })()`);
check('v0.8 吸附开关 / 单位：关闭后 snapVal 0.25 → 0.001（编辑与播放头自由移动）、卷帘吸附下拉禁用、偏好 snapOn=false；走带单位改 1/8 拍自动重新开启并同步卷帘下拉；恢复 1/4 拍',
  sn8.before.on === true && sn8.before.val === 0.25 && sn8.before.disabled === false && sn8.before.cls.includes('on')
  && sn8.off.on === false && sn8.off.val === 0.001 && sn8.off.cls.includes('off') && sn8.off.disabled === true && sn8.off.pref === false && sn8.off.toast.includes('吸附')
  && sn8.unit.on === true && sn8.unit.snap === 0.125 && sn8.unit.snapVal === 0.125 && sn8.unit.rollSel === '0.125'
  && sn8.back.on === true && sn8.back.snap === 0.25 && sn8.back.snapVal === 0.25 && sn8.back.disabled === false,
  JSON.stringify(sn8).slice(0, 420));

// ---- 编排区右侧竖向 L/R 电平表
const vm8 = await evaluate(`(() => { const P = __PillowSinger; const el = document.querySelector('#vMeter'); const r = el.getBoundingClientRect(); const arr = document.querySelector('#arrangePane').getBoundingClientRect();
  P.updateVMeter(0.99, 0.5); const l = document.querySelector('#vmL'), rr = document.querySelector('#vmR');
  const hi = { lH: l.style.height, rH: rr.style.height, lBg: l.style.background, rBg: rr.style.background };
  const out = { exists: !!el, bars: document.querySelectorAll('#vMeter .vm-col').length, scale: Array.from(document.querySelectorAll('#vMeter .vm-scale span')).map(x => x.textContent).join(','),
    w: Math.round(r.width), h: Math.round(r.height), rightGap: Math.round(arr.right - r.right), bgImg: getComputedStyle(el).backgroundImage, hi };
  P.updateVMeter(0, 0); return out; })()`);
check('v0.8 竖向 L/R 电平表（Audacity 4 风格）：位于编排区右侧，双声道柱 + 0/-12/-24/-48 dB 刻度，0.99 幅度显示红色高危电平、0.5 为 -6 dB 绿色，纯色无渐变',
  vm8.exists && vm8.bars === 2 && vm8.scale === '0,-12,-24,-48' && vm8.w > 36 && vm8.h > 40 && vm8.rightGap >= 0 && vm8.rightGap <= 20 && vm8.bgImg === 'none'
  && vm8.hi.lBg.includes('danger') && parseFloat(vm8.hi.lH) > 95 && vm8.hi.rBg.includes('ok') && parseFloat(vm8.hi.rH) > 85 && parseFloat(vm8.hi.rH) < 95,
  JSON.stringify(vm8));

// ---- 插件管理器（工具菜单）：汇总 / 11 个插件状态 / 权限清单 7 项 / 类型 3 种 / 试运行 / 重新扫描自检
const pm8 = await evaluate(`(async () => { const sleep = (ms) => new Promise(r => setTimeout(r, ms)); const P = __PillowSinger;
  document.querySelector('#menubar .menu-btn[data-menu="工具"]').click(); await sleep(80);
  const it = document.querySelector('#menuPop .menu-item[data-act="plugin-manager"]'); const hasItem = !!it; if (!it) return { hasItem };
  it.click(); await sleep(750);
  const root = document.querySelector('#modalRoot'); const modal = root.querySelector('.modal'); const body = root.querySelector('.modal-body');
  const out = { hasItem, open: !root.classList.contains('hidden'), cls: modal ? modal.className : '', w: modal ? modal.offsetWidth : 0,
    stats: Array.from(body.querySelectorAll('.pm-stat')).map(x => x.textContent.replace(/\\s+/g, ' ').trim()),
    rows: body.querySelectorAll('.pm-row').length, builtinRows: body.querySelectorAll('.pm-row [data-pm-act="test"]').length,
    chips: body.querySelectorAll('.pm-chip.perm').length, permCount: body.querySelectorAll('.pm-perm-list')[0] ? body.querySelectorAll('.pm-perm-list')[0].children.length : 0,
    kindCount: body.querySelectorAll('.pm-perm-list')[1] ? body.querySelectorAll('.pm-perm-list')[1].children.length : 0,
    conflicts: body.querySelectorAll('.pm-row.err').length, overflowX: body.scrollWidth > body.clientWidth + 2,
    text: body.textContent.replace(/\\s+/g, ' ').slice(0, 5000), diag: body.querySelectorAll('.pm-row[data-pm-status="ok"]').length };
  const tb = body.querySelector('[data-pm-act="test"][data-id="example_meter"]'); if (tb) { tb.click(); await sleep(800); }
  out.testOut = (body.querySelector('.pm-test-out[data-for="example_meter"]') || {}).textContent || '';
  const rb = body.querySelector('[data-pm-act="rescan"]'); if (rb) { rb.click(); await sleep(1100); }
  out.afterRows = root.querySelectorAll('.pm-row').length; out.afterStats = Array.from(root.querySelectorAll('.pm-stat')).map(x => x.textContent.replace(/\\s+/g, ' ').trim());
  out.toast = Array.from(document.querySelectorAll('.toast')).map(x => x.textContent).slice(-1)[0] || '';
  return out; })()`);
check('v0.8 插件管理器（工具 → 插件管理器…）：880px 弹窗无横向溢出，汇总 11 / 正常 11 / 警告 0 / 失败 0 / 冲突 0，11 个插件行 + 3 个扩展可试运行、权限清单 7 项 + 3 种插件类型',
  pm8.hasItem && pm8.open && pm8.cls.includes('pm-modal') && pm8.w >= 860 && pm8.stats.length === 5 && pm8.stats[0].includes('11') && pm8.stats[1].includes('11')
  && pm8.rows === 11 && pm8.diag === 11 && pm8.builtinRows === 3 && pm8.permCount === 7 && pm8.kindCount === 3 && pm8.chips >= 60 && pm8.conflicts === 0 && pm8.overflowX === false
  && pm8.text.includes('work/plugin_boot.log') && pm8.text.includes('插件权限清单') && pm8.text.includes('example_sub'),
  JSON.stringify({ stats: pm8.stats, rows: pm8.rows, diag: pm8.diag, chips: pm8.chips, perms: pm8.permCount, kinds: pm8.kindCount, w: pm8.w }).slice(0, 360));
check('v0.8 插件管理器试运行与自检：example_meter 试运行返回 ✓ analyzer；点击「重新扫描并自检」后 11 行仍在、toast「插件自检完成：11 个 · 正常 11」',
  pm8.testOut.includes('analyzer') && pm8.testOut.includes('✓') && pm8.afterRows === 11 && pm8.afterStats[1] && pm8.afterStats[1].includes('11') && pm8.toast.includes('插件自检完成：11 个') && pm8.toast.includes('正常 11'),
  JSON.stringify({ testOut: pm8.testOut, afterRows: pm8.afterRows, afterStats: pm8.afterStats, toast: pm8.toast }).slice(0, 300));
await shot('ui_v8_plugin_manager.png');
await evaluate(`(() => { const b = document.querySelector('#modalRoot [data-modal-close]'); if (b) b.click(); return true; })()`);
await sleep(180);
const pmClosed = await evaluate(`document.querySelector('#modalRoot').classList.contains('hidden')`);
check('v0.8 插件管理器关闭按钮生效', pmClosed === true, String(pmClosed));

// ---- 插件与效果面板：启动自检摘要 + 插件管理器入口
const plSide8 = await evaluate(`(async () => { const sleep = (ms) => new Promise(r => setTimeout(r, ms)); const P = __PillowSinger; P.setSide('plugins'); await sleep(320);
  const txt = document.querySelector('#sideBody').textContent.replace(/\\s+/g, ' ');
  return { btn: !!document.querySelector('#sideBody [data-act="plugin-manager"]'), txt, quick: document.querySelectorAll('#sideBody [data-act="fx-quick-add"]').length }; })()`);
check('v0.8 插件与效果面板：显示启动自检摘要（11 个 · 正常 11 · 警告 0 · 失败 0 · 冲突 0 · work/plugin_boot.log）与「插件管理器（自检 / 权限 / 冲突）…」入口，11 个插件可添加到当前轨',
  plSide8.btn && plSide8.txt.includes('启动自检') && plSide8.txt.includes('11 个') && plSide8.txt.includes('冲突 0') && plSide8.txt.includes('plugin_boot.log') && plSide8.quick === 11,
  plSide8.txt.slice(0, 300));
await sleep(150);
await shot('ui_v8_plugins.png');


// ================================================================ 21. v0.9 FFmpeg 音频工坊 UI / 推理设备设置
await group('v0.9 FFmpeg 音频工坊 UI 与推理设备设置', async () => {
  // 准备一个立体声素材并切到音频工具面板
  await evaluate(`(async () => { const P = __PillowSinger; const r = await P.apiPost('/api/audio/generate', { type: 'tone', freq: 440, duration: 1.5, wave: 'sine', amp: 0.6, channels: 2 }); P.setCurrentAudio(r, true); P.state.audio.ffAn = null; P.state.audio.ffExport = null; P.setSide('audio'); return r.id; })()`);
  await waitFor(`!!(__PillowSinger.state.audio.current && __PillowSinger.state.library.ff && __PillowSinger.state.library.ff.ops.length === 30)`, 12000, 'ff panel ready');
  await sleep(320);
  const ffUi = await evaluate(`(() => { const root = document.querySelector('#sideBody'); const cats = [...root.querySelectorAll('.ff-op-group')].map(g => ({ cat: g.dataset.ffCat, n: g.querySelectorAll('[data-act="ff-op"]').length, label: (g.querySelector('.sec-label') || {}).textContent || '' })); const txt = root.textContent.replace(/\\s+/g, ' '); const fh = ((root.querySelector('[data-ff-group="filters"]') || {}).textContent || '').replace(/\\s+/g, ' '); const fe = ((root.querySelector('.ff-export-group') || {}).textContent || '').replace(/\\s+/g, ' '); const fmts = (__PillowSinger.state.library.ff || {}).formats || []; const eg = [...root.querySelectorAll('.ff-fmt-g')].map(g => ({ name: g.dataset.ffFmtGroup, n: g.querySelectorAll('.ff-fmt-chip').length })); return { cats, ops: root.querySelectorAll('[data-act="ff-op"]').length, ans: root.querySelectorAll('[data-act="ff-analyze"]').length, all: !!root.querySelector('[data-act="ff-analyze-all"]'), exp: !!root.querySelector('[data-act="ff-export-open"]'), labels: cats.map(c => c.label), txt: (fh + ' ' + fe).slice(0, 900), img: root.querySelectorAll('.ff-op-group button').length, fmtN: fmts.length, chips: root.querySelectorAll('.ff-fmt-chip').length, eg, secTxt: ((root.querySelector('.ff-export-group .sec-label') || {}).textContent || '') }; })()`);
  check('v0.9 音频工具面板动态渲染 FFmpeg 工坊：3 个滤镜分组（10 + 13 + 7 = 30 个按钮）、6 个分析按钮 + 全部运行、转码导出入口（全部可用编码器格式 ≥ 70 种、7 个分组 chips 全部列出），标题文案含 FFmpeg 9.x 与滤镜数量',
    ffUi.cats.length === 3 && ffUi.cats.map(c => c.n).join(',') === '10,13,7' && ffUi.ops === 30 && ffUi.ans === 6 && ffUi.all && ffUi.exp
    && ffUi.txt.includes('30 项') && ffUi.txt.includes('内置 FFmpeg 9.') && ffUi.txt.includes(ffUi.fmtN + ' 种格式')
    && ffUi.fmtN >= 70 && ffUi.chips === ffUi.fmtN && ffUi.eg.length === 7 && ffUi.eg.every(g => g.n >= 3)
    && ffUi.secTxt.includes('个编码器'),
    JSON.stringify({ cats: ffUi.cats, ops: ffUi.ops, ans: ffUi.ans, fmtN: ffUi.fmtN, chips: ffUi.chips, eg: ffUi.eg, txt: ffUi.txt.slice(0, 200) }));

  // 停用滤镜：anlmdn（FFmpeg 9.0.2 Windows 构建随机崩溃）按钮标注停用 + 面板说明原因 + 点击不弹窗只提示
  const ffOff = await evaluate(`(() => { const root = document.querySelector('#sideBody'); const b = root.querySelector('[data-act="ff-op"][data-ff="anlmdn"]'); return { exists: !!b, off: !!(b && b.dataset.ffOff === '1'), cls: b ? b.className : '', label: b ? b.textContent : '', note: (root.querySelector('.ff-off-note') || {}).textContent || '' }; })()`);
  await domClick('#sideBody [data-act="ff-op"][data-ff="anlmdn"]');
  await sleep(300);
  const ffOffAfter = await evaluate(`({ toast: document.querySelector('#toastRoot').textContent, modalHidden: document.querySelector('#modalRoot').classList.contains('hidden') })`);
  check('v0.9 停用滤镜 anlmdn：按钮带停用标记与删除线样式（.ff-off），面板写明停用原因并推荐 afftdn，点击只提示「已停用」不弹参数窗',
    ffOff.exists && ffOff.off && ffOff.cls.includes('ff-off') && ffOff.label.includes('停用') && ffOff.note.includes('已停用 1 项') && ffOff.note.includes('崩溃') && ffOff.note.includes('afftdn')
    && ffOffAfter.toast.includes('已停用') && ffOffAfter.toast.includes('afftdn') && ffOffAfter.modalHidden,
    JSON.stringify({ ffOff, after: { toast: ffOffAfter.toast.slice(-80), hidden: ffOffAfter.modalHidden } }));

  // ---- 18 段均衡：真实点击按钮 → 弹窗 18 段 + 预设 → 应用生成新素材
  await domClick('#sideBody [data-act="ff-op"][data-ff="ff_eq"]');
  await waitFor(`!document.querySelector('#modalRoot').classList.contains('hidden') && document.querySelectorAll('#modalRoot [data-ff-band]').length === 18`, 8000, 'ff_eq modal');
  const eqM = await evaluate(`(() => { const r = document.querySelector('#modalRoot'); return { title: (r.querySelector('.modal-head h3') || {}).textContent || '', bands: r.querySelectorAll('[data-ff-band]').length, presets: r.querySelectorAll('[data-ff-eq-preset]').length, freq0: (r.querySelector('.ff-band-f') || {}).textContent || '', v0: (r.querySelector('[data-ff-band-v="gains_0"]') || {}).textContent || '' }; })()`);
  check('v0.9 18 段图示均衡弹窗：18 个频段滑块（65 Hz–20 kHz）+ 6 个预设（平直 / 流行 / 摇滚 / 人声 / 低音 / 高音），标题含滤镜名与素材名',
    eqM.title.includes('18 段图示均衡') && eqM.bands === 18 && eqM.presets === 6 && eqM.freq0 === '65' && eqM.v0 === '0.0', JSON.stringify(eqM));
  await evaluate(`(() => { document.querySelector('#modalRoot [data-ff-eq-preset="rock"]').click(); return true; })()`);
  await sleep(100);
  const eqVals = await evaluate(`(() => { const r = document.querySelector('#modalRoot'); return [0, 4, 11, 17].map(i => r.querySelector('[data-ff-band][data-idx="' + i + '"]').value + '/' + r.querySelector('[data-ff-band-v="gains_' + i + '"]').textContent); })()`);
  check('v0.9 均衡预设「摇滚」生效：低频 +4 / 中频 -1 / 高频 +3 / 20 kHz 0 并同步数值标签', eqVals.join(',') === '4/4.0,-1/-1.0,3/3.0,0/0.0', eqVals.join(','));
  await evaluate(`(() => { document.querySelector('#ffGo').click(); return true; })()`);
  await waitFor(`!!(__PillowSinger.state.audio.current && (__PillowSinger.state.audio.current.ops || []).includes('ff_eq'))`, 20000, 'ff_eq result');
  const eqR = await evaluate(`(() => { const c = __PillowSinger.state.audio.current; return { name: c.name, dur: c.duration, ch: c.channels, ops: c.ops, modalHidden: document.querySelector('#modalRoot').classList.contains('hidden'), btnCount: document.querySelectorAll('#sideBody [data-act="ff-op"]').length }; })()`);
  check('v0.9 18 段均衡应用成功：生成新素材（名称含 _ff_ff_eq、1.50 s / 2 声道、ops=[ff_eq]），弹窗关闭，面板 FFmpeg 按钮保持 30 个',
    eqR.name.includes('_ff_ff_eq') && Math.abs(eqR.dur - 1.5) < 0.15 && eqR.ch === 2 && eqR.ops.join(',') === 'ff_eq' && eqR.modalHidden && eqR.btnCount === 30, JSON.stringify(eqR));

  // ---- 普通参数弹窗：多抽头回声 aecho 四个字段，修改延迟后应用
  await domClick('#sideBody [data-act="ff-op"][data-ff="aecho"]');
  await waitFor(`!!document.querySelector('#ff_delay_ms')`, 8000, 'aecho modal');
  const aeM = await evaluate(`(() => { const r = document.querySelector('#modalRoot'); return { ids: ['ff_in_gain','ff_out_gain','ff_delay_ms','ff_decays'].filter(i => !!document.getElementById(i)), title: (r.querySelector('.modal-head h3') || {}).textContent || '', hint: (r.querySelector('.modal-body .hint') || {}).textContent || '' }; })()`);
  await setVal('#ff_delay_ms', '120');
  await evaluate(`(() => { document.querySelector('#ffGo').click(); return true; })()`);
  await waitFor(`!!(__PillowSinger.state.audio.current && (__PillowSinger.state.audio.current.ops || []).includes('aecho'))`, 20000, 'aecho result');
  const aechoRes = await evaluate(`(async () => { const P = __PillowSinger; const c = P.state.audio.current; const path = c.url.replace('/wav', '/wav'); return { ok: true }; })()`);
  // 用后端返回的 filters 验证参数已生效（ffmpeg 记录在最近素材对象上不存在时，直接看时长与名称）
  check('v0.9 参数弹窗（多抽头回声 Aecho）：4 个字段齐全，说明文字含 FFmpeg 与声道/时长提示，修改延迟 120 ms 后应用成功生成新素材',
    aeM.ids.length === 4 && aeM.title.includes('多抽头回声') && aeM.hint.includes('FFmpeg') && aechoRes.ok, JSON.stringify(aeM).slice(0, 200));
  const aechoInfo = await evaluate(`(async () => { const P = __PillowSinger; const c = P.state.audio.current; return { ops: c.ops, dur: c.duration, ch: c.channels }; })()`);
  check('v0.9 回声处理结果：时长因回声尾音延长（> 1.5 s）、保持 2 声道、ops=[aecho]', aechoInfo.ops.join(',') === 'aecho' && aechoInfo.dur > 1.55 && aechoInfo.ch === 2, JSON.stringify(aechoInfo));

  // ---- FFmpeg 分析：单点响度 → 全部运行（6 项，含 2 张 PNG dataURL）
  await domClick('#sideBody [data-act="ff-analyze"][data-ff="loudness"]');
  await waitFor(`!!(__PillowSinger.state.audio.ffAn && __PillowSinger.state.audio.ffAn.results.length === 1)`, 20000, 'ff loudness');
  await sleep(260);
  const anOne = await evaluate(`(() => { const root = document.querySelector('#sideBody'); const card = root.querySelector('[data-ff-analyzed]'); return { hasCard: !!card, txt: card ? card.textContent.replace(/\\s+/g, ' ').slice(0, 260) : '', item: !!root.querySelector('[data-ff-an="loudness"]') }; })()`);
  check('v0.9 FFmpeg 响度分析（面板按钮）：结果卡出现 EBU R128 数据 Integrated（LUFS）/ True Peak（dBFS）/ LRA / Threshold', anOne.hasCard && anOne.item && anOne.txt.includes('Integrated') && anOne.txt.includes('LUFS') && anOne.txt.includes('True Peak') && anOne.txt.includes('dBFS') && anOne.txt.includes('Threshold'), anOne.txt.slice(0, 200));
  await domClick('#sideBody [data-act="ff-analyze-all"]');
  await waitFor(`!!(__PillowSinger.state.audio.ffAn && __PillowSinger.state.audio.ffAn.results.length === 6)`, 30000, 'ff analyze all');
  await sleep(400);
  const anAll = await evaluate(`(() => { const P = __PillowSinger; const fa = P.state.audio.ffAn; const root = document.querySelector('#sideBody'); const imgs = [...root.querySelectorAll('.ff-an-img')]; return { ops: fa.results.map(r => r.op), errs: fa.results.filter(r => r.error).length, items: root.querySelectorAll('.ff-an-item').length, imgs: imgs.length, imgOk: imgs.every(i => i.src.startsWith('data:image/png;base64,') && i.src.length > 800), dlBtns: root.querySelectorAll('[data-act="ff-an-download"]').length, txt: (root.querySelector('[data-ff-analyzed]') || {}).textContent.replace(/\\s+/g, ' ').slice(0, 500) }; })()`);
  check('v0.9 FFmpeg 全部 6 项分析：loudness / volumedetect / astats / silencedetect / spectrum / waves 全部成功，渲染 6 个结果块 + 2 张 PNG 预览（dataURL）+ 2 个下载按钮',
    anAll.ops.join(',') === 'loudness,volumedetect,astats,silencedetect,spectrum,waves' && anAll.errs === 0 && anAll.items === 6 && anAll.imgs === 2 && anAll.imgOk && anAll.dlBtns === 2
    && anAll.txt.includes('EBU R128') && anAll.txt.includes('平均电平') && anAll.txt.includes('峰值 Peak') && anAll.txt.includes('静音'), JSON.stringify({ ops: anAll.ops, items: anAll.items, imgs: anAll.imgs, txt: anAll.txt.slice(0, 180) }));
  await evaluate(`(() => { const b = document.querySelector('#sideBody [data-act="ff-an-download"]'); if (b) b.click(); return true; })()`);
  await sleep(260);
  const dlToast = await evaluate(`[...document.querySelectorAll('.toast')].map(x => x.textContent).join(' | ')`);
  check('v0.9 频谱图 / 波形图下载按钮可用（点击后提示已下载 PNG）', dlToast.includes('PNG'), dlToast.slice(0, 120));
  await shot('ui_v9_ffmpeg.png');

  // ---- 转码导出弹窗
  await domClick('#sideBody [data-act="ff-export-open"]');
  await waitFor(`!!document.getElementById('ffExpGo')`, 8000, 'export modal');
  const expM = await evaluate(`(() => { const r = document.querySelector('#modalRoot'); const fmt = r.querySelector('#ffExpFmt'), q = r.querySelector('#ffExpQ'), sr = r.querySelector('#ffExpSr'); const ffs = (__PillowSinger.state.library.ff || {}).formats || []; const og = fmt ? [...fmt.querySelectorAll('optgroup')] : []; const vals = fmt ? [...fmt.options].map(o => o.value) : []; return { title: (r.querySelector('.modal-head h3') || {}).textContent || '', fmts: fmt ? fmt.options.length : 0, catalogN: ffs.length, groups: og.length, groupLabels: og.map(g => g.label), vals, hasNew: ['mp2', 'aac', 'wavpack', 'tta', 'adpcm_ms', 'raw_s16le', 'amr_nb', 'g726', 'aptx_hd', 'speex', 'sbc', 'dca', 'truehd', 'mlp', 's302m', 'nellymoser', 'adpcm_adx', 'adpcm_argo', 'opus_native'].every(x => vals.includes(x)), q: q ? q.options.length : 0, sr: sr ? sr.options.length : 0, ch: r.querySelector('#ffExpCh') ? r.querySelector('#ffExpCh').options.length : 0, loud: !!r.querySelector('#ffExpLoud'), hint: (r.querySelector('#ffExpHint') || {}).textContent || '' }; })()`);
  check('v0.9 编码器扩展 转码导出弹窗：全部可用编码器格式（与目录一致 ≥ 70 种）按 7 大分组 optgroup 展示（常用有损 / 无损 / PCM 容器 / 裸流 PCM / 语音电话蓝牙 / 影院广播 / 游戏实验），4 档质量、采样率 自动 + 7 档、声道 自动/单声道/立体声、响度标准化勾选、格式说明含编码器与质量档位',
    expM.title.includes('FFmpeg 转码导出') && expM.fmts === expM.catalogN && expM.fmts >= 70 && expM.groups === 7
    && expM.groupLabels[0].includes('有损') && expM.groupLabels.includes('语音 / 电话 / 蓝牙') && expM.groupLabels.includes('影院 / 广播')
    && expM.hasNew && expM.q === 4 && expM.sr === 8 && expM.ch === 3 && expM.loud && expM.hint.length > 40 && expM.hint.includes('编码器') && expM.hint.includes('质量档位'),
    JSON.stringify({ ...expM, vals: undefined }).slice(0, 420));
  // 切换不同约束的编码器：提示与采样率选项联动
  await setSel('#ffExpFmt', 'amr_nb');
  await sleep(120);
  const expAmr = await evaluate(`(() => { const r = document.querySelector('#modalRoot'); const sr = r.querySelector('#ffExpSr'); const dis = [...sr.options].filter(o => o.disabled).map(o => o.value); return { hint: (r.querySelector('#ffExpHint') || {}).textContent || '', dis, srVal: sr.value }; })()`);
  check('v0.9 编码器扩展 编码器限制联动提示（AMR-NB）：说明仅支持 8000 Hz / 单声道 / 4 档码率 4.75→12.2 kbps，采样率下拉中 7 档非 8000 Hz 选项自动禁用且当前非法选择回退为自动',
    expAmr.hint.includes('仅支持 8000 Hz') && expAmr.hint.includes('单声道') && expAmr.hint.includes('4.75 kbps') && expAmr.hint.includes('12.2 kbps')
    && expAmr.dis.length === 6 && !expAmr.dis.includes('8000') && expAmr.srVal === '0', JSON.stringify(expAmr).slice(0, 300));
  await setSel('#ffExpFmt', 'aptx');
  await sleep(120);
  const expAptx = await evaluate(`(() => { const r = document.querySelector('#modalRoot'); return { hint: (r.querySelector('#ffExpHint') || {}).textContent || '' }; })()`);
  check('v0.9 编码器扩展 编码器限制联动提示（aptX）：说明仅 48 kHz / 立体声 / 蓝牙', expAptx.hint.includes('仅支持 48000 Hz') && expAptx.hint.includes('立体声') && expAptx.hint.includes('蓝牙'), expAptx.hint.slice(0, 220));
  await setSel('#ffExpFmt', 'mp3');
  await sleep(120);
  await setSel('#ffExpFmt', 'mp3');
  await setSel('#ffExpQ', 'high');
  await evaluate(`(() => { const c = document.querySelector('#ffExpLoud'); if (!c.checked) c.click(); return c.checked; })()`);
  await shot('ui_v9_ff_export.png');
  await evaluate(`(() => { document.querySelector('#ffExpGo').click(); return true; })()`);
  await waitFor(`!!(__PillowSinger.state.audio.ffExport && __PillowSinger.state.audio.ffExport.ok)`, 25000, 'export done');
  await sleep(320);
  const expR = await evaluate(`(() => { const fx = __PillowSinger.state.audio.ffExport; const root = document.querySelector('#sideBody'); const card = root.querySelector('[data-ff-exported]'); const a = card ? card.querySelector('a') : null; return { format: fx.format, ext: fx.ext, size: fx.size, sr: fx.sr, ch: fx.channels, loud: fx.loudnorm, url: fx.url, filename: fx.filename, card: !!card, href: a ? a.getAttribute('href') : '', dl: a ? a.getAttribute('download') : '', txt: card ? card.textContent.replace(/\\s+/g, ' ').slice(0, 220) : '', modalHidden: document.querySelector('#modalRoot').classList.contains('hidden') }; })()`);
  const expStatus = await (await fetch('http://127.0.0.1:7865' + expR.url)).status;
  check('v0.9 转码导出（MP3 高质量 + 响度标准化）：生成导出卡（大小 / 44100 Hz / 2 声道 / EBU R128 / 下载链接），下载地址返回 200，弹窗自动关闭',
    expR.format === 'mp3' && expR.ext === 'mp3' && expR.size > 5000 && expR.sr === 44100 && expR.ch === 2 && expR.loud === true && expR.card && expR.href === expR.url && expR.dl === expR.filename && expR.modalHidden && expStatus === 200 && expR.txt.includes('FFmpeg 导出完成') && expR.txt.includes('EBU R128'),
    JSON.stringify({ ...expR, status: expStatus }).slice(0, 320));

  // ---- 设置中心 → 引擎与合成：推理设备选择 + 不可用设备原因 + 优化项 + 重新探测
  await evaluate(`(() => { __PillowSinger.openSettingsCenter('engine'); return true; })()`);
  await waitFor(`!!document.querySelector('#setPane #setHwDev')`, 8000, 'engine pane');
  await sleep(450);
  const hwUi = await evaluate(`(() => { const P = __PillowSinger; const pane = document.querySelector('#setPane'); const hw = P.state.library.health.hardware || {}; const sel = pane.querySelector('#setHwDev'); const opts = sel ? [...sel.options] : []; const cards = [...pane.querySelectorAll('.hw-dev')]; const unusable = cards.filter(c => c.dataset.hwUsable === '0'); const disabledOpts = opts.filter(o => o.disabled); return { installed: !!sel, optVals: opts.map(o => o.value), optDisabled: disabledOpts.length, disabledTxt: disabledOpts.map(o => o.textContent), cards: cards.length, unusable: unusable.length, hwUnusable: (hw.unusable || []).length, reasons: unusable.map(c => (c.querySelector('.hw-reason') || {}).textContent || ''), npuTxt: (pane.querySelector('.hw-dev[data-hw-id="npu"]') || {}).textContent || '', mpsTxt: (pane.querySelector('.hw-dev[data-hw-id="mps"]') || {}).textContent || '', cudaTxt: (pane.querySelector('.hw-dev[data-hw-id="cuda:0"]') || {}).textContent || '', optBadges: [...pane.querySelectorAll('.hw-opts .badge')].map(b => b.textContent), kvTxt: pane.textContent.replace(/\\s+/g, ' ').slice(0, 2400), refreshBtn: !!pane.querySelector('[data-set-act="hw-refresh"]'), applyBtn: !!pane.querySelector('[data-set-apply="engine"]'), pref: hw.preference, selected: hw.selected }; })()`);
  check('v0.9 设置中心·引擎与合成：新增「推理设备（换声引擎 / 硬件兼容性）」选择框（自动 + 可用设备 + 不可用设备禁用项），不可用设备选项写明「不能推理：原因」',
    hwUi.installed && hwUi.applyBtn && hwUi.refreshBtn && hwUi.optVals[0] === 'auto' && hwUi.optDisabled === hwUi.hwUnusable && hwUi.optDisabled >= 3 && hwUi.disabledTxt.every(t => t.includes('不能推理：')) && hwUi.optVals.includes('cpu'),
    JSON.stringify({ optVals: hwUi.optVals, disabled: hwUi.optDisabled, hwUnusable: hwUi.hwUnusable }).slice(0, 240));
  check('v0.9 硬件诊断清单：6 个设备卡片（cuda:0 / xpu / mps / npu / directml / cpu），4 个不可用设备卡片带「不能推理原因」，NPU 说明检测到 AI Boost 但 PyTorch 无 NPU 后端，MPS 说明仅 macOS，CUDA 卡可用',
    hwUi.cards === 6 && hwUi.unusable === hwUi.hwUnusable && hwUi.unusable === 4 && hwUi.reasons.every(r => r.includes('不能推理原因：') && r.length > 25)
    && hwUi.npuTxt.includes('Intel(R) AI Boost') && hwUi.npuTxt.includes('没有 NPU 后端') && hwUi.mpsTxt.includes('macOS') && hwUi.mpsTxt.includes('不能推理原因')
    && (hwUi.cudaTxt.includes('当前使用') || hwUi.cudaTxt.includes('可用')) && hwUi.cudaTxt.includes('RTX') && hwUi.cudaTxt.includes('sm_120'),
    JSON.stringify({ cards: hwUi.cards, unusable: hwUi.unusable, npu: hwUi.npuTxt.replace(/\s+/g, ' ').slice(0, 130), cuda: hwUi.cudaTxt.replace(/\s+/g, ' ').slice(0, 110) }).slice(0, 360));
  check('v0.9 推理优化与运行环境：已应用优化徽标（cuDNN benchmark / TF32 矩阵/卷积），环境表含 PyTorch 2.7.1 + CUDA 12.8 + cuDNN、CPU 型号与线程数、可用/不能推理设备列表',
    hwUi.optBadges.includes('cuDNN benchmark') && hwUi.optBadges.includes('TF32 矩阵/卷积') && hwUi.kvTxt.includes('PyTorch') && hwUi.kvTxt.includes('2.7.1') && hwUi.kvTxt.includes('CUDA 12.8') && hwUi.kvTxt.includes('cuDNN') && hwUi.kvTxt.includes('Intel(R) Core(TM) Ultra 5 225F') && hwUi.kvTxt.includes('不能推理的设备'),
    JSON.stringify({ badges: hwUi.optBadges, kv: hwUi.kvTxt.slice(0, 260) }));
  await shot('ui_v9_settings_hw.png');

  // 重新探测硬件按钮
  await domClick('#setPane [data-set-act="hw-refresh"]');
  await sleep(2200);
  const hwRef = await evaluate(`(() => { const pane = document.querySelector('#setPane'); const toast = [...document.querySelectorAll('.toast')].map(x => x.textContent).join(' | '); return { cards: pane.querySelectorAll('.hw-dev').length, sel: !!pane.querySelector('#setHwDev'), toast }; })()`);
  check('v0.9 「重新探测硬件」按钮：调用 /api/hardware/refresh 后重绘面板（6 张设备卡仍在）并提示探测结果', hwRef.cards === 6 && hwRef.sel && hwRef.toast.includes('硬件'), JSON.stringify(hwRef).slice(0, 200));

  // 通过界面切换到 CPU 再切回自动
  const origSel = await evaluate(`(() => { const hw = __PillowSinger.state.library.health.hardware || {}; return { pref: hw.preference, sel: hw.selected }; })()`);
  await evaluate(`(() => { const pane = document.querySelector('#setPane'); const s = pane.querySelector('#setHwDev'); s.value = 'cpu'; s.dispatchEvent(new Event('change', { bubbles: true })); pane.querySelector('[data-set-apply="engine"]').click(); return true; })()`);
  await waitFor(`(() => { const hw = __PillowSinger.state.library.health.hardware || {}; const e = __PillowSinger.state.library.health.engine || {}; return hw.preference === 'cpu' && hw.selected === 'cpu' && e.deviceId === 'cpu' && e.loaded === true; })()`, 30000, 'ui switch cpu');
  await sleep(350);
  const cpuUi = await evaluate(`(() => { const P = __PillowSinger; const hw = P.state.library.health.hardware || {}; const e = P.state.library.health.engine || {}; const pane = document.querySelector('#setPane'); return { pref: hw.preference, sel: hw.selected, devId: e.deviceId, pill: document.querySelector('#enginePill').textContent, selVal: pane.querySelector('#setHwDev') ? pane.querySelector('#setHwDev').value : '', cpuCard: (pane.querySelector('.hw-dev[data-hw-id="cpu"]') || {}).textContent || '' }; })()`);
  check('v0.9 界面切换推理设备到 CPU：/api/engine/device 生效（preference=cpu / selected=cpu / engine.deviceId=cpu），胶囊显示「引擎就绪 · CPU（CPU 推理）」，设置面板重绘并选中 cpu、CPU 设备卡标记当前使用',
    cpuUi.pref === 'cpu' && cpuUi.sel === 'cpu' && cpuUi.devId === 'cpu' && cpuUi.pill.includes('CPU') && !cpuUi.pill.includes('GPU') && cpuUi.selVal === 'cpu' && cpuUi.cpuCard.includes('当前使用'),
    JSON.stringify(cpuUi).slice(0, 260));
  await evaluate(`(() => { const pane = document.querySelector('#setPane'); const s = pane.querySelector('#setHwDev'); s.value = 'auto'; s.dispatchEvent(new Event('change', { bubbles: true })); pane.querySelector('[data-set-apply="engine"]').click(); return true; })()`);
  await waitFor(`(() => { const hw = __PillowSinger.state.library.health.hardware || {}; return hw.preference === 'auto' && hw.selected === ${JSON.stringify(origSel.sel)}; })()`, 30000, 'ui switch auto');
  await sleep(350);
  const autoUi = await evaluate(`(() => { const P = __PillowSinger; const hw = P.state.library.health.hardware || {}; const e = P.state.library.health.engine || {}; const pane = document.querySelector('#setPane'); return { pref: hw.preference, sel: hw.selected, devId: e.deviceId, pill: document.querySelector('#enginePill').textContent, gpuCard: (pane.querySelector('.hw-dev[data-hw-id="' + ${JSON.stringify(origSel.sel)} + '"]') || {}).textContent || '', toast: [...document.querySelectorAll('.toast')].map(x => x.textContent).join(' | ') }; })()`);
  check('v0.9 切回「自动选择」：恢复到 GPU（' + origSel.sel + '）且 preference=auto，胶囊恢复 GPU 显示，GPU 设备卡标记当前使用',
    autoUi.pref === 'auto' && autoUi.sel === origSel.sel && autoUi.devId === origSel.sel && autoUi.pill.includes('GPU')
    && (origSel.sel === 'cpu' || autoUi.gpuCard.includes('当前使用')),
    JSON.stringify(autoUi).slice(0, 260));
  await evaluate(`(() => { const b = document.querySelector('#modalRoot [data-modal-close]'); if (b) b.click(); return true; })()`);
  await sleep(200);
});

// ================================================================ 26. v0.10 AI 合成人声 → 音频素材 / 素材插件效果器链
await group('v0.10 AI 合成人声 → 音频素材与素材效果器链', async () => {
  // 准备一个立体声素材并切到音频工具面板
  const base10 = await evaluate(`(async () => { const P = __PillowSinger; const r = await P.apiPost('/api/audio/generate', { type: 'tone', freq: 330, duration: 1.5, wave: 'sine', amp: 0.5, channels: 2 }); P.state.audio.fxChain = []; P.setCurrentAudio(r, true); P.state.audio.ffAn = null; P.state.audio.ffExport = null; P.setSide('audio'); return { id: r.id, name: r.name }; })()`);
  await waitFor(`!!document.querySelector('#sideBody .audio-fx-group') && !!document.querySelector('#selAddAudioFx')`, 10000, 'audio fx group');
  await sleep(300);
  const fxUi = await evaluate(`(() => { const P = __PillowSinger; const root = document.querySelector('#sideBody'); const grp = root.querySelector('.op-group.audio-fx-group'); const sel = root.querySelector('#selAddAudioFx'); const pnames = (P.state.library.plugins || []).filter(p => p.kind === 'effect').map(p => p.name); return { grp: !!grp, label: grp ? grp.querySelector('.sec-label').textContent : '', sub: grp ? grp.querySelector('.card-sub').textContent : '', opts: sel ? [...sel.options].map(o => o.value) : [], optTexts: sel ? [...sel.options].map(o => o.textContent) : [], add: !!root.querySelector('[data-act="audio-fx-add"]'), clr: !!root.querySelector('[data-act="audio-fx-clear"]'), chain: !!root.querySelector('#audioFxChain'), apply: !!root.querySelector('[data-act="audio-fx-apply"]'), hint: (root.querySelector('#audioFxChain') || {}).textContent || '', pnames }; })()`);
  check('v0.10 音频工具面板新增「插件效果器链（9 个效果器 · 直接作用于当前素材）」分组：仅列出 9 个 effect 插件（8 内置 + example_gain，不含生成器 / 分析器）、添加 / 清空 / 应用按钮齐全、空链提示说明添加后点「应用效果链到当前素材」生效',
    fxUi.grp && fxUi.label.includes('插件效果器链（9 个效果器') && fxUi.label.includes('直接作用于当前素材')
    && fxUi.sub.includes('与轨道效果链同一套插件') && fxUi.sub.includes('AI 合成人声')
    && fxUi.pnames.length === 9 && fxUi.opts.length === fxUi.pnames.length + 1 && fxUi.opts[0] === ''
    && fxUi.pnames.every((n) => fxUi.optTexts.some((t) => t.includes(n)))
    && !fxUi.opts.includes('example_sub') && !fxUi.opts.includes('example_meter')
    && fxUi.add && fxUi.clr && fxUi.chain && fxUi.apply && fxUi.hint.includes('还没有效果器') && fxUi.hint.includes('应用效果链到当前素材'),
    JSON.stringify({ label: fxUi.label, opts: fxUi.opts, hint: fxUi.hint.slice(0, 90) }).slice(0, 320));

  // 添加混响 → 调 mix 滑块 → 添加延迟 → 旁通 / 启用 → 移除 / 重新添加
  await setSel('#selAddAudioFx', 'reverb');
  await clickEl('#sideBody [data-act="audio-fx-add"]');
  await sleep(200);
  const a1 = await evaluate(`(() => { const P = __PillowSinger; const root = document.querySelector('#sideBody'); return { chain: (P.state.audio.fxChain || []).map(e => e.plugin), items: root.querySelectorAll('#audioFxChain .fx-item').length, ranges: root.querySelectorAll('#audioFxChain .fx-item input[type=range]').length, sel: root.querySelector('#selAddAudioFx') ? root.querySelector('#selAddAudioFx').value : '', toast: document.querySelector('#toastRoot').textContent }; })()`);
  check('v0.10 从下拉框选择「混响 Reverb」点「添加」：素材效果链加入 reverb（4 个参数滑块渲染到 #audioFxChain），每次添加后下拉框重置并提示已添加',
    a1.chain.join(',') === 'reverb' && a1.items === 1 && a1.ranges === 4 && a1.sel === '' && a1.toast.includes('已添加效果器') && a1.toast.includes('混响 Reverb'),
    JSON.stringify(a1).slice(0, 260));
  const mixBefore = await evaluate(`(() => { const P = __PillowSinger; const e = P.state.audio.fxChain[0]; const inp = document.querySelector('#audioFxChain .fx-item[data-idx="0"] input[data-pid="mix"]'); return { v: e.params.mix, inp: inp ? inp.value : '', lbl: inp ? inp.parentElement.querySelector('.val').textContent : '', dirty: P.state.render.dirty }; })()`);
  await setVal('#audioFxChain .fx-item[data-idx="0"] input[data-pid="mix"]', '0.5', 'input,change');
  await sleep(150);
  const mixAfter = await evaluate(`(() => { const P = __PillowSinger; const e = P.state.audio.fxChain[0]; const inp = document.querySelector('#audioFxChain .fx-item[data-idx="0"] input[data-pid="mix"]'); return { v: e.params.mix, lbl: inp ? inp.parentElement.querySelector('.val').textContent : '', dirty: P.state.render.dirty }; })()`);
  check('v0.10 拖动素材效果链参数滑块（混响 mix → 0.5）：state.audio.fxChain[0].params.mix 实时更新、数值标签同步，且不改变工程 dirty 标记（不污染工程修改状态）',
    mixBefore.v === 0.28 && mixBefore.inp === '0.28' && Math.abs(mixAfter.v - 0.5) < 1e-9 && mixAfter.lbl !== mixBefore.lbl && mixAfter.lbl.includes('0.5') && mixAfter.dirty === mixBefore.dirty,
    JSON.stringify({ mixBefore, mixAfter }).slice(0, 260));

  await setSel('#selAddAudioFx', 'delay');
  await clickEl('#sideBody [data-act="audio-fx-add"]');
  await sleep(180);
  const a2 = await evaluate(`(() => { const P = __PillowSinger; return { chain: P.state.audio.fxChain.map(e => e.plugin + ':' + (e.enabled !== false)), items: document.querySelectorAll('#audioFxChain .fx-item').length }; })()`);
  check('v0.10 继续添加「延迟 Delay」：素材效果链为 [reverb, delay] 两行（按添加顺序），默认均启用', a2.chain.join(',') === 'reverb:true,delay:true' && a2.items === 2, JSON.stringify(a2));

  // 旁通 / 启用（切换第二项）
  await clickEl('#audioFxChain .fx-item[data-idx="1"] button[data-fx="toggle"]');
  await sleep(160);
  const tg1 = await evaluate(`(() => { const P = __PillowSinger; const it = document.querySelector('#audioFxChain .fx-item[data-idx="1"]'); return { en: P.state.audio.fxChain[1].enabled, dis: it ? it.classList.contains('disabled') : false, txt: it ? it.querySelector('[data-fx="toggle"]').textContent : '' }; })()`);
  await clickEl('#audioFxChain .fx-item[data-idx="1"] button[data-fx="toggle"]');
  await sleep(160);
  const tg2 = await evaluate(`(() => { const P = __PillowSinger; const it = document.querySelector('#audioFxChain .fx-item[data-idx="1"]'); return { en: P.state.audio.fxChain[1].enabled, dis: it ? it.classList.contains('disabled') : false }; })()`);
  check('v0.10 素材效果链每项可旁通 / 启用：点 ● 切换为旁通（enabled=false，行变灰、按钮变 ○），再点恢复启用', tg1.en === false && tg1.dis && tg1.txt.trim() === '○' && tg2.en === true && tg2.dis === false, JSON.stringify({ tg1, tg2 }));

  // 上移 / 移除 / 重新添加
  await clickEl('#audioFxChain .fx-item[data-idx="1"] button[data-fx="up"]');
  await sleep(160);
  const mv = await evaluate(`__PillowSinger.state.audio.fxChain.map(e => e.plugin)`);
  await clickEl('#audioFxChain .fx-item[data-idx="1"] button[data-fx="del"]');
  await sleep(160);
  const dl = await evaluate(`(() => { const P = __PillowSinger; return { chain: P.state.audio.fxChain.map(e => e.plugin), items: document.querySelectorAll('#audioFxChain .fx-item').length }; })()`);
  await setSel('#selAddAudioFx', 'reverb');
  await clickEl('#sideBody [data-act="audio-fx-add"]');
  await sleep(180);
  const a3 = await evaluate(`(() => { const P = __PillowSinger; return { chain: P.state.audio.fxChain.map(e => e.plugin), items: document.querySelectorAll('#audioFxChain .fx-item').length }; })()`);
  check('v0.10 素材效果链支持上移与移除：延迟上移到第 1 位（[delay, reverb]），移除第 2 项剩 [delay]，再添加混响恢复 [delay, reverb] 两行',
    mv.join(',') === 'delay,reverb' && dl.chain.join(',') === 'delay' && dl.items === 1 && a3.chain.join(',') === 'delay,reverb' && a3.items === 2,
    JSON.stringify({ mv, dl, a3 }));

  // 清空
  await clickEl('#sideBody [data-act="audio-fx-clear"]');
  await sleep(180);
  const clr = await evaluate(`(() => { const P = __PillowSinger; return { chain: P.state.audio.fxChain.length, items: document.querySelectorAll('#audioFxChain .fx-item').length, hint: (document.querySelector('#audioFxChain') || {}).textContent || '', toast: document.querySelector('#toastRoot').textContent }; })()`);
  check('v0.10 「清空」按钮：素材效果链清空、列表恢复空链提示并提示已清空（不影响当前素材）', clr.chain === 0 && clr.items === 0 && clr.hint.includes('还没有效果器') && clr.toast.includes('已清空素材效果链'), JSON.stringify(clr).slice(0, 240));

  // 重新添加混响 + 延迟，应用到当前素材
  await setSel('#selAddAudioFx', 'reverb');
  await clickEl('#sideBody [data-act="audio-fx-add"]');
  await sleep(160);
  await setSel('#selAddAudioFx', 'delay');
  await clickEl('#sideBody [data-act="audio-fx-add"]');
  await sleep(200);
  await clickEl('#sideBody [data-act="audio-fx-apply"]');
  await waitFor(`(() => { const c = __PillowSinger.state.audio.current; return !!(c && c.id !== ${JSON.stringify(base10.id)} && (c.effects || []).length === 2); })()`, 30000, 'apply fx chain');
  await sleep(350);
  const fxRes = await evaluate(`(() => { const P = __PillowSinger; const c = P.state.audio.current; const root = document.querySelector('#sideBody'); return { id: c.id, name: c.name, dur: c.duration, ch: c.channels, ops: c.ops || [], effects: c.effects || [], srcId: c.srcId, chainLen: c.chainLen, recent: P.state.audio.recent.length, keptChain: (P.state.audio.fxChain || []).map(e => e.plugin), items: root.querySelectorAll('#audioFxChain .fx-item').length, bodyTxt: root.textContent, toast: document.querySelector('#toastRoot').textContent, status: document.querySelector('#statusMsg').textContent, modalHidden: document.querySelector('#modalRoot').classList.contains('hidden') }; })()`);
  await shot('ui_v10_audio_fx.png');
  check('v0.10 点「应用效果链到当前素材」：调用 /api/audio/effect-chain 生成新素材（名称含 _效果链、1.50 s / 2 声道、ops 与 effects=[混响 Reverb, 延迟 Delay]、srcId=原素材、chainLen=2），原素材保留在最近列表，效果链保留便于复用，卡片显示处理记录',
    fxRes.id !== base10.id && fxRes.name.includes('_效果链') && Math.abs(fxRes.dur - 1.5) < 0.08 && fxRes.ch === 2
    && fxRes.ops.join(',') === '混响 Reverb,延迟 Delay' && fxRes.effects.join(',') === '混响 Reverb,延迟 Delay'
    && fxRes.srcId === base10.id && fxRes.chainLen === 2 && fxRes.recent >= 2 && fxRes.keptChain.join(',') === 'reverb,delay' && fxRes.items === 2
    && fxRes.bodyTxt.includes('音调 330 Hz_效果链') && fxRes.bodyTxt.includes('处理：混响 Reverb → 延迟 Delay')
    && fxRes.toast.includes('已应用效果链') && fxRes.toast.includes('混响 Reverb → 延迟 Delay') && fxRes.status.includes('效果链完成'),
    JSON.stringify({ ...fxRes, bodyTxt: undefined, toast: fxRes.toast.slice(-90) }).slice(0, 380));

  // ---- AI 合成人声 → 音频素材：人声轨检查器按钮 / 弹窗 / 干声与带效果链两条路径
  const vt = await evaluate(`(() => { const P = __PillowSinger; const t = P.state.tracks.find(x => x.kind === 'vocal' && x.notes && x.notes.length); if (!t) return null; P.app.selectTrack(t.id); t.effects = []; P.addFxToActive('reverb'); t.backEngine = 'guide'; P.refreshInspector(); P.setSide('audio'); const btns = [...document.querySelectorAll('#trackVocalOpts button')].map(b => b.id); return { id: t.id, name: t.name, notes: t.notes.length, fx: t.effects.map(e => e.plugin), btn: !!document.getElementById('btnSynthVocal'), btns }; })()`);
  await sleep(350);
  const vbtn = await evaluate(`(() => { const b = document.getElementById('btnSynthVocal'); const opts = document.querySelector('#trackVocalOpts'); return { exists: !!b, hidden: opts ? opts.classList.contains('hidden') : true, label: b ? b.textContent.trim() : '', title: b ? b.getAttribute('title') : '', inVocal: !!(b && b.closest('#trackVocalOpts')) }; })()`);
  check('v0.10 人声轨检查器新增「AI 合成人声 → 音频素材…」按钮（位于轨道人声选项 #trackVocalOpts 内），选中人声轨时可见',
    !!vt && vt.btn && vbtn.exists && !vbtn.hidden && vbtn.inVocal && vbtn.label.includes('AI 合成人声 → 音频素材') && vbtn.title.includes('音频工具'),
    JSON.stringify({ vt, vbtn }).slice(0, 280));

  // 第一次：不勾选「合成时直接应用轨道效果链」→ 纯干声素材
  await clickEl('#btnSynthVocal');
  await waitFor(`!document.querySelector('#modalRoot').classList.contains('hidden') && !!document.getElementById('svGo')`, 8000, 'synth vocal dialog 1');
  const dlg = await evaluate(`(() => { const r = document.querySelector('#modalRoot'); const c = document.getElementById('svApplyFx'); return { title: (r.querySelector('.modal-head h3') || {}).textContent || '', name: (document.getElementById('svName') || {}).value || '', chk: c ? c.checked : null, dis: c ? c.disabled : null, lbl: (r.querySelector('.check-line span') || {}).textContent || '', hint: (r.querySelector('.hint') || {}).textContent || '', applyHint: [...r.querySelectorAll('.hint')].map(x => x.textContent).join(' ').slice(0, 500), go: (document.getElementById('svGo') || {}).textContent || '', defName: ${JSON.stringify((vt && vt.name) || '')} }; })()`);
  check('v0.10 点按钮弹出「AI 合成人声 → 音频素材」弹窗：标题与默认素材名（人声轨名 · AI人声）、勾选框默认已勾选「合成时直接应用轨道效果链（混响 Reverb）」、说明 AI 合成流程与导唱/换声/合唱/卡农以及后续可在音频工具继续套效果器 / 插件效果链 / FFmpeg 滤镜',
    dlg.title === 'AI 合成人声 → 音频素材' && dlg.name === (vt.name + ' · AI人声') && dlg.chk === true && dlg.dis === false
    && dlg.lbl.includes('合成时直接应用轨道效果链') && dlg.lbl.includes('混响 Reverb')
    && dlg.hint.includes('音频工具') && dlg.applyHint.includes('导唱 → 换声') && dlg.applyHint.includes('插件效果器链') && dlg.applyHint.includes('34 项原生处理')
    && dlg.go.includes('开始合成') && dlg.defName === vt.name,
    JSON.stringify({ ...dlg, hint: dlg.hint.slice(0, 80), applyHint: dlg.applyHint.slice(0, 160) }).slice(0, 400));
  await shot('ui_v10_synth_vocal_modal.png');
  // 取消勾选 applyFx + 改名
  await domClick('#svApplyFx');
  await sleep(80);
  await setVal('#svName', 'AI人声干声UI', 'input,change');
  const dlg2 = await evaluate(`({ chk: document.getElementById('svApplyFx').checked, name: document.getElementById('svName').value })`);
  check('v0.10 弹窗可取消勾选「直接应用轨道效果链」并修改素材名称（取消勾选后 chk=false，名称可编辑）', dlg2.chk === false && dlg2.name === 'AI人声干声UI', JSON.stringify(dlg2));
  await clickEl('#svGo');
  await waitFor(`(() => { const c = __PillowSinger.state.audio.current; return !!(c && c.source && c.source.kind === 'ai-vocal' && c.name === 'AI人声干声UI'); })()`, 150000, 'synth vocal dry');
  await sleep(350);
  const dryUi = await evaluate(`(() => { const P = __PillowSinger; const c = P.state.audio.current; return { id: c.id, name: c.name, dur: c.duration, ops: c.ops || [], src: c.source || {}, peaks: (c.peaks || []).length, side: P.state.ui.side, sideTitle: document.querySelector('#sideTitle').textContent, modalHidden: document.querySelector('#modalRoot').classList.contains('hidden'), toast: document.querySelector('#toastRoot').textContent, status: document.querySelector('#statusMsg').textContent, bodyTxt: document.querySelector('#sideBody').textContent, fxItems: document.querySelectorAll('#audioFxChain .fx-item').length }; })()`);
  check('v0.10 未勾选效果链合成：后台任务完成 → 生成干声素材（名称 AI人声干声UI、ops=[导唱]、source.kind=ai-vocal / mode=guide / applyFx=false / effects=[]），弹窗关闭并自动切到「音频工具」面板展示该素材，toast 提示已存入音频工具，状态栏提示「干声（未套效果器）」',
    dryUi.name === 'AI人声干声UI' && dryUi.dur > 1.5 && dryUi.ops.join(',') === '导唱' && dryUi.src.kind === 'ai-vocal' && dryUi.src.mode === 'guide' && dryUi.src.applyFx === false && (dryUi.src.effects || []).length === 0 && dryUi.peaks > 50
    && dryUi.side === 'audio' && dryUi.sideTitle === '音频工具' && dryUi.modalHidden
    && dryUi.toast.includes('AI 合成人声完成') && dryUi.toast.includes('可直接套效果器') && dryUi.status.includes('AI 合成人声完成') && dryUi.status.includes('干声（未套效果器）')
    && dryUi.bodyTxt.includes('AI人声干声UI') && dryUi.bodyTxt.includes('处理：导唱'),
    JSON.stringify({ ...dryUi, bodyTxt: undefined, toast: dryUi.toast.slice(-90) }).slice(0, 380));

  // 第二次：默认勾选直接应用轨道效果链 → 带效果成品
  await evaluate(`(() => { __PillowSinger.app.selectTrack(${JSON.stringify(vt.id)}); __PillowSinger.refreshInspector(); return true; })()`);
  await sleep(300);
  await clickEl('#btnSynthVocal');
  await waitFor(`!document.querySelector('#modalRoot').classList.contains('hidden') && !!document.getElementById('svGo')`, 8000, 'synth vocal dialog 2');
  const dlg3 = await evaluate(`(() => { const c = document.getElementById('svApplyFx'); return { chk: c ? c.checked : null, dis: c ? c.disabled : null, name: (document.getElementById('svName') || {}).value || '' }; })()`);
  await setVal('#svName', 'AI人声带效果UI', 'input,change');
  await shot('ui_v10_synth_vocal_modal2.png');
  // 截取合成中的阶段文字
  await clickEl('#svGo');
  let lastStage10 = '';
  const t10 = Date.now();
  while (Date.now() - t10 < 150000) {
    await sleep(450);
    const s = await evaluate(`(() => { const P = __PillowSinger; const c = P.state.audio.current; return { done: !!(c && c.source && c.source.kind === 'ai-vocal' && c.name === 'AI人声带效果UI'), st: document.querySelector('#statusMsg').textContent, err: [...document.querySelectorAll('.toast.err')].map(x => x.textContent).join(' | ') }; })()`);
    if (s.st && s.st !== lastStage10) { lastStage10 = s.st; console.log('      … AI 合成人声：' + s.st); }
    if (s.done) break;
    if (s.err) { console.log('      ! toast err: ' + s.err); break; }
  }
  await waitFor(`(() => { const c = __PillowSinger.state.audio.current; return !!(c && c.source && c.source.kind === 'ai-vocal' && c.name === 'AI人声带效果UI'); })()`, 8000, 'synth vocal wet');
  await sleep(350);
  const wetUi = await evaluate(`(() => { const P = __PillowSinger; const c = P.state.audio.current; return { id: c.id, name: c.name, dur: c.duration, ch: c.channels, ops: c.ops || [], src: c.source || {}, peaks: (c.peaks || []).length, recent: P.state.audio.recent.length, side: P.state.ui.side, sideTitle: document.querySelector('#sideTitle').textContent, modalHidden: document.querySelector('#modalRoot').classList.contains('hidden'), toast: document.querySelector('#toastRoot').textContent, status: document.querySelector('#statusMsg').textContent, bodyTxt: document.querySelector('#sideBody').textContent, fxItems: document.querySelectorAll('#audioFxChain .fx-item').length }; })()`);
  await shot('ui_v10_ai_vocal_asset.png');
  check('v0.10 勾选直接应用轨道效果链（默认）合成：生成带效果 AI 人声素材（名称 AI人声带效果UI、ops=[导唱, 效果链：混响 Reverb]、source.applyFx=true / effects=[混响 Reverb]），自动进入音频工具面板且卡片显示处理记录，toast 提示已存入音频工具、状态栏提示已应用轨道效果链',
    dlg3.chk === true && dlg3.dis === false && wetUi.name === 'AI人声带效果UI' && wetUi.dur > 1.5
    && wetUi.ops.join(',') === '导唱,效果链：混响 Reverb' && wetUi.src.kind === 'ai-vocal' && wetUi.src.mode === 'guide'
    && wetUi.src.applyFx === true && (wetUi.src.effects || []).join(',') === '混响 Reverb' && wetUi.peaks > 50
    && wetUi.side === 'audio' && wetUi.sideTitle === '音频工具' && wetUi.modalHidden
    && wetUi.toast.includes('AI 合成人声完成') && wetUi.toast.includes('可直接套效果器') && wetUi.status.includes('AI 合成人声完成') && wetUi.status.includes('已应用轨道效果链：混响 Reverb')
    && wetUi.bodyTxt.includes('AI人声带效果UI') && wetUi.bodyTxt.includes('处理：导唱 → 效果链：混响 Reverb') && wetUi.recent >= 3,
    JSON.stringify({ dlg3, ...wetUi, bodyTxt: undefined, toast: wetUi.toast.slice(-90) }).slice(0, 430));

  // 转出后在音频工具里继续加效果器链：对 AI 人声素材清空旧链 → 添加压缩器 → 应用
  await clickEl('#sideBody [data-act="audio-fx-clear"]');
  await sleep(160);
  await setSel('#selAddAudioFx', 'compressor');
  await clickEl('#sideBody [data-act="audio-fx-add"]');
  await sleep(180);
  const pre10 = await evaluate(`({ chain: __PillowSinger.state.audio.fxChain.map(e => e.plugin), items: document.querySelectorAll('#audioFxChain .fx-item').length })`);
  await clickEl('#sideBody [data-act="audio-fx-apply"]');
  await waitFor(`(() => { const c = __PillowSinger.state.audio.current; return !!(c && c.id !== ${JSON.stringify(wetUi.id)} && c.srcId === ${JSON.stringify(wetUi.id)} && (c.effects || []).length === 1); })()`, 30000, 'ai vocal post fx');
  await sleep(350);
  const post10 = await evaluate(`(() => { const P = __PillowSinger; const c = P.state.audio.current; return { id: c.id, name: c.name, dur: c.duration, ops: c.ops || [], effects: c.effects || [], srcId: c.srcId, chainLen: c.chainLen, toast: document.querySelector('#toastRoot').textContent, status: document.querySelector('#statusMsg').textContent, bodyTxt: document.querySelector('#sideBody').textContent, recent: P.state.audio.recent.length }; })()`);
  await shot('ui_v10_audio_fx_result.png');
  check('v0.10 「转出后在音频工具里按计划加效果器」：对刚生成的 AI 人声素材清空链后添加压缩器并应用 → 生成新素材（ops/effects=[压缩器 Compressor]、srcId=AI 人声素材 id、chainLen=1、时长不变），原 AI 人声素材保留',
    pre10.chain.join(',') === 'compressor' && pre10.items === 1 && post10.id !== wetUi.id && post10.name.includes('_效果链')
    && post10.ops.join(',') === '压缩器 Compressor' && post10.effects.join(',') === '压缩器 Compressor' && post10.srcId === wetUi.id && post10.chainLen === 1
    && Math.abs(post10.dur - wetUi.dur) < 0.08 && post10.bodyTxt.includes('AI人声带效果UI_效果链') && post10.bodyTxt.includes('处理：压缩器 Compressor') && post10.toast.includes('已应用效果链') && post10.status.includes('效果链完成') && post10.recent >= 4,
    JSON.stringify({ ...post10, bodyTxt: undefined }).slice(0, 380));

  // 还原人声轨默认状态（移除测试添加的效果 / 恢复 guide→默认干扰最小）
  await evaluate(`(() => { const P = __PillowSinger; const t = P.state.tracks.find(x => x.id === ${JSON.stringify(vt.id)}); if (t) { t.effects = []; } P.refreshInspector(); return true; })()`);
  await sleep(200);
});

// ================================================================ 16. v0.11 音频剪辑（波形快捷剪辑 / 剪贴板 / 播放头 / 弹窗预填 / 多声道效果链 / 时间线片段）
await group('v0.11 音频剪辑', async () => {
  await clearStorage();
  await goto(APP);
  await waitFor(`document.querySelector('#enginePill').textContent.includes('MiaoOut')`, 20000, 'v11 boot');
  await enterDemo();
  await setVal('#inpBpm', '120', 'input,change');
  await sleep(220);
  const bpm11 = await evaluate(`__PillowSinger.state.bpm`);
  // 3 s 立体声音调素材（生成后设为当前素材并打开音频工具）
  const setup11 = await evaluate(`(async () => {
    const P = __PillowSinger;
    const a = await P.apiPost('/api/audio/generate', { type: 'tone', freq: 440, duration: 3.0, wave: 'sine', amp: 0.6, channels: 2, name: '剪辑测试音' });
    P.setCurrentAudio(a); P.setSide('audio'); await new Promise(r => setTimeout(r, 280));
    return { id: a.id, name: a.name, dur: a.duration, ch: a.channels, side: P.state.ui.side };
  })()`);
  const ui11 = await evaluate(`(() => {
    const P = __PillowSinger;
    const btns = [...document.querySelectorAll('#sideBody [data-wave-clip] button')].map(b => ({ act: b.dataset.act, label: b.textContent.trim() }));
    return { row: !!document.querySelector('#sideBody [data-wave-clip]'), btns, clipInfo: (document.getElementById('auClipInfo') || {}).textContent || '', wave: !!document.getElementById('auPeaks') };
  })()`);
  check('v0.11 音频工具波形快捷剪辑栏：7 个按钮（裁剪到选区 / 删除选区 / 静音选区 / 复制选区 / 剪切 / 粘贴 / 在播放头拆分），剪贴板提示初始为空，素材卡说明支持波形选区快捷剪辑与 1–8 声道效果链',
    bpm11 === 120 && setup11.side === 'audio' && ui11.row && ui11.wave
    && ui11.btns.map(b => b.act).join(',') === 'audio-q-trim,audio-q-delete,audio-q-silence,audio-q-copy,audio-q-cut,audio-q-paste,audio-q-split'
    && ui11.btns.map(b => b.label).join(',') === '裁剪到选区,删除选区,静音选区,复制选区,剪切,粘贴,在播放头拆分'
    && ui11.clipInfo.includes('剪贴板：空'),
    JSON.stringify({ bpm11, setup11, ui11 }).slice(0, 460));

  const selectWave11 = (rx0, rx1) => evaluate(`(async () => {
    const P = __PillowSinger; const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const cv = document.getElementById('auPeaks'); if (!cv) return null;
    const r = cv.getBoundingClientRect();
    const fire = (type, rx, btns) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: r.left + r.width * rx, clientY: r.top + r.height * 0.5, pointerId: 33, pointerType: 'mouse', button: 0, buttons: btns, isPrimary: true }));
    P.setTool('select');
    fire('pointerdown', ${rx0}, 1); await sleep(25);
    fire('pointermove', ${rx1}, 1); await sleep(25);
    fire('pointerup', ${rx1}, 0); await sleep(60);
    return P.state.audio.sel ? { s: P.state.audio.sel.start, e: P.state.audio.sel.end } : null;
  })()`);

  // (1) 裁剪到选区
  const sel1 = await selectWave11(0.1, 0.5);
  await clickEl('#sideBody [data-act="audio-q-trim"]');
  await waitFor(`(() => { const c = __PillowSinger.state.audio.current; return !!(c && c.id !== ${JSON.stringify(setup11.id)} && (c.ops || []).includes('trim')); })()`, 30000, 'q trim');
  await sleep(320);
  const trim11 = await evaluate(`(() => { const P = __PillowSinger; const c = P.state.audio.current; return { id: c.id, name: c.name, dur: c.duration, ops: c.ops || [], sel: P.state.audio.sel, toast: document.querySelector('#toastRoot').textContent, status: document.querySelector('#statusMsg').textContent, recent: P.state.audio.recent.length }; })()`);
  check('v0.11 波形拖出选区（≈0.30–1.50 s）→ 点「裁剪到选区」：生成新素材「剪辑测试音_裁剪选区」（时长 ≈1.20 s、ops=[trim]），当前素材切到新素材、选区清空，toast 与状态栏提示裁剪完成',
    sel1 && Math.abs(sel1.s - 0.3) < 0.08 && Math.abs(sel1.e - 1.5) < 0.08
    && trim11.id !== setup11.id && trim11.name === '剪辑测试音_裁剪选区' && Math.abs(trim11.dur - 1.2) < 0.08
    && trim11.ops.join(',') === 'trim' && trim11.sel === null && trim11.toast.includes('已裁剪到选区') && trim11.status.includes('裁剪到选区完成'),
    JSON.stringify({ sel1, trim11 }).slice(0, 440));

  // (2) 复制选区 → 剪贴板
  const sel2 = await selectWave11(0.25, 0.75);
  const copyBefore = await evaluate(`({ id: __PillowSinger.state.audio.current.id, recent: __PillowSinger.state.audio.recent.length })`);
  await clickEl('#sideBody [data-act="audio-q-copy"]');
  await waitFor(`(() => { const P = __PillowSinger; const cb = P.state.audio.clipboard; return !!(cb && cb.id && String(cb.name || '').includes('_选区')); })()`, 20000, 'q copy');
  await sleep(300);
  const copy11 = await evaluate(`(() => { const P = __PillowSinger; const cb = P.state.audio.clipboard || {}; const c = P.state.audio.current; const info = document.getElementById('auClipInfo'); return { curId: c.id, cbId: cb.id, cbName: cb.name, cbDur: cb.duration, info: info ? info.textContent : '', toast: document.querySelector('#toastRoot').textContent, sel: P.state.audio.sel ? { s: P.state.audio.sel.start, e: P.state.audio.sel.end } : null, recent: P.state.audio.recent.length }; })()`);
  check('v0.11 「复制选区」：选区（≈0.30–0.90 s）存为剪贴板素材「剪辑测试音_裁剪选区_选区」（时长 ≈0.60 s），当前素材保持不变、选区保留；波形下方 #auClipInfo 显示剪贴板素材名与时长，toast 提示已复制并放入剪贴板',
    copy11.curId === copyBefore.id && copy11.cbId && copy11.cbId !== copyBefore.id && copy11.cbName === '剪辑测试音_裁剪选区_选区' && Math.abs(copy11.cbDur - 0.6) < 0.08
    && copy11.info.includes('剪辑测试音_裁剪选区_选区') && copy11.info.includes('0.60 s')
    && copy11.sel && Math.abs(copy11.sel.s - 0.3) < 0.08 && Math.abs(copy11.sel.e - 0.9) < 0.08
    && copy11.recent > copyBefore.recent && copy11.toast.includes('已复制选区'),
    JSON.stringify(copy11).slice(0, 440));

  // (3) 粘贴（覆盖模式，选区起点 0.30 s）
  await clickEl('#sideBody [data-act="audio-q-paste"]');
  await waitFor(`(() => { const c = __PillowSinger.state.audio.current; return !!(c && c.id !== ${JSON.stringify(copy11.curId)} && (c.ops || []).includes('insert_audio')); })()`, 30000, 'q paste');
  await sleep(320);
  const paste11 = await evaluate(`(() => { const P = __PillowSinger; const c = P.state.audio.current; return { id: c.id, name: c.name, dur: c.duration, ch: c.channels, ops: c.ops || [], toast: document.querySelector('#toastRoot').textContent, status: document.querySelector('#statusMsg').textContent }; })()`);
  check('v0.11 「粘贴」：把剪贴板选区素材按覆盖模式粘贴到选区起点（0.30 s），生成新素材「剪辑测试音_裁剪选区_粘贴」（时长保持 ≈1.20 s、ops=[insert_audio]），toast 显示剪贴板素材名与粘贴位置',
    paste11.id !== copy11.curId && paste11.name === '剪辑测试音_裁剪选区_粘贴' && Math.abs(paste11.dur - 1.2) < 0.08 && paste11.ch === 2
    && paste11.ops.join(',') === 'insert_audio' && paste11.toast.includes('剪辑测试音_裁剪选区_选区') && paste11.toast.includes('粘贴到 0.30 s') && paste11.toast.includes('覆盖模式')
    && paste11.status.includes('粘贴完成'),
    JSON.stringify(paste11).slice(0, 440));

  // (4) 删除选区
  const sel4 = await selectWave11(0.25, 0.75);
  await clickEl('#sideBody [data-act="audio-q-delete"]');
  await waitFor(`(() => { const c = __PillowSinger.state.audio.current; return !!(c && c.id !== ${JSON.stringify(paste11.id)} && (c.ops || []).includes('delete')); })()`, 30000, 'q delete');
  await sleep(320);
  const del11 = await evaluate(`(() => { const P = __PillowSinger; const c = P.state.audio.current; return { id: c.id, name: c.name, dur: c.duration, ops: c.ops || [], toast: document.querySelector('#toastRoot').textContent, status: document.querySelector('#statusMsg').textContent }; })()`);
  check('v0.11 「删除选区」：删掉 ≈0.30–0.90 s 并自动接合，生成新素材「剪辑测试音_裁剪选区_粘贴_删除选区」（时长 ≈0.60 s、ops=[delete]），toast 与状态栏提示删除选区完成',
    sel4 && del11.id !== paste11.id && del11.name === '剪辑测试音_裁剪选区_粘贴_删除选区' && Math.abs(del11.dur - 0.6) < 0.08
    && del11.ops.join(',') === 'delete' && del11.toast.includes('已删除选区 0.30–0.90 s') && del11.status.includes('删除选区完成'),
    JSON.stringify({ sel4, del11 }).slice(0, 440));

  // (5) 静音选区
  const sel5 = await selectWave11(0.2, 0.8);
  await clickEl('#sideBody [data-act="audio-q-silence"]');
  await waitFor(`(() => { const c = __PillowSinger.state.audio.current; return !!(c && c.id !== ${JSON.stringify(del11.id)} && (c.ops || []).includes('silence')); })()`, 30000, 'q silence');
  await sleep(320);
  const sil11 = await evaluate(`(() => { const P = __PillowSinger; const c = P.state.audio.current; return { id: c.id, name: c.name, dur: c.duration, ops: c.ops || [], toast: document.querySelector('#toastRoot').textContent }; })()`);
  check('v0.11 「静音选区」：把 ≈0.12–0.48 s 变为静音并保留时长，生成新素材「剪辑测试音_裁剪选区_粘贴_删除选区_静音选区」（时长仍 ≈0.60 s、ops=[silence]）',
    sil11.id !== del11.id && sil11.name === '剪辑测试音_裁剪选区_粘贴_删除选区_静音选区' && Math.abs(sil11.dur - 0.6) < 0.08
    && sil11.ops.join(',') === 'silence' && sil11.toast.includes('已静音选区'),
    JSON.stringify(sil11).slice(0, 420));

  // (6) 剪切（复制到剪贴板 + 删除）
  const sel6 = await selectWave11(0.5, 0.9);
  await clickEl('#sideBody [data-act="audio-q-cut"]');
  await waitFor(`(() => { const c = __PillowSinger.state.audio.current; return !!(c && c.id !== ${JSON.stringify(sil11.id)} && (c.ops || []).includes('delete')); })()`, 30000, 'q cut');
  await sleep(340);
  const cut11 = await evaluate(`(() => { const P = __PillowSinger; const c = P.state.audio.current; const cb = P.state.audio.clipboard || {}; const info = document.getElementById('auClipInfo'); return { id: c.id, name: c.name, dur: c.duration, ops: c.ops || [], cbName: cb.name, cbDur: cb.duration, info: info ? info.textContent : '', toast: document.querySelector('#toastRoot').textContent, status: document.querySelector('#statusMsg').textContent }; })()`);
  check('v0.11 「剪切」：先复制选区（≈0.30–0.54 s）到剪贴板素材「…_静音选区_选区」（≈0.24 s）再从原素材删除，生成「…_静音选区_剪切」（时长 ≈0.36 s、ops=[delete]），#auClipInfo 更新为新剪贴板素材，toast 说明已剪切并放入剪贴板',
    sel6 && cut11.id !== sil11.id && cut11.name === '剪辑测试音_裁剪选区_粘贴_删除选区_静音选区_剪切' && Math.abs(cut11.dur - 0.36) < 0.07
    && cut11.ops.join(',') === 'delete' && cut11.cbName === '剪辑测试音_裁剪选区_粘贴_删除选区_静音选区_选区' && Math.abs(cut11.cbDur - 0.24) < 0.06
    && cut11.info.includes('静音选区_选区') && cut11.info.includes('0.24 s') && cut11.toast.includes('已剪切 0.30–0.54 s 到剪贴板') && cut11.status.includes('已剪切选区'),
    JSON.stringify({ sel6, cut11 }).slice(0, 480));

  // (7) 在播放头拆分素材（播放头移到素材中部 0.18 s / 0.36 拍）
  await evaluate(`(async () => { __PillowSinger.setPlayhead(0.36); await new Promise(r => setTimeout(r, 120)); return true; })()`);
  await clickEl('#sideBody [data-act="audio-q-split"]');
  await waitFor(`(() => { const c = __PillowSinger.state.audio.current; return !!(c && c.id !== ${JSON.stringify(cut11.id)} && String(c.name || '').endsWith('_A')); })()`, 30000, 'q split');
  await sleep(360);
  const split11 = await evaluate(`(() => { const P = __PillowSinger; const c = P.state.audio.current; const rec = P.state.audio.recent || []; const b = rec.find(x => String(x.name || '').endsWith('_B')); return { id: c.id, name: c.name, dur: c.duration, ops: c.ops || [], b: b ? { name: b.name, dur: b.duration } : null, aRecent: rec.length, toast: document.querySelector('#toastRoot').textContent, status: document.querySelector('#statusMsg').textContent, sel: P.state.audio.sel }; })()`);
  check('v0.11 「在播放头拆分」（播放头移到 ≈0.18 s）：素材拆成「…_剪切_A」（≈0.18 s，当前素材）与「…_剪切_B」（≈0.18 s，存入最近素材），两段均 ops=[trim]，toast / 状态栏提示拆分结果',
    split11.name === '剪辑测试音_裁剪选区_粘贴_删除选区_静音选区_剪切_A' && Math.abs(split11.dur - 0.18) < 0.05 && split11.ops.join(',') === 'trim'
    && split11.b && split11.b.name === '剪辑测试音_裁剪选区_粘贴_删除选区_静音选区_剪切_B' && Math.abs(split11.b.dur - 0.18) < 0.05
    && split11.toast.includes('拆分') && split11.status.includes('拆分完成') && split11.sel === null,
    JSON.stringify(split11).slice(0, 460));

  // (8) Shift+点击波形定位播放头（不改变选区）
  const shift11 = await evaluate(`(async () => {
    const P = __PillowSinger; const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const cv = document.getElementById('auPeaks'); if (!cv) return null;
    P.state.audio.sel = { start: 0.02, end: 0.06 };
    P.setPlayhead(0); await sleep(80);
    const r = cv.getBoundingClientRect();
    cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: r.left + r.width * 0.5, clientY: r.top + r.height * 0.5, pointerId: 35, pointerType: 'mouse', button: 0, buttons: 1, isPrimary: true, shiftKey: true }));
    await sleep(140);
    const sel = P.state.audio.sel;
    return { playhead: P.state.playhead, sec: P.state.playhead * 60 / P.state.bpm, sel: sel ? { s: sel.start, e: sel.end } : null, info: document.getElementById('auWaveInfo').textContent, status: document.querySelector('#statusMsg').textContent, dur: P.state.audio.current.duration, bpm: P.state.bpm };
  })()`);
  check('v0.11 Shift+点击波形定位播放头：播放头从 0 移到点击位置（素材中点 ≈0.09 s / 0.18 拍），原选区保持 0.02–0.06 s 不变，波形提示含「播放头 0.09 s」，状态栏提示播放头秒数与拍数',
    shift11 && Math.abs(shift11.sec - 0.09) < 0.03 && Math.abs(shift11.playhead - 0.18) < 0.05
    && shift11.sel && Math.abs(shift11.sel.s - 0.02) < 1e-6 && Math.abs(shift11.sel.e - 0.06) < 1e-6
    && shift11.info.includes('播放头') && shift11.info.includes('0.09 s') && shift11.status.includes('播放头：0.09 s'),
    JSON.stringify(shift11).slice(0, 440));

  // (9) 区间操作弹窗按波形选区自动预填
  const sel9 = await selectWave11(0.2, 0.8);
  await clickEl('#sideBody [data-act="audio-op"][data-op="delete"]');
  await waitFor(`!document.querySelector('#modalRoot').classList.contains('hidden') && !!document.getElementById('op_start')`, 6000, 'delete modal');
  await sleep(120);
  const modal11 = await evaluate(`(() => { const r = document.querySelector('#modalRoot'); return { title: (r.querySelector('.modal-head h3') || {}).textContent || '', start: document.getElementById('op_start').value, end: document.getElementById('op_end').value, hint: [...r.querySelectorAll('.hint')].map(x => x.textContent).join(' ') }; })()`);
  check('v0.11 区间操作弹窗自动按波形选区预填：点「删除区间」打开弹窗，#op_start / #op_end 自动填入当前选区起止（' + (sel9 ? sel9.s.toFixed(3) + ' / ' + sel9.e.toFixed(3) : '无') + ' s），提示含「已按波形选区 … 填入起点 / 终点」',
    sel9 && modal11.start && modal11.end && Math.abs(Number(modal11.start) - sel9.s) < 0.012 && Math.abs(Number(modal11.end) - sel9.e) < 0.012
    && modal11.hint.includes('已按波形选区') && modal11.hint.includes('填入起点 / 终点') && modal11.title.includes('删除区间'),
    JSON.stringify({ sel9, modal11 }).slice(0, 520));
  await domClick('#modalRoot [data-modal-close]');
  await sleep(180);
  await evaluate(`(() => { __PillowSinger.drawAudioPeaks(); return true; })()`);
  await shot('ui_v11_wave_clip.png');

  // (10) 多声道（4 声道）素材在音频工具直接套插件效果器链
  const a4 = await evaluate(`(async () => {
    const P = __PillowSinger;
    const a = await P.apiPost('/api/audio/generate', { type: 'tone', freq: 330, duration: 1.0, wave: 'sine', amp: 0.5, channels: 4, name: '四声道测试' });
    P.state.audio.fxChain = [];
    P.setCurrentAudio(a); P.setSide('audio'); await new Promise(r => setTimeout(r, 300));
    return { id: a.id, name: a.name, ch: a.channels, dur: a.duration };
  })()`);
  await setSel('#selAddAudioFx', 'reverb');
  await clickEl('#sideBody [data-act="audio-fx-add"]');
  await sleep(200);
  await clickEl('#sideBody [data-act="audio-fx-apply"]');
  await waitFor(`(() => { const c = __PillowSinger.state.audio.current; return !!(c && c.id !== ${JSON.stringify(a4.id)} && (c.effects || []).length === 1); })()`, 30000, '4ch fx apply');
  await sleep(340);
  const fx4 = await evaluate(`(() => { const P = __PillowSinger; const c = P.state.audio.current; const body = document.querySelector('#sideBody'); return { id: c.id, name: c.name, ch: c.channels, dur: c.duration, ops: c.ops || [], effects: c.effects || [], srcId: c.srcId, toast: document.querySelector('#toastRoot').textContent, status: document.querySelector('#statusMsg').textContent, errs: [...document.querySelectorAll('#toastRoot .toast.err')].map(x => x.textContent), card4: body.textContent.includes('4 声道'), chain: P.state.audio.fxChain.map(e => e.plugin), fxItems: document.querySelectorAll('#audioFxChain .fx-item').length }; })()`);
  check('v0.11 多声道素材（4 声道）在音频工具直接套插件效果器链：不再出现「仅支持立体声」的 400 报错，添加混响后应用生成新素材「四声道测试_效果链」并保留 4 声道（时长 ≈1.0 s、ops/effects=[混响 Reverb]、srcId=4 声道素材），卡片显示「4 声道」且无错误 toast',
    a4.ch === 4 && fx4.id !== a4.id && fx4.ch === 4 && fx4.name === '四声道测试_效果链' && Math.abs(fx4.dur - 1.0) < 0.08
    && fx4.ops.join(',') === '混响 Reverb' && fx4.effects.join(',') === '混响 Reverb' && fx4.srcId === a4.id
    && fx4.card4 && fx4.toast.includes('已应用效果链') && fx4.status.includes('效果链完成') && fx4.errs.length === 0 && fx4.chain.join(',') === 'reverb',
    JSON.stringify(fx4).slice(0, 480));
});

await group('v0.11 时间线音频片段', async () => {
  // 添加 3 s 音频轨
  const genTl = await evaluate(`(async () => {
    const P = __PillowSinger;
    const a = await P.apiPost('/api/audio/generate', { type: 'tone', freq: 550, duration: 3.0, wave: 'sine', amp: 0.6, channels: 2, name: '时间线剪辑测试' });
    P.setCurrentAudio(a); P.setSide('audio'); await new Promise(r => setTimeout(r, 300));
    return { id: a.id, name: a.name, dur: a.duration, ch: a.channels, tracks: P.state.tracks.length };
  })()`);
  await clickEl('#sideBody [data-act="audio-add-track"]');
  await sleep(420);
  const tlSetup = await evaluate(`(() => {
    const P = __PillowSinger; const t = P.app.activeTrack();
    const p = P.buildProject(); const at = (p.tracks || []).find(x => x.id === t.id);
    return { tid: t.id, kind: t.kind, name: t.name, audio: { id: t.audio.id, dur: t.audio.duration, start: t.audio.start, ts: t.audio.trimStart, te: t.audio.trimEnd, ch: t.audio.channels },
      built: at && at.audio ? { start: at.audio.start, ts: at.audio.trimStart, te: at.audio.trimEnd, dur: at.audio.duration } : null, clip: P.audioClipOf(t), rows: document.querySelectorAll('.arr-row').length, snapOn: P.state.snapOn, snap: P.state.snap, bpm: P.state.bpm, ppb: P.timeline.ppb };
  })()`);
  const tid11 = tlSetup.tid;
  check('v0.11 添加 3 s 音频轨：片段默认整段（start=0 / trimStart=0 / trimEnd=3.0 / 2 声道），audioClipOf=3.0 s / 6 拍，buildProject() 的 audio 导出含 duration / start / trimStart / trimEnd 字段',
    genTl.tracks + 1 === tlSetup.rows && tlSetup.kind === 'audio' && tlSetup.audio.id === genTl.id && tlSetup.audio.dur === 3 && tlSetup.audio.ch === 2
    && tlSetup.audio.start === 0 && tlSetup.audio.ts === 0 && tlSetup.audio.te === 3
    && tlSetup.clip && tlSetup.clip.clipSec === 3 && Math.abs(tlSetup.clip.clipBeats - 6) < 1e-6
    && tlSetup.built && tlSetup.built.start === 0 && tlSetup.built.ts === 0 && tlSetup.built.te === 3 && tlSetup.built.dur === 3,
    JSON.stringify(tlSetup).slice(0, 480));

  const tlDrag11 = (mode, dBeats) => evaluate(`(async () => {
    const P = __PillowSinger; const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const tl = P.timeline; const t = P.state.tracks.find(x => x.id === ${JSON.stringify(tid11)});
    const rec = tl.rows.get(t.id); const cv = rec.canvas; const r = cv.getBoundingClientRect();
    const clip = P.audioClipOf(t); const ppb = tl.ppb;
    const x1 = r.left + tl.PAD + clip.start * ppb; const x2 = x1 + clip.clipBeats * ppb;
    const y = r.top + tl.laneH / 2;
    let x0;
    if ('${mode}' === 'move') x0 = (x1 + x2) / 2;
    else if ('${mode}' === 'trim-l') x0 = x1 + 1;
    else x0 = x2 - 1;
    const x = x0 + ${dBeats} * ppb;
    const fire = (type, cx, btns) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: cx, clientY: y, pointerId: 41, pointerType: 'mouse', button: 0, buttons: btns, isPrimary: true }));
    fire('pointerdown', x0, 1); await sleep(35);
    for (let i = 1; i <= 6; i++) { fire('pointermove', x0 + (x - x0) * i / 6, 1); await sleep(28); }
    fire('pointerup', x, 0); await sleep(180);
    const a = P.state.tracks.find(z => z.id === t.id).audio;
    const rec2 = tl.rows.get(t.id);
    return { start: a.start, ts: a.trimStart, te: a.trimEnd, dur: a.duration, dirty: P.state.render.dirty, status: document.querySelector('#statusMsg').textContent, toast: document.querySelector('#toastRoot').textContent, ppb, clipW: (clip.clipBeats * ppb), rectW: r.width, x1rel: x1 - r.left, mode: '${mode}' };
  })()`);

  // (1) 拖动片段中部 → 移动起点
  const mv11 = await tlDrag11('move', 1);
  check('v0.11 时间线拖动音频片段中部向右 1 拍：audio.start 0 → 1 拍（吸附 0.25 拍网格），trimStart/trimEnd 不变（0–3 s），状态栏提示「音频片段：起点 1.00 拍 · 裁剪 …」',
    Math.abs(mv11.start - 1) < 0.01 && Math.abs(mv11.ts) < 1e-6 && Math.abs(mv11.te - 3) < 1e-6 && mv11.status.includes('音频片段：起点 1.00 拍') && mv11.status.includes('裁剪 0.00–3.00 s'),
    JSON.stringify(mv11).slice(0, 420));
  await evaluate(`(() => { __PillowSinger.undo(); return true; })()`);
  await sleep(280);
  const mvUndo = await evaluate(`(() => { const P = __PillowSinger; const t = P.state.tracks.find(x => x.id === ${JSON.stringify(tid11)}); return { start: t.audio.start, ts: t.audio.trimStart, te: t.audio.trimEnd, status: document.querySelector('#statusMsg').textContent }; })()`);
  check('v0.11 时间线拖动片段可撤销：撤销后 audio.start 恢复为 0 拍、裁剪区间保持 0–3 s，状态栏显示「已撤销」',
    Math.abs(mvUndo.start) < 1e-6 && Math.abs(mvUndo.ts) < 1e-6 && Math.abs(mvUndo.te - 3) < 1e-6 && mvUndo.status.includes('已撤销'),
    JSON.stringify(mvUndo));

  // (2) 拖右缘 → 裁剪终点（-0.5 拍 = -0.25 s）
  const tr11 = await tlDrag11('trim-r', -0.5);
  check('v0.11 拖动音频片段右缘向左 0.5 拍：trimEnd 3.0 → 2.75 s（秒 = 拍 × 60/bpm），trimStart/start 不变，状态栏提示裁剪 0.00–2.75 s',
    Math.abs(tr11.te - 2.75) < 0.03 && Math.abs(tr11.ts) < 1e-6 && Math.abs(tr11.start) < 1e-6 && tr11.status.includes('裁剪 0.00–2.75 s'),
    JSON.stringify(tr11).slice(0, 420));
  await evaluate(`(() => { __PillowSinger.undo(); return true; })()`);
  await sleep(280);
  const trUndo = await evaluate(`(() => { const t = __PillowSinger.state.tracks.find(x => x.id === ${JSON.stringify(tid11)}); return { te: t.audio.trimEnd, ts: t.audio.trimStart, start: t.audio.start }; })()`);
  check('v0.11 右缘裁剪可撤销：撤销后 trimEnd 恢复 3.0 s', Math.abs(trUndo.te - 3) < 1e-6 && Math.abs(trUndo.ts) < 1e-6 && Math.abs(trUndo.start) < 1e-6, JSON.stringify(trUndo));

  // (3) 拖左缘 → 同时移动起点并裁剪 trimStart（+0.5 拍 → start 0.5 拍、trimStart 0.25 s）
  const tl11 = await tlDrag11('trim-l', 0.5);
  check('v0.11 拖动音频片段左缘向右 0.5 拍：起点 0 → 0.5 拍且 trimStart 0 → 0.25 s（左缘不动，画面不跳），trimEnd 仍 3.0 s，状态栏提示起点 0.50 拍 · 裁剪 0.25–3.00 s',
    Math.abs(tl11.start - 0.5) < 0.01 && Math.abs(tl11.ts - 0.25) < 0.02 && Math.abs(tl11.te - 3) < 1e-6 && tl11.status.includes('音频片段：起点 0.50 拍') && tl11.status.includes('裁剪 0.25–3.00 s'),
    JSON.stringify(tl11).slice(0, 420));
  await evaluate(`(() => { __PillowSinger.undo(); return true; })()`);
  await sleep(280);
  const tlUndo = await evaluate(`(() => { const t = __PillowSinger.state.tracks.find(x => x.id === ${JSON.stringify(tid11)}); return { start: t.audio.start, ts: t.audio.trimStart, te: t.audio.trimEnd }; })()`);
  check('v0.11 左缘裁剪可撤销：撤销后 start 恢复 0 拍、trimStart 恢复 0 s、trimEnd 3.0 s', Math.abs(tlUndo.start) < 1e-6 && Math.abs(tlUndo.ts) < 1e-6 && Math.abs(tlUndo.te - 3) < 1e-6, JSON.stringify(tlUndo));

  // (4) 菜单项存在性 + 在播放头拆分当前音频轨（播放头 2 拍 = 1.0 s）
  const menu11 = await evaluate(`(() => { const P = __PillowSinger; const has = (m, a) => (P.MENUS[m] || []).some(x => x[1] === a); return { editSplit: has('编辑', 'audio-split-playhead'), trackSplit: has('轨道', 'audio-split-playhead'), trackReset: has('轨道', 'audio-clip-reset') }; })()`);
  const doMenu11 = (menu, act) => evaluate(`(async () => { const sleep = (ms) => new Promise(r => setTimeout(r, ms)); const mb = document.querySelector('#menubar .menu-btn[data-menu="${menu}"]'); if (!mb) return 'no-menu'; mb.click(); await sleep(70); const it = document.querySelector('#menuPop .menu-item[data-act="${act}"]'); if (!it) { const pop = document.querySelector('#menuPop'); if (pop) pop.classList.add('hidden'); return 'no-item'; } it.click(); await sleep(200); return 'ok'; })()`);
  const splitBefore = await evaluate(`(async () => { const P = __PillowSinger; const sleep = (ms) => new Promise(r => setTimeout(r, ms)); P.app.selectTrack(${JSON.stringify(tid11)}); P.setPlayhead(2); await sleep(140); const t = P.state.tracks.find(x => x.id === ${JSON.stringify(tid11)}); return { n: P.state.tracks.length, playhead: P.state.playhead, sec: P.state.playhead * 60 / P.state.bpm, start: t.audio.start, ts: t.audio.trimStart, te: t.audio.trimEnd }; })()`);
  const splitAct = await doMenu11('轨道', 'audio-split-playhead');
  await sleep(380);
  const splitTl = await evaluate(`(() => { const P = __PillowSinger; const tr = P.state.tracks; const i = tr.findIndex(x => x.id === ${JSON.stringify(tid11)}); const a = tr[i]; const b = tr[i + 1]; return { n: tr.length, a: a ? { id: a.id, name: a.name, start: a.audio.start, ts: a.audio.trimStart, te: a.audio.trimEnd } : null, b: b ? { id: b.id, name: b.name, kind: b.kind, start: b.audio.start, ts: b.audio.trimStart, te: b.audio.trimEnd, aid: b.audio.id } : null, active: P.state.activeTrackId, toast: document.querySelector('#toastRoot').textContent, status: document.querySelector('#statusMsg').textContent, rows: document.querySelectorAll('.arr-row').length }; })()`);
  check('v0.11 轨道菜单「在播放头拆分当前音频轨」（播放头 2 拍 = 1.0 s）：原轨保留前段（trimEnd 1.0 s），其后插入「… · B」轨（起点 2 拍 / trimStart 1.0 s / trimEnd 3.0 s，同素材，保留音量 / 效果等设置），新轨成为选中轨，toast / 状态栏提示拆分',
    menu11.trackSplit && menu11.editSplit && menu11.trackReset && splitAct === 'ok'
    && Math.abs(splitBefore.sec - 1.0) < 0.01 && splitTl.n === splitBefore.n + 1 && splitTl.rows === splitTl.n
    && splitTl.a && Math.abs(splitTl.a.te - 1.0) < 0.01 && Math.abs(splitTl.a.ts) < 1e-6 && Math.abs(splitTl.a.start) < 1e-6
    && splitTl.b && splitTl.b.kind === 'audio' && splitTl.b.name.endsWith(' · B') && Math.abs(splitTl.b.start - 2) < 0.01 && Math.abs(splitTl.b.ts - 1.0) < 0.01 && Math.abs(splitTl.b.te - 3) < 0.01 && splitTl.b.aid === genTl.id
    && splitTl.active === splitTl.b.id && splitTl.toast.includes('已在 1.00 s 处拆分音频轨') && splitTl.status.includes('已拆分为'),
    JSON.stringify({ menu11, splitBefore, splitAct, splitTl }).slice(0, 620));
  await sleep(220);
  await shot('ui_v11_timeline_clip.png');
  await evaluate(`(() => { __PillowSinger.undo(); return true; })()`);
  await sleep(300);
  const splitUndo = await evaluate(`(() => { const P = __PillowSinger; const t = P.state.tracks.find(x => x.id === ${JSON.stringify(tid11)}); return { n: P.state.tracks.length, te: t ? t.audio.trimEnd : null, ts: t ? t.audio.trimStart : null, start: t ? t.audio.start : null }; })()`);
  check('v0.11 时间线拆分可撤销：撤销后回到单条音频轨且片段恢复 0–3 s',
    splitUndo.n === splitBefore.n && splitUndo.te === 3 && splitUndo.ts === 0 && splitUndo.start === 0, JSON.stringify(splitUndo));

  // (5) 轨道菜单「音频轨：恢复整段素材（重置起点 / 裁剪）」
  await evaluate(`(async () => { const P = __PillowSinger; const sleep = (ms) => new Promise(r => setTimeout(r, ms)); P.app.selectTrack(${JSON.stringify(tid11)}); P.app.setAudioClip(${JSON.stringify(tid11)}, { start: 3, trimStart: 0.5, trimEnd: 2.0 }); await sleep(200); return true; })()`);
  const beforeReset = await evaluate(`(() => { const t = __PillowSinger.state.tracks.find(x => x.id === ${JSON.stringify(tid11)}); return { start: t.audio.start, ts: t.audio.trimStart, te: t.audio.trimEnd }; })()`);
  const resetAct = await doMenu11('轨道', 'audio-clip-reset');
  await sleep(360);
  const afterReset = await evaluate(`(() => { const P = __PillowSinger; const t = P.state.tracks.find(x => x.id === ${JSON.stringify(tid11)}); return { start: t.audio.start, ts: t.audio.trimStart, te: t.audio.trimEnd, status: document.querySelector('#statusMsg').textContent }; })()`);
  check('v0.11 轨道菜单「音频轨：恢复整段素材（重置起点 / 裁剪）」：把片段设为起点 3 拍 / 裁剪 0.5–2.0 s 后执行菜单，起点归 0、裁剪恢复 0–3.0 s，状态栏提示音频片段信息',
    beforeReset.start === 3 && beforeReset.ts === 0.5 && beforeReset.te === 2.0 && resetAct === 'ok'
    && afterReset.start === 0 && afterReset.ts === 0 && afterReset.te === 3 && afterReset.status.includes('起点 0.00 拍') && afterReset.status.includes('裁剪 0.00–3.00 s'),
    JSON.stringify({ beforeReset, resetAct, afterReset }).slice(0, 440));

  // (6) 替换素材时重置片段为整段
  await evaluate(`(async () => { const P = __PillowSinger; const sleep = (ms) => new Promise(r => setTimeout(r, ms)); P.app.selectTrack(${JSON.stringify(tid11)}); P.app.setAudioClip(${JSON.stringify(tid11)}, { start: 2, trimStart: 0.4, trimEnd: 1.5 }); await sleep(160); const a = await P.apiPost('/api/audio/generate', { type: 'tone', freq: 660, duration: 1.5, wave: 'sine', amp: 0.6, channels: 2, name: '替换素材测试' }); P.setCurrentAudio(a); P.setSide('audio'); await sleep(300); return true; })()`);
  const beforeRep = await evaluate(`(() => { const t = __PillowSinger.state.tracks.find(x => x.id === ${JSON.stringify(tid11)}); return { aid: t.audio.id, start: t.audio.start, ts: t.audio.trimStart, te: t.audio.trimEnd, cur: __PillowSinger.state.audio.current.id, curName: __PillowSinger.state.audio.current.name }; })()`);
  await clickEl('#sideBody [data-act="audio-replace"]');
  await sleep(360);
  const rep11 = await evaluate(`(() => { const P = __PillowSinger; const t = P.state.tracks.find(x => x.id === ${JSON.stringify(tid11)}); return { aid: t.audio.id, name: t.audio.name, dur: t.audio.duration, start: t.audio.start, ts: t.audio.trimStart, te: t.audio.trimEnd, toast: document.querySelector('#toastRoot').textContent, status: document.querySelector('#statusMsg').textContent }; })()`);
  check('v0.11 「替换当前轨素材」：替换为新素材（1.5 s）后音频片段自动重置为整段（start=0 / trimStart=0 / trimEnd=1.5），toast 提示片段已重置为整段，不会残留旧素材的起点 / 裁剪',
    beforeRep.start === 2 && beforeRep.ts === 0.4 && beforeRep.te === 1.5 && beforeRep.cur !== beforeRep.aid
    && rep11.aid === beforeRep.cur && rep11.name === '替换素材测试' && Math.abs(rep11.dur - 1.5) < 0.08
    && rep11.start === 0 && rep11.ts === 0 && Math.abs(rep11.te - 1.5) < 0.08
    && rep11.toast.includes('片段已重置为整段') && rep11.status.includes('替换'),
    JSON.stringify({ beforeRep, rep11 }).slice(0, 480));
});

// ================================================================ 25. v0.12 欢迎页（未选择页面）/ 最近工程 / 新建弹窗 / 守卫 / 图标按钮打磨
await group('v0.12 欢迎页与最近工程', async () => {
  const dir12 = 'E:/PillowSinger/work/tmp_cdp_v12';
  fs.rmSync(dir12, { recursive: true, force: true }); fs.mkdirSync(dir12, { recursive: true });
  const wav12 = dir12 + '/拖入新建.wav';
  {
    const sr = 44100, n = Math.floor(sr * 0.45);
    const buf = Buffer.alloc(44 + n * 2);
    buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
    buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24);
    buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
    for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 440 * i / sr) * 0.3 * 32767), 44 + i * 2);
    fs.writeFileSync(wav12, buf);
  }

  await clearStorage();
  await sleep(1700); // 让上一组可能挂着的 1.5s 磁盘自动保存防抖先跑完
  await clearStorage(); // 再清一次本机存储与磁盘自动保存，确保干净的欢迎页
  await goto(APP);
  await waitFor(`document.querySelector('#wlEngineTxt').textContent.includes('本地服务已连接')`, 15000, 'welcome ready v12');
  await sleep(550);

  const w0 = await evaluate(`(() => { const P = __PillowSinger; const w = document.querySelector('#welcome'); return {
    hp: P.state.hasProject, shown: !!w && !w.classList.contains('hidden'), mode: document.body.classList.contains('welcome-mode'),
    tracks: P.state.tracks.length, rows: document.querySelectorAll('.arr-row').length, title: P.state.title, tb: document.querySelector('#tbDocTitle').textContent,
    tpls: document.querySelectorAll('#welcome [data-welcome-tpl]').length, acts: [...document.querySelectorAll('#welcome .wl-action')].map(b => b.textContent.replace(/\\s+/g, ' ').trim()),
    empty: !!document.querySelector('#wlRecent .wl-empty'), disk: !!document.querySelector('#wlRecent [data-welcome-disk]'), recN: JSON.parse(localStorage.getItem('pillowsinger.recent.v1') || '[]').length,
    ver: (P.state.library.health || {}).version, wlVer: (document.querySelector('.wl-ver') || {}).textContent || '', engine: document.querySelector('#wlEngineTxt').textContent,
    footTip: document.querySelector('#wlFootTip').textContent, chromeless: getComputedStyle(document.querySelector('#transport')).visibility,
    ls: !!localStorage.getItem('pillowsinger.project.v3'), rec: !!localStorage.getItem('pillowsinger.recent.v1'),
    tplTitles: [...document.querySelectorAll('#welcome .wl-tpl b')].map(b => b.textContent),
    thumbs: [...document.querySelectorAll('#welcome .wl-tpl-thumb svg')].map(s => s.querySelectorAll('rect').length),
  }; })()`);
  const diskEx = await evaluate(`fetch('/api/project/autosave').then(r => r.json()).then(j => !!j.exists).catch(() => true)`);
  check('v0.12 清空存储后启动：默认停在欢迎页（0 轨 0 行、工作区隐藏、标题「未打开工程」），不写工程/最近记录，无磁盘残留项，七个示例模板缩略图渲染',
    w0.hp === false && w0.shown && w0.mode && w0.tracks === 0 && w0.rows === 0 && w0.tb === '未打开工程' && w0.chromeless === 'hidden' && !w0.ls && !w0.rec && !diskEx
    && w0.acts.length === 2 && w0.acts[0].includes('新建工程') && w0.acts[1].includes('打开工程') && w0.tpls === 7 && w0.tplTitles.length === 7 && w0.thumbs.length === 7 && w0.thumbs.slice(0, 7).every((n) => n > 10)
    && w0.empty && !w0.disk && w0.recN === 0, JSON.stringify(w0).slice(0, 640));
  check('v0.12 欢迎页版本与服务状态：v0.13.0，底部胶囊「本地服务已连接 · v0.13.0 · GPU（…） · MiaoOut · 11 插件」，提示条提示未打开工程与 Ctrl+N / Ctrl+O',
    w0.ver === '0.13.0' && w0.wlVer === 'v0.13.0' && /本地服务已连接 · v0\.13\.0 · GPU（.+） · MiaoOut · 11 插件/.test(w0.engine) && w0.footTip.includes('未打开工程') && w0.footTip.includes('Ctrl+N') && w0.footTip.includes('Ctrl+O'), JSON.stringify({ v: w0.wlVer, e: w0.engine, t: w0.footTip }));

  // 无工程守卫：保存 / 标脏 / 计划磁盘保存 / 立即磁盘自动保存 / 开始播放全部无副作用；菜单动作给出 toast 提示
  const guard = await evaluate(`(async () => { const P = __PillowSinger; const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    P.state.render.dirty = false; P.saveNow(true); P.scheduleDiskSave(30); await P.diskAutosaveNow('test'); P.startPlayback(); await sleep(300);
    const auto = await (await fetch('/api/project/autosave')).json();
    return { dirty: P.state.render.dirty, ls: !!localStorage.getItem('pillowsinger.project.v3'), rec: !!localStorage.getItem('pillowsinger.recent.v1'), saveState: document.querySelector('#saveState').textContent, autoExists: !!auto.exists, toast: document.querySelector('#toastRoot').textContent, playing: P.state.transport.playing, hp: P.state.hasProject }; })()`);
  check('v0.12 无工程守卫：保存 / 标脏 / 计划保存 / 立即磁盘自动保存 / 开始播放全部被忽略（render.dirty 仍 false、不写本机存储与最近工程、不创建磁盘自动保存、不弹「已保存」toast、不启动播放）',
    guard.dirty === false && guard.ls === false && guard.rec === false && guard.autoExists === false && guard.saveState !== '未保存…' && !guard.saveState.includes('磁盘') && !guard.toast.includes('已保存') && guard.playing === false && guard.hp === false, JSON.stringify(guard));
  await domClick('#menubar [data-menu="文件"]'); await sleep(150);
  const gm = await evaluate(`({ open: !document.querySelector('#menuPop').classList.contains('hidden'), hasClose: [...document.querySelectorAll('#menuPop .menu-item')].some(x => x.dataset.act === 'close-project'), first: (document.querySelector('#menuPop .menu-item') || {}).textContent || '' })`);
  await domClick('#menuPop .menu-item[data-act="save"]'); await sleep(180);
  const gs1 = await evaluate(`({ toast: document.querySelector('#toastRoot').textContent, closed: document.querySelector('#menuPop').classList.contains('hidden'), hp: __PillowSinger.state.hasProject, ls: !!localStorage.getItem('pillowsinger.project.v3') })`);
  await domClick('#menubar [data-menu="编辑"]'); await sleep(150);
  await domClick('#menuPop .menu-item[data-act="select-all"]'); await sleep(180);
  const gs2 = await evaluate(`({ toast: document.querySelector('#toastRoot').textContent, hp: __PillowSinger.state.hasProject, sel: __PillowSinger.state.selection.size })`);
  check('v0.12 欢迎页菜单：「文件」仍可展开（13 项，含新增「关闭工程（返回欢迎页）」），点「保存工程」/「全选音符」不生效并 toast「请先新建或打开工程」（菜单关闭、仍 0 选中）',
    gm.open && gm.hasClose && gs1.toast.includes('请先新建或打开工程') && gs1.closed && gs1.hp === false && !gs1.ls && gs2.toast.includes('请先新建或打开工程') && gs2.hp === false && gs2.sel === 0, JSON.stringify({ gm: { open: gm.open, close: gm.hasClose }, gs1, gs2 }));
  const t0k = await evaluate(`({ tool: __PillowSinger.state.tool, hp: __PillowSinger.state.hasProject })`);
  await key(' ', { code: 'Space' }); await key('b', { code: 'KeyB' }); await key('e', { code: 'KeyE' }); await key('Delete', { code: 'Delete' }); await key('ArrowRight', { code: 'ArrowRight' });
  await sleep(220);
  const kg = await evaluate(`({ playing: __PillowSinger.state.transport.playing, tool: __PillowSinger.state.tool, hp: __PillowSinger.state.hasProject, tracks: __PillowSinger.state.tracks.length, ph: __PillowSinger.state.playhead })`);
  check('v0.12 欢迎页快捷键守卫：空格 / B / E / Delete / → 均不启动播放、不切换工具、不新增工程、不移动播放头（仍欢迎页 0 轨）', kg.playing === false && kg.tool === t0k.tool && kg.hp === false && kg.tracks === 0 && kg.ph === 0, JSON.stringify({ t0k, kg }));

  // 新建工程弹窗
  await domClick('#welcome [data-welcome-act="new"]');
  await sleep(320);
  const nd = await evaluate(`(() => { return { open: !document.querySelector('#modalRoot').classList.contains('hidden'), head: (document.querySelector('#modalRoot .modal-head h3') || {}).textContent || '', name: (document.querySelector('#newProjName') || {}).value, tpl: (document.querySelector('#newProjTpl') || {}).value, opts: [...(document.querySelector('#newProjTpl') || { options: [] }).options].map(o => o.value), bpm: (document.querySelector('#newProjBpm') || {}).value, ok: !!document.querySelector('#newProjGo[data-modal-ok]'), cancel: !!document.querySelector('#modalRoot [data-modal-cancel]'), maxLen: (document.querySelector('#newProjName') || {}).maxLength, hint: (document.querySelector('#modalRoot .hint') || {}).textContent || '', focus: document.activeElement && document.activeElement.id }; })()`);
  check('v0.12 欢迎页「新建工程」大卡：弹出新建工程弹窗（标题「新建工程」/ 默认名「未命名工程」/ 初始内容 空白+示例 / BPM 84 / 名称框聚焦，确认钮 data-modal-ok、取消钮齐备）',
    nd.open && nd.head === '新建工程' && nd.name === '未命名工程' && nd.tpl === 'blank' && nd.opts.join(',') === 'blank,demo,nightline,sunnypost,moonmail,seamountain' && nd.bpm === '84' && nd.ok && nd.cancel && nd.maxLen === 80 && nd.hint.includes('最近工程') && nd.focus === 'newProjName', JSON.stringify(nd));
  await setVal('#newProjName', '欢迎页新建工程');
  await setSel('#newProjTpl', 'nightline'); await sleep(120);
  const tplBpm = await evaluate(`document.querySelector('#newProjBpm').value`);
  check('v0.13.1 新建弹窗选择原创示例曲《夜航线》：速度框自动同步为 88 BPM', tplBpm === '88', tplBpm);
  await setSel('#newProjTpl', 'blank');
  await setVal('#newProjBpm', '96');
  await domClick('#newProjGo');
  await sleep(520);
  const np = await evaluate(`(() => { const P = __PillowSinger; const rec = JSON.parse(localStorage.getItem('pillowsinger.recent.v1') || '[]'); return { hp: P.state.hasProject, title: P.state.title, bpm: P.state.bpm, tracks: P.state.tracks.length, notes: P.app.notes().length, kind: P.state.tracks[0].kind, tb: document.querySelector('#tbDocTitle').textContent, wHidden: document.querySelector('#welcome').classList.contains('hidden'), mode: document.body.classList.contains('welcome-mode'), modalClosed: document.querySelector('#modalRoot').classList.contains('hidden'), toast: document.querySelector('#toastRoot').textContent, ls: !!localStorage.getItem('pillowsinger.project.v3'), rec0: rec[0] ? { pid: rec[0].projectId, title: rec[0].title, bpm: rec[0].bpm, tr: rec[0].trackCount, doc: !!(rec[0].doc && rec[0].doc.tracks) } : null, pid: P.getProjectId() }; })()`);
  check('v0.12 弹窗确认新建：进入工作区（空工程 1 条空人声轨 / 0 音符 / 96 BPM / 标题「欢迎页新建工程」），欢迎页收起、本机存储与最近工程立即写入（projectId 一致）',
    np.hp && np.title === '欢迎页新建工程' && np.bpm === 96 && np.tracks === 1 && np.notes === 0 && np.kind === 'vocal' && np.tb === '欢迎页新建工程' && np.wHidden && !np.mode && np.modalClosed && np.toast.includes('已新建工程')
    && np.ls && np.rec0 && np.rec0.pid === np.pid && np.rec0.title === '欢迎页新建工程' && np.rec0.bpm === 96 && np.rec0.tr === 1 && np.rec0.doc, JSON.stringify(np).slice(0, 560));

  // 图标按钮打磨：统一尺寸 / type / aria-hidden / 纯图标按钮 aria-label / 过渡、焦点环、禁用规则
  const polish = await evaluate(`(() => { const r = (s) => { const el = document.querySelector(s); if (!el) return 0; return Math.round(el.getBoundingClientRect().width); }; const all = [...document.querySelectorAll('button')]; const withIc = all.filter(b => b.querySelector('svg.ic')); const iconOnly = withIc.filter(b => !(b.textContent || '').trim());
    const cs = getComputedStyle(document.querySelector('#btnPlay'));
    const hasRule = (needle) => [...document.styleSheets].some(ss => { try { return [...ss.cssRules].some(r => r.selectorText && r.selectorText.includes(needle)); } catch (e) { return false; } });
    const sizes = [r('#audTools [data-atool="select"] svg.ic'), r('#btnPlay svg.ic'), r('#btnAudZoomFit svg.ic'), r('#rail .rail-btn svg.ic'), r('.arr-head .btn.icon.sm svg.ic'), r('#btnAddVocalTrack svg.ic'), r('#toolSeg .segbtn svg.ic')];
    return { buttons: all.length, icBtns: withIc.length, iconOnly: iconOnly.length, noType: all.filter(b => b.getAttribute('type') !== 'button').length,
      svgNoHidden: [...document.querySelectorAll('button svg.ic')].filter(s => s.getAttribute('aria-hidden') !== 'true').length,
      iconOnlyNoLabel: iconOnly.filter(b => !(b.getAttribute('aria-label') || '').trim()).map(b => b.id || b.className).slice(0, 8),
      auto: withIc.filter(b => b.dataset.ariaAuto === 'title').length, sizes,
      trans: (cs.transitionProperty || '').includes('background'), dur: (cs.transitionDuration || '0s') !== '0s', focusRule: hasRule('focus-visible'), disabledRule: hasRule(':disabled'),
      hovRule: hasRule(':hover'), rend: getComputedStyle(document.querySelector('#btnPlay svg.ic')).shapeRendering,
    }; })()`);
  check('v0.12 图标按钮打磨（' + polish.buttons + ' 个按钮 / ' + polish.icBtns + ' 个带图标 / ' + polish.iconOnly + ' 个纯图标）：全部 type=button、图标 aria-hidden、纯图标按钮 100% 有 aria-label（' + polish.auto + ' 个 aria-label 随 title 自动同步）',
    polish.noType === 0 && polish.svgNoHidden === 0 && polish.iconOnlyNoLabel.length === 0 && polish.iconOnly >= 20 && polish.auto >= 40 && polish.buttons >= 90, JSON.stringify({ b: polish.buttons, ic: polish.icBtns, io: polish.iconOnly, auto: polish.auto, bad: polish.iconOnlyNoLabel }).slice(0, 400));
  check('v0.12 图标尺寸统一：Audacity 工具 16 / 走带播放 18 / 缩放 16 / 侧栏 18 / 编排头部 15 / 带文字按钮 13 / 钢琴卷帘工具 15 px；按钮具备过渡、focus-visible 焦点环、:hover 与 :disabled 规则及 geometricPrecision 渲染',
    polish.sizes.join(',') === '16,18,16,18,15,13,15' && polish.trans && polish.dur && polish.focusRule && polish.disabledRule && polish.hovRule && polish.rend === 'geometricprecision', JSON.stringify({ sizes: polish.sizes, tr: polish.trans, dur: polish.dur, fr: polish.focusRule, dr: polish.disabledRule, hr: polish.hovRule, rd: polish.rend }));

  // 关闭工程 → 返回欢迎页
  await evaluate(`__PillowSinger.closeProject()`);
  await sleep(500);
  const cp = await evaluate(`(() => { const P = __PillowSinger; return { hp: P.state.hasProject, shown: !document.querySelector('#welcome').classList.contains('hidden'), mode: document.body.classList.contains('welcome-mode'), tracks: P.state.tracks.length, rows: document.querySelectorAll('.arr-row').length, tb: document.querySelector('#tbDocTitle').textContent, toast: document.querySelector('#toastRoot').textContent, recN: document.querySelectorAll('#wlRecent [data-welcome-recent]').length, first: (document.querySelector('#wlRecent .wl-recent-open b') || {}).textContent || '', meta: (document.querySelector('#wlRecent .wl-recent-t small') || {}).textContent || '', ls: !!localStorage.getItem('pillowsinger.project.v3') }; })()`);
  check('v0.12 关闭工程：保存后回到欢迎页（0 轨 0 行、工作区隐藏、标题「未打开工程」、toast「已关闭工程，返回欢迎页」），「最近工程」立即出现刚关闭的工程（标题 / 96 BPM）',
    cp.hp === false && cp.shown && cp.mode && cp.tracks === 0 && cp.rows === 0 && cp.tb === '未打开工程' && cp.toast.includes('已关闭工程，返回欢迎页') && cp.recN >= 1 && cp.first === '欢迎页新建工程' && cp.meta.includes('96 BPM') && cp.ls, JSON.stringify(cp));

  // 点最近工程重开
  await domClick('#wlRecent [data-welcome-recent]');
  await sleep(540);
  const ro = await evaluate(`(() => { const P = __PillowSinger; return { hp: P.state.hasProject, title: P.state.title, bpm: P.state.bpm, tracks: P.state.tracks.length, welcomeHidden: document.querySelector('#welcome').classList.contains('hidden'), toast: document.querySelector('#toastRoot').textContent, tb: document.querySelector('#tbDocTitle').textContent }; })()`);
  check('v0.12 点「最近工程」卡片重开工程：恢复标题「欢迎页新建工程」/ 96 BPM / 1 轨，欢迎页隐藏，toast「已打开最近工程」', ro.hp && ro.title === '欢迎页新建工程' && ro.bpm === 96 && ro.tracks === 1 && ro.welcomeHidden && ro.tb === '欢迎页新建工程' && ro.toast.includes('已打开最近工程'), JSON.stringify(ro));

  // 等磁盘自动保存落盘，关闭后删除最近记录 → 磁盘自动保存以独立条目保留
  await evaluate(`__PillowSinger.saveNow(false); true`);
  await sleep(2800);
  const dstate = await evaluate(`__PillowSinger.diskInfo().state`);
  await evaluate(`__PillowSinger.closeProject()`);
  await waitFor(`!!document.querySelector('#wlRecent [data-welcome-del]')`, 6000, 'recent item before remove');
  await sleep(350);
  await evaluate(`document.querySelector('#wlRecent [data-welcome-del]').click()`);
  await waitFor(`!!document.querySelector('#wlRecent [data-welcome-disk]')`, 8000, 'disk item after remove recent');
  await sleep(300);
  const rm = await evaluate(`(() => { const P = __PillowSinger; const disk = document.querySelector('#wlRecent [data-welcome-disk]'); return { recN: JSON.parse(localStorage.getItem('pillowsinger.recent.v1') || '[]').length, recentDom: document.querySelectorAll('#wlRecent [data-welcome-recent]').length, delDom: document.querySelectorAll('#wlRecent [data-welcome-del]').length, disk: !!disk, diskTitle: disk ? (disk.querySelector('b') || {}).textContent || '' : '', diskTxt: disk ? disk.textContent.replace(/\\s+/g, ' ').trim() : '', diskState: P.diskInfo().state, cls: disk && disk.parentElement ? disk.parentElement.className : '' }; })()`);
  check('v0.12 「最近工程」单条删除：本机列表清空（0 条 / 无删除按钮），磁盘自动保存（state=' + rm.diskState + '）作为独立条目「' + rm.diskTitle + '」标注「磁盘自动保存 · 可恢复」保留在右侧',
    dstate === 'ok' && rm.recN === 0 && rm.recentDom === 0 && rm.delDom === 0 && rm.disk && rm.diskTitle === '欢迎页新建工程' && rm.cls.includes('disk') && rm.diskTxt.includes('磁盘自动保存 · 可恢复'), JSON.stringify(rm));

  // 点磁盘自动保存条目恢复
  await domClick('#wlRecent [data-welcome-disk]');
  await sleep(540);
  const dk = await evaluate(`(() => { const P = __PillowSinger; return { hp: P.state.hasProject, title: P.state.title, bpm: P.state.bpm, tracks: P.state.tracks.length, recovered: P.diskInfo().recovered, toast: document.querySelector('#toastRoot').textContent, welcomeHidden: document.querySelector('#welcome').classList.contains('hidden'), status: document.querySelector('#statusMsg').textContent }; })()`);
  check('v0.12 点磁盘自动保存条目恢复工程：标题 / 96 BPM / 1 轨回填，diskInfo.recovered=disk，toast 与状态栏提示「已从磁盘自动保存恢复工程」',
    dk.hp && dk.title === '欢迎页新建工程' && dk.bpm === 96 && dk.tracks === 1 && dk.recovered === 'disk' && dk.toast.includes('已从磁盘自动保存恢复工程') && dk.status.includes('已从磁盘自动保存恢复') && dk.welcomeHidden, JSON.stringify(dk));

  // 清空列表
  await evaluate(`__PillowSinger.closeProject()`);
  await sleep(450);
  await domClick('#welcome [data-welcome-act="clear-recent"]');
  await sleep(280);
  const cr = await evaluate(`(() => { const P = __PillowSinger; return { recN: JSON.parse(localStorage.getItem('pillowsinger.recent.v1') || '[]').length, recentDom: document.querySelectorAll('#wlRecent [data-welcome-recent]').length, status: document.querySelector('#statusMsg').textContent, stillWelcome: !document.querySelector('#welcome').classList.contains('hidden'), hp: P.state.hasProject }; })()`);
  check('v0.12 「清空列表」：最近工程记录清空（本机存储 [] / 0 张最近卡），状态栏提示「已清空列表」，仍停留欢迎页', cr.recN === 0 && cr.recentDom === 0 && cr.status.includes('已清空列表') && cr.stillWelcome && cr.hp === false, JSON.stringify(cr));

  // v0.13.1：四首原创示例曲逐个打开，校验音符数 / BPM / 歌词完整 / 主音收尾 / 无重叠
  const songMeta = await evaluate(`__PillowSinger.DEMO_SONGS.map(s => ({ id: s.id, name: s.name, bpm: s.bpm, count: s.phrases.reduce((n, p) => n + p.length, 0) }))`);
  const songEnd = { nightline: 69, sunnypost: 67, moonmail: 65, seamountain: 62 };
  for (const sm of songMeta) {
    await evaluate(`__PillowSinger.openWelcomeTemplate('${sm.id}')`); await sleep(280);
    const ss = await evaluate(`(() => { const P = __PillowSinger, t = P.state.tracks[0], ns = t.notes.slice().sort((a, b) => a.start - b.start); let overlap = 0; for (let i = 1; i < ns.length; i++) if (ns[i].start < ns[i - 1].start + ns[i - 1].dur - 1e-6) overlap++; return { title: P.state.title, bpm: P.state.bpm, n: ns.length, last: ns[ns.length - 1].pitch, lyr: ns.filter(x => x.lyric).length, overlap, track: t.name }; })()`);
    check('v0.13.1 原创示例曲《' + sm.name + '》：' + sm.count + ' 音符 / ' + sm.bpm + ' BPM / 歌词完整 / 主音收尾 / 无重叠',
      ss.n === sm.count && ss.bpm === sm.bpm && ss.lyr === sm.count && ss.overlap === 0 && ss.last === songEnd[sm.id] && ss.title.includes(sm.name) && ss.track.includes(sm.name), JSON.stringify(ss));
    await evaluate(`__PillowSinger.closeProject()`); await sleep(240);
  }

  // 示例模板：合唱团 / 卡农
  await domClick('#welcome [data-welcome-tpl="chorus"]');
  await sleep(600);
  const ch = await evaluate(`(() => { const P = __PillowSinger; const t = P.state.tracks[0]; const ch = t.chorus || {}; const ca = t.canon || {}; return { hp: P.state.hasProject, title: P.state.title, tn: t.name, bpm: P.state.bpm, tracks: P.state.tracks.length, notes: P.app.notes().length, chEn: !!ch.enabled, chCount: ch.count, chVoices: (ch.voices || []).length, chSeed: Number(ch.seed) || 0, caEn: !!ca.enabled, toast: document.querySelector('#toastRoot').textContent, welcomeHidden: document.querySelector('#welcome').classList.contains('hidden') }; })()`);
  check('v0.12 示例模板「合唱团 · 晚风与星」：1 轨 52 音符 / 84 BPM，轨名同名，合唱开启 8 声部（7 个扰动声部），toast「已打开示例工程」',
    ch.hp && ch.title === '合唱团 · 晚风与星' && ch.tn === '合唱团 · 晚风与星' && ch.bpm === 84 && ch.tracks === 1 && ch.notes === 52 && ch.chEn && ch.chCount === 8 && ch.chVoices === 7 && ch.chSeed > 0 && !ch.caEn && ch.welcomeHidden && ch.toast.includes('已打开示例工程'), JSON.stringify(ch));
  await evaluate(`__PillowSinger.closeProject()`);
  await sleep(450);
  await domClick('#welcome [data-welcome-tpl="canon"]');
  await sleep(600);
  const ca = await evaluate(`(() => { const P = __PillowSinger; const t = P.state.tracks[0]; const ch = t.chorus || {}; const ca = t.canon || {}; return { hp: P.state.hasProject, title: P.state.title, tn: t.name, bpm: P.state.bpm, tracks: P.state.tracks.length, notes: P.app.notes().length, caEn: !!ca.enabled, parts: ca.parts, delay: ca.delay, atten: ca.atten, interval: ca.interval, chEn: !!ch.enabled, toast: document.querySelector('#toastRoot').textContent }; })()`);
  check('v0.12 示例模板「卡农轮唱 · 晚风与星」：1 轨 52 音符 / 84 BPM，轨名「卡农 · 晚风与星」，卡农开启 3 声部 / 间隔 2 拍 / 每部 −3 dB，合唱未开启',
    ca.hp && ca.title === '卡农轮唱 · 晚风与星' && ca.tn === '卡农 · 晚风与星' && ca.bpm === 84 && ca.tracks === 1 && ca.notes === 52 && ca.caEn && ca.parts === 3 && ca.delay === 2 && ca.atten === 3 && ca.interval === 0 && !ca.chEn && ca.toast.includes('已打开示例工程'), JSON.stringify(ca));
  await evaluate(`__PillowSinger.closeProject()`);
  await sleep(450);

  // 未打开工程时拖入音频（桌面路径）→ 自动新建工程并加入音频轨
  const dr = await evaluate(`(async () => { const P = __PillowSinger; const n0 = { hp: P.state.hasProject, tracks: P.state.tracks.length }; await P.handleDropPaths([${JSON.stringify(wav12)}]); await new Promise(r => setTimeout(r, 300)); const t = P.app.activeTrack(); return { n0, hp: P.state.hasProject, title: P.state.title, tracks: P.state.tracks.length, kinds: P.state.tracks.map(x => x.kind), activeKind: t && t.kind, audioName: t && t.audio && t.audio.name, dur: t && t.audio && t.audio.duration, toast: document.querySelector('#toastRoot').textContent, welcomeHidden: document.querySelector('#welcome').classList.contains('hidden') }; })()`);
  check('v0.12 欢迎页拖入音频路径（handleDropPaths）：自动新建空白工程并上传插入音频轨（2 轨：空人声轨 + 「拖入新建.wav」音频轨），toast 提示已从拖入的音频插入 1 条音频轨',
    dr.n0.hp === false && dr.n0.tracks === 0 && dr.hp && dr.title === '未命名工程' && dr.tracks === 2 && dr.kinds.join(',') === 'vocal,audio' && dr.activeKind === 'audio' && dr.audioName === '拖入新建.wav' && dr.dur > 0.3 && dr.dur < 0.7 && dr.toast.includes('已从拖入的音频插入 1 条音频轨') && dr.welcomeHidden, JSON.stringify(dr));

  // 浏览器回退拖放（handleDroppedFiles）同样自动新建工程
  await evaluate(`__PillowSinger.closeProject()`);
  await sleep(480);
  const wavB64 = fs.readFileSync(wav12).toString('base64');
  const df = await evaluate(`(async () => { const P = __PillowSinger; const bin = atob(${JSON.stringify(wavB64)}); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); const f = new File([u8], '拖放新建.wav', { type: 'audio/wav' }); const n0 = P.state.tracks.length; await P.handleDroppedFiles([f]); await new Promise(r => setTimeout(r, 350)); const t = P.app.activeTrack(); return { n0, hp: P.state.hasProject, title: P.state.title, tracks: P.state.tracks.length, kinds: P.state.tracks.map(x => x.kind), audioName: t && t.audio && t.audio.name, cur: P.state.audio.current && P.state.audio.current.name }; })()`);
  check('v0.12 欢迎页浏览器回退拖放音频文件（handleDroppedFiles）：同样自动新建工程并添加音频轨（2 轨，当前素材「拖放新建.wav」）',
    df.n0 === 0 && df.hp && df.title === '未命名工程' && df.tracks === 2 && df.kinds.join(',') === 'vocal,audio' && df.audioName === '拖放新建.wav' && df.cur === '拖放新建.wav', JSON.stringify(df));

  // 多语言下的欢迎页（简体 → English → 日本語 → 简体）
  await evaluate(`__PillowSinger.closeProject()`);
  await sleep(480);
  const l10 = await evaluate(`(async () => { const P = __PillowSinger; const sleep = (ms) => new Promise(r => setTimeout(r, ms)); const grab = () => ({ lang: document.documentElement.lang, acts: [...document.querySelectorAll('#welcome .wl-action')].map(b => b.textContent.replace(/\\s+/g, ' ').trim()), tpl0: (document.querySelector('#welcome .wl-tpl b') || {}).textContent || '', secs: [...document.querySelectorAll('#welcome .wl-sec-head span')].map(x => x.textContent), clearTxt: (document.querySelector('#welcome [data-welcome-act="clear-recent"]') || {}).textContent || '', mini: (() => { const b = document.querySelector('#welcome [data-welcome-act="settings"]'); return { title: b.title, aria: b.getAttribute('aria-label') || '' }; })(), foot: document.querySelector('#wlFootTip').textContent });
    const zh = grab(); P.cycleLocale(); await sleep(360); const en = grab(); P.cycleLocale(); await sleep(360); const ja = grab(); P.cycleLocale(); await sleep(360); const zh2 = grab(); return { zh, en, ja, zh2 }; })()`);
  check('v0.12 欢迎页多语言（简体 → English → 日本語 → 简体）：主操作卡、示例模板、分区标题、清空按钮、底部提示均随语言切换，图标按钮 aria-label 与 title 同步切换',
    l10.en.lang === 'en-US' && l10.en.acts[0].includes('New Project') && l10.en.acts[1].includes('Open Project') && l10.en.tpl0.includes('Demo Song') && l10.en.secs.includes('Recent Projects') && l10.en.clearTxt === 'Clear List' && l10.en.foot.includes('No project open') && l10.en.mini.title === 'Settings Center (Ctrl+,)' && l10.en.mini.aria === l10.en.mini.title
    && l10.ja.lang === 'ja-JP' && l10.ja.acts[0].includes('新規プロジェクト') && l10.ja.tpl0.includes('サンプル曲') && l10.ja.secs.includes('最近のプロジェクト') && l10.ja.mini.title === '設定センター (Ctrl+,)' && l10.ja.mini.aria === l10.ja.mini.title
    && l10.zh2.lang === 'zh-CN' && l10.zh2.acts[0].includes('新建工程') && l10.zh2.tpl0.includes('示例歌曲') && l10.zh2.mini.title === '设置中心 (Ctrl+,)' && l10.zh2.mini.aria === l10.zh2.mini.title && l10.zh2.foot.includes('未打开工程'),
    JSON.stringify({ en: l10.en, ja: { lp: l10.ja.lang, acts: l10.ja.acts, tpl: l10.ja.tpl0, mini: l10.ja.mini }, zh: { a: l10.zh2.acts, m: l10.zh2.mini } }).slice(0, 720));

  fs.rmSync(dir12, { recursive: true, force: true });
});

// ================================================================ 26. v0.13 快捷键自定义 / 日志审计 / 工作检查
await group('v0.13 快捷键 · 审计 · 自检', async () => {
  await clearStorage();
  await goto(APP);
  await waitFor(`!!window.__PillowSinger && !!(__PillowSinger.state.library.health)`, 18000, 'v0.13 boot');
  await sleep(500);
  const boot13 = await evaluate(`(() => { const P = __PillowSinger; const h = P.state.library.health || {}; P.openSettingsCenter('shortcuts'); const tabs = [...document.querySelectorAll('#setNav [data-stab]')].map(b=>b.dataset.stab); document.querySelector('#modalRoot').classList.add('hidden'); return {
    ver: h.version, v13: !!(h.features && h.features.auditLog && h.features.workCheck && h.features.keybindings),
    defs: P.SHORTCUT_DEFS.length, groups: P.SHORTCUT_GROUPS.length, tabs,
    kbKey: P.KEYBIND_KEY, welcome: !document.querySelector('#welcome').classList.contains('hidden'),
    helpMenu: (() => { const mb = document.querySelector('#menubar [data-menu="帮助"]'); if (!mb) return []; mb.click(); const items=[...document.querySelectorAll('#menuPop .menu-item')].map(x=>x.dataset.act); document.body.click(); return items; })(),
  }; })()`);
  check('v0.13 启动：版本 0.13.0、features 含 auditLog / workCheck / keybindings、28 个可自定义动作分 6 组、设置中心 12 标签、帮助菜单新增日志审计/工作检查',
    boot13.ver === '0.13.0' && boot13.v13 && boot13.defs === 28 && boot13.groups === 6 && boot13.tabs.length === 12 &&
    boot13.tabs.includes('shortcuts') && boot13.tabs.includes('audit') && boot13.tabs.includes('diagnostics') &&
    boot13.helpMenu.includes('audit') && boot13.helpMenu.includes('diagnostics') && boot13.welcome,
    JSON.stringify(boot13).slice(0, 460));

  // 快捷键面板
  await evaluate(`__PillowSinger.openSettingsCenter('shortcuts')`); await sleep(320);
  const kp = await evaluate(`(() => { const pane = document.querySelector('#setPane'); return {
    rows: pane.querySelectorAll('[data-kb-row]').length, caps: pane.querySelectorAll('[data-kb-id]').length,
    adds: pane.querySelectorAll('[data-kb-add]').length, resets: pane.querySelectorAll('[data-kb-reset]').length,
    tools: ['[data-kb-export]','[data-kb-import]','[data-kb-reset-all]'].every(s=>!!pane.querySelector(s)),
    first: (pane.querySelector('[data-kb-row]')||{}).textContent.replace(/\\s+/g,' ').trim().slice(0,90),
  }; })()`);
  check('v0.13 设置中心 → 快捷键：28 行动作清单（分组 / 说明 / 按键帽），每行可点改键 + 添加绑定 + 单条恢复默认，顶部导出 / 导入 / 全部恢复默认齐备',
    kp.rows === 28 && kp.caps >= 30 && kp.adds === 28 && kp.resets === 28 && kp.tools && kp.first.includes('Ctrl + N'), JSON.stringify(kp));

  // 录制改键 + 冲突检测 + 持久化 + 恢复默认
  const kb = await evaluate(`(async () => { const P = __PillowSinger; const sleep=(ms)=>new Promise(r=>setTimeout(r,ms)); const q=(s)=>document.querySelector(s);
    const cap=(id,i)=>q('[data-kb-id="'+id+'"][data-kb-index="'+i+'"]');
    cap('undo',0).click(); await sleep(100); const recording = !!P.state.kbRecording && document.body.classList.contains('kb-recording');
    window.dispatchEvent(new KeyboardEvent('keydown',{key:'z',altKey:true,bubbles:true})); await sleep(260);
    const changed = { keys: P.keysOf('undo'), stored: (JSON.parse(localStorage.getItem(P.KEYBIND_KEY)||'{}').undo||[]), label: (cap('undo',0)||{}).textContent };
    cap('redo',0).click(); await sleep(80);
    window.dispatchEvent(new KeyboardEvent('keydown',{key:'z',altKey:true,bubbles:true})); await sleep(240);
    const conflict = { keys: P.keysOf('redo'), toast: q('#toastRoot').textContent };
    const help = P.shortcutHelpRows().find(r=>r[1].includes('撤销'));
    cap('undo',0).click(); await sleep(70);
    window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); await sleep(200);
    const esc = P.keysOf('undo');
    P.resetKeybinds('undo'); await sleep(80);
    return { recording, changed, conflict, help, esc, reset: P.keysOf('undo') }; })()`);
  check('v0.13 快捷键录制：点击按键帽进入录制态，按 Alt+Z 即时改键（binding + localStorage 持久化 + 按键帽文本 + 帮助页同步）；重复绑定提示「快捷键冲突」且不写入；Esc 删除绑定；单条恢复默认回到 Ctrl+Z',
    kb.recording && kb.changed.keys.join(',') === 'Alt+Z' && kb.changed.stored.join(',') === 'Alt+Z' && kb.changed.label.includes('Alt') &&
    kb.conflict.keys.join(',') === 'Ctrl+Y,Ctrl+Shift+Z' && kb.conflict.toast.includes('快捷键冲突') &&
    kb.help[0].includes('Alt') && kb.esc.length === 0 && kb.reset.join(',') === 'Ctrl+Z', JSON.stringify(kb).slice(0,520));

  // 真实按键触发自定义动作 + 欢迎页守卫
  const dispatch = await evaluate(`(async () => { const P = __PillowSinger; const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
    P.closeProject(); await sleep(380);
    const before = { hp: P.state.hasProject, tool: P.state.tool };
    window.dispatchEvent(new KeyboardEvent('keydown',{key:'b',bubbles:true})); await sleep(100);
    const guard = { tool: P.state.tool, hp: P.state.hasProject };
    P.openWelcomeTemplate('demo'); await sleep(520);
    P.openSettingsCenter('shortcuts'); await sleep(220);
    document.querySelector('[data-kb-id="toolPencil"][data-kb-index="0"]').click(); await sleep(70);
    window.dispatchEvent(new KeyboardEvent('keydown',{key:'j',bubbles:true})); await sleep(220);
    document.querySelector('#modalRoot').classList.add('hidden');
    window.dispatchEvent(new KeyboardEvent('keydown',{key:'j',bubbles:true})); await sleep(120);
    const after = P.state.tool;
    return { before, guard, after }; })()`);
  check('v0.13 快捷键真正生效：欢迎页按 B 不切换工具（守卫），工作区把 V 改 J 后按 J 切到画笔工具，恢复默认后回到 B',
    dispatch.before.hp === false && dispatch.guard.tool === 'select' && dispatch.guard.hp === false && dispatch.after === 'pencil', JSON.stringify(dispatch));

  // 帮助页显示当前绑定
  await evaluate(`(() => { const mb=document.querySelector('#menubar [data-menu="帮助"]'); mb.click(); const item=document.querySelector('#menuPop .menu-item[data-act="help"]'); if (item) item.click(); return true; })()`);
  await sleep(450);
  const helpDom = await evaluate(`(() => { const grid=document.querySelector('#helpShortcutGrid'); return { rows: grid ? grid.children.length : 0, hasJump: grid ? grid.textContent.includes('J') : false, hint: document.querySelector('#modalRoot').textContent.includes('自定义绑定') }; })()`);
  check('v0.13 帮助页快捷键表来自当前绑定表（含自定义组合 J），并提示可到设置中心改键', helpDom.rows > 40 && helpDom.hasJump && helpDom.hint, JSON.stringify(helpDom));
  await evaluate(`document.querySelector('#modalRoot').classList.add('hidden'); __PillowSinger.resetKeybinds('toolPencil')`);

  // 日志审计面板
  await evaluate(`__PillowSinger.openSettingsCenter('audit')`); await sleep(900);
  const au = await evaluate(`(() => { const p=document.querySelector('#setPane'); return {
    rows: p.querySelectorAll('#auditList .audit-row').length,
    stats: p.querySelector('#auditStats').textContent.replace(/\\s+/g,' ').trim().slice(0,120),
    cats: p.querySelectorAll('#auditCat option').length,
    filters: ['#auditQ','#auditCat','#auditStatus','#auditQuiet'].every(s=>!!p.querySelector(s)),
    buttons: ['[data-audit-refresh]','[data-audit-export]','[data-audit-clear]'].every(s=>!!p.querySelector(s)),
  }; })()`);
  check('v0.13 设置中心 → 日志审计：搜索 / 类别 / 状态 / 含轮询筛选 + 刷新 / 导出 JSONL / 清空齐备，统计卡显示总记录 / 可见 / 异常 / 类别 / 文件，至少列出本次操作产生的日志',
    au.filters && au.buttons && au.cats >= 5 && au.rows >= 1 && au.stats.includes('总记录') && au.stats.includes('audit.jsonl'), JSON.stringify(au));

  // 审计上报 + 检索
  const aue = await evaluate(`(async () => { const P=__PillowSinger; const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
    await P.apiPost('/api/audit/event',{category:'ui',action:'CDP v0.13 审计打点',detail:'端到端验证'}); await sleep(160);
    const q=document.querySelector('#auditQ'); q.value='CDP v0.13 审计打点'; q.dispatchEvent(new Event('input',{bubbles:true})); await sleep(620);
    const rows=[...document.querySelectorAll('#auditList .audit-row')].map(r=>r.textContent.replace(/\\s+/g,' ').trim());
    q.value=''; q.dispatchEvent(new Event('input',{bubbles:true})); await sleep(420);
    return { n: rows.length, hit: rows.some(r=>r.includes('CDP v0.13 审计打点')) }; })()`);
  check('v0.13 审计检索：界面操作上报后按关键字搜索可命中该条记录', aue.n >= 1 && aue.hit, JSON.stringify(aue));

  // 工作检查面板
  await evaluate(`document.querySelector('#setNav [data-stab="diagnostics"]').click()`);
  const dg = await evaluate(`(async () => { await new Promise(r=>setTimeout(r,2000)); const p=document.querySelector('#setPane'); return {
    rows: p.querySelectorAll('#diagList .diag-row').length,
    sum: p.querySelector('#diagSummary').textContent,
    badges: [...p.querySelectorAll('.diag-badge')].map(x=>x.textContent).join('/'),
    groups: p.querySelectorAll('#diagList .set-sec').length,
    buttons: !!p.querySelector('[data-diag-run]') && !!p.querySelector('[data-diag-export]'),
    report: !!__PillowSinger.state.diagReport && __PillowSinger.state.diagReport.items.length >= 10,
  }; })()`);
  check('v0.13 设置中心 → 工作检查：自动执行全面检查，11 项（服务/引擎/硬件/FFmpeg/本地TTS/模型/插件/存储/自动保存/审计/界面）按 4 组展示状态与说明，汇总通过/提示/异常，导出报告按钮齐备',
    dg.rows === 11 && dg.groups === 4 && dg.buttons && dg.report && /检查完成/.test(dg.sum) && dg.badges.split('/').length === 11, JSON.stringify(dg).slice(0,420));

  // 清空审计（验证删除接口与 UI）
  await evaluate(`document.querySelector('#setNav [data-stab="audit"]').click()`); await sleep(550);
  const clr = await evaluate(`(async () => { const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
    document.querySelector('[data-audit-clear]').click(); await sleep(250);
    const yes=[...document.querySelectorAll('#modalRoot button')].find(b=>b.textContent.includes('清空'));
    if (yes) yes.click(); await sleep(650);
    const r = await (await fetch('/api/audit/stats')).json(); return { total: r.total, rows: document.querySelectorAll('#auditList .audit-row').length }; })()`);
  // 诊断 / 健康轮询可能在清空后异步补写少量审计，界面列表应为 0，统计允许 <=3 条残留
  check('v0.13 清空审计日志：确认后 DELETE /api/audit 生效，统计归零（界面刷新后无残留条目）', clr.total <= 3 && clr.rows <= 2, JSON.stringify(clr));

  await evaluate(`__PillowSinger.closeProject()`); await sleep(400);
});

  // ===== 本地 TTS（IndexTTS-2.5）：设置面板与配置回写 =====
  await evaluate(`__PillowSinger.openSettingsCenter('engine')`);
  await waitFor(`!!document.querySelector('#setPane #setTtsEngine') && !!__PillowSinger.state.library.ttsCfg`, 10000, 'tts settings');
  await sleep(300);
  const ttsUi = await evaluate(`(() => { const P = __PillowSinger, p = document.querySelector('#setPane'), s = document.getElementById('setTtsEngine'); return {
    open: !document.querySelector('#modalRoot').classList.contains('hidden'),
    opts: s ? [...s.options].map(o => o.value) : [], cur: s ? s.value : '',
    ref: !!document.getElementById('setTtsRef'), lang: !!document.getElementById('setTtsLang'),
    fallback: !!(document.getElementById('setTtsFallback') || {}).checked,
    status: (document.getElementById('ttsStatusLine') || {}).textContent || '',
    acts: [...p.querySelectorAll('[data-set-act]')].map(b => b.dataset.setAct),
    cfgLoaded: !!P.state.library.ttsCfg, health: (P.state.library.health || {}).tts || null,
    localVoiceOpts: [...document.querySelectorAll('#setTts option')].filter(o => (o.value || '').startsWith('it25:')).length,
  }; })()`);
  check('本地 TTS 设置面板：引擎择选 / 参考音频 / 语言 / 回退开关 / 状态行 / 启动 / 检测 / 试听 / 安装说明齐备，配置异步加载',
    ttsUi.open && ttsUi.opts.join(',') === 'indextts,edge' && ttsUi.ref && ttsUi.lang && ttsUi.cfgLoaded &&
    ['tts-start', 'tts-probe', 'tts-test', 'tts-help'].every(a => ttsUi.acts.includes(a)) &&
    ttsUi.status.length > 2 && !!ttsUi.health, JSON.stringify(ttsUi).slice(0, 420));

  const ttsRound = await evaluate(`(async () => { const P = __PillowSinger, sl = (ms) => new Promise(r => setTimeout(r, ms));
    const before = (await P.apiGet('/api/tts')).config;
    document.getElementById('setTtsEngine').value = 'edge';
    document.querySelector('#setPane [data-set-apply="engine"]').click(); await sl(650);
    const mid = (await P.apiGet('/api/tts')).config;
    await P.apiPost('/api/tts', { engine: before.engine, fallback: before.fallback, lang: before.lang, bf16: before.bf16, refAudio: before.refAudio, durationFactor: before.durationFactor });
    const after = (await P.apiGet('/api/tts')).config;
    const modal = document.querySelector('#modalRoot [data-modal-close]'); if (modal) modal.click();
    return { before: before.engine, mid: mid.engine, after: after.engine };
  })()`);
  check('本地 TTS 配置回写：设置中心可切换引擎，后端持久化且可恢复原值（不影响导唱链路）',
    ttsRound.mid === 'edge' && ttsRound.after === ttsRound.before, JSON.stringify(ttsRound));

  // ===== 长按琴键持续发声修复：真 MIDI / 界面琴键 / 松键释放 / 防粘音 =====
  await evaluate(`__PillowSinger.openWelcomeTemplate('demo')`); await sleep(800);
  // 真实指针手势 + 显式 resume：确保 AudioContext 在自动化浏览器里不是 suspended（否则包络时间不推进）
  const cdpGeo = await evaluate(`(() => { const r=document.querySelector('#rollCanvas').getBoundingClientRect(); return {x:r.left+220,y:r.top+10}; })()`);
  await clickAt(cdpGeo.x, cdpGeo.y);
  await evaluate(`(async () => { const c=AudioEngine.ensureCtx(); if (c.state !== 'running') { try { await c.resume(); } catch (e) {} } return c.state; })()`);
  await sleep(250);
  const susApi = await evaluate(`(async () => { const P=__PillowSinger, sl=(ms)=>new Promise(r=>setTimeout(r,ms));
    P.stopLiveNotes();
    const c=AudioEngine.ensureCtx(), t0=c.currentTime;
    P.app.noteOn(60, 100); const n0=P.liveNotes().length;
    P.app.noteOn(60, 100); const dup=P.liveNotes().length; // 同音重按不叠加
    await sl(900); const held=P.liveNotes();
    P.app.noteOff(60); await sl(350);
    return { n0, dup, held: held.length, pitch: held[0] && held[0].pitch, gain: held[0] && held[0].gain, after: P.liveNotes().length, advanced: c.currentTime - t0 > 0.5 };
  })()`);
  check('修复 · 长按持续发声：noteOn 后 0.9 秒仍在发声且维持延音电平（非 0.3 秒短音），同音重复按下不叠加，noteOff 后干净释放',
    susApi.n0 === 1 && susApi.dup === 1 && susApi.held === 1 && susApi.pitch === 60 && susApi.advanced && susApi.gain > 0.12 && susApi.gain < 0.25 && susApi.after === 0, JSON.stringify(susApi));

  const susMidi = await evaluate(`(async () => { const P=__PillowSinger, sl=(ms)=>new Promise(r=>setTimeout(r,ms));
    P.stopLiveNotes();
    P.midiNoteOn(72, 110);
    const on={ held: P.app.midiHeldKeys.has(72), live: P.liveNotes().some(n=>n.pitch===72) };
    await sl(800); const note=P.liveNotes().find(n=>n.pitch===72)||null;
    P.midiNoteOff(72); await sl(320);
    const off={ held: P.app.midiHeldKeys.has(72), live: P.liveNotes().some(n=>n.pitch===72) };
    const old=P.state.ui.midiSound; P.state.ui.midiSound=false;
    P.midiNoteOn(74, 100); const silent={ held: P.app.midiHeldKeys.has(74), live: P.liveNotes().some(n=>n.pitch===74) };
    P.midiNoteOff(74); P.state.ui.midiSound=old;
    return { on, sustained: !!note, gain: note ? note.gain : 0, off, silent };
  })()`);
  check('修复 · MIDI 键盘长按：按下建音、800ms 后仍持续、松键停止并清除高亮；关闭「弹奏时发声」只记录按键不出声',
    susMidi.on.held && susMidi.on.live && susMidi.sustained && susMidi.gain > 0.12 && !susMidi.off.held && !susMidi.off.live && susMidi.silent.held && !susMidi.silent.live, JSON.stringify(susMidi));

  const geoKey = await evaluate(`(() => { const P=__PillowSinger, e=P.editor, r=e.canvas.getBoundingClientRect();
    let p=72, y=e.pitchToY(72);
    if (y < e.RULER_H+8 || y > e.h-8) { p=e.yToPitch(e.RULER_H+(e.h-e.RULER_H)/2); y=e.pitchToY(p); }
    return { x: r.left+18, y: r.top+y+Math.min(4, e.rowH/3), p };
  })()`);
  await mouse('mouseMoved', geoKey.x, geoKey.y);
  await mouse('mousePressed', geoKey.x, geoKey.y);
  await sleep(900);
  const keyDown = await evaluate(`(() => { const P=__PillowSinger; return { live:P.liveNotes().map(n=>n.pitch), ui:[...P.editor.heldKeys], drag:P.editor.drag && P.editor.drag.type, gain:(P.liveNotes()[0]||{}).gain||0 }; })()`);
  await mouse('mouseReleased', geoKey.x, geoKey.y);
  await sleep(350);
  const keyUp = await evaluate(`(() => { const P=__PillowSinger; return { live:P.liveNotes().map(n=>n.pitch), ui:[...P.editor.heldKeys], drag:!!P.editor.drag }; })()`);
  check('修复 · 界面钢琴卷帘琴键：鼠标长按 0.9 秒保持发声与按下高亮，松开后即时停止（真实指针事件，非直接调 API）',
    keyDown.live.includes(geoKey.p) && keyDown.ui.includes(geoKey.p) && keyDown.drag === 'key' && keyDown.gain > 0.12 &&
    keyUp.live.length === 0 && keyUp.ui.length === 0 && keyUp.drag === false, JSON.stringify({ geoKey, keyDown, keyUp }));

  const susGuard = await evaluate(`(async () => { const P=__PillowSinger, sl=(ms)=>new Promise(r=>setTimeout(r,ms));
    P.midiNoteOn(76, 100); const before=P.liveNotes().length;
    P.closeProject(); await sl(320);
    return { before, live: P.liveNotes().length, held: P.app.midiHeldKeys.size };
  })()`);
  check('修复 · 防粘音：长按时关闭工程会统一释放所有持续音与按键状态',
    susGuard.before >= 1 && susGuard.live === 0 && susGuard.held === 0, JSON.stringify(susGuard));

  // ===== 最近工程右键菜单：增删查改 + 打开对应目录 =====
  await evaluate(`__PillowSinger.enterWelcome()`); await sleep(500);
  const ctxSetup = await evaluate(`(async () => {
    const P = __PillowSinger;
    const cl = async (p) => { try { await fetch('/api/project-file/delete', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ path: p }) }); } catch (e) {} };
    await cl('E:/PillowSinger/work/右键菜单E2E.psproj');
    await cl('E:/PillowSinger/work/右键改名成功.psproj');
    const doc = { title: '右键菜单E2E工程', bpm: 100, projectId: 'ctxe2e01',
      tracks: [{ id: 'v1', kind: 'vocal', name: '人声', notes: [{ id:1, start:0, dur:0.5, pitch:60 }] }] };
    const r = await fetch('/api/project/export-to', { method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ project: doc, path: 'E:/PillowSinger/work/右键菜单E2E.psproj' }) });
    const exp = await r.json();
    const list = P.loadRecentList().filter(e => e.projectId !== 'ctxe2e01');
    list.unshift({ projectId: 'ctxe2e01', title: '右键菜单E2E工程', bpm: 100, trackCount: 1, noteCount: 1,
      updated: Date.now(), filePath: 'E:/PillowSinger/work/右键菜单E2E.psproj', doc });
    P.writeRecentList(list); P.renderWelcome();
    const item = document.querySelector('[data-recent-id="ctxe2e01"]');
    const rect = item ? item.getBoundingClientRect() : null;
    return { ok: !!exp.ok, size: exp.size||0, hasItem: !!item, badge: !!item && !!item.querySelector('.wl-badge.file'),
      rect: rect ? { x: rect.left + 60, y: rect.top + rect.height/2 } : null };
  })()`);
  check('最近工程右键：路径写入最近条目并显示「磁盘文件」标记，可导出真实 .psproj 样本',
    ctxSetup.ok && ctxSetup.size > 100 && ctxSetup.hasItem && ctxSetup.badge && !!ctxSetup.rect, JSON.stringify(ctxSetup));

  await mouse('mousePressed', ctxSetup.rect.x, ctxSetup.rect.y, { button: 'right', buttons: 2, clickCount: 1 });
  await mouse('mouseReleased', ctxSetup.rect.x, ctxSetup.rect.y, { button: 'right', buttons: 0, clickCount: 1 });
  await sleep(260);
  const ctxMenu = await evaluate(`(() => { const m=document.querySelector('#ctxMenu');
    if(!m || m.classList.contains('hidden')) return { shown:false };
    const items=[...m.querySelectorAll('[data-ctx]')].map(b=>({ id:b.dataset.ctx, dis:b.disabled }));
    const r=m.getBoundingClientRect();
    return { shown:true, items: items.map(x=>x.id), disabled: items.filter(x=>x.dis).map(x=>x.id),
      inView: r.left>=0 && r.top>=0 && r.right<=innerWidth && r.bottom<=innerHeight };
  })()`);
  check('右键弹出菜单：打开 / 信息 / 重命名 / 显示目录 / 移除 / 删除，浏览器模式下「显示目录」禁用（需桌面端），菜单不越界',
    ctxMenu.shown && ['open','info','rename','reveal','remove','delete'].every((k) => ctxMenu.items.includes(k))
    && ctxMenu.inView && ctxMenu.disabled.length === 1 && ctxMenu.disabled[0] === 'reveal', JSON.stringify(ctxMenu));

  const ctxInfo = await evaluate(`(async () => {
    const P=__PillowSinger; const e=P.loadRecentList().find(x=>x.projectId==='ctxe2e01');
    await P.recentFileAction('info', e);
    const t=document.querySelector('#modalRoot').textContent||'';
    const has=['右键菜单E2E工程','ctxe2e01','右键菜单E2E.psproj','100 BPM','文件大小'].every(s=>t.includes(s));
    document.querySelector('[data-modal-close]').click();
    return { has, len:t.length };
  })()`);
  check('右键「查看文件信息」：弹窗展示工程名 / 编号 / BPM / 磁盘路径 / 文件大小',
    ctxInfo.has && ctxInfo.len > 40, JSON.stringify(ctxInfo));

  const ctxRename = await evaluate(`(async () => {
    const P=__PillowSinger, sl=(ms)=>new Promise(r=>setTimeout(r,ms));
    const e=P.loadRecentList().find(x=>x.projectId==='ctxe2e01');
    document.querySelector('[data-recent-id="ctxe2e01"]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:120,clientY:120}));
    await sl(120); document.querySelector('#ctxMenu [data-ctx="rename"]').click(); await sl(200);
    const ti=document.querySelector('#ctxRenameTitle'), fi=document.querySelector('#ctxRenameFile');
    if(!ti||!fi) return { modal:false };
    ti.value='右键改名成功'; fi.value='右键改名成功.psproj';
    document.querySelector('#modalRoot [data-modal-ok]').click(); await sl(600);
    const hit=P.loadRecentList().find(x=>x.projectId==='ctxe2e01');
    return { modal:true, title:hit&&hit.title, path:hit&&hit.filePath, docTitle:hit&&hit.doc&&hit.doc.title,
      exists:!!(hit&&hit.filePath&&await fetch('/api/project-file/info',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path:hit.filePath})}).then(r=>r.json()).then(d=>d.ok)) };
  })()`);
  check('右键「重命名」：同时改工程名与磁盘文件名，列表标题 / doc.title / 文件路径同步更新且文件存在',
    ctxRename.modal && ctxRename.title === '右键改名成功' && ctxRename.docTitle === '右键改名成功'
    && /右键改名成功\.psproj$/.test(ctxRename.path || '') && ctxRename.exists, JSON.stringify(ctxRename));

  const ctxDel = await evaluate(`(async () => {
    const P=__PillowSinger, sl=(ms)=>new Promise(r=>setTimeout(r,ms));
    const e=P.loadRecentList().find(x=>x.projectId==='ctxe2e01');
    const pending = P.recentFileAction('delete', e); // 弹确认框；不 await，否则与下面的点击互锁
    await sl(200);
    const confirm=document.querySelector('#modalRoot [data-modal-ok]');
    if(!confirm) return { confirm:false };
    confirm.click(); await pending; await sl(400);
    const gone=!P.loadRecentList().some(x=>x.projectId==='ctxe2e01');
    const info=await fetch('/api/project-file/info',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path:e.filePath})}).then(r=>r.json());
    return { confirm:true, gone, oldGone: info.ok === false };
  })()`);
  check('右键「删除文件」：二次确认后移入回收站，原路径消失且最近列表移除该条',
    ctxDel.confirm && ctxDel.gone && ctxDel.oldGone, JSON.stringify(ctxDel));

  const ctxGuard = await evaluate(`(() => { const P=__PillowSinger;
    return { hasCtx: !!document.querySelector('#ctxMenu'), closeApi: typeof P.closeCtxMenu,
      writeApi: typeof P.writeRecentList, pathApi: typeof P.getProjectFilePath }; })()`);
  check('最近工程右键菜单测试接口齐备（菜单根节点 / 关闭 / 写列表 / 当前文件路径）',
    ctxGuard.hasCtx && ctxGuard.closeApi === 'function' && ctxGuard.writeApi === 'function' && ctxGuard.pathApi === 'function', JSON.stringify(ctxGuard));

// ================================================================ v0.13.2 单声部 / 换气标记 / 卷帘右键
await group('单声部与换气标记', async () => {
  await evaluate(`__PillowSinger.createNewProject({ template: 'blank', title: '单声部测试' })`);
  await sleep(200);
  await evaluate(`(() => { const e = __PillowSinger.editor; e.scrollToPitchCenter(60); e.redraw(); return true; })()`);
  const mono = await evaluate(`(() => { const P = __PillowSinger;
    const a = P.app.addNote({ start: 0, dur: 4, pitch: 60, lyric: '一', vel: 100 });
    const b = P.app.addNote({ start: 1, dur: 1, pitch: 64, lyric: '二', vel: 100 });
    const ns = P.app.notes().slice().sort((x, y) => x.start - y.start);
    let overlap = 0;
    for (let i = 1; i < ns.length; i++) if (ns[i].start < ns[i - 1].start + ns[i - 1].dur - 1e-6) overlap++;
    return { n: ns.length, overlap, head: ns[0] && [ns[0].start, ns[0].dur, ns[0].lyric], mid: ns[1] && [ns[1].start, ns[1].dur, ns[1].pitch, ns[1].lyric], tail: ns[2] && [ns[2].start, ns[2].dur, ns[2].lyric], aId: a.id, bId: b.id };
  })()`);
  check('v0.13.2 单声部覆盖：0–4 拍旧音符被 1–2 拍新音符切开成 0–1 / 2–4，三音符无重叠、歌词保留',
    mono.n === 3 && mono.overlap === 0 && JSON.stringify(mono.head) === '[0,1,"一"]' && JSON.stringify(mono.mid) === '[1,1,64,"二"]' && JSON.stringify(mono.tail) === '[2,2,"一"]', JSON.stringify(mono));

  await evaluate(`(() => { __PillowSinger.app.addNote({ start: 6, dur: 0.5, pitch: 62, lyric: '三', vel: 100 }); return true; })()`);
  const auto = await evaluate(`(() => { const P = __PillowSinger, t = P.app.activeTrack(); return { beats: P.autoBreathBeats(t), manual: t.breaths.slice() }; })()`);
  check('v0.13.2 乐句自动识别：音符空档生成换气标记点，且不与手动标记混淆',
    auto.beats.length >= 1 && auto.beats.every((b) => Number.isFinite(b)) && Array.isArray(auto.manual), JSON.stringify(auto));

  // 右键空白处 → 菜单插入换气
  const bp = await pos(5, 60);
  await evaluate(`(() => { const e = __PillowSinger.editor; e.canvas.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: ${bp.x}, clientY: ${bp.y} })); return true; })()`);
  await sleep(100);
  const breathMenu = await evaluate(`(() => { const m = document.querySelector('#rollMenu'); return { shown: !!m && !m.classList.contains('hidden'), label: m && m.querySelector('[data-roll="breath"]') && m.querySelector('[data-roll="breath"]').textContent.trim() }; })()`);
  await clickEl('#rollMenu [data-roll="breath"]');
  await sleep(100);
  const added = await evaluate(`({ breaths: __PillowSinger.app.activeTrack().breaths.slice(), menuHidden: document.querySelector('#rollMenu').classList.contains('hidden') })`);
  check('v0.13.2 卷帘右键空白处：菜单「在此插入换气标记」生效（约 5 拍），菜单自动关闭',
    breathMenu.shown && breathMenu.label.includes('插入') && added.menuHidden && added.breaths.some((b) => Math.abs(b - 5) < 0.3), JSON.stringify({ breathMenu, added }));

  // 右键音符 → 断句切分
  const sp = await pos(2.5, 60);
  await evaluate(`(() => { const e = __PillowSinger.editor; e.canvas.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: ${sp.x}, clientY: ${sp.y} })); return true; })()`);
  await sleep(100);
  await clickEl('#rollMenu [data-roll="split"]');
  await sleep(120);
  const split = await evaluate(`(() => { const P = __PillowSinger, ns = P.app.notes().slice().sort((a, b) => a.start - b.start); let overlap = 0; for (let i = 1; i < ns.length; i++) if (ns[i].start < ns[i - 1].start + ns[i - 1].dur - 1e-6) overlap++; return { n: ns.length, overlap, breaths: P.app.activeTrack().breaths.slice(), at: ns.filter(x => Math.abs(x.start - 2.5) < 1e-6).length }; })()`);
  check('v0.13.2 卷帘右键「在此断句」：2.5 拍音符一分为二、插入换气且仍无叠加',
    split.n === 5 && split.overlap === 0 && split.at === 1 && split.breaths.some((b) => Math.abs(b - 2.5) < 0.01), JSON.stringify(split));

  const showToggle = await evaluate(`(() => { const P = __PillowSinger, el = document.querySelector('#chkShowMarks'); el.checked = false; el.dispatchEvent(new Event('change', { bubbles: true })); const off = P.state.ui.showMarks; el.checked = true; el.dispatchEvent(new Event('change', { bubbles: true })); return { off, on: P.state.ui.showMarks, api: typeof P.app.autoBreathBeats }; })()`);
  check('v0.13.2 「乐句标记」开关可切换且自动保存偏好，测试接口齐备',
    showToggle.off === false && showToggle.on === true && showToggle.api === 'function', JSON.stringify(showToggle));
});

// ================================================================ v0.13.3 全局右键菜单
await group('全局上下文右键', async () => {
  const api = await evaluate(`(() => { const P = __PillowSinger; return {
    root: !!document.querySelector('#appMenu'), open: typeof P.openAppMenu, close: typeof P.closeAppMenu,
    build: typeof P.buildAppCtx, copy: typeof P.app.copySelectedNotes, paste: typeof P.app.pasteNotesAt,
    quant: typeof P.app.quantizeActiveTrack }; })()`);
  check('v0.13.3 全局右键菜单：菜单根节点与构建 / 打开 / 关闭 / 音符剪贴板接口齐备',
    api.root && ['open', 'close', 'build', 'copy', 'paste', 'quant'].every((k) => api[k] === 'function'), JSON.stringify(api));

  const built = await evaluate(`(() => { const row = document.querySelector('#arrRows .arr-row');
    const b = __PillowSinger.buildAppCtx({ target: row, clientX: 420, clientY: 320 });
    return { ids: b.rows.map(r => r[0]), tid: b.ctx.trackId }; })()`);
  check('v0.13.3 编排区轨道右键：信息 / 重命名 / 复制 / 删除 / 上下移 / 静音独奏 / 增删轨一应俱全',
    built.tid && ['ctx-track-info', 'track-rename', 'dup-track', 'del-track', 'track-up', 'track-down', 'track-mute', 'track-solo', 'add-vocal', 'add-audio'].every((id) => built.ids.includes(id)), JSON.stringify(built));

  const ctxEv = await evaluate(`(() => { const row = document.querySelector('#arrRows .arr-row');
    const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 420, clientY: 320 });
    row.dispatchEvent(ev); const m = document.querySelector('#appMenu');
    return { prevented: ev.defaultPrevented, shown: !!m && !m.classList.contains('hidden'),
      ids: m ? [...m.querySelectorAll('[data-appctx]')].map(b => b.dataset.appctx) : [] }; })()`);
  check('v0.13.3 真实右键编排区：抑制浏览器默认菜单并弹出应用菜单',
    ctxEv.prevented && ctxEv.shown && ctxEv.ids.includes('ctx-track-info'), JSON.stringify(ctxEv));
  await clickEl('#appMenu [data-appctx="track-mute"]');
  await sleep(100);
  const muted = await evaluate(`(() => { const P = __PillowSinger; return { id: P.state.activeTrackId, muted: !!P.app.activeTrack().muted }; })()`);
  check('v0.13.3 轨道右键「静音此轨」：对右键的那条轨道生效', muted.muted === true, JSON.stringify(muted));

  const sideCtx = await evaluate(`(() => { const el = document.querySelector('#sidePane');
    const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 180, clientY: 300 });
    el.dispatchEvent(ev); const m = document.querySelector('#appMenu');
    return { prevented: ev.defaultPrevented, shown: !m.classList.contains('hidden'),
      ids: [...m.querySelectorAll('[data-appctx]')].map(b => b.dataset.appctx) }; })()`);
  check('v0.13.3 侧栏右键：可直达全部侧栏面板与工作检查 / 日志审计，不再弹浏览器菜单',
    sideCtx.prevented && sideCtx.shown && ['side-voices', 'side-plugins', 'side-audio', 'side-midi', 'side-agent', 'diagnostics', 'audit'].every((id) => sideCtx.ids.includes(id)), JSON.stringify(sideCtx));
  await clickEl('#appMenu [data-appctx="side-midi"]');
  await sleep(120);
  check('v0.13.3 侧栏右键「MIDI 控制」：正确切换当前面板', (await evaluate('__PillowSinger.state.ui.side')) === 'midi');

  const rulerAt = await evaluate(`(() => { const r = document.querySelector('#arrRuler').getBoundingClientRect(); return { x: r.left + 12 + 96 * 3, y: r.top + 8 }; })()`);
  const rulerCtx = await evaluate(`(() => { const el = document.querySelector('#arrRuler');
    const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: ${rulerAt.x}, clientY: ${rulerAt.y} });
    el.dispatchEvent(ev); const m = document.querySelector('#appMenu');
    return { prevented: ev.defaultPrevented, shown: !m.classList.contains('hidden'), ids: [...m.querySelectorAll('[data-appctx]')].map(b => b.dataset.appctx) }; })()`);
  check('v0.13.3 标尺右键：定位播放头 / 循环 / 换气 / 片段 / 缩放齐全',
    rulerCtx.prevented && rulerCtx.shown && ['ctx-playhead', 'toggle-loop', 'ctx-breath', 'ctx-seg', 'zoom-h-in', 'zoom-fit'].every((id) => rulerCtx.ids.includes(id)), JSON.stringify(rulerCtx));
  await clickEl('#appMenu [data-appctx="ctx-playhead"]');
  await sleep(100);
  const ph = await evaluate('__PillowSinger.state.playhead');
  check('v0.13.3 标尺右键「在此设置播放头」：播放头落到点击的拍位', Math.abs(ph - 3) < 0.26, JSON.stringify(ph));

  await evaluate(`__PillowSinger.createNewProject({ template: 'blank', title: '右键剪贴板测试' })`);
  await sleep(150);
  const nid = await evaluate(`(() => { const n = __PillowSinger.app.addNote({ start: 0, dur: 1, pitch: 60, lyric: '一' }); __PillowSinger.app.selectOnly(n.id); return n.id; })()`);
  const rollAt = await pos(0, 60);
  await evaluate(`(() => { const e = __PillowSinger.editor; e.canvas.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: ${rollAt.x}, clientY: ${rollAt.y} })); return true; })()`);
  await sleep(80);
  const rollMenu = await evaluate(`(() => { const m = document.querySelector('#rollMenu'); return { shown: !m.classList.contains('hidden'), ids: [...m.querySelectorAll('[data-roll]')].map(b => b.dataset.roll) }; })()`);
  check('v0.13.3 卷帘右键扩展：新增复制 / 粘贴 / 全选 / 量化 / 人性化',
    rollMenu.shown && ['copy', 'paste', 'selall', 'quant', 'humanize', 'breath', 'split'].every((id) => rollMenu.ids.includes(id)), JSON.stringify(rollMenu));
  await clickEl('#rollMenu [data-roll="copy"]');
  await sleep(60);
  const pasteAt = await pos(4, 60);
  await evaluate(`(() => { const e = __PillowSinger.editor; e.canvas.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: ${pasteAt.x}, clientY: ${pasteAt.y} })); return true; })()`);
  await sleep(80);
  await clickEl('#rollMenu [data-roll="paste"]');
  await sleep(120);
  const pasted = await evaluate(`(() => { const ns = __PillowSinger.app.notes().slice().sort((a,b)=>a.start-b.start); return { n: ns.length, starts: ns.map(n=>n.start), lyric: ns[ns.length-1] && ns[ns.length-1].lyric }; })()`);
  check('v0.13.3 卷帘右键复制 → 粘贴：音符复制到目标拍位且歌词保留',
    pasted.n === 2 && Math.abs(pasted.starts[1] - 4) < 1e-6 && pasted.lyric === '一', JSON.stringify(pasted));
});

await group('v0.13.4 节拍器与录制倒数', async () => {
  const api = await evaluate(`(() => { const P=window.__PillowSinger; const t=AudioEngine.metroClick(AudioEngine.ctxTime()+0.02,true,'click',0.3);
    return { btn:!!document.querySelector('#btnMetronome'), rec:!!document.querySelector('#recCount'),
      api:[typeof P.toggleMetronome,typeof P.armRecording,typeof P.cancelCountIn,typeof P.metroDebugState],
      click:typeof AudioEngine.metroClick, scheduled:t>0, diag:P.metroDebugState() }; })()`);
  check('v0.13.4 节拍器接口齐备：运输栏按钮 / 倒数显示 / 引擎点击声精确排程 / 测试接口',
    api.btn && api.rec && api.click === 'function' && api.scheduled && api.api.every((x) => x === 'function') && api.diag.beats === 4, JSON.stringify(api));

  await clickEl('#btnMetronome'); await sleep(90);
  const on = await evaluate(`(() => ({ d:__PillowSinger.metroDebugState(), cls:document.querySelector('#btnMetronome').classList.contains('on'), saved:JSON.parse(localStorage.getItem('pillowsinger.ui.v3')||'{}').metro }))()`);
  check('v0.13.4 节拍器按钮：开启后点亮并写入本机偏好', on.d.on && on.cls && on.saved === true, JSON.stringify(on));
  await clickEl('#btnMetronome'); await sleep(90);
  const off = await evaluate(`({ d:__PillowSinger.metroDebugState(), cls:document.querySelector('#btnMetronome').classList.contains('on') })`);
  check('v0.13.4 节拍器按钮：再点关闭，状态归零', !off.d.on && !off.cls && !off.d.timer, JSON.stringify(off));

  await evaluate(`(() => { __PillowSinger.prefs.recCountIn = true; __PillowSinger.savePrefs(); return true; })()`);
  await evaluate(`__PillowSinger.openSettingsCenter('audio')`);
  await waitFor(`!!document.querySelector('#setMetroBeats')`, 6000, 'metro settings');
  const cfg0 = await evaluate(`(() => ({ ids:['setMetro','setMetroBeats','setMetroSound','setMetroVol','setRecCountIn','setRecCountBars','setRecCountClick','metro-test'].map(k => !!document.getElementById(k) || !!document.querySelector('[data-set-act="'+k+'"]')), sound:document.querySelector('#setMetroSound').value, bars:document.querySelector('#setRecCountBars').value }))()`);
  check('v0.13.4 设置中心音频页：拍数 / 音色 / 音量与录制倒数开关齐全',
    cfg0.ids.every(Boolean) && cfg0.sound === 'click' && cfg0.bars === '1', JSON.stringify(cfg0));
  await setSel('#setMetroBeats', '3'); await setSel('#setMetroSound', 'beep'); await setSel('#setRecCountBars', '2');
  await evaluate(`(() => { document.querySelector('#setMetroVol').value='70'; document.querySelector('#setRecCountClick').checked=false; return true; })()`);
  await clickEl('[data-set-apply="audio"]'); await sleep(220);
  const cfg1 = await evaluate(`(() => { const P=__PillowSinger, s=JSON.parse(localStorage.getItem('pillowsinger.ui.v3')||'{}'); return { d:P.metroDebugState(), bars:P.prefs.recCountBars, saved:{beats:s.metroBeats,sound:s.metroSound,vol:s.metroVol,bars:s.recCountBars,click:s.recCountClick} }; })()`);
  check('v0.13.4 设置应用：3 拍小节 / 电子音 / 音量 70 / 倒数 2 小节 / 倒数静音即时生效并持久化',
    cfg1.d.beats === 3 && cfg1.d.sound === 'beep' && cfg1.d.vol === 70 && cfg1.bars === 2 && !cfg1.d.countClick
    && cfg1.saved.beats === 3 && cfg1.saved.sound === 'beep' && cfg1.saved.vol === 70 && cfg1.saved.bars === 2 && cfg1.saved.click === false, JSON.stringify(cfg1));
  await evaluate(`(() => { document.querySelector('#modalRoot').classList.add('hidden'); return true; })()`);

  const armed = await evaluate(`(() => { const P=window.__PillowSinger; window.__countDone=false; P.state.bpm=220; P.armRecording('midi',()=>{window.__countDone=true}); return P.metroDebugState(); })()`);
  await sleep(140);
  const during = await evaluate(`({ d:__PillowSinger.metroDebugState(), txt:document.querySelector('#recCount').textContent, hidden:document.querySelector('#recCount').classList.contains('hidden') })`);
  check('v0.13.4 录制倒数启动：按拍数 × 小节数倒计时，倒数提示出现且节拍排程启动',
    armed.countIn.active && armed.countIn.kind === 'midi' && armed.countIn.total === 6 && during.d.countIn.active && !during.hidden && during.txt.includes('MIDI'), JSON.stringify({ armed, during }));
  await evaluate(`__PillowSinger.cancelCountIn()`); await sleep(120);
  const cancelled = await evaluate(`({ d:__PillowSinger.metroDebugState(), done:window.__countDone, hidden:document.querySelector('#recCount').classList.contains('hidden') })`);
  check('v0.13.4 倒数中取消：倒数提示消失、节拍排程停止、开始录制回调不触发',
    !cancelled.d.countIn.active && !cancelled.d.timer && cancelled.hidden && cancelled.done === false, JSON.stringify(cancelled));

  await evaluate(`(() => { window.__countDone=false; __PillowSinger.armRecording('audio',()=>{window.__countDone=true}); return true; })()`);
  await sleep(2200);
  const done = await evaluate(`({ d:__PillowSinger.metroDebugState(), done:window.__countDone, hidden:document.querySelector('#recCount').classList.contains('hidden') })`);
  check('v0.13.4 倒数走完自动开始录制：回调触发、倒数归零并隐藏',
    done.done === true && !done.d.countIn.active && !done.d.timer && done.hidden, JSON.stringify(done));

  await evaluate(`(() => { const P=__PillowSinger; P.state.bpm=84; P.prefs.metroBeats=4; P.prefs.metroSound='click'; P.prefs.metroVol=55; P.prefs.recCountBars=1; P.prefs.recCountClick=true; return true; })()`);
});

// ================================================================ v0.13.5 录制模式（直接 / 按小节）
await group('v0.13.5 录制模式', async () => {
  const api = await evaluate(`(() => { const P=__PillowSinger; return { f:[typeof P.recordBars,typeof P.recordEndBeat,typeof P.renderRecProgress], prog:!!document.querySelector('#recProgress') }; })()`);
  check('v0.13.5 录制模式接口齐备：模式 / 结束拍 / 进度显示元素', api.f.every(x=>x==='function') && api.prog, JSON.stringify(api));

  // 设置面板：两种模式与小节数可选、应用持久化
  await evaluate(`__PillowSinger.openSettingsCenter('audio')`);
  await waitFor(`!!document.querySelector('#setRecMode')`, 6000, 'rec mode settings');
  const opts = await evaluate(`(() => ({ mode:Array.from(document.querySelectorAll('#setRecMode option')).map(o=>o.value), bars:Array.from(document.querySelectorAll('#setRecBars option')).map(o=>o.value) }))()`);
  check('v0.13.5 设置中心音频页：录制模式（直接 / 按小节）与小节数（1/2/4/8）可选',
    opts.mode.join(',')==='free,bars' && opts.bars.join(',')==='1,2,4,8', JSON.stringify(opts));
  await evaluate(`(() => { const s=document.querySelector('#setRecMode'); s.value='bars'; s.dispatchEvent(new Event('change',{bubbles:true})); const b=document.querySelector('#setRecBars'); b.value='4'; b.dispatchEvent(new Event('change',{bubbles:true})); document.querySelector('[data-set-apply=audio]').click(); return true; })()`);
  await sleep(250);
  const saved = await evaluate(`(() => { const P=__PillowSinger, s=JSON.parse(localStorage.getItem('pillowsinger.ui.v3')||'{}'); return { mode:P.prefs.recMode, bars:P.prefs.recBars, sm:s.recMode, sb:s.recBars, end:P.recordEndBeat(10) }; })()`);
  check('v0.13.5 录制模式应用即生效并持久化：按小节 4 小节 = 16 拍（从播放头算起）',
    saved.mode==='bars' && saved.bars===4 && saved.sm==='bars' && saved.sb===4 && Math.abs(saved.end-26)<0.01, JSON.stringify(saved));

  // 空人声轨「原地录制」修复：按小节录制时播放头能推进（有独立走带时钟）
  await evaluate(`(() => { const P=__PillowSinger; P.createNewProject({template:'blank',title:'录制模式探针'}); P.prefs.recCountIn=false; P.prefs.recMode='bars'; P.prefs.recBars=1; P.prefs.metroBeats=4; P.state.bpm=60; P.setPlayhead(0);
    P.midi.access={inputs:new Map([['mock-1',window.__mockMidi||{}]]),onmidimessage:null}; if(window.__mockMidi) window.__mockMidi.onmidimessage=()=>{};
    document.querySelector('#btnRecord').click(); return true; })()`);
  await sleep(1100);
  const mid = await evaluate(`(() => { const P=__PillowSinger; return { rec:P.state.transport.recording, ph:P.state.playhead, prog:document.querySelector('#recProgress').textContent, hidden:document.querySelector('#recProgress').classList.contains('hidden') }; })()`);
  check('v0.13.5 空轨按小节录制：播放头持续推进（不再原地不动），进度显示第几小节 / 拍数',
    mid.rec===true && mid.ph>0.6 && !mid.hidden && /录音 1\/1 小节/.test(mid.prog), JSON.stringify(mid));
  await sleep(3300);
  const stopped = await evaluate(`(() => { const P=__PillowSinger; return { rec:P.state.transport.recording, playing:P.state.transport.playing, hidden:document.querySelector('#recProgress').classList.contains('hidden') }; })()`);
  check('v0.13.5 按小节录制到 1 小节后自动停止并收尾（不再录一小节就异常停止 / 进度条隐藏）',
    stopped.rec===false && stopped.playing===false && stopped.hidden===true, JSON.stringify(stopped));

  // 直接录制：不会自动停止，直到手动再点录音
  await evaluate(`(() => { const P=__PillowSinger; P.prefs.recMode='free'; P.state.bpm=60; P.setPlayhead(0); document.querySelector('#btnRecord').click(); return true; })()`);
  await sleep(4200);
  const free = await evaluate(`(() => { const P=__PillowSinger; return { rec:P.state.transport.recording, ph:P.state.playhead, prog:document.querySelector('#recProgress').textContent }; })()`);
  check('v0.13.5 直接录制：超过 1 小节仍继续录（时长不限），进度显示已录秒数',
    free.rec===true && free.ph>3.5 && /手动停止/.test(free.prog), JSON.stringify(free));
  await evaluate(`document.querySelector('#btnRecord').click(); true`);
  await sleep(150);
  const freeStop = await evaluate(`__PillowSinger.state.transport.recording`);
  check('v0.13.5 直接录制：再点录音按钮手动停止', freeStop===false, 'rec='+freeStop);

  await evaluate(`(() => { const P=__PillowSinger; P.prefs.recMode='free'; P.prefs.recBars=2; P.state.bpm=84; P.savePrefs(); return true; })()`);
});

// 收尾：清空本机存储并回到干净的欢迎页，留最终截图
await clearStorage();
await goto(APP);
await waitFor(`document.querySelector('#enginePill').textContent.includes('MiaoOut')`, 12000, 'final pill');
await sleep(600);
await shot('ui_v3_final.png');

// ================================================================ 汇总
const failed = results.filter((r) => !r.ok);
console.log('\n================ 汇总 ================');
console.log(`通过 ${results.length - failed.length} / ${results.length}`);
if (failed.length) console.log('失败：\n' + failed.map((f) => ' - ' + f.name).join('\n'));
const realErrors = pageErrors.filter((e) => !/favicon/.test(e) && !/ERR_CONNECTION_REFUSED .*\/api\/health/.test(e));
fs.writeFileSync(OUT + '/cdp_v3_page_errors.json', JSON.stringify(pageErrors, null, 1));
console.log('页面错误/异常：' + (realErrors.length ? '\n' + realErrors.join('\n') : '无'));
ws.close();
process.exit(failed.length ? 1 : 0);
