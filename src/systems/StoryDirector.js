// Сюжет: главы, переходы между наборами зон (с экраном загрузки), контрольные точки,
// документы и записи, смерть, концовки, настройки существа по главам.
import * as THREE from 'three';
import { CHAPTERS } from '../data/story.js';
import { DOCUMENTS, RECORDINGS } from '../data/documents.js';
import { ZONES } from '../world/zones/index.js';
import * as PZ from '../ui/PuzzleUI.js';
import { rand, yieldFrame } from '../core/utils.js';

// Наборы зон, загружаемые вместе
export const ZONE_SETS = {
  1: ['A', 'B', 'B2'],
  2: ['B', 'C', 'B2', 'C2'],
  3: ['D', 'D2'],
  4: ['E', 'E2'],
  5: ['F', 'G', 'H', 'F2'],
  6: ['I', 'I2']
};

const ECHO_BY_CHAPTER = {
  1: { patrol: true, aggression: 0.55, patrolTension: 0.4 },
  2: { patrol: true, aggression: 0.65, patrolTension: 0.35 },
  3: { patrol: true, aggression: 0.8, patrolTension: 0.35 },
  4: { patrol: true, aggression: 0.85, patrolTension: 0.3 },
  5: { patrol: true, aggression: 0.9, patrolTension: 0.3 },
  6: { patrol: true, aggression: 1, patrolTension: 0.2 }
};

export class StoryDirector {
  constructor(game) {
    this.game = game;
    this.chapter = 1;
    this.set = ZONE_SETS[1];
    this.checkpointData = null;
    this.choices = [];
    this.pz = PZ;
    this.tensionRate = 1;
    this.musicLock = false;
    game.events.on('player:died', (cause) => this.onDied(cause));
    // свет для скримеров существует постоянно (выключен), чтобы не было перекомпиляции шейдеров
    this._scareLight = new THREE.PointLight(0xe8f0ff, 0, 4, 1.5);
    game.scene.scene.add(this._scareLight);
    // свет пролога тоже постоянный (иначе при добавлении/удалении — пересборка шейдеров и подвисание)
    this._proLights = [new THREE.PointLight(0xff5a3a, 0, 16, 1.2), new THREE.PointLight(0x9fb4c8, 0, 22, 1.2)];
    for (const l of this._proLights) game.scene.scene.add(l);
  }

  echoConfig() {
    return ECHO_BY_CHAPTER[this.chapter] || ECHO_BY_CHAPTER[1];
  }
  applyEchoConfig() {
    const c = this.echoConfig();
    this.game.ai.configure({ aggression: c.aggression, enabled: !this.game.flags.echo_disabled });
  }

  // ---------- переходы ----------
  /** Перейти к набору зон и поставить игрока на якорь spawn. */
  async travel(setIds, spawn, opts = {}) {
    const g = this.game;
    g.running = false;
    g.ai.toDormant(true);
    const zname = ZONES[opts.zone || setIds[0]]?.name || '';
    g.ui.showLoading(opts.title || zname, opts.phrase || ZONES[opts.zone || setIds[0]]?.phrase || '');
    g.ui.showHUD(false);
    // не обрывать реплику на полуслове: договариваем очередь под экраном загрузки
    if (!opts.cut) {
      g.dialogue.keepAlive = true;
      await g.dialogue.drain(opts.drain ?? 25);
      g.dialogue.keepAlive = false;
    }
    g.dialogue.stopAll();
    g.audio.stopAll();
    await g.streaming.enterSet(setIds, (p, label) => g.ui.setLoading(p, label ? `${g.t('loading.world')}: ${label}` : ''));
    this.set = setIds;
    const sp = g.streaming.anchor(spawn) || new THREE.Vector3();
    const yaw = g.streaming.anchor(spawn + '_yaw')?.x ?? 0;
    g.player.spawn(opts.pos || sp, opts.yaw ?? yaw);
    g.streaming.current = null;
    g.streaming.update(0);
    const until = performance.now() + (opts.hold ?? 600);
    while (performance.now() < until) await yieldFrame();
    g.ui.hideLoading();
    g.ui.showHUD(true);
    this.applyEchoConfig();
    g.running = true;
    g.lockPointer();
  }

