// Зона C — жилой блок персонала. Глава II.
import * as THREE from 'three';
import * as P from '../props.js';
import { signTexture, decalTexture } from '../textures.js';

export default {
  id: 'C',
  name: 'Жилой блок',
  phrase: 'Здесь жили люди. Ужин на столе ещё не убран.',
  style: { wall: 'plasterGreen', floor: 'lino', surface: 'wood', ceil: 2.8, ceilMat: 'plaster', cables: true, baseboard: 'metalDark', wainscot: 'metalDark', streaks: true, acoustic: 'room', extinguishers: true, wallItems: true },
  legend: {
    ',': { kind: 'floor', floor: 'tilesWhite', wall: 'tilesWhite', ceilMat: 'tilesWhite', surface: 'concrete', acoustic: 'small' },
    k: { kind: 'floor', floor: 'tilesWhite', ceil: 3.2, acoustic: 'room' },
    m: { kind: 'floor', floor: 'tilesWhite', wall: 'labPanel', acoustic: 'small' },
    o: { kind: 'floor', floor: 'wood', wall: 'plaster', acoustic: 'small' },
    l: { kind: 'floor', floor: 'metalFloor', wall: 'metal', surface: 'metal', acoustic: 'shaft', ceil: 3.4 }
  },
  env: { fog: 0x070807, fogDensity: 0.055, ambience: 'residential', music: 'explore', ambient: 0.04, tint: [1.02, 1.0, 0.95], saturation: 0.8,
    events: [{ sound: 'drip', w: 2 }, { sound: 'creak', w: 1, caption: 'Скрип где-то за стеной' }, { sound: 'pipeKnock', w: 1 }] },
  links: [{ to: 'C2', cell: [26, 6], dir: 'e', toCell: [0, 10] }],
  map: [
    '###########################',
    '##################,,,,#####',
    '##...#...#...#...#,,,,#####',
    '##...#...#...#...#,,,,#####',
    '##...#...#...#...#,,,,#####',
    '###D###D###D###D###D###ooo#',
    '......................LoooD',
    '###D#####D#####D####D##ooo#',
    '##mmmm#kkkkkkk#...#....####',
    '##mmmm#kkkkkkk#...#....####',
    '##mmmm#kkkkkkk#...#....####',
    '#######kkkkkkk#####....####',
    '#######kkkkkkk#############',
    '##########D################',
    '#########lll###############',
    '#########lll###############',
    '###########################'
  ],
  doors: {
    '26,6': { id: 'C_C2', name: 'Восточное крыло' },
    '3,5': { id: 'C_K1', name: 'Комната Ж-1', style: 'wood' },
    '7,5': { id: 'C_K2', name: 'Комната Ж-2', style: 'wood' },
    '11,5': { id: 'C_K3', name: 'Комната Ж-3', style: 'wood' },
    '15,5': { id: 'C_K4', name: 'Комната Ж-4', style: 'wood' },
    '19,5': { id: 'C_shower', name: 'Душевые' },
    '3,7': { id: 'C_med', name: 'Медпункт', style: 'lab' },
    '9,7': { id: 'C_canteen', name: 'Столовая', wide: true },
    '15,7': { id: 'C_laundry', name: 'Прачечная' },
    '20,7': { id: 'C_gym', name: 'Спортзал' },
    '22,6': { id: 'C_office', name: 'Кабинет коменданта', style: 'wood', lock: { flag: 'office_code', msg: 'электронный замок, нужен код' } },
    '10,13': { id: 'C_lift', name: 'Лифтовой холл Л-2' }
  },

  build(b, g) {
    const O = b.origin;
    const warm = (c, r, st = 'on', o = {}) => b.light({ c, r, type: 'shade', color: 0xffb36b, intensity: 4, range: 7, state: st, ...o });
    const cold = (c, r, st = 'on', o = {}) => b.light({ c, r, type: 'tube', color: 0xdfe8ff, intensity: 5, range: 8, state: st, ...o });
    // коридор: часть светильников мерцает, часть погасла
    for (const [c, st] of [[1, 'off'], [5, 'on'], [9, 'dying'], [13, 'off'], [17, 'on'], [21, 'flicker']]) cold(c, 6, st);
    b.light({ c: 11, r: 6, side: 'n', type: 'emergency', color: 0xff2a18, intensity: 1.4, range: 5, state: 'pulse', y: 2.3 });
    // ---------- Ж-1 Соколов: недоеденный ужин ----------
    warm(3, 3, 'on', { y: 2.4 });
    b.prop('bed', 2, 3, { side: 'w', rot: 0 });
    b.prop('desk', 4, 2, { side: 'n', args: [1.2] });
    b.prop('chair', 4, 3, { fz: 0.2, rot: Math.PI });
    b.draw(O.x + 9, O.y + 0.76, O.z + 4.7, 0, (k) => {
      k.cyl('labPanel', 0, 0.01, 0, 0.13, 0.02, 16);
      k.box('wood', 0.03, 0.035, 0.02, 0.08, 0.04, 0.05);
      k.cyl('labPanel', 0.25, 0.05, -0.1, 0.04, 0.1, 10);
      k.box('steel', -0.16, 0.012, 0.02, 0.02, 0.005, 0.18);
    });
    b.rec('rec_sokolov_1', 4, 2, { fx: 0.25, fz: 0.4, y: 0.78 });
    b.sign(3, 2, 'n', ['Ж-1', 'СОКОЛОВ И.Д.'], 'section', { w: 0.6, h: 0.3, y: 2.0, along: -0.5 });
    // ---------- Ж-2: предметы перед зеркалом ----------
    warm(7, 3, 'dim', { y: 2.4 });
    b.prop('bed', 8, 3, { side: 'e', rot: Math.PI });
    b.prop('desk', 6, 2, { side: 'n', args: [1.2] });
    const mirror = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.9), new THREE.MeshStandardMaterial({ color: 0x8a9496, metalness: 1, roughness: 0.08 }));
    mirror.position.copy(b.wallPoint(6, 2, 'n', 0, 1.45, 0.02));
    b.addMesh(mirror);
    b.draw(O.x + 13, O.y + 0.76, O.z + 4.45, 0, (k) => {
      for (let i = 0; i < 7; i++) k.cyl('labPanel', -0.45 + i * 0.15, 0.05, 0, 0.035, 0.1, 10);
      k.box('paper', 0, 0.002, 0.15, 0.9, 0.003, 0.08);
    });
    b.sign(7, 2, 'n', ['Ж-2'], 'section', { w: 0.4, h: 0.25, y: 2.0, along: 0.6 });
    const cup = b.dynMesh(new THREE.CylinderGeometry(0.035, 0.035, 0.1, 10), new THREE.MeshStandardMaterial({ color: 0xd8d4cc, roughness: 0.5 }), new THREE.Vector3(O.x + 13.6, O.y + 0.81, O.z + 4.6));
    b.movable(cup, new THREE.Vector3(O.x + 14.2, O.y + 0.05, O.z + 7.4));
    // ---------- Ж-3: Морозова, отметки роста ----------
    warm(11, 3, 'flicker', { y: 2.4 });
    b.prop('bed', 10, 3, { side: 'w' });
    b.prop('desk', 12, 2, { side: 'n', args: [1.0] });
    b.prop('cabinet', 12, 4, { side: 'e', args: [0.8, 1.8, 'wood', false] });
    b.plane(decalTexture('marks', 1), b.wallPoint(11, 4, 's', 0.55, 1.15, 0.02), Math.PI, 0.6, 1.2);
    b.doc('c_room3_marks', 11, 4, { pos: b.wallPoint(11, 4, 's', 0.55, 1.0, 0.06), rot: Math.PI, wall: true, onRead: (g2) => g2.dialogue.play('c2_room3') });
    b.sign(11, 2, 'n', ['Ж-3', 'МОРОЗОВА Е.С.'], 'section', { w: 0.6, h: 0.3, y: 2.0, along: -0.5 });
    b.draw(O.x + 25, O.y + 0.76, O.z + 4.5, 0.2, (k) => k.box('paper', 0, 0.003, 0, 0.15, 0.004, 0.1));
    // ---------- Ж-4: надпись и рисунок ----------
    b.light({ c: 15, r: 3, type: 'shade', color: 0xffb36b, intensity: 3, range: 6, state: 'off', group: 'C:k4', y: 2.4 });
    b.prop('bed', 16, 3, { side: 'e', rot: Math.PI });
    b.prop('chair', 14, 2, { args: ['metalDark', true] });
    b.sign(15, 2, 'n', ['НЕ ИДИ НА ГОЛОС'], 'graffiti', { w: 1.9, h: 0.7, y: 1.6, px: 1024 });
    b.doc('c_room4_wall', 15, 2, { pos: b.wallPoint(15, 2, 'n', 0, 1.3, 0.1), rot: 0, wall: true, onRead: (g2) => g2.dialogue.play('c2_room4') });
    b.pickup('ev_drawing', 16, 3, { fx: 0.4, fz: 0.4, y: 0.02, id: 'C:drawing' });
    b.trigger({ id: 'C_k4', c0: 14, r0: 2, c1: 16, r1: 4, onEnter: (g2) => { g2.dialogue.play('c2_room4').then(() => g2.story.armBehindScare(25)); } });
    b.decalFloor('stain', 2, O.x + 31, O.y, O.z + 6, 1.4, 1.4);
    // ---------- душевые ----------
    for (let i = 0; i < 4; i++) b.prop('showerHead', 18 + i, 1, { side: 'n', off: 0.02 });
    for (let i = 0; i < 3; i++) b.draw(O.x + 38 + i * 2, O.y, O.z + 3.2, 0, (k) => k.box('tilesWhite', 0, 1.0, 0, 0.06, 2.0, 1.2));
    b.light({ c: 19, r: 3, type: 'panel', color: 0xdfe8ff, intensity: 3, range: 6, state: 'dying' });
    b.emitter({ pos: b.cellCenter(19, 1, 1.8), sound: 'loop_water', volume: 0.45, radius: 20, active: () => !g.flags.shower_off });
    b.switchAt(21, 4, { side: 'e', off: 0.1, y: 1.2, size: [0.3, 0.3, 0.3], sound: 'valve',
      prompt: (g2) => (g2.flags.shower_off ? null : 'Перекрыть воду'), action: (g2) => { g2.flags.shower_off = true; } });
    b.draw(O.x + 43.9, O.y + 1.2, O.z + 9, -Math.PI / 2, (k) => P.valveWheel(k, 0.12));
    b.puddle(O.x + 39, O.y, O.z + 6, 1.5);
    b.puddle(O.x + 42, O.y, O.z + 8, 1.2);
    // ---------- медпункт ----------
    b.light({ c: 3, r: 9, type: 'panel', color: 0xe8f0ff, intensity: 5, range: 7, state: 'on' });
    b.prop('medBed', 2, 9, { side: 'w', rot: 0 });
    b.prop('cabinet', 5, 8, { side: 'n', args: [0.9, 1.9, 'labPanel', true] });
    b.prop('sink', 5, 10, { side: 'e' });
    b.pickup('medkit', 5, 8, { side: 'n', off: 0.35, y: 1.45, id: 'C:med1' });
    b.pickup('medkit', 5, 8, { side: 'n', off: 0.35, y: 1.45, along: 0.25, id: 'C:med2' });
    b.doc('c_medbay_note', 4, 8, { fx: 0.5, fz: 0.3, y: 0.02, onRead: (g2) => g2.dialogue.play('c2_medkit_note') });
    b.sign(4, 8, 'n', ['МЕДПУНКТ'], 'info', { w: 0.6, h: 0.25, y: 2.3 });
    // ---------- столовая ----------
    for (const [c, r] of [[8, 9], [8, 11], [12, 9], [12, 11]]) b.light({ c, r, type: 'panel', color: 0xfff0d8, intensity: 4, range: 8, state: c === 12 && r === 11 ? 'flicker' : 'on', group: 'C:canteen' });
    for (const r of [9, 11]) {
      b.prop('table', 9, r, { fx: 1.0, args: [3.6, 1.0] });
      b.draw(O.x + 20, O.y + 0.78, O.z + r * 2 + 1, 0, (k) => {
        for (let i = 0; i < 6; i++) for (const s of [-1, 1]) {
          k.cyl('labPanel', -1.5 + i * 0.6, 0.01, s * 0.32, 0.11, 0.015, 14);
          if ((i + r + s) % 3) k.cyl('labPanel', -1.35 + i * 0.6, 0.04, s * 0.2, 0.035, 0.08, 8);
        }
      });
      for (let i = 0; i < 6; i++) for (const s of [-1, 1]) b.prop('chair', 8, r, { pos: new THREE.Vector3(O.x + 18.5 + i * 0.6, O.y, O.z + r * 2 + 1 + s * 0.7), rot: s > 0 ? Math.PI : 0 });
    }
    b.prop('counter', 13, 8, { side: 'e', rot: -Math.PI / 2, args: [3.6] });
    b.prop('stove', 13, 10, { side: 'e' });
    b.prop('fridge', 13, 11, { side: 'e' });
    b.prop('sink', 13, 12, { side: 'e' });
    b.draw(O.x + 15, O.y, O.z + 16.03, 0, (k) => k.box('wood', 0, 1.6, 0.02, 1.4, 1.0, 0.03));
    b.doc('c_board', 7, 8, { pos: new THREE.Vector3(O.x + 15, O.y + 1.6, O.z + 16.07), rot: 0, wall: true });
    b.rec('rec_sokolov_2', 12, 12, { fx: 0.3, fz: 0.5, y: 0.92 });
    b.sign(9, 8, 'n', ['СТОЛОВАЯ', 'ЗАВТРАК 7:00 · УЖИН 19:00'], 'industrial', { w: 1.3, h: 0.45, y: 2.6 });
    b.throwable('bottle', 13, 9, { fx: 0.2, fz: 0.4, y: 0.92 });
    b.throwable('can', 10, 12, { fx: 0.5 });
    b.anchor('pa_canteen', b.cellCenter(10, 10, 3));
    // ---------- прачечная ----------
    for (let i = 0; i < 3; i++) b.prop('washer', 15 + i, 8, { side: 'n' });
    b.locker(17, 10, { side: 'e' });
    b.locker(15, 10, { side: 'w' });
    b.light({ c: 16, r: 9, type: 'tube', color: 0xdfe8ff, intensity: 4, range: 6, state: 'dying' });
    b.throwable('bottle', 16, 10, { fx: 0.5, fz: 0.7 });
    // ---------- спортзал ----------
    b.prop('gymBench', 20, 9);
    b.prop('gymBench', 22, 10, { rot: Math.PI / 2 });
    b.pickup('battery', 22, 8, { fx: 0.5, y: 0.02, id: 'C:bat' });
    b.pickup('axe', 22, 8, { fx: 0.2, fz: 0.3, y: 0.02, rot: 1.1, id: 'C:axe' });
    b.light({ c: 21, r: 9, type: 'tube', color: 0xdfe8ff, intensity: 4, range: 7, state: 'off' });
    b.locker(19, 11, { side: 'w' });
    // ---------- кабинет коменданта ----------
    b.prop('wallTerminal', 21, 6, { side: 'n', off: 0 });
    b.switchAt(21, 6, { side: 'n', off: 0.15, y: 1.35, size: [0.6, 0.8, 0.3],
      prompt: (g2) => (g2.flags.office_code ? null : 'Электронный замок кабинета'),
      action: (g2) => g2.story.calls.c_keypad(g2) });
    b.doc('c_commandant_memo', 21, 6, { pos: b.wallPoint(21, 6, 's', 0.2, 1.5, 0.03), rot: Math.PI, wall: true });
    b.light({ c: 24, r: 6, type: 'shade', color: 0xffb36b, intensity: 3.5, range: 6, state: 'on', y: 2.4 });
    b.prop('desk', 24, 5, { side: 'n', args: [1.6] });
    b.prop('filingCabinet', 25, 7, { side: 'e' });
    b.prop('shelf', 23, 7, { side: 's', args: [1.6, 9, 'wood', 0.8] });
    b.pickup('keycard_l2', 24, 5, { side: 'n', off: 0.55, y: 0.79, id: 'C:card', onPickup: (g2) => g2.story.calls.c_gotCard(g2) });
    b.doc('c_staff_list', 24, 5, { side: 'n', off: 0.6, y: 0.79, along: 0.45, model: 'clipboard', onRead: (g2) => g2.dialogue.play('c2_staff_list') });
    // ---------- лифт Л-2 ----------
    b.light({ c: 10, r: 14, type: 'cage', color: 0xd8e4ff, intensity: 5, range: 7, state: 'on' });
    b.draw(O.x + 21, O.y, O.z + 31.95, 0, (k) => {
      k.box('metalDark', 0, 1.3, 0, 3.6, 2.6, 0.12);
      k.box('steel', -0.45, 1.15, 0.07, 0.86, 2.3, 0.03);
      k.box('steel', 0.45, 1.15, 0.07, 0.86, 2.3, 0.03);
      k.box('hazard', 0, 2.45, 0.08, 2.2, 0.15, 0.02);
    });
    b.sign(10, 15, 's', ['ЛИФТ Л-2', 'НАУЧНЫЙ СЕКТОР · УРОВЕНЬ 2'], 'info', { w: 1.2, h: 0.45, y: 2.9, along: 0 });
    b.switchAt(11, 15, { side: 'e', off: 0.1, y: 1.3, size: [0.4, 0.6, 0.3],
      prompt: (g2) => (g2.inventory.has('keycard_l2') ? 'Вызвать лифт Л-2 (карта уровня 2)' : 'Лифт Л-2: нужна карта доступа уровня 2'),
      action: (g2) => g2.story.calls.c_lift(g2) });
    b.prop('wallTerminal', 11, 15, { side: 'e', off: 0 });
    // ---------- существо ----------
    b.lair(20, 2);
    b.lair(22, 11);
    b.lair(15, 9);
    b.lair(13, 12);
    for (const [c, r] of [[2, 6], [8, 6], [14, 6], [20, 6], [10, 10], [16, 9], [21, 9]]) b.patrolPoint(c, r);
    for (const [c, r] of [[20, 2], [4, 9]]) b.anchor('locked_room_' + c, b.cellCenter(c, r, 1.5));
    b.anchor('shower', b.cellCenter(20, 2, 1.6));
    b.trigger({ id: 'C_enter', c0: 0, r0: 6, c1: 1, r1: 6, onEnter: (g2) => g2.story.calls.c_enter(g2) });
  },

  calls: {
    c_enter(g) {
      g.story.ensureZones(['B', 'C', 'B2', 'C2'], ['A']);
      g.objectives.task('o2_door', 'door');
      g.dialogue.play('c2_enter').then(() => g.objectives.add('o2_card'));
      g.story.checkpoint('C_enter');
    },
    async c_keypad(g) {
      const ok = await g.story.pz.keypad(g, {
        title: 'Кабинет коменданта', length: 4,
        hint: '«Дата, которую никто из нас не забудет. Формат ДДММ.»',
        check: (code) => (code === '1703' ? true : code.length < 4 ? 'Введите 4 цифры' : 'КОД НЕВЕРЕН')
      });
      if (ok) {
        g.flags.office_code = true;
        g.doors.get('C_office')?.forceUnlock(true);
        g.objectives.task('o2_card', 'code');
      }
    },
    c_gotCard(g) {
      g.objectives.task('o2_card', 'office');
      g.objectives.add('o2_lift');
      g.dialogue.play('c2_got_card').then(() => {
        // голос из душевой: существо реально там
        const sh = g.streaming.anchor('shower');
        if (!sh) return;
        if (g.ai.zone?.id === 'C' && g.ai.state === 'dormant') g.ai.spawnAt(sh.clone().setY(sh.y - 1.6), 'listening');
        g.flags.safe_zone = false;
        g.dialogue.play('c2_mimic_shower', { anchors: { echo: sh } });
        g.horror.tension = 0.7;
      });
    },
    c_lift(g) {
      if (!g.inventory.has('keycard_l2')) {
        g.audio.play('error');
        return;
      }
      g.objectives.task('o2_lift', 'lift');
      g.audio.play('door_heavy', { volume: 0.6 });
      g.story.travel(['D', 'D2'], 'spawn_D', { title: 'Научный сектор', phrase: 'Лифт Л-2 спускается на 140 метров. Кнопки «вверх» на панели нет.' }).then(() => {
        g.story.setChapter(3);
        g.objectives.add('o3_isolation');
        g.dialogue.play('c3_enter');
        g.story.checkpoint('D_enter');
      });
    }
  }
};
