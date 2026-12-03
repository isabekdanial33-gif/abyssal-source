// Библиотека материалов: общие экземпляры переиспользуются всеми зонами.
import * as THREE from 'three';
import { getTex } from './textures.js';

/** Сколько метров приходится на один повтор текстуры (для мировых UV). */
export const MAT_SCALE = {
  concrete: 3, concreteWet: 3, concreteFloor: 3, concreteDark: 3, metal: 2.4, metalDark: 2.4, metalYellow: 2.4,
  metalRed: 2.4, metalBlue: 2.4, steel: 1.5, rust: 2, metalFloor: 1.6, grating: 1.2, tilesWhite: 2,
  tilesStation: 2.4, lino: 3, wood: 2, rock: 7, rockDark: 7, gravel: 3, organic: 4, organicGlow: 4, hazard: 1,
  labPanel: 3, fabric: 1, fabricBlue: 1, plaster: 3, plasterGreen: 3, rubber: 1, water: 6, default: 2
};

let MATS = null;

function std(tex, opts = {}) {
  const t = getTex(tex);
  const m = new THREE.MeshStandardMaterial({
    map: t.map,
    normalMap: t.normalMap,
    roughnessMap: t.roughnessMap,
    roughness: 1,
    metalness: 0,
    ...opts
  });
  if (opts.normalScale != null) m.normalScale = new THREE.Vector2(opts.normalScale, opts.normalScale);
  return m;
}

function emissive(color, intensity = 3) {
  return new THREE.MeshStandardMaterial({
    color: 0x111111,
    emissive: new THREE.Color(color),
    emissiveIntensity: intensity,
    roughness: 0.4
  });
}

