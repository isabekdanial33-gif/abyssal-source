// Диалоги: сцены с репликами, выбором, флагами, звуковыми событиями; синхронизация субтитров
// с аудио (реальные файлы с метками времени → TTS → процедурный голос → только текст).
import * as THREE from 'three';
import { SCENES } from '../data/dialogue.js';
import { renderVoice, speakTTS, stopTTS, pauseTTS, ttsAvailable } from './audio/VoiceSynth.js';
import { rand } from '../core/utils.js';

// сцены, которые могут звучать больше одного раза за игру
const REPEATABLE = new Set(['c6_failed_verify']);

export class DialogueManager {
  constructor(game) {
    this.game = game;
    this.queue = [];
    this.current = null;
    this.timers = [];
    this.vo = new Map(); // id → {file, cues}
    this.voBuffers = new Map();
    this.playing = false;
    this.radioBed = null;
    this.token = 0;
    this.barking = null; // Promise текущей «случайной» реплики (существо, громкоговоритель)
  }

  async loadManifest() {
    try {
      const r = await fetch('./audio/vo/manifest.json', { cache: 'no-cache' });
      if (!r.ok) return;
      const j = await r.json();
      for (const l of j.lines || []) if (l.file) {
        if (l.id) this.vo.set(l.id, l);
        if (l.text) this.vo.set('text:' + l.text, { ...l, id: l.id || 'text:' + l.text });
      }
    } catch (e) {
      console.info('[Dialogue] манифест озвучки не найден — используются синтетические голоса');
    }
  }

  voiceMode() {
    const m = this.game.settings.data.voiceMode;
    if (m === 'auto') return ttsAvailable() ? 'tts' : 'synth';
    return m;
  }

  // ---------- таймеры по игровому времени (пауза останавливает) ----------
  wait(sec, token) {
    return new Promise((res) => this.timers.push({ t: sec, res, token }));
  }
  update(dt) {
    for (const t of this.timers) t.t -= dt;
    const done = this.timers.filter((t) => t.t <= 0);
    this.timers = this.timers.filter((t) => t.t > 0);
    done.forEach((t) => t.res());
  }
  setPaused(p) {
    pauseTTS(p);
  }

  /** Запустить сцену (id или массив шагов). Возвращает Promise окончания. */
  play(scene, opts = {}) {
    const steps = typeof scene === 'string' ? SCENES[scene] : scene;
    if (!steps) {
      console.warn('[Dialogue] нет сцены', scene);
      return Promise.resolve();
    }
    // одна сцена — один раз: повторный триггер / документ не запускает её заново,
    // а пока она в очереди или звучит — не ставим дубликат
    if (typeof scene === 'string') {
      const busy = this.currentItem?.id === scene || this.queue.some((q) => q.id === scene);
      if (busy || (!REPEATABLE.has(scene) && this.game.flags['said_' + scene])) return busy ? this.queue.find((q) => q.id === scene)?.promise || this.currentItem?.promise || Promise.resolve() : Promise.resolve();
      if (!REPEATABLE.has(scene)) this.game.flags['said_' + scene] = true;
    }
    let item;
    const promise = new Promise((resolve) => {
      item = { id: typeof scene === 'string' ? scene : opts.id || 'inline', steps, opts, resolve };
    });
    item.promise = promise;
    this.queue.push(item);
    if (!this.playing) this._next();
    return promise;
  }

  /** Прослушка из пазла (▶): встаёт в очередь, не перебивая речь; ждёт максимум одна. */
  preview(line) {
    if (this.currentItem?.id === 'preview' && this.currentItem.steps[0].t === line.t) return Promise.resolve();
    this.queue = this.queue.filter((q) => (q.id === 'preview' ? (q.resolve(), false) : true));
    return this.play([line], { id: 'preview' });
  }

  /** Дождаться, пока договорят все сцены в очереди (не дольше maxSec реального времени). */
  async drain(maxSec = 25) {
    const until = performance.now() + maxSec * 1000;
    while ((this.playing || this.barking) && performance.now() < until) await new Promise((r) => setTimeout(r, 100));
  }

  /** Прервать всё (смерть, загрузка). */
  stopAll() {
    this.token++;
    this.queue.forEach((q) => q.resolve());
    this.queue = [];
    this.currentItem = null;
    this.barking = null;
    this.timers.forEach((t) => t.res());
    this.timers = [];
    stopTTS();
    this.current?.voice?.stop?.();
    this.radioBed?.stop();
    this.radioBed = null;
    this.game.audio._dd = 1;
    this.game.audio.dialogueDuck(-1);
    this.game.subtitles.clear();
    this.game.ui?.hideChoice();
    this.playing = false;
  }

