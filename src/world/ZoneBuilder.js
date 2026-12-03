// Строитель зоны: превращает ASCII-сетку в геометрию, коллайдеры, навигацию,
// а также предоставляет API для расстановки объектов (props, светильники, двери, предметы...).
import * as THREE from 'three';
import { GeoBatch } from './GeoBatch.js';
import { parseGrid, DIRS, DIR_KEYS, edgeFloor, cellBottom, cellTop } from './gridParse.js';
import { mat, decalMaterial, signMaterial, MAT_SCALE, registerMaterial } from './materials.js';
import { signTexture, decalTexture } from './textures.js';
import * as P from './props.js';
import { fbm3, hashStr, makeRng } from '../core/utils.js';

const S = 2; // размер ячейки в метрах
export const CELL = S;
const CHUNK = 8;

const isOpen = (cell) => cell && (cell.walk || cell.kind === 'void' || cell.kind === 'glass');

export class ZoneBuilder {
  constructor(game, def, origin) {
    this.game = game;
    this.def = def;
    this.origin = origin.clone();
    this.grid = parseGrid(def);
    this.style = def.style || {};
    this.rng = makeRng(hashStr(def.id));
    this.batches = new Map();
    this.colliders = [];
    this.fixtures = [];
    this.emitters = [];
    this.triggers = [];
    this.entities = [];
    this.meshes = [];
    this.doorSpecs = [];
    this.hideSpots = [];
    this.lairs = [];
    this.patrol = [];
    this.noises = [];
    this.linkEdges = new Set();
    for (const l of def.links || []) this.linkEdges.add(`${l.cell[0]},${l.cell[1]},${l.dir}`);
    this.group = new THREE.Group();
    this.group.name = 'zone:' + def.id;
    this.disposables = [];
    this.id = def.id;
    this.data = {};
    this.ladders = [];
    this.anchors = {};
    this.movables = [];
    this.waterBatches = {};
    this.waterMeshes = {};
  }

  // ---------- координаты ----------
  cellCenter(c, r, yOff = 0) {
    const cell = this.grid.at(c, r);
    const y = cell ? (cell.kind === 'stairs' ? (cell.h0 + cell.h1) / 2 : cell.kind === 'water' ? cell.h - cell.depth : cell.h) : 0;
    return new THREE.Vector3(this.origin.x + (c + 0.5) * S, this.origin.y + y + yOff, this.origin.z + (r + 0.5) * S);
  }
  /** Мировая точка внутри ячейки: fx,fz ∈ [0,1]. */
  at(c, r, fx = 0.5, fz = 0.5, yOff = 0) {
    const cell = this.grid.at(c, r);
    const y = cell ? cell.h : 0;
    return new THREE.Vector3(this.origin.x + (c + fx) * S, this.origin.y + y + yOff, this.origin.z + (r + fz) * S);
  }
  /** Точка на стене ячейки (side) — смещение along ∈[-1,1] вдоль стены, высота y от пола, отступ off от стены. */
  wallPoint(c, r, side, along = 0, y = 1.5, off = 0) {
    const p = this.cellCenter(c, r, y);
    const d = DIRS[side];
    p.x += d.dc * (S / 2 - off);
    p.z += d.dr * (S / 2 - off);
    if (d.dc !== 0) p.z += along * (S / 2);
    else p.x += along * (S / 2);
    return p;
  }
  /** Есть ли стена со стороны side на высоте y над полом ячейки (для настенных предметов). */
  wallAt(c, r, side, y = 1.5) {
    const d = DIRS[side];
    const here = this.grid.at(c, r);
    const n = this.grid.at(c + d.dc, r + d.dr);
    if (!n || !here || n.kind === 'solid' || n.kind === 'door' || n.kind === 'glass') return true;
    const mount = here.h + y;
    if (n.h > mount + 0.05) return true; // пол соседа выше — это стена ступени
    if (n.kind !== 'void' && !n.noCeil && n.h + n.ceil < mount - 0.05) return true; // низкий потолок соседа — стена над проёмом
    return false;
  }
  /** Сторона для настенного предмета: если с указанной стороны стены нет — ближайшая сторона, где она есть. */
  mountSide(c, r, side, y, what) {
    if (!side || this.wallAt(c, r, side, y)) return side;
    for (const s of [side === 'n' || side === 's' ? 'e' : 'n', side === 'n' || side === 's' ? 'w' : 's', { n: 's', s: 'n', e: 'w', w: 'e' }[side], side === 'n' || side === 's' ? 'n' : 'e', 'w'])
      if (s !== side && this.wallAt(c, r, s, y)) {
        if (typeof window !== 'undefined' && window.__MOUNT_LOG) window.__MOUNT_LOG.push(`${this.def.id} ${what} ${c},${r} ${side}→${s}`);
        return s;
      }
    if (typeof window !== 'undefined' && window.__MOUNT_LOG) window.__MOUNT_LOG.push(`${this.def.id} ${what} ${c},${r} ${side}→потолок`);
    return null;
  }
  /** Угол поворота, при котором +Z объекта смотрит от стены side внутрь ячейки. */
  static faceFrom(side) {
    return { n: 0, s: Math.PI, w: Math.PI / 2, e: -Math.PI / 2 }[side];
  }
  batchAt(x, z) {
    const c = Math.floor((x - this.origin.x) / S / CHUNK);
    const r = Math.floor((z - this.origin.z) / S / CHUNK);
    const key = c + ',' + r;
    if (!this.batches.has(key)) this.batches.set(key, new GeoBatch());
    return this.batches.get(key);
  }

