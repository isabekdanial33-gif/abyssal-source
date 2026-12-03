// Процедурные PBR-текстуры (цвет, нормали, шероховатость), бесшовные.
// Генерируются один раз при запуске; размер зависит от качества графики.
import * as THREE from 'three';
import { clamp, lerp, hashStr, yieldFrame } from '../core/utils.js';

// --- быстрый периодический шум с раздельными периодами по осям ---
function h2(x, y, s) {
  let h = (x * 374761393 + y * 668265263 + s * 1013904223) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function pn(u, v, px, py, s) {
  const x = u * px, y = v * py;
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const x0 = ((xi % px) + px) % px, y0 = ((yi % py) + py) % py;
  const x1 = (x0 + 1) % px, y1 = (y0 + 1) % py;
  const sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
  const a = h2(x0, y0, s), b = h2(x1, y0, s), c = h2(x0, y1, s), d = h2(x1, y1, s);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function fbm(u, v, p, oct, s, py = p) {
  let a = 0.5, sum = 0, n = 0, fx = p, fy = py;
  for (let i = 0; i < oct; i++) {
    sum += a * pn(u, v, fx, fy, s + i * 31);
    n += a;
    a *= 0.5;
    fx *= 2;
    fy *= 2;
  }
  return sum / n;
}
const ridged = (u, v, p, oct, s) => 1 - Math.abs(fbm(u, v, p, oct, s) * 2 - 1);
// Ячеистый шум (для гравия/камней), периодический.
function cell(u, v, p, s) {
  const x = u * p, y = v * p;
  const xi = Math.floor(x), yi = Math.floor(y);
  let d1 = 9, d2 = 9;
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const cx = xi + i, cy = yi + j;
      const wx = ((cx % p) + p) % p, wy = ((cy % p) + p) % p;
      const fx = cx + h2(wx, wy, s), fy = cy + h2(wx, wy, s + 7);
      const d = (fx - x) * (fx - x) + (fy - y) * (fy - y);
      if (d < d1) {
        d2 = d1;
        d1 = d;
      } else if (d < d2) d2 = d;
    }
  return [Math.sqrt(d1), Math.sqrt(d2)];
}

// Рецепт: (u, v, out) => заполняет out.r,g,b (0..1), out.h (высота 0..1), out.rough (0..1), out.a
const RECIPES = {
  concrete: { normal: 2.2, fn(u, v, o) {
    const n = fbm(u, v, 4, 5, 11);
    const fine = pn(u, v, 96, 96, 3);
    const blot = fbm(u, v, 3, 3, 21);
    const streak = fbm(u, v, 24, 2, 41, 2);
    const pit = pn(u, v, 140, 140, 9) > 0.9 ? 1 : 0;
    let b = 0.42 + 0.16 * (n - 0.5) + 0.05 * (fine - 0.5);
    b -= Math.max(0, blot - 0.58) * 0.5;
    b -= Math.max(0, streak - 0.62) * 0.35 * (0.5 + v * 0.5);
    b -= pit * 0.12;
    o.r = b * 0.98; o.g = b * 0.97; o.b = b * 0.93;
    o.h = n * 0.7 + fine * 0.2 - pit * 0.4;
    o.rough = 0.88 - Math.max(0, streak - 0.6) * 0.6;
  } },
  concreteFloor: { normal: 2.5, fn(u, v, o) {
    const n = fbm(u, v, 3, 5, 51);
    const crack = ridged(u, v, 3, 4, 61);
    const oil = fbm(u, v, 2, 3, 71);
    const fine = pn(u, v, 128, 128, 5);
    let b = 0.33 + 0.14 * (n - 0.5) + 0.05 * (fine - 0.5);
    const c = crack > 0.965 ? 1 : 0;
    b -= c * 0.14;
    const oilM = Math.max(0, oil - 0.6) * 1.6;
    b *= 1 - oilM * 0.45;
    o.r = b; o.g = b * 0.98; o.b = b * 0.95;
    o.h = n * 0.5 + fine * 0.3 - c * 0.5;
    o.rough = clamp(0.9 - oilM * 0.6, 0.2, 1);
  } },
  metalPanel: { normal: 2.0, fn(u, v, o) {
    const pu = (u * 2) % 1, pv = (v * 2) % 1;
    const seam = pu < 0.012 || pu > 0.988 || pv < 0.012 || pv > 0.988 ? 1 : 0;
    const rv = (x, y) => Math.hypot(pu - x, pv - y) < 0.016;
    const rivet = rv(0.05, 0.05) || rv(0.95, 0.05) || rv(0.05, 0.95) || rv(0.95, 0.95) || rv(0.5, 0.05) || rv(0.5, 0.95) ? 1 : 0;
    const chip = fbm(u, v, 6, 4, 81);
    const edge = Math.min(pu, 1 - pu, pv, 1 - pv);
    const chipM = chip + (edge < 0.05 ? 0.1 : 0) > 0.74 ? 1 : 0;
    const scratch = pn(u, v, 220, 6, 91) > 0.82 && pn(u, v, 4, 4, 92) > 0.5 ? 1 : 0;
    const dirt = fbm(u, v, 3, 3, 93);
    const streak = fbm(u, v, 32, 2, 94, 2) * (1 - pv);
    let r = 0.27, g = 0.31, b = 0.30; // окрашенный металл
    if (chipM) { r = 0.24; g = 0.17; b = 0.12; }
    if (scratch && !chipM) { r += 0.12; g += 0.12; b += 0.12; }
    const d = 1 - Math.max(0, dirt - 0.5) * 0.6 - Math.max(0, streak - 0.55) * 0.5;
    o.r = r * d * (1 - seam * 0.6); o.g = g * d * (1 - seam * 0.6); o.b = b * d * (1 - seam * 0.6);
    o.h = 0.5 - seam * 0.5 + rivet * 0.5 - chipM * 0.1;
    o.rough = chipM ? 0.9 : scratch ? 0.35 : 0.55;
  } },
  rust: { normal: 2.6, fn(u, v, o) {
    const n = fbm(u, v, 4, 6, 101);
    const n2 = fbm(u, v, 9, 4, 111);
    const pit = pn(u, v, 120, 120, 7) > 0.88 ? 1 : 0;
    const t = n * 0.7 + n2 * 0.3;
    o.r = lerp(0.18, 0.46, t) - pit * 0.1;
    o.g = lerp(0.09, 0.22, t * t) - pit * 0.05;
    o.b = lerp(0.05, 0.1, t) - pit * 0.02;
    o.h = t - pit * 0.3;
    o.rough = 0.92;
  } },
  metalFloor: { normal: 2.4, fn(u, v, o) {
    // Рифлёный лист (чечевица)
    const gu = u * 16, gv = v * 16;
    const cu = gu - Math.floor(gu) - 0.5, cv = gv - Math.floor(gv) - 0.5;
    const alt = (Math.floor(gu) + Math.floor(gv)) % 2 === 0;
    const a = alt ? cu * 0.7 + cv * 0.7 : cu * 0.7 - cv * 0.7;
    const b2 = alt ? -cu * 0.7 + cv * 0.7 : cu * 0.7 + cv * 0.7;
    const bump = Math.abs(a) < 0.28 && Math.abs(b2) < 0.07 ? 1 : 0;
    const wear = fbm(u, v, 4, 4, 121);
    const rust = fbm(u, v, 5, 4, 131);
    let c = 0.3 + (wear - 0.5) * 0.12 + bump * 0.06;
    let r = c, g = c, bl = c * 1.02;
    if (rust > 0.64) { r = 0.33; g = 0.18; bl = 0.1; }
    o.r = r; o.g = g; o.b = bl;
    o.h = 0.4 + bump * 0.5;
    o.rough = rust > 0.64 ? 0.9 : bump ? 0.35 : 0.6;
  } },
  grating: { normal: 3, alpha: true, fn(u, v, o) {
    const gu = (u * 12) % 1, gv = (v * 24) % 1;
    const barU = gu < 0.18, barV = gv < 0.22;
    const solid = barU || barV;
    const rust = fbm(u, v, 4, 3, 141);
    const c = 0.28 + (rust - 0.5) * 0.15;
    o.r = rust > 0.62 ? 0.32 : c; o.g = rust > 0.62 ? 0.18 : c; o.b = rust > 0.62 ? 0.1 : c * 1.03;
    o.h = barU ? 0.8 : barV ? 0.6 : 0;
    o.rough = 0.6;
    o.a = solid ? 1 : 0;
  } },
  tilesWhite: { normal: 1.8, fn(u, v, o) {
    const tu = (u * 8) % 1, tv = (v * 8) % 1;
    const grout = tu < 0.05 || tv < 0.05;
    const id = Math.floor(u * 8) + Math.floor(v * 8) * 8;
    const tileVar = h2(id, 3, 151) * 0.06;
    const dirt = fbm(u, v, 3, 4, 161);
    const mold = fbm(u, v, 6, 4, 171) * (1 - v) ;
    const crack = ridged(u, v, 4, 3, 181) > 0.975 && h2(id, 1, 5) > 0.7;
    let c = grout ? 0.32 : 0.78 - tileVar;
    c -= Math.max(0, dirt - 0.55) * 0.5;
    const m = Math.max(0, mold - 0.45) * 0.8;
    o.r = c - m * 0.25; o.g = c - m * 0.15; o.b = c * 0.97 - m * 0.3;
    if (crack) { o.r *= 0.5; o.g *= 0.5; o.b *= 0.5; }
    o.h = grout ? 0.1 : 0.7 - (crack ? 0.4 : 0);
    o.rough = grout ? 0.92 : 0.2 + dirt * 0.3;
  } },
  tilesStation: { normal: 1.6, fn(u, v, o) {
    const tu = (u * 4) % 1, tv = (v * 8) % 1;
    const grout = tu < 0.03 || tv < 0.06;
    const id = Math.floor(u * 4) + Math.floor(v * 8) * 4;
    const tv2 = h2(id, 9, 191) * 0.08;
    const dirt = fbm(u, v, 3, 4, 201);
    const streak = fbm(u, v, 24, 2, 211, 2);
    let r = 0.62 - tv2, g = 0.66 - tv2, b = 0.6 - tv2;
    if (grout) { r = g = b = 0.25; }
    const dd = Math.max(0, dirt - 0.5) * 0.6 + Math.max(0, streak - 0.6) * 0.5;
    o.r = r - dd; o.g = g - dd; o.b = b - dd * 1.1;
    o.h = grout ? 0.1 : 0.7;
    o.rough = grout ? 0.9 : 0.25;
  } },
  lino: { normal: 1.0, fn(u, v, o) {
    const n = fbm(u, v, 8, 4, 221);
    const sc = pn(u, v, 200, 8, 231) > 0.85 ? 1 : 0;
    const wear = fbm(u, v, 2, 3, 241);
    const c = 0.3 + (n - 0.5) * 0.1;
    o.r = c * 0.82 - sc * 0.05; o.g = c * 0.95 - sc * 0.05; o.b = c * 0.86 - sc * 0.05;
    const w = Math.max(0, wear - 0.6);
    o.r += w * 0.2; o.g += w * 0.18; o.b += w * 0.14;
    o.h = n * 0.3;
    o.rough = 0.55 + w;
  } },
  wood: { normal: 1.4, fn(u, v, o) {
    const warp = fbm(u, v, 3, 4, 251);
    const g = Math.sin((v + warp * 0.25) * Math.PI * 2 * 18) * 0.5 + 0.5;
    const fine = pn(u, v, 4, 256, 261);
    const plank = Math.floor(u * 4);
    const pv = h2(plank, 1, 271) * 0.08;
    const gap = (u * 4) % 1 < 0.015;
    const c = 0.32 + g * 0.1 + fine * 0.05 - pv;
    o.r = gap ? 0.08 : c; o.g = gap ? 0.05 : c * 0.68; o.b = gap ? 0.03 : c * 0.45;
    o.h = gap ? 0 : 0.5 + g * 0.2;
    o.rough = 0.7;
  } },
  rock: { normal: 3.4, fn(u, v, o) {
    const r = ridged(u, v, 3, 6, 281);
    const n = fbm(u, v, 5, 5, 291);
    const strata = Math.sin((v + n * 0.1) * Math.PI * 2 * 7) * 0.5 + 0.5;
    const min = pn(u, v, 64, 64, 301) > 0.92 ? 1 : 0;
    let c = 0.22 + r * 0.16 + strata * 0.05;
    o.r = c * 1.0 + min * 0.15; o.g = c * 0.94 + min * 0.18; o.b = c * 0.86 + min * 0.2;
    o.h = r * 0.7 + n * 0.3;
    o.rough = min ? 0.4 : 0.93;
  } },
  gravel: { normal: 3, fn(u, v, o) {
    const [d1, d2] = cell(u, v, 24, 311);
    const edge = d2 - d1;
    const id = h2(Math.floor(u * 24 + d1 * 3), Math.floor(v * 24), 9);
    const c = 0.2 + id * 0.15;
    o.r = c; o.g = c * 0.95; o.b = c * 0.9;
    o.h = clamp(edge * 2.5, 0, 1);
    o.rough = 0.95;
  } },
  organic: { normal: 2.8, fn(u, v, o) {
    const vein = ridged(u, v, 3, 5, 321);
    const vein2 = ridged(u, v, 7, 3, 331);
    const n = fbm(u, v, 5, 4, 341);
    const vv = Math.pow(Math.max(vein, vein2 * 0.9), 6);
    o.r = 0.08 + n * 0.08 + vv * 0.42; o.g = 0.03 + n * 0.03 + vv * 0.06; o.b = 0.05 + n * 0.04 + vv * 0.08;
    o.h = n * 0.5 + vv * 0.6;
    o.rough = 0.25 + (1 - vv) * 0.25;
  } },
  hazard: { normal: 0.6, size: 0.5, fn(u, v, o) {
    const s = ((u + v) * 4) % 1 < 0.5;
    const wear = fbm(u, v, 6, 4, 351);
    let r = s ? 0.75 : 0.05, g = s ? 0.55 : 0.05, b = s ? 0.05 : 0.05;
    if (wear > 0.62) { r = 0.3; g = 0.29; b = 0.28; }
    o.r = r; o.g = g; o.b = b; o.h = 0.5; o.rough = 0.6;
  } },
  labPanel: { normal: 1.2, fn(u, v, o) {
    const pu = (u * 2) % 1, pv = v % 1;
    const seam = pu < 0.006 || pu > 0.994 || pv < 0.004 || pv > 0.996 || Math.abs(pv - 0.35) < 0.004;
    const dirt = fbm(u, v, 3, 4, 361);
    const smear = fbm(u, v, 12, 3, 371, 3);
    let c = 0.68 - Math.max(0, dirt - 0.5) * 0.4 - Math.max(0, smear - 0.65) * 0.3;
    if (seam) c = 0.28;
    o.r = c * 0.97; o.g = c; o.b = c * 1.01;
    o.h = seam ? 0 : 0.6;
    o.rough = 0.4 + dirt * 0.2;
  } },
  fabric: { normal: 1.0, size: 0.5, fn(u, v, o) {
    const w = (Math.sin(u * Math.PI * 2 * 96) * Math.sin(v * Math.PI * 2 * 96)) * 0.5 + 0.5;
    const st = fbm(u, v, 3, 4, 381);
    const c = 0.35 + w * 0.06 - Math.max(0, st - 0.55) * 0.3;
    o.r = c; o.g = c * 0.97; o.b = c * 0.9;
    o.h = w; o.rough = 0.95;
  } },
  water: { normal: 1.6, fn(u, v, o) {
    const n = fbm(u, v, 4, 5, 421);
    const n2 = fbm(u, v, 9, 3, 431);
    o.r = 0.05; o.g = 0.07; o.b = 0.07;
    o.h = n * 0.7 + n2 * 0.3;
    o.rough = 0.05;
  } },
  plaster: { normal: 1.2, fn(u, v, o) {
    const n = fbm(u, v, 4, 5, 391);
    const stain = fbm(u, v, 2, 4, 401);
    const peel = fbm(u, v, 6, 4, 411) > 0.7;
    let c = 0.58 + (n - 0.5) * 0.08 - Math.max(0, stain - 0.55) * 0.5;
    if (peel) c -= 0.18;
    o.r = c; o.g = c * 0.96; o.b = c * 0.86;
    o.h = peel ? 0.2 : 0.6 + n * 0.1;
    o.rough = 0.85;
  } }
};

function makeCanvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

function generate(name, size) {
  const rec = RECIPES[name];
  const n = size * size;
  const col = new Uint8ClampedArray(n * 4);
  const rough = new Uint8ClampedArray(n * 4);
  const height = new Float32Array(n);
  const o = { r: 0, g: 0, b: 0, h: 0, rough: 0.8, a: 1 };
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      o.a = 1;
      rec.fn(u, v, o);
      const i = y * size + x;
      const k = i * 4;
      col[k] = clamp(o.r, 0, 1) * 255;
      col[k + 1] = clamp(o.g, 0, 1) * 255;
      col[k + 2] = clamp(o.b, 0, 1) * 255;
      col[k + 3] = rec.alpha ? (o.a > 0.5 ? 255 : 0) : 255;
      const rr = clamp(o.rough, 0.02, 1) * 255;
      rough[k] = rr;
      rough[k + 1] = rr;
      rough[k + 2] = rr;
      rough[k + 3] = 255;
      height[i] = o.h;
    }
  }
  // Нормали из карты высот (периодические разности).
  const nrm = new Uint8ClampedArray(n * 4);
  const s = rec.normal * (size / 256);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xl = (x - 1 + size) % size, xr = (x + 1) % size;
      const yu = (y - 1 + size) % size, yd = (y + 1) % size;
      const dx = (height[y * size + xr] - height[y * size + xl]) * s;
      const dy = (height[yd * size + x] - height[yu * size + x]) * s;
      let nx = -dx, ny = dy, nz = 1;
      const l = Math.hypot(nx, ny, nz);
      const k = (y * size + x) * 4;
      nrm[k] = (nx / l * 0.5 + 0.5) * 255;
      nrm[k + 1] = (ny / l * 0.5 + 0.5) * 255;
      nrm[k + 2] = (nz / l * 0.5 + 0.5) * 255;
      nrm[k + 3] = 255;
    }
  }
  const toTex = (data, srgb) => {
    const c = makeCanvas(size);
    c.getContext('2d').putImageData(new ImageData(data, size, size), 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 4;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    return t;
  };
  return { map: toTex(col, true), normalMap: toTex(nrm, false), roughnessMap: toTex(rough, false) };
}

