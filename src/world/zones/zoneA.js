// Зона A — аварийный лифтовой узел. Старт игры.
import * as THREE from 'three';
import { mat } from '../materials.js';
import * as P from '../props.js';
import { GeoBatch } from '../GeoBatch.js';
import { decalTexture, signTexture } from '../textures.js';

export default {
  id: 'A',
  name: 'Лифтовой узел Л-1',
  phrase: '«Последнее движение кабины: сутки 9». Сегодня — сутки 14.',
  origin: [0, 0, 0],
  style: { wall: 'concrete', floor: 'metalFloor', surface: 'metal', ceil: 3.4, ceilMat: 'concreteDark', pipes: true, cables: true, baseboard: 'metalDark', acoustic: 'shaft', streaks: true, debris: true },
  legend: {
    v: { kind: 'void', depth: 70, ceil: 16, noCeil: true, wall: 'concreteDark', acoustic: 'shaft' },
    V: { kind: 'void', depth: 70, ceil: 16, noCeil: true, wall: 'concreteDark', rail: true, acoustic: 'shaft' }
  },
  env: { fog: 0x060505, fogDensity: 0.07, ambience: 'elevator', music: 'silence', ambient: 0.03, tint: [1.05, 0.97, 0.92],
    events: [{ sound: 'creak', w: 2, min: 4, max: 14, up: 10, caption: 'Скрип тросов в шахте' }, { sound: 'drip', w: 3 }, { sound: 'distantBoom', w: 0.5, min: 30, max: 60, caption: 'Далёкий удар' }] },
  map: [
    '##########',
    '#vv#VV####',
    '#vv#VV####',
    '#........#',
    '#........H',
    '#........#',
    '##########'
  ],
  links: [{ to: 'B', cell: [9, 4], dir: 'e', toCell: [0, 9] }],
  doors: {
    '9,4': { id: 'A_B1', name: 'Гермодверь B-1', type: 'hermetic', lock: { flag: 'power_a', msg: 'нет питания привода' },
      onOpen: (g) => g.story.calls.a_doorOpened(g) }
  },

  build(b, g) {
    const O = b.origin;
    // ---------- кабина лифта (динамическая: позже срывается в шахту) ----------
    const car = new THREE.Group();
    const CB = new GeoBatch();
    const x0 = O.x + 2, x1 = O.x + 6, z0 = O.z + 2, z1 = O.z + 6, y0 = O.y;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    CB.with(cx, y0, cz, 0, (k) => {
      k.box('metalFloor', 0, -0.15, 0, 3.96, 0.3, 3.96);
      k.box('metal', 0, 1.3, -1.95, 3.9, 2.6, 0.08, 0.02, 0, 0.01);
      k.box('metal', -1.95, 1.3, 0, 0.08, 2.6, 3.9, 0, 0, -0.015);
      k.box('metal', 1.95, 1.3, 0, 0.08, 2.6, 3.9, 0, 0.01, 0);
      k.box('metalDark', 0, 2.65, 0, 3.96, 0.1, 3.96);
      // вмятые панели и рёбра
      for (const x of [-1.2, 0, 1.2]) k.box('metalDark', x, 1.3, -1.9, 0.08, 2.5, 0.06);
      k.box('metalDark', 1.4, 1.5, -1.88, 0.6, 0.4, 0.06, 0.2, 0.3, 0.1);
      k.box('hazard', 0, 0.06, 1.85, 3.9, 0.12, 0.06);
      // пульт кабины
      k.box('metalDark', 1.85, 1.3, 1.2, 0.08, 0.7, 0.35);
      for (let i = 0; i < 6; i++) k.box(i === 2 ? 'ledRed' : 'steel', 1.8, 1.05 + i * 0.08, 1.2, 0.02, 0.04, 0.1);
      // аварийный щит на стене
      k.box('metalRed', -1.88, 1.4, -0.6, 0.12, 0.6, 0.45);
      // поручни
      k.tube('steel', -1.85, 0.95, -1.4, -1.85, 0.95, 1.4, 0.025);
      k.tube('steel', 1.85, 0.95, -1.4, 1.85, 0.95, 0.6, 0.025);
      // оборванные кабели с потолка
      P.hangingCable(k, -0.5, 2.6, 0.2, -0.3, 1.7, 0.6, 0.15);
      P.hangingCable(k, 0.6, 2.6, -0.4, 0.9, 1.9, -0.2, 0.1);
      P.debris(k, 11, 1.4, 7);
      // тросы над кабиной
      for (const dx of [-0.3, 0, 0.3]) k.tube('steel', dx, 2.7, 0, dx, 16, 0, 0.025, 6);
    });
    for (const m of CB.build()) {
      m.matrixAutoUpdate = true;
      car.add(m);
      b.disposables.push(m.geometry);
    }
    // створки дверей кабины
    const doorL = new THREE.Mesh(new THREE.BoxGeometry(1.95, 2.5, 0.06), mat('metal'));
    const doorR = doorL.clone();
    doorL.position.set(cx - 0.98, y0 + 1.25, z1 - 0.06);
    doorR.position.set(cx + 0.98, y0 + 1.25, z1 - 0.06);
    doorR.rotation.y = 0.04;
    car.add(doorL, doorR);
    b.disposables.push(doorL.geometry);
    // мигающая лампа в кабине
    b.light({ pos: new THREE.Vector3(cx, y0 + 2.55, cz), type: 'tube', color: 0xdfe8ff, intensity: 3.5, range: 6, state: 'dying', group: 'A:car' });
    b.group.add(car);
    b.decalFloor('blood', 3, cx - 0.6, y0, cz + 0.3, 1.4, 1.4, 0.4);
    b.decalFloor('bloodDrag', 2, cx + 0.4, y0, cz + 1.2, 1.8, 0.9, 1.4);
    const dyn = (minx, miny, minz, maxx, maxy, maxz, surface = 'metal') => {
      const c = { min: [minx, miny, minz], max: [maxx, maxy, maxz], kind: 'prop', surface, blocksSight: true, base: [minx, miny, minz, maxx, maxy, maxz] };
      g.physics.addDynamic(c);
      return c;
    };
    const carCols = {
      floor: dyn(x0, y0 - 0.4, z0, x1, y0, z1),
      n: dyn(x0, y0, z0 - 0.1, x1, y0 + 2.7, z0 + 0.06),
      w: dyn(x0 - 0.1, y0, z0, x0 + 0.06, y0 + 2.7, z1),
      e: dyn(x1 - 0.06, y0, z0, x1 + 0.1, y0 + 2.7, z1),
      top: dyn(x0, y0 + 2.6, z0, x1, y0 + 2.8, z1),
      door: dyn(x0, y0, z1 - 0.12, x1, y0 + 2.6, z1 + 0.02)
    };
    if (g.flags.car_open) {
      carCols.door.disabled = true;
      doorL.position.x -= 0.9;
      doorR.position.x += 0.9;
    }
    b.data.carState = { car, doorL, doorR, carCols };
    if (g.flags.car_fallen) {
      car.visible = false;
      for (const c of Object.values(carCols)) c.disabled = true;
    }

    // табличка ТО и ломик
    b.doc('a_elevator_log', 0, 0, { pos: new THREE.Vector3(x0 + 0.08, y0 + 1.5, cz + 0.9), rot: Math.PI / 2, mesh: (() => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.35), new THREE.MeshStandardMaterial({ map: signTexture(['ЛИФТ Л-1 «ГЛУБИНА»', 'ТО: 02.02.2041', 'ЖУРНАЛ КОНТРОЛЛЕРА'], 'industrial', 512, 360), roughness: 0.6 }));
      m.position.set(x0 + 0.1, y0 + 1.6, cz + 0.9);
      m.rotation.y = Math.PI / 2;
      car.add(m);
      return m;
    })() });
    b.pickup('crowbar', 0, 0, { pos: new THREE.Vector3(x0 + 0.35, y0 + 0.05, z0 + 0.7), rot: 0.6, id: 'A:crowbar',
      onPickup: (g2) => { g2.objectives.task('o1_escape', 'find_tool'); g2.dialogue.play('c1_got_crowbar'); } });
    // разжать створки
    b.switchAt(0, 0, {
      pos: new THREE.Vector3(cx, y0 + 1.3, z1 - 0.3), size: [2.6, 2.2, 0.3], hold: 0.6,
      prompt: 'Разжать створки ломиком',
      enabled: (g2) => !g2.flags.car_open && g2.inventory.has('crowbar'),
      disabledPrompt: (g2) => (g2.flags.car_open ? null : 'Створки заклинило — нужен инструмент'),
      action: (g2) => g2.story.calls.a_pryDoor(g2, b.data.carState)
    });

    // ---------- шахта Л-2: обломки кабины на дне ----------
    b.draw(O.x + 10, O.y - 18, O.z + 4, 0.3, (k) => {
      k.box('metal', 0, 0, 0, 3.6, 0.4, 3.4, 0.08, 0, 0.05);
      k.box('metal', -1.2, 0.8, 0.4, 0.1, 1.6, 2.6, 0.3, 0.2, 0.5);
      k.box('metalDark', 0.8, 0.5, -1, 1.8, 0.1, 1.2, 0.6, 0.3, 0.2);
      P.debris(k, 3, 1.5, 10);
    });
    // направляющие в шахтах
    for (const sx of [2.1, 5.9, 8.1, 11.9]) b.draw(O.x + sx, O.y - 40, O.z + 4, 0, (k) => k.box('steel', 0, 28, 0, 0.12, 56, 0.2));
    b.light({ pos: new THREE.Vector3(O.x + 10, O.y - 9, O.z + 2.2), type: 'emergency', color: 0xff2a18, intensity: 1.2, range: 6, state: 'pulse' });

    // ---------- площадка обслуживания ----------
    b.light({ c: 5, r: 3, side: 'n', type: 'emergency', color: 0xff2a18, intensity: 2.2, range: 7, state: 'pulse', y: 2.6 });
    b.light({ c: 8, r: 5, side: 's', type: 'emergency', color: 0xff2a18, intensity: 1.6, range: 6, state: 'pulse', y: 2.6 });
    for (const c of [2, 5, 7]) b.light({ c, r: 4, type: 'cage', color: 0xd8e4ff, intensity: 6, range: 8, state: g.flags.power_a ? 'on' : 'off', group: 'A:main' });
    b.sign(2, 3, 'n', ['ЛИФТ Л-1', 'ГРУЗОВОЙ · 4000 КГ'], 'industrial', { y: 3.0, w: 1.2, h: 0.45 });
    b.sign(5, 3, 'n', ['ШАХТА Л-2', 'ЗАКРЫТО'], 'danger', { y: 2.8, w: 1.0, h: 0.45 });
    b.sign(8, 4, 'e', ['СЕКЦИЯ B', 'ТЕХНИЧЕСКИЕ ТОННЕЛИ'], 'section', { y: 2.75, w: 1.1, h: 0.45, along: -0.6 });
    b.sign(3, 5, 's', ['ВНИМАНИЕ', 'НЕ СТОЯТЬ У ОТКРЫТОЙ ШАХТЫ'], 'warning', { y: 1.8, w: 1.1, h: 0.55 });
    b.decalWall(1, 4, 'w', 'handprint', 1, 0, 1.1, 0.5, 0.5);
    b.decalFloor('bloodDrag', 5, O.x + 7, O.y, O.z + 9, 2.4, 1.2, 0.2);
    b.prop('crate', 1, 5, { fx: 0.35, fz: 0.6 });
    b.prop('crate', 1, 5, { fx: 0.4, fz: 0.6, y: 1, args: [0.7] });
    b.prop('barrel', 3, 5, { fz: 0.7 });
    b.prop('debris', 6, 4, { args: [7, 1.2, 8] });
    b.prop('shelf', 7, 5, { side: 's', args: [1.6, 4, 'metalDark', 0.5] });
    // интерком у кабины
    b.draw(O.x + 7, O.y, O.z + 6.02, 0, (k) => {
      k.box('metalDark', 0, 1.5, 0.05, 0.3, 0.45, 0.1);
      for (let i = 0; i < 5; i++) k.box('black', 0, 1.6 - i * 0.04, 0.1, 0.2, 0.015, 0.01);
      k.box('ledRed', 0.1, 1.33, 0.1, 0.03, 0.03, 0.01);
    });
    // щиток с предохранителем
    b.prop('electricalBox', 6, 3, { side: 'n', off: 0 });
    b.switchAt(6, 3, {
      side: 'n', off: 0.15, y: 1.5, size: [0.5, 0.6, 0.3],
      prompt: (g2) => (g2.flags.power_a ? null : g2.inventory.has('fuse') ? 'Установить предохранитель' : 'Щиток: гнездо предохранителя пустое'),
      enabled: (g2) => !g2.flags.power_a && g2.inventory.has('fuse'),
      disabledPrompt: (g2) => (g2.flags.power_a ? null : 'Щиток: гнездо предохранителя пустое'),
      action: (g2) => g2.story.calls.a_power(g2)
    });
    // ящик с инструментами и предохранителем
    b.draw(O.x + 15, O.y, O.z + 10.4, 0.2, (k) => {
      k.box('metalRed', 0, 0.18, 0, 0.6, 0.36, 0.32);
      k.box('metalDark', 0, 0.4, 0, 0.3, 0.04, 0.04);
    });
    b.pickup('fuse', 0, 0, { pos: new THREE.Vector3(O.x + 15, O.y + 0.4, O.z + 10.35), id: 'A:fuse', onPickup: (g2) => g2.objectives.task('o1_power', 'fuse') });
    // панель шлюза
    const term = b.terminal(8, 3, { side: 'n', off: 0.135, y: 1.48, w: 0.46, h: 0.32,
      lines: ['ШЛЮЗ B-1', '', 'ПИТАНИЕ ПРИВОДА: НЕТ', 'АВАРИЙНАЯ БЛОКИРОВКА'], off: !g.flags.power_a,
      prompt: (g2) => (g2.flags.power_a ? 'Панель шлюза: питание есть' : 'Панель шлюза: не реагирует'),
      action: () => {} });
    b.prop('wallTerminal', 8, 3, { side: 'n', off: 0, y: -0.0 });
    b.term = term;
    g.terminals.push(term);
    if (g.flags.power_a) term.setLines(['ШЛЮЗ B-1', '', 'ПИТАНИЕ ПРИВОДА: ЕСТЬ', 'ОТКРЫТИЕ РАЗРЕШЕНО'], { color: '#9ff0c0' });

    b.anchor('spawn_start', new THREE.Vector3(cx - 0.4, y0 + 0.02, cz - 0.6));
    b.anchor('spawn_start_yaw', new THREE.Vector3(Math.PI - 0.5, 0, 0));
    b.anchor('shaft', new THREE.Vector3(O.x + 10, O.y - 12, O.z + 4));
    b.emitter({ pos: new THREE.Vector3(O.x + 10, O.y - 6, O.z + 4), sound: 'loop_wind', volume: 0.5, radius: 22 });
  },

  calls: {
    a_pryDoor(g, st) {
      // постановочная сцена: ломик в щель, три рывка, створки расходятся с каждым рывком
      g.flags.car_open = true;
      const p = g.player;
      const prevHeld = g.hand.equipped;
      const fl = g.flashlight;
      const flWas = fl.on;
      g.body.setHeld('crowbar');
      p.cineHands = true;
      const gapPt = st.car.localToWorld(new THREE.Vector3((st.doorL.position.x + st.doorR.position.x) / 2, 1.3, st.doorL.position.z));
      const yaw0 = p.yaw, pitch0 = p.pitch;
      const dx = gapPt.x - p.pos.x, dz = gapPt.z - p.pos.z;
      const yawT = Math.atan2(-dx, -dz);
      const pitchT = Math.atan2(gapPt.y - (p.pos.y + 1.6), Math.hypot(dx, dz));
      const L0 = st.doorL.position.x, R0 = st.doorR.position.x;
      let gap = 0, t = 0;
      const pulls = [0.95, 1.85, 2.75];
      const done = new Set();
      g.ai.noise(p.pos, 10, 'pry');
      g.objectives.task('o1_escape', 'pry');
      const ease = (k) => k * k * (3 - 2 * k);
      p.cine = (dt) => {
        t += dt;
        // взгляд на щель между створками
        const k = ease(Math.min(1, t / 0.5));
        p.yaw = yaw0 + Math.atan2(Math.sin(yawT - yaw0), Math.cos(yawT - yaw0)) * k;
        p.pitch = pitch0 + (pitchT - pitch0) * k;
        p.updateCamera(dt);
        const held = g.body.held;
        // ломик: подъём к щели, толчок внутрь, рывки-рычаги
        let px = 0, py = 0, pz = 0, rx = 0, rz = 0;
        if (t < 0.5) {
          const e = ease(t / 0.5);
          px = -0.12 * e; py = 0.05 * e; rz = 0.4 * e;
        } else if (t < 0.85) {
          const e = ease((t - 0.5) / 0.35);
          px = -0.12; py = 0.05; pz = -0.16 * e; rz = 0.4;
          if (!done.has('in')) {
            done.add('in');
            g.audio.playAt('metalScrape', gapPt, { volume: 0.8 });
          }
        } else {
          px = -0.12; py = 0.05; pz = -0.16; rz = 0.4;
          for (const pt of pulls) {
            const u = t - pt;
            if (u >= 0 && u < 0.6) {
              // рывок: рычаг в сторону, затем отпускание
              const e = u < 0.35 ? ease(u / 0.35) : 1 - ease((u - 0.35) / 0.25) * 0.6;
              rz += -0.75 * e;
              px += 0.06 * e;
              if (!done.has(pt)) {
                done.add(pt);
                p.addTrauma(0.22);
                g.audio.playAt(pt === pulls[2] ? 'metalScrape' : 'creak', gapPt, { volume: 0.9 });
                g.audio.play('breathClose', { volume: 0.4 });
              }
              gap = Math.max(gap, (pulls.indexOf(pt) + e) * 0.12);
            }
          }
          if (t > 3.35) {
            // последний рывок руками — створки расходятся полностью
            const e = ease(Math.min(1, (t - 3.35) / 0.6));
            gap = Math.max(gap, 0.36 + (0.9 - 0.36) * e);
            pz = -0.16 * (1 - e);
            py = 0.05 - 0.25 * e;
            if (!done.has('open')) {
              done.add('open');
              g.audio.playAt('metalScrape', gapPt, { volume: 1 });
              g.audio.playAt('door_locked', p.pos, { volume: 0.6 });
              p.addTrauma(0.35);
            }
          }
        }
        st.doorL.position.x = L0 - gap;
        st.doorR.position.x = R0 + gap;
        if (held) {
          held.position.set(px, py, pz);
          held.rotation.set(rx, 0, rz);
        }
        if (t > 4.0) {
          st.carCols.door.disabled = true;
          p.cine = null;
          p.cineHands = false;
          if (held) held.position.set(0, 0, 0), held.rotation.set(0, 0, 0);
          g.hand.equipped = null;
          g.hand.equip(prevHeld && prevHeld !== 'crowbar' ? prevHeld : 'flashlight');
          if (flWas && g.hand.equipped === 'flashlight' && !fl.on) fl.toggle(true);
          setTimeout(() => {
            g.dialogue.play('c1_out_of_car');
            g.objectives.add('o1_power');
          }, 500);
        }
      };
    },
    a_power(g) {
      g.inventory.remove('fuse');
      g.flags.power_a = true;
      g.audio.play('powerUp', { volume: 0.8 });
      g.lighting.setGroupState('A:main', 'on');
      const z = g.streaming.get('A');
      const term = g.terminals.find((t) => t.zone === 'A');
      term?.setPower(true);
      term?.setLines(['ШЛЮЗ B-1', '', 'ПИТАНИЕ ПРИВОДА: ЕСТЬ', 'ОТКРЫТИЕ РАЗРЕШЕНО'], { color: '#9ff0c0' });
      g.doors.get('A_B1')?.forceUnlock();
      g.objectives.task('o1_power', 'insert');
      g.ai.noise(g.player.pos, 12, 'machine');
      void z;
      setTimeout(() => g.dialogue.play('c1_panel_on'), 800);
      setTimeout(() => !g.flags.car_fallen && g.objectives.add('o1_door'), 2500);
      g.story.checkpoint('power_a');
    },
    a_doorOpened(g) {
      g.objectives.task('o1_door', 'open');
      if (g.flags.car_fallen) return;
      g.flags.car_fallen = true;
      const z = g.streaming.get('A');
      const st = z?.data.carState;
      setTimeout(() => {
        if (!st) return;
        z.data.fall = { car: st.car, cols: st.carCols, y: 0, v: 0, t: 0 };
        g.dialogue.play('c1_car_falls', { anchors: { shaft: st.car.position.clone().add(new THREE.Vector3(4, -10, 4)) } });
        g.player.addTrauma(0.5);
        g.ai.noise(new THREE.Vector3(4, -30, 4), 40, 'crash');
        g.objectives.add('o1_radio');
      }, 2500);
    }
  },

  update(g, zone, dt) {
    // взгляд в шахту Л-2 с фонарём → первое появление
    const p = g.player;
    if (!g.flags.c1_shaft_done && g.flags.power_a) {
      const O = zone.origin;
      const inFront = p.pos.x > O.x + 8 && p.pos.x < O.x + 12 && p.pos.z > O.z + 6 && p.pos.z < O.z + 8.5;
      if (inFront && g.flashlight.on && p.pitch < -0.45) {
        g.flags.c1_shaft_done = true;
        g.ai.pose(new THREE.Vector3(O.x + 9.6, O.y - 17.6, O.z + 4.2), 1.3, { move: new THREE.Vector3(0.6, 0, -1.4), crouch: 0.9 });
        g.dialogue.play('c1_shaft');
        g.player.addTrauma(0.2);
        g.horror.relief(0.4);
      }
    }
    // падение кабины
    const st = zone.data.fall;
    if (st) {
      st.t += dt;
      st.v += 9 * dt;
      st.y -= st.v * dt;
      const car = st.car;
      car.position.y = st.y;
      for (const c of Object.values(st.cols)) {
        c.min[1] = c.base[1] + st.y;
        c.max[1] = c.base[4] + st.y;
      }
      if (st.y < -65) {
        car.visible = false;
        for (const c of Object.values(st.cols)) g.physics.removeDynamic(c);
        zone.data.fall = null;
      }
    }
  },

  onUnload(g, zone) {
    const cs = zone.data.carState?.carCols;
    if (cs) for (const c of Object.values(cs)) g.physics.removeDynamic(c);
  }
};
