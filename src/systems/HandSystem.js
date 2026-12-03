// Предмет в руке: всё используется только из руки. Колесо мыши / цифры 1–9 — ячейка нижней панели.
// ЛКМ: фонарь — вкл/выкл, батарея — зарядить, аптечка — лечиться, бросаемое — щелчок уронить / удержание бросок.
// ПКМ с фонарём — мощность. B с фонарём — заменить батарею.
import * as THREE from 'three';
import { ITEMS } from '../data/items.js';
import { Throwable } from '../entities/Interactables.js';
import { HOTBAR } from './InventorySystem.js';
import { FOODS } from './SurvivalSystem.js';

const POWER = [
  { name: 'слабая', k: 0.5, drain: 0.45 },
  { name: 'обычная', k: 1, drain: 1 },
  { name: 'сильная', k: 1.7, drain: 2.6 }
];

/** Оружие ближнего боя: оглушение (сек), дальность (м), расход выносливости, длительность удара. */
export const MELEE = {
  crowbar: { name: 'ломик', dmg: 1, stun: 1.8, range: 2.15, stamina: 14, time: 0.55 },
  pipe: { name: 'труба', dmg: 1, stun: 1.4, range: 2.0, stamina: 12, time: 0.5 },
  axe: { name: 'топор', dmg: 2, stun: 2.6, range: 2.25, stamina: 20, time: 0.7 }
};

export class HandSystem {
  constructor(game) {
    this.game = game;
    this.equipped = null;
    this.charge = 0;
    this.power = 1;
    this.flashWanted = false;
  }
  // в руку можно взять любой предмет (как в Minecraft); действие ЛКМ есть у фонаря, батареи, аптечки и бросаемых
  handItems() {
    return this.game.inventory.items.filter((i) => ITEMS[i.id]).map((i) => i.id);
  }
  /** Страница нижней панели (по 9 ячеек), на которой предмет в руке. */
  page() {
    const i = this.handItems().indexOf(this.equipped);
    return i < 0 ? 0 : Math.floor(i / HOTBAR);
  }
  equip(id) {
    const g = this.game;
    if (id && !g.inventory.has(id)) id = null;
    if (this.equipped === id) return;
    // фонарь светит только в руке
    if (this.equipped === 'flashlight') {
      this.flashWanted = g.flashlight.on;
      if (g.flashlight.on) g.flashlight.toggle(false);
    }
    this.equipped = id;
    this.charge = 0;
    g.body.setHeld(id);
    if (id === 'flashlight' && this.flashWanted) g.flashlight.toggle(true);
    if (id) g.audio.play('pickup', { volume: 0.25 });
    g.ui.setHandHint(id);
  }
  cycle(dir) {
    const list = this.handItems();
    if (!list.length) return this.equip(null);
    const i = list.indexOf(this.equipped);
    this.equip(list[(i + dir + list.length) % list.length]);
  }
  reset() {
    this.equipped = null;
    this.power = 1;
    this.game.body?.setHeld(null);
  }

  update(dt) {
    const g = this.game, inp = g.input;
    if (!inp.enabled || g.player.mode === 'hidden' || g.player.mode === 'dead') return;
    // предмет закончился
    if (this.equipped && !g.inventory.has(this.equipped)) this.equip(this.handItems()[0] || null);
    if (!this.equipped && g.inventory.has('flashlight')) this.equip('flashlight');
    if (inp.wheel) this.cycle(inp.wheel > 0 ? 1 : -1);
    const choosing = g.ui.choiceBox.style.display === 'flex';
    if (!choosing) for (let n = 1; n <= HOTBAR; n++) if (inp.pressedFrame.has('Digit' + n)) {
      const id = this.handItems()[this.page() * HOTBAR + n - 1];
      if (id) this.equip(id);
    }
    if (inp.pressed('flashlight')) {
      if (this.equipped !== 'flashlight') this.equip('flashlight');
      g.flashlight.toggle();
    }
    const id = this.equipped;
    if (!id) return;
    const def = ITEMS[id];
    if (id === 'flashlight') {
      if (inp.pressed('use')) g.flashlight.toggle();
      if (inp.pressed('alt')) {
        this.power = (this.power + 1) % POWER.length;
        g.audio.play('switch', { volume: 0.5 });
        g.ui.notify(`Мощность фонаря: ${POWER[this.power].name}`);
      }
      if (inp.pressed('battery')) g.inventory.use('battery');
    } else if (id === 'battery' || id === 'medkit' || FOODS[id]) {
      if (inp.pressed('use')) g.inventory.use(id);
    } else if (MELEE[id] && !def.throwable) {
      if (inp.pressed('use')) this.swing(id);
    } else if (def.throwable) this.updateThrow(dt, id);
    this.updateSwing(dt);
    g.flashlight.powerK = POWER[this.power].k;
    g.flashlight.drainK = POWER[this.power].drain;
  }

  updateThrow(dt, id) {
    const g = this.game, inp = g.input;
    const held = g.body.held;
    if (inp.isDown('use')) {
      this.charge = Math.min(1.4, this.charge + dt);
      const k = this.charge / 1.4;
      if (held) {
        held.position.set(0.05 * k, 0.16 * k, 0.26 * k);
        held.rotation.x = -k * 1.1;
      }
      if (this.charge > 0.15) g.ui.setHoldProgress(k);
    } else if (this.charge > 0) {
      const c = this.charge;
      this.charge = 0;
      g.ui.setHoldProgress(0);
      if (held) held.position.set(0, 0, 0), (held.rotation.x = 0);
      if (c < 0.18 && MELEE[id]) this.swing(id);
      else this.release(id, c < 0.18 ? 0 : 3 + (c / 1.4) * 12);
    } else if (inp.pressed('drop')) this.release(id, 0);
  }

