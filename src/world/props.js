// Процедурные модели окружения. Каждая функция рисует объект в локальных координатах GeoBatch:
// начало — в центре основания на полу, «лицевая» сторона смотрит в +Z, спина — к стене (−Z).
import * as THREE from 'three';
import { makeRng } from '../core/utils.js';

const PI = Math.PI;

export function pipe(B, ax, ay, az, bx, by, bz, r, m = 'rust', flangeEvery = 2.5) {
  B.tube(m, ax, ay, az, bx, by, bz, r, r > 0.2 ? 14 : 8);
  const a = new THREE.Vector3(ax, ay, az), b = new THREE.Vector3(bx, by, bz);
  const len = a.distanceTo(b);
  const n = Math.floor(len / flangeEvery);
  const d = b.clone().sub(a).normalize();
  for (let i = 1; i <= n; i++) {
    const t = (i * flangeEvery) / len;
    if (t >= 0.98) break;
    const p = a.clone().lerp(b, t);
    const p1 = p.clone().addScaledVector(d, -0.04), p2 = p.clone().addScaledVector(d, 0.04);
    B.tube('steel', p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, r * 1.35, 12);
  }
}

export function crate(B, s = 1, m = 'wood') {
  B.box(m, 0, s / 2, 0, s, s, s);
  const e = 0.06 * s;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) B.box('metalDark', (sx * (s - e)) / 2, s / 2, (sz * (s - e)) / 2, e, s + 0.01, e);
  B.box('metalDark', 0, s - e / 2, 0, s + 0.01, e, e);
  B.colliderBox(0, s / 2, 0, s, s, s, { surface: 'wood' });
}

export function barrel(B, m = 'metalRed') {
  B.cyl(m, 0, 0.45, 0, 0.3, 0.9, 14);
  B.torus('metalDark', 0, 0.25, 0, 0.305, 0.02, PI / 2, 0, 0);
  B.torus('metalDark', 0, 0.65, 0, 0.305, 0.02, PI / 2, 0, 0);
  B.cyl('metalDark', 0, 0.905, 0, 0.27, 0.01, 12);
  B.colliderBox(0, 0.45, 0, 0.6, 0.9, 0.6);
}

export function locker(B, m = 'metal') {
  B.box(m, 0, 0.98, 0, 0.62, 1.96, 0.52);
  B.box('metalDark', 0, 0.98, 0.262, 0.56, 1.88, 0.02);
  for (let i = 0; i < 5; i++) B.box('black', 0, 1.6 + i * 0.05, 0.274, 0.32, 0.018, 0.01);
  for (let i = 0; i < 5; i++) B.box('black', 0, 0.3 + i * 0.05, 0.274, 0.32, 0.018, 0.01);
  B.box('steel', 0.22, 1.0, 0.285, 0.03, 0.16, 0.03);
  B.colliderBox(0, 0.98, 0, 0.62, 1.96, 0.52);
}

export function shelf(B, w = 1.8, rngSeed = 1, m = 'metalDark', fill = 0.7) {
  const rng = makeRng(rngSeed);
  const d = 0.5, h = 2.1;
  for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) B.box(m, x, h / 2, z, 0.05, h, 0.05);
  for (let i = 0; i < 5; i++) {
    const y = 0.1 + i * 0.48;
    B.box(m, 0, y, 0, w, 0.03, d);
    if (i < 4) {
      let x = -w / 2 + 0.1;
      while (x < w / 2 - 0.25) {
        const bw = rng.range(0.18, 0.45);
        if (rng() < fill) {
          const bh = rng.range(0.12, 0.36), bd = rng.range(0.2, 0.42);
          B.box(rng() < 0.6 ? 'fabric' : rng() < 0.5 ? 'metal' : 'paper', x + bw / 2, y + bh / 2 + 0.015, rng.range(-0.04, 0.04), bw * 0.92, bh, bd);
        }
        x += bw + 0.03;
      }
    }
  }
  B.colliderBox(0, h / 2, 0, w + 0.06, h, d + 0.06);
}

export function desk(B, w = 1.4, m = 'wood') {
  B.box(m, 0, 0.74, 0, w, 0.04, 0.7);
  B.box('metalDark', -w / 2 + 0.25, 0.37, 0, 0.45, 0.72, 0.66);
  for (let i = 0; i < 3; i++) B.box('steel', -w / 2 + 0.25, 0.6 - i * 0.22, 0.335, 0.12, 0.02, 0.02);
  B.box('metalDark', w / 2 - 0.03, 0.37, 0, 0.04, 0.72, 0.66);
  B.colliderBox(0, 0.38, 0, w, 0.76, 0.7, { surface: 'wood' });
}

