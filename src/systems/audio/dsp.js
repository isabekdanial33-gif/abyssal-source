// Мини-DSP для офлайн-синтеза звуков в Float32Array.

export class Biquad {
  constructor(type, freq, q = 0.707, sr = 48000, gainDb = 0) {
    this.sr = sr;
    this.x1 = this.x2 = this.y1 = this.y2 = 0;
    this.set(type, freq, q, gainDb);
  }
  set(type, freq, q = 0.707, gainDb = 0) {
    const w0 = (2 * Math.PI * Math.min(freq, this.sr * 0.45)) / this.sr;
    const cos = Math.cos(w0), sin = Math.sin(w0);
    const alpha = sin / (2 * q);
    const A = Math.pow(10, gainDb / 40);
    let b0, b1, b2, a0, a1, a2;
    switch (type) {
      case 'lp':
        b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = (1 - cos) / 2; a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha;
        break;
      case 'hp':
        b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = (1 + cos) / 2; a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha;
        break;
      case 'bp':
        b0 = alpha; b1 = 0; b2 = -alpha; a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha;
        break;
      case 'peak':
        b0 = 1 + alpha * A; b1 = -2 * cos; b2 = 1 - alpha * A; a0 = 1 + alpha / A; a1 = -2 * cos; a2 = 1 - alpha / A;
        break;
      default:
        b0 = 1; b1 = 0; b2 = 0; a0 = 1; a1 = 0; a2 = 0;
    }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
  }
  p(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

export const white = () => Math.random() * 2 - 1;

/** Розовый шум (Пол Келлет, упрощённо). */
export function pinkGen() {
  let b0 = 0, b1 = 0, b2 = 0;
  return () => {
    const w = white();
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    return (b0 + b1 + b2 + w * 0.1848) * 0.2;
  };
}
export function brownGen() {
  let last = 0;
  return () => {
    last = (last + 0.02 * white()) / 1.02;
    return last * 3.5;
  };
}

export function env(t, a, d) {
  // атака a, экспоненциальный спад d
  if (t < a) return t / a;
  return Math.exp(-(t - a) / d);
}
export function adsr(t, a, h, r, len) {
  if (t < a) return t / a;
  if (t < a + h) return 1;
  const tt = t - a - h;
  return Math.max(0, 1 - tt / r);
}

export function normalize(buf, peak = 0.9) {
  let m = 0;
  for (let i = 0; i < buf.length; i++) m = Math.max(m, Math.abs(buf[i]));
  if (m > 0) {
    const k = peak / m;
    for (let i = 0; i < buf.length; i++) buf[i] *= k;
  }
  return buf;
}

/** Сделать бесшовный цикл: перекрёстное затухание концов. */
export function loopify(buf, sr, fade = 0.15) {
  const n = Math.floor(fade * sr);
  const out = new Float32Array(buf.length - n);
  for (let i = 0; i < out.length; i++) out[i] = buf[i];
  for (let i = 0; i < n; i++) {
    const t = i / n;
    out[i] = buf[i] * t + buf[out.length + i] * (1 - t);
  }
  return out;
}

/** Модальный «металлический» резонатор: сумма затухающих синусоид. */
export function modal(out, start, sr, modes, amp = 1) {
  for (const [f, decay, a] of modes) {
    const w = (2 * Math.PI * f) / sr;
    const ph = Math.random() * Math.PI * 2;
    const n = Math.min(out.length - start, Math.floor(decay * 6 * sr));
    for (let i = 0; i < n; i++) out[start + i] += Math.sin(w * i + ph) * Math.exp(-i / (decay * sr)) * a * amp;
  }
}

export function tanhSat(buf, drive = 2) {
  for (let i = 0; i < buf.length; i++) buf[i] = Math.tanh(buf[i] * drive) / Math.tanh(drive);
  return buf;
}

/** Импульсная характеристика реверберации (стерео). */
export function makeIR(ctx, seconds, decay, opts = {}) {
  const sr = ctx.sampleRate;
  const len = Math.max(1, Math.floor(seconds * sr));
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    const lp = new Biquad('lp', opts.damp || 6000, 0.6, sr);
    const pre = Math.floor((opts.predelay || 0.01) * sr);
    for (let i = pre; i < len; i++) {
      const t = (i - pre) / len;
      let v = white() * Math.pow(1 - t, decay);
      // ранние отражения в тоннелях: «флаттер»
      if (opts.flutter && i < sr * 0.4) {
        const period = Math.floor(sr * opts.flutter);
        if ((i - pre) % period < 40) v += white() * 0.8 * (1 - (i - pre) / (sr * 0.4));
      }
      d[i] = lp.p(v);
    }
  }
  return buf;
}
