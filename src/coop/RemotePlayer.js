// Напарник в мире: та же модель персонажа (Soldier.glb) целиком, с анимациями, именем над головой и фонарём.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

let gltfPromise = null;
const loadSoldier = () => (gltfPromise ||= new GLTFLoader().loadAsync('./models/Soldier.glb'));

function nameSprite(text) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 96;
  const x = c.getContext('2d');
  x.font = '600 44px Bahnschrift, "Arial Narrow", Arial, sans-serif';
  const w = Math.min(500, x.measureText(text).width + 48);
  x.fillStyle = 'rgba(2, 12, 14, 0.62)';
  x.fillRect((512 - w) / 2, 14, w, 66);
  x.fillStyle = '#bdfcff';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(text, 256, 48);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: true, transparent: true }));
  s.scale.set(0.62, 0.118, 1);
  return s;
}

export class RemotePlayer {
  constructor(game, name) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = 'coop-remote-player';
    this.group.visible = false;
    this.target = { x: 0, y: -1000, z: 0, yaw: 0, pitch: 0 };
    this.lastUpdate = 0;
    this.moving = false;
    this.running = false;
    this.crouching = false;
    this.name = name || 'Игрок';
    this.label = nameSprite(this.name);
    this.label.position.y = 2.05;
    this.group.add(this.label);
    // фонарь напарника: свет создаётся сразу (чтобы не было перекомпиляции шейдеров при включении)
    this.flash = new THREE.SpotLight(0xfff1dc, 0, 22, 0.42, 0.55, 1.6);
    this.flash.castShadow = false;
    this.flashTarget = new THREE.Object3D();
    game.scene.scene.add(this.flash, this.flashTarget);
    this.flash.target = this.flashTarget;
    game.scene.scene.add(this.group);
    loadSoldier().then((gltf) => this.attach(gltf)).catch((e) => console.warn('[Co-op] модель напарника', e));
  }

  attach(gltf) {
    if (this.disposed) return;
    const model = cloneSkinned(gltf.scene);
    // ориентация как у тела игрока (PlayerBody: rotation.y = yaw)
    model.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
      }
    });
    this.model = model;
    this.group.add(model);
    this.mixer = new THREE.AnimationMixer(model);
    this.actions = {};
    for (const clip of gltf.animations) {
      const a = this.mixer.clipAction(clip);
      a.play();
      a.setEffectiveWeight(clip.name === 'Idle' ? 1 : 0);
      this.actions[clip.name] = a;
    }
  }

  setName(name) {
    if (!name || name === this.name) return;
    this.name = name;
    this.group.remove(this.label);
    this.label.material.map.dispose();
    this.label = nameSprite(name);
    this.label.position.y = 2.05;
    this.group.add(this.label);
  }

  setState(s) {
    if (!s?.p) return;
    this.state = s;
    [this.target.x, this.target.y, this.target.z] = s.p;
    this.target.yaw = +s.yaw || 0;
    this.target.pitch = +s.pitch || 0;
    this.zone = s.zone || null;
    this.moving = !!s.moving;
    this.running = !!s.running;
    this.crouching = !!s.crouching;
    this.dead = s.mode === 'dead' || (s.health ?? 100) <= 0;
    this.flashOn = !!s.fl;
    this.lastUpdate = performance.now();
    if (!this.group.visible) {
      this.group.position.set(this.target.x, this.target.y, this.target.z);
      this.group.rotation.y = this.target.yaw;
    }
  }

  update(dt) {
    const g = this.game;
    const online = performance.now() - this.lastUpdate < 4000;
    const show = online && g.mode === 'game' && !this.dead && this.target.y > -900;
    this.group.visible = show;
    if (!show) {
      this.flash.intensity = 0;
      return;
    }
    const a = Math.min(1, dt * 10);
    this.group.position.x += (this.target.x - this.group.position.x) * a;
    this.group.position.y += (this.target.y - this.group.position.y) * a;
    this.group.position.z += (this.target.z - this.group.position.z) * a;
    let turn = this.target.yaw - this.group.rotation.y;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    this.group.rotation.y += turn * a;
    if (this.model) this.model.scale.y = this.crouching ? 0.72 : 1;
    if (this.mixer) {
      const want = this.running ? 'Run' : this.moving ? 'Walk' : 'Idle';
      for (const [n, act] of Object.entries(this.actions)) {
        const w = act.getEffectiveWeight();
        act.setEffectiveWeight(w + ((n === want ? 1 : 0) - w) * Math.min(1, dt * 8));
      }
      this.mixer.update(dt);
    }
    // фонарь — из груди по направлению взгляда
    const yaw = this.group.rotation.y, pitch = this.target.pitch;
    const eye = this.group.position.clone();
    eye.y += this.crouching ? 1.05 : 1.45;
    const dir = new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    this.flash.position.copy(eye).addScaledVector(dir, 0.35);
    this.flashTarget.position.copy(eye).addScaledVector(dir, 6);
    this.flash.intensity = this.flashOn ? 38 : 0;
  }

  dispose() {
    this.disposed = true;
    this.group.removeFromParent();
    this.flash.removeFromParent();
    this.flashTarget.removeFromParent();
    this.label.material.map.dispose();
    this.label.material.dispose();
  }
}