export function chair(B, m = 'metalDark', tipped = false) {
  B.with(0, 0, 0, 0, (B) => {
    if (tipped) {
      B.box('fabric', 0, 0.22, 0.1, 0.45, 0.45, 0.06, PI / 2);
      B.box('fabric', 0, 0.45, -0.1, 0.45, 0.06, 0.45);
      return;
    }
    B.box('fabric', 0, 0.46, 0, 0.45, 0.06, 0.45);
    B.box('fabric', 0, 0.75, -0.21, 0.45, 0.5, 0.04);
    for (const x of [-0.2, 0.2]) for (const z of [-0.2, 0.2]) B.box(m, x, 0.22, z, 0.03, 0.44, 0.03);
  });
}

export function bed(B, m = 'metal') {
  B.box(m, 0, 0.3, 0, 0.95, 0.06, 2.0);
  for (const x of [-0.45, 0.45]) for (const z of [-0.97, 0.97]) B.box(m, x, 0.2, z, 0.05, 0.4, 0.05);
  B.box(m, 0, 0.55, -0.98, 0.95, 0.5, 0.04);
  B.box('fabricBlue', 0, 0.42, 0.02, 0.9, 0.18, 1.92);
  B.box('fabric', 0, 0.56, -0.75, 0.6, 0.1, 0.32);
  B.box('fabricBlue', 0.05, 0.53, 0.35, 0.92, 0.04, 1.1, 0, 0.04, 0.02);
  B.colliderBox(0, 0.3, 0, 0.95, 0.6, 2.0, { surface: 'wood' });
}

export function table(B, w = 1.6, d = 0.9, m = 'wood') {
  B.box(m, 0, 0.75, 0, w, 0.05, d);
  for (const x of [-w / 2 + 0.06, w / 2 - 0.06]) for (const z of [-d / 2 + 0.06, d / 2 - 0.06]) B.box('metalDark', x, 0.37, z, 0.05, 0.74, 0.05);
  B.colliderBox(0, 0.38, 0, w, 0.78, d, { surface: 'wood' });
}

export function bench(B, w = 1.8) {
  B.box('wood', 0, 0.45, 0, w, 0.05, 0.38);
  for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) B.box('metalDark', x, 0.22, 0, 0.05, 0.44, 0.34);
  B.colliderBox(0, 0.24, 0, w, 0.48, 0.38, { surface: 'wood' });
}

export function counter(B, w = 2.4) {
  B.box('metal', 0, 0.44, 0, w, 0.88, 0.62);
  B.box('steel', 0, 0.9, 0.02, w + 0.02, 0.04, 0.66);
  for (let x = -w / 2 + 0.3; x < w / 2; x += 0.6) B.box('steel', x, 0.75, 0.315, 0.2, 0.02, 0.02);
  B.colliderBox(0, 0.46, 0, w, 0.92, 0.66);
}

export function stove(B) {
  B.box('steel', 0, 0.45, 0, 0.9, 0.9, 0.7);
  for (const x of [-0.2, 0.2]) for (const z of [-0.15, 0.15]) B.cyl('black', x, 0.91, z, 0.1, 0.02, 12);
  B.box('black', 0, 0.42, 0.352, 0.7, 0.4, 0.01);
  B.colliderBox(0, 0.45, 0, 0.9, 0.9, 0.7);
}

export function fridge(B) {
  B.box('labPanel', 0, 0.95, 0, 0.75, 1.9, 0.7);
  B.box('steel', 0.3, 1.2, 0.36, 0.03, 0.5, 0.03);
  B.box('black', 0, 1.35, 0.351, 0.73, 0.01, 0.01);
  B.colliderBox(0, 0.95, 0, 0.75, 1.9, 0.7);
}

export function sink(B) {
  B.box('labPanel', 0, 0.42, 0, 0.6, 0.84, 0.5);
  B.box('steel', 0, 0.86, 0.02, 0.56, 0.06, 0.44);
  B.box('black', 0, 0.87, 0.04, 0.44, 0.04, 0.3);
  B.tube('steel', 0, 0.88, -0.18, 0, 1.1, -0.18, 0.015);
  B.tube('steel', 0, 1.1, -0.18, 0, 1.1, -0.05, 0.015);
  B.colliderBox(0, 0.44, 0, 0.6, 0.88, 0.5);
}

export function showerHead(B) {
  B.tube('steel', 0, 1.0, -0.02, 0, 2.15, -0.02, 0.018);
  B.tube('steel', 0, 2.15, -0.02, 0, 2.15, 0.3, 0.018);
  B.cyl('steel', 0, 2.1, 0.3, 0.07, 0.06, 12);
  B.cyl('steel', 0.12, 1.2, 0.01, 0.04, 0.05, 10, PI / 2);
}

export function washer(B) {
  B.box('labPanel', 0, 0.43, 0, 0.6, 0.86, 0.6);
  B.cyl('black', 0, 0.45, 0.3, 0.2, 0.02, 18, PI / 2);
  B.torus('steel', 0, 0.45, 0.305, 0.21, 0.025, 0, 0, 0, 18);
  B.box('metalDark', 0, 0.8, 0.29, 0.5, 0.08, 0.02);
  B.colliderBox(0, 0.43, 0, 0.6, 0.86, 0.6);
}

