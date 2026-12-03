// «Эхо»: модель из Blender (echo.glb, скелет из echo_rig.json) и полностью процедурная анимация костей.
// Два режима: сгорбленный «двуногий» шаг с волочащимися руками и бег на четырёх когтистых конечностях
// (руки работают как передние лапы). Ступни и когти ставятся на пол или цепляются за стены —
// конечности не проходят сквозь геометрию. В низких проходах существо распластывается и ползёт.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clamp, damp, rand } from '../core/utils.js';
import { EchoModelLegacy } from './EchoModelLegacy.js';
import RIG from '../data/echo_rig.json';

const V3 = THREE.Vector3;
const Q = THREE.Quaternion;
const _m = new THREE.Matrix4();
const smooth = (t) => t * t * (3 - 2 * t);
const frac = (x) => x - Math.floor(x);
const san = (n) => n.replace(/\s/g, '_').replace(/[[\]\.:\/]/g, '');

let assetPromise = null;
function loadAsset() {
  if (!assetPromise) {
    assetPromise = Promise.all([
      new Promise((res, rej) => new GLTFLoader().load('./models/echo.glb', res, undefined, rej)),
      Promise.resolve(RIG)
    ]);
  }
  return assetPromise;
}
export function preloadEcho() {
  return loadAsset().catch(() => null);
}

/** Кватернион базиса: ось Y вдоль d, ось Z — проекция r на плоскость, перпендикулярную d. */
function frameQuat(d, r, out) {
  const y = d.clone().normalize();
  const z = r.clone().addScaledVector(y, -r.dot(y));
  if (z.lengthSq() < 1e-8) {
    z.set(0, 0, 1).addScaledVector(y, -y.z);
    if (z.lengthSq() < 1e-8) z.set(1, 0, 0);
  }
  z.normalize();
  const x = new V3().crossVectors(y, z);
  _m.makeBasis(x, y, z);
  return out.setFromRotationMatrix(_m);
}

function ik2(a, t, l1, l2, pole) {
  const dir = t.clone().sub(a);
  let d = dir.length();
  d = clamp(d, Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.995);
  dir.normalize();
  const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const sinA = Math.sqrt(1 - cosA * cosA);
  const perp = pole.clone().addScaledVector(dir, -pole.dot(dir));
  if (perp.lengthSq() < 1e-6) perp.set(0, 1, 0);
  perp.normalize();
  const mid = a.clone().addScaledVector(dir, l1 * cosA).addScaledVector(perp, l1 * sinA);
  const end = a.clone().addScaledVector(dir, d);
  return { mid, end };
}

// Конечности: имя, кости, фаза походки (двуногий / четвероногий режим)
const LIMBS = [
  { id: 'legL', side: 1, kind: 'leg', ph: [0, 0.0] },
  { id: 'legR', side: -1, kind: 'leg', ph: [0.5, 0.52] },
  { id: 'armL', side: 1, kind: 'arm', ph: [0.5, 0.6] },
  { id: 'armR', side: -1, kind: 'arm', ph: [0, 0.1] }
];

export class EchoModel {
  constructor(opts = {}) {
    this.k = opts.scale || 1; // масштаб (мелкие «отголоски»)
    this.tint = opts.tint || null;
    this.group = new THREE.Group();
    this.group.name = 'echo';
    this.ready = false;
    this.t = 0;
    this.initialized = false;
    this.onFootstep = null;
    this.freezeT = 0;
    this.reflLevel = 0;
    loadAsset()
      .then(([gltf, rig]) => this.setup(gltf, rig))
      .catch((e) => {
        console.warn('[Echo] модель не загружена, используется процедурная', e?.message || e);
        this.legacy = new EchoModelLegacy();
        this.legacy.onFootstep = (...a) => this.onFootstep?.(...a);
        this.group.add(this.legacy.group);
      });
  }

