// Зона E — заброшенная станция метро «Глубинная». Глава IV.
import * as THREE from 'three';
import * as P from '../props.js';
import { canvas } from './paint.js';

const cv = canvas(48, 24);
cv.rect('.', 1, 9, 8, 13, '0')            // вестибюль
  .rect('o', 3, 5, 6, 7, '0').cell('D', 4, 8, '0') // касса
  .rect('/', 9, 10, 12, 11, '0')            // эскалатор
  .rect('p', 13, 9, 30, 13, '5')            // платформа
  .rect('t', 9, 6, 33, 8, '6')              // путь Т1
  .rect('t', 9, 14, 33, 16, '6')            // путь Т2
  .rect('t', 31, 9, 33, 13, '6').rect('/', 31, 10, 31, 12, '6') // съезд с платформы на пути
  .rect('g', 22, 14, 22, 16, '5')           // пешеходный мост над Т2
  .cell('D', 22, 17, '5').rect('.', 20, 18, 24, 20, '5') // диспетчерская
  .rect('t', 34, 7, 40, 7, '6')             // тупик Т1 (отстойник)
  .rect('T', 34, 15, 43, 15, '6')           // тоннель Т2 (загазованность)
  .rect('t', 44, 9, 44, 20, '6')            // развилка: стрелка №7
  .cell('H', 44, 8, '6').rect('/', 44, 4, 44, 7, '6').cell('.', 44, 3, 'c') // сервисный ход С-3 → вниз
  .rect(':', 43, 18, 45, 20, '6');          // обрушение (правый путь)

// проход в новое крыло
cv.cell('D', 0, 11, cv.levels[11][1]);

