// Показать сгенерированную карту крыла: node tools/show-wing.mjs B2 C2
import { ZONES } from '../src/world/zones/index.js';
for (const id of process.argv.slice(2)) {
  console.log('== ' + id + ' комнаты: ' + ZONES[id]._rooms.map((r) => r.type).join(','));
  console.log(ZONES[id].map.join('\n'));
}
