// Библиотека процедурных звуков. Каждый рецепт возвращает Float32Array (моно) или [L,R].
// Внешние файлы не нужны; результаты кэшируются, варианты дают разнообразие.
import { Biquad, white, pinkGen, brownGen, env, normalize, loopify, modal, tanhSat } from './dsp.js';
import { AMBIENT_RECIPES } from './AmbientRecipes.js';
import { ECHO_RECIPES, ECHO_VARIANTS } from './EchoVoice.js';

const R = (a, b) => a + Math.random() * (b - a);

function buf(sec, sr) {
  return new Float32Array(Math.max(1, Math.floor(sec * sr)));
}

function noiseBurst(sr, sec, type, f, q, a, d, amp = 1) {
  const o = buf(sec, sr);
  const flt = new Biquad(type, f, q, sr);
  for (let i = 0; i < o.length; i++) o[i] = flt.p(white()) * env(i / sr, a, d) * amp;
  return o;
}

function mix(dst, src, at = 0, gain = 1) {
  for (let i = 0; i < src.length && at + i < dst.length; i++) dst[at + i] += src[i] * gain;
  return dst;
}

function sine(sr, sec, f0, f1, a, d, amp = 1) {
  const o = buf(sec, sr);
  let ph = 0;
  for (let i = 0; i < o.length; i++) {
    const t = i / o.length;
    const f = f0 * Math.pow(f1 / f0, t);
    ph += (2 * Math.PI * f) / sr;
    o[i] = Math.sin(ph) * env(i / sr, a, d) * amp;
  }
  return o;
}

