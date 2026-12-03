// Динамическая музыка: слои, синтезируемые в реальном времени, с плавными переходами.
// Никакой «непрерывной хоррор-музыки» — по умолчанию почти тишина.
import { makeIR } from './dsp.js';

export const MOODS = {
  silence: {},
  explore: { drone: 0.35 },
  tension: { drone: 0.5, unease: 0.45 },
  threat: { drone: 0.4, unease: 0.25, threat: 0.75 },
  chase: { threat: 0.35, chase: 1 },
  calm: { drone: 0.15, calm: 0.55 },
  revelation: { revelation: 0.8, drone: 0.25 },
  finale: { core: 0.8, revelation: 0.45, threat: 0.35 },
  credits: { calm: 0.5, revelation: 0.3 }
};

export class MusicEngine {
  constructor(ctx, out) {
    this.ctx = ctx;
    this.out = out;
    this.layers = {};
    this.mood = 'silence';
    this.override = null;
    this.intensity = 0;
    this.nextPulse = 0;
    this.nextHit = 0;
    this.build();
  }

  gainNode(v = 0) {
    const g = this.ctx.createGain();
    g.gain.value = v;
    return g;
  }
  noiseBuffer(sec, kind = 'white') {
    const sr = this.ctx.sampleRate;
    const b = this.ctx.createBuffer(1, sec * sr, sr);
    const d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'brown') {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      } else d[i] = w;
    }
    return b;
  }
  loopNoise(kind) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuffer(4, kind);
    s.loop = true;
    s.start();
    return s;
  }
  osc(type, f, detune = 0) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = detune;
    o.start();
    return o;
  }
  lfo(f, depth, target, offset = null) {
    const o = this.osc('sine', f);
    const g = this.gainNode(depth);
    o.connect(g).connect(target);
    if (offset != null) target.value = offset;
    return o;
  }

  build() {
    const ctx = this.ctx;
    // общий ревербератор для музыки — даёт «пространство»
    this.verb = ctx.createConvolver();
    this.verb.buffer = makeIR(ctx, 5, 2.2, { damp: 3500 });
    this.verbIn = this.gainNode(0.6);
    this.verbIn.connect(this.verb).connect(this.out);
    const layer = (name) => {
      const g = this.gainNode(0);
      g.connect(this.out);
      g.connect(this.verbIn);
      this.layers[name] = { gain: g, level: 0 };
      return g;
    };

    // drone
    {
      const g = layer('drone');
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 120;
      const a = this.osc('sine', 41.2), b = this.osc('sine', 41.7), c = this.osc('triangle', 82.4, -8);
      const cg = this.gainNode(0.15);
      a.connect(lp); b.connect(lp); c.connect(cg).connect(lp);
      const n = this.loopNoise('brown');
      const ng = this.gainNode(0.5);
      n.connect(ng).connect(lp);
      this.lfo(0.05, 40, lp.frequency, 120);
      const pre = this.gainNode(0.5);
      lp.connect(pre).connect(g);
    }
    // unease — высокий стеклянный кластер и «смычковый металл»
    {
      const g = layer('unease');
      const trem = this.gainNode(0.5);
      this.lfo(0.13, 0.4, trem.gain, 0.5);
      for (const f of [1567.98, 1661.2, 2093]) {
        const o = this.osc('sine', f);
        const og = this.gainNode(0.025);
        o.connect(og).connect(trem);
      }
      trem.connect(g);
      const n = this.loopNoise('white');
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 30;
      this.lfo(0.07, 180, bp.frequency, 620);
      const ng = this.gainNode(0.35);
      n.connect(bp).connect(ng).connect(g);
    }
    // threat — низкий пульс и диссонанс
    {
      const g = layer('threat');
      const sub = this.osc('sine', 46.25);
      const subG = this.gainNode(0);
      this.threatPulse = subG;
      sub.connect(subG).connect(g);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 380;
      lp.Q.value = 4;
      this.lfo(0.11, 120, lp.frequency, 380);
      for (const [f, d] of [[92.5, 0], [98, 6], [138.6, -4]]) {
        const o = this.osc('sawtooth', f, d);
        const og = this.gainNode(0.08);
        o.connect(og).connect(lp);
      }
      lp.connect(g);
    }
    // chase — сухие удары, остинато, нарастающий шум
    {
      const g = layer('chase');
      this.chaseOut = g;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 900;
      lp.Q.value = 6;
      this.lfo(2.4, 500, lp.frequency, 900);
      for (const [f, d] of [[73.4, 0], [77.8, 0], [146.8, 5]]) {
        const o = this.osc('sawtooth', f, d);
        const og = this.gainNode(0.07);
        o.connect(og).connect(lp);
      }
      lp.connect(g);
      const n = this.loopNoise('white');
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 4000;
      const ng = this.gainNode(0.05);
      n.connect(hp).connect(ng).connect(g);
    }
    // calm — мягкий пэд
    {
      const g = layer('calm');
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 900;
      for (const f of [110, 130.81, 164.81, 246.94, 329.63]) {
        const o = this.osc('triangle', f, (Math.random() - 0.5) * 8);
        const og = this.gainNode(0.05);
        o.connect(og).connect(lp);
      }
      const trem = this.gainNode(1);
      this.lfo(0.08, 0.3, trem.gain, 0.8);
      lp.connect(trem).connect(g);
    }
    // revelation — «хор» на формантах
    {
      const g = layer('revelation');
      const mixer = this.gainNode(1);
      for (const f of [110, 138.59, 164.81, 220, 277.18]) {
        const o = this.osc('sawtooth', f, (Math.random() - 0.5) * 12);
        const og = this.gainNode(0.05);
        o.connect(og).connect(mixer);
      }
      for (const [ff, q, gg] of [[750, 8, 1], [1200, 10, 0.6], [2600, 12, 0.3]]) {
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = ff;
        bp.Q.value = q;
        const bg = this.gainNode(gg);
        mixer.connect(bp).connect(bg).connect(g);
      }
    }
    // core — глубокий дрон ядра
    {
      const g = layer('core');
      const a = this.osc('sine', 36.7), b = this.osc('sine', 55.1), c = this.osc('sine', 73.6, 7);
      const ag = this.gainNode(0.5), bg = this.gainNode(0.3), cg = this.gainNode(0.15);
      this.lfo(0.21, 0.3, bg.gain, 0.3);
      a.connect(ag).connect(g);
      b.connect(bg).connect(g);
      c.connect(cg).connect(g);
    }
  }

  setMood(name, time = 4) {
    if (!MOODS[name]) return;
    this.mood = name;
    this.apply(time);
  }
  /** Временное переопределение (погоня), не теряя базового настроения. */
  setOverride(name, time = 1.5) {
    if (this.override === name) return;
    this.override = name;
    this.apply(time);
  }
  apply(time) {
    const target = MOODS[this.override || this.mood] || {};
    const now = this.ctx.currentTime;
    for (const [name, L] of Object.entries(this.layers)) {
      const v = target[name] || 0;
      L.level = v;
      L.gain.gain.cancelScheduledValues(now);
      L.gain.gain.setValueAtTime(L.gain.gain.value, now);
      L.gain.gain.setTargetAtTime(v, now, time / 3);
    }
  }

  /** Ритмические события (пульс угрозы, удары погони). */
  update() {
    const now = this.ctx.currentTime;
    const thr = this.layers.threat.level;
    if (thr > 0.01 && now > this.nextPulse - 0.1) {
      const t = Math.max(now, this.nextPulse);
      const g = this.threatPulse.gain;
      g.setValueAtTime(0, t);
      g.linearRampToValueAtTime(0.9, t + 0.03);
      g.exponentialRampToValueAtTime(0.001, t + 0.35);
      g.setValueAtTime(0, t + 0.36);
      g.linearRampToValueAtTime(0.6, t + 0.42);
      g.exponentialRampToValueAtTime(0.001, t + 0.75);
      this.nextPulse = t + 1.25;
    }
    const ch = this.layers.chase.level;
    if (ch > 0.01 && now > this.nextHit - 0.1) {
      const t = Math.max(now, this.nextHit);
      const src = this.ctx.createBufferSource();
      if (!this._hitBuf) this._hitBuf = this.makeHit();
      src.buffer = this._hitBuf;
      src.playbackRate.value = 0.9 + Math.random() * 0.2;
      const g = this.gainNode(0.5 + Math.random() * 0.3);
      src.connect(g).connect(this.chaseOut);
      src.start(t);
      this.nextHit = t + (Math.random() < 0.2 ? 0.21 : 0.42);
    }
  }
  makeHit() {
    const sr = this.ctx.sampleRate;
    const b = this.ctx.createBuffer(1, sr * 0.3, sr);
    const d = b.getChannelData(0);
    let ph = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      ph += (2 * Math.PI * (90 * Math.exp(-t * 18) + 45)) / sr;
      d[i] = (Math.sin(ph) * 0.9 + (Math.random() * 2 - 1) * 0.3 * Math.exp(-t * 40)) * Math.exp(-t * 9);
    }
    return b;
  }
}
