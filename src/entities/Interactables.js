// Интерактивные объекты: предметы, документы, диктофоны, переключатели, терминалы, укрытия, бросаемые предметы.
import * as THREE from 'three';
import { makeItemModel } from './ItemModels.js';
import { ITEMS } from '../data/items.js';
import { DOCUMENTS, RECORDINGS } from '../data/documents.js';
import { makeScreen } from '../world/textures.js';
import { mat } from '../world/materials.js';

class Base {
  constructor(game, zoneId, opts = {}) {
    this.game = game;
    this.zone = zoneId;
    this.id = opts.id;
    this.range = opts.range || 2.2;
    this.alive = true;
  }
  get object3D() {
    return this.root;
  }
  dispose() {
    this.alive = false;
    this.game.interaction.remove(this);
    this.root?.parent?.remove(this.root);
  }
}

/** Подбираемый предмет инвентаря. */
export class Pickup extends Base {
  constructor(game, zone, opts) {
    super(game, zone.id, opts);
    this.item = opts.item;
    this.count = opts.count || 1;
    this.onPickup = opts.onPickup;
    this.id = opts.id || `${zone.id}:pick:${opts.item}:${opts.pos.x.toFixed(1)},${opts.pos.z.toFixed(1)}`;
    if (game.state.picked[this.id]) {
      this.alive = false;
      return;
    }
    const def = ITEMS[this.item];
    this.root = makeItemModel(def?.model || 'box', { color: def?.color });
    this.root.position.copy(opts.pos);
    this.root.rotation.y = opts.rot ?? Math.random() * 6;
    zone.group.add(this.root);
    game.interaction.add(this);
  }
  getPrompt() {
    return `Взять: ${ITEMS[this.item]?.name || this.item}${this.count > 1 ? ' ×' + this.count : ''}`;
  }
  interact() {
    if (!this.game.inventory.add(this.item, this.count)) return;
    this.game.state.picked[this.id] = true;
    this.onPickup?.(this.game);
    this.game.events.emit('pickup', this.item, this);
    // плавно «прилетает» в руку и уменьшается
    const g = this.game;
    const root = this.root;
    this.alive = false;
    g.interaction.remove?.(this);
    if (root && root.parent) {
      const from = root.getWorldPosition(new THREE.Vector3());
      const parent = root.parent;
      let t = 0;
      const s0 = root.scale.clone();
      const step = () => {
        t += 1 / 60;
        const k = Math.min(1, t / 0.28);
        const e = k * k;
        const cam = g.scene.camera;
        const to = cam.position.clone().add(new THREE.Vector3(0.18, -0.32, -0.35).applyQuaternion(cam.quaternion));
        const w = from.clone().lerp(to, e);
        root.position.copy(parent.worldToLocal(w));
        root.scale.copy(s0).multiplyScalar(1 - e * 0.7);
        root.rotation.y += 0.25;
        if (k < 1) requestAnimationFrame(step);
        else this.dispose();
      };
      requestAnimationFrame(step);
    } else this.dispose();
  }
}

/** Документ (читается, остаётся в мире). */
export class DocItem extends Base {
  constructor(game, zone, opts) {
    super(game, zone.id, opts);
    this.doc = opts.doc;
    this.onRead = opts.onRead;
    const d = DOCUMENTS[this.doc];
    if (opts.mesh) this.root = opts.mesh;
    else {
      this.root = makeItemModel(opts.model || (d?.kind === 'log' ? 'clipboard' : 'paper'), { lines: [d?.title?.slice(0, 22) || '', '— — — — —', '— — — —', '— — — — —'] });
      this.root.position.copy(opts.pos);
      if (opts.wall) this.root.rotation.set(Math.PI / 2, opts.rot ?? 0, 0, 'YXZ');
      else this.root.rotation.y = opts.rot ?? 0;
      zone.group.add(this.root);
    }
    game.interaction.add(this);
  }
  getPrompt() {
    const d = DOCUMENTS[this.doc];
    return `Прочитать: ${d?.title || 'документ'}`;
  }
  interact() {
    this.game.story.readDocument(this.doc);
    this.onRead?.(this.game);
  }
}

/** Диктофон / аудиожурнал. */
export class RecItem extends Base {
  constructor(game, zone, opts) {
    super(game, zone.id, opts);
    this.rec = opts.rec;
    this.root = makeItemModel('dictaphone');
    this.root.position.copy(opts.pos);
    this.root.rotation.y = opts.rot ?? 0;
    zone.group.add(this.root);
    this.onPlayed = opts.onPlayed;
    game.interaction.add(this);
  }
  getPrompt() {
    if (this.playing) return null;
    return `Прослушать: ${RECORDINGS[this.rec]?.title || 'запись'}`;
  }
  async interact() {
    this.playing = true;
    await this.game.story.playRecording(this.rec, this.root.getWorldPosition(new THREE.Vector3()));
    this.playing = false;
    this.onPlayed?.(this.game);
  }
}

