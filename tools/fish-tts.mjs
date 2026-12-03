// Генерация озвучки через Fish Audio API.
//   Поиск голосов:   FISH_API_KEY=... node tools/fish-tts.mjs find
//   Генерация:       FISH_API_KEY=... node tools/fish-tts.mjs gen [--only elena] [--force]
// Голоса персонажей задаются в tools/fish-voices.json ({ "alexei": "<model id>", ... }).
import fs from 'fs';
import path from 'path';
import { SCENES, MIMIC_LINES } from '../src/data/dialogue.js';
import { RECORDINGS } from '../src/data/documents.js';
import { VERIFY_MESSAGES } from '../src/data/story.js';
import { TONES, MIMIC_TONE, VERIFY_TONE, PA_TONE } from './voice-tones.mjs';

// Русские режиссёрские пометки → теги эмоций Fish Audio S2 ([...] в начале фразы)
const CUES = [
  [/шёпот|шепот/i, 'whispering'], [/ужас/i, 'terrified'], [/паник/i, 'panicked'], [/испуг|страх|боится/i, 'scared'],
  [/шок|потрясён/i, 'shocked'], [/растерян|недоумен|озадачен|не понимает|непониман/i, 'confused'], [/хрипло/i, 'hoarse'],
  [/устал|сломленн/i, 'tired'], [/облегчен/i, 'relieved'], [/раздраж|ворчлив|злится/i, 'frustrated'], [/горьк|горечь/i, 'bitter'],
  [/кричит|выкрик|громко/i, 'shouting'], [/уверенн|твёрдо|жёстко/i, 'confident'], [/нежно|ласков|мягк|тепло/i, 'gentle'],
  [/холодн|без эмоций|монотон|механич|ровн/i, 'cold, monotone'], [/обречённ/i, 'hopeless'], [/умоляет/i, 'pleading'],
  [/благоговейн|восторг|восхищен/i, 'awed'], [/ирони/i, 'sarcastic'], [/встревож|тревог|насторож/i, 'worried'],
  [/торопливо|быстро/i, 'in a hurry tone'], [/серьёзно|сухо|научно|деловит|доклад/i, 'serious'], [/дрож/i, 'trembling voice'],
  [/тихо/i, 'soft tone'], [/взволнован/i, 'nervous'], [/надежд/i, 'hopeful'], [/обвиня/i, 'accusing'], [/тяжело дышит/i, 'out of breath']
];
const cueOf = (tone) => {
  const tags = [];
  for (const [re, tag] of CUES) if (re.test(tone || '') && !tags.includes(tag)) tags.push(tag);
  return tags.slice(0, 3).map((t) => `[${t}]`).join('');
};
const toneOf = (scene, i, who) => { const t = TONES[scene] || {}; return t['#' + i] || t[who] || ''; };

const KEY = process.env.FISH_API_KEY;
const MODEL = process.env.FISH_MODEL || 's2.1-pro';
const OUT = 'public/audio/vo/ru';
const VOICES_FILE = 'tools/fish-voices.json';
if (!KEY) {
  console.error('Нет FISH_API_KEY');
  process.exit(1);
}
const api = (url, opts = {}) => fetch('https://api.fish.audio' + url, { ...opts, headers: { Authorization: 'Bearer ' + KEY, ...(opts.headers || {}) } });

// Все озвучиваемые реплики (тот же порядок ID, что использует DialogueManager)
function lines() {
  const rows = [];
  for (const [id, steps] of Object.entries(SCENES)) steps.forEach((st, i) => st.t && rows.push({ id: `${id}#${i}`, who: st.s, ch: st.ch, t: st.t, tone: toneOf(id, i, st.s) }));
  for (const [id, r] of Object.entries(RECORDINGS)) r.lines.forEach((st, i) => st.t && rows.push({ id: `${id}#${i}`, who: st.s, ch: 'rec', t: st.t, tone: toneOf(id, i, st.s) }));
  MIMIC_LINES.forEach((m) => rows.push({ text: m.t, who: m.s, ch: 'echo', t: m.t, tone: MIMIC_TONE }));
  VERIFY_MESSAGES.forEach((m) => {
    const t = m.text.replace(/\[[^\]]*\]/g, '…');
    rows.push({ text: t, who: m.real ? 'elena' : 'echo', ch: 'radio', t, tone: VERIFY_TONE[m.real] });
  });
  for (const t of ['Внимание. Внимание. Всем... всем...', 'Ужин в девятнадцать ноль-ноль. Явка обязательна.', 'Не включайте основное освещение.']) rows.push({ text: t, who: 'pa', ch: 'echo', t, tone: PA_TONE });
  return rows.filter((r) => r.t.replace(/[.…\s]/g, '').length > 0);
}

