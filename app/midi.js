/* PillowSinger · MIDI 工具：SMF 读写 + Web MIDI 输入（音符 + CC 控制器） */
const MidiTools = (() => {
  const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const BLACK_PC = new Set([1, 3, 6, 8, 10]);

  function noteName(m) {
    if (!Number.isFinite(m)) return '-';
    m = Math.round(m);
    const o = Math.floor(m / 12) - 1;
    return NOTE_NAMES[((m % 12) + 12) % 12] + o;
  }
  function isBlack(m) {
    return BLACK_PC.has(((Math.round(m) % 12) + 12) % 12);
  }

  function readVLQ(u8, pos) {
    let v = 0, b = 0;
    for (let i = 0; i < 4; i++) {
      if (pos >= u8.length) break;
      b = u8[pos++];
      v = (v << 7) | (b & 0x7f);
      if (!(b & 0x80)) break;
    }
    return [v, pos];
  }
  function writeVLQ(v) {
    v = Math.max(0, Math.round(v));
    const bytes = [v & 0x7f];
    v >>= 7;
    while (v > 0) {
      bytes.unshift((v & 0x7f) | 0x80);
      v >>= 7;
    }
    return bytes;
  }

  function parseMidi(arrayBuffer) {
    const u8 = new Uint8Array(arrayBuffer);
    const dv = new DataView(arrayBuffer);
    const tag = (o) => String.fromCharCode(u8[o], u8[o + 1], u8[o + 2], u8[o + 3]);
    if (u8.length < 14 || tag(0) !== 'MThd') throw new Error('不是标准 MIDI 文件（缺少 MThd 头）');
    const hlen = dv.getUint32(4);
    const format = dv.getUint16(8);
    const ntrks = dv.getUint16(10);
    let division = dv.getUint16(12);
    if (division & 0x8000) division = 480;
    let p = 8 + hlen;
    let tempoUs = null;
    const notes = [];
    const actives = new Map();

    for (let t = 0; t < ntrks && p + 8 <= u8.length; t++) {
      if (tag(p) !== 'MTrk') {
        let found = false;
        for (let q = p; q + 4 <= u8.length; q++) {
          if (tag(q) === 'MTrk') { p = q; found = true; break; }
        }
        if (!found) break;
      }
      const tlen = dv.getUint32(p + 4);
      p += 8;
      const end = Math.min(u8.length, p + tlen);
      let tick = 0;
      let running = 0;
      while (p < end) {
        let delta;
        [delta, p] = readVLQ(u8, p);
        tick += delta;
        if (p >= end) break;
        let st = u8[p];
        if (st & 0x80) { running = st; p++; } else { st = running; if (!st) { p++; continue; } }
        if (st === 0xff) {
          if (p >= end) break;
          const type = u8[p++];
          let len;
          [len, p] = readVLQ(u8, p);
          if (type === 0x51 && len >= 3 && p + 2 < end) {
            const us = (u8[p] << 16) | (u8[p + 1] << 8) | u8[p + 2];
            if (tempoUs == null && us > 0) tempoUs = us;
          }
          p += len;
          if (type === 0x2f) { p = end; break; }
        } else if (st === 0xf0 || st === 0xf7) {
          let len;
          [len, p] = readVLQ(u8, p);
          p += len;
        } else {
          const high = st & 0xf0;
          const ch = st & 0x0f;
          if (high === 0xc0 || high === 0xd0) { p += 1; }
          else if (p + 1 < end) {
            const d1 = u8[p], d2 = u8[p + 1];
            p += 2;
            if (high === 0x90 && d2 > 0) {
              if (ch !== 9) {
                const key = ch + ':' + d1;
                if (!actives.has(key)) actives.set(key, []);
                actives.get(key).push({ tick, vel: d2 });
              }
            } else if (high === 0x80 || (high === 0x90 && d2 === 0)) {
              if (ch !== 9) {
                const key = ch + ':' + d1;
                const arr = actives.get(key);
                if (arr && arr.length) {
                  const on = arr.shift();
                  const sb = on.tick / division;
                  const eb = tick / division;
                  if (eb > sb + 0.02) notes.push({ start: sb, dur: eb - sb, pitch: d1, vel: on.vel || 100, lyric: '' });
                }
              }
            }
          }
        }
      }
      for (const [key, arr] of actives) {
        const [, note] = key.split(':').map(Number);
        for (const on of arr) {
          const sb = on.tick / division;
          const eb = tick / division;
          if (eb > sb + 0.02) notes.push({ start: sb, dur: eb - sb, pitch: note, vel: on.vel || 100, lyric: '' });
        }
      }
      actives.clear();
      p = end;
    }

    notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
    let bpm = tempoUs ? 60000000 / tempoUs : 120;
    if (!Number.isFinite(bpm) || bpm < 30 || bpm > 300) bpm = 120;
    bpm = Math.round(bpm * 10) / 10;
    return { bpm, notes: notes.slice(0, 2000), format, tracks: ntrks, total: notes.length };
  }

  function writeMidi(score) {
    const ppq = 480;
    const bpm = Math.max(40, Math.min(220, Number(score.bpm) || 84));
    const us = Math.round(60000000 / bpm);
    const transpose = Number(score.transpose) || 0;
    const events = [];
    for (const n of score.notes || []) {
      const pitch = Math.max(0, Math.min(127, Math.round(n.pitch + transpose)));
      const vel = Math.max(1, Math.min(127, Math.round(n.vel || 100)));
      const on = Math.max(0, Math.round(n.start * ppq));
      const off = Math.max(on + 1, Math.round((n.start + n.dur) * ppq));
      events.push({ tick: on, order: 1, data: [0x90, pitch, vel] });
      events.push({ tick: off, order: 0, data: [0x80, pitch, 64] });
    }
    events.sort((a, b) => a.tick - b.tick || a.order - b.order);
    const trk = [];
    const name = Array.from(score.trackName || 'PillowSinger').map((c) => c.charCodeAt(0) & 255);
    trk.push(...writeVLQ(0), 0xff, 0x03, name.length, ...name);
    trk.push(...writeVLQ(0), 0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255);
    trk.push(...writeVLQ(0), 0xff, 0x58, 4, 4, 2, 24, 8);
    trk.push(...writeVLQ(0), 0xc0, 0);
    let last = 0;
    for (const ev of events) {
      trk.push(...writeVLQ(ev.tick - last), ...ev.data);
      last = ev.tick;
    }
    trk.push(...writeVLQ(0), 0xff, 0x2f, 0x00);

    const out = [];
    const pushStr = (s) => { for (const ch of s) out.push(ch.charCodeAt(0)); };
    const push32 = (v) => { out.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255); };
    const push16 = (v) => { out.push((v >>> 8) & 255, v & 255); };
    pushStr('MThd'); push32(6); push16(0); push16(1); push16(ppq);
    pushStr('MTrk'); push32(trk.length); out.push(...trk);
    return new Uint8Array(out);
  }

  class WebMidiInput {
    constructor() {
      this.access = null;
      this.inputs = new Map();
      this.selectedId = '';
      this.onNoteOn = null;
      this.onNoteOff = null;
      this.onControlChange = null;
      this.onRaw = null;
      this.onDevicesChange = null;
    }
    supported() {
      return typeof navigator !== 'undefined' && !!navigator.requestMIDIAccess;
    }
    async connect() {
      if (!this.supported()) throw new Error('当前浏览器不支持 Web MIDI（请用 Chrome / Edge）');
      this.access = await navigator.requestMIDIAccess({ sysex: false });
      this.access.onstatechange = () => {
        this.refresh();
        if (this.onDevicesChange) this.onDevicesChange(this.list());
      };
      this.refresh();
      return this.list();
    }
    refresh() {
      this.inputs.clear();
      if (!this.access) return;
      for (const inp of this.access.inputs.values()) {
        this.inputs.set(inp.id, inp);
        inp.onmidimessage = null;
      }
      if (!this.selectedId || !this.inputs.has(this.selectedId)) {
        const first = this.inputs.values().next();
        this.selectedId = first.done ? '' : first.value.id;
      }
      this.select(this.selectedId);
    }
    list() {
      return Array.from(this.inputs.values()).map((i) => ({
        id: i.id,
        name: i.name || i.manufacturer || 'MIDI 输入设备',
        manufacturer: i.manufacturer || '',
        state: i.state,
      }));
    }
    select(id) {
      this.selectedId = id || '';
      for (const [iid, inp] of this.inputs) {
        inp.onmidimessage = iid === this.selectedId ? (ev) => this._onMessage(inp, ev) : null;
      }
    }
    _onMessage(input, ev) {
      const d = ev.data;
      if (!d || d.length < 2) return;
      const st = d[0] & 0xf0;
      const ch = d[0] & 0x0f;
      // receivedTime 与 performance.now() 同时间基；保留原始到达时间，录音用它能避开 rAF 采样丢事件。
      const at = Number.isFinite(ev.receivedTime) ? ev.receivedTime : (performance.now ? performance.now() : Date.now());
      if (this.onRaw) this.onRaw({ status: d[0], data1: d[1] || 0, data2: d[2] || 0, channel: ch, time: at });
      if (st === 0x90 && d[2] > 0) {
        if (this.onNoteOn) this.onNoteOn({ note: d[1], velocity: d[2], channel: ch, time: at });
      } else if (st === 0x80 || (st === 0x90 && d[2] === 0)) {
        if (this.onNoteOff) this.onNoteOff({ note: d[1], velocity: 0, channel: ch, time: at });
      } else if (st === 0xb0) {
        if (this.onControlChange) this.onControlChange({ cc: d[1], value: d[2] || 0, channel: ch, time: at });
      }
    }
  }

  return { parseMidi, writeMidi, WebMidiInput, noteName, isBlack, readVLQ, writeVLQ };
})();
window.MIDI = MidiTools;
