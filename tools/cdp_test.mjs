// PillowSinger 前端端到端交互测试（通过 Chrome DevTools Protocol 驱动真实无头 Chrome）
// 用法：先启动 Chrome --headless=new --remote-debugging-port=9222 与 PillowSinger 服务，然后 node tools/cdp_test.mjs
import fs from 'node:fs';

const CDP = 'http://127.0.0.1:9222';
const APP = 'http://127.0.0.1:7865/';
const OUT = 'E:/PillowSinger/work';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
    throw new Error('eval error: ' + ((d.exception && d.exception.description) || d.text) + ' :: ' + expression.slice(0, 160));
  }
  return r.result.value;
}

// ---------------------------------------------------------------- input
async function mouse(type, x, y, opts = {}) {
  const p = { type, x, y, ...opts };
  if (type === 'mousePressed') { p.button = opts.button || 'left'; p.buttons = 1; p.clickCount = opts.clickCount || 1; }
  else if (type === 'mouseReleased') { p.button = opts.button || 'left'; p.buttons = 0; p.clickCount = opts.clickCount || 1; }
  else if (type === 'mouseMoved') { p.button = opts.button || 'none'; p.buttons = opts.buttons ?? 0; }
  await send('Input.dispatchMouseEvent', p);
}
async function clickAt(x, y, opts = {}) {
  await mouse('mouseMoved', x, y);
  await mouse('mousePressed', x, y, opts);
  await mouse('mouseReleased', x, y, opts);
  await sleep(70);
}
async function drag(x0, y0, x1, y1, steps = 8) {
  await mouse('mouseMoved', x0, y0);
  await mouse('mousePressed', x0, y0);
  for (let i = 1; i <= steps; i++) {
    await mouse('mouseMoved', x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, { button: 'left', buttons: 1 });
    await sleep(12);
  }
  await mouse('mouseReleased', x1, y1);
  await sleep(90);
}
async function clickEl(sel) {
  const r = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, disabled: !!el.disabled }; })()`);
  if (!r || r.w < 2 || r.h < 2) throw new Error('element not clickable: ' + sel + ' ' + JSON.stringify(r));
  if (r.disabled) throw new Error('element disabled: ' + sel);
  await clickAt(r.x, r.y);
  return r;
}
async function key(k, opts = {}) {
  const o = {
    key: k, code: opts.code || (k === ' ' ? 'Space' : k), bubbles: true, cancelable: true,
    ctrlKey: !!opts.ctrl, shiftKey: !!opts.shift, altKey: false, metaKey: false,
  };
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', ${JSON.stringify(o)})); true`);
  await sleep(80);
}
async function pos(beat, pitch, dyFrac = 0.5) {
  return evaluate(`(() => { const e = __PillowSinger.editor; const r = e.canvas.getBoundingClientRect(); return { x: r.left + e.beatToX(${beat}), y: r.top + e.pitchToY(${pitch}) + e.rowH * ${dyFrac} }; })()`);
}

// ---------------------------------------------------------------- checks
const results = [];
function check(name, cond, detail = '') {
  const ok = !!cond;
  results.push({ name, ok });
  console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (detail ? '  — ' + detail : ''));
  return ok;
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
  await sleep(400);
}
async function shot(name) {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  const p = OUT + '/' + name;
  fs.writeFileSync(p, Buffer.from(r.data, 'base64'));
  return p;
}
const count = () => evaluate('__PillowSinger.state.notes.length');
const findNote = (pitch, start) => evaluate(`(() => { const P = __PillowSinger; const n = P.state.notes.find(x => x.pitch === ${pitch} && Math.abs(x.start - ${start}) < 1e-6); return n ? { id: n.id, start: n.start, dur: n.dur, pitch: n.pitch, lyric: n.lyric, vel: n.vel } : null; })()`);

// ================================================================ 0. 启动
await send('Network.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.enable');
await send('Runtime.enable');
await send('Log.enable');
await goto(APP);
await evaluate('localStorage.clear(); true');
await goto(APP);

let pill = '';
for (let i = 0; i < 20; i++) {
  pill = await evaluate(`document.querySelector('#enginePill').textContent`);
  if (pill.includes('MiaoOut')) break;
  await sleep(300);
}
check('状态栏引擎胶囊：MiaoOut 14000 步 + GPU', pill.includes('MiaoOut 14000') && pill.includes('RTX'), pill);

const init = await evaluate(`(() => { const P = __PillowSinger; return { n: P.state.notes.length, title: P.state.title, bpm: P.state.bpm, tts: document.querySelector('#selTts').options.length, count: document.querySelector('#infoCount').textContent, tool: P.state.tool }; })()`);
check('首次打开载入示例：12 音符 / 84 BPM / 2 个导唱声音', init.n === 12 && init.bpm === 84 && init.tts === 2 && init.count.includes('12 音符') && init.tool === 'select', JSON.stringify(init));

