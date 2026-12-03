// Субтитры: имя говорящего, канал, цвет, очередь, позиция/размер/фон, субтитры звуков,
// режим для слабослышащих (указание направления и источника).
import * as THREE from 'three';
import { el } from '../core/utils.js';
import { SPEAKERS_UI, CHANNEL_UI } from '../data/dialogue.js';

export class SubtitleManager {
  constructor(game, root) {
    this.game = game;
    this.box = el('div', { class: 'subs' });
    root.appendChild(this.box);
    this.active = new Set();
  }

  applySettings(s) {
    this.box.style.fontSize = `${Math.round(20 * s.subSize)}px`;
    this.box.classList.toggle('top', s.subPosition === 'top');
    this.box.style.setProperty('--sub-bg', `rgba(0,0,0,${s.subBg})`);
    this.box.classList.toggle('noanim', !s.subAnim || s.reduceEffects);
    this.box.style.display = s.subtitles || s.hohMode ? '' : 'none';
  }

  /** Направление источника относительно камеры, словами. */
  directionWord(pos) {
    const cam = this.game.scene.camera;
    const v = pos.clone().sub(cam.position);
    const dist = v.length();
    v.applyQuaternion(cam.quaternion.clone().invert());
    const ang = Math.atan2(v.x, -v.z);
    const deg = (ang * 180) / Math.PI;
    let w;
    if (Math.abs(deg) < 30) w = 'спереди';
    else if (Math.abs(deg) > 140) w = 'сзади';
    else if (deg > 0) w = Math.abs(deg) < 100 ? 'справа' : 'сзади справа';
    else w = Math.abs(deg) < 100 ? 'слева' : 'сзади слева';
    const far = dist > 18 ? ', далеко' : dist < 5 ? ', близко' : '';
    return w + far;
  }

  /**
   * Показать реплику. Возвращает объект с методом close().
   * entry: { s, ch, t, pos? }
   */
  line(entry) {
    const s = this.game.settings.data;
    if (!s.subtitles && !s.hohMode) return { close() {} };
    const sp = SPEAKERS_UI[entry.s] || SPEAKERS_UI.unknown;
    const chan = CHANNEL_UI[entry.ch];
    let label = sp.name + (chan ? ` — ${chan}` : '');
    let note = '';
    if (s.hohMode) {
      if (entry.ch === 'echo' && entry.pos) note = ` (голос не из рации — ${this.directionWord(entry.pos)})`;
      else if (entry.ch === 'whisper') note = ' (шёпотом)';
    }
    const color = s.subColors ? sp.color : '#e6e6e6';
    const row = el('div', { class: 'sub-line' },
      s.subNames ? el('span', { class: 'sub-name', style: { color } }, `[${label}]`) : null,
      el('span', { class: 'sub-text' }, `«${entry.t}»`),
      note ? el('span', { class: 'sub-note' }, note) : null
    );
    this.box.appendChild(row);
    this._trim();
    const h = {
      close: () => {
        row.classList.add('out');
        setTimeout(() => row.remove(), s.subAnim && !s.reduceEffects ? 300 : 0);
        this.active.delete(h);
      }
    };
    this.active.add(h);
    return h;
  }

  /** Субтитр звукового события (показывается, если включено). */
  caption(text, pos, dur = 3.2) {
    const s = this.game.settings.data;
    if (!(s.soundCaptions || s.hohMode)) return;
    let t = text;
    if (pos && pos instanceof THREE.Vector3 && s.hohMode) t += ` (${this.directionWord(pos)})`;
    const row = el('div', { class: 'sub-line caption' },
      s.subNames ? el('span', { class: 'sub-name', style: { color: '#9a9a9a' } }, '[ЗВУК]') : null,
      el('span', { class: 'sub-text' }, `*${t}*`));
    this.box.appendChild(row);
    this._trim();
    setTimeout(() => {
      row.classList.add('out');
      setTimeout(() => row.remove(), 300);
    }, dur * 1000);
  }

  _trim() {
    while (this.box.children.length > 3) this.box.firstChild.remove();
  }

  clear() {
    this.box.innerHTML = '';
    this.active.clear();
  }
}
