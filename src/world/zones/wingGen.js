// Генератор «крыльев» — больших дополнительных зон для каждой главы.
// Планировка: широкий коридор-хребет от входа, боковые коридоры, комнаты вдоль них, большой зал,
// низкий лаз (ползком), подтопленные участки. Обстановка — по типу комнаты и теме крыла.
// Всё детерминировано (seed), так что сохранения и подобранные предметы стабильны.
import * as THREE from 'three';
import { makeRng } from '../../core/utils.js';
import { DIRS, DIR_KEYS } from '../gridParse.js';

/** Типы комнат: что ставить у стен и в центре, свет, подпись на табличке. */
const ROOMS = {
  storage: { names: ['СКЛАД', 'КЛАДОВАЯ', 'СКЛАД ЗИП'], wall: [['shelf', 2], ['crate', 1], ['barrel', 1]], center: [['crate', 2], ['barrel', 1]], light: 'cage' },
  office: { names: ['КАБИНЕТ', 'ДИСПЕТЧЕРСКАЯ', 'КАНЦЕЛЯРИЯ'], wall: [['filingCabinet', 1.5], ['desk', 2], ['cabinet', 1]], center: [['table', 1], ['chair', 1]], light: 'panel' },
  dorm: { names: ['КАЮТА', 'ЖИЛОЙ ОТСЕК'], wall: [['bed', 3], ['cabinet', 1], ['locker', 1]], center: [['table', 1], ['chair', 1]], light: 'shade' },
  lab: { names: ['ЛАБОРАТОРИЯ', 'ИЗМЕРИТЕЛЬНАЯ', 'АППАРАТНАЯ'], wall: [['labBench', 2], ['serverRack', 1.5], ['cabinet', 1.5]], center: [['labBench', 1]], light: 'panel' },
  kitchen: { names: ['КАМБУЗ', 'СТОЛОВАЯ'], wall: [['counter', 2], ['stove', 1], ['fridge', 1], ['sink', 1]], center: [['table', 2], ['chair', 1]], light: 'tube' },
  medical: { names: ['МЕДПУНКТ', 'ИЗОЛЯТОР'], wall: [['medBed', 2], ['cabinet', 2], ['sink', 1]], center: [['medBed', 1]], light: 'panel' },
  maint: { names: ['ЩИТОВАЯ', 'НАСОСНАЯ', 'ВЕНТКАМЕРА', 'МАСТЕРСКАЯ'], wall: [['breakerPanel', 1.5], ['electricalBox', 1], ['generator', 1], ['pump', 1], ['shelf', 1]], center: [['generator', 1], ['pump', 1], ['crate', 1]], light: 'cage' },
  archive: { names: ['АРХИВ', 'ФОНОТЕКА'], wall: [['tapeShelf', 2], ['filingCabinet', 2], ['shelf', 1]], center: [['table', 1]], light: 'shade' },
  cave: { names: [], wall: [['boulder', 2], ['crystalCluster', 1]], center: [['boulder', 2], ['crystalCluster', 1]], light: 'flood' },
  flesh: { names: [], wall: [['organicRib', 2], ['vein', 2], ['boulder', 1]], center: [['organicRib', 1]], light: 'cage' }
};
/** Параметры для предметов, которым они нужны. */
const PROP_ARGS = {
  organicRib: (R) => [1.4 + R() * 0.8, 1.8 + R() * 0.8, Math.floor(R() * 99)],
  vein: (R) => [[[0, 0.05, 0], [0.25 + R() * 0.2, 0.8, 0.1], [0.05, 1.6, -0.05], [0.35, 2.5, 0]], 0.05 + R() * 0.03],
  boulder: (R) => [0.45 + R() * 0.6, Math.floor(R() * 99)],
  crystalCluster: (R) => [Math.floor(R() * 99), 0.8 + R() * 0.5],
  crate: (R) => [0.7 + R() * 0.4]
};
const WALL_ONLY = new Set(['shelf', 'desk', 'bed', 'counter', 'stove', 'fridge', 'sink', 'cabinet', 'filingCabinet', 'labBench', 'serverRack', 'tapeShelf', 'breakerPanel', 'electricalBox', 'medBed', 'locker']);

function pickW(rng, list) {
  const tot = list.reduce((a, [, w]) => a + w, 0);
  let r = rng() * tot;
  for (const [v, w] of list) if ((r -= w) <= 0) return v;
  return list[0][0];
}

