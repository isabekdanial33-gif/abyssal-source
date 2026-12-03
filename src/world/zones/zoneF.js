// Зона F — нижний гидротехнический комплекс. Глава V (начало).
import * as THREE from 'three';
import * as P from '../props.js';
import { canvas } from './paint.js';

const cv = canvas(34, 28);
cv.rect('k', 2, 4, 31, 21, '0')          // кольцевой мостик по периметру
  .rect('w', 6, 8, 27, 17, '0')          // резервуар (осушается)
  .rect('g', 6, 12, 27, 13, '0')         // мост М-4 поперёк резервуара
  .rect('b', 14, 1, 19, 2, '0').rect('W', 14, 3, 19, 3).cell('D', 16, 3, '0') // пультовая
  .rect('#', 28, 14, 31, 16)             // восточный мостик прерван над шлюзом
  .cell('H', 28, 15, 'r').rect('s', 29, 15, 33, 15, 'r') // шлюз ШЛ-2 на дне и коридор к разлому
  .rect('.', 16, 22, 16, 27, '0')        // вход с юга (из С-3)
  .cell('P', 3, 22, '0').rect('u', 3, 23, 3, 25, '0').cell('P', 3, 26, '0').rect('a', 2, 27, 4, 27, '0'); // подводный лаз и тайник

// проход в новое крыло
cv.cell('D', 16, 0, cv.levels[1][16]);

