// Физика: статические AABB в пространственном хэше, динамические коллайдеры (двери, платформы),
// перемещение персонажей (цилиндр против AABB, ступени, склоны лестниц), простые твёрдые тела.
import * as THREE from 'three';
import { clamp } from '../core/utils.js';

const HASH = 4;
const key = (x, z) => x * 73856093 ^ z * 19349663;

export class PhysicsSystem {
  constructor(game) {
    this.game = game;
    this.hash = new Map();
    this.dynamic = new Set();
    this.bodies = [];
    this.stamp = 1;
    this.gravity = -18;
    this._q = [];
  }

  // ---------- регистрация ----------
  addStatic(col) {
    col._stamp = 0;
    col.static = true;
    const x0 = Math.floor(col.min[0] / HASH), x1 = Math.floor(col.max[0] / HASH);
    const z0 = Math.floor(col.min[2] / HASH), z1 = Math.floor(col.max[2] / HASH);
    col._cells = [];
    for (let x = x0; x <= x1; x++)
      for (let z = z0; z <= z1; z++) {
        const k = key(x, z);
        let arr = this.hash.get(k);
        if (!arr) this.hash.set(k, (arr = []));
        arr.push(col);
        col._cells.push(k);
      }
  }
  removeStatic(col) {
    if (!col._cells) return;
    for (const k of col._cells) {
      const arr = this.hash.get(k);
      if (!arr) continue;
      const i = arr.indexOf(col);
      if (i >= 0) arr.splice(i, 1);
      if (!arr.length) this.hash.delete(k);
    }
    col._cells = null;
  }
  addDynamic(col) {
    col._stamp = 0;
    this.dynamic.add(col);
  }
  removeDynamic(col) {
    this.dynamic.delete(col);
  }

  /** Все коллайдеры, пересекающие AABB-запрос (без дублей). */
  query(minx, miny, minz, maxx, maxy, maxz) {
    const out = this._q;
    out.length = 0;
    const s = ++this.stamp;
    const x0 = Math.floor(minx / HASH), x1 = Math.floor(maxx / HASH);
    const z0 = Math.floor(minz / HASH), z1 = Math.floor(maxz / HASH);
    for (let x = x0; x <= x1; x++)
      for (let z = z0; z <= z1; z++) {
        const arr = this.hash.get(key(x, z));
        if (!arr) continue;
        for (const c of arr) {
          if (c._stamp === s || c.disabled) continue;
          c._stamp = s;
          if (c.max[0] < minx || c.min[0] > maxx || c.max[1] < miny || c.min[1] > maxy || c.max[2] < minz || c.min[2] > maxz) continue;
          out.push(c);
        }
      }
    for (const c of this.dynamic) {
      if (c.disabled) continue;
      if (c.max[0] < minx || c.min[0] > maxx || c.max[1] < miny || c.min[1] > maxy || c.max[2] < minz || c.min[2] > maxz) continue;
      out.push(c);
    }
    return out;
  }

