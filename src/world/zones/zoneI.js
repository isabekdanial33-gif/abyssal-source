// Зона I — ядро NADIR. Глава VI, финал.
import * as THREE from 'three';
import * as P from '../props.js';
import { canvas } from './paint.js';
import { VERIFY_MESSAGES, SECRET_EVIDENCE, SEAL_CODE } from '../../data/story.js';

const cv = canvas(40, 36);
cv.rect('l', 2, 30, 9, 33, '0').rect('v', 2, 28, 3, 29, '0')   // копия лифтового узла
  .rect('c', 10, 31, 30, 31, '0')                              // копия тоннеля B
  .rect('r', 21, 27, 24, 29, '0').cell('D', 22, 30, '0')       // копия комнаты Ж-4
  .rect('c', 30, 20, 30, 30, '0')                              // коридор на север
  .rect('q', 26, 14, 34, 19, '0')                              // зал верификации
  .cell('H', 30, 13, '0')                                      // дверь в сердце
  .rect('h', 18, 2, 38, 12, '0')                               // сердце
  .rect('V', 24, 3, 32, 8, '0').rect('g', 28, 8, 28, 9, '0')   // провал вокруг структуры и мостик к ней
  .rect('s', 26, 2, 30, 2, '0')                                // уступ за структурой
  .cell('H', 17, 6, '0').rect('k', 10, 4, 16, 8, '0');         // капсульный отсек

// проход в новое крыло
cv.cell('D', 39, 6, cv.levels[6][38]);

