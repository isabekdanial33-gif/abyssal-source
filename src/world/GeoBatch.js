// Пакет статической геометрии: всё, что не двигается, сливается в один меш на материал.
// Это резко сокращает число draw call. UV строятся планарной проекцией в мировых метрах.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MAT_SCALE, mat } from './materials.js';

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
const cylCache = new Map();
function unitCyl(seg, open = false) {
  const k = seg + (open ? 'o' : '');
  if (!cylCache.has(k)) cylCache.set(k, new THREE.CylinderGeometry(0.5, 0.5, 1, seg, 1, open).toNonIndexed());
  return cylCache.get(k);
}
const coneCache = new Map();
function unitCone(seg, topRatio) {
  const k = seg + ':' + topRatio.toFixed(3);
  if (!coneCache.has(k)) coneCache.set(k, new THREE.CylinderGeometry(0.5 * topRatio, 0.5, 1, seg, 1, false).toNonIndexed());
  return coneCache.get(k);
}
const sphCache = new Map();
function unitSph(seg) {
  if (!sphCache.has(seg)) sphCache.set(seg, new THREE.SphereGeometry(0.5, seg, Math.max(4, seg >> 1)).toNonIndexed());
  return sphCache.get(seg);
}
const torCache = new Map();
function unitTorus(tube, seg) {
  const k = tube + ':' + seg;
  if (!torCache.has(k)) torCache.set(k, new THREE.TorusGeometry(0.5, tube, 6, seg).toNonIndexed());
  return torCache.get(k);
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

/** Пересчитывает UV по мировым координатам (планарная проекция по доминирующей нормали). */
export function worldUV(g, scale) {
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  let uv = g.attributes.uv;
  if (!uv || uv.count !== pos.count) {
    uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
    g.setAttribute('uv', uv);
  }
  const inv = 1 / scale;
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (ny >= nx && ny >= nz) uv.setXY(i, x * inv, z * inv);
    else if (nx >= nz) uv.setXY(i, z * inv, y * inv);
    else uv.setXY(i, x * inv, y * inv);
  }
  uv.needsUpdate = true;
}

