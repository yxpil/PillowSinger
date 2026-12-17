// 生成 v0.3 浏览器测试所需的固定素材：用导唱引擎合成一小段带歌词的人声（供转录测试）
import fs from 'node:fs';
const BASE = 'http://127.0.0.1:7865';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const notes = [
  { start: 0, dur: 1, pitch: 69, lyric: '晚', vel: 100 },
  { start: 1, dur: 1, pitch: 72, lyric: '风', vel: 96 },
  { start: 3.25, dur: 0.75, pitch: 76, lyric: '吹', vel: 104 },
  { start: 4.0, dur: 1.5, pitch: 74, lyric: '过', vel: 98 },
  { start: 6.0, dur: 1, pitch: 76, lyric: '山', vel: 100 },
  { start: 7.0, dur: 1.5, pitch: 79, lyric: '岗', vel: 100 },
];
const r = await (await fetch(BASE + '/api/sing', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ score: { bpm: 84, transpose: 0, notes }, options: { engine: 'guide', ttsVoice: 'zh-CN-XiaoyiNeural', vibrato: 0.5, breath: { auto: true, strength: 0.8, length: 0.3 } } }) })).json();
let j = null;
for (let i = 0; i < 120; i++) { await sleep(1000); j = await (await fetch(BASE + '/api/jobs/' + r.job_id)).json(); if (j.status === 'done' || j.status === 'error') break; }
if (!j || j.status !== 'done') { console.error('sing failed', j); process.exit(1); }
const buf = Buffer.from(await (await fetch(BASE + `/api/jobs/${r.job_id}/audio/guide.wav`)).arrayBuffer());
fs.writeFileSync('E:/PillowSinger/work/test_guide_v3.wav', buf);
const fd = new FormData(); fd.append('file', new Blob([buf], { type: 'audio/wav' }), '转录测试人声.wav');
const up = await (await fetch(BASE + '/api/audio/upload', { method: 'POST', body: fd })).json();
const fixture = { guideJob: r.job_id, guideAid: up.id, duration: up.duration, bytes: buf.length };
fs.writeFileSync('E:/PillowSinger/work/v3_fixture.json', JSON.stringify(fixture, null, 1));
console.log('fixture', fixture);
