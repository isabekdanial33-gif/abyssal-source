// «Отголоски»: мелкие существа-порождения Эха. Всегда на четвереньках, быстрые и нервные.
// Бродят по зоне, идут на шум и свет фонаря, атакуют когтями (не убивают с одного удара).
// Их можно убить оружием: ломик/труба — два удара, топор — один.
import * as THREE from 'three';
import { EchoModel } from '../entities/EchoModel.js';
import { clamp, damp, rand, angleDiff } from '../core/utils.js';

const PER_CHAPTER = { 1: 0, 2: 2, 3: 3, 4: 3, 5: 4, 6: 4 };
const V3 = THREE.Vector3;

class Minion {
  constructor(sys, pos) {
    this.sys = sys;
    this.game = sys.game;
    this.model = new EchoModel({ scale: rand(0.58, 0.68), tint: 0xb9b1ad });
    this.model.group.visible = true;
    this.game.scene.scene.add(this.model.group);
    this.body = { pos: pos.clone(), vel: new V3(), radius: 0.24, height: 1.1, stepHeight: 0.4, onGround: true, tag: 'echo' };
    this.yaw = rand(0, Math.PI * 2);
    this.state = 'wander';
    this.stateT = 0;
    this.hp = 2;
    this.alive = true;
    this.path = null;
    this.pathIdx = 0;
    this.speed = 0;
    this.lostT = 0;
    this.attackCD = 0;
    this.chirpT = rand(3, 8);
    this.model.onFootstep = (p, i) => {
      if (this.distToPlayer() < 18) this.game.audio.playAt('echoStep', p, { volume: this.state === 'hunt' ? 0.55 : 0.3, ref: 1.6, rate: 1.35 });
    };
  }
  distToPlayer() {
    return this.body.pos.distanceTo(this.game.player.pos);
  }
  hitCenter() {
    return this.body.pos.clone().setY(this.body.pos.y + 0.55);
  }
  get hitRadius() {
    return 0.45;
  }
  headPos() {
    return this.body.pos.clone().setY(this.body.pos.y + 0.75);
  }
  setState(s) {
    if (this.state === s) return;
    this.state = s;
    this.stateT = 0;
    this.path = null;
    if (s === 'hunt') this.game.audio.playAt('echoScream', this.headPos(), { volume: 0.6, ref: 3, rate: 1.55 });
  }

  onMeleeHit(w, dir) {
    if (!this.alive) return;
    this.hp -= w.dmg;
    this.knock = dir.clone().multiplyScalar(5);
    if (this.hp <= 0) return this.die();
    this.setState('stunned');
    this.stunDur = w.stun * 0.8;
    this.game.audio.playAt('echoGrowl', this.headPos(), { volume: 0.8, rate: 1.6 });
  }
  die() {
    this.alive = false;
    this.state = 'dead';
    this.stateT = 0;
    this.game.audio.playAt('echoScream', this.headPos(), { volume: 0.7, rate: 1.9 });
    this.game.flags.minion_kills = (this.game.flags.minion_kills || 0) + 1;
    this.game.events.emit('minion:killed');
  }

  goTo(pos) {
    if (!pos) return false;
    const path = this.game.nav.findPath(this.sys.zone, this.body.pos, pos, { maxIter: 3000 });
    if (!path || !path.length) {
      this.path = null;
      return false;
    }
    this.path = path;
    this.pathIdx = path.length > 1 ? 1 : 0;
    return true;
  }

  sees() {
    const g = this.game, p = g.player;
    if (p.mode === 'hidden' || p.mode === 'dead') return false;
    const eye = this.headPos();
    const chest = p.pos.clone().setY(p.pos.y + (p.crouching ? 0.8 : 1.3));
    const d = chest.clone().sub(eye);
    const dist = d.length();
    const light = g.lighting.lightLevelAt(chest);
    let range = 8 + light * 8 + (g.flashlight.on ? 8 * (g.flashlight.level || 1) : 0);
    if (p.crouching) range *= 0.6;
    if (dist > range) return false;
    const f = new V3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    if (dist > 3 && f.dot(d.setY(0).normalize()) < 0.25) return false; // вплотную — чует
    return g.physics.lineOfSight(eye, chest);
  }

  hear(pos, radius) {
    if (!this.alive || this.state === 'hunt' || this.state === 'stunned') return;
    const walls = this.game.nav.wallsBetween(this.sys.zone, this.body.pos, pos);
    if (this.body.pos.distanceTo(pos) > radius * Math.pow(0.45, walls) * 1.1) return;
    this.investigate = this.game.nav.randomNear(this.sys.zone, pos, 1) || pos.clone();
    this.setState('investigate');
  }

