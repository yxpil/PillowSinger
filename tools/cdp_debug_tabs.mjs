// Diagnostic: click N settings tabs in order and report which one blocks the page.
import fs from 'node:fs';
const ALL = ['general', 'appearance', 'audio', 'engine', 'editor', 'plugins', 'agent', 'storage', 'about'];
const n = Number(process.argv[2] || 1);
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
await ev("window.__PillowSinger.openSettingsCenter('engine')");
await new Promise((r) => setTimeout(r, 400));
for (const tab of ALL.slice(0, n)) {
  const out = await Promise.race([
    ev(`(async () => { document.querySelector('#setNav [data-stab="${tab}"]').click(); await new Promise(r => setTimeout(r, 360)); const p = document.querySelector('#setPane'); return { tab: document.querySelector('#setNav .active').dataset.stab, rows: p.querySelectorAll('.set-row').length, ow: p.scrollWidth > p.clientWidth + 2 }; })()`),
    new Promise((r) => setTimeout(() => r({ TIMEOUT: true }), 12000)),
  ]);
  console.log(tab, JSON.stringify(out).slice(0, 300));
  if (out.TIMEOUT) break;
}
ws.close();
process.exit(0);