export function medBed(B) {
  B.box('steel', 0, 0.75, 0, 0.8, 0.08, 1.95);
  B.box('fabric', 0, 0.82, 0, 0.75, 0.08, 1.85);
  B.box('fabric', 0, 0.95, -0.6, 0.75, 0.08, 0.6, -0.35);
  for (const x of [-0.35, 0.35]) for (const z of [-0.85, 0.85]) {
    B.box('steel', x, 0.37, z, 0.04, 0.74, 0.04);
    B.sphere('rubber', x, 0.05, z, 0.05, 8);
  }
  B.colliderBox(0, 0.42, 0, 0.8, 0.86, 1.95);
}

export function cabinet(B, w = 0.9, h = 1.8, m = 'labPanel', glass = true) {
  B.box(m, 0, h / 2, 0, w, h, 0.45);
  if (glass) {
    B.box('glassDirty', 0, h * 0.7, 0.23, w - 0.08, h * 0.5, 0.01);
    for (let i = 0; i < 3; i++) B.box(m, 0, h * 0.5 + i * h * 0.15, 0, w - 0.06, 0.02, 0.4);
    for (let i = 0; i < 6; i++) B.cyl('glass', -w / 2 + 0.15 + i * 0.12, h * 0.5 + 0.08, 0.02, 0.035, 0.14, 8);
  }
  B.box('metalDark', 0, h * 0.22, 0.23, w - 0.06, h * 0.38, 0.01);
  B.colliderBox(0, h / 2, 0, w, h, 0.46);
}

export function gymBench(B) {
  B.box('fabric', 0, 0.45, 0, 0.32, 0.08, 1.2);
  B.box('metalDark', 0, 0.22, 0.45, 0.06, 0.44, 0.06);
  B.box('metalDark', 0, 0.22, -0.45, 0.06, 0.44, 0.06);
  for (const x of [-0.45, 0.45]) B.box('metalDark', x, 0.8, -0.5, 0.05, 1.6, 0.05);
  B.tube('steel', -0.8, 1.15, -0.5, 0.8, 1.15, -0.5, 0.015);
  for (const x of [-0.65, 0.65]) B.cyl('rubber', x, 1.15, -0.5, 0.2, 0.05, 16, 0, 0, PI / 2);
  B.colliderBox(0, 0.4, -0.1, 1.0, 0.8, 1.4);
}

export function terminalDesk(B, opts = {}) {
  // Консоль со скошенной панелью. Экран добавляется отдельно (динамический).
  const w = opts.w || 1.2;
  B.box('metal', 0, 0.4, 0, w, 0.8, 0.7);
  B.box('metalDark', 0, 0.86, 0.05, w, 0.12, 0.6, -0.35);
  for (let i = 0; i < 8; i++) B.box(i % 3 ? 'black' : 'ledAmber', -w / 2 + 0.15 + i * (w - 0.3) / 7, 0.9, 0.22, 0.05, 0.02, 0.05, -0.35);
  B.box('metalDark', 0, 1.15, -0.25, w * 0.75, 0.5, 0.1);
  B.box('black', 0, 1.15, -0.199, w * 0.68, 0.42, 0.01);
  B.colliderBox(0, 0.6, 0, w, 1.2, 0.7);
  return { screen: { x: 0, y: 1.15, z: -0.193, w: w * 0.66, h: 0.4 } };
}

export function wallTerminal(B) {
  B.box('metalDark', 0, 1.4, 0.06, 0.6, 0.8, 0.12);
  B.box('black', 0, 1.48, 0.121, 0.48, 0.34, 0.01);
  for (let i = 0; i < 6; i++) B.box('steel', -0.18 + (i % 3) * 0.18, 1.18 - Math.floor(i / 3) * 0.08, 0.125, 0.12, 0.05, 0.02);
  return { screen: { x: 0, y: 1.48, z: 0.128, w: 0.46, h: 0.32 } };
}

export function generator(B) {
  B.box('metalDark', 0, 0.1, 0, 2.6, 0.2, 1.3);
  B.box('metalYellow', -0.2, 0.85, 0, 1.9, 1.3, 1.1);
  for (let i = 0; i < 9; i++) B.box('black', -0.95 + i * 0.12, 0.95, 0.556, 0.05, 0.7, 0.01);
  for (let i = 0; i < 9; i++) B.box('black', -0.95 + i * 0.12, 0.95, -0.556, 0.05, 0.7, 0.01);
  B.box('metalDark', 1.0, 0.75, 0, 0.5, 1.1, 0.9);
  B.box('black', 1.0, 0.95, 0.455, 0.36, 0.3, 0.01);
  B.cyl('rust', -0.8, 1.9, -0.3, 0.09, 0.9, 10);
  B.cyl('rust', -0.8, 2.37, -0.3, 0.12, 0.06, 10);
  B.cyl('metalRed', -0.6, 0.55, -0.85, 0.3, 1.4, 14, 0, 0, PI / 2);
  B.tube('rubber', 0.95, 0.4, 0.4, 1.5, 0.05, 0.9, 0.04);
  B.collider(-1.3, 0, -1.15, 1.3, 1.6, 0.65);
}

