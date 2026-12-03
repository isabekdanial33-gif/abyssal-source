// Потоковая загрузка зон: раскладка зон в мире по связям, построение с индикатором прогресса,
// выгрузка с освобождением памяти, запросы «где игрок», вода, лестницы, триггеры.
import * as THREE from 'three';
import '../world/Decorate.js';
import { ZoneBuilder, CELL } from '../world/ZoneBuilder.js';
import '../world/EntityAPI.js';
import { DIRS } from '../world/gridParse.js';
import { parseGrid } from '../world/gridParse.js';
import { ZONES } from '../world/zones/index.js';
import { Door } from '../entities/Door.js';
import { logOnce, yieldFrame } from '../core/utils.js';

export class Zone {
  constructor(game, b) {
    this.game = game;
    this.id = b.def.id;
    this.def = b.def;
    this.origin = b.origin;
    this.grid = b.grid;
    this.group = b.group;
    this.colliders = b.colliders;
    this.lairs = b.lairs;
    this.patrol = b.patrol;
    this.ladders = b.ladders;
    this.anchors = b.anchors;
    this.movables = b.movables;
    this.triggers = b.triggers;
    this.entities = b.entities;
    this.waterMeshes = b.waterMeshes;
    this.waterLevels = {};
    this.disposables = b.disposables;
    this.doors = [];
    this.doorAt = new Map();
    this.fixtures = [];
    this.emitters = [];
    this.data = b.data || {}; // произвольное состояние зоны (механизмы)
    const minx = this.origin.x, minz = this.origin.z;
    this.bounds = { minx, minz, maxx: minx + this.grid.cols * CELL, maxz: minz + this.grid.rows * CELL };
  }
  contains(x, z) {
    const b = this.bounds;
    return x >= b.minx && x < b.maxx && z >= b.minz && z < b.maxz;
  }
  cellAtWorld(x, z) {
    const c = Math.floor((x - this.origin.x) / CELL), r = Math.floor((z - this.origin.z) / CELL);
    return this.grid.at(c, r);
  }
}

export class LevelStreamingManager {
  constructor(game) {
    this.game = game;
    this.zones = new Map(); // загруженные
    this.layout = this.computeLayout();
    this.current = null;
    this._ladders = [];
  }

  /** Раскладка: начало зон из явных origin и цепочек связей. */
  computeLayout() {
    const out = {};
    const grids = {};
    for (const [id, def] of Object.entries(ZONES)) grids[id] = parseGrid(def);
    const extraEdges = {};
    for (const id of Object.keys(ZONES)) extraEdges[id] = [];
    const queue = [];
    for (const [id, def] of Object.entries(ZONES))
      if (def.origin) {
        out[id] = new THREE.Vector3(...def.origin);
        queue.push(id);
      }
    let guard = 0;
    while (queue.length && guard++ < 100) {
      const id = queue.shift();
      const def = ZONES[id];
      for (const l of def.links || []) {
        const d = DIRS[l.dir];
        const myCell = grids[id].at(l.cell[0], l.cell[1]);
        const other = grids[l.to];
        if (!other || !myCell) {
          console.warn('[Layout] неверная связь', id, l);
          continue;
        }
        const oc = other.at(l.toCell[0], l.toCell[1]);
        if (!oc) {
          console.warn('[Layout] нет ячейки', l.to, l.toCell);
          continue;
        }
        extraEdges[l.to].push(`${l.toCell[0]},${l.toCell[1]},${d.opp}`);
        if (out[l.to]) continue;
        const O = out[id];
        out[l.to] = new THREE.Vector3(
          O.x + (l.cell[0] + d.dc) * CELL - l.toCell[0] * CELL,
          O.y + myCell.h - oc.h,
          O.z + (l.cell[1] + d.dr) * CELL - l.toCell[1] * CELL
        );
        queue.push(l.to);
      }
    }
    this.extraEdges = extraEdges;
    for (const id of Object.keys(ZONES)) if (!out[id]) console.warn('[Layout] зона без расположения', id);
    return out;
  }

  isLoaded(id) {
    return this.zones.has(id);
  }

  /** Загрузить набор зон (остальные выгрузить). onProgress(0..1, label). */
  async enterSet(ids, onProgress = () => {}) {
    for (const id of [...this.zones.keys()]) if (!ids.includes(id)) this.unload(id);
    const todo = ids.filter((id) => !this.zones.has(id));
    for (let i = 0; i < todo.length; i++) {
      await this.load(todo[i], (p, label) => onProgress((i + p) / todo.length, label));
    }
    onProgress(1);
    this.refreshLadders();
  }