  update(dt) {
    const g = this.game;
    this.stateT += dt;
    const dist = this.distToPlayer();
    // далеко и не видно — экономим: без анимации
    const far = dist > 45;
    this.model.group.visible = !far || this.state === 'hunt';
    if (!this.alive) {
      // тело дёргается и через время исчезает
      if (this.stateT < 1.2) this.animate(dt, { stagger: 1, attack: 0 });
      if (this.stateT > 25 && !this.sys.inView(this.body.pos)) this.remove = true;
      return;
    }
    // провалился за пределы мира — убрать
    if (this.body.pos.y < this.sys.zone.origin.y - 30) {
      this.remove = true;
      return;
    }
    const p = g.player;
    const seen = dist < 30 && this.sees();
    this.attackCD = Math.max(0, this.attackCD - dt);
    switch (this.state) {
      case 'wander': {
        this.speedT = 1.3;
        if (seen) {
          this.seenT = (this.seenT || 0) + dt;
          if (this.seenT > 0.5) this.setState('hunt');
        } else this.seenT = 0;
        if (!this.path || this.pathIdx >= this.path.length) {
          this.waitT = (this.waitT ?? rand(1, 4)) - dt;
          this.speedT = 0;
          if (this.waitT <= 0) {
            this.waitT = null;
            this.goTo(g.nav.randomNear(this.sys.zone, this.body.pos, 6));
          }
        }
        break;
      }
      case 'investigate': {
        this.speedT = 3.2;
        if (seen) this.setState('hunt');
        else if (!this.path) {
          if (!this.goTo(this.investigate) || this.stateT > 12) this.setState('wander');
        } else if (this.pathIdx >= this.path.length) {
          this.speedT = 0;
          if (this.stateT > 6) this.setState('wander');
        }
        break;
      }
      case 'hunt': {
        this.speedT = 4.6;
        if (seen) {
          this.lostT = 0;
          this.last = p.pos.clone();
        } else this.lostT += dt;
        if (this.lostT > 6 || p.mode === 'hidden') {
          this.investigate = this.last;
          this.setState('investigate');
          break;
        }
        const same = Math.abs(p.pos.y - this.body.pos.y) < 0.6;
        if (seen && same && dist < 12 && g.nav.clearLine(this.body.pos, p.pos, 0.24)) {
          this.direct = p.pos.clone();
          this.path = null;
        } else {
          this.direct = null;
          this.repathT = (this.repathT || 0) - dt;
          if (this.repathT <= 0 || !this.path) {
            this.repathT = 0.5;
            this.goTo(this.last || p.pos);
          }
        }
        if (dist < 1.5 && seen && this.attackCD <= 0) this.setState('attack');
        break;
      }
      case 'attack': {
        this.speedT = 0;
        this.direct = null;
        this.yaw += angleDiff(this.yaw, Math.atan2(p.pos.x - this.body.pos.x, p.pos.z - this.body.pos.z)) * Math.min(1, dt * 10);
        if (this.stateT > 0.32 && !this.hitDone) {
          this.hitDone = true;
          if (dist < 1.8 && p.mode !== 'hidden' && p.mode !== 'dead') {
            g.audio.playAt('echoSlash', this.headPos(), { volume: 0.8, rate: 1.3 });
            p.damage(22 * (g.difficulty?.damage || 1), 'echo');
          }
        }
        if (this.stateT > 0.8) {
          this.hitDone = false;
          this.attackCD = 1.1;
          this.setState('hunt');
        }
        break;
      }
      case 'stunned': {
        this.speedT = 0;
        if (this.stateT > (this.stunDur || 1.2)) {
          // после удара — отскакивает и снова бросается, либо убегает
          this.setState(Math.random() < 0.6 ? 'hunt' : 'flee');
        }
        break;
      }
      case 'flee': {
        this.speedT = 4.8;
        if (!this.path) {
          const away = this.body.pos.clone().sub(p.pos).setY(0).normalize().multiplyScalar(12).add(this.body.pos);
          if (!this.goTo(g.nav.randomNear(this.sys.zone, away, 3))) this.setState('wander');
        }
        if (this.stateT > 6) this.setState('wander');
        break;
      }
    }
    // щебет-хрип время от времени
    this.chirpT -= dt;
    if (this.chirpT <= 0 && dist < 25) {
      this.chirpT = this.state === 'hunt' ? rand(1.5, 3) : rand(6, 14);
      g.audio.playAt('echoClick', this.headPos(), { volume: 0.55, ref: 2, rate: 1.4 });
    }
    this.move(dt);
    if (!far) this.animate(dt, { stagger: this.state === 'stunned' ? 1 - this.stateT / (this.stunDur || 1.2) : 0, attack: this.state === 'attack' ? clamp(this.stateT / 0.3, 0, 1) : 0 });
  }