  // ---------- построение сетки ----------
  buildGrid() {
    const g = this.grid;
    const O = this.origin;
    for (const cell of g.cells) {
      if (!isOpen(cell)) continue;
      const x0 = O.x + cell.c * S, x1 = x0 + S, z0 = O.z + cell.r * S, z1 = z0 + S;
      const B = this.batchAt(x0 + 1, z0 + 1);
      const yB = O.y + cellBottom(cell);
      const yT = O.y + cellTop(cell);
      const rock = !!this.style.rock;

      // Пол
      if (cell.kind === 'floor' || cell.kind === 'door' || cell.kind === 'glass') {
        this.floorQuad(B, cell.floor, x0, x1, z0, z1, O.y + cell.h, rock && cell.floor === 'rock');
        this.colliders.push(box(x0, O.y + cell.h - 1, z0, x1, O.y + cell.h, z1, cell.surface, 'floor'));
      } else if (cell.kind === 'water') {
        this.floorQuad(B, cell.floor, x0, x1, z0, z1, O.y + cell.h - cell.depth, false);
        const wg = cell.lg.waterGroup;
        if (wg) {
          if (!this.waterBatches[wg]) this.waterBatches[wg] = new GeoBatch();
          this.floorQuad(this.waterBatches[wg], cell.deep ? 'waterDeep' : 'water', x0, x1, z0, z1, O.y + cell.h - 0.08, false);
        } else this.floorQuad(B, cell.deep ? 'waterDeep' : 'water', x0, x1, z0, z1, O.y + cell.h - 0.08, false);
        this.colliders.push(box(x0, O.y + cell.h - cell.depth - 1, z0, x1, O.y + cell.h - cell.depth, z1, 'water', 'floor'));
      } else if (cell.kind === 'grate') {
        this.floorQuad(B, 'grating', x0, x1, z0, z1, O.y + cell.h, false);
        // нижняя сторона решётки
        B.quad('grating', [x0, O.y + cell.h - 0.02, z0], [x1, O.y + cell.h - 0.02, z0], [x1, O.y + cell.h - 0.02, z1], [x0, O.y + cell.h - 0.02, z1]);
        B.box('steel', (x0 + x1) / 2, O.y + cell.h - 0.12, z0 + 0.05, S, 0.2, 0.08);
        B.box('steel', (x0 + x1) / 2, O.y + cell.h - 0.12, z1 - 0.05, S, 0.2, 0.08);
        this.colliders.push(box(x0, O.y + cell.h - 0.15, z0, x1, O.y + cell.h, z1, 'metal', 'floor', false));
        this.floorQuad(B, this.style.voidFloor || 'black', x0, x1, z0, z1, yB, false);
        this.colliders.push(box(x0, yB - 1, z0, x1, yB, z1, 'concrete', 'floor'));
      } else if (cell.kind === 'void') {
        this.floorQuad(B, this.style.voidFloor || 'black', x0, x1, z0, z1, yB, false);
        this.colliders.push(box(x0, yB - 1, z0, x1, yB, z1, 'concrete', 'floor'));
      } else if (cell.kind === 'stairs') {
        this.buildStairs(B, cell, x0, x1, z0, z1);
      }

      // Потолок
      if (!cell.noCeil) {
        this.ceilQuad(B, cell.ceilMat, x0, x1, z0, z1, yT);
        if (cell.ceil < 2.6 || cell.kind === 'stairs') this.colliders.push(box(x0, yT, z0, x1, yT + 0.5, z1, 'concrete', 'ceil'));
      }

      // Стены и перепады
      for (const d of DIR_KEYS) {
        const dir = DIRS[d];
        const nb = g.at(cell.c + dir.dc, cell.r + dir.dr);
        const linkOpen = this.linkEdges.has(`${cell.c},${cell.r},${d}`);
        if (linkOpen) continue;
        if (!isOpen(nb)) {
          // глухая стена
          if (cell.kind === 'door' && this.doorAxisOf(cell) === (d === 'n' || d === 's' ? 'x' : 'z')) {
            // боковые стенки дверной ячейки — обычные
          }
          this.wallFace(B, cell.wall, d, x0, x1, z0, z1, yB, yT, 'in', rock);
          continue;
        }
        // Перепад пола
        const myTop = this.solidTop(cell, d);
        const nbTop = this.solidTop(nb, dir.opp);
        if (myTop > nbTop + 0.05) this.wallFace(B, cell.wall, d, x0, x1, z0, z1, O.y + nbTop, O.y + myTop, 'out', rock);
        // Перепад потолка
        if (!nb.noCeil) {
          const nTop = cellTop(nb);
          if (cellTop(cell) > nTop + 0.05) this.wallFace(B, cell.wall, d, x0, x1, z0, z1, O.y + nTop, yT, 'in', rock);
        }
        // Перила у пропастей
        if (cell.walk && (nb.kind === 'void' || (nb.kind === 'grate' && cell.kind !== 'grate' && false)) && (nb.rail || cell.rail)) {
          this.railEdge(B, cell, d, x0, x1, z0, z1);
        }
      }
    }
    // Коллайдеры глухих ячеек вокруг открытого пространства
    const solidDone = new Set();
    const addSolid = (c, r, ymin, ymax) => {
      const k = c + ',' + r;
      const x0 = O.x + c * S, z0 = O.z + r * S;
      if (solidDone.has(k)) {
        const col = this._solidMap.get(k);
        col.min[1] = Math.min(col.min[1], ymin);
        col.max[1] = Math.max(col.max[1], ymax);
        return;
      }
      solidDone.add(k);
      const col = box(x0, ymin, z0, x0 + S, ymax, z0 + S, 'concrete', 'wall');
      this._solidMap.set(k, col);
      this.colliders.push(col);
    };
    this._solidMap = new Map();
    for (const cell of g.cells) {
      if (!isOpen(cell)) continue;
      for (const d of DIR_KEYS) {
        const dir = DIRS[d];
        const nc = cell.c + dir.dc, nr = cell.r + dir.dr;
        const nb = g.at(nc, nr);
        if (isOpen(nb)) continue;
        if (this.linkEdges.has(`${cell.c},${cell.r},${d}`)) continue;
        addSolid(nc, nr, O.y + cellBottom(cell) - 1, O.y + cellTop(cell) + 1);
      }
    }
    // Объединяем коллайдеры полов по строкам, чтобы их было меньше.
    this.colliders = mergeFloorRuns(this.colliders);
    this.buildDoorsAndWindows();
    this.buildDetails();
  }

