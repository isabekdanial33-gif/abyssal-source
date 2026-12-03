// Страница для прослушивания всей озвучки: LISTEN_VOICES.html в корне проекта.
import fs from 'fs';
const m = JSON.parse(fs.readFileSync('public/audio/vo/manifest.json', 'utf8'));
const csv = fs.readFileSync('VOICE_SCRIPT.csv', 'utf8').split('\n').slice(1).map((l) => l.trim().slice(1, -1).split('";"'));
const byId = new Map(csv.map((r) => [r[0], r]));
const byText = new Map(csv.map((r) => [r[4], r]));
let h = `<!doctype html><meta charset="utf-8"><title>ABYSSAL — озвучка</title>
<style>body{background:#0b0f0f;color:#ddd;font-family:"Segoe UI",Arial;max-width:1150px;margin:30px auto;padding:0 16px}
tr:nth-child(odd){background:#121a19}td{padding:6px 10px;vertical-align:middle}b{color:#9fd3c7}small{color:#888}</style>
<h1>ABYSSAL — вся озвучка (${m.lines.length})</h1><table>`;
for (const l of m.lines) {
  const r = (l.id ? byId.get(l.id) : byText.get(l.text)) || ['', l.id || '', '', '', l.text];
  h += `<tr><td><b>${r[1]}</b><br><small>${r[3] || ''}</small></td><td>${r[4]}</td><td><audio controls preload="none" src="public/audio/vo/${l.file}"></audio></td></tr>`;
}
fs.writeFileSync('LISTEN_VOICES.html', h + '</table>');
console.log('ok', m.lines.length);