  move(dt) {
    const g = this.game;
    const pos = this.body.pos;
    if (this.knock) {
      g.physics.moveCharacter(this.body, this.knock.x * dt, this.knock.z * dt, dt);
      this.knock.multiplyScalar(Math.max(0, 1 - dt * 6));
      if (this.knock.lengthSq() < 0.01) this.knock = null;
    }
    let goal = this.direct;
    if (!goal && this.path) {
      while (this.pathIdx < this.path.length && Math.hypot(this.path[this.pathIdx].pos.x - pos.x, this.path[this.pathIdx].pos.z - pos.z) < 0.4) this.pathIdx++;
      if (this.pathIdx < this.path.length) goal = this.path[this.pathIdx].pos;
    }
    this.speed = damp(this.speed, goal ? this.speedT || 0 : 0, 6, dt);
    if (goal && this.speed > 0.01) {
      let dx = goal.x - pos.x, dz = goal.z - pos.z;
      const dd = Math.hypot(dx, dz) || 1;
      dx /= dd;
      dz /= dd;
      const before = pos.clone();
      const step = Math.min(this.speed * dt, dd);
      g.physics.moveCharacter(this.body, dx * step, dz * step, dt);
      this.yaw += angleDiff(this.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 9);
      // застрял — новая цель
      const moved = before.distanceTo(pos);
      this.stuckT = moved < step * 0.25 ? (this.stuckT || 0) + dt : 0;
      if (this.stuckT > 1) {
        this.stuckT = 0;
        this.direct = null;
        this.path = null;
        if (this.state === 'wander') this.goTo(g.nav.randomNear(this.sys.zone, pos, 5));
      }
    } else g.physics.moveCharacter(this.body, 0, 0, dt);
  }

  animate(dt, extra) {
    const g = this.game;
    const look = this.state === 'hunt' || this.state === 'attack' ? g.scene.camera.position : null;
    this.model.update(dt, {
      pos: this.body.pos, yaw: this.yaw, speed: this.speed, state: this.state === 'hunt' || this.state === 'attack' ? 'chasing' : 'listening', look,
      quad: 1, crawl: 0, jaw: this.state === 'hunt' ? 0.6 : 0, attack: extra.attack, stagger: extra.stagger,
      groundY: (v) => {
        const gg = g.physics.groundAt(v.x, v.z, 0.1, this.body.pos.y + 0.5);
        return gg.top > -Infinity ? gg.top : this.body.pos.y;
      },
      probe: (a, b) => g.ai.probe(a, b)
    });
    const fl = g.flashlight;
    this.model.setReflect(fl.on ? 0.4 * fl.level : 0);
  }

  dispose() {
    this.game.scene.scene.remove(this.model.group);
    this.model.dispose();
  }
}

export class MinionSystem {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.zone = null;
    this.spawnT = 0;
  }
  inView(pos) {
    return this.game.ai.inPlayerView(pos);
  }
  setZone(zone) {
    if (this.zone === zone) return;
    this.clear();
    this.zone = zone;
    this.spawnT = rand(12, 25);
  }
  clear() {
    for (const m of this.list) m.dispose();
    this.list = [];
  }
  /** Шум для мелких существ (тот же, что слышит Эхо). */
  noise(pos, radius) {
    for (const m of this.list) m.hear(pos, radius);
  }
  update(dt) {
    const g = this.game;
    if (!this.zone || !g.ai.enabled || g.flags.safe_zone) return;
    const want = PER_CHAPTER[g.story.chapter] ?? 0;
    // появление: вне поля зрения, далеко от игрока
    if (this.list.filter((m) => m.alive).length < want && !g.flags[`minions_cleared_${this.zone.id}`]) {
      this.spawnT -= dt;
      if (this.spawnT <= 0) {
        this.spawnT = rand(20, 45);
        const p = g.player.pos;
        const ok = (pt) => pt && pt.distanceTo(p) >= 16 && Math.abs(pt.y - p.y) < 12 && !this.inView(pt);
        let spot = null;
        // сначала — вентиляция и точки патруля, затем случайные клетки
        const cands = [...(this.zone.lairs || []), ...(this.zone.patrol || [])].filter(ok);
        if (cands.length) spot = cands[Math.floor(Math.random() * cands.length)].clone();
        for (let k = 0; !spot && k < 120; k++) {
          const c = Math.floor(Math.random() * this.zone.grid.cols), r = Math.floor(Math.random() * this.zone.grid.rows);
          if (!g.nav.walkable(this.zone, c, r)) continue;
          const pt = g.nav.navPoint(this.zone, c, r);
          if (ok(pt)) spot = pt;
        }
        if (spot) this.list.push(new Minion(this, spot));
        else this.spawnT = 5;
      }
    }
    for (const m of this.list) m.update(dt);
    const gone = this.list.filter((m) => m.remove);
    for (const m of gone) m.dispose();
    if (gone.length) this.list = this.list.filter((m) => !m.remove);
  }
  dispose() {
    this.clear();
  }
}
