// GameEngine: создание и связывание всех систем, главный цикл, пауза/фокус, новая игра,
// сохранение и загрузка, главное меню.
import * as THREE from 'three';
import { EventBus } from './EventBus.js';
import { Input } from './Input.js';
import { STRINGS } from '../data/strings.js';
import { SettingsManager } from '../systems/SettingsManager.js';
import { SceneManager } from '../systems/SceneManager.js';
import { PhysicsSystem } from '../systems/PhysicsSystem.js';
import { LightingSystem } from '../systems/LightingSystem.js';
import { Atmosphere } from '../systems/Atmosphere.js';
import { Flashlight } from '../systems/Flashlight.js';
import { PlayerController } from '../systems/PlayerController.js';
import { AudioManager } from '../systems/AudioManager.js';
import { SubtitleManager } from '../systems/SubtitleManager.js';
import { DialogueManager } from '../systems/DialogueManager.js';
import { InteractionSystem } from '../systems/InteractionSystem.js';
import { InventorySystem } from '../systems/InventorySystem.js';
import { ObjectiveManager } from '../systems/ObjectiveManager.js';
import { NavigationSystem } from '../systems/NavigationSystem.js';
import { AIController } from '../systems/AIController.js';
import { MinionSystem } from '../systems/MinionSystem.js';
import { SurvivalSystem } from '../systems/SurvivalSystem.js';
import { Cutscenes } from '../systems/Cutscenes.js';
import { HorrorDirector } from '../systems/HorrorDirector.js';
import { EnvironmentDirector } from '../systems/EnvironmentDirector.js';
import { LevelStreamingManager } from '../systems/LevelStreamingManager.js';
import { StoryDirector, ZONE_SETS } from '../systems/StoryDirector.js';
import { SaveManager, SAVE_VERSION } from '../systems/SaveManager.js';
import { UIManager } from '../ui/UIManager.js';
import { AdminPanel } from '../ui/AdminPanel.js';
import { generateAllTextures } from '../world/textures.js';
import { initMaterials } from '../world/materials.js';
import { installEndings } from '../data/endings.js';
import { ZONES } from '../world/zones/index.js';
import { PlayerBody } from '../entities/PlayerBody.js';
import { HandSystem } from '../systems/HandSystem.js';
import { Achievements } from '../systems/Achievements.js';
import { logOnce } from './utils.js';

const DIFFICULTY = {
  easy: { hearing: 0.75, speed: 0.92, damage: 0.8, batteryDrain: 0.75, saveAnywhere: true },
  normal: { hearing: 1, speed: 1, damage: 1, batteryDrain: 1, saveAnywhere: false },
  hard: { hearing: 1.25, speed: 1.06, damage: 1.25, batteryDrain: 1.25, saveAnywhere: false, noManual: true }
};

export class GameEngine {
  constructor(canvas, uiRoot) {
    this.canvas = canvas;
    this.uiRoot = uiRoot;
    this.events = new EventBus();
    this.time = 0;
    this.running = false; // идёт игровой процесс
    this.paused = false;
    this.mode = 'boot'; // boot | splash | menu | game
    this.flags = {};
    this.state = this.freshState();
    this.doors = new Map();
    this.hideSpots = [];
    this.terminals = [];
    this.playtime = 0;
    this.difficulty = DIFFICULTY.normal;
    this.uiPause = 0;
    this.inPuzzle = false;
  }

  freshState() {
    return { doors: {}, picked: {}, triggers: {}, docs: [], recs: [], map: {}, puzzles: {} };
  }

  t(key) {
    const lang = this.settings?.data.language || 'ru';
    return STRINGS[lang]?.[key] ?? STRINGS.ru[key] ?? key;
  }

