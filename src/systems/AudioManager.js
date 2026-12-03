// AudioManager: контекст Web Audio, шины (музыка/окружение/эффекты/диалоги/интерфейс),
// пространственные источники (HRTF), окклюзия через стены и закрытые двери, зональная
// реверберация, фоновые слои и редкие случайные события окружения.
import * as THREE from 'three';
import { SoundLibrary } from './audio/SoundLibrary.js';
import { MusicEngine } from './audio/MusicEngine.js';
import { makeIR } from './audio/dsp.js';
import { clamp, rand, pick } from '../core/utils.js';

export const REVERBS = {
  small: { sec: 0.7, decay: 3.2, damp: 5000, wet: 0.25 },
  room: { sec: 1.3, decay: 2.6, damp: 5500, wet: 0.3 },
  tunnel: { sec: 2.8, decay: 2.0, damp: 4200, wet: 0.45, flutter: 0.045 },
  metro: { sec: 3.6, decay: 2.0, damp: 4000, wet: 0.5, flutter: 0.07 },
  hall: { sec: 4.5, decay: 2.1, damp: 3800, wet: 0.5 },
  shaft: { sec: 5.0, decay: 1.9, damp: 3000, wet: 0.55, flutter: 0.12 },
  cave: { sec: 7.5, decay: 1.6, damp: 2600, wet: 0.65 },
  core: { sec: 6.0, decay: 1.4, damp: 2200, wet: 0.6 },
  water: { sec: 3.0, decay: 2.2, damp: 3000, wet: 0.5 }
};

// Фоновые «кровати» по зонам
export const AMBIENCES = {
  none: { noise: 0, hum: 0 },
  elevator: { noise: 0.25, lp: 140, hum: 0.04, humF: 50, wind: 0.25 },
  tunnels: { noise: 0.3, lp: 180, hum: 0.06, humF: 50, wind: 0.05 },
  residential: { noise: 0.15, lp: 220, hum: 0.04, humF: 50, wind: 0 },
  labs: { noise: 0.15, lp: 260, hum: 0.08, humF: 60, wind: 0 },
  metro: { noise: 0.3, lp: 120, hum: 0.02, humF: 50, wind: 0.35 },
  hydro: { noise: 0.4, lp: 260, hum: 0.05, humF: 30, wind: 0.1 },
  cave: { noise: 0.35, lp: 100, hum: 0, wind: 0.5 },
  archive: { noise: 0.12, lp: 200, hum: 0.07, humF: 60, wind: 0 },
  core: { noise: 0.3, lp: 90, hum: 0.12, humF: 36.7, wind: 0.2 },
  menu: { noise: 0.25, lp: 140, hum: 0.03, humF: 50, wind: 0.3 }
};

const _v = new THREE.Vector3();
const _f = new THREE.Vector3();
const _u = new THREE.Vector3();

export class AudioManager {
  constructor(game) {
    this.game = game;
    this.ctx = null;
    this.ready = false;
    this.voices = new Set();
    this.emitters = [];
    this.ambientEvents = [];
    this.nextAmbientEvent = 5;
    this.listenerPos = new THREE.Vector3();
    this.acoustic = null;
    this.ambience = null;
    this._occT = 0;
    this.breathLevel = 0;
  }