  /** Тихо догрузить зоны (без экрана загрузки) и при необходимости выгрузить лишние. */
  async ensureZones(ids, unload = []) {
    const g = this.game;
    for (const id of unload) if (g.streaming.isLoaded(id) && g.streaming.current?.id !== id) g.streaming.unload(id);
    for (const id of ids) if (!g.streaming.isLoaded(id)) await g.streaming.load(id);
    g.streaming.refreshLadders();
    this.set = [...g.streaming.zones.keys()];
  }

  async setChapter(n, opts = {}) {
    this.chapter = n;
    this.game.events.emit('chapter', n);
    this.applyEchoConfig();
    this.game.horror.relief(0.3);
    if (!opts.silent) {
      this.game.ui.objectiveNotify(CHAPTERS[n].title.split('—')[0].trim(), CHAPTERS[n].short);
      this.chapterIntro(n);
    }
  }

  /** Заставка главы: камера «въезжает» из-за спины в глаза героя, название главы. */
  chapterIntro(n) {
    const g = this.game;
    const cs = g.cutscenes;
    const p = g.player;
    if (!cs || cs.active || p.mode !== 'normal') return;
    const eye = p.pos.clone().setY(p.pos.y + 1.6);
    const f = new THREE.Vector3(-Math.sin(p.yaw), 0, -Math.cos(p.yaw));
    const look = eye.clone().addScaledVector(f, 6);
    // точка за спиной, не за стеной
    let back = 3.2;
    const hit = g.physics.raycast(eye.x, eye.y + 0.6, eye.z, -f.x, 0, -f.z, back, (c) => c.kind !== 'floor');
    if (hit) back = Math.max(0.5, hit.dist - 0.3);
    const start = eye.clone().addScaledVector(f, -back).setY(eye.y + 0.7);
    const [num, title] = CHAPTERS[n].title.split('—').map((x) => x.trim());
    cs.play([{
      dur: 5,
      cam: (t, k) => ({ pos: start.clone().lerp(eye, k), look }),
      text: [num.toUpperCase(), `<small>${title}</small>`], textOpts: { big: false }, textAt: 0.4, textOut: 4.3
    }]);
  }

  /** Первое появление существа: камеру рывком разворачивает к нему, кадр «наезжает». */
  revealEcho(ai) {
    const g = this.game;
    const p = g.player;
    if (g.flags.echo_revealed || p.mode !== 'normal' || p.cine) return false;
    g.flags.echo_revealed = true;
    const cam = g.scene.camera;
    const fov0 = cam.fov;
    const start = cam.quaternion.clone();
    const look = new THREE.PerspectiveCamera(); // камера: lookAt направляет -Z на цель
    let t = 0;
    g.audio.play('stinger', { volume: 1 });
    g.flashlight.stutter(1.0);
    p.addTrauma(0.5);
    ai.noticeT = 1.5;
    p.cine = (dt) => {
      t += dt;
      look.position.copy(cam.position);
      look.lookAt(ai.facePos());
      const k = Math.min(1, t / 0.25);
      cam.quaternion.slerpQuaternions(start, look.quaternion, k * k * (3 - 2 * k));
      const z = t < 0.9 ? Math.min(1, t / 0.3) : Math.max(0, 1 - (t - 0.9) / 0.35);
      cam.fov = fov0 * (1 - 0.35 * z);
      cam.updateProjectionMatrix();
      g.scene.fx.state.aberration = 0.6 * z;
      if (t > 1.25) {
        cam.fov = fov0;
        cam.updateProjectionMatrix();
        // взгляд игрока остаётся на существе
        const e = new THREE.Euler().setFromQuaternion(look.quaternion, 'YXZ');
        p.yaw = e.y;
        p.pitch = e.x;
        p.cine = null;
      }
    };
    return true;
  }