export function pump(B, m = 'metalBlue') {
  B.box('concreteDark', 0, 0.15, 0, 2.2, 0.3, 1.2);
  B.cyl(m, -0.45, 0.75, 0, 0.38, 1.1, 18, 0, 0, PI / 2);
  for (let i = 0; i < 6; i++) B.box('metalDark', -0.45 - 0.45 + i * 0.18, 0.75, 0, 0.03, 0.82, 0.82);
  B.sphere(m, 0.55, 0.75, 0, 0.45, 14, 0.9);
  B.cyl('steel', 0.1, 0.75, 0, 0.12, 0.3, 10, 0, 0, PI / 2);
  B.tube('rust', 0.55, 0.75, 0.4, 0.55, 0.75, 1.0, 0.18, 14);
  B.tube('rust', 0.55, 1.15, 0, 0.55, 2.6, 0, 0.18, 14);
  B.cyl('steel', 0.55, 1.25, 0, 0.25, 0.06, 14);
  B.cyl('steel', 0.55, 0.75, 0.48, 0.25, 0.06, 14, PI / 2);
  B.collider(-1.1, 0, -0.6, 1.1, 1.3, 0.6);
}

export function bigPump(B, s = 1) {
  B.cyl('concreteDark', 0, 0.4 * s, 0, 2.6 * s, 0.8 * s, 24);
  B.cyl('metalBlue', 0, 3 * s, 0, 1.8 * s, 4.4 * s, 28);
  for (let i = 0; i < 5; i++) B.torus('steel', 0, (1.2 + i * 0.9) * s, 0, 1.82 * s, 0.07 * s, PI / 2, 0, 0, 28);
  B.cyl('metalDark', 0, 5.6 * s, 0, 1.2 * s, 0.9 * s, 24);
  B.cyl('metalBlue', 0, 6.6 * s, 0, 0.8 * s, 1.2 * s, 20);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2;
    B.box('metalDark', Math.cos(a) * 1.9 * s, 0.9 * s, Math.sin(a) * 1.9 * s, 0.3 * s, 1.2 * s, 0.3 * s, 0, -a);
  }
  B.tube('rust', 1.6 * s, 2 * s, 0, 6 * s, 2 * s, 0, 0.8 * s, 20);
  B.collider(-2.6 * s, 0, -2.6 * s, 2.6 * s, 7.4 * s, 2.6 * s);
}

export function breakerPanel(B, w = 0.9, h = 1.2) {
  B.box('metal', 0, 1.3, 0.1, w, h, 0.2);
  B.box('metalDark', 0, 1.3, 0.205, w - 0.06, h - 0.06, 0.01);
  for (let i = 0; i < 4; i++) B.box('ledAmber', -w / 2 + 0.12 + i * 0.08, 1.3 + h / 2 - 0.08, 0.212, 0.03, 0.03, 0.01);
  B.box('steel', w / 2 - 0.07, 1.3, 0.22, 0.03, 0.14, 0.03);
}

export function electricalBox(B) {
  B.box('metalDark', 0, 1.5, 0.08, 0.45, 0.55, 0.16);
  B.box('hazard', 0, 1.5, 0.161, 0.2, 0.08, 0.005);
  B.tube('rubber', 0, 1.22, 0.08, 0, 0.0, 0.08, 0.025);
}

export function ventGrate(B, w = 0.8, h = 0.5) {
  B.box('metalDark', 0, 0, 0.02, w, h, 0.04);
  for (let i = 0; i < 7; i++) B.box('black', 0, -h / 2 + 0.06 + i * (h - 0.1) / 6, 0.045, w - 0.08, 0.025, 0.01);
}

export function cableTray(B, len, w = 0.45) {
  B.box('steel', 0, 0, 0, w, 0.03, len);
  B.box('steel', -w / 2, 0.05, 0, 0.02, 0.1, len);
  B.box('steel', w / 2, 0.05, 0, 0.02, 0.1, len);
  for (let i = 0; i < 4; i++) B.cyl(i % 2 ? 'rubber' : 'metalRed', -w / 2 + 0.08 + i * 0.1, 0.04, 0, 0.03, len, 6, PI / 2);
}

export function hangingCable(B, ax, ay, az, bx, by, bz, sag = 0.5, r = 0.025, seg = 6) {
  let prev = null;
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const p = [ax + (bx - ax) * t, ay + (by - ay) * t - Math.sin(t * PI) * sag, az + (bz - az) * t];
    if (prev) B.tube('rubber', prev[0], prev[1], prev[2], p[0], p[1], p[2], r, 6);
    prev = p;
  }
}

