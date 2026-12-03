// Навигация по сетке зоны: A* (8 направлений без срезания углов), сглаживание пути,
// учёт дверей (обычные закрытые — проходимы с «ценой» открытия, запертые/гермо — нет).
import * as THREE from 'three';
import { CELL } from '../world/ZoneBuilder.js';

export class NavigationSystem {
  constructor(game) {
    this.game = game;
  }

  /** Ячейка зоны по мировой точке. */
  cellOf(zone, pos) {
    const c = Math.floor((pos.x - zone.origin.x) / CELL);
    const r = Math.floor((pos.z - zone.origin.z) / CELL);
    return { c, r };
  }
  center(zone, c, r) {
    const cell = zone.grid.at(c, r);
    const y = cell ? (cell.kind === 'stairs' ? (cell.h0 + cell.h1) / 2 : cell.kind === 'water' ? cell.h - cell.depth : cell.h) : 0;
    return new THREE.Vector3(zone.origin.x + (c + 0.5) * CELL, zone.origin.y + y, zone.origin.z + (r + 0.5) * CELL);
  }

  /** Проходимость ячейки для существа. */
  walkable(zone, c, r, opts = {}) {
    const cell = zone.grid.at(c, r);
    if (!cell || !cell.walk) return false;
    if (cell.kind === 'water' && cell.deep) return false;
    if (cell.kind === 'grate' && opts.noGrate) return false;
    if (cell.navBlock) return false;
    if (this.propBlocked(zone, c, r)) return false;
    if (zone._tmpBlock?.size) {
      const t = zone._tmpBlock.get(c + ',' + r);
      if (t && t > this.game.time) return false;
    }
    if (cell.kind === 'door') {
      const d = zone.doorAt.get(c + ',' + r);
      if (d && d.progress < 0.6) {
        if (d.type === 'hermetic' || !d.unlocked || d.noEcho) return false;
      }
    }
    return true;
  }