  async _next() {
    const item = this.queue.shift();
    if (!item) {
      this.playing = false;
      return;
    }
    this.playing = true;
    const token = this.token;
    // случайная реплика существа ещё звучит — дать ей договорить
    if (this.barking) await this.barking;
    if (token !== this.token) return;
    this.currentItem = item;
    try {
      await this._run(item, token);
    } catch (e) {
      console.error('[Dialogue] ошибка сцены', item.id, e);
    }
    if (token !== this.token) return;
    this.currentItem = null;
    item.resolve();
    this.game.events.emit('dialogue:done', item.id);
    this._next();
  }

  async _run(item, token) {
    const { steps, opts } = item;
    const flags = this.game.flags;
    const labels = {};
    steps.forEach((s, i) => s.label && (labels[s.label] = i));
    let i = 0;
    let guard = 0;
    while (i < steps.length && guard++ < 500) {
      if (token !== this.token) return;
      const st = steps[i];
      if (st.label) { i++; continue; }
      if (st.goto) { i = labels[st.goto] ?? steps.length; continue; }
      if (st.if) { i = flags[st.if] ? labels[st.goto] ?? i + 1 : i + 1; continue; }
      if (st.ifnot) { i = !flags[st.ifnot] ? labels[st.goto] ?? i + 1 : i + 1; continue; }
      if (st.set && !st.choice) { Object.assign(flags, st.set); this.game.events.emit('flags'); i++; continue; }
      if (st.wait != null) { await this.wait(st.wait, token); i++; continue; }
      if (st.call) { await this.game.story.call(st.call, st.args); i++; continue; }
      if (st.sfx) {
        const pos = this.resolvePos(st.at, opts);
        if (pos) this.game.audio.playAt(st.sfx, pos, { volume: 0.9, send: 1, ref: 4 });
        else this.game.audio.play(st.sfx, { volume: 0.8 });
        if (st.caption) this.game.subtitles.caption(st.caption, pos, 3.5);
        await this.wait(0.4, token);
        i++;
        continue;
      }
      if (st.choice) {
        const idx = await this.game.ui.showChoice(st.choice.map((c) => c.t));
        const c = st.choice[idx] || st.choice[0];
        if (c.set) {
          for (const [k, v] of Object.entries(c.set)) flags[k] = typeof v === 'number' && typeof flags[k] === 'number' ? flags[k] + v : v;
          this.game.events.emit('flags');
        }
        this.game.story.recordChoice?.(item.id, c.t);
        if (c.goto) i = labels[c.goto] ?? i + 1;
        else i++;
        continue;
      }
      if (st.t) {
        await this.say(st, { ...opts, lineId: `${item.id}#${i}` }, token);
        i++;
        continue;
      }
      i++;
    }
  }

  resolvePos(at, opts) {
    if (!at) return null;
    if (at instanceof THREE.Vector3) return at;
    if (opts.anchors && opts.anchors[at]) return opts.anchors[at];
    const p = this.game.player.pos;
    if (at === 'echo') return this.game.ai?.echoPos?.() || p.clone().add(new THREE.Vector3(rand(-6, 6), 1.5, rand(-6, 6)));
    if (at === 'near') {
      const a = Math.random() * Math.PI * 2;
      return p.clone().add(new THREE.Vector3(Math.cos(a) * 4, 1.4, Math.sin(a) * 4));
    }
    if (at === 'far') return p.clone().add(new THREE.Vector3(rand(-25, 25), rand(-5, 5), rand(-25, 25)));
    return this.game.streaming.anchor(at) || null;
  }

