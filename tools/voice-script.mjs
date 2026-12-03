// Генерация сценария озвучки: все реплики с ID для public/audio/vo/manifest.json
import { SCENES, MIMIC_LINES, SPEAKERS_UI, CHANNEL_UI } from '../src/data/dialogue.js';
import { RECORDINGS } from '../src/data/documents.js';
import { VERIFY_MESSAGES } from '../src/data/story.js';
import fs from 'fs';
import { TONES, MIMIC_TONE, VERIFY_TONE, PA_TONE } from './voice-tones.mjs';
const tone = (scene, i, who) => { const t = TONES[scene] || {}; return t['#' + i] || t[who] || ''; };

const rows = [];
const name = (s) => (SPEAKERS_UI[s] || { name: s }).name + (s.startsWith('echo') ? ' (голос существа — искажённый)' : '');
for (const [id, steps] of Object.entries(SCENES)) steps.forEach((st, i) => { if (st.t) rows.push({ id: `${id}#${i}`, who: st.s, ch: st.ch, t: st.t, tone: tone(id, i, st.s) }); if (st.choice) st.choice.forEach((c) => rows.push({ id: '(выбор игрока, не озвучивается)', who: 'alexei', ch: 'choice', t: c.t })); });
for (const [id, r] of Object.entries(RECORDINGS)) r.lines.forEach((st, i) => st.t && rows.push({ id: `${id}#${i}`, who: st.s, ch: 'rec', t: st.t, tone: tone(id, i, st.s) }));
MIMIC_LINES.forEach((m) => rows.push({ id: 'text', who: m.s, ch: 'echo', t: m.t, tone: MIMIC_TONE }));
VERIFY_MESSAGES.forEach((m) => rows.push({ id: 'text', who: m.real ? 'elena' : 'echo', ch: 'radio', t: m.text.replace(/\[[^\]]*\]/g, '…'), tone: VERIFY_TONE[m.real] }));
for (const t of ['Внимание. Внимание. Всем... всем...', 'Ужин в девятнадцать ноль-ноль. Явка обязательна.', 'Не включайте основное освещение.']) rows.push({ id: 'text', who: 'pa', ch: 'echo', t, tone: PA_TONE });
const voiced = rows.filter((r) => r.ch !== 'choice');
const chan = { radio: 'по рации (будет обработано помехами)', intercom: 'по интеркому', rec: 'запись на диктофон', whisper: 'шёпотом', echo: 'искажённо, из темноты', direct: 'обычно', pa: 'громкоговоритель' };
let md = '# ABYSSAL — сценарий озвучки\n\nФормат файла: WAV или OGG, 48 кГц, моно, без музыки и эффектов (помехи рации игра добавит сама).\nИмя файла = ID реплики, например `c1_wake#2.ogg`. Для строк с ID `text` — назовите файл любым именем и укажите в манифесте поле "text" с точной фразой.\n\n';
const by = {};
for (const r of voiced) (by[r.who] = by[r.who] || []).push(r);
for (const [who, list] of Object.entries(by)) {
  md += `## ${name(who)} — ${list.length} реплик\n\n| ID | Канал | Тон / как произносить | Текст |\n|---|---|---|---|\n`;
  for (const r of list) md += `| ${r.id} | ${chan[r.ch] || r.ch} | ${(r.tone || '').replace(/\|/g, '/')} | ${r.t.replace(/\|/g, '/')} |\n`;
  md += '\n';
}
fs.writeFileSync('VOICE_SCRIPT.md', md);
fs.writeFileSync('VOICE_SCRIPT.csv', '﻿ID;Персонаж;Канал;Тон;Текст\n' + voiced.map((r) => [r.id, name(r.who), chan[r.ch] || r.ch, r.tone || '', r.t].map((x) => '"' + String(x).replace(/"/g, '""') + '"').join(';')).join('\n'));
console.log('всего реплик:', voiced.length, Object.entries(by).map(([k, v]) => k + '=' + v.length).join(' '));