// Голос персонажа: «Эхо» говорит голосами тех, кому подражает
const voiceFor = (who) => ({ echo: 'elena', echo_alexei: 'alexei', echo_sokolov: 'sokolov' }[who] || who);
const fileFor = (r) => (r.id || 'text_' + Buffer.from(r.t).toString('base64url').slice(0, 40)).replace(/[^a-z0-9_-]/gi, '_') + '.mp3';

async function find() {
  const q = async (params) => {
    const r = await api('/model?' + new URLSearchParams({ page_size: 30, language: 'ru', sort_by: 'task_count', ...params }));
    const j = await r.json();
    return (j.items || []).map((m) => `${m._id}  ${m.title}  [${(m.tags || []).join(', ')}]  uses:${m.task_count}`);
  };
  console.log('--- популярные русские голоса ---');
  (await q({})).forEach((l) => console.log(l));
}

async function gen(args) {
  const voices = JSON.parse(fs.readFileSync(VOICES_FILE, 'utf8'));
  fs.mkdirSync(OUT, { recursive: true });
  const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
  const force = args.includes('--force');
  const manifestPath = 'public/audio/vo/manifest.json';
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const have = new Map(manifest.lines.map((l) => [l.file, l]));
  const all = lines();
  let done = 0, fail = 0;
  for (const r of all) {
    const v = voiceFor(r.who);
    if (only && v !== only) continue;
    const ref = voices[v];
    if (!ref) {
      console.log('нет голоса для', v, '— пропуск');
      continue;
    }
    const file = fileFor(r);
    const full = path.join(OUT, file);
    if (fs.existsSync(full) && !force) {
      have.set('ru/' + file, { ...(r.id ? { id: r.id } : { text: r.t }), file: 'ru/' + file });
      continue;
    }
    const body = {
      text: (cueOf(r.tone + (r.ch === 'whisper' ? ' шёпот' : '')) + ' ' + r.t.replace(/[«»]/g, '').replace(/\.\.\./g, ' [break] ')).trim(),
      reference_id: ref,
      format: 'mp3',
      mp3_bitrate: 128,
      prosody: { speed: r.ch === 'whisper' ? 0.9 : r.who.startsWith('echo') ? 0.88 : 1 },
      temperature: r.who.startsWith('echo') ? 0.75 : 0.85,
      top_p: 0.8
    };
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await api('/v1/tts', { method: 'POST', headers: { 'Content-Type': 'application/json', model: MODEL }, body: JSON.stringify(body) });
      if (res.ok) {
        fs.writeFileSync(full, Buffer.from(await res.arrayBuffer()));
        have.set('ru/' + file, { ...(r.id ? { id: r.id } : { text: r.t }), file: 'ru/' + file });
        done++;
        console.log(`✓ ${done} ${v}: ${r.t.slice(0, 60)}`);
        break;
      }
      const err = await res.text();
      console.log(`✗ ${res.status} ${err.slice(0, 200)}`);
      if (res.status === 402 || res.status === 401) {
        console.log('Остановка: нет средств/доступа на аккаунте Fish Audio.');
        save();
        return;
      }
      if (attempt === 2) fail++;
      await new Promise((ok) => setTimeout(ok, 2000 * (attempt + 1)));
    }
    if (done % 10 === 0) save();
  }
  save();
  console.log(`Готово: ${done} новых, ошибок ${fail}, всего в манифесте ${have.size}`);
  function save() {
    manifest.lines = [...have.values()];
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 1));
  }
}

const cmd = process.argv[2];
if (cmd === 'find') await find();
else if (cmd === 'gen') await gen(process.argv.slice(3));
else console.log('Команды: find | gen [--only <персонаж>] [--force]');
