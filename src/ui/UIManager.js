// Интерфейс: заставка, главное меню, пауза, настройки, сохранения, HUD, журнал, инвентарь,
// документы, выбор реплик, загрузка, смерть, титры. Всё на DOM поверх WebGL.
import * as THREE from 'three';
import { el, formatTime, clamp } from '../core/utils.js';
import { ACTION_LABELS, codeLabel } from '../core/Input.js';
import { ITEMS } from '../data/items.js';
import { HOTBAR } from '../systems/InventorySystem.js';
import { MANUAL_SLOTS } from '../systems/SaveManager.js';

const DEATH_TIPS = {
  echo: [
    'Оно слышит бег. Присядьте — шаги станут почти беззвучными.',
    'Свет фонаря видно издалека. Если слышите щелчки — выключите его и замрите.',
    'Шкафы и шкафчики — укрытие. Внутри задержите дыхание, когда оно рядом.',
    'Бросьте бутылку или банку подальше: существо пойдёт на звук.',
    'Выглядывайте из-за угла (наклон — Q и R), прежде чем выходить в коридор.',
    'Тяжёлое дыхание и треск ламп значат, что оно близко. Не бегите навстречу.',
    'В погоне не прячьтесь у него на глазах — сначала оторвитесь за поворотом.'
  ],
  fall: ['Смотрите под ноги на мостках и лестницах — присядьте у края.', 'Падение с большой высоты смертельно. Ищите лестницы и обход.'],
  drown: ['Следите за кислородом под водой — голубая полоса внизу экрана.', 'Ищите воздушные карманы под потолком затопленных отсеков.'],
  gas: ['В заражённых отсеках не бегите — дыхание сбивается и воздух кончается быстрее.', 'Газ уйдёт, если запустить вентиляцию этого участка. Ищите способ её включить.']
};
import { DOCUMENTS, RECORDINGS } from '../data/documents.js';
import { OBJECTIVES, CHARACTERS, CHAPTERS } from '../data/story.js';
import { makeItemModel } from '../entities/ItemModels.js';
import { ZONES } from '../world/zones/index.js';
import { parseGrid } from '../world/gridParse.js';
import { ttsAvailable } from '../systems/audio/VoiceSynth.js';

export class UIManager {
  constructor(game, root) {
    this.game = game;
    this.root = root;
    this.t = (k) => game.t(k);
    this.modal = null;
    this.screens = {};
    this.buildHUD();
    this.buildScreens();
    this.mapCache = {};
  }

  // ======================= HUD =======================
  buildHUD() {
    const h = (this.hud = el('div', { class: 'hud' }));
    this.cross = el('div', { class: 'crosshair' });
    this.promptEl = el('div', { class: 'prompt' });
    this.hold = el('div', { class: 'holdbar' }, el('i'));
    this.batt = el('div', { class: 'battery' }, el('span', {}, 'ФОНАРЬ'), el('div', { class: 'cells' }, ...Array.from({ length: 6 }, () => el('i'))));
    this.stam = el('div', { class: 'stamina' }, el('i'));
    // голод и жажда
    const meter = (label) => el('div', { class: 'svmeter' }, el('span', {}, label), el('div', { class: 'cells' }, ...Array.from({ length: 6 }, () => el('i'))));
    this.food = meter('ЕДА');
    this.water = meter('ВОДА');
    this.survival = el('div', { class: 'survival' }, this.food, this.water);
    this.oxy = el('div', { class: 'oxygen' }, el('i'));
    this.obj = el('div', { class: 'objective' }, el('div', { class: 't' }), el('div', { class: 's' }));
    this.notifs = el('div', { class: 'notifs' });
    this.toast = el('div', { class: 'bigtoast' }, el('div', { class: 'k' }), el('div', { class: 'v' }));
    this.toast.style.opacity = 0;
    this.zoneT = el('div', { class: 'zonetitle' });
    this.hiddenOv = el('div', { class: 'hidden-overlay' }, el('div', { class: 'h' }));
    this.choiceBox = el('div', { class: 'choice interactive' });
    this.clickPlay = el('div', { class: 'clicktoplay' }, this.t('hud.clickToPlay'));
    this.clickPlay.addEventListener('click', () => this.game.lockPointer());
    this.endText = el('div', { class: 'endtext' });
    this.letterbox = el('div', { class: 'letterbox' }, el('i'), el('i'));
    this.root.appendChild(this.letterbox);
    this.keyHint = el('div', { class: 'keyhint' });
    this.pickBox = el('div', { class: 'pickbox' });
    this.scareFlash = el('div', { class: 'scareflash' });
    // нижняя панель предметов (как хотбар в Minecraft): 9 ячеек, 1–9 / колесо — что в руке
    this.hotbar = el('div', { class: 'hotbar' });
    this.hbName = el('div', { class: 'hb-name' });
    h.append(this.hotbar, this.hbName);
    h.append(this.scareFlash, this.pickBox, this.keyHint, this.hiddenOv, this.cross, this.promptEl, this.hold, this.batt, this.survival, this.stam, this.oxy, this.obj, this.notifs, this.toast, this.zoneT, this.choiceBox, this.endText);
    this.root.appendChild(h);
    this.root.appendChild(this.clickPlay);
    this.hud.style.display = 'none';
  }

  showHUD(v) {
    this.hud.style.display = v ? '' : 'none';
  }

  updateHUD(dt) {
    const g = this.game;
    const fl = g.flashlight;
    const cells = this.batt.querySelectorAll('i');
    const n = Math.ceil(fl.battery / (100 / 6));
    cells.forEach((c, i) => c.classList.toggle('on', i < n));
    this.batt.classList.toggle('low', fl.battery < 20);
    this.batt.style.display = fl.available ? '' : 'none';
    this.batt.style.opacity = fl.on || fl.battery < 25 ? 0.9 : 0.35;
    const pw = ['СЛАБЫЙ', '', 'СИЛЬНЫЙ'][g.hand?.power ?? 1];
    const lbl = this.batt.firstChild;
    const txt = 'ФОНАРЬ' + (pw ? ' · ' + pw : '');
    if (lbl.textContent !== txt) lbl.textContent = txt;
    const p = g.player;
    if (!this._hintT || (this._hintT -= dt) <= 0) {
      this._hintT = 1;
      const k = (a) => g.input.keyLabel(a);
      const b = g.input.bindings;
      const two = (a) => (b[a] || []).filter(Boolean).map((c) => codeLabel(c)).join('/');
      this.keyHint.textContent = `Колесо/1-9 предмет в руке · ЛКМ использовать · ${k('flashlight')} фонарь · ПКМ мощность · ${k('battery')} батарея · ${two('inventory')} инвентарь · ${k('journal')} журнал · F1 помощь`;
    }
    this.updateHotbar();
    this.hotbar.style.opacity = p.cine || p.mode === 'hidden' ? 0 : 1;
    this.stam.style.opacity = p.stamina < 99 ? 0.8 : 0;
    const sv = g.survival;
    if (sv) {
      for (const [elm, v] of [[this.food, sv.hunger], [this.water, sv.thirst]]) {
        const n = Math.ceil(v / (100 / 6));
        elm.querySelectorAll('i').forEach((c, i) => c.classList.toggle('on', i < n));
        elm.classList.toggle('low', v < 25);
      }
      this.survival.style.opacity = sv.hunger < 40 || sv.thirst < 40 ? 0.9 : 0.4;
      this.survival.classList.toggle('poison', sv.poison > 0.15);
    }
    this.stam.firstChild.style.width = p.stamina + '%';
    this.oxy.style.display = p.mode === 'swim' && p.oxygen < 99 ? 'block' : 'none';
    this.oxy.firstChild.style.width = p.oxygen + '%';
    const hidden = p.mode === 'hidden';
    this.hiddenOv.style.display = hidden ? 'block' : 'none';
    if (hidden) this.hiddenOv.firstChild.textContent = this.t('hud.hidden').replace('[E]', `[${g.input.keyLabel('interact')}]`);
    // цель — видна некоторое время после изменения
    this.objT = (this.objT || 0) - dt;
    this.obj.style.opacity = this.objT > 0 ? 1 : 0.5;
  }

