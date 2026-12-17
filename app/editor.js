/* PillowSinger · 钢琴卷帘（Canvas 绘制 + 交互；平面简约配色） */
class PianoRoll {
  constructor(canvas, app) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.app = app;
    this.w = 0; this.h = 0; this.dpr = 1;
    this.KEY_W = 62;
    this.RULER_H = 26;
    this.MIN_P = 36;   // C2
    this.MAX_P = 96;   // C7
    this.drag = null;
    this.heldKeys = new Set();
    this._raf = 0;

    canvas.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    canvas.addEventListener('pointermove', (e) => this.onPointerMove(e));
    canvas.addEventListener('pointerup', (e) => this.onPointerUp(e));
    canvas.addEventListener('pointercancel', (e) => this.onPointerUp(e));
    canvas.addEventListener('pointerleave', () => { if (!this.drag) this.setCursor('default'); });
    canvas.addEventListener('contextmenu', (e) => this.onContextMenu(e));
    canvas.addEventListener('dblclick', (e) => this.onDblClick(e));
    canvas.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });

    if (window.ResizeObserver) {
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(canvas.parentElement);
    }
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  // ---------------------------------------------------------------- view
  get s() { return this.app.state; }
  get notes() { return this.app.notes(); }
  get ppb() { return this.s.pxPerBeat; }
  get rowH() { return this.s.rowH; }
  get scrollX() { return this.s.scrollX; }
  get scrollY() { return this.s.scrollY; }
  get gridW() { return Math.max(20, this.w - this.KEY_W); }
  get gridH() { return Math.max(20, this.h - this.RULER_H); }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const r = parent.getBoundingClientRect();
    const w = Math.max(100, Math.round(r.width));
    const h = Math.max(100, Math.round(r.height));
    if (w === this.w && h === this.h && this.canvas.width) { this.clampScroll(); return; }
    this.w = w; this.h = h;
    this.dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.clampScroll();
    this.app.onViewChanged();
    this.redraw();
  }

  totalBeats() {
    let mx = 0;
    for (const n of this.notes) mx = Math.max(mx, n.start + n.dur);
    return Math.max(16, Math.ceil((mx + 4) / 4) * 4);
  }

  beatToX(b) { return this.KEY_W + b * this.ppb - this.scrollX; }
  xToBeat(x) { return (x - this.KEY_W + this.scrollX) / this.ppb; }
  pitchToY(p) { return this.RULER_H + (this.MAX_P - p) * this.rowH - this.scrollY; }
  yToPitch(y) { return this.MAX_P - Math.floor((y - this.RULER_H + this.scrollY) / this.rowH); }

  clampScroll() {
    const s = this.s;
    s.scrollX = Math.max(0, Math.min(s.scrollX, Math.max(0, this.totalBeats() * this.ppb - this.gridW + 48)));
    s.scrollY = Math.max(0, Math.min(s.scrollY, Math.max(0, (this.MAX_P - this.MIN_P + 1) * this.rowH - this.gridH + this.rowH)));
  }

  scrollToPitchCenter(pitch) {
    const target = (this.MAX_P - pitch + 0.5) * this.rowH - this.gridH / 2;
    this.s.scrollY = Math.max(0, target);
    this.clampScroll();
  }

  ensurePitchVisible(pitch) {
    const y = this.pitchToY(pitch);
    if (y < this.RULER_H || y + this.rowH > this.h - 4) {
      this.scrollToPitchCenter(pitch);
      this.app.syncScrollUI();
    }
  }

  redraw() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => {
      this._raf = 0;
      this.draw();
    });
  }

  setCursor(c) { if (this.canvas.style.cursor !== c) this.canvas.style.cursor = c; }

  // ---------------------------------------------------------------- hit test
  hitNote(x, y) {
    const notes = this.notes;
    for (let i = notes.length - 1; i >= 0; i--) {
      const n = notes[i];
      const x1 = this.beatToX(n.start);
      const x2 = this.beatToX(n.start + n.dur);
      const yt = this.pitchToY(n.pitch);
      const yb = yt + this.rowH;
      if (y >= yt && y < yb && x >= x1 - 2 && x <= x2 + 4) {
        return { note: n, edge: x2 - x <= 8 && x2 - x1 > 10 };
      }
    }
    return null;
  }

  // ---------------------------------------------------------------- drawing
  draw() {
    const c = this.ctx;
    const w = this.w, h = this.h, dpr = this.dpr;
    if (!w || !h) return;
    const s = this.s;
    const KEY_W = this.KEY_W, RULER_H = this.RULER_H, rowH = this.rowH, ppb = this.ppb;
    const track = this.app.activeTrack();
    const isVocal = track && track.kind === 'vocal';

    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = '#14161a';
    c.fillRect(0, 0, w, h);

    const rowTop = Math.floor(this.scrollY / rowH);
    const rowsVisible = Math.ceil(this.gridH / rowH) + 2;
    const topPitch = this.MAX_P - rowTop;

    // ---- 行背景
    for (let i = -1; i <= rowsVisible; i++) {
      const p = topPitch - i;
      if (p < this.MIN_P - 1 || p > this.MAX_P + 1) continue;
      const y = RULER_H + (rowTop + i) * rowH - this.scrollY;
      const isBlack = MIDI.isBlack(p);
      let bg = isBlack ? '#13151a' : '#181b20';
      if (!isBlack && p % 12 === 0) bg = '#1b1e25';
      c.fillStyle = bg;
      c.fillRect(KEY_W, y, this.gridW, rowH);
      c.fillStyle = 'rgba(255,255,255,0.035)';
      c.fillRect(KEY_W, y + rowH - 1, this.gridW, 1);
      if (p % 12 === 0 && p > this.MIN_P) {
        c.fillStyle = 'rgba(255,255,255,0.08)';
        c.fillRect(KEY_W, y, this.gridW, 1);
      }
    }

    // ---- 小节交替底色
    for (let bb = Math.max(0, Math.floor(this.scrollX / ppb / 4) * 4); bb * ppb < this.scrollX + this.gridW + 4 * ppb; bb += 8) {
      const x1 = this.beatToX(bb), x2 = this.beatToX(bb + 4);
      const ax = Math.max(KEY_W, x1), bx = Math.min(w, x2);
      if (bx > ax) {
        c.fillStyle = 'rgba(255,255,255,0.016)';
        c.fillRect(ax, RULER_H, bx - ax, this.gridH);
      }
    }

    // ---- 垂直网格
    const snap = s.snap || 0.25;
    const subVisible = ppb * snap >= 6;
    const beatFrom = Math.max(0, Math.floor(this.scrollX / ppb));
    const beatTo = Math.ceil((this.scrollX + this.gridW) / ppb) + 1;
    for (let b = beatFrom; b <= beatTo; b++) {
      const x = Math.round(this.beatToX(b));
      if (x < KEY_W || x > w) continue;
      const isBar = b % 4 === 0;
      c.fillStyle = isBar ? 'rgba(255,255,255,0.11)' : 'rgba(255,255,255,0.05)';
      c.fillRect(x, RULER_H, 1, this.gridH);
    }
    if (subVisible) {
      const b0 = Math.floor(this.scrollX / ppb / snap) * snap;
      const bMax = (this.scrollX + this.gridW + 40) / ppb;
      c.fillStyle = 'rgba(255,255,255,0.025)';
      for (let b = b0; b <= bMax; b += snap) {
        if (b < 0) continue;
        const rounded = Math.round(b / snap) * snap;
        if (Math.abs(rounded - Math.round(rounded)) < 1e-6) continue;
        const x = Math.round(this.beatToX(rounded));
        if (x < KEY_W || x > w) continue;
        c.fillRect(x, RULER_H, 1, this.gridH);
      }
    }

    // ---- 乐句 / 换气标记（v0.13.2：自动断句 + 手动换气都可见）
    if (isVocal && this.app.state.ui.showMarks !== false) {
      const manual = (track.breaths || []).slice();
      const nearManual = (b) => manual.some((m) => Math.abs(m - b) < 0.18);
      // 自动乐句边界：音符间隙 >= 0.35 拍（蓝色虚线 + 小圆点）
      for (const b of (this.app.autoBreathBeats ? this.app.autoBreathBeats(track) : [])) {
        if (nearManual(b)) continue;
        const x = Math.round(this.beatToX(b));
        if (x < KEY_W - 2 || x > w + 2) continue;
        c.strokeStyle = 'rgba(95,168,211,0.30)';
        c.setLineDash([2, 5]); c.lineWidth = 1;
        c.beginPath(); c.moveTo(x + 0.5, RULER_H + 15); c.lineTo(x + 0.5, h); c.stroke();
        c.setLineDash([]);
        c.fillStyle = 'rgba(95,168,211,0.85)';
        c.beginPath(); c.arc(x + 0.5, RULER_H + 5, 2.5, 0, Math.PI * 2); c.fill();
        if (ppb >= 52) {
          c.fillStyle = '#6fb4dd'; c.font = '600 8px "Microsoft YaHei", "Segoe UI", sans-serif';
          c.textAlign = 'center'; c.textBaseline = 'middle';
          c.fillText('句', x + 0.5, RULER_H + 11);
          c.textAlign = 'start';
        }
      }
      // 手动换气：实心旗标 + 吸（ stronger ）
      for (const b of manual) {
        const x = Math.round(this.beatToX(b));
        if (x < KEY_W - 2 || x > w + 2) continue;
        c.strokeStyle = 'rgba(95,168,211,0.62)';
        c.setLineDash([3, 4]); c.lineWidth = 1;
        c.beginPath(); c.moveTo(x + 0.5, RULER_H); c.lineTo(x + 0.5, h); c.stroke();
        c.setLineDash([]);
        c.fillStyle = '#5fa8d3';
        c.beginPath();
        c.moveTo(x - 5, RULER_H + 2); c.lineTo(x + 6, RULER_H + 2); c.lineTo(x + 6, RULER_H + 9); c.lineTo(x, RULER_H + 13); c.lineTo(x - 5, RULER_H + 9);
        c.closePath(); c.fill();
        if (ppb >= 34) {
          c.fillStyle = '#0d1418';
          c.font = '600 8px "Microsoft YaHei", "Segoe UI", sans-serif';
          c.textBaseline = 'middle'; c.textAlign = 'center';
          c.fillText('吸', x + 0.5, RULER_H + 7.5);
          c.textAlign = 'start';
        }
      }
    }

    // ---- 无卷帘提示
    if (!isVocal) {
      c.fillStyle = '#8a92a0';
      c.font = '13px "Segoe UI", "Microsoft YaHei", sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(track ? '当前选中的是音频轨 · 请在编排区点击人声轨编辑钢琴卷帘' : '还没有轨道 · 在编排区添加人声轨开始创作', KEY_W + this.gridW / 2, RULER_H + this.gridH / 2);
      c.textAlign = 'start'; c.textBaseline = 'alphabetic';
    }

    // ---- 音符
    const playing = s.transport.playing;
    const ph = s.playhead;
    const recIds = new Set();
    if (s.transport.recording && s.transport.recActive) {
      for (const v of s.transport.recActive.values()) recIds.add(v.id);
    }
    const notes = isVocal ? this.notes : [];
    for (const n of notes) {
      const x1 = this.beatToX(n.start);
      const x2 = this.beatToX(n.start + n.dur);
      if (x2 < KEY_W - 4 || x1 > w + 4) continue;
      const yt = this.pitchToY(n.pitch);
      if (yt + rowH < RULER_H || yt > h) continue;
      const nx = Math.max(x1, KEY_W);
      const nw = Math.max(2, x2 - nx - 1);
      const ny = yt + 1;
      const nh = Math.max(4, rowH - 2);
      const r = Math.min(4, nh / 2, nw / 2);
      const selected = s.selection.has(n.id);
      const active = playing && ph >= n.start && ph < n.start + n.dur;
      const isRec = recIds.has(n.id);

      let fill = '#c98f4c', stroke = '#e3b277', textCol = '#1b1408', lw = 1;
      if (selected) { fill = '#f0bc78'; stroke = '#ffffff'; lw = 1.5; }
      else if (isRec) { fill = '#e0685e'; stroke = '#ffb0a8'; textCol = '#210706'; }
      else if (active) { fill = '#f6d3a4'; stroke = '#ffffff'; }
      if (!selected && !isRec) {
        const v = Math.max(0.35, Math.min(1, (n.vel || 100) / 110));
        c.globalAlpha = 0.62 + 0.38 * v;
      }

      c.beginPath();
      c.moveTo(nx + r, ny);
      c.arcTo(nx + nw, ny, nx + nw, ny + nh, r);
      c.arcTo(nx + nw, ny + nh, nx, ny + nh, r);
      c.arcTo(nx, ny + nh, nx, ny, r);
      c.arcTo(nx, ny, nx + nw, ny, r);
      c.closePath();
      c.fillStyle = fill;
      c.fill();
      c.lineWidth = lw;
      c.strokeStyle = stroke;
      c.stroke();

      // 力度条
      if (nh >= 12) {
        const vw = Math.max(0, (nw - 6) * Math.min(1, (n.vel || 100) / 127));
        c.fillStyle = 'rgba(60,24,0,0.32)';
        c.fillRect(nx + 3, ny + nh - 3, vw, 1.5);
      }
      // 选中时右缘把手
      if (selected && nh >= 10) {
        c.fillStyle = 'rgba(20,30,50,0.55)';
        const hw = 2, hh = Math.max(4, nh - 8);
        c.fillRect(nx + nw - 3.5, ny + (nh - hh) / 2, hw, hh);
      }
      // 演唱技巧标记（v0.5：长音 / 倚音 / 转音 / 滑音 / yi 音）
      if (n.sustain || n.grace || n.run || n.slide || n.yi) this._drawTech(c, n, nx, ny, nw, nh);
      // 歌词
      if (nh >= 11 && nw >= 14) {
        const fs = Math.max(9, Math.min(13, Math.floor(nh - 4)));
        c.font = `600 ${fs}px "Microsoft YaHei", "Segoe UI", sans-serif`;
        c.textBaseline = 'middle';
        c.textAlign = 'center';
        const lyric = n.lyric || '啦';
        let label = lyric;
        const maxW = nw - 8;
        if (maxW > 6 && c.measureText(label).width > maxW) {
          label = '';
          for (const ch of lyric) {
            if (c.measureText(label + ch + '…').width > maxW) break;
            label += ch;
          }
          if (label && maxW > 8) label += '…';
        }
        if (label) {
          c.fillStyle = textCol;
          c.fillText(label, nx + nw / 2, ny + nh / 2 - 0.5);
        }
        c.textAlign = 'start';
      }
      c.globalAlpha = 1;
    }

    // ---- 选框
    if (this.drag && this.drag.type === 'marquee') {
      const d = this.drag;
      const x = Math.min(d.x0, d.x1), y = Math.min(d.y0, d.y1);
      const ww = Math.abs(d.x1 - d.x0), hh = Math.abs(d.y1 - d.y0);
      c.fillStyle = 'rgba(91,141,239,0.12)';
      c.strokeStyle = '#5b8def';
      c.lineWidth = 1;
      c.fillRect(x, y, ww, hh);
      c.strokeRect(Math.round(x) + 0.5, Math.round(y) + 0.5, Math.round(ww), Math.round(hh));
    }

    // ---- 播放头
    const px = this.beatToX(ph);
    if (px >= KEY_W - 1 && px <= w + 1) {
      c.fillStyle = '#5b8def';
      c.fillRect(Math.round(px) - 1, RULER_H, 2, this.gridH);
      c.beginPath();
      c.moveTo(px - 5.5, RULER_H - 9);
      c.lineTo(px + 5.5, RULER_H - 9);
      c.lineTo(px + 5.5, RULER_H - 4);
      c.lineTo(px, RULER_H + 2);
      c.lineTo(px - 5.5, RULER_H - 4);
      c.closePath();
      c.fill();
    }

    // ---- 标尺
    c.fillStyle = '#171a1f';
    c.fillRect(0, 0, w, RULER_H);
    c.fillStyle = '#2a2f39';
    c.fillRect(0, RULER_H - 1, w, 1);
    c.textBaseline = 'middle';
    const bStart = Math.floor(this.scrollX / ppb);
    const bEnd = Math.ceil((this.scrollX + this.gridW) / ppb) + 1;
    for (let b = Math.max(0, bStart); b <= bEnd; b++) {
      const x = this.beatToX(b);
      if (x < KEY_W - 0.5 || x > w) continue;
      const isBar = b % 4 === 0;
      c.fillStyle = isBar ? '#4a5364' : '#343b48';
      c.fillRect(Math.round(x), isBar ? 5 : RULER_H - 8, 1, isBar ? RULER_H - 6 : 7);
      if (isBar) {
        c.fillStyle = '#7c8698';
        c.font = '10px Consolas, "Segoe UI", sans-serif';
        c.fillText(String(b / 4 + 1), Math.round(x) + 5, 12);
        if (ppb >= 70) {
          for (let k = 1; k < 4; k++) {
            const xb = this.beatToX(b + k);
            if (xb > KEY_W && xb < w) {
              c.fillStyle = '#343b48';
              c.fillRect(Math.round(xb), RULER_H - 5, 1, 4);
            }
          }
        }
      }
    }
    // 标尺左上角
    c.fillStyle = '#171a1f';
    c.fillRect(0, 0, KEY_W, RULER_H);
    c.fillStyle = '#2a2f39';
    c.fillRect(KEY_W - 1, 0, 1, RULER_H);
    c.fillStyle = '#646c79';
    c.font = '600 9.5px "Segoe UI", sans-serif';
    c.textAlign = 'center';
    c.fillText('KEY', KEY_W / 2, RULER_H / 2 + 0.5);
    c.textAlign = 'start';

    // ---- 左侧琴键
    const held = new Set(this.heldKeys);
    if (this.app.midiHeldKeys) for (const k of this.app.midiHeldKeys) held.add(k);
    for (let i = -1; i <= rowsVisible; i++) {
      const p = topPitch - i;
      if (p < this.MIN_P || p > this.MAX_P) continue;
      const y = RULER_H + (rowTop + i) * rowH - this.scrollY;
      if (y + rowH < RULER_H || y > h) continue;
      const isBlack = MIDI.isBlack(p);
      const pressed = held.has(p);
      const keyActive = playing && notes.some((n) => n.pitch === p && ph >= n.start && ph < n.start + n.dur);
      if (!isBlack) {
        c.fillStyle = pressed ? '#5b8def' : keyActive ? '#c9d6f2' : '#d7dce5';
        c.fillRect(0, y, KEY_W - 1, rowH - 1);
        c.fillStyle = 'rgba(20,24,32,0.25)';
        c.fillRect(0, y + rowH - 1, KEY_W - 1, 1);
        c.fillStyle = 'rgba(20,24,32,0.12)';
        c.fillRect(KEY_W - 2, y, 1, rowH - 1);
      } else {
        c.fillStyle = '#1e222a';
        c.fillRect(0, y, KEY_W - 1, rowH - 1);
        c.fillStyle = pressed ? '#5b8def' : keyActive ? '#8da6d8' : '#14171c';
        c.fillRect(0, y, Math.round(KEY_W * 0.62), rowH - 1);
        c.fillStyle = 'rgba(0,0,0,0.35)';
        c.fillRect(Math.round(KEY_W * 0.62) - 1, y, 1, rowH - 1);
      }
      if (!isBlack && p % 12 === 0) {
        c.fillStyle = pressed ? '#ffffff' : '#5b6475';
        c.font = `600 ${Math.max(8, Math.min(11, rowH - 4))}px "Segoe UI", sans-serif`;
        c.textAlign = 'right';
        c.textBaseline = 'middle';
        c.fillText(MIDI.noteName(p), KEY_W - 6, y + rowH / 2);
        c.textAlign = 'start';
      }
    }
    c.fillStyle = '#2a2f39';
    c.fillRect(KEY_W - 1, 0, 1, h);
  }

  // ---------------------------------------------------------------- 演唱技巧标记（v0.5）
  _drawTech(c, n, nx, ny, nw, nh) {
    const x2 = nx + nw;
    // 底部彩条：单一技巧铺满，多技巧按比例分段（紫=倚音 绿=长音 红=滑音 蓝=转音 黄=yi 音）
    if (nw >= 6) {
      const by = ny + nh - 3.5, bh = Math.min(3, Math.max(1.5, nh / 5));
      const segs = [];
      if (n.grace) segs.push(['#c79bff', 0.22]);
      if (n.sustain) segs.push(['#3fa877', 0.30]);
      if (n.slide) segs.push(['#e0685e', 0.22]);
      if (n.run) segs.push(['#4b9fd0', 0.22]);
      if (n.yi) segs.push(['#d9a742', 0.16]);
      if (segs.length === 1) {
        c.fillStyle = segs[0][0];
        c.fillRect(nx + 2, by, Math.max(2, nw - 4), bh);
      } else {
        let cx = nx + 2; const totalW = Math.max(2, nw - 4);
        for (const [col, fr] of segs) {
          const w0 = Math.max(2, totalW * fr);
          c.fillStyle = col;
          c.fillRect(cx, by, Math.max(0, Math.min(w0, x2 - 2 - cx)), bh);
          cx += w0;
          if (cx >= x2 - 2) break;
        }
      }
      // 长音形态曲线：保持（平）/ 渐强（上升）/ 渐弱（下降）/ 枣核（拱形）
      if (n.sustain && nw >= 18 && nh >= 15) {
        c.strokeStyle = 'rgba(18,44,30,0.75)'; c.lineWidth = 1.3;
        const xa = nx + 3, xb = x2 - 3, yb = ny + nh - 6.5, yh = Math.min(nh * 0.4, 8);
        c.beginPath();
        if (n.sustain === 'cresc') { c.moveTo(xa, yb); c.lineTo(xb, yb - yh); }
        else if (n.sustain === 'dim') { c.moveTo(xa, yb - yh); c.lineTo(xb, yb); }
        else if (n.sustain === 'swell') { c.moveTo(xa, yb); c.quadraticCurveTo((xa + xb) / 2, yb - yh * 2, xb, yb); }
        else { c.moveTo(xa, yb - yh * 0.5); c.lineTo(xb, yb - yh * 0.5); }
        c.stroke();
      }
    }
    // 角标文字（音符足够大时显示）
    if (nh >= 13 && nw >= 30) {
      const fs = Math.max(7.5, Math.min(9, nh - 6));
      c.font = `600 ${fs}px "Segoe UI", "Microsoft YaHei", sans-serif`;
      c.textBaseline = 'middle';
      const g = [];
      if (n.grace) g.push({ t: (n.grace.kind === 'mordent' ? '波' : n.grace.kind === 'double' ? '复' : '倚') + (n.grace.dir === 'down' ? '↘' : '↗'), col: '#4b2f6b' });
      if (n.slide) { const sk = n.slide.kind; g.push({ t: sk === 'up' ? '滑入↗' : sk === 'down' ? '滑入↘' : sk === 'fall' ? '滑尾↘' : '滑尾↗', col: '#7a221b' }); }
      if (n.run) g.push({ t: '转' + (n.run.dir === 'down' ? '↘' : '↗'), col: '#123a52' });
      if (n.yi) g.push({ t: 'yi', col: '#5a3c00' });
      let lx = nx + 3, rightUsed = 0;
      for (let i = 0; i < g.length; i++) {
        const tw = c.measureText(g[i].t).width;
        if (i >= 2 || (g.length === 1 && n.yi)) {
          if (rightUsed + tw + 4 > nw - 8) continue;
          c.fillStyle = g[i].col; c.textAlign = 'right';
          c.fillText(g[i].t, x2 - 3 - rightUsed, ny + 6.5);
          rightUsed += tw + 3;
        } else {
          if (lx + tw > x2 - 6) { c.fillStyle = g[i].col; c.textAlign = 'right'; c.fillText(g[i].t, x2 - 3 - rightUsed, ny + 6.5); rightUsed += tw + 3; continue; }
          c.fillStyle = g[i].col; c.textAlign = 'left';
          c.fillText(g[i].t, lx, ny + 6.5);
          lx += tw + 2;
        }
      }
      c.textAlign = 'start';
    }
  }

  // ---------------------------------------------------------------- pointer
  pos(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  snapBeat(beat) {
    const snap = this.s.snapOn === false ? 0.001 : (this.s.snap || 0.25);
    return Math.max(0, Math.round(beat / snap) * snap);
  }

  onPointerDown(e) {
    if (e.button === 2) return;
    this.app.closeRollMenu();
    this.app.audioUnlock();
    const { x, y } = this.pos(e);
    const s = this.s;
    try { this.canvas.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
    const track = this.app.activeTrack();
    const isVocal = track && track.kind === 'vocal';

    // 琴键区
    if (x < this.KEY_W && y >= this.RULER_H) {
      const p = Math.min(this.MAX_P, Math.max(this.MIN_P, this.yToPitch(y)));
      this.heldKeys.add(p);
      this.app.noteOn(p); // 长按：按下开始持续发声，pointerup 才释放
      this.drag = { type: 'key', pitch: p };
      // 琴键高亮放到下一帧，避免整张卷帘重绘阻塞音频起始。
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => this.redraw());
      else this.redraw();
      return;
    }
    // 标尺区
    if (y < this.RULER_H) {
      this.drag = { type: 'ruler' };
      this.app.setPlayhead(Math.max(0, Math.round(this.xToBeat(x) * 4) / 4));
      return;
    }
    if (x < this.KEY_W || !isVocal) return;

    const hit = this.hitNote(x, y);
    const tool = s.tool;

    // v0.6 多工具（Audacity Multi-tool）：Alt + 点击音符直接删除
    if (tool === 'multi' && hit && e.altKey) {
      const before = this.app.snapshot();
      this.app.deleteNote(hit.note);
      this.app.pushUndoSnapshot(before);
      this.app.markDirty();
      this.redraw();
      return;
    }

    if (tool === 'eraser') {
      if (hit) {
        const before = this.app.snapshot();
        this.app.deleteNote(hit.note);
        this.app.pushUndoSnapshot(before);
        this.app.markDirty();
      }
      this.redraw();
      return;
    }

    if (hit) {
      const note = hit.note;
      if (hit.edge) {
        this.app.selectOnly(note.id);
        this.drag = { type: 'resize', id: note.id, startX: x, origStart: note.start, origDur: note.dur, before: this.app.snapshot(), changed: false };
      } else {
        if (e.shiftKey) this.app.toggleSelect(note.id);
        else if (!s.selection.has(note.id)) this.app.selectOnly(note.id);
        if (s.selection.has(note.id)) {
          const items = [];
          for (const id of s.selection) {
            const nn = this.app.getNote(id);
            if (nn) items.push({ id, start: nn.start, pitch: nn.pitch, dur: nn.dur });
          }
          this.drag = { type: 'move', startX: x, startY: y, items, before: this.app.snapshot(), changed: false };
        }
      }
      this.redraw();
      return;
    }

    if (tool === 'pencil' && !e.shiftKey) {
      const start = this.snapBeat(this.xToBeat(x));
      const pitch = Math.min(this.MAX_P, Math.max(this.MIN_P, this.yToPitch(y)));
      const before = this.app.snapshot();
      const note = this.app.addNote({ start, dur: Math.max(0.25, s.snap), pitch, lyric: '', vel: 100 });
      if (!note) { this.redraw(); return; }
      this.app.selectOnly(note.id);
      this.drag = { type: 'create', id: note.id, startX: x, origStart: start, origDur: note.dur, before, changed: false };
      this.app.auditionPitch(pitch);
      this.redraw();
      return;
    }

    if (!e.shiftKey) this.app.clearSelection();
    this.drag = { type: 'marquee', x0: x, y0: y, x1: x, y1: y, base: new Set(this.s.selection), moved: false };
    this.redraw();
  }

  onPointerMove(e) {
    const { x, y } = this.pos(e);
    const s = this.s;
    const d = this.drag;
    const track = this.app.activeTrack();
    const isVocal = track && track.kind === 'vocal';

    if (!d) {
      let cursor = 'default';
      if (x < this.KEY_W && y >= this.RULER_H) cursor = 'pointer';
      else if (y < this.RULER_H) cursor = 'col-resize';
      else if (x >= this.KEY_W && isVocal) {
        const hit = this.hitNote(x, y);
        if (s.tool === 'eraser' && hit) cursor = 'not-allowed';
        else if (s.tool === 'multi' && hit && e.altKey) cursor = 'not-allowed';
        else if (hit) cursor = hit.edge ? 'ew-resize' : 'grab';
        else if (s.tool === 'pencil') cursor = 'crosshair';
      }
      this.setCursor(cursor);
      return;
    }

    const snap = s.snapOn === false ? 0.001 : (s.snap || 0.25);
    if (d.type === 'key') {
      const p = Math.min(this.MAX_P, Math.max(this.MIN_P, this.yToPitch(y)));
      if (p !== d.pitch) {
        this.heldKeys.delete(d.pitch);
        this.app.noteOff(d.pitch);
        d.pitch = p;
        this.heldKeys.add(p);
        this.app.noteOn(p);
        this.redraw();
      }
      return;
    }
    if (d.type === 'ruler') {
      this.app.setPlayhead(Math.max(0, Math.round(this.xToBeat(x) * 4) / 4));
      return;
    }
    if (d.type === 'move') {
      const dxPx = x - d.startX, dyPx = y - d.startY;
      if (!d.changed && Math.abs(dxPx) < 3 && Math.abs(dyPx) < 3) return;
      let dB = Math.round(dxPx / this.ppb / snap) * snap;
      const minStart = Math.min(...d.items.map((it) => it.start));
      if (minStart + dB < 0) dB = -minStart;
      const rows = Math.round(dyPx / this.rowH);
      for (const it of d.items) {
        const n = this.app.getNote(it.id);
        if (!n) continue;
        n.start = Math.max(0, it.start + dB);
        n.pitch = Math.max(this.MIN_P, Math.min(this.MAX_P, it.pitch - rows));
      }
      this.app.enforceMonophonic(d.items.map((it) => it.id));
      d.changed = true;
      this.app.refreshInspector();
      this.redraw();
      return;
    }
    if (d.type === 'resize') {
      const n = this.app.getNote(d.id);
      if (n) {
        const raw = d.origDur + (x - d.startX) / this.ppb;
        const nd = Math.max(snap, Math.min(64, Math.round(raw / snap) * snap));
        if (nd !== n.dur) {
          n.dur = nd;
          this.app.enforceMonophonic([d.id]);
          d.changed = true;
          this.app.refreshInspector();
          this.redraw();
        }
      }
      return;
    }
    if (d.type === 'create') {
      const n = this.app.getNote(d.id);
      if (n) {
        const endB = Math.round(this.xToBeat(x) / snap) * snap;
        const nd = Math.max(snap, Math.min(64, endB - d.origStart));
        if (nd !== n.dur) {
          n.dur = nd;
          this.app.enforceMonophonic([d.id]);
          d.changed = true;
          this.app.refreshInspector();
          this.redraw();
        }
      }
      return;
    }
    if (d.type === 'marquee') {
      d.x1 = x; d.y1 = y;
      if (Math.abs(x - d.x0) > 3 || Math.abs(y - d.y0) > 3) d.moved = true;
      this.applyMarqueeSelection();
      this.redraw();
    }
  }

  applyMarqueeSelection() {
    const d = this.drag;
    if (!d || d.type !== 'marquee') return;
    const b0 = Math.min(this.xToBeat(d.x0), this.xToBeat(d.x1));
    const b1 = Math.max(this.xToBeat(d.x0), this.xToBeat(d.x1));
    const pA = this.yToPitch(Math.min(d.y0, d.y1));
    const pB = this.yToPitch(Math.max(d.y0, d.y1));
    const pLo = Math.min(pA, pB), pHi = Math.max(pA, pB);
    const sel = new Set(d.base);
    if (d.moved) {
      for (const n of this.notes) {
        if (n.start + n.dur > b0 && n.start < b1 && n.pitch >= pLo && n.pitch <= pHi) sel.add(n.id);
      }
    }
    this.app.setSelection(sel);
  }

  onPointerUp(e) {
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    if (d.type === 'key') {
      this.heldKeys.delete(d.pitch);
      this.app.noteOff(d.pitch);
      this.redraw();
      return;
    }
    if (d.type === 'create') {
      this.app.pushUndoSnapshot(d.before);
      this.app.markDirty();
      this.app.refreshInspector();
      this.redraw();
      return;
    }
    if ((d.type === 'move' || d.type === 'resize') && d.changed) {
      this.app.pushUndoSnapshot(d.before);
      this.app.markDirty();
      this.app.refreshInspector();
    }
    this.redraw();
  }

  cancelDrag() {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    if (d.type === 'key') { this.heldKeys.delete(d.pitch); this.app.noteOff(d.pitch); }
    if (d.before) {
      this.app.restoreSnapshot(d.before, true);
      this.app.markDirty();
    }
    this.redraw();
  }

  onContextMenu(e) {
    e.preventDefault();
    const { x, y } = this.pos(e);
    if (x < this.KEY_W || y < this.RULER_H) return;
    const track = this.app.activeTrack();
    if (!track || track.kind !== 'vocal') return;
    const hit = this.hitNote(x, y);
    const beat = this.snapBeat(this.xToBeat(x));
    this.app.openRollMenu(e.clientX, e.clientY, { beat, noteId: hit ? hit.note.id : null });
  }

  onDblClick(e) {
    const { x, y } = this.pos(e);
    if (x < this.KEY_W || y < this.RULER_H) return;
    const track = this.app.activeTrack();
    if (!track || track.kind !== 'vocal') return;
    const hit = this.hitNote(x, y);
    if (hit) {
      this.app.selectOnly(hit.note.id);
      this.app.focusLyricInput();
      return;
    }
    const s = this.s;
    const start = this.snapBeat(this.xToBeat(x));
    const pitch = Math.min(this.MAX_P, Math.max(this.MIN_P, this.yToPitch(y)));
    const before = this.app.snapshot();
    const note = this.app.addNote({ start, dur: Math.max(0.5, s.snap * 2), pitch, lyric: '', vel: 100 });
    if (!note) return;
    this.app.selectOnly(note.id);
    this.app.pushUndoSnapshot(before);
    this.app.markDirty();
    this.redraw();
  }

  onWheel(e) {
    e.preventDefault();
    const s = this.s;
    const { x } = this.pos(e);
    if (e.ctrlKey || e.metaKey) {
      const beat = this.xToBeat(x);
      const factor = Math.exp(-e.deltaY * 0.0014);
      s.pxPerBeat = Math.max(28, Math.min(240, s.pxPerBeat * factor));
      s.scrollX = Math.max(0, beat * s.pxPerBeat - (x - this.KEY_W));
      this.clampScroll();
      this.app.syncZoomUI();
    } else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      s.scrollX += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY);
      this.clampScroll();
    } else {
      s.scrollY += e.deltaY;
      this.clampScroll();
    }
    this.app.syncScrollUI();
    this.redraw();
  }
}
window.PianoRoll = PianoRoll;
