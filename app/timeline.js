/* PillowSinger Studio v0.3 · 编排区多轨时间线（DOM 轨道头 + Canvas 片段） */
class Timeline {
  constructor(app) {
    this.app = app;
    this.scroll = document.getElementById('arrScroll');
    this.inner = document.getElementById('arrInner');
    this.rowsEl = document.getElementById('arrRows');
    this.ruler = document.getElementById('arrRuler');
    this.rulerCtx = this.ruler.getContext('2d');
    this.playheadEl = document.getElementById('arrPlayhead');
    this.body = document.getElementById('arrBody');
    this.PAD = 12;
    this.HEAD_W = 156;
    this.HEAD_KEY = '';
    this.rows = new Map();
    this._raf = 0;
    this._sync = false;
    this._drag = null;
    this._rulerW = 0;
    this._dpr = 0;
    this.contentW = 0;
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    this._bind();
    if (window.ResizeObserver) {
      this.ro = new ResizeObserver(() => this.redraw());
      this.ro.observe(this.scroll);
    }
    window.addEventListener('resize', () => this.redraw());
  }

  get s() { return this.app.state; }
  get ppb() { return this.s.pxPerBeat; }
  get viewW() { return Math.max(160, this.scroll.clientWidth - this.HEAD_W); }
  // v0.5：轨道行高可由 state.ui.laneH 动态调整（30–96px）
  get rowH() { const v = Number(this.app && this.app.state && this.app.state.ui && this.app.state.ui.laneH); return Number.isFinite(v) && v >= 30 ? Math.max(30, Math.min(96, v)) : 44; }
  get laneH() { return this.rowH - 1; }