  async load(id, onProgress = () => {}) {
    const def = ZONES[id];
    if (!def) throw new Error('Нет зоны ' + id);
    const g = this.game;
    onProgress(0.05, def.name);
    await yieldFrame();
    if (def.calls) Object.assign(g.story.calls, def.calls);
    const b = new ZoneBuilder(g, def, this.layout[id]);
    for (const e of this.extraEdges[id] || []) b.linkEdges.add(e);
    b.buildGrid();
    onProgress(0.35, def.name);
    await yieldFrame();
    // Двери нужны до build(), чтобы зона могла ими управлять
    const zoneShell = { id, group: b.group };
    void zoneShell;
    try {
      def.build?.(b, g);
    } catch (e) {
      console.error('[Zone] ошибка построения зоны', id, e);
    }
    try {
      b.decorateExtra?.(); // трещины, припасы
    } catch (e) {
      console.error('[Zone] декор', id, e);
    }
    onProgress(0.7, def.name);
    await yieldFrame();
    b.finalize();
    const zone = new Zone(g, b);
    for (const ds of b.doorSpecs) {
      const d = new Door(g, zone, ds);
      zone.doors.push(d);
      zone.doorAt.set(ds.cell.c + ',' + ds.cell.r, d);
    }
    for (const c of zone.colliders) g.physics.addStatic(c);
    zone.fixtures = g.lighting.addFixtures(zone, b.fixtures);
    for (const e of b.emitters) zone.emitters.push(g.audio.addEmitter(e));
    g.scene.scene.add(zone.group);
    this.zones.set(id, zone);
    try {
      def.onLoad?.(g, zone);
    } catch (e) {
      console.error('[Zone] onLoad', id, e);
    }
    // Предварительная компиляция шейдеров, чтобы не было рывков при первом взгляде
    try {
      g.scene.renderer.compile(g.scene.scene, g.scene.camera);
    } catch {
      /* компиляция не критична */
    }
    onProgress(1, def.name);
    await yieldFrame();
    return zone;
  }

  unload(id) {
    const z = this.zones.get(id);
    if (!z) return;
    const g = this.game;
    try {
      z.def.onUnload?.(g, z);
    } catch (e) {
      console.error(e);
    }
    for (const c of z.colliders) g.physics.removeStatic(c);
    for (const d of z.doors) d.dispose();
    for (const e of z.entities) e.dispose?.();
    g.interaction.clearZone(id);
    g.lighting.removeZone(id);
    g.audio.removeZone(id);
    g.physics.clearZone(id);
    g.scene.scene.remove(z.group);
    for (const geo of z.disposables) geo.dispose?.();
    z.group.traverse((o) => {
      if (o.isMesh && o.material && o.material.map && o.material.map.isCanvasTexture && o.material.userData?.ownTexture) o.material.map.dispose();
    });
    this.zones.delete(id);
    if (this.current === z) this.current = null;
    this.refreshLadders();
  }

  unloadAll() {
    for (const id of [...this.zones.keys()]) this.unload(id);
  }

  refreshLadders() {
    this._ladders = [];
    for (const z of this.zones.values()) this._ladders.push(...z.ladders);
  }
  get ladders() {
    return this._ladders;
  }

  zoneAt(pos) {
    let best = null, bestD = Infinity;
    for (const z of this.zones.values()) {
      if (!z.contains(pos.x, pos.z)) continue;
      const cell = z.cellAtWorld(pos.x, pos.z);
      if (!cell) continue;
      const open = cell.walk || cell.kind === 'void' || cell.kind === 'glass';
      // перекрывающиеся карты: глухая ячейка одной зоны не должна «перебивать» открытую другой
      const d = Math.abs(pos.y - (z.origin.y + cell.h)) + (open ? 0 : 1000);
      if (d < bestD) {
        best = z;
        bestD = d;
      }
    }
    return best;
  }
  cellAt(pos) {
    const z = this.zoneAt(pos);
    if (!z) return null;
    const cell = z.cellAtWorld(pos.x, pos.z);
    return cell ? { zone: z, cell } : null;
  }
  waterAt(x, z) {
    for (const zone of this.zones.values()) {
      if (!zone.contains(x, z)) continue;
      const cell = zone.cellAtWorld(x, z);
      if (!cell || cell.kind !== 'water') continue;
      const off = cell.lg.waterGroup ? zone.waterLevels[cell.lg.waterGroup] || 0 : 0;
      const level = zone.origin.y + cell.h - 0.08 + off;
      const floor = zone.origin.y + cell.h - cell.depth;
      if (level <= floor + 0.02) return null;
      // только если игрок примерно на уровне этой зоны
      const py = this.game.player.pos.y;
      if (py > level + 2 || py < floor - 3) continue;
      return { level, floor, deep: level - floor > 1.3 };
    }
    return null;
  }
  anchor(name) {
    for (const z of this.zones.values()) if (z.anchors[name]) return z.anchors[name].clone();
    return null;
  }
  get(id) {
    return this.zones.get(id);
  }

  update(dt) {
    const g = this.game;
    const p = g.player.pos;
    const z = this.zoneAt(p);
    if (z && z !== this.current) {
      const prev = this.current;
      this.current = z;
      g.events.emit('zone:enter', z, prev);
    }
    // триггеры
    for (const zone of this.zones.values()) {
      for (const t of zone.triggers) {
        if (t.fired && t.once !== false) continue;
        if (t.id && t.once !== false && g.state.triggers[t.id]) {
          t.fired = true;
          continue;
        }
        const inside = p.x >= t.min[0] && p.x <= t.max[0] && p.z >= t.min[2] && p.z <= t.max[2] && p.y >= t.min[1] && p.y <= t.max[1];
        if (inside && !t.inside) {
          if (t.cond && !t.cond(g)) continue;
          t.inside = true;
          t.fired = true;
          if (t.id) g.state.triggers[t.id] = true;
          try {
            t.onEnter?.(g, zone);
          } catch (e) {
            console.error('[Trigger]', t.id, e);
          }
        } else if (!inside) t.inside = false;
      }
      // логика зоны
      try {
        zone.def.update?.(g, zone, dt);
      } catch (e) {
        logOnce('zone-update-' + zone.id, 'ошибка update зоны', zone.id, e);
      }
      for (const d of zone.doors) d.update(dt);
      for (const e of zone.entities) e.update?.(dt);
    }
  }
}