  async boot() {
    this.settings = new SettingsManager(this);
    this.input = new Input(this.canvas, this.events);
    this.input.setBindings(this.settings.data.bindings);
    this.scene = new SceneManager(this, this.canvas);
    this.ui = new UIManager(this, this.uiRoot);
    this.ui.showLoading('ABYSSAL', 'Подготовка материалов…');
    await generateAllTextures(this.settings.data.quality, (p, n) => this.ui.setLoading(p * 0.9, `${this.t('loading.textures')}: ${n}`));
    initMaterials();
    this.physics = new PhysicsSystem(this);
    this.atmo = new Atmosphere(this);
    this.lighting = new LightingSystem(this);
    this.lighting.init(this.scene.scene, this.settings.data.quality);
    this.flashlight = new Flashlight(this, this.scene.camera);
    this.player = new PlayerController(this, this.scene.camera);
    this.body = new PlayerBody(this);
    this.hand = new HandSystem(this);
    this.audio = new AudioManager(this);
    this.subtitles = new SubtitleManager(this, this.ui.hud);
    this.dialogue = new DialogueManager(this);
    this.interaction = new InteractionSystem(this);
    this.inventory = new InventorySystem(this);
    this.objectives = new ObjectiveManager(this);
    this.nav = new NavigationSystem(this);
    this.ai = new AIController(this);
    this.minions = new MinionSystem(this);
    this.survival = new SurvivalSystem(this);
    this.cutscenes = new Cutscenes(this);
    this.horror = new HorrorDirector(this);
    this.env = new EnvironmentDirector(this);
    this.streaming = new LevelStreamingManager(this);
    this.story = new StoryDirector(this);
    this.save = new SaveManager(this);
    this.admin = new AdminPanel(this);
    installEndings(this);
    this.achievements = new Achievements(this);
    this.settings.apply();
    this.ui.setLoading(1, 'OK');
    this.dialogue.loadManifest();
    this.bindEvents();
    this.autoT = 0;
    this.lastT = performance.now();
    requestAnimationFrame((t) => this.frame(t));
    this.ui.hideLoading();
    this.showSplash();
  }