  // ---------- новая игра ----------
  async startNewGame() {
    const g = this.game;
    this.chapter = 1;
    this.choices = [];
    await this.travel(ZONE_SETS[1], 'spawn_start', { title: 'NADIR-9', phrase: 'Сутки 14. Глубина 1 812 метров. Грузовой лифт Л-1.', hold: 1800, cut: true });
    g.flashlight.available = true;
    g.flashlight.battery = 85;
    g.inventory.add('flashlight', 1, true);
    g.player.health = 100;
    this.setChapter(1, { silent: true });
    await this.playPrologue();
    g.ui.objectiveNotify('Глава I', 'Пробуждение');
    this.checkpoint('start');
    // короткое обучение перед началом
    g.pauseForUI();
    g.ui.showControls(() => {
      g.ui.notify(`[${g.input.keyLabel('flashlight')}] — фонарь · [${g.input.keyLabel('inventory')}] — инвентарь · [F1] — управление`, 9);
      setTimeout(() => g.dialogue.play('c1_wake').then(() => g.objectives.add('o1_escape')), 1200);
    });

  }

  /** Катсцена-предыстория: СГ-9 (1987) → NADIR-9 (2041) → спуск Воронцова и обрыв. */
  async playPrologue() {
    const g = this.game;
    const cs = g.cutscenes;
    if (!cs) return;
    const A = g.streaming.get('A');
    const O = A ? A.origin : new THREE.Vector3();
    const V = (x, y, z) => new THREE.Vector3(O.x + x, O.y + y, O.z + z);
    const [light, light2] = this._proLights;
    light.intensity = light2.intensity = 0;
    const fl = g.flashlight;
    const flOn = fl.on;
    if (fl.on) fl.toggle(false);
    g.ai.configure({ enabled: false });
    let shake = 0;
    const shots = [
      {
        dur: 9,
        enter: () => {
          cs.setBlack(1, 0.01);
          g.audio.play('deepGroan', { volume: 0.7 });
          setTimeout(() => cs.active && g.dialogue.play('c0_sg9'), 3000);
        },
        text: ['Кольский полуостров. 1987 год.', 'Сверхглубокая скважина СГ-9, глубина 1 740 метров.', '<small>Микрофон зонда записывает звук, похожий на дыхание.</small>'],
        textAt: 0.6, textOut: 8.3
      },
      {
        dur: 14,
        enter: () => {
          cs.setBlack(0, 2.5);
          light.intensity = 22;
          light2.intensity = 12;
          g.audio.play('distantBoom', { volume: 0.5 });
          setTimeout(() => cs.active && g.dialogue.play('c0_lost'), 4500);
        },
        cam: (t, k) => {
          // спуск по шахте Л-1 под кабиной: направляющие проносятся мимо, внизу — темнота
          const y = -3 - k * 34;
          light.position.set(O.x + 4.2, O.y + y - 4, O.z + 3.0);
          light2.position.set(O.x + 3.4, O.y + y + 2, O.z + 4.8);
          return { pos: V(4 + Math.sin(t * 0.4) * 0.08, y, 4 + Math.cos(t * 0.33) * 0.08), look: V(4.05, y - 10, 4.1), roll: t * 0.06 };
        },
        text: ['2041 год.', 'Научно-исследовательский комплекс NADIR-9.', 'Глубина 1 812 метров.'], textAt: 1.5, textOut: 7,
        update: (t) => {
          if (t > 7.4 && !this._p2) {
            this._p2 = true;
            cs.showText(['Сутки 9.', 'Связь с комплексом потеряна.'], {});
          }
          if (t > 12.6) cs.hideText();
        }
      },
      {
        dur: 17,
        enter: () => {
          this._p2 = false;
          light.intensity = 0;
          light2.intensity = 0;
          setTimeout(() => cs.active && g.dialogue.play('c0_descent'), 2200);
        },
        cam: (t, k) => {
          const base = V(3.0 + k * 0.5, 1.55 - k * 0.05, 3.1 + k * 0.3);
          if (shake > 0) base.add(new THREE.Vector3((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake));
          return { pos: base, look: V(4.2, 1.3 + Math.sin(t * 0.5) * 0.15, 6), roll: shake * (Math.random() - 0.5) };
        },
        text: ['Сутки 14. Спасательная группа не вернулась.', 'Инженер-спасатель Алексей Воронцов спускается один.'], textAt: 0.8, textOut: 7,
        update: (t, dt) => {
          if (t > 14.2 && !this._bang) {
            this._bang = true;
            g.audio.play('distantBoom', { volume: 1 });
            g.audio.play('metalScrape', { volume: 1 });
            g.audio.play('elevatorFall', { volume: 0.6 });
            shake = 0.12;
            g.lighting.setGroupState?.('A:car', 'off');
          }
          if (this._bang) shake = Math.max(0, shake - dt * 0.05);
          if (t > 15.3 && !this._dark) {
            this._dark = true;
            cs.setBlack(1, 0.12);
            g.dialogue.stopAll();
          }
        }
      },
      {
        dur: 4.2,
        enter: () => cs.setBlack(1, 0.01),
        text: ['ABYSSAL', '<small>Глава I — Пробуждение</small>'], textOpts: { big: true }, textAt: 0.8, textOut: 3.6
      }
    ];
    this._bang = this._dark = false;
    await cs.play(shots, { onSkip: () => g.dialogue.stopAll() });
    light.intensity = light2.intensity = 0;
    g.lighting.setGroupState?.('A:car', 'dying');
    g.player.updateCamera(0);
    cs.setBlack(0, 2.5);
    if (flOn && !fl.on) fl.toggle(true);
    this.applyEchoConfig();
  }

  // ---------- контрольные точки ----------
  checkpoint(label) {
    const g = this.game;
    if (g.player.mode === 'dead') return;
    const data = g.serialize();
    data.player.health = Math.max(35, data.player.health);
    this.checkpointData = data;
    g.autoSave('auto', { data: JSON.parse(JSON.stringify(data)), thumb: label !== 'start' });
    if (label !== 'start') g.ui.saveIndicator(g.t('hud.checkpoint'));
  }

  // ---------- документы / записи ----------
  readDocument(id) {
    const g = this.game;
    const d = DOCUMENTS[id];
    if (!d) return;
    const first = !g.state.docs.includes(id);
    if (first) {
      g.state.docs.push(id);
      g.save.unlock('docs', id);
      g.ui.notify(g.t('hud.doc'));
    }
    g.flags['read_' + id] = true;
    if (d.reveal) g.flags['map_' + d.reveal] = true;
    g.pauseForUI();
    g.ui.showDocument(id, () => g.events.emit('doc:closed', id, first));
    g.events.emit('doc:read', id, first);
  }

  async playRecording(id, pos) {
    const g = this.game;
    const r = RECORDINGS[id];
    if (!r) return;
    if (!g.state.recs.includes(id)) {
      g.state.recs.push(id);
      g.save.unlock('recs', id);
      g.ui.notify(g.t('hud.rec'));
    }
    g.audio.play('switch', { volume: 0.5 });
    await g.dialogue.play(r.lines, { id });
    g.flags['heard_' + id] = true;
    g.events.emit('rec:played', id);
  }

  recordChoice(scene, text) {
    this.choices.push({ scene, text });
  }

  radioQuality() {
    const ch = this.chapter;
    return ['', 'хорошая', 'хорошая', 'средняя', 'средняя', 'плохая', 'помехи'][ch] || 'нет';
  }

  /** Вызовы из диалогов ({call:'имя'}). */
  async call(name, args) {
    const fn = this.calls[name];
    if (fn) await fn(this.game, args);
    else console.warn('[Story] нет вызова', name);
  }
  calls = {};

  // ---------- скримеры ----------
  /**
   * Резкое появление существа вплотную: модель перед камерой, визг, вспышка, тряска.
   * Существо реально находится в этой точке на долю секунды (не «картинка поверх экрана»).
   */
  scare(opts = {}) {
    const g = this.game;
    if (g.player.mode === 'dead' || this._scareLock) return false;
    this._scareLock = true;
    setTimeout(() => (this._scareLock = false), 1500);
    const cam = g.scene.camera;
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).setY(0).normalize();
    const dist = opts.dist ?? 1.65;
    // не ставить в стену: укоротить дистанцию по лучу
    const hit = g.physics.raycast(cam.position.x, cam.position.y, cam.position.z, f.x, 0, f.z, dist + 0.4);
    const d = hit ? Math.max(1.2, hit.dist - 0.35) : dist;
    const pos = cam.position.clone().addScaledVector(f, d);
    pos.y = cam.position.y - 2.0;
    g.ai.pose(pos, opts.dur ?? 0.75, { attack: true, crouch: 0, move: opts.move ? f.clone().multiplyScalar(-1.5) : null });
    g.audio.play('stinger', { volume: 1, bus: 'sfx' });
    g.audio.playAt('echoScream', pos.clone().setY(cam.position.y), { volume: 1, ref: 4 });
    g.audio.duck(0.9, 2);
    // резкий свет на морду (фонарь «ловит» её), затем перебой
    if (!this._scareLight) {
      this._scareLight = new THREE.PointLight(0xe8f0ff, 0, 4, 1.5);
      g.scene.scene.add(this._scareLight);
    }
    const sl = this._scareLight;
    sl.position.copy(cam.position).addScaledVector(f, d * 0.45);
    sl.intensity = 14;
    setTimeout(() => (sl.intensity = 0), (opts.dur ?? 0.75) * 1000);
    setTimeout(() => g.flashlight.stutter(0.8), (opts.dur ?? 0.75) * 1000);
    g.player.addTrauma(1);
    const fx = g.scene.fx.state;
    fx.aberration = 1.4;
    fx.distort = 1;
    const fl = g.ui.scareFlash;
    fl.style.transition = 'none';
    fl.style.opacity = g.settings.data.reduceEffects ? 0.35 : 0.9;
    requestAnimationFrame(() => {
      fl.style.transition = 'opacity 0.9s ease-out';
      fl.style.opacity = 0;
    });
    g.subtitles.caption('Визг прямо перед лицом', pos);
    g.flags.echo_seen = true;
    g.horror.relief(0.6);
    return true;
  }

