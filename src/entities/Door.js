// Двери: сдвижные (обычные/жилые) и герметичные (двустворчатые). Динамический коллайдер,
// замки (предмет, флаг, питание, код), звук и шум для ИИ, сохранение состояния.
import * as THREE from 'three';
import { mat } from '../world/materials.js';
import { ITEMS } from '../data/items.js';

const statusGeo = new THREE.BoxGeometry(0.08, 0.08, 0.03);

export class Door {
  constructor(game, zone, ds) {
    this.game = game;
    this.zone = zone.id;
    const spec = ds.spec || {};
    this.id = spec.id || `${zone.id}:door:${ds.cell.c},${ds.cell.r}`;
    this.type = ds.type;
    this.name = spec.name || (ds.type === 'hermetic' ? 'Гермодверь' : 'Дверь');
    this.lock = spec.lock || null;
    this.ow = ds.ow;
    this.oh = ds.oh;
    this.progress = 0; // 0 закрыта, 1 открыта
    this.target = 0;
    this.speed = ds.type === 'hermetic' ? 0.45 : 1.5;
    this.style = spec.style || (ds.type === 'hermetic' ? 'hermetic' : 'metal');
    this.onOpen = spec.onOpen;
    this.noPlayer = !!spec.noPlayer;
    this.root = new THREE.Group();
    this.root.position.copy(ds.center);
    this.root.rotation.y = ds.axis === 'x' ? Math.PI / 2 : 0;
    this.axis = ds.axis;
    this.panels = [];
    this.build();
    zone.group.add(this.root);
    this.collider = { min: [0, 0, 0], max: [0, 0, 0], kind: 'door', surface: 'metal', blocksSight: true, door: this };
    game.physics.addDynamic(this.collider);
    this.unlocked = !this.lock;
    // восстановление состояния
    const st = game.state.doors[this.id];
    if (st) {
      this.unlocked = st.unlocked ?? this.unlocked;
      this.progress = this.target = st.open ? 1 : 0;
    } else if (spec.startOpen) {
      this.progress = this.target = 1;
    }
    this.updatePanels();
    this.updateCollider();
    game.interaction.add(this);
    game.doors.set(this.id, this);
  }