export default {
  id: 'I',
  name: 'Ядро NADIR',
  phrase: 'Здесь кончается то, что построили люди.',
  origin: [-300, -700, 0],
  style: { wall: 'organic', floor: 'organic', surface: 'concrete', ceil: 3.2, ceilMat: 'organic', acoustic: 'core', streaks: false, wallItems: false },
  legend: {
    l: { kind: 'floor', floor: 'metalFloor', wall: 'concreteDark', surface: 'metal', ceil: 3.4, acoustic: 'shaft' },
    v: { kind: 'void', depth: 60, ceil: 16, noCeil: true, wall: 'organic' },
    c: { kind: 'floor', floor: 'concreteFloor', wall: 'concrete', ceil: 3, acoustic: 'tunnel' },
    r: { kind: 'floor', floor: 'lino', wall: 'plasterGreen', ceil: 2.8, acoustic: 'small' },
    q: { kind: 'floor', floor: 'metalFloor', wall: 'organic', surface: 'metal', ceil: 5, acoustic: 'hall' },
    h: { kind: 'floor', floor: 'organic', wall: 'organic', ceil: 30, noCeil: true, acoustic: 'core' },
    V: { kind: 'void', depth: 80, rail: true, ceil: 30, noCeil: true, wall: 'organic' },
    g: { kind: 'grate', depth: 80, floor: 'grating', surface: 'metal', rail: true, ceil: 30, noCeil: true, wall: 'organic' },
    s: { kind: 'floor', floor: 'organic', wall: 'organic', ceil: 30, noCeil: true, acoustic: 'core' },
    k: { kind: 'floor', floor: 'metalFloor', wall: 'metal', surface: 'metal', ceil: 4, acoustic: 'small' }
  },
  links: [{ to: 'I2', cell: [39, 6], dir: 'e', toCell: [0, 12] }],
  map: cv.map,
  levels: cv.levels,
  env: { fog: 0x160708, fogDensity: 0.026, ambience: 'core', music: 'finale', ambient: 0.45, hemiColor: 0xa05050, tint: [1.08, 0.94, 0.94], saturation: 0.85, envIntensity: 0.2,
    events: [{ sound: 'echoClick', w: 1, caption: 'Щелчки где-то в стенах' }, { sound: 'knock3', w: 1, caption: 'Три удара' }, { sound: 'creak', w: 1 }] },
  doors: {
    '39,6': { id: 'I_I2', name: 'Нижние ярусы ядра' },
    '22,30': { id: 'I_k4', name: 'Комната Ж-4', style: 'wood' },
    '30,13': { id: 'I_heart', name: 'Сердце ядра', type: 'hermetic', lock: { flag: 'heart_open', msg: 'нужна верификация сообщений' } },
    '17,6': { id: 'I_capsule', name: 'Капсульный отсек', type: 'hermetic', lock: { flag: 'capsule_open', msg: 'аварийная капсула не активирована' } }
  },

  build(b, g) {
    const O = b.origin;
    // ---------- копия лифтового узла ----------
    b.light({ c: 5, r: 31, type: 'cage', color: 0xd8e4ff, intensity: 4, range: 8, state: 'dying' });
    b.light({ c: 8, r: 30, side: 'n', type: 'emergency', color: 0xff2a18, intensity: 2, range: 6, state: 'pulse', y: 2.6 });
    b.sign(2, 30, 'n', ['ЛИФТ Л-∞', 'ГРУЗОВОЙ · 4000 КГ'], 'industrial', { y: 3.0, w: 1.2, h: 0.45, pos: b.at(2, 30, 1.0, 0.03, 3.0) });
    b.sign(9, 31, 'e', ['СЕКЦИЯ B', 'ТЕХНИЧЕСКИЕ ТОННЕЛИ'], 'section', { y: 2.6, w: 1.1, h: 0.45 });
    b.anchor('spawn_I', b.cellCenter(5, 32, 0.05));
    b.anchor('spawn_I_yaw', new THREE.Vector3(-Math.PI / 2, 0, 0));
    b.anchor('replica_car', b.cellCenter(3, 29, 0));
    // кабина-копия, висящая в шахте
    b.draw(O.x + 6, O.y, O.z + 58, 0, (k) => {
      k.box('metal', 0, -0.15, 0, 3.9, 0.3, 3.9);
      k.box('metal', 0, 1.3, -1.95, 3.9, 2.6, 0.08);
      k.box('metal', -1.95, 1.3, 0, 0.08, 2.6, 3.9);
      k.box('metal', 1.95, 1.3, 0, 0.08, 2.6, 3.9);
      k.box('organic', 0, 2.65, 0, 3.96, 0.1, 3.96);
      P.vein(k, [[-1.9, 2.5, -1.9], [-1.2, 1.6, -1.8], [-0.5, 0.4, -1.9]], 0.05);
      k.collider(-1.95, -0.3, -1.95, 1.95, 0, 1.95, { surface: 'metal' });
    });
    // ---------- копия тоннеля B: номера неверные, стены прорастают ----------
    for (let c = 11; c <= 29; c += 4) b.light({ c, r: 31, type: 'tube', color: c > 20 ? 0xff9a9a : 0xd8e6ff, intensity: 4, range: 8, state: c % 8 === 3 ? 'flicker' : 'on' });
    b.sign(14, 31, 'n', ['B-3', 'УЗЕЛ'], 'section', { w: 0.7, h: 0.4, y: 2.2 });
    b.sign(18, 31, 'n', ['B-3', 'УЗЕЛ'], 'section', { w: 0.7, h: 0.4, y: 2.2 });
    b.sign(26, 31, 'n', ['B-3', 'ТЫ ЗДЕСЬ БЫЛ'], 'section', { w: 0.7, h: 0.4, y: 2.2 });
    for (let i = 0; i < 6; i++) b.draw(O.x + 24 + i * 6, O.y, O.z + 62.1, 0, (k) => P.vein(k, [[0, 0, 0], [0.4, 0.9, 0.05], [0.1, 1.8, 0.05], [0.6, 2.9, 0.05]], 0.06));
    // ---------- копия Ж-4 ----------
    b.light({ c: 22, r: 28, type: 'shade', color: 0xffb36b, intensity: 3, range: 6, state: 'on', y: 2.4 });
    b.prop('bed', 24, 28, { side: 'e', rot: Math.PI });
    b.sign(22, 27, 'n', ['НЕ ИДИ НА ГОЛОС', 'ТЫ УЖЕ ПРИШЁЛ'], 'graffiti', { w: 1.9, h: 0.9, y: 1.6, px: 1024 });
    b.trigger({ id: 'I_k4', c0: 21, r0: 27, c1: 24, r1: 29, onEnter: (g2) => g2.dialogue.play('c6_room4').then(() => g2.story.armBehindScare(15)) });
    b.pickup('medkit', 21, 29, { id: 'I:med' });
    b.pickup('battery', 23, 29, { id: 'I:bat' });
    // ---------- коридор и зал верификации ----------
    for (const r of [22, 26, 30]) b.light({ c: 30, r, type: 'cage', color: 0xff8070, intensity: 3, range: 7, state: 'on' });
    b.light({ c: 30, r: 16, type: 'panel', color: 0xe8f0ff, intensity: 5, range: 10, state: 'on' });
    b.prop('terminalDesk', 30, 14, { side: 'n', off: 0.8, args: [{ w: 2 }] });
    const vt = b.terminal(30, 14, { side: 'n', off: 0.612, y: 1.15, w: 1.3, h: 0.42,
      lines: ['ВЕРИФИКАЦИЯ СООБЩЕНИЙ', 'ОПЕРАТОРА ЯДРА', '', '> ОЖИДАНИЕ РАЗМЕТКИ'], prompt: (g2) => (g2.flags.verified ? 'Верификация пройдена' : 'Терминал верификации сообщений'),
      action: (g2) => g2.story.calls.i_verify(g2) });
    g.terminals.push(vt);
    b.doc('i_verification', 28, 14, { side: 'n', off: 0.03, y: 1.6, wall: true });
    for (const c of [26, 34]) for (const r of [15, 18]) b.locker(c, r, { side: c === 26 ? 'w' : 'e' });
    b.terminal(34, 16, { side: 'e', off: 0.3, y: 1.4, w: 0.5, h: 0.32, lines: ['ТЕРМИНАЛ СВЯЗИ', '', '> СОХРАНИТЬ ПРОГРЕСС'], prompt: 'Терминал связи: сохранить прогресс',
      action: (g2) => { g2.flags._atSaveTerminal = true; g2.ui.showSaveSlots(); g2.ui.onModalClose = () => (g2.flags._atSaveTerminal = false); } });
    for (let i = 0; i < 5; i++) b.draw(O.x + 53 + i * 3.4, O.y, O.z + 38, 0, (k) => P.organicRib(k, 3, 4.2, i + 20, 'organic', 0.2));
    // ---------- сердце ядра ----------
    b.data.core = new THREE.Group();
    {
      const core = b.data.core;
      const m = b.matOf('organicGlow');
      const geo = new THREE.TorusKnotGeometry(3.2, 1.1, 160, 18, 2, 5);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const n = 1 + 0.18 * Math.sin(x * 2.1 + y * 1.3) * Math.cos(z * 1.7);
        pos.setXYZ(i, x * n, y * n * 1.6, z * n);
      }
      geo.computeVertexNormals();
      const knot = new THREE.Mesh(geo, m);
      knot.castShadow = true;
      core.add(knot);
      const heart = new THREE.Mesh(new THREE.SphereGeometry(1.4, 24, 18), new THREE.MeshStandardMaterial({ color: 0x220405, emissive: new THREE.Color(0xff3a20), emissiveIntensity: 2.5, roughness: 0.3 }));
      core.add(heart);
      b.data.heart = heart;
      core.position.copy(b.cellCenter(28, 5, 9));
      b.group.add(core);
      b.disposables.push(geo, heart.geometry);
    }
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      b.draw(O.x + 57 + Math.cos(a) * 11, O.y, O.z + 11 + Math.sin(a) * 9, -a, (k) => P.organicRib(k, 8, 16 + (i % 3) * 3, i + 40, 'organic', 0.45));
    }
    b.light({ c: 28, r: 5, type: 'none', color: 0xff3a20, intensity: 40, range: 45, state: 'pulse', y: 9, priority: 2 });
    b.light({ c: 20, r: 10, type: 'orb', color: 0xff6040, intensity: 3, range: 12, state: 'pulse', y: 6 });
    b.light({ c: 36, r: 4, type: 'orb', color: 0xff6040, intensity: 3, range: 12, state: 'pulse', y: 6 });
    b.emitter({ pos: b.cellCenter(28, 5, 6), sound: 'loop_drone_core', volume: 0.8, radius: 45, ref: 6 });
    // центральный пульт — у края провала
    b.prop('terminalDesk', 28, 10, { rot: Math.PI, args: [{ w: 2.4 }] });
    b.switchAt(28, 10, { fz: 0.4, y: 1.0, size: [2.4, 1.0, 0.8],
      prompt: (g2) => (g2.flags.ending ? null : 'Центральный пульт ядра'),
      action: (g2) => g2.story.calls.i_console(g2) });
    b.sign(28, 11, 's', ['ЦЕНТРАЛЬНЫЙ ПУЛЬТ', 'ПРОЕКТ «ЭХО»'], 'danger', { w: 1.4, h: 0.5, y: 2.6, pos: b.at(28, 11, 0.5, 0.9, 2.4), flip: true });
    b.anchor('core_edge', b.cellCenter(28, 9, 0.05));
    // ---------- капсульный отсек ----------
    b.light({ c: 13, r: 6, type: 'panel', color: 0xe8f0ff, intensity: 5, range: 9, state: 'on' });
    b.draw(O.x + 24, O.y, O.z + 12, 0, (k) => {
      k.cyl('metalYellow', 0, 1.6, 0, 1.1, 3.2, 20);
      k.cyl('glassDirty', 0, 1.6, 1.05, 0.5, 1.2, 12, Math.PI / 2);
      k.cyl('metalDark', 0, 3.4, 0, 0.6, 0.6, 14);
      k.tube('steel', 0, 3.6, 0, 0, 12, 0, 0.08);
      k.collider(-1.1, 0, -1.1, 1.1, 3.2, 1.1);
    });
    b.switchAt(12, 6, { pos: b.at(12, 6, 0.5, 0.95, 1.4), size: [1.4, 1.6, 0.6],
      prompt: (g2) => (g2.flags.capsule_open ? 'Сесть в аварийную капсулу' : null),
      action: (g2) => g2.story.runEnding(g2.flags.verified ? 'A' : 'A2') });
    b.anchor('capsule', b.cellCenter(12, 6));
    // ---------- существо ----------
    b.lair(38, 11);
    b.lair(18, 2);
    b.lair(29, 31);
    b.lair(34, 19);
    for (const [c, r] of [[20, 6], [36, 10], [30, 24], [16, 31], [30, 17]]) b.patrolPoint(c, r);
    b.anchor('pa_I', b.cellCenter(28, 10, 6));
  },

  update(g, zone, dt) {
    const core = zone.data.core;
    if (core) {
      core.rotation.y += dt * 0.08;
      const s = 1 + Math.sin(g.time * 1.3) * 0.03;
      core.scale.set(s, s, s);
      zone.data.heart.material.emissiveIntensity = 2 + Math.sin(g.time * 2.4) * 1.2;
    }
  },

  calls: {
    async i_verify(g) {
      if (g.flags.verified) return;
      const ok = await g.story.pz.verification(g, {
        messages: VERIFY_MESSAGES,
        onFail: () => {
          g.flags.verify_fails = (g.flags.verify_fails || 0) + 1;
          g.dialogue.play('c6_failed_verify');
          g.ai.noise(g.player.pos, 40, 'machine');
          if (g.flags.verify_fails >= 2 && !g.flags.heart_open) {
            g.flags.heart_open = true;
            g.doors.get('I_heart')?.forceUnlock(true);
            g.ui.notify('Дверь в сердце ядра открылась — без верификации');
            g.objectives.task('o6_verify', 'verify');
          }
        },
        onSolved: () => {
          g.flags.verified = true;
          g.events.emit('verified');
          g.flags.heart_open = true;
          g.doors.get('I_heart')?.forceUnlock(true);
          g.objectives.task('o6_verify', 'verify');
          g.dialogue.play('c6_verified');
          g.story.checkpoint('verified');
        }
      });
      void ok;
    },
    async i_console(g) {
      if (g.flags.ending) return;
      if (!g.flags.c6_console) {
        g.flags.c6_console = true;
        g.objectives.task('o6_verify', 'console');
        g.objectives.add('o6_choice');
        await g.dialogue.play('c6_console');
      }
      const ev = SECRET_EVIDENCE.every((id) => g.inventory.has(id)) && g.flags.read_h_protocol_zero;
      const choice = await g.story.pz.finalConsole(g, [
        { id: 'A', label: 'А — ЭВАКУАЦИЯ', desc: 'Активировать аварийную капсулу и подняться на поверхность.', enabled: true },
        { id: 'B', label: 'Б — ИЗОЛЯЦИЯ', desc: g.flags.verified ? 'Запечатать ядро и затопить нижние ярусы. Требуется код герметизации.' : 'Недоступно: нужна верификация сообщений (код в подлинном сообщении).', enabled: !!g.flags.verified },
        { id: 'C', label: 'В — ПЕРЕДАЧА', desc: g.inventory.has('data_drive') ? 'Передать массив данных NADIR на поверхность.' : 'Недоступно: нет накопителя данных.', enabled: g.inventory.has('data_drive') },
        ...(ev ? [{ id: 'D', label: 'ЛИЧНЫЙ ДОСТУП: ВОРОНЦОВ А.', desc: 'Войти в структуру. Сознательно.', enabled: true }] : [])
      ]);
      if (!choice) return;
      g.objectives.task('o6_choice', 'choose');
      if (choice === 'A') {
        g.flags.capsule_open = true;
        g.doors.get('I_capsule')?.forceUnlock(true);
        g.ui.notify('Капсула активирована. Отсек открыт — к западу от сердца.');
        // существо почуяло: последняя погоня
        g.ai.configure({ aggression: 1 });
        g.story.scare({ dur: 0.6 });
        setTimeout(() => g.ai.forceChase(g.streaming.get('I').lairs[0]), 1200);
        return;
      }
      if (choice === 'B') {
        const ok = await g.story.pz.keypad(g, { title: 'Герметизация ядра', length: 3, hint: 'Код из подлинного сообщения Морозовой (сутки 8).', check: (c) => (c === SEAL_CODE ? true : 'КОД НЕВЕРЕН') });
        if (!ok) return;
      }
      g.story.runEnding(choice);
    }
  }
};
