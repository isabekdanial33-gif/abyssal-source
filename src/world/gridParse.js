// Разбор ASCII-карты зоны в сетку ячеек. Без зависимостей от three/DOM —
// используется и игрой, и скриптом проверки мира (tools/check-world.mjs).

export const DIRS = {
  n: { dc: 0, dr: -1, opp: 's' },
  s: { dc: 0, dr: 1, opp: 'n' },
  w: { dc: -1, dr: 0, opp: 'e' },
  e: { dc: 1, dr: 0, opp: 'w' }
};
export const DIR_KEYS = ['n', 's', 'w', 'e'];

export const DEFAULT_LEGEND = {
  '#': { kind: 'solid' },
  ' ': { kind: 'solid' },
  '.': { kind: 'floor' },
  ',': { kind: 'floor', floor: 'metalFloor', surface: 'metal' },
  ':': { kind: 'floor', floor: 'gravel', surface: 'gravel' },
  ';': { kind: 'floor', floor: 'concreteFloor', surface: 'glass', debrisGlass: true },
  'D': { kind: 'door', doorType: 'normal' },
  'H': { kind: 'door', doorType: 'hermetic' },
  'L': { kind: 'door', doorType: 'normal' },
  '/': { kind: 'stairs' },
  '~': { kind: 'water', depth: 0.4, surface: 'water' },
  'w': { kind: 'water', depth: 2.6, surface: 'water', deep: true },
  'v': { kind: 'void', depth: 30 },
  'V': { kind: 'void', depth: 30, rail: true },
  '=': { kind: 'grate', depth: 12, floor: 'grating', surface: 'metal', rail: true },
  'W': { kind: 'glass' },
  'o': { kind: 'floor', ceil: 1.25, low: true },
  'x': { kind: 'floor', hide: true }
};

const WALKABLE = new Set(['floor', 'door', 'stairs', 'water', 'grate']);
export const isWalkKind = (k) => WALKABLE.has(k);

export function levelHeight(ch, map) {
  if (map && ch in map) return map[ch];
  if (ch >= '0' && ch <= '9') return -(ch.charCodeAt(0) - 48);
  if (ch >= 'a' && ch <= 'z') return -(10 + ch.charCodeAt(0) - 97);
  if (ch >= 'A' && ch <= 'Z') return ch.charCodeAt(0) - 64; // выше нуля: A=+1 ...
  return 0;
}

/**
 * Возвращает { cols, rows, cells[], at(c,r) } — ячейки с типом и высотами.
 */
export function parseGrid(def) {
  const map = def.map;
  const rows = map.length;
  const cols = Math.max(...map.map((l) => l.length));
  const legend = { ...DEFAULT_LEGEND, ...(def.legend || {}) };
  const style = def.style || {};
  const cells = new Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ch = map[r][c] ?? ' ';
      const lg = legend[ch] || legend['#'];
      const lvlCh = def.levels ? def.levels[r]?.[c] ?? '0' : '0';
      const h = levelHeight(lvlCh, def.levelHeights);
      const cell = {
        c, r, ch,
        kind: lg.kind || 'floor',
        h,
        ceil: lg.ceil ?? style.ceil ?? 3,
        floor: lg.floor ?? style.floor ?? 'concreteFloor',
        wall: lg.wall ?? style.wall ?? 'concrete',
        ceilMat: lg.ceilMat ?? style.ceilMat ?? 'concrete',
        surface: lg.surface ?? style.surface ?? 'concrete',
        depth: lg.depth ?? 0,
        deep: !!lg.deep,
        rail: !!lg.rail,
        noCeil: lg.noCeil ?? style.noCeil ?? false,
        acoustic: lg.acoustic ?? style.acoustic ?? 'room',
        low: !!lg.low,
        doorType: lg.doorType,
        hide: !!lg.hide,
        tags: lg.tags || null,
        lg
      };
      cells[r * cols + c] = cell;
    }
  }
  const at = (c, r) => (c < 0 || r < 0 || c >= cols || r >= rows ? null : cells[r * cols + c]);
  const grid = { cols, rows, cells, at, def };
  resolveStairs(grid);
  for (const cell of cells) {
    cell.walk = isWalkKind(cell.kind);
    if (cell.kind === 'glass') cell.walk = false;
    cell.floorY = cellFloorY(cell);
  }
  return grid;
}

function cellFloorY(cell) {
  if (cell.kind === 'water') return cell.h - cell.depth;
  if (cell.kind === 'void') return cell.h - cell.depth;
  if (cell.kind === 'stairs') return Math.max(cell.h0, cell.h1);
  return cell.h;
}

/** Высоты лестниц: интерполяция по непрерывному пролёту между крайними обычными ячейками. */
function resolveStairs(grid) {
  const { cells, at } = grid;
  for (const cell of cells) {
    if (cell.kind !== 'stairs') continue;
    let best = null;
    for (const axis of ['x', 'z']) {
      const dc = axis === 'x' ? 1 : 0, dr = axis === 'z' ? 1 : 0;
      let a = 0, b = 0;
      while (at(cell.c - (a + 1) * dc, cell.r - (a + 1) * dr)?.kind === 'stairs') a++;
      while (at(cell.c + (b + 1) * dc, cell.r + (b + 1) * dr)?.kind === 'stairs') b++;
      const start = at(cell.c - (a + 1) * dc, cell.r - (a + 1) * dr);
      const end = at(cell.c + (b + 1) * dc, cell.r + (b + 1) * dr);
      if (!start || !end || !isWalkKind(start.kind) || !isWalkKind(end.kind)) continue;
      const hs = start.kind === 'water' ? start.h : start.h, he = end.h;
      if (Math.abs(hs - he) < 0.01) continue;
      const n = a + b + 1;
      const h0 = hs + ((he - hs) * a) / n;
      const h1 = hs + ((he - hs) * (a + 1)) / n;
      best = { axis, h0, h1 };
      break;
    }
    if (!best) {
      cell.kind = 'floor';
      cell.h0 = cell.h1 = cell.h;
      continue;
    }
    cell.axis = best.axis;
    cell.h0 = best.h0; // высота у края с меньшей координатой
    cell.h1 = best.h1; // у края с большей координатой
    cell.h = Math.max(best.h0, best.h1);
  }
}

/** Высота пола ячейки на её ребре в направлении dir (для лестниц важна). */
export function edgeFloor(cell, dir) {
  if (cell.kind !== 'stairs') return cell.floorY;
  if (cell.axis === 'x') {
    if (dir === 'w') return cell.h0;
    if (dir === 'e') return cell.h1;
    return Math.min(cell.h0, cell.h1);
  }
  if (dir === 'n') return cell.h0;
  if (dir === 's') return cell.h1;
  return Math.min(cell.h0, cell.h1);
}

export function cellBottom(cell) {
  if (cell.kind === 'void' || cell.kind === 'grate') return cell.h - cell.depth;
  if (cell.kind === 'water') return cell.h - cell.depth;
  if (cell.kind === 'stairs') return Math.min(cell.h0, cell.h1);
  return cell.h;
}
export function cellTop(cell) {
  return cell.h + cell.ceil;
}
