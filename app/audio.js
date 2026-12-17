/* PillowSinger · Web Audio：谱面试听（合成音）+ 伴奏/成品音频播放 + 播放头回调 */
const AudioEngine = (() => {
  let ctx = null;
  let master = null;
  let splitter = null, analyserL = null, analyserR = null;
  const liveNodes = new Set();
  const heldNotes = new Map(); // 长按持续音：noteOn → noteOff / release
  const backings = new Set();
  let voiceSeq = 0;
  let primed = false;
  const LIVE_XFADE = 0.022; // 钢琴/试听连唱交叉淡化（秒）
  // v0.13.1：试听合成器预设（默认值与旧发声完全一致，改参数只影响试听 / 预览，不影响 AI 导唱音频）
  const SYNTH_DEFAULT = Object.freeze({
    wave: 'triangle', cutoff: 5200, resonance: 0.6, harmonic: 0.2,
    attack: 0.012, decay: 0.12, sustain: 0.72, release: 0.16, level: 1,
  });
  const S = {
    playing: false, paused: false, mode: null, raf: 0, startCtxTime: 0, startBeat: 0,
    bpm: 84, audioEl: null, onTick: null, onEnd: null, endBeat: 0,
    masterVol: 0.8, voiceVol: 1, sinkId: '',
    synth: Object.assign({}, SYNTH_DEFAULT),
  };
  const clamp01 = (v) => Math.max(0, Math.min(1, Number.isFinite(Number(v)) ? Number(v) : 1));
  const num = (v, d, lo, hi) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d;
  };
  function normalizeSynth(o) {
    const s = o && typeof o === 'object' ? o : {};
    return {
      wave: ['sine', 'triangle', 'sawtooth', 'square'].includes(s.wave) ? s.wave : SYNTH_DEFAULT.wave,
      cutoff: num(s.cutoff, SYNTH_DEFAULT.cutoff, 200, 12000),
      resonance: num(s.resonance, SYNTH_DEFAULT.resonance, 0.1, 16),
      harmonic: num(s.harmonic, SYNTH_DEFAULT.harmonic, 0, 1),
      attack: num(s.attack, SYNTH_DEFAULT.attack, 0.001, 0.5),
      decay: num(s.decay, SYNTH_DEFAULT.decay, 0.01, 1),
      sustain: num(s.sustain, SYNTH_DEFAULT.sustain, 0.05, 1),
      release: num(s.release, SYNTH_DEFAULT.release, 0.02, 1.5),
      level: num(s.level, SYNTH_DEFAULT.level, 0.1, 1.5),
    };
  }
  function setSynth(cfg) { S.synth = normalizeSynth(cfg); return Object.assign({}, S.synth); }
  function getSynth() { return Object.assign({}, S.synth); }

  function ensureCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      // 低延迟输出：钢琴/试听优先响应，而不是等系统默认缓冲。
      ctx = new AC({ latencyHint: 'interactive' });
      master = ctx.createGain();
      master.gain.value = S.masterVol;
      master.connect(ctx.destination);
      // v0.6：主输出电平表（L / R 双分析器，供 Audacity 风格播放电平显示）
      try {
        splitter = ctx.createChannelSplitter(2);
        analyserL = ctx.createAnalyser(); analyserR = ctx.createAnalyser();
        analyserL.fftSize = 512; analyserR.fftSize = 512;
        master.connect(splitter);
        splitter.connect(analyserL, 0);
        splitter.connect(analyserR, 1);
      } catch (e) { splitter = null; analyserL = null; analyserR = null; }
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  function unlock() {
    try {
      const c = ensureCtx();
      // 首次用户手势时把音频图“预热”一次，避免第一个琴键还要等 AudioContext 启动。
      if (!primed && c && master) {
        primed = true;
        const o = c.createOscillator();
        const g = c.createGain();
        g.gain.value = 0;
        o.connect(g); g.connect(master);
        o.start(c.currentTime);
        o.stop(c.currentTime + 0.001);
      }
    } catch (e) { /* ignore */ }
  }

  function setMasterVolume(v) {
    S.masterVol = clamp01(v);
    if (master) master.gain.value = S.masterVol;
    if (S.audioEl) {
      try { S.audioEl.volume = clamp01(S.masterVol * S.voiceVol); } catch (e) { /* noop */ }
    }
    for (const b of backings) {
      try { b.el.volume = clamp01(S.masterVol * b.vol); } catch (e) { /* noop */ }
    }
  }
  function setVoiceVolume(v) {
    S.voiceVol = clamp01(v);
    if (S.audioEl) {
      try { S.audioEl.volume = clamp01(S.masterVol * S.voiceVol); } catch (e) { /* noop */ }
    }
  }

  function hz(pitch, transpose = 0) {
    return 440 * Math.pow(2, (pitch + transpose - 69) / 12);
  }

  // sustain=true 时保持延音包络，直到 noteOff / release 才收尾（v0.13 长按修复）
  function envVoice(freq, t, dur, vel, opt, sustain) {
    const c = ensureCtx();
    const o = opt || {};
    const lv = o.vol == null ? 1 : clamp01(o.vol);
    const pan = Math.max(-1, Math.min(1, Number(o.pan) || 0));
    const sy = S.synth;
    const fast = !!o.fast;
    const osc1 = c.createOscillator();
    osc1.type = sy.wave;
    osc1.frequency.value = freq;
    // 琴键 / 试听走精简音频图（1 振荡器 → 增益），减少按下瞬间的主线程建图开销。
    let osc2 = null, g2 = null, filter = null;
    if (!fast) {
      osc2 = c.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.value = Math.min(12000, freq * 2.003);
      g2 = c.createGain();
      g2.gain.value = sy.harmonic;
      filter = c.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = Math.min(sy.cutoff, Math.max(900, freq * 3.2));
      filter.Q.value = sy.resonance;
    }
    const g = c.createGain();
    // 力度（MIDI velocity）：决定响度，也决定音色亮度——重弹更亮、轻弹更柔
    const velN = Math.max(0.05, (vel == null ? 100 : vel) / 100);
    const amp = 0.24 * sy.level * Math.pow(velN, 1.15) * S.voiceVol * lv;
    if (filter) {
      const bright = 0.72 + 0.42 * Math.min(1.35, velN);
      filter.frequency.value = Math.min(16000, Math.max(900, freq * 3.2) * bright);
      if (g2) g2.gain.value = Math.min(1, sy.harmonic * (0.55 + 0.85 * Math.min(1.35, velN)));
    }
    const sus = amp * sy.sustain;
    // 长音试听加一层轻颤音（约 5.5Hz、±9 音分、缓慢渐入），键盘/试听不至于像纯电子音；
    // 短音不加，保持干净利落。
    let lfo = null;
    if (!fast && !sustain && dur >= 0.45) {
      try {
        lfo = c.createOscillator();
        const lg = c.createGain();
        const depthHz = freq * (Math.pow(2, 9 / 1200) - 1);
        const inAt = t + Math.min(0.16, dur * 0.3);
        lfo.frequency.value = 5.2 + 0.9 * Math.random();
        lg.gain.setValueAtTime(0.0001, t);
        lg.gain.setValueAtTime(0.0001, inAt);
        lg.gain.linearRampToValueAtTime(depthHz, t + Math.min(dur * 0.85, (inAt - t) + 0.35));
        lfo.connect(lg);
        lg.connect(osc1.frequency);
        if (osc2) lg.connect(osc2.frequency);
        lfo.start(t);
      } catch (e) { lfo = null; }
    }
    // v0.13.5：短起音 + 末端极短淡出；旧版释放长达 0.16s，音符之间像“蹦”出来。
    const atk = o.fast ? 0.002 : (o.legato ? LIVE_XFADE : Math.min(sy.attack, 0.008));
    const decAt = Math.max(atk + 0.006, Math.min(sy.decay * 0.75, Math.max(0.02, dur * 0.5)));
    let tailSec = 0;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(amp, t + atk);
    if (sustain) {
      // 轻微自然衰减后保持，不再安排停止时间 —— 按住多久就响多久
      g.gain.linearRampToValueAtTime(sus, t + sy.decay);
      g.gain.setValueAtTime(sus, t + sy.decay);
    } else {
      tailSec = o.legato ? (o.xfade || LIVE_XFADE) : Math.min(0.014, Math.max(0.006, dur * 0.08));
      g.gain.linearRampToValueAtTime(sus, t + decAt);
      g.gain.setValueAtTime(sus, t + Math.max(atk, dur - tailSec));
      g.gain.linearRampToValueAtTime(0.0001, t + dur + tailSec);
    }
    if (fast) {
      osc1.connect(g);
    } else {
      osc1.connect(filter);
      osc2.connect(g2);
      g2.connect(filter);
      filter.connect(g);
    }
    let tail = g;
    let panner = null;
    if (Math.abs(pan) > 0.001 && typeof c.createStereoPanner === 'function') {
      panner = c.createStereoPanner();
      panner.pan.value = pan;
      g.connect(panner);
      panner.connect(master);
      tail = panner;
    } else {
      g.connect(master);
    }
    osc1.start(t);
    if (osc2) osc2.start(t);
    if (!sustain) {
      const stopAt = t + dur + tailSec + 0.02;
      osc1.stop(stopAt);
      if (osc2) osc2.stop(stopAt);
      if (lfo) { try { lfo.stop(stopAt); } catch (e) { /* noop */ } }
    }
    const id = ++voiceSeq;
    let released = false;
    let releasedAt = 0;
    let stopped = false;
    const node = {
      id, type: sustain ? 'held' : 'audition', pitch: o.pitch == null ? null : o.pitch,
      startedAt: t, gain: g.gain,
      get released() { return released; },
      get releasedAt() { return releasedAt; },
      // 松键：平滑收尾后停止振荡器，杜绝咔哒与粘音
      release(at) {
        if (released || stopped) return;
        released = true;
        releasedAt = at == null ? c.currentTime : Math.max(c.currentTime, at);
        try {
          if (typeof g.gain.cancelAndHoldAtTime === 'function') g.gain.cancelAndHoldAtTime(releasedAt);
          else {
            const cur = g.gain.value;
            g.gain.cancelScheduledValues(releasedAt);
            g.gain.setValueAtTime(Math.max(0.0001, cur), releasedAt);
          }
          g.gain.setTargetAtTime(0.0001, releasedAt, Math.max(0.008, sy.release * 0.25));
          osc1.stop(releasedAt + Math.max(0.12, sy.release * 2));
          if (osc2) osc2.stop(releasedAt + Math.max(0.12, sy.release * 2));
        } catch (e) { /* noop */ }
        liveNodes.delete(node);
        heldNotes.delete(id);
      },
      stop() {
        if (stopped) return;
        if (sustain) { node.release(); return; }
        stopped = true;
        try { osc1.stop(); } catch (e) { /* noop */ }
        if (osc2) { try { osc2.stop(); } catch (e) { /* noop */ } }
        if (lfo) { try { lfo.stop(); } catch (e) { /* noop */ } }
        liveNodes.delete(node);
      },
    };
    liveNodes.add(node);
    if (sustain) heldNotes.set(id, node);
    osc1.onended = () => {
      liveNodes.delete(node);
      heldNotes.delete(id);
      try {
        osc1.disconnect();
        if (osc2) osc2.disconnect();
        if (g2) g2.disconnect();
        if (filter) filter.disconnect();
        g.disconnect();
        if (panner) panner.disconnect();
      } catch (e) { /* noop */ }
    };
    return node;
  }

  function cancelLoop() {
    if (S.raf) cancelAnimationFrame(S.raf);
    S.raf = 0;
  }

  function stopBackings() {
    for (const b of Array.from(backings)) {
      try { b.el.onended = null; b.el.pause(); } catch (e) { /* noop */ }
    }
    backings.clear();
  }

  function stopAll() {
    cancelLoop();
    S.paused = false;
    if (ctx && ctx.state === 'suspended') { try { ctx.resume(); } catch (e) { /* noop */ } }
    for (const n of Array.from(liveNodes)) {
      try { n.stop(); } catch (e) { /* noop */ }
    }
    liveNodes.clear();
    stopBackings();
    if (S.audioEl) {
      try { S.audioEl.onended = null; S.audioEl.pause(); } catch (e) { /* noop */ }
      S.audioEl = null;
    }
    S.playing = false;
  }

  function finish() {
    const cb = S.onEnd;
    stopAll();
    if (cb) cb();
  }

  function loop() {
    if (!S.playing) return;
    let beat;
    if (S.mode === 'audio' && S.audioEl) {
      beat = S.audioEl.currentTime / (60 / S.bpm);
    } else {
      beat = S.startBeat + Math.max(0, (ctx.currentTime - S.startCtxTime) / (60 / S.bpm));
    }
    if (S.onTick) S.onTick(beat);
    if (S.mode === 'preview' && beat > S.endBeat + 0.25) {
      finish();
      return;
    }
    S.raf = requestAnimationFrame(loop);
  }

  // 多声部 / 多轨复音试听：layers = [{notes, transpose, vol, pan, delayBeats, startAt?}]
  function playMix(layers, bpm, fromBeat, onTick, onEnd, opts) {
    stopAll();
    const c = ensureCtx();
    const beatSec = 60 / bpm;
    const o = opts || {};
    S.voiceVol = o.volume != null ? clamp01(o.volume) : 1;
    S.bpm = bpm;
    S.onTick = onTick;
    S.onEnd = onEnd;
    S.mode = 'preview';
    S.startBeat = fromBeat;
    S.startCtxTime = c.currentTime + 0.02;
    S.endBeat = fromBeat;
    for (const ly of layers || []) {
      if (!ly || !ly.notes) continue;
      const tr = Number(ly.transpose) || 0;
      const delay = Number(ly.delayBeats) || 0;
      const vol = ly.vol == null ? 1 : Math.max(0, Number(ly.vol) || 0);
      const pan = Number(ly.pan) || 0;
      const ns = ly.notes.slice().sort((a, b) => a.start - b.start);
      for (let ni = 0; ni < ns.length; ni++) {
        const n = ns[ni];
        const st = n.start + delay;
        const end = st + n.dur;
        S.endBeat = Math.max(S.endBeat, end);
        if (end <= fromBeat + 0.001) continue;
        if (st < fromBeat - 0.001) continue;
        const t = S.startCtxTime + Math.max(0, st - fromBeat) * beatSec;
        // 连唱：相邻音符交叉淡化，不再每音 6% 空隙 + 长释放。
        const prev = ns[ni - 1];
        const next = ns[ni + 1];
        const fromPrev = !!prev && (n.start - (prev.start + prev.dur)) <= 0.12;
        const toNext = !!next && (next.start - (n.start + n.dur)) <= 0.12;
        const dur = Math.max(0.06, n.dur * beatSec * 0.99) + (toNext ? LIVE_XFADE : 0);
        envVoice(hz(n.pitch, tr), t, dur, n.vel, { vol, pan, legato: fromPrev || toNext, xfade: toNext ? LIVE_XFADE : 0 });
      }
    }
    if (o.endBeat && o.endBeat > S.endBeat) S.endBeat = o.endBeat;
    if (S.endBeat < fromBeat) S.endBeat = fromBeat + 0.5;
    S.playing = true;
    S.raf = requestAnimationFrame(loop);
  }

  function playScore(notes, bpm, transpose, fromBeat, onTick, onEnd, opts) {
    const o = opts || {};
    playMix([{ notes, transpose: transpose || 0, vol: 1, pan: 0 }], bpm, fromBeat, onTick, onEnd, Object.assign({}, o, { volume: o.volume }));
  }

  function playBacking(url, fromSec, volume) {
    ensureCtx();
    const el = new Audio(url);
    el.preload = 'auto';
    const b = { el, vol: clamp01(volume != null ? volume : 1) };
    el.volume = clamp01(S.masterVol * b.vol);
    backings.add(b);
    el.onended = () => { backings.delete(b); };
    const go = () => {
      try { el.currentTime = Math.max(0, fromSec); } catch (e) { /* noop */ }
      el.play().catch(() => { /* 自动播放被拦截时静默 */ });
    };
    if (el.readyState >= 1) go();
    else el.addEventListener('loadedmetadata', go, { once: true });
    return b;
  }

  function playAudio(url, bpm, fromBeat, onTick, onEnd, opts) {
    stopAll();
    ensureCtx();
    const o = opts || {};
    S.voiceVol = o.volume != null ? clamp01(o.volume) : 1;
    const el = o.el || new Audio(url);
    if (url) el.src = url;
    if (S.sinkId && typeof el.setSinkId === 'function') { try { const p = el.setSinkId(S.sinkId); if (p && p.catch) p.catch(() => {}); } catch (e) { /* noop */ } }
    el.preload = 'auto';
    el.volume = clamp01(S.masterVol * S.voiceVol);
    S.audioEl = el;
    S.bpm = bpm;
    S.onTick = onTick;
    S.onEnd = onEnd;
    S.mode = 'audio';
    S.playing = true;
    el.onended = () => { if (S.audioEl === el) finish(); };
    el.onerror = () => { if (S.audioEl === el) finish(); };
    const seekAndPlay = () => {
      try { el.currentTime = Math.max(0, fromBeat * (60 / bpm)); } catch (e) { /* noop */ }
      el.play().catch(() => { if (S.audioEl === el) finish(); });
    };
    if (el.readyState >= 1) seekAndPlay();
    else el.addEventListener('loadedmetadata', seekAndPlay, { once: true });
    S.raf = requestAnimationFrame(loop);
  }

  // v0.6：暂停 / 继续（预览用 AudioContext.suspend，成品 / 伴奏用 audio 元素 pause）
  function pauseAll() {
    if (!S.playing || S.paused) return false;
    S.paused = true;
    if (ctx && ctx.state === 'running') { try { ctx.suspend(); } catch (e) { /* noop */ } }
    if (S.audioEl) { try { S.audioEl.pause(); } catch (e) { /* noop */ } }
    for (const b of backings) { try { b.el.pause(); } catch (e) { /* noop */ } }
    return true;
  }
  function resumeAll() {
    if (!S.playing || !S.paused) return false;
    S.paused = false;
    if (ctx && ctx.state === 'suspended') { try { ctx.resume(); } catch (e) { /* noop */ } }
    if (S.audioEl) { try { const p = S.audioEl.play(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* noop */ } }
    for (const b of backings) { try { const p = b.el.play(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* noop */ } }
    return true;
  }
  function getLevels() {
    if (!analyserL || !analyserR) return [0, 0];
    try {
      const bl = new Float32Array(analyserL.fftSize), br = new Float32Array(analyserR.fftSize);
      analyserL.getFloatTimeDomainData(bl); analyserR.getFloatTimeDomainData(br);
      let sl = 0, sr2 = 0;
      for (let i = 0; i < bl.length; i++) { sl += bl[i] * bl[i]; sr2 += br[i] * br[i]; }
      return [Math.sqrt(sl / bl.length), Math.sqrt(sr2 / br.length)];
    } catch (e) { return [0, 0]; }
  }
  function getSampleRate() { try { return ensureCtx().sampleRate; } catch (e) { return null; } }
  function setSinkId(id) {
    S.sinkId = id || '';
    try { if (ctx && typeof ctx.setSinkId === 'function') { const p = ctx.setSinkId(S.sinkId); if (p && p.catch) p.catch(() => {}); } } catch (e) { /* noop */ }
  }

  function audition(pitch, transpose = 0, dur = 0.3, vel = 100) {
    const c = ensureCtx();
    const prev = S.voiceVol;
    S.voiceVol = 1;
    envVoice(hz(pitch, transpose), c.currentTime + 0.001, dur, vel, { pitch: Number(pitch), fast: true }, false);
    S.voiceVol = prev;
  }

  // v0.13：真正的按下 / 松开 —— 按住持续发声，松键才释放
  function noteOn(pitch, transpose = 0, vel = 100, opt) {
    const c = ensureCtx();
    const prev = S.voiceVol;
    S.voiceVol = 1;
    const o = Object.assign({ fast: true }, opt || {}, { pitch: Number(pitch) });
    const node = envVoice(hz(pitch, transpose), c.currentTime + 0.001, 0, vel, o, true);
    S.voiceVol = prev;
    return node;
  }
  function noteOff(node) {
    if (!node) return;
    if (typeof node.release === 'function') node.release();
    else if (typeof node.stop === 'function') node.stop();
  }
  // v0.13.4：节拍器点击声 —— 直接按 AudioContext 时间精确排程，不受 JS 定时器抖动影响
  function metroClick(when, accent, sound, vol) {
    const c = ensureCtx();
    const raw = Number(when);
    const t = Number.isFinite(raw) ? Math.max(c.currentTime + 0.001, raw) : c.currentTime + 0.001;
    const kind = ['click', 'beep', 'wood'].includes(sound) ? sound : 'click';
    const v = clamp01(vol == null ? 0.5 : vol);
    const peak = Math.max(0.0002, v * (accent ? 1 : 0.58) * 0.55);
    const dur = kind === 'beep' ? 0.075 : 0.045;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(master);
    const osc = c.createOscillator();
    if (kind === 'beep') { osc.type = 'sine'; osc.frequency.value = accent ? 1320 : 880; }
    else if (kind === 'wood') { osc.type = 'triangle'; osc.frequency.value = accent ? 920 : 640; }
    else { osc.type = 'square'; osc.frequency.value = accent ? 2200 : 1600; }
    if (kind === 'beep') osc.connect(g);
    else {
      const f = c.createBiquadFilter();
      f.type = 'bandpass'; f.frequency.value = kind === 'wood' ? (accent ? 1100 : 820) : (accent ? 2400 : 1800);
      f.Q.value = 1.1;
      osc.connect(f); f.connect(g);
    }
    osc.start(t); osc.stop(t + dur + 0.02);
    return t;
  }
  function ctxTime() { return ensureCtx().currentTime; }
  // 把 Web MIDI 的 receivedTime（performance.now 时间基）映射到走带拍号。
  // 比 rAF 采样的 state.playhead 精确得多，避免快速弹奏时多个事件落在同一帧被压成同一拍。
  function beatAtPerfTime(ms) {
    if (!S.playing || S.paused) return S.startBeat;
    const t = Number(ms);
    if (!Number.isFinite(t)) return S.startBeat + Math.max(0, (ensureCtx().currentTime - S.startCtxTime) / (60 / S.bpm));
    const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    // 事件时间戳可能来自不同时间基或队列延迟，限制在合理窗口内，防止偶发跳拍。
    const dt = Math.max(-0.5, Math.min(0.05, (t - nowMs) / 1000));
    const spb = 60 / Math.max(1, S.bpm);
    if (S.mode === 'audio' && S.audioEl) return S.startBeat + Math.max(0, (S.audioEl.currentTime + dt) / spb);
    return S.startBeat + Math.max(0, (ensureCtx().currentTime + dt - S.startCtxTime) / spb);
  }
  function activeNotes() {
    return Array.from(heldNotes.values()).filter((n) => !n.released).map((n) => ({
      id: n.id, pitch: n.pitch, startedAt: n.startedAt,
      gain: n.gain ? Number(n.gain.value) : 0,
    }));
  }
  function releaseAll() {
    for (const n of Array.from(heldNotes.values())) noteOff(n);
    heldNotes.clear();
  }

  return { playScore, playMix, playAudio, playBacking, stopAll, stopBackings, audition, unlock, ensureCtx, setSynth, getSynth, SYNTH_DEFAULT, setMasterVolume, setVoiceVolume,
    noteOn, noteOff, activeNotes, releaseAll, metroClick, ctxTime, beatAtPerfTime,
    pauseAll, resumeAll, getLevels, getSampleRate, setSinkId };
})();
window.AudioEngine = AudioEngine;
