// All sound is synthesised on the fly: no files to load.
export class Sound {
  constructor() { this.on = true; this.level = 1; this.last = {}; this.ctx = null; }

  // Browsers only allow audio after a tap or key press.
  wake() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    try {
      const c = (this.ctx = new A());
      this.out = c.createGain(); this.out.gain.value = this.on ? 0.5 : 0;
      const squash = c.createDynamicsCompressor(); squash.threshold.value = -16; squash.ratio.value = 7;
      this.out.connect(squash).connect(c.destination);
      const n = c.sampleRate, b = (this.noise = c.createBuffer(1, n, n)), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    } catch { this.ctx = null; }
  }
  mute(m) { this.on = !m; if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.03); }

  env(node, vol, t, a, d) {
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol * this.level, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
    node.connect(g).connect(this.out);
  }
  tone(type, f0, f1, vol, d, when = 0, a = 0.003) {
    const c = this.ctx, t = c.currentTime + when, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + d);
    this.env(o, vol, t, a, d); o.start(t); o.stop(t + a + d + 0.02);
  }
  hiss(type, f0, f1, q, vol, d, when = 0, a = 0.002) {
    const c = this.ctx, t = c.currentTime + when, s = c.createBufferSource(), f = c.createBiquadFilter(); s.buffer = this.noise; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + d);
    s.connect(f); this.env(f, vol, t, a, d); s.start(t, Math.random() * 0.8); s.stop(t + a + d + 0.02);
  }
  // At most one of each noise every few milliseconds, or big fights turn to mush.
  free(k, gap) { const t = performance.now(); if (t - (this.last[k] || 0) < gap) return false; this.last[k] = t; return true; }

  ui(k = 1) { if (this.ctx && this.on) { this.level = 1; this.tone('triangle', 520 * k, 760 * k, 0.16, 0.07); } }
  scratch() { if (this.ctx && this.on && this.free('scratch', 40)) { this.level = 1; this.hiss('bandpass', 2600, 1500, 1.6, 0.3, 0.09); this.tone('sine', 330, 190, 0.14, 0.08); } }

  play(e, near) {
    if (!this.ctx || !this.on || near < 0.03) return;
    this.level = near; const r = 0.88 + Math.random() * 0.26;
    switch (e.t) {
      case 'hit':
        if (!this.free('hit', 28)) return;
        this.tone('sine', 190 * r / (0.7 + e.power * 0.4), 55, 0.34 * Math.min(1.5, 0.5 + e.power), 0.13); this.hiss('lowpass', 1900 * r, 300, 0.7, 0.3 * Math.min(1.3, 0.4 + e.power), 0.07);
        if (e.kind === 'arrow' || e.kind === 'star') this.hiss('bandpass', 3000, 1200, 3, 0.2, 0.05);
        if (e.power > 0.7 && this.free('ow', 120)) this.voice(300 * r / Math.sqrt(e.s), 0.12);
        break;
      case 'block': if (this.free('block', 45)) for (const f of [1, 2.76, 4.1]) this.tone('square', 640 * r * f, 630 * r * f, 0.035, 0.16); break;
      case 'die': if (this.free('die', 60)) this.voice((330 * r) / Math.sqrt(e.s), 0.34, true); break;
      case 'swing': if (!e.shot && this.free('swing', 45)) this.hiss('bandpass', e.heavy ? 380 : 800, e.heavy ? 900 : 2100, 1.3, e.heavy ? 0.24 : 0.11, e.heavy ? 0.3 : 0.16, 0.12, 0.06); break;
      case 'fire':
        if (e.kind === 'arrow') { if (this.free('bow', 30)) { this.tone('triangle', 240 * r, 110, 0.2, 0.09); this.hiss('bandpass', 1800, 3600, 2, 0.1, 0.12); } }
        else if (e.kind === 'ball') { if (this.free('gun', 40)) { this.hiss('lowpass', 5200, 400, 0.5, 0.65, 0.2); this.tone('sine', 170, 45, 0.5, 0.16); } }
        else if (e.kind === 'cannonball') { this.hiss('lowpass', 2400, 120, 0.6, 0.8, 0.42); this.tone('sine', 120, 30, 0.8, 0.4); }
        else if (e.kind === 'pea') { if (this.free('pea', 35)) this.tone('sine', 520 * r, 900 * r, 0.12, 0.05); }
        else if (e.kind === 'rocket') { if (this.free('rocket', 60)) { this.tone('triangle', 500 * r, 1900 * r, 0.12, 0.5); this.hiss('bandpass', 1500, 3400, 1, 0.3, 0.4); } }
        else if (e.kind === 'gust') this.hiss('bandpass', 420, 1300, 1, 0.5, 0.75, 0, 0.12);
        else if (this.free('throw', 50)) this.hiss('bandpass', 1200, 2600, 2, 0.12, 0.1);
        break;
      case 'boom': this.hiss('lowpass', 2600, 60, 0.5, 1, 0.75); this.tone('sine', 110, 24, 1, 0.6); if (e.party >= 0) for (let i = 0; i < 5; i++) this.hiss('highpass', 4200, 3000, 1, 0.16, 0.04, 0.12 + i * 0.07); break;
      case 'slam': if (this.free('slam', 70)) { this.tone('sine', 95, 28, 0.8, 0.35); this.hiss('lowpass', 900, 90, 0.6, 0.5, 0.25); } break;
      case 'beat': if (this.free('beat', 160)) { this.tone('sine', 170 * r, 70, 0.32, 0.14); this.hiss('bandpass', 1900, 1300, 1, 0.12, 0.06); this.tone('sine', 210 * r, 90, 0.22, 0.1, 0.15); } break;
      case 'sketch': if (this.free('sketch', 90)) for (let i = 0; i < 3; i++) this.hiss('bandpass', 2600, 1600, 1.6, 0.2, 0.07, i * 0.09); break;
      case 'drain': if (this.free('drain', 120)) this.tone('sine', 260, 520, 0.08, 0.16); break;
      case 'heal': if (this.free('heal', 80)) [660, 880, 1320].forEach((f, i) => this.tone('sine', f, f, 0.09, 0.16, i * 0.06)); break;
      case 'thud': if (this.free('thud', 50)) { this.tone('sine', 120, 40, 0.4 * Math.min(1.2, e.power), 0.14); this.hiss('lowpass', 700, 150, 0.6, 0.25, 0.1); } break;
      case 'step': if (e.s > 2 && this.free('stomp', 90)) this.tone('sine', 80, 32, 0.4, 0.16); break;
      case 'plink': if (this.free('plink', 60)) this.hiss('bandpass', e.kind === 'bomb' ? 500 : 1500, 500, 2, 0.14, 0.06); break;
    }
  }
  // A cartoon "ow", from two resonances over a buzz.
  voice(f, d, long) {
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(f * 1.15, t); o.frequency.exponentialRampToValueAtTime(f * (long ? 0.45 : 0.75), t + d);
    for (const [q, v] of [[780, 0.2], [1250, 0.12]]) { const b = c.createBiquadFilter(); b.type = 'bandpass'; b.Q.value = 5; b.frequency.setValueAtTime(q, t); b.frequency.exponentialRampToValueAtTime(q * (long ? 0.5 : 0.8), t + d); o.connect(b); this.env(b, v, t, 0.012, d); }
    o.start(t); o.stop(t + d + 0.05);
  }
  start() { if (this.ctx && this.on) { this.level = 1; [262, 330, 392].forEach((f, i) => this.tone('sawtooth', f, f, 0.1, i === 2 ? 0.4 : 0.13, i * 0.11, 0.012)); } }
  win(good) { if (this.ctx && this.on) { this.level = 1; (good ? [392, 392, 392, 523, 466, 523] : [392, 370, 349, 262]).forEach((f, i) => { this.tone('sawtooth', f, f, 0.1, 0.22, i * 0.13, 0.012); this.tone('triangle', f / 2, f / 2, 0.14, 0.24, i * 0.13, 0.012); }); } }
}