  /** Тихий скример: существо на миг стоит в конце луча фонаря и исчезает, когда свет мигает. */
  beamGlimpse() {
    const g = this.game;
    const cam = g.scene.camera;
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).setY(0).normalize();
    const want = rand(7, 10);
    const hit = g.physics.raycast(cam.position.x, cam.position.y, cam.position.z, f.x, 0, f.z, want + 0.5);
    if (hit && hit.dist < 5) return false;
    const d = hit ? hit.dist - 0.6 : want;
    const pos = cam.position.clone().addScaledVector(f, d);
    pos.y = cam.position.y - 1.6;
    g.ai.pose(pos, 0.45, { crouch: 0.2 });
    g.audio.play('hitLow', { volume: 0.8 });
    setTimeout(() => g.flashlight.stutter(0.5), 300);
    g.player.addTrauma(0.3);
    g.scene.fx.state.aberration = 0.8;
    g.flags.echo_seen = true;
    g.subtitles.caption('Силуэт в конце луча', pos);
    return true;
  }

  /** «Обернись»: скример, когда игрок развернётся назад. */
  armBehindScare(timeout = 25) {
    const g = this.game;
    this._behind = { yaw: g.player.yaw, until: g.time + timeout };
  }
  updateScares() {
    const g = this.game;
    const b = this._behind;
    if (!b) return;
    if (g.time > b.until) {
      this._behind = null;
      return;
    }
    let d = g.player.yaw - b.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    if (Math.abs(d) > 2.3 && g.ai.state !== 'chasing' && !g.dialogue.playing) {
      this._behind = null;
      this.scare({ dur: 0.6 });
    }
  }

  // ---------- смерть ----------
  /**
   * Поимка существом. Камера рывком наводится ему в лицо и больше не отворачивается:
   * бросок → медленно наползает, раскрывая пасть (сердце, красный пульс, провалы во тьму) →
   * удар (вспышка, кровь, камеру сбивает) → падение на пол, лицо нависает → последний кадр лица во тьме.
   */
  deathByEcho(ai) {
    const g = this.game;
    const p = g.player;
    const cam = g.scene.camera;
    const fx = g.scene.fx.state;
    ai.startKill();
    ai.onPlayerDeath();
    const k = ai.killCam;
    k.dist = 1.25;
    k.attack = 0;
    g.ui.showHUD(false);
    g.dialogue.stopAll();
    // своё тело и руку прячем — в кадре только существо
    g.body.group.visible = false;
    g.body.view.visible = false;
    const start = cam.quaternion.clone();
    const look = new THREE.PerspectiveCamera();
    const fov0 = cam.fov;
    const eyeY = cam.position.y;
    const floorY = p.body.pos.y + 0.28;
    // свет на лице: холодный снизу-спереди + красный контур сзади, без засветки в белое
    const key = this._scareLight;
    const rim = this._proLights[0];
    const fxl = this.killFx();
    g.audio.playAt('echoScream', ai.facePos() || cam.position, { volume: 1 });
    g.audio.play('stinger', { volume: 1 });
    g.audio.play('hitLow', { volume: 0.9 });
    g.audio.duck(0.9, 4);
    g.audio.heartOverride = { vol: 0.9, rate: 1.9 };
    g.flashlight.stutter(0.35);
    setTimeout(() => g.flashlight.kill(30), 350);
    p.addTrauma(0.9);
    let t = 0, slashed = false, roll = 0, rollV = 0, yawKick = 0;
    const blinks = [[0.86, 0.07], [1.22, 0.05]];
    const frame = (dt) => {
      t += dt;
      const f = ai.facePos();
      if (!f) return;
      const toCam = cam.position.clone().sub(f).normalize();
      key.position.copy(f).addScaledVector(toCam, 0.55);
      key.position.y -= 0.35;
      const beat = Math.pow(Math.max(0, Math.sin(t * Math.PI * 2 * 1.6)), 6);
      key.intensity = 0.55 + beat * 0.35;
      rim.position.copy(f).addScaledVector(toCam, -0.7);
      rim.position.y += 0.4;
      rim.intensity = 2.2;
      // сближение: рывок, затем медленно наползает
      k.dist = t < 0.25 ? 1.25 : t < 1.7 ? Math.max(0.62, 1.25 - Math.pow(Math.min(1, (t - 0.25) / 1.4), 1.6) * 0.63) : 0.62 + Math.min(0.45, (t - 1.7) * 0.6);
      k.jaw = t < 0.2 ? 1 : Math.min(1.65, 1 + (t - 0.2) * 0.55);
      k.attack = t > 1.55 && t < 1.85 ? 0.7 : 0;
      // взгляд — точно в лицо
      look.position.copy(cam.position);
      look.lookAt(f);
      const snap = Math.min(1, t / 0.16);
      cam.quaternion.slerpQuaternions(start, look.quaternion, snap * snap * (3 - 2 * snap));
      if (snap >= 1) cam.quaternion.copy(look.quaternion);
      // удар
      if (t > 1.65 && !slashed) {
        slashed = true;
        g.audio.playAt('echoSlash', f, { volume: 1 });
        g.audio.play('hitLow', { volume: 1 });
        g.audio.play('bodyFall', { volume: 0.8 });
        fxl.flash(1, 0.06, '#fff2ea');
        fxl.blood(6);
        rollV = 3.2;
        yawKick = 0.22;
        fx.damage = 1;
        p.addTrauma(1);
      }
      // падение на пол, взгляд остаётся на нём
      if (t > 1.7) {
        const u = Math.min(1, (t - 1.7) / 0.7);
        cam.position.y = eyeY + (floorY - eyeY) * (u * u);
        rollV -= rollV * Math.min(1, dt * 4);
        roll = Math.min(1.1, roll + rollV * dt);
      }
      yawKick *= Math.max(0, 1 - dt * 5);
      cam.rotateY(yawKick);
      cam.rotateZ(roll);
      const sh = (t < 0.4 ? 0.07 * (1 - t / 0.4) : 0.006) + (slashed ? Math.max(0, 0.05 - (t - 1.65) * 0.06) : 0) + beat * 0.004;
      cam.rotateX((Math.random() - 0.5) * sh);
      cam.rotateY((Math.random() - 0.5) * sh);
      cam.fov = t < 0.12 ? fov0 - (fov0 - 46) * (t / 0.12) : Math.max(46, Math.min(fov0, 52) + Math.sin(t * 9) * 0.6);
      cam.updateProjectionMatrix();
      fx.aberration = t < 0.3 ? 1 : Math.min(1, 0.35 + beat * 0.3 + (slashed ? 0.4 : 0));
      fx.distort = Math.min(0.9, 0.2 + t * 0.3);
      fxl.pulse(beat, t);
      if (t < 0.1) fxl.flash(0.55 * (1 - t / 0.1), 0, '#ffd9d0');
      // провалы во тьму: на миг пропадает всё, затем лицо ярче
      for (const [b0, d] of blinks) {
        if (t > b0 && t < b0 + d) fxl.black(1);
        else if (t > b0 + d && t < b0 + d + 0.09) { fxl.black(0); key.intensity = 2.2; }
      }
      if (t > 1.75) fxl.close(Math.min(1, (t - 1.75) / 0.85));
      if (t > 1.8) g.audio.heartOverride = { vol: Math.max(0.15, 0.9 - (t - 1.8)), rate: Math.max(0.55, 1.9 - (t - 1.8) * 1.6) };
    };
    p.cine = (dt) => {
      frame(dt);
      if (t > 2.45) {
        p.cine = null;
        // камера лежит на полу и смотрит на него; в конце — мгновенный кадр лица во тьме
        p.deathHold = (d) => {
          frame(d);
          if (t > 2.62 && t < 2.7) { fxl.black(1); }
          else if (t >= 2.7 && t < 2.77) { fxl.black(0); fxl.close(0.55); key.intensity = 3; }
          else if (t >= 2.77) { fxl.black(1); }
          if (t > 3.2) { g.audio.heartOverride = { vol: 0, rate: 0.5 }; key.intensity = 0; rim.intensity = 0; }
        };
        p.die('echo');
      }
    };
  }

  /** Слой эффектов поимки: красный пульс, кровь, вспышки, провалы и сужение взгляда. */
  killFx() {
    this.clearKillFx(false);
    const g = this.game;
    const root = document.createElement('div');
    root.className = 'killfx';
    const blood = document.createElement('canvas');
    const vig = document.createElement('div'); vig.className = 'kf-vig';
    const red = document.createElement('div'); red.className = 'kf-red';
    const flash = document.createElement('div'); flash.className = 'kf-flash';
    const black = document.createElement('div'); black.className = 'kf-black';
    root.append(red, blood, vig, flash, black);
    g.ui.root.appendChild(root);
    const W = (blood.width = Math.round(innerWidth / 2)), H = (blood.height = Math.round(innerHeight / 2));
    const ctx = blood.getContext('2d');
    const drips = [];
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      for (const d of drips) {
        if (d.y > H || d.v < 0.05) continue;
        d.v *= 0.994; d.y += d.v; d.w *= 0.998;
        ctx.fillStyle = d.c;
        ctx.beginPath(); ctx.ellipse(d.x, d.y, d.w, d.w * 1.5, 0, 0, Math.PI * 2); ctx.fill();
      }
    };
    tick();
    const api = {
      pulse(b, t) { red.style.opacity = String(Math.min(0.85, 0.25 + b * 0.45 + Math.min(0.2, t * 0.08))); },
      flash(a, dur, color) {
        flash.style.background = color;
        flash.style.transition = 'none';
        flash.style.opacity = String(a);
        if (dur) requestAnimationFrame(() => { flash.style.transition = `opacity ${dur * 3}s ease-out`; flash.style.opacity = '0'; });
      },
      black(a) { black.style.opacity = String(a); },
      close(u) { vig.style.setProperty('--r', `${Math.max(4, 70 - u * 66)}%`); },
      blood(n) {
        const rnd = (a, b) => a + Math.random() * (b - a);
        for (let s2 = 0; s2 < n; s2++) {
          const cx = W * rnd(0.1, 0.9), cy = H * rnd(0.05, 0.65), R = rnd(14, 46);
          const dark = `rgba(${rnd(38, 70) | 0}, 0, ${rnd(0, 6) | 0}, 0.92)`, mid = `rgba(${rnd(80, 115) | 0}, ${rnd(0, 6) | 0}, ${rnd(0, 8) | 0}, 0.85)`;
          // неровное пятно: контур с шумом, тёмная середина
          ctx.beginPath();
          const pts = 28;
          for (let q = 0; q <= pts; q++) {
            const a = (q / pts) * Math.PI * 2, r = R * (0.62 + Math.random() * 0.5 + 0.18 * Math.sin(a * 3 + s2));
            const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.85;
            q ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
          }
          const gr = ctx.createRadialGradient(cx, cy, R * 0.1, cx, cy, R * 1.1);
          gr.addColorStop(0, dark); gr.addColorStop(0.7, mid); gr.addColorStop(1, 'rgba(90,0,0,0.55)');
          ctx.fillStyle = gr; ctx.fill();
          // брызги: лучи из мелких капель
          const rays = 5 + (Math.random() * 7) | 0;
          for (let q = 0; q < rays; q++) {
            const a = Math.random() * Math.PI * 2, len = R * rnd(1.4, 3.6);
            for (let d = R * 0.8; d < len; d += rnd(3, 9)) {
              const rr = Math.max(0.6, rnd(0.8, 3.2) * (1 - d / len));
              ctx.fillStyle = Math.random() < 0.5 ? dark : mid;
              ctx.beginPath(); ctx.arc(cx + Math.cos(a) * d + rnd(-2, 2), cy + Math.sin(a) * d * 0.85 + rnd(-2, 2), rr, 0, Math.PI * 2); ctx.fill();
            }
          }
          for (let q = 0; q < 40; q++) {
            ctx.fillStyle = mid;
            const a = Math.random() * Math.PI * 2, d = R * rnd(1, 3);
            ctx.beginPath(); ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, rnd(0.5, 1.6), 0, Math.PI * 2); ctx.fill();
          }
          for (let q = 0; q < 2 + ((Math.random() * 3) | 0); q++) drips.push({ x: cx + rnd(-R, R) * 0.6, y: cy + R * 0.4, v: rnd(0.35, 1.1), w: rnd(1.4, 3.2), c: dark });
        }
      },
      dispose() { cancelAnimationFrame(raf); root.remove(); }
    };
    this._killFx = api;
    return api;
  }

  /** Убрать следы поимки (при перезапуске, загрузке, возрождении в совместной игре). */
  clearKillFx(full = true) {
    const g = this.game;
    this._killFx?.dispose();
    this._killFx = null;
    if (!full) return;
    if (g.audio) g.audio.heartOverride = null;
    if (g.body) { g.body.group.visible = true; g.body.view.visible = true; }
    if (g.player) g.player.deathHold = null;
    if (this._scareLight) this._scareLight.intensity = 0;
    if (this._proLights?.[0]) this._proLights[0].intensity = 0;
  }

  onDied(cause) {
    const g = this.game;
    g.audio.play('bodyFall', { volume: 0.9 });
    g.dialogue.stopAll();
    g.audio.music?.setOverride(null);
    let t = 0;
    const fx = g.scene.fx.state;
    const tick = () => {
      t += 0.05;
      fx.fade = Math.min(1, t / 1.6);
      if (t < 1.8) setTimeout(tick, 50);
      else {
        g.running = false;
        g.input.releaseLock();
        g.ui.showHUD(false);
        g.ui.showDeath(cause);
      }
    };
    tick();
  }

  // ---------- концовки ----------
  async runEnding(id) {
    const g = this.game;
    const fn = this.endings[id];
    if (!fn) return;
    g.flags.ending = id;
    g.events.emit('ending', id);
    g.save.unlock('endings', id);
    this.musicLock = true;
    try {
      await fn(g);
    } catch (e) {
      console.error('[Story] ошибка концовки', e);
    }
    this.musicLock = false;
    g.running = false;
    g.input.releaseLock();
    g.ui.endingText('', false);
    g.scene.fx.state.fade = 0;
    g.ui.showCredits(id);
  }
  endings = {};

  wait(sec) {
    return this.game.dialogue.wait(sec);
  }
  /** Плавное затемнение экрана. */
  fade(to, dur = 1.5) {
    const fx = this.game.scene.fx.state;
    const from = fx.fade;
    return (async () => {
      const t0 = performance.now();
      for (;;) {
        const k = Math.min(1, (performance.now() - t0) / (dur * 1000));
        fx.fade = from + (to - from) * k;
        if (k >= 1) break;
        await yieldFrame();
      }
    })();
  }

  serialize() {
    return { chapter: this.chapter, set: this.set, choices: this.choices };
  }
  restore(d) {
    this.chapter = d.chapter || 1;
    // старые сохранения: добавить новые крылья главы
    this.set = [...new Set([...(d.set || []), ...(ZONE_SETS[this.chapter] || [])])];
    this.choices = d.choices || [];
  }
}

export { rand };