  solidTop(cell, dirToward) {
    if (cell.kind === 'void' || cell.kind === 'grate') return cellBottom(cell);
    if (cell.kind === 'water') return cell.h - cell.depth;
    if (cell.kind === 'stairs') return Math.min(edgeFloor(cell, dirToward), Math.min(cell.h0, cell.h1));
    return cell.h;
  }

  floorQuad(B, m, x0, x1, z0, z1, y, displace) {
    if (!displace) {
      B.quad(m, [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]);
      return;
    }
    this.gridQuad(B, m, 4, 4, (u, v) => {
      const x = x0 + (x1 - x0) * u, z = z1 + (z0 - z1) * v;
      const d = (fbm3(x * 0.4, 0, z * 0.4, 3) - 0.5) * 0.18 - 0.02;
      return [x, y + d, z];
    });
  }
  ceilQuad(B, m, x0, x1, z0, z1, y) {
    B.quad(m, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]);
  }
  /** Сетка вершин nu×nv по функции f(u,v)→[x,y,z]. Треугольники CCW при обходе u→,v↑. */
  gridQuad(B, m, nu, nv, f) {
    const pos = [];
    const P0 = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P0.push(f(i / nu, j / nv));
    const idx = (i, j) => P0[j * (nu + 1) + i];
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = idx(i, j), b = idx(i + 1, j), c = idx(i + 1, j + 1), d = idx(i, j + 1);
        pos.push(...a, ...b, ...c, ...a, ...c, ...d);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.computeVertexNormals();
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    B.addGeometry(m, g, null);
  }

  /** Стена на ребре ячейки. facing 'in' — нормаль внутрь ячейки, 'out' — наружу. */
  wallFace(B, m, side, x0, x1, z0, z1, yb, yt, facing, rock) {
    if (yt - yb < 0.01) return;
    // Базовые точки ребра, упорядоченные так, чтобы нормаль смотрела внутрь ячейки
    let a, b; // [x,z] слева→направо при взгляде изнутри
    if (side === 'n') { a = [x0, z0]; b = [x1, z0]; }
    else if (side === 's') { a = [x1, z1]; b = [x0, z1]; }
    else if (side === 'w') { a = [x0, z1]; b = [x0, z0]; }
    else { a = [x1, z0]; b = [x1, z1]; }
    if (facing === 'out') [a, b] = [b, a];
    if (!rock) {
      B.quad(m, [a[0], yb, a[1]], [b[0], yb, b[1]], [b[0], yt, b[1]], [a[0], yt, a[1]]);
      return;
    }
    // Скальная стена: смещение по нормали в сторону стены (от игрока)
    const nx = side === 'w' ? 1 : side === 'e' ? -1 : 0;
    const nz = side === 'n' ? 1 : side === 's' ? -1 : 0;
    const sgn = facing === 'in' ? 1 : -1;
    const nv = Math.max(1, Math.min(14, Math.round((yt - yb) / 1.2)));
    this.gridQuad(B, m, 4, nv, (u, v) => {
      const x = a[0] + (b[0] - a[0]) * u, z = a[1] + (b[1] - a[1]) * u, y = yb + (yt - yb) * v;
      const taper = Math.sin(Math.PI * u);
      const n = fbm3(x * 0.35, y * 0.35, z * 0.35, 4);
      const d = -(0.15 + n * 0.9) * taper * sgn;
      return [x + nx * d, y, z + nz * d];
    });
  }

  railEdge(B, cell, side, x0, x1, z0, z1) {
    const O = this.origin;
    const y = O.y + cell.h;
    let cx, cz, rot;
    if (side === 'n') { cx = (x0 + x1) / 2; cz = z0 + 0.06; rot = 0; }
    else if (side === 's') { cx = (x0 + x1) / 2; cz = z1 - 0.06; rot = 0; }
    else if (side === 'w') { cx = x0 + 0.06; cz = (z0 + z1) / 2; rot = Math.PI / 2; }
    else { cx = x1 - 0.06; cz = (z0 + z1) / 2; rot = Math.PI / 2; }
    B.with(cx, y, cz, rot, (b) => P.railing(b, S, 1.1, this.style.railMat || 'metalYellow', false));
    const t = 0.12;
    if (rot === 0) this.colliders.push(box(cx - S / 2, y, cz - t, cx + S / 2, y + 1.6, cz + t, 'metal', 'rail', false));
    else this.colliders.push(box(cx - t, y, cz - S / 2, cx + t, y + 1.6, cz + S / 2, 'metal', 'rail', false));
  }

  buildStairs(B, cell, x0, x1, z0, z1) {
    const O = this.origin;
    const along = cell.axis === 'x';
    const h0 = cell.h0, h1 = cell.h1;
    const dh = h1 - h0;
    const n = Math.max(2, Math.ceil(Math.abs(dh) / 0.2));
    const base = Math.min(h0, h1) - 0.05;
    for (let i = 0; i < n; i++) {
      // ступень i занимает [i/n, (i+1)/n] вдоль оси; высота — верх ступени
      const t0 = i / n, t1 = (i + 1) / n;
      const top = dh > 0 ? h0 + dh * t1 : h0 + dh * t0;
      const ya = O.y + base, yb = O.y + top;
      let bx0, bx1, bz0, bz1;
      if (along) { bx0 = x0 + S * t0; bx1 = x0 + S * t1; bz0 = z0; bz1 = z1; }
      else { bz0 = z0 + S * t0; bz1 = z0 + S * t1; bx0 = x0; bx1 = x1; }
      B.box(cell.floor === 'grating' ? 'metalFloor' : cell.floor, (bx0 + bx1) / 2, (ya + yb) / 2, (bz0 + bz1) / 2, bx1 - bx0, yb - ya, bz1 - bz0);
      this.colliders.push(box(bx0, ya - 1, bz0, bx1, yb, bz1, cell.surface, 'stairs'));
      // кромка ступени
      if (along) B.box('hazard', dh > 0 ? bx0 + 0.03 : bx1 - 0.03, yb - 0.01, (bz0 + bz1) / 2, 0.06, 0.02, S * 0.96);
      else B.box('hazard', (bx0 + bx1) / 2, yb - 0.01, dh > 0 ? bz0 + 0.03 : bz1 - 0.03, S * 0.96, 0.02, 0.06);
    }
  }

  doorAxisOf(cell) {
    const g = this.grid;
    const w = g.at(cell.c - 1, cell.r), e = g.at(cell.c + 1, cell.r);
    if (isOpen(w) && isOpen(e)) return 'x';
    if (this.linkEdges.has(`${cell.c},${cell.r},w`) || this.linkEdges.has(`${cell.c},${cell.r},e`)) return 'x';
    return 'z';
  }

  /** Размеры дверного проёма ячейки: тип, ширина, высота, толщина стены. */
  doorDims(cell) {
    const spec = (this.def.doors || {})[`${cell.c},${cell.r}`] || {};
    const type = spec.type || cell.doorType || 'normal';
    return {
      type,
      ow: type === 'hermetic' ? 1.7 : spec.wide ? 1.7 : 1.3,
      oh: type === 'hermetic' ? 2.5 : 2.2,
      depth: type === 'hermetic' ? 0.7 : 0.35
    };
  }

  buildDoorsAndWindows() {
    const O = this.origin;
    for (const cell of this.grid.cells) {
      if (cell.kind === 'door') {
        const axis = this.doorAxisOf(cell);
        const spec = (this.def.doors || {})[`${cell.c},${cell.r}`] || {};
        const { type, ow, oh, depth } = this.doorDims(cell);
        const center = this.cellCenter(cell.c, cell.r);
        const y0 = O.y + cell.h, top = O.y + cellTop(cell);
        const B = this.batchAt(center.x, center.z);
        const jw = (S - ow) / 2;
        const frameMat = type === 'hermetic' ? 'metalDark' : spec.frameMat || 'metal';
        B.with(center.x, y0, center.z, axis === 'x' ? Math.PI / 2 : 0, (b) => {
          // В локальной системе: проём вдоль X (ширина), толщина вдоль Z.
          b.box(cell.wall, -(ow / 2 + jw / 2) + 0.01, (top - y0) / 2, 0, jw - 0.02, top - y0 - 0.01, depth);
          b.box(cell.wall, ow / 2 + jw / 2 - 0.01, (top - y0) / 2, 0, jw - 0.02, top - y0 - 0.01, depth);
          b.box(cell.wall, 0, oh + (top - y0 - oh) / 2, 0, ow, top - y0 - oh - 0.01, depth);
          b.box(frameMat, -ow / 2 - 0.05, oh / 2, 0, 0.1, oh, depth + 0.06);
          b.box(frameMat, ow / 2 + 0.05, oh / 2, 0, 0.1, oh, depth + 0.06);
          b.box(frameMat, 0, oh + 0.05, 0, ow + 0.2, 0.1, depth + 0.06);
          if (type === 'hermetic') {
            for (const sz of [-1, 1]) {
              b.box('hazard', -ow / 2 - 0.16, oh / 2, sz * (depth / 2 + 0.02), 0.12, oh, 0.02);
              b.box('hazard', ow / 2 + 0.16, oh / 2, sz * (depth / 2 + 0.02), 0.12, oh, 0.02);
              b.box('hazard', 0, oh + 0.17, sz * (depth / 2 + 0.02), ow + 0.44, 0.12, 0.02);
            }
            b.tube('steel', -ow / 2 - 0.35, 0.3, 0.2, -ow / 2 - 0.35, oh - 0.2, 0.2, 0.05);
            b.tube('steel', ow / 2 + 0.35, 0.3, -0.2, ow / 2 + 0.35, oh - 0.2, -0.2, 0.05);
          }
          b.collider(-S / 2, 0, -depth / 2, -ow / 2, top - y0, depth / 2, { kind: 'wall', surface: 'metal' });
          b.collider(ow / 2, 0, -depth / 2, S / 2, top - y0, depth / 2, { kind: 'wall', surface: 'metal' });
          b.collider(-ow / 2, oh, -depth / 2, ow / 2, top - y0, depth / 2, { kind: 'wall', surface: 'metal' });
        });
        this.doorSpecs.push({ cell, axis, type, ow, oh, depth, center, spec });
      } else if (cell.kind === 'glass') {
        const g = this.grid;
        const ns = isOpen(g.at(cell.c, cell.r - 1)) && isOpen(g.at(cell.c, cell.r + 1));
        const center = this.cellCenter(cell.c, cell.r);
        const y0 = O.y + cell.h, top = O.y + cellTop(cell);
        const B = this.batchAt(center.x, center.z);
        const spec = (this.def.windows || {})[`${cell.c},${cell.r}`] || {};
        const sill = spec.sill ?? 0.9, head = Math.min(spec.head ?? 2.4, top - y0);
        const broken = !!spec.broken;
        B.with(center.x, y0, center.z, ns ? 0 : Math.PI / 2, (b) => {
          b.box(cell.wall, 0, sill / 2, 0, S - 0.02, sill, 0.25);
          b.box(cell.wall, 0, head + (top - y0 - head) / 2, 0, S - 0.02, top - y0 - head - 0.01, 0.25);
          b.box('metalDark', 0, sill + 0.02, 0, S - 0.02, 0.04, 0.3);
          b.box('metalDark', 0, head - 0.02, 0, S - 0.02, 0.04, 0.3);
          b.box('metalDark', 0, (sill + head) / 2, 0, 0.05, head - sill, 0.12);
          if (!broken) b.box(spec.dirty ? 'glassDirty' : 'glass', 0, (sill + head) / 2, 0, S - 0.02, head - sill - 0.08, 0.02);
          else {
            b.box('glassDirty', -0.6, sill + 0.25, 0, 0.7, 0.5, 0.02, 0, 0, 0.3);
            b.box('glassDirty', 0.7, head - 0.3, 0, 0.5, 0.5, 0.02, 0, 0, -0.5);
          }
          b.collider(-S / 2, 0, -0.13, S / 2, top - y0, 0.13, { kind: broken ? 'rail' : 'glass', blocksSight: false, surface: 'glass' });
        });
      }
    }
  }

  /** Детализация стен/потолков по стилю зоны: трубы, ребра, кабели, лючки, потёки. */
  buildDetails() {
    const st = this.style;
    const g = this.grid;
    const O = this.origin;
    const rng = this.rng;
    for (const cell of g.cells) {
      if (!(cell.kind === 'floor' || cell.kind === 'water' || cell.kind === 'grate')) continue;
      if (cell.noCeil && !st.detailNoCeil) continue;
      const x0 = O.x + cell.c * S, z0 = O.z + cell.r * S;
      const y0 = O.y + cell.h, yT = O.y + cellTop(cell);
      const B = this.batchAt(x0 + 1, z0 + 1);
      const ch = hashStr(this.def.id + cell.c + ':' + cell.r);
      for (const d of DIR_KEYS) {
        const dir = DIRS[d];
        const nb = g.at(cell.c + dir.dc, cell.r + dir.dr);
        if (isOpen(nb) || this.linkEdges.has(`${cell.c},${cell.r},${d}`)) continue;
        const rot = ZoneBuilder.faceFrom(d);
        const wp = this.wallPoint(cell.c, cell.r, d, 0, 0, 0);
        const lineCoord = dir.dc !== 0 ? wp.x * 0.37 + wp.z : wp.z * 0.37 + wp.x;
        const runNoise = fbm3(lineCoord * 0.08, cell.h * 0.3, dir.dc * 3 + dir.dr * 7, 2);
        B.with(wp.x, y0, wp.z, rot, (b) => {
          if (st.baseboard) b.box(st.baseboard, 0, 0.065, 0.025, S - 0.01, 0.12, 0.04);
          if (st.pipes && cell.ceil >= 2.7 && runNoise > 0.42) {
            const hy = cell.ceil - 0.35;
            P.pipe(b, -S / 2, hy, 0.18, S / 2, hy, 0.18, 0.09, st.pipeMat || 'rust', 1.9);
            if (runNoise > 0.5) P.pipe(b, -S / 2, hy - 0.28, 0.14, S / 2, hy - 0.28, 0.14, 0.05, 'steel', 2.1);
            if (runNoise > 0.58) P.pipe(b, -S / 2, 0.45, 0.16, S / 2, 0.45, 0.16, 0.07, st.pipeMat2 || 'metalBlue', 1.7);
            if ((ch & 7) === 1) b.box('steel', 0, hy, 0.09, 0.06, 0.25, 0.2);
          }
          if (st.ribs && ((cell.c + cell.r) % 3 === 0)) {
            b.box(cell.wall, -S / 2 + 0.15, (yT - y0) / 2, 0.08, 0.3, yT - y0, 0.16);
          }
          if (st.wainscot) {
            b.box(st.wainscot, 0, 0.55, 0.018, S - 0.01, 1.1, 0.02);
            b.box('metalDark', 0, 1.11, 0.02, S, 0.03, 0.04);
          }
          const roll = (ch >> (d.charCodeAt(0) & 7)) % 23;
          if (st.wallItems !== false && roll === 3 && cell.ceil > 2.4) b.with(0, cell.ceil - 0.6, 0, 0, (q) => P.ventGrate(q, 0.7, 0.45));
          if (st.wallItems !== false && roll === 7) b.with(0.4, 0, 0, 0, (q) => P.electricalBox(q));
          if (st.wallItems !== false && roll === 11 && st.extinguishers) b.with(-0.5, 0.9, 0, 0, (q) => P.fireExtinguisher(q));
          if (st.streaks && roll === 5) this.decalOnWall(b, 'streak', 1 + (ch % 3), 0, Math.min(2.6, cell.ceil - 0.3), 1.6, 1.8);
        });
      }
      // Потолок: кабельные лотки в коридорах, балки
      if (!cell.noCeil && cell.ceil >= 2.6) {
        const w = isOpen(g.at(cell.c - 1, cell.r)), e = isOpen(g.at(cell.c + 1, cell.r));
        const n = isOpen(g.at(cell.c, cell.r - 1)), s = isOpen(g.at(cell.c, cell.r + 1));
        const cx = x0 + 1, cz = z0 + 1;
        if (st.cables) {
          if (w && e && !n && !s) B.with(cx, yT - 0.25, cz + 0.45, Math.PI / 2, (b) => P.cableTray(b, S));
          else if (n && s && !w && !e) B.with(cx + 0.45, yT - 0.25, cz, 0, (b) => P.cableTray(b, S));
        }
        if (st.beams && (st.beams === 'x' ? cell.c % 3 === 0 : cell.r % 3 === 0)) {
          if (st.beams === 'x') B.box(st.beamMat || 'metalDark', x0 + 0.1, yT - 0.15, cz, 0.2, 0.3, S);
          else B.box(st.beamMat || 'metalDark', cx, yT - 0.15, z0 + 0.1, S, 0.3, 0.2);
        }
      }
      if (st.puddles && cell.kind === 'floor' && (ch % 13) === 2) this.puddle(x0 + 1, y0, z0 + 1, 1 + (ch % 3) * 0.5);
      if (cell.lg.debrisGlass) B.with(x0 + 1, y0, z0 + 1, 0, (b) => P.debris(b, ch, 0.8, 6));
      if (st.debris && (ch % 17) === 4 && cell.kind === 'floor') B.with(x0 + 1, y0, z0 + 1, rng() * 6, (b) => P.debris(b, ch, 0.7, 5));
    }
  }

  matOf(name) {
    return mat(name);
  }

  // ---------- API для зон ----------
  /** Поставить объект из библиотеки props в ячейку. */
  prop(name, c, r, opts = {}) {
    const fn = P[name];
    if (!fn) {
      console.warn('[ZoneBuilder] нет prop', name);
      return;
    }
    if (opts.side && !opts.pos && opts.rot == null) {
      const ms = this.mountSide(c, r, opts.side, (opts.y ?? 0) + 1, 'prop:' + name);
      if (ms) opts = { ...opts, side: ms };
    }
    const p = opts.pos ? opts.pos.clone() : this.at(c, r, opts.fx ?? 0.5, opts.fz ?? 0.5, opts.y ?? 0);
    const rot = opts.rot ?? (opts.side ? ZoneBuilder.faceFrom(opts.side) : 0);
    if (opts.side && !opts.pos) {
      const d = DIRS[opts.side];
      const off = S / 2 - (opts.off ?? 0.3);
      p.x += d.dc * off;
      p.z += d.dr * off;
      if (opts.along) {
        if (d.dc !== 0) p.z += opts.along;
        else p.x += opts.along;
      }
    }
    const B = this.batchAt(p.x, p.z);
    const before = B.colliders.length;
    let res;
    B.with(p.x, p.y, p.z, rot, (b) => {
      res = fn(b, ...(opts.args || []));
    });
    for (let i = before; i < B.colliders.length; i++) this.colliders.push(B.colliders[i]);
    B.colliders.length = before;
    return { pos: p, rot, res };
  }
  /** Свободное рисование в мировых координатах (с коллайдерами). */
  draw(x, y, z, rot, fn) {
    const B = this.batchAt(x, z);
    const before = B.colliders.length;
    B.with(x, y, z, rot, fn);
    for (let i = before; i < B.colliders.length; i++) this.colliders.push(B.colliders[i]);
    B.colliders.length = before;
  }
  addCollider(min, max, props = {}) {
    const c = box(min[0], min[1], min[2], max[0], max[1], max[2], props.surface || 'concrete', props.kind || 'prop', props.blocksSight ?? true);
    this.colliders.push(c);
    return c;
  }
  /** Табличка на стене. */
  sign(c, r, side, lines, style = 'industrial', opts = {}) {
    let hang = false;
    if (!opts.pos) {
      const ms = this.mountSide(c, r, side, opts.y ?? 1.7, 'sign:' + lines[0]);
      if (ms) side = ms;
      else hang = true; // стены нет нигде — табличка висит на тросах под потолком
    }
    let w = opts.w || 0.9, h = opts.h || 0.45;
    // стена со стороны side — дверная ячейка: её стена стоит посередине ячейки, а не на краю.
    // Вешаем табличку на перемычку над проёмом, вплотную к стене.
    let p = null;
    if (!opts.pos && !hang) {
      const d = DIRS[side];
      const dc = this.grid.at(c + d.dc, r + d.dr);
      if (dc && dc.kind === 'door' && this.doorAxisOf(dc) === (d.dc !== 0 ? 'x' : 'z')) {
        const dim = this.doorDims(dc);
        const y0 = this.origin.y + dc.h;
        const lo = dim.oh + (dim.type === 'hermetic' ? 0.26 : 0.12), hi = cellTop(dc) - dc.h - 0.04;
        const room = hi - lo;
        if (room >= 0.12) {
          const k = Math.min(1, room / h, (dim.ow + 0.4) / w);
          w *= k;
          h *= k;
          p = this.cellCenter(dc.c, dc.r);
          p.x -= d.dc * (dim.depth / 2 + 0.035);
          p.z -= d.dr * (dim.depth / 2 + 0.035);
          p.y = y0 + Math.min(lo + h / 2 + 0.03, (lo + hi) / 2);
        }
      }
    }
    // табличка не должна вылезать за пределы своей стены (в соседнюю стену/угол)
    let along = opts.along || 0;
    if (!opts.pos && !p) {
      const lim = Math.max(0, (S / 2 - w / 2 - 0.06) / (S / 2));
      along = Math.max(-lim, Math.min(lim, along));
    }
    const tex = signTexture(lines, style, opts.px || 512, Math.round((opts.px || 512) * (h / w)));
    const m = signMaterial(tex, opts.emissive ? { emissive: new THREE.Color(0xffffff), emissiveMap: tex, emissiveIntensity: opts.emissive } : {});
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    if (!p) p = opts.pos || this.wallPoint(c, r, side, along, opts.y ?? 1.7, 0.012);
    mesh.position.copy(p);
    mesh.rotation.y = ZoneBuilder.faceFrom(side) + (opts.flip ? Math.PI : 0);
    if (opts.tilt) mesh.rotation.z = opts.tilt;
    if (hang) {
      const cell = this.grid.at(c, r);
      const top = this.origin.y + cell.h + cell.ceil;
      m.side = THREE.DoubleSide;
      const back = mesh.clone();
      back.rotation.y += Math.PI;
      back.position.add(new THREE.Vector3(0, 0, -0.01).applyAxisAngle(new THREE.Vector3(0, 1, 0), mesh.rotation.y));
      this.addMesh(back, true);
      this.draw(p.x, 0, p.z, mesh.rotation.y, (k) => {
        for (const dx of [-w * 0.4, w * 0.4]) k.tube('steel', dx, p.y + h / 2, 0, dx, top, 0, 0.008, 4);
        k.box('metalDark', 0, p.y + h / 2 + 0.01, -0.005, w + 0.02, 0.02, 0.02);
      });
    }
    this.addMesh(mesh, true);
    return mesh;
  }
  /** Произвольная плоскость с текстурой (надписи на стенах, бумага на столах). */
  plane(tex, pos, rotY, w, h, opts = {}) {
    const m = decalMaterial(tex, opts.mat || {});
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    mesh.position.copy(pos);
    mesh.rotation.set(opts.rx || 0, rotY, opts.rz || 0, 'YXZ');
    this.addMesh(mesh, true);
    return mesh;
  }
  decalOnWall(b, kind, seed, along, y, w, h) {
    const key = 'decal_' + kind + seed;
    ensureDecalMat(key, kind, seed);
    const g = new THREE.PlaneGeometry(w, h);
    b.addGeometry(key, g.toNonIndexed(), new THREE.Matrix4().makeTranslation(along, y - h / 2, 0.015), true);
  }
  decalFloor(kind, seed, x, y, z, w, h, rot = 0) {
    const key = 'decal_' + kind + seed;
    ensureDecalMat(key, kind, seed);
    const B = this.batchAt(x, z);
    const g = new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2).toNonIndexed();
    B.with(x, y + 0.012, z, rot, (b) => b.addGeometry(key, g, null, true));
  }
  decalWall(c, r, side, kind, seed, along, y, w, h) {
    const p = this.wallPoint(c, r, side, along, 0, 0);
    const B = this.batchAt(p.x, p.z);
    B.with(p.x, this.cellCenter(c, r).y, p.z, ZoneBuilder.faceFrom(side), (b) => this.decalOnWall(b, kind, seed, 0, y + h / 2, w, h));
  }
  puddle(x, y, z, s) {
    const key = 'puddle';
    ensureDecalMat(key, 'puddle', 1);
    const B = this.batchAt(x, z);
    const g = new THREE.PlaneGeometry(s * 1.6, s * 1.6).rotateX(-Math.PI / 2).toNonIndexed();
    B.with(x, y + 0.008, z, s * 3, (b) => b.addGeometry(key, g, null, true));
  }
  addMesh(mesh, isStatic = true) {
    if (isStatic) {
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
    }
    mesh.receiveShadow = true;
    this.group.add(mesh);
    this.meshes.push(mesh);
    return mesh;
  }
  /** Светильник: корпус в статике, светящаяся часть — у LightingSystem. */
  light(spec) {
    if (spec.side && !spec.pos) {
      const ms = this.mountSide(spec.c, spec.r, spec.side, spec.y ?? 2.4, 'light');
      spec = ms ? { ...spec, side: ms } : { ...spec, side: null, y: undefined, type: spec.type === 'emergency' ? 'cage' : spec.type };
    }
    const p = spec.pos ? spec.pos.clone() : spec.side
      ? this.wallPoint(spec.c, spec.r, spec.side, spec.along || 0, spec.y ?? 2.4, 0.05)
      : this.cellCenter(spec.c, spec.r, spec.y ?? (this.grid.at(spec.c, spec.r).ceil - 0.05));
    const type = spec.type || 'cage';
    const rot = spec.rot ?? (spec.side ? ZoneBuilder.faceFrom(spec.side) : 0);
    if (type !== 'none' && type !== 'orb' && type !== 'strip') this.draw(p.x, p.y, p.z, rot, (b) => P.lampHousing(b, type));
    const f = {
      pos: p, rot, type,
      color: spec.color ?? 0xd8e6ff,
      intensity: spec.intensity ?? 6,
      range: spec.range ?? 9,
      state: spec.state || 'on',
      group: spec.group || this.def.id + ':main',
      flicker: spec.flicker || 0,
      shadow: !!spec.shadow,
      zone: this.def.id,
      emissive: spec.emissive
    };
    this.fixtures.push(f);
    return f;
  }
  emitter(spec) {
    this.emitters.push({ ...spec, zone: this.def.id });
  }
  trigger(spec) {
    // spec: {c0,r0,c1,r1} в ячейках или {min,max} в мире; id; once; onEnter(game); cond(game)
    let min, max;
    if (spec.min) {
      min = spec.min;
      max = spec.max;
    } else {
      const a = this.at(spec.c0, spec.r0, 0, 0), b = this.at(spec.c1 ?? spec.c0, spec.r1 ?? spec.r0, 1, 1);
      min = [Math.min(a.x, b.x), this.origin.y + (spec.y0 ?? -50), Math.min(a.z, b.z)];
      max = [Math.max(a.x, b.x), this.origin.y + (spec.y1 ?? 50), Math.max(a.z, b.z)];
    }
    this.triggers.push({ ...spec, min, max, zone: this.def.id, fired: false });
  }
  /** Регистрирует сущность (дверь, предмет, терминал и т.д.), созданную фабрикой. */
  entity(e) {
    this.entities.push(e);
    return e;
  }
  hideSpot(spec) {
    this.hideSpots.push(spec);
  }
  lair(c, r) {
    this.lairs.push(this.cellCenter(c, r));
  }
  patrolPoint(c, r) {
    this.patrol.push(this.cellCenter(c, r));
  }

  /** Финальная сборка мешей. */
  finalize() {
    const shadows = this.game.settings?.data.quality !== 'low';
    for (const B of this.batches.values()) {
      for (const m of B.build({ castShadow: shadows })) {
        this.group.add(m);
        this.disposables.push(m.geometry);
      }
      this.colliders.push(...B.colliders);
    }
    this.batches.clear();
    for (const [name, B] of Object.entries(this.waterBatches)) {
      const g = new THREE.Group();
      for (const m of B.build()) {
        m.matrixAutoUpdate = true;
        g.add(m);
        this.disposables.push(m.geometry);
      }
      this.group.add(g);
      this.waterMeshes[name] = g;
    }
    for (const m of this.meshes) this.disposables.push(m.geometry);
  }
}

