// Проверка голосов: генерирует пробу в WAV и оценивает основной тон (Гц).
// Мужской голос ~85–160 Гц, женский ~165–280 Гц.
import fs from 'fs';
const KEY = process.env.FISH_API_KEY;
const ids = process.argv.slice(2);
const text = '[worried] Алексей? Если ты меня слышишь, не включай основное освещение. Пожалуйста.';

function f0(buf) {
  // WAV 16-bit PCM: ищем блок data
  let off = 12, rate = 44100, ch = 1, data = null;
  while (off < buf.length - 8) {
    const id = buf.toString('ascii', off, off + 4), size = buf.readUInt32LE(off + 4);
    if (id === 'fmt ') { ch = buf.readUInt16LE(off + 10); rate = buf.readUInt32LE(off + 12); }
    if (id === 'data') { data = buf.subarray(off + 8, off + 8 + size); break; }
    off += 8 + size;
  }
  if (!data) return null;
  const n = Math.floor(data.length / 2 / ch);
  const s = new Float32Array(n);
  for (let i = 0; i < n; i++) s[i] = data.readInt16LE(i * 2 * ch) / 32768;
  const win = Math.floor(rate * 0.04), hop = Math.floor(rate * 0.02), pitches = [];
  for (let st = 0; st + win < n; st += hop) {
    let e = 0;
    for (let i = 0; i < win; i++) e += s[st + i] ** 2;
    if (e / win < 0.002) continue;
    let best = 0, bestLag = 0;
    for (let lag = Math.floor(rate / 400); lag < Math.floor(rate / 70); lag++) {
      let c = 0;
      for (let i = 0; i < win - lag; i++) c += s[st + i] * s[st + i + lag];
      if (c > best) { best = c; bestLag = lag; }
    }
    if (bestLag && best / e > 0.5) pitches.push(rate / bestLag);
  }
  pitches.sort((a, b) => a - b);
  return pitches.length ? Math.round(pitches[Math.floor(pitches.length / 2)]) : null;
}

for (const id of ids) {
  const r = await fetch('https://api.fish.audio/v1/tts', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json', model: 's2.1-pro-free' },
    body: JSON.stringify({ text, reference_id: id, format: 'wav' })
  });
  if (!r.ok) { console.log(id, 'ошибка', r.status); continue; }
  const b = Buffer.from(await r.arrayBuffer());
  fs.mkdirSync('tools/.voicetest', { recursive: true });
  fs.writeFileSync(`tools/.voicetest/${id}.wav`, b);
  const p = f0(b);
  console.log(id, 'основной тон ≈', p, 'Гц', p ? (p > 165 ? 'ЖЕНСКИЙ' : 'МУЖСКОЙ') : '?');
}