export default {
  id: 'E',
  name: 'Станция «Глубинная»',
  phrase: 'Каждую ночь в 03:47 — поезд, которого нет.',
  origin: [300, -300, 0],
  style: { wall: 'concreteDark', floor: 'concreteFloor', ceil: 4.5, ceilMat: 'concreteDark', pipes: true, cables: true, ribs: true, streaks: true, puddles: true, acoustic: 'metro', debris: true, beams: 'x' },
  legend: {
    '.': { kind: 'floor', floor: 'tilesStation', wall: 'tilesStation', ceil: 4.5, acoustic: 'metro' },
    o: { kind: 'floor', floor: 'wood', wall: 'plaster', ceil: 3, acoustic: 'small' },
    p: { kind: 'floor', floor: 'concreteFloor', wall: 'tilesStation', ceil: 8, acoustic: 'metro' },
    t: { kind: 'floor', floor: 'gravel', surface: 'gravel', wall: 'concreteDark', ceil: 5, acoustic: 'tunnel' },
    T: { kind: 'floor', floor: 'gravel', surface: 'gravel', wall: 'concreteDark', ceil: 4.5, acoustic: 'tunnel', tags: ['gas'] },
    ':': { kind: 'floor', floor: 'gravel', surface: 'gravel', wall: 'rock', ceil: 3, acoustic: 'tunnel', debrisGlass: false },
    g: { kind: 'grate', depth: 1.0, floor: 'grating', surface: 'metal', ceil: 3 },
    '/': { kind: 'stairs', floor: 'metalFloor', surface: 'metal', wall: 'concreteDark', ceil: 5 }
  },
  levelHeights: { 0: 0, 5: -5, 6: -6, c: -12 },
  map: cv.map,
  levels: cv.levels,
  links: [{ to: 'E2', cell: [0, 11], dir: 'w', toCell: [39, 10] }, { to: 'F', cell: [44, 3], dir: 'n', toCell: [16, 27] }],
  doors: {
    '0,11': { id: 'E_E2', name: 'Депо и мастерские' },
    '4,8': { id: 'E_ticket', name: 'Касса', style: 'wood' },
    '22,17': { id: 'E_disp', name: 'Диспетчерская' },
    '44,8': { id: 'E_C3', name: 'Сервисный ход С-3', type: 'hermetic', lock: { flag: 'switch_left', msg: 'вход перекрыт пером стрелки №7' } }
  },

  build(b, g) {
    const O = b.origin;
    // ---------- вестибюль и касса ----------
    b.light({ c: 4, r: 11, type: 'panel', color: 0xfff0d8, intensity: 4, range: 9, state: 'dying' });
    b.light({ c: 2, r: 9, side: 'n', type: 'emergency', color: 0xff2a18, intensity: 1.6, range: 6, state: 'pulse', y: 3 });
    b.sign(4, 9, 'n', ['СТАНЦИЯ', '«ГЛУБИННАЯ»'], 'info', { w: 2.2, h: 0.8, y: 3.2, px: 768 });
    b.sign(1, 11, 'w', ['ЛИФТ Л-3'], 'section', { w: 0.8, h: 0.3, y: 2.6 });
    for (const r of [10, 11]) b.prop('turnstile', 8, r, { rot: Math.PI / 2 });
    b.prop('bench', 5, 13, { side: 's' });
    b.light({ c: 4, r: 6, type: 'shade', color: 0xffb36b, intensity: 3, range: 5, state: 'on' });
    b.prop('desk', 4, 5, { side: 'n', args: [1.4] });
    b.pickup('key_cab', 4, 5, { side: 'n', off: 0.55, y: 0.79, id: 'E:keycab' });
    b.prop('shelf', 6, 6, { side: 'e', args: [1.4, 77, 'wood', 0.6] });
    b.anchor('spawn_E', b.cellCenter(2, 11, 0.05));
    b.anchor('spawn_E_yaw', new THREE.Vector3(-Math.PI / 2, 0, 0));
    // эскалатор: поручни и боковины
    for (const r of [10, 11]) for (const side of [-1, 1]) {
      const z = O.z + r * 2 + 1 + side * 0.95;
      b.draw(O.x + 21, O.y - 2.5, z, 0, (k) => {
        k.box('metalDark', 0, 0.2, 0, 8.4, 0.5, 0.1, 0, 0, Math.atan2(5, 8));
        k.box('rubber', 0, 1.1, 0, 8.6, 0.06, 0.08, 0, 0, Math.atan2(5, 8));
      });
    }
    // ---------- платформа ----------
    for (let c = 15; c <= 29; c += 4) {
      for (const r of [10, 12]) b.prop('column', c, r, { args: [8, 0.8] });
      b.light({ c, r: 11, type: 'flood', color: 0xdfe8ff, intensity: 7, range: 14, state: g.flags.e_light ? 'on' : 'off', group: 'E:platform', y: 6.5, rot: 0 });
    }
    b.light({ c: 22, r: 11, type: 'cage', color: 0xff2a18, intensity: 2.2, range: 9, state: 'pulse', y: 4 });
    for (const c of [17, 25]) b.prop('bench', c, 11, { rot: Math.PI / 2 });
    b.rec('rec_sokolov_3', 25, 11, { y: 0.5, fz: 0.3 });
    for (const c of [14, 20, 26]) b.sign(c, 9, 'n', ['ГЛУБИННАЯ'], 'info', { w: 1.8, h: 0.45, y: 3.5, pos: b.at(c, 9, 0.5, 0.05, 3.5), flip: false });
    // кромки платформы
    for (let c = 13; c <= 30; c++) {
      b.draw(O.x + c * 2 + 1, O.y - 5, O.z + 18.15, 0, (k) => k.box('hazard', 0, 0.01, 0, 2, 0.02, 0.3));
      b.draw(O.x + c * 2 + 1, O.y - 5, O.z + 27.85, 0, (k) => k.box('hazard', 0, 0.01, 0, 2, 0.02, 0.3));
    }
    b.throwable('bottle', 19, 12, { fx: 0.3 });
    b.throwable('can', 27, 10, { fx: 0.6 });
    b.throwable('bottle', 23, 13, { fx: 0.5 });
    // рельсы
    b.draw(O.x + 43, O.y - 6, O.z + 15, Math.PI / 2, (k) => P.tracks(k, 50));
    b.draw(O.x + 52, O.y - 6, O.z + 31, Math.PI / 2, (k) => P.tracks(k, 68));
    b.draw(O.x + 75, O.y - 6, O.z + 15, Math.PI / 2, (k) => P.tracks(k, 14));
    // вагон на Т1 у платформы
    b.draw(O.x + 36, O.y - 6, O.z + 16.5, Math.PI / 2, (k) => P.wagon(k, 16, 3));
    b.switchAt(0, 0, { pos: new THREE.Vector3(O.x + 43.2, O.y - 4.0, O.z + 16.5), size: [0.4, 1.6, 2.4],
      prompt: (g2) => (g2.flags.cab_open ? null : g2.inventory.has('key_cab') ? 'Открыть кабину машиниста' : 'Кабина машиниста заперта (трёхгранный ключ)'),
      enabled: (g2) => !g2.flags.cab_open && g2.inventory.has('key_cab'),
      action: (g2) => {
        g2.flags.cab_open = true;
        g2.audio.playAt('door_locked', g2.player.pos, { volume: 0.8 });
        g2.ui.notify('Кабина открыта');
      } });
    b.pickup('ev_photo1987', 0, 0, { pos: new THREE.Vector3(O.x + 43.4, O.y - 4.35, O.z + 16.0), id: 'E:photo' });
    b.light({ pos: new THREE.Vector3(O.x + 42.5, O.y - 3.0, O.z + 16.5), type: 'tube', color: 0xdfe8ff, intensity: 2, range: 5, state: 'dying' });
    // дрезина на Т1 (запад)
    const dr = new THREE.Group();
    b.data.draisine = dr;
    {
      const body = new THREE.Mesh(new THREE.BoxGeometry(3, 0.6, 2.2), b.matOf('metalYellow'));
      body.position.y = 0.7;
      dr.add(body);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 1.8), b.matOf('metalYellow'));
      cab.position.set(-0.7, 1.6, 0);
      dr.add(cab);
      for (const x of [-1, 1]) for (const z of [-0.76, 0.76]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.1, 14), b.matOf('steel'));
        w.rotation.x = Math.PI / 2;
        w.position.set(x, 0.38, z);
        dr.add(w);
      }
      dr.position.set(O.x + 22, O.y - 6, O.z + 15);
      if (g.flags.draisine_gone) dr.position.x = O.x + 79;
      dr.traverse((o) => o.isMesh && (o.castShadow = true));
      b.group.add(dr);
    }
    b.switchAt(0, 0, { pos: new THREE.Vector3(O.x + 20.6, O.y - 4.6, O.z + 15), size: [0.6, 0.6, 0.6], hold: 1.2, sound: 'lever',
      prompt: (g2) => (g2.flags.draisine_gone ? null : 'Отпустить тормоз дрезины'),
      action: (g2) => g2.story.calls.e_draisine(g2) });
    // ---------- мост и диспетчерская ----------
    for (const s of [-1, 1]) b.draw(O.x + 45 + s * 0.95, O.y - 5, O.z + 31, Math.PI / 2, (k) => P.railing(k, 6, 1.1, 'metalYellow', true));
    b.light({ c: 22, r: 19, type: 'tube', color: 0xdfe8ff, intensity: 4, range: 7, state: 'on' });
    b.prop('terminalDesk', 21, 18, { side: 'n', args: [{ w: 1.6 }] });
    b.prop('breakerPanel', 24, 19, { side: 'e', off: 0, args: [1.0, 1.2] });
    b.switchAt(24, 19, { side: 'e', off: 0.15, y: 1.3, size: [0.3, 1.2, 1.0],
      prompt: (g2) => (g2.flags.e_board_open ? 'Распределение питания станции' : g2.inventory.has('multitool') ? 'Снять крышку щита (мультитул)' : 'Щит питания закручен на винты'),
      action: (g2) => g2.story.calls.e_board(g2) });
    b.doc('e_track_map', 20, 18, { side: 'w', off: 0.03, y: 1.6, wall: true, onRead: (g2) => {
      g2.objectives.task('o4_route', 'map');
      if (!g2.flags.c4_map_conflict) {
        g2.flags.c4_map_conflict = true;
        g2.events.once('doc:closed', () => g2.dialogue.play('c4_map_conflict'));
      }
    } });
    b.doc('e_power_rules', 23, 18, { side: 'n', off: 0.03, y: 1.6, wall: true });
    b.doc('e_dispatcher', 21, 18, { side: 'n', off: 0.6, y: 0.95, model: 'clipboard' });
    b.prop('chair', 21, 19, { rot: Math.PI });
    b.locker(20, 20, { side: 's' });
    b.terminal(22, 20, { side: 's', off: 0.3, y: 1.4, w: 0.5, h: 0.32, lines: ['ТЕРМИНАЛ СВЯЗИ', '', '> СОХРАНИТЬ ПРОГРЕСС'], prompt: 'Терминал связи: сохранить прогресс',
      action: (g2) => { g2.flags._atSaveTerminal = true; g2.ui.showSaveSlots(); g2.ui.onModalClose = () => (g2.flags._atSaveTerminal = false); } });
    // ---------- тоннели ----------
    for (const c of [35, 39, 43]) b.light({ c, r: 15, side: 'n', type: 'emergency', color: 0xff2a18, intensity: 1.2, range: 5, state: 'pulse', y: 2.8 });
    b.light({ c: 37, r: 7, side: 'n', type: 'emergency', color: 0xff2a18, intensity: 1.2, range: 5, state: 'pulse', y: 2.8 });
    b.light({ c: 44, r: 13, type: 'cage', color: 0xd8e4ff, intensity: 3, range: 7, state: g.flags.e_light ? 'on' : 'off', group: 'E:platform' });
    // светофоры
    for (const [c, r] of [[33, 6], [33, 16], [43, 14]]) b.draw(b.at(c, r).x, b.at(c, r).y, b.at(c, r).z + 0.8, 0, (k) => {
      k.box('black', 0, 1.5, 0, 0.3, 0.9, 0.2);
      k.box('metalDark', 0, 0.6, 0, 0.08, 1.2, 0.08);
    });
    b.light({ c: 33, r: 16, type: 'orb', color: 0xff2010, intensity: 0.8, range: 3, state: 'on', y: 1.75 });
    b.light({ c: 43, r: 14, type: 'orb', color: 0x20ff60, intensity: 0.8, range: 3, state: g.flags.switch_left ? 'on' : 'off', group: 'E:signal', y: 1.75 });
    b.sign(36, 15, 'n', ['ВНИМАНИЕ', 'ЗАГАЗОВАННОСТЬ Т2'], 'warning', { w: 1.1, h: 0.55, y: 2.2 });
    b.sign(44, 12, 'e', ['СТРЕЛКА №7'], 'section', { w: 0.8, h: 0.3, y: 2.2 });
    b.sign(44, 9, 'e', ['С-3', 'К ГИДРОКОМПЛЕКСУ'], 'exit', { w: 0.8, h: 0.4, y: 2.4 });
    // стрелочный перевод
    b.switchAt(44, 15, { side: 'e', off: 0.2, y: 0.9, size: [0.5, 1.2, 0.5], hold: 1.0, sound: 'lever',
      prompt: (g2) => `Перевести стрелку №7 (сейчас: ${g2.flags.switch_left ? 'ЛЕВО' : 'ПРАВО'})`,
      enabled: (g2) => g2.flags.e_switch && g2.flags.e_light,
      disabledPrompt: () => 'Привод стрелки №7 обесточен',
      action: (g2) => g2.story.calls.e_switch(g2) });
    b.draw(b.at(44, 15).x + 0.9, b.at(44, 15).y, b.at(44, 15).z, 0, (k) => { k.box('metalDark', 0, 0.4, 0, 0.4, 0.8, 0.5); k.box('metalYellow', 0, 0.95, 0, 0.06, 0.6, 0.06, 0, 0, 0.4); });
    // тупик: шлемы первой группы
    for (let i = 0; i < 5; i++) b.draw(b.at(44, 19).x + (i - 2) * 0.5, b.at(44, 19).y, b.at(44, 19).z + Math.sin(i * 2) * 0.4, i, (k) => {
      k.sphere('metalYellow', 0, 0.15, 0, 0.16, 12, 0.8);
      k.box('refl', 0, 0.2, 0.12, 0.2, 0.03, 0.02);
    });
    b.decalFloor('blood', 7, b.at(44, 19).x, b.at(44, 19).y, b.at(44, 19).z, 2.4, 2.4);
    b.draw(b.at(44, 20).x, b.at(44, 20).y, b.at(44, 20).z, 0, (k) => { for (let i = 0; i < 6; i++) P.boulder(k, 0.8 + (i % 3) * 0.4, i + 3, 'rock'); });
    b.trigger({ id: 'E_deadend', c0: 44, r0: 18, c1: 44, r1: 19, y0: -10, onEnter: (g2) => {
      g2.flags.c4_deadend_seen = true;
      g2.dialogue.play('c4_deadend').then(() => g2.story.armBehindScare(15));
    } });
    // ---------- сюжетные триггеры ----------
    b.trigger({ id: 'E_platform', c0: 14, r0: 9, c1: 16, r1: 13, y0: -8, onEnter: (g2) => g2.story.calls.e_train(g2) });
    b.trigger({ id: 'E_mimic', c0: 26, r0: 9, c1: 28, r1: 13, y0: -8, cond: (g2) => g2.flags.e_train_done, onEnter: (g2) => {
      const p = b.cellCenter(32, 7, 1.6);
      g2.dialogue.play('c4_mimic_platform', { anchors: { echo: p } });
      if (g2.ai.state === 'dormant') g2.ai.spawnAt(b.cellCenter(36, 7), 'stalking');
    } });
    b.trigger({ id: 'E_junction', c0: 44, r0: 10, c1: 44, r1: 12, y0: -10, onEnter: (g2) => g2.story.ensureZones(['E', 'F']) });
    b.trigger({ id: 'E_exit', c0: 44, r0: 4, c1: 44, r1: 6, y0: -16, onEnter: (g2) => {
      g2.objectives.task('o4_route', 'pass');
      g2.dialogue.play('c4_exit');
    } });
    b.anchor('tunnel', b.cellCenter(38, 7, 2));
    b.anchor('pa_E', b.cellCenter(22, 11, 5));
    // существо
    b.lair(44, 19);
    b.lair(40, 7);
    b.lair(9, 15);
    b.lair(33, 9);
    for (const [c, r] of [[16, 11], [24, 11], [29, 11], [20, 15], [30, 7], [38, 15], [44, 13], [4, 11]]) b.patrolPoint(c, r);
    // поезд-призрак: свет фар, который едет по Т1 и гаснет
    b.data.trainLight = b.light({ pos: b.cellCenter(40, 7, 1.5), type: 'none', color: 0xfff2d0, intensity: 0, range: 16, state: 'on', group: 'E:train' });
  },

  onLoad(g, zone) {
    const tl = zone.fixtures.find((f) => f.group === 'E:train');
    zone.data.train = tl;
    if (tl) tl.moving = true;
  },

  calls: {
    async e_train(g) {
      const z = g.streaming.get('E');
      g.dialogue.play('c4_train', { anchors: { tunnel: g.streaming.anchor('tunnel') } }).then(() => (g.flags.e_train_done = true));
      z.data.trainT = 0.001;
      g.horror.tension = Math.max(g.horror.tension, 0.5);
    },
    e_draisine(g) {
      if (g.flags.draisine_gone) return;
      g.flags.draisine_gone = true;
      const z = g.streaming.get('E');
      z.data.drV = 0.2;
      z.data.drLoop = g.audio.loop('loop_train', { pos: z.data.draisine.position.clone().setY(z.data.draisine.position.y + 1), volume: 0.9, ref: 4, rolloff: 0.8 });
      g.ui.notify('Дрезина покатилась по Т1');
    },
    async e_board(g) {
      if (!g.flags.e_board_open) {
        if (!g.inventory.has('multitool')) {
          g.audio.play('door_locked');
          g.ui.notify('Нужен мультитул, чтобы открутить винты');
          return;
        }
        g.flags.e_board_open = true;
        g.audio.play('switch');
        g.ui.notify('Крышка щита снята');
      }
      await g.story.pz.powerBoard(g, {
        title: 'Питание станции (аварийная линия)', capacity: 0,
        note: 'Не более ДВУХ потребителей. Привод стрелки №7 работает только при включённом освещении платформ.',
        consumers: [
          { id: 'vent', name: 'Вентиляция тоннеля Т2', on: g.flags.e_vent },
          { id: 'light', name: 'Освещение платформ', on: g.flags.e_light },
          { id: 'sw', name: 'Привод стрелки №7', on: g.flags.e_switch }
        ],
        apply: (st) => {
          const n = (st.vent ? 1 : 0) + (st.light ? 1 : 0) + (st.sw ? 1 : 0);
          if (n > 2) {
            g.audio.play('breaker');
            g.ai.noise(g.player.pos, 24, 'machine');
            return { ok: false, trip: true, msg: 'ПЕРЕГРУЗ АВАРИЙНОЙ ЛИНИИ: защита отключила всё.' };
          }
          if (st.sw && !st.light) return { ok: false, msg: 'БЛОКИРОВКА: привод стрелки требует освещения платформ.' };
          g.flags.e_vent = st.vent;
          g.flags.e_light = st.light;
          g.flags.e_switch = st.sw;
          g.lighting.setGroupState('E:platform', st.light ? 'on' : 'off');
          if (st.light) g.ai.noise(g.player.pos, 20, 'machine');
          if (st.vent) g.objectives.task('o4_route', 'vent');
          g.audio.play('powerUp', { volume: 0.6 });
          return { ok: true, msg: `Питание подано: ${[st.vent && 'вентиляция', st.light && 'освещение', st.sw && 'стрелка'].filter(Boolean).join(', ') || 'нет'}.` };
        }
      });
    },
    e_switch(g) {
      g.flags.switch_left = !g.flags.switch_left;
      g.audio.playAt('metalScrape', g.player.pos, { volume: 1 });
      g.ai.noise(g.player.pos, 18, 'machine');
      g.lighting.setGroupState('E:signal', g.flags.switch_left ? 'on' : 'off');
      if (g.flags.switch_left) {
        g.objectives.task('o4_route', 'power');
        g.doors.get('E_C3')?.forceUnlock();
      }
      g.ui.notify(`Стрелка №7: ${g.flags.switch_left ? 'ЛЕВО — проход в С-3 свободен' : 'ПРАВО'}`);
    }
  },

  update(g, zone, dt) {
    // загазованность Т2
    const c = g.streaming.cellAt(g.player.pos);
    if (c && c.zone === zone && c.cell.tags?.includes('gas') && !g.flags.e_vent && g.player.mode === 'normal') {
      zone.data.gasT = (zone.data.gasT || 0) + dt;
      g.scene.fx.state.distort = Math.min(1, zone.data.gasT * 0.15);
      if (zone.data.gasT > 1.5) {
        zone.data.coughT = (zone.data.coughT || 0) - dt;
        if (zone.data.coughT <= 0) {
          zone.data.coughT = 1.6;
          g.audio.play('gasp', { volume: 0.8 });
          g.ai.noise(g.player.pos, 10, 'cough');
          g.player.health -= 9;
          g.subtitles.caption('Кашель. Воздух горчит.', null, 1.5);
          if (!zone.data.gasWarned) {
            zone.data.gasWarned = true;
            g.ui.notify('Тоннель загазован — нужна вентиляция Т2');
          }
          if (g.player.health <= 0) g.player.die('gas');
        }
      }
    } else zone.data.gasT = 0;
    // поезд-призрак: свет фар приближается и гаснет
    const tr = zone.data.train;
    if (zone.data.trainT > 0 && tr) {
      zone.data.trainT += dt;
      const t = zone.data.trainT;
      const k = Math.min(1, t / 11);
      tr.pos.set(zone.origin.x + 80 - k * 46, zone.origin.y - 4.5, zone.origin.z + 15);
      tr.intensity = t < 11 ? 4 + k * 14 : 0;
      if (t > 11.2 && !zone.data.trainScare) {
        zone.data.trainScare = true;
        g.story.scare({ dur: 0.5 });
      }
      if (t > 12) zone.data.trainT = 0;
    }
    // дрезина
    if (zone.data.drV) {
      const d = zone.data.draisine;
      zone.data.drV = Math.min(7, zone.data.drV + dt * 0.8);
      d.position.x += zone.data.drV * dt;
      zone.data.drLoop?.setPos(d.position.clone().setY(d.position.y + 1));
      zone.data.drNoise = (zone.data.drNoise || 0) - dt;
      if (zone.data.drNoise <= 0) {
        zone.data.drNoise = 0.5;
        g.ai.noise(d.position, 40, 'impact');
      }
      if (d.position.x > zone.origin.x + 79) {
        d.position.x = zone.origin.x + 79;
        zone.data.drV = 0;
        zone.data.drLoop?.stop(0.2);
        g.audio.playAt('echoBash', d.position, { volume: 1, ref: 6 });
        g.audio.playAt('impact_metal', d.position, { volume: 1, ref: 6 });
        g.ai.noise(d.position, 60, 'impact');
      }
    }
  }
};