  /** Произнести одну реплику. Возвращает Promise окончания (по игровому времени). */
  async say(line, opts = {}, token = this.token) {
    const g = this.game;
    const isRadio = line.ch === 'radio' || line.ch === 'intercom';
    const isEcho = line.ch === 'echo';
    const pos = isEcho ? this.resolvePos(line.at || 'echo', opts) : null;
    if (isEcho) {
      g.flags.echo_mimic_heard = true;
      g.audio.duck(0.6, 2);
    }
    if (line.s === 'elena' && (line.ch === 'radio')) g.flags.met_elena = true;
    const sub = g.subtitles.line({ ...line, pos });
    g.audio.dialogueDuck(1);
    const mode = this.voiceMode();
    const vol = 1;
    let dur = Math.max(1.6, line.t.length * 0.058 + 0.8);
    let ttsPromise = null;
    let voice = null;
    // радиопомехи на время реплики
    if (isRadio && g.audio.ready) {
      if (!this.radioBed) {
        this.radioBed = g.audio.loop('loop_static', { bus: 'dialogue', volume: 0.05 });
        g.audio.play('radioOn', { bus: 'dialogue', volume: 0.4 });
      }
    }
    const voEntry = this.vo.get(opts.lineId) || this.vo.get('text:' + line.t);
    try {
      if (voEntry && g.audio.ready) {
        const buf = await this.loadVO(voEntry);
        if (buf) {
          const fake = line.s.startsWith('echo');
          const rate = fake ? 0.9 : 1;
          dur = buf.duration / rate + 0.25;
          voice = pos
            ? g.audio.playBufferAt(buf, pos, { bus: 'dialogue', ref: 3, send: 1, rate, rateVar: 0 })
            : g.audio.playBuffer(buf, { radio: isRadio || line.ch === 'rec' || fake, bus: 'dialogue', rate, volume: line.ch === 'whisper' ? 0.7 : 1, reverb: line.ch === 'direct' || line.ch === 'whisper' });
          this.runCues(voEntry.cues);
        }
      }
      if (!voice && g.audio.ready && mode !== 'off') {
        if (mode === 'tts' && !isEcho) {
          ttsPromise = speakTTS(line.t, line.s.replace('echo_', ''), g.settings.data.volDialogue * g.settings.data.volMaster);
        } else {
          const speaker = line.s.startsWith('echo') ? 'echo' : line.s;
          const voiceOpts = line.s === 'echo_alexei' ? { voice: { f0: 105, fScale: 1.0 } } : line.s === 'echo_sokolov' ? { voice: { f0: 95 } } : {};
          const { buffer, duration } = renderVoice(g.audio.ctx, line.t, speaker, voiceOpts);
          dur = Math.max(dur * 0.7, duration + 0.2);
          voice = pos
            ? g.audio.playBufferAt(buffer, pos, { bus: 'dialogue', ref: 3, send: 1, volume: vol })
            : g.audio.playBuffer(buffer, { radio: isRadio || line.ch === 'rec', bus: 'dialogue', volume: line.ch === 'whisper' ? 0.45 : vol, reverb: line.ch === 'direct' || line.ch === 'whisper' });
        }
      }
    } catch (e) {
      console.warn('[Dialogue] голос недоступен', e);
    }
    this.current = { line, voice };
    if (ttsPromise) {
      // TTS: ждём окончания речи, но не меньше минимального времени чтения
      await Promise.all([ttsPromise, this.wait(Math.min(dur, 1.4), token)]);
    } else await this.wait(dur, token);
    sub.close();
    g.audio.dialogueDuck(-1);
    if (isRadio && this.radioBed) {
      // небольшая пауза, затем выключить помехи, если следующая реплика не по радио
      const bed = this.radioBed;
      setTimeout(() => {
        if (this.radioBed === bed && !(this.current && (this.current.line.ch === 'radio' || this.current.line.ch === 'intercom') && this.current.line !== line)) {
          bed.stop();
          if (this.radioBed === bed) this.radioBed = null;
          g.audio.play('radioOff', { bus: 'dialogue', volume: 0.3 });
        }
      }, 700);
    }
    await this.wait(0.25, token);
  }

  /** Реплика вне очереди (существо, громкоговоритель) — не блокирует сюжетные сцены. */
  bark(line, pos) {
    // не перебиваем ни сюжетную речь, ни другую случайную реплику — просто пропускаем
    if (this.playing || this.barking) return Promise.resolve();
    const tok = this.token;
    const p = Promise.resolve(this.say({ ...line, ch: line.ch || 'echo', at: pos }, { lineId: 'bark' }, tok))
      .catch(() => {})
      .finally(() => { if (this.barking === p) this.barking = null; });
    this.barking = p;
    return p;
  }

  async loadVO(entry) {
    if (this.voBuffers.has(entry.id)) return this.voBuffers.get(entry.id);
    try {
      const r = await fetch('./audio/vo/' + entry.file);
      if (!r.ok) throw new Error(r.status);
      const buf = await this.game.audio.ctx.decodeAudioData(await r.arrayBuffer());
      this.voBuffers.set(entry.id, buf);
      return buf;
    } catch (e) {
      console.warn('[Dialogue] не удалось загрузить озвучку', entry.file, e);
      this.vo.delete(entry.id);
      return null;
    }
  }

  /** Субтитры по временным меткам из манифеста озвучки. */
  runCues(cues) {
    if (!Array.isArray(cues) || !cues.length) return;
    const row = this.game.subtitles.box.lastElementChild;
    for (const [t, text] of cues) {
      this.wait(t).then(() => {
        const node = row?.querySelector('.sub-text');
        if (node) node.textContent = `«${text}»`;
      });
    }
  }
}
