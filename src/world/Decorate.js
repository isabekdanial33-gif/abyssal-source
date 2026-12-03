// Дополнительное наполнение каждой зоны после её постройки:
//  • трещины в бетоне (стены и пол) — процедурные, с картой нормалей, края ловят луч фонаря;
//  • припасы: еда и вода (часть заражена), разложенные у стен в разных комнатах.
import * as THREE from 'three';
import { ZoneBuilder, CELL } from './ZoneBuilder.js';
import { DIRS, DIR_KEYS } from './gridParse.js';
import { registerMaterial } from './materials.js';
import { makeRng, hashStr } from '../core/utils.js';

const proto = ZoneBuilder.prototype;
const crackMats = new Map();

/** Текстура трещины: ветвящиеся ломаные линии, сколы, пыль. Возвращает { map, normalMap }. */
function crackTextures(seed) {
  const S = 512;
  const rng = makeRng(seed * 7919 + 13);
  const col = document.createElement('canvas');
  col.width = col.height = S;
  const hc = document.createElement('canvas');
  hc.width = hc.height = S;
  const c = col.getContext('2d'), h = hc.getContext('2d');
  h.fillStyle = '#808080';
  h.fillRect(0, 0, S, S);
  const lines = [];
  // ствол трещины и ветви — случайное блуждание с затуханием толщины
  const grow = (x, y, ang, w, len, depth) => {
    const pts = [[x, y, w]];
    const base = ang;
    for (let i = 0; i < len; i++) {
      // рваный зигзаг: резкие изломы, но общее направление сохраняется
      ang = base + (ang - base) * 0.6 + (rng() - 0.5) * 1.5;
      const step = 3 + rng() * 6;
      x += Math.cos(ang) * step;
      y += Math.sin(ang) * step;
      const t = i / len;
      pts.push([x, y, w * (1 - t * 0.85) * (0.6 + rng() * 0.8)]);
      if (x < 8 || y < 8 || x > S - 8 || y > S - 8) break;
      if (depth < 4 && rng() < 0.09) grow(x, y, ang + (rng() < 0.5 ? -1 : 1) * (0.4 + rng() * 1.1), w * 0.5, Math.floor(len * (0.25 + rng() * 0.45)), depth + 1);
    }
    lines.push({ pts, w });
  };
  const n = 1 + Math.floor(rng() * 2);
  for (let k = 0; k < n; k++) grow(S * (0.3 + rng() * 0.4), S * (0.3 + rng() * 0.4), rng() * Math.PI * 2, 2.2 + rng() * 2, 40 + Math.floor(rng() * 40), 0);
  // волосяные трещинки
  for (let k = 0; k < 4; k++) grow(S * (0.2 + rng() * 0.6), S * (0.2 + rng() * 0.6), rng() * Math.PI * 2, 0.8, 12 + Math.floor(rng() * 14), 3);
  // пыль/скол вокруг трещин
  c.clearRect(0, 0, S, S);
  for (const L of lines) {
    for (const [px, py] of L.pts) {
      if (rng() < 0.35) {
        const r = 4 + rng() * 10 * L.w;
        const grd = c.createRadialGradient(px, py, 0, px, py, r);
        grd.addColorStop(0, 'rgba(40,36,30,0.35)');
        grd.addColorStop(1, 'rgba(40,36,30,0)');
        c.fillStyle = grd;
        c.fillRect(px - r, py - r, r * 2, r * 2);
      }
    }
  }
  const strokeVar = (ctx, L, k, style) => {
    ctx.strokeStyle = style;
    ctx.lineCap = ctx.lineJoin = 'round';
    for (let i = 1; i < L.pts.length; i++) {
      const [x0, y0, w0] = L.pts[i - 1], [x1, y1, w1] = L.pts[i];
      ctx.lineWidth = Math.max(0.6, ((w0 + w1) / 2) * k);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
  };
  for (const L of lines) {
    strokeVar(c, L, 2.4, 'rgba(165,160,150,0.28)'); // светлая кромка скола
    strokeVar(c, L, 1.0, 'rgba(8,7,6,0.95)'); // тёмная щель
    strokeVar(h, L, 2.8, '#606060');
    strokeVar(h, L, 1.0, '#0c0c0c');
  }
  // карта нормалей по высоте
  const hd = h.getImageData(0, 0, S, S).data;
  const nc = document.createElement('canvas');
  nc.width = nc.height = S;
  const nctx = nc.getContext('2d');
  const out = nctx.createImageData(S, S);
  const H = (x, y) => hd[((Math.min(S - 1, Math.max(0, y)) * S + Math.min(S - 1, Math.max(0, x))) * 4)] / 255;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * 4, dy = (H(x, y + 1) - H(x, y - 1)) * 4;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * S + x) * 4;
      out.data[i] = ((-dx / l) * 0.5 + 0.5) * 255;
      out.data[i + 1] = ((dy / l) * 0.5 + 0.5) * 255;
      out.data[i + 2] = ((1 / l) * 0.5 + 0.5) * 255;
      out.data[i + 3] = 255;
    }
  nctx.putImageData(out, 0, 0);
  const map = new THREE.CanvasTexture(col);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const normalMap = new THREE.CanvasTexture(nc);
  return { map, normalMap };
}