export function serverRack(B, seed = 1) {
  const rng = makeRng(seed);
  B.box('black', 0, 1.0, 0, 0.62, 2.0, 1.0);
  B.box('metalDark', 0, 1.0, 0.505, 0.6, 1.96, 0.01);
  for (let i = 0; i < 14; i++) {
    const y = 0.2 + i * 0.12;
    B.box('metal', 0, y, 0.51, 0.54, 0.09, 0.01);
    if (rng() < 0.75) B.box(rng() < 0.8 ? 'ledGreen' : rng() < 0.5 ? 'ledAmber' : 'ledRed', -0.22 + rng() * 0.1, y, 0.517, 0.015, 0.015, 0.005);
  }
  B.colliderBox(0, 1.0, 0, 0.62, 2.0, 1.0);
}

export function labBench(B, w = 2.2, seed = 3) {
  const rng = makeRng(seed);
  B.box('labPanel', 0, 0.45, 0, w, 0.9, 0.75);
  B.box('black', 0, 0.92, 0, w + 0.04, 0.04, 0.79);
  B.box('labPanel', 0, 1.6, -0.33, w, 0.04, 0.3);
  for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) B.box('steel', x, 1.25, -0.35, 0.04, 0.7, 0.04);
  let x = -w / 2 + 0.25;
  while (x < w / 2 - 0.2) {
    const t = rng();
    if (t < 0.3) {
      B.cyl('glass', x, 1.02, rng.range(-0.1, 0.2), 0.05, 0.16, 10);
    } else if (t < 0.55) {
      B.box('metal', x, 1.08, 0, 0.32, 0.28, 0.3);
      B.box('black', x, 1.1, 0.151, 0.18, 0.12, 0.01);
    } else if (t < 0.7) {
      B.box('metalDark', x, 0.95, 0.05, 0.25, 0.02, 0.2);
      B.box('metalDark', x, 1.1, -0.05, 0.05, 0.3, 0.05);
      B.cyl('black', x, 1.24, 0.03, 0.03, 0.14, 8, 0.5);
    } else {
      for (let k = 0; k < 4; k++) B.cyl('glassDirty', x - 0.1 + k * 0.06, 1.72, -0.33, 0.025, 0.2, 8);
    }
    x += rng.range(0.35, 0.6);
  }
  B.colliderBox(0, 0.47, 0, w, 0.94, 0.75);
}

export function resonatorBase(B) {
  B.cyl('metalDark', 0, 0.2, 0, 0.7, 0.4, 18);
  B.cyl('steel', 0, 0.8, 0, 0.12, 1.0, 12);
  B.torus('metal', 0, 1.6, 0, 0.62, 0.07, 0, 0, 0, 24);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * PI * 2;
    B.box('metalRed', Math.cos(a) * 0.62, 1.6 + Math.sin(a) * 0.62, 0, 0.1, 0.16, 0.16, 0, 0, a);
  }
  B.colliderBox(0, 1.1, 0, 1.4, 2.3, 0.4);
}

export function tracks(B, len, sleepers = 'concreteDark') {
  for (let z = -len / 2 + 0.3; z < len / 2; z += 0.75) B.box(sleepers, 0, 0.06, z, 2.4, 0.12, 0.25);
  for (const x of [-0.76, 0.76]) {
    B.box('steel', x, 0.2, 0, 0.07, 0.15, len);
    B.box('steel', x, 0.13, 0, 0.15, 0.02, len);
  }
}