  setPrompt(text) {
    if (this._prompt === text) return;
    this._prompt = text;
    this.promptEl.textContent = text || '';
    this.cross.classList.toggle('active', !!text);
  }
  setHandHint(id) {
    if (!id) return;
    const it = this.game.inventory.items.find((i) => i.id === id);
    this.hbName.textContent = (ITEMS[id]?.name || id) + (it?.n > 1 ? ' ×' + it.n : '');
    this.hbName.style.transition = 'none';
    this.hbName.style.opacity = 1;
    clearTimeout(this._hbT);
    this._hbT = setTimeout(() => {
      this.hbName.style.transition = 'opacity .8s';
      this.hbName.style.opacity = 0;
    }, 1800);
  }

  /** Ячейка панели: иконка предмета, количество, номер клавиши. */
  slotEl(it, n, sel, onclick) {
    const def = it && ITEMS[it.id];
    const ic = def && this.itemIcon(it.id);
    return el('div', { class: 'hb-slot' + (sel ? ' sel' : '') + (def ? '' : ' empty'), title: def ? def.name : '', onclick },
      el('span', { class: 'hb-k' }, String(n)),
      def ? (ic ? el('img', { src: ic, draggable: 'false' }) : el('span', { class: 'hb-txt' }, def.name)) : null,
      it?.n > 1 ? el('span', { class: 'hb-n' }, String(it.n)) : null);
  }
  updateHotbar() {
    const g = this.game;
    const items = g.inventory.items;
    const page = g.hand.page();
    const sig = items.map((i) => i.id + ':' + i.n).join(',') + '|' + g.hand.equipped + '|' + page;
    if (sig === this._hbSig) return;
    this._hbSig = sig;
    this.hotbar.innerHTML = '';
    for (let k = 0; k < HOTBAR; k++) {
      const it = items[page * HOTBAR + k];
      this.hotbar.appendChild(this.slotEl(it, k + 1, it && it.id === g.hand.equipped));
    }
    const pages = Math.ceil(items.length / HOTBAR);
    if (pages > 1) this.hotbar.appendChild(el('div', { class: 'hb-page' }, `${page + 1}/${pages}`));
  }
  setHoldProgress(p) {
    this.hold.style.display = p > 0 ? 'block' : 'none';
    this.hold.firstChild.style.width = clamp(p, 0, 1) * 100 + '%';
  }