  setup(gltf, rig) {
    const root = gltf.scene.clone(true);
    // клонирование скинов: кости клона должны быть привязаны к клонированным мешам
    const srcBones = {};
    gltf.scene.traverse((o) => o.isBone && (srcBones[o.name] = o));
    const bones = {};
    root.traverse((o) => o.isBone && (bones[o.name] = o));
    root.traverse((o) => {
      if (o.isSkinnedMesh) {
        const sk = o.skeleton;
        o.bind(new THREE.Skeleton(sk.bones.map((b) => bones[b.name]), sk.boneInverses), o.bindMatrix);
        o.frustumCulled = false;
        o.castShadow = true;
        o.receiveShadow = false;
      }
    });
    this.root = root;
    this.group.add(root);
    // масштаб — через узел арматуры (кости и меш масштабируются вместе)
    let armNode = null;
    root.traverse((o) => {
      if (o.isBone && !armNode && !o.parent.isBone) armNode = o.parent;
    });
    if (armNode && this.k !== 1) armNode.scale.multiplyScalar(this.k);
    root.updateMatrixWorld(true);
    // материалы
    this.mats = [];
    root.traverse((o) => {
      if (!o.isMesh) return;
      const name = o.material?.name || '';
      if (name.startsWith('EchoSkin')) {
        const m0 = o.material;
        const m = new THREE.MeshPhysicalMaterial({
          map: m0.map, normalMap: m0.normalMap, roughnessMap: m0.roughnessMap, roughness: 1, metalness: 0,
          clearcoat: 0.55, clearcoatRoughness: 0.32, sheen: 0.25, sheenColor: new THREE.Color(0x6a5a5a), sheenRoughness: 0.6
        });
        m.normalScale.set(1.4, 1.4);
        m.userData.uniforms = { uTime: { value: 0 }, uJitter: { value: 0 } };
        m.onBeforeCompile = (shader) => {
          shader.uniforms.uTime = m.userData.uniforms.uTime;
          shader.uniforms.uJitter = m.userData.uniforms.uJitter;
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', `#include <common>
              uniform float uTime; uniform float uJitter;
              float eh3(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }`)
            .replace('#include <begin_vertex>', `#include <begin_vertex>
              float en = eh3(floor(position * 40.0) + floor(uTime * 16.0));
              transformed += normal * (en - 0.5) * uJitter;
              transformed += normal * sin(position.y * 60.0 + uTime * 5.0) * 0.0012;`);
        };
        if (this.tint) m.color.set(this.tint);
        o.material = m;
        this.skin = m;
      } else if (name === 'EchoRefl') {
        o.material = new THREE.MeshStandardMaterial({ color: 0xbfc4b8, roughness: 0.3, metalness: 0.8, emissive: new THREE.Color(0xdfe6d0), emissiveIntensity: 0 });
        this.refl = o.material;
      } else if (name === 'EchoEyes') {
        o.material = new THREE.MeshPhysicalMaterial({ color: 0x020202, roughness: 0.05, metalness: 0.2, clearcoat: 1, emissive: new THREE.Color(0xc8dcb8), emissiveIntensity: 0.2 });
        this.eyeMat = o.material;
      } else if (name === 'EchoSuit') {
        // выцветшая грязная оранжевая ткань костюма спасателя
        o.material = new THREE.MeshStandardMaterial({ color: 0x5a2208, roughness: 0.92, metalness: 0, map: o.material.map || null });
        o.material.color.setRGB(0.3, 0.1, 0.03);
      } else if (name === 'EchoTeeth') {
        o.material.roughness = 0.35;
      } else if (name === 'EchoClaws') {
        o.material = new THREE.MeshPhysicalMaterial({ color: 0x0b0a09, roughness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.2 });
      }
      this.mats.push(o.material);
    });
    // скелет покоя
    this.B = {};
    this.rest = {};
    const armWorld = new THREE.Matrix4();
    for (const [name, r] of Object.entries(rig)) {
      const b = bones[san(name)];
      if (!b) continue;
      this.B[name] = b;
      const wq = new Q();
      b.getWorldQuaternion(wq);
      const h = new V3(...r.head).multiplyScalar(this.k), t = new V3(...r.tail).multiplyScalar(this.k);
      this.rest[name] = { head: h, tail: t, len: h.distanceTo(t), dir: t.clone().sub(h).normalize(), wq, parent: r.parent, lpos: b.position.clone(), lq: b.quaternion.clone() };
    }
    const hipsBone = this.B.hips;
    hipsBone.parent.updateMatrixWorld(true);
    armWorld.copy(hipsBone.parent.matrixWorld);
    this.armInv = armWorld.clone().invert();
    this.armQ = new Q();
    armWorld.decompose(new V3(), this.armQ, new V3());
    this.armQinv = this.armQ.clone().invert();
    const R = this.rest;
    this.len = {
      ua: R['upperarm.L'].len, fa: R['forearm.L'].len, hand: R['hand.L'].len,
      th: R['thigh.L'].len, sh: R['shin.L'].len, ft: R['foot.L'].len, toe: R['toe.L'].len
    };
    // опорные плоскости сгиба в покое
    const n0 = (a, b, c) => new V3().crossVectors(R[b].head.clone().sub(R[a].head), R[c].head.clone().sub(R[b].head)).normalize();
    this.bend0 = {
      armL: n0('upperarm.L', 'forearm.L', 'hand.L'), armR: n0('upperarm.R', 'forearm.R', 'hand.R'),
      legL: n0('thigh.L', 'shin.L', 'foot.L'), legR: n0('thigh.R', 'shin.R', 'foot.R')
    };
    this.W = {}; // мировые кватернионы/позиции костей в текущем кадре
    this.ready = true;
    this.initialized = false;
  }

  /** Центр «лица» (между пастью и глазами) в мировых координатах — для камеры смерти. */
  facePos(out = new V3()) {
    const b = this.B?.head, r = this.rest?.head;
    if (!b || !r) return null;
    b.getWorldPosition(out);
    const q = b.getWorldQuaternion(new Q()).multiply(r.wq.clone().invert());
    return out.add(new V3(0, 2.32 * this.k, 0.2 * this.k).sub(r.head).applyQuaternion(q));
  }

  // ---------- состояние походки ----------
  reset(pos, yaw) {
    this.root0 = pos.clone();
    this.yaw = yaw;
    this.phase = 0;
    this.quad = this.quadT ?? 0;
    this.crawl = 0;
    this.lean = 0.4;
    this.hipY = 1.1;
    this.headYaw = 0;
    this.headPitch = 0;
    this.headOff = new THREE.Vector2();
    this.headTarget = new THREE.Vector2();
    this.headTimer = 0;
    this.tilt = 0;
    this.tiltT = 0;
    this.jaw = 0;
    this.attackT = 0;
    this.vel = new V3();
    this.prevPos = pos.clone();
    this.feet = {};
    for (const L of LIMBS) {
      const home = this.home(L, pos, yaw, 0, null);
      this.feet[L.id] = { pos: home.clone(), lift: home.clone(), swing: false, planted: home.clone(), onWall: false };
    }
    this.initialized = true;
  }

  /** Точка в системе тела: x — влево, y — вверх, z — вперёд. */
  local(x, y, z, pos = this.rootPos, yaw = this.yaw) {
    const s = Math.sin(yaw), c = Math.cos(yaw);
    return new V3(pos.x + x * c + z * s, pos.y + y, pos.z - x * s + z * c);
  }
  rotY(v, yaw = this.yaw) {
    const s = Math.sin(yaw), c = Math.cos(yaw);
    return new V3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c);
  }

  /** «Домашняя» точка опоры конечности при текущем режиме. */
  home(L, pos, yaw, sn, ctx) {
    const q = this.quad ?? 0, cr = this.crawl ?? 0;
    const s = L.side;
    let p;
    if (L.kind === 'leg') {
      p = new V3(s * (0.17 + q * 0.06 + cr * 0.12), 0, lerp(0.05, -0.12, q) + sn * 0.15);
    } else {
      // двуногий: кисти волочатся у колен; на четвереньках — лапы далеко впереди
      const fwd = lerp(0.35 + sn * 0.25, 1.35 + sn * 0.35 - cr * 0.15, q);
      const lat = lerp(0.5, 0.42 + cr * 0.2, q);
      p = new V3(s * lat, lerp(0.12, 0, q), fwd);
    }
    p.multiplyScalar(this.k);
    const w = this.local(p.x, p.y, p.z, pos, yaw);
    if (ctx?.groundY && (L.kind === 'leg' || q > 0.3)) w.y = ctx.groundY(w);
    else if (ctx?.groundY) w.y = Math.max(w.y, ctx.groundY(w) + 0.08);
    return w;
  }

  /**
   * ctx: { pos, yaw, speed, state, look, attack, crouch, groundY(v), quad (0..1), crawl (0..1), jaw (0..1), probe(a, b) -> {point, normal}|null }
   */
  update(dt, ctx) {
    if (this.legacy) return this.legacy.update(dt, ctx);
    if (!this.ready) return;
    this.t += dt;
    this.rootPos = ctx.pos;
    this.yaw = ctx.yaw;
    if (!this.initialized) this.reset(ctx.pos, ctx.yaw);
    dt = Math.min(dt, 0.05);
    const chase = ctx.state === 'chasing' || ctx.state === 'attacking';
    if (this.skin) {
      this.skin.userData.uniforms.uTime.value = this.t;
      this.skin.userData.uniforms.uJitter.value = chase ? 0.006 : 0.0015;
    }
    // скорость по реальному перемещению
    const v = ctx.pos.clone().sub(this.prevPos).divideScalar(Math.max(dt, 1e-4));
    v.y = 0;
    if (v.length() > 12) v.set(0, 0, 0); // телепорт
    this.vel.lerp(v, Math.min(1, dt * 10));
    this.prevPos.copy(ctx.pos);
    const speed = Math.max(ctx.speed || 0, this.vel.length() * 0.9);
    const sn = clamp(speed / 5.5, 0, 1);
    this.quad = damp(this.quad, ctx.quad ?? (chase ? 1 : 0), 4, dt);
    this.crawl = damp(this.crawl, ctx.crawl || 0, 5, dt);
    this.attackT = damp(this.attackT, ctx.attack || 0, 12, dt);
    this.stagger = damp(this.stagger || 0, ctx.stagger || 0, 14, dt);
    const q = this.quad * (1 - this.attackT * 0.85), cr = this.crawl;
    const crouch = ctx.crouch || 0;

    // ---------- походка (фазовая) ----------
    const K = this.k;
    const strideLen = lerp(1.0, 2.1, q) * (1 - cr * 0.35) * K;
    let rate = speed / strideLen;
    // переступает на месте, если опоры далеко от «дома» (поворот)
    let far = 0;
    for (const L of LIMBS) far = Math.max(far, this.feet[L.id].planted.distanceTo(this.home(L, ctx.pos, this.yaw, sn, ctx)));
    if (far > 0.35 * K) rate = Math.max(rate, 1.1 / K);
    this.phase += rate * dt;
    const swingFrac = lerp(0.38, 0.42, q);
    const cycle = 1 / Math.max(rate, 0.2);
    for (const L of LIMBS) {
      const f = this.feet[L.id];
      const p = frac(this.phase + L.ph[q > 0.5 ? 1 : 0] + (L.kind === 'arm' && q > 0.5 ? Math.sin(this.t * 0.7) * 0.04 : 0));
      const inSwing = rate > 0.05 && p < swingFrac && (L.kind === 'leg' || q > 0.25);
      if (inSwing) {
        if (!f.swing) {
          f.swing = true;
          f.lift.copy(f.pos);
        }
        const t = p / swingFrac;
        const ahead = this.vel.clone().multiplyScalar((1 - t) * swingFrac * cycle + (1 - swingFrac) * cycle * 0.5);
        const tgt = this.home(L, ctx.pos, this.yaw, sn, ctx).add(ahead);
        if (ctx.groundY) tgt.y = ctx.groundY(tgt);
        const e = smooth(t);
        f.pos.lerpVectors(f.lift, tgt, e);
        // дуга: когтистые руки взлетают высоко и «вонзаются»
        const h = L.kind === 'arm' ? lerp(0.22, 0.42, sn) : lerp(0.12, 0.28, sn) * (L.side > 0 ? 0.6 : 1);
        f.pos.y += Math.sin(t * Math.PI) * h * (1 - cr * 0.6) * K;
        f.planted.copy(tgt);
      } else {
        if (f.swing) {
          f.swing = false;
          f.pos.copy(f.planted);
          this.onFootstep?.(f.pos.clone(), L.kind === 'arm' ? 2 : L.side > 0 ? 0 : 1);
        }
        if (L.kind === 'arm' && q <= 0.25) {
          // руки свисают и раскачиваются (двуногий шаг)
          const sw = Math.sin(this.phase * Math.PI * 2 + (L.side > 0 ? Math.PI : 0)) * (0.1 + sn * 0.35);
          const hp = this.local(L.side * (0.5 + sn * 0.08) * K, (0.14 + crouch * 0.05) * K, (0.3 + sw + crouch * 0.25) * K);
          if (ctx.groundY) hp.y = Math.max(hp.y, ctx.groundY(hp) + 0.08);
          f.pos.lerp(hp, Math.min(1, dt * 6));
          f.planted.copy(f.pos);
        } else f.pos.copy(f.planted);
      }
    }

    // ---------- корпус ----------
    const bob = Math.sin(this.phase * Math.PI * 4) * 0.035 * (0.3 + sn) * K;
    const hipT = lerp(1.1 - crouch * 0.28 - sn * 0.08, 0.86 - sn * 0.06, q) - cr * 0.33 + this.attackT * 0.12;
    this.hipY = damp(this.hipY, hipT * K, 6, dt);
    const leanT = lerp(0.3 + crouch * 0.45 + sn * 0.25, 1.32 + sn * 0.1, q) + cr * 0.2 - this.attackT * 0.35 - this.stagger * 0.9 + Math.sin(this.t * 31) * 0.08 * this.stagger;
    this.lean = damp(this.lean, leanT, 6, dt);
    // упор в стену перед мордой — корпус выпрямляется, чтобы не «влезать» в стену
    if (ctx.probe) {
      const from = this.local(0, this.hipY + 0.3 * K, 0);
      const to = this.local(0, this.hipY + 0.3 * K, (1.0 + q * 0.4) * K);
      const hit = ctx.probe(from, to);
      if (hit) {
        const room = from.distanceTo(hit.point) / K;
        this.lean = Math.min(this.lean, lerp(0.15, this.lean, clamp((room - 0.3) / 0.9, 0, 1)));
      }
    }
    const hip = this.local(0, this.hipY + bob, 0);
    const sway = Math.sin(this.t * 1.3) * 0.04 * (1 - q);
    const roll = Math.sin(this.phase * Math.PI * 2) * 0.06 * sn;
    // ось позвоночника в системе тела (y — вверх, z — вперёд)
    const spineDir = (a) => this.rotY(new V3(sway + roll * 0.5, Math.cos(a), Math.sin(a)));
    const R = this.rest;
    const right = this.rotY(new V3(1, 0, 0)); // «лево» существа = +x модели
    const W = this.W;
    const segs = [['hips', this.lean * 0.85], ['spine1', this.lean * 0.95], ['spine2', this.lean * 1.05], ['chest', this.lean * 1.0 - 0.1 * q]];
    let p = hip.clone();
    for (const [name, a] of segs) {
      const d = spineDir(a);
      this.setBone(name, p, d, right);
      p = p.clone().addScaledVector(d, R[name].len);
    }
    const neckBase = p.clone();
    // шея: на четвереньках задирается, чтобы морда смотрела вперёд
    const neckA = lerp(0.5, 1.9, q) - cr * 0.3 + this.attackT * 0.4;
    const neckD = this.rotY(new V3(0, Math.cos(neckA), Math.sin(neckA)));
    this.setBone('neck', neckBase, neckD, right);
    const headBase = neckBase.clone().addScaledVector(neckD, R.neck.len);

    // ---------- голова: рывки, наклоны, взгляд ----------
    this.headTimer -= dt;
    if (this.headTimer <= 0) {
      this.headTimer = chase ? rand(0.15, 0.5) : rand(0.25, 1.4);
      this.headTarget.set(rand(-0.8, 0.8), rand(-0.35, 0.35));
      if (Math.random() < (chase ? 0.3 : 0.18)) {
        this.tiltT = rand(0.3, 1.2);
        this.tilt = rand(0.7, 1.5) * (Math.random() < 0.5 ? -1 : 1);
      }
    }
    this.headOff.x = damp(this.headOff.x, this.headTarget.x, 24, dt);
    this.headOff.y = damp(this.headOff.y, this.headTarget.y, 24, dt);
    this.tiltT -= dt;
    const tiltNow = this.tiltT > 0 ? this.tilt : 0;
    this._tilt = damp(this._tilt || 0, tiltNow, 18, dt);
    let fwd = this.rotY(new V3(this.headOff.x * 0.5, -0.2 + this.headOff.y * 0.4 + this.stagger * 1.6, 1)).normalize();
    if (ctx.look && this.stagger < 0.3) {
      fwd = ctx.look.clone().sub(headBase).normalize();
      fwd.add(this.rotY(new V3(this.headOff.x * 0.12, this.headOff.y * 0.08, 0))).normalize();
    }
    // ограничение поворота головы относительно корпуса
    const bodyF = this.rotY(new V3(0, 0, 1));
    const flatF = new V3(fwd.x, 0, fwd.z).normalize();
    const ang = Math.atan2(new V3().crossVectors(bodyF, flatF).y, bodyF.dot(flatF));
    const lim = 1.6;
    if (Math.abs(ang) > lim) {
      const a2 = Math.sign(ang) * lim;
      const f2 = this.rotY(new V3(Math.sin(a2), 0, Math.cos(a2)));
      fwd = new V3(f2.x, fwd.y, f2.z).normalize();
    }
    // ось черепа (вверх) перпендикулярна взгляду, наклон — вокруг взгляда
    const upHint = new V3(0, 1, 0).addScaledVector(fwd, -fwd.y).normalize();
    const side = new V3().crossVectors(upHint, fwd).normalize();
    const skullUp = upHint.clone().applyAxisAngle(fwd, this._tilt).addScaledVector(fwd, -0.15).normalize();
    void side;
    this.setBone('head', headBase, skullUp, fwd, 'fwd');
    // пасть: раскрывается вертикальной щелью
    const jawT = Math.max(Math.min(1.7, ctx.jaw || 0), this.attackT, chase ? 0.25 + Math.max(0, Math.sin(this.t * 7)) * 0.2 : 0.04 + Math.max(0, Math.sin(this.t * 0.9)) * 0.06);
    this.jaw = damp(this.jaw, jawT, 14, dt);
    for (const s of ['L', 'R']) {
      const b = this.B['jaw.' + s];
      if (!b) continue;
      const r = R['jaw.' + s];
      const sgn = s === 'L' ? 1 : -1;
      // поворот половинки морды наружу вокруг вертикальной оси (в системе кости)
      b.quaternion.copy(r.lq).multiply(new Q().setFromAxisAngle(new V3(0, 0, 1), -sgn * this.jaw * 0.85));
      b.position.copy(r.lpos);
    }
    this.headPos = headBase;

    // ---------- руки ----------
    const chestTop = neckBase;
    for (const s of ['L', 'R']) {
      const sg = s === 'L' ? 1 : -1;
      const L = LIMBS.find((x) => x.id === 'arm' + s);
      const sh = chestTop.clone().add(this.rotY(new V3(sg * 0.2, -0.03, 0)).multiplyScalar(K));
      // плечо (ключица) — от основания шеи к плечевому суставу
      const shRoot = chestTop.clone().addScaledVector(new V3(0, -1, 0), 0.08 * K);
      this.setBone('shoulder.' + s, shRoot, sh.clone().sub(shRoot), this.rotY(new V3(0, 0, 1)));
      const shoulder = shRoot.clone().addScaledVector(sh.clone().sub(shRoot).normalize(), R['shoulder.' + s].len);
      let hand = this.feet[L.id].pos.clone();
      if (this.attackT > 0.05) {
        const reach = ctx.look ? ctx.look.clone().add(this.rotY(new V3(sg * 0.22, -0.15, 0))) : this.local(sg * 0.25, 1.4, 1.5);
        hand.lerp(reach, this.attackT);
      }
      // запястье чуть выше точки опоры когтей
      const wrist = hand.clone().add(new V3(0, lerp(0.22, 0.3, q) * K, 0)).add(this.rotY(new V3(0, 0, -0.06 * q * K)));
      // когти не проходят сквозь стены: луч от плеча к запястью
      if (ctx.probe) {
        const hit = ctx.probe(shoulder, wrist);
        if (hit) wrist.copy(hit.point).addScaledVector(hit.normal, 0.07 * K);
      }
      const pole = this.rotY(new V3(sg * 0.7, lerp(-0.2, 0.6, q), lerp(-0.7, -0.4, q)));
      const { mid: elbow, end } = ik2(shoulder, wrist, this.len.ua, this.len.fa, pole);
      // локоть тоже не должен уходить в стену
      if (ctx.probe) {
        const hit = ctx.probe(shoulder, elbow);
        if (hit) elbow.copy(hit.point).addScaledVector(hit.normal, 0.06 * K);
      }
      const bend = new V3().crossVectors(elbow.clone().sub(shoulder), end.clone().sub(elbow)).normalize();
      this.setLimb('upperarm.' + s, shoulder, elbow.clone().sub(shoulder), bend, this.bend0['arm' + s]);
      this.setLimb('forearm.' + s, elbow, end.clone().sub(elbow), bend, this.bend0['arm' + s]);
      // кисть: на четвереньках — к полу, когтями вперёд; в атаке — к цели
      let hd = this.rotY(new V3(sg * 0.05, -1, 0.35 + q * 0.4)).normalize();
      if (this.attackT > 0.3 && ctx.look) hd = ctx.look.clone().sub(end).normalize();
      this.setLimb('hand.' + s, end, hd, bend, this.bend0['arm' + s]);
      // пальцы: сжимаются в атаке и при опоре, растопыриваются в замахе
      const curl = this.feet[L.id].swing ? -0.15 : 0.25 + this.attackT * 0.5 + Math.sin(this.t * 9 + sg) * 0.05;
      for (const fn of ['f1', 'f2', 'f3', 'th']) {
        for (const k of ['_1', '_2']) {
          const b = this.B[fn + k + '.' + s];
          if (!b) continue;
          const r = R[fn + k + '.' + s];
          b.position.copy(r.lpos);
          b.quaternion.copy(r.lq).multiply(new Q().setFromAxisAngle(new V3(1, 0, 0), curl * (k === '_2' ? 1.2 : 0.7)));
        }
      }
    }

    // ---------- ноги (пальцеходящие) ----------
    for (const s of ['L', 'R']) {
      const sg = s === 'L' ? 1 : -1;
      const L = LIMBS.find((x) => x.id === 'leg' + s);
      const toe = this.feet[L.id].pos;
      const hipJ = hip.clone().add(this.rotY(new V3(sg * 0.12, -0.04, 0)).multiplyScalar(K));
      // плюсна: пятка поднята и отведена назад
      const metaDir = this.rotY(new V3(0, 0.88, lerp(0.5, 0.7, q))).normalize();
      const ankle = toe.clone().addScaledVector(metaDir, this.len.ft);
      const pole = this.rotY(new V3(sg * 0.15, 0, 1));
      const { mid: knee, end } = ik2(hipJ, ankle, this.len.th, this.len.sh, pole);
      const bend = new V3().crossVectors(knee.clone().sub(hipJ), end.clone().sub(knee)).normalize();
      this.setLimb('thigh.' + s, hipJ, knee.clone().sub(hipJ), bend, this.bend0['leg' + s]);
      this.setLimb('shin.' + s, knee, end.clone().sub(knee), bend, this.bend0['leg' + s]);
      this.setLimb('foot.' + s, end, toe.clone().sub(end), bend, this.bend0['leg' + s]);
      const toeDir = this.rotY(new V3(0, -0.15, 1)).normalize();
      this.setBone('toe.' + s, toe, toeDir, new V3(0, 1, 0), 'fwd');
    }
    this.root.updateMatrixWorld(true);
    this.chestPos = chestTop;
  }

  /** Поворот кости так, чтобы её ось указывала по d; ref — опорный вектор для «крена». */
  setBone(name, pos, d, ref, mode = 'right') {
    const b = this.B[name];
    const r = this.rest[name];
    if (!b || !r) return;
    // опорный вектор в покое: «право» (+x) или «вперёд» (+z) модели
    const ref0 = mode === 'fwd' ? new V3(0, 0, 1) : new V3(1, 0, 0);
    const qa = frameQuat(d, ref, new Q());
    const qb = frameQuat(r.dir, ref0, new Q());
    const wq = qa.multiply(qb.invert()).multiply(r.wq);
    this.applyWorld(name, pos, wq);
  }

  /** Кость конечности: ось вдоль d, плоскость сгиба совпадает с позой покоя. */
  setLimb(name, pos, d, bend, bend0) {
    const r = this.rest[name];
    if (!r) return;
    const qa = frameQuat(d, bend, new Q());
    const qb = frameQuat(r.dir, bend0, new Q());
    const wq = qa.multiply(qb.invert()).multiply(r.wq);
    this.applyWorld(name, pos, wq);
  }

  applyWorld(name, pos, wq) {
    const b = this.B[name];
    const par = this.rest[name].parent;
    const W = this.W;
    W[name] = { q: wq.clone(), p: pos.clone() };
    if (!par || !W[par]) {
      // кость верхнего уровня: в систему арматуры
      b.quaternion.copy(this.armQinv).multiply(wq);
      b.position.copy(pos).applyMatrix4(this.armInv);
      return;
    }
    const pw = W[par];
    const inv = pw.q.clone().invert();
    b.quaternion.copy(inv).multiply(wq);
    b.position.copy(pos).sub(pw.p).applyQuaternion(inv).divideScalar(this.k);
  }

  /** Отблеск полос и глаз в луче фонаря. */
  setReflect(level) {
    if (this.legacy) return this.legacy.setReflect(level);
    this.reflLevel = level;
    if (this.refl) this.refl.emissiveIntensity = level * 1.4;
    if (this.eyeMat) this.eyeMat.emissiveIntensity = 0.15 + level * 3.0;
  }

  dispose() {
    if (this.legacy) return this.legacy.dispose();
    this.group.traverse((o) => o.isMesh && o.geometry && o.geometry.dispose());
  }
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}
