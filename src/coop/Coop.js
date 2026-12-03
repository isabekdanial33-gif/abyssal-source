// Совместная игра (Supabase Realtime): лобби по коду на 2 или до 8 игроков, общий мир, голос.
//
// Хозяин лобби — источник истины: он ведёт Эхо и «отголосков», хранит общий инвентарь, задачи и флаги сюжета.
// Гости присылают изменения (флаги, предметы, задачи, двери) — хозяин применяет и рассылает состояние мира.
// Когда напарник продвинул сюжет (изменился флаг, от которого зависит вид мира), мир у остальных
// перестраивается по общему состоянию — так двери, свет, механизмы выглядят одинаково у всех и ничего не «залипает».
import * as THREE from 'three';
import { createClient } from '@supabase/supabase-js';
import { RemotePlayer } from './RemotePlayer.js';
import { Voice } from './Voice.js';
import { EchoModel } from '../entities/EchoModel.js';
import { ZONES } from '../world/zones/index.js';
import './coop.css';

const SUPABASE_URL = 'https://tekynylmdmopjbhkboci.supabase.co';
const SUPABASE_KEY = 'sb_publishable_jl9kXA_aor0nwc3i_YfVBg_mHxwod4b';
const PROTOCOL = 'v2'; // клиенты разных протоколов не попадают в одно лобби
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const WORLD_MS = 500;
const V3 = THREE.Vector3;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const randomCode = () => Array.from({ length: 6 }, () => ALPHABET[(Math.random() * ALPHABET.length) | 0]).join('');
const randomId = () => crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`;

// флаги, от которых зависит постройка зон (свет, створки, вода, механизмы)
const WORLD_FLAGS = (() => {
  const s = new Set();
  for (const z of Object.values(ZONES)) {
    for (const f of [z.build, z.onLoad]) {
      if (typeof f !== 'function') continue;
      for (const m of f.toString().matchAll(/flags\.([A-Za-z0-9_]+)/g)) s.add(m[1]);
    }
  }
  return s;
})();
const STATE_KEYS = ['triggers', 'map', 'puzzles'];
const STATE_LISTS = ['docs', 'recs'];

function storage() {
  return window.native?.store || {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch {} return true; }
  };
}
const esc = (v) => { const d = document.createElement('div'); d.textContent = String(v ?? ''); return d.innerHTML; };

// ---------- «отголосок» у гостя: модель по данным хозяина ----------
class MinionPuppet {
  constructor(coop, id) {
    this.coop = coop;
    this.game = coop.game;
    this.netId = id;
    this.model = new EchoModel({ scale: 0.63, tint: 0xb9b1ad });
    this.model.group.visible = true;
    this.game.scene.scene.add(this.model.group);
    this.body = { pos: new V3(), radius: 0.24 };
    this.yaw = 0;
    this.speed = 0;
    this.state = 'wander';
    this.alive = true;
    this.seen = 0;
  }
  get hitRadius() { return 0.45; }
  hitCenter() { return this.body.pos.clone().setY(this.body.pos.y + 0.55); }
  onMeleeHit(w, dir) { this.coop.send({ kind: 'minion-hit', id: this.netId, w: { dmg: w.dmg, stun: w.stun }, dir: dir.toArray() }); }
  set(s) {
    const first = this.seen === 0;
    this.target = s;
    this.alive = s.al !== false;
    this.state = s.st;
    this.speed = s.sp || 0;
    this.seen = performance.now();
    if (first) { this.body.pos.set(...s.p); this.yaw = s.y; }
  }
  update(dt) {
    const s = this.target;
    if (!s) return;
    const a = Math.min(1, dt * 12);
    this.body.pos.x += (s.p[0] - this.body.pos.x) * a;
    this.body.pos.y += (s.p[1] - this.body.pos.y) * a;
    this.body.pos.z += (s.p[2] - this.body.pos.z) * a;
    this.yaw += Math.atan2(Math.sin(s.y - this.yaw), Math.cos(s.y - this.yaw)) * a;
    const g = this.game;
    const hunt = this.state === 'hunt' || this.state === 'attack';
    this.model.update(dt, {
      pos: this.body.pos, yaw: this.yaw, speed: this.speed, state: hunt ? 'chasing' : 'listening', look: hunt ? g.scene.camera.position : null,
      quad: 1, crawl: 0, jaw: hunt ? 0.6 : 0, attack: this.state === 'attack' ? 0.6 : 0, stagger: this.state === 'stunned' ? 1 : 0,
      groundY: (v) => { const gg = g.physics.groundAt(v.x, v.z, 0.1, this.body.pos.y + 0.5); return gg.top > -Infinity ? gg.top : this.body.pos.y; },
      probe: (p, q) => g.ai.probe(p, q)
    });
  }
  dispose() {
    this.game.scene.scene.remove(this.model.group);
    this.model.dispose();
  }
}

export class Coop {
  constructor(game) {
    this.game = game;
    this.store = storage();
    this.clientId = sessionStorage.getItem('abyssal.coop.peer') || randomId();
    sessionStorage.setItem('abyssal.coop.peer', this.clientId);
    this.name = String(this.store.get('abyssal.coop.name') || '').slice(0, 20);
    this.supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      realtime: { params: { eventsPerSecond: 60 } }
    });
    this.channel = null;
    this.connected = false;
    this.started = false;
    this.role = null;
    this.code = null;
    this.maxPlayers = 2;
    this.peers = [];
    this.remotes = new Map(); // id -> RemotePlayer
    this.states = new Map(); // id -> последнее transform-сообщение
    this.puppets = new Map(); // id -> MinionPuppet (у гостя)
    this.voice = new Voice(this);
    this.pending = { flags: new Map(), inv: 0, obj: 0 };
    this.baseFlags = {};
    this.baseState = {};
    this.minionSeq = 1;
    this.tpReady = 0;
    this.patches = [];
    this.makeHud();
    this.patchMenu();
    this.bindKeys();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  t(ru, en) {
    return this.game.settings?.data?.language === 'en' ? en : ru;
  }
  get active() {
    return this.connected && this.started;
  }
  get others() {
    return this.peers.filter((p) => p.id && p.id !== this.clientId);
  }

  // =====================================================================
  // интерфейс: кнопка в меню, лобби, HUD
  // =====================================================================
  patchMenu() {
    const ui = this.game.ui;
    const orig = ui.showMainMenu.bind(ui);
    ui.showMainMenu = (...a) => {
      const r = orig(...a);
      queueMicrotask(() => this.injectMenuButton());
      return r;
    };
    this.injectMenuButton();
  }

  injectMenuButton() {
    const nav = this.game.ui.screens?.menu?.querySelector('nav');
    if (!nav || nav.querySelector('[data-coop]')) return;
    const b = document.createElement('button');
    b.className = 'mbtn coop-menu-button';
    b.dataset.coop = '1';
    b.textContent = this.t('Играть вместе', 'Play together');
    b.onclick = () => {
      this.game.audio?.play?.('uiClick', { bus: 'ui' });
      this.openLobby();
    };
    const btns = nav.querySelectorAll('button');
    nav.insertBefore(b, btns[Math.min(2, btns.length)] || null);
  }

  makeHud() {
    this.hud = document.createElement('div');
    this.hud.className = 'coop-hud';
    this.hud.hidden = true;
    this.hud.innerHTML = '<span data-net></span><span class="coop-keys" data-keys></span>';
    this.game.ui.root.appendChild(this.hud);
  }

  setHud() {
    if (!this.connected) { this.hud.hidden = true; return; }
    this.hud.hidden = false;
    const n = Math.min(this.maxPlayers, this.peers.length || 1);
    this.hud.dataset.state = this.peers.length >= 2 ? 'ok' : 'wait';
    this.hud.querySelector('[data-net]').textContent = `CO-OP ${this.code} · ${n}/${this.maxPlayers}`;
    const mic = !this.voice.stream ? this.t('M — включить микрофон', 'M — enable mic') : this.voice.muted ? this.t('M — микрофон выкл', 'M — mic muted') : this.t('M — микрофон вкл', 'M — mic on');
    this.hud.querySelector('[data-keys]').textContent = this.started ? `T — ${this.t('к союзнику', 'to teammate')} · ${mic}` : '';
  }

  updateVoiceUi() {
    this.setHud();
    const l = this.dialog?.querySelector('[data-voice-state]');
    if (l) l.textContent = this.voice.label();
    const b = this.dialog?.querySelector('[data-voice]');
    if (b) b.textContent = !this.voice.stream ? this.t('Включить микрофон', 'Enable microphone') : this.voice.muted ? this.t('Микрофон: выкл — включить', 'Mic muted — unmute') : this.t('Микрофон: вкл — выключить', 'Mic on — mute');
  }

  overlay(html) {
    this.closeDialog();
    const o = document.createElement('div');
    o.className = 'coop-overlay';
    o.innerHTML = `<section class="coop-panel interactive">${html}</section>`;
    this.game.ui.root.appendChild(o);
    this.dialog = o;
    o.querySelector('[data-close]')?.addEventListener('click', () => this.closeDialog());
    return o;
  }

  closeDialog() {
    if (!this.dialog) return;
    this.dialog.remove();
    this.dialog = null;
    if (this.dialogPaused) {
      this.dialogPaused = false;
      if (this.game.mode === 'game' && this.game.running) this.game.resumeFromUI();
    }
  }

  status(text, state = '') {
    const e = this.dialog?.querySelector('[data-status]');
    if (e) { e.textContent = text; e.dataset.state = state; }
  }

  openName(after) {
    let sug = this.name;
    try { sug ||= String(window.native?.steamInfo?.()?.name || '').slice(0, 20); } catch {}
    const o = this.overlay(`<button class="coop-x" data-close>×</button><p class="coop-kicker">${this.t('ИГРОК', 'PLAYER')}</p><h2>${this.t('КАК ВАС НАЗЫВАТЬ?', 'YOUR NAME?')}</h2>
      <p class="coop-note">${this.t('Имя видят напарники — над вашим персонажем и в лобби.', 'Teammates see this name above your character and in the lobby.')}</p>
      <label>${this.t('Имя', 'Name')}<input data-name maxlength="20" autocomplete="off"></label>
      <button class="btn primary coop-wide" data-save>${this.t('Сохранить', 'Save')}</button><p class="coop-status" data-status></p>`);
    const inp = o.querySelector('[data-name]');
    inp.value = sug;
    const save = () => {
      const v = inp.value.trim().slice(0, 20);
      if (!v) return this.status(this.t('Введите имя.', 'Enter a name.'), 'error');
      this.name = v;
      this.store.set('abyssal.coop.name', v);
      this.track();
      after?.();
    };
    o.querySelector('[data-save]').onclick = save;
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') save(); });
    setTimeout(() => inp.focus(), 0);
  }

  openLobby() {
    if (!this.name) return this.openName(() => this.openLobby());
    if (this.connected) return this.renderRoom(true);
    const o = this.overlay(`<button class="coop-x" data-close>×</button><p class="coop-kicker">CO-OP</p><h2>${this.t('ИГРАТЬ ВМЕСТЕ', 'PLAY TOGETHER')}</h2>
      <p class="coop-note">${this.t('Один создаёт лобби и отправляет код, остальные входят по коду. Мир, сюжет, предметы и существо — общие.', 'One player creates a lobby and shares the code; others join with it. World, story, items and the creature are shared.')}</p>
      <div class="coop-identity"><span>${this.t('Игрок', 'Player')}</span><strong>${esc(this.name)}</strong><button class="btn" data-rename>${this.t('Сменить имя', 'Rename')}</button></div>
      <button class="btn primary coop-wide" data-two>${this.t('Создать лобби на двоих', 'Create 2-player lobby')}</button>
      <button class="btn coop-wide" data-party>${this.t('Создать командное лобби · до 8', 'Create party lobby · up to 8')}</button>
      <div class="coop-separator"><span>${this.t('или', 'or')}</span></div>
      <label>${this.t('Код лобби', 'Lobby code')}<input data-code maxlength="6" placeholder="ABC234" autocomplete="off"></label>
      <button class="btn coop-wide" data-join>${this.t('Войти по коду', 'Join')}</button>
      <p class="coop-status" data-status></p>`);
    const code = o.querySelector('[data-code]');
    code.addEventListener('input', () => (code.value = code.value.toUpperCase().replace(/[^A-Z2-9]/g, '')));
    code.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') o.querySelector('[data-join]').click(); });
    o.querySelector('[data-rename]').onclick = () => this.openName(() => this.openLobby());
    o.querySelector('[data-two]').onclick = () => this.connect(randomCode(), 'host', 2);
    o.querySelector('[data-party]').onclick = () => this.connect(randomCode(), 'host', 8);
    o.querySelector('[data-join]').onclick = () => {
      if (code.value.length !== 6) return this.status(this.t('Код — 6 символов.', 'Code is 6 characters.'), 'error');
      this.connect(code.value, 'guest');
    };
    setTimeout(() => code.focus(), 0);
  }

  renderRoom(force = false) {
    if (!force && !this.dialog?.querySelector('[data-room]')) return;
    const players = this.peers.length ? this.peers : [{ id: this.clientId, name: this.name, role: this.role }];
    const host = this.role === 'host';
    const o = this.overlay(`<div data-room></div><button class="coop-x" data-close>×</button><p class="coop-kicker">${this.t('ЛОББИ', 'LOBBY')} · ${this.maxPlayers === 2 ? this.t('НА ДВОИХ', 'DUO') : this.t('ДО 8 ИГРОКОВ', 'UP TO 8')}</p>
      <p class="coop-code">${esc(this.code)}</p>
      <button class="btn coop-copy" data-copy>${this.t('Скопировать код', 'Copy code')}</button>
      <div class="coop-players">${players.slice(0, this.maxPlayers).map((p) => `<div><i></i><span>${esc(p.name || this.t('Игрок', 'Player'))}${p.id === this.clientId ? ' · ' + this.t('вы', 'you') : ''}</span><small>${p.role === 'host' ? this.t('ХОЗЯИН', 'HOST') : this.t('ГОСТЬ', 'GUEST')}</small></div>`).join('')}
        ${players.length < 2 ? `<div class="waiting"><i></i><span>${this.t('Ждём напарников…', 'Waiting for teammates…')}</span></div>` : ''}</div>
      <button class="btn coop-wide coop-voice" data-voice></button>
      <p class="coop-voice-state" data-voice-state></p>
      ${host ? `<button class="btn primary coop-wide" data-start ${players.length < 2 ? 'disabled' : ''}>${this.started ? this.t('Вернуться в игру', 'Back to game') : this.t('Начать игру', 'Start game')}</button>`
        : `<button class="btn primary coop-wide" ${this.started && this.game.running ? 'data-back' : 'disabled'}>${this.started ? this.t('Вернуться в игру', 'Back to game') : this.t('Ждём, пока хозяин начнёт', 'Waiting for host')}</button>`}
      <button class="btn coop-wide" data-leave>${this.t('Покинуть лобби', 'Leave lobby')}</button>
      <p class="coop-status" data-status></p>`);
    o.querySelector('[data-copy]').onclick = () => this.copyCode();
    o.querySelector('[data-voice]').onclick = () => this.voice.enableMic();
    o.querySelector('[data-leave]').onclick = async () => { await this.disconnect(); this.openLobby(); };
    o.querySelector('[data-start]')?.addEventListener('click', () => this.startAsHost());
    o.querySelector('[data-back]')?.addEventListener('click', () => this.closeDialog());
    this.updateVoiceUi();
  }

  async copyCode() {
    try { await navigator.clipboard.writeText(this.code); } catch {
      const i = document.createElement('input'); i.value = this.code; document.body.appendChild(i); i.select(); document.execCommand('copy'); i.remove();
    }
    this.status(this.t('Код скопирован.', 'Copied.'), 'ok');
  }

  bindKeys() {
    window.addEventListener('keydown', (e) => {
      if (!this.active || this.game.mode !== 'game' || !this.game.running) return;
      if (e.target?.tagName === 'INPUT') return;
      if (e.code === 'KeyT' && !this.game.ui.modalOpen && !this.dialog) { e.preventDefault(); this.openTeleport(); }
      if (e.code === 'KeyM') { e.preventDefault(); this.voice.enableMic(); }
    });
  }

  // =====================================================================
  // подключение
  // =====================================================================
  async connect(code, role, maxPlayers = 2) {
    await this.disconnect(false);
    this.code = code;
    this.role = role;
    this.maxPlayers = maxPlayers;
    this.status(this.t('Подключение…', 'Connecting…'));
    const ch = this.supabase.channel(`abyssal-${PROTOCOL}-${code}`, { config: { broadcast: { self: false, ack: false }, presence: { key: this.clientId } } });
    this.channel = ch;
    ch.on('presence', { event: 'sync' }, () => this.onPresence())
      .on('broadcast', { event: 'm' }, ({ payload }) => this.onMessage(payload))
      .subscribe(async (st, err) => {
        if (ch !== this.channel) return;
        if (st === 'SUBSCRIBED') {
          this.connected = true;
          this.activate();
          this.renderRoom(true);
          this.setHud();
          // присутствие отмечаем в фоне: подтверждение от сервера иногда идёт секундами
          Promise.resolve(this.track()).catch((e) => console.warn('[Co-op] presence', e));
          if (role === 'guest') this.send({ kind: 'hello' });
        } else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT' || st === 'CLOSED') {
          if (!this.connected) this.status(err?.message || this.t('Нет связи с сервером.', 'No connection to server.'), 'error');
        }
      });
  }

  track() {
    if (!this.channel || !this.connected) return;
    return this.channel.track({ id: this.clientId, name: this.name, role: this.role, maxPlayers: this.maxPlayers, proto: PROTOCOL, at: Date.now() });
  }

  onPresence() {
    if (!this.channel) return;
    this.peers = Object.values(this.channel.presenceState()).flat().filter(Boolean);
    const host = this.peers.find((p) => p.role === 'host');
    if (host?.maxPlayers) this.maxPlayers = host.maxPlayers;
    if (this.role === 'guest') {
      const me = this.peers.findIndex((p) => p.id === this.clientId);
      if (me >= this.maxPlayers) {
        this.disconnect(false);
        return this.status(this.t('Лобби заполнено.', 'Lobby is full.'), 'error');
      }
      if (this.hostSeen && !host) this.hostLeft();
      if (host) this.hostSeen = true;
    }
    for (const p of this.others) this.remotes.get(p.id)?.setName(p.name);
    for (const [id, r] of this.remotes) if (!this.peers.some((p) => p.id === id)) { r.dispose(); this.remotes.delete(id); this.states.delete(id); }
    this.voice.sync();
    this.renderRoom();
    this.setHud();
    if (this.role === 'host' && this.started) this.sendWorld(true);
  }

  hostLeft() {
    this.game.ui.notify(this.t('Хозяин покинул лобби — игра продолжается в одиночку', 'Host left — continuing solo'), 5);
    this.disconnect();
  }

  async startAsHost() {
    if (this.peers.length < 2) return;
    if (this.started && this.game.mode === 'game' && this.game.running) return this.closeDialog();
    this.started = true;
    this.send({ kind: 'start' });
    this.closeDialog();
    await this.game.newGame(this.game.settings.data.difficulty || 'normal');
    this.sendTravel();
  }

  // =====================================================================
  // перехваты систем игры (только пока подключены)
  // =====================================================================
  patch(obj, name, make) {
    const orig = obj[name];
    const own = Object.prototype.hasOwnProperty.call(obj, name);
    obj[name] = make(orig.bind ? orig.bind(obj) : orig);
    this.patches.push(() => { if (own) obj[name] = orig; else delete obj[name]; });
    return orig;
  }

  activate() {
    if (this.patches.length) return;
    const g = this.game, coop = this;
    // мир не замирает, пока один игрок в меню/инвентаре
    Object.defineProperty(g, 'worldPaused', { configurable: true, get() { return coop.active ? false : this.paused || this.uiPause > 0; } });
    this.patches.push(() => delete g.worldPaused);
    // переход между зонами/главами ведёт всю команду
    this.patch(g.story, 'travel', (orig) => async (...a) => {
      const r = await orig(...a);
      if (this.active && !this.netTravel) this.sendTravel();
      return r;
    });
    // инвентарь общий
    for (const op of ['add', 'remove']) {
      this.patch(g.inventory, op, (orig) => (id, n = 1, ...rest) => {
        const r = orig(id, n, ...rest);
        if (r && this.active && !this.netApply) {
          if (this.role === 'guest') { this.pending.inv = performance.now() + 2000; this.send({ kind: 'inv', op, id, n }); }
          else this.worldSoon();
        }
        return r;
      });
    }
    // задачи общие
    for (const fn of ['add', 'task', 'complete']) {
      this.patch(g.objectives, fn, (orig) => (...a) => {
        const r = orig(...a);
        if (this.active && !this.netApply) {
          if (this.role === 'guest') { this.pending.obj = performance.now() + 2000; this.send({ kind: 'obj', fn, args: a }); }
          else this.worldSoon();
        }
        return r;
      });
    }
    // реплики сюжета слышат все
    this.patch(g.dialogue, 'play', (orig) => (scene, opts = {}) => {
      if (this.active && !this.netApply && typeof scene === 'string' && !g.flags['said_' + scene]) this.send({ kind: 'dlg', id: scene });
      return orig(scene, opts);
    });
    // смерть: возрождение рядом с живым союзником
    this.patch(g.story, 'onDied', (orig) => (cause) => {
      if (this.active && this.aliveTeammates().length) return this.coopDeath(cause);
      return orig(cause);
    });
    // «Загрузить контрольную точку» у гостя — просим хозяина перезапустить всю команду
    this.patch(g, 'retryCheckpoint', (orig) => () => {
      if (this.active && this.role === 'guest') {
        this.send({ kind: 'retry' });
        this.game.ui.notify(this.t('Ждём хозяина…', 'Waiting for host…'), 3);
        return;
      }
      return orig();
    });
    // концовка — у всех
    this.unsub = [
      g.events.on('ending', (id) => { if (this.active && !this.netApply) this.send({ kind: 'ending', id }); }),
      g.events.on('door:open', (d, by) => { if (this.active && by !== 'network') this.send({ kind: 'door', id: d.id, open: true, unlocked: d.unlocked }); }),
      g.events.on('door:close', (d, by) => { if (this.active && by !== 'network') this.send({ kind: 'door', id: d.id, open: false, unlocked: d.unlocked }); }),
      g.events.on('pickup', (_i, ent) => { if (this.active && ent?.id) this.send({ kind: 'pickup', id: ent.id }); }),
      g.events.on('chapter', () => this.role === 'host' && this.worldSoon())
    ];
    this.patches.push(() => this.unsub.forEach((u) => u()));
    if (this.role === 'host') this.activateHost();
    else this.activateGuest();
  }

  deactivate() {
    for (const undo of this.patches.splice(0).reverse()) { try { undo(); } catch (e) { console.warn(e); } }
    for (const p of this.puppets.values()) p.dispose();
    this.puppets.clear();
  }

  // ---------- хозяин: существо и «отголоски» охотятся на ближайшего игрока ----------
  activateHost() {
    const g = this.game, ai = g.ai;
    this.patch(ai, 'update', (orig) => (dt) => {
      const local = g.player;
      const target = this.nearestTarget(ai.body.pos, ai.zone?.id);
      this.aiTarget = target.id;
      g.player = target.player;
      try { orig(dt); } finally { g.player = local; }
    });
    this.patch(ai, 'killPlayer', (orig) => () => {
      if (this.aiTarget && this.aiTarget !== this.clientId) {
        this.send({ kind: 'kill', to: this.aiTarget });
        ai.onPlayerDeath?.();
        ai.hitDone = true;
        ai.setState('recovering', 'network-kill');
      } else orig();
    });
    this.patch(g.minions, 'update', (orig) => (dt) => {
      for (const m of g.minions.list) {
        if (m._coopWrapped) continue;
        m._coopWrapped = true;
        m.netId = this.minionSeq++;
        const u = m.update.bind(m);
        m.update = (d) => {
          const local = g.player;
          g.player = this.nearestTarget(m.body.pos, g.minions.zone?.id).player;
          try { u(d); } finally { g.player = local; }
        };
      }
      orig(dt);
    });
  }

  /** Ближайший живой игрок (локальный или удалённый — через «заместителя» с нужными полями). */
  nearestTarget(pos, zoneId) {
    const g = this.game;
    let best = { id: this.clientId, player: g.player, d: g.player.mode === 'dead' ? Infinity : pos.distanceTo(g.player.pos) };
    for (const [id, s] of this.states) {
      if (!this.alive(s) || (zoneId && s.zone && s.zone !== zoneId)) continue;
      const d = pos.distanceTo(new V3(...s.p));
      if (d + 0.5 < best.d) best = { id, player: this.proxy(id, s), d };
    }
    return best;
  }

  proxy(id, s) {
    this.proxies ||= new Map();
    let p = this.proxies.get(id);
    if (!p) {
      const coop = this;
      p = {
        pos: new V3(), hvel: { x: 0, y: 0 }, body: { pos: null, onGround: true, vel: new V3() }, stats: { runTime: 0, hides: 0, throws: 0 },
        mode: 'normal', health: 100, crouching: false, running: false, inWater: 0, hideSpot: null, cine: null, yaw: 0, pitch: 0, moveAmount: 0,
        addTrauma() {}, heal() {},
        damage(amount, reason) { this.health -= amount; coop.send({ kind: 'damage', to: id, amount, reason }); },
        die() { coop.send({ kind: 'kill', to: id }); }
      };
      p.body.pos = p.pos;
      this.proxies.set(id, p);
    }
    p.pos.set(...s.p);
    p.hvel.x = s.hv?.[0] || 0;
    p.hvel.y = s.hv?.[1] || 0;
    p.mode = s.mode || 'normal';
    p.health = s.health ?? 100;
    p.crouching = !!s.crouching;
    p.running = !!s.running;
    p.yaw = s.yaw || 0;
    p.moveAmount = s.moving ? 1 : 0;
    return p;
  }

  // ---------- гость: существо и «отголоски» — копия того, что у хозяина ----------
  activateGuest() {
    const g = this.game, ai = g.ai;
    this.patch(ai, 'update', () => (dt) => {
      const s = this.echo;
      if (!s || performance.now() - s.at > 2500 || !s.active) {
        ai.model.group.visible = false;
        ai.state = 'dormant';
        return;
      }
      const a = Math.min(1, dt * 12);
      ai.body.pos.lerp(new V3(...s.p), a);
      ai.yaw += Math.atan2(Math.sin(s.yaw - ai.yaw), Math.cos(s.yaw - ai.yaw)) * a;
      ai.enabled = true;
      ai.state = s.state;
      ai.speed = s.speed || 0;
      ai.crawl = s.crawl || 0;
      ai.attackWind = s.attackWind || 0;
      ai.screamT = s.screamT || 0;
      ai.model.group.visible = true;
      ai.animate(dt, ai.body.pos.distanceTo(g.player.pos));
    });
    this.patch(ai, 'killPlayer', () => () => {});
    this.patch(ai, 'onMeleeHit', () => (w, dir) => this.send({ kind: 'echo-hit', w: { dmg: w.dmg, stun: w.stun }, dir: dir.toArray() }));
    this.patch(ai, 'noise', () => (pos, radius, type, source) => this.send({ kind: 'noise', p: pos.toArray(), r: radius, type, source }));
    this.patch(g.minions, 'update', () => (dt) => {
      const now = performance.now();
      for (const [id, p] of this.puppets) {
        if (now - p.seen > 2000) { p.dispose(); this.puppets.delete(id); }
        else p.update(dt);
      }
      g.minions.list = [...this.puppets.values()].filter((p) => p.alive);
    });
    this.patch(g.minions, 'noise', () => () => {});
  }

  // =====================================================================
  // сеть
  // =====================================================================
  send(payload) {
    if (!this.channel || !this.connected) return;
    const st = (this.netStats ||= { sent: {}, res: {} });
    st.sent[payload.kind] = (st.sent[payload.kind] || 0) + 1;
    Promise.resolve(this.channel.send({ type: 'broadcast', event: 'm', payload: { ...payload, sender: this.clientId } }))
      .then((r) => { st.res[r] = (st.res[r] || 0) + 1; })
      .catch(() => { st.res.error = (st.res.error || 0) + 1; });
  }

  sendTravel() {
    if (!this.active) return;
    this.send({ kind: 'travel', snap: this.game.serialize() });
    this.sendWorld(true);
  }

  worldSoon() {
    clearTimeout(this.worldTimer);
    this.worldTimer = setTimeout(() => this.sendWorld(true), 60);
  }

  captureWorld() {
    const g = this.game;
    return {
      flags: clone(g.flags || {}),
      state: clone(g.state || {}),
      inv: g.inventory.serialize(),
      obj: clone(g.objectives.serialize()),
      ch: g.story.chapter
    };
  }

  sendWorld(force = false) {
    if (this.role !== 'host' || !this.active) return;
    const w = this.captureWorld();
    const fp = JSON.stringify(w);
    if (!force && fp === this.lastWorld && performance.now() - this.worldAt < 3000) return;
    this.lastWorld = fp;
    this.worldAt = performance.now();
    this.send({ kind: 'world', w });
  }

  sendTransform(now) {
    const g = this.game;
    const rate = this.peers.length > 2 ? 110 : 80;
    if (now - (this.txAt || 0) < rate || g.mode !== 'game' || !g.player?.pos) return;
    this.txAt = now;
    const p = g.player;
    const zone = g.streaming?.zoneAt?.(p.pos)?.id || g.streaming?.current?.id || null;
    const msg = {
      kind: 'tx',
      p: [+p.pos.x.toFixed(3), +p.pos.y.toFixed(3), +p.pos.z.toFixed(3)],
      yaw: +p.yaw.toFixed(3), pitch: +p.pitch.toFixed(3), zone,
      moving: (p.moveAmount || 0) > 0.08, running: !!p.running, crouching: !!p.crouching,
      mode: g.running ? p.mode : p.mode === 'dead' ? 'dead' : 'menu', health: Math.round(p.health || 0),
      hv: [+(p.hvel?.x || 0).toFixed(2), +(p.hvel?.y || 0).toFixed(2)],
      fl: g.flashlight?.on ? 1 : 0, set: g.story.set
    };
    if (this.role === 'host') {
      const ai = g.ai;
      msg.echo = { active: !!ai.active, p: ai.body.pos.toArray().map((v) => +v.toFixed(3)), yaw: +(ai.yaw || 0).toFixed(3), state: ai.state, speed: +(ai.speed || 0).toFixed(2),
        crawl: +(ai.crawl || 0).toFixed(2), attackWind: +(ai.attackWind || 0).toFixed(2), screamT: +(ai.screamT || 0).toFixed(2), target: this.aiTarget };
      msg.mn = g.minions.list.filter((m) => m.netId).map((m) => ({ id: m.netId, p: m.body.pos.toArray().map((v) => +v.toFixed(2)), y: +m.yaw.toFixed(2), st: m.state, sp: +(m.speed || 0).toFixed(2), al: m.alive }));
    }
    this.send(msg);
  }

  async onMessage(m) {
    if (!m || m.sender === this.clientId) return;
    const rs = (this.netStats ||= { sent: {}, res: {} });
    (rs.recv ||= {})[m.kind] = (rs.recv[m.kind] || 0) + 1;
    if (m.to && m.to !== this.clientId) return;
    const g = this.game;
    switch (m.kind) {
      case 'tx': {
        m.at = performance.now();
        this.states.set(m.sender, m);
        if (this.peers.some((p) => p.id === m.sender)) {
          if (!this.remotes.has(m.sender)) this.remotes.set(m.sender, new RemotePlayer(g, this.peerName(m.sender)));
          this.remotes.get(m.sender).setState(m);
        }
        if (this.role === 'guest' && m.echo) this.echo = { ...m.echo, at: performance.now() };
        if (this.role === 'guest' && m.mn) {
          for (const s of m.mn) {
            if (!this.puppets.has(s.id)) this.puppets.set(s.id, new MinionPuppet(this, s.id));
            this.puppets.get(s.id).set(s);
          }
        }
        break;
      }
      case 'hello':
        if (this.role === 'host') {
          this.track();
          if (this.started && g.mode === 'game' && g.running) {
            this.send({ kind: 'start', to: m.sender });
            this.send({ kind: 'travel', to: m.sender, snap: g.serialize() });
            this.sendWorld(true);
          }
        }
        break;
      case 'start':
        if (this.role === 'guest') {
          this.started = true;
          this.closeDialog();
          if (!(g.mode === 'game' && g.running)) g.ui.showLoading('ABYSSAL', this.t('Хозяин запускает игру…', 'Host is starting the game…'));
        }
        break;
      case 'travel':
        if (m.snap) await this.applyTravel(m.snap, m.sender);
        break;
      case 'world':
        if (this.role === 'guest' && this.started) this.applyWorld(m.w);
        break;
      case 'flags':
        if (this.role === 'host') this.applyFlags(m.set, true);
        break;
      case 'state':
        if (this.role === 'host') { this.mergeState(m.patch); this.worldSoon(); }
        break;
      case 'inv':
        if (this.role === 'host') this.net(() => (m.op === 'add' ? g.inventory.add(m.id, m.n, true) : g.inventory.remove(m.id, m.n)), true);
        break;
      case 'obj':
        if (this.role === 'host' && ['add', 'task', 'complete'].includes(m.fn)) this.net(() => g.objectives[m.fn](...(m.args || [])), true);
        break;
      case 'door': this.applyDoor(m.id, m.open, m.unlocked); break;
      case 'pickup': this.applyPickup(m.id); break;
      case 'dlg': if (g.mode === 'game') this.net(() => g.dialogue.play(m.id)); break;
      case 'noise': if (this.role === 'host') { g.ai.noise(new V3(...m.p), m.r, m.type, m.source); g.minions.noise?.(new V3(...m.p), m.r); } break;
      case 'echo-hit': if (this.role === 'host') g.ai.onMeleeHit(m.w, new V3(...m.dir)); break;
      case 'minion-hit': if (this.role === 'host') g.minions.list.find((x) => x.netId === m.id)?.onMeleeHit(m.w, new V3(...m.dir)); break;
      case 'damage': if (g.player.mode !== 'dead') g.player.damage(m.amount || 0, m.reason || 'echo'); break;
      case 'kill':
        if (g.player.mode !== 'dead' && g.running && !g.godMode) g.story.deathByEcho(g.ai);
        break;
      case 'retry': if (this.role === 'host' && this.aliveTeammates(true).length === 0) g.retryCheckpoint(); break;
      case 'ending': if (!g.flags.ending && g.mode === 'game') this.net(() => g.story.runEnding(m.id)); break;
      case 'rtc-offer': await this.voice.onOffer(m); break;
      case 'rtc-answer': await this.voice.onAnswer(m); break;
      case 'rtc-ice': await this.voice.onIce(m); break;
      case 'rtc-renew': this.voice.onRenew(m); break;
      case 'voice-pcm': this.voice.playRelay(m); break;
    }
  }

  peerName(id) {
    return this.peers.find((p) => p.id === id)?.name || this.t('Игрок', 'Player');
  }

  /** Выполнить действие, пришедшее из сети, без повторной рассылки. */
  net(fn, thenWorld = false) {
    const prev = this.netApply;
    this.netApply = true;
    try { return fn(); } finally {
      this.netApply = prev;
      if (thenWorld) this.worldSoon();
    }
  }

  // ---------- переход команды ----------
  async applyTravel(snap, from) {
    const g = this.game;
    if (this.travelBusy) { this.travelQueued = { snap, from }; return; }
    this.travelBusy = true;
    this.started = true;
    this.closeDialog();
    const keep = g.mode === 'game' ? { health: g.player.health, battery: g.flashlight.battery, survival: g.survival.serialize(), dead: g.player.mode === 'dead' } : null;
    const s = clone(snap);
    const idx = Math.max(0, this.peers.findIndex((p) => p.id === this.clientId));
    const ang = (idx + 1) * 2.1;
    if (s.player?.pos) { s.player.pos[0] += Math.cos(ang) * 0.9; s.player.pos[2] += Math.sin(ang) * 0.9; }
    this.netTravel = true;
    try {
      await g.applySave(s);
    } finally {
      this.netTravel = false;
    }
    if (keep && !keep.dead) {
      g.player.health = keep.health;
      g.flashlight.battery = keep.battery;
      g.survival.load(keep.survival);
    }
    this.syncBaseline();
    this.travelBusy = false;
    if (this.travelQueued) { const q = this.travelQueued; this.travelQueued = null; this.applyTravel(q.snap, q.from); }
  }

  // ---------- мир ----------
  syncBaseline() {
    this.baseFlags = clone(this.game.flags || {});
    this.baseState = clone(this.game.state || {});
  }

  applyWorld(w) {
    const g = this.game;
    if (!w || this.travelBusy || g.mode !== 'game') return;
    const now = performance.now();
    this.net(() => {
      // флаги: всё, что не отправлено нами только что
      const set = {};
      for (const [k, v] of Object.entries(w.flags || {})) {
        if ((this.pending.flags.get(k) || 0) > now) continue;
        if (!same(g.flags[k], v)) set[k] = v;
      }
      this.applyFlags(set, false);
      // состояние: двери, подобранное, триггеры, документы
      for (const [id, d] of Object.entries(w.state?.doors || {})) {
        const cur = g.state.doors[id];
        if (!cur || cur.open !== d.open || cur.unlocked !== d.unlocked) this.applyDoor(id, d.open, d.unlocked);
      }
      for (const [id, v] of Object.entries(w.state?.picked || {})) if (v && !g.state.picked[id]) this.applyPickup(id);
      this.mergeState(w.state);
      if (now > this.pending.inv && !same(g.inventory.serialize(), w.inv)) { g.inventory.restore(w.inv); g.hand?.validate?.(); }
      if (now > this.pending.obj && !same(g.objectives.serialize(), w.obj)) { g.objectives.restore(w.obj); g.ui.updateObjectiveHUD?.(); }
      if (w.ch > g.story.chapter) { g.story.chapter = w.ch; g.story.applyEchoConfig(); }
    });
    this.syncBaseline();
  }

  /** Применить флаги; если среди них есть влияющие на постройку мира — перестроить мир. */
  applyFlags(set, fromGuest) {
    const g = this.game;
    const world = [];
    for (const [k, v] of Object.entries(set || {})) {
      if (same(g.flags[k], v)) continue;
      g.flags[k] = clone(v);
      if (WORLD_FLAGS.has(k)) world.push(k);
    }
    if (fromGuest) {
      this.syncBaselineFlags?.();
      this.worldSoon();
    }
    if (world.length) this.scheduleRebuild(world);
  }

  mergeState(st) {
    if (!st) return;
    const g = this.game;
    for (const k of STATE_KEYS) if (st[k]) g.state[k] = { ...(g.state[k] || {}), ...st[k] };
    for (const k of STATE_LISTS) if (st[k]) g.state[k] = [...new Set([...(g.state[k] || []), ...st[k]])];
  }

  applyDoor(id, open, unlocked) {
    const g = this.game;
    if (!id) return;
    g.state.doors[id] = { open: !!open, unlocked: !!unlocked };
    const d = g.doors.get(id);
    if (!d) return;
    d.unlocked = !!unlocked;
    const t = open ? 1 : 0;
    if (d.target !== t) {
      d.target = t;
      g.audio.playAt(d.type === 'hermetic' ? 'door_heavy' : 'door_slide', d.root.position.clone().setY(d.root.position.y + 1.2), { volume: 0.7, ref: 3 });
    }
    d.updatePanels?.();
  }

  applyPickup(id) {
    const g = this.game;
    if (!id) return;
    g.state.picked[id] = true;
    for (const z of g.streaming.zones.values()) {
      const e = z.entities?.find?.((x) => x.id === id && !x.disposed);
      if (e) { try { e.dispose(); } catch {} e.disposed = true; }
    }
  }

  /** Гость: отправить хозяину свои изменения флагов и состояния. */
  sendGuestDiffs() {
    const g = this.game;
    if (this.role !== 'guest' || !this.active || this.travelBusy || g.mode !== 'game') return;
    const now = performance.now();
    const set = {};
    for (const [k, v] of Object.entries(g.flags || {})) if (!same(this.baseFlags[k], v)) set[k] = clone(v);
    if (Object.keys(set).length) {
      for (const k of Object.keys(set)) this.pending.flags.set(k, now + 2500);
      Object.assign(this.baseFlags, clone(set));
      this.send({ kind: 'flags', set });
    }
    const patch = {};
    for (const k of STATE_KEYS) {
      const cur = g.state[k] || {}, base = this.baseState[k] || {};
      const d = {};
      for (const [kk, v] of Object.entries(cur)) if (!same(base[kk], v)) d[kk] = v;
      if (Object.keys(d).length) patch[k] = d;
    }
    for (const k of STATE_LISTS) {
      const extra = (g.state[k] || []).filter((x) => !(this.baseState[k] || []).includes(x));
      if (extra.length) patch[k] = extra;
    }
    if (Object.keys(patch).length) {
      this.baseState = clone(g.state);
      this.send({ kind: 'state', patch });
    }
  }

  // ---------- перестройка мира по общему состоянию ----------
  scheduleRebuild(keys) {
    this.rebuildKeys = [...new Set([...(this.rebuildKeys || []), ...keys])];
    this.rebuildAt = performance.now() + 350;
  }

  canRebuild() {
    const g = this.game;
    return g.mode === 'game' && g.running && !this.travelBusy && g.player.mode === 'normal' && !g.player.cine && !g.cutscenes?.active && !g.inPuzzle && !g.ui.modalOpen && !this.dialog;
  }

  async rebuild() {
    const g = this.game;
    this.rebuildAt = 0;
    const keys = this.rebuildKeys || [];
    this.rebuildKeys = [];
    this.travelBusy = true;
    const keep = { health: g.player.health, battery: g.flashlight.battery, survival: g.survival.serialize(), held: g.hand?.equipped };
    const snap = g.serialize();
    snap.player.pos[1] -= 0.05;
    this.netTravel = true;
    try {
      await g.applySave(snap);
    } finally {
      this.netTravel = false;
      this.travelBusy = false;
    }
    g.player.health = keep.health;
    g.flashlight.battery = keep.battery;
    g.survival.load(keep.survival);
    if (keep.held && g.inventory.has(keep.held)) g.hand?.equip?.(keep.held);
    this.syncBaseline();
    g.ui.notify(this.t('Напарник продвинул сюжет — мир обновлён', 'A teammate progressed the story — world updated'), 3);
    console.info('[Co-op] мир перестроен из-за флагов', keys.join(', '));
  }

  // ---------- смерть и возрождение ----------
  alive(s) {
    return s && performance.now() - s.at < 4000 && s.mode !== 'dead' && s.mode !== 'menu' && (s.health ?? 100) > 0;
  }

  aliveTeammates(includeSelf = false) {
    const list = [...this.states.entries()].filter(([id, s]) => this.peers.some((p) => p.id === id) && this.alive(s));
    if (includeSelf && this.game.player.mode !== 'dead') list.push([this.clientId, null]);
    return list;
  }

  coopDeath() {
    const g = this.game;
    g.audio.play('bodyFall', { volume: 0.9 });
    g.dialogue.stopAll();
    const fx = g.scene.fx.state;
    let t = 0;
    const fade = () => { t += 0.05; fx.fade = Math.min(1, t / 1.2); if (t < 1.3) setTimeout(fade, 50); };
    fade();
    const o = document.createElement('div');
    o.className = 'coop-death';
    g.ui.root.appendChild(o);
    let left = 6;
    const tick = () => {
      if (!this.active) { o.remove(); return; }
      o.innerHTML = `<b>${this.t('ВЫ ПОГИБЛИ', 'YOU DIED')}</b><span>${this.t('Союзник рядом. Возрождение через', 'Teammate nearby. Respawn in')} ${left}…</span>`;
      if (left-- > 0) return setTimeout(tick, 1000);
      o.remove();
      const mates = this.aliveTeammates();
      if (!mates.length) {
        // пока ждали — погибли все: обычный экран смерти
        g.running = false;
        g.input.releaseLock();
        g.ui.showHUD(false);
        g.ui.showDeath('echo');
        return;
      }
      const me = g.player.pos;
      mates.sort((a, b) => new V3(...a[1].p).distanceTo(me) - new V3(...b[1].p).distanceTo(me));
      this.respawnAt(mates[0][1]);
    };
    tick();
  }

  async moveTo(s, offset = 1.0) {
    const g = this.game;
    const yaw = s.yaw || 0;
    const pos = new V3(s.p[0] + Math.sin(yaw) * offset, s.p[1] + 0.05, s.p[2] + Math.cos(yaw) * offset);
    if (s.zone && !g.streaming.isLoaded(s.zone)) await g.story.ensureZones([s.zone]);
    g.player.spawn(pos, yaw);
    g.streaming.update(0);
  }

  async respawnAt(s) {
    const g = this.game;
    await this.moveTo(s, 1.0);
    g.player.health = 100;
    g.player.mode = 'normal';
    g.player.cine = null;
    g.player.deathLook = null;
    g.story.clearKillFx();
    if (g.ai.killCam) { g.ai.killCam = null; if (this.role === 'host') g.ai.setState?.('recovering', 'respawn'); }
    Object.assign(g.scene.fx.state, { fade: 0, aberration: 0, distort: 0, damage: 0 });
    g.ui.showHUD(true);
    g.running = true;
    g.lockPointer();
    g.ui.notify(this.t('Вы возродились рядом с союзником', 'You respawned next to a teammate'), 3);
  }

  // ---------- телепорт к союзнику ----------
  openTeleport() {
    const g = this.game;
    const mates = this.aliveTeammates();
    if (!mates.length) return g.ui.notify(this.t('Нет живых союзников рядом', 'No teammates available'), 2.5);
    if (performance.now() < this.tpReady) return g.ui.notify(this.t('Телепорт перезаряжается', 'Teleport is recharging'), 2);
    g.pauseForUI();
    this.dialogPaused = true;
    const o = this.overlay(`<button class="coop-x" data-close>×</button><p class="coop-kicker">${this.t('ПЕРЕГРУППИРОВКА', 'REGROUP')}</p><h2>${this.t('К СОЮЗНИКУ', 'TO TEAMMATE')}</h2>
      <div class="coop-players">${mates.map(([id]) => `<button class="btn coop-wide" data-tp="${esc(id)}">${esc(this.peerName(id))}</button>`).join('')}</div>
      <p class="coop-note">${this.t('Перезарядка — 10 секунд. Закрыть: Esc.', 'Cooldown 10 s. Close: Esc.')}</p>`);
    const esc2 = (e) => { if (e.key === 'Escape') { e.stopPropagation(); this.closeDialog(); window.removeEventListener('keydown', esc2, true); } };
    window.addEventListener('keydown', esc2, true);
    for (const b of o.querySelectorAll('[data-tp]')) b.onclick = async () => {
      const s = this.states.get(b.dataset.tp);
      window.removeEventListener('keydown', esc2, true);
      this.closeDialog();
      if (!this.alive(s)) return g.ui.notify(this.t('Союзник недоступен', 'Teammate unavailable'), 2);
      this.tpReady = performance.now() + 10000;
      await this.moveTo(s, 1.1);
      g.ui.notify(this.t('Вы рядом с союзником', 'You are next to your teammate'), 2);
    };
  }

  voiceVolume(id) {
    const r = this.remotes.get(id);
    if (!r?.group.visible) return 0.85;
    const d = this.game.player.pos.distanceTo(r.group.position);
    return Math.max(0.25, Math.min(1, 1.15 - d / 30));
  }

  // =====================================================================
  loop(now) {
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.1, (now - (this.loopAt || now)) / 1000);
    this.loopAt = now;
    if (!this.connected) return;
    if (this.started) {
      this.sendTransform(now);
      if (this.role === 'host' && now - (this.worldAt || 0) > WORLD_MS) this.sendWorld();
      if (this.role === 'guest' && now - (this.diffAt || 0) > 250) { this.diffAt = now; this.sendGuestDiffs(); }
      if (this.rebuildAt && now > this.rebuildAt && this.canRebuild()) this.rebuild();
    }
    for (const r of this.remotes.values()) r.update(dt);
    this.voice.updateVolumes();
    if (now - (this.hudAt || 0) > 1000) { this.hudAt = now; this.updateVoiceUi(); }
  }

  async disconnect(clearUi = true) {
    this.voice.stop();
    if (this.channel) {
      try { await this.channel.untrack(); await this.supabase.removeChannel(this.channel); } catch {}
    }
    this.channel = null;
    this.connected = false;
    this.started = false;
    this.hostSeen = false;
    this.peers = [];
    this.states.clear();
    for (const r of this.remotes.values()) r.dispose();
    this.remotes.clear();
    this.echo = null;
    this.deactivate();
    if (clearUi) this.setHud();
  }
}

export function installCoop(game) {
  const start = () => {
    if (window.__abyssalCoop) return;
    if (!game.ui?.screens?.menu || !game.scene?.scene) return setTimeout(start, 300);
    window.__abyssalCoop = new Coop(game);
  };
  start();
}