  // ---------- персонаж ----------
  /**
   * body: { pos: Vector3 (ноги), radius, height, vel: Vector3, onGround, stepHeight, groundSurface, platform }
   * Перемещает тело на (dx,dz) с разрешением коллизий и применяет вертикальную скорость.
   */
  moveCharacter(body, dx, dz, dt, opts = {}) {
    const r = body.radius;
    const len = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(len / (r * 0.45)));
    const sx = dx / steps, sz = dz / steps;
    let blocked = false;
    for (let i = 0; i < steps; i++) {
      body.pos.x += sx;
      body.pos.z += sz;
      if (this.resolveHorizontal(body)) blocked = true;
      this.stepUp(body);
    }
    if (len === 0) this.resolveHorizontal(body);
    // вертикаль
    if (!opts.noGravity) body.vel.y += this.gravity * dt;
    body.vel.y = Math.max(body.vel.y, -40);
    const dy = body.vel.y * dt;
    const prevY = body.pos.y;
    body.pos.y += dy;
    const g = this.groundAt(body.pos.x, body.pos.z, r * 0.85, prevY + body.stepHeight + 0.01);
    const wasGround = body.onGround;
    body.onGround = false;
    if (body.vel.y <= 0) {
      const snap = wasGround ? 0.42 : 0.02;
      // приземление на любую поверхность между прежней высотой (+ступень) и новой
      if (g.top > -Infinity && body.pos.y <= g.top + 0.001 && (g.top <= prevY + body.stepHeight + 0.01 || body.pos.y >= g.top - Math.max(snap, -dy + 0.05))) {
        body.landSpeed = wasGround ? 0 : -body.vel.y;
        body.pos.y = g.top;
        body.vel.y = 0;
        body.onGround = true;
        body.groundSurface = g.surface;
        body.groundCol = g.col;
      } else if (wasGround && g.top > -Infinity && body.pos.y - g.top < snap && body.pos.y > g.top) {
        // прилипание при спуске по ступеням
        body.pos.y = g.top;
        body.vel.y = 0;
        body.onGround = true;
        body.groundSurface = g.surface;
        body.groundCol = g.col;
        body.landSpeed = 0;
      }
    } else {
      // потолок
      const head = body.pos.y + body.height;
      const hits = this.query(body.pos.x - r, prevY + body.height - 0.01, body.pos.z - r, body.pos.x + r, head, body.pos.z + r);
      for (const c of hits) {
        if (c.kind === 'rail') continue;
        if (c.min[1] >= prevY + body.height - 0.05 && circleRect(body.pos.x, body.pos.z, r * 0.8, c)) {
          body.pos.y = c.min[1] - body.height - 0.001;
          body.vel.y = Math.min(0, body.vel.y);
        }
      }
    }
    return blocked;
  }

  resolveHorizontal(body) {
    const r = body.radius;
    const feet = body.pos.y + body.stepHeight;
    const head = body.pos.y + body.height;
    let hit = false;
    for (let iter = 0; iter < 3; iter++) {
      const cols = this.query(body.pos.x - r, feet, body.pos.z - r, body.pos.x + r, head, body.pos.z + r);
      let any = false;
      for (const c of cols) {
        if (c.max[1] <= feet || c.min[1] >= head) continue;
        if (c.ignore && c.ignore === body.tag) continue;
        const cx = clamp(body.pos.x, c.min[0], c.max[0]);
        const cz = clamp(body.pos.z, c.min[2], c.max[2]);
        let nx = body.pos.x - cx, nz = body.pos.z - cz;
        const d2 = nx * nx + nz * nz;
        if (d2 >= r * r) continue;
        if (d2 > 1e-10) {
          const d = Math.sqrt(d2);
          const push = r - d + 1e-4;
          body.pos.x += (nx / d) * push;
          body.pos.z += (nz / d) * push;
        } else {
          // центр внутри прямоугольника — выталкиваем по минимальной оси
          const pl = body.pos.x - c.min[0] + r, pr = c.max[0] - body.pos.x + r;
          const pb = body.pos.z - c.min[2] + r, pf = c.max[2] - body.pos.z + r;
          const m = Math.min(pl, pr, pb, pf);
          if (m === pl) body.pos.x -= pl;
          else if (m === pr) body.pos.x += pr;
          else if (m === pb) body.pos.z -= pb;
          else body.pos.z += pf;
        }
        any = true;
        hit = true;
      }
      if (!any) break;
    }
    return hit;
  }

  stepUp(body) {
    if (!body.onGround) return;
    const g = this.groundAt(body.pos.x, body.pos.z, body.radius * 0.85, body.pos.y + body.stepHeight + 0.01);
    if (g.top > body.pos.y && g.top <= body.pos.y + body.stepHeight + 0.01) {
      // проверяем, что голове есть место
      if (!this.headBlocked(body.pos.x, body.pos.z, body.radius * 0.9, g.top, g.top + body.height)) {
        body.stepDelta = (body.stepDelta || 0) + (g.top - body.pos.y);
        body.pos.y = g.top;
      }
    }
  }

  headBlocked(x, z, r, y0, y1, ignoreTag) {
    const cols = this.query(x - r, y0 + 0.05, z - r, x + r, y1, z + r);
    for (const c of cols) {
      if (c.min[1] >= y1 || c.max[1] <= y0 + 0.05) continue;
      if (ignoreTag && c.ignore === ignoreTag) continue;
      if (circleRect(x, z, r, c)) return true;
    }
    return false;
  }

  /** Наивысшая поверхность под кругом, не выше maxY. */
  groundAt(x, z, r, maxY) {
    const cols = this.query(x - r, maxY - 60, z - r, x + r, maxY, z + r);
    let top = -Infinity, surface = 'concrete', col = null;
    for (const c of cols) {
      if (c.kind === 'rail' || c.kind === 'ceil') continue;
      if (c.max[1] > maxY) continue;
      if (c.max[1] <= top) continue;
      if (!circleRect(x, z, r, c)) continue;
      top = c.max[1];
      surface = c.surface;
      col = c;
    }
    return { top, surface, col };
  }

  // ---------- лучи ----------
  /** Луч против AABB. Возвращает {dist, col, normal} или null. */
  raycast(ox, oy, oz, dx, dy, dz, maxDist, filter) {
    const ex = ox + dx * maxDist, ey = oy + dy * maxDist, ez = oz + dz * maxDist;
    const cols = this.query(Math.min(ox, ex), Math.min(oy, ey), Math.min(oz, ez), Math.max(ox, ex), Math.max(oy, ey), Math.max(oz, ez));
    let best = maxDist, bestCol = null, bestN = null;
    const ix = 1 / (dx || 1e-9), iy = 1 / (dy || 1e-9), iz = 1 / (dz || 1e-9);
    for (const c of cols) {
      if (filter && !filter(c)) continue;
      let t1 = (c.min[0] - ox) * ix, t2 = (c.max[0] - ox) * ix;
      let tmin = Math.min(t1, t2), tmax = Math.max(t1, t2), axis = 0;
      t1 = (c.min[1] - oy) * iy; t2 = (c.max[1] - oy) * iy;
      let a = Math.min(t1, t2), b = Math.max(t1, t2);
      if (a > tmin) { tmin = a; axis = 1; }
      tmax = Math.min(tmax, b);
      t1 = (c.min[2] - oz) * iz; t2 = (c.max[2] - oz) * iz;
      a = Math.min(t1, t2); b = Math.max(t1, t2);
      if (a > tmin) { tmin = a; axis = 2; }
      tmax = Math.min(tmax, b);
      if (tmax < Math.max(tmin, 0)) continue;
      const t = tmin < 0 ? 0 : tmin;
      if (t < best) {
        best = t;
        bestCol = c;
        bestN = axis;
      }
    }
    if (!bestCol) return null;
    const n = [0, 0, 0];
    n[bestN] = [dx, dy, dz][bestN] > 0 ? -1 : 1;
    return { dist: best, col: bestCol, normal: n };
  }

  /** Есть ли прямая видимость между точками (учитываются только непрозрачные коллайдеры). */
  lineOfSight(a, b, ignore) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const d = Math.hypot(dx, dy, dz);
    if (d < 1e-3) return true;
    const hit = this.raycast(a.x, a.y, a.z, dx / d, dy / d, dz / d, d, (c) => c.blocksSight !== false && c !== ignore && !c.isDoorOpen);
    return !hit;
  }

  // ---------- твёрдые тела (бросаемые предметы) ----------
  addBody(b) {
    // b: { pos: Vector3, vel: Vector3, radius, restitution, onImpact(speed, surface), mesh }
    b.sleeping = false;
    b.angVel = b.angVel || new THREE.Vector3();
    this.bodies.push(b);
    return b;
  }
  removeBody(b) {
    const i = this.bodies.indexOf(b);
    if (i >= 0) this.bodies.splice(i, 1);
  }

  update(dt) {
    for (const b of this.bodies) {
      if (b.sleeping) continue;
      const sub = 3;
      const h = dt / sub;
      for (let s = 0; s < sub; s++) {
        b.vel.y += this.gravity * h;
        b.pos.addScaledVector(b.vel, h);
        const r = b.radius;
        const cols = this.query(b.pos.x - r, b.pos.y - r, b.pos.z - r, b.pos.x + r, b.pos.y + r, b.pos.z + r);
        for (const c of cols) {
          const cx = clamp(b.pos.x, c.min[0], c.max[0]);
          const cy = clamp(b.pos.y, c.min[1], c.max[1]);
          const cz = clamp(b.pos.z, c.min[2], c.max[2]);
          let nx = b.pos.x - cx, ny = b.pos.y - cy, nz = b.pos.z - cz;
          const d2 = nx * nx + ny * ny + nz * nz;
          if (d2 >= r * r) continue;
          let d = Math.sqrt(d2);
          if (d < 1e-6) {
            nx = 0; ny = 1; nz = 0; d = 0;
          } else {
            nx /= d; ny /= d; nz /= d;
          }
          b.pos.x += nx * (r - d);
          b.pos.y += ny * (r - d);
          b.pos.z += nz * (r - d);
          const vn = b.vel.x * nx + b.vel.y * ny + b.vel.z * nz;
          if (vn < 0) {
            const speed = -vn;
            const e = b.restitution ?? 0.3;
            b.vel.x -= (1 + e) * vn * nx;
            b.vel.y -= (1 + e) * vn * ny;
            b.vel.z -= (1 + e) * vn * nz;
            // трение
            b.vel.multiplyScalar(ny > 0.7 ? 0.82 : 0.92);
            if (speed > 1.2 && b.onImpact) {
              const now = performance.now();
              if (!b._lastImpact || now - b._lastImpact > 90) {
                b._lastImpact = now;
                b.onImpact(speed, c.surface, b.pos);
              }
            }
          }
          if (ny > 0.7) b.grounded = true;
        }
      }
      if (b.mesh) {
        b.mesh.position.copy(b.pos);
        b.mesh.rotation.x += b.angVel.x * dt;
        b.mesh.rotation.y += b.angVel.y * dt;
        b.mesh.rotation.z += b.angVel.z * dt;
        b.angVel.multiplyScalar(b.grounded ? 0.85 : 0.995);
      }
      if (b.grounded && b.vel.lengthSq() < 0.04) {
        b.sleeping = true;
        b.vel.set(0, 0, 0);
        if (b.onSleep) b.onSleep();
      }
      b.grounded = false;
      if (b.pos.y < -2000) b.sleeping = true;
    }
  }

  clearZone(zoneId) {
    this.bodies = this.bodies.filter((b) => b.zone !== zoneId);
  }
}

export function circleRect(x, z, r, c) {
  const cx = clamp(x, c.min[0], c.max[0]);
  const cz = clamp(z, c.min[2], c.max[2]);
  const dx = x - cx, dz = z - cz;
  return dx * dx + dz * dz < r * r;
}
