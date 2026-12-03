// Проверка мира: разбор всех карт, связи зон, связность проходимых ячеек.
import { ZONES } from '../src/world/zones/index.js';
import { parseGrid, DIRS } from '../src/world/gridParse.js';

let bad = 0;
const grids = {};
for (const [id, def] of Object.entries(ZONES)) {
  const t = Date.now();
  const g = parseGrid(def);
  grids[id] = g;
  const walk = g.cells.filter((c) => c.walk).length;
  // связность (BFS по проходимым и дверям)
  const start = g.cells.find((c) => c.walk);
  const seen = new Set([start.c + ',' + start.r]);
  const q = [start];
  while (q.length) {
    const c = q.pop();
    for (const d of Object.values(DIRS)) {
      const n = g.at(c.c + d.dc, c.r + d.dr);
      if (!n || !(n.walk) || seen.has(n.c + ',' + n.r)) continue;
      seen.add(n.c + ',' + n.r);
      q.push(n);
    }
  }
  const unreachable = g.cells.filter((c) => c.walk && !seen.has(c.c + ',' + c.r));
  console.log(`${id}: ${g.cols}x${g.rows}, проходимых ${walk}, недостижимых ${unreachable.length}, ${Date.now() - t} мс`);
  if (unreachable.length) console.log('   ', unreachable.slice(0, 8).map((c) => `${c.c},${c.r}(${c.kind})`).join(' '));
  for (const l of def.links || []) {
    const a = g.at(...l.cell);
    if (!a || !a.walk) { console.log('  ! связь из непроходимой ячейки', l); bad++; }
    if (!ZONES[l.to]) { console.log('  ! нет зоны', l.to); bad++; continue; }
    const b = parseGrid(ZONES[l.to]).at(...l.toCell);
    if (!b || !b.walk) { console.log('  ! связь в непроходимую ячейку', l); bad++; }
  }
}
console.log(bad ? `ОШИБОК: ${bad}` : 'Мир в порядке');
process.exit(bad ? 1 : 0);
