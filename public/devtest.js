// Тестовый прогон (только для разработки): ускоренное прохождение без рендера.
const g = window.__abyssal;
export const STEP = (n = 60) => { for (let i = 0; i < n; i++) { g.update(1 / 60); g.input.endFrame(); } };
export const RUN = async (cond, max = 400) => {
  for (let i = 0; i < max; i++) {
    STEP(30);
    await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
    const b = g.ui.choiceBox.querySelector('button');
    if (b) b.click();
    if (cond()) return true;
  }
  return false;
};
export const find = (f) => [...g.interaction.items].find(f);
export const tp = (x, y, z, yaw = 0) => g.player.spawn(new g.player.pos.constructor(x, y, z), yaw);
export const L = () => g.streaming.layout;
export async function boot() {
  for (let i = 0; i < 100 && (!g.audio || g.mode === 'boot'); i++) await new Promise((r) => setTimeout(r, 200));
  g.settings.data.voiceMode = 'off';
  await g.audio.init();
  g.mode = 'menu';
  await g.toMainMenu(true);
  // пролог в тестах пропускается
  const sk = setInterval(() => { if (g.cutscenes?.active && !window.__watchPrologue) g.cutscenes.active.skip = true; }, 50);
  setTimeout(() => clearInterval(sk), 120000);
  const p = g.newGame('normal');
  await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
  STEP(10);
  await p;
  g.ui.closeModal();
}
/** Перенос в главу n (через сохранение-заготовку). */
export async function jump(ch) {
  await boot();
  const sets = { 2: ['B', 'C', 'B2', 'C2'], 3: ['D', 'D2'], 4: ['E', 'E2'], 5: ['F', 'G', 'H', 'F2'], 6: ['I', 'I2'] };
  const spawn = { 2: null, 3: 'spawn_D', 4: 'spawn_E', 5: 'spawn_F', 6: 'spawn_I' };
  g.story.chapter = ch;
  if (ch === 2) return;
  await g.story.travel(sets[ch], spawn[ch], { hold: 50 });
  g.story.setChapter(ch);
}
window.DT = { g, STEP, RUN, find, tp, L, boot, jump };