export function wagon(B, len = 16, seed = 2, opts = {}) {
  // Вагон стоит на рельсах; пол на высоте 1.1 от головки рельса. Внутри можно ходить.
  const rng = makeRng(seed);
  const W = 2.8, H = 2.4, y0 = 1.1;
  const doorsZ = opts.doors || [-len / 4, len / 4];
  B.box('metalDark', 0, y0 - 0.05, 0, W, 0.1, len);
  B.box('lino', 0, y0 + 0.005, 0, W - 0.1, 0.01, len - 0.2);
  // рамы и тележки
  for (const z of [-len / 2 + 2.2, len / 2 - 2.2]) {
    B.box('black', 0, 0.55, z, 2.2, 0.5, 2.4);
    for (const x of [-0.76, 0.76]) for (const dz of [-0.8, 0.8]) B.cyl('steel', x, 0.4, z + dz, 0.38, 0.1, 16, 0, 0, PI / 2);
  }
  B.box('black', 0, 0.75, 0, 2.4, 0.3, len - 6);
  // боковые стенки с проёмами дверей и окнами
  for (const side of [-1, 1]) {
    const x = side * (W / 2 - 0.04);
    let z = -len / 2;
    const segs = [];
    const sorted = [...doorsZ].sort((a, b) => a - b);
    for (const dz of sorted) {
      segs.push([z, dz - 0.7]);
      z = dz + 0.7;
    }
    segs.push([z, len / 2]);
    for (const [a, b] of segs) {
      const l = b - a, c = (a + b) / 2;
      B.box('metalBlue', x, y0 + 0.45, c, 0.08, 0.9, l);
      B.box('metalBlue', x, y0 + H - 0.3, c, 0.08, 0.6, l);
      B.box('glassDirty', x, y0 + 1.35, c, 0.02, 0.9, l);
      for (let k = a + 1.3; k < b - 0.5; k += 1.6) B.box('metalDark', x, y0 + 1.35, k, 0.1, 0.9, 0.08);
      B.collider(x - 0.06, y0, a, x + 0.06, y0 + H, b, { surface: 'metal', blocksSight: false });
      // сиденья вдоль стен
      if (l > 2) {
        B.box('fabricBlue', x - side * 0.3, y0 + 0.45, c, 0.5, 0.1, l - 0.6);
        B.box('fabricBlue', x - side * 0.08, y0 + 0.75, c, 0.08, 0.5, l - 0.6);
        B.box('metalDark', x - side * 0.3, y0 + 0.2, c, 0.45, 0.4, l - 0.6);
        B.collider(x - side * 0.55 - 0.05, y0, a + 0.3, x + side * 0.02 + 0.05, y0 + 0.5, b - 0.3, { surface: 'wood' });
      }
    }
    for (const dz of sorted) {
      B.box('metalDark', x, y0 + H - 0.3, dz, 0.1, 0.6, 1.4);
      // приоткрытые створки
      B.box('metalBlue', x + side * 0.05, y0 + 1.05, dz - 0.95, 0.04, 2.0, 0.55);
      B.box('glassDirty', x + side * 0.08, y0 + 1.4, dz - 0.95, 0.01, 0.8, 0.4);
    }
  }
  // торцы и крыша
  B.box('metalBlue', 0, y0 + H / 2, -len / 2, W, H, 0.1);
  B.box('metalBlue', 0, y0 + H / 2, len / 2, W, H, 0.1);
  B.collider(-W / 2, y0, -len / 2 - 0.05, W / 2, y0 + H, -len / 2 + 0.05);
  B.collider(-W / 2, y0, len / 2 - 0.05, W / 2, y0 + H, len / 2 + 0.05);
  B.box('metalDark', 0, y0 + H + 0.05, 0, W, 0.1, len);
  B.box('labPanel', 0, y0 + H - 0.04, 0, W - 0.2, 0.02, len - 0.2);
  for (let z = -len / 2 + 1.5; z < len / 2; z += 3) {
    B.box('steel', -0.7, y0 + 1.95, z, 0.02, 0.02, 2.5);
    B.box('steel', 0.7, y0 + 1.95, z, 0.02, 0.02, 2.5);
    if (rng() < 0.3) B.tube('steel', 0.7, y0 + 1.95, z, 0.7, y0 + 1.55, z + rng.range(-0.3, 0.3), 0.01);
  }
  // пол вагона как коллайдер
  B.collider(-W / 2, y0 - 0.1, -len / 2, W / 2, y0, len / 2, { surface: 'metal' });
  B.collider(-W / 2, 0, -len / 2, W / 2, y0 - 0.1, len / 2, { surface: 'metal' });
}

export function turnstile(B) {
  B.box('steel', -0.35, 0.5, 0, 0.18, 1.0, 0.8);
  B.box('steel', 0.35, 0.5, 0, 0.18, 1.0, 0.8);
  B.box('black', -0.35, 1.01, 0.1, 0.12, 0.01, 0.2);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * PI * 2;
    B.tube('steel', -0.26, 0.85, 0, -0.26 + Math.cos(a) * 0.01 + 0.45, 0.85 + Math.sin(a) * 0.35, 0, 0.02);
  }
  B.collider(-0.45, 0, -0.4, -0.25, 1.0, 0.4);
  B.collider(0.25, 0, -0.4, 0.45, 1.0, 0.4);
}

export function column(B, h, w = 0.8, m = 'tilesStation') {
  B.box(m, 0, h / 2, 0, w, h, w);
  B.box('metalDark', 0, 0.1, 0, w + 0.04, 0.2, w + 0.04);
  B.box('metalDark', 0, h - 0.15, 0, w + 0.1, 0.3, w + 0.1);
  B.colliderBox(0, h / 2, 0, w, h, w, { surface: 'concrete' });
}

export function railing(B, len, h = 1.1, m = 'metalYellow', withCollider = true) {
  // вдоль оси X, длина len, центр в начале
  for (let x = -len / 2; x <= len / 2 + 0.01; x += Math.max(0.5, len / Math.max(1, Math.round(len / 1.0)))) B.box(m, x, h / 2, 0, 0.04, h, 0.04);
  B.box(m, 0, h, 0, len, 0.05, 0.05);
  B.box(m, 0, h * 0.55, 0, len, 0.035, 0.035);
  B.box(m, 0, 0.06, 0, len, 0.12, 0.012);
  if (withCollider) B.colliderBox(0, 0.75, 0, len, 1.5, 0.12, { kind: 'rail', blocksSight: false });
}

export function ladder(B, h) {
  for (const x of [-0.22, 0.22]) B.box('steel', x, h / 2, 0, 0.05, h, 0.05);
  for (let y = 0.3; y < h; y += 0.3) B.tube('steel', -0.22, y, 0, 0.22, y, 0, 0.018, 6);
}