export default {
  id: 'F',
  name: 'Гидротехнический комплекс',
  phrase: 'Небольшая фигура человека против насосов высотой с дом.',
  style: { wall: 'concreteWet', floor: 'concreteFloor', ceil: 3.2, pipes: true, cables: false, ribs: true, streaks: true, acoustic: 'water', railMat: 'metalYellow' },
  legend: {
    k: { kind: 'floor', floor: 'metalFloor', surface: 'metal', ceil: 24, noCeil: true, wall: 'concreteWet', acoustic: 'hall' },
    w: { kind: 'water', depth: 6, deep: true, surface: 'water', waterGroup: 'res', ceil: 24, noCeil: true, wall: 'concreteWet', acoustic: 'hall', floor: 'concreteFloor' },
    g: { kind: 'grate', depth: 6, floor: 'grating', surface: 'metal', ceil: 24, noCeil: true, wall: 'concreteWet', acoustic: 'hall' },
    b: { kind: 'floor', floor: 'metalFloor', surface: 'metal', ceil: 3, wall: 'metal', acoustic: 'small' },
    W: { kind: 'glass', wall: 'metal' },
    s: { kind: 'floor', floor: 'concreteFloor', ceil: 3, wall: 'concreteWet', acoustic: 'tunnel' },
    P: { kind: 'water', depth: 2.6, deep: true, surface: 'water', ceil: 3, wall: 'concreteWet', acoustic: 'water' },
    u: { kind: 'water', depth: 2.6, deep: true, surface: 'water', ceil: -0.7, wall: 'concreteWet', acoustic: 'water' },
    a: { kind: 'floor', floor: 'concreteFloor', ceil: 2.4, wall: 'concreteWet', acoustic: 'small' }
  },
  levelHeights: { 0: 0, r: -6 },
  map: cv.map,
  levels: cv.levels,
  env: { fog: 0x0e1a1a, fogDensity: 0.016, ambience: 'hydro', music: 'tension', ambient: 0.7, hemiColor: 0x9fc0c8, envIntensity: 0.6, tint: [0.92, 1.0, 1.04], saturation: 0.8,
    events: [{ sound: 'drip', w: 3, up: 15 }, { sound: 'creak', w: 2, caption: 'Гул металлических конструкций' }, { sound: 'distantBoom', w: 1, min: 25, max: 50 }] },
  links: [{ to: 'F2', cell: [16, 0], dir: 'n', toCell: [14, 27] }, { to: 'G', cell: [33, 15], dir: 'e', toCell: [0, 14] }],
  doors: {
    '16,0': { id: 'F_F2', name: 'Насосная станция №2' },
    '16,3': { id: 'F_booth', name: 'Пультовая НС-1' },
    '28,15': { id: 'F_sluice', name: 'Шлюз ШЛ-2', type: 'hermetic', lock: { flag: 'sluice_open', msg: 'давление не выровнено' } }
  },

  build(b, g) {
    const O = b.origin;
    // огромные насосы на западном мостике и вдоль южной стены
    for (const r of [6, 19]) b.prop('bigPump', 3, r, { fx: 0.5, args: [0.62] });
    b.prop('bigPump', 30, 5, { args: [0.55] });
    for (let i = 0; i < 3; i++) b.emitter({ pos: b.cellCenter(3, 6 + i * 6.5, 3), sound: 'loop_pump', volume: 0.8, radius: 40, active: () => !!g.flags.pumps_on, ref: 6 });
    // огромные трубы вдоль стен
    b.draw(O.x + 4, O.y, O.z + 4, 0, (k) => {
      P.pipe(k, 0, 9, 3, 60, 9, 3, 0.9, 'rust', 6);
      P.pipe(k, 0, 14, 4, 60, 14, 4, 0.6, 'metalBlue', 5);
      P.pipe(k, 62, 2, 4, 62, 20, 4, 0.8, 'rust', 4);
    });
    // прожекторы высоко на стенах
    for (const [c, r, side] of [[10, 4, 'n'], [24, 4, 'n'], [10, 21, 's'], [24, 21, 's'], [2, 12, 'w'], [31, 9, 'e']]) b.light({ c, r, side, type: 'flood', color: 0xcfe0ff, intensity: 34, range: 40, state: side === 'e' ? 'dying' : 'on', y: 8, priority: 1 });
    b.light({ c: 16, r: 12, type: 'orb', color: 0xff2a18, intensity: 2, range: 8, state: 'pulse', y: 1.5 });
    // перила вдоль моста М-4
    for (const z of [O.z + 24.15, O.z + 27.85]) b.draw(O.x + 34, O.y, z, 0, (k) => P.railing(k, 44, 1.1, 'metalYellow', true));
    // перила по кромке мостика у резервуара
    b.draw(O.x + 34, O.y, O.z + 16.1, 0, (k) => P.railing(k, 44, 1.1, 'metalYellow', true));
    b.draw(O.x + 34, O.y, O.z + 35.9, 0, (k) => P.railing(k, 44, 1.1, 'metalYellow', true));
    b.draw(O.x + 12.1, O.y, O.z + 26, Math.PI / 2, (k) => P.railing(k, 20, 1.1, 'metalYellow', true));
    b.draw(O.x + 55.9, O.y, O.z + 26, Math.PI / 2, (k) => P.railing(k, 20, 1.1, 'metalYellow', true));
    b.sign(16, 4, 'n', ['НС-1', 'ГЛАВНАЯ НАСОСНАЯ'], 'industrial', { w: 2.2, h: 0.8, y: 5, px: 768, pos: b.at(16, 4, 0.5, 0.02, 5) });
    b.sign(16, 21, 's', ['РЕЗЕРВУАР Р-1', 'ГЛУБИНА 6 М'], 'warning', { w: 1.4, h: 0.6, y: 2.2, pos: b.at(16, 21, 0.5, 0.9, 2.2), flip: false });
    // пультовая — головоломка с насосами
    b.light({ c: 16, r: 1, type: 'panel', color: 0xe8f0ff, intensity: 4, range: 7, state: 'on' });
    for (const c of [15, 17]) b.prop('terminalDesk', c, 1, { side: 'n', args: [{ w: 1.6 }] });
    b.switchAt(16, 1, { side: 'n', off: 0.5, y: 1.0, size: [3, 0.9, 0.6],
      prompt: (g2) => (g2.flags.pumps_on ? 'Пульт НС-1: агрегаты в работе' : 'Пульт управления насосами'),
      action: (g2) => g2.story.calls.f_pumps(g2) });
    b.doc('f_pump_plate', 14, 1, { side: 'w', off: 0.03, y: 1.6, wall: true });
    b.terminal(19, 1, { side: 'e', off: 0.3, y: 1.4, w: 0.5, h: 0.32, lines: ['ТЕРМИНАЛ СВЯЗИ', '', '> СОХРАНИТЬ ПРОГРЕСС'], prompt: 'Терминал связи: сохранить прогресс',
      action: (g2) => { g2.flags._atSaveTerminal = true; g2.ui.showSaveSlots(); g2.ui.onModalClose = () => (g2.flags._atSaveTerminal = false); } });
    b.locker(14, 2, { side: 'w' });
    // манометры у насосов (видны в мире)
    for (const [r, p] of [[6, '4.2'], [19, '1.8']]) b.sign(5, r, 'e', ['МАНОМЕТР', `${p} бар`], 'dark', { w: 0.6, h: 0.35, y: 1.6, pos: b.at(5, r, 0.3, 0.5, 1.6), flip: false });
    b.sign(29, 5, 'w', ['МАНОМЕТР', '3.1 бар'], 'dark', { w: 0.6, h: 0.35, y: 1.6 });
    // штурвал на мосту
    b.pickup('valve_handle', 16, 12, { fx: 0.5, fz: 0.8, y: 0.05, id: 'F:valve', onPickup: (g2) => g2.objectives.task('o5_sluice', 'handle') });
    // лестницы на дно резервуара
    b.ladder(6, 17, 'w', 6, { y: -6 });
    b.ladder(27, 9, 'e', 6, { y: -6 });
    b.ladder(27, 17, 'e', 6, { y: -6 });
    // шлюз: клапан на дне
    b.prop('wallTerminal', 27, 14, { side: 'e', off: 0, y: -6 });
    b.switchAt(27, 15, { side: 'e', off: 0.15, y: -4.6, size: [0.4, 0.7, 0.7],
      prompt: (g2) => (g2.flags.sluice_open ? null : g2.inventory.has('valve_handle') ? 'Уравнительный клапан ШЛ-2' : 'Клапан ШЛ-2: нет штурвала'),
      action: (g2) => g2.story.calls.f_sluice(g2) });
    b.doc('f_sluice', 27, 16, { side: 'e', off: 0.03, y: -4.4, wall: true });
    b.light({ c: 27, r: 15, side: 'e', type: 'emergency', color: 0xff2a18, intensity: 2, range: 7, state: 'pulse', y: -3.5 });
    b.light({ c: 31, r: 15, type: 'cage', color: 0xd8e4ff, intensity: 3, range: 6, state: 'on' });
    // подводный тайник Соколова
    b.light({ c: 3, r: 27, type: 'cage', color: 0xffe0b0, intensity: 2, range: 4, state: 'dying' });
    b.ladder(3, 26, 's', 2.6, { y: -2.6 });
    b.ladder(3, 22, 'n', 2.6, { y: -2.6 });
    b.rec('rec_sokolov_4', 2, 27, { fx: 0.6, y: 0.05 });
    b.pickup('battery', 4, 27, { fx: 0.4, id: 'F:bat1' });
    b.pickup('battery', 4, 27, { fx: 0.7, id: 'F:bat2' });
    b.pickup('medkit', 2, 27, { fx: 0.2, id: 'F:med' });
    b.sign(3, 21, 's', ['ТЕХ. ЛАЗ', 'ЗАТОПЛЕН'], 'warning', { w: 0.8, h: 0.4, y: 1.5, pos: b.at(3, 21, 0.5, 0.95, 1.5) });
    b.throwable('can', 8, 5, {});
    b.throwable('bottle', 25, 20, {});
    b.throwable('pipe', 30, 19, {});
    b.anchor('spawn_F', b.cellCenter(16, 25, 0.05));
    b.anchor('pa_F', b.cellCenter(16, 12, 6));
    b.lair(30, 20);
    b.lair(2, 4);
    b.lair(31, 4);
    for (const [c, r] of [[4, 12], [16, 5], [16, 19], [29, 10], [16, 12], [10, 20]]) b.patrolPoint(c, r);
    b.trigger({ id: 'F_enter', c0: 16, r0: 21, c1: 16, r1: 23, y0: -5, onEnter: (g2) => g2.story.calls.f_enter(g2) });
  },

  onLoad(g, zone) {
    if (g.flags.res_drained) zone.waterLevels.res = -6;
    if (zone.waterMeshes.res) zone.waterMeshes.res.position.y = zone.waterLevels.res || 0;
  },

  calls: {
    f_enter(g) {
      g.story.ensureZones(['F', 'G', 'F2'], ['E', 'E2']);
      g.story.setChapter(5);
      g.objectives.add('o5_drain');
      g.dialogue.play('c5_hydro');
      g.story.checkpoint('F_enter');
    },
    async f_pumps(g) {
      if (g.flags.pumps_on) return;
      await g.story.pz.pumps(g, {
        pumps: [
          { id: 1, name: 'Насос Н-1', pressure: '4.2' },
          { id: 2, name: 'Насос Н-2', pressure: '1.8' },
          { id: 3, name: 'Насос Н-3', pressure: '3.1' }
        ],
        correct: [2, 3, 1],
        onWrong: () => {
          g.audio.play('cavitation', { volume: 1 });
          g.ai.noise(g.player.pos, 40, 'machine');
          g.player.addTrauma(0.4);
        },
        onSolved: () => {
          g.flags.pumps_on = true;
          g.audio.play('powerUp');
          g.ai.noise(g.player.pos, 35, 'machine');
          g.objectives.task('o5_drain', 'order');
        }
      });
    },
    async f_sluice(g) {
      if (g.flags.sluice_open) return;
      if (!g.inventory.has('valve_handle')) {
        g.ui.notify('Нужен съёмный штурвал (мост М-4)');
        return;
      }
      await g.story.pz.pressureValve(g, {
        need: 12,
        onFail: () => g.ai.noise(g.player.pos, 30, 'machine'),
        onSolved: () => {
          g.flags.sluice_open = true;
          g.doors.get('F_sluice')?.forceUnlock(true);
          g.objectives.task('o5_sluice', 'equalize');
          g.objectives.add('o5_fault');
          g.story.checkpoint('sluice');
        }
      });
    }
  },

  update(g, zone, dt) {
    if (g.flags.pumps_on && !g.flags.res_drained) {
      const l = Math.max(-6, (zone.waterLevels.res || 0) - dt * 0.2);
      zone.waterLevels.res = l;
      if (zone.waterMeshes.res) zone.waterMeshes.res.position.y = l;
      if (l <= -6) {
        g.flags.res_drained = true;
        g.dialogue.play('c5_drained');
        g.objectives.add('o5_sluice');
      }
    }
  }
};