// ---------- полный прогон глав IV–VI ----------
const y = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
const W = async (n = 60) => { for (let i = 0; i < n; i += 30) { STEP(30); await y(); const b = g.ui.choiceBox.querySelector('button'); if (b) b.click(); } };
const at = (zid, c, r, dy = 0.05) => { const z = g.streaming.get(zid); const p = g.nav.center(z, c, r); tp(p.x, p.y + dy, p.z); };
export async function full() {
  const log = [];
  const note = (k, v) => log.push(k + ': ' + JSON.stringify(v));
  const st = () => ({ z: g.streaming.current?.id, p: [g.player.pos.x | 0, g.player.pos.y | 0, g.player.pos.z | 0], ground: g.player.body.onGround, mode: g.player.mode, hp: Math.round(g.player.health) });
  await jump(4); await W(120); note('E spawn', st());
  g.story.readDocument('e_track_map'); g.ui.closeModal(); await W(120);
  g.flags.e_light = true; g.flags.e_switch = true; g.lighting.setGroupState('E:platform', 'on');
  g.story.calls.e_switch(g); await W(30); note('C3 unlocked', g.doors.get('E_C3')?.unlocked);
  at('E', 22, 11); await W(400); note('platform', st());
  at('E', 44, 11, 0.1); await W(120); note('junction', { ...st(), F: g.streaming.isLoaded('F') });
  g.doors.get('E_C3').open(); await W(400);
  at('E', 44, 5, 0.2); await W(120); note('C3 stairs', st());
  at('F', 16, 22, 0.1); await W(200); note('F enter', { ...st(), ch: g.story.chapter, loaded: [...g.streaming.zones.keys()] });
  g.flags.pumps_on = true; await W(60 * 32); note('drained', { d: g.flags.res_drained, lvl: g.streaming.get('F').waterLevels });
  [...g.interaction.items].find((i) => i.item === 'valve_handle')?.interact();
  g.flags.sluice_open = true; g.doors.get('F_sluice').forceUnlock(true); await W(400);
  at('F', 27, 15, 0.1); await W(120); note('reservoir floor', st());
  at('G', 1, 14, 0.1); await W(200); note('G enter', st());
  at('G', 10, 14, 0.1); await W(300); note('bridge1', st());
  at('G', 24, 23, 0.1); await W(120); note('lower ledge', st());
  at('G', 28, 13, 0.1); await W(120); note('platformB', st());
  g.flags.archive_code = true; await g.story.ensureZones(['F', 'G', 'H']); g.doors.get('G_archive').forceUnlock(true); await W(400);
  at('H', 10, 15, 0.1); await W(200); note('H enter', { ...st(), loaded: [...g.streaming.zones.keys()] });
  g.story.readDocument('h_video'); g.ui.closeModal(); await W(600); note('truth', { t: g.flags.c5_truth_done, obj: g.objectives.active.map((o) => o.id) });
  g.story.calls.h_core(g); for (let i = 0; i < 200 && !(g.streaming.isLoaded('I') && g.running); i++) await W(30);
  await W(120); note('I spawn', { ...st(), ch: g.story.chapter });
  at('I', 30, 22, 0.1); await W(120); note('I corridor', st());
  g.flags.verified = true; g.flags.heart_open = true; g.doors.get('I_heart').forceUnlock(true); await W(400);
  at('I', 28, 10, 0.1); await W(120); note('I console', st());
  return log;
}
window.DT.full = full;
export async function ending(id) {
  await jump(6);
  await W(60);
  g.inventory.add('data_drive'); g.flags.verified = true;
  let done = false;
  g.story.runEnding(id).then(() => (done = true));
  for (let i = 0; i < 4000 && !done; i++) { await W(30); }
  return { done, credits: g.ui.screens.credits.classList.contains('show'), text: g.ui.endText.textContent.slice(0, 60) };
}
window.DT.ending = ending;
export async function view(zid, c, r, yaw = 0, pitch = 0, flash = true) {
  const z = g.streaming.get(zid);
  const p = g.nav.center(z, c, r);
  tp(p.x, p.y + 0.05, p.z, yaw);
  g.player.pitch = pitch;
  if (flash && !g.flashlight.on) g.flashlight.toggle(true);
  if (!flash && g.flashlight.on) g.flashlight.toggle(false);
  for (let i = 0; i < 8; i++) { STEP(10); await y(); }
  g.player.trauma = 0;
  g.player.updateCamera(0);
  g.scene.update(0.016);
  g.lighting.update(0.016, g.scene.camera);
  g.scene.render(0.016);
  return [g.streaming.current?.id, Math.round(g.player.pos.y)];
}
window.DT.view = view;
window.DT.set = async (ids, sp) => { await g.story.travel(ids, sp, { hold: 20 }); };

