// PillowSinger Studio 新版界面（X Studio 风格）交互测试：歌手库 / 菜单 / 弹窗 / 时间线 / 音量 / 伴奏
import fs from 'node:fs';

const APP = process.env.PS_URL || 'http://127.0.0.1:7865/';
const CDP = process.env.PS_CDP || 'http://127.0.0.1:9222';
const OUT = process.env.PS_OUT || 'E:/PillowSinger/work';

const list = await (await fetch(CDP + '/json')).json();
const page = list.find((t) => t.type === 'page') || list[0];
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
let seq = 0;
const pending = new Map();
const handlers = new Map();
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
  if (m.method && handlers.has(m.method)) { for (const fn of handlers.get(m.method)) fn(m.params); }
});
function send(method, params = {}) {
  return new Promise((res, rej) => {
    const id = ++seq;
    pending.set(id, (m) => { if (m.error) rej(new Error(method + ': ' + m.error.message)); else res(m.result); });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
function on(method, fn) { if (!handlers.has(method)) handlers.set(method, []); handlers.get(method).push(fn); }
function waitEvent(method, timeout = 15000) {
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('timeout waiting ' + method)), timeout);
    const fn = (p) => { clearTimeout(t); handlers.set(method, (handlers.get(method) || []).filter((f) => f !== fn)); res(p); };
    on(method, fn);
  });
}
async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error('evaluate failed: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pageErrors = [];
on('Runtime.exceptionThrown', (p) => pageErrors.push('EXC: ' + (p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || '')));
on('Runtime.consoleAPICalled', (p) => { if (p.type === 'error') pageErrors.push('CONSOLE: ' + p.args.map((a) => a.value ?? a.description).join(' ')); });

const results = [];
function check(name, cond, detail = '') {
  const ok = !!cond;
  results.push({ name, ok });
  console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (detail ? '  — ' + detail : ''));
  return ok;
}

async function mouse(type, x, y, extra = {}) {
  await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: type === 'mouseMoved' ? 0 : 1, ...extra });
}
async function clickAt(x, y) {
  await mouse('mouseMoved', x, y);
  await mouse('mousePressed', x, y);
  await mouse('mouseReleased', x, y);
}
async function clickEl(sel) {
  const r = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, disabled: !!el.disabled, w: b.width, h: b.height }; })()`);
  if (!r) throw new Error('not found: ' + sel);
  if (r.disabled) throw new Error('disabled: ' + sel);
  await clickAt(r.x, r.y);
  return r;
}
async function key(k, opts = {}) {
  const o = { key: k, code: opts.code || (k === ' ' ? 'Space' : k), bubbles: true, cancelable: true, ctrlKey: !!opts.ctrl, shiftKey: !!opts.shift, altKey: false, metaKey: false };
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', ${JSON.stringify(o)})); true`);
  await sleep(80);
}
async function goto(url) {
  const ev = waitEvent('Page.loadEventFired');
  await send('Page.navigate', { url });
  await ev;
  const t0 = Date.now();
  while (Date.now() - t0 < 15000) {
    try {
      const ok = await evaluate(`document.readyState === 'complete' && !!window.__PillowSinger && !!window.__PillowSinger.editor && window.__PillowSinger.editor.w > 100`);
      if (ok) break;
    } catch (e) { /* navigating */ }
    await sleep(120);
  }
  await sleep(350);
}
async function shot(name) {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  const p = OUT + '/' + name;
  fs.writeFileSync(p, Buffer.from(r.data, 'base64'));
  return p;
}

await send('Network.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.enable');
await send('Runtime.enable');
await goto(APP);
await evaluate('localStorage.clear(); true');
await goto(APP);
for (let i = 0; i < 30; i++) {
  const pill = await evaluate(`document.querySelector('#enginePill').textContent`);
  if (pill.includes('MiaoOut')) break;
  await sleep(250);
}

// ================================================================ 1. 歌手库
const lib0 = await evaluate(`(() => ({ cards: document.querySelectorAll('.singer-card').length, active: document.querySelector('.singer-card.active')?.dataset.id, count: document.querySelector('#libCount').textContent, names: Array.from(document.querySelectorAll('.singer-card .s-name')).map(e => e.textContent) }))()`);
check('歌手库：3 位歌手、默认选中 MiaoOut、MiaoOut 显示已就绪', lib0.cards === 3 && lib0.active === 'miaoout' && lib0.count.includes('3 位') && /已就绪/.test(await evaluate(`document.querySelector('.singer-card[data-id="miaoout"] .s-state').textContent`)), JSON.stringify(lib0));

