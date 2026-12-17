// Attach CDP debugger and pause the page to locate a spinning JS stack.
const targets = await (await fetch('http://127.0.0.1:9222/json')).json();
const page = targets.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const pending = new Map();
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Debugger.paused') {
    console.log('PAUSED reason=' + m.params.reason);
    for (const f of m.params.callFrames.slice(0, 12)) {
      console.log(`${f.functionName || '(anon)'} @ ${f.url}:${f.location.lineNumber + 1}:${f.location.columnNumber}`);
    }
    process.exitCode = 0;
    ws.close();
  }
});
const send = (method, params = {}) => new Promise((r) => { const k = ++id; pending.set(k, r); ws.send(JSON.stringify({ id: k, method, params })); });
await send('Debugger.enable');
await send('Debugger.pause');
setTimeout(() => { console.log('NO_PAUSE'); process.exit(2); }, 8000);