  /** Создание контекста — только после жеста пользователя (политика автозапуска). */
  async init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) {
      console.warn('[Audio] Web Audio API не поддерживается');
      return;
    }
    const ctx = new AC({ latencyHint: 'interactive' });
    this.ctx = ctx;
    this.lib = new SoundLibrary(ctx);
    this.master = ctx.createGain();
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -20;
    this.comp.ratio.value = 4;
    this.master.connect(this.comp).connect(ctx.destination);
    this.bus = {};
    for (const b of ['music', 'ambience', 'sfx', 'dialogue', 'ui', 'captions']) {
      const g = ctx.createGain();
      g.connect(this.master);
      this.bus[b] = g;
    }
    this.musicDuck = ctx.createGain();
    this.musicDuck.connect(this.bus.music);
    // реверберация: две свёртки с кроссфейдом
    this.revA = ctx.createConvolver();
    this.revB = ctx.createConvolver();
    this.revGA = ctx.createGain();
    this.revGB = ctx.createGain();
    this.revSend = ctx.createGain();
    this.revSend.gain.value = 1;
    this.revSend.connect(this.revA);
    this.revSend.connect(this.revB);
    this.revA.connect(this.revGA).connect(this.master);
    this.revB.connect(this.revGB).connect(this.master);
    this.revGA.gain.value = 0;
    this.revGB.gain.value = 0;
    this.irCache = new Map();
    this.revActive = 'A';
    this.setAcoustic('room', true);
    this.music = new MusicEngine(ctx, this.musicDuck);
    // дыхание игрока и сердцебиение
    this.breathSrc = this.loop('loop_breath', { bus: 'sfx', volume: 0 });
    this.heartSrc = this.loop('loop_heart', { bus: 'sfx', volume: 0 });
    this.applyVolumes(this.game.settings.data);
    this.ready = true;
    ctx.addEventListener?.('statechange', () => this.game.events.emit('audio:state', ctx.state));
    // Предгенерация частых звуков в фоне
    this.lib.warm(['step_concrete', 'step_metal', 'step_water', 'flashOn', 'flashOff', 'uiClick', 'uiHover', 'door_slide', 'pickup', 'drip', 'echoStep', 'stinger', 'echoScream', 'echoClick', 'echoGrowl', 'echoSlash', 'echoBreath', 'hitLow', 'whisper', 'wallScratch', 'ventRattle', 'doorSlam', 'runningSteps', 'deepGroan', 'distantWail', 'bottleRoll', 'chainRattle', 'musicBox', 'breathClose', 'doorBang']);
  }

  async resume() {
    if (!this.ctx) await this.init();
    if (this.ctx && this.ctx.state !== 'running') {
      try {
        await this.ctx.resume();
      } catch (e) {
        console.warn('[Audio] resume не удался', e);
      }
    }
  }
  suspend() {
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
  }

  applyVolumes(s) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(s.volMaster * 0.7, t, 0.05);
    this.bus.music.gain.setTargetAtTime(s.volMusic * 0.6, t, 0.05);
    this.bus.ambience.gain.setTargetAtTime(s.volAmbience, t, 0.05);
    this.bus.sfx.gain.setTargetAtTime(s.volSfx, t, 0.05);
    this.bus.dialogue.gain.setTargetAtTime(s.volDialogue, t, 0.05);
    this.bus.ui.gain.setTargetAtTime(s.volSfx * 0.8, t, 0.05);
    this.bus.captions.gain.setTargetAtTime(s.volCaptions, t, 0.05);
  }

  /** Затишье на время реплик: окружение, эффекты и музыка плавно уходят на второй план. */
  dialogueDuck(delta) {
    if (!this.ctx) return;
    this._dd = Math.max(0, (this._dd || 0) + delta);
    if (this.worldMuted) return;
    const on = this._dd > 0;
    const t = this.ctx.currentTime;
    const s = this.game.settings.data;
    const tc = on ? 0.25 : 0.8;
    this.bus.ambience.gain.setTargetAtTime(s.volAmbience * (on ? 0.3 : 1), t, tc);
    this.bus.sfx.gain.setTargetAtTime(s.volSfx * (on ? 0.5 : 1), t, tc);
    this.bus.music.gain.setTargetAtTime(s.volMusic * 0.6 * (on ? 0.35 : 1), t, tc);
    this.revSend.gain.setTargetAtTime(on ? 0.6 : 1, t, tc);
  }

  /** Приглушить мир на паузе (интерфейс и музыка продолжают звучать). */
  muteWorld(m) {
    if (!this.ctx) return;
    this.worldMuted = m;
    const t = this.ctx.currentTime;
    const s = this.game.settings.data;
    this.bus.sfx.gain.setTargetAtTime(m ? 0 : s.volSfx, t, 0.08);
    this.bus.ambience.gain.setTargetAtTime(m ? 0 : s.volAmbience, t, 0.08);
    this.bus.dialogue.gain.setTargetAtTime(m ? 0 : s.volDialogue, t, 0.08);
    this.bus.music.gain.setTargetAtTime((m ? 0.35 : 1) * s.volMusic * 0.6, t, 0.2);
    this.revSend.gain.setTargetAtTime(m ? 0 : 1, t, 0.08);
  }
  unmuteWorld() {
    this.muteWorld(false);
    if (this._dd > 0) this.dialogueDuck(0);
  }

  setAcoustic(name, instant = false) {
    if (!this.ctx || this.acoustic === name || !REVERBS[name]) return;
    this.acoustic = name;
    const p = REVERBS[name];
    let ir = this.irCache.get(name);
    if (!ir) {
      ir = makeIR(this.ctx, p.sec, p.decay, { damp: p.damp, flutter: p.flutter });
      this.irCache.set(name, ir);
    }
    const t = this.ctx.currentTime;
    const [inC, inG, outG] = this.revActive === 'A' ? [this.revB, this.revGB, this.revGA] : [this.revA, this.revGA, this.revGB];
    inC.buffer = ir;
    inG.gain.cancelScheduledValues(t);
    outG.gain.cancelScheduledValues(t);
    inG.gain.setTargetAtTime(p.wet, t, instant ? 0.01 : 0.6);
    outG.gain.setTargetAtTime(0, t, instant ? 0.01 : 0.6);
    this.revActive = this.revActive === 'A' ? 'B' : 'A';
  }

  setAmbience(name) {
    if (!this.ctx || this.ambienceName === name) return;
    this.ambienceName = name;
    const p = AMBIENCES[name] || AMBIENCES.none;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    if (this.ambience) {
      const old = this.ambience;
      old.out.gain.setTargetAtTime(0, t, 1.2);
      setTimeout(() => old.nodes.forEach((n) => { try { n.stop?.(); n.disconnect(); } catch { /* уже остановлен */ } }), 5000);
    }
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(this.bus.ambience);
    const nodes = [out];
    if (p.noise) {
      const src = ctx.createBufferSource();
      src.buffer = this.music.noiseBuffer(5, 'brown');
      src.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = p.lp || 150;
      const g = ctx.createGain();
      g.gain.value = p.noise;
      src.connect(lp).connect(g).connect(out);
      src.start();
      nodes.push(src, lp, g);
    }
    if (p.hum) {
      for (const [m, a] of [[1, 1], [2, 0.5], [3, 0.25]]) {
        const o = ctx.createOscillator();
        o.frequency.value = (p.humF || 50) * m;
        const g = ctx.createGain();
        g.gain.value = p.hum * a;
        o.connect(g).connect(out);
        o.start();
        nodes.push(o, g);
      }
    }
    if (p.wind) {
      const src = ctx.createBufferSource();
      src.buffer = this.lib.get('loop_wind');
      src.loop = true;
      const g = ctx.createGain();
      g.gain.value = p.wind;
      src.connect(g).connect(out);
      src.connect(this.revSend);
      src.start();
      nodes.push(src, g);
    }
    out.gain.setTargetAtTime(1, t, 1.5);
    this.ambience = { out, nodes };
  }

  setAmbientEvents(list) {
    this.ambientEvents = list || [];
    this.nextAmbientEvent = rand(3, 8);
  }

  // ---------- воспроизведение ----------
  _source(buffer, opts) {
    const s = this.ctx.createBufferSource();
    s.buffer = buffer;
    s.playbackRate.value = (opts.rate ?? 1) * (opts.rateVar ? 1 + (Math.random() - 0.5) * opts.rateVar : 1);
    if (opts.loop) s.loop = true;
    return s;
  }

  play(name, opts = {}) {
    if (!this.ready) return null;
    try {
      const b = this.lib.get(name);
      const s = this._source(b, { rateVar: 0.08, ...opts });
      const g = this.ctx.createGain();
      g.gain.value = opts.volume ?? 1;
      let node = s.connect(g);
      if (opts.pan) {
        const p = this.ctx.createStereoPanner();
        p.pan.value = opts.pan;
        node = node.connect(p);
      }
      node.connect(this.bus[opts.bus || 'sfx']);
      if (opts.reverb) g.connect(this.revSend);
      s.start(this.ctx.currentTime + (opts.delay || 0));
      return { src: s, gain: g, stop: () => { try { s.stop(); } catch { /* */ } } };
    } catch (e) {
      console.warn('[Audio] play', name, e);
      return null;
    }
  }

  /** Позиционный звук. */
  playAt(name, pos, opts = {}) {
    if (!this.ready) return null;
    let buffer;
    try {
      buffer = opts.buffer || this.lib.get(name);
    } catch (e) {
      console.warn('[Audio] нет звука', name);
      return null;
    }
    return this.playBufferAt(buffer, pos, { rateVar: 0.1, ...opts, name });
  }

  playBufferAt(buffer, pos, opts = {}) {
    const ctx = this.ctx;
    const s = this._source(buffer, opts);
    const g = ctx.createGain();
    g.gain.value = opts.volume ?? 1;
    const occ = ctx.createBiquadFilter();
    occ.type = 'lowpass';
    occ.frequency.value = 20000;
    const occG = ctx.createGain();
    const pan = ctx.createPanner();
    pan.panningModel = this.game.settings.data.quality === 'low' ? 'equalpower' : 'HRTF';
    pan.distanceModel = 'inverse';
    pan.refDistance = opts.ref ?? 2;
    pan.rolloffFactor = opts.rolloff ?? 1.2;
    pan.maxDistance = 200;
    pan.positionX.value = pos.x;
    pan.positionY.value = pos.y;
    pan.positionZ.value = pos.z;
    s.connect(g).connect(occ).connect(occG).connect(pan).connect(this.bus[opts.bus || 'sfx']);
    const send = ctx.createGain();
    send.gain.value = opts.send ?? 0.8;
    occG.connect(send).connect(this.revSend);
    const v = { src: s, gain: g, occ, occG, pan, pos: pos.clone(), opts, occLevel: -1, alive: true };
    v.stop = (fade = 0) => {
      if (!v.alive) return;
      if (fade > 0) {
        g.gain.setTargetAtTime(0, ctx.currentTime, fade / 3);
        setTimeout(() => { try { s.stop(); } catch { /* */ } }, fade * 1000 + 50);
      } else try { s.stop(); } catch { /* */ }
    };
    v.setPos = (p) => {
      v.pos.copy(p);
      pan.positionX.setTargetAtTime(p.x, ctx.currentTime, 0.03);
      pan.positionY.setTargetAtTime(p.y, ctx.currentTime, 0.03);
      pan.positionZ.setTargetAtTime(p.z, ctx.currentTime, 0.03);
    };
    v.setVolume = (val, tc = 0.1) => g.gain.setTargetAtTime(val, ctx.currentTime, tc);
    this.updateOcclusion(v, true);
    s.onended = () => {
      v.alive = false;
      this.voices.delete(v);
      try { pan.disconnect(); send.disconnect(); } catch { /* */ }
      opts.onended?.();
    };
    this.voices.add(v);
    s.start(ctx.currentTime + (opts.delay || 0));
    if (opts.caption) this.game.subtitles?.caption(opts.caption, pos);
    return v;
  }

  /** Неповерхностный (2D) буфер, например голос по рации. */
  playBuffer(buffer, opts = {}) {
    const ctx = this.ctx;
    const s = this._source(buffer, opts);
    const g = ctx.createGain();
    g.gain.value = opts.volume ?? 1;
    let node = s;
    if (opts.radio) {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 380;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2900;
      const sh = ctx.createWaveShaper();
      sh.curve = this.distCurve();
      node = node.connect(hp).connect(lp).connect(sh);
    }
    node.connect(g).connect(this.bus[opts.bus || 'dialogue']);
    if (opts.reverb) g.connect(this.revSend);
    s.start();
    const v = { src: s, gain: g, stop: () => { try { s.stop(); } catch { /* */ } } };
    s.onended = () => opts.onended?.();
    return v;
  }

  distCurve() {
    if (this._curve) return this._curve;
    const n = 1024;
    const c = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / n) * 2 - 1;
      c[i] = Math.tanh(x * 2.5) * 0.9;
    }
    this._curve = c;
    return c;
  }

  /** Зацикленный звук. pos — опционально (позиционный). */
  loop(name, opts = {}) {
    if (!this.ctx) return null;
    const buffer = this.lib.get(name);
    if (opts.pos) return this.playBufferAt(buffer, opts.pos, { ...opts, loop: true, rateVar: 0 });
    const s = this._source(buffer, { loop: true, rate: opts.rate });
    const g = this.ctx.createGain();
    g.gain.value = opts.volume ?? 1;
    s.connect(g).connect(this.bus[opts.bus || 'sfx']);
    s.start(0, Math.random() * buffer.duration);
    return {
      src: s,
      gain: g,
      setVolume: (v, tc = 0.2) => g.gain.setTargetAtTime(v, this.ctx.currentTime, tc),
      setRate: (r) => s.playbackRate.setTargetAtTime(r, this.ctx.currentTime, 0.2),
      stop: () => { try { s.stop(); } catch { /* */ } }
    };
  }

  footstep(surface, intensity = 0.6) {
    if (!this.ready) return;
    const name = 'step_' + (['concrete', 'metal', 'water', 'gravel', 'glass', 'wood'].includes(surface) ? surface : 'concrete');
    this.play(name, { volume: 0.22 + intensity * 0.42, rate: 0.92 + Math.random() * 0.16, pan: (Math.random() - 0.5) * 0.25, reverb: true });
  }

  duck(amount = 0.5, dur = 0.8) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const g = this.musicDuck.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(1 - amount, t + 0.05);
    g.setTargetAtTime(1, t + dur, 0.4);
  }

  // ---------- эмиттеры (генераторы, насосы, вода) ----------
  addEmitter(spec) {
    const e = { ...spec, voice: null };
    this.emitters.push(e);
    return e;
  }
  removeZone(zoneId) {
    for (const e of this.emitters) if (e.zone === zoneId && e.voice) e.voice.stop(0.3);
    this.emitters = this.emitters.filter((e) => e.zone !== zoneId);
  }

  /** Окклюзия: сколько непрозрачных препятствий между слушателем и источником. */
  occlusionBetween(a, b) {
    const ph = this.game.physics;
    let dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const total = Math.hypot(dx, dy, dz);
    if (total < 0.5) return 0;
    dx /= total; dy /= total; dz /= total;
    let occ = 0, travelled = 0;
    const skip = new Set();
    for (let i = 0; i < 4 && travelled < total; i++) {
      const ox = a.x + dx * travelled, oy = a.y + dy * travelled, oz = a.z + dz * travelled;
      const hit = ph.raycast(ox, oy, oz, dx, dy, dz, total - travelled, (c) => !skip.has(c) && c.kind !== 'rail' && !c.isDoorOpen && c.kind !== 'ceil');
      if (!hit) break;
      skip.add(hit.col);
      occ += hit.col.kind === 'glass' ? 0.4 : hit.col.door ? (hit.col.door.type === 'hermetic' ? 1.6 : 0.8) : 1;
      travelled += hit.dist + 0.05;
    }
    return occ;
  }

  updateOcclusion(v, instant = false) {
    const occ = this.occlusionBetween(this.listenerPos, v.pos);
    if (Math.abs(occ - v.occLevel) < 0.05 && !instant) return;
    v.occLevel = occ;
    const f = occ <= 0 ? 20000 : clamp(1400 / (occ * occ * 1.4), 160, 2400);
    const gain = occ <= 0 ? 1 : clamp(1 / (1 + occ * 0.9), 0.12, 1);
    const t = this.ctx.currentTime;
    if (instant) {
      v.occ.frequency.value = f;
      v.occG.gain.value = gain;
    } else {
      v.occ.frequency.setTargetAtTime(f, t, 0.15);
      v.occG.gain.setTargetAtTime(gain, t, 0.15);
    }
  }

  update(dt, camera) {
    if (!this.ready || this.ctx.state !== 'running') return;
    const L = this.ctx.listener;
    camera.getWorldPosition(this.listenerPos);
    _f.set(0, 0, -1).applyQuaternion(camera.quaternion);
    _u.set(0, 1, 0).applyQuaternion(camera.quaternion);
    const t = this.ctx.currentTime;
    if (L.positionX) {
      L.positionX.setTargetAtTime(this.listenerPos.x, t, 0.02);
      L.positionY.setTargetAtTime(this.listenerPos.y, t, 0.02);
      L.positionZ.setTargetAtTime(this.listenerPos.z, t, 0.02);
      L.forwardX.setTargetAtTime(_f.x, t, 0.02);
      L.forwardY.setTargetAtTime(_f.y, t, 0.02);
      L.forwardZ.setTargetAtTime(_f.z, t, 0.02);
      L.upX.setTargetAtTime(_u.x, t, 0.02);
      L.upY.setTargetAtTime(_u.y, t, 0.02);
      L.upZ.setTargetAtTime(_u.z, t, 0.02);
    } else {
      L.setPosition(this.listenerPos.x, this.listenerPos.y, this.listenerPos.z);
      L.setOrientation(_f.x, _f.y, _f.z, _u.x, _u.y, _u.z);
    }
    // окклюзия активных голосов — не каждый кадр
    this._occT -= dt;
    if (this._occT <= 0) {
      this._occT = 0.12;
      let n = 0;
      for (const v of this.voices) {
        if (n++ > 24) break;
        this.updateOcclusion(v);
      }
      // эмиттеры: запуск/остановка по дистанции
      for (const e of this.emitters) {
        const active = (e.active ? e.active() : true);
        const d = e.pos.distanceTo(this.listenerPos);
        const inRange = d < (e.radius || 25);
        if (active && inRange && !e.voice) {
          e.voice = this.loop(e.sound, { pos: e.pos, volume: 0, ref: e.ref ?? 2.5, rolloff: e.rolloff ?? 1.1, bus: e.bus || 'ambience', send: e.send ?? 0.6 });
          e.voice?.setVolume(e.volume ?? 0.6, 0.6);
        } else if ((!active || !inRange) && e.voice) {
          e.voice.stop(0.6);
          e.voice = null;
        } else if (e.voice && e.volumeFn) e.voice.setVolume(e.volumeFn(), 0.2);
      }
    }
    // дыхание игрока
    const p = this.game.player;
    if (p && this.breathSrc) {
      const b = p.mode === 'hidden' ? 0.25 : p.breath;
      this.breathSrc.setVolume(b * 0.25, 0.3);
      this.breathSrc.setRate(0.85 + b * 0.7);
      const fear = this.game.ai?.fearLevel ?? 0;
      const ho = this.heartOverride;
      this.heartSrc.setVolume(ho ? ho.vol : clamp((fear - 0.35) * 0.9, 0, 0.55) + (p.health < 35 ? 0.2 : 0), ho ? 0.08 : 0.5);
      this.heartSrc.setRate(ho ? ho.rate : 0.9 + fear * 0.6);
    }
    // редкие события окружения
    this.nextAmbientEvent -= dt;
    if (this.nextAmbientEvent <= 0 && this.ambientEvents.length) {
      this.nextAmbientEvent = rand(5, 15);
      const ev = weighted(this.ambientEvents);
      if (ev) {
        const ang = Math.random() * Math.PI * 2;
        const d = rand(ev.min ?? 6, ev.max ?? 22);
        const pos = this.listenerPos.clone().add(new THREE.Vector3(Math.cos(ang) * d, rand(-1, ev.up ?? 3), Math.sin(ang) * d));
        this.playAt(ev.sound, pos, { volume: ev.volume ?? 0.5, ref: 3, send: 1, bus: 'ambience', caption: ev.caption });
      }
    }
    this.music?.update();
  }

  stopAll() {
    for (const v of this.voices) v.stop();
    this.voices.clear();
  }
}

function weighted(list) {
  let sum = 0;
  for (const e of list) sum += e.w ?? 1;
  let r = Math.random() * sum;
  for (const e of list) {
    r -= e.w ?? 1;
    if (r <= 0) return e;
  }
  return pick(list);
}