  bindEvents() {
    const ev = this.events;
    ev.on('pointerlock:lost', () => {
      if (this.mode === 'game' && this.running && !this.ui.modalOpen && !this.paused && this.player.mode !== 'dead') this.pause();
    });
    ev.on('pointerlock:error', () => {
      if (this.mode === 'game' && this.running && !this.ui.modalOpen && !this.paused) this.ui.showClickToPlay(true);
    });
    ev.on('pointerlock:gained', () => this.ui.showClickToPlay(false));
    // закрытие окна/вкладки: сохраняем прогресс, если момент безопасный
    window.addEventListener('beforeunload', () => {
      if (this.running && this.isSafeMoment(true)) this.autoSave('exit', { thumb: false });
    });
    ev.on('window:blur', () => {
      if (this.mode === 'game' && this.running && !this.paused && !this.ui.modalOpen) this.pause();
    });
    ev.on('window:hidden', () => {
      if (this.mode === 'game' && this.running && !this.paused && !this.ui.modalOpen) this.pause();
      this.audio.suspend();
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.audio.ctx && (this.mode !== 'game' || !this.paused)) this.audio.resume();
      else if (!document.hidden && this.paused) this.audio.resume();
    });
    // возобновление аудиоконтекста по любому жесту (после прерываний)
    const kick = () => {
      if (this.audio.ctx && this.audio.ctx.state !== 'running' && !document.hidden) this.audio.resume();
    };
    window.addEventListener('pointerdown', kick);
    window.addEventListener('keydown', kick);
    this.canvas.addEventListener('click', () => {
      if (this.mode === 'game' && this.running && !this.paused && !this.ui.modalOpen) this.lockPointer();
    });
    ev.on('key', (code) => {
      if (this.mode !== 'game') return;
      if (code === 'Escape') {
        if (this.ui.modalOpen) {
          this.ui.closeModal();
          return;
        }
        if (this.paused) this.resume();
        return;
      }
      if (!this.running || this.player.mode === 'dead') return;
      if (code === 'F5' || code === 'F9') {
        if (this.ui.modalOpen || this.paused) return;
        if (!this.difficulty.saveAnywhere) return this.ui.notify(this.t('save.quickOnlyEasy'), 3);
        if (code === 'F5') {
          if (!this.isSafeMoment()) return this.ui.notify(this.t('save.unsafe'), 2.5);
          if (this.saveTo('quick', 'quick')) this.ui.saveIndicator(this.t('save.quickDone'));
        } else if (this.save.info('quick')?.valid) this.loadSlot('quick');
        else this.ui.notify(this.t('save.noQuick'), 2.5);
        return;
      }
      if (code === 'F1') {
        if (this.ui.modal === 'controls') this.ui.closeModal();
        else if (!this.ui.modalOpen && !this.paused) {
          this.pauseForUI();
          this.ui.showControls();
        }
        return;
      }
      const inv = this.input.bindings.inventory, jr = this.input.bindings.journal;
      if (inv.includes(code)) {
        if (this.ui.modal === 'inventory') this.ui.closeModal();
        else if (!this.ui.modalOpen && !this.paused) {
          this.pauseForUI();
          this.ui.showInventory();
        }
      } else if (jr.includes(code)) {
        if (this.ui.modal === 'journal') this.ui.closeModal();
        else if (!this.ui.modalOpen && !this.paused) {
          this.pauseForUI();
          this.ui.showJournal();
        }
      } else if (this.ui.modal === 'doc' && (code === 'KeyE' || code === 'Space')) this.ui.closeModal();
    });
  }

  showSplash() {
    this.mode = 'splash';
    this.ui.hideAll();
    this.ui.show('splash');
    this.input.onAnyKey(async () => {
      if (this.mode !== 'splash') return;
      await this.audio.init();
      await this.audio.resume();
      this.toMainMenu(true);
    });
  }

  async toMainMenu(first = false) {
    if (!first && this.running && this.isSafeMoment(true)) this.autoSave('exit');
    this.running = false;
    this.paused = false;
    this.mode = 'menu';
    this.input.releaseLock();
    this.dialogue.stopAll();
    this.audio.stopAll();
    this.ai.configure({ enabled: false });
    this.minions.clear();
    this.minions.zone = null;
    this.ui.closeModal();
    this.ui.hidePause();
    this.ui.showHUD(false);
    this.ui.showClickToPlay(false);
    this.scene.fx.state.fade = 0;
    this.scene.fx.state.damage = 0;
    this.scene.fx.state.aberration = 0;
    this.scene.fx.state.distort = 0;
    this.flashlight.on = false;
    this.flashlight.available = false;
    this.player.cine = null;
    this.player.mode = 'normal';
    this.audio.unmuteWorld?.();
    if (!first) this.ui.showLoading('ABYSSAL', '');
    await this.streaming.enterSet(['M'], (p) => this.ui.setLoading(p));
    this.ui.hideLoading();
    this.menuT = 0;
    this.audio.setAmbience('menu');
    this.audio.setAcoustic('tunnel');
    this.audio.music?.setOverride(null);
    this.audio.music?.setMood('explore', 3);
    this.scene.setFog(0x040506, 0.05, true);
    this.ui.showMainMenu();
  }

  async newGame(diff) {
    this.story.clearKillFx();
    this.survival.reset();
    this.minions.clear();
    this.minions.zone = null;
    this.difficulty = DIFFICULTY[diff] || DIFFICULTY.normal;
    this.flags = {};
    this.state = this.freshState();
    this.inventory.reset();
    this.hand.reset();
    this.objectives.reset();
    this.horror.reset();
    this.playtime = 0;
    this.autoT = 0;
    this.time = 0;
    this.player.stats = { runTime: 0, hides: 0, throws: 0 };
    this.mode = 'game';
    this.ui.hideAll();
    this.audio.music?.setMood('silence', 2);
    await this.story.startNewGame();
  }

  // ---------- пауза ----------
  pause() {
    if (this.paused) return;
    this.paused = true;
    this.input.releaseLock();
    this.input.enabled = false;
    this.audio.muteWorld?.(true);
    this.dialogue.setPaused(true);
    this.ui.showPause();
  }
  resume() {
    this.paused = false;
    this.ui.hidePause();
    this.ui.closeModal();
    this.input.enabled = true;
    this.audio.muteWorld?.(false);
    this.dialogue.setPaused(false);
    this.lockPointer();
  }
  /** Модальное окно с остановкой мира (инвентарь, журнал, документ). */
  pauseForUI() {
    this.uiPause++;
    this.input.enabled = false;
    this.input.releaseLock();
    this.dialogue.setPaused(true);
  }
  resumeFromUI() {
    this.uiPause = 0;
    if (this.paused) return;
    this.input.enabled = true;
    this.dialogue.setPaused(false);
    this.lockPointer();
  }
  /** Головоломка: мир идёт, ввод игрока выключен. */
  enterPuzzleUI() {
    this.inPuzzle = true;
    this.input.enabled = false;
    this.input.releaseLock();
  }
  exitPuzzleUI() {
    this.inPuzzle = false;
  }
  get worldPaused() {
    return this.paused || this.uiPause > 0;
  }
  lockPointer() {
    if (this.mode !== 'game') return;
    this.input.requestLock();
  }

  canManualSave() {
    if (!this.running || this.difficulty.noManual) return false;
    if (this.difficulty.saveAnywhere) return this.ai.state !== 'chasing';
    return !!this.flags._atSaveTerminal;
  }

  // ---------- сохранение ----------
  serialize() {
    const p = this.player;
    const zone = this.streaming.zoneAt(p.pos) || this.streaming.current;
    const obj = this.objectives.current();
    return {
      v: SAVE_VERSION,
      chapter: this.story.chapter,
      zone: zone?.id || this.story.set[0],
      zoneName: zone ? ZONES[zone.id]?.name : '',
      objectiveTitle: obj?.title || '',
      playtime: Math.round(this.playtime),
      difficulty: Object.keys(DIFFICULTY).find((k) => DIFFICULTY[k] === this.difficulty) || 'normal',
      story: this.story.serialize(),
      player: {
        pos: [p.pos.x, p.pos.y + 0.05, p.pos.z], yaw: p.yaw, pitch: p.pitch, health: p.health,
        battery: this.flashlight.battery, flashOn: this.flashlight.on, flashAvail: this.flashlight.available, stats: p.stats
      },
      survival: this.survival.serialize(),
      inventory: this.inventory.serialize(),
      flags: JSON.parse(JSON.stringify(this.flags)),
      state: JSON.parse(JSON.stringify(this.state)),
      objectives: JSON.parse(JSON.stringify(this.objectives.serialize()))
    };
  }

  /** Безопасный момент для автосохранения: никто не гонится, игрок не в сцене/головоломке и не при смерти. */
  isSafeMoment(allowPaused = false) {
    if (!this.running || this.mode !== 'game' || this.inPuzzle) return false;
    if (!allowPaused && this.worldPaused) return false;
    const p = this.player;
    if (p.mode === 'dead' || p.mode === 'ladder' || p.cine || p.health < 25) return false;
    if (['chasing', 'attacking', 'stalking'].includes(this.ai.state)) return false;
    if ((this.atmo?.near || 0) > 0.3) return false;
    return true;
  }

  /** Миниатюра текущего кадра для карточки сохранения.
   *  Рисуется в маленькую цель 256×144 (без пост-эффектов): раньше кадр перерисовывался
   *  в полном разрешении и читался с видеокарты — это давало подвисание на 0.15–0.3 с. */
  captureThumb() {
    try {
      const W = 256, H = 144;
      const r = this.scene.renderer, cam = this.scene.camera;
      if (!this._thumbRT) {
        this._thumbRT = new THREE.WebGLRenderTarget(W, H);
        this._thumbPx = new Uint8Array(W * H * 4);
        this._thumbCv = document.createElement('canvas');
        this._thumbCv.width = W;
        this._thumbCv.height = H;
        // в цель рендерится линейный цвет — гамма вручную
        this._thumbLut = new Uint8ClampedArray(256).map((_, i) => Math.round(255 * Math.pow(Math.min(1, (i / 255) * 1.6), 1 / 2.2)));
      }
      const asp = cam.aspect;
      cam.aspect = W / H;
      cam.updateProjectionMatrix();
      const prev = r.getRenderTarget();
      r.setRenderTarget(this._thumbRT);
      r.render(this.scene.scene, cam);
      r.setRenderTarget(prev);
      cam.aspect = asp;
      cam.updateProjectionMatrix();
      const px = this._thumbPx;
      r.readRenderTargetPixels(this._thumbRT, 0, 0, W, H, px);
      const ctx = this._thumbCv.getContext('2d');
      const img = ctx.createImageData(W, H);
      const lut = this._thumbLut;
      for (let y = 0; y < H; y++) {
        const src = (H - 1 - y) * W * 4, dst = y * W * 4;
        for (let i = 0; i < W * 4; i += 4) {
          img.data[dst + i] = lut[px[src + i]];
          img.data[dst + i + 1] = lut[px[src + i + 1]];
          img.data[dst + i + 2] = lut[px[src + i + 2]];
          img.data[dst + i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return this._thumbCv.toDataURL('image/jpeg', 0.72);
    } catch {
      return null;
    }
  }

  /** Автосохранение по кругу из 3 слотов. Здоровье поднимается до 35, чтобы не попасть в «петлю смерти». */
  autoSave(kind = 'auto', { thumb = true, data = null } = {}) {
    const d = data || this.serialize();
    d.player.health = Math.max(35, d.player.health);
    const ok = this.save.writeAuto(d, { kind, thumb: thumb ? this.captureThumb() : null, silent: kind === 'exit' });
    if (ok) this.autoT = 0;
    return ok;
  }

  saveTo(slot, kind = 'manual') {
    if (!this.running) return false;
    return this.save.write(slot, this.serialize(), { kind, thumb: this.captureThumb() });
  }

  loadSlot(slot) {
    const r = this.save.read(slot);
    if (!r.ok) {
      this.ui.message(this.t('error.title'), this.t('load.error.' + r.error) || r.error);
      return;
    }
    this.applySave(r.data).then(() => r.restored && this.ui.notify(this.t('load.restored'), 5));
  }

  retryCheckpoint() {
    // самое свежее из автосохранений (контрольная точка или фоновое), иначе — точка в памяти
    const r = this.save.read('auto');
    const d = (r.ok && r.data) || this.story.checkpointData;
    if (!d) return this.toMainMenu();
    this.applySave(d);
  }

  async applySave(d) {
    this.story.clearKillFx();
    this.minions.clear();
    this.minions.zone = null;
    this.mode = 'game';
    this.paused = false;
    this.ui.hideAll();
    this.ui.closeModal();
    this.ui.hidePause();
    this.dialogue.stopAll();
    this.player.cine = null;
    this.scene.fx.state.fade = 0;
    this.scene.fx.state.aberration = 0;
    this.scene.fx.state.distort = 0;
    this.difficulty = DIFFICULTY[d.difficulty] || DIFFICULTY.normal;
    this.flags = d.flags || {};
    this.state = { ...this.freshState(), ...(d.state || {}) };
    this.inventory.restore(d.inventory);
    this.hand.reset();
    this.story.restore(d.story || { chapter: d.chapter });
    this.playtime = d.playtime || 0;
    this.horror.reset();
    // при повторной загрузке того же набора зон пересоздаём их, чтобы двери/предметы соответствовали сохранению
    this.streaming.unloadAll();
    const pl = d.player;
    await this.story.travel(this.story.set || ZONE_SETS[d.chapter], null, { cut: true,
      zone: d.zone, pos: new THREE.Vector3(...pl.pos), yaw: pl.yaw, hold: 300,
      title: ZONES[d.zone]?.name, phrase: ZONES[d.zone]?.phrase
    });
    this.player.pitch = pl.pitch || 0;
    this.player.health = pl.health ?? 100;
    this.player.stats = pl.stats || { runTime: 0, hides: 0, throws: 0 };
    this.flashlight.battery = pl.battery ?? 60;
    this.survival.load(d.survival);
    this.flashlight.available = pl.flashAvail ?? true;
    this.flashlight.on = !!pl.flashOn && this.flashlight.available;
    if (this.flashlight.available && !this.inventory.has('flashlight')) this.inventory.add('flashlight', 1, true);
    this.objectives.restore(d.objectives);
    this.story.checkpointData = d;
    this.autoT = 0;
    this.ui.updateObjectiveHUD();
  }

  // ---------- цикл ----------
  frame(now) {
    requestAnimationFrame((t) => this.frame(t));
    const limit = this.settings.data.fpsLimit;
    if (limit > 0) {
      const minDt = 1000 / limit;
      if (now - this.lastT < minDt - 1) return;
    }
    let dt = (now - this.lastT) / 1000;
    this.lastT = now;
    if (dt > 0.1) dt = 0.1;
    try {
      this.update(dt);
    } catch (e) {
      logOnce('update', 'ошибка в игровом цикле', e);
    }
    try {
      this.scene.render(dt);
    } catch (e) {
      logOnce('render', 'ошибка рендера', e);
    }
    this.input.endFrame();
  }

  update(dt) {
    this.admin?.update();
    this.scene.update(dt);
    if (this.mode !== 'game') this.body.update(dt);
    if (this.mode === 'menu') {
      this.updateMenuCamera(dt);
      this.lighting.update(dt, this.scene.camera);
      this.audio.update(dt, this.scene.camera);
      this.input.consumeMouse();
      return;
    }
    if (this.mode !== 'game') return;
    if (this.running && !this.worldPaused) {
      this.time += dt;
      this.playtime += dt;
      // фоновое автосохранение каждые ~3 минуты в спокойный момент
      this.autoT += dt;
      if (this.autoT > 180) {
        if (this.isSafeMoment()) {
          if (this.autoSave('auto')) this.ui.saveIndicator(this.t('save.auto'));
        } else this.autoT = 170;
      }
      if (!this.inPuzzle) this.input.enabled = true;
      this.player.update(dt);
      this.flashlight.update(dt, this.player.lastLook, this.player.moveAmount);
      this.body.update(dt);
      this.hand.update(dt);
      this.player.thirdPerson = false; // вид от третьего лица убран

      this.physics.update(dt);
      this.streaming.update(dt);
      this.interaction.update(dt);
      this.ai.update(dt);
      this.minions.update(dt);
      this.survival.update(dt);
      this.horror.update(dt);
      this.story.updateScares();
      this.env.update(dt);
      this.atmo.update(dt);
      this.dialogue.update(dt);
      this.ui.updateHUD(dt);
    } else if (this.running && this.inPuzzle) {
      this.dialogue.update(dt);
    } else if (!this.running) {
      // загрузки/смерть: дать досыгрывать сцену смерти
      this.player.updateCamera(dt);
      if (this.dialogue.keepAlive) this.dialogue.update(dt);
    }
    if (this.player.mode === 'dead' && !this.running) this.player.updateCamera(dt);
    this.lighting.update(dt, this.scene.camera);
    this.audio.update(dt, this.scene.camera);
    const fx = this.scene.fx.state;
    if (this.player.mode !== 'dead' && !this.player.cine) {
      fx.aberration = Math.max(0, fx.aberration - dt);
      fx.distort = Math.max(0, fx.distort - dt * 0.5);
    }
  }

  /** ЛКМ коротко — уронить; удерживать — замах, отпустить — бросок (чем дольше, тем сильнее). */
  updateThrow(dt) {
    const p = this.player;
    const it = p.carried;
    if (!it) {
      this.throwCharge = 0;
      return;
    }
    const base = new THREE.Vector3(0.22, -0.22, -0.45);
    if (this.input.pressed('drop')) {
      p.dropCarried(false);
      this.ui.setHoldProgress(0);
      return;
    }
    if (this.input.isDown('use')) {
      this.throwCharge = Math.min(1.4, (this.throwCharge || 0) + dt);
      const k = Math.min(1, this.throwCharge / 1.4);
      // замах: предмет уходит назад-вверх
      it.root.position.set(base.x + 0.08 * k, base.y + 0.18 * k, base.z + 0.28 * k);
      it.root.rotation.x = 0.3 - k * 1.2;
      if (this.throwCharge > 0.15) this.ui.setHoldProgress(k);
    } else if (this.throwCharge > 0) {
      const c = this.throwCharge;
      this.throwCharge = 0;
      this.ui.setHoldProgress(0);
      if (c < 0.18) p.dropCarried(false);
      else {
        p.throwPower = 3 + (Math.min(1.4, c) / 1.4) * 12;
        p.dropCarried(true);
        this.audio.play('swimStroke', { volume: 0.5, rate: 1.6 });
      }
    } else it.root.position.lerp(base, Math.min(1, dt * 8));
  }

  updateMenuCamera(dt) {
    this.menuT = (this.menuT || 0) + dt;
    const cam = this.scene.camera;
    const a = this.streaming.anchor('menu_cam') || new THREE.Vector3(2, 1.6, 4);
    const z = a.z + (this.menuT * 0.25) % 30;
    cam.position.set(a.x + Math.sin(this.menuT * 0.3) * 0.15, a.y + Math.sin(this.menuT * 0.7) * 0.03, z);
    cam.rotation.set(Math.sin(this.menuT * 0.2) * 0.03, Math.PI + Math.sin(this.menuT * 0.13) * 0.08, Math.sin(this.menuT * 0.17) * 0.01, 'YXZ');
  }
}
