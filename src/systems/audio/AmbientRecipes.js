// Дополнительные атмосферные звуки (процедурные): шёпот, далёкий вой, царапанье в стенах,
// дребезг вентиляции, хлопок двери, катящаяся бутылка, цепи, стон конструкций, бегущие шаги,
// заводная шкатулка, дыхание за спиной, удары в дверь.
import { Biquad, white, brownGen, env, normalize, modal, tanhSat } from './dsp.js';

const R = (a, b) => a + Math.random() * (b - a);
const buf = (sec, sr) => new Float32Array(Math.max(1, Math.floor(sec * sr)));
function mix(dst, src, at = 0, gain = 1) {
  for (let i = 0; i < src.length && at + i < dst.length; i++) dst[at + i] += src[i] * gain;
  return dst;
}
function burst(sr, sec, type, f, q, a, d, amp = 1) {
  const o = buf(sec, sr);
  const flt = new Biquad(type, f, q, sr);
  for (let i = 0; i < o.length; i++) o[i] = flt.p(white()) * env(i / sr, a, d) * amp;
  return o;
}
function lowpass(o, f, sr) {
  const lp = new Biquad('lp', f, 0.7, sr);
  for (let i = 0; i < o.length; i++) o[i] = lp.p(o[i]);
  return o;
}

