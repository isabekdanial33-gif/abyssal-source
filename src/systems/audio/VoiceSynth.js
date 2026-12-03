// Голос персонажей.
// 1) Процедурный «речеподобный» формантный синтез: передаёт ритм, интонацию и тембр, но НЕ слова.
// 2) Синтез речи браузера (Web Speech API), если доступны русские голоса — произносит текст.
// Это синтетические заглушки, а не человеческая озвучка; настоящие записи подключаются через
// public/audio/vo/manifest.json (см. README).
import { Biquad, white } from './dsp.js';

const VOWELS = 'аеёиоуыэюяaeiouy';
const FORMANTS = {
  а: [800, 1250, 2600], о: [550, 900, 2500], у: [350, 700, 2400], э: [550, 1800, 2550],
  и: [300, 2250, 3000], ы: [380, 1500, 2400], е: [480, 2000, 2600], я: [700, 1600, 2600],
  ю: [330, 1200, 2400], ё: [500, 1100, 2500]
};
const V_KEYS = Object.keys(FORMANTS);

export const SPEAKERS = {
  alexei: { f0: 108, fScale: 1.0, breath: 0.08, rate: 1.0, tts: 'male', ttsPitch: 0.85, ttsRate: 1.0 },
  elena: { f0: 205, fScale: 1.17, breath: 0.12, rate: 1.05, tts: 'female', ttsPitch: 1.0, ttsRate: 1.02 },
  sokolov: { f0: 98, fScale: 0.97, breath: 0.1, rate: 0.95, tts: 'male', ttsPitch: 0.7, ttsRate: 0.95 },
  mironova: { f0: 182, fScale: 1.12, breath: 0.06, rate: 0.92, tts: 'female', ttsPitch: 0.85, ttsRate: 0.92 },
  echo: { f0: 160, fScale: 1.1, breath: 0.25, rate: 0.85, tts: 'female', ttsPitch: 0.45, ttsRate: 0.8, glitch: true },
  pa: { f0: 120, fScale: 1.0, breath: 0.02, rate: 0.9, tts: 'male', ttsPitch: 0.9, ttsRate: 0.9 },
  unknown: { f0: 140, fScale: 1.0, breath: 0.2, rate: 0.9, tts: 'male', ttsPitch: 0.6, ttsRate: 0.85 }
};

function syllabify(text) {
  const out = [];
  const lower = text.toLowerCase();
  let cons = 0;
  for (let i = 0; i < lower.length; i++) {
    const ch = lower[i];
    if (VOWELS.includes(ch)) {
      out.push({ v: FORMANTS[ch] ? ch : 'а', cons });
      cons = 0;
    } else if (/[a-zа-яё]/.test(ch)) cons++;
    else if (ch === ',' || ch === ';' || ch === ':' || ch === '—' || ch === '-') out.push({ pause: 0.18 });
    else if (ch === '.' || ch === '!' || ch === '?' || ch === '…') out.push({ pause: 0.32, end: ch });
  }
  return out;
}

