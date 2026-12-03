// Зона G — геологический разлом. Глава V.
import * as THREE from 'three';
import * as P from '../props.js';
import { canvas } from './paint.js';

const cv = canvas(40, 30);
cv.rect(':', 0, 12, 6, 16, '0')            // входной уступ
  .rect('V', 7, 5, 14, 25, '0')            // пропасть 1
  .rect('g', 7, 14, 14, 14, '0')           // мост 1
  .rect(':', 15, 10, 20, 18, '0')          // исследовательская платформа А
  .rect('V', 21, 5, 24, 25, '0')           // пропасть 2
  .rect('g', 21, 14, 22, 14, '0')          // обрушенный мост 2
  .rect(':', 25, 10, 32, 17, '0')          // платформа Б
  .rect('/', 18, 19, 18, 21, '0')          // спуск с платформы А
  .rect(':', 15, 22, 28, 24, '4')          // нижний уступ (через пропасть 2)
  .rect('/', 27, 18, 27, 21, '0')          // подъём на платформу Б
  .cell('H', 29, 9, '0');                  // дверь нижнего архива (нет на схемах)

export default {
  id: 'G',
  name: 'Геологический разлом',
  phrase: 'Комплекс построили не рядом с полостью. Его построили вокруг неё.',
  style: { wall: 'rock', floor: 'rock', surface: 'gravel', ceil: 40, noCeil: true, rock: true, acoustic: 'cave', railMat: 'metalYellow', voidFloor: 'rockDark' },
  legend: {
    ':': { kind: 'floor', floor: 'rock', surface: 'gravel', ceil: 40, noCeil: true, wall: 'rock', acoustic: 'cave' },
    V: { kind: 'void', depth: 90, rail: true, ceil: 40, noCeil: true, wall: 'rock', acoustic: 'cave' },
    g: { kind: 'grate', depth: 90, floor: 'grating', surface: 'metal', rail: true, ceil: 40, noCeil: true, wall: 'rock', acoustic: 'cave' },
    '/': { kind: 'stairs', floor: 'metalFloor', surface: 'metal', ceil: 40, noCeil: true, wall: 'rock', acoustic: 'cave' },
    H: { kind: 'door', doorType: 'hermetic', ceil: 3.2, wall: 'concreteDark' }
  },
  levelHeights: { 0: 0, 4: -4 },
  map: cv.map,
  levels: cv.levels,
  env: { fog: 0x0c1118, fogDensity: 0.018, ambience: 'cave', music: 'tension', ambient: 0.55, hemiColor: 0x8aa0c0, tint: [0.9, 0.98, 1.08], saturation: 0.7, envIntensity: 0.25,
    events: [{ sound: 'drip', w: 3, up: 20 }, { sound: 'distantBoom', w: 1, min: 30, max: 70, caption: 'Глубокий подземный гул' }, { sound: 'creak', w: 1, caption: 'Стон металла моста' }] },
  links: [{ to: 'H', cell: [29, 9], dir: 'n', toCell: [10, 17] }],
  doors: {
    '29,9': { id: 'G_archive', name: 'Нижний архив', type: 'hermetic', lock: { flag: 'archive_code', msg: 'кодовый замок' } }
  },

  build(b, g) {
    const O = b.origin;
    // мост 1: опорные фермы и тросы
    b.draw(O.x + 22, O.y, O.z + 29, 0, (k) => {
      for (let x = -7; x <= 7; x += 3.5) {
        k.tube('steel', x, -0.2, -0.9, x, -6, 0, 0.08, 6);
        k.tube('steel', x, -0.2, 0.9, x, -6, 0, 0.08, 6);
      }
      k.tube('steel', -8, 6, 0, 8, 6, 0, 0.04, 6);
    });
    // обломки моста 2, висящие в пропасти
    b.draw(O.x + 46, O.y - 1.5, O.z + 29, 0, (k) => { k.box('grating', 0, 0, 0, 2, 0.1, 2, 0, 0, -0.9); k.box('metalYellow', 0.4, 0.3, 0.95, 1.6, 0.05, 0.05, 0, 0, -0.9); });
    b.sign(20, 14, 'e', ['МОСТ М-7', 'ЗАКРЫТ'], 'danger', { w: 0.8, h: 0.4, y: 1.6, pos: b.at(20, 14, 0.95, 0.5, 1.6), rot: Math.PI / 2 });
    // исследовательская платформа А
    b.prop('container', 16, 11, { rot: 0, args: [5, 'metalBlue'] });
    b.prop('scaffold', 19, 16, { args: [3, 4, 2] });
    b.prop('labBench', 18, 12, { args: [2.4, 91] });
    b.prop('crate', 15, 17, {});
    b.prop('crate', 15, 17, { y: 1, args: [0.7] });
    b.light({ c: 17, r: 14, type: 'flood', color: 0xdfe8ff, intensity: 30, range: 36, state: 'on', y: 3.5, priority: 1 });
    b.light({ c: 30, r: 13, type: 'flood', color: 0xdfe8ff, intensity: 24, range: 30, state: 'dying', y: 3.5, priority: 1 });
    b.terminal(20, 11, { side: 'e', off: 0.3, y: 1.4, w: 0.5, h: 0.32, lines: ['ТЕРМИНАЛ СВЯЗИ', '', '> СОХРАНИТЬ ПРОГРЕСС'], prompt: 'Терминал связи: сохранить прогресс',
      action: (g2) => { g2.flags._atSaveTerminal = true; g2.ui.showSaveSlots(); g2.ui.onModalClose = () => (g2.flags._atSaveTerminal = false); } });
    b.doc('g_security_log', 18, 12, { fx: 0.3, y: 0.95, model: 'clipboard' });
    b.pickup('battery', 16, 15, { id: 'G:bat' });
    b.pickup('axe', 16, 15, { fx: 0.25, fz: 0.7, rot: 0.4, id: 'G:axe' });
    b.rec('rec_sokolov_5', 15, 13, { fx: 0.4, y: 0.02 });
    b.throwable('can', 19, 11, {});
    // нижний уступ: жетон
    b.pickup('ev_badge', 24, 23, { y: 0.02, id: 'G:badge', onPickup: (g2) => g2.dialogue.play('c5_badge') });
    b.light({ c: 22, r: 23, type: 'orb', color: 0x48e0ff, intensity: 2, range: 6, state: 'on', y: 0.5 });
    for (const [c, r, s] of [[16, 22, 1], [20, 24, 2], [26, 22, 3], [28, 24, 4]]) b.prop('crystalCluster', c, r, { args: [s, 1.2] });
    // платформа Б и дверь архива
    b.prop('container', 31, 15, { rot: Math.PI / 2, args: [4, 'metalRed'] });
    b.prop('wallTerminal', 30, 10, { side: 'n', off: 0 });
    b.switchAt(30, 10, { side: 'n', off: 0.15, y: 1.35, size: [0.6, 0.8, 0.3],
      prompt: (g2) => (g2.flags.archive_code ? null : 'Кодовый замок нижнего архива'),
      action: (g2) => g2.story.calls.g_keypad(g2) });
    b.doc('g_mironova_clock', 28, 10, { y: 0.05, rot: 0.4 });
    b.sign(29, 10, 'n', ['ВХОД ЗАПРЕЩЁН', 'ПРОЕКТ «ЭХО»'], 'danger', { w: 1.0, h: 0.5, y: 3.0, along: 0 });
    // сталактиты, валуны, кристаллы, далёкие огни
    for (let i = 0; i < 26; i++) {
      const x = O.x + 4 + ((i * 37) % 70), z = O.z + 6 + ((i * 53) % 50);
      b.draw(x, O.y + 14 + (i % 5) * 4, z, i, (k) => P.stalactite(k, 3 + (i % 4) * 2, 0.6 + (i % 3) * 0.3, i, 'rockDark'));
    }
    for (const [c, r] of [[2, 12], [5, 16], [32, 17], [25, 10]]) b.prop('boulder', c, r, { args: [1.3, c + r, 'rock'] });
    for (let i = 0; i < 9; i++) {
      const p = new THREE.Vector3(O.x + 14 + (i % 3) * 16, O.y - 30 - (i % 4) * 12, O.z + 8 + i * 5);
      b.light({ pos: p, type: 'orb', color: i % 2 ? 0x48e0ff : 0xffb070, intensity: 0.6, range: 3, state: i % 3 ? 'on' : 'pulse', emissive: 4 });
    }
    // туман-гул
    b.emitter({ pos: b.cellCenter(11, 14, -20), sound: 'loop_wind', volume: 0.6, radius: 50, ref: 8 });
    b.anchor('fault_below', b.cellCenter(11, 18, -12));
    b.anchor('pa_G', b.cellCenter(17, 14, 3));
    b.lair(15, 23);
    b.lair(32, 11);
    b.lair(1, 16);
    for (const [c, r] of [[3, 14], [17, 13], [28, 14], [20, 23], [30, 16]]) b.patrolPoint(c, r);
    // сюжет
    b.trigger({ id: 'G_enter', c0: 0, r0: 12, c1: 2, r1: 16, onEnter: (g2) => {
      g2.objectives.task('o5_fault', 'cross');
      g2.dialogue.play('c5_fault');
      g2.story.checkpoint('G_enter');
    } });
    b.trigger({ id: 'G_mimic', c0: 10, r0: 14, c1: 11, r1: 14, onEnter: (g2) => {
      g2.dialogue.play('c5_mimic_fault', { anchors: { echo: g2.streaming.anchor('fault_below') } }).then(() => g2.story.armBehindScare(20));
    } });
    b.trigger({ id: 'G_platformB', c0: 25, r0: 10, c1: 32, r1: 17, onEnter: (g2) => {
      g2.objectives.complete('o5_fault');
      g2.objectives.add('o5_archive');
    } });
  },

  calls: {
    async g_keypad(g) {
      const ok = await g.story.pz.keypad(g, {
        title: 'Нижний архив', length: 4,
        hint: 'ВВЕДИТЕ МОМЕНТ «НОЛЬ» (МЕСТНОЕ ВРЕМЯ, ЧЧММ)',
        check: (c) => (c === '0427' ? true : c.length < 4 ? 'Введите 4 цифры' : 'ОТКАЗ')
      });
      if (ok) {
        g.flags.archive_code = true;
        g.objectives.task('o5_archive', 'code');
        await g.story.ensureZones(['F', 'G', 'H', 'F2']);
        g.doors.get('G_archive')?.forceUnlock(true);
      }
    }
  }
};