  // ---------------------------------------------------------------- events
  _bind() {
    this.scroll.addEventListener('scroll', () => this.onScroll(), { passive: true });
    this.scroll.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });

    // 标尺：点击/拖动设置播放头
    this.ruler.addEventListener('pointerdown', (e) => {
      if (e.button === 2) return;
      this.app.audioUnlock();
      const rect = this.ruler.getBoundingClientRect();
      const contentX = e.clientX - rect.left + this.scroll.scrollLeft;
      this._drag = { kind: 'ruler' };
      try { this.ruler.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
      this._setPlayheadAtContentX(contentX);
    });
    this.ruler.addEventListener('pointermove', (e) => {
      if (!this._drag || this._drag.kind !== 'ruler') return;
      const rect = this.ruler.getBoundingClientRect();
      this._setPlayheadAtContentX(e.clientX - rect.left + this.scroll.scrollLeft);
    });
    const endDrag = () => { this._drag = null; };
    this.ruler.addEventListener('pointerup', endDrag);
    this.ruler.addEventListener('pointercancel', endDrag);
  }

  _setPlayheadAtContentX(contentX) {
    const beat = Math.max(0, (contentX - this.PAD) / this.ppb);
    this.app.setPlayhead(Math.round(beat * 4) / 4);
  }

  _scrub(e, canvas) {
    const rect = canvas.getBoundingClientRect();
    const contentX = e.clientX - rect.left + this.scroll.scrollLeft;
    const beat = Math.max(0, (contentX - this.PAD) / this.ppb);
    this.app.setPlayhead(Math.round(beat * 4) / 4);
  }

  // ---------------------------------------------------------------- rows
  _buildRow(t) {
    const row = document.createElement('div');
    row.className = 'arr-row';
    row.dataset.tid = t.id;

    const head = document.createElement('div');
    head.className = 'trk-head';
    const dot = document.createElement('span');
    dot.className = 'trk-dot' + (t.kind === 'audio' ? ' audio' : '');
    const name = document.createElement('span');
    name.className = 'trk-name';
    name.setAttribute('contenteditable', 'true');
    name.setAttribute('spellcheck', 'false');
    name.title = '双击重命名';
    name.textContent = t.name || '';
    const mBtn = document.createElement('button');
    mBtn.className = 'trk-btn m';
    mBtn.textContent = 'M';
    mBtn.title = '静音';
    const sBtn = document.createElement('button');
    sBtn.className = 'trk-btn s';
    sBtn.textContent = 'S';
    sBtn.title = '独奏';
    head.append(dot, name, mBtn, sBtn);

    head.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.trk-btn') || e.target.closest('.trk-name')) return;
      this.app.selectTrack(t.id);
    });
    mBtn.addEventListener('click', (e) => { e.stopPropagation(); this.app.toggleTrackFlag(t.id, 'muted'); });
    sBtn.addEventListener('click', (e) => { e.stopPropagation(); this.app.toggleTrackFlag(t.id, 'solo'); });
    name.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); name.blur(); }
      else if (e.key === 'Escape') { e.preventDefault(); name.textContent = (this._track(t.id) || {}).name || ''; name.blur(); }
    });
    name.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.app.selectTrack(t.id); });
    name.addEventListener('blur', () => {
      const tr = this._track(t.id);
      if (!tr) return;
      const v = (name.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
      if (!v) { name.textContent = tr.name; return; }
      if (v !== tr.name) this.app.renameTrack(t.id, v);
      name.textContent = (this._track(t.id) || tr).name;
    });

    const lane = document.createElement('div');
    lane.className = 'trk-lane';
    const canvas = document.createElement('canvas');
    lane.appendChild(canvas);

    canvas.addEventListener('pointerdown', (e) => {
      if (e.button === 2) return;
      this.app.audioUnlock();
      this.app.selectTrack(t.id);
      const tr = this._track(t.id);
      const hit = tr && tr.kind === 'audio' ? this._hitAudioClip(tr, e, canvas) : null;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
      if (hit && tr && tr.audio) {
        const clip = this._audioClip(tr);
        // 时间线音频片段拖动：移动 / 左缘裁剪 / 右缘裁剪（v0.11）
        this._drag = {
          kind: 'audio', mode: hit.mode, tid: t.id, canvas, x0: e.clientX, before: null, moved: false,
          start0: clip.start, ts0: clip.ts, te0: clip.te, dur: clip.dur, bpm: Math.max(1, Number(this.s.bpm) || 84),
        };
        return;
      }
      this._drag = { kind: 'lane', canvas };
      this._scrub(e, canvas);
    });
    canvas.addEventListener('pointermove', (e) => {
      const d = this._drag;
      if (!d || d.canvas !== canvas) return;
      if (d.kind === 'lane') { this._scrub(e, canvas); return; }
      if (d.kind !== 'audio') return;
      const tr = this._track(d.tid); if (!tr || !tr.audio) return;
      const dBeat = (e.clientX - d.x0) / Math.max(1, this.ppb);
      const snap = Number(this.s.snap) || 0.25, snapOn = !!this.s.snapOn;
      const snapBeat = (v) => snapOn ? Math.round(v / snap) * snap : Math.round(v * 100) / 100;
      const secPerBeat = 60 / d.bpm;
      if (!d.before) d.before = this.app.snapshot();
      if (d.mode === 'move') {
        let ns = Math.max(0, snapBeat(d.start0 + dBeat));
        ns = Math.max(0, Math.round(ns * 1000) / 1000);
        this.app.patchAudioClip(d.tid, { start: ns });
        if (Math.abs(ns - d.start0) > 1e-6) d.moved = true;
      } else if (d.mode === 'trim-l') {
        const minStart = Math.max(0, d.start0 - d.ts0 / secPerBeat);
        const maxStart = d.start0 + Math.max(0, d.te0 - d.ts0 - 0.05) / secPerBeat;
        let ns = snapBeat(d.start0 + dBeat);
        ns = Math.max(0, Math.round(Math.max(minStart, Math.min(maxStart, ns)) * 1000) / 1000);
        const nt = Math.round(Math.max(0, Math.min(d.dur, d.ts0 + (ns - d.start0) * secPerBeat)) * 1000) / 1000;
        this.app.patchAudioClip(d.tid, { start: ns, trimStart: nt });
        if (Math.abs(ns - d.start0) > 1e-6 || Math.abs(nt - d.ts0) > 1e-4) d.moved = true;
      } else if (d.mode === 'trim-r') {
        const nt = Math.round(Math.max(0, Math.min(d.dur, d.te0 + dBeat * secPerBeat)) * 1000) / 1000;
        this.app.patchAudioClip(d.tid, { trimEnd: nt });
        if (Math.abs(nt - d.te0) > 1e-4) d.moved = true;
      }
      this.drawLanes();
    });
    const laneEnd = () => {
      const d = this._drag;
      if (!d || d.canvas !== canvas) return;
      if (d.kind === 'lane') { this._drag = null; return; }
      if (d.kind !== 'audio') return;
      this._drag = null;
      const tr = this._track(d.tid);
      if (d.moved && tr && tr.audio) {
        const a = tr.audio;
        const msg = `音频片段：起点 ${Number(a.start || 0).toFixed(2)} 拍 · 裁剪 ${Number(a.trimStart || 0).toFixed(2)}–${Number(a.trimEnd || 0).toFixed(2)} s（${Math.max(0, Number(a.trimEnd || 0) - Number(a.trimStart || 0)).toFixed(2)} s）`;
        if (this.app.finishAudioClipEdit) this.app.finishAudioClipEdit(d.tid, d.before, msg);
        else { if (this.app.markDirty) this.app.markDirty(); this.redraw(); }
      } else this.drawLanes();
    };
    canvas.addEventListener('pointerup', laneEnd);
    canvas.addEventListener('pointercancel', laneEnd);
    canvas.addEventListener('pointermove', (e) => {
      if (this._drag) return;
      const tr = this._track(t.id);
      if (!tr || tr.kind !== 'audio') return;
      const clip = this._audioClip(tr); if (!clip || clip.clipSec <= 0) return;
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left + this.scroll.scrollLeft;
      const x1 = this.PAD + clip.start * this.ppb, x2 = x1 + clip.clipBeats * this.ppb;
      const nearEdge = Math.abs(x - x1) <= 7 || Math.abs(x - x2) <= 7;
      canvas.style.cursor = nearEdge && (x2 - x1) >= 20 ? 'col-resize' : (x > x1 && x < x2 ? 'grab' : '');
    });
    canvas.addEventListener('dblclick', () => { this.app.openRenameTrack(t.id); });

    row.append(head, lane);
    this.rowsEl.appendChild(row);
    const rec = { row, head, name, mBtn, sBtn, dot, lane, canvas, ctx: canvas.getContext('2d'), _w: 0, _dpr: 0 };
    this.rows.set(t.id, rec);
  }

  _track(tid) {
    for (const t of this.s.tracks) if (t.id === tid) return t;
    return null;
  }

  syncRows() {
    const tracks = this.s.tracks || [];
    const key = tracks.map((t) => t.id + ':' + t.kind).join('|');
    if (key !== this.HEAD_KEY) {
      this.HEAD_KEY = key;
      this.rowsEl.innerHTML = '';
      this.rows.clear();
      if (!tracks.length) {
        const em = document.createElement('div');
        em.className = 'empty';
        em.textContent = '还没有轨道 · 点上方「人声轨」或「音频轨」开始';
        this.rowsEl.appendChild(em);
      } else {
        for (const t of tracks) this._buildRow(t);
      }
    }
  }

  syncRowState() {
    for (const t of this.s.tracks || []) {
      const r = this.rows.get(t.id);
      if (!r) continue;
      r.row.classList.toggle('active', t.id === this.s.activeTrackId);
      r.name.textContent !== t.name && document.activeElement !== r.name && (r.name.textContent = t.name);
      r.mBtn.classList.toggle('on', !!t.muted);
      r.sBtn.classList.toggle('on', !!t.solo);
      r.dot.classList.toggle('audio', t.kind === 'audio');
    }
  }

  // ---------------------------------------------------------------- sizing / scroll
  redraw() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => {
      this._raf = 0;
      try { this.render(); } catch (e) { console.error('[timeline]', e); }
    });
  }

  render() {
    this.syncRows();
    this.layout();
    this.syncScroll();
    this.syncRowState();
    this.drawRuler();
    this.drawLanes();
    this.updatePlayhead();
  }

  layout() {
    const total = this.app.totalBeats();
    const contentW = Math.max(this.viewW, Math.ceil(this.PAD * 2 + total * this.ppb));
    this.contentW = contentW;
    const innerW = this.HEAD_W + contentW;
    if (this._innerW !== innerW) { this._innerW = innerW; this.inner.style.width = innerW + 'px'; }
    // v0.13：画布只开“可视窗口”大小并 sticky 固定，绘制时按 scrollLeft 平移。
    // 之前按整首歌曲宽度建 canvas（几万 CSS px × DPR），超过 Chromium 32767px 上限后
    // 画布创建失败，编排区整片白屏。
    const dpr = this.dpr;
    const vw = Math.max(1, this.viewW);
    if (this._rulerW !== vw || this._dpr !== dpr) {
      this._rulerW = vw;
      this.ruler.width = Math.round(vw * dpr);
      this.ruler.height = Math.round(24 * dpr);
      this.ruler.style.width = vw + 'px';
      this.ruler.style.height = '24px';
    }
    const rh = this.rowH, lh = this.laneH;
    for (const r of this.rows.values()) {
      if (r._rowH !== rh) {
        r._rowH = rh;
        r.row.style.height = rh + 'px';
        if (r.head) r.head.style.height = rh + 'px';
      }
      if (r._w !== vw || r._dpr !== dpr || r._lh !== lh) {
        r._w = vw;
        r._dpr = dpr;
        r._lh = lh;
        r.canvas.width = Math.round(vw * dpr);
        r.canvas.height = Math.round(lh * dpr);
        r.canvas.style.width = vw + 'px';
        r.canvas.style.height = lh + 'px';
      }
    }
    this._dpr = dpr;
  }

  onScroll() {
    if (this._sync) return;
    const sl = this.scroll.scrollLeft;
    if (Math.abs(sl - this.s.scrollX) > 0.5) {
      this.s.scrollX = sl;
      this.app.onArrangeScrolled();
    }
    this.redraw();
    this.updatePlayhead();
  }

  syncScroll() {
    const target = Math.max(0, this.s.scrollX);
    if (Math.abs(this.scroll.scrollLeft - target) > 0.5) {
      this._sync = true;
      this.scroll.scrollLeft = target;
      this._sync = false;
    }
    this.updatePlayhead();
  }

  updatePlayhead() {
    const x = this.HEAD_W + this.PAD + this.s.playhead * this.ppb - this.scroll.scrollLeft;
    const vis = x >= this.HEAD_W - 2 && x <= this.body.clientWidth + 2;
    this.playheadEl.style.visibility = vis ? 'visible' : 'hidden';
    this.playheadEl.style.left = Math.round(x) + 'px';
  }

  onWheel(e) {
    if (!(e.ctrlKey || e.metaKey)) return; // 原生滚动（纵向 / Shift 横向）
    e.preventDefault();
    const s = this.s;
    const rect = this.scroll.getBoundingClientRect();
    const localX = e.clientX - rect.left - this.HEAD_W;
    const contentX = localX + this.scroll.scrollLeft;
    const beat = Math.max(0, (contentX - this.PAD) / this.ppb);
    const factor = Math.exp(-e.deltaY * 0.0014);
    s.pxPerBeat = Math.max(28, Math.min(240, s.pxPerBeat * factor));
    const newScroll = Math.max(0, this.PAD + beat * s.pxPerBeat - localX);
    s.scrollX = newScroll;
    this._sync = true;
    this.scroll.scrollLeft = newScroll;
    this._sync = false;
    this.app.afterZoom();
  }

  // ---------------------------------------------------------------- drawing
  _rr(c, x, y, w, h, r) {
    const rr = Math.max(0, Math.min(r, w / 2, h / 2));
    c.beginPath();
    c.moveTo(x + rr, y);
    c.arcTo(x + w, y, x + w, y + h, rr);
    c.arcTo(x + w, y + h, x, y + h, rr);
    c.arcTo(x, y + h, x, y, rr);
    c.arcTo(x, y, x + w, y, rr);
    c.closePath();
  }

  _clipText(c, text, x, y, maxW) {
    if (maxW <= 8) return;
    if (c.measureText(text).width <= maxW) { c.fillText(text, x, y); return; }
    let out = '';
    for (const ch of text) {
      if (c.measureText(out + ch + '…').width > maxW) break;
      out += ch;
    }
    if (out) c.fillText(out + '…', x, y);
  }

  drawRuler() {
    const c = this.rulerCtx;
    const dpr = this.dpr;
    const w = this.contentW, h = 24, PAD = this.PAD, ppb = this.ppb;
    if (!w) return;
    const sx = this.scroll.scrollLeft || 0;
    c.setTransform(dpr, 0, 0, dpr, -sx * dpr, 0);
    c.clearRect(0, 0, w, h);
    c.fillStyle = '#171a1f';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#2a2f39';
    c.fillRect(0, h - 1, w, 1);

    const total = this.app.totalBeats();
    c.textBaseline = 'middle';
    for (let b = 0, bar = 0; b <= total + 4; b += 4, bar++) {
      const x = Math.round(PAD + b * ppb) + 0.5;
      if (x > w + 2) break;
      c.fillStyle = '#48505f';
      c.fillRect(x, 6, 1, h - 8);
      c.fillStyle = '#8f98a8';
      c.font = '600 10px Consolas, "Segoe UI", sans-serif';
      c.fillText(String(bar + 1), x + 5, 10);
      if (ppb >= 44) {
        for (let k = 1; k < 4; k++) {
          const xb = Math.round(PAD + (b + k) * ppb) + 0.5;
          if (xb > w) break;
          c.fillStyle = '#333a46';
          c.fillRect(xb, h - 6, 1, 5);
        }
      }
    }
    // 播放头标记（红/蓝三角）
    const px = PAD + this.s.playhead * ppb;
    if (px >= 0 && px <= w) {
      c.fillStyle = '#5b8def';
      c.beginPath();
      c.moveTo(px - 4.5, 0); c.lineTo(px + 4.5, 0); c.lineTo(px + 4.5, 9); c.lineTo(px, 14); c.lineTo(px - 4.5, 9);
      c.closePath();
      c.fill();
    }
  }

  _drawGrid(c, w, h) {
    const ppb = this.ppb, PAD = this.PAD;
    const total = this.app.totalBeats();
    const barW = ppb * 4;
    // 小节交替底色
    for (let b = 0, bar = 0; b <= total; b += 4, bar++) {
      if (bar % 2 === 0) continue;
      const x = PAD + b * ppb;
      if (x > w) break;
      c.fillStyle = 'rgba(255,255,255,0.018)';
      c.fillRect(x, 0, Math.min(barW, w - x), h);
    }
    // 小节线
    c.fillStyle = 'rgba(255,255,255,0.065)';
    for (let b = 0; b <= total + 4; b += 4) {
      const x = Math.round(PAD + b * ppb);
      if (x > w) break;
      c.fillRect(x, 0, 1, h);
    }
    // 拍线
    if (ppb >= 40) {
      c.fillStyle = 'rgba(255,255,255,0.028)';
      for (let b = 0; b <= total + 4; b++) {
        if (b % 4 === 0) continue;
        const x = Math.round(PAD + b * ppb);
        if (x > w) break;
        c.fillRect(x, 0, 1, h);
      }
    }
  }

  drawLanes() {
    const tracks = this.s.tracks || [];
    for (const t of tracks) {
      const r = this.rows.get(t.id);
      if (!r) continue;
      try { this.drawLane(r, t); } catch (e) { console.error('[lane]', e); }
    }
  }

  drawLane(r, t) {
    const c = r.ctx;
    const dpr = this.dpr;
    const w = this.contentW, h = this.laneH, PAD = this.PAD, ppb = this.ppb;
    const s = this.s;
    const active = t.id === s.activeTrackId;
    const sx = this.scroll.scrollLeft || 0;
    c.setTransform(dpr, 0, 0, dpr, -sx * dpr, 0);
    c.fillStyle = active ? '#14181f' : '#12151a';
    c.fillRect(0, 0, w, h);
    this._drawGrid(c, w, h);

    const y = 5, ch = h - 10, rad = 6;
    c.textBaseline = 'middle';
    if (t.kind === 'vocal') {
      const notes = t.notes || [];
      if (notes.length) {
        let s0 = Infinity, e0 = 0, lo = 127, hi = 0;
        for (const n of notes) {
          if (n.start < s0) s0 = n.start;
          if (n.start + n.dur > e0) e0 = n.start + n.dur;
          if (n.pitch < lo) lo = n.pitch;
          if (n.pitch > hi) hi = n.pitch;
        }
        if (hi - lo < 6) { const mid = (lo + hi) / 2; lo = mid - 3; hi = mid + 3; }
        const x1 = Math.max(1, PAD + s0 * ppb - 4);
        const x2 = Math.max(x1 + 26, PAD + e0 * ppb + 8);
        if (x1 <= w) {
          const cw = Math.min(x2, w) - x1;
          this._rr(c, x1, y, cw, ch, rad);
          c.fillStyle = active ? '#2e2719' : '#282216';
          c.fill();
          c.lineWidth = 1;
          c.strokeStyle = active ? '#6b5631' : '#4a3d26';
          c.stroke();

          // 片段内裁剪
          c.save();
          this._rr(c, x1, y, cw, ch, rad);
          c.clip();
          // 标题
          c.font = '600 10.5px "Segoe UI", "Microsoft YaHei", sans-serif';
          c.fillStyle = active ? '#ecd6b4' : '#c9b492';
          c.textAlign = 'left';
          const label = `人声 · ${notes.length} 个音符`;
          if (ch >= 30) {
            // 技巧汇总标签（标题行右侧）
            const tags = [];
            const seen = new Set();
            const sm = this.app.STYLE_MAP || {};
            if (t.style && t.style !== 'pop' && sm[t.style]) tags.push({ t: `唱法·${sm[t.style].label}`, c: '#e6c26a' });
            for (const n of notes) {
              for (const tg of this._techCompact(n)) { if (!seen.has(tg.t)) { seen.add(tg.t); tags.push(tg); } }
              if (tags.length >= 8) break;
            }
            let rx = x1 + cw - 7;
            const minX = x1 + 8 + Math.min(c.measureText(label).width, cw - 16) + 8;
            c.textAlign = 'right';
            c.font = '600 8.5px "Segoe UI", "Microsoft YaHei", sans-serif';
            for (let i = tags.length - 1; i >= 0; i--) {
              const tw = c.measureText(tags[i].t).width;
              if (rx - tw < minX) break;
              c.fillStyle = tags[i].c;
              c.fillText(tags[i].t, rx, y + 10.5);
              rx -= tw + 6;
            }
            c.textAlign = 'left';
            c.font = '600 10.5px "Segoe UI", "Microsoft YaHei", sans-serif';
            c.fillStyle = active ? '#ecd6b4' : '#c9b492';
          }
          this._clipText(c, label, x1 + 8, y + 10, cw - 16);

          // 迷你音符
          const top = y + 18, areaH = ch - 21;
          c.fillStyle = active ? '#e3aa63' : '#b9884d';
          for (const n of notes) {
            const nx = PAD + n.start * ppb;
            const nw = Math.max(2, n.dur * ppb - 1);
            if (nx + nw < x1 || nx > x1 + cw) continue;
            const ny = top + (1 - (n.pitch - lo) / (hi - lo)) * Math.max(1, areaH - 3);
            const bx0 = Math.max(nx, x1), bw = Math.min(nw, x1 + cw - bx0);
            c.fillStyle = active ? '#e3aa63' : '#b9884d';
            c.fillRect(bx0, Math.round(ny), bw, 3);
            // 演唱技巧标记条（迷你音符下方）：紫=倚音 绿=长音 蓝=转音 红=滑音 黄=yi 音
            const techs = n.sustain || n.grace || n.run || n.slide || n.yi;
            if (techs && bw >= 3) {
              const ty = Math.round(ny) + 4;
              const th = Math.min(3, Math.max(2, y + ch - ty));
              if (th >= 2) {
                if (n.grace) { c.fillStyle = '#c79bff'; c.fillRect(bx0, ty, Math.min(3, bw), th); }
                if (n.sustain) { c.fillStyle = '#6fd0a0'; const sx = bx0 + (n.grace ? 4 : 0); const sw = Math.max(2, bw - (n.grace ? 4 : 0) - ((n.run || n.slide || n.yi) ? 3 : 0)); c.fillRect(Math.min(sx, bx0 + bw - 2), ty, Math.min(sw, bx0 + bw - sx), 2); }
                if (n.run) { c.fillStyle = '#7fc4ea'; c.fillRect(bx0 + bw - Math.min(bw, 5), ty, Math.min(bw, 5), th); }
                if (n.slide) { c.fillStyle = '#ef8d84'; const sx = (n.slide === 'fall' || n.slide === 'rise') ? bx0 + bw - 2 : bx0; c.fillRect(sx, ty + 1, 2, Math.max(1, th - 1)); }
                if (n.yi) { c.fillStyle = '#e6c26a'; c.fillRect(bx0 + bw - 2, ty + (n.run ? 0 : 1), 2, 2); }
              }
            }
          }
          // 手动换气标记
          if (t.breaths && t.breaths.length) {
            c.fillStyle = '#5fa8d3';
            for (const b of t.breaths) {
              const bx = PAD + b * ppb;
              if (bx < x1 - 4 || bx > x1 + cw + 4) continue;
              c.fillRect(Math.round(bx) - 2, y + 2, 4, 3);
            }
          }
          c.restore();
        }
        // 换气标记在片段外也画（整轨）
        if (t.breaths && t.breaths.length) {
          c.fillStyle = 'rgba(95,168,211,0.55)';
          for (const b of t.breaths) {
            const bx = Math.round(PAD + b * ppb);
            if (bx < 0 || bx > w) continue;
            c.fillRect(bx - 1, 1, 2, 4);
          }
        }
      } else {
        c.font = '11px "Segoe UI", "Microsoft YaHei", sans-serif';
        c.fillStyle = '#5a6270';
        c.textAlign = 'left';
        c.fillText('空 · 选中后在下方钢琴卷帘里用画笔写音符，或从「人声转录」填入', PAD + 6, h / 2 + 1);
      }
      this._drawSegments(c, t, w, h);
      this._drawBadges(c, t, w, h);
    } else {
      // 音频轨（v0.11：片段可移动 / 裁剪 —— start=起始拍，trimStart/trimEnd=素材内裁剪秒数）
      const au = t.audio;
      const clip = au && au.id ? this._audioClip(t) : null;
      if (clip) {
        const x1 = PAD + clip.start * this.ppb;
        const x2 = x1 + clip.clipBeats * this.ppb;
        const drawW = Math.min(x2, w) - x1;
        if (drawW > 4 && x2 > 0) {
          this._rr(c, x1, y, drawW, ch, rad);
          c.fillStyle = active ? '#192834' : '#16222c';
          c.fill();
          c.lineWidth = 1;
          c.strokeStyle = active ? '#35597a' : '#294560';
          c.stroke();
          c.save();
          this._rr(c, x1, y, drawW, ch, rad);
          c.clip();

          c.font = '600 10.5px "Segoe UI", "Microsoft YaHei", sans-serif';
          c.fillStyle = active ? '#cfe3f4' : '#a9c2d6';
          c.textAlign = 'left';
          const trimmed = clip.ts > 0.005 || clip.te < clip.dur - 0.005;
          let label = `音频 · ${au.name || '素材'}${clip.clipSec ? ' · ' + clip.clipSec.toFixed(1) + 's' : ''}${trimmed ? ` · ✂${clip.ts.toFixed(1)}–${clip.te.toFixed(1)}s` : ''}${clip.start > 0.005 ? ` · 起点${clip.start.toFixed(1)}拍` : ''}`;
          this._clipText(c, label, Math.max(4, x1 + 8), y + 10, Math.max(20, Math.min(x2, w) - Math.max(x1, 0) - 16));

          const peaks = au.peaks;
          const top = y + 17, bot = y + ch - 4;
          const mid = (top + bot) / 2, amp = Math.max(1, (bot - top) / 2);
          // 只绘制可视窗口内的波形，避免长音频在每次滚动重绘时遍历整首（几万次 fillRect）
          const visL = sx - 4, visR = sx + this.viewW + 4;
          if (peaks && peaks.length && clip.dur > 0) {
            c.fillStyle = active ? '#6fb0d8' : '#4f8bb3';
            const step = clip.clipBeats * this.ppb > 420 ? 2 : 1.5;
            const xs = Math.max(visL, x1 + 4), xe = Math.min(visR, w, x1 + drawW - 3);
            for (let x = xs; x < xe; x += step) {
              const tt = (x - x1) / Math.max(1, x2 - x1);
              const srcT = (clip.ts + Math.max(0, Math.min(1, tt)) * clip.clipSec) / clip.dur;
              const idx = Math.max(0, Math.min(peaks.length - 1, Math.floor(srcT * peaks.length)));
              const a = Math.max(0.7, Math.min(1, peaks[idx]) * (amp - 1));
              c.fillRect(x, mid - a, Math.max(1, step - 0.6), a * 2);
            }
          } else {
            c.fillStyle = '#3d6482';
            const xs = Math.max(visL, x1 + 5), xe = Math.min(visR, w, x1 + drawW - 4);
            for (let x = xs; x < xe; x += 4) {
              const hh = 3 + ((x * 13) % Math.max(3, Math.floor(amp * 2)));
              c.fillRect(x, mid - hh / 2, 2, hh);
            }
          }
          c.restore();
          // 选中时高亮左右裁剪边缘（可拖动）
          if (active) {
            c.fillStyle = 'rgba(127,184,230,0.9)';
            const lx = Math.max(0, Math.min(w - 2, Math.round(x1)));
            const rx = Math.max(0, Math.min(w - 2, Math.round(x2) - 2));
            if (x1 >= -1 && x1 < w) c.fillRect(lx, y, 2, ch);
            if (x2 > 0 && x2 <= w + 1) c.fillRect(rx, y, 2, ch);
          }
        }
      } else {
        c.font = '11px "Segoe UI", "Microsoft YaHei", sans-serif';
        c.fillStyle = '#5a6270';
        c.textAlign = 'left';
        c.fillText('空 · 从左侧「音频工具」上传音频并添加到轨道，或点击右侧「替换音频素材」', PAD + 6, h / 2 + 1);
      }
      this._drawSegments(c, t, w, h);
      this._drawBadges(c, t, w, h);
    }
  }

  // v0.11：音频片段几何（时间线起始拍 + 素材内裁剪区间）
  _audioClip(t) {
    const a = t && t.audio; if (!a || !a.id) return null;
    const dur = Math.max(0, Number(a.duration) || 0);
    const ts = Math.max(0, Math.min(dur, Number(a.trimStart) || 0));
    const teIn = a.trimEnd == null ? dur : Number(a.trimEnd);
    const te = dur > 0 ? Math.max(ts, Math.min(dur, Number.isFinite(teIn) ? teIn : dur)) : 0;
    const clipSec = Math.max(0, te - ts);
    const start = Math.max(0, Number(a.start) || 0);
    return { dur, ts, te, clipSec, start, clipBeats: clipSec * this.s.bpm / 60 };
  }
  _hitAudioClip(t, e, canvas) {
    const clip = this._audioClip(t); if (!clip || clip.clipSec <= 0) return null;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left + this.scroll.scrollLeft;
    const x1 = this.PAD + clip.start * this.ppb, x2 = x1 + clip.clipBeats * this.ppb;
    const tol = 7;
    if (x2 - x1 < 20) return (x >= x1 - tol && x <= x2 + tol) ? { mode: 'move' } : null;
    if (Math.abs(x - x1) <= tol) return { mode: 'trim-l' };
    if (Math.abs(x - x2) <= tol) return { mode: 'trim-r' };
    if (x > x1 && x < x2) return { mode: 'move' };
    return null;
  }

  // ---------------------------------------------------------------- 演唱技巧 / 片段声道 / 角标（v0.4-v0.5）
  _techCompact(n) {
    const out = [];
    if (!n) return out;
    if (n.sustain) out.push({ t: ({ hold: '长音—', cresc: '长音↗', dim: '长音↘', swell: '长音⌒' }[n.sustain] || '长音'), c: '#6fd0a0' });
    if (n.grace) out.push({ t: `${n.grace.kind === 'mordent' ? '波音' : (n.grace.kind === 'double' ? '复倚' : '倚音')}${n.grace.dir === 'up' ? '↑' : '↓'}${n.grace.semis}`, c: '#c79bff' });
    if (n.run) out.push({ t: `转音${n.run.dir === 'up' ? '↗' : '↘'}${n.run.steps}`, c: '#7fc4ea' });
    if (n.slide) out.push({ t: ({ up: '滑入↗', down: '滑入↘', fall: '滑尾↘', rise: '滑尾↗' }[n.slide.kind] || '滑音'), c: '#ef8d84' });
    if (n.yi) out.push({ t: `yi·${n.yi.vowel}`, c: '#e6c26a' });
    return out;
  }

  _drawSegments(c, t, w, h) {
    const segs = t.segments || [];
    if (!segs.length) return;
    const ppb = this.ppb, PAD = this.PAD;
    const COL = ['#5b8def', '#dfa15a', '#5cb98a', '#c77dff', '#e0685e', '#5fa8d3', '#e0b15c', '#9aa4b5'];
    for (const s of segs) {
      const a = Math.round(PAD + s.start * ppb), b = Math.round(PAD + s.end * ppb);
      if (b < 0 || a > w) continue;
      const x = Math.max(0, a), cw = Math.min(w, b) - x;
      if (cw <= 1) continue;
      const ch = s.channel || t.channel || 0;
      const col = ch ? COL[(ch - 1) % COL.length] : '#8a92a0';
      c.save();
      c.globalAlpha = 0.16; c.fillStyle = col; c.fillRect(x, 0, cw, h - 2);
      c.globalAlpha = 1; c.fillStyle = col; c.fillRect(x, 0, cw, 2);
      c.fillRect(x, 0, 1, h - 2); if (cw > 2) c.fillRect(x + cw - 1, 0, 1, h - 2);
      c.font = '600 9px Consolas, monospace'; c.textAlign = 'left';
      const label = `CH${ch || '自动'}${Math.abs(s.gain) > 0.01 ? ` ${s.gain > 0 ? '+' : ''}${Number(s.gain).toFixed(1)}dB` : ''}`;
      this._clipText(c, label, x + 4, h - 7, cw - 8);
      c.restore();
    }
    c.textAlign = 'left';
  }

  // 轨道角标列表（静音/独奏单独画；测试可直接读取）
  badgeList(t) {
    const ft = [];
    const sm = this.app.STYLE_MAP || {};
    if (t.kind === 'vocal' && t.style && t.style !== 'pop' && sm[t.style]) ft.push(`唱法·${sm[t.style].label}`);
    if (t.chorus && t.chorus.enabled && (t.chorus.voices || []).length) ft.push(`合唱×${t.chorus.voices.length + 1}`);
    if (t.canon && t.canon.enabled) ft.push(`卡农×${t.canon.parts}`);
    if (t.octave) ft.push(`${t.octave > 0 ? '+' : ''}${t.octave}八度`);
    if (t.channel) ft.push(`CH${t.channel}`);
    if (t.pos && (Math.abs(t.pos.x) > 0.001 || t.pos.y > 0.001)) ft.push(`空间${Math.round(t.pos.x * 100)}/${Math.round(t.pos.y * 100)}`);
    if (t.transpose) ft.push(`${t.transpose > 0 ? '+' : ''}${t.transpose}半音`);
    return ft;
  }

  // 静音 / 独奏 / 唱法 / 移调 / 八度 / 合唱 / 卡农 / 声道 / 虚拟位置角标（贴着当前可见区域右侧）
  _drawBadges(c, t, w, h) {
    const viewRight = Math.min(w, this.scroll.scrollLeft + this.viewW);
    c.textAlign = 'right';
    if (t.muted || t.solo) {
      c.font = '600 9.5px "Segoe UI", sans-serif';
      const tag = t.solo ? 'SOLO' : 'MUTE';
      const tw = c.measureText(tag).width + 10;
      const bx = Math.max(this.scroll.scrollLeft + 8, viewRight - tw - 8);
      this._rr(c, bx, 3, tw, 15, 4);
      c.fillStyle = t.solo ? 'rgba(91,141,239,0.22)' : 'rgba(223,161,90,0.2)';
      c.fill();
      c.fillStyle = t.solo ? '#9db9f5' : '#e6b67c';
      c.fillText(tag, bx + tw - 5, 11.5);
    }
    const ft = this.badgeList(t);
    if (ft.length) {
      c.font = '600 9px Consolas, monospace';
      let rx = viewRight - 8;
      const minX = this.scroll.scrollLeft + 6;
      for (let i = ft.length - 1; i >= 0; i--) {
        const s = ft[i];
        const tw = c.measureText(s).width + 8;
        const bx = rx - tw;
        if (bx < minX) break;
        this._rr(c, bx, h - 16, tw, 13, 3);
        c.fillStyle = 'rgba(20,24,31,0.78)';
        c.fill();
        c.fillStyle = s.indexOf('唱法·') === 0 ? '#e6c26a' : (i === 0 ? '#e3aa63' : '#9db9f5');
        c.fillText(s, rx - 4, h - 9.5);
        rx = bx - 4;
      }
    }
    c.textAlign = 'left';
  }
}
window.Timeline = Timeline;
