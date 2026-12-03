// «Эхо»: процедурная модель и анимация. Длинные конечности, неровная походка (одна нога волочится),
// резкие повороты головы, дрожание поверхности, светоотражающие обрывки спасательных костюмов.
import * as THREE from 'three';
import { clamp, damp, rand } from '../core/utils.js';

const UP = new THREE.Vector3(0, 1, 0);

function bodyMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0x17120f, roughness: 0.32, metalness: 0.15 });
  m.userData.uniforms = { uTime: { value: 0 }, uJitter: { value: 0.012 } };
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = m.userData.uniforms.uTime;
    shader.uniforms.uJitter = m.userData.uniforms.uJitter;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime; uniform float uJitter;
        float h3(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 wp = (modelMatrix * vec4(position,1.0)).xyz;
        float n = h3(floor(wp * 9.0) + floor(uTime * 14.0));
        transformed += normal * (n - 0.5) * uJitter * 2.0;
        transformed += normal * sin(wp.y * 23.0 + uTime * 3.0) * 0.006;`);
  };
  return m;
}

class Limb {
  constructor(parent, r0, r1, m) {
    const g = new THREE.CylinderGeometry(r1, r0, 1, 7, 3);
    g.translate(0, 0.5, 0);
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.castShadow = true;
    parent.add(this.mesh);
  }
  set(a, b) {
    const d = b.clone().sub(a);
    const len = d.length();
    this.mesh.position.copy(a);
    this.mesh.quaternion.setFromUnitVectors(UP, d.divideScalar(len || 1));
    this.mesh.scale.set(1, len, 1);
  }
}

function ik(a, t, l1, l2, pole) {
  const dir = t.clone().sub(a);
  let d = dir.length();
  d = clamp(d, 0.05, (l1 + l2) * 0.999);
  dir.normalize();
  const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const sinA = Math.sqrt(1 - cosA * cosA);
  const perp = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir)));
  if (perp.lengthSq() < 1e-6) perp.set(0, 0, 1);
  perp.normalize();
  const knee = a.clone().addScaledVector(dir, l1 * cosA).addScaledVector(perp, l1 * sinA);
  const end = a.clone().addScaledVector(dir, d);
  return { knee, end };
}

export class EchoModelLegacy {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'echo';
    this.mat = bodyMaterial();
    this.refl = new THREE.MeshStandardMaterial({ color: 0xbfc4b8, roughness: 0.25, metalness: 0.9, emissive: new THREE.Color(0xdfe6d0), emissiveIntensity: 0 });
    this.eyeMat = new THREE.MeshStandardMaterial({ color: 0x050505, emissive: new THREE.Color(0xd8e8c8), emissiveIntensity: 0.4, roughness: 0.1, metalness: 0.6 });
    const m = this.mat;
    // Узлы (мировые координаты вычисляются каждый кадр)
    this.L = {
      thighL: new Limb(this.group, 0.09, 0.06, m), shinL: new Limb(this.group, 0.06, 0.035, m), footL: new Limb(this.group, 0.035, 0.02, m),
      thighR: new Limb(this.group, 0.09, 0.06, m), shinR: new Limb(this.group, 0.06, 0.035, m), footR: new Limb(this.group, 0.035, 0.02, m),
      spine1: new Limb(this.group, 0.17, 0.15, m), spine2: new Limb(this.group, 0.15, 0.16, m), neck: new Limb(this.group, 0.06, 0.05, m),
      upperL: new Limb(this.group, 0.07, 0.05, m), foreL: new Limb(this.group, 0.05, 0.03, m),
      upperR: new Limb(this.group, 0.07, 0.05, m), foreR: new Limb(this.group, 0.05, 0.03, m)
    };
    this.fingers = [];
    for (let h = 0; h < 2; h++) for (let f = 0; f < 3; f++) this.fingers.push(new Limb(this.group, 0.018, 0.004, m));
    // Голова: вытянутая, без лица
    const headGeo = new THREE.SphereGeometry(0.15, 12, 10);
    headGeo.scale(0.8, 1.35, 1.1);
    const hp = headGeo.attributes.position;
    for (let i = 0; i < hp.count; i++) {
      const y = hp.getY(i);
      if (y < -0.05) hp.setZ(i, hp.getZ(i) * 0.6 + 0.04);
    }
    headGeo.computeVertexNormals();
    this.head = new THREE.Mesh(headGeo, m);
    this.head.castShadow = true;
    this.group.add(this.head);
    // пасть: вертикальный разрез с рядами игольчатых зубов
    const mouthMat = new THREE.MeshStandardMaterial({ color: 0x120202, roughness: 0.3, emissive: new THREE.Color(0x200000), emissiveIntensity: 0.4 });
    this.mouth = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.23, 0.06), mouthMat);
    this.mouth.position.set(0, -0.06, 0.13);
    this.head.add(this.mouth);
    const toothMat = new THREE.MeshStandardMaterial({ color: 0xd8d0b8, roughness: 0.35 });
    const tg = new THREE.ConeGeometry(0.004, 0.04, 4);
    for (let i = 0; i < 14; i++) {
      for (const s of [-1, 1]) {
        const t = new THREE.Mesh(tg, toothMat);
        const len = 0.5 + Math.random() * 1.1;
        t.scale.set(1, len, 1);
        t.position.set(s * (0.03 + Math.random() * 0.006), -0.155 + i * 0.015 + Math.random() * 0.006, 0.152 + Math.random() * 0.01);
        t.rotation.z = (s * Math.PI) / 2 + (Math.random() - 0.5) * 0.7;
        t.rotation.x = (Math.random() - 0.5) * 0.5;
        this.head.add(t);
      }
    }
    // глаза: несимметричные, отражают свет
    for (const [x, y, r] of [[-0.055, 0.07, 0.022], [0.06, 0.09, 0.016], [0.02, 0.13, 0.01]]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), this.eyeMat);
      e.position.set(x, y, 0.12);
      this.head.add(e);
    }
    // грудная клетка
    const chestGeo = new THREE.SphereGeometry(0.26, 10, 8);
    chestGeo.scale(1.0, 1.25, 0.75);
    this.chest = new THREE.Mesh(chestGeo, m);
    this.chest.castShadow = true;
    this.group.add(this.chest);
    // светоотражающие обрывки (полосы с костюмов спасателей)
    this.reflectors = [];
    const strips = [[this.chest, 0.05, 0.08, 0.17, 0.35, 0.03], [this.chest, -0.12, -0.1, 0.16, 0.25, 0.025], [this.head, 0.06, 0.06, 0.13, 0.08, 0.02]];
    for (const [par, x, y, z, w, h] of strips) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.01), this.refl);
      s.position.set(x, y, z);
      s.rotation.z = rand(-0.6, 0.6);
      par.add(s);
      this.reflectors.push(s);
    }
    this.armStrip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.025, 0.01), this.refl);
    this.L.upperR.mesh.add(this.armStrip);
    this.armStrip.position.set(0.06, 0.5, 0);
    this.armStrip.rotation.y = Math.PI / 2;

    // состояние анимации
    this.t = 0;
    this.feet = [new THREE.Vector3(), new THREE.Vector3()];
    this.footFrom = [new THREE.Vector3(), new THREE.Vector3()];
    this.footTo = [new THREE.Vector3(), new THREE.Vector3()];
    this.stepT = [1, 1];
    this.stepping = -1;
    this.lastStepLeg = 1;
    this.headOff = new THREE.Vector2();
    this.headTarget = new THREE.Vector2();
    this.headTimer = 0;
    this.headTilt = 0;
    this.headTiltT = 0;
    this.attackT = 0;
    this.lean = 0;
    this.initialized = false;
    this.onFootstep = null;
    this.freezeT = 0;
  }

  reset(pos, yaw) {
    this.root = pos;
    this.yaw = yaw;
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const p = this.local(side * 0.25, 0, 0.05);
      this.feet[i].copy(p);
      this.footTo[i].copy(p);
      this.stepT[i] = 1;
    }
    this.initialized = true;
  }

  local(x, y, z) {
    // точка в системе тела (yaw), начало — в группе (ноги на земле)
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    return new THREE.Vector3(this.root.x + x * c + z * s, this.root.y + y, this.root.z - x * s + z * c);
  }

  /**
   * ctx: { pos (Vector3, ноги), yaw, speed (м/с), state, look (Vector3|null), attack (0..1), crouch(0..1), groundY(fn) }
   */
  update(dt, ctx) {
    this.t += dt;
    this.root = ctx.pos;
    this.yaw = ctx.yaw;
    this.mat.userData.uniforms.uTime.value = this.t;
    this.mat.userData.uniforms.uJitter.value = ctx.state === 'chasing' || ctx.state === 'attacking' ? 0.03 : 0.012;
    if (!this.initialized) this.reset(ctx.pos, ctx.yaw);
    // «рваные» кадры — изредка замирает на долю секунды
    if (this.freezeT > 0) {
      this.freezeT -= dt;
      return;
    }
    if (Math.random() < dt * 0.15) this.freezeT = rand(0.05, 0.18);

    const speed = ctx.speed;
    const sn = clamp(speed / 5, 0, 1);
    const crouch = ctx.crouch || 0;
    this.lean = damp(this.lean, 0.25 + sn * 0.6 + crouch * 0.5, 5, dt);
    this.attackT = damp(this.attackT, ctx.attack || 0, 14, dt);

    // ---- ноги: перестановка ступней ----
    const stride = 0.55 + sn * 0.8;
    const fwdAhead = clamp(speed * 0.18, 0, 0.6);
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const ideal = this.local(side * 0.24, 0, fwdAhead);
      ideal.y = ctx.groundY ? ctx.groundY(ideal) : ctx.pos.y;
      if (this.stepT[i] >= 1 && this.stepping !== 1 - i) {
        const d = ideal.distanceTo(this.feet[i]);
        if (d > stride || (speed < 0.1 && d > 0.3 && this.lastStepLeg !== i)) {
          this.footFrom[i].copy(this.feet[i]);
          this.footTo[i].copy(ideal);
          this.stepT[i] = 0;
          this.stepping = i;
          this.lastStepLeg = i;
        }
      }
      if (this.stepT[i] < 1) {
        // левая нога волочится: шаг медленнее и ниже
        const dur = (i === 0 ? 0.42 : 0.26) / (0.6 + sn);
        this.stepT[i] = Math.min(1, this.stepT[i] + dt / dur);
        const t = this.stepT[i];
        const e = t * t * (3 - 2 * t);
        this.feet[i].lerpVectors(this.footFrom[i], this.footTo[i], e);
        this.feet[i].y += Math.sin(t * Math.PI) * (i === 0 ? 0.05 : 0.22) * (0.5 + sn);
        if (t >= 1) {
          this.stepping = -1;
          this.onFootstep?.(this.feet[i], i);
        }
      }
    }
    // ---- корпус ----
    const bob = Math.sin(this.t * (4 + sn * 6)) * 0.04 * (0.3 + sn);
    const hipH = 1.12 - crouch * 0.35 - sn * 0.1 + bob;
    const hip = this.local(0, hipH, 0);
    const lean = this.lean + this.attackT * 0.4;
    const spineDir = new THREE.Vector3(0, Math.cos(lean), Math.sin(lean));
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const rot = (v) => new THREE.Vector3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c);
    const sd = rot(spineDir);
    const mid = hip.clone().addScaledVector(sd, 0.45);
    const sway = Math.sin(this.t * 1.3) * 0.05;
    const chestP = mid.clone().addScaledVector(rot(new THREE.Vector3(sway, Math.cos(lean * 1.3), Math.sin(lean * 1.3))), 0.45);
    this.L.spine1.set(hip, mid);
    this.L.spine2.set(mid, chestP);
    this.chest.position.copy(chestP).addScaledVector(sd, -0.1);
    this.chest.quaternion.setFromUnitVectors(UP, sd);
    // ---- шея и голова ----
    const neckBase = chestP.clone();
    const neckDir = rot(new THREE.Vector3(0, 0.55, 0.85 + this.attackT * 0.3)).normalize();
    const headP = neckBase.clone().addScaledVector(neckDir, 0.42);
    this.L.neck.set(neckBase, headP);
    this.headTimer -= dt;
    if (this.headTimer <= 0) {
      this.headTimer = rand(0.25, 1.4);
      this.headTarget.set(rand(-0.9, 0.9), rand(-0.4, 0.4));
      if (Math.random() < 0.18) {
        this.headTiltT = rand(0.4, 1.4);
        this.headTilt = rand(0.9, 1.6) * (Math.random() < 0.5 ? -1 : 1);
      }
    }
    // резкие «саккады»
    this.headOff.x = damp(this.headOff.x, this.headTarget.x, 22, dt);
    this.headOff.y = damp(this.headOff.y, this.headTarget.y, 22, dt);
    this.headTiltT -= dt;
    const tilt = this.headTiltT > 0 ? this.headTilt : 0;
    this.head.position.copy(headP);
    let hy = this.yaw + this.headOff.x * 0.5;
    let hp = this.headOff.y * 0.4 - 0.2;
    if (ctx.look) {
      const dl = ctx.look.clone().sub(headP);
      hy = Math.atan2(dl.x, dl.z) + this.headOff.x * 0.15;
      hp = -Math.atan2(dl.y, Math.hypot(dl.x, dl.z)) + this.headOff.y * 0.1;
    }
    this.head.rotation.set(hp, hy, tilt * (this.headTiltT > 0 ? 1 : 0), 'YXZ');
    // ---- ноги (IK) ----
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const hipP = hip.clone().add(rot(new THREE.Vector3(side * 0.16, -0.05, 0)));
      // пятка поднята — «цифровая» стопа
      const ankle = this.feet[i].clone().add(rot(new THREE.Vector3(0, 0.22, -0.18)));
      const pole = rot(new THREE.Vector3(side * 0.2, 0, 1));
      const { knee, end } = ik(hipP, ankle, 0.66, 0.72, pole);
      this.L[i === 0 ? 'thighL' : 'thighR'].set(hipP, knee);
      this.L[i === 0 ? 'shinL' : 'shinR'].set(knee, end);
      this.L[i === 0 ? 'footL' : 'footR'].set(end, this.feet[i].clone().add(rot(new THREE.Vector3(0, 0.01, 0.12))));
    }
    // ---- руки: длинные, почти до земли; при атаке тянутся вперёд ----
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const sh = chestP.clone().add(rot(new THREE.Vector3(side * 0.28, -0.05, 0.02)));
      const swing = Math.sin(this.t * (3 + sn * 5) + (i ? Math.PI : 0)) * (0.15 + sn * 0.45);
      let hand = this.local(side * (0.42 + sn * 0.1), 0.12 + (i === 0 ? 0.05 : 0.2), 0.25 + swing);
      hand.y = Math.max(hand.y, (ctx.groundY ? ctx.groundY(hand) : ctx.pos.y) + 0.06);
      if (this.attackT > 0.05) {
        const reach = ctx.look ? ctx.look.clone() : this.local(0, 1.3, 1.6);
        hand = hand.lerp(reach.add(rot(new THREE.Vector3(side * 0.25, 0, 0))), this.attackT);
      }
      const pole = rot(new THREE.Vector3(side, -0.3, -0.6));
      const { knee: elbow, end } = ik(sh, hand, 0.95, 1.05, pole);
      this.L[i === 0 ? 'upperL' : 'upperR'].set(sh, elbow);
      this.L[i === 0 ? 'foreL' : 'foreR'].set(elbow, end);
      const fd = end.clone().sub(elbow).normalize();
      for (let f = 0; f < 3; f++) {
        const spread = rot(new THREE.Vector3((f - 1) * 0.35, 0, 0));
        const tip = end.clone().addScaledVector(fd.clone().add(spread).normalize(), 0.32);
        tip.y -= 0.05;
        this.fingers[i * 3 + f].set(end, tip);
      }
    }
  }

  /** Отблеск полос в луче фонаря. */
  setReflect(level) {
    this.refl.emissiveIntensity = level * 1.4;
    this.eyeMat.emissiveIntensity = 0.4 + level * 2.5;
  }

  dispose() {
    this.group.traverse((o) => o.geometry && o.geometry.dispose());
    this.mat.dispose();
    this.refl.dispose();
    this.eyeMat.dispose();
  }
}
