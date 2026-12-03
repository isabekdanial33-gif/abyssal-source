// Админ-панель (F10): полёт сквозь стены, бессмертие, скорость, предметы, главы, телепорт, монстр, свет.
// Секретная активация: в настройках «Дальность прорисовки» = 67, подождать ≥5 с, поставить 52 и подождать 10 с.
// После этого панель открывается сама, а дальше — по F10 (активация запоминается в localStorage).
import * as THREE from 'three';
import { ITEMS, CATEGORY_NAMES } from '../data/items.js';
import { CHAPTERS } from '../data/story.js';
import { ZONE_SETS } from '../systems/StoryDirector.js';
import { Throwable } from '../entities/Interactables.js';

const KEY = 'abyssal_admin_ok';
// старт каждой главы: набор зон, точка появления, что выдать и какие флаги поставить
const CHAPTER_START = {
  1: { spawn: 'spawn_start', items: [], obj: 'o1_escape' },
  2: { spawn: 'save_B', items: ['flashlight', 'crowbar', 'radio'], flags: ['radio_contact', 'gen_on', 'power_a'], obj: 'o2_door' },
  3: { spawn: 'spawn_D', items: ['flashlight', 'crowbar', 'radio', 'keycard_l2'], obj: 'o3_isolation' },
  4: { spawn: 'spawn_E', items: ['flashlight', 'crowbar', 'radio', 'keycard_l2', 'keycard_l3'], obj: 'o4_route' },
  5: { spawn: 'spawn_F', items: ['flashlight', 'crowbar', 'radio', 'keycard_l2', 'keycard_l3', 'key_cab'], obj: 'o5_drain' },
  6: { spawn: 'spawn_I', items: ['flashlight', 'crowbar', 'radio', 'keycard_l2', 'keycard_l3', 'key_cab', 'valve_handle'] }
};

const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k.startsWith('on')) e[k] = v;
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
};