function crackMat(seed) {
  const key = 'crack_' + seed;
  if (!crackMats.has(key)) {
    const t = crackTextures(seed);
    const m = new THREE.MeshStandardMaterial({
      map: t.map, normalMap: t.normalMap, normalScale: new THREE.Vector2(1.6, 1.6), transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, roughness: 0.92, metalness: 0
    });
    registerMaterial(key, m);
    crackMats.set(key, m);
  }
  return key;
}

const SUPPLY_TABLE = [
  ['ration', 2], ['canned', 2.2], ['canned_bad', 1.1], ['water', 2.3], ['water_dirty', 1.4], ['chocolate', 1.4]
];

/** Вызывается после def.build(): трещины и припасы. */
proto.decorateExtra = function () {
  const def = this.def;
  if (def.id === 'M') return;
  const rng = makeRng(hashStr('extra:' + def.id));
  const g = this.grid;
  const cells = g.cells.filter((c) => c.walk && c.kind !== 'door' && c.kind !== 'stairs');
  // ---------- трещины ----------
  const cracks = def.cracks ?? 1;
  if (cracks > 0) {
    let placed = 0;
    for (const cell of cells) {
      for (const side of DIR_KEYS) {
        const nb = g.at(cell.c + DIRS[side].dc, cell.r + DIRS[side].dr);
        if (!nb || nb.walk || nb.kind === 'void' || nb.kind === 'glass') continue;
        if (rng() > 0.28 * cracks) continue;
        const key = crackMat(1 + Math.floor(rng() * 8));
        const w = 0.8 + rng() * 2.2;
        const hgt = w * (0.6 + rng() * 0.5);
        const y = 0.2 + rng() * Math.max(0.2, Math.min(cell.ceil, 3.2) - hgt - 0.3);
        const p = this.wallPoint(cell.c, cell.r, side, (rng() - 0.5) * (CELL - w * 0.6), 0, 0);
        const B = this.batchAt(p.x, p.z);
        const geo = new THREE.PlaneGeometry(w, hgt).toNonIndexed();
        B.with(p.x, this.cellCenter(cell.c, cell.r).y, p.z, ZoneBuilder.faceFrom(side), (b) =>
          b.addGeometry(key, geo, new THREE.Matrix4().compose(new THREE.Vector3(0, y + hgt / 2, 0.016), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (rng() - 0.5) * 0.8), new THREE.Vector3(1, 1, 1)), true));
        placed++;
        (window.__CRACKS ||= []).push({ zone: def.id, c: cell.c, r: cell.r, side, y, w });
      }
      // трещины в полу
      if (cell.kind === 'floor' && rng() < 0.09 * cracks) {
        const key = crackMat(1 + Math.floor(rng() * 8));
        const s = 0.9 + rng() * 1.6;
        const p = this.at(cell.c, cell.r, 0.25 + rng() * 0.5, 0.25 + rng() * 0.5, 0);
        this.batchAt(p.x, p.z).with(p.x, p.y + 0.011, p.z, rng() * Math.PI * 2, (b) => b.addGeometry(key, new THREE.PlaneGeometry(s, s).rotateX(-Math.PI / 2).toNonIndexed(), null, true));
        placed++;
      }
    }
    this.crackCount = placed;
  }
  // ---------- припасы ----------
  if (def.supplies === false) return;
  const free = cells.filter((c) => c.kind === 'floor' && !c.hide);
  const n = Math.min(8, 2 + Math.floor(free.length / 45));
  const total = SUPPLY_TABLE.reduce((a, [, w]) => a + w, 0);
  const used = new Set();
  for (let i = 0; i < n && free.length; i++) {
    let cell = null;
    for (let k = 0; k < 20; k++) {
      const c = free[Math.floor(rng() * free.length)];
      const key = c.c + ',' + c.r;
      // не кучей: не ближе 4 клеток к другим припасам
      if ([...used].some((u) => {
        const [uc, ur] = u.split(',').map(Number);
        return Math.abs(uc - c.c) + Math.abs(ur - c.r) < 4;
      })) continue;
      cell = c;
      used.add(key);
      break;
    }
    if (!cell) continue;
    // у стены, если есть
    const side = DIR_KEYS.find((s) => {
      const nb = g.at(cell.c + DIRS[s].dc, cell.r + DIRS[s].dr);
      return nb && !nb.walk && nb.kind !== 'void';
    });
    let r = rng() * total, item = SUPPLY_TABLE[0][0];
    for (const [id, w] of SUPPLY_TABLE) {
      if ((r -= w) <= 0) {
        item = id;
        break;
      }
    }
    try {
      this.pickup(item, cell.c, cell.r, { side, off: 0.35, along: (rng() - 0.5) * 1.2, y: 0.03, rot: rng() * 6.28, id: `${def.id}:sup${i}` });
    } catch (e) {
      console.warn('[Decorate] припасы', e);
    }
  }
};
