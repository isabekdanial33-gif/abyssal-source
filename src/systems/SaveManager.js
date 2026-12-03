// Сохранения: версионированный формат, контрольная сумма, миграции, защита от повреждений.
// Автосохранения идут по кругу (3 штуки), у ручных слотов есть резервная копия (.bak),
// к каждому сохранению прикладывается миниатюра кадра.
import { hashStr } from '../core/utils.js';
import { storage } from '../core/storage.js';

export const SAVE_VERSION = 3;
const PREFIX = 'abyssal.save.';
const THUMB = 'abyssal.thumb.';
const META = 'abyssal.meta.v1';
export const AUTO_SLOTS = ['auto', 'auto2', 'auto3'];
export const MANUAL_SLOTS = ['slot1', 'slot2', 'slot3', 'slot4', 'slot5'];
export const SLOTS = ['quick', ...AUTO_SLOTS, ...MANUAL_SLOTS];

export class SaveManager {
  constructor(game) {
    this.game = game;
    this.lastWrite = 0;
  }

  wrap(data, kind) {
    const payload = JSON.stringify(data);
    return JSON.stringify({
      format: 'ABYSSAL_SAVE',
      version: SAVE_VERSION,
      time: Date.now(),
      kind,
      checksum: hashStr(payload),
      summary: {
        chapter: data.chapter,
        zone: data.zone,
        zoneName: data.zoneName,
        objective: data.objectiveTitle,
        playtime: data.playtime,
        difficulty: data.difficulty,
        health: Math.round(data.player?.health ?? 100)
      },
      data: payload
    });
  }

  /** Запись в слот. kind: manual | auto | quick | exit. thumb — dataURL миниатюры (необязательно). */
  write(slot, data, { kind = 'manual', thumb = null, silent = false } = {}) {
    try {
      const raw = this.wrap(data, kind);
      // предыдущая версия слота остаётся резервной копией
      const prev = storage.get(PREFIX + slot);
      if (prev && this.check(prev)) storage.set(PREFIX + slot + '.bak', prev);
      if (storage.set(PREFIX + slot, raw) === false) throw new Error('storage');
      if (storage.get(PREFIX + slot) !== raw) throw new Error('verify');
      if (thumb) storage.set(THUMB + slot, thumb);
      else storage.remove(THUMB + slot);
      this.lastWrite = Date.now();
      return true;
    } catch (e) {
      console.error('[Save] запись не удалась', e);
      if (!silent) this.game.ui?.notify(this.game.t('save.failed'));
      return false;
    }
  }

  /** Автосохранение: auto → auto2 → auto3 сдвигаются, новое ложится в auto. */
  writeAuto(data, opts = {}) {
    for (let i = AUTO_SLOTS.length - 1; i > 0; i--) {
      const from = AUTO_SLOTS[i - 1];
      const to = AUTO_SLOTS[i];
      const raw = storage.get(PREFIX + from);
      if (raw && this.check(raw)) {
        storage.set(PREFIX + to, raw);
        const th = storage.get(THUMB + from);
        if (th) storage.set(THUMB + to, th);
        else storage.remove(THUMB + to);
      }
    }
    return this.write('auto', data, { kind: 'auto', ...opts });
  }

  check(raw) {
    try {
      const w = JSON.parse(raw);
      return !!w && w.format === 'ABYSSAL_SAVE' && typeof w.data === 'string' && hashStr(w.data) === w.checksum;
    } catch {
      return false;
    }
  }

  parse(raw) {
    if (!raw) return { ok: false, error: 'empty' };
    let w;
    try {
      w = JSON.parse(raw);
    } catch {
      return { ok: false, error: 'corrupt' };
    }
    if (!w || w.format !== 'ABYSSAL_SAVE' || typeof w.data !== 'string') return { ok: false, error: 'corrupt' };
    if (hashStr(w.data) !== w.checksum) return { ok: false, error: 'checksum' };
    let data;
    try {
      data = JSON.parse(w.data);
    } catch {
      return { ok: false, error: 'corrupt' };
    }
    if (w.version > SAVE_VERSION) return { ok: false, error: 'newer' };
    data = this.migrate(data, w.version);
    if (!this.validate(data)) return { ok: false, error: 'invalid' };
    return { ok: true, data, time: w.time };
  }

  /** Возвращает {ok, data, error, restored}. Повреждённый слот восстанавливается из резервной копии. */
  read(slot) {
    const r = this.parse(storage.get(PREFIX + slot));
    if (r.ok || r.error === 'empty' || r.error === 'newer') return r;
    const b = this.parse(storage.get(PREFIX + slot + '.bak'));
    if (b.ok) {
      storage.set(PREFIX + slot, storage.get(PREFIX + slot + '.bak'));
      return { ...b, restored: true };
    }
    return r;
  }

  info(slot) {
    const raw = storage.get(PREFIX + slot);
    if (!raw) return null;
    let w = null;
    try {
      w = JSON.parse(raw);
    } catch {
      /* повреждено */
    }
    const valid = this.check(raw) && w.version <= SAVE_VERSION;
    const bak = !valid && this.check(storage.get(PREFIX + slot + '.bak') || '');
    return { slot, time: w?.time, kind: w?.kind, summary: w?.summary || {}, valid: valid || bak, restorable: bak };
  }

  thumb(slot) {
    return storage.get(THUMB + slot) || null;
  }

  list(slots = SLOTS) {
    return slots.map((s) => this.info(s) || { slot: s, empty: true });
  }

  latest() {
    let best = null;
    for (const i of this.list()) if (i && i.valid && (!best || i.time > best.time)) best = i;
    return best;
  }

  remove(slot) {
    for (const k of [PREFIX + slot, PREFIX + slot + '.bak', THUMB + slot]) storage.remove(k);
  }

  migrate(data, from) {
    // v1 → v2: инвентарь стал массивом объектов {id, n}
    if (from < 2 && Array.isArray(data.inventory) && typeof data.inventory[0] === 'string') {
      data.inventory = data.inventory.map((id) => ({ id, n: 1 }));
    }
    // v2 → v3: добавлены доказательства и хронология
    if (from < 3) {
      data.evidence = data.evidence || [];
      data.timeline = data.timeline || [];
    }
    return data;
  }

  validate(d) {
    if (!d || typeof d !== 'object') return false;
    if (typeof d.chapter !== 'number' || typeof d.zone !== 'string') return false;
    if (!d.player || !Array.isArray(d.player.pos) || d.player.pos.length !== 3 || d.player.pos.some((v) => !Number.isFinite(v))) return false;
    if (!Array.isArray(d.inventory) || typeof d.flags !== 'object') return false;
    return true;
  }

  // ---------- мета-прогресс (дополнительные материалы) ----------
  meta() {
    try {
      return JSON.parse(storage.get(META)) || { endings: [], docs: [], recs: [] };
    } catch {
      return { endings: [], docs: [], recs: [] };
    }
  }
  unlock(kind, id) {
    const m = this.meta();
    m[kind] = m[kind] || [];
    if (!m[kind].includes(id)) m[kind].push(id);
    try {
      storage.set(META, JSON.stringify(m));
    } catch {
      /* без мета-прогресса */
    }
  }
}