// ================================================================ 1. 画笔新建
await evaluate(`(() => { const e = __PillowSinger.editor; e.scrollToPitchCenter(62); e.redraw(); return true; })()`);
await sleep(150);
const view = await evaluate(`(() => { const e = __PillowSinger.editor; return { y60: e.pitchToY(60), h: e.h, rowH: e.rowH, scrollX: e.scrollX, scrollY: e.scrollY }; })()`);
check('视口滚到中央 C 附近后音高 60 行可见', view.y60 > 26 && view.y60 + view.rowH < view.h - 8, JSON.stringify(view));

await clickEl('[data-tool="pencil"]');
check('画笔工具按钮激活', (await evaluate('__PillowSinger.state.tool')) === 'pencil');
const p0 = await pos(2.0, 60);
await drag(p0.x, p0.y, p0.x + 72, p0.y);
const n60 = await findNote(60, 2);
const afterDraw = await evaluate(`({ n: __PillowSinger.state.notes.length, sel: __PillowSinger.state.selection.size, selHas: __PillowSinger.state.selection.has(${(n60 && n60.id) || -1}) })`);
check('画笔按下即建音符，拖 0.75 拍改时长（2.0 拍起、0.75 拍长、音高 60）', afterDraw.n === 13 && n60 && n60.dur === 0.75 && afterDraw.sel === 1 && afterDraw.selHas, JSON.stringify({ n60, afterDraw }));
const inspText = await evaluate(`document.querySelector('#inspector').textContent.replace(/\\s+/g, ' ').slice(0, 80)`);
check('新建后右侧检查器显示选中音符（C4 · MIDI 60）', inspText.includes('C4 · MIDI 60'), inspText);

// ================================================================ 2. 选择工具拖动 = 改音高 + 起点
await clickEl('[data-tool="select"]');
check('选择工具按钮激活', (await evaluate('__PillowSinger.state.tool')) === 'select');
const m0 = await pos(2.28, 60);
await drag(m0.x, m0.y, m0.x + 96, m0.y - 32);
const n62 = await findNote(62, 3);
const n60After = await findNote(60, 2);
check('拖动音符：右移 1 拍、上移 2 行 → 音高 62、起点 3.0、时长不变 0.75', afterDraw.n === 13 && !n60After && n62 && n62.dur === 0.75 && (await count()) === 13, JSON.stringify({ n62, n60After }));

// ================================================================ 3. 拖右缘改时长
const r0 = await pos(3.0 + 0.75 - 0.02, 62);
await drag(r0.x, r0.y, r0.x + 48, r0.y);
const n62b = await findNote(62, 3);
check('拖右缘 +0.5 拍 → 时长 1.25（按 1/4 拍吸附）', n62b && n62b.dur === 1.25 && (await count()) === 13, JSON.stringify(n62b));

// 截图（选中状态 + 检查器）
await shot('ui_selected.png');

// ================================================================ 4. 橡皮 + 撤销 / 重做
await clickEl('[data-tool="eraser"]');
check('橡皮工具按钮激活', (await evaluate('__PillowSinger.state.tool')) === 'eraser');
const e0 = await pos(3.5, 62);
await clickAt(e0.x, e0.y);
const afterErase = await evaluate(`({ n: __PillowSinger.state.notes.length, gone: !__PillowSinger.state.notes.some(x => x.pitch === 62) })`);
check('橡皮点击删除音符（12 个）', afterErase.n === 12 && afterErase.gone, JSON.stringify(afterErase));

await key('z', { code: 'KeyZ', ctrl: true });
const n62u = await findNote(62, 3);
check('Ctrl+Z 撤销橡皮 → 音符恢复（13 个，时长 1.25）', (await count()) === 13 && n62u && n62u.dur === 1.25, JSON.stringify(n62u));
await key('z', { code: 'KeyZ', ctrl: true, shift: true });
check('Ctrl+Shift+Z 重做 → 再次删除（12 个）', (await count()) === 12);
await key('z', { code: 'KeyZ', ctrl: true });
check('再次 Ctrl+Z → 回到 13 个', (await count()) === 13 && !!(await findNote(62, 3)));

