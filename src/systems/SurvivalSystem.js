// Голод и жажда. Еда и вода разбросаны по станции; часть заражена (вздутые банки, мутная вода):
// отравление — урон со временем, рвота (громко — существо слышит), искажения зрения.
import { clamp, rand } from '../core/utils.js';

// расход: полный запас сытости ~28 мин, воды ~20 мин игрового времени
const HUNGER_RATE = 100 / (28 * 60);
const THIRST_RATE = 100 / (20 * 60);

/** Свойства еды/питья: food — сытость, water — вода, risk — вероятность заражения (если не помечено явно). */
export const FOODS = {
  ration: { food: 45, water: -5, risk: 0, say: 'Сухой паёк. Безвкусный, но настоящий.' },
  canned: { food: 35, water: 5, risk: 0.25, say: 'Консервы без этикетки.' },
  canned_bad: { food: 30, water: 0, risk: 1, say: 'Банка вздулась… запах странный.' },
  water: { food: 0, water: 50, risk: 0, say: 'Запечатанная вода. Холодная.' },
  water_dirty: { food: 0, water: 40, risk: 0.75, say: 'Мутная вода из резервуара. Привкус железа.' },
  chocolate: { food: 20, water: -3, risk: 0, say: 'Шоколад из аварийного набора.' }
};

export class SurvivalSystem {
  constructor(game) {
    this.game = game;
    this.reset();
  }
  reset() {
    this.hunger = 85; // 100 — сыт
    this.thirst = 85; // 100 — не хочет пить
    this.poison = 0; // 0..1 — сила отравления
    this.warnT = 0;
    this.vomitT = rand(8, 16);
    this.starveT = 0;
  }
  serialize() {
    return { hunger: this.hunger, thirst: this.thirst, poison: this.poison };
  }
  load(d) {
    this.reset();
    if (!d) return;
    this.hunger = d.hunger ?? 85;
    this.thirst = d.thirst ?? 85;
    this.poison = d.poison ?? 0;
  }

  /** Съесть/выпить предмет. Возвращает true, если употреблён. */
  consume(id) {
    const g = this.game;
    const f = FOODS[id];
    if (!f) return false;
    if (f.food > 0 && f.water <= 0 && this.hunger > 96) return g.ui.notify('Не хочется есть'), false;
    if (f.water > 0 && f.food <= 0 && this.thirst > 96) return g.ui.notify('Не хочется пить'), false;
    this.hunger = clamp(this.hunger + f.food, 0, 100);
    this.thirst = clamp(this.thirst + f.water, 0, 100);
    g.audio.play(f.water > f.food ? 'drink' : 'eat', { volume: 0.7 });
    const bad = Math.random() < f.risk;
    g.subtitles.caption(f.say + (bad ? ' Что-то не так.' : ''), null);
    if (bad) {
      this.poison = Math.min(1, this.poison + 0.6);
      this.vomitT = rand(6, 12);
      g.flags.ate_bad = true;
    }
    return true;
  }

  update(dt) {
    const g = this.game, p = g.player;
    if (!g.running || p.mode === 'dead' || g.worldPaused) return;
    const run = p.running ? 1.6 : 1;
    this.hunger = Math.max(0, this.hunger - HUNGER_RATE * dt * run);
    this.thirst = Math.max(0, this.thirst - THIRST_RATE * dt * run * (g.player.inWater > 0.3 ? 0.5 : 1));
    // предупреждения
    this.warnT -= dt;
    if (this.warnT <= 0) {
      this.warnT = 45;
      if (this.thirst < 20) g.ui.notify('Сильно хочется пить. Найдите воду.', 4);
      else if (this.hunger < 20) g.ui.notify('Сводит желудок от голода. Найдите еду.', 4);
    }
    // истощение: урон и слабость
    if (this.hunger <= 0 || this.thirst <= 0) {
      this.starveT += dt;
      if (this.starveT > 5) {
        this.starveT = 0;
        p.damage(4, this.thirst <= 0 ? 'thirst' : 'hunger');
      }
    }
    // слабость: медленнее восстанавливается выносливость
    const weak = (this.hunger < 15 ? 0.5 : 1) * (this.thirst < 15 ? 0.6 : 1);
    if (weak < 1 && p.stamina < 100) p.stamina = Math.max(0, p.stamina - (1 - weak) * 6 * dt);
    // отравление
    if (this.poison > 0) {
      this.poison = Math.max(0, this.poison - dt / 120);
      g.scene.fx.state.distort = Math.max(g.scene.fx.state.distort || 0, this.poison * 0.5 * (0.6 + 0.4 * Math.sin(g.time * 1.3)));
      if (Math.random() < dt * 0.4 * this.poison) p.health = Math.max(1, p.health - 1);
      this.vomitT -= dt;
      if (this.vomitT <= 0 && this.poison > 0.2) {
        this.vomitT = rand(25, 50) / this.poison;
        p.addTrauma(0.6);
        g.audio.play('vomit', { volume: 0.9 });
        g.subtitles.caption('Вас выворачивает', null);
        p.stamina = Math.max(0, p.stamina - 40);
        g.ai?.noise(p.pos.clone(), 12, 'impact', 'player'); // громко
      }
    }
  }
}