/** Универсальная интерактивная точка (рычаг, кнопка, щиток, вентиль). */
export class Switch extends Base {
  constructor(game, zone, opts) {
    super(game, zone.id, opts);
    this.opts = opts;
    this.hold = opts.hold || 0;
    if (opts.mesh) {
      this.root = opts.mesh;
      if (!this.root.parent) zone.group.add(this.root);
    } else {
      // невидимый объём для наведения
      this.root = new THREE.Mesh(new THREE.BoxGeometry(...(opts.size || [0.5, 0.5, 0.5])), new THREE.MeshBasicMaterial({ visible: false }));
      this.root.position.copy(opts.pos);
      zone.group.add(this.root);
    }
    game.interaction.add(this);
  }
  getPrompt() {
    if (this.opts.enabled && !this.opts.enabled(this.game)) return this.opts.disabledPrompt ? this.opts.disabledPrompt(this.game) : null;
    return typeof this.opts.prompt === 'function' ? this.opts.prompt(this.game) : this.opts.prompt;
  }
  interact() {
    if (this.opts.enabled && !this.opts.enabled(this.game)) {
      this.opts.onDisabled?.(this.game);
      return;
    }
    if (this.opts.sound) this.game.audio.playAt(this.opts.sound, this.root.getWorldPosition(new THREE.Vector3()), { volume: 0.8 });
    this.opts.action?.(this.game, this);
  }
  alt() {
    this.opts.alt?.(this.game, this);
  }
}

/** Терминал с живым экраном. */
export class Terminal extends Switch {
  constructor(game, zone, opts) {
    const screen = makeScreen(512, 320);
    const geo = new THREE.PlaneGeometry(opts.w || 0.5, opts.h || 0.32);
    const m = new THREE.MeshStandardMaterial({ map: screen.texture, emissive: new THREE.Color(0xffffff), emissiveMap: screen.texture, emissiveIntensity: 0.9, roughness: 0.2 });
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.copy(opts.pos);
    mesh.rotation.y = opts.rot || 0;
    if (opts.tilt) mesh.rotation.x = opts.tilt;
    // корпус монитора за экраном — экран всегда «сидит» на физическом устройстве
    const bez = new THREE.Mesh(new THREE.BoxGeometry((opts.w || 0.5) + 0.07, (opts.h || 0.32) + 0.07, 0.06), mat('metalDark'));
    bez.position.set(0, 0, -0.032);
    mesh.add(bez);
    zone.group.add(mesh);
    super(game, zone, { ...opts, mesh });
    this.screen = screen;
    this.mat = m;
    this.setLines(opts.lines || ['NADIR-9 / ТЕРМИНАЛ', '', '> ОЖИДАНИЕ...']);
    if (opts.off) this.setPower(false);
  }
  setLines(lines, opts) {
    this.lines = lines;
    this.screen.draw(lines, opts);
  }
  setPower(on) {
    this.mat.emissiveIntensity = on ? 0.9 : 0;
    this.mat.color.setHex(on ? 0xffffff : 0x050505);
    this.powered = on;
  }
  dispose() {
    super.dispose();
    this.screen.texture.dispose();
    this.mat.dispose();
  }
}