export class AdminPanel {
  constructor(game) {
    this.game = game;
    this.fly = false;
    this.god = false;
    this.infinite = false;
    this.invisible = false;
    this.bright = false;
    this.speedMul = 1;
    this.mark = null;
    this.badge = h('div', { class: 'admin-badge' });
    document.body.appendChild(this.badge);
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'F10') return;
      e.preventDefault();
      e.stopPropagation();
      this.toggle();
    }, { capture: true });
  }

  get unlocked() {
    try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
  }

  toggle() {
    const g = this.game;
    if (!this.unlocked || g.mode !== 'game' || !g.running) return;
    if (g.ui.modal === 'admin') return g.ui.closeModal();
    if (g.ui.modalOpen || g.paused || g.player.mode === 'dead') return;
    g.pauseForUI();
    this.open();
  }

  /** Отслеживание секретной комбинации на ползунке дальности прорисовки. */
  onSetting(k, v) {
    if (k !== 'drawDistance') return;
    const now = performance.now();
    if (v === 67) {
      if (this.prevV !== 67) this.t67 = now;
    } else if (this.prevV === 67 && this.t67) {
      if (now - this.t67 >= 5000) this.armed = now;
      this.t67 = 0;
    }
    clearTimeout(this.t52);
    if (v === 52 && this.armed && now - this.armed < 60000) {
      this.t52 = setTimeout(() => { if (this.game.settings.data.drawDistance === 52) this.activate(); }, 10000);
    }
    this.prevV = v;
  }

  activate() {
    const g = this.game;
    this.armed = 0;
    try { localStorage.setItem(KEY, '1'); } catch {}
    g.audio?.play?.('objective', { bus: 'captions', volume: 0.7 });
    if (g.mode === 'game' && g.running) {
      g.ui.onModalClose = null;
      g.ui.closeModal();
      if (g.paused) g.resume();
      g.pauseForUI();
      this.open();
    } else {
      g.ui.onModalClose = null;
      g.ui.message('Чит-панель активирована', 'Во время игры она открывается и закрывается клавишей F10.');
    }
  }

  // ---------- окно ----------
  open() {
    const g = this.game;
    let tab = this.tab || 'player';
    const body = h('div', { class: 'admin-body' });
    const tabs = h('div', { class: 'admin-tabs' });
    const TABS = { player: 'Игрок', items: 'Предметы', chapters: 'Главы', tp: 'Телепорт', echo: 'Монстр', world: 'Мир' };
    const draw = () => {
      this.tab = tab;
      tabs.innerHTML = '';
      for (const [k, v] of Object.entries(TABS)) tabs.append(h('button', { class: 'btn' + (k === tab ? ' primary' : ''), onclick: () => { tab = k; draw(); } }, v));
      body.innerHTML = '';
      body.append(this['tab_' + tab](draw));
    };
    const info = h('div', { class: 'admin-info' });
    const p = g.player.pos;
    info.textContent = `Глава ${g.story.chapter} · зона ${g.streaming.current?.id || '—'} · x ${p.x.toFixed(1)} y ${p.y.toFixed(1)} z ${p.z.toFixed(1)}`;
    g.ui.modalPanel('Админ-панель', h('div', { class: 'admin' }, info, tabs, body, h('p', { class: 'note admin-hint' }, 'F10 — открыть/закрыть. Полёт: WASD — движение по взгляду, Space — вверх, Ctrl/C — вниз, Shift — быстрее.')), { name: 'admin', cls: 'admin-panel' });
    draw();
  }

  toggleRow(label, key, desc, after) {
    const b = h('button', { class: 'btn admin-toggle' + (this[key] ? ' on' : ''), onclick: () => { this[key] = !this[key]; after?.(this[key]); b.classList.toggle('on', this[key]); b.textContent = this[key] ? 'ВКЛ' : 'ВЫКЛ'; this.refreshBadge(); } }, this[key] ? 'ВКЛ' : 'ВЫКЛ');
    return h('div', { class: 'admin-row' }, h('div', {}, h('b', {}, label), h('div', { class: 'note' }, desc)), b);
  }

  tab_player(redraw) {
    const g = this.game;
    const speeds = h('div', { class: 'row' }, ...[1, 2, 4, 8].map((m) => h('button', { class: 'btn' + (this.speedMul === m ? ' primary' : ''), onclick: () => { this.speedMul = m; this.refreshBadge(); redraw(); } }, '×' + m)));
    return h('div', {},
      this.toggleRow('Полёт', 'fly', 'Свободный полёт сквозь стены и пол', (on) => { if (!on) { g.player.body.vel.set(0, 0, 0); } }),
      this.toggleRow('Бессмертие', 'god', 'Урон, падения и существо не убивают', (on) => (g.godMode = on)),
      this.toggleRow('Бесконечные силы', 'infinite', 'Выносливость, заряд фонаря, голод и жажда всегда полные'),
      this.toggleRow('Невидимость', 'invisible', 'Существо не замечает вас и не охотится', (on) => { g.flags.echo_disabled = on; g.story.applyEchoConfig(); if (on) g.ai.toDormant(true); }),
      h('div', { class: 'admin-row' }, h('div', {}, h('b', {}, 'Скорость'), h('div', { class: 'note' }, 'Ходьба и полёт')), speeds),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => { g.player.health = 100; g.player.stamina = 100; g.survival && Object.assign(g.survival, { hunger: 100, thirst: 100 }); g.ui.notify('Здоровье и силы восстановлены'); } }, 'Вылечить'),
        h('button', { class: 'btn', onclick: () => { g.flashlight.battery = 100; g.ui.notify('Фонарь заряжен'); } }, 'Зарядить фонарь'))
    );
  }

  tab_items() {
    const g = this.game;
    const wrap = h('div', {});
    wrap.append(h('div', { class: 'row' },
      h('button', { class: 'btn primary', onclick: () => { for (const id of Object.keys(ITEMS)) g.inventory.add(id, ITEMS[id].stack ? 3 : 1, true); g.ui.notify('Выданы все предметы'); } }, 'Выдать всё'),
      h('span', { class: 'note' }, 'Клик — в инвентарь, «на пол» — появится перед вами')));
    const byCat = {};
    for (const [id, d] of Object.entries(ITEMS)) (byCat[d.cat] ||= []).push([id, d]);
    for (const [cat, list] of Object.entries(byCat)) {
      wrap.append(h('h4', { class: 'admin-cat' }, CATEGORY_NAMES[cat] || cat));
      const grid = h('div', { class: 'admin-grid' });
      for (const [id, d] of list) {
        grid.append(h('div', { class: 'admin-item' },
          h('button', { class: 'btn', title: d.desc, onclick: () => { g.inventory.add(id, 1); } }, d.name),
          h('button', { class: 'btn small', title: 'Положить на пол перед собой', onclick: () => this.spawnWorld(id) }, 'на пол')));
      }
      wrap.append(grid);
    }
    return wrap;
  }

  spawnWorld(id) {
    const g = this.game;
    const zone = g.streaming.current;
    if (!zone) return g.ui.notify('Нет текущей зоны');
    const cam = g.scene.camera;
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).setY(0).normalize();
    const p = g.player.pos.clone().addScaledVector(f, 1.0).setY(g.player.pos.y + 1.0);
    const t = new Throwable(g, { id: zone.id, group: zone.group }, { kind: id, pos: p });
    zone.entities.push(t);
    t.release(p, new THREE.Vector3(0, 0.5, 0));
    g.ui.notify(`${ITEMS[id].name} — на полу`);
  }

  tab_chapters() {
    const g = this.game;
    const wrap = h('div', {}, h('p', { class: 'note' }, 'Перенос в начало главы. Выдаются ключевые предметы предыдущих глав.'));
    for (const [n, c] of Object.entries(CHAPTERS)) {
      wrap.append(h('div', { class: 'admin-row' }, h('div', {}, h('b', {}, c.title), h('div', { class: 'note' }, 'Зоны: ' + ZONE_SETS[n].join(', '))),
        h('button', { class: 'btn' + (+n === g.story.chapter ? ' primary' : ''), onclick: () => this.jumpChapter(+n) }, 'Перейти')));
    }
    return wrap;
  }

  async jumpChapter(n) {
    const g = this.game;
    const st = CHAPTER_START[n];
    g.ui.closeModal();
    for (const id of st.items) if (!g.inventory.has(id)) g.inventory.add(id, 1, true);
    for (const f of st.flags || []) g.flags[f] = true;
    g.story.chapter = n;
    await g.story.travel(ZONE_SETS[n], st.spawn, { cut: true, hold: 300 });
    await g.story.setChapter(n);
    g.objectives.active = [];
    if (st.obj) g.objectives.add(st.obj);
    g.ui.updateObjectiveHUD();
  }

  tab_tp(redraw) {
    const g = this.game;
    const wrap = h('div', {});
    const p = g.player.pos;
    wrap.append(h('div', { class: 'row' },
      h('button', { class: 'btn primary', onclick: () => { this.mark = { pos: p.clone(), yaw: g.player.yaw }; g.ui.notify('Точка запомнена'); redraw(); } }, 'Запомнить точку'),
      h('button', { class: 'btn', disabled: !this.mark, onclick: () => { if (this.mark) this.teleport(this.mark.pos, this.mark.yaw); } }, 'Вернуться к точке'),
      h('button', { class: 'btn', onclick: () => { const c = g.scene.camera; const f = new THREE.Vector3(0, 0, -1).applyQuaternion(c.quaternion); const hit = g.physics.raycast(c.position.x, c.position.y, c.position.z, f.x, f.y, f.z, 60); const q = c.position.clone().addScaledVector(f, hit ? Math.max(0, hit.dist - 0.6) : 10); q.y -= 1.6; this.teleport(q, g.player.yaw); } }, 'Прыжок по взгляду')));
    wrap.append(h('h4', { class: 'admin-cat' }, 'Точки загруженных зон'));
    const grid = h('div', { class: 'admin-grid' });
    for (const z of g.streaming.zones.values()) {
      for (const [name, v] of Object.entries(z.anchors || {})) {
        if (name.endsWith('_yaw')) continue;
        grid.append(h('button', { class: 'btn', onclick: () => this.teleport(v.clone(), z.anchors[name + '_yaw']?.x ?? g.player.yaw) }, `${z.id}: ${name}`));
      }
    }
    wrap.append(grid);
    return wrap;
  }

  teleport(pos, yaw) {
    const g = this.game;
    g.ui.closeModal();
    g.player.spawn(pos, yaw);
    g.streaming.update(0);
  }

  tab_echo() {
    const g = this.game, ai = g.ai;
    const near = () => { const f = new THREE.Vector3(-Math.sin(g.player.yaw), 0, -Math.cos(g.player.yaw)); return g.player.pos.clone().addScaledVector(f, 6); };
    return h('div', {},
      h('p', { class: 'note' }, `Состояние: ${ai.state || '—'}`),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => { this.invisible = false; g.flags.echo_disabled = false; g.story.applyEchoConfig(); ai.spawnAt(near()); g.ui.closeModal(); } }, 'Появиться рядом'),
        h('button', { class: 'btn', onclick: () => { this.invisible = false; g.flags.echo_disabled = false; g.story.applyEchoConfig(); if (ai.state === 'dormant') ai.spawnAt(near()); ai.forceChase(g.player.pos.clone()); g.ui.closeModal(); } }, 'Преследовать меня'),
        h('button', { class: 'btn', onclick: () => { ai.toDormant(true); g.ui.notify('Существо исчезло'); } }, 'Убрать')),
      this.toggleRow('Отключить существо', 'invisible', 'То же, что невидимость: не появляется и не охотится', (on) => { g.flags.echo_disabled = on; g.story.applyEchoConfig(); if (on) ai.toDormant(true); })
    );
  }

  tab_world() {
    const g = this.game;
    return h('div', {},
      this.toggleRow('Яркий свет', 'bright', 'Видно всё даже в темноте', (on) => this.setBright(on)),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => { for (const f of g.lighting.fixtures) f.state = 'on'; g.ui.notify('Свет включён везде'); } }, 'Включить все лампы'),
        h('button', { class: 'btn', onclick: () => {
          let n = 0;
          for (const d of g.doors.values()) { d.unlocked = true; g.state.doors[d.id] = { ...(g.state.doors[d.id] || {}), unlocked: true }; try { d.open('admin'); n++; } catch {} }
          g.ui.notify(`Открыто дверей: ${n}`);
        } }, 'Открыть все двери'),
        h('button', { class: 'btn', onclick: () => { if (g.saveTo('quick', 'quick')) g.ui.saveIndicator('Сохранено'); } }, 'Быстрое сохранение'))
    );
  }

  setBright(on) {
    const g = this.game, L = g.lighting, fx = g.scene.fx;
    if (on) {
      this._hemi = L.hemi?.intensity;
      this._fog = g.scene.fogTarget?.density;
      this._bExp = null;
    } else {
      if (L.hemi && this._hemi != null) L.hemi.intensity = this._hemi;
      if (fx && this._bExp != null && fx.baseExposure === this._bExp) fx.baseExposure = this._bBase;
      if (g.scene.fogTarget && this._fog != null) g.scene.fogTarget.density = this._fog;
      this._bExp = null;
    }
  }
  /** Яркий свет держим каждый кадр (настройки и смена зон его не сбрасывают). */
  keepBright() {
    const g = this.game, L = g.lighting, fx = g.scene.fx;
    if (L.hemi) L.hemi.intensity = Math.max(2.5, (this._hemi || 0.1) * 30);
    if (fx && fx.baseExposure !== this._bExp) { this._bBase = fx.baseExposure; this._bExp = fx.baseExposure * 2.2; fx.baseExposure = this._bExp; }
    if (g.scene.fogTarget) g.scene.fogTarget.density = Math.min(g.scene.fogTarget.density, 0.008);
  }

  refreshBadge() {
    const on = [this.fly && 'ПОЛЁТ', this.god && 'БЕССМЕРТИЕ', this.infinite && 'СИЛЫ ∞', this.invisible && 'НЕВИДИМОСТЬ', this.bright && 'СВЕТ', this.speedMul > 1 && 'СКОРОСТЬ ×' + this.speedMul].filter(Boolean);
    this.badge.textContent = on.length ? 'ADMIN · ' + on.join(' · ') : '';
    this.badge.style.display = on.length && this.game.mode === 'game' ? 'block' : 'none';
  }

  /** Каждый кадр из GameEngine.update. */
  update() {
    const g = this.game;
    if (this.infinite) {
      g.player.stamina = 100;
      g.player.staminaLock = false;
      if (g.flashlight) g.flashlight.battery = 100;
      if (g.survival) { g.survival.hunger = 100; g.survival.thirst = 100; }
    }
    if (this.god && g.player.health < 100) g.player.health = 100;
    if (this.bright) this.keepBright();
    const show = !!this.badge.textContent && g.mode === 'game';
    if ((this.badge.style.display === 'block') !== show) this.badge.style.display = show ? 'block' : 'none';
  }
}
