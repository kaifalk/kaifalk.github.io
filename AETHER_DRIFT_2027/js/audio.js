// Klänge über Web Audio, vollständig berechnet. Startet erst nach einer Nutzergeste.
(() => {
  const AD = globalThis.AD;
class Sound {
  constructor(opts) { this.o = opts; this.last = {}; this.voices = 0; }
  unlock() {
    if (this.ctx) { if (this.ctx.state !== 'running' && !document.hidden) this.ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    // Handys und Tablets: größerer Puffer gegen Aussetzer, sparsamer Hall, keine Bässe, die kleine Lautsprecher scheppern lassen
    const small = this.small = matchMedia('(pointer: coarse)').matches; let c; try { c = this.ctx = new AC({ latencyHint: small ? .15 : 'balanced' }); } catch { return; }
    this.master = c.createGain(); this.master.gain.value = 0; let out = this.master; const to = n => { out.connect(n); out = n; };
    if (small) for (const q of [-5.3, 2.3]) { const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 170; hp.Q.value = q; to(hp); }
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; to(comp);
    // Weiche Begrenzung: bis 0,6 unverändert, darüber sanft auf höchstens 0,98
    const pre = c.createGain(), lim = c.createWaveShaper(), curve = new Float32Array(4097); for (let k = 0; k < 4097; k++) { const x = (k / 2048 - 1) * 4, a = Math.abs(x); curve[k] = a < .6 ? x : Math.sign(x) * (.6 + .38 * Math.tanh((a - .6) / .38)); } pre.gain.value = .25; lim.curve = curve; to(pre); to(lim); out.connect(c.destination);
    this.fx = c.createGain(); this.fx.connect(this.master); this.amb = c.createGain(); this.amb.connect(this.master);
    const n = c.sampleRate * 2, nb = this.noise = c.createBuffer(1, n, c.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const rg = c.createGain(); rg.gain.value = .5; rg.connect(this.master);
    if (small) { this.rev = c.createGain(); this.rev.gain.value = .3; for (const [t, k] of [[.067, .74], [.097, .7], [.131, .66]]) { const dl = c.createDelay(.2), fb = c.createGain(), lp = c.createBiquadFilter(); dl.delayTime.value = t; fb.gain.value = k; lp.type = 'lowpass'; lp.frequency.value = 2600; lp.Q.value = -3; this.rev.connect(dl); dl.connect(lp).connect(fb).connect(dl); lp.connect(rg); } }
    else { const L = c.sampleRate * 3.4 | 0, ir = c.createBuffer(2, L, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const a = ir.getChannelData(ch); for (let i = 0; i < L; i++) a[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / L, 3.2); } this.rev = c.createConvolver(); this.rev.buffer = ir; this.rev.connect(rg); }
    this.drone(); this.apply();
    document.addEventListener('visibilitychange', () => { if (document.hidden) c.suspend().catch(() => {}); else c.resume().catch(() => {}); });
  }
  apply() { if (!this.ctx) return; const t = this.ctx.currentTime; this.master.gain.setTargetAtTime(this.o.sound ? this.o.volume : 0, t, .08); this.amb.gain.setTargetAtTime(this.o.music ? .5 : 0, t, .6); }
  drone() {
    const c = this.ctx, k = this.small ? 4 : 1, v = this.small ? .5 : 1, lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = this.small ? 620 : 210; lp.Q.value = 1.2; lp.connect(this.amb); lp.connect(this.rev);
    const lfo = (f, amt, to) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f; g.gain.value = amt; o.connect(g).connect(to); o.start(); };
    [[41.2, 'sawtooth', .11], [41.45, 'sawtooth', .11], [61.7, 'triangle', .12], [82.6, 'sine', .1], [123.4, 'sine', .035]].forEach(([f, ty, g], i) => { const o = c.createOscillator(), a = c.createGain(); o.type = ty; o.frequency.value = f * k; a.gain.value = g * v; o.connect(a).connect(lp); o.start(); lfo(.021 + i * .013, g * v * .55, a.gain); });
    lfo(.017, this.small ? 220 : 95, lp.frequency);
    const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = .7; const g = c.createGain(); g.gain.value = .012; s.connect(bp).connect(g).connect(this.amb); s.start(); lfo(.03, 240, bp.frequency);
    const chime = () => { if (this.ctx.state === 'running' && this.o.sound && this.o.music) { const f = [246.9, 293.7, 370, 493.9, 587.3][Math.random() * 5 | 0]; this.tone(f, f, 'sine', .022, 3.4, { wet: 1, a: .7, out: this.amb }); } setTimeout(chime, 9000 + Math.random() * 14000); }; setTimeout(chime, 6000);
  }
  // Begrenzt gleichzeitige Stimmen und räumt fertige sofort ab
  voice(src, nodes) { this.voices++; src.onended = () => { this.voices--; src.disconnect(); for (const n of nodes) n.disconnect(); }; }
  full(vol) { return this.voices >= (this.small ? 18 : 64) && vol < .3; }
  tone(f0, f1, type, vol, dur, { a = .004, wet = 0, delay = 0, out } = {}) {
    if (this.full(vol)) return; if (this.small && f0 < 170) { const k = 340 / Math.max(85, f0); f0 *= k; f1 *= k; vol *= .7; }
    const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain(), w = wet ? c.createGain() : null; o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(12, f1), t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(g); g.connect(out || this.fx); if (w) { w.gain.value = wet; g.connect(w).connect(this.rev); } this.voice(o, w ? [g, w] : [g]); o.start(t); o.stop(t + dur + .05);
  }
  hiss(type, f0, f1, vol, dur, { a = .004, q = 1, wet = 0, delay = 0 } = {}) {
    if (this.full(vol)) return; const c = this.ctx, t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), w = wet ? c.createGain() : null; s.buffer = this.noise; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + dur); s.connect(f).connect(g); g.connect(this.fx); if (w) { w.gain.value = wet; g.connect(w).connect(this.rev); } this.voice(s, w ? [f, g, w] : [f, g]); s.start(t, Math.random()); s.stop(t + dur + .05);
  }
  play(n) {
    if (!this.ctx || !this.o.sound || this.ctx.state !== 'running') return; const now = this.ctx.currentTime; if (now - (this.last[n] ?? -1) < (this.small ? .09 : .045)) return; this.last[n] = now; const T = this.tone.bind(this), N = this.hiss.bind(this);
    switch (n) {
      case 'click': T(2100, 1500, 'square', .035, .035); N('highpass', 5000, 5000, .05, .02); break;
      case 'confirm': T(880, 880, 'triangle', .11, .09); T(1318, 1318, 'triangle', .1, .16, { delay: .07, wet: .25 }); break;
      case 'course': T(523, 784, 'sine', .11, .14, { wet: .3 }); T(1568, 1568, 'sine', .04, .09, { delay: .1 }); break;
      case 'select': T(1240, 1240, 'sine', .07, .07); T(1860, 1860, 'sine', .035, .06, { delay: .03 }); break;
      case 'error': T(196, 150, 'square', .06, .16); T(196, 140, 'square', .05, .18, { delay: .13 }); break;
      case 'ping': T(1480, 1420, 'sine', .2, 1.1, { wet: .9 }); T(2960, 2900, 'sine', .04, .4, { wet: .6 }); break;
      case 'turn': T(110, 220, 'triangle', .16, .5, { a: .05, wet: .5 }); T(330, 440, 'sine', .08, .5, { delay: .08, wet: .5 }); break;
      case 'warp': N('bandpass', 180, 2600, .34, .95, { a: .55, q: 2.2, wet: .5 }); T(55, 330, 'sawtooth', .07, .85, { a: .5, wet: .4 }); T(70, 34, 'sine', .38, .9, { delay: .8, wet: .3 }); break;
      case 'cloak': T(620, 160, 'sine', .1, .9, { a: .1, wet: .9 }); T(934, 240, 'sine', .06, .8, { a: .1, wet: .9 }); break;
      case 'launch': N('lowpass', 240, 900, .22, .8, { a: .25, wet: .4 }); T(659, 659, 'triangle', .08, .2, { wet: .4 }); T(988, 988, 'triangle', .07, .3, { delay: .13, wet: .4 }); break;
      case 'colony': [523, 659, 784].forEach((f, i) => T(f, f, 'triangle', .1, .7, { delay: i * .09, wet: .6 })); break;
      case 'ability': T(220, 880, 'sine', .13, .7, { a: .12, wet: .7 }); T(331, 1320, 'triangle', .05, .6, { a: .1, wet: .8 }); break;
      case 'win': [392, 523, 659, 784, 1047].forEach((f, i) => T(f, f, 'triangle', .13, 1.4, { delay: i * .14, wet: .7 })); break;
      case 'alert': T(392, 311, 'triangle', .13, .35, { wet: .4 }); T(311, 262, 'triangle', .12, .5, { delay: .2, wet: .5 }); break;
      case 'laser': T(1500, 260, 'sawtooth', .07, .2, { wet: .2 }); N('bandpass', 2600, 700, .09, .16, { q: 3 }); break;
      case 'plasma': T(420, 90, 'square', .07, .26, { wet: .35 }); T(840, 130, 'sine', .1, .24); break;
      case 'torpedo': N('lowpass', 900, 220, .28, .42, { a: .03, wet: .2 }); T(120, 62, 'triangle', .2, .3); break;
      case 'impact': N('lowpass', 520, 90, .42, .34, { wet: .35 }); T(92, 40, 'sine', .36, .3); break;
      case 'zap': N('highpass', 1800, 4200, .11, .3, { q: 4, wet: .3 }); T(90, 180, 'sawtooth', .06, .25); break;
      case 'boom': N('lowpass', 900, 45, .95, 2.4, { wet: .7 }); T(78, 24, 'sine', .75, 1.7); N('bandpass', 1600, 200, .24, .5); break;
    }
  }
}

AD.Sound = Sound;
})();