/** Рендерит речеподобный буфер. Возвращает {buffer, duration}. */
export function renderVoice(ctx, text, speakerId, opts = {}) {
  const sp = { ...(SPEAKERS[speakerId] || SPEAKERS.unknown), ...(opts.voice || {}) };
  const sr = ctx.sampleRate;
  const syl = syllabify(text);
  const sylDur = 0.13 / sp.rate;
  let total = 0.15;
  for (const s of syl) total += s.pause ? s.pause : sylDur + s.cons * 0.035 / sp.rate;
  total += 0.2;
  const n = Math.floor(total * sr);
  const out = new Float32Array(n);
  const f1 = new Biquad('bp', 500, 6, sr), f2 = new Biquad('bp', 1500, 8, sr), f3 = new Biquad('bp', 2500, 9, sr);
  const hiss = new Biquad('hp', 3500, 0.7, sr);
  const question = /\?\s*$/.test(text);
  let t = 0.1;
  let ph = 0;
  let cur = [500, 1500, 2500];
  let idx = 0;
  const count = syl.filter((s) => !s.pause).length || 1;
  for (const s of syl) {
    if (s.pause) {
      t += s.pause;
      continue;
    }
    const cdur = (s.cons * 0.035) / sp.rate;
    // согласные — шумовые всплески
    const c0 = Math.floor(t * sr), c1 = Math.floor((t + cdur) * sr);
    for (let i = c0; i < c1 && i < n; i++) out[i] += hiss.p(white()) * 0.22 * Math.sin((Math.PI * (i - c0)) / Math.max(1, c1 - c0));
    t += cdur;
    const target = FORMANTS[s.v] || FORMANTS[V_KEYS[idx % V_KEYS.length]];
    const v0 = Math.floor(t * sr), v1 = Math.floor((t + sylDur) * sr);
    const prog = idx / count;
    // интонация: понижение к концу фразы, подъём для вопроса, случайные акценты
    let f0 = sp.f0 * (1.08 - prog * 0.22) * (1 + (Math.random() - 0.5) * 0.12);
    if (question && prog > 0.75) f0 *= 1 + (prog - 0.75) * 1.4;
    for (let i = v0; i < v1 && i < n; i++) {
      const lt = (i - v0) / (v1 - v0);
      const k = Math.min(1, lt * 4);
      const fa = cur[0] + (target[0] * sp.fScale - cur[0]) * k;
      const fb = cur[1] + (target[1] * sp.fScale - cur[1]) * k;
      const fc = cur[2] + (target[2] * sp.fScale - cur[2]) * k;
      if ((i & 31) === 0) {
        f1.set('bp', fa, 7);
        f2.set('bp', fb, 9);
        f3.set('bp', fc, 10);
      }
      let pitch = f0 * (1 + Math.sin(i / sr * 30) * 0.01);
      if (sp.glitch) pitch *= 1 + Math.sin(i / sr * 7) * 0.15 + (Math.random() < 0.0005 ? 0.5 : 0);
      ph += pitch / sr;
      const glottal = ph % 1 < 0.4 ? Math.sin(((ph % 1) / 0.4) * Math.PI) : 0;
      const src = glottal + white() * sp.breath;
      const amp = Math.sin(Math.PI * lt) ** 0.6;
      out[i] += (f1.p(src) * 1.0 + f2.p(src) * 0.6 + f3.p(src) * 0.25) * amp;
    }
    cur = [target[0] * sp.fScale, target[1] * sp.fScale, target[2] * sp.fScale];
    t += sylDur;
    idx++;
  }
  // нормализация
  let m = 0;
  for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(out[i]));
  if (m > 0) for (let i = 0; i < n; i++) out[i] *= 0.8 / m;
  // «Эхо»: заикания и повторы фрагментов
  if (sp.glitch) {
    const g = Math.floor(sr * 0.08);
    for (let k = 0; k < 4; k++) {
      const at = Math.floor(Math.random() * Math.max(1, n - g * 3));
      for (let i = 0; i < g; i++) out[at + g + i] = out[at + i] * 0.9;
    }
  }
  const b = ctx.createBuffer(1, n, sr);
  b.copyToChannel(out, 0);
  return { buffer: b, duration: total };
}

// ---------- Web Speech API ----------
let voicesCache = [];
function loadVoices() {
  try {
    voicesCache = window.speechSynthesis ? speechSynthesis.getVoices() : [];
  } catch {
    voicesCache = [];
  }
}
if (typeof window !== 'undefined' && window.speechSynthesis) {
  loadVoices();
  speechSynthesis.onvoiceschanged = loadVoices;
}

export function ttsAvailable() {
  if (!voicesCache.length) loadVoices();
  return voicesCache.some((v) => v.lang && v.lang.toLowerCase().startsWith('ru'));
}

function pickVoice(gender) {
  const ru = voicesCache.filter((v) => v.lang && v.lang.toLowerCase().startsWith('ru'));
  if (!ru.length) return null;
  const male = /pavel|dmitri|male|мужск|yuri|maxim/i;
  const female = /irina|svetlana|milena|female|женск|ekaterina|google/i;
  const m = ru.filter((v) => male.test(v.name));
  const f = ru.filter((v) => female.test(v.name) && !male.test(v.name));
  if (gender === 'male' && m.length) return m[0];
  if (gender === 'female' && f.length) return f[0];
  return ru[0];
}

/** Произнести текст. Возвращает Promise, который завершается по окончании речи. */
export function speakTTS(text, speakerId, volume = 1) {
  return new Promise((resolve) => {
    if (!window.speechSynthesis) return resolve(false);
    const sp = SPEAKERS[speakerId] || SPEAKERS.unknown;
    const u = new SpeechSynthesisUtterance(text.replace(/[«»*]/g, ''));
    const v = pickVoice(sp.tts);
    if (!v) return resolve(false);
    u.voice = v;
    u.lang = v.lang;
    u.pitch = sp.ttsPitch;
    u.rate = sp.ttsRate;
    u.volume = Math.max(0, Math.min(1, volume));
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      resolve(ok);
    };
    u.onend = () => finish(true);
    u.onerror = () => finish(false);
    // страховка от «зависшего» синтеза
    setTimeout(() => finish(true), 3000 + text.length * 120);
    speechSynthesis.speak(u);
  });
}
export function stopTTS() {
  try {
    window.speechSynthesis?.cancel();
  } catch {
    /* нет синтеза */
  }
}
export function pauseTTS(p) {
  try {
    if (!window.speechSynthesis) return;
    p ? speechSynthesis.pause() : speechSynthesis.resume();
  } catch {
    /* нет синтеза */
  }
}
