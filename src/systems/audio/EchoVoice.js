// Голос существа «Эхо»: синтез через модель голосового тракта (импульсы связок + форманты),
// а не через «пилу с фильтром». Даёт хриплые, «человеческие и нечеловеческие одновременно» звуки:
// предсмертный хрип (vocal fry), визг хором из нескольких искажённых голосов, мокрое дыхание,
// стук когтей.
import { Biquad, white, env, normalize, tanhSat } from './dsp.js';

const R = (a, b) => a + Math.random() * (b - a);
const buf = (sec, sr) => new Float32Array(Math.max(1, Math.floor(sec * sr)));

/** Формантный фильтр: параллельные полосовые фильтры, частоты можно менять во времени. */
class Formants {
  constructor(sr, list) {
    this.sr = sr;
    this.f = list.map(([f, q, g]) => ({ bq: new Biquad('bp', f, q, sr), q, g, f }));
  }
  set(i, f, q) {
    const x = this.f[i];
    if (Math.abs(x.f - f) > 2) {
      x.f = f;
      x.bq.set('bp', f, q ?? x.q);
    }
  }
  p(x) {
    let y = 0;
    for (const k of this.f) y += k.bq.p(x) * k.g;
    return y;
  }
}

/**
 * Голос: f0(t) — частота связок, form(t) — [[F,Q,G]...] форманты, fry — доля «скрипа»
 * (редкие нерегулярные импульсы), breath — доля шума дыхания.
 */
function voice(sr, len, { f0, form, amp, fry = 0, breath = 0.15, jitter = 0.02, shimmer = 0.15, drive = 1.5 }) {
  const o = buf(len, sr);
  const F = new Formants(sr, form(0));
  let ph = 1, period = 1 / f0(0), pulseAmp = 1;
  const tilt = new Biquad('lp', 3800, 0.7, sr);
  for (let i = 0; i < o.length; i++) {
    const t = i / sr;
    if ((i & 63) === 0) {
      const fl = form(t);
      for (let k = 0; k < fl.length; k++) F.set(k, fl[k][0], fl[k][1]);
    }
    ph += 1 / (period * sr);
    if (ph >= 1) {
      ph -= 1;
      // скрип: периоды хаотично растягиваются, импульсы то сильные, то пропадают
      const fr = fry > 0 && Math.random() < fry;
      period = (1 / Math.max(15, f0(t))) * (1 + R(-jitter, jitter)) * (fr ? R(1.5, 3.5) : 1);
      pulseAmp = (1 + R(-shimmer, shimmer)) * (fr ? R(0.6, 1.6) : 1);
    }
    // импульс связок: резкое закрытие и экспоненциальный спад
    const g = Math.exp(-ph * 9) * (1 - ph) * pulseAmp;
    const src = tilt.p(g * 2 - 0.25) + white() * breath;
    o[i] = F.p(src) * amp(t);
  }
  return tanhSat(normalize(o, 1), drive);
}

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

const lerp = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));