// ---------- проход глав I–II через настоящие интерактивные объекты ----------
const PR = (i) => { try { const p = i.opts?.prompt ?? i.getPrompt?.(g); return typeof p === 'function' ? p(g) : p; } catch { return ''; } };
const findI = (zone, re) => [...g.interaction.items].find((i) => i.zone === zone && (re.test(String(PR(i) || '')) || re.test(String(i.id || ''))));
const near = async (zone, c, r) => { at(zone, c, r); await W(30); };
const use = async (zone, re, c, r, n = 120) => {
  if (c != null) await near(zone, c, r);
  const it = findI(zone, re);
  if (!it) throw new Error('нет объекта ' + re + ' в ' + zone);
  it.interact(g);
  await W(n);
  return it;
};
const board = async (want) => {
  for (let i = 0; i < 30 && !document.querySelector('.modal button'); i++) await W(10);
  const rows = [...document.querySelectorAll('.modal .pz-row, .modal .row')];
  const names = { light: 'Освещение', vent: 'Вентиляция', pump: 'насос', radio: 'Радиотерминал', door: 'Гермодверь' };
  for (const [k, on] of Object.entries(want)) {
    const row = [...document.querySelectorAll('.modal .pz-row')].find((e) => e.textContent.includes(names[k]));
    const b = row?.querySelector('button');
    if (b && (b.textContent.includes('ВКЛ') && !b.textContent.includes('ВЫКЛ')) !== on) b.click();
  }
  [...document.querySelectorAll('.modal button')].find((b) => b.textContent.includes('ПРИМЕНИТЬ'))?.click();
  await W(30);
  const msg = document.querySelector('.modal')?.innerText.split('\n').slice(-3).join(' ');
  g.ui.closeModal();
  await W(20);
  void rows;
  return msg;
};
export async function ch12() {
  const log = [];
  try {
    await ch12run(log);
  } catch (e) {
    log.push('ОШИБКА: ' + e.message + ' | flags ' + JSON.stringify(g.flags).slice(0, 300));
  }
  return log;
}
async function ch12run(log) {
  const note = (k) => log.push(k + ' | ch' + g.story.chapter + ' | ' + g.objectives.active.map((o) => o.id + ':' + Object.entries(o.tasks).map(([t, v]) => t + (v ? '✓' : '·')).join(',')).join(' ') + ' | hp' + Math.round(g.player.health) + ' ' + g.player.mode);
  await boot();
  g.ai.configure({ enabled: false });
  for (let i = 0; i < 40 && !g.objectives.active.length; i++) { await W(30); await new Promise((r) => setTimeout(r, 100)); }
  note('старт');
  await use('A', /^A:crowbar/, 1, 1);
  await use('A', /Разжать/, 2, 3, 300);
  await new Promise((r) => setTimeout(r, 1500));
  await W(300);
  note('створки');
  await use('A', /^A:fuse/, 7, 5);
  await use('A', /предохранитель/, 6, 4, 400);
  await new Promise((r) => setTimeout(r, 2800));
  await W(60);
  note('питание');
  await near('A', 8, 4);
  g.doors.get('A_B1').interact(g);
  await new Promise((r) => setTimeout(r, 2800));
  for (let i = 0; i < 20; i++) await W(60);
  note('шлюз');
  await near('B', 1, 9);
  await W(120);
  note('тоннели');
  await use('B', /генератор/, 10, 4, 200);
  note('генератор');
  await use('B', /распределение нагрузки/, 11, 3, 30);
  log.push('щит: ' + (await board({ light: true, radio: true })));
  note('щит');
  await use('B', /связь/, 23, 6, 60);
  for (let i = 0; i < 200 && g.story.chapter < 2; i++) { await W(60); if (i % 10 === 0) await new Promise((r) => setTimeout(r, 200)); }
  await W(300);
  note('радио');
  // глава II: колодец и Ж-1
  await use('B', /распределение нагрузки/, 11, 3, 30);
  log.push('щит: ' + (await board({ light: false, radio: false, pump: true })));
  for (let i = 0; i < 40 && !g.flags.well_drained; i++) await W(120);
  note('колодец');
  await use('B', /распределение нагрузки/, 11, 3, 30);
  log.push('щит: ' + (await board({ pump: false, door: true, radio: true })));
  note('привод Ж-1');
  await near('B', 20, 12);
  g.doors.get('B_J1').interact(g);
  await W(300);
  await near('C', 1, 6);
  for (let i = 0; i < 20; i++) await W(60);
  note('жилой блок');
}
window.DT.ch12 = ch12;

// ---------- проверка погони ----------
export async function chaseTest(zid = 'A', c = 1, r = 4, dx = 12, dz = 0, opts = {}) {
  const z = g.streaming.get(zid);
  const p0 = g.nav.center(z, c, r);
  tp(p0.x, p0.y + 0.05, p0.z, -Math.PI / 2);
  g.player.health = 100;
  g.player.mode = 'normal';
  g.ai.enabled = true;
  g.ai.zone = z;
  g.ai.toDormant(true);
  const P = g.player.pos;
  g.ai.spawnAt(new P.constructor(P.x + dx, P.y, P.z + dz), opts.state || 'listening');
  const log = [];
  for (let i = 0; i < (opts.frames || 360); i += 3) {
    if (opts.flee) {
      // игрок убегает по оси -x
      g.player.pos.x -= 0.05 * 3 * (opts.flee || 1);
    }
    STEP(3);
    await y();
    const a = g.ai;
    if (i % 15 === 0) log.push([i, a.state, a.body.pos.distanceTo(P).toFixed(1), a.speed.toFixed(1), Math.round(g.player.health), g.player.mode, a.crawl?.toFixed(1)].join(' '));
    if (g.player.mode === 'dead' || g.story.deathPending) { log.push('DEAD at ' + i); break; }
  }
  return log.join('\n');
}
window.DT && (window.DT.chaseTest = chaseTest);