  /**
   * Ячейки, занятые ящиками, столами, шкафами и прочими коллайдерами, которых нет в ASCII-сетке.
   * Для каждой ячейки ищется свободная точка (ближайшая к центру), через которую можно пройти.
   */
  cellInfo(zone, c, r) {
    if (!zone._navInfo) zone._navInfo = new Map();
    const k = c + ',' + r;
    let info = zone._navInfo.get(k);
    if (info) return info;
    info = { blocked: false, pt: null };
    zone._navInfo.set(k, info);
    const cell = zone.grid.at(c, r);
    if (!cell || !cell.walk || cell.kind === 'door' || cell.kind === 'stairs') return info;
    const ph = this.game.physics;
    const x0 = zone.origin.x + c * CELL, z0 = zone.origin.z + r * CELL;
    const y = zone.origin.y + topAt(cell);
    const R = 0.3;
    const cols = ph.query(x0 - R, y + 0.45, z0 - R, x0 + CELL + R, y + 1.7, z0 + CELL + R).filter((q) => q.static && q.kind !== 'floor' && q.kind !== 'ceil' && q.kind !== 'stairs' && q.max[1] > y + 0.45 && q.min[1] < y + 1.7);
    if (!cols.length) return info;
    const free = (x, z) => !cols.some((q) => x > q.min[0] - R && x < q.max[0] + R && z > q.min[2] - R && z < q.max[2] + R);
    let best = null, bd = Infinity, n = 0;
    for (let i = 0; i < 7; i++)
      for (let j = 0; j < 7; j++) {
        const x = x0 + 0.25 + (i / 6) * (CELL - 0.5), z = z0 + 0.25 + (j / 6) * (CELL - 0.5);
        if (!free(x, z)) continue;
        n++;
        const d = Math.hypot(x - x0 - CELL / 2, z - z0 - CELL / 2);
        if (d < bd) {
          bd = d;
          best = [x, z];
        }
      }
    if (!best || n < 6) info.blocked = true;
    else if (bd > 0.05) info.pt = new THREE.Vector3(best[0], y, best[1]);
    return info;
  }
  propBlocked(zone, c, r) {
    return this.cellInfo(zone, c, r).blocked;
  }
  /** Временный запрет ячейки (существо в неё упёрлось). */
  blockTemp(zone, c, r, sec = 20) {
    if (!zone._tmpBlock) zone._tmpBlock = new Map();
    zone._tmpBlock.set(c + ',' + r, this.game.time + sec);
  }
  /** Точка, через которую реально проходит путь по ячейке (с учётом мебели). */
  navPoint(zone, c, r) {
    const info = zone._navInfo?.get(c + ',' + r);
    return info?.pt ? info.pt.clone() : this.center(zone, c, r);
  }
  /** Свободен ли коридор шириной 2r между точками на одной высоте (с учётом мебели). */
  clearLine(a, b, r = 0.32, y0 = null) {
    const ph = this.game.physics;
    const dx = b.x - a.x, dz = b.z - a.z;
    const d = Math.hypot(dx, dz);
    const n = Math.max(1, Math.ceil(d / 0.3));
    const y = y0 ?? Math.max(a.y, b.y);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      if (ph.headBlocked(a.x + dx * t, a.z + dz * t, r, y + 0.45, y + 1.6, 'echo')) return false;
    }
    return true;
  }

  stepCost(zone, c, r) {
    const cell = zone.grid.at(c, r);
    let k = 1;
    if (cell.kind === 'door') {
      const d = zone.doorAt.get(c + ',' + r);
      if (d && d.progress < 0.6) k += 4;
    }
    if (cell.kind === 'water') k += 1.5;
    if (cell.kind === 'stairs') k += 0.3;
    return k;
  }

  /** Перепад высот между соседями не должен быть «стеной». */
  connected(zone, a, b) {
    const ca = zone.grid.at(a.c, a.r), cb = zone.grid.at(b.c, b.r);
    const ha = topAt(ca), hb = topAt(cb);
    return Math.abs(ha - hb) < 0.8 || ca.kind === 'stairs' || cb.kind === 'stairs';
  }

  findPath(zone, from, to, opts = {}) {
    const g = zone.grid;
    const s = this.cellOf(zone, from), t = this.cellOf(zone, to);
    if (!this.walkable(zone, s.c, s.r, opts)) {
      const n = this.nearestWalkable(zone, s.c, s.r, opts);
      if (!n) return null;
      s.c = n.c; s.r = n.r;
    }
    if (!this.walkable(zone, t.c, t.r, opts)) {
      const n = this.nearestWalkable(zone, t.c, t.r, opts);
      if (!n) return null;
      t.c = n.c; t.r = n.r;
    }
    const W = g.cols;
    const key = (c, r) => r * W + c;
    const open = new MinHeap();
    const gScore = new Map();
    const came = new Map();
    const sk = key(s.c, s.r), tk = key(t.c, t.r);
    gScore.set(sk, 0);
    open.push(sk, 0);
    const h = (c, r) => Math.hypot(c - t.c, r - t.r);
    let iter = 0;
    const max = opts.maxIter || 6000;
    while (open.size && iter++ < max) {
      const cur = open.pop();
      if (cur === tk) break;
      const cc = cur % W, cr = (cur / W) | 0;
      for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++) {
          if (!dc && !dr) continue;
          const nc = cc + dc, nr = cr + dr;
          if (!this.walkable(zone, nc, nr, opts)) continue;
          if (dc && dr && (!this.walkable(zone, cc + dc, cr, opts) || !this.walkable(zone, cc, cr + dr, opts))) continue;
          // по диагонали через дверь нельзя
          if (dc && dr && (g.at(nc, nr).kind === 'door' || g.at(cc, cr).kind === 'door')) continue;
          if (!this.connected(zone, { c: cc, r: cr }, { c: nc, r: nr })) continue;
          const nk = key(nc, nr);
          const cost = gScore.get(cur) + (dc && dr ? 1.414 : 1) * this.stepCost(zone, nc, nr);
          if (cost < (gScore.get(nk) ?? Infinity)) {
            gScore.set(nk, cost);
            came.set(nk, cur);
            open.push(nk, cost + h(nc, nr));
          }
        }
    }
    if (!came.has(tk) && sk !== tk) return null;
    const cells = [];
    let k = tk;
    while (k !== undefined) {
      cells.push({ c: k % W, r: (k / W) | 0 });
      if (k === sk) break;
      k = came.get(k);
    }
    cells.reverse();
    return this.smooth(zone, cells, opts);
  }

  /** Сглаживание: убираем промежуточные точки при прямой видимости по сетке. */
  smooth(zone, cells, opts) {
    if (cells.length <= 2) return cells.map((c) => ({ ...c, pos: this.navPoint(zone, c.c, c.r) }));
    const out = [cells[0]];
    let anchor = 0;
    for (let i = 2; i < cells.length; i++) {
      const crossesDoor = zone.grid.at(cells[i - 1].c, cells[i - 1].r).kind === 'door';
      if (crossesDoor || !this.gridLine(zone, cells[anchor], cells[i], opts)) {
        out.push(cells[i - 1]);
        anchor = i - 1;
      }
    }
    out.push(cells[cells.length - 1]);
    return out.map((c) => ({ ...c, pos: this.navPoint(zone, c.c, c.r) }));
  }

  /** Проходимость прямой между ячейками (с запасом по ширине). */
  gridLine(zone, a, b, opts) {
    const dx = b.c - a.c, dr = b.r - a.r;
    const n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dr)) * 3);
    const ha = topAt(zone.grid.at(a.c, a.r));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = a.c + 0.5 + dx * t, z = a.r + 0.5 + dr * t;
      for (const [ox, oz] of [[0, 0], [0.3, 0.3], [-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3]]) {
        const c = Math.floor(x + ox), r = Math.floor(z + oz);
        if (!this.walkable(zone, c, r, opts)) return false;
        const cell = zone.grid.at(c, r);
        if (cell.kind === 'door' || cell.kind === 'stairs') return false;
        if (Math.abs(topAt(cell) - ha) > 0.5) return false;
      }
    }
    // мебель на прямой: проверка реальных коллайдеров
    return this.clearLine(this.navPoint(zone, a.c, a.r), this.navPoint(zone, b.c, b.r));
  }

  nearestWalkable(zone, c, r, opts) {
    for (let rad = 1; rad < 6; rad++)
      for (let dr = -rad; dr <= rad; dr++)
        for (let dc = -rad; dc <= rad; dc++) if (this.walkable(zone, c + dc, r + dr, opts)) return { c: c + dc, r: r + dr };
    return null;
  }

  /** Случайная достижимая ячейка в радиусе (в клетках) вокруг точки. */
  randomNear(zone, pos, radius = 4, opts) {
    const base = this.cellOf(zone, pos);
    for (let k = 0; k < 30; k++) {
      const c = base.c + Math.round((Math.random() * 2 - 1) * radius);
      const r = base.r + Math.round((Math.random() * 2 - 1) * radius);
      if (this.walkable(zone, c, r, opts)) return this.navPoint(zone, c, r);
    }
    return null;
  }

  /** Число непрозрачных ячеек на линии (для слуха через стены). */
  wallsBetween(zone, a, b) {
    const A = this.cellOf(zone, a), B = this.cellOf(zone, b);
    const n = Math.max(Math.abs(B.c - A.c), Math.abs(B.r - A.r)) * 2 + 1;
    let walls = 0, prevSolid = false;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const c = Math.floor(A.c + 0.5 + (B.c - A.c) * t), r = Math.floor(A.r + 0.5 + (B.r - A.r) * t);
      const cell = zone.grid.at(c, r);
      let solid = !cell || (!cell.walk && cell.kind !== 'void' && cell.kind !== 'glass');
      if (cell && cell.kind === 'door') {
        const d = zone.doorAt.get(c + ',' + r);
        if (d && d.progress < 0.6) solid = true;
      }
      if (solid && !prevSolid) walls++;
      prevSolid = solid;
    }
    return walls;
  }
}