export const TEXTURE_NAMES = Object.keys(RECIPES);

const cache = new Map();

/** Асинхронно генерирует все текстуры, отдавая управление между ними (для экрана загрузки). */
export async function generateAllTextures(quality = 'high', onProgress = () => {}) {
  const base = quality === 'low' ? 256 : quality === 'ultra' || quality === 'cinematic' ? 1024 : 512;
  const names = TEXTURE_NAMES;
  for (let i = 0; i < names.length; i++) {
    const name = names[i];
    if (!cache.has(name)) {
      const size = Math.max(128, Math.round(base * (RECIPES[name].size || 1)));
      cache.set(name, generate(name, size));
    }
    onProgress((i + 1) / names.length, name);
    await yieldFrame();
  }
  return cache;
}

export function getTex(name) {
  if (!cache.has(name)) cache.set(name, generate(name, 256));
  return cache.get(name);
}

// ---------- Текстуры табличек, экранов, декалей ----------
const signCache = new Map();

/**
 * Табличка/маркировка. lines: массив строк; style: 'industrial'|'warning'|'danger'|'info'|'section'|'paper'|'exit'
 */
export function signTexture(lines, style = 'industrial', w = 512, h = 256) {
  const key = style + '|' + w + 'x' + h + '|' + lines.join('\n');
  if (signCache.has(key)) return signCache.get(key);
  const c = makeCanvas(1);
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  const styles = {
    industrial: { bg: '#2d3a36', fg: '#e8e2cf', border: '#e8e2cf' },
    warning: { bg: '#d8a51e', fg: '#141414', border: '#141414', stripes: true },
    danger: { bg: '#8f1d16', fg: '#f3ece0', border: '#f3ece0' },
    info: { bg: '#1d3a5a', fg: '#eef3f8', border: '#eef3f8' },
    section: { bg: '#e6e1d2', fg: '#1a1a1a', border: '#1a1a1a' },
    paper: { bg: '#d9d2bf', fg: '#2a2620', border: null },
    exit: { bg: '#1c6b3a', fg: '#eafff0', border: '#eafff0' },
    dark: { bg: '#0d1012', fg: '#9fd3c7', border: '#3c5a52' },
    graffiti: { bg: null, fg: '#7a1410', border: null, hand: true }
  };
  const st = styles[style] || styles.industrial;
  if (st.bg) {
    g.fillStyle = st.bg;
    g.fillRect(0, 0, w, h);
  } else g.clearRect(0, 0, w, h);
  if (st.stripes) {
    g.save();
    g.beginPath();
    g.rect(0, 0, w, h * 0.16);
    g.rect(0, h * 0.84, w, h * 0.16);
    g.clip();
    for (let x = -h; x < w + h; x += 40) {
      g.fillStyle = '#141414';
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + 20, 0);
      g.lineTo(x + 20 - h, h);
      g.lineTo(x - h, h);
      g.fill();
    }
    g.restore();
  }
  if (st.border) {
    g.strokeStyle = st.border;
    g.lineWidth = Math.max(4, h * 0.03);
    g.strokeRect(h * 0.04, h * 0.04, w - h * 0.08, h - h * 0.08);
  }
  g.fillStyle = st.fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const n = lines.length;
  const avail = h * (st.stripes ? 0.6 : 0.8);
  for (let i = 0; i < n; i++) {
    const big = i === 0;
    let fs = Math.floor((avail / n) * (big ? 0.78 : 0.62));
    const font = st.hand ? '"Segoe Print", "Comic Sans MS", cursive' : 'Bahnschrift, "Arial Narrow", Arial, sans-serif';
    g.font = `${big ? 'bold ' : ''}${fs}px ${font}`;
    while (g.measureText(lines[i]).width > w * 0.9 && fs > 8) {
      fs -= 2;
      g.font = `${big ? 'bold ' : ''}${fs}px ${font}`;
    }
    const y = h / 2 + (i - (n - 1) / 2) * (avail / n);
    if (st.hand) {
      g.save();
      g.translate(w / 2, y);
      g.rotate((hashStr(lines[i]) % 7 - 3) * 0.01);
      g.fillText(lines[i], 0, 0);
      g.restore();
    } else g.fillText(lines[i], w / 2, y);
  }
  // износ
  const rnd = (s) => (hashStr(key + s) % 1000) / 1000;
  g.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(30,20,10,${0.05 + rnd(i) * 0.15})`;
    const x = rnd('x' + i) * w, y = rnd('y' + i) * h, r = 4 + rnd('r' + i) * h * 0.2;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  g.globalCompositeOperation = 'source-over';
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  signCache.set(key, t);
  return t;
}

/** Альфа-декали: кровь, потёки, гарь, лужи. */
const decalCache = new Map();
export function decalTexture(kind, seed = 1) {
  const key = kind + seed;
  if (decalCache.has(key)) return decalCache.get(key);
  const size = 256;
  const c = makeCanvas(size);
  const g = c.getContext('2d');
  const R = (i) => (hashStr(key + i) % 10000) / 10000;
  if (kind === 'blood' || kind === 'bloodDrag') {
    g.fillStyle = 'rgba(70,6,4,0.85)';
    if (kind === 'bloodDrag') {
      for (let i = 0; i < 26; i++) {
        const y = size * 0.5 + (R(i) - 0.5) * 50;
        g.globalAlpha = 0.2 + R('a' + i) * 0.5;
        g.fillRect(size * 0.08 + R('x' + i) * 20, y, size * (0.5 + R('w' + i) * 0.4), 2 + R('h' + i) * 6);
      }
    } else {
      for (let i = 0; i < 30; i++) {
        const a = R(i) * Math.PI * 2, d = Math.pow(R('d' + i), 2) * size * 0.4;
        g.globalAlpha = 0.5 + R('a' + i) * 0.5;
        g.beginPath();
        g.arc(size / 2 + Math.cos(a) * d, size / 2 + Math.sin(a) * d, 4 + R('r' + i) * (i < 5 ? 50 : 14), 0, Math.PI * 2);
        g.fill();
      }
    }
  } else if (kind === 'stain') {
    for (let i = 0; i < 20; i++) {
      g.fillStyle = `rgba(20,16,10,${0.08 + R(i) * 0.1})`;
      g.beginPath();
      g.arc(size / 2 + (R('x' + i) - 0.5) * size * 0.6, size / 2 + (R('y' + i) - 0.5) * size * 0.6, 20 + R('r' + i) * 60, 0, Math.PI * 2);
      g.fill();
    }
  } else if (kind === 'streak') {
    for (let i = 0; i < 18; i++) {
      const x = size * 0.2 + R(i) * size * 0.6;
      const grd = g.createLinearGradient(0, 0, 0, size);
      grd.addColorStop(0, 'rgba(60,30,12,0.55)');
      grd.addColorStop(1, 'rgba(60,30,12,0)');
      g.fillStyle = grd;
      g.fillRect(x, 0, 3 + R('w' + i) * 10, size * (0.4 + R('h' + i) * 0.6));
    }
  } else if (kind === 'scorch') {
    const grd = g.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
    grd.addColorStop(0, 'rgba(5,5,5,0.9)');
    grd.addColorStop(0.6, 'rgba(10,8,6,0.5)');
    grd.addColorStop(1, 'rgba(10,8,6,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
  } else if (kind === 'puddle') {
    g.fillStyle = 'rgba(255,255,255,1)';
    for (let i = 0; i < 14; i++) {
      g.beginPath();
      g.ellipse(size / 2 + (R('x' + i) - 0.5) * size * 0.5, size / 2 + (R('y' + i) - 0.5) * size * 0.5, 30 + R('r' + i) * 50, 20 + R('q' + i) * 40, R(i) * 3, 0, Math.PI * 2);
      g.fill();
    }
  } else if (kind === 'handprint') {
    g.fillStyle = 'rgba(70,8,5,0.8)';
    g.beginPath();
    g.ellipse(128, 150, 40, 50, 0, 0, Math.PI * 2);
    g.fill();
    for (let f = 0; f < 5; f++) {
      const a = -2.4 + f * 0.42;
      g.save();
      g.translate(128 + Math.cos(a) * 50, 150 + Math.sin(a) * 60);
      g.rotate(a + Math.PI / 2);
      g.beginPath();
      g.ellipse(0, -20, 9, f === 0 ? 22 : 34, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  } else if (kind === 'marks') {
    // отметки роста на дверном косяке
    g.strokeStyle = 'rgba(30,25,20,0.9)';
    g.fillStyle = 'rgba(30,25,20,0.9)';
    g.lineWidth = 3;
    g.font = '16px "Segoe Print", cursive';
    const labels = ['Маша, 3 г.', '4 года', '5 лет', '6 лет', '7 лет'];
    labels.forEach((l, i) => {
      const y = 230 - i * 42;
      g.beginPath();
      g.moveTo(20, y);
      g.lineTo(90, y);
      g.stroke();
      g.fillText(l, 100, y + 5);
    });
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  decalCache.set(key, t);
  return t;
}

/** Динамическая текстура экрана терминала. */
export function makeScreen(w = 512, h = 320) {
  const c = makeCanvas(1);
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const draw = (lines, opts = {}) => {
    const color = opts.color || '#8fe0c8';
    g.fillStyle = opts.bg || '#06110e';
    g.fillRect(0, 0, w, h);
    g.font = `${opts.size || 22}px Consolas, "Courier New", monospace`;
    g.fillStyle = color;
    g.textBaseline = 'top';
    lines.forEach((l, i) => g.fillText(l, 18, 16 + i * ((opts.size || 22) + 6)));
    // строки развёртки
    g.fillStyle = 'rgba(0,0,0,0.25)';
    for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1);
    const grd = g.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, w * 0.7);
    grd.addColorStop(0, 'rgba(0,0,0,0)');
    grd.addColorStop(1, 'rgba(0,0,0,0.6)');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    tex.needsUpdate = true;
  };
  return { canvas: c, ctx: g, texture: tex, draw };
}