// ================================================================ 5. 框选 + Delete
await clickEl('[data-tool="select"]');
// 新版界面多出轨道编排区，视口变矮：框选前把视口滚到 G5 附近，保证 76..65 行都在画布内
await evaluate(`(() => { const e = __PillowSinger.editor; e.scrollToPitchCenter(70); e.redraw(); return true; })()`);
await sleep(120);
const expIds = await evaluate(`__PillowSinger.state.notes.filter(n => n.start < 2.1 && n.start + n.dur > 0.25 && n.pitch >= 65 && n.pitch <= 76).map(n => n.id).sort((a, b) => a - b)`);
const ma = await pos(0.25, 76, 0.5);
const mb = await pos(2.1, 65, 0.9);
await drag(ma.x, ma.y, mb.x, mb.y);
const selIds = await evaluate(`Array.from(__PillowSinger.state.selection).sort((a, b) => a - b)`);
const selTxt = await evaluate(`document.querySelector('#infoCount').textContent`);
check('空白处拖动框选：选中范围内 4 个音符（高亮 + 状态栏计数）', expIds.length === 4 && JSON.stringify(selIds) === JSON.stringify(expIds) && selTxt.includes('已选 4'), JSON.stringify({ expIds, selIds, selTxt }));
const inspMulti = await evaluate(`document.querySelector('#inspector').textContent.replace(/\\s+/g, ' ').slice(0, 60)`);
check('多选时检查器显示批量操作', inspMulti.includes('已选') && inspMulti.includes('音高 +1'), inspMulti);

await key('Delete', { code: 'Delete' });
check('Delete 键删除选中 4 个音符（13 → 9）', (await count()) === 9);
await key('z', { code: 'KeyZ', ctrl: true });
check('Ctrl+Z 撤销批量删除（恢复 13 个）', (await count()) === 13);

// ================================================================ 6. 鼠标点琴键试听 + 标尺 + 传输
const kr = await evaluate(`(() => { const e = __PillowSinger.editor; const r = e.canvas.getBoundingClientRect(); return { x: r.left + 28, y1: r.top + e.pitchToY(67) + 8, y2: r.top + e.pitchToY(69) + 8 }; })()`);
await mouse('mouseMoved', kr.x, kr.y1);
await mouse('mousePressed', kr.x, kr.y1);
await sleep(90);
const held1 = await evaluate(`Array.from(__PillowSinger.editor.heldKeys)`);
await mouse('mouseMoved', kr.x, kr.y2, { button: 'left', buttons: 1 });
await sleep(90);
const held2 = await evaluate(`Array.from(__PillowSinger.editor.heldKeys)`);
await mouse('mouseReleased', kr.x, kr.y2);
await sleep(90);
const held3 = await evaluate(`Array.from(__PillowSinger.editor.heldKeys)`);
check('鼠标按住左侧琴键：高亮该琴键（G4），上下滑动切换音高（A4），松开释放', JSON.stringify(held1) === '[67]' && JSON.stringify(held2) === '[69]' && held3.length === 0, JSON.stringify([held1, held2, held3]));

const rl = await evaluate(`(() => { const e = __PillowSinger.editor; const r = e.canvas.getBoundingClientRect(); return { x: r.left + e.beatToX(4), y: r.top + 12 }; })()`);
await clickAt(rl.x, rl.y);
const ph1 = await evaluate('__PillowSinger.state.playhead');
check('点击顶部标尺设置播放头到 4 拍', Math.abs(ph1 - 4) < 0.05, 'playhead=' + ph1);
await key('Home', { code: 'Home' });
check('Home 键播放头回到 0', (await evaluate('__PillowSinger.state.playhead')) === 0);

await key(' ', { code: 'Space' });
await sleep(200);
const tr1 = await evaluate(`({ playing: __PillowSinger.state.transport.playing, mode: __PillowSinger.state.transport.mode })`);
await key(' ', { code: 'Space' });
const tr2 = await evaluate(`({ playing: __PillowSinger.state.transport.playing })`);
check('空格键：开始谱面试听（Web Audio）再按一次停止', tr1.playing && tr1.mode === 'preview' && !tr2.playing, JSON.stringify({ tr1, tr2 }));

// ================================================================ 7. 缩放 / 滚动
const c0 = await evaluate(`(() => { const e = __PillowSinger.editor; const r = e.canvas.getBoundingClientRect(); return { cx: r.left + e.KEY_W + 200, cy: r.top + 200, ppb: e.ppb, sy: e.scrollY }; })()`);
await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: c0.cx, y: c0.cy, deltaX: 0, deltaY: -120, modifiers: 2 });
await sleep(150);
const z1 = await evaluate(`({ ppb: __PillowSinger.state.pxPerBeat, zoom: document.querySelector('#zoomH').value })`);
check('Ctrl+滚轮横向放大：pxPerBeat 增大且滑块同步', z1.ppb > c0.ppb && Number(z1.zoom) === Math.round(z1.ppb), JSON.stringify([c0.ppb, z1]));

await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: c0.cx, y: c0.cy, deltaX: 0, deltaY: 60, modifiers: 0 });
await sleep(150);
const sy1 = await evaluate('__PillowSinger.state.scrollY');
check('普通滚轮纵向滚动视图', sy1 > c0.sy, `${c0.sy} → ${sy1}`);
await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: c0.cx, y: c0.cy, deltaX: 0, deltaY: -60, modifiers: 0 });
await sleep(120);

