// Пробы голосов: каждый кандидат читает эмоциональную реплику своего персонажа.
// Результат: VOICE_AUDITION.html — прослушать и выбрать.
import fs from 'fs';
const KEY = process.env.FISH_API_KEY;
const MODEL = process.env.FISH_MODEL || 's2.1-pro-free';
const C = {
  elena: {
    text: '[scared][whispering] Алексей? Если ты меня слышишь... [break] не включай основное освещение. [crying] Пожалуйста.',
    ids: { '0d5d079902344ac8ad425ae93e2feb65': 'Спокойный Русский Голос', 'd9a4a8e2dc474931a84b86c5ee22e9cd': 'Женский Голос (глубокий, тёмный)', 'c7573e5686c74cdba152203d35d7f689': 'Молодой Разговорный Женский', '7eb04eafe19e46b2a58da1cdebe207a5': 'Kefas', 'd06e9ab83735432aa9ce069a61f86a83': 'Глубокий Женский Рассказчик', '09f3f59b50254dc29f419fde998fd474': 'Энергичная Девушка' }
  },
  alexei: {
    text: '[shocked] «Не иди на голос»... [break] [terrified] Это мой почерк. Это... это мой почерк!',
    ids: { 'd6616461be164b99b54bf80c7583fc27': 'Молодой Мужчина (грустный, хриплый)', 'eb8f01ad512e4f1d9d3e0b524174ee8b': 'Инциденты', 'fa3e3b7d3c2a44d88d9f018bc45db1ce': 'Russian', '8336207c3431432cb60e8851e78ba437': 'Мощный русский голос', '06cc6d2827db46658833a53cd24080ba': 'Лиам' }
  },
  sokolov: {
    text: '[tired][sarcastic] Запись девятнадцать. Миронова опять просит ночную смену. [sighing] Ужин остывает.',
    ids: { 'af5a794626ce47988446235baed3b0af': 'russ (пожилой, глубокий)', '163673a611b4479eb22c9bc0f58c6cca': 'стиивен (пожилой, хриплый)', '4d72cce58e0b479e8aa135d8c1829edd': 'Патрик', '7c065257118f4ec9b91306b9d7c57253': 'Доллар' }
  },
  mironova: {
    text: '[serious][in a hurry tone] Если кто-то это слушает — значит, изоляция не сработала. [scared] Она повторяет людей.',
    ids: { 'd06e9ab83735432aa9ce069a61f86a83': 'Глубокий Женский Рассказчик', 'd9a4a8e2dc474931a84b86c5ee22e9cd': 'Женский Голос (глубокий)', 'c2805221e4b544458014d610f82b5aa5': 'новости (текущий)' }
  }
};
const NAMES = { elena: 'Елена', alexei: 'Алексей', sokolov: 'Соколов', mironova: 'Миронова' };
fs.mkdirSync('tools/.audition', { recursive: true });
let h = `<!doctype html><meta charset="utf-8"><title>Пробы голосов</title><style>body{background:#0b0f0f;color:#ddd;font-family:"Segoe UI",Arial;max-width:980px;margin:30px auto;padding:0 16px}h2{color:#9fd3c7}td{padding:6px 10px}tr:nth-child(odd){background:#121a19}code{color:#d8a51e}</style><h1>Пробы голосов (модель ${MODEL})</h1><p>Напишите в чат персонажа и номер понравившегося голоса.</p>`;
for (const [role, c] of Object.entries(C)) {
  h += `<h2>${NAMES[role]}</h2><p><i>${c.text}</i></p><table>`;
  let n = 0;
  for (const [id, title] of Object.entries(c.ids)) {
    n++;
    const f = `tools/.audition/${role}_${n}.mp3`;
    const r = await fetch('https://api.fish.audio/v1/tts', { method: 'POST', headers: { Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json', model: MODEL }, body: JSON.stringify({ text: c.text, reference_id: id, format: 'mp3', temperature: 0.9, top_p: 0.85 }) });
    if (!r.ok) { console.log(role, n, 'ошибка', r.status); continue; }
    fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
    console.log(role, n, title);
    h += `<tr><td><code>${NAMES[role]} ${n}</code></td><td>${title}</td><td><audio controls preload="none" src="${f}"></audio></td></tr>`;
  }
  h += '</table>';
}
fs.writeFileSync('VOICE_AUDITION.html', h);
