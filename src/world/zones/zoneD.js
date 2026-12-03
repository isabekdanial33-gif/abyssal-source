// Зона D — научно-исследовательский сектор. Глава III.
import * as THREE from 'three';
import * as P from '../props.js';

export default {
  id: 'D',
  name: 'Научный сектор',
  phrase: '«Мы думали, что она повторяет звуки».',
  origin: [0, -140, 120],
  style: { wall: 'labPanel', floor: 'tilesWhite', surface: 'concrete', ceil: 3.2, ceilMat: 'labPanel', cables: true, baseboard: 'metalDark', acoustic: 'room', streaks: false, wallItems: true, extinguishers: true },
  legend: {
    h: { kind: 'floor', ceil: 6.5, acoustic: 'hall', floor: 'concreteFloor' },
    ',': { kind: 'floor', floor: 'metalFloor', surface: 'metal', acoustic: 'small' },
    'W': { kind: 'glass', wall: 'labPanel' },
    l: { kind: 'floor', floor: 'metalFloor', wall: 'metal', surface: 'metal', acoustic: 'shaft', ceil: 3.4 },
    f: { kind: 'floor', floor: 'metalFloor', wall: 'metal', surface: 'metal', acoustic: 'small', ceilMat: 'metal' },
    r: { kind: 'floor', floor: 'concreteFloor', wall: 'concrete', acoustic: 'small' }
  },
  env: { fog: 0x060708, fogDensity: 0.05, ambience: 'labs', music: 'tension', ambient: 0.04, tint: [0.95, 1.0, 1.05], saturation: 0.75,
    events: [{ sound: 'electricBuzz', w: 2, min: 5, max: 12 }, { sound: 'creak', w: 1 }, { sound: 'beep', w: 1, min: 6, max: 14, caption: 'Где-то пищит прибор' }] },
  links: [{ to: 'D2', cell: [27, 5], dir: 'e', toCell: [0, 8] }],
  map: [
    '############################',
    '########,,,,,,,#############',
    '########,,,,,,,#############',
    '########WWWDWWW#############',
    '######hhhhhhhhhhh#.....#...#',
    '######hhhhhhhhhhhD.....D...D',
    '######hhhhhhhhhhh#.....#...#',
    '#lll##hhhhhhhhhhh#.....#...#',
    '#lll..hhhhhhhhhhh#WWWWW#####',
    '#lll##hhhhhhhhhhh#.....#fff#',
    '######hhhhhhhhhhhH.....Hfff#',
    '######hhhhhhhhhhh#.....#fff#',
    '#rrrrDhhhhhhhhhhh###########',
    '#rrrr######D################',
    '#rrrr#####lll###############',
    '##########lll###############',
    '############################'
  ],
  doors: {
    '27,5': { id: 'D_D2', name: 'Лабораторный корпус «Б»' },
    '11,3': { id: 'D_control', name: 'Зал управления', style: 'lab', lock: { flag: 'audio_restored', msg: 'блокировка до окончания изоляции' } },
    '17,5': { id: 'D_acoustic', name: 'Акустическая лаборатория', style: 'lab' },
    '23,5': { id: 'D_server', name: 'Серверная', style: 'lab' },
    '17,10': { id: 'D_iso', name: 'Изоляционная камера', type: 'hermetic', lock: { flag: 'isolation_open', msg: 'изоляция: нужен устойчивый отклик структуры' } },
    '23,10': { id: 'D_freezer', name: 'Морозильная камера', type: 'hermetic' },
    '5,12': { id: 'D_lockers', name: 'Раздевалка', style: 'lab' },
    '11,13': { id: 'D_lift3', name: 'Лифтовой холл Л-3', lock: { item: 'keycard_l3', msg: 'нужна карта доступа уровня 3' } }
  },

  build(b, g) {
    const O = b.origin;
    // зал: высокие панели, часть погасла
    for (const [c, r, st] of [[8, 5, 'on'], [14, 5, 'off'], [8, 10, 'flicker'], [14, 10, 'on'], [11, 8, 'on']]) b.light({ c, r, type: 'panel', color: 0xe8f0ff, intensity: 7, range: 11, state: st, group: 'D:hall' });
    b.light({ c: 6, r: 4, side: 'w', type: 'emergency', color: 0xff2a18, intensity: 2, range: 7, state: 'pulse', y: 3 });
    b.light({ c: 16, r: 12, side: 'e', type: 'emergency', color: 0xff2a18, intensity: 2, range: 7, state: 'pulse', y: 3 });
    for (const [c, r, rot] of [[8, 6, 0], [13, 6, 0], [8, 10, Math.PI], [13, 10, Math.PI]]) b.prop('labBench', c, r, { fx: 0.9, rot, args: [2.8, c * 7 + r] });
    b.prop('container', 15, 8, { rot: 0, args: [4, 'metalBlue'] });
    b.prop('serverRack', 6, 6, { side: 'w', args: [11] });
    b.prop('cabinet', 6, 9, { side: 'w', args: [0.9, 1.9, 'labPanel', true] });
    b.prop('cabinet', 6, 10, { side: 'w', args: [0.9, 1.9, 'labPanel', true] });
    // центральная установка — кольцо-резонатор под потолком
    b.draw(O.x + 23, O.y, O.z + 17, 0, (k) => {
      k.cyl('metalDark', 0, 0.15, 0, 1.4, 0.3, 24);
      k.torus('metal', 0, 3.6, 0, 1.6, 0.12, Math.PI / 2, 0, 0, 32);
      k.torus('steel', 0, 3.6, 0, 1.2, 0.05, Math.PI / 2, 0, 0, 32);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        k.tube('steel', Math.cos(a) * 1.3, 0.3, Math.sin(a) * 1.3, Math.cos(a) * 1.6, 3.6, Math.sin(a) * 1.6, 0.05);
      }
      k.collider(-1.4, 0, -1.4, 1.4, 0.4, 1.4);
    });
    b.sign(11, 4, 'n', ['ЛАБОРАТОРНЫЙ ЗАЛ D-1', 'ПРОЕКТ «ЭХО»'], 'info', { w: 1.6, h: 0.55, y: 2.6 });
    b.sign(16, 5, 'e', ['АКУСТИЧЕСКАЯ ЛАБОРАТОРИЯ'], 'section', { w: 1.2, h: 0.3, y: 2.6, along: -0.6 });
    b.sign(16, 10, 'e', ['ИЗОЛЯЦИЯ', 'НЕ ВХОДИТЬ'], 'danger', { w: 0.9, h: 0.45, y: 3.0, along: 0.6 });
    b.throwable('bottle', 9, 6, { fx: 0.3, y: 0.92 });
    b.throwable('can', 12, 9, { fx: 0.4 });
    b.throwable('bottle', 14, 11, { fx: 0.6 });
    b.decalFloor('blood', 5, O.x + 20, O.y, O.z + 23, 1.6, 1.6);
    b.decalFloor('bloodDrag', 6, O.x + 18, O.y, O.z + 23.5, 3, 1.2, 0.3);
    // ---------- акустическая лаборатория ----------
    b.light({ c: 20, r: 5, type: 'panel', color: 0xe8f0ff, intensity: 5, range: 8, state: 'on' });
    for (let i = 0; i < 3; i++) b.prop('resonatorBase', 19 + i * 1.5, 6, { pos: new THREE.Vector3(O.x + 37.5 + i * 3, O.y, O.z + 13.2) });
    b.prop('terminalDesk', 20, 4, { side: 'n', args: [{ w: 1.6 }] });
    b.switchAt(20, 4, { side: 'n', off: 0.5, y: 1.0, size: [1.4, 0.8, 0.6],
      prompt: (g2) => (g2.flags.isolation_open ? 'Стенд резонаторов: отклик получен' : 'Стенд резонаторов АР-3'),
      action: (g2) => g2.story.calls.d_resonators(g2) });
    b.rec('rec_mironova_41', 22, 4, { fx: 0.4, fz: 0.4, y: 0.92 });
    b.prop('table', 22, 4, { fx: 0.4, fz: 0.4, args: [1, 0.6, 'metal'] });
    b.doc('d_resonator_spec', 18, 4, { side: 'w', off: 0.03, y: 1.5, wall: true });
    b.prop('shelf', 18, 7, { side: 'w', args: [1.6, 41, 'metalDark', 0.7] });
    // ---------- изоляционная камера ----------
    b.light({ c: 20, r: 10, type: 'panel', color: 0xbfe8ff, intensity: 4, range: 7, state: 'dim' });
    b.prop('terminalDesk', 20, 11, { side: 's', args: [{ w: 1.4 }] });
    b.switchAt(20, 11, { side: 's', off: 0.5, y: 1.0, size: [1.4, 0.8, 0.6],
      prompt: (g2) => (g2.flags.audio_restored ? null : 'Аппаратная: повреждённая запись'),
      action: (g2) => g2.story.calls.d_audio(g2) });
    b.pickup('data_drive', 19, 9, { fx: 0.4, y: 0.94, id: 'D:drive' });
    b.prop('table', 19, 9, { fx: 0.4, args: [1.2, 0.7, 'metal'] });
    b.draw(O.x + 43.5, O.y, O.z + 19, 0, (k) => P.organicRib(k, 2.4, 1.2, 7, 'organic', 0.18));
    // ---------- серверная ----------
    for (let r = 4; r <= 7; r++) b.prop('serverRack', 25, r, { args: [r * 3] });
    b.light({ c: 25, r: 5, type: 'panel', color: 0x9fe8ff, intensity: 2.5, range: 6, state: 'flicker' });
    b.emitter({ pos: b.cellCenter(25, 5, 1), sound: 'loop_fan', volume: 0.35, radius: 14 });
    b.pickup('battery', 24, 7, { fx: 0.3, y: 0.02, id: 'D:bat' });
    // ---------- морозильная камера ----------
    b.light({ c: 25, r: 10, type: 'tube', color: 0xbfe8ff, intensity: 3, range: 6, state: 'on' });
    b.prop('shelf', 26, 9, { side: 'e', args: [1.6, 66, 'steel', 0.9] });
    b.prop('shelf', 26, 11, { side: 'e', args: [1.6, 67, 'steel', 0.9] });
    b.emitter({ pos: b.cellCenter(25, 10, 2), sound: 'loop_hum', volume: 0.25, radius: 10 });
    b.anchor('freezer', b.cellCenter(25, 10));
    // ---------- зал управления ----------
    b.light({ c: 11, r: 1, type: 'panel', color: 0xe8f0ff, intensity: 4, range: 8, state: 'on' });
    for (const c of [9, 11, 13]) b.prop('terminalDesk', c, 1, { side: 'n', args: [{ w: 1.6 }] });
    const cam = b.terminal(13, 1, { side: 'n', off: 0.112, y: 1.15, w: 1.05, h: 0.4,
      lines: ['АРХИВ КАМЕР', '', 'КАМЕРА 4 / ЗАЛ Л-1', '> СУТКИ 9 21:14'], prompt: 'Архив камер наблюдения',
      action: async (g2) => {
        g2.story.readDocument('d_camera_log');
        g2.events.once('doc:closed', () => {
          if (!g2.flags.c3_camera) {
            g2.flags.c3_camera = true;
            g2.dialogue.play('c3_camera');
          }
        });
      } });
    g.terminals.push(cam);
    b.doc('d_duty_log', 9, 1, { side: 'n', off: 0.6, y: 0.95, model: 'clipboard' });
    b.pickup('keycard_l3', 11, 2, { fx: 0.5, fz: 0.5, y: 0.02, id: 'D:card3', onPickup: (g2) => g2.objectives.task('o3_card', 'control') });
    b.prop('chair', 11, 2, { args: ['metalDark', true] });
    b.terminal(11, 1, { side: 'n', off: 0.112, y: 1.15, w: 1.05, h: 0.4, lines: ['ТЕРМИНАЛ СВЯЗИ', '', '> СОХРАНИТЬ ПРОГРЕСС'], prompt: 'Терминал связи: сохранить прогресс',
      action: (g2) => { g2.flags._atSaveTerminal = true; g2.ui.showSaveSlots(); g2.ui.onModalClose = () => (g2.flags._atSaveTerminal = false); } });
    // ---------- раздевалка ----------
    b.light({ c: 3, r: 13, type: 'tube', color: 0xdfe8ff, intensity: 3, range: 6, state: 'dying' });
    for (let r = 12; r <= 14; r++) b.locker(1, r, { side: 'w' });
    b.prop('bench', 3, 13, { rot: Math.PI / 2 });
    b.pickup('medkit', 4, 14, { fx: 0.5, y: 0.02, id: 'D:med' });
    // ---------- лифты ----------
    b.light({ c: 2, r: 8, type: 'cage', color: 0xd8e4ff, intensity: 5, range: 7, state: 'on' });
    b.draw(O.x + 2.05, O.y, O.z + 17, Math.PI / 2, (k) => {
      k.box('metalDark', 0, 1.3, 0, 3.6, 2.6, 0.12);
      k.box('steel', -0.45, 1.15, 0.07, 0.86, 2.3, 0.03);
      k.box('steel', 0.45, 1.15, 0.07, 0.86, 2.3, 0.03);
    });
    b.anchor('spawn_D', b.cellCenter(2, 8, 0.05));
    b.anchor('spawn_D_yaw', new THREE.Vector3(-Math.PI / 2, 0, 0));
    b.light({ c: 11, r: 14, type: 'cage', color: 0xd8e4ff, intensity: 5, range: 7, state: 'on' });
    b.sign(11, 15, 's', ['ЛИФТ Л-3', 'ТРАНСПОРТНЫЙ УЗЕЛ'], 'info', { w: 1.2, h: 0.45, y: 2.9 });
    b.switchAt(12, 15, { side: 'e', off: 0.1, y: 1.3, size: [0.4, 0.6, 0.3],
      prompt: 'Вызвать лифт Л-3',
      action: (g2) => g2.story.calls.d_lift(g2) });
    b.prop('wallTerminal', 12, 15, { side: 'e', off: 0 });
    // ---------- существо ----------
    b.lair(16, 4);
    b.lair(6, 12);
    b.lair(26, 4);
    b.lair(10, 12);
    for (const [c, r] of [[8, 8], [13, 8], [11, 5], [11, 11], [20, 6], [3, 8]]) b.patrolPoint(c, r);
    b.anchor('pa_D', b.cellCenter(11, 8, 5));
    b.anchor('vent_D', b.cellCenter(16, 4));
  },

  calls: {
    async d_resonators(g) {
      if (g.flags.isolation_open) return;
      await g.story.pz.resonators(g, {
        options: [27.5, 41.2, 55, 73.4, 82.5, 110, 165],
        isCorrect: (f) => [...f].sort((a, b) => a - b).join() === [55, 82.5, 110].join(),
        onSolved: () => {
          g.flags.isolation_open = true;
          g.doors.get('D_iso')?.forceUnlock(true);
          g.objectives.task('o3_isolation', 'tune');
          g.objectives.task('o3_isolation', 'notes');
          g.objectives.add('o3_audio');
          g.dialogue.play('c3_resonance');
          g.ai.noise(g.player.pos, 30, 'resonator');
          g.player.addTrauma(0.3);
        }
      });
    },
    async d_audio(g) {
      if (g.flags.audio_restored) return;
      await g.story.pz.audioRestore(g, {
        speaker: 'mironova',
        fragments: [
          { id: 'a', ts: '03:5?:12', noisy: 'Если кто-то это слушает... значит, изоляция... не сработала.' },
          { id: 'b', ts: '03:5?:31', noisy: 'Мы думали... что она повторяет звуки. Мы... ошибались.' },
          { id: 'c', ts: '03:58:0?', noisy: 'Она повторяет людей. Голос... походку... память.' },
          { id: 'd', ts: '03:58:4?', noisy: 'Не отвечайте ей. Каждое... слово...' }
        ],
        correct: ['a', 'b', 'c', 'd'],
        onSolved: () => g.story.calls.d_restored(g)
      });
    },
    async d_restored(g) {
      g.flags.audio_restored = true;
      g.objectives.task('o3_audio', 'restore');
      g.doors.get('D_control')?.forceUnlock();
      await g.story.playRecording('rec_mironova_final', null);
      await g.dialogue.play('c3_restored');
      // постановочная погоня: свет гаснет, существо выходит из вентиляции зала
      g.lighting.setGroupState('D:hall', 'off');
      g.audio.play('powerDown', { volume: 0.9 });
      g.objectives.add('o3_survive');
      await g.dialogue.wait(1.5);
      g.story.scare({ dur: 0.7, dist: 1.0 });
      await g.dialogue.wait(0.8);
      await g.dialogue.play('c3_chase_start', { anchors: { echo: g.streaming.anchor('vent_D') } });
      g.ai.configure({ aggression: 1 });
      g.ai.forceChase(g.streaming.anchor('vent_D'));
      g.flags.d_chase = true;
    },
    d_lift(g) {
      if (!g.inventory.has('keycard_l3')) {
        g.audio.play('error');
        g.ui.notify('Нужна карта доступа уровня 3');
        return;
      }
      g.objectives.task('o3_card', 'lift');
      g.story.travel(['E', 'E2'], 'spawn_E', { title: 'Станция «Глубинная»', phrase: 'Подвижной состав на линию не выходил с 2038 года.' }).then(() => {
        g.story.setChapter(4);
        g.objectives.add('o4_route');
        g.dialogue.play('c4_enter');
        g.story.checkpoint('E_enter');
      });
    }
  },

  update(g, zone, dt) {
    // конец погони: существо потеряло игрока и ушло
    if (g.flags.d_chase && !g.flags.d_chase_done) {
      zone.data.chaseT = (zone.data.chaseT || 0) + dt;
      if (zone.data.chaseT > 8 && (g.ai.state === 'dormant' || g.ai.state === 'retreating' || g.ai.state === 'recovering' || g.ai.state === 'listening')) {
        g.flags.d_chase_done = true;
        g.objectives.task('o3_survive', 'hide');
        g.lighting.setGroupState('D:hall', 'dim');
        g.story.applyEchoConfig();
        g.horror.relief(0.8);
        g.dialogue.play('c3_after_chase').then(() => g.objectives.add('o3_card'));
        g.story.checkpoint('after_chase');
      }
    }
  }
};
