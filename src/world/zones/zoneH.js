// Зона H — нижний архив (нет на официальных схемах). Глава V, развязка.
import * as THREE from 'three';
import * as P from '../props.js';
import { canvas } from './paint.js';

const cv = canvas(22, 18);
cv.rect('.', 10, 12, 10, 17, '0')          // входной коридор
  .rect('a', 6, 6, 15, 11, '0')            // хранилище плёнок
  .rect('v', 1, 7, 4, 10, '0').cell('D', 5, 8, '0')    // просмотровая
  .rect('r', 17, 7, 20, 10, '0').cell('D', 16, 8, '0') // картотека
  .cell('D', 20, 11, '0').rect('o', 20, 12, 20, 13, '0').rect('x', 18, 14, 20, 15, '0') // вентиляция → тайная комната
  .rect('.', 10, 3, 10, 5, '0').rect('l', 8, 1, 12, 2, '0'); // к лифту в ядро

export default {
  id: 'H',
  name: 'Нижний архив',
  phrase: 'Записи, сделанные задолго до того, как здесь появились люди.',
  style: { wall: 'concreteDark', floor: 'concreteFloor', ceil: 3, ceilMat: 'concreteDark', cables: true, baseboard: 'metalDark', acoustic: 'room', streaks: true },
  legend: {
    a: { kind: 'floor', floor: 'lino', wall: 'metal', ceil: 3.6, acoustic: 'room' },
    v: { kind: 'floor', floor: 'lino', wall: 'plaster', acoustic: 'small' },
    r: { kind: 'floor', floor: 'lino', wall: 'plaster', acoustic: 'small' },
    o: { kind: 'floor', ceil: 1.2, low: true, wall: 'metal', floor: 'metalFloor', surface: 'metal', acoustic: 'small' },
    x: { kind: 'floor', ceil: 2.2, wall: 'rust', floor: 'metalFloor', surface: 'metal', acoustic: 'small' },
    l: { kind: 'floor', floor: 'metalFloor', wall: 'metal', surface: 'metal', ceil: 3.4, acoustic: 'shaft' }
  },
  map: cv.map,
  levels: cv.levels,
  env: { fog: 0x060605, fogDensity: 0.06, ambience: 'archive', music: 'tension', ambient: 0.04, tint: [1.05, 1.0, 0.9], saturation: 0.7,
    events: [{ sound: 'electricBuzz', w: 1 }, { sound: 'staticBurst', w: 1, caption: 'Шипение старого динамика' }] },
  doors: {
    '5,8': { id: 'H_view', name: 'Просмотровая' },
    '16,8': { id: 'H_records', name: 'Картотека' },
    '20,11': { id: 'H_vent', name: 'Вентиляционная решётка', lock: { item: 'multitool', msg: 'решётка на винтах — нужен мультитул' } }
  },

  build(b, g) {
    const O = b.origin;
    for (const [c, r] of [[8, 8], [13, 8], [8, 10], [13, 10]]) b.light({ c, r, type: 'tube', color: 0xfff0d8, intensity: 3.5, range: 7, state: (c + r) % 3 ? 'on' : 'dying' });
    for (let r = 6; r <= 11; r += 2) {
      b.prop('tapeShelf', 7, r, { fz: 0.5, rot: Math.PI / 2, args: [3.6, r * 3] });
      b.prop('tapeShelf', 14, r, { fz: 0.5, rot: -Math.PI / 2, args: [3.6, r * 5] });
    }
    b.sign(10, 6, 'n', ['АРХИВ Н-0', 'ГРИФ «ОСОБОЙ ВАЖНОСТИ»'], 'danger', { w: 1.4, h: 0.5, y: 2.6 });
    // просмотровая: видеоархив
    b.light({ c: 2, r: 8, type: 'shade', color: 0xffb36b, intensity: 2.5, range: 5, state: 'flicker' });
    b.prop('desk', 2, 7, { side: 'n', args: [1.6] });
    for (const x of [-0.5, 0.5]) b.prop('crt', 2, 7, { side: 'n', off: 0.55, y: 0.76, along: x });
    const vt = b.terminal(2, 7, { side: 'n', off: 0.495, y: 0.99, w: 0.32, h: 0.26,
      lines: ['ВИДЕОАРХИВ', 'КАМЕРА 12', '> ВОСПР.'], prompt: 'Видеоархив: камера 12 (ядро)',
      action: (g2) => {
        g2.story.readDocument('h_video');
        g2.events.once('doc:closed', () => {
          if (!g2.flags.c5_truth_done) {
            g2.flags.c5_truth_done = true;
            g2.audio.music?.setMood('revelation', 3);
            g2.dialogue.play('c5_truth').then(() => {
              g2.objectives.task('o5_archive', 'enter');
              g2.objectives.add('o5_core');
              g2.story.checkpoint('truth');
            });
          }
        });
      } });
    g.terminals.push(vt);
    b.prop('chair', 2, 8, { rot: Math.PI });
    b.rec('rec_elena_final', 1, 10, { fx: 0.4, fz: 0.4, y: 0.02 });
    // картотека
    b.light({ c: 18, r: 8, type: 'tube', color: 0xdfe8ff, intensity: 3, range: 6, state: 'on' });
    for (const r of [7, 8, 9]) b.prop('filingCabinet', 20, r, { side: 'e' });
    b.prop('table', 18, 9, { args: [1.4, 0.8] });
    b.doc('h_sg9', 18, 9, { y: 0.79, model: 'clipboard', rot: 0.2 });
    b.rec('rec_mironova_numbers', 18, 9, { fx: 0.8, y: 0.79 });
    b.locker(17, 10, { side: 's' });
    // тайная комната за решёткой
    b.light({ c: 19, r: 15, type: 'orb', color: 0xff3020, intensity: 1.5, range: 5, state: 'pulse', y: 1.8 });
    b.prop('desk', 19, 14, { side: 'n', args: [1.2, 'metal'] });
    b.doc('h_protocol_zero', 19, 14, { side: 'n', off: 0.55, y: 0.79, model: 'paper', onRead: (g2) => g2.inventory.add('tape_zero', 1) });
    b.decalWall(18, 15, 'w', 'handprint', 3, 0, 1.0, 0.5, 0.5);
    b.decalWall(20, 15, 'e', 'handprint', 4, 0, 1.3, 0.5, 0.5);
    // лифт в ядро
    b.light({ c: 10, r: 2, type: 'cage', color: 0xffb070, intensity: 4, range: 7, state: 'flicker' });
    b.draw(O.x + 21, O.y, O.z + 2.05, Math.PI, (k) => {
      k.box('metalDark', 0, 1.3, 0, 3.6, 2.6, 0.12);
      k.box('organic', 0, 1.15, 0.07, 1.7, 2.3, 0.03);
    });
    b.sign(10, 1, 'n', ['ЛИФТ Я-1', 'ЯДРО'], 'danger', { w: 1.0, h: 0.4, y: 2.9 });
    b.switchAt(12, 1, { side: 'e', off: 0.1, y: 1.3, size: [0.4, 0.6, 0.3],
      prompt: 'Спуститься в ядро',
      action: (g2) => g2.story.calls.h_core(g2) });
    b.prop('wallTerminal', 12, 1, { side: 'e', off: 0 });
    b.terminal(8, 2, { side: 'w', off: 0.3, y: 1.4, w: 0.5, h: 0.32, lines: ['ТЕРМИНАЛ СВЯЗИ', '', '> СОХРАНИТЬ ПРОГРЕСС'], prompt: 'Терминал связи: сохранить прогресс',
      action: (g2) => { g2.flags._atSaveTerminal = true; g2.ui.showSaveSlots(); g2.ui.onModalClose = () => (g2.flags._atSaveTerminal = false); } });
    b.lair(15, 6);
    b.lair(1, 10);
    for (const [c, r] of [[10, 9], [10, 14], [18, 8], [3, 9]]) b.patrolPoint(c, r);
    b.anchor('locked_room_H', b.cellCenter(19, 15, 1.5));
    b.trigger({ id: 'H_enter', c0: 10, r0: 14, c1: 10, r1: 16, onEnter: (g2) => {
      g2.dialogue.play('c5_archive');
      g2.story.ensureZones(['G', 'H'], ['F', 'F2']);
    } });
  },

  calls: {
    h_core(g) {
      g.objectives.task('o5_core', 'lift');
      g.story.travel(['I', 'I2'], 'spawn_I', { title: 'Ядро NADIR', phrase: 'Ниже тишины.' }).then(() => {
        g.story.setChapter(6);
        g.audio.music?.setMood('finale', 6);
        g.dialogue.play('c6_enter');
        g.objectives.add('o6_verify');
        g.story.checkpoint('I_enter');
      });
    }
  }
};