// ---------- рецепты ----------
const RECIPES = {
  // Шаги
  step_concrete(sr) {
    const o = noiseBurst(sr, 0.18, 'lp', R(900, 1500), 0.8, 0.002, 0.035);
    mix(o, sine(sr, 0.1, R(70, 95), 50, 0.002, 0.03, 0.7));
    mix(o, noiseBurst(sr, 0.12, 'bp', R(2500, 4000), 1.5, 0.01, 0.03, 0.15), Math.floor(sr * 0.03));
    return normalize(o, 0.8);
  },
  step_metal(sr) {
    const o = noiseBurst(sr, 0.5, 'bp', R(1800, 3200), 1.2, 0.001, 0.02, 0.6);
    const b = R(0.9, 1.15);
    modal(o, 0, sr, [[310 * b, 0.12, 0.5], [870 * b, 0.08, 0.35], [1630 * b, 0.05, 0.25], [2790 * b, 0.035, 0.18]]);
    mix(o, sine(sr, 0.08, 90, 60, 0.002, 0.025, 0.5));
    return normalize(o, 0.8);
  },
  step_water(sr) {
    const o = buf(0.35, sr);
    const lp = new Biquad('lp', 3000, 0.9, sr);
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      lp.set('lp', 3500 * Math.exp(-t * 9) + 400, 1.2);
      o[i] = lp.p(white()) * env(t, 0.01, 0.09);
    }
    for (let k = 0; k < 4; k++) mix(o, sine(sr, 0.05, R(500, 900), R(1200, 2200), 0.002, 0.012, 0.25), Math.floor(R(0.02, 0.2) * sr));
    return normalize(o, 0.75);
  },
  step_gravel(sr) {
    const o = buf(0.22, sr);
    const n = 18 + Math.floor(Math.random() * 14);
    for (let k = 0; k < n; k++) mix(o, noiseBurst(sr, 0.01, 'bp', R(1500, 5000), 2, 0.0005, 0.002, R(0.3, 1)), Math.floor(Math.pow(Math.random(), 1.6) * 0.15 * sr));
    mix(o, noiseBurst(sr, 0.12, 'lp', 600, 0.7, 0.003, 0.03, 0.6));
    return normalize(o, 0.75);
  },
  step_glass(sr) {
    const o = RECIPES.step_gravel(sr);
    for (let k = 0; k < 7; k++) mix(o, sine(sr, 0.08, R(3500, 7500), R(3500, 7500), 0.0005, 0.015, 0.25), Math.floor(R(0, 0.12) * sr));
    return normalize(o, 0.8);
  },
  step_wood(sr) {
    const o = noiseBurst(sr, 0.2, 'lp', 900, 0.8, 0.002, 0.03);
    modal(o, 0, sr, [[R(160, 220), 0.05, 0.6], [R(420, 520), 0.03, 0.3]]);
    return normalize(o, 0.75);
  },
  ladder(sr) {
    const o = buf(0.4, sr);
    modal(o, 0, sr, [[R(500, 600), 0.1, 0.5], [R(1300, 1500), 0.06, 0.3], [2400, 0.04, 0.2]]);
    mix(o, noiseBurst(sr, 0.05, 'bp', 2500, 1, 0.001, 0.01, 0.4));
    return normalize(o, 0.6);
  },
  // Удары и предметы
  impact_metal(sr) {
    const o = noiseBurst(sr, 0.9, 'bp', 2500, 1, 0.001, 0.015, 0.5);
    const b = R(0.8, 1.3);
    modal(o, 0, sr, [[420 * b, 0.25, 0.6], [1130 * b, 0.16, 0.4], [2210 * b, 0.09, 0.3], [3510 * b, 0.05, 0.2]]);
    return normalize(o, 0.85);
  },
  impact_soft(sr) {
    const o = noiseBurst(sr, 0.2, 'lp', 500, 0.7, 0.002, 0.04);
    mix(o, sine(sr, 0.12, 120, 60, 0.002, 0.04, 0.6));
    return normalize(o, 0.7);
  },
  impact_glass(sr) {
    const o = noiseBurst(sr, 0.9, 'hp', 2500, 0.7, 0.001, 0.05, 0.7);
    for (let k = 0; k < 26; k++) mix(o, sine(sr, 0.15, R(2500, 9000), R(2500, 9000), 0.0005, R(0.01, 0.06), R(0.1, 0.4)), Math.floor(Math.pow(Math.random(), 2) * 0.7 * sr));
    mix(o, noiseBurst(sr, 0.15, 'lp', 900, 0.8, 0.001, 0.03, 0.6));
    return normalize(o, 0.9);
  },
  glassCrunch(sr) {
    const o = buf(0.25, sr);
    for (let k = 0; k < 12; k++) mix(o, sine(sr, 0.05, R(3000, 8000), R(3000, 8000), 0.0003, 0.008, 0.4), Math.floor(R(0, 0.18) * sr));
    return normalize(o, 0.6);
  },
  // Двери и механизмы
  door_slide(sr) {
    const len = 1.5;
    const o = buf(len, sr);
    const lp = new Biquad('lp', 900, 2, sr);
    let ph = 0;
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      const f = 150 + 90 * Math.min(1, t / 0.4) - (t > 1.0 ? (t - 1.0) * 160 : 0);
      ph += (2 * Math.PI * f) / sr;
      const saw = ((ph / Math.PI) % 2) - 1;
      const a = t < 0.08 ? t / 0.08 : t > 1.05 ? Math.max(0, 1 - (t - 1.05) / 0.12) : 1;
      o[i] = (lp.p(saw * 0.5 + white() * 0.25)) * a * 0.6;
    }
    modal(o, Math.floor(1.12 * sr), sr, [[180, 0.12, 0.6], [520, 0.06, 0.3]]);
    mix(o, noiseBurst(sr, 0.2, 'lp', 400, 0.8, 0.002, 0.05, 0.9), Math.floor(1.12 * sr));
    return normalize(o, 0.8);
  },
  door_heavy(sr) {
    const o = buf(3.2, sr);
    const hp = new Biquad('hp', 1800, 0.7, sr);
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      o[i] = hp.p(white()) * (t < 0.1 ? t / 0.1 : Math.exp(-(t - 0.1) / 0.6)) * 0.35;
    }
    const lp = new Biquad('lp', 120, 1, sr);
    const br = brownGen();
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      o[i] += lp.p(br()) * (t > 0.3 && t < 2.4 ? 1 : 0) * 1.5;
    }
    modal(o, Math.floor(2.4 * sr), sr, [[70, 0.5, 1], [190, 0.3, 0.6], [610, 0.12, 0.4], [1250, 0.08, 0.2]]);
    mix(o, noiseBurst(sr, 0.6, 'lp', 300, 0.8, 0.002, 0.15, 1), Math.floor(2.4 * sr));
    return normalize(o, 0.95);
  },
  door_locked(sr) {
    const o = buf(0.5, sr);
    for (let k = 0; k < 3; k++) {
      modal(o, Math.floor(k * 0.09 * sr), sr, [[R(280, 330), 0.05, 0.6], [R(900, 1100), 0.03, 0.3]]);
      mix(o, noiseBurst(sr, 0.03, 'bp', 1500, 1, 0.001, 0.008, 0.5), Math.floor(k * 0.09 * sr));
    }
    return normalize(o, 0.7);
  },
  lockerOpen(sr) {
    const o = buf(0.8, sr);
    const bp = new Biquad('bp', 700, 6, sr);
    for (let i = 0; i < o.length * 0.6; i++) {
      const t = i / sr;
      bp.set('bp', 600 + Math.sin(t * 25) * 150 + t * 300, 8);
      o[i] = bp.p(white()) * Math.sin((Math.PI * i) / (o.length * 0.6)) * 0.5;
    }
    modal(o, Math.floor(0.5 * sr), sr, [[350, 0.1, 0.6], [980, 0.06, 0.4], [1900, 0.04, 0.2]]);
    return normalize(o, 0.7);
  },
  switch(sr) {
    const o = noiseBurst(sr, 0.08, 'bp', 3000, 1.5, 0.0005, 0.006);
    modal(o, 0, sr, [[1800, 0.01, 0.4]]);
    return normalize(o, 0.6);
  },
  lever(sr) {
    const o = buf(0.6, sr);
    const bp = new Biquad('bp', 900, 4, sr);
    for (let i = 0; i < o.length * 0.5; i++) o[i] = bp.p(white()) * 0.4;
    modal(o, Math.floor(0.3 * sr), sr, [[240, 0.1, 0.8], [660, 0.06, 0.4], [1500, 0.04, 0.2]]);
    return normalize(o, 0.8);
  },
  valve(sr) {
    const o = buf(1.2, sr);
    const bp = new Biquad('bp', 1200, 10, sr);
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      bp.set('bp', 900 + Math.sin(t * 9) * 300, 12);
      o[i] = bp.p(white()) * Math.sin((Math.PI * i) / o.length) * 0.8;
    }
    return normalize(o, 0.6);
  },
  beep(sr) {
    return sine(sr, 0.12, 1250, 1250, 0.003, 0.05, 0.5);
  },
  keypad(sr) {
    return sine(sr, 0.09, R(900, 1400), 1300, 0.002, 0.03, 0.5);
  },
  error(sr) {
    const o = buf(0.4, sr);
    let ph = 0;
    for (let i = 0; i < o.length; i++) {
      ph += (2 * Math.PI * 140) / sr;
      o[i] = (Math.sin(ph) > 0 ? 0.4 : -0.4) * (i < o.length * 0.9 ? 1 : 0);
    }
    const lp = new Biquad('lp', 1500, 0.7, sr);
    for (let i = 0; i < o.length; i++) o[i] = lp.p(o[i]);
    return o;
  },
  success(sr) {
    const o = buf(0.7, sr);
    mix(o, sine(sr, 0.4, 880, 880, 0.005, 0.12, 0.4));
    mix(o, sine(sr, 0.5, 1320, 1320, 0.005, 0.18, 0.4), Math.floor(0.12 * sr));
    return o;
  },
  breaker(sr) {
    const o = buf(1.5, sr);
    for (let k = 0; k < 30; k++) mix(o, noiseBurst(sr, 0.02, 'hp', 2000, 0.7, 0.0003, 0.004, R(0.2, 1)), Math.floor(Math.pow(Math.random(), 2) * 0.5 * sr));
    mix(o, noiseBurst(sr, 0.8, 'lp', 400, 0.8, 0.001, 0.12, 1.2));
    modal(o, 0, sr, [[120, 0.2, 0.6], [430, 0.1, 0.3]]);
    return normalize(o, 0.95);
  },
  spark(sr) {
    const o = buf(0.6, sr);
    for (let k = 0; k < 14; k++) mix(o, noiseBurst(sr, 0.02, 'hp', 3000, 0.7, 0.0003, R(0.002, 0.008), R(0.3, 1)), Math.floor(R(0, 0.45) * sr));
    return normalize(o, 0.7);
  },
  powerDown(sr) {
    const o = buf(2.2, sr);
    let ph = 0;
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      ph += (2 * Math.PI * (420 * Math.exp(-t * 1.6) + 30)) / sr;
      o[i] = (Math.sin(ph) * 0.5 + Math.sin(ph * 2.01) * 0.2) * Math.exp(-t * 1.1);
    }
    mix(o, noiseBurst(sr, 0.3, 'lp', 300, 0.8, 0.001, 0.08, 0.6));
    return normalize(o, 0.7);
  },
  powerUp(sr) {
    const o = buf(2.0, sr);
    let ph = 0;
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      ph += (2 * Math.PI * (40 + 380 * (1 - Math.exp(-t * 2)))) / sr;
      o[i] = (Math.sin(ph) * 0.4 + Math.sin(ph * 3.02) * 0.1) * Math.min(1, t * 3) * Math.exp(-Math.max(0, t - 1.4) * 4);
    }
    modal(o, 0, sr, [[160, 0.1, 0.7], [480, 0.05, 0.3]]);
    return normalize(o, 0.7);
  },
  // Фонарь, предметы, UI
  flashOn(sr) {
    const o = noiseBurst(sr, 0.06, 'bp', 4000, 2, 0.0003, 0.004);
    modal(o, 0, sr, [[2600, 0.012, 0.5]]);
    return normalize(o, 0.5);
  },
  flashOff(sr) {
    const o = noiseBurst(sr, 0.06, 'bp', 3200, 2, 0.0003, 0.004);
    modal(o, 0, sr, [[2100, 0.012, 0.5]]);
    return normalize(o, 0.45);
  },
  clickDead(sr) {
    return normalize(noiseBurst(sr, 0.05, 'bp', 2000, 2, 0.0003, 0.003), 0.4);
  },
  battery(sr) {
    const o = buf(0.5, sr);
    modal(o, 0, sr, [[900, 0.04, 0.5], [2400, 0.02, 0.3]]);
    modal(o, Math.floor(0.22 * sr), sr, [[700, 0.05, 0.6], [1900, 0.03, 0.3]]);
    mix(o, noiseBurst(sr, 0.1, 'bp', 3000, 1, 0.002, 0.02, 0.3), Math.floor(0.22 * sr));
    return normalize(o, 0.6);
  },
  pickup(sr) {
    const o = noiseBurst(sr, 0.25, 'bp', 2500, 0.8, 0.02, 0.05, 0.4);
    modal(o, Math.floor(0.08 * sr), sr, [[1400, 0.03, 0.3], [3100, 0.02, 0.2]]);
    return normalize(o, 0.55);
  },
  paper(sr) {
    const o = buf(0.5, sr);
    for (let k = 0; k < 40; k++) mix(o, noiseBurst(sr, 0.015, 'bp', R(2000, 6000), 1, 0.001, 0.004, R(0.1, 0.5)), Math.floor(R(0, 0.4) * sr));
    return normalize(o, 0.4);
  },
  medkit(sr) {
    const o = RECIPES.paper(sr);
    mix(o, noiseBurst(sr, 0.35, 'hp', 3500, 0.7, 0.05, 0.12, 0.3), Math.floor(0.1 * sr));
    return normalize(o, 0.5);
  },
  uiClick(sr) {
    return sine(sr, 0.05, 1600, 1100, 0.001, 0.012, 0.35);
  },
  uiHover(sr) {
    return sine(sr, 0.04, 2400, 2200, 0.001, 0.008, 0.12);
  },
  notify(sr) {
    const o = buf(0.5, sr);
    mix(o, sine(sr, 0.3, 660, 660, 0.01, 0.1, 0.25));
    mix(o, sine(sr, 0.3, 990, 990, 0.01, 0.12, 0.2), Math.floor(0.09 * sr));
    return o;
  },
  objective(sr) {
    const o = buf(1.6, sr);
    for (const [f, d] of [[110, 0], [164.8, 0.05], [220, 0.1]]) {
      const s = buf(1.5, sr);
      let ph = 0;
      for (let i = 0; i < s.length; i++) {
        ph += (2 * Math.PI * f) / sr;
        s[i] = (Math.sin(ph) + Math.sin(ph * 2.003) * 0.3) * env(i / sr, 0.05, 0.5) * 0.2;
      }
      mix(o, s, Math.floor(d * sr));
    }
    return o;
  },
  // Окружение
  drip(sr) {
    const o = sine(sr, 0.25, R(900, 1400), R(1800, 2600), 0.001, 0.02, 0.5);
    mix(o, noiseBurst(sr, 0.03, 'bp', 3000, 2, 0.0005, 0.004, 0.3));
    return normalize(o, 0.5);
  },
  creak(sr) {
    const len = R(1.4, 2.6);
    const o = buf(len, sr);
    const b1 = new Biquad('bp', 300, 15, sr), b2 = new Biquad('bp', 760, 15, sr);
    let ph = 0;
    const f0 = R(40, 70);
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      const f = f0 * (1 + 0.3 * Math.sin(t * 2.3)) * (1 - t / len * 0.3);
      ph += (2 * Math.PI * f) / sr;
      const exc = ((ph / Math.PI) % 2) - 1 + white() * 0.3;
      o[i] = (b1.p(exc) + b2.p(exc) * 0.6) * Math.sin((Math.PI * i) / o.length);
    }
    return normalize(o, 0.7);
  },
  distantBoom(sr) {
    const o = buf(4, sr);
    const lp = new Biquad('lp', 160, 0.7, sr);
    const br = brownGen();
    for (let i = 0; i < o.length; i++) o[i] = lp.p(br() + white() * 0.3) * env(i / sr, 0.03, 0.9);
    return normalize(o, 0.9);
  },
  pipeKnock(sr) {
    const o = buf(1.5, sr);
    const n = 1 + Math.floor(Math.random() * 3);
    for (let k = 0; k < n; k++) modal(o, Math.floor(k * R(0.15, 0.3) * sr), sr, [[R(140, 200), 0.2, 0.8], [R(500, 650), 0.1, 0.4], [R(1300, 1600), 0.05, 0.2]]);
    return normalize(o, 0.8);
  },
  knock3(sr) {
    const o = buf(2.0, sr);
    for (let k = 0; k < 3; k++) {
      modal(o, Math.floor(k * 0.42 * sr), sr, [[95, 0.15, 1], [260, 0.08, 0.5], [740, 0.04, 0.25]]);
      mix(o, noiseBurst(sr, 0.05, 'lp', 700, 0.7, 0.001, 0.01, 0.7), Math.floor(k * 0.42 * sr));
    }
    return normalize(o, 0.95);
  },
  metalScrape(sr) {
    const len = R(1, 2);
    const o = buf(len, sr);
    const b = new Biquad('bp', 2000, 5, sr);
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      b.set('bp', 1500 + Math.sin(t * 40) * 600 + Math.random() * 300, 8);
      o[i] = b.p(white()) * Math.sin((Math.PI * i) / o.length);
    }
    return normalize(o, 0.6);
  },
  electricBuzz(sr) {
    const o = buf(1.2, sr);
    let ph = 0;
    for (let i = 0; i < o.length; i++) {
      ph += (2 * Math.PI * 100) / sr;
      const v = Math.sign(Math.sin(ph)) * 0.3 + Math.sin(ph * 3) * 0.2;
      o[i] = v * (Math.random() < 0.97 ? 1 : 0) * Math.sin((Math.PI * i) / o.length);
    }
    const lp = new Biquad('lp', 2500, 0.7, sr);
    for (let i = 0; i < o.length; i++) o[i] = lp.p(o[i]);
    return normalize(o, 0.5);
  },
  falseStep(sr) {
    // «чужие» шаги — тот же тип звука, что и у игрока, но чуть глуше
    return RECIPES.step_concrete(sr);
  },
  // Циклы
  loop_generator(sr) {
    const o = buf(2.15, sr);
    const lp = new Biquad('lp', 500, 0.8, sr);
    let ph = 0;
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      ph += (2 * Math.PI * 50) / sr;
      const firing = Math.pow(Math.max(0, Math.sin(ph * 0.5)), 8);
      o[i] = Math.sin(ph) * 0.3 + Math.sin(ph * 2) * 0.2 + Math.sin(ph * 3) * 0.1 + firing * 0.4 + lp.p(white()) * 0.5 + Math.sin(t * 2 * Math.PI * 12.5) * 0.05;
    }
    return normalize(loopify(o, sr, 0.15), 0.8);
  },
  loop_pump(sr) {
    const o = buf(2.65, sr);
    const lp = new Biquad('lp', 700, 0.8, sr);
    let ph = 0;
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      ph += (2 * Math.PI * 30) / sr;
      const whoosh = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * 0.8);
      o[i] = Math.sin(ph) * 0.35 + lp.p(white()) * (0.3 + whoosh * 0.6);
    }
    return normalize(loopify(o, sr, 0.15), 0.8);
  },
  loop_fan(sr) {
    const o = buf(2.15, sr);
    const bp = new Biquad('bp', 350, 0.8, sr);
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      o[i] = bp.p(white()) * (0.7 + 0.3 * Math.sin(t * 2 * Math.PI * 12));
    }
    return normalize(loopify(o, sr, 0.15), 0.7);
  },
  loop_hum(sr) {
    const o = buf(2.0, sr);
    let ph = 0;
    for (let i = 0; i < o.length; i++) {
      ph += (2 * Math.PI * 100) / sr;
      o[i] = Math.sin(ph) * 0.4 + Math.sin(ph * 2) * 0.25 + Math.sin(ph * 3) * 0.12 + white() * 0.02;
    }
    return normalize(o, 0.6);
  },
  loop_water(sr) {
    const o = buf(3.15, sr);
    const bp = new Biquad('bp', 2000, 0.5, sr);
    const lp = new Biquad('lp', 800, 0.5, sr);
    for (let i = 0; i < o.length; i++) o[i] = bp.p(white()) * 0.6 + lp.p(white()) * 0.4 * (0.8 + Math.random() * 0.4);
    return normalize(loopify(o, sr, 0.3), 0.7);
  },
  loop_static(sr) {
    const o = buf(2.15, sr);
    const bp = new Biquad('bp', 2500, 0.4, sr);
    for (let i = 0; i < o.length; i++) o[i] = bp.p(white()) * (Math.random() < 0.002 ? 3 : 1);
    return normalize(loopify(o, sr, 0.1), 0.6);
  },
  loop_alarm(sr) {
    const o = buf(2.0, sr);
    let ph = 0;
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      const f = t % 1 < 0.5 ? 640 : 480;
      ph += (2 * Math.PI * f) / sr;
      o[i] = (Math.sin(ph) * 0.6 + Math.sign(Math.sin(ph)) * 0.15);
    }
    return normalize(o, 0.6);
  },
  loop_breath(sr) {
    // вдох-выдох, ~2.4 с
    const o = buf(2.4, sr);
    const bp = new Biquad('bp', 900, 0.9, sr);
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      const inh = t < 1.0 ? Math.sin((Math.PI * t) / 1.0) : 0;
      const exh = t > 1.15 && t < 2.2 ? Math.sin((Math.PI * (t - 1.15)) / 1.05) : 0;
      bp.set('bp', t < 1.1 ? 1400 : 800, 0.9);
      o[i] = bp.p(white()) * (inh * 0.6 + exh * 0.9);
    }
    return normalize(o, 0.6);
  },
  loop_heart(sr) {
    const o = buf(1.0, sr);
    mix(o, sine(sr, 0.15, 60, 40, 0.005, 0.04, 1));
    mix(o, sine(sr, 0.15, 55, 38, 0.005, 0.05, 0.7), Math.floor(0.22 * sr));
    return normalize(o, 0.9);
  },
  loop_wind(sr) {
    const o = buf(4.2, sr);
    const bp = new Biquad('bp', 400, 1.5, sr);
    const p = pinkGen();
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      bp.set('bp', 300 + 200 * Math.sin(t * 0.9) + 100 * Math.sin(t * 2.3), 2);
      o[i] = bp.p(p()) * (0.6 + 0.4 * Math.sin(t * 0.7));
    }
    return normalize(loopify(o, sr, 0.4), 0.7);
  },
  loop_train(sr) {
    const o = buf(2.4, sr);
    const lp = new Biquad('lp', 250, 0.8, sr);
    const br = brownGen();
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      const clack = (t % 0.6) < 0.02 || ((t + 0.1) % 0.6) < 0.02 ? white() * 0.8 : 0;
      o[i] = lp.p(br() * 2 + white() * 0.2) + clack;
    }
    return normalize(loopify(o, sr, 0.1), 0.8);
  },
  loop_drone_core(sr) {
    const o = buf(4.0, sr);
    let p1 = 0, p2 = 0;
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      p1 += (2 * Math.PI * 36.7) / sr;
      p2 += (2 * Math.PI * 55.1) / sr;
      o[i] = Math.sin(p1) * 0.5 + Math.sin(p2) * 0.3 * (0.5 + 0.5 * Math.sin(t * 1.5)) + white() * 0.03;
    }
    return normalize(o, 0.7);
  },
  trainApproach(sr) {
    const len = 14;
    const o = buf(len, sr);
    const lp = new Biquad('lp', 200, 0.8, sr);
    const bp = new Biquad('bp', 3200, 12, sr);
    const br = brownGen();
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      const prox = Math.pow(Math.min(1, t / 9), 2.2) * (t > 11 ? Math.max(0, 1 - (t - 11) / 3) : 1);
      const rate = 0.6 - prox * 0.35;
      const clack = (t % rate) < 0.015 ? white() * 1.2 : 0;
      bp.set('bp', 3000 + Math.sin(t * 3) * 400, 15);
      const screech = t > 7 && t < 12 ? bp.p(white()) * 0.6 * Math.sin(((t - 7) / 5) * Math.PI) : 0;
      o[i] = (lp.p(br() * 2.5) + clack * 0.5 + screech) * prox;
    }
    return normalize(o, 0.95);
  },
  elevatorFall(sr) {
    const len = 6;
    const o = buf(len, sr);
    const bp = new Biquad('bp', 2500, 10, sr);
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      bp.set('bp', 2400 - t * 250 + Math.sin(t * 30) * 200, 12);
      o[i] = bp.p(white()) * Math.exp(-t * 0.4) * (t < 4 ? 1 : 0) * 0.8;
    }
    modal(o, Math.floor(4.2 * sr), sr, [[50, 0.9, 1], [130, 0.5, 0.7], [410, 0.2, 0.5], [1300, 0.08, 0.3]]);
    mix(o, noiseBurst(sr, 1.6, 'lp', 600, 0.8, 0.002, 0.4, 1.2), Math.floor(4.2 * sr));
    return normalize(o, 0.95);
  },
  splash(sr) {
    const o = buf(1.0, sr);
    const lp = new Biquad('lp', 4000, 0.8, sr);
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      lp.set('lp', 5000 * Math.exp(-t * 4) + 300, 0.9);
      o[i] = lp.p(white()) * env(t, 0.005, 0.25);
    }
    for (let k = 0; k < 10; k++) mix(o, sine(sr, 0.06, R(400, 900), R(1000, 2500), 0.002, 0.015, 0.2), Math.floor(R(0.05, 0.6) * sr));
    return normalize(o, 0.8);
  },
  swimStroke(sr) {
    return normalize(noiseBurst(sr, 0.5, 'lp', 1200, 0.8, 0.08, 0.12), 0.5);
  },
  gasp(sr) {
    return normalize(noiseBurst(sr, 0.7, 'bp', 1300, 1.2, 0.05, 0.25), 0.6);
  },
  hurt(sr) {
    const o = noiseBurst(sr, 0.4, 'lp', 700, 0.8, 0.002, 0.08);
    let ph = 0;
    const s = buf(0.45, sr);
    const b1 = new Biquad('bp', 700, 5, sr), b2 = new Biquad('bp', 1200, 5, sr);
    for (let i = 0; i < s.length; i++) {
      const t = i / sr;
      ph += (2 * Math.PI * (130 - t * 60)) / sr;
      const src = ((ph / Math.PI) % 2) - 1;
      s[i] = (b1.p(src) + b2.p(src) * 0.6) * env(t, 0.02, 0.15);
    }
    mix(o, s, Math.floor(0.03 * sr), 0.8);
    return normalize(o, 0.9);
  },
  bodyFall(sr) {
    const o = noiseBurst(sr, 0.8, 'lp', 400, 0.8, 0.002, 0.15);
    mix(o, sine(sr, 0.4, 80, 40, 0.002, 0.12, 0.9));
    return normalize(o, 0.9);
  },
  // Существо «Эхо»
  echoClick(sr) {
    const o = buf(0.9, sr);
    const n = 4 + Math.floor(Math.random() * 8);
    let t = 0;
    for (let k = 0; k < n; k++) {
      t += R(0.03, 0.09);
      mix(o, noiseBurst(sr, 0.02, 'bp', R(1800, 3500), 6, 0.0003, 0.003, R(0.5, 1)), Math.floor(t * sr));
    }
    return normalize(o, 0.8);
  },
  echoBreath(sr) {
    const o = buf(2.6, sr);
    const b1 = new Biquad('bp', 300, 3, sr), b2 = new Biquad('bp', 900, 4, sr);
    let ph = 0;
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      ph += (2 * Math.PI * (38 + Math.sin(t * 7) * 6)) / sr;
      const gurgle = Math.sin(ph) * (0.5 + 0.5 * Math.sin(t * 31)) * 0.4;
      const a = Math.sin((Math.PI * t) / 2.6);
      o[i] = (b1.p(white()) * 0.8 + b2.p(white()) * 0.4 + gurgle) * a;
    }
    return normalize(o, 0.8);
  },
  echoScream(sr) {
    const len = 1.8;
    const o = buf(len, sr);
    const f1 = new Biquad('bp', 800, 6, sr), f2 = new Biquad('bp', 1600, 7, sr), f3 = new Biquad('bp', 2900, 8, sr);
    let ph = 0, ph2 = 0;
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      const f = 520 * Math.exp(-t * 0.6) + 180 + Math.sin(t * 43) * 25;
      ph += (2 * Math.PI * f) / sr;
      ph2 += (2 * Math.PI * f * 1.06) / sr;
      const src = (((ph / Math.PI) % 2) - 1) + (((ph2 / Math.PI) % 2) - 1) * 0.7 + white() * 0.6;
      o[i] = (f1.p(src) + f2.p(src) * 0.8 + f3.p(src) * 0.5) * env(t, 0.05, 0.6);
    }
    return normalize(tanhSat(o, 2), 0.95);
  },
  echoStep(sr) {
    const o = noiseBurst(sr, 0.35, 'lp', 500, 0.8, 0.003, 0.05);
    mix(o, sine(sr, 0.2, 70, 35, 0.003, 0.05, 0.8));
    mix(o, noiseBurst(sr, 0.25, 'bp', R(2500, 4000), 4, 0.02, 0.05, 0.25), Math.floor(0.06 * sr));
    for (let k = 0; k < 3; k++) mix(o, noiseBurst(sr, 0.01, 'bp', 3000, 5, 0.0003, 0.002, 0.4), Math.floor(R(0.05, 0.2) * sr));
    return normalize(o, 0.85);
  },
  echoGrowl(sr) {
    const len = 2.2;
    const o = buf(len, sr);
    const b1 = new Biquad('bp', 250, 4, sr), b2 = new Biquad('bp', 620, 5, sr);
    let ph = 0;
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      ph += (2 * Math.PI * (55 + Math.sin(t * 13) * 8 + white() * 4)) / sr;
      const src = (((ph / Math.PI) % 2) - 1) * (0.6 + 0.4 * Math.sin(t * 23)) + white() * 0.3;
      o[i] = (b1.p(src) + b2.p(src) * 0.6) * Math.sin((Math.PI * t) / len);
    }
    return normalize(tanhSat(o, 1.6), 0.85);
  },
  echoBash(sr) {
    const o = RECIPES.impact_metal(sr);
    mix(o, RECIPES.bodyFall(sr), 0, 0.6);
    return normalize(o, 0.95);
  },
  stinger(sr) {
    // резкий оркестрово-шумовой акцент для редких ключевых моментов
    const o = buf(3, sr);
    for (const f of [55, 58.3, 82.4, 116.5, 155.6]) {
      const s = buf(3, sr);
      let ph = 0;
      for (let i = 0; i < s.length; i++) {
        ph += (2 * Math.PI * f * (1 + i / s.length * 0.03)) / sr;
        s[i] = (((ph / Math.PI) % 2) - 1) * env(i / sr, 0.01, 0.9) * 0.2;
      }
      mix(o, s);
    }
    const lp = new Biquad('lp', 1800, 0.7, sr);
    for (let i = 0; i < o.length; i++) o[i] = lp.p(o[i]);
    mix(o, noiseBurst(sr, 1.5, 'hp', 3000, 0.7, 0.005, 0.3, 0.4));
    return normalize(o, 0.9);
  },
  radioOn(sr) {
    const o = noiseBurst(sr, 0.3, 'bp', 2500, 0.6, 0.001, 0.08, 1);
    mix(o, sine(sr, 0.1, 1800, 1800, 0.002, 0.03, 0.3), Math.floor(0.05 * sr));
    return normalize(o, 0.55);
  },
  radioOff(sr) {
    const o = noiseBurst(sr, 0.25, 'bp', 2000, 0.6, 0.001, 0.05, 1);
    return normalize(o, 0.5);
  },
  staticBurst(sr) {
    const o = buf(R(0.4, 1.2), sr);
    const bp = new Biquad('bp', 2200, 0.5, sr);
    for (let i = 0; i < o.length; i++) o[i] = bp.p(white()) * (Math.random() < 0.1 ? 2 : 1) * Math.sin((Math.PI * i) / o.length);
    return normalize(o, 0.6);
  },
  cavitation(sr) {
    const o = buf(2.5, sr);
    for (let k = 0; k < 60; k++) mix(o, noiseBurst(sr, 0.05, 'bp', R(200, 1200), 3, 0.001, 0.02, R(0.3, 1)), Math.floor(R(0, 2.3) * sr));
    const lp = new Biquad('lp', 120, 0.8, sr);
    const br = brownGen();
    for (let i = 0; i < o.length; i++) o[i] += lp.p(br() * 3) * Math.sin((Math.PI * i) / o.length);
    return normalize(o, 0.9);
  }
};