  /** Удар оружием: замах → резкая дуга → возврат; попадание проверяется в фазе удара. */
  swing(id) {
    const g = this.game;
    const w = MELEE[id];
    if (this.swingT > 0) return;
    const p = g.player;
    if (p.stamina < w.stamina * 0.5) {
      g.ui.notify('Нет сил для удара', 1.2);
      return;
    }
    p.stamina = Math.max(0, p.stamina - w.stamina);
    p.staminaDelay = 1.0;
    this.swingId = id;
    this.swingT = 0.0001;
    this.swingHit = false;
    g.audio.play('swimStroke', { volume: 0.6, rate: 1.9 });
  }

  updateSwing(dt) {
    if (!(this.swingT > 0)) return;
    const g = this.game;
    const w = MELEE[this.swingId];
    this.swingT += dt / w.time;
    const t = Math.min(1, this.swingT);
    // анимация предмета в руке
    const held = g.body.held;
    if (held) {
      let rx, rz, px, py;
      if (t < 0.35) {
        const k = t / 0.35;
        const e = k * k * (3 - 2 * k);
        rx = 1.3 * e; rz = 0.5 * e; px = 0.06 * e; py = 0.14 * e;
      } else if (t < 0.6) {
        const k = (t - 0.35) / 0.25;
        const e = 1 - (1 - k) * (1 - k);
        rx = 1.3 - 2.5 * e; rz = 0.5 - 1.3 * e; px = 0.06 - 0.24 * e; py = 0.14 - 0.24 * e;
      } else {
        const k = (t - 0.6) / 0.4;
        const e = k * k * (3 - 2 * k);
        rx = -1.2 * (1 - e); rz = -0.8 * (1 - e); px = -0.18 * (1 - e); py = -0.1 * (1 - e);
      }
      held.rotation.set(rx, 0, rz);
      held.position.set(px, py, 0);
    }
    if (!this.swingHit && t > 0.4 && t < 0.62) this.checkHit(w);
    if (t >= 1) {
      this.swingT = 0;
      if (held) held.position.set(0, 0, 0), held.rotation.set(0, 0, 0);
    }
  }

  checkHit(w) {
    const g = this.game;
    const cam = g.scene.camera;
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const targets = [];
    if (g.ai?.active && g.ai.model.group.visible) targets.push(g.ai);
    for (const m of g.minions?.list || []) if (m.alive) targets.push(m);
    let best = null, bd = Infinity;
    for (const tg of targets) {
      const c = tg.hitCenter();
      const d = c.clone().sub(cam.position);
      const dist = d.length();
      if (dist > w.range + (tg.hitRadius || 0.4)) continue;
      d.normalize();
      if (d.dot(f) < 0.6) continue;
      if (!g.physics.lineOfSight(cam.position, c)) continue;
      if (dist < bd) {
        bd = dist;
        best = tg;
      }
    }
    if (best) {
      this.swingHit = true;
      g.player.addTrauma(0.35);
      g.audio.playAt('impact_soft', best.hitCenter(), { volume: 1 });
      g.audio.playAt('hitLow', best.hitCenter(), { volume: 0.8 });
      best.onMeleeHit(w, f.clone().setY(0).normalize());
      return;
    }
    // удар по стене — громко, существо услышит
    const h = g.physics.raycast(cam.position.x, cam.position.y, cam.position.z, f.x, f.y, f.z, 1.5, (c) => c.kind !== 'floor');
    if (h) {
      this.swingHit = true;
      const pt = cam.position.clone().addScaledVector(f, h.dist);
      g.audio.playAt('impact_metal', pt, { volume: 0.9 });
      g.player.addTrauma(0.25);
      g.ai?.noise(pt, 14, 'impact', 'player');
    }
  }

  release(id, power) {
    const g = this.game;
    const zone = g.streaming.current;
    if (!zone) return;
    const cam = g.scene.camera;
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const p = cam.position.clone().addScaledVector(f, 0.5);
    const hit = g.physics.raycast(cam.position.x, cam.position.y, cam.position.z, f.x, f.y, f.z, 0.7);
    if (hit) p.copy(cam.position).addScaledVector(f, Math.max(0.1, hit.dist - 0.2));
    g.inventory.remove(id);
    const t = new Throwable(g, { id: zone.id, group: zone.group }, { kind: id, pos: p });
    zone.entities.push(t);
    const v = power ? f.clone().multiplyScalar(power).add(new THREE.Vector3(0, 1.2 + power * 0.12, 0)) : f.clone().multiplyScalar(0.8);
    t.release(p, v);
    if (power) {
      g.player.throwAnim = 1;
      g.player.stats.throws++;
      g.audio.play('swimStroke', { volume: 0.5, rate: 1.6 });
    }
    g.body.setHeld(g.inventory.has(id) ? id : null);
    if (!g.inventory.has(id)) this.equip(this.handItems()[0] || null);
  }
}
