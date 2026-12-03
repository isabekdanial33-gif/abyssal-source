// Достижения: локально + Steam (через Electron). Идентификаторы совпадают с настройкой в Steamworks.
import { el } from '../core/utils.js';
import { storage } from '../core/storage.js';
import { DOCUMENTS, RECORDINGS } from '../data/documents.js';

export const ACHIEVEMENTS = {
  CH1_AWAKENING: ['Пробуждение', 'Выйти на связь по аварийной частоте.'],
  CH2_PEOPLE: ['Люди под землёй', 'Спуститься в научный сектор.'],
  CH3_LISTEN: ['Слушай внимательно', 'Добраться до станции «Глубинная».'],
  CH4_STATION: ['Станция без поездов', 'Пройти сервисным ходом С-3.'],
  CH5_DEEPER: ['Глубже', 'Спуститься к ядру.'],
  END_EVACUATION: ['Эвакуация', 'Подняться на аварийной капсуле.'],
  END_ISOLATION: ['Изоляция', 'Запечатать ядро.'],
  END_TRANSMISSION: ['Передача', 'Отправить данные на поверхность.'],
  END_SOURCE: ['Источник', 'Найти секретную концовку.'],
  ALL_DOCS: ['Архивариус', 'Прочитать все документы.'],
  ALL_RECS: ['Слушатель', 'Прослушать все записи.'],
  HIDE_FIRST: ['Тишина в шкафу', 'Впервые спрятаться в шкафу.'],
  DISTRACT: ['Иди на звук', 'Отвлечь существо брошенным предметом.'],
  VERIFIED: ['Настоящий голос', 'Отличить подлинные сообщения Морозовой от подделок.'],
  NO_LIGHTS: ['Держись темноты', 'Пройти главу I, не включая основной свет.']
};
const KEY = 'abyssal.ach.v1';

export class Achievements {
  constructor(game) {
    this.game = game;
    try {
      this.got = new Set(JSON.parse(storage.get(KEY) || '[]'));
    } catch {
      this.got = new Set();
    }
    const ev = game.events;
    ev.on('player:hide', () => this.unlock('HIDE_FIRST'));
    ev.on('doc:read', () => {
      if (Object.keys(DOCUMENTS).every((d) => game.state.docs.includes(d))) this.unlock('ALL_DOCS');
    });
    ev.on('rec:played', () => {
      if (Object.keys(RECORDINGS).every((r) => game.state.recs.includes(r))) this.unlock('ALL_RECS');
    });
    ev.on('echo:distracted', () => this.unlock('DISTRACT'));
    ev.on('verified', () => this.unlock('VERIFIED'));
    ev.on('chapter', (n) => {
      const map = { 2: 'CH1_AWAKENING', 3: 'CH2_PEOPLE', 4: 'CH3_LISTEN', 5: 'CH4_STATION', 6: 'CH5_DEEPER' };
      if (map[n]) this.unlock(map[n]);
      if (n === 2 && !game.flags.lights_on_b) this.unlock('NO_LIGHTS');
    });
    ev.on('ending', (id) => this.unlock({ A: 'END_EVACUATION', A2: 'END_EVACUATION', B: 'END_ISOLATION', C: 'END_TRANSMISSION', D: 'END_SOURCE' }[id]));
  }
  unlock(id) {
    if (!id || !ACHIEVEMENTS[id] || this.got.has(id)) return;
    this.got.add(id);
    storage.set(KEY, JSON.stringify([...this.got]));
    window.native?.achievement?.(id);
    const [title, desc] = ACHIEVEMENTS[id];
    const t = el('div', { class: 'ach-toast' }, el('b', {}, '◆ ДОСТИЖЕНИЕ'), el('div', {}, title), el('small', {}, desc));
    this.game.ui.hud.appendChild(t);
    this.game.audio.play('success', { bus: 'ui', volume: 0.5 });
    setTimeout(() => t.remove(), 5000);
  }
}
