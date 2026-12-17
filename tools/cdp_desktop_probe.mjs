// 桌面外壳（Tauri 2 / WebView2）探针：通过 WebView2 远程调试端口直接检查 Tauri IPC、Rust 命令与原生拖放 API。
// 用法：先带调试端口启动 pillowsinger-studio.exe（外壳会自动追加 --no-sandbox），再 node tools/cdp_desktop_probe.mjs
import fs from 'node:fs';
const PORT = process.env.PS_DESKTOP_CDP || '9333';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 自备探测夹具（目录 + config.json 模拟模型目录 + note.txt + 最小 wav 文件）
const tmpDir = 'E:/PillowSinger/work/tmp_desktop_probe';
fs.mkdirSync(tmpDir + '/sub', { recursive: true });
fs.writeFileSync(tmpDir + '/config.json', '{"id":"probe"}');
fs.writeFileSync(tmpDir + '/note.txt', 'hello-pillowsinger');
fs.writeFileSync(tmpDir + '/拖放.wav', 'RIFFxxxxWAVEfmt ');

async function getTargets() {
  const r = await fetch(`http://127.0.0.1:${PORT}/json`);
  return await r.json();
}

let page = null;
for (let i = 0; i < 40 && !page; i++) {
  try {
    const ts = await getTargets();
    page = ts.find((t) => t.type === 'page' && /127\.0\.0\.1:7865/.test(t.url || '')) || null;
  } catch (e) { /* 等待 WebView2 启动 */ }
  if (!page) await sleep(500);
}
if (!page) { console.error('未找到桌面 WebView2 页面（端口 ' + PORT + '）'); process.exit(2); }

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
let seq = 0; const pending = new Map();
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); }
});
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error('eval: ' + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text));
  return r.result.value;
}

let pass = 0, fail = 0;
const check = (name, cond, detail = '') => { if (cond) { pass++; console.log('PASS  ' + name); } else { fail++; console.log('FAIL  ' + name + '  ' + String(detail).slice(0, 300)); } };

// 等待页面初始化完成
for (let i = 0; i < 40; i++) {
  const ready = await evaluate(`(async () => { try { return !!(window.__PillowSinger && window.__PillowSinger.isTauri && document.querySelector('#enginePill') && document.querySelector('#enginePill').textContent.includes('MiaoOut')); } catch (e) { return false; } })()`);
  if (ready) break;
  await sleep(500);
}

const info = await evaluate(`(() => { const P = window.__PillowSinger || {}; const TA = window.__TAURI__ || {}; const w = TA.webviewWindow && TA.webviewWindow.getCurrentWebviewWindow ? TA.webviewWindow.getCurrentWebviewWindow() : null; return {
  isTauri: !!P.isTauri, hasInvoke: !!(TA.core && TA.core.invoke), hasDragDropApi: !!(w && typeof w.onDragDropEvent === 'function'),
  overlay: !!document.querySelector('#dropOverlay'), tauriClass: document.body.classList.contains('tauri'),
  winCtrl: getComputedStyle(document.querySelector('#winControls')).display, pill: document.querySelector('#enginePill').textContent,
  canvas: !!document.querySelector('#rollCanvas'), side: document.querySelector('#sideTitle') ? document.querySelector('#sideTitle').textContent : '',
  api: ['handlePaths','handleDropPaths','nativePick','nativeSaveDialog','nativeReveal','invokeTauri'].every(k => typeof P[k] === 'function'),
  cmdProbe: 0 }; })()`);
check('桌面外壳：页面识别为 Tauri 模式（isTauri / body.tauri / 自绘窗口按钮显示）', info.isTauri && info.tauriClass && info.winCtrl !== 'none' && info.api, JSON.stringify(info));
check('桌面外壳：核心 API 就绪（__TAURI__.core.invoke、WebviewWindow.onDragDropEvent、拖放提示层、界面渲染完成）', info.hasInvoke && info.hasDragDropApi && info.overlay && info.canvas && info.pill.includes('MiaoOut'), JSON.stringify(info));

// 直接调用 Rust 命令：probe_paths / read_local_file / write_local_file
const out = await evaluate(`(async () => {
  const P = window.__PillowSinger;
  try {
    const info = await P.invokeTauri('probe_paths', { paths: [${JSON.stringify(tmpDir)}, ${JSON.stringify(tmpDir + '/拖放.wav')}, 'E:/no_such_file_xyz.bin'] });
    return { info };
  } catch (e) { return { err: String((e && e.message) || e) }; }
})()`);
const p0 = out && out.info && out.info[0], p1 = out && out.info && out.info[1], p2 = out && out.info && out.info[2];
check('Rust 命令 probe_paths：识别目录（含 config.json 标记）、文件（扩展名/大小）、不存在的路径', !!out.info && p0 && p0.isDir === true && p0.hasConfig === true && p1 && p1.isFile === true && p1.ext === 'wav' && p1.size > 0 && p2 && !p2.isDir && !p2.isFile, JSON.stringify(out));