/** Шкаф-укрытие с открывающейся дверцей. */
export class HideLocker extends Base {
  constructor(game, zone, opts) {
    super(game, zone.id, opts);
    const g = new THREE.Group();
    g.position.copy(opts.pos);
    g.rotation.y = opts.rot || 0;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.66, 2.0, 0.6), mat('metal'));
    body.position.y = 1.0;
    // полый шкаф: делаем стенки отдельно, чтобы изнутри было видно щели
    const m = mat('metal');
    const wall = (w, h, d, x, y, z) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      b.castShadow = true;
      g.add(b);
    };
    wall(0.66, 2.0, 0.03, 0, 1.0, -0.29); // спина
    wall(0.03, 2.0, 0.6, -0.315, 1.0, 0);
    wall(0.03, 2.0, 0.6, 0.315, 1.0, 0);
    wall(0.66, 0.03, 0.6, 0, 1.985, 0);
    wall(0.66, 0.06, 0.6, 0, 0.03, 0);
    // дверца с прорезями
    this.doorPivot = new THREE.Group();
    this.doorPivot.position.set(-0.31, 0, 0.29);
    const door = new THREE.Group();
    const dm = mat('metalDark');
    const slats = [];
    for (let i = 0; i < 20; i++) {
      const y = 0.06 + i * 0.096;
      const isSlit = (i >= 13 && i <= 15);
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.62, isSlit ? 0.05 : 0.096, 0.025), dm);
      s.position.set(0.31, y + 0.048, 0);
      door.add(s);
      slats.push(s);
    }
    this.doorPivot.add(door);
    g.add(this.doorPivot);
    zone.group.add(g);
    this.root = g;
    this.yaw = (opts.rot || 0) + Math.PI;
    const fwd = new THREE.Vector3(Math.sin(opts.rot || 0), 0, Math.cos(opts.rot || 0));
    this.pos = opts.pos.clone().setY(opts.pos.y + 1.0);
    this.eyePos = opts.pos.clone().add(new THREE.Vector3(0, 1.52, 0)).addScaledVector(fwd, 0.05);
    this.exitPos = opts.pos.clone().addScaledVector(fwd, 0.85);
    this.collider = game.physics && opts.collider !== false ? (() => {
      const c = { min: [opts.pos.x - 0.33, opts.pos.y, opts.pos.z - 0.33], max: [opts.pos.x + 0.33, opts.pos.y + 2, opts.pos.z + 0.33], kind: 'prop', surface: 'metal', blocksSight: true, hide: this };
      game.physics.addDynamic(c);
      return c;
    })() : null;
    this.anim = 0;
    game.interaction.add(this);
    game.hideSpots.push(this);
  }
  getPrompt() {
    if (this.game.player.mode === 'hidden') return null;
    return 'Спрятаться в шкафу';
  }
  interact() {
    this.anim = 1;
    this.game.player.enterHide(this);
  }
  update(dt) {
    const target = this.game.player.hideSpot === this ? 0 : 0;
    if (this.anim > 0) this.anim = Math.max(0, this.anim - dt * 2.5);
    this.doorPivot.rotation.y = -Math.sin(Math.min(1, this.anim) * Math.PI) * 1.4 + target;
  }
  dispose() {
    super.dispose();
    if (this.collider) this.game.physics.removeDynamic(this.collider);
    const i = this.game.hideSpots.indexOf(this);
    if (i >= 0) this.game.hideSpots.splice(i, 1);
  }
}

/** Бросаемый предмет: бутылка, банка, обрезок трубы. Шум при падении отвлекает существо. */
export class Throwable extends Base {
  constructor(game, zone, opts) {
    super(game, zone.id, opts);
    this.kind = opts.kind || 'bottle';
    this.root = makeItemModel(this.kind);
    this.root.position.copy(opts.pos);
    zone.group.add(this.root);
    this.zoneGroup = zone.group;
    this.body = null;
    this.carried = false;
    game.interaction.add(this);
  }
  getPrompt() {
    if (this.carried || this.broken) return null;
    const n = { bottle: 'бутылку', can: 'банку', pipe: 'обрезок трубы' }[this.kind];
    return n ? `Поднять ${n}` : `Взять: ${ITEMS[this.kind]?.name || this.kind}`;
  }
  interact() {
    if (!this.game.inventory.add(this.kind)) return;
    if (this.body) this.game.physics.removeBody(this.body);
    this.body = null;
    this.game.hand.equip(this.kind);
    this.dispose();
  }
  onCarry() {
    this.root.removeFromParent();
    this.game.scene.viewCam.add(this.root);
    this.root.position.set(0.22, -0.22, -0.45);
    this.root.rotation.set(0.3, 0.4, this.kind === 'pipe' ? 0.6 : 0);
  }
  release(pos, vel) {
    this.carried = false;
    this.root.removeFromParent();
    this.zoneGroup.add(this.root);
    this.root.position.copy(pos);
    const self = this;
    this.body = this.game.physics.addBody({
      pos: pos.clone(), vel: vel.clone(), radius: this.kind === 'pipe' ? 0.06 : 0.05, restitution: this.kind === 'bottle' ? 0.2 : 0.35,
      mesh: this.root, zone: this.zone,
      angVel: new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8),
      onImpact(speed, surface, p) {
        if (self.kind === 'bottle' && speed > 4 && !self.broken) {
          self.broken = true;
          self.game.audio.playAt('impact_glass', p, { volume: 1, ref: 3 });
          self.game.ai?.noise(p, 22, 'glass');
          self.game.physics.removeBody(self.body);
          self.dispose();
          return;
        }
        const s = self.kind === 'pipe' || self.kind === 'can' ? 'impact_metal' : surface === 'metal' ? 'impact_metal' : 'impact_soft';
        self.game.audio.playAt(s, p, { volume: Math.min(1, speed / 8), ref: 2.5 });
        self.game.ai?.noise(p, Math.min(18, speed * 2.2), 'impact');
      }
    });
  }
}
