// Diagnostic: run a prefix of the settings-pane sweep expression with a hard timeout.
// Usage: node tools/cdp_debug_stpanes.mjs [lineCount]
import fs from 'node:fs';
const lines = fs.readFileSync('E:/PillowSinger/work/stpanes_expr.txt', 'utf8').split('\n');
const n = Number(process.argv[2] || lines.length);
let expr = lines.slice(0, n).join('\n');
if (n < lines.length) expr += '\nreturn out; })()';
console.log('lines', n, 'length', expr.length);

const targets = await (await fetch('http://127.0.0.1:9222/json')).json();
const page = targets.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const pending = new Map();
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
});
const send = (method, params = {}) => new Promise((r) => { const k = ++id; pending.set(k, r); ws.send(JSON.stringify({ id: k, method, params })); });
const ev = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result;
await ev("location.href='http://127.0.0.1:7865/?dbg=" + Date.now() + "'");
await new Promise((r) => setTimeout(r, 13000));
console.log('ready', (await ev("!!window.__PillowSinger")).result.value);
await ev("window.__PillowSinger.openSettingsCenter('engine')");
await new Promise((r) => setTimeout(r, 400));
const out = await Promise.race([
  send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }),
  new Promise((r) => setTimeout(() => r({ TIMEOUT: true }), 20000)),
]);
console.log('result', JSON.stringify(out).slice(0, 700));
ws.close();
process.exit(out.TIMEOUT ? 2 : 0);