export const ECHO_RECIPES = {
  /** «Предсмертный хрип»: медленный скрежещущий треск горла (как открывающаяся старая дверь). */
  echoClick(sr) {
    const len = R(0.9, 1.6);
    const base = R(28, 42);
    const o = voice(sr, len, {
      f0: (t) => base * (1 + t * 0.6) + Math.sin(t * 9) * 4,
      form: (t) => [[R(380, 460), 6, 1], [lerp(1050, 900, t / len), 7, 0.7], [2400, 8, 0.35], [3300, 9, 0.2]],
      amp: (t) => env(t, 0.06, len * 0.55) * (0.7 + 0.3 * Math.sin(t * 17)),
      fry: 0.55, breath: 0.05, jitter: 0.25, shimmer: 0.5, drive: 2.2
    });
    // влажные щелчки языка
    for (let k = 0; k < 3; k++) mix(o, burst(sr, 0.012, 'bp', R(1800, 3200), 6, 0.0002, 0.003, R(0.5, 1.2)), Math.floor(R(0, len * 0.8) * sr));
    return normalize(o, 0.85);
  },
  /** Мокрое хриплое дыхание (петля): вдох со свистом и бульканьем, выдох со скрипом связок. */
  echoBreath(sr) {
    const len = 3.4;
    const o = buf(len, sr);
    // вдох
    const inh = voice(sr, 1.3, {
      f0: () => 60, form: (t) => [[lerp(500, 700, t), 4, 1], [lerp(1300, 1700, t), 6, 0.8], [2600, 6, 0.5], [3600, 8, 0.3]],
      amp: (t) => Math.sin((Math.PI * t) / 1.3) ** 1.5 * 0.9, fry: 0, breath: 1.0, jitter: 0, shimmer: 0, drive: 1.2
    });
    mix(o, inh, Math.floor(0.05 * sr), 0.8);
    // выдох: хрип связок поверх шума
    const exh = voice(sr, 1.7, {
      f0: (t) => 38 + Math.sin(t * 5) * 6, form: (t) => [[lerp(450, 380, t), 5, 1], [lerp(1000, 850, t), 6, 0.7], [2300, 7, 0.35]],
      amp: (t) => Math.sin((Math.PI * t) / 1.7) ** 1.2, fry: 0.35, breath: 0.6, jitter: 0.2, shimmer: 0.4, drive: 1.8
    });
    mix(o, exh, Math.floor(1.5 * sr), 1);
    // бульканье слюны
    for (let k = 0; k < 14; k++) {
      const at = R(0.1, 3.1);
      mix(o, burst(sr, 0.02, 'bp', R(600, 1500), 9, 0.001, 0.006, R(0.15, 0.4)), Math.floor(at * sr));
    }
    return normalize(o, 0.8);
  },
  /** Визг: вдох-всхлип, затем хор из нескольких искажённых голосов + низкий рёв под ним. */
  echoScream(sr) {
    const len = 2.6;
    const o = buf(len, sr);
    // резкий вдох (звучит как засасывание воздуха наоборот)
    const suck = buf(0.28, sr);
    const bq = new Biquad('bp', 400, 2, sr);
    for (let i = 0; i < suck.length; i++) {
      const t = i / sr;
      bq.set('bp', 400 + t * 6000, 2.5);
      suck[i] = bq.p(white()) * (t / 0.28) ** 2;
    }
    mix(o, suck, 0, 0.9);
    const at = Math.floor(0.26 * sr);
    const voices = [[420, 0], [560, 0.04], [760, 0.07], [300, 0.02], [1050, 0.11]];
    for (const [f, d] of voices) {
      const v = voice(sr, len - 0.3, {
        f0: (t) => f * (1 + 0.45 * Math.min(1, t / 0.25) - 0.35 * Math.max(0, t - 0.4) / 1.8) * (1 + 0.035 * Math.sin(t * (6 + f / 200))),
        form: (t) => [[lerp(850, 450, t / 1.6), 5, 1], [lerp(1250, 2300, t / 1.2), 6, 0.9], [lerp(2700, 3100, t), 7, 0.6], [4300, 8, 0.45]],
        amp: (t) => env(t, 0.03, 1.1) * (t < 1.9 ? 1 : Math.max(0, 1 - (t - 1.9) / 0.4)),
        fry: 0.04, breath: 0.35, jitter: 0.05, shimmer: 0.3, drive: 3.5
      });
      mix(o, v, at + Math.floor(d * sr), f > 900 ? 0.35 : f < 350 ? 0.7 : 0.55);
    }
    // рёв под визгом
    const roar = voice(sr, len - 0.3, {
      f0: (t) => 70 + Math.sin(t * 11) * 8, form: () => [[300, 4, 1], [700, 5, 0.6], [1400, 6, 0.3]],
      amp: (t) => env(t, 0.05, 1.3), fry: 0.3, breath: 0.4, jitter: 0.2, shimmer: 0.4, drive: 4
    });
    mix(o, roar, at, 0.8);
    // кольцевая модуляция части сигнала — «нечеловеческий» металл
    for (let i = at; i < o.length; i++) o[i] = o[i] * (0.75 + 0.25 * Math.sin((2 * Math.PI * 93 * i) / sr));
    return normalize(tanhSat(o, 1.6), 0.97);
  },
  /** Шаг: удар костлявой конечности и стук когтей по бетону. */
  echoStep(sr) {
    const o = buf(0.4, sr);
    // глухой удар тела
    const th = buf(0.25, sr);
    let ph = 0;
    for (let i = 0; i < th.length; i++) {
      const t = i / sr;
      ph += (2 * Math.PI * (75 * Math.exp(-t * 18) + 38)) / sr;
      th[i] = Math.sin(ph) * env(t, 0.002, 0.06);
    }
    mix(o, th, 0, 0.9);
    mix(o, burst(sr, 0.12, 'lp', 700, 0.9, 0.002, 0.03), 0, 0.5);
    // когти: несколько сухих щелчков
    const n = 2 + Math.floor(Math.random() * 3);
    for (let k = 0; k < n; k++) mix(o, burst(sr, 0.015, 'hp', R(3500, 6500), 1.5, 0.0002, 0.003, R(0.5, 1.0)), Math.floor(R(0.005, 0.05) * sr));
    // скрежет когтя
    if (Math.random() < 0.5) mix(o, burst(sr, 0.09, 'bp', R(1800, 2800), 4, 0.01, 0.04, 0.3), Math.floor(0.03 * sr));
    return normalize(o, 0.85);
  },
  /** Низкий рык со скрипом связок. */
  echoGrowl(sr) {
    const len = 2.4;
    return normalize(voice(sr, len, {
      f0: (t) => 52 + Math.sin(t * 7) * 6 + Math.sin(t * 23) * 3, form: (t) => [[lerp(320, 420, t / len), 4, 1], [lerp(700, 900, t / len), 5, 0.7], [1500, 6, 0.35], [2600, 8, 0.15]],
      amp: (t) => Math.sin((Math.PI * t) / len) ** 0.7, fry: 0.4, breath: 0.35, jitter: 0.18, shimmer: 0.4, drive: 3
    }), 0.9);
  },
  /** Далёкий вой (эмбиент): высокий протяжный стон, искажённый эхом. */
  echoWail(sr) {
    const len = 4.5;
    const o = voice(sr, len, {
      f0: (t) => 330 + Math.sin(t * 0.9) * 60 + Math.sin(t * 5.5) * 8, form: (t) => [[lerp(700, 400, t / len), 6, 1], [lerp(1100, 1900, t / len), 7, 0.7], [2800, 8, 0.4]],
      amp: (t) => Math.sin((Math.PI * t) / len) ** 1.5, fry: 0.02, breath: 0.3, jitter: 0.03, shimmer: 0.2, drive: 1.6
    });
    return normalize(o, 0.8);
  },
  /** Удар когтями (атака): свист замаха + рвущий хруст. */
  echoSlash(sr) {
    const o = buf(0.7, sr);
    const sw = buf(0.25, sr);
    const bq = new Biquad('bp', 800, 1.5, sr);
    for (let i = 0; i < sw.length; i++) {
      const t = i / sr;
      bq.set('bp', 600 + t * 9000, 1.6);
      sw[i] = bq.p(white()) * Math.sin((Math.PI * t) / 0.25);
    }
    mix(o, sw, 0, 0.8);
    for (let k = 0; k < 6; k++) mix(o, burst(sr, 0.03, 'bp', R(900, 2500), 2, 0.001, 0.012, R(0.6, 1)), Math.floor((0.2 + k * 0.018 + R(0, 0.01)) * sr));
    mix(o, burst(sr, 0.3, 'lp', 300, 1, 0.002, 0.08), Math.floor(0.2 * sr), 0.9);
    return normalize(tanhSat(o, 1.5), 0.95);
  }
};
// ---------- звуки игрока: еда, питьё, рвота ----------
Object.assign(ECHO_RECIPES, {
  eat(sr) {
    const o = buf(1.6, sr);
    // шуршание обёртки + хруст и жевание
    mix(o, burst(sr, 0.35, 'hp', 3000, 0.7, 0.01, 0.12, 0.4), 0);
    for (let k = 0; k < 7; k++) {
      const at = 0.35 + k * R(0.13, 0.18);
      mix(o, burst(sr, 0.09, 'bp', R(500, 1400), 2, 0.004, 0.03, R(0.4, 0.9)), Math.floor(at * sr));
    }
    return normalize(o, 0.7);
  },
  drink(sr) {
    const o = buf(1.5, sr);
    for (let k = 0; k < 4; k++) {
      const at = 0.15 + k * R(0.28, 0.34);
      const g = buf(0.18, sr);
      let ph = 0;
      for (let i = 0; i < g.length; i++) {
        const t = i / sr;
        ph += (2 * Math.PI * (180 + 220 * Math.exp(-t * 30))) / sr;
        g[i] = Math.sin(ph) * env(t, 0.005, 0.05);
      }
      mix(o, g, Math.floor(at * sr), 0.8);
      mix(o, burst(sr, 0.12, 'bp', 900, 3, 0.01, 0.04, 0.3), Math.floor((at + 0.05) * sr));
    }
    return normalize(o, 0.7);
  },
  vomit(sr) {
    const len = 2.2;
    const o = voice(sr, len, {
      f0: (t) => 90 + Math.sin(t * 13) * 20, form: (t) => [[lerp(500, 350, t / len), 3, 1], [900, 4, 0.7], [2200, 6, 0.3]],
      amp: (t) => (t < 0.3 ? t / 0.3 : 1) * Math.max(0, 1 - t / len) * (0.6 + 0.4 * Math.sin(t * 9)), fry: 0.4, breath: 0.9, jitter: 0.3, shimmer: 0.5, drive: 2.5
    });
    for (let k = 0; k < 10; k++) mix(o, burst(sr, 0.05, 'lp', R(300, 800), 1, 0.003, 0.02, R(0.3, 0.7)), Math.floor(R(0.5, 1.9) * sr));
    return normalize(o, 0.85);
  }
});
export const ECHO_VARIANTS = { echoClick: 4, echoStep: 6, echoGrowl: 2, echoScream: 2, echoWail: 2, echoSlash: 2 };
