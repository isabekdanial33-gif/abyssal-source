// Зона B — технические тоннели. Генератор, щит нагрузки (головоломка 1), сборный колодец, радиоузел.
import * as THREE from 'three';
import * as P from '../props.js';

const LOAD = [
  { id: 'light', name: 'Освещение секции B (основное)', load: 30 },
  { id: 'vent', name: 'Вентиляция B', load: 25 },
  { id: 'pump', name: 'Дренажный насос НД-4', load: 40 },
  { id: 'radio', name: 'Радиотерминал аварийной связи', load: 15 },
  { id: 'door', name: 'Гермодверь Ж-1 (привод)', load: 35 }
];

export default {
  id: 'B',
  name: 'Технические тоннели, секция B',
  phrase: 'Трубы гудят, даже когда насосы стоят.',
  style: { wall: 'concrete', floor: 'concreteFloor', ceil: 3, ceilMat: 'concreteDark', pipes: true, cables: true, baseboard: 'metalDark', ribs: true, puddles: true, streaks: true, debris: true, extinguishers: true, acoustic: 'tunnel', beams: 'x' },
  legend: {
    h: { kind: 'floor', ceil: 5.5, acoustic: 'hall' },
    ',': { kind: 'floor', floor: 'metalFloor', surface: 'metal', acoustic: 'small', ceil: 3.4 },
    w: { kind: 'water', depth: 2.6, surface: 'water', deep: true, waterGroup: 'well', ceil: 4.5, acoustic: 'water' },
    '~': { kind: 'water', depth: 0.35, surface: 'water' },
    s: { kind: 'floor', floor: 'lino', wall: 'plaster', surface: 'wood', acoustic: 'small', ceil: 2.8 },
    e: { kind: 'floor', ceil: 4.5, acoustic: 'water' }
  },
  env: { fog: 0x050706, fogDensity: 0.065, ambience: 'tunnels', music: 'explore', ambient: 0.035, tint: [0.95, 1.0, 0.98],
    events: [{ sound: 'drip', w: 3 }, { sound: 'pipeKnock', w: 2, caption: 'Стук в трубах' }, { sound: 'creak', w: 1, caption: 'Скрип металла' }, { sound: 'electricBuzz', w: 1, min: 4, max: 10 }] },
  map: [
    '##############################',
    '##############################',
    '#########,,,,#################',
    '#########,,,,##,,,############',
    '#########,,,,##,,,############',
    '##########D####,,,####,,,,####',
    '########hhhhh###D#####,,,,####',
    '########hhhhh........D,,,,####',
    '########hhhhh#########,,,,####',
    '........hhhhh#########,,,,####',
    '####D###hhhhh##ewwwwe#########',
    '##sssss#hhhhh...wwwwe#########',
    '##sssss#hhhhh##ewwwweH########',
    '##sssss###/####ewwwwe#########',
    '##sssss###/####ewwwwe#########',
    '##o#######/###################',
    '##o#####.......###############',
    '#ooo#####~~~~~.###############',
    '#sss##########################',
    '##D###########################'
  ],
  levels: [
    '000000000000000000000000000000',
    '000000000000000000000000000000',
    '000000000000000000000000000000',
    '000000000000000000000000000000',
    '000000000000000000000000000000',
    '000000000000000000000000000000',
    '000000000000000000000000000000',
    '000000000000000000000000000000',
    '000000000000000000000000000000',
    '000000000000000000000000000000',
    '000000000000000000000000000000',
    '000000000000000000000000000000',
    '000000000000000000000000000000',
    '000000000000000000000000000000',
    '000000000000000000000000000000',
    '000000000000000000000000000000',
    '000000002222222000000000000000',
    '000000000222220000000000000000',
    '000000000000000000000000000000',
    '000000000000000000000000000000'
  ],
  links: [{ to: 'B2', cell: [2, 19], dir: 's', toCell: [28, 0] }, { to: 'C', cell: [21, 12], dir: 'e', toCell: [0, 6] }],
  doors: {
    '2,19': { id: 'B_B2', name: 'Склады секции B' },
    '10,5': { id: 'B_gen', name: 'Дверь генераторной' },
    '16,6': { id: 'B_pump', name: 'Дверь насосной' },
    '21,7': { id: 'B_radio', name: 'Дверь радиоузла B-11' },
    '4,10': { id: 'B_staff', name: 'Дверь комнаты отдыха', style: 'wood' },
    '21,12': { id: 'B_J1', name: 'Гермодверь Ж-1', type: 'hermetic', lock: { flag: 'j1_ready', msg: 'колодец затоплен или нет питания привода' } }
  },

  build(b, g) {
    const O = b.origin;
    const lit = (c, r, o = {}) => b.light({ c, r, type: 'tube', color: 0xd8e6ff, intensity: 6, range: 9, state: g.flags.power_light_b ? 'on' : 'off', group: 'B:main', ...o });
    // основной свет (выключен до щита)
    for (const c of [2, 5]) lit(c, 9);
    for (const [c, r] of [[9, 7], [11, 7], [9, 11], [11, 11], [14, 7], [18, 7], [13, 11]]) lit(c, r, r < 9 || c === 13 ? {} : { y: 5.2 });
    lit(10, 9, { y: 5.4, type: 'cage', intensity: 9, range: 12 });
    // аварийное освещение
    const em = (c, r, side, o = {}) => b.light({ c, r, side, type: 'emergency', color: 0xff2a18, intensity: 1.8, range: 6, state: 'pulse', y: 2.4, ...o });
    em(3, 9, 'n');
    em(8, 6, 'w', { y: 3.5 });
    em(12, 12, 'e', { y: 3.5 });
    em(18, 7, 's');
    em(15, 12, 'w', { y: 3.2 });
    em(11, 16, 's', { y: 1.4 });
    // генераторная
    b.prop('generator', 10, 3, { fx: 0.9, fz: 0.4 });
    b.prop('breakerPanel', 12, 2, { side: 'n', off: 0, args: [1.0, 1.2] });
    b.prop('desk', 9, 4, { side: 'w', off: 0.4, args: [1.2, 'metal'] });
    b.doc('b_load_scheme', 9, 4, { fx: 0.4, fz: 0.5, y: 0.78, model: 'clipboard', rot: 0.3 });
    b.doc('b_note_shift', 10, 5, { pos: b.at(10, 5, 0.1, 0.6, 1.5), rot: 0, wall: true });
    b.light({ c: 11, r: 3, type: 'cage', color: 0xffe0b0, intensity: 5, range: 7, state: g.flags.gen_on ? 'on' : 'off', group: 'B:gen' });
    b.sign(9, 2, 'n', ['ДГ-60', 'РЕЗЕРВНЫЙ ДИЗЕЛЬ-ГЕНЕРАТОР'], 'industrial', { w: 1.1, h: 0.45, y: 2.4 });
    b.switchAt(10, 3, { pos: b.at(10, 3, 0.9, 0.85, 0.95), size: [0.8, 0.8, 0.6], hold: 1.4, sound: 'lever',
      prompt: (g2) => (g2.flags.gen_on ? 'Заглушить генератор' : 'Запустить генератор'),
      action: (g2) => g2.story.calls.b_gen(g2) });
    b.switchAt(12, 2, { side: 'n', off: 0.15, y: 1.3, size: [1, 1.2, 0.3],
      prompt: 'Щит РЩ-2: распределение нагрузки',
      action: (g2) => g2.story.calls.b_board(g2) });
    b.emitter({ pos: b.cellCenter(10, 3, 1), sound: 'loop_generator', volume: 0.9, radius: 30, ref: 3, active: () => g.flags.gen_on });
    // насосная
    b.prop('pump', 16, 4, { fx: 0.6, rot: Math.PI / 2 });
    b.pickup('multitool', 17, 3, { fx: 0.5, fz: 0.4, y: 0.92, id: 'B:multitool' });
    b.prop('table', 17, 3, { fx: 0.5, fz: 0.4, args: [1, 0.6, 'metal'] });
    b.sign(15, 3, 'n', ['НД-4', 'ДРЕНАЖНЫЙ НАСОС'], 'industrial', { w: 0.9, h: 0.4, y: 2.2 });
    b.emitter({ pos: b.cellCenter(16, 4, 1), sound: 'loop_pump', volume: 0.8, radius: 26, active: () => g.flags.power_pump && g.flags.gen_on });
    // зал B-3
    b.doc('b_evac_plan', 8, 8, { side: 'w', off: 0.03, y: 1.6, rot: Math.PI / 2, mesh: null, wall: true });
    b.sign(12, 9, 'e', ['B-3', 'УЗЕЛ'], 'section', { w: 0.7, h: 0.4, y: 2.2 });
    b.sign(12, 7, 'e', ['→ B-11', 'РАДИОУЗЕЛ'], 'info', { w: 0.8, h: 0.4, y: 2.2, along: -0.5 });
    b.sign(12, 11, 'e', ['→ Ж-1', 'ЖИЛОЙ БЛОК'], 'exit', { w: 0.8, h: 0.4, y: 2.2, along: 0.5 });
    b.sign(8, 9, 'w', ['B-1', '← ЛИФТ Л-1'], 'section', { w: 0.7, h: 0.4, y: 2.2, along: 0.6 });
    for (const [c, r, a] of [[9, 6, 0], [12, 12, 2]]) b.prop('crate', c, r, { fx: 0.35, fz: 0.35, rot: a });
    b.prop('barrel', 12, 6, { fx: 0.7, fz: 0.3 });
    b.prop('barrel', 12, 6, { fx: 0.35, fz: 0.25, args: ['rust'] });
    b.prop('shelf', 8, 11, { side: 'w', args: [1.8, 22, 'metalDark', 0.6] });
    b.throwable('bottle', 9, 12, { fx: 0.3, fz: 0.6 });
    b.throwable('can', 11, 8, { fx: 0.6 });
    b.throwable('pipe', 12, 10, { fx: 0.5 });
    // вертикальный стояк труб по центру зала
    b.draw(O.x + 21, O.y, O.z + 17, 0, (k) => {
      P.pipe(k, 0, 0, 0, 0, 5.5, 0, 0.35, 'rust', 1.6);
      P.pipe(k, 0.8, 0, 0.3, 0.8, 5.5, 0.3, 0.15, 'metalBlue', 1.3);
      k.collider(-0.45, 0, -0.45, 1.0, 5.5, 0.55, { surface: 'metal' });
    });
    // радиоузел B-11
    const rt = b.terminal(23, 5, { side: 'n', off: 0.262, y: 1.15, w: 0.9, h: 0.38, tilt: 0,
      lines: ['АВАРИЙНЫЙ РАДИОУЗЕЛ B-11', '', 'ПИТАНИЕ: НЕТ'], off: !g.flags.power_radio,
      prompt: (g2) => (!g2.flags.power_radio ? 'Радиотерминал: нет питания' : !g2.flags.radio_contact ? 'Выйти на связь' : 'Терминал связи: сохранить прогресс'),
      action: (g2) => g2.story.calls.b_radio(g2) });
    b.prop('terminalDesk', 23, 5, { side: 'n', off: 0.45, args: [{ w: 1.4 }] });
    g.terminals.push(rt);
    if (g.flags.power_radio) rt.setLines(['АВАРИЙНЫЙ РАДИОУЗЕЛ B-11', '', 'ЧАСТОТА 4.625 МГц', '> ГОТОВ'], { color: '#9ff0c0' });
    b.prop('serverRack', 25, 6, { side: 'e', args: [4] });
    b.prop('serverRack', 25, 7, { side: 'e', args: [5] });
    b.prop('chair', 23, 6, { fz: 0.2, rot: Math.PI });
    b.prop('cabinet', 22, 8, { side: 'w', args: [0.9, 1.8, 'metal', false] });
    b.locker(25, 9, { side: 's' });
    b.locker(24, 9, { side: 's' });
    b.pickup('medkit', 22, 9, { fx: 0.4, fz: 0.4, y: 0.02, id: 'B:medkit1' });
    b.light({ c: 24, r: 7, type: 'panel', color: 0xcfe0ff, intensity: 4, range: 7, state: g.flags.power_radio ? 'on' : 'off', group: 'B:radio' });
    b.sign(23, 5, 'n', ['B-11', 'АВАРИЙНАЯ СВЯЗЬ'], 'info', { w: 0.8, h: 0.35, y: 2.6 });
    b.anchor('save_B', b.cellCenter(23, 6));
    // сборный колодец
    b.ladder(19, 12, 'e', 2.6, { y: -2.6 });
    b.ladder(16, 11, 'w', 2.6, { y: -2.6 });
    b.sign(15, 10, 'n', ['СБОРНЫЙ КОЛОДЕЦ', 'ГЛУБИНА 2.6 М'], 'warning', { w: 1.0, h: 0.5, y: 2.2 });
    b.sign(20, 12, 'n', ['Ж-1', 'ЖИЛОЙ БЛОК'], 'exit', { w: 0.8, h: 0.4, y: 2.9, along: 0 });
    b.light({ c: 20, r: 11, type: 'cage', color: 0xd8e6ff, intensity: 5, range: 9, state: g.flags.power_light_b ? 'on' : 'off', group: 'B:main', y: 4.3 });
    b.emitter({ pos: b.cellCenter(18, 12, -1), sound: 'loop_water', volume: 0.3, radius: 18, active: () => !g.flags.well_drained });
    // комната отдыха
    b.prop('table', 4, 12, { args: [1.6, 0.9] });
    b.prop('chair', 4, 12, { fz: 0.9, rot: Math.PI });
    b.prop('chair', 3, 12, { fx: 0.8, fz: 0.1, args: ['metalDark', true] });
    b.prop('bench', 6, 13, { side: 'e', rot: Math.PI / 2 });
    b.locker(2, 11, { side: 'w' });
    b.locker(2, 12, { side: 'w' });
    b.prop('locker', 2, 13, { side: 'w' });
    b.pickup('battery', 4, 12, { fx: 0.3, fz: 0.4, y: 0.79, id: 'B:bat1' });
    b.throwable('bottle', 4, 12, { fx: 0.7, fz: 0.6, y: 0.79 });
    b.throwable('bottle', 6, 11, { fx: 0.5 });
    b.light({ c: 4, r: 12, type: 'shade', color: 0xffb36b, intensity: 3, range: 6, state: 'dying', y: 2.1 });
    b.sign(5, 11, 'n', ['КОМНАТА ОТДЫХА', 'СМЕНА B'], 'section', { w: 0.9, h: 0.4, y: 2.0 });
    // лаз и тайник
    b.pickup('battery', 2, 18, { fx: 0.5, id: 'B:bat2' });
    b.pickup('medkit', 3, 18, { fx: 0.4, id: 'B:medkit2' });
    b.decalWall(1, 18, 'w', 'handprint', 2, 0, 0.8, 0.4, 0.4);
    // нижняя галерея
    b.light({ c: 10, r: 16, side: 'n', type: 'emergency', color: 0xff2a18, intensity: 1.2, range: 5, state: 'pulse', y: 1.6 });
    b.emitter({ pos: b.cellCenter(12, 17, 0.5), sound: 'loop_water', volume: 0.2, radius: 12 });
    b.prop('ventGrate', 14, 16, { side: 'e', off: 0, y: 0.5 });
    // логова и патруль существа
    b.lair(14, 16);
    b.lair(12, 2);
    b.lair(20, 7);
    for (const [c, r] of [[10, 9], [17, 7], [4, 9], [10, 16], [15, 11], [11, 3]]) b.patrolPoint(c, r);
    b.anchor('pa_B', b.cellCenter(10, 9, 4.5));
    // триггеры
    b.trigger({ id: 'B_enter', c0: 0, r0: 9, c1: 2, r1: 9, onEnter: (g2) => { g2.objectives.task('o1_radio', 'reach'); g2.dialogue.play('c1_tunnels'); } });
    b.trigger({ id: 'B_gallery_scare', c0: 9, r0: 16, c1: 13, r1: 17, y0: -4, y1: 2, onEnter: (g2) => { g2.audio.playAt('falseStep', g2.player.pos.clone().add(new THREE.Vector3(0, 0, -3)), { volume: 0.7 }); g2.story.armBehindScare(30); } });
    b.trigger({ id: 'B_gen_seen', c0: 9, r0: 2, c1: 12, r1: 4, onEnter: (g2) => g2.dialogue.play('c1_generator') });
  },

  onLoad(g, zone) {
    if (g.flags.well_drained) zone.waterLevels.well = -2.6;
    const wm = zone.waterMeshes.well;
    if (wm) wm.position.y = zone.waterLevels.well || 0;
  },

  calls: {
    b_gen(g) {
      g.flags.gen_on = !g.flags.gen_on;
      g.audio.playAt(g.flags.gen_on ? 'powerUp' : 'powerDown', g.player.pos, { volume: 0.8 });
      g.lighting.setGroupState('B:gen', g.flags.gen_on ? 'on' : 'off');
      g.story.calls.b_applyPower(g);
      if (g.flags.gen_on) {
        g.objectives.task('o1_radio', 'gen');
        g.ai.noise(g.player.pos, 22, 'machine');
      }
    },
    b_applyPower(g) {
      const on = (k) => !!g.flags.gen_on && !!g.flags['power_' + k];
      g.lighting.setGroupState('B:main', on('light_b') ? 'on' : 'off');
      g.lighting.setGroupState('B:radio', on('radio') ? 'on' : 'off');
      const rt = g.terminals.find((t) => t.zone === 'B');
      if (rt) {
        rt.setPower(on('radio'));
        if (on('radio')) rt.setLines(['АВАРИЙНЫЙ РАДИОУЗЕЛ B-11', '', 'ЧАСТОТА 4.625 МГц', '> ГОТОВ'], { color: '#9ff0c0' });
      }
      if (on('light_b') && !g.flags.lights_on_b) {
        g.flags.lights_on_b = true;
        g.dialogue.play('c1_lights_on');
        g.ai.noise(g.player.pos, 30, 'machine');
      }
      g.story.calls.b_checkJ1(g);
    },
    async b_board(g) {
      const states = { light: !!g.flags.power_light_b, vent: !!g.flags.power_vent_b, pump: !!g.flags.power_pump, radio: !!g.flags.power_radio, door: !!g.flags.power_door };
      await g.story.pz.powerBoard(g, {
        title: 'Щит РЩ-2 — секция B', capacity: 60,
        note: 'Номинал ДГ-60 — 60 кВт. При превышении срабатывает защитный автомат.',
        consumers: LOAD.map((c) => ({ ...c, on: states[c.id] })),
        apply: (st) => {
          if (!g.flags.gen_on) return { ok: false, msg: 'НЕТ НАПРЯЖЕНИЯ НА ШИНАХ. Запустите ДГ-60.' };
          const sum = LOAD.reduce((s, c) => s + (st[c.id] ? c.load : 0), 0);
          if (sum > 60) {
            g.audio.play('breaker', { volume: 1 });
            g.ai.noise(g.player.pos, 26, 'machine');
            for (const k of ['power_light_b', 'power_vent_b', 'power_pump', 'power_radio', 'power_door']) g.flags[k] = false;
            g.story.calls.b_applyPower(g);
            if (!g.flags.c1_overload) {
              g.flags.c1_overload = true;
              setTimeout(() => g.dialogue.play('c1_overload'), 600);
            }
            return { ok: false, trip: true, msg: `ПЕРЕГРУЗ ${sum} кВт! Сработал защитный автомат.` };
          }
          g.flags.power_light_b = st.light;
          g.flags.power_vent_b = st.vent;
          g.flags.power_pump = st.pump;
          g.flags.power_radio = st.radio;
          g.flags.power_door = st.door;
          g.audio.play('switch', { volume: 0.8 });
          g.story.calls.b_applyPower(g);
          if (st.radio) g.objectives.task('o1_radio', 'power');
          return { ok: true, msg: `Нагрузка ${sum} кВт. Питание подано.` };
        }
      });
    },
    async b_radio(g) {
      if (!g.flags.power_radio || !g.flags.gen_on) {
        g.audio.play('clickDead');
        return;
      }
      if (!g.flags.radio_contact) {
        g.flags.radio_contact = true;
        g.objectives.task('o1_radio', 'reach');
        await g.dialogue.play('c1_radio_contact');
        g.objectives.task('o1_radio', 'call');
        g.objectives.complete('o1_radio');
        g.inventory.add('radio');
        await g.story.ensureZones(['B', 'C', 'B2', 'C2']);
        g.story.setChapter(2);
        g.objectives.add('o2_door');
        g.story.checkpoint('radio');
        return;
      }
      g.flags._atSaveTerminal = true;
      g.ui.showSaveSlots();
      g.ui.onModalClose = () => (g.flags._atSaveTerminal = false);
    },
    b_checkJ1(g) {
      const ready = g.flags.well_drained && g.flags.power_door && g.flags.gen_on;
      if (ready && !g.flags.j1_ready) {
        g.flags.j1_ready = true;
        g.doors.get('B_J1')?.forceUnlock();
        g.objectives.task('o2_door', 'door');
        g.ui.notify('Гермодверь Ж-1: привод под напряжением');
      }
    }
  },

  update(g, zone, dt) {
    // осушение колодца, пока работает насос
    const pumping = g.flags.power_pump && g.flags.gen_on;
    let lvl = zone.waterLevels.well || 0;
    if (pumping && lvl > -2.6) {
      lvl = Math.max(-2.6, lvl - dt * 0.11);
      zone.waterLevels.well = lvl;
      if (lvl <= -2.6 && !g.flags.well_drained) {
        g.flags.well_drained = true;
        g.objectives.task('o2_door', 'drain');
        g.ui.notify('Сборный колодец осушен');
        g.story.calls.b_checkJ1(g);
      }
    }
    const wm = zone.waterMeshes.well;
    if (wm) wm.position.y = lvl;
    // работающий генератор периодически шумит
    zone.data.genT = (zone.data.genT || 0) - dt;
    if (g.flags.gen_on && zone.data.genT <= 0) {
      zone.data.genT = 4;
      g.ai.noise(zone.anchors.pa_B || g.player.pos, 15, 'machine');
    }
  }
};
