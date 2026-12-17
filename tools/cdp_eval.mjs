// 调试小工具：连接 9222 的 Chrome，求值一段 JS 表达式并打印结果
// 用法：node tools/cdp_eval.mjs "(() => 1+1)()"
const CDP = 'http://127.0.0.1:9222';
const expr = process.argv.slice(2).join(' ') || '1';
const targets = await (await fetch(CDP + '/json')).json();
const page = targets.find((t) => t.type === 'page');
if (!page) { console.error('no page target'); process.exit(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
const id = 1;
const result = await new Promise((resolve) => {
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id === id) resolve(m);
  });
  ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: expr, awaitPromise: true, returnByValue: true } }));
});
if (result.result && result.result.exceptionDetails) {
  console.error('EXC', JSON.stringify(result.result.exceptionDetails).slice(0, 800));
} else {
  const v = result.result && result.result.result && result.result.result.value;
  console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 1));
}
ws.close();
process.exit(0);