/**
 * spec: { id, name, phrase, seed, W, H, entry: {side:'n'|'s'|'w'|'e', at}, rooms: [[type, weight]], style, env, legend,
 *         docs: [docId...], loot: {battery, medkit, axe, pipe}, scares: n, water, crawl, title }
 */
export function makeWing(spec) {
  const rng = makeRng(spec.seed);
  const W = spec.W, H = spec.H;
  const g = Array.from({ length: H }, () => Array(W).fill('#'));
  const set = (c, r, ch) => c > 0 && r > 0 && c < W - 1 && r < H - 1 && (g[r][c] = ch);
  const at = (c, r) => (c < 0 || r < 0 || c >= W || r >= H ? null : g[r][c]);
  // ---------- вход ----------
  const e = spec.entry;
  let ec, er; // клетка входа на границе крыла (пол)
  if (e.side === 'n') [ec, er] = [e.at, 0];
  else if (e.side === 's') [ec, er] = [e.at, H - 1];
  else if (e.side === 'w') [ec, er] = [0, e.at];
  else [ec, er] = [W - 1, e.at];
  g[er][ec] = '.';
  // ---------- хребет: широкий коридор от входа через всё крыло ----------
  const inward = { n: [0, 1], s: [0, -1], w: [1, 0], e: [-1, 0] }[e.side];
  const along = inward[0] ? 'x' : 'z';
  const spineLen = (along === 'x' ? W : H) - 3;
  const corridor = new Set();
  const carve = (c, r) => {
    if (c > 0 && r > 0 && c < W - 1 && r < H - 1) {
      g[r][c] = '.';
      corridor.add(c + ',' + r);
    }
  };
  // хребет идёт зигзагом: отрезки со смещением поперёк
  let c = ec + inward[0], r = er + inward[1];
  let lat = 0;
  for (let i = 0; i < spineLen; i++) {
    carve(c, r);
    // ширина 2 клетки
    if (along === 'x') carve(c, r + 1);
    else carve(c + 1, r);
    if (i > 3 && i % 7 === 0 && rng() < 0.7) {
      // уступ
      const d = rng() < 0.5 ? -1 : 1;
      const steps = 2 + Math.floor(rng() * 3);
      for (let k = 0; k < steps; k++) {
        if (along === 'x') r = Math.max(2, Math.min(H - 4, r + d));
        else c = Math.max(2, Math.min(W - 4, c + d));
        carve(c, r);
        if (along === 'x') carve(c, r + 1);
        else carve(c + 1, r);
      }
      lat += d;
    }
    c += inward[0];
    r += inward[1];
  }
  // поперечные коридоры (и ответвления от них)
  const spineCells = [...corridor].map((s) => s.split(',').map(Number));
  const branch = (sx, sy, axisX, len, depth) => {
    for (const dir of [1, -1]) {
      if (rng() < 0.3) continue;
      let x = sx, y = sy;
      const L = len + Math.floor(rng() * 6);
      const cells = [];
      for (let k = 0; k < L; k++) {
        if (axisX) x += dir;
        else y += dir;
        if (x < 2 || y < 2 || x > W - 3 || y > H - 3) break;
        carve(x, y);
        cells.push([x, y]);
      }
      if (depth < 1 && cells.length > 4) {
        const [bx, by] = cells[2 + Math.floor(rng() * (cells.length - 3))];
        branch(bx, by, !axisX, 4, depth + 1);
      }
    }
  };
  const branches = 5 + Math.floor(rng() * 3);
  for (let b = 0; b < branches; b++) {
    const [sc, sr] = spineCells[3 + Math.floor(rng() * (spineCells.length - 3))];
    branch(sc, sr, along !== 'x', 6, 0);
  }
  // ---------- комнаты вдоль коридоров ----------
  const rooms = [];
  const free = (x0, y0, x1, y1) => {
    for (let y = y0 - 1; y <= y1 + 1; y++) for (let x = x0 - 1; x <= x1 + 1; x++) if (at(x, y) !== '#' || x <= 0 || y <= 0 || x >= W - 1 || y >= H - 1) return false;
    return true;
  };
  const corrList = [...corridor].map((s) => s.split(',').map(Number));
  for (let tries = 0; tries < 1200 && rooms.length < (spec.maxRooms || 22); tries++) {
    const [cx, cy] = corrList[Math.floor(rng() * corrList.length)];
    const side = DIR_KEYS[Math.floor(rng() * 4)];
    const d = DIRS[side];
    const big = tries < 300 && rooms.length < 2;
    const rw = big ? 7 + Math.floor(rng() * 4) : 3 + Math.floor(rng() * 5), rh = big ? 5 + Math.floor(rng() * 3) : 3 + Math.floor(rng() * 4);
    // дверь — клетка стены рядом с коридором; комната — за ней
    const dx = cx + d.dc, dy = cy + d.dr;
    if (at(dx, dy) !== '#') continue;
    let x0, y0;
    if (side === 'n') [x0, y0] = [dx - Math.floor(rng() * rw), dy - rh];
    else if (side === 's') [x0, y0] = [dx - Math.floor(rng() * rw), dy + 1];
    else if (side === 'w') [x0, y0] = [dx - rw, dy - Math.floor(rng() * rh)];
    else [x0, y0] = [dx + 1, dy - Math.floor(rng() * rh)];
    const x1 = x0 + rw - 1, y1 = y0 + rh - 1;
    if (x0 < 1 || y0 < 1 || x1 > W - 2 || y1 > H - 2 || !free(x0, y0, x1, y1)) continue;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g[y][x] = '.';
    g[dy][dx] = 'D';
    rooms.push({ x0, y0, x1, y1, door: [dx, dy], doorSide: DIRS[side].opp, type: null, big });
  }
  // смежные комнаты-«анфилады»: дверь в общей стене
  for (let i = 0; i < rooms.length; i++)
    for (let j = i + 1; j < rooms.length; j++) {
      const A = rooms[i], B2 = rooms[j];
      if (A.x1 + 2 === B2.x0 || B2.x1 + 2 === A.x0) {
        const x = A.x1 + 2 === B2.x0 ? A.x1 + 1 : B2.x1 + 1;
        const y0 = Math.max(A.y0, B2.y0), y1 = Math.min(A.y1, B2.y1);
        if (y1 >= y0 && rng() < 0.6) g[y0 + Math.floor((y1 - y0) / 2)][x] = 'D';
      } else if (A.y1 + 2 === B2.y0 || B2.y1 + 2 === A.y0) {
        const y = A.y1 + 2 === B2.y0 ? A.y1 + 1 : B2.y1 + 1;
        const x0 = Math.max(A.x0, B2.x0), x1 = Math.min(A.x1, B2.x1);
        if (x1 >= x0 && rng() < 0.6) g[y][x0 + Math.floor((x1 - x0) / 2)] = 'D';
      }
    }
  // большой зал — самая крупная комната становится залом с колоннами
  rooms.sort((a, b) => (b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1) - (a.x1 - a.x0 + 1) * (a.y1 - a.y0 + 1));
  // низкий лаз между двумя соседними комнатами (существо пролезает, игрок — пригнувшись)
  const crawls = [];
  if (spec.crawl !== false) {
    for (let i = 0; i < rooms.length && crawls.length < 2; i++)
      for (let j = i + 1; j < rooms.length && crawls.length < 2; j++) {
        const A = rooms[i], B = rooms[j];
        // по горизонтали
        if (A.y0 <= B.y1 && B.y0 <= A.y1) {
          const y = Math.max(A.y0, B.y0);
          const [l, rr] = A.x1 < B.x0 ? [A.x1, B.x0] : B.x1 < A.x0 ? [B.x1, A.x0] : [null, null];
          if (l != null && rr - l - 1 >= 1 && rr - l - 1 <= 4) {
            let ok = true;
            for (let x = l + 1; x < rr; x++) if (g[y][x] !== '#') ok = false;
            if (ok) {
              for (let x = l + 1; x < rr; x++) g[y][x] = 'o';
              crawls.push([l + 1, y, rr - 1, y]);
            }
          }
        }
      }
  }
  // подтопление: лужи в части коридоров
  if (spec.water) for (const [x, y] of corrList) if (rng() < 0.08 && g[y][x] === '.') g[y][x] = '~';
  // ---------- типы комнат ----------
  for (const rm of rooms) rm.type = rm.big && spec.hall ? spec.hall : pickW(rng, spec.rooms);
  const map = g.map((row) => row.join(''));
  const theme = spec;

  // ====================== построение ======================
  const build = (b, game) => {
    const R = makeRng(spec.seed * 31 + 7);
    const O = b.origin;
    const S = 2;
    const wallSides = (x, y) => DIR_KEYS.filter((s) => {
      const ch = at(x + DIRS[s].dc, y + DIRS[s].dr);
      return ch === '#' || ch == null;
    });
    const used = new Set();
    // ---------- комнаты ----------
    rooms.forEach((rm, idx) => {
      const T = ROOMS[rm.type] || ROOMS.storage;
      const cells = [];
      for (let y = rm.y0; y <= rm.y1; y++) for (let x = rm.x0; x <= rm.x1; x++) cells.push([x, y]);
      // подпись над дверью
      if (T.names.length && rm.door) {
        const nm = T.names[Math.floor(R() * T.names.length)] + ' ' + (spec.prefix || '') + (idx + 1);
        const [dx, dy] = rm.door;
        const corrSide = rm.doorSide; // сторона двери, смотрящая в коридор
        const cs = DIRS[corrSide];
        const outC = dx + cs.dc, outR = dy + cs.dr;
        if (at(outC, outR) === '.') b.sign(outC, outR, DIRS[corrSide].opp, [nm], 'section', { w: 0.9, h: 0.28, y: 2.2, along: 0.75 });
      }
      // свет: часть комнат тёмные или с мигающей лампой
      const lr = R();
      const state = lr < 0.22 ? 'off' : lr < 0.45 ? 'flicker' : lr < 0.6 ? 'dying' : 'on';
      const mid = cells[Math.floor(cells.length / 2)];
      b.light({ c: mid[0], r: mid[1], type: T.light, color: spec.lightColor ?? 0xe0e6ff, intensity: 4.5, range: 8, state, group: `${spec.id}:r${idx}` });
      // мебель у стен
      const wallCells = cells.filter(([x, y]) => wallSides(x, y).length && !(Math.abs(x - rm.door[0]) + Math.abs(y - rm.door[1]) <= 1));
      const nWall = Math.min(wallCells.length, 2 + Math.floor(R() * 4));
      for (let k = 0; k < nWall; k++) {
        const [x, y] = wallCells.splice(Math.floor(R() * wallCells.length), 1)[0];
        const sides = wallSides(x, y);
        const side = sides[Math.floor(R() * sides.length)];
        const p = pickW(R, T.wall);
        used.add(x + ',' + y);
        if (p === 'locker') b.locker(x, y, { side });
        else b.prop(p, x, y, { side, off: p === 'shelf' || p === 'tapeShelf' || p === 'cabinet' || p === 'filingCabinet' ? 0.32 : 0.45, args: PROP_ARGS[p]?.(R) });
      }
      // центр
      if (cells.length >= 9 && R() < 0.8) {
        const free2 = cells.filter(([x, y]) => !used.has(x + ',' + y) && !wallSides(x, y).length);
        if (free2.length) {
          const [x, y] = free2[Math.floor(R() * free2.length)];
          used.add(x + ',' + y);
          const p = pickW(R, T.center);
          if (!WALL_ONLY.has(p)) b.prop(p, x, y, { rot: R() * 6.28, args: PROP_ARGS[p]?.(R) });
        }
      }
      // большой зал: колонны
      if (rm.big) {
        for (let y = rm.y0 + 1; y < rm.y1; y += 3)
          for (let x = rm.x0 + 1; x < rm.x1; x += 3) {
            if (R() < 0.7 && !used.has(x + ',' + y)) {
              used.add(x + ',' + y);
              b.prop('column', x, y, { fx: 1, fz: 1, args: [Math.min(6, spec.style?.ceil ?? 3), 0.6, spec.style?.wall || 'concrete'] });
            }
          }
      }
      // беспорядок
      if (R() < 0.6) b.prop('debris', cells[0][0], cells[0][1], { args: [Math.floor(R() * 99), 1.2, 6] });
      if (R() < 0.35) b.decalFloor(R() < 0.5 ? 'blood' : 'bloodDrag', Math.floor(R() * 5) + 1, O.x + (mid[0] + 0.5) * S, O.y, O.z + (mid[1] + 0.5) * S, 1.6, 1.3, R() * 6);
      if (R() < 0.3 && wallCells.length) {
        const [x, y] = wallCells[0];
        const ws = wallSides(x, y)[0];
        if (ws) b.decalWall(x, y, ws, 'handprint', Math.floor(R() * 4) + 1, 0, 0.8 + R() * 0.6, 0.45, 0.45);
      }
      rm.cells = cells;
    });
    // ---------- коридоры: свет, укрытия, надписи ----------
    let lc = 0;
    for (const [x, y] of corrList) {
      if (at(x, y) !== '.' && at(x, y) !== '~') continue;
      if (lc++ % 5 === 0) {
        const lr = R();
        b.light({ c: x, r: y, type: spec.corridorLight || 'tube', color: spec.lightColor ?? 0xd8e6ff, intensity: 3.5, range: 7, state: lr < 0.3 ? 'off' : lr < 0.5 ? 'flicker' : 'on', group: `${spec.id}:corr` });
      }
    }
    // аварийные красные лампы
    for (let k = 0; k < 4; k++) {
      const [x, y] = corrList[Math.floor(R() * corrList.length)];
      const ws = wallSides(x, y);
      if (ws.length) b.light({ c: x, r: y, side: ws[0], type: 'emergency', color: 0xff2a18, intensity: 1.4, range: 5, state: 'pulse', y: 2.4 });
    }
    // шкафчики-укрытия
    let lockers = 0;
    for (let k = 0; k < 60 && lockers < (spec.lockers ?? 4); k++) {
      const [x, y] = corrList[Math.floor(R() * corrList.length)];
      const ws = wallSides(x, y);
      if (!ws.length || used.has(x + ',' + y) || at(x, y) !== '.') continue;
      used.add(x + ',' + y);
      b.locker(x, y, { side: ws[0] });
      lockers++;
    }
    // граффити и пометки выживших
    const graff = spec.graffiti || ['НЕ ОТВЕЧАЙ ЕМУ', 'ОНО ПОМНИТ ТВОЙ ГОЛОС', 'СЧИТАЙ ВСЛУХ', 'ТРИ УДАРА — НЕ ОТКРЫВАЙ', 'МЫ НЕ ВЫШЛИ'];
    for (let k = 0; k < 3; k++) {
      const [x, y] = corrList[Math.floor(R() * corrList.length)];
      const ws = wallSides(x, y);
      if (ws.length) b.sign(x, y, ws[0], [graff[Math.floor(R() * graff.length)]], 'graffiti', { w: 1.8, h: 0.6, y: 1.4, px: 1024 });
    }
    // указатель у входа
    b.sign(ec + inward[0] * 2, er + inward[1] * 2, wallSides(ec + inward[0] * 2, er + inward[1] * 2)[0] || 'n', [spec.title || spec.name.toUpperCase()], 'section', { w: 1.4, h: 0.4, y: 2.3 });
    // ---------- существо: логова (вентиляция) и точки патруля ----------
    const deadEnds = corrList.filter(([x, y]) => DIR_KEYS.filter((s) => at(x + DIRS[s].dc, y + DIRS[s].dr) === '.').length === 1);
    const lairs = (deadEnds.length ? deadEnds : corrList).slice();
    for (let k = 0; k < 3 && lairs.length; k++) {
      const [x, y] = lairs.splice(Math.floor(R() * lairs.length), 1)[0];
      b.lair(x, y);
      const ws = wallSides(x, y);
      if (ws.length) b.prop('ventGrate', x, y, { side: ws[0], off: 0.05 });
    }
    for (let k = 0; k < 8; k++) {
      const [x, y] = corrList[Math.floor(R() * corrList.length)];
      b.patrolPoint(x, y);
    }
    for (const rm of rooms.slice(0, 4)) b.patrolPoint(Math.floor((rm.x0 + rm.x1) / 2), Math.floor((rm.y0 + rm.y1) / 2));
    // ---------- находки ----------
    const roomCells = rooms.flatMap((rm) => rm.cells.filter(([x, y]) => !used.has(x + ',' + y)));
    const place = (item, n, kind = 'pickup') => {
      for (let k = 0; k < n && roomCells.length; k++) {
        const [x, y] = roomCells.splice(Math.floor(R() * roomCells.length), 1)[0];
        used.add(x + ',' + y);
        if (kind === 'throw') b.throwable(item, x, y, { fx: 0.3 + R() * 0.4, fz: 0.3 + R() * 0.4 });
        else b.pickup(item, x, y, { fx: 0.3 + R() * 0.4, fz: 0.3 + R() * 0.4, y: 0.02, rot: R() * 6, id: `${spec.id}:${item}${k}` });
      }
    };
    const loot = spec.loot || {};
    place('battery', loot.battery ?? 2);
    place('medkit', loot.medkit ?? 1);
    if (loot.axe) place('axe', 1);
    place('pipe', loot.pipe ?? 1);
    for (const t of ['bottle', 'can', 'bottle']) place(t, 1, 'throw');
    // записки
    for (const id of spec.docs || []) {
      if (!roomCells.length) break;
      const [x, y] = roomCells.splice(Math.floor(R() * roomCells.length), 1)[0];
      b.doc(id, x, y, { fx: 0.5, fz: 0.5, y: 0.02 });
    }
    // ---------- сцены-пугалки ----------
    const scareRooms = rooms.filter((rm) => rm.cells.length >= 9).slice(0, spec.scares ?? 3);
    scareRooms.forEach((rm, i) => {
      const kind = ['lights', 'knock', 'glimpse', 'voice', 'locker'][(i + spec.seed) % 5];
      b.trigger({
        id: `${spec.id}_scare${i}`, c0: rm.x0, r0: rm.y0, c1: rm.x1, r1: rm.y1, once: true,
        onEnter: (g2) => wingScare(g2, kind, b, rm, spec)
      });
    });
    // звуки среды
    for (let k = 0; k < 3; k++) {
      const [x, y] = corrList[Math.floor(R() * corrList.length)];
      b.emitter({ pos: b.cellCenter(x, y, 2.4), sound: spec.water ? 'loop_water' : 'loop_fan', volume: 0.25, radius: 14 });
    }
    spec.extraBuild?.(b, game, { rooms, corrList, map });
  };

  return {
    id: spec.id,
    name: spec.name,
    phrase: spec.phrase,
    wing: true,
    style: spec.style,
    env: spec.env,
    legend: { o: { kind: 'floor', ceil: 1.25, low: true }, ...(spec.legend || {}) },
    map,
    doors: spec.doors || {},
    build,
    cracks: spec.cracks ?? 1.4,
    _rooms: rooms,
    _entry: [ec, er]
  };
}