Object.assign(RECIPES, AMBIENT_RECIPES);

export const VARIANTS = {
  whisper: 4, wallScratch: 3, ventRattle: 3, runningSteps: 2, chainRattle: 3, doorBang: 2, distantWail: 2, deepGroan: 2,
  step_concrete: 6, step_metal: 6, step_water: 4, step_gravel: 5, step_glass: 4, step_wood: 4, ladder: 3,
  impact_metal: 3, impact_soft: 2, impact_glass: 2, keypad: 3, drip: 4, creak: 3, pipeKnock: 3, echoClick: 3,
  echoStep: 4, metalScrape: 2, hurt: 2, staticBurst: 3, spark: 2, glassCrunch: 2
};

// голос существа — новая модель голосового тракта (заменяет старые рецепты)
Object.assign(RECIPES, ECHO_RECIPES);
Object.assign(VARIANTS, ECHO_VARIANTS);

export class SoundLibrary {
  constructor(ctx) {
    this.ctx = ctx;
    this.cache = new Map();
  }
  has(name) {
    return name in RECIPES;
  }
  get(name) {
    const n = VARIANTS[name] || 1;
    let arr = this.cache.get(name);
    if (!arr) {
      arr = [];
      this.cache.set(name, arr);
    }
    if (arr.length < n) arr.push(this._make(name));
    return arr[Math.floor(Math.random() * arr.length)];
  }
  _make(name) {
    const sr = this.ctx.sampleRate;
    const fn = RECIPES[name];
    if (!fn) throw new Error('Нет звука ' + name);
    const data = fn(sr);
    const b = this.ctx.createBuffer(1, data.length, sr);
    b.copyToChannel(data, 0);
    return b;
  }
  /** Предгенерация, чтобы первый проигрыш не тормозил кадр. */
  async warm(names) {
    for (const n of names) {
      const v = VARIANTS[n] || 1;
      for (let i = 0; i < v; i++) {
        let arr = this.cache.get(n);
        if (!arr) this.cache.set(n, (arr = []));
        if (arr.length < v) arr.push(this._make(n));
      }
      await new Promise((r) => setTimeout(r, 0));
    }
  }
}
