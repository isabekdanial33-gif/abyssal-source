// Задачи: основная цель + подзадачи, уведомления, журнал выполненных.
import { OBJECTIVES } from '../data/story.js';

export class ObjectiveManager {
  constructor(game) {
    this.game = game;
    this.active = []; // [{id, tasks:{id:done}}]
    this.done = [];
    this.early = new Set(); // подзадачи, выполненные до появления задачи
  }
  reset() {
    this.active = [];
    this.done = [];
    this.early = new Set();
  }
  add(id, silent = false) {
    if (this.active.some((o) => o.id === id) || this.done.includes(id)) return;
    const def = OBJECTIVES[id];
    if (!def) return console.warn('[Objectives] нет задачи', id);
    const o = { id, tasks: {} };
    for (const k of Object.keys(def.tasks)) o.tasks[k] = this.early.has(id + ':' + k);
    if (Object.values(o.tasks).every(Boolean)) {
      this.done.push(id);
      return;
    }
    this.active.unshift(o);
    if (!silent) {
      this.game.ui.objectiveNotify(this.game.t('hud.newObjective'), def.title);
      this.game.audio.play('objective', { bus: 'captions', volume: 0.7 });
    }
    this.game.ui.updateObjectiveHUD();
  }
  task(id, taskId) {
    const o = this.active.find((x) => x.id === id);
    if (!o) {
      if (!this.done.includes(id)) this.early.add(id + ':' + taskId);
      return;
    }
    if (o.tasks[taskId] === undefined || o.tasks[taskId]) return;
    o.tasks[taskId] = true;
    if (Object.values(o.tasks).every(Boolean)) this.complete(id);
    else this.game.ui.updateObjectiveHUD(true);
  }
  complete(id) {
    const i = this.active.findIndex((x) => x.id === id);
    if (i < 0) return;
    this.active.splice(i, 1);
    this.done.push(id);
    this.game.ui.objectiveNotify(this.game.t('hud.objectiveDone'), OBJECTIVES[id].title, true);
    this.game.ui.updateObjectiveHUD();
  }
  isActive(id) {
    return this.active.some((o) => o.id === id);
  }
  isDone(id) {
    return this.done.includes(id);
  }
  /** Текст для HUD: заголовок и первая невыполненная подзадача. */
  current() {
    const o = this.active[0];
    if (!o) return null;
    const def = OBJECTIVES[o.id];
    const next = Object.entries(o.tasks).find(([, v]) => !v);
    return { title: def.title, task: next ? def.tasks[next[0]] : null };
  }
  serialize() {
    return { active: this.active, done: this.done, early: [...this.early] };
  }
  restore(d) {
    this.active = (d?.active || []).filter((o) => OBJECTIVES[o.id]);
    this.done = d?.done || [];
    this.early = new Set(d?.early || []);
    this.game.ui.updateObjectiveHUD();
  }
}