export function initMaterials() {
  if (MATS) return MATS;
  const waterTex = getTex('water');
  const waterNormal = waterTex.normalMap.clone();
  waterNormal.needsUpdate = true;
  waterNormal.wrapS = waterNormal.wrapT = THREE.RepeatWrapping;
  const waterNormal2 = waterTex.normalMap.clone();
  waterNormal2.needsUpdate = true;

  MATS = {
    concrete: std('concrete'),
    concreteDark: std('concrete', { color: 0x7d7a74 }),
    concreteWet: std('concrete', { color: 0x8c8a86, roughness: 0.55 }),
    concreteFloor: std('concreteFloor'),
    metal: std('metalPanel', { metalness: 0.3 }),
    metalDark: std('metalPanel', { metalness: 0.35, color: 0x7a8282 }),
    metalYellow: std('metalPanel', { metalness: 0.25, color: 0xffd76a }),
    metalRed: std('metalPanel', { metalness: 0.25, color: 0xd06a5a }),
    metalBlue: std('metalPanel', { metalness: 0.25, color: 0x8fb0d8 }),
    steel: std('metalFloor', { metalness: 0.55, color: 0xb8bcc0, roughness: 0.7 }),
    rust: std('rust', { metalness: 0.3 }),
    metalFloor: std('metalFloor', { metalness: 0.35 }),
    grating: std('grating', { metalness: 0.4, alphaTest: 0.5, side: THREE.DoubleSide }),
    tilesWhite: std('tilesWhite'),
    tilesStation: std('tilesStation'),
    lino: std('lino'),
    wood: std('wood'),
    rock: std('rock', { normalScale: 1.4 }),
    rockDark: std('rock', { color: 0x6a645c, normalScale: 1.4 }),
    gravel: std('gravel'),
    organic: std('organic', { normalScale: 1.3 }),
    organicGlow: std('organic', { emissive: new THREE.Color(0x5a0a10), emissiveIntensity: 0.6, emissiveMap: getTex('organic').map }),
    hazard: std('hazard'),
    labPanel: std('labPanel'),
    fabric: std('fabric'),
    fabricBlue: std('fabric', { color: 0x7d90b0 }),
    plaster: std('plaster'),
    plasterGreen: std('plaster', { color: 0xa9c4b0 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.9 }),
    black: new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 1 }),
    voidDark: new THREE.MeshBasicMaterial({ color: 0x000000 }),
    glass: new THREE.MeshStandardMaterial({
      color: 0x9fb8c0, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide
    }),
    glassDirty: new THREE.MeshStandardMaterial({
      color: 0x8a9a90, roughness: 0.3, metalness: 0.0, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide
    }),
    screenOff: new THREE.MeshStandardMaterial({ color: 0x050807, roughness: 0.15, metalness: 0.3 }),
    lampCold: emissive(0xcfe6ff, 2.6),
    lampWarm: emissive(0xffb36b, 2.4),
    lampRed: emissive(0xff2a18, 3),
    lampCyan: emissive(0x48e0ff, 2.6),
    lampGreen: emissive(0x6aff8a, 2.2),
    lampSick: emissive(0xb9ff9a, 1.6),
    lampOff: new THREE.MeshStandardMaterial({ color: 0x2a2c2c, roughness: 0.3 }),
    ledGreen: emissive(0x30ff70, 4),
    ledRed: emissive(0xff2020, 4),
    ledAmber: emissive(0xffa020, 4),
    water: new THREE.MeshStandardMaterial({
      color: 0x0a1414, roughness: 0.06, metalness: 0.2, transparent: true, opacity: 0.88,
      normalMap: waterNormal, normalScale: new THREE.Vector2(0.35, 0.35)
    }),
    waterDeep: new THREE.MeshStandardMaterial({
      color: 0x061010, roughness: 0.04, metalness: 0.25, transparent: true, opacity: 0.94,
      normalMap: waterNormal2, normalScale: new THREE.Vector2(0.25, 0.25)
    }),
    crystal: new THREE.MeshStandardMaterial({
      color: 0x2a6070, emissive: new THREE.Color(0x1a8aa0), emissiveIntensity: 1.2, roughness: 0.15, metalness: 0.1
    }),
    paper: new THREE.MeshStandardMaterial({ color: 0xd8d0bc, roughness: 0.95 }),
    refl: new THREE.MeshStandardMaterial({ color: 0xd8dccf, roughness: 0.2, metalness: 0.9, emissive: new THREE.Color(0x30352c), emissiveIntensity: 0.5 }),
    suit: new THREE.MeshStandardMaterial({ color: 0xb8541c, roughness: 0.82 }),
    suitDark: new THREE.MeshStandardMaterial({ color: 0x23262a, roughness: 0.9 }),
    skin: new THREE.MeshStandardMaterial({ color: 0x9a6e58, roughness: 0.7 }),
    blood: new THREE.MeshStandardMaterial({ color: 0x3a0503, roughness: 0.35 })
  };
  // Повторы текстуры у воды задаются вручную — UV строит builder.
  MATS.water.userData.animated = true;
  MATS.waterDeep.userData.animated = true;
  for (const [k, m] of Object.entries(MATS)) m.name = k;
  return MATS;
}

export function registerMaterial(name, m) {
  if (!MATS) initMaterials();
  m.name = name;
  MATS[name] = m;
}

export function mat(name) {
  if (!MATS) initMaterials();
  return MATS[name] || MATS.concrete;
}

/** Анимация воды (сдвиг нормалей). */
export function updateMaterials(t) {
  if (!MATS) return;
  MATS.water.normalMap.offset.set(t * 0.012, t * 0.008);
  MATS.waterDeep.normalMap.offset.set(-t * 0.006, t * 0.01);
}

/** Набор материалов для декалей/табличек с собственной текстурой (не делятся). */
export function decalMaterial(tex, opts = {}) {
  return new THREE.MeshStandardMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    roughness: opts.roughness ?? 0.8,
    metalness: 0,
    ...opts
  });
}

export function signMaterial(tex, opts = {}) {
  return new THREE.MeshStandardMaterial({
    map: tex, roughness: 0.6, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -2, ...opts
  });
}