export function valveWheel(B, r = 0.25) {
  B.torus('metalRed', 0, 0, 0, r, 0.025, 0, 0, 0, 20);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * PI * 2 + PI / 4;
    B.tube('metalRed', 0, 0, 0, Math.cos(a) * r, Math.sin(a) * r, 0, 0.015, 6);
  }
  B.cyl('steel', 0, 0, -0.08, 0.05, 0.18, 10, PI / 2);
}

export function boulder(B, s = 1, seed = 1, m = 'rock') {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const pos = g.attributes.position;
  const rng = makeRng(seed);
  const ph = [rng() * 10, rng() * 10, rng() * 10];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = 1 + 0.25 * Math.sin(x * 3 + ph[0]) * Math.cos(z * 2.6 + ph[1]) + 0.15 * Math.sin(y * 4 + ph[2]);
    pos.setXYZ(i, x * n, y * n * 0.7, z * n);
  }
  g.computeVertexNormals();
  B.geo(m, g, 0, s * 0.45, 0, 0, rng() * 6, 0, s);
  B.colliderBox(0, s * 0.45, 0, s * 1.6, s * 1.1, s * 1.6, { surface: 'gravel' });
}

export function stalactite(B, len, r, seed = 1, m = 'rock') {
  const rng = makeRng(seed);
  B.cone(m, 0, -len / 2, 0, r, len, 0, 7, PI, rng() * 6, 0);
}

export function crystalCluster(B, seed = 1, s = 1) {
  const rng = makeRng(seed);
  const n = 4 + Math.floor(rng() * 5);
  for (let i = 0; i < n; i++) {
    const h = rng.range(0.3, 1.2) * s;
    B.cone('crystal', rng.range(-0.3, 0.3) * s, h / 2, rng.range(-0.3, 0.3) * s, rng.range(0.05, 0.14) * s, h, 0.05, 5, rng.range(-0.5, 0.5), rng() * 6, rng.range(-0.5, 0.5));
  }
}

export function scaffold(B, w, h, d) {
  for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) B.box('steel', x, h / 2, z, 0.06, h, 0.06);
  for (let y = 1; y <= h; y += 1.5) {
    B.box('steel', 0, y, -d / 2, w, 0.05, 0.05);
    B.box('steel', 0, y, d / 2, w, 0.05, 0.05);
    B.box('steel', -w / 2, y, 0, 0.05, 0.05, d);
    B.box('steel', w / 2, y, 0, 0.05, 0.05, d);
  }
  B.box('wood', 0, h, 0, w, 0.05, d);
}

export function container(B, l = 6, m = 'metalBlue') {
  B.box(m, 0, 1.3, 0, 2.4, 2.6, l);
  for (let z = -l / 2 + 0.3; z < l / 2; z += 0.3) {
    B.box(m, 1.215, 1.3, z, 0.03, 2.4, 0.12);
    B.box(m, -1.215, 1.3, z, 0.03, 2.4, 0.12);
  }
  B.box('metalDark', 0, 1.3, l / 2 + 0.02, 2.3, 2.5, 0.04);
  B.colliderBox(0, 1.3, 0, 2.5, 2.6, l + 0.05);
}

export function tapeShelf(B, w = 2, seed = 5) {
  const rng = makeRng(seed);
  B.box('metalDark', 0, 1.1, -0.2, w, 2.2, 0.04);
  for (const x of [-w / 2, w / 2]) B.box('metalDark', x, 1.1, 0, 0.04, 2.2, 0.45);
  for (let i = 0; i < 5; i++) {
    const y = 0.15 + i * 0.45;
    B.box('metalDark', 0, y, 0, w, 0.03, 0.45);
    if (i === 4) break;
    for (let x = -w / 2 + 0.12; x < w / 2 - 0.1; x += 0.11) {
      if (rng() < 0.15) continue;
      B.cyl(rng() < 0.5 ? 'metalDark' : 'black', x, y + 0.17, 0.02, 0.15, 0.03, 14, 0, 0, PI / 2);
    }
  }
  B.colliderBox(0, 1.1, 0, w, 2.2, 0.46);
}

export function crt(B) {
  B.box('labPanel', 0, 0.22, 0, 0.42, 0.38, 0.4);
  B.box('labPanel', 0, 0.2, -0.22, 0.3, 0.3, 0.2);
  B.box('black', 0, 0.23, 0.201, 0.33, 0.27, 0.01);
}

export function filingCabinet(B) {
  B.box('metal', 0, 0.66, 0, 0.5, 1.32, 0.62);
  for (let i = 0; i < 4; i++) {
    B.box('metalDark', 0, 0.18 + i * 0.32, 0.312, 0.46, 0.29, 0.01);
    B.box('steel', 0, 0.26 + i * 0.32, 0.325, 0.12, 0.02, 0.02);
  }
  B.colliderBox(0, 0.66, 0, 0.5, 1.32, 0.62);
}