const rw = await evaluate(`(async () => {
  const P = window.__PillowSinger;
  try {
    const lf = await P.invokeTauri('read_local_file', { path: ${JSON.stringify(tmpDir + '/note.txt')}, maxBytes: 1024 });
    const saved = await P.invokeTauri('write_local_file', { path: ${JSON.stringify(tmpDir + '/out/回声.txt')}, bytes: Array.from(new TextEncoder().encode('桌面写回:' + lf.name)) });
    return { name: lf.name, size: lf.size, text: new TextDecoder().decode(new Uint8Array(lf.bytes)), saved };
  } catch (e) { return { err: String((e && e.message) || e) }; }
})()`);
check('Rust 命令 read_local_file / write_local_file：IPC 读写本机文件字节（含中文路径）', rw && rw.name === 'note.txt' && rw.text === 'hello-pillowsinger' && /回声\.txt$/.test(rw.saved || ''), JSON.stringify(rw));

// 桌面端下载拦截：存在 .dl-item 时点击会调用原生保存（这里只验证全局捕获处理器不会在浏览器式链接上抛错——不实际触发对话框）
const pathFlow = await evaluate(`(async () => {
  const P = window.__PillowSinger;
  try {
    const r = await P.handlePaths('train-dataset', [${JSON.stringify(tmpDir)}]);
    return { r, form: P.state.trainForm.datasetDir };
  } catch (e) { return { err: String((e && e.message) || e) }; }
})()`);
check('桌面端路径分派：handlePaths(train-dataset) 设置训练数据集目录', pathFlow && pathFlow.r === tmpDir && pathFlow.form === tmpDir, JSON.stringify(pathFlow));

// 拖放分派（真实 Tauri 路径）：拖入含 config.json 的文件夹 → Rust probe_paths 识别为模型目录 → 打开模型导入弹窗（只打开，不实际导入）
const dropModel = await evaluate(`(async () => {
  const P = window.__PillowSinger;
  try {
    await P.handleDropPaths([${JSON.stringify(tmpDir)}]);
    const go = !!document.querySelector('#miGo');
    const text = (document.body.textContent || '').includes('已选本机路径：tmp_desktop_probe');
    const closeBtn = document.querySelector('[data-modal-close]'); if (closeBtn) closeBtn.click();
    await new Promise(r => setTimeout(r, 150));
    return { go, text, closed: !document.querySelector('#miGo') };
  } catch (e) { return { err: String((e && e.message) || e) }; }
})()`);
check('拖放分派：handleDropPaths 拖入模型文件夹 → probe_paths 识别 config.json → 弹出原生模型导入窗（本机路径），取消可关闭', !!(dropModel && dropModel.go && dropModel.text && dropModel.closed), JSON.stringify(dropModel));

// 拖入不支持的文件 → toast 提示
const dropUnknown = await evaluate(`(async () => {
  const P = window.__PillowSinger;
  try {
    await P.handleDropPaths(['E:/__nope_probe__.xyz']);
    return { toast: document.querySelector('#toastRoot').textContent };
  } catch (e) { return { err: String((e && e.message) || e) }; }
})()`);
check('拖放分派：拖入不支持的文件类型 → toast「不支持的文件类型」', !!(dropUnknown && String(dropUnknown.toast || '').includes('不支持的文件类型')), JSON.stringify(dropUnknown));

// 写回：用 Rust write_local_file 通过前端桥接写一份文本（验证 IPC 参数序列化含中文）
const wback = await evaluate(`(async () => {
  const P = window.__PillowSinger;
  try {
    const p = await P.invokeTauri('write_local_file', { path: ${JSON.stringify(tmpDir + '/bridge/桥接.txt')}, bytes: Array.from(new TextEncoder().encode('原生桥接 OK')) });
    const lf = await P.invokeTauri('read_local_file', { path: p, maxBytes: 4096 });
    return { p, text: new TextDecoder().decode(new Uint8Array(lf.bytes)) };
  } catch (e) { return { err: String((e && e.message) || e) }; }
})()`);
check('前端桥接：invokeTauri 经真实 IPC 调 Rust write_local_file / read_local_file 往返中文内容', !!(wback && wback.text === '原生桥接 OK' && /桥接\.txt$/.test(wback.p || '')), JSON.stringify(wback));

console.log(`\n==== 桌面探针：通过 ${pass} / ${pass + fail} ====`);
ws.close();
process.exit(fail ? 1 : 0);