  build() {
    const ow = this.ow, oh = this.oh;
    if (this.type === 'hermetic') {
      const m = mat('metalDark');
      for (const side of [-1, 1]) {
        const p = new THREE.Group();
        const slab = new THREE.Mesh(new THREE.BoxGeometry(ow / 2, oh, 0.28), m);
        slab.position.set((side * ow) / 4, oh / 2, 0);
        p.add(slab);
        for (const z of [-0.145, 0.145]) {
          const stripe = new THREE.Mesh(new THREE.BoxGeometry(ow / 2 - 0.1, 0.18, 0.01), mat('hazard'));
          stripe.position.set((side * ow) / 4, 0.25, z);
          p.add(stripe);
          const rib = new THREE.Mesh(new THREE.BoxGeometry(0.06, oh - 0.3, 0.02), mat('steel'));
          rib.position.set((side * ow) / 4 + side * 0.15, oh / 2, z);
          p.add(rib);
        }
        p.userData.side = side;
        this.root.add(p);
        this.panels.push(p);
      }
    } else {
      const m = mat(this.style === 'wood' ? 'wood' : this.style === 'lab' ? 'labPanel' : 'metal');
      const p = new THREE.Group();
      const slab = new THREE.Mesh(new THREE.BoxGeometry(ow, oh, 0.07), m);
      slab.position.set(0, oh / 2, 0);
      p.add(slab);
      if (this.style !== 'wood') {
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.5, 0.075), mat('glassDirty'));
        win.position.set(0, oh * 0.68, 0);
        p.add(win);
      }
      for (const z of [-0.045, 0.045]) {
        const h = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.03), mat('steel'));
        h.position.set(ow / 2 - 0.12, 1.0, z);
        p.add(h);
      }
      p.userData.side = 1;
      this.root.add(p);
      this.panels.push(p);
    }
    this.root.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    // индикатор состояния
    this.statusMat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: new THREE.Color(0xff2010), emissiveIntensity: 3 });
    for (const z of [-0.2, 0.2]) {
      const s = new THREE.Mesh(statusGeo, this.statusMat);
      s.position.set(this.ow / 2 + 0.2, this.oh + 0.15, z * (this.type === 'hermetic' ? 2 : 1));
      this.root.add(s);
    }
  }

  get isOpen() {
    return this.progress > 0.95;
  }

  lockReason() {
    const L = this.lock;
    if (!L || this.unlocked) return null;
    const g = this.game;
    if (L.flag && !g.flags[L.flag]) return L.msg || 'Заблокировано';
    if (L.item && !g.inventory.has(L.item)) return L.msg || `Нужно: ${ITEMS[L.item]?.name || L.item}`;
    return null;
  }

  tryUnlock() {
    if (this.unlocked) return true;
    const reason = this.lockReason();
    if (reason) return false;
    this.unlocked = true;
    this.save();
    if (this.lock?.item && this.lock.consume) this.game.inventory.remove(this.lock.item);
    return true;
  }

  // ---- интерфейс взаимодействия ----
  get object3D() {
    return this.root;
  }
  getPrompt() {
    if (this.noPlayer) return this.lockReason() ? `${this.name}: ${this.lockReason()}` : null;
    if (this.progress > 0.05 && this.progress < 0.95) return null;
    const r = this.lockReason();
    if (r && !this.unlocked) return `${this.name} — ${r}`;
    return this.target > 0.5 ? `Закрыть: ${this.name.toLowerCase()}` : `Открыть: ${this.name.toLowerCase()}`;
  }
  interact() {
    if (this.noPlayer) {
      this.game.audio.playAt('door_locked', this.root.position, { volume: 0.7 });
      return;
    }
    if (!this.tryUnlock()) {
      this.game.audio.playAt('door_locked', this.root.position, { volume: 0.7 });
      this.game.ui.notify(this.lockReason());
      this.game.events.emit('door:locked', this);
      return;
    }
    if (this.target > 0.5) this.close();
    else this.open('player');
  }

  open(by = 'player') {
    if (this.target === 1) return;
    this.target = 1;
    this.game.audio.playAt(this.type === 'hermetic' ? 'door_heavy' : 'door_slide', this.root.position.clone().setY(this.root.position.y + 1.2), { volume: this.type === 'hermetic' ? 1 : 0.7, ref: 3 });
    if (by === 'player') this.game.ai?.noise(this.root.position, this.type === 'hermetic' ? 20 : 7, 'door');
    this.save();
    this.onOpen?.(this.game, this);
    this.game.events.emit('door:open', this, by);
  }
  close(by = 'player') {
    if (this.target === 0) return;
    // не закрывать на игроке/существе
    this.target = 0;
    this.game.audio.playAt(this.type === 'hermetic' ? 'door_heavy' : 'door_slide', this.root.position.clone().setY(this.root.position.y + 1.2), { volume: this.type === 'hermetic' ? 1 : 0.7, ref: 3, rate: 0.95 });
    if (by === 'player') this.game.ai?.noise(this.root.position, this.type === 'hermetic' ? 18 : 6, 'door');
    this.save();
    this.game.events.emit('door:close', this, by);
  }
  forceUnlock(open = false) {
    this.unlocked = true;
    if (open) this.open('script');
    this.save();
  }
  save() {
    this.game.state.doors[this.id] = { open: this.target > 0.5, unlocked: this.unlocked };
  }

  updatePanels() {
    const p = this.progress;
    for (const panel of this.panels) {
      if (this.type === 'hermetic') panel.position.x = (panel.userData.side * this.ow * p) / 2;
      else panel.position.x = this.ow * 0.95 * p;
      panel.visible = p < 0.999 || this.type !== 'hermetic';
    }
    const color = this.unlocked || !this.lock ? (p > 0.5 ? 0x30ff60 : 0xffa020) : 0xff2010;
    this.statusMat.emissive.setHex(color);
  }

  updateCollider() {
    // Коллайдер — закрытая часть проёма
    const c = this.collider;
    const center = this.root.position;
    const half = 0.12;
    const open = this.progress;
    const y0 = center.y, y1 = center.y + this.oh;
    let a, b; // по локальной оси X закрытый интервал
    if (this.type === 'hermetic') {
      const gap = (this.ow * open) / 2;
      // две половины — один AABB по краям не годится; используем закрытие пока щель < 0.7 м
      a = -this.ow / 2;
      b = this.ow / 2;
      c.disabled = gap * 2 > 0.75;
    } else {
      a = -this.ow / 2 + this.ow * open;
      b = this.ow / 2;
      c.disabled = b - a < 0.05 || open > 0.62;
    }
    c.isDoorOpen = c.disabled;
    if (this.axis === 'x') {
      // локальный X → мировой Z (поворот на 90°): x' = z, z' = -x
      c.min = [center.x - half, y0, center.z - b];
      c.max = [center.x + half, y1, center.z - a];
    } else {
      c.min = [center.x + a, y0, center.z - half];
      c.max = [center.x + b, y1, center.z + half];
    }
  }

  update(dt) {
    if (this.progress === this.target) return;
    const was = this.progress;
    const dir = Math.sign(this.target - this.progress);
    this.progress = Math.min(1, Math.max(0, this.progress + dir * this.speed * dt));
    // при закрытии — не придавить игрока
    if (dir < 0) {
      this.updateCollider();
      if (!this.collider.disabled && this.overlapsBody(this.game.player.body)) {
        this.progress = was;
        this.target = 1;
        this.updateCollider();
      }
    }
    this.updatePanels();
    this.updateCollider();
  }

  overlapsBody(body) {
    const c = this.collider;
    const r = body.radius;
    return body.pos.x + r > c.min[0] && body.pos.x - r < c.max[0] && body.pos.z + r > c.min[2] && body.pos.z - r < c.max[2] && body.pos.y < c.max[1] && body.pos.y + body.height > c.min[1];
  }

  dispose() {
    this.game.physics.removeDynamic(this.collider);
    this.game.interaction.remove(this);
    this.game.doors.delete(this.id);
    this.statusMat.dispose();
    this.root.traverse((o) => o.geometry && o.geometry !== statusGeo && o.geometry.dispose());
  }
}