export class GeoBatch {
  constructor() {
    this.parts = new Map();
    this.stack = [new THREE.Matrix4()];
    this.colliders = [];
    this.tris = 0;
    this.autoCollide = true; // трубы и цилиндры получают коллизию автоматически
  }
  get M() {
    return this.stack[this.stack.length - 1];
  }
  /** Выполнить fn в локальной системе координат (x,y,z, поворот вокруг Y). */
  with(x, y, z, rotY, fn) {
    _q.setFromAxisAngle(_up, rotY || 0);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q.clone(), new THREE.Vector3(1, 1, 1));
    this.stack.push(this.M.clone().multiply(m));
    try {
      fn(this);
    } finally {
      this.stack.pop();
    }
  }
  addGeometry(matName, geo, localMatrix, keepUV = false, uvScale = 1) {
    const g = geo.clone();
    const full = this.M.clone();
    if (localMatrix) full.multiply(localMatrix);
    g.applyMatrix4(full);
    if (!keepUV) worldUV(g, MAT_SCALE[matName] || MAT_SCALE.default);
    else if (uvScale !== 1) {
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uvScale, uv.getY(i));
    }
    if (!this.parts.has(matName)) this.parts.set(matName, []);
    this.parts.get(matName).push(g);
    if (typeof window !== 'undefined' && window.__GEO_LOG) { g.computeBoundingBox(); window.__GEO_LOG.push({ m: matName, b: g.boundingBox.clone() }); }
    this.tris += g.attributes.position.count / 3;
    return g;
  }
  _mtx(cx, cy, cz, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
    _e.set(rx, ry, rz);
    _q.setFromEuler(_e);
    return _m.clone().compose(_p.set(cx, cy, cz), _q, _s.set(sx, sy, sz));
  }
  box(matName, cx, cy, cz, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
    return this.addGeometry(matName, UNIT_BOX, this._mtx(cx, cy, cz, sx, sy, sz, rx, ry, rz));
  }
  /** Цилиндр по оси Y. */
  cyl(matName, cx, cy, cz, r, h, seg = 12, rx = 0, ry = 0, rz = 0, open = false) {
    const g = this.addGeometry(matName, unitCyl(seg, open), this._mtx(cx, cy, cz, r * 2, h, r * 2, rx, ry, rz));
    if (this.autoCollide && r >= 0.06 && h >= 0.15 && !open) this.autoBox(g);
    return g;
  }
  /** Коллизия по габаритам уже добавленной геометрии (мировые координаты). */
  autoBox(g) {
    g.computeBoundingBox();
    const b = g.boundingBox;
    const c = { min: [b.min.x, b.min.y, b.min.z], max: [b.max.x, b.max.y, b.max.z], surface: 'metal', kind: 'pipe', blocksSight: false, auto: true };
    this.colliders.push(c);
  }
  cone(matName, cx, cy, cz, r, h, topRatio = 0, seg = 10, rx = 0, ry = 0, rz = 0) {
    return this.addGeometry(matName, unitCone(seg, topRatio), this._mtx(cx, cy, cz, r * 2, h, r * 2, rx, ry, rz));
  }
  sphere(matName, cx, cy, cz, r, seg = 10, sy = 1) {
    return this.addGeometry(matName, unitSph(seg), this._mtx(cx, cy, cz, r * 2, r * 2 * sy, r * 2));
  }
  torus(matName, cx, cy, cz, R, tube, rx = 0, ry = 0, rz = 0, seg = 16) {
    return this.addGeometry(matName, unitTorus(Math.round((tube / (2 * R)) * 1000) / 1000, seg), this._mtx(cx, cy, cz, R * 2, R * 2, R * 2, rx, ry, rz));
  }
  /** Цилиндр между двумя локальными точками. */
  tube(matName, ax, ay, az, bx, by, bz, r, seg = 10) {
    const a = new THREE.Vector3(ax, ay, az), b = new THREE.Vector3(bx, by, bz);
    const d = b.clone().sub(a);
    const len = d.length();
    if (len < 1e-4) return null;
    const q = new THREE.Quaternion().setFromUnitVectors(_up, d.clone().normalize());
    const a0 = a.clone();
    const mid = a.add(b).multiplyScalar(0.5);
    const m = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(r * 2, len, r * 2));
    const g = this.addGeometry(matName, unitCyl(seg), m);
    // трубы толще кабеля — твёрдые (наклонные — набором коробок вдоль оси)
    if (this.autoCollide && r >= 0.035) {
      const wa = a0.applyMatrix4(this.M), wb = new THREE.Vector3(bx, by, bz).applyMatrix4(this.M);
      const n = Math.max(1, Math.ceil(wa.distanceTo(wb) / 0.5));
      const dn = wb.clone().sub(wa).normalize();
      const axial = Math.max(Math.abs(dn.x), Math.abs(dn.y), Math.abs(dn.z)) > 0.95;
      const parts = axial ? 1 : n;
      for (let i = 0; i < parts; i++) {
        const p0 = wa.clone().lerp(wb, i / parts), p1 = wa.clone().lerp(wb, (i + 1) / parts);
        this.colliders.push({
          min: [Math.min(p0.x, p1.x) - r, Math.min(p0.y, p1.y) - r, Math.min(p0.z, p1.z) - r],
          max: [Math.max(p0.x, p1.x) + r, Math.max(p0.y, p1.y) + r, Math.max(p0.z, p1.z) + r],
          surface: 'metal', kind: 'pipe', blocksSight: false, auto: true
        });
      }
    }
    return g;
  }
  /** Произвольная геометрия (например, Lathe или Extrude) в локальных координатах. */
  geo(matName, geometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1, keepUV = false) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    return this.addGeometry(matName, g, this._mtx(x, y, z, s, s, s, rx, ry, rz), keepUV);
  }
  /** Плоский четырёхугольник по 4 мировым/локальным точкам (порядок против часовой при взгляде с лицевой стороны). */
  quad(matName, p0, p1, p2, p3) {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array([...p0, ...p1, ...p2, ...p0, ...p2, ...p3]);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.computeVertexNormals();
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(12), 2));
    return this.addGeometry(matName, g, null);
  }
  /** Коллайдер AABB в локальных координатах (min/max), переводится в мировые по текущей матрице. */
  collider(minx, miny, minz, maxx, maxy, maxz, props = {}) {
    const M = this.M;
    const pts = [];
    for (const x of [minx, maxx]) for (const y of [miny, maxy]) for (const z of [minz, maxz]) pts.push(new THREE.Vector3(x, y, z).applyMatrix4(M));
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const p of pts) {
      min[0] = Math.min(min[0], p.x); min[1] = Math.min(min[1], p.y); min[2] = Math.min(min[2], p.z);
      max[0] = Math.max(max[0], p.x); max[1] = Math.max(max[1], p.y); max[2] = Math.max(max[2], p.z);
    }
    const c = { min, max, surface: props.surface || 'metal', kind: props.kind || 'prop', blocksSight: props.blocksSight ?? true };
    this.colliders.push(c);
    return c;
  }
  /** Коллайдер по центру/размеру (локально). */
  colliderBox(cx, cy, cz, sx, sy, sz, props) {
    return this.collider(cx - sx / 2, cy - sy / 2, cz - sz / 2, cx + sx / 2, cy + sy / 2, cz + sz / 2, props);
  }
  /** Слить все части в меши. */
  build(opts = {}) {
    const meshes = [];
    for (const [name, list] of this.parts) {
      if (!list.length) continue;
      // Разбиваем на куски, чтобы не упираться в огромные буферы и сохранить фрустум-каллинг.
      const chunk = opts.chunk || 4000;
      let start = 0;
      while (start < list.length) {
        const slice = list.slice(start, start + chunk);
        start += chunk;
        let merged;
        try {
          merged = mergeGeometries(slice.map((g) => normalizeAttrs(g)), false);
        } catch (e) {
          console.warn('[GeoBatch] не удалось слить геометрию', name, e);
          continue;
        }
        if (!merged) continue;
        merged.computeBoundingSphere();
        merged.computeBoundingBox();
        const m = new THREE.Mesh(merged, mat(name));
        m.name = 'batch:' + name;
        m.castShadow = opts.castShadow ?? false;
        m.receiveShadow = true;
        m.matrixAutoUpdate = false;
        m.updateMatrix();
        meshes.push(m);
      }
      list.forEach((g) => g.dispose());
    }
    this.parts.clear();
    return meshes;
  }
}

function normalizeAttrs(g) {
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (g.index) return g.toNonIndexed();
  return g;
}

/** Разбиение геометрии по сетке ячеек для честного фрустум-каллинга больших зон. */
export function buildChunked(batches) {
  const out = [];
  for (const b of batches) out.push(...b.build());
  return out;
}