function topAt(cell) {
  if (!cell) return 0;
  if (cell.kind === 'stairs') return (cell.h0 + cell.h1) / 2;
  if (cell.kind === 'water') return cell.h - Math.min(cell.depth, 0.5);
  return cell.h;
}

class MinHeap {
  constructor() {
    this.k = [];
    this.p = [];
  }
  get size() {
    return this.k.length;
  }
  push(key, pri) {
    const k = this.k, p = this.p;
    k.push(key);
    p.push(pri);
    let i = k.length - 1;
    while (i > 0) {
      const pa = (i - 1) >> 1;
      if (p[pa] <= p[i]) break;
      [k[pa], k[i]] = [k[i], k[pa]];
      [p[pa], p[i]] = [p[i], p[pa]];
      i = pa;
    }
  }
  pop() {
    const k = this.k, p = this.p;
    const top = k[0];
    const lk = k.pop(), lp = p.pop();
    if (k.length) {
      k[0] = lk;
      p[0] = lp;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < k.length && p[l] < p[m]) m = l;
        if (r < k.length && p[r] < p[m]) m = r;
        if (m === i) break;
        [k[m], k[i]] = [k[i], k[m]];
        [p[m], p[i]] = [p[i], p[m]];
        i = m;
      }
    }
    return top;
  }
}
