// Инвентарь: всё подобранное гарантированно попадает сюда (без лимитов на стаки и слоты).
// Порядок items = порядок ячеек нижней панели (как хотбар в Minecraft).
import { FOODS } from './SurvivalSystem.js';
import { ITEMS } from '../data/items.js';

export const HOTBAR = 9;

export class InventorySystem {
  constructor(game) {
    this.game = game;
    this.items = []; // [{id, n}]
  }
  reset() {
    this.items = [];
  }
  count(id) {
    return this.items.find((i) => i.id === id)?.n || 0;
  }
  has(id) {
    return this.count(id) > 0;
  }
  canAdd(id) {
    return !!ITEMS[id];
  }
  add(id, n = 1, silent = false) {
    const def = ITEMS[id];
    if (!def) {
      console.warn('[inventory] неизвестный предмет', id);
      return false;
    }
    const ex = this.items.find((i) => i.id === id);
    if (ex) ex.n = def.stack ? ex.n + n : 1;
    else this.items.push({ id, n: def.stack ? n : 1 });
    if (!silent) {
      this.game.ui.itemNotify(def.name);
      this.game.audio.play('pickup', { volume: 0.7 });
    }
    this.game.events.emit('inventory:add', id);
    if (def.cat === 'evidence') this.game.flags['ev_' + id] = true;
    return true;
  }
  remove(id, n = 1) {
    const ex = this.items.find((i) => i.id === id);
    if (!ex) return false;
    ex.n -= n;
    if (ex.n <= 0) this.items = this.items.filter((i) => i !== ex);
    return true;
  }
  use(id) {
    const g = this.game;
    if (id === 'flashlight') {
      g.flashlight.toggle();
      return true;
    }
    if (id === 'battery') {
      if (!this.has('battery')) return g.ui.notify(g.t('hud.noBatteries'));
      if (g.flashlight.battery > 95) return g.ui.notify('Фонарь заряжен');
      this.remove('battery');
      g.flashlight.addBattery(50);
      g.audio.play('battery');
      g.ui.notify('Батарея заменена');
      return true;
    }
    if (FOODS[id]) {
      if (!this.has(id)) return false;
      if (!g.survival.consume(id)) return false;
      this.remove(id);
      return true;
    }
    if (id === 'medkit') {
      if (!this.has('medkit')) return g.ui.notify(g.t('hud.noMedkit'));
      if (g.player.health >= 99) return g.ui.notify(g.t('hud.fullHealth'));
      this.remove('medkit');
      g.player.heal(60);
      g.audio.play('medkit');
      g.ui.notify('Аптечка использована');
      return true;
    }
    g.ui.notify('Этот предмет используется на месте — подойдите к нужному объекту.');
    return false;
  }
  serialize() {
    return this.items.map((i) => ({ ...i }));
  }
  restore(list) {
    this.items = (list || []).filter((i) => ITEMS[i.id]).map((i) => ({ id: i.id, n: Math.max(1, i.n | 0) }));
  }
}
