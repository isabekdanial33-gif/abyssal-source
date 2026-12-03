// Тело игрока (как в Hello Neighbor): видны только ноги — анимированная раскрашенная модель
// (Soldier.glb, анимации Idle/Walk/Run; верх тела скрыт), и кисть с фонарём в кадре.
// Кисть и предмет рисуются отдельным слоем поверх мира, поэтому не проваливаются в стены.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mat } from '../world/materials.js';
import { makeItemModel } from './ItemModels.js';
import { damp } from '../core/utils.js';
import { ITEMS } from '../data/items.js';
import { ViewArm } from './ViewArm.js';

const UP = new THREE.Vector3(0, 1, 0);

class Seg {
  constructor(parent, r0, r1, m) {
    const g = new THREE.CylinderGeometry(r1, r0, 1, 8);
    g.translate(0, 0.5, 0);
    this.mesh = new THREE.Mesh(g, m);
    parent.add(this.mesh);
  }
  set(a, b) {
    const d = b.clone().sub(a);
    const len = d.length() || 0.001;
    this.mesh.position.copy(a);
    this.mesh.quaternion.setFromUnitVectors(UP, d.divideScalar(len));
    this.mesh.scale.set(1, len, 1);
  }
}

export class PlayerBody {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    game.scene.scene.add(this.group);
    this.phase = 0;
    this.crouch = 0;
    this.model = null;
    // запасные процедурные ноги — пока модель не загрузилась
    const pants = new THREE.MeshStandardMaterial({ color: 0x3b4436, roughness: 0.85 });
    const boots = new THREE.MeshStandardMaterial({ color: 0x1a1612, roughness: 0.6 });
    this.fallback = new THREE.Group();
    this.group.add(this.fallback);
    this.legs = [0, 1].map(() => ({ thigh: new Seg(this.fallback, 0.085, 0.07, pants), shin: new Seg(this.fallback, 0.065, 0.05, pants), foot: new Seg(this.fallback, 0.055, 0.05, boots) }));
    this.loadModel();