/** Пугалки при первом входе в комнату крыла. */
function wingScare(g, kind, b, rm, spec) {
  const center = b.cellCenter(Math.floor((rm.x0 + rm.x1) / 2), Math.floor((rm.y0 + rm.y1) / 2), 0);
  const p = g.player;
  switch (kind) {
    case 'lights': {
      g.lighting.blackout(center, 10, 3.5);
      g.audio.playAt('electricBuzz', center.clone().setY(center.y + 2.5), { volume: 0.9 });
      g.flashlight.stutter(1.2);
      setTimeout(() => g.audio.playAt('echoClick', center.clone().setY(center.y + 1.6), { volume: 0.8 }), 1400);
      g.subtitles.caption('Лампы гаснут. В темноте что-то щёлкает.', null);
      break;
    }
    case 'knock': {
      const w = center.clone().setY(center.y + 1.5);
      let n = 0;
      const knock = () => {
        g.audio.playAt('doorBang', w, { volume: 0.9 });
        p.addTrauma(0.15);
        if (++n < 3) setTimeout(knock, 650);
      };
      knock();
      g.subtitles.caption('Три удара в стену. Изнутри.', w);
      g.ai.noise(w, 6, 'impact', 'world');
      break;
    }
    case 'glimpse': {
      // силуэт в дальнем конце комнаты — короткий, на грани видимости
      const f = new THREE.Vector3(-Math.sin(p.yaw), 0, -Math.cos(p.yaw));
      const pos = p.pos.clone().addScaledVector(f, 7.5);
      if (g.physics.lineOfSight(g.scene.camera.position, pos.clone().setY(pos.y + 1.4))) {
        g.ai.pose(pos.setY(p.pos.y), 0.6, { crouch: 0.4 });
        g.audio.playAt('echoClick', pos, { volume: 0.8 });
        g.flashlight.stutter(0.6);
      } else g.audio.playAt('wallScratch', center, { volume: 0.8 });
      break;
    }
    case 'voice': {
      const w = center.clone().setY(center.y + 1.6);
      const lines = spec.whispers || ['Алексей…', 'Помоги мне…', 'Здесь. Я здесь.'];
      g.dialogue.bark({ s: 'echo', t: lines[Math.floor(Math.random() * lines.length)], ch: 'echo' }, w);
      break;
    }
    case 'locker': {
      const w = center.clone().setY(center.y + 1);
      g.audio.playAt('lockerOpen', w, { volume: 1 });
      setTimeout(() => g.audio.playAt('echoStep', w, { volume: 0.7, rate: 1.4 }), 500);
      setTimeout(() => g.audio.playAt('echoStep', w, { volume: 0.5, rate: 1.4 }), 800);
      g.subtitles.caption('Где-то рядом хлопает дверца шкафа.', w);
      break;
    }
  }
}