export const AMBIENT_RECIPES = {
  /** Неразборчивый шёпот: шум через «гласные» форманты, слоги 5–9 в секунду. */
  whisper(sr) {
    const len = R(1.6, 2.6);
    const o = buf(len, sr);
    const VOW = [[700, 1200, 2600], [400, 2000, 2800], [300, 900, 2400], [500, 1500, 2500], [350, 2300, 3000]];
    const fs = [new Biquad('bp', 700, 6, sr), new Biquad('bp', 1200, 7, sr), new Biquad('bp', 2600, 8, sr)];
    const hiss = new Biquad('hp', 3500, 0.7, sr);
    let syl = 0, next = 0, v = VOW[0];
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      if (t >= next) {
        syl = t;
        next = t + R(0.11, 0.2);
        v = VOW[Math.floor(Math.random() * VOW.length)];
        fs.forEach((f, k) => f.set('bp', v[k] * R(0.9, 1.1), 6 + k));
      }
      const st = (t - syl) / (next - syl);
      const a = Math.sin(Math.PI * Math.min(1, st)) ** 0.7;
      const n = white();
      const s = (fs[0].p(n) + fs[1].p(n) * 0.8 + fs[2].p(n) * 0.5) * a + hiss.p(n) * 0.25 * (st < 0.25 ? 1 : 0.2);
      o[i] = s * Math.sin((Math.PI * t) / len);
    }
    return normalize(o, 0.7);
  },
  /** Далёкий протяжный вой — то ли человек, то ли нет. */
  distantWail(sr) {
    const len = R(3.5, 5);
    const o = buf(len, sr);
    const f1 = new Biquad('bp', 600, 5, sr), f2 = new Biquad('bp', 1100, 6, sr);
    let ph = 0;
    const base = R(260, 360);
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      const f = base * (1 + 0.25 * Math.sin((Math.PI * t) / len)) * (1 + 0.012 * Math.sin(t * 2 * Math.PI * 5.5)) * (1 - 0.15 * (t / len));
      ph += (2 * Math.PI * f) / sr;
      const src = Math.sin(ph) + 0.4 * Math.sin(ph * 2) + 0.2 * Math.sin(ph * 3) + white() * 0.15;
      o[i] = (f1.p(src) + f2.p(src) * 0.6) * Math.sin((Math.PI * t) / len) ** 1.5;
    }
    return normalize(lowpass(o, 1400, sr), 0.6);
  },
  /** Когти по металлу/бетону внутри стены. */
  wallScratch(sr) {
    const len = R(1.8, 2.8);
    const o = buf(len, sr);
    const n = 3 + Math.floor(Math.random() * 3);
    let t0 = 0;
    for (let k = 0; k < n; k++) {
      const d = R(0.22, 0.45);
      const s = buf(d, sr);
      const b = new Biquad('bp', 2000, 4, sr);
      for (let i = 0; i < s.length; i++) {
        const u = i / s.length;
        b.set('bp', 2400 - u * 1300 + R(-150, 150), 5);
        s[i] = b.p(white()) * (Math.random() < 0.6 ? 1 : 0.15) * Math.sin(Math.PI * u);
      }
      mix(o, s, Math.floor(t0 * sr), R(0.6, 1));
      t0 += d + R(0.05, 0.3);
    }
    return normalize(lowpass(o, 3500, sr), 0.65);
  },
  /** Дребезг вентиляционной решётки (кто-то прошёл по воздуховоду). */
  ventRattle(sr) {
    const len = R(0.9, 1.6);
    const o = buf(len, sr);
    let t = 0;
    while (t < len - 0.05) {
      modal(o, Math.floor(t * sr), sr, [[R(700, 900), 0.03, 0.5], [R(1700, 2100), 0.02, 0.3], [R(3100, 3600), 0.015, 0.2]]);
      t += R(0.03, 0.06) * (1 + (t / len) * 1.5);
    }
    for (let i = 0; i < o.length; i++) o[i] *= env(i / sr, 0.01, len * 0.5);
    return normalize(o, 0.6);
  },
  /** Тяжёлая дверь захлопнулась где-то далеко. */
  doorSlam(sr) {
    const o = buf(3, sr);
    const br = brownGen();
    const lp = new Biquad('lp', 220, 0.8, sr);
    for (let i = 0; i < o.length; i++) o[i] = lp.p(br() * 2 + white() * 0.4) * env(i / sr, 0.004, 0.6);
    modal(o, 0, sr, [[R(70, 90), 0.5, 0.8], [R(180, 230), 0.3, 0.4], [R(520, 640), 0.15, 0.25]]);
    return normalize(tanhSat(o, 1.3), 0.9);
  },
  /** Бутылка катится по полу и останавливается. */
  bottleRoll(sr) {
    const len = R(2.2, 3.2);
    const o = buf(len, sr);
    const ring = new Biquad('bp', R(2200, 2900), 30, sr);
    const lp = new Biquad('lp', 1500, 0.7, sr);
    let t = 0;
    let rate = R(9, 13);
    for (let i = 0; i < o.length; i++) {
      const tt = i / sr;
      const k = 1 - tt / len;
      const rumble = lp.p(white()) * 0.35 * k;
      let click = 0;
      if (tt >= t) {
        click = R(0.5, 1) * k;
        t = tt + 1 / (rate * (0.3 + 0.7 * k));
      }
      o[i] = rumble + ring.p(click * 4) * 0.5 + click * 0.2;
    }
    return normalize(o, 0.6);
  },
  /** Звон цепей. */
  chainRattle(sr) {
    const len = R(1, 1.8);
    const o = buf(len, sr);
    const n = 14 + Math.floor(Math.random() * 14);
    for (let k = 0; k < n; k++) {
      const at = Math.floor(Math.pow(Math.random(), 1.3) * (len - 0.2) * sr);
      modal(o, at, sr, [[R(2500, 4200), 0.05, R(0.2, 0.6)], [R(5000, 7000), 0.03, R(0.1, 0.3)], [R(900, 1300), 0.04, 0.15]]);
    }
    return normalize(o, 0.55);
  },
  /** Низкий стон огромной конструкции под давлением. */
  deepGroan(sr) {
    const len = R(4, 6);
    const o = buf(len, sr);
    const b1 = new Biquad('bp', 110, 6, sr), b2 = new Biquad('bp', 240, 9, sr), b3 = new Biquad('bp', 520, 12, sr);
    let ph = 0;
    const f0 = R(24, 34);
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      const f = f0 * (1 + 0.2 * Math.sin(t * 0.9) + 0.05 * Math.sin(t * 7.3));
      ph += (2 * Math.PI * f) / sr;
      const exc = ((ph / Math.PI) % 2) - 1 + white() * 0.25;
      o[i] = (b1.p(exc) + b2.p(exc) * 0.7 + b3.p(exc) * 0.35) * Math.sin((Math.PI * t) / len) ** 1.2;
    }
    return normalize(tanhSat(o, 1.4), 0.8);
  },
  /** Кто-то пробежал вдалеке. */
  runningSteps(sr) {
    const n = 6 + Math.floor(Math.random() * 4);
    const o = buf(n * 0.27 + 0.4, sr);
    const dir = Math.random() < 0.5 ? 1 : -1;
    for (let k = 0; k < n; k++) {
      const s = burst(sr, 0.16, 'lp', R(700, 1100), 0.8, 0.002, 0.03);
      const lpS = new Biquad('lp', 90, 0.7, sr);
      for (let i = 0; i < s.length; i++) s[i] += Math.sin((2 * Math.PI * 75 * i) / sr) * env(i / sr, 0.002, 0.03) * 0.6 + lpS.p(white()) * 0.1;
      const g = dir > 0 ? 0.35 + (k / n) * 0.65 : 1 - (k / n) * 0.65;
      mix(o, s, Math.floor((k * 0.27 + R(-0.02, 0.02)) * sr), g);
    }
    return normalize(lowpass(o, 1800, sr), 0.7);
  },
  /** Заводная шкатулка, которая вот-вот остановится. */
  musicBox(sr) {
    const notes = [76, 79, 83, 81, 79, 76, 74, 76, 79, 78, 76];
    const o = buf(notes.length * 0.42 + 2, sr);
    let t = 0;
    notes.forEach((m, k) => {
      const slow = 1 + k * 0.06;
      const f = 440 * Math.pow(2, (m - 69) / 12) * (1 - k * 0.004);
      const s = buf(1.6, sr);
      for (let i = 0; i < s.length; i++) {
        const tt = i / sr;
        s[i] = (Math.sin(2 * Math.PI * f * tt) + 0.35 * Math.sin(2 * Math.PI * f * 2.76 * tt) * Math.exp(-tt * 8) + 0.15 * Math.sin(2 * Math.PI * f * 5.4 * tt) * Math.exp(-tt * 14)) * Math.exp(-tt * 3.2);
      }
      mix(o, s, Math.floor(t * sr), 0.5);
      t += 0.36 * slow;
    });
    return normalize(lowpass(o, 5000, sr), 0.5);
  },
  /** Тяжёлое дыхание совсем рядом. */
  breathClose(sr) {
    const o = buf(2.6, sr);
    const b1 = new Biquad('bp', 500, 2, sr), b2 = new Biquad('bp', 1400, 3, sr);
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      const inh = t < 1.1 ? Math.sin((Math.PI * t) / 1.1) : 0;
      const exh = t > 1.25 ? Math.sin((Math.PI * (t - 1.25)) / 1.3) : 0;
      const n = white();
      o[i] = b1.p(n) * (inh * 0.6 + exh) + b2.p(n) * (inh * 0.5 + exh * 0.3);
    }
    return normalize(o, 0.7);
  },
  /** Серия яростных ударов в дверь/шкафчик. */
  doorBang(sr) {
    const n = 4 + Math.floor(Math.random() * 3);
    const o = buf(n * 0.3 + 1.2, sr);
    for (let k = 0; k < n; k++) {
      const at = Math.floor((k * R(0.22, 0.34)) * sr);
      modal(o, at, sr, [[R(85, 110), 0.25, 1], [R(260, 320), 0.15, 0.6], [R(900, 1200), 0.06, 0.4], [R(2100, 2600), 0.03, 0.25]]);
      mix(o, burst(sr, 0.08, 'lp', 900, 0.7, 0.001, 0.015, 1.2), at);
    }
    return normalize(tanhSat(o, 1.6), 0.95);
  },
  /** Глухой удар по низким частотам для «тихих» скримеров. */
  hitLow(sr) {
    const o = buf(2.2, sr);
    let ph = 0;
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      ph += (2 * Math.PI * (60 * Math.exp(-t * 2) + 28)) / sr;
      o[i] = Math.sin(ph) * env(t, 0.003, 0.7);
    }
    mix(o, burst(sr, 1.2, 'bp', 3200, 1.5, 0.002, 0.25, 0.35));
    return normalize(tanhSat(o, 1.5), 0.95);
  }
};