    // ---------- кисть с фонарём (слой поверх мира) ----------
    this.view = new THREE.Group();
    game.scene.viewCam.add(this.view);
    const glove = new THREE.MeshStandardMaterial({ color: 0x1c1b19, roughness: 0.85 });
    const cuffM = new THREE.MeshStandardMaterial({ color: 0x6a3414, roughness: 0.9 });
    const hand = new THREE.Group();
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.035, 0.09), glove);
    palm.position.set(0, -0.025, 0.0);
    hand.add(palm);
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.0095, 0.03, 3, 6), glove);
      f.rotation.z = Math.PI / 2;
      f.position.set(-0.03 + i * 0.02, 0.012, -0.03 + i * 0.004);
      f.rotation.y = 0.15;
      hand.add(f);
    }
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.035, 3, 6), glove);
    thumb.position.set(-0.045, 0.0, 0.025);
    thumb.rotation.set(0.4, 0, 0.9);
    hand.add(thumb);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.05, 10), cuffM);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.set(0, -0.02, 0.07);
    hand.add(cuff);
    this.heldSlot = new THREE.Group();
    this.heldSlot.position.set(0, 0.012, -0.04);
    hand.add(this.heldSlot);
    this.heldCache = {};
    this.held = null;
    this.view.add(hand);
    // настоящая рука модели спасателя; процедурная — только пока модель грузится
    this.oldHand = hand.children.filter((c) => c !== this.heldSlot);
    this.arm = new ViewArm(hand);
    this.gripPos = new THREE.Vector3(0.0, 0.09, 0.03);
    this.gripRot = new THREE.Euler(0, 0, 0);
    this._gp = new THREE.Vector3(); this._gq = new THREE.Quaternion();
    this.viewBase = new THREE.Vector3(0.19, -0.2, -0.36);
    this.view.position.copy(this.viewBase);
  }

  loadModel() {
    const loader = new GLTFLoader();
    loader.load('./models/rescuer.glb', (gltf) => {
      const m = gltf.scene;
      m.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.frustumCulled = false;
        }
        if (o.isBone && /DEF-neck$/.test(o.name) && !this.headBone) this.headBone = o;
        if (o.isBone && /DEF-upper_arm\.?[LR]$/.test(o.name)) (this.armBones = this.armBones || []).push(o);
      });
      this.mixer = new THREE.AnimationMixer(m);
      this.actions = {};
      // анимации Quaternius UAL: логическое имя → клип
      const CLIPS = { Idle: 'Idle_Loop', Walk: 'Walk_Loop', Run: 'Jog_Fwd_Loop', CrouchIdle: 'Crouch_Idle_Loop', CrouchWalk: 'Crouch_Fwd_Loop', Air: 'Jump_Loop', Swim: 'Swim_Fwd_Loop', SwimIdle: 'Swim_Idle_Loop' };
      for (const [k, n] of Object.entries(CLIPS)) { const clip = gltf.animations.find((c) => c.name === n); if (clip) this.actions[k] = this.mixer.clipAction(clip); }
      for (const a of Object.values(this.actions)) {
        a.play();
        a.setEffectiveWeight(0);
      }
      this.weights = { Idle: 1, Walk: 0, Run: 0, CrouchIdle: 0, CrouchWalk: 0, Air: 0, Swim: 0, SwimIdle: 0 };
      this.model = m;
      this.group.add(m);
      this.fallback.visible = false;
    }, undefined, (e) => {
      console.info('[PlayerBody] модель не загружена, используются процедурные ноги', e?.message || e);
    });
  }

  /** Короткое движение руки к точке (нажать кнопку, взять предмет). */
  reach(target) {
    this.reachT = 0.0001;
    this.reachTarget = target || null;
  }

  /** Показать предмет в руке. */
  setHeld(id) {
    if (this.held) this.heldSlot.remove(this.held);
    this.held = null;
    if (!id) return;
    if (!this.heldCache[id]) {
      const m = makeItemModel(ITEMS[id]?.model || id, { color: ITEMS[id]?.color });
      if (id === 'flashlight') m.rotation.y = Math.PI / 2;
      else if (id === 'crowbar' || id === 'axe' || id === 'pipe') {
        // оружие держим рукоятью в кулаке, остриём вверх и чуть вперёд
        m.rotation.set(0.25, 0.75, 0.85);
        m.scale.setScalar(0.62);
        m.position.set(-0.02, 0.03, 0.0);
      }
      else if (id === 'medkit') m.scale.setScalar(0.7);
      const wrap = new THREE.Group();
      wrap.add(m);
      this.heldCache[id] = wrap;
    }
    this.held = this.heldCache[id];
    this.held.position.set(0, 0, 0);
    this.held.rotation.set(0, 0, 0);
    this.heldSlot.add(this.held);
  }

  update(dt) {
    const g = this.game;
    const p = g.player;
    const vis = p.mode !== 'hidden' && p.mode !== 'dead' && g.mode === 'game' && (!p.cine || p.cineHands);
    this.group.visible = (vis && p.mode !== 'ladder' && p.mode !== 'swim') || (p.thirdPerson && vis);
    this.view.visible = vis && !!this.held && !p.thirdPerson;
    if (!vis) return;
    const yaw = p.yaw;
    const s = Math.sin(yaw), c = Math.cos(yaw);
    const fwd = new THREE.Vector3(-s, 0, -c), right = new THREE.Vector3(c, 0, -s);
    this.crouch = damp(this.crouch, p.crouching ? 1 : 0, 10, dt);
    const move = p.moveAmount;
    const back = fwd.clone().multiplyScalar(-0.24 - this.crouch * 0.1);
    if (this.model) {
      const m = this.model;
      m.position.set(p.pos.x + back.x, p.pos.y - this.crouch * 0.35, p.pos.z + back.z);
      m.rotation.y = yaw;
      m.position.set(p.pos.x + (p.thirdPerson ? 0 : back.x), p.pos.y, p.pos.z + (p.thirdPerson ? 0 : back.z));
      // смешивание анимаций по скорости
      const speed = Math.hypot(p.hvel.x, p.hvel.y);
      const air = !p.body.onGround && p.mode === 'normal';
      const mv = speed >= 0.4, cr = p.crouching, sw = p.mode === 'swim';
      const target = { Idle: 0, Walk: 0, Run: 0, CrouchIdle: 0, CrouchWalk: 0, Air: 0, Swim: 0, SwimIdle: 0 };
      if (sw) target[mv ? 'Swim' : 'SwimIdle'] = 1;
      else if (air) target.Air = 1;
      else if (cr) target[mv ? 'CrouchWalk' : 'CrouchIdle'] = 1;
      else target[!mv ? 'Idle' : speed < 3.6 ? 'Walk' : 'Run'] = 1;
      for (const k of Object.keys(target)) {
        this.weights[k] = damp(this.weights[k], target[k], 8, dt);
        this.actions[k]?.setEffectiveWeight(this.weights[k]);
      }
      // движение назад: шаги проигрываются в обратную сторону
      const fwdSpeed = p.hvel.x * fwd.x + p.hvel.y * fwd.z;
      const backK = fwdSpeed < -0.3 ? -1 : 1;
      if (this.actions.Walk) this.actions.Walk.timeScale = Math.max(0.6, speed / 1.6) * backK;
      if (this.actions.Run) this.actions.Run.timeScale = Math.max(0.7, speed / 4.2) * backK;
      if (this.actions.CrouchWalk) this.actions.CrouchWalk.timeScale = Math.max(0.6, speed / 1.2) * backK;
      this.mixer.update(dt);
      // скрыть верх тела: видны только ноги
      // от первого лица голова скрыта (иначе камера внутри неё)
      if (this.headBone) this.headBone.scale.setScalar(p.thirdPerson ? 1 : 0.0001);
      for (const b of this.armBones || []) b.scale.setScalar(p.thirdPerson ? 1 : 0.0001);
    } else {
      this.phase += dt * (p.running ? 9 : p.crouching ? 4.5 : 6.5) * Math.min(1, move * 3);
      const hip = new THREE.Vector3(p.pos.x, p.pos.y + 0.95 - this.crouch * 0.42, p.pos.z).add(back);
      for (let i = 0; i < 2; i++) {
        const side = i ? 1 : -1;
        const ph = this.phase + (i ? Math.PI : 0);
        const swing = Math.sin(ph) * 0.42 * Math.min(1, move * 2);
        const lift = Math.max(0, Math.cos(ph)) * 0.16 * Math.min(1, move * 2);
        const h = hip.clone().addScaledVector(right, side * 0.11);
        const foot = new THREE.Vector3(p.pos.x, p.pos.y + 0.06 + lift, p.pos.z).addScaledVector(right, side * 0.13).add(back).addScaledVector(fwd, swing + this.crouch * 0.15);
        const mid = h.clone().lerp(foot, 0.5).addScaledVector(fwd, 0.12 + this.crouch * 0.35 + lift * 0.6);
        this.legs[i].thigh.set(h, mid);
        this.legs[i].shin.set(mid, foot);
        this.legs[i].foot.set(foot.clone().addScaledVector(fwd, -0.05), foot.clone().addScaledVector(fwd, 0.17).setY(p.pos.y + 0.04 + lift * 0.5));
      }
    }
    // предмет — в кулаке настоящей руки
    if (this.arm?.ready) {
      if (this.oldHand[0]?.visible) for (const o of this.oldHand) o.visible = false;
      this.arm.apply();
      if (this.arm.gripTransform(this._gp, this._gq)) {
        // предмет в середине ладони, направлен вперёд по взгляду
        this.heldSlot.position.copy(this.gripPos).applyQuaternion(this._gq).add(this._gp);
        this.heldSlot.quaternion.setFromEuler(this.gripRot);
      }
    }
    // линза светится только при включённом фонаре
    if (this.held && !this._lens?.parent) this._lens = this.heldCache.flashlight?.getObjectByName('lens');
    if (this._lens) this._lens.material.emissiveIntensity = 0.05 + g.flashlight.level * 2;
    // кисть: покачивание и рывок при броске
    const t = g.time;
    const bob = p.bobAmt;
    p.throwAnim = Math.max(0, (p.throwAnim || 0) - dt * 3);
    const th = p.throwAnim;
    const fl = g.flashlight;
    this.view.position.set(
      this.viewBase.x + Math.cos(p.bobT) * bob * 0.6 - fl.sway.x * 0.3,
      this.viewBase.y + Math.abs(Math.sin(p.bobT)) * bob * 0.8 + Math.sin(t * 1.3) * 0.004 + fl.sway.y * 0.3 - th * 0.08,
      this.viewBase.z + th * 0.05
    );
    this.view.rotation.set(fl.sway.y * 0.5 - th * 0.5, -fl.sway.x * 0.5, 0);
    // рука вперёд к цели и обратно
    if (this.reachT > 0) {
      this.reachT += dt / 0.42;
      const k = Math.min(1, this.reachT);
      const e = Math.sin(k * Math.PI);
      this.view.position.z -= 0.16 * e;
      this.view.position.x -= 0.06 * e;
      this.view.position.y += 0.05 * e;
      this.view.rotation.x -= 0.35 * e;
      if (k >= 1) this.reachT = 0;
    }
    // источник света — у самой камеры (не дальше радиуса игрока), иначе у стены он оказывается за ней
    g.flashlight.spot.position.set(this.view.position.x * 0.5, this.view.position.y * 0.5 + 0.02, 0.02);
  }
}
