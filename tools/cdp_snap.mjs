// 快速快照：连接 9222 的 Chrome，导航到应用，输出控制台错误并截图
import fs from 'node:fs';
const CDP = 'http://127.0.0.1:9222', APP = process.argv[2] || 'http://127.0.0.1:7865/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const targets = await (await fetch(CDP + '/json')).json();
const page = targets.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
let seq = 0; const pending = new Map(); const errs = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); return; }
  if (m.method === 'Runtime.exceptionThrown') errs.push('EXC: ' + ((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text));
  else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errs.push('ERR: ' + m.params.args.map((a) => a.value || a.description || '').join(' '));
  else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errs.push('LOG: ' + m.params.entry.text + ' ' + (m.params.entry.url || ''));
});
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result.value; };
await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable'); await send('Network.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: APP });
await sleep(3500);
console.log('title:', await evaluate('document.title'));
console.log('state:', JSON.stringify(await evaluate(`(() => { const P = window.__PillowSinger; if (!P) return { noApp: true, err: document.querySelector('#toastRoot') && document.querySelector('#toastRoot').textContent }; return { tracks: P.state.tracks.length, active: P.state.activeTrackId, ed: P.editor && P.editor.w, tl: P.timeline && P.timeline.rows.size, pill: document.querySelector('#enginePill').textContent, side: document.querySelector('#sideTitle').textContent, sideHtml: document.querySelector('#sideBody').textContent.slice(0, 120) }; })()`)));
const names = process.argv.slice(3);
for (const n of names) {
  // 可选：执行脚本片段 n 形如 "name::js"
  const [nm, js] = n.split('::');
  if (js) { try { await evaluate(js); await sleep(600); } catch (e) { console.log('eval fail', e.message); } }
  const r = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('E:/PillowSinger/work/' + nm + '.png', Buffer.from(r.data, 'base64'));
  console.log('shot', nm);
}
if (errs.length) console.log('ERRORS:/n' + errs.slice(0, 20).join('\n')); else console.log('no console errors');
ws.close(); process.exit(0);