export function organicRib(B, span, height, seed = 1, m = 'organic', r = 0.3) {
  const rng = makeRng(seed);
  let prev = null;
  const seg = 12;
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const x = -span / 2 + span * t;
    const y = Math.sin(t * PI) * height + rng.range(-0.15, 0.15);
    const z = rng.range(-0.2, 0.2);
    const rr = r * (0.7 + 0.5 * Math.sin(t * PI));
    if (prev) B.tube(m, prev[0], prev[1], prev[2], x, y, z, rr, 8);
    B.sphere(m, x, y, z, rr * 1.05, 8);
    prev = [x, y, z];
  }
}

export function vein(B, pts, r = 0.05, m = 'organicGlow') {
  for (let i = 1; i < pts.length; i++) B.tube(m, ...pts[i - 1], ...pts[i], r * (1 - i / pts.length * 0.5), 6);
}

export function debris(B, seed = 1, spread = 1.5, n = 8) {
  const rng = makeRng(seed);
  for (let i = 0; i < n; i++) {
    const t = rng();
    const x = rng.range(-spread, spread), z = rng.range(-spread, spread);
    if (t < 0.4) B.box(rng() < 0.5 ? 'concrete' : 'concreteDark', x, 0.06, z, rng.range(0.1, 0.4), rng.range(0.06, 0.18), rng.range(0.1, 0.4), rng.range(-0.3, 0.3), rng() * 3, 0);
    else if (t < 0.7) B.box('metalDark', x, 0.02, z, rng.range(0.3, 0.9), 0.02, rng.range(0.1, 0.4), 0, rng() * 3, rng.range(-0.1, 0.1));
    else if (t < 0.85) B.tube('rust', x, 0.05, z, x + rng.range(-1, 1), 0.05 + rng.range(0, 0.3), z + rng.range(-1, 1), 0.04);
    else B.box('paper', x, 0.005, z, 0.21, 0.004, 0.3, 0, rng() * 3, 0);
  }
}

export function fireExtinguisher(B) {
  B.cyl('metalRed', 0, 0.3, 0.1, 0.08, 0.5, 12);
  B.cyl('black', 0, 0.6, 0.1, 0.03, 0.1, 8);
  B.box('metalDark', 0, 0.35, 0.01, 0.2, 0.3, 0.02);
}

/** Корпуса светильников (светящаяся часть — отдельный меш у LightingSystem). */
export function lampHousing(B, type) {
  switch (type) {
    case 'tube':
      B.box('metalDark', 0, 0.06, 0, 0.22, 0.06, 1.3);
      for (let z = -0.55; z <= 0.56; z += 0.275) B.box('steel', 0, -0.04, z, 0.2, 0.015, 0.015);
      break;
    case 'cage':
      B.cyl('metalDark', 0, 0.05, 0, 0.12, 0.1, 10);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * PI * 2;
        B.tube('steel', Math.cos(a) * 0.1, 0.0, Math.sin(a) * 0.1, Math.cos(a) * 0.12, -0.2, Math.sin(a) * 0.12, 0.008, 4);
      }
      B.torus('steel', 0, -0.2, 0, 0.12, 0.008, PI / 2, 0, 0, 10);
      break;
    case 'shade':
      B.tube('rubber', 0, 0.6, 0, 0, 0.1, 0, 0.01, 4);
      B.cone('metalDark', 0, 0.02, 0, 0.22, 0.18, 0.3, 14);
      break;
    case 'emergency':
      B.box('metalDark', 0, 0, -0.04, 0.2, 0.2, 0.08);
      break;
    case 'flood':
      B.box('metalDark', 0, 0, -0.1, 0.5, 0.35, 0.2);
      B.box('steel', 0, -0.25, -0.15, 0.06, 0.3, 0.06);
      break;
    case 'panel':
      B.box('labPanel', 0, 0.03, 0, 1.2, 0.04, 0.6);
      break;
    default:
      break;
  }
}

/** Геометрия светящегося элемента светильника (локальная, без слияния). */
export function lampBulbGeometry(type) {
  switch (type) {
    case 'tube':
      return new THREE.CylinderGeometry(0.03, 0.03, 1.15, 8).rotateX(PI / 2).translate(0, 0.0, 0);
    case 'cage':
      return new THREE.SphereGeometry(0.07, 10, 8).translate(0, -0.1, 0);
    case 'shade':
      return new THREE.SphereGeometry(0.06, 10, 8).translate(0, -0.04, 0);
    case 'emergency':
      return new THREE.SphereGeometry(0.09, 12, 8, 0, PI * 2, 0, PI / 2).rotateX(PI / 2).translate(0, 0, 0);
    case 'flood':
      return new THREE.BoxGeometry(0.42, 0.28, 0.02).translate(0, 0, 0.005);
    case 'panel':
      return new THREE.BoxGeometry(1.1, 0.01, 0.5).translate(0, 0.005, 0);
    case 'strip':
      return new THREE.BoxGeometry(0.05, 0.05, 1.8);
    case 'orb':
      return new THREE.SphereGeometry(0.18, 12, 10);
    default:
      return new THREE.SphereGeometry(0.06, 8, 6);
  }
}
