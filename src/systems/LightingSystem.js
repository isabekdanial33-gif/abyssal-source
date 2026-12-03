// Освещение: светильники зон («фикстуры») всегда видимы как светящиеся элементы,
// но реальный свет дают только N ближайших — из пула PointLight постоянного размера
// (количество источников в шейдере не меняется → нет перекомпиляций и просадок).
import * as THREE from 'three';
import { lampBulbGeometry } from '../world/props.js';
import { clamp, rand } from '../core/utils.js';

const bulbGeoCache = new Map();
function bulbGeo(type) {
  if (!bulbGeoCache.has(type)) bulbGeoCache.set(type, lampBulbGeometry(type));
  return bulbGeoCache.get(type);
}

export class LightingSystem {
  constructor(game) {
    this.game = game;
    this.fixtures = [];
    this.pool = [];
    this.poolSize = 6;
    this.hemi = new THREE.HemisphereLight(0x9fb0c0, 0x1a1410, 0.05);
    this.blackouts = [];
    this._t = 0;
    this._v = new THREE.Vector3();
  }

  init(scene, quality) {
    this.scene = scene;
    scene.add(this.hemi);
    this.setQuality(quality);
  }

  setQuality(q) {
    const n = q === 'low' ? 4 : q === 'medium' ? 6 : q === 'high' ? 8 : 12;
    for (const l of this.pool) this.scene.remove(l.light);
    this.pool = [];
    for (let i = 0; i < n; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 10, 1.6);
      light.castShadow = false;
      this.scene.add(light);
      this.pool.push({ light, fixture: null, fade: 0 });
    }
    this.poolSize = n;
  }

  /** Создаёт фикстуры зоны. */
  addFixtures(zone, specs) {
    const out = [];
    for (const f of specs) {
      const color = new THREE.Color(f.color);
      const m = new THREE.MeshStandardMaterial({
        color: 0x111111, emissive: color, emissiveIntensity: f.emissive ?? 2.5, roughness: 0.4
      });
      const mesh = new THREE.Mesh(bulbGeo(f.type === 'none' ? 'orb' : f.type), m);
      mesh.position.copy(f.pos);
      mesh.rotation.y = f.rot || 0;
      mesh.visible = f.type !== 'none';
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      zone.group.add(mesh);
      const fx = {
        ...f,
        color,
        mesh,
        mat: m,
        zoneRef: zone,
        level: f.state === 'off' ? 0 : 1,
        target: f.state === 'off' ? 0 : 1,
        phase: Math.random() * 10,
        flickerT: 0,
        baseEmissive: f.emissive ?? 2.5
      };
      this.game.atmo?.addShaft(zone, fx);
      this.fixtures.push(fx);
      out.push(fx);
    }
    return out;
  }

  removeZone(zoneId) {
    for (const f of this.fixtures) if (f.zone === zoneId) f.mat.dispose();
    this.fixtures = this.fixtures.filter((f) => f.zone !== zoneId);
    for (const p of this.pool) if (p.fixture && p.fixture.zone === zoneId) p.fixture = null;
  }

  setGroupState(group, state) {
    for (const f of this.fixtures) if (f.group === group) f.state = state;
  }
  /** Отключение света в радиусе на время (событие HorrorDirector). */
  blackout(center, radius, duration) {
    this.blackouts.push({ center: center.clone(), radius, until: this._t + duration });
    this.game.audio?.playAt('powerDown', center, { volume: 0.7 });
  }

  update(dt, camera) {
    this._t += dt;
    const t = this._t;
    this.blackouts = this.blackouts.filter((b) => b.until > t);
    const camPos = camera.position;
    // уровни фикстур
    for (const f of this.fixtures) {
      let lvl = 1;
      switch (f.state) {
        case 'off':
          lvl = 0;
          break;
        case 'flicker': {
          f.flickerT -= dt;
          if (f.flickerT <= 0) {
            f.flickOn = Math.random() < 0.82;
            f.flickerT = f.flickOn ? rand(0.05, 1.6) : rand(0.03, 0.18);
          }
          lvl = f.flickOn ? 0.9 + Math.random() * 0.1 : 0.05;
          break;
        }
        case 'pulse':
          lvl = 0.35 + 0.65 * Math.max(0, Math.sin(t * 2.2 + f.phase));
          break;
        case 'dim':
          lvl = 0.3;
          break;
        case 'dying':
          lvl = 0.5 + 0.3 * Math.sin(t * 13 + f.phase) * Math.sin(t * 3.1);
          if (Math.random() < 0.02) lvl = 0;
          break;
        case 'on':
        default:
          lvl = 1;
      }
      for (const b of this.blackouts) if (f.pos.distanceToSquared(b.center) < b.radius * b.radius) lvl = 0;
      if (this.game.atmo) lvl = this.game.atmo.disturb(f, lvl, dt);
      f.level = lvl;
      const em = f.baseEmissive * lvl;
      if (f._em !== em) {
        f.mat.emissiveIntensity = em;
        f._em = em;
      }
    }
    // выбор ближайших для пула
    const cands = [];
    const fwd = this._v.set(0, 0, -1).applyQuaternion(camera.quaternion);
    for (const f of this.fixtures) {
      if (f.level <= 0.01 || f.intensity <= 0) continue;
      const dx = f.pos.x - camPos.x, dy = f.pos.y - camPos.y, dz = f.pos.z - camPos.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > f.range + 22) continue;
      const facing = (dx * fwd.x + dy * fwd.y + dz * fwd.z) / (d || 1);
      const score = d * (facing < -0.3 && d > f.range ? 1.8 : 1) - (f.priority || 0) * 10;
      cands.push({ f, score });
    }
    cands.sort((a, b) => a.score - b.score);
    const want = new Set(cands.slice(0, this.pool.length).map((c) => c.f));
    // сохраняем уже назначенные, если они всё ещё в списке
    const free = [];
    for (const p of this.pool) {
      if (p.fixture && want.has(p.fixture)) want.delete(p.fixture);
      else {
        p.fixture = null;
        free.push(p);
      }
    }
    for (const f of want) {
      const p = free.pop();
      if (!p) break;
      p.fixture = f;
      p.fade = 0;
      p.light.position.copy(f.pos);
      if (f.type === 'tube' || f.type === 'panel') p.light.position.y -= 0.15;
      if (f.type === 'emergency' || f.type === 'flood') {
        // светит от стены
        p.light.position.x += Math.sin(f.rot || 0) * 0.3;
        p.light.position.z += Math.cos(f.rot || 0) * 0.3;
      }
      p.light.color.copy(f.color);
      p.light.distance = f.range;
    }
    for (const p of this.pool) {
      // Свободный источник гасим яркостью, а не visible: смена числа видимых источников
      // заставляет three.js пересобирать шейдеры всех материалов — это секундное зависание.
      if (!p.fixture) {
        p.light.intensity = 0;
        continue;
      }
      if (p.fixture.moving) p.light.position.copy(p.fixture.pos);
      p.fade = Math.min(1, p.fade + dt * 3);
      p.light.intensity = p.fixture.intensity * p.fixture.level * p.fade * 2.6;
    }
  }

  /** Освещённость точки (для ИИ: насколько игрок заметен). 0..1 */
  lightLevelAt(pos) {
    let sum = 0;
    for (const f of this.fixtures) {
      if (f.level <= 0.05) continue;
      const d = f.pos.distanceTo(pos);
      if (d > f.range) continue;
      sum += f.level * (f.intensity / 8) * (1 - d / f.range) ** 2;
    }
    return clamp(sum, 0, 1);
  }
}