  notify(text, dur = 3.5) {
    if (!text) return;
    const n = el('div', { class: 'notif' }, text);
    this.notifs.appendChild(n);
    while (this.notifs.children.length > 4) this.notifs.firstChild.remove();
    setTimeout(() => {
      n.classList.add('out');
      setTimeout(() => n.remove(), 900);
    }, dur * 1000);
  }
  itemNotify(name) {
    this.notify(`${this.t('hud.itemAdded')}: ${name}`);
    const k = this.game.input.keyLabel('inventory');
    this.pickT = el('div', { class: 'pickup-toast' }, el('div', { class: 'k' }, 'ПОЛУЧЕНО'), el('div', { class: 'v' }, name), el('div', { class: 'h' }, `добавлено в панель внизу · 1–9 или колесо — взять в руку · [${k}] инвентарь`));
    this.updateHotbar();
    for (const s of this.hotbar.querySelectorAll('.hb-slot')) if (s.title === name) {
      s.classList.remove('new');
      void s.offsetWidth;
      s.classList.add('new');
    }
    this.pickBox.innerHTML = '';
    this.pickBox.appendChild(this.pickT);
    clearTimeout(this._pickTo);
    this._pickTo = setTimeout(() => (this.pickBox.innerHTML = ''), 3200);
  }
  objectiveNotify(k, v, done = false) {
    this.toast.classList.toggle('done', done);
    this.toast.querySelector('.k').textContent = k.toUpperCase();
    this.toast.querySelector('.v').textContent = v;
    this.toast.style.transition = 'opacity .6s';
    this.toast.style.opacity = 1;
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => (this.toast.style.opacity = 0), 3800);
  }
  updateObjectiveHUD(flash = false) {
    const c = this.game.objectives.current();
    this.obj.querySelector('.t').textContent = c ? c.title : '';
    this.obj.querySelector('.s').textContent = c?.task ? '▸ ' + c.task : '';
    this.objT = flash ? 6 : 8;
  }
  zoneTitle(name) {
    if (!this.game.running) return;
    this.zoneT.textContent = name;
    this.zoneT.style.opacity = 1;
    clearTimeout(this._zt);
    this._zt = setTimeout(() => (this.zoneT.style.opacity = 0), 3500);
  }

  showChoice(options) {
    return new Promise((resolve) => {
      const box = this.choiceBox;
      box.innerHTML = '';
      box.style.display = 'flex';
      const done = (i) => {
        box.style.display = 'none';
        box.innerHTML = '';
        off();
        this.game.audio.play('uiClick', { bus: 'ui' });
        resolve(i);
      };
      options.forEach((o, i) => box.appendChild(el('button', { onclick: () => done(i) }, el('b', {}, String(i + 1)), o)));
      const off = this.game.events.on('key', (code) => {
        const m = /^(Digit|Numpad)(\d)$/.exec(code);
        if (m) {
          const i = +m[2] - 1;
          if (i >= 0 && i < options.length) done(i);
        }
      });
      this._choiceOff = () => {
        off();
        resolve(0);
      };
    });
  }
  hideChoice() {
    this.choiceBox.style.display = 'none';
    this._choiceOff?.();
    this._choiceOff = null;
  }

  // ======================= Экраны =======================
  screen(name, ...children) {
    const s = el('div', { class: `screen ${name}` }, ...children);
    this.root.appendChild(s);
    this.screens[name] = s;
    return s;
  }
  show(name, v = true) {
    const s = this.screens[name];
    if (!s) return;
    s.classList.toggle('show', v);
    if (v) s.classList.add('fade-in');
  }
  hideAll() {
    for (const s of Object.values(this.screens)) s.classList.remove('show');
  }

  buildScreens() {
    this.screen('splash', el('div', { class: 'logo' }, 'ABYSSAL'), el('div', { class: 'sub' }, 'BELOW THE SILENCE'),
      el('div', { class: 'press' }, this.t('menu.press')), el('div', { class: 'hp' }, this.t('menu.headphones')));
    this.screen('menu');
    this.screen('pause');
    this.screen('loading', el('div', { class: 'zn' }), el('div', { class: 'ph' }), el('div', { class: 'bar' }, el('i')), el('div', { class: 'lbl' }));
    this.screen('death');
    this.screen('credits');
    this.screen('modal');
    this.screens.modal.classList.add('modal');
    this.screens.pause.classList.add('modal');
    this.screens.splash.classList.add('splash');
    this.screens.menu.classList.add('menu');
    this.screens.loading.classList.add('loading');
    this.screens.death.classList.add('death');
    this.screens.credits.classList.add('credits');
  }

  retranslate() {
    if (this.screens.menu.classList.contains('show')) this.showMainMenu();
    this.clickPlay.textContent = this.t('hud.clickToPlay');
  }

  // ---------- Главное меню ----------
  showMainMenu() {
    const g = this.game;
    const s = this.screens.menu;
    s.innerHTML = '';
    const latest = g.save.latest();
    const b = (key, fn, dis = false) => {
      const btn = el('button', { class: 'mbtn', onclick: () => { g.audio.play('uiClick', { bus: 'ui' }); fn(); }, onmouseenter: () => g.audio.play('uiHover', { bus: 'ui', volume: 0.5 }) }, this.t(key));
      btn.disabled = dis;
      return btn;
    };
    s.append(
      el('div', { class: 'title' }, el('h1', {}, 'ABYSSAL'), el('h2', {}, 'BELOW THE SILENCE')),
      el('nav', {},
        b('menu.continue', () => g.loadSlot(latest.slot), !latest),
        latest ? el('div', { class: 'contsub' }, [CHAPTERS[latest.summary?.chapter]?.title, latest.summary?.zoneName, this.ago(latest.time)].filter(Boolean).join('  ·  ')) : null,
        b('menu.new', () => this.showNewGame()),
        b('menu.load', () => this.showLoad()),
        b('menu.settings', () => this.showSettings()),
        b('menu.extras', () => this.showExtras()),
        b('menu.credits', () => this.showCredits(null)),
        b('menu.exit', () => (window.native ? window.native.quit() : this.message(this.t('menu.exit'), this.t('menu.exitNote'))))
      ),
      el('div', { class: 'ver' }, 'NADIR-9 // v1.2.0 // three.js')
    );
    this.hideAll();
    this.show('menu');
  }

  modalPanel(title, content, opts = {}) {
    const m = this.screens.modal;
    m.innerHTML = '';
    const p = el('div', { class: 'panel interactive ' + (opts.cls || '') },
      title ? el('h3', {}, title) : null,
      el('button', { class: 'close', onclick: () => this.closeModal() }, '✕'),
      content);
    m.appendChild(p);
    m.classList.add('show');
    this.modal = opts.name || 'panel';
    this.onModalClose = opts.onClose;
    return p;
  }
  closeModal() {
    const m = this.screens.modal;
    if (!m.classList.contains('show')) return;
    m.classList.remove('show');
    m.innerHTML = '';
    this.inspectStop?.();
    const cb = this.onModalClose;
    this.onModalClose = null;
    this.modal = null;
    cb?.();
    if (this.game.running && !this.screens.pause.classList.contains('show')) this.game.resumeFromUI();
  }
  get modalOpen() {
    return this.screens.modal.classList.contains('show');
  }

  message(title, text) {
    this.modalPanel(title, el('div', {}, el('p', { class: 'note', style: { fontSize: '16px' } }, text), el('div', { class: 'row' }, el('button', { class: 'btn', onclick: () => this.closeModal() }, 'OK'))));
  }

  showNewGame() {
    const g = this.game;
    let diff = g.settings.data.difficulty || 'normal';
    const wrap = el('div', { style: { width: '560px' } });
    const draw = () => {
      wrap.innerHTML = '';
      for (const d of ['easy', 'normal', 'hard']) {
        wrap.appendChild(el('div', { class: 'slot' + (d === diff ? ' sel' : ''), style: { borderColor: d === diff ? '#9fd3c7' : '' }, onclick: () => { diff = d; draw(); } },
          el('div', {}, el('div', {}, this.t('diff.' + d)), el('div', { class: 'meta' }, this.t('diff.' + d + '.d')))));
      }
      wrap.appendChild(el('div', { class: 'row', style: { marginTop: '16px', justifyContent: 'flex-end' } },
        el('button', { class: 'btn', onclick: () => this.closeModal() }, this.t('menu.back')),
        el('button', { class: 'btn primary', onclick: () => {
          g.settings.set('difficulty', diff);
          this.closeModal();
          if (g.settings.data.calibrated) g.newGame(diff);
          else this.showCalibration(() => g.newGame(diff));
        } }, this.t('menu.start'))));
    };
    draw();
    this.modalPanel(this.t('menu.difficulty'), wrap);
  }

  /** Индикатор сохранения в углу экрана (не мешает игре, в отличие от уведомлений). */
  saveIndicator(text) {
    if (!this.saveInd) {
      this.saveInd = el('div', { class: 'saveind' }, el('i'), el('span'));
      this.root.appendChild(this.saveInd);
    }
    this.saveInd.lastChild.textContent = text || this.t('save.auto');
    this.saveInd.classList.remove('show');
    void this.saveInd.offsetWidth;
    this.saveInd.classList.add('show');
  }

  slotLabel(slot) {
    if (slot === 'quick') return this.t('load.quick');
    if (slot.startsWith('auto')) return this.t('load.auto') + (slot === 'auto' ? '' : ' · ' + this.t(slot === 'auto2' ? 'load.prev' : 'load.older'));
    return `${this.t('load.slot')} ${slot.slice(-1)}`;
  }

  /** Карточка сохранения: миниатюра, глава, место, цель, время, сложность, здоровье. */
  saveCard(s, { onclick, onDelete, title } = {}) {
    const g = this.game;
    const label = title || this.slotLabel(s.slot);
    if (s.empty || !s.valid) {
      return el('div', { class: 'scard empty' + (s.empty ? '' : ' bad') + (onclick ? '' : ' off'), onclick },
        el('div', { class: 'sthumb' }, s.empty ? '' : '⚠'),
        el('div', { class: 'sbody' }, el('div', { class: 'st' }, label), el('div', { class: 'meta' }, this.t(s.empty ? (onclick ? 'save.newHere' : 'load.empty') : 'load.corrupt'))),
        onDelete && !s.empty ? el('button', { class: 'sdel', title: this.t('save.delete'), onclick: (e) => { e.stopPropagation(); onDelete(); } }, '✕') : null);
    }
    const sm = s.summary || {};
    const th = g.save.thumb(s.slot);
    const ago = s.time ? this.ago(s.time) : '';
    const diff = sm.difficulty ? this.t('diff.' + sm.difficulty) : '';
    return el('div', { class: 'scard', onclick },
      el('div', { class: 'sthumb' }, th ? el('img', { src: th, draggable: 'false' }) : el('span', {}, CHAPTERS[sm.chapter]?.short || '')),
      el('div', { class: 'sbody' },
        el('div', { class: 'st' }, label, el('span', { class: 'sch' }, CHAPTERS[sm.chapter]?.title || '')),
        el('div', { class: 'meta' }, [sm.zoneName, sm.objective].filter(Boolean).join(' · ')),
        el('div', { class: 'meta sm' },
          [new Date(s.time).toLocaleString(), ago, '⏱ ' + formatTime(sm.playtime || 0), diff, sm.health != null ? '♥ ' + sm.health + '%' : '', s.restorable ? this.t('load.fromBak') : ''].filter(Boolean).join('  ·  '))),
      onDelete ? el('button', { class: 'sdel', title: this.t('save.delete'), onclick: (e) => { e.stopPropagation(); onDelete(); } }, '✕') : null);
  }

  ago(t) {
    const m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return this.t('time.now');
    if (m < 60) return this.t('time.min').replace('{n}', m);
    const h = Math.round(m / 60);
    if (h < 48) return this.t('time.h').replace('{n}', h);
    return this.t('time.d').replace('{n}', Math.round(h / 24));
  }

  /** Маленькое подтверждение внутри окна. */
  confirmBox(text, yes, no) {
    return el('div', { class: 'sconfirm' }, el('div', {}, text),
      el('div', { class: 'row' }, el('button', { class: 'btn', onclick: no }, this.t('menu.back')), el('button', { class: 'btn primary', onclick: yes }, 'OK')));
  }

  /** Настройка яркости: левый знак должен быть едва виден. */
  showCalibration(done) {
    const g = this.game;
    const marks = el('div', { class: 'calib' },
      el('div', { style: { color: '#0d0d0d' } }, '◈'), el('div', { style: { color: '#1d1d1d' } }, '◈'), el('div', { style: { color: '#3a3a3a' } }, '◈'));
    const apply = () => (marks.style.filter = `brightness(${(0.85 + (g.settings.data.brightness - 1) * 0.6) / 0.85})`);
    const val = el('span', { class: 'meta' });
    const inp = el('input', { type: 'range', min: 0.6, max: 1.6, step: 0.05, value: g.settings.data.brightness, style: { width: '100%' },
      oninput: (e) => { g.settings.set('brightness', +e.target.value); val.textContent = Math.round(+e.target.value * 100) + '%'; apply(); } });
    val.textContent = Math.round(g.settings.data.brightness * 100) + '%';
    apply();
    const finish = () => {
      g.settings.set('calibrated', true);
      this.onModalClose = null;
      this.closeModal();
      done();
    };
    this.modalPanel('Яркость', el('div', { style: { width: 'min(560px, 86vw)' } },
      el('p', { class: 'note', style: { fontSize: '15px' } }, 'Игра задумана тёмной. Двигайте ползунок, пока левый знак не станет едва различим, а правый — хорошо виден.'),
      marks, el('div', { class: 'row', style: { alignItems: 'center', gap: '12px' } }, inp, val),
      el('div', { class: 'note' }, 'Яркость можно изменить позже в настройках.'),
      el('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '12px' } }, el('button', { class: 'btn primary', onclick: finish }, 'Готово'))),
      { onClose: () => { g.settings.set('calibrated', true); done(); } });
  }

  showLoad(fromPause = false) {
    const g = this.game;
    const wrap = el('div', { class: 'saves' });
    const draw = () => {
      wrap.innerHTML = '';
      const all = g.save.list();
      const group = (key, items) => {
        if (!items.length) return;
        wrap.appendChild(el('div', { class: 'sgroup' }, this.t(key)));
        for (const s of items) {
          wrap.appendChild(this.saveCard(s, {
            onclick: s.valid ? () => { this.onModalClose = null; this.closeModal(); g.loadSlot(s.slot); } : null,
            onDelete: s.empty ? null : () => ask(s)
          }));
        }
      };
      const used = all.filter((s) => !s.empty);
      if (!used.length) wrap.appendChild(el('div', { class: 'note' }, this.t('load.none')));
      group('load.groupAuto', used.filter((s) => s.slot === 'quick' || s.slot.startsWith('auto')));
      group('load.groupManual', used.filter((s) => s.slot.startsWith('slot')));
    };
    const ask = (s) => {
      wrap.innerHTML = '';
      wrap.appendChild(this.saveCard(s));
      wrap.appendChild(this.confirmBox(this.t('save.confirmDelete'), () => { g.save.remove(s.slot); draw(); }, draw));
    };
    draw();
    this.modalPanel(this.t('load.title'), wrap, { cls: 'savepanel', onClose: fromPause ? () => this.showPause() : null });
  }

  showSaveSlots() {
    const g = this.game;
    const wrap = el('div', { class: 'saves' });
    const thumb = g.captureThumb();
    const doSave = (slot) => {
      const d = g.serialize();
      if (g.save.write(slot, d, { kind: 'manual', thumb })) {
        this.closeModal();
        this.saveIndicator(this.t('save.done'));
      }
    };
    const draw = () => {
      wrap.innerHTML = '';
      wrap.appendChild(el('div', { class: 'note' }, this.t('save.pick')));
      for (const s of g.save.list(MANUAL_SLOTS)) {
        wrap.appendChild(this.saveCard(s, {
          onclick: () => (s.empty || !s.valid ? doSave(s.slot) : ask(s)),
          onDelete: s.empty ? null : () => askDel(s)
        }));
      }
    };
    const ask = (s) => {
      wrap.innerHTML = '';
      wrap.appendChild(this.saveCard(s));
      wrap.appendChild(this.confirmBox(this.t('save.confirmOverwrite'), () => doSave(s.slot), draw));
    };
    const askDel = (s) => {
      wrap.innerHTML = '';
      wrap.appendChild(this.saveCard(s));
      wrap.appendChild(this.confirmBox(this.t('save.confirmDelete'), () => { g.save.remove(s.slot); draw(); }, draw));
    };
    draw();
    this.modalPanel(this.t('save.title'), wrap, { cls: 'savepanel' });
  }

  // ---------- Управление (обучение) ----------
  showControls(onClose) {
    const g = this.game;
    const k = (a) => {
      const c = g.input.bindings[a] || [];
      return c.filter(Boolean).map(codeLabel).join(' / ');
    };
    const row = (keys, text) => el('div', { class: 'pz-row' }, el('b', { style: { color: '#9fd3c7', minWidth: '170px', fontFamily: 'Consolas, monospace' } }, keys), el('span', { style: { flex: 1 } }, text));
    const content = el('div', { style: { width: '700px' } },
      el('div', { class: 'note', style: { fontSize: '15px', color: '#cfc8b6' } }, 'Вы — Алексей Воронцов, спасатель. Цель всегда видна вверху справа (и во вкладке «Задачи» журнала). Исследуйте, читайте записки, решайте головоломки — и не шумите: существо слышит.'),
      row(['forward', 'left', 'back', 'right'].map((x) => g.input.keyLabel(x)).join(' '), 'Ходьба. Мышь — осмотреться (щёлкните по экрану, чтобы захватить мышь).'),
      row(k('run'), 'Бег — громко! Тратит выносливость.'),
      row(k('crouch'), 'Присесть — тихо и незаметно, пролезть в низкие лазы.'),
      row(k('interact'), 'Взаимодействие: взять, открыть, прочитать. Подсказка появляется в центре экрана, когда на объект можно навестись. Иногда кнопку нужно удерживать.'),
      row(k('flashlight'), 'Фонарь (также есть в инвентаре). Без него очень темно, но с ним существо видит вас издалека.'),
      row('ПКМ (фонарь)', 'Мощность фонаря: слабая — садится медленно, обычная, сильная — ярко, но батарея кончается за 3 минуты.'),
      row('ЛКМ (оружие)', 'Ломик, труба, пожарный топор: удар. Оглушает и отбрасывает существо на пару секунд — бегите. Мелких «отголосков» можно убить. Удар тратит выносливость.'),
      row('ЛКМ (еда/вода)', 'Съесть или выпить. Следите за полосками ЕДА и ВОДА. Вздутые банки и мутная вода могут отравить: рвота (громко!), галлюцинации.'),
      row(k('inventory'), 'Инвентарь: предметы, фонарь, батареи, аптечки, осмотр предметов.'),
      row(k('journal'), 'Журнал: задачи, документы, записи, схема комплекса, хронология.'),
      row(`${k('leanLeft')} / ${k('leanRight')}`, 'Выглянуть из-за угла.'),
      row('Колесо / 1–9', 'Ячейка нижней панели — что в руке. Всё подобранное сразу появляется в панели. Используется только из руки.'),
      row(k('use'), 'Использовать предмет в руке: фонарь — вкл/выкл, аптечка — лечение, батарея — зарядка. Бутылка/банка: щелчок — уронить, удержание — бросок (чем дольше, тем дальше).'),
      row('ПКМ', 'С фонарём в руке — мощность луча (слабая/обычная/сильная).'),
      row(k('battery'), 'С фонарём в руке — заменить батарею.'),
      row('1, 2', 'Выбор ответа в разговоре по рации.'),
      row('Esc', 'Пауза, сохранение (у терминалов связи), настройки.'),
      row('F1', 'Показать это окно снова.'),
      el('div', { class: 'note' }, 'Совет: если слышите щелчки и тяжёлые шаги — выключите фонарь, присядьте или спрячьтесь в шкаф. Бросьте бутылку подальше, чтобы увести существо.'),
      el('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '10px' } }, el('button', { class: 'btn primary', onclick: () => this.closeModal() }, 'Понятно'))
    );
    this.modalPanel('Как играть', content, { name: 'controls', onClose });
  }

  // ---------- Пауза ----------
  showPause() {
    const g = this.game;
    const s = this.screens.pause;
    s.innerHTML = '';
    const canSave = g.canManualSave();
    const b = (key, fn, dis) => {
      const x = el('button', { class: 'mbtn', onclick: () => { g.audio.play('uiClick', { bus: 'ui' }); fn(); } }, this.t(key));
      x.disabled = !!dis;
      return x;
    };
    s.appendChild(el('div', { class: 'panel interactive', style: { minWidth: '380px' } },
      el('h3', {}, this.t('menu.paused')),
      el('div', { class: 'note' }, `${CHAPTERS[g.story.chapter]?.title || ''}`),
      el('div', { class: 'note pinfo' }, [g.objectives.current()?.title, '⏱ ' + formatTime(g.playtime)].filter(Boolean).join('  ·  ')),
      el('div', { class: 'note pinfo' }, (() => { const l = g.save.latest(); return l ? this.t('save.last').replace('{t}', this.ago(l.time)) : ''; })()),
      el('nav', { style: { display: 'flex', flexDirection: 'column', gap: '2px' } },
        b('menu.resume', () => g.resume()),
        b('menu.journal', () => { s.classList.remove('show'); this.showJournal(true); }),
        el('button', { class: 'mbtn', onclick: () => { s.classList.remove('show'); this.showControls(() => this.showPause()); } }, 'Как играть'),
        b('menu.save', () => { s.classList.remove('show'); this.showSaveSlots(); this.onModalClose = () => this.showPause(); }, !canSave),
        b('menu.load', () => { s.classList.remove('show'); this.showLoad(true); }),
        b('menu.settings', () => { s.classList.remove('show'); this.showSettings(() => this.showPause()); }),
        b('menu.mainmenu', () => g.toMainMenu())
      ),
      canSave ? null : el('div', { class: 'note' }, this.t(g.difficulty.noManual ? 'save.noManual' : 'save.notHere')),
      el('div', { class: 'note' }, this.t(g.difficulty.saveAnywhere ? 'save.hintEasy' : 'save.hintAuto'))
    ));
    s.classList.add('show');
  }
  hidePause() {
    this.screens.pause.classList.remove('show');
  }

  // ---------- Настройки ----------
  showSettings(onClose) {
    const g = this.game;
    const S = g.settings;
    const body = el('div');
    const tabs = ['set.graphics', 'set.audio', 'set.controls', 'set.subs', 'set.access'];
    let cur = this._setTab || 'set.graphics';
    const tabBar = el('div', { class: 'tabs' });
    const row = (label, ctl) => el('div', { class: 'setrow' }, el('label', {}, label), el('div', { class: 'ctl' }, ctl));
    const range = (k, min, max, step, fmt = (v) => v) => {
      const val = el('span', { class: 'val' }, String(fmt(S.data[k])));
      const r = el('input', { type: 'range', min, max, step, value: S.data[k] });
      r.addEventListener('input', () => {
        S.set(k, parseFloat(r.value));
        val.textContent = fmt(parseFloat(r.value));
      });
      return [r, val];
    };
    const sel = (k, opts) => {
      const s = el('select', {}, ...opts.map(([v, l]) => el('option', { value: String(v), selected: String(S.data[k]) === String(v) }, l)));
      s.addEventListener('change', () => S.set(k, typeof S.data[k] === 'number' ? parseFloat(s.value) : s.value));
      return s;
    };
    const chk = (k) => {
      const s = el('select', {}, el('option', { value: '1', selected: !!S.data[k] }, this.t('on')), el('option', { value: '0', selected: !S.data[k] }, this.t('off')));
      s.addEventListener('change', () => S.set(k, s.value === '1'));
      return s;
    };
    const pct = (v) => Math.round(v * 100) + '%';
    const draw = () => {
      this._setTab = cur;
      tabBar.innerHTML = '';
      for (const t of tabs) tabBar.appendChild(el('button', { class: 'tab' + (t === cur ? ' on' : ''), onclick: () => { cur = t; draw(); } }, this.t(t)));
      body.innerHTML = '';
      if (cur === 'set.graphics') {
        body.append(
          row(this.t('set.quality'), sel('quality', [['low', this.t('q.low')], ['medium', this.t('q.medium')], ['high', this.t('q.high')], ['ultra', this.t('q.ultra')], ['cinematic', this.t('q.cinematic')]])),
          el('div', { class: 'note' }, 'Ультра: текстуры 1024, тени 4096, больше источников света. Кинематографическое: плюс объёмное затенение (AO), киноцветокоррекция и широкоэкранные полосы 2.39:1. Новые текстуры применяются после перезапуска игры.'),
          row(this.t('set.res'), range('resolutionScale', 0.5, 1, 0.05, pct)),
          row(this.t('set.fullscreen'), chk('fullscreen')),
          row(this.t('set.fps'), sel('fpsLimit', [[0, this.t('fps.0')], [30, '30'], [60, '60'], [120, '120'], [144, '144']])),
          row(this.t('set.fov'), range('fov', 60, 100, 1)),
          row(this.t('set.shadows'), sel('shadows', [['off', this.t('sh.off')], ['medium', this.t('sh.medium')], ['high', this.t('sh.high')]])),
          row(this.t('set.draw'), range('drawDistance', 40, 160, 1, (v) => v + ' м')),
          row(this.t('set.brightness'), range('brightness', 0.6, 1.6, 0.05, pct)),
          row(this.t('set.flash'), range('flashIntensity', 0.6, 2, 0.05, pct)),
          row(this.t('set.bloom'), chk('bloom')),
          row(this.t('set.grain'), chk('grain')),
          row(this.t('set.vignette'), chk('vignette')),
          row(this.t('set.particles'), chk('particles')),
          row(this.t('set.lang'), sel('language', [['ru', 'Русский'], ['en', 'English']]))
        );
      } else if (cur === 'set.audio') {
        body.append(
          row(this.t('set.master'), range('volMaster', 0, 1, 0.05, pct)),
          row(this.t('set.music'), range('volMusic', 0, 1, 0.05, pct)),
          row(this.t('set.ambience'), range('volAmbience', 0, 1, 0.05, pct)),
          row(this.t('set.sfx'), range('volSfx', 0, 1, 0.05, pct)),
          row(this.t('set.dialogue'), range('volDialogue', 0, 1, 0.05, pct)),
          row(this.t('set.captionsVol'), range('volCaptions', 0, 1, 0.05, pct)),
          row(this.t('set.voice'), sel('voiceMode', [['auto', this.t('voice.auto')], ['tts', this.t('voice.tts')], ['synth', this.t('voice.synth')], ['off', this.t('voice.off')]])),
          el('div', { class: 'note' }, ttsAvailable()
            ? 'Озвучка — синтетическая: синтез речи браузера или процедурный голос. Это не человеческая озвучка. Настоящие записи подключаются через public/audio/vo/manifest.json.'
            : 'Русский голос синтеза речи в браузере не найден — используется процедурный голос (интонация без слов) + субтитры.')
        );
      } else if (cur === 'set.controls') {
        body.append(
          row(this.t('set.sens'), range('sensitivity', 0.2, 3, 0.05, (v) => v.toFixed(2))),
          row(this.t('set.invert'), chk('invertY')),
          row(this.t('set.crouchToggle'), chk('crouchToggle')),
          el('h3', { style: { marginTop: '18px', fontSize: '16px' } }, this.t('set.keys'))
        );
        for (const action of Object.keys(ACTION_LABELS)) {
          const codes = g.input.bindings[action] || [];
          const btns = [0, 1].map((i) => {
            const bt = el('button', { class: 'keybtn' }, codeLabel(codes[i]) || '—');
            bt.onclick = () => {
              bt.classList.add('wait');
              bt.textContent = '…';
              g.input.captureNext((code) => {
                const b = structuredClone(g.input.bindings);
                if (code) {
                  for (const k of Object.keys(b)) b[k] = b[k].map((c) => (c === code ? null : c));
                  b[action][i] = code;
                }
                S.set('bindings', b);
                draw();
              });
            };
            return bt;
          });
          body.append(row(this.t(ACTION_LABELS[action]), el('span', {}, ...btns)));
        }
        body.append(el('div', { class: 'note' }, this.t('set.ctrlWarn')), el('button', { class: 'btn', onclick: () => { S.resetBindings(); draw(); } }, this.t('set.resetKeys')));
      } else if (cur === 'set.subs') {
        body.append(
          row(this.t('set.subsOn'), chk('subtitles')),
          row(this.t('set.subSize'), range('subSize', 0.7, 1.8, 0.05, pct)),
          row(this.t('set.subPos'), sel('subPosition', [['bottom', this.t('pos.bottom')], ['top', this.t('pos.top')]])),
          row(this.t('set.subBg'), range('subBg', 0, 1, 0.05, pct)),
          row(this.t('set.subNames'), chk('subNames')),
          row(this.t('set.subColors'), chk('subColors')),
          row(this.t('set.subAnim'), chk('subAnim')),
          row(this.t('set.soundCaptions'), chk('soundCaptions')),
          row(this.t('set.hoh'), chk('hohMode'))
        );
      } else {
        body.append(
          row(this.t('set.shake'), range('shake', 0, 1.5, 0.05, pct)),
          row(this.t('set.bob'), range('headBob', 0, 1.5, 0.05, pct)),
          row(this.t('set.reduce'), chk('reduceEffects')),
          row(this.t('set.hoh'), chk('hohMode')),
          el('div', { class: 'note' }, 'Режим для слабослышащих показывает субтитры всех значимых звуков с направлением источника и помечает голоса, звучащие не из рации.'),
          el('button', { class: 'btn danger', onclick: () => { S.reset(); draw(); } }, this.t('set.reset'))
        );
      }
    };
    draw();
    this.modalPanel(this.t('menu.settings'), el('div', { class: 'settings' }, tabBar, body), { onClose: onClose });
  }

  // ---------- Дополнительные материалы ----------
  showExtras() {
    const g = this.game;
    const meta = g.save.meta();
    const endNames = { A: 'Эвакуация', A2: 'Эвакуация (остановка)', B: 'Изоляция', C: 'Передача', D: 'Источник' };
    const content = el('div', { style: { width: '720px' } },
      el('h3', { style: { fontSize: '16px' } }, this.t('extras.endings')),
      el('p', { class: 'note' }, Object.entries(endNames).map(([k, v]) => (meta.endings.includes(k) ? '✓ ' : '· ') + v).join('   ')),
      el('h3', { style: { fontSize: '16px' } }, this.t('extras.docs')),
      el('p', { class: 'note' }, `Документов найдено: ${meta.docs.length} из ${Object.keys(DOCUMENTS).length}. Записей: ${meta.recs.length} из ${Object.keys(RECORDINGS).length}.`),
      el('div', {}, ...meta.docs.filter((d) => DOCUMENTS[d]).map((d) => el('button', { class: 'btn', style: { margin: '3px' }, onclick: () => this.showDocument(d, () => this.showExtras()) }, DOCUMENTS[d].title))),
      el('h3', { style: { fontSize: '16px', marginTop: '18px' } }, this.t('extras.about')),
      el('p', { class: 'note' }, 'ABYSSAL: BELOW THE SILENCE — психологический survival horror. Вся графика, модели, текстуры, звук и музыка генерируются процедурно в браузере: игра не использует сторонних ассетов. Движок — Three.js (MIT).'),
      el('h3', { style: { fontSize: '16px' } }, this.t('extras.vo')),
      el('p', { class: 'note' }, 'Голоса персонажей сейчас синтетические (синтез речи браузера или процедурный формантный голос). Систему можно перевести на человеческую озвучку: положите файлы в public/audio/vo/ и опишите их в manifest.json (идентификатор реплики, файл, метки времени субтитров).')
    );
    this.modalPanel(this.t('extras.title'), content);
  }

  // ---------- Документ ----------
  showDocument(id, onClose) {
    const d = DOCUMENTS[id];
    if (!d) return;
    this.game.audio.play('paper', { bus: 'ui' });
    this.modalPanel(d.title, el('pre', {}, d.text), { cls: 'docpanel' + (d.hand ? ' hand' : ''), name: 'doc', onClose });
  }

  // ---------- Инвентарь: панель снизу в одну строку (как в Minecraft) ----------
  showInventory() {
    const g = this.game;
    const inv = g.inventory;
    let page = g.hand.page();
    let selId = g.hand.equipped || inv.items[0]?.id || null;
    const strip = el('div', { class: 'hotbar big' });
    const nm = el('div', { class: 'nm' });
    const ds = el('div', { class: 'ds' });
    const btn = el('button', { class: 'btn primary' });
    const canvas = el('canvas', { width: 680, height: 520 });
    const stats = el('div', { class: 'invstats' });
    const prev = el('button', { class: 'btn hb-arrow', onclick: () => { page--; draw(true); } }, '◀');
    const next = el('button', { class: 'btn hb-arrow', onclick: () => { page++; draw(true); } }, '▶');
    const take = () => {
      if (!selId) return;
      g.hand.equip(selId);
      draw();
    };
    const draw = (pageChanged) => {
      const pages = Math.max(1, Math.ceil(inv.items.length / HOTBAR));
      page = Math.max(0, Math.min(pages - 1, page));
      if (pageChanged) selId = inv.items[page * HOTBAR]?.id || selId;
      strip.innerHTML = '';
      for (let k = 0; k < HOTBAR; k++) {
        const it = inv.items[page * HOTBAR + k];
        const s = this.slotEl(it, k + 1, it && it.id === selId, it ? () => { selId = it.id; draw(); } : null);
        if (it && it.id === g.hand.equipped) s.classList.add('held');
        if (it) s.ondblclick = () => { selId = it.id; take(); };
        strip.appendChild(s);
      }
      prev.style.visibility = page > 0 ? 'visible' : 'hidden';
      next.style.visibility = page < pages - 1 ? 'visible' : 'hidden';
      const def = ITEMS[selId];
      const cnt = inv.count(selId);
      nm.textContent = def ? def.name + (cnt > 1 ? '  ×' + cnt : '') : 'Пусто — подбирайте предметы клавишей ' + g.input.keyLabel('interact');
      ds.textContent = def ? def.desc : '';
      btn.style.display = def ? '' : 'none';
      btn.textContent = g.hand.equipped === selId ? '✓ В руке' : 'Взять в руку';
      btn.onclick = take;
      stats.textContent = `Здоровье: ${Math.round(g.player.health)}%   Фонарь: ${Math.round(g.flashlight.battery)}%   Связь: ${inv.has('radio') ? g.story.radioQuality() : 'нет рации'}   Предметов: ${inv.items.length}`;
      if (def !== this._invDef) this.inspect(canvas, def);
      this._invDef = def;
    };
    const keys = (e) => {
      const m = /^(Digit|Numpad)([1-9])$/.exec(e.code);
      if (m) {
        const it = inv.items[page * HOTBAR + (+m[2]) - 1];
        if (it) {
          selId = it.id;
          take();
        }
      } else if (e.code === 'KeyE' || e.code === 'Enter') take();
      else if (e.code === 'ArrowLeft' || e.code === 'KeyA') { page--; draw(true); }
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') { page++; draw(true); }
    };
    const wheel = (e) => {
      const list = inv.items.map((i) => i.id);
      if (!list.length) return;
      const i = (list.indexOf(selId) + Math.sign(e.deltaY) + list.length) % list.length;
      selId = list[i];
      page = Math.floor(i / HOTBAR);
      draw();
    };
    window.addEventListener('keydown', keys);
    window.addEventListener('wheel', wheel);
    this._invDef = undefined;
    const info = el('div', { class: 'invinfo' }, canvas, el('div', { class: 'invtext' }, nm, ds, el('div', { class: 'row' }, btn), stats));
    const hint = el('div', { class: 'note invhint' }, `1–9 или клик — выбрать и взять в руку · двойной клик / E — взять в руку · колесо — листать · модель вращается мышью · ${g.input.keyLabel('inventory')} — закрыть`);
    this.modalPanel(null, el('div', { class: 'invbar' }, info, el('div', { class: 'invrow' }, prev, strip, next), hint), {
      name: 'inventory', cls: 'invpanel',
      onClose: () => {
        window.removeEventListener('keydown', keys);
        window.removeEventListener('wheel', wheel);
      }
    });
    draw();
  }

  /** Лёгкий второй рендерер для осмотра и иконок предметов. */
  itemRenderer() {
    if (this.inspR === undefined) {
      try {
        this.inspR = new THREE.WebGLRenderer({ canvas: document.createElement('canvas'), antialias: true, alpha: true, preserveDrawingBuffer: true });
        this.inspR.setSize(680, 520, false);
        this.inspR.outputColorSpace = THREE.SRGBColorSpace;
        this.inspR.toneMapping = THREE.ACESFilmicToneMapping;
      } catch {
        this.inspR = null;
      }
    }
    return this.inspR;
  }
  itemStage(def, aspect) {
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x201810, 1.2));
    const key = new THREE.DirectionalLight(0xfff0dd, 2.4);
    key.position.set(2, 3, 2);
    scene.add(key);
    const cam = new THREE.PerspectiveCamera(35, aspect, 0.01, 10);
    const model = makeItemModel(def.model, { color: def.color });
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3()).length();
    const ctr = box.getCenter(new THREE.Vector3());
    model.position.sub(ctr);
    const pivot = new THREE.Group();
    pivot.add(model);
    scene.add(pivot);
    cam.position.set(0, size * 0.35, size * 1.6);
    cam.lookAt(0, 0, 0);
    pivot.rotation.set(0.5, 0.6, 0);
    return { scene, cam, model, pivot };
  }
  /** Иконка предмета: 3D-модель, отрисованная в картинку (кэшируется). */
  itemIcon(id) {
    this.icons = this.icons || {};
    if (id in this.icons) return this.icons[id];
    const def = ITEMS[id];
    const r = this.itemRenderer();
    if (!def || !r) return (this.icons[id] = null);
    const { scene, cam, model } = this.itemStage(def, 1);
    cam.position.multiplyScalar(0.82);
    const fill = new THREE.DirectionalLight(0xcfe6ff, 1.6);
    fill.position.set(-2, 1, 3);
    scene.add(fill, new THREE.AmbientLight(0xffffff, 0.6));
    r.setSize(128, 128, false);
    r.setClearColor(0x000000, 0);
    r.render(scene, cam);
    const url = r.domElement.toDataURL('image/png');
    r.setSize(680, 520, false);
    model.traverse((o) => o.geometry && o.geometry.dispose());
    return (this.icons[id] = url);
  }

  /** Осмотр 3D-модели предмета с вращением мышью (второй лёгкий рендерер). */
  inspect(canvas, def) {
    this.inspectStop?.();
    if (!def) {
      canvas.getContext('2d').clearRect(0, 0, 680, 520);
      return;
    }
    const r = this.itemRenderer();
    if (!r) return;
    const { scene, cam, model, pivot } = this.itemStage(def, 680 / 520);
    let drag = null, auto = true, raf = 0;
    const ctx = canvas.getContext('2d');
    const down = (e) => { drag = [e.clientX, e.clientY]; auto = false; };
    const move = (e) => {
      if (!drag) return;
      pivot.rotation.y += (e.clientX - drag[0]) * 0.01;
      pivot.rotation.x += (e.clientY - drag[1]) * 0.01;
      drag = [e.clientX, e.clientY];
    };
    const up = () => (drag = null);
    canvas.addEventListener('mousedown', down);
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    const loop = () => {
      if (auto) pivot.rotation.y += 0.008;
      r.render(scene, cam);
      ctx.clearRect(0, 0, 680, 520);
      ctx.drawImage(r.domElement, 0, 0);
      raf = requestAnimationFrame(loop);
    };
    loop();
    this.inspectStop = () => {
      cancelAnimationFrame(raf);
      canvas.removeEventListener('mousedown', down);
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      model.traverse((o) => o.geometry && o.geometry.dispose());
      this.inspectStop = null;
    };
  }

  // ---------- Журнал ----------
  showJournal(fromPause = false) {
    const g = this.game;
    const st = g.state;
    const tabs = ['jr.tasks', 'jr.docs', 'jr.recs', 'jr.map', 'jr.chars', 'jr.evidence', 'jr.timeline'];
    let cur = this._jTab || 'jr.tasks';
    const tabBar = el('div', { class: 'tabs' });
    const list = el('div', { class: 'jlist' });
    const view = el('div', { class: 'jview' });
    const bodyEl = el('div', { class: 'jbody' }, list, view);
    const draw = () => {
      this._jTab = cur;
      tabBar.innerHTML = '';
      for (const t of tabs) tabBar.appendChild(el('button', { class: 'tab' + (t === cur ? ' on' : ''), onclick: () => { cur = t; draw(); } }, this.t(t)));
      list.innerHTML = '';
      view.innerHTML = '';
      bodyEl.style.gridTemplateColumns = cur === 'jr.map' || cur === 'jr.timeline' ? '1fr' : '300px 1fr';
      list.style.display = cur === 'jr.map' || cur === 'jr.timeline' ? 'none' : '';
      const items = [];
      if (cur === 'jr.tasks') {
        for (const o of g.objectives.active) items.push({ label: OBJECTIVES[o.id].title, show: () => view.append(el('h3', {}, OBJECTIVES[o.id].title), ...Object.entries(OBJECTIVES[o.id].tasks).map(([k, v]) => el('div', { class: 'task' + (o.tasks[k] ? ' ok' : '') }, v))) });
        for (const id of [...g.objectives.done].reverse()) items.push({ label: OBJECTIVES[id].title, done: true, show: () => view.append(el('h3', {}, OBJECTIVES[id].title), el('div', { class: 'note' }, this.t('jr.done'))) });
      } else if (cur === 'jr.docs') {
        for (const id of st.docs) if (DOCUMENTS[id]) items.push({ label: DOCUMENTS[id].title, show: () => view.append(el('h3', {}, DOCUMENTS[id].title), el('pre', {}, DOCUMENTS[id].text)) });
      } else if (cur === 'jr.recs') {
        for (const id of st.recs) if (RECORDINGS[id]) items.push({ label: RECORDINGS[id].title, show: () => view.append(el('h3', {}, RECORDINGS[id].title),
          el('button', { class: 'btn primary', onclick: () => { this.closeModal(); g.resume?.(); g.story.playRecording(id, null); } }, '▶ ' + this.t('jr.play')),
          el('pre', {}, RECORDINGS[id].lines.filter((l) => l.t).map((l) => '— ' + l.t).join('\n'))) });
      } else if (cur === 'jr.chars') {
        for (const ch of CHARACTERS) {
          const lines = ch.bio.filter((b) => !b.flag || g.flags[b.flag]);
          if (!lines.length) continue;
          items.push({ label: ch.name, show: () => view.append(el('h3', {}, ch.name), ...lines.map((b) => el('p', { class: 'note', style: { fontSize: '15px', color: '#cfc8b6' } }, b.t))) });
        }
      } else if (cur === 'jr.evidence') {
        for (const it of g.inventory.items.filter((i) => ITEMS[i.id]?.cat === 'evidence')) items.push({ label: ITEMS[it.id].name, show: () => view.append(el('h3', {}, ITEMS[it.id].name), el('p', { class: 'note', style: { fontSize: '15px' } }, ITEMS[it.id].desc)) });
        for (const id of ['c_room4_wall', 'c_staff_list', 'd_camera_log', 'h_video', 'h_sg9']) if (st.docs.includes(id)) items.push({ label: DOCUMENTS[id].title, show: () => view.append(el('h3', {}, DOCUMENTS[id].title), el('pre', {}, DOCUMENTS[id].text)) });
      } else if (cur === 'jr.timeline') {
        const tl = [];
        for (const id of st.docs) if (DOCUMENTS[id]?.timeline) tl.push(DOCUMENTS[id].timeline);
        const order = (t) => (t.t.includes('1987') ? -1000 : t.t.includes('2039') ? -500 : parseInt((t.t.match(/Сутки (\d+)/) || [0, 0])[1]) * 10 + (t.t.includes(':') ? 1 : 0));
        tl.sort((a, b) => order(a) - order(b));
        view.append(el('h3', {}, this.t('jr.timeline')), tl.length ? el('div', { class: 'tl' }, ...tl.map((t) => el('div', {}, el('b', {}, t.t), t.e))) : el('div', { class: 'note' }, this.t('jr.none')));
      } else if (cur === 'jr.map') {
        const cv = el('canvas', { class: 'mapcanvas', width: 1900, height: 1100 });
        view.append(cv);
        requestAnimationFrame(() => this.drawMap(cv));
      }
      items.forEach((it, i) => {
        const e = el('div', { class: 'jitem' + (it.done ? ' done' : '') }, it.label);
        e.onclick = () => {
          list.querySelectorAll('.jitem').forEach((x) => x.classList.remove('sel'));
          e.classList.add('sel');
          view.innerHTML = '';
          it.show();
        };
        list.appendChild(e);
        if (i === 0) e.click();
      });
      if (!items.length && cur !== 'jr.map' && cur !== 'jr.timeline') view.append(el('div', { class: 'note' }, this.t('jr.none')));
    };
    this.modalPanel(this.t('jr.title'), el('div', { class: 'journal' }, tabBar, bodyEl), { name: 'journal', onClose: fromPause ? () => this.showPause() : null });
    draw();
  }

  revealMap(zoneId, c, r) {
    const st = this.game.state;
    if (!st.map[zoneId]) st.map[zoneId] = {};
    const m = st.map[zoneId];
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) m[`${c + dc},${r + dr}`] = 1;
  }

  /** Схема комплекса: вид сверху по открытым ячейкам всех посещённых зон. */
  drawMap(cv) {
    const g = this.game;
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    ctx.fillStyle = '#050807';
    ctx.fillRect(0, 0, W, H);
    const lay = g.streaming.layout;
    const visited = Object.keys(g.state.map).filter((z) => ZONES[z]);
    if (!visited.length) return;
    let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
    const grids = {};
    for (const z of visited) {
      grids[z] = this.mapCache[z] || (this.mapCache[z] = parseGrid(ZONES[z]));
      const o = lay[z];
      minx = Math.min(minx, o.x); minz = Math.min(minz, o.z);
      maxx = Math.max(maxx, o.x + grids[z].cols * 2); maxz = Math.max(maxz, o.z + grids[z].rows * 2);
    }
    const sc = Math.min((W - 80) / (maxx - minx), (H - 80) / (maxz - minz), 14);
    const ox = 40 - minx * sc + ((W - 80) - (maxx - minx) * sc) / 2, oz = 40 - minz * sc + ((H - 80) - (maxz - minz) * sc) / 2;
    ctx.font = '22px Bahnschrift, sans-serif';
    for (const z of visited) {
      const grid = grids[z];
      const o = lay[z];
      const full = g.flags['map_' + z];
      const rev = g.state.map[z] || {};
      for (const cell of grid.cells) {
        if (!(cell.walk || cell.kind === 'void' || cell.kind === 'glass')) continue;
        if (!full && !rev[`${cell.c},${cell.r}`]) continue;
        const x = ox + (o.x + cell.c * 2) * sc, y = oz + (o.z + cell.r * 2) * sc;
        ctx.fillStyle = cell.kind === 'void' ? '#0c1414' : cell.kind === 'water' ? '#123040' : cell.kind === 'door' ? '#9fd3c7' : cell.kind === 'stairs' ? '#5a6a60' : '#24332f';
        ctx.fillRect(x, y, 2 * sc - 1, 2 * sc - 1);
      }
      ctx.fillStyle = '#9fd3c7';
      ctx.fillText(`${z} — ${ZONES[z].name}`, ox + o.x * sc, oz + o.z * sc - 6);
    }
    const p = g.player.pos;
    ctx.fillStyle = '#e07a5a';
    ctx.beginPath();
    ctx.arc(ox + p.x * sc, oz + p.z * sc, 9, 0, Math.PI * 2);
    ctx.fill();
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(g.scene.camera.quaternion);
    ctx.strokeStyle = '#e07a5a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(ox + p.x * sc, oz + p.z * sc);
    ctx.lineTo(ox + p.x * sc + f.x * 26, oz + p.z * sc + f.z * 26);
    ctx.stroke();
  }

  // ---------- Загрузка ----------
  showLoading(name, phrase) {
    const s = this.screens.loading;
    s.querySelector('.zn').textContent = name || '';
    s.querySelector('.ph').textContent = phrase || '';
    s.querySelector('.bar i').style.width = '0%';
    s.querySelector('.lbl').textContent = '';
    this.hideAll();
    this.show('loading');
  }
  setLoading(p, label) {
    const s = this.screens.loading;
    s.querySelector('.bar i').style.width = Math.round(clamp(p, 0, 1) * 100) + '%';
    if (label) s.querySelector('.lbl').textContent = label.toUpperCase();
  }
  hideLoading() {
    this.show('loading', false);
  }

  // ---------- Смерть ----------
  showDeath(cause) {
    const g = this.game;
    const s = this.screens.death;
    s.innerHTML = '';
    const key = { echo: 'death.echo', fall: 'death.fall', drown: 'death.drown', gas: 'death.gas' }[cause] || 'death.echo';
    g.deaths = (g.deaths || 0) + 1;
    const tips = DEATH_TIPS[cause] || DEATH_TIPS.echo;
    const tip = tips[(g.deaths - 1) % tips.length];
    const last = g.save.latest();
    s.append(el('h1', {}, this.t('death.title')), el('p', {}, this.t(key)),
      el('div', { class: 'dtip' }, el('b', {}, 'СОВЕТ'), tip),
      last ? el('div', { class: 'dmeta' }, this.t('save.last').replace('{t}', this.ago(last.time))) : null,
      el('button', { class: 'btn primary interactive', onclick: () => g.retryCheckpoint() }, this.t('death.retry')),
      el('button', { class: 'btn interactive', onclick: () => g.toMainMenu() }, this.t('death.menu')));
    this.show('death');
  }

  // ---------- Титры ----------
  showCredits(ending) {
    const g = this.game;
    const s = this.screens.credits;
    s.innerHTML = '';
    const epi = {
      A: 'Капсула поднялась. Вопрос в том, кто именно в ней был.',
      A2: 'Капсула так и не поднялась. Внизу кто-то учится стучать по три раза.',
      B: 'NADIR-9 запечатан. Аварийный маяк передаёт одно слово: «ТИХО».',
      C: 'Сигнал ушёл на поверхность. Его продолжают расшифровывать. Его продолжают слушать.',
      D: 'Спасательная группа 3. Сутки 21. Лифт Л-1. Интерком оживает.'
    }[ending];
    const roll = el('div', { class: 'roll' },
      el('h1', {}, 'ABYSSAL'), el('p', {}, 'BELOW THE SILENCE'),
      epi ? el('div', { class: 'epi' }, epi) : null,
      el('h2', {}, 'ГЕЙМДИЗАЙН · СЦЕНАРИЙ · ПРОГРАММИРОВАНИЕ'), el('p', {}, 'Claude (Anthropic) по заказу игрока'),
      el('h2', {}, 'ТЕХНОЛОГИИ'), el('p', {}, 'Three.js — 3D-движок (лицензия MIT)', el('br'), 'Web Audio API — звук и музыка', el('br'), 'Vite — сборка'),
      el('h2', {}, 'ГРАФИКА И ЗВУК'), el('p', {}, 'Все текстуры, модели, звуки, музыка и голоса созданы процедурно в коде игры.', el('br'), 'Голоса — синтетические (синтез речи браузера / формантный синтез).'),
      el('h2', {}, 'ПЕРСОНАЖИ'), el('p', {}, 'Алексей Воронцов · Елена Морозова · Илья Соколов · Татьяна Миронова · «Эхо»'),
      el('h2', {}, 'ПАМЯТИ'), el('p', {}, 'Персонала комплекса NADIR-9', el('br'), 'Спасательных групп 1 и 2'),
      el('p', { style: { marginTop: '120px', color: '#777' } }, 'Если вы меня слышите — не включайте основное освещение.')
    );
    const skip = el('button', { class: 'btn skip interactive', onclick: () => { clearTimeout(this._credT); g.toMainMenu(); } }, this.t('menu.mainmenu'));
    s.append(roll, skip);
    this.hideAll();
    this.showHUD(false);
    this.show('credits');
    g.audio.music?.setOverride(null);
    g.audio.music?.setMood('credits', 4);
    this._credT = setTimeout(() => g.toMainMenu(), 80000);
  }

  /** Полноэкранный текст поверх (для концовок). */
  endingText(text, show = true) {
    this.endText.textContent = text;
    this.endText.style.opacity = show ? 1 : 0;
  }

  setFullscreen(on) {
    if (window.native) return window.native.fullscreen(on);
    try {
      if (on && !document.fullscreenElement) document.documentElement.requestFullscreen?.().then(() => navigator.keyboard?.lock?.().catch(() => {})).catch(() => {});
      else if (!on && document.fullscreenElement) document.exitFullscreen?.();
    } catch {
      /* полноэкранный режим недоступен */
    }
  }

  setLetterbox(on) {
    this.letterbox?.classList.toggle('on', !!on);
  }

  showClickToPlay(v) {
    this.clickPlay.style.display = v ? 'flex' : 'none';
  }

  fatal(msg) {
    const e = el('div', { class: 'err' }, el('div', {}, el('h2', {}, this.t('error.title')), el('p', {}, msg)));
    this.root.appendChild(e);
  }
}