await clickEl('#zoomInV');
const rh1 = await evaluate('__PillowSinger.state.rowH');
await clickEl('#zoomOutV');
const rh2 = await evaluate('__PillowSinger.state.rowH');
check('纵向缩放按钮 +/−（16 → 18 → 16）', rh1 === 18 && rh2 === 16, JSON.stringify([rh1, rh2]));

await evaluate(`(() => { const el = document.querySelector('#zoomH'); el.value = '96'; el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
await sleep(120);
const z2 = await evaluate(`({ ppb: __PillowSinger.state.pxPerBeat, max: document.querySelector('#scrollX').max })`);
check('横向缩放滑块复位到 96，底部位置条 max 随内容同步', z2.ppb === 96 && Number(z2.max) > 0, JSON.stringify(z2));
await evaluate(`(() => { const el = document.querySelector('#scrollX'); el.value = '0'; el.dispatchEvent(new Event('input', { bubbles: true })); const e = __PillowSinger.editor; e.scrollToPitchCenter(62); e.redraw(); return true; })()`);
await sleep(150);

// ================================================================ 8. 歌词填充 + 检查器编辑
const beforeLyrics = await evaluate('__PillowSinger.state.notes.map(n => n.lyric)');
const ly = await evaluate(`(() => { const P = __PillowSinger;
  const inp = document.querySelector('#lyricsInput'); inp.value = '一二三四五六七八九十';
  document.querySelector('#btnFillLyrics').click();
  const sorted = [...P.state.notes].sort((a, b) => a.start - b.start);
  const chars = '一二三四五六七八九十';
  const ok1 = sorted.length === 13 && sorted.every((n, i) => n.lyric === (i < 10 ? chars[i] : '啦'));
  const status1 = document.querySelector('#statusMsg').textContent;
  document.querySelector('#btnFillLala').click();
  const ok2 = P.state.notes.every(n => n.lyric === '啦');
  return { ok1, ok2, status1, sample: sorted.slice(0, 4).map(n => n.lyric) }; })()`);
check('逐字填词：10 个字依次填入，余下 3 个音符自动「啦」', ly.ok1 && ly.status1.includes('已把 10 个字填入 13 个音符') && ly.status1.includes('其余 3 个自动「啦」'), ly.status1);
check('填入「啦」：全部音符歌词变「啦」', ly.ok2);
await key('z', { code: 'KeyZ', ctrl: true });
await key('z', { code: 'KeyZ', ctrl: true });
const afterLyUndo = await evaluate('__PillowSinger.state.notes.map(n => n.lyric)');
check('撤销两次后歌词恢复原样', afterLyUndo.length === beforeLyrics.length && afterLyUndo.every((v, i) => v === beforeLyrics[i]), JSON.stringify(afterLyUndo.slice(0, 4)));

const ins = await evaluate(`(() => { const P = __PillowSinger; const n = P.state.notes.find(x => x.lyric === '晚'); P.app.selectOnly(n.id);
  const inp = document.querySelector('#inpNoteLyric'); inp.focus(); inp.value = '梦'; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true }));
  const afterLyric = { lyric: n.lyric, meta: (document.querySelector('#inspMeta') || {}).textContent };
  const p = document.querySelector('#inpNotePitch'); p.focus(); p.value = '70'; p.dispatchEvent(new Event('input', { bubbles: true })); p.dispatchEvent(new Event('change', { bubbles: true }));
  const d = document.querySelector('#inpNoteDur'); d.focus(); d.value = '1.5'; d.dispatchEvent(new Event('change', { bubbles: true }));
  const st = document.querySelector('#inpNoteStart'); st.focus(); st.value = '0.5'; st.dispatchEvent(new Event('change', { bubbles: true }));
  return { id: n.id, afterLyric, now: { lyric: n.lyric, pitch: n.pitch, dur: n.dur, start: n.start }, meta: (document.querySelector('#inspMeta') || {}).textContent }; })()`);
check('检查器编辑：歌词「梦」、音高 70（A#4）、时长 1.5、起点 0.5 即时生效', ins.afterLyric.lyric === '梦' && ins.now.lyric === '梦' && ins.now.pitch === 70 && ins.now.dur === 1.5 && ins.now.start === 0.5 && ins.meta === 'A#4 · MIDI 70', JSON.stringify(ins));
for (let i = 0; i < 4; i++) await key('z', { code: 'KeyZ', ctrl: true });
const insUndo = await evaluate(`(() => { const P = __PillowSinger; const n = P.app.getNote(${ins.id}); return { lyric: n.lyric, pitch: n.pitch, dur: n.dur, start: n.start }; })()`);
check('检查器 4 次编辑撤销后恢复（晚 / 67 / 1 / 0）', insUndo.lyric === '晚' && insUndo.pitch === 67 && insUndo.dur === 1 && insUndo.start === 0, JSON.stringify(insUndo));

// 方向键微调选中音符
await evaluate(`(() => { const P = __PillowSinger; P.app.selectOnly(P.state.notes.find(x => x.lyric === '晚').id); return true; })()`);
await key('ArrowUp', { code: 'ArrowUp' });
await key('ArrowRight', { code: 'ArrowRight' });
const nUp = await evaluate(`(() => { const P = __PillowSinger; const n = P.state.notes.find(x => x.lyric === '晚'); return { pitch: n.pitch, start: n.start }; })()`);
check('方向键：↑ 音高 +1、→ 起点 +吸附(0.25)', nUp.pitch === 68 && nUp.start === 0.25, JSON.stringify(nUp));
await key('z', { code: 'KeyZ', ctrl: true });
await key('z', { code: 'KeyZ', ctrl: true });
const nUpBack = await evaluate(`(() => { const P = __PillowSinger; const n = P.state.notes.find(x => x.lyric === '晚'); return { pitch: n.pitch, start: n.start }; })()`);
check('撤销后回到 67 / 0', nUpBack.pitch === 67 && nUpBack.start === 0, JSON.stringify(nUpBack));

// ================================================================ 9. MIDI 设备（Web MIDI 模拟）
await evaluate(`(() => { window.__mockMidi = { id: 'mock-1', name: 'Mock Launchkey Mini', manufacturer: 'Mock', state: 'connected', onmidimessage: null };
  navigator.requestMIDIAccess = async () => ({ inputs: new Map([['mock-1', window.__mockMidi]]), onstatechange: null });
  return true; })()`);
await clickEl('#btnMidi');
await sleep(350);
const midiUi = await evaluate(`(() => ({ opts: Array.from(document.querySelector('#midiDevices').options).map(o => o.textContent), status: document.querySelector('#midiStatus').textContent, btn: document.querySelector('#btnMidi').textContent, hasHandler: typeof window.__mockMidi.onmidimessage === 'function' }))()`);
check('连接 MIDI：下拉出现设备、状态提示已连接、消息回调已挂上', midiUi.opts.length === 1 && midiUi.opts[0].includes('Mock Launchkey Mini') && midiUi.hasHandler && midiUi.status.includes('已连接 1 个'), JSON.stringify(midiUi));

await evaluate(`window.__mockMidi.onmidimessage({ data: new Uint8Array([0x90, 64, 110]) }); true`);
await sleep(60);
const heldOn = await evaluate('Array.from(__PillowSinger.app.midiHeldKeys)');
await shot('ui_midi_hold.png');
await evaluate(`window.__mockMidi.onmidimessage({ data: new Uint8Array([0x80, 64, 0]) }); true`);
await sleep(60);
const heldOff = await evaluate('Array.from(__PillowSinger.app.midiHeldKeys)');
check('未录音时 MIDI NoteOn 高亮琴键 E4、NoteOff 释放，不产生音符', heldOn.includes(64) && heldOff.length === 0 && (await count()) === 13, JSON.stringify([heldOn, heldOff]));

// 录音（量化）
await evaluate(`(() => { __PillowSinger.app.setPlayhead(0); document.querySelector('#chkMidiQuant').checked = true; return true; })()`);
await clickEl('#btnRecord');
await sleep(120);
const rec1 = await evaluate(`({ rec: __PillowSinger.state.transport.recording, playing: __PillowSinger.state.transport.playing, btn: document.querySelector('#btnRecord').textContent })`);
await sleep(450);
const phOn = await evaluate('__PillowSinger.state.playhead');
await evaluate(`window.__mockMidi.onmidimessage({ data: new Uint8Array([0x90, 76, 105]) }); true`);
await sleep(420);
const phOff = await evaluate('__PillowSinger.state.playhead');
await evaluate(`window.__mockMidi.onmidimessage({ data: new Uint8Array([0x80, 76, 0]) }); true`);
await sleep(150);
const recNote = await evaluate(`(() => { const P = __PillowSinger; const n = P.state.notes.find(x => x.pitch === 76); return { rec: P.state.transport.recording, n: P.state.notes.length, note: n ? { start: n.start, dur: n.dur, pitch: n.pitch, vel: n.vel, lyric: n.lyric } : null }; })()`);
await shot('ui_recording.png');
await clickEl('#btnRecord');
await sleep(120);
const recStop = await evaluate(`({ rec: __PillowSinger.state.transport.recording, playing: __PillowSinger.state.transport.playing })`);
const isQ = (v) => Math.abs(v / 0.25 - Math.round(v / 0.25)) < 1e-9;
const rn = recNote.note;
const recOk = rec1.rec && rec1.playing && recNote.rec && rn && recNote.n === 14 && isQ(rn.start) && isQ(rn.dur) && rn.vel === 105
  && Math.abs(rn.start - phOn) <= 0.3 && rn.dur >= 0.25 && Math.abs(rn.dur - (phOff - rn.start)) <= 0.35;
check('MIDI 录音：录音中按下 C5 生成音符（起点/时长按 1/4 拍量化、力度 105），松开定长', recOk, JSON.stringify({ rec1, phOn, phOff, rn, recNote }));
check('再次点击录音按钮停止走带', !recStop.rec && !recStop.playing, JSON.stringify(recStop));
await key('z', { code: 'KeyZ', ctrl: true });
check('撤销录音音符（回到 13 个）', (await count()) === 13 && !(await findNote(76, 0.75)) && !(await findNote(76, 1.0)));

// ================================================================ 10. 下载拦截：保存工程 / 导出 MIDI / 合成后导出 WAV
await evaluate(`(() => { window.__dl = []; HTMLAnchorElement.prototype.click = function () { window.__dl.push({ download: this.download, href: this.href }); }; return true; })()`);
await clickEl('#btnSaveProject');
await sleep(200);
const dlSave = await evaluate(`(async () => { const d = window.__dl[window.__dl.length - 1]; const txt = await (await fetch(d.href)).text(); const j = JSON.parse(txt); return { name: d.download, app: j.app, notes: j.notes.length, bpm: j.bpm, keys: Object.keys(j) }; })()`);
check('保存工程：下载 *.pillowsinger.json，内容含 13 音符', dlSave.name.endsWith('.pillowsinger.json') && dlSave.app === 'PillowSinger' && dlSave.notes === 13, JSON.stringify(dlSave));

await evaluate(`(() => { document.querySelector('#inpTranspose').focus(); const el = document.querySelector('#inpTranspose'); el.value = '2'; el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
await clickEl('#btnExportMidi');
await sleep(200);
const dlMidi = await evaluate(`(async () => { const d = window.__dl[window.__dl.length - 1]; const buf = await (await fetch(d.href)).arrayBuffer(); const p = MIDI.parseMidi(buf); const P = __PillowSinger; return { name: d.download, count: p.notes.length, bpm: p.bpm, minPitch: Math.min(...p.notes.map(n => n.pitch)), expectMin: Math.min(...P.state.notes.map(n => n.pitch)) + P.state.transpose, status: document.querySelector('#statusMsg').textContent }; })()`);
check('导出 MIDI：文件名 *.mid，音符数与移调(+2)已应用，状态栏提示', dlMidi.name.endsWith('.mid') && dlMidi.count === 13 && dlMidi.bpm === 84 && dlMidi.minPitch === dlMidi.expectMin && dlMidi.status.includes('已导出 MIDI'), JSON.stringify(dlMidi));
await key('z', { code: 'KeyZ', ctrl: true });
await sleep(100);
const trBack = await evaluate('__PillowSinger.state.transpose');
check('移调 +2 可撤销回 0', trBack === 0, 'transpose=' + trBack);

// 导入 MIDI（通过真实 <input type=file> + DataTransfer）
await evaluate(`(async () => {
  const P = __PillowSinger;
  const bytes = MIDI.writeMidi({ bpm: 100, transpose: 0, notes: [
    { start: 0, dur: 1, pitch: 60, vel: 90 }, { start: 1, dur: 0.5, pitch: 64, vel: 100 }, { start: 2, dur: 1.5, pitch: 67, vel: 80 },
    { start: 3.5, dur: 0.5, pitch: 72, vel: 120 }, { start: 0, dur: 0.5, pitch: 48, vel: 70 },
  ] });
  const dt = new DataTransfer(); dt.items.add(new File([bytes], '我的旋律.mid', { type: 'audio/midi' }));
  const inp = document.querySelector('#fileMidi'); inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
  return true; })()`);
await sleep(400);
const imp = await evaluate(`(() => { const P = __PillowSinger; return { n: P.state.notes.length, bpm: P.state.bpm, title: P.state.title, pitches: P.state.notes.map(x => x.pitch), lyrics: P.state.notes.map(x => x.lyric), status: document.querySelector('#statusMsg').textContent, lyricsBox: document.querySelector('#lyricsInput').value }; })()`);
check('导入 MIDI 文件：5 个音符、BPM 100、标题取文件名、歌词为空', imp.n === 5 && imp.bpm === 100 && imp.title === '我的旋律' && JSON.stringify(imp.pitches) === '[48,60,64,67,72]' && imp.status.includes('已导入 5 个音符'), JSON.stringify(imp));

// 导入工程 JSON（通过真实 file input）
await evaluate(`(() => {
  const doc = { app: 'PillowSinger', version: 1, title: '工程导入测试', bpm: 108, transpose: -1, notes: [{ start: 0, dur: 1, pitch: 62, lyric: '春', vel: 90 }, { start: 1, dur: 2, pitch: 66, lyric: '天', vel: 110 }] };
  const dt = new DataTransfer(); dt.items.add(new File([JSON.stringify(doc)], 'demo.pillowsinger.json', { type: 'application/json' }));
  const inp = document.querySelector('#fileProject'); inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
  return true; })()`);
await sleep(400);
const impProj = await evaluate(`(() => { const P = __PillowSinger; return { n: P.state.notes.length, bpm: P.state.bpm, title: P.state.title, tr: P.state.transpose, lyrics: P.state.notes.map(x => x.lyric).join(''), box: document.querySelector('#lyricsInput').value, titleBox: document.querySelector('#projectTitle').value, bpmBox: document.querySelector('#inpBpm').value, trBox: document.querySelector('#inpTranspose').value }; })()`);
check('打开工程 JSON：2 音符 / 108 BPM / 移调 −1 / 歌词「春天」全部回填到界面', impProj.n === 2 && impProj.bpm === 108 && impProj.tr === -1 && impProj.lyrics === '春天' && impProj.box === '春天' && impProj.titleBox === '工程导入测试' && impProj.bpmBox === '108' && impProj.trBox === '-1', JSON.stringify(impProj));

// ================================================================ 11. 合成并试听（真实后端：导唱 + MiaoOut 换声）
await clickEl('#btnLoadDemo'); // 回到两句示例（12 音符）
await sleep(300);
const demoBack = await evaluate(`({ n: __PillowSinger.state.notes.length, title: __PillowSinger.state.title, bpm: __PillowSinger.state.bpm, tr: __PillowSinger.state.transpose, synth: __PillowSinger.state.synth.status })`);
check('载入示例按钮：恢复《晚风与星》两句（12 音符 / 84 BPM / 移调 0）', demoBack.n === 12 && demoBack.bpm === 84 && demoBack.tr === 0 && demoBack.title.includes('晚风与星'), JSON.stringify(demoBack));

// 真实点击「合成并试听」按钮（合成按钮在右侧面板底部）
await clickEl('#btnSynthSide');
await sleep(400);
const running = await evaluate(`({ status: __PillowSinger.state.synth.status, btnDis: document.querySelector('#btnSynth').disabled, stopDis: document.querySelector('#btnStopSynth').disabled, text: document.querySelector('#progText').textContent })`);
check('点击合成：按钮禁用、取消按钮可用、进度文本出现', (running.status === 'queued' || running.status === 'running') && running.btnDis && !running.stopDis, JSON.stringify(running));

let synth = null;
const t0 = Date.now();
let lastStage = '';
while (Date.now() - t0 < 180000) {
  await sleep(700);
  const s = await evaluate(`(() => { const s = __PillowSinger.state.synth; return { status: s.status, mode: s.mode, url: s.url, duration: s.duration, info: s.info, dirty: s.dirty, text: document.querySelector('#progText').textContent, barW: document.querySelector('#progBar').style.width, playing: __PillowSinger.state.transport.playing, playMode: __PillowSinger.state.transport.mode, audioHidden: document.querySelector('#resultAudio').hidden, audioReady: document.querySelector('#resultAudio').readyState, audioSrc: document.querySelector('#resultAudio').getAttribute('src') }; })()`);
  if (s.text !== lastStage) { lastStage = s.text; console.log('      … ' + s.text); }
  if (s.status === 'done' || s.status === 'error') { synth = s; break; }
}
const synthTime = ((Date.now() - t0) / 1000).toFixed(1);
check('合成完成（MiaoOut 换声）：状态 done、时长 > 0', synth && synth.status === 'done' && synth.mode === 'svc' && synth.duration > 2 && synth.url, synth ? `用时 ${synthTime}s · ${synth.text}` : 'timeout');
if (synth && synth.status === 'done') {
  check('完成后进度条 100%、成品 audio 显示并加载、自动开始播放成品', synth.barW === '100%' && !synth.audioHidden && synth.audioReady >= 1 && synth.audioSrc === synth.url && synth.playing && synth.playMode === 'audio' && synth.dirty === false, JSON.stringify({ barW: synth.barW, hidden: synth.audioHidden, ready: synth.audioReady, src: synth.audioSrc, playing: synth.playing, playMode: synth.playMode }));
  await sleep(900);
  const adv = await evaluate(`({ ph: __PillowSinger.state.playhead, t: document.querySelector('#resultAudio').currentTime, paused: document.querySelector('#resultAudio').paused })`);
  check('成品播放推进：播放头前进、audio.currentTime > 0', adv.ph > 0.05 || adv.t > 0.05, JSON.stringify(adv));
  await shot('ui_synth_done.png');
  await clickEl('#btnStop');
  await sleep(150);
  const stopped = await evaluate(`({ playing: __PillowSinger.state.transport.playing, paused: document.querySelector('#resultAudio').paused })`);
  check('停止按钮：走带停止、audio 暂停', !stopped.playing && stopped.paused, JSON.stringify(stopped));

  // 导出 WAV
  await clickEl('#btnExportWav');
  await sleep(200);
  const dlWav = await evaluate(`(() => { const d = window.__dl[window.__dl.length - 1]; return { name: d.download, href: d.href, status: document.querySelector('#statusMsg').textContent }; })()`);
  check('导出 WAV：文件名带 _MiaoOut.wav，指向合成结果', dlWav.name.includes('_MiaoOut.wav') && dlWav.href.includes('/api/jobs/') && dlWav.href.includes('vocal.wav'), JSON.stringify(dlWav));

  // 修改谱面 → dirty：播放切回谱面试听
  await evaluate(`(() => { const P = __PillowSinger; const n = P.state.notes[0]; P.app.selectOnly(n.id); const p = document.querySelector('#inpNotePitch'); p.focus(); p.value = String(n.pitch + 1); p.dispatchEvent(new Event('input', { bubbles: true })); p.dispatchEvent(new Event('change', { bubbles: true })); P.app.clearSelection(); return true; })()`);
  await sleep(200);
  const dirty = await evaluate(`({ dirty: __PillowSinger.state.synth.dirty, text: document.querySelector('#progText').textContent, url: __PillowSinger.state.synth.url })`);
  check('修改谱面后标记 dirty：提示「谱面已修改，重新合成后生效」，保留上次成品 URL', dirty.dirty && dirty.text.includes('谱面已修改') && !!dirty.url, JSON.stringify(dirty));
  await key(' ', { code: 'Space' });
  await sleep(200);
  const pv = await evaluate(`({ playing: __PillowSinger.state.transport.playing, mode: __PillowSinger.state.transport.mode, status: document.querySelector('#statusMsg').textContent })`);
  check('dirty 状态下按空格：播放回退到 Web Audio 谱面试听', pv.playing && pv.mode === 'preview' && pv.status.includes('谱面试听'), JSON.stringify(pv));
  await key(' ', { code: 'Space' });
  await sleep(100);
  // 取消按钮（无任务时禁用）与「仅导唱」选项存在性
  const opts = await evaluate(`(() => ({ engines: Array.from(document.querySelectorAll('input[name="engine"]')).map(r => r.value), tts: Array.from(document.querySelector('#selTts').options).map(o => o.textContent), vib: document.querySelector('#lblVibrato').textContent }))()`);
  check('合成面板选项：引擎 svc/guide、导唱声音两个、颤音默认 0.6', JSON.stringify(opts.engines) === '["svc","guide"]' && opts.tts.length === 2 && opts.vib === '0.6', JSON.stringify(opts));
}

// ================================================================ 12. 刷新后 localStorage 恢复
await evaluate(`(() => { __PillowSinger.loadDoc(__PillowSinger.buildDemoDoc(false)); return true; })()`);
await sleep(700);
await goto(APP);
const restored = await evaluate(`(() => { const P = __PillowSinger; return { n: P.state.notes.length, title: P.state.title, bpm: P.state.bpm, first: P.state.notes[0] && P.state.notes[0].lyric, pill: document.querySelector('#enginePill').textContent }; })()`);
check('刷新页面后从 localStorage 自动恢复工程（12 音符、示例标题）', restored.n === 12 && restored.title.includes('晚风与星') && restored.bpm === 84 && restored.first === '晚', JSON.stringify(restored));

// 结束前把界面留在示例短曲
await evaluate(`(() => { localStorage.clear(); return true; })()`);
await goto(APP);
await sleep(500);
const finalShot = await shot('ui_final.png');

// ================================================================ 汇总
const failed = results.filter((r) => !r.ok);
console.log('\n================ 汇总 ================');
console.log(`通过 ${results.length - failed.length} / ${results.length}`);
if (failed.length) console.log('失败：\n' + failed.map((f) => ' - ' + f.name).join('\n'));
const realErrors = pageErrors.filter((e) => !/favicon/.test(e) && !(/ERR_CONNECTION_REFUSED|Failed to load resource/.test(e) && /\/api\/health/.test(e)));
fs.writeFileSync(OUT + '/cdp_page_errors.json', JSON.stringify(pageErrors, null, 1));
console.log('页面错误/异常：' + (realErrors.length ? '\n' + realErrors.join('\n') : '无'));
console.log('截图：' + finalShot);
ws.close();
process.exit(failed.length ? 1 : 0);