function box(x0, y0, z0, x1, y1, z1, surface, kind, blocksSight = true) {
  return { min: [x0, y0, z0], max: [x1, y1, z1], surface, kind, blocksSight };
}

function mergeFloorRuns(cols) {
  const floors = cols.filter((c) => c.kind === 'floor');
  const others = cols.filter((c) => c.kind !== 'floor');
  floors.sort((a, b) => a.min[2] - b.min[2] || a.min[0] - b.min[0]);
  const out = [];
  let cur = null;
  for (const f of floors) {
    if (
      cur && cur.min[2] === f.min[2] && cur.max[2] === f.max[2] && Math.abs(cur.max[0] - f.min[0]) < 1e-4 &&
      cur.max[1] === f.max[1] && cur.min[1] === f.min[1] && cur.surface === f.surface && cur.blocksSight === f.blocksSight
    ) {
      cur.max[0] = f.max[0];
    } else {
      if (cur) out.push(cur);
      cur = { ...f, min: [...f.min], max: [...f.max] };
    }
  }
  if (cur) out.push(cur);
  return others.concat(out);
}

const decalMats = new Set();
function ensureDecalMat(key, kind, seed) {
  if (decalMats.has(key)) return;
  decalMats.add(key);
  let m;
  if (kind === 'puddle') {
    m = new THREE.MeshStandardMaterial({
      color: 0x0c0d0d, roughness: 0.04, metalness: 0.3, transparent: true, opacity: 0.85,
      alphaMap: decalTexture('puddle', 1), depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3
    });
  } else m = decalMaterial(decalTexture(kind, seed));
  registerMaterial(key, m);
}

export { MAT_SCALE, mat };
