// Настройки: значения по умолчанию, загрузка/сохранение, применение ко всем системам.
import { DEFAULT_BINDINGS } from '../core/Input.js';
import { storage } from '../core/storage.js';

const KEY = 'abyssal.settings.v1';

export const DEFAULT_SETTINGS = {
  quality: 'medium',
  resolutionScale: 1,
  fullscreen: true,
  fpsLimit: 0,
  fov: 75,
  sensitivity: 1,
  invertY: false,
  brightness: 1,
  volMaster: 0.55,
  volMusic: 0.5,
  volAmbience: 0.6,
  volSfx: 0.75,
  volDialogue: 1,
  volCaptions: 0.4,
  subtitles: true,
  subSize: 1,
  subPosition: 'bottom',
  subBg: 0.55,
  subNames: true,
  subColors: true,
  subAnim: true,
  soundCaptions: false,
  hohMode: false,
  language: 'ru',
  shadows: 'medium',
  drawDistance: 90,
  bloom: true,
  grain: true,
  vignette: true,
  particles: true,
  shake: 1,
  headBob: 1,
  reduceEffects: false,
  flashIntensity: 1.2,
  crouchToggle: false,
  voiceMode: 'auto',
  difficulty: 'normal',
  calibrated: false,
  bindings: null
};

export class SettingsManager {
  constructor(game) {
    this.game = game;
    this.data = { ...DEFAULT_SETTINGS };
    this.load();
  }
  load() {
    try {
      const raw = storage.get(KEY);
      if (!raw) {
        this.autoDetect();
        return;
      }
      const parsed = JSON.parse(raw);
      // v2: громкость по умолчанию стала тише — сбрасываем старые значения громкости
      if (parsed._v !== 2) for (const k of ['volMaster', 'volMusic', 'volAmbience', 'volSfx', 'volCaptions', 'flashIntensity']) delete parsed[k];
      for (const k of Object.keys(DEFAULT_SETTINGS)) {
        if (k in parsed && typeof parsed[k] === typeof DEFAULT_SETTINGS[k]) this.data[k] = parsed[k];
        else if (k === 'bindings' && parsed.bindings && typeof parsed.bindings === 'object') this.data.bindings = parsed.bindings;
      }
    } catch (e) {
      console.warn('[Settings] повреждены, сброс к значениям по умолчанию', e);
      this.data = { ...DEFAULT_SETTINGS };
    }
  }
  autoDetect() {
    // Грубая оценка: слабые устройства — среднее качество, без теней высокого разрешения.
    const cores = navigator.hardwareConcurrency || 4;
    this.data.quality = cores >= 8 ? 'high' : 'medium';
    this.data.shadows = cores >= 8 ? 'medium' : 'off';
  }
  save() {
    try {
      storage.set(KEY, JSON.stringify({ ...this.data, _v: 2 }));
    } catch (e) {
      console.warn('[Settings] не удалось сохранить', e);
    }
  }
  set(k, v) {
    this.data[k] = v;
    this.save();
    this.apply([k]);
    this.game.admin?.onSetting(k, v);
  }
  reset() {
    const b = this.data.bindings;
    this.data = { ...DEFAULT_SETTINGS, bindings: b };
    this.save();
    this.apply();
  }
  resetBindings() {
    this.data.bindings = structuredClone(DEFAULT_BINDINGS);
    this.save();
    this.apply(['bindings']);
  }
  /** Применить к системам (keys — изменённые ключи, для оптимизации). */
  apply(keys) {
    const g = this.game;
    const s = this.data;
    const has = (...k) => !keys || k.some((x) => keys.includes(x));
    if (has('bindings')) g.input.setBindings(s.bindings);
    if (has('quality', 'resolutionScale', 'shadows', 'fov', 'drawDistance', 'bloom', 'grain', 'vignette', 'particles', 'brightness')) {
      g.scene.applySettings(s);
      g.lighting.setQuality(s.quality);
      const top = s.quality === 'ultra' || s.quality === 'cinematic';
      g.flashlight?.setShadow(s.shadows !== 'off' && s.quality !== 'low', top ? 4096 : s.shadows === 'high' ? 2048 : 1024);
      g.ui?.setLetterbox(false); // полосы — только в катсценах
    }
    if (has('volMaster', 'volMusic', 'volAmbience', 'volSfx', 'volDialogue', 'volCaptions')) g.audio.applyVolumes(s);
    if (has('subSize', 'subPosition', 'subBg', 'subNames', 'subColors', 'subAnim', 'hohMode', 'subtitles')) g.subtitles?.applySettings(s);
    if (has('language')) g.ui?.retranslate();
    if (has('fullscreen')) g.ui?.setFullscreen(s.fullscreen);
  }
}