await evaluate(`(() => { const el = document.querySelector('#libSearch'); el.value = '晓'; el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const libQ1 = await evaluate(`document.querySelectorAll('.singer-card').length`);
await evaluate(`(() => { const el = document.querySelector('#libSearch'); el.value = 'miao'; el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const libQ2 = await evaluate(`Array.from(document.querySelectorAll('.singer-card')).map(e => e.dataset.id)`);
await evaluate(`(() => { const el = document.querySelector('#libSearch'); el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
check('歌手库搜索：搜「晓」2 位、搜「miao」只剩 MiaoOut、清空恢复 3 位', libQ1 === 2 && JSON.stringify(libQ2) === '["miaoout"]' && (await evaluate(`document.querySelectorAll('.singer-card').length`)) === 3, JSON.stringify([libQ1, libQ2]));

await evaluate(`document.querySelector('#libChips .chip[data-filter="tts"]').click(); true`);
const chipT = await evaluate(`Array.from(document.querySelectorAll('.singer-card')).map(e => e.dataset.id)`);
await evaluate(`document.querySelector('#libChips .chip[data-filter="svc"]').click(); true`);
const chipS = await evaluate(`Array.from(document.querySelectorAll('.singer-card')).map(e => e.dataset.id)`);
await evaluate(`document.querySelector('#libChips .chip[data-filter="all"]').click(); true`);
check('筛选筹码：导唱 → 晓伊/晓晓，换声 → 仅 MiaoOut', JSON.stringify(chipT) === '["xiaoyi","xiaoxiao"]' && JSON.stringify(chipS) === '["miaoout"]', JSON.stringify([chipT, chipS]));

await clickEl('.singer-card[data-id="xiaoyi"]');
const selX = await evaluate(`(() => { const P = __PillowSinger; return { singer: P.state.singer, engine: document.querySelector('input[name="engine"]:checked').value, tts: document.querySelector('#selTts').value, name: document.querySelector('#trackSingerName').textContent, tag: document.querySelector('#trackSingerTag').textContent, sub: document.querySelector('#trackSingerSub').textContent, active: document.querySelector('.singer-card.active')?.dataset.id, status: document.querySelector('#statusMsg').textContent }; })()`);
check('选择「晓伊」：引擎切到仅导唱、导唱声音同步、轨道头与卡片高亮更新', selX.singer === 'xiaoyi' && selX.engine === 'guide' && selX.tts === 'zh-CN-XiaoyiNeural' && selX.name === '晓伊' && selX.tag === '导唱' && selX.sub.includes('仅导唱') && selX.active === 'xiaoyi' && selX.status.includes('晓伊'), JSON.stringify(selX));
await shot('ui_xs_singer.png');

// 反过来：手动切引擎 / 导唱声音 → 歌手库联动
await evaluate(`(() => { const r = document.querySelector('input[name="engine"][value="guide"]'); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); const s = document.querySelector('#selTts'); s.value = 'zh-CN-XiaoxiaoNeural'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
const selXX = await evaluate(`(() => { const P = __PillowSinger; return { singer: P.state.singer, active: document.querySelector('.singer-card.active')?.dataset.id, name: document.querySelector('#trackSingerName').textContent }; })()`);
check('改导唱声音为晓晓 → 歌手库自动选中晓晓、轨道头更新', selXX.singer === 'xiaoxiao' && selXX.active === 'xiaoxiao' && selXX.name === '晓晓', JSON.stringify(selXX));

await clickEl('.singer-card[data-id="miaoout"]');
const selM = await evaluate(`(() => ({ singer: __PillowSinger.state.singer, engine: document.querySelector('input[name="engine"]:checked').value, name: document.querySelector('#trackSingerName').textContent, tag: document.querySelector('#trackSingerTag').textContent }))()`);
check('点回 MiaoOut：引擎恢复 svc 换声、轨道头显示 MiaoOut / 换声', selM.singer === 'miaoout' && selM.engine === 'svc' && selM.name === 'MiaoOut' && selM.tag === '换声', JSON.stringify(selM));

// ================================================================ 2. 面板开关 + 视图菜单
const w0 = await evaluate(`__PillowSinger.editor.w`);
await clickEl('#btnLibrary');
const libHide = await evaluate(`(() => ({ hidden: document.querySelector('#libraryPane').classList.contains('hidden'), w: __PillowSinger.editor.w, pref: __PillowSinger.prefs.lib }))()`);
await clickEl('#btnLibrary');
const libShow = await evaluate(`(() => ({ hidden: document.querySelector('#libraryPane').classList.contains('hidden'), w: __PillowSinger.editor.w, pref: __PillowSinger.prefs.lib }))()`);
check('歌手库开关：隐藏后画布变宽、偏好写入，再点恢复', libHide.hidden && libHide.w > w0 + 100 && libHide.pref === false && !libShow.hidden && libShow.w === w0 && libShow.pref === true, JSON.stringify({ w0, libHide, libShow }));

const w1 = await evaluate(`__PillowSinger.editor.w`);
await evaluate(`document.querySelector('.menu[data-menu="view"] .menu-btn').click(); true`);
const viewOpen = await evaluate(`document.querySelector('.menu[data-menu="view"]').classList.contains('open')`);
await evaluate(`document.querySelector('.menu[data-menu="view"] .mi[data-action="toggle-dock"]').click(); true`);
const dockHide = await evaluate(`(() => ({ hidden: document.querySelector('#dockPane').classList.contains('hidden'), w: __PillowSinger.editor.w, open: document.querySelector('.menu[data-menu="view"]').classList.contains('open') }))()`);
// 视图菜单里再打开 dock
await evaluate(`document.querySelector('.menu[data-menu="view"] .menu-btn').click(); true`);
await evaluate(`document.querySelector('.menu[data-menu="view"] .mi[data-action="toggle-dock"]').click(); true`);
const dockShow = await evaluate(`(() => ({ hidden: document.querySelector('#dockPane').classList.contains('hidden'), w: __PillowSinger.editor.w }))()`);
check('视图菜单：打开菜单并切换「属性面板」隐藏/显示（菜单点击后自动收起）', viewOpen && dockHide.hidden && dockHide.w > w1 + 100 && !dockHide.open && !dockShow.hidden && dockShow.w === w1, JSON.stringify({ w1, dockHide, dockShow }));

// 横向放大菜单项
const ppb0 = await evaluate(`__PillowSinger.state.pxPerBeat`);
await evaluate(`document.querySelector('.menu[data-menu="view"] .menu-btn').click(); true`);
await evaluate(`document.querySelector('.menu[data-menu="view"] .mi[data-action="zoom-h-in"]').click(); true`);
const ppb1 = await evaluate(`(() => ({ ppb: __PillowSinger.state.pxPerBeat, slider: document.querySelector('#zoomH').value }))()`);
check('视图菜单「横向放大」：pxPerBeat +12 且工具条滑块同步', ppb1.ppb === ppb0 + 12 && Number(ppb1.slider) === ppb0 + 12, JSON.stringify({ ppb0, ppb1 }));

// 编辑菜单：先选中一个音符，菜单撤销
await evaluate(`(() => { const P = __PillowSinger; const before = P.app.snapshot(); const n = P.state.notes[0]; P.app.selectOnly(n.id); n.lyric = '测'; P.app.pushUndoSnapshot(before); P.app.markDirty(); return true; })()`);
await evaluate(`document.querySelector('.menu[data-menu="edit"] .menu-btn').click(); true`);
const editMenuItems = await evaluate(`Array.from(document.querySelectorAll('.menu[data-menu="edit"] .mi')).map(e => e.dataset.action)`);
await evaluate(`document.querySelector('.menu[data-menu="edit"] .mi[data-action="select-all"]').click(); true`);
const selAll = await evaluate(`(() => ({ sel: __PillowSinger.state.selection.size, n: __PillowSinger.state.notes.length, undoDis: document.querySelector('#btnUndo').disabled }))()`);
check('编辑菜单项齐全（撤销/重做/全选/删除/填词），点「全选音符」选中全部且撤销按钮可用', ['undo', 'redo', 'select-all', 'deselect', 'delete', 'fill-lyrics', 'fill-lala'].every((a) => editMenuItems.includes(a)) && selAll.sel === selAll.n && selAll.n === 12 && selAll.undoDis === false, JSON.stringify({ editMenuItems, selAll }));
await key('Escape', { code: 'Escape' });

// 点击外部关闭菜单
await evaluate(`document.querySelector('.menu[data-menu="file"] .menu-btn').click(); true`);
const fileOpen = await evaluate(`document.querySelector('.menu[data-menu="file"]').classList.contains('open')`);
await clickAt(700, 300);
const fileClosed = await evaluate(`!document.querySelector('.menu[data-menu="file"]').classList.contains('open')`);
check('文件菜单可展开，点击空白处自动收起', fileOpen && fileClosed);

// ================================================================ 3. 弹窗
await evaluate(`document.querySelector('.menu[data-menu="help"] .menu-btn').click(); true`);
await evaluate(`document.querySelector('.menu[data-menu="help"] .mi[data-action="help"]').click(); true`);
const help1 = await evaluate(`(() => ({ hidden: document.querySelector('#modalMask').hidden, title: document.querySelector('.modal-title')?.textContent, hasEsc: document.querySelector('#modalBody').textContent.includes('空格') }))()`);
await shot('ui_xs_help.png');
await key('Escape', { code: 'Escape' });
const helpClosed = await evaluate(`document.querySelector('#modalMask').hidden`);
await evaluate(`document.querySelector('.menu[data-menu="help"] .menu-btn').click(); true`);
await evaluate(`document.querySelector('.menu[data-menu="help"] .mi[data-action="about"]').click(); true`);
const about = await evaluate(`(() => ({ hidden: document.querySelector('#modalMask').hidden, title: document.querySelector('.modal-title')?.textContent, body: document.querySelector('#modalBody').textContent }))()`);
await clickEl('#modalClose');
const aboutClosed = await evaluate(`document.querySelector('#modalMask').hidden`);
check('帮助 → 快捷键弹窗（含空格键说明），Esc 关闭；关于弹窗含版本与路线说明，× 关闭', !help1.hidden && help1.title.includes('快捷键') && help1.hasEsc && helpClosed && !about.hidden && about.title.includes('关于') && about.body.includes('v0.2.0') && aboutClosed, JSON.stringify({ help1, helpClosed, title: about.title, aboutClosed }));

// ================================================================ 4. 时间线（轨道编排区）
const tlPos = await evaluate(`(() => { const t = __PillowSinger.timeline; const r = t.canvas.getBoundingClientRect(); const e = __PillowSinger.editor; e.scrollToPitchCenter(62); return { x1: r.left + t.beatToX(4), x2: r.left + t.beatToX(2), y: r.top + 40, ry: r.top + 10 }; })()`);
await clickAt(tlPos.x1, tlPos.y);
const tlPh1 = await evaluate(`__PillowSinger.state.playhead`);
await mouse('mouseMoved', tlPos.x1, tlPos.y);
await mouse('mousePressed', tlPos.x1, tlPos.y);
await mouse('mouseMoved', (tlPos.x1 + tlPos.x2) / 2, tlPos.y, { buttons: 1 });
await mouse('mouseMoved', tlPos.x2, tlPos.y, { buttons: 1 });
await mouse('mouseReleased', tlPos.x2, tlPos.y);
const tlPh2 = await evaluate(`__PillowSinger.state.playhead`);
await clickAt(tlPos.x1, tlPos.ry);
const tlPh3 = await evaluate(`__PillowSinger.state.playhead`);
check('时间线：点击人声片段设播放头到 4 拍，拖动拖到 2 拍，点标尺再回 4 拍', Math.abs(tlPh1 - 4) < 0.01 && Math.abs(tlPh2 - 2) < 0.01 && Math.abs(tlPh3 - 4) < 0.01, JSON.stringify([tlPh1, tlPh2, tlPh3]));
await key('Home', { code: 'Home' });

// ================================================================ 5. 音量
await evaluate(`(() => { const set = (id, v) => { const el = document.querySelector(id); el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); }; set('#masterVol', 40); set('#trackVocalVol', 60); return true; })()`);
const vol = await evaluate(`(() => { const P = __PillowSinger; return { master: P.prefs.masterVol, vocal: P.prefs.vocalVol, saved: JSON.parse(localStorage.getItem('pillowsinger.ui.v1') || '{}') }; })()`);
check('主音量 40 / 人声 60：写入偏好与 localStorage', vol.master === 40 && vol.vocal === 60 && vol.saved.masterVol === 40 && vol.saved.vocalVol === 60, JSON.stringify(vol));

// ================================================================ 6. 伴奏轨（内存生成 2 秒 WAV，走真实 file input）
await evaluate(`(async () => {
  const sr = 22050, sec = 2, n = sr * sec;
  const buf = new ArrayBuffer(44 + n * 2), dv = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, sr, true);
  dv.setUint32(28, sr * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) dv.setInt16(44 + i * 2, Math.sin(2 * Math.PI * 330 * i / sr) * 9000, true);
  const dt = new DataTransfer(); dt.items.add(new File([buf], '伴奏测试.wav', { type: 'audio/wav' }));
  const inp = document.querySelector('#fileAccomp'); inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
})()`);
await sleep(700);
const acc = await evaluate(`(() => { const P = __PillowSinger; return { name: P.state.accomp.name, dur: P.state.accomp.duration, peaks: (P.state.accomp.peaks || []).length, url: !!P.state.accomp.url, label: document.querySelector('#accompName').textContent, clearHidden: document.querySelector('#btnClearAccomp').hidden, status: document.querySelector('#statusMsg').textContent }; })()`);
check('载入伴奏 WAV：解析出时长 ≈2s 与 900 点波形，轨道头显示名称、移除按钮出现', acc.name === '伴奏测试' && Math.abs(acc.dur - 2) < 0.1 && acc.peaks === 900 && acc.url && acc.label.includes('伴奏测试') && acc.label.includes('2.0s') && acc.clearHidden === false && acc.status.includes('已载入伴奏'), JSON.stringify(acc));
await shot('ui_xs_accomp.png');

// 播放时伴奏同步
await evaluate(`(() => { __PillowSinger.app.setPlayhead(0); return true; })()`);
await clickEl('#btnPlay');
await sleep(800);
const accPlay = await evaluate(`(() => { const el = document.querySelector('#accompAudio'); return { playing: __PillowSinger.state.transport.playing, paused: el.paused, t: el.currentTime, ph: __PillowSinger.state.playhead, mode: __PillowSinger.state.transport.mode }; })()`);
await clickEl('#btnStop');
await sleep(200);
const accStop = await evaluate(`(() => { const el = document.querySelector('#accompAudio'); return { playing: __PillowSinger.state.transport.playing, paused: el.paused }; })()`);
check('播放时伴奏同步推进（accompAudio 播放且 currentTime 前进），停止后暂停', accPlay.playing && !accPlay.paused && accPlay.t > 0.2 && accPlay.ph > 0.2 && accStop.playing === false && accStop.paused === true, JSON.stringify({ accPlay, accStop }));

await clickEl('#btnClearAccomp');
const accClr = await evaluate(`(() => { const P = __PillowSinger; return { url: P.state.accomp.url, hidden: document.querySelector('#btnClearAccomp').hidden, label: document.querySelector('#accompName').textContent }; })()`);
check('移除伴奏：状态清空、轨道头恢复「伴奏」、移除按钮隐藏', accClr.url === null && accClr.hidden === true && accClr.label === '伴奏', JSON.stringify(accClr));

// ================================================================ 7. 导出下拉菜单 + 偏好持久化
await evaluate(`document.querySelector('.export-menu .menu-btn').click(); true`);
const exOpen = await evaluate(`(() => { const m = document.querySelector('.export-menu'); const items = Array.from(m.querySelectorAll('.mi')).map(e => e.dataset.action); const r = m.querySelector('.menu-list').getBoundingClientRect(); return { open: m.classList.contains('open'), items, vis: r.width > 50 && r.height > 40 }; })()`);
await key('Escape', { code: 'Escape' });
check('导出按钮旁的下拉菜单：WAV / MIDI / 保存工程三项可见', exOpen.open && exOpen.vis && JSON.stringify(exOpen.items) === '["export-wav","export-midi","save"]', JSON.stringify(exOpen));

await evaluate(`__PillowSinger.loadDoc(__PillowSinger.buildDemoDoc(false)); true`);
await sleep(600);
await goto(APP);
const persist = await evaluate(`(() => { const P = __PillowSinger; return { master: P.prefs.masterVol, vocal: P.prefs.vocalVol, mv: document.querySelector('#masterVol').value, vv: document.querySelector('#trackVocalVol').value, n: P.state.notes.length }; })()`);
check('刷新后 UI 偏好保留（主音量 40 / 人声 60 回填到滑块），工程仍是示例 12 音符', persist.master === 40 && persist.vocal === 60 && persist.mv === '40' && persist.vv === '60' && persist.n === 12, JSON.stringify(persist));

// 收尾：清空本地存储，回到默认示例并截图
await evaluate(`localStorage.clear(); true`);
await goto(APP);
await sleep(500);
await shot('ui_xs_final.png');

const failed = results.filter((r) => !r.ok);
console.log('\n================ 汇总 ================');
console.log(`通过 ${results.length - failed.length} / ${results.length}`);
if (failed.length) console.log('失败：\n' + failed.map((f) => ' - ' + f.name).join('\n'));
const realErrors = pageErrors.filter((e) => !/favicon/.test(e));
console.log('页面错误/异常：' + (realErrors.length ? '\n' + realErrors.join('\n') : '无'));
ws.close();
process.exit(failed.length ? 1 : 0);
