// ИИ «Эхо»: конечный автомат (Dormant → Listening → Investigating → Searching → Stalking → Chasing →
// Attacking → Retreating → Recovering), слух с затуханием через стены и приблизительной локализацией,
// зрение с учётом света и фонаря, проверка укрытий, привычки игрока, двери, подражание голосам.
import * as THREE from 'three';
import { EchoModel } from '../entities/EchoModel.js';
import { clamp, damp, rand, pick, angleDiff } from '../core/utils.js';
import { MIMIC_LINES } from '../data/dialogue.js';

const S = {
  DORMANT: 'dormant', LISTENING: 'listening', INVESTIGATING: 'investigating', SEARCHING: 'searching',
  STALKING: 'stalking', CHASING: 'chasing', ATTACKING: 'attacking', RETREATING: 'retreating', RECOVERING: 'recovering',
  STUNNED: 'stunned'
};
export const ECHO_STATES = S;

export class AIController {
  constructor(game) {
    this.game = game;
    this.model = new EchoModel();
    this.model.group.visible = false;
    game.scene.scene.add(this.model.group);
    this.body = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), radius: 0.34, height: 2.1, stepHeight: 0.45, onGround: true, tag: 'echo' };
    this.yaw = 0;
    this.state = S.DORMANT;
    this.stateT = 0;
    this.zone = null;
    this.enabled = false;
    this.aggression = 0.5; // 0 — робкое (только наблюдает), 1 — полноценная охота
    this.path = null;
    this.pathIdx = 0;
    this.target = null;
    this.lastKnown = null;
    this.suspicion = 0;
    this.noises = [];
    this.fearLevel = 0;
    this.speed = 0;
    this.repathT = 0;
    this.lostT = 0;
    this.searchPoints = 0;
    this.checkSpot = null;
    this.seenHideSpot = null;
    this.lastSeenT = -99;
    this.dormantT = 20;
    this.mimicT = 40;
    this.clickT = 5;
    this.stuckT = 0;
    this.lastPos = new THREE.Vector3();
    this.doorWait = 0;
    this.attackWind = 0;
    this.distractions = 0;
    this.deathsRecent = [];
    this.breath = null;
    this.glimpseMode = null;
    this.model.onFootstep = (p) => this.onFootstep(p);
    this.debug = false;
  }

  get active() {
    return this.enabled && this.state !== S.DORMANT;
  }
  echoPos() {
    return this.active ? this.body.pos.clone().setY(this.body.pos.y + 1.7) : null;
  }

  // ---------- настройка ----------
  configure({ aggression, enabled }) {
    if (aggression != null) this.aggression = aggression;
    if (enabled != null) {
      this.enabled = enabled;
      if (!enabled) this.toDormant(true);
    }
  }
  diff() {
    const d = this.game.difficulty || { hearing: 1, speed: 1, damage: 1 };
    // умеренная адаптация: частые смерти слегка ослабляют существо
    const now = this.game.time;
    this.deathsRecent = this.deathsRecent.filter((t) => now - t < 600);
    const adapt = 1 - Math.min(0.15, this.deathsRecent.length * 0.05);
    return { hearing: d.hearing * adapt, speed: d.speed * (0.5 + adapt * 0.5), damage: d.damage };
  }
  onPlayerDeath() {
    this.deathsRecent.push(this.game.time);
  }

  setZone(zone) {
    if (this.zone === zone) return;
    this.zone = zone;
    if (this.state !== S.DORMANT) this.toDormant(true);
    this.dormantT = rand(15, 35);
  }

  // ---------- размещение ----------
  spawnAt(pos, state = S.LISTENING) {
    if (!this.zone) return false;
    this.killCam = null;
    this.body.pos.copy(pos);
    this.body.vel.set(0, 0, 0);
    this.lastPos.copy(pos);
    const p = this.game.player.pos;
    this.yaw = Math.atan2(p.x - pos.x, p.z - pos.z);
    this.model.initialized = false;
    this.model.group.visible = true;
    this.setState(state);
    this.startBreath();
    return true;
  }

  /** Выход из «логова» (вентиляции) — только вне поля зрения и не ближе 18 м. */
  emerge(state = S.LISTENING, minDist = 18) {
    const z = this.zone;
    if (!z || !z.lairs.length) return false;
    const p = this.game.player.pos;
    const cam = this.game.scene.camera;
    const cands = z.lairs.filter((l) => l.distanceTo(p) > minDist && !this.inPlayerView(l));
    if (!cands.length) return false;
    cands.sort((a, b) => a.distanceTo(p) - b.distanceTo(p));
    const lair = cands[Math.min(cands.length - 1, Math.floor(Math.random() * Math.min(2, cands.length)))];
    void cam;
    return this.spawnAt(lair, state);
  }

  inPlayerView(pos) {
    const cam = this.game.scene.camera;
    const d = pos.clone().setY(pos.y + 1.2).sub(cam.position);
    const dist = d.length();
    d.normalize();
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    if (d.dot(f) < 0.45) return false;
    return this.game.physics.lineOfSight(cam.position, pos.clone().setY(pos.y + 1.2)) && dist < 40;
  }

  toDormant(instant = false) {
    this.killCam = null;
    this.state = S.DORMANT;
    this.stateT = 0;
    this.path = null;
    this.direct = null;
    this.afterHit = false;
    this.dormantAfterHit = false;
    this.model.group.visible = false;
    this.stopBreath();
    if (!instant) this.dormantT = rand(25, 60);
    this.game.audio.music?.setOverride(null);
  }

  setState(s, info) {
    if (this.state === s) return;
    const prev = this.state;
    this.state = s;
    this.stateT = 0;
    this.path = null;
    this.direct = null;
    this.retreatDone = false;
    this.seenWaitT = 0;
    this.stuckN = 0;
    if (s === S.CHASING) {
      if (prev !== S.ATTACKING) {
        this.game.audio.playAt('echoScream', this.headPos(), { volume: 1, ref: 4, send: 1 });
        this.screamT = 1.1;
        this.game.audio.duck(0.5, 1.5);
        this.game.flashlight.stutter(0.6);
        this.game.subtitles.caption('Нечеловеческий визг', this.headPos());
        this.game.flags.echo_seen = true;
      }
      this.game.audio.music?.setOverride('chase', 0.8);
      this.lostT = 0;
    } else if (s === S.SEARCHING) {
      this.searchPoints = 3 + Math.floor(Math.random() * 3);
      this.game.audio.music?.setOverride('threat', 3);
    } else if (s === S.INVESTIGATING || s === S.STALKING) {
      this.game.audio.music?.setOverride('threat', 4);
    } else if (s === S.RETREATING || s === S.LISTENING || s === S.RECOVERING) {
      if (prev === S.CHASING || prev === S.SEARCHING) this.game.audio.music?.setOverride(null, 6);
    }
    if (s === S.ATTACKING) this.attackWind = 0;
    this.game.events.emit('echo:state', s, prev, info);
  }

  headPos() {
    // ползком голова у пола, на четвереньках — ниже, чем стоя
    const quad = this.state === S.CHASING ? 1 : 0;
    const h = 1.9 - quad * 0.6 - (this.crawl || 0) * 0.65;
    return this.body.pos.clone().setY(this.body.pos.y + h);
  }

  startBreath() {
    if (this.breath || !this.game.audio.ready) return;
    this.breath = this.game.audio.loop('echoBreath', { pos: this.headPos(), volume: 0.5, ref: 2.5, rolloff: 1.4, send: 0.9 });
  }
  stopBreath() {
    this.breath?.stop(0.5);
    this.breath = null;
  }

  // ---------- восприятие ----------
  /** Событие шума. radius — дальность слышимости в метрах при прямой видимости. */
  noise(pos, radius, type = 'generic', source = 'world') {
    if (!this.enabled || !this.zone) return;
    this.game.minions?.noise(pos, radius * this.diff().hearing);
    this.noises.push({ pos: pos.clone(), radius, type, source, t: this.game.time });
    if (this.noises.length > 16) this.noises.shift();
  }

  processNoises() {
    if (!this.noises.length) return;
    const list = this.noises;
    this.noises = [];
    const z = this.zone;
    const d = this.diff();
    const stats = this.game.player.stats;
    let best = null;
    for (const n of list) {
      // шум в другой зоне не слышен (разные части комплекса разделены гермодверями)
      const zc = this.game.streaming.zoneAt(n.pos);
      if (zc && zc !== z) continue;
      let eff = n.radius * d.hearing;
      if (n.type === 'run') eff *= 1 + Math.min(0.5, stats.runTime / 400); // привычка бегать
      if (this.state === S.DORMANT) eff *= 0.6;
      const here = this.state === S.DORMANT ? this.zoneLairCenter() : this.body.pos;
      const walls = this.game.nav.wallsBetween(z, here, n.pos);
      eff *= Math.pow(0.42, walls);
      if (this.game.player.inWater > 0.4 && n.source === 'player') eff *= 0.7; // в воде хуже слышно
      const dist = here.distanceTo(n.pos);
      if (dist > eff) continue;
      const interest = (1 - dist / eff) * (n.type === 'glass' || n.type === 'impact' ? 1.2 : 1);
      if (!best || interest > best.interest) best = { ...n, interest, dist, walls };
    }
    if (!best) return;
    // приблизительная локализация: ошибка растёт с расстоянием и числом стен
    const err = best.dist * 0.12 + best.walls * 2.2;
    const est = best.pos.clone().add(new THREE.Vector3(rand(-err, err), 0, rand(-err, err)));
    const snapped = this.game.nav.randomNear(z, est, 1) || best.pos.clone();
    if (best.source !== 'player' && (best.type === 'glass' || best.type === 'impact')) {
      this.distractions++;
      if (this.state === S.CHASING || this.state === S.SEARCHING || this.state === S.STALKING) this.game.events.emit('echo:distracted');
    }
    this.onHeard(snapped, best);
  }

  zoneLairCenter() {
    const l = this.zone?.lairs;
    if (!l || !l.length) return this.body.pos;
    let best = l[0];
    const p = this.game.player.pos;
    for (const x of l) if (x.distanceTo(p) < best.distanceTo(p)) best = x;
    return best;
  }

  onHeard(pos, n) {
    const st = this.state;
    if (st === S.DORMANT) {
      if (n.interest > 0.35 && this.game.time > 20) {
        if (this.emerge(S.INVESTIGATING, 14)) {
          this.target = pos;
          this.game.subtitles.caption('Где-то в вентиляции что-то сдвинулось', this.body.pos);
        }
      }
      return;
    }
    if (st === S.CHASING || st === S.ATTACKING) {
      if (n.source === 'player') this.lastKnown = pos;
      return;
    }
    if (st === S.RETREATING && n.interest < 0.6) return;
    this.target = pos;
    this.lastKnown = pos.clone();
    // «учится»: после нескольких отвлечений бросками меньше доверяет им
    this.investigateBudget = this.distractions >= 3 && (n.type === 'glass' || n.type === 'impact') && n.source !== 'player' ? 2 : 5;
    this.setState(S.INVESTIGATING);
    this.path = null;
  }

  /** Видимость игрока (0..1 прирост подозрения в секунду). */
  visionRate() {
    const p = this.game.player;
    if (p.mode === 'hidden' || p.mode === 'dead') return 0;
    const eye = this.headPos();
    const chest = p.pos.clone().setY(p.pos.y + (p.crouching ? 0.8 : 1.3));
    const toP = chest.clone().sub(eye);
    const dist = toP.length();
    const fl = this.game.flashlight;
    const light = this.game.lighting.lightLevelAt(chest);
    let range = 10 + light * 10 + (fl.on ? 9 * (fl.level || 1) : 0);
    if (p.crouching) range *= 0.6;
    if (p.running) range *= 1.15;
    range *= this.diff().hearing;
    if (dist > range) return 0;
    if (dist < 1.3) return 6; // вплотную — чувствует
    const fwd = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const flat = toP.clone().setY(0).normalize();
    const close = dist < 2.5;
    if (!close && fwd.dot(flat) < Math.cos((this.state === S.CHASING ? 110 : 62) * (Math.PI / 180))) return 0;
    if (!this.game.physics.lineOfSight(eye, chest)) return 0;
    return (1 - dist / range) * 4.5 + 0.6 + (close ? 4 : 0);
  }

  // ---------- главный цикл ----------
  /** Постановочный показ (заранее спроектированная сцена): модель видна в точке pos заданное время. */
  pose(pos, dur = 1.5, opts = {}) {
    this.poseT = dur;
    this.posePos = pos.clone();
    this.poseOpts = opts;
    this.model.initialized = false;
    this.model.group.visible = true;
  }

  updatePose(dt) {
    this.poseT -= dt;
    const o = this.poseOpts || {};
    if (o.move) this.posePos.addScaledVector(o.move, dt);
    const cam = this.game.scene.camera.position;
    const yaw = Math.atan2(cam.x - this.posePos.x, cam.z - this.posePos.z);
    this.model.freezeT = 0;
    this.model.update(dt, { pos: this.posePos, yaw, speed: o.move ? o.move.length() : 0, state: o.attack ? 'attacking' : 'stalking', look: cam, attack: o.attack ? 1 : 0, crouch: o.crouch ?? 0.5, groundY: () => this.posePos.y });
    this.model.setReflect(this.game.flashlight.level);
    if (this.poseT <= 0) {
      this.poseT = 0;
      if (this.state === S.DORMANT) this.model.group.visible = false;
      this.model.initialized = false;
    }
  }

  update(dt) {
    if (this.killCam) {
      this.updateKill(dt);
      return;
    }
    if (this.poseT > 0) {
      this.updatePose(dt);
      return;
    }
    if (!this.enabled || !this.zone) {
      this.fearLevel = damp(this.fearLevel, 0, 1, dt);
      return;
    }
    this.processNoises();
    this.stateT += dt;
    if (this.state === S.DORMANT) {
      this.fearLevel = damp(this.fearLevel, 0, 0.5, dt);
      this.dormantT -= dt;
      if (this.dormantT <= 0 && this.game.horror?.allowEchoPatrol()) {
        if (!this.emerge(S.LISTENING)) this.dormantT = 10;
      } else if (this.dormantT <= 0) this.dormantT = 15;
      return;
    }
    const p = this.game.player;
    const pp = p.pos;
    const dist = pp.distanceTo(this.body.pos);
    // зрение
    const vr = this.visionRate();
    if (vr > 0) {
      this.suspicion = Math.min(1.5, this.suspicion + vr * dt);
      this.lastSeenT = this.game.time;
      this.lastKnown = pp.clone();
    } else this.suspicion = Math.max(0, this.suspicion - dt * 0.35);
    // увидел, как игрок спрятался?
    if (p.mode === 'hidden' && p.hideSpot && this.game.time - this.lastSeenT < 1.2 && dist < 14) this.seenHideSpot = p.hideSpot;

    this.think(dt, dist, vr);
    this.updateCrawl(dt);
    if (this.screamT > 0) this.screamT -= dt;
    this.move(dt);
    this.animate(dt, dist);
    // страх игрока (для сердцебиения и музыки)
    const fear = this.state === S.CHASING || this.state === S.ATTACKING ? 1 : clamp(1 - dist / 22, 0, 1) * (this.state === S.STALKING || this.state === S.INVESTIGATING || this.state === S.SEARCHING ? 0.85 : 0.5);
    this.fearLevel = damp(this.fearLevel, fear, 2, dt);
  }

  think(dt, dist, vr) {
    const p = this.game.player;
    const d = this.diff();
    const canHunt = true;
    switch (this.state) {
      case S.LISTENING: {
        // патруль между точками, с остановками «прислушаться»
        if (this.suspicion >= 1) return this.onSpotted();
        if (!this.path || this.pathIdx >= this.path.length) {
          if (this.pauseT > 0) {
            this.pauseT -= dt;
            this.speed = 0;
            this.idleLook(dt);
            this.clicks(dt, 0.6);
            return;
          }
          const pts = this.zone.patrol.length ? this.zone.patrol : this.zone.lairs;
          // патруль тяготеет к игроку, но не «телепатически»: выбор из точек, ближайших к последнему шуму
          const ref = this.lastKnown || p.pos;
          const sorted = [...pts].sort((a, b) => a.distanceTo(ref) - b.distanceTo(ref));
          const tgt = sorted[Math.floor(Math.random() * Math.min(4, sorted.length))] || this.game.nav.randomNear(this.zone, this.body.pos, 6);
          if (tgt) this.goTo(tgt);
          this.pauseT = rand(2, 6);
        }
        this.speedTarget = 1.55;
        if (this.stateT > 70 && dist > 25) this.setState(S.RETREATING);
        if (this.aggression < 0.5 && dist < 16 && this.stateT > 5 && Math.random() < dt * 0.2) this.setState(S.STALKING);
        break;
      }
      case S.INVESTIGATING: {
        if (this.suspicion >= 1) return this.onSpotted();
        if (!this.path && this.target) this.goTo(this.target);
        this.speedTarget = 2.9 * d.speed;
        if (!this.path || this.pathIdx >= this.path.length || (this.target && this.body.pos.distanceTo(this.target) < 1.2)) {
          this.speed = 0;
          this.idleLook(dt);
          this.clicks(dt, 1.5);
          this.lookT = (this.lookT || 0) + dt;
          if (this.lookT > (this.investigateBudget || 4)) {
            this.lookT = 0;
            this.setState(S.SEARCHING);
          }
        }
        break;
      }
      case S.SEARCHING: {
        if (this.suspicion >= 1) return this.onSpotted();
        this.speedTarget = 2.1 * d.speed;
        if (this.checkSpot) {
          // проверка укрытия
          if (this.body.pos.distanceTo(this.checkSpot.exitPos) < 1.1) {
            this.speed = 0;
            this.yaw = damp(this.yaw, this.yaw + angleDiff(this.yaw, Math.atan2(this.checkSpot.pos.x - this.body.pos.x, this.checkSpot.pos.z - this.body.pos.z)), 6, dt);
            this.checkT = (this.checkT || 0) + dt;
            if (this.checkT > 1.0) {
              this.checkT = 0;
              const spot = this.checkSpot;
              this.checkSpot = null;
              this.game.audio.playAt('lockerOpen', spot.pos, { volume: 1 });
              spot.anim = 1;
              if (p.hideSpot === spot) {
                p.exitHide();
                this.setState(S.ATTACKING);
                return;
              }
            }
          } else if (!this.path) this.goTo(this.checkSpot.exitPos);
          return;
        }
        if (!this.path || this.pathIdx >= this.path.length) {
          this.speed = 0;
          this.idleLook(dt);
          this.waitT = (this.waitT || 0) + dt;
          this.clicks(dt, 1);
          if (this.waitT < rand(1, 2.5)) return;
          this.waitT = 0;
          if (this.searchPoints-- <= 0) {
            this.setState(this.aggression >= 0.5 && Math.random() < 0.5 ? S.STALKING : S.RECOVERING);
            return;
          }
          // проверить укрытие рядом? Вероятность растёт, если игрок часто прячется.
          const spots = this.game.hideSpots.filter((s) => s.zone === this.zone.id && s.pos.distanceTo(this.lastKnown || this.body.pos) < 12);
          const habit = clamp(0.2 + p.stats.hides * 0.08, 0.2, 0.75);
          if (this.seenHideSpot && spots.includes(this.seenHideSpot)) {
            this.checkSpot = this.seenHideSpot;
            this.seenHideSpot = null;
          } else if (spots.length && Math.random() < habit) this.checkSpot = pick(spots);
          if (this.checkSpot) {
            this.goTo(this.checkSpot.exitPos);
            return;
          }
          const pt = this.game.nav.randomNear(this.zone, this.lastKnown || this.body.pos, 4);
          if (pt) this.goTo(pt);
        }
        break;
      }
      case S.STALKING: {
        // держится на расстоянии, вне света; шаги звучат «как чужие»
        if (this.suspicion >= 1 && canHunt) return this.onSpotted();
        const keep = 11;
        this.speedTarget = 1.9 * d.speed;
        this.repathT -= dt;
        if (this.repathT <= 0) {
          this.repathT = 1.2;
          if (dist > keep + 4) this.goTo(p.pos);
          else if (dist < keep - 3) {
            const away = this.body.pos.clone().sub(p.pos).setY(0).normalize().multiplyScalar(6).add(this.body.pos);
            const pt = this.game.nav.randomNear(this.zone, away, 2);
            if (pt) this.goTo(pt);
          } else this.path = null;
        }
        // игрок смотрит на него с фонарём — отходит (робкое) или атакует
        if (this.inPlayerView(this.body.pos) && this.game.flashlight.on) {
          this.litT = (this.litT || 0) + dt;
          if (this.litT > 0.7) {
            this.litT = 0;
            this.game.flags.echo_seen = true;
            this.onSpotted();
          }
        } else this.litT = 0;
        this.mimic(dt, dist);
        if (this.stateT > 45) this.setState(S.RETREATING);
        break;
      }
      case S.CHASING: {
        // «заметил»: замирает, поворачивается к игроку — и только потом бросается
        if (this.noticeT > 0) {
          this.noticeT -= dt;
          this.speed = 0;
          this.speedTarget = 0;
          this.path = null;
          this.yaw += angleDiff(this.yaw, Math.atan2(p.pos.x - this.body.pos.x, p.pos.z - this.body.pos.z)) * Math.min(1, dt * 8);
          this.lastKnown = p.pos.clone();
          return;
        }
        // рывок на короткой дистанции, когда видит игрока
        this.burstCD = Math.max(0, (this.burstCD || 0) - dt);
        if (this.burstT > 0) this.burstT -= dt;
        else if (vr > 0 && dist > 3 && dist < 9 && this.burstCD <= 0) {
          this.burstT = 1.1;
          this.burstCD = 4.5;
          this.game.audio.playAt('echoClick', this.headPos(), { volume: 1, ref: 3 });
        }
        this.speedTarget = (this.burstT > 0 ? 6.4 : 5.2) * d.speed;
        // рык и хрип во время погони
        this.growlT = (this.growlT ?? 1.5) - dt;
        if (this.growlT <= 0) {
          this.growlT = rand(1.8, 3.5);
          this.game.audio.playAt(Math.random() < 0.6 ? 'echoGrowl' : 'echoClick', this.headPos(), { volume: 0.9, ref: 3, send: 0.8 });
        }
        if (!this.lastKnown) this.lastKnown = p.pos.clone();
        this.repathT -= dt;
        const visible = vr > 0;
        if (p.mode === 'hidden') {
          this.direct = null;
          if (this.seenHideSpot === p.hideSpot) {
            this.setState(S.SEARCHING);
            this.checkSpot = p.hideSpot;
            return;
          }
          this.lastKnown = p.hideSpot.exitPos.clone();
          this.setState(S.SEARCHING);
          return;
        }
        if (visible) {
          this.lostT = 0;
          this.lastVel = new THREE.Vector3(p.hvel?.x || 0, 0, p.hvel?.y || 0);
        } else this.lostT += dt;
        // прямое преследование: игрок рядом, на одном уровне, коридор свободен
        const sameLevel = Math.abs(p.pos.y - this.body.pos.y) < 0.6;
        if (visible && sameLevel && dist < 14 && this.game.time > (this.directBan || 0) && this.game.nav.clearLine(this.body.pos, p.pos, 0.3)) {
          this.direct = p.pos.clone();
          this.path = null;
        } else {
          this.direct = null;
          // потерял из виду: бежит туда, куда игрок двигался
          let tgt = visible || this.lostT < 1.0 ? p.pos : this.lastKnown;
          if (!visible && this.lostT >= 1.0 && this.lastVel && !this.predicted) {
            this.predicted = true;
            const guess = this.lastKnown.clone().addScaledVector(this.lastVel, 1.6);
            const pt = this.game.nav.randomNear(this.zone, guess, 1);
            if (pt) this.lastKnown = pt;
            tgt = this.lastKnown;
            this.repathT = 0;
          }
          if (visible) this.predicted = false;
          if (this.repathT <= 0 || !this.path) {
            this.repathT = visible ? 0.3 : 0.6;
            if (tgt && !this.goTo(tgt, true) && !visible) this.lostT += 1;
          }
        }
        if (dist < 1.7 && visible) {
          this.direct = null;
          this.setState(S.ATTACKING);
        }
        if (this.lostT > 8) this.setState(S.SEARCHING);
        if (!this.path && !this.direct && this.lostT > 2.5) this.setState(S.SEARCHING);
        break;
      }
      case S.ATTACKING: {
        this.speed = 0;
        this.attackWind += dt;
        const pp = p.pos;
        this.yaw += angleDiff(this.yaw, Math.atan2(pp.x - this.body.pos.x, pp.z - this.body.pos.z)) * Math.min(1, dt * 10);
        if (this.attackWind > 0.32 && !this.hitDone) {
          this.hitDone = true;
          if (dist < 2.0 && p.mode !== 'hidden' && p.mode !== 'dead') {
            this.game.audio.playAt('echoSlash', this.headPos(), { volume: 1 });
            this.game.audio.playAt('echoBash', this.headPos(), { volume: 0.7 });
            const dmg = this.game.difficulty?.saveAnywhere ? 60 : 999;
            if (p.health - dmg <= 0 && !this.game.godMode) {
              this.killPlayer();
              return;
            }
            p.damage(dmg, 'echo');
          }
        }
        if (this.attackWind > 1.1) {
          this.hitDone = false;
          // после удара отходит: даёт шанс убежать
          if (p.mode === 'dead') return;
          this.setState(this.aggression >= 0.5 ? S.RECOVERING : S.RETREATING, 'hit');
          this.afterHit = this.aggression >= 0.5;
        }
        break;
      }
      case S.RETREATING: {
        this.speedTarget = this.dormantAfterHit ? 5.0 : 3.0;
        if (this.suspicion >= 1.3 && canHunt && this.stateT > 3) return this.onSpotted();
        if (!this.path && !this.retreatDone) {
          this.retreatDone = true;
          const lairs = this.zone.lairs;
          const far = [...lairs].sort((a, b) => b.distanceTo(p.pos) - a.distanceTo(p.pos))[0];
          if (!far || !this.goTo(far)) {
            const away = this.body.pos.clone().sub(p.pos).setY(0).normalize().multiplyScalar(12).add(this.body.pos);
            const pt = this.game.nav.randomNear(this.zone, away, 3);
            if (pt) this.goTo(pt);
          }
        }
        if (!this.path || this.pathIdx >= this.path.length) {
          this.path = null;
          this.vanishWhenUnseen(dt);
        }
        break;
      }
      case S.STUNNED: {
        this.speed = 0;
        this.path = null;
        // отброс с затуханием
        if (this.knock) {
          this.game.physics.moveCharacter(this.body, this.knock.x * dt, this.knock.z * dt, dt);
          this.knock.multiplyScalar(Math.max(0, 1 - dt * 6));
        }
        if (this.stateT > (this.stunDur || 1.5)) {
          // после трёх ударов за минуту — уходит зализывать раны
          const many = (this.meleeHits?.length || 0) >= 3;
          if (many || Math.random() < 0.55) {
            this.setState(S.RETREATING);
            this.dormantAfterHit = true;
          } else {
            this.suspicion = 1.2;
            this.lastKnown = p.pos.clone();
            this.noticeT = 0.2;
            this.setState(S.CHASING);
          }
        }
        return;
      }
      case S.RECOVERING: {
        this.speed = 0;
        this.clicks(dt, 2);
        if (this.afterHit) {
          // после удара: секунда «наслаждения», потом снова охота
          this.yaw += angleDiff(this.yaw, Math.atan2(p.pos.x - this.body.pos.x, p.pos.z - this.body.pos.z)) * Math.min(1, dt * 4);
          if (this.stateT > 1.6) {
            this.afterHit = false;
            this.suspicion = 1.2;
            this.lastKnown = p.pos.clone();
            this.noticeT = 0;
            this.setState(S.CHASING);
          }
          break;
        }
        this.idleLook(dt);
        if (this.suspicion >= 1) return this.onSpotted();
        if (this.stateT > (this.recoverDur ??= rand(2, 4))) {
          this.recoverDur = null;
          this.setState(Math.random() < 0.6 ? S.LISTENING : S.RETREATING);
        }
        break;
      }
      default:
        break;
    }
    if (this.state !== S.CHASING && this.state !== S.ATTACKING) this.mimic(dt, dist);
  }

  onSpotted() {
    // первое появление — постановочный «наезд» камеры
    if (!this.game.flags.echo_revealed && this.state !== S.CHASING) {
      if (this.game.story.revealEcho?.(this)) {
        this.setState(S.CHASING);
        this.noticeT = 1.5;
        return;
      }
    }
    if (this.state !== S.CHASING && this.state !== S.ATTACKING) this.noticeT = this.game.player.pos.distanceTo(this.body.pos) < 4 ? 0.35 : 0.75;
    this.setState(S.CHASING);
  }

  /** Центр тела для попаданий оружием. */
  hitCenter() {
    const h = this.state === S.CHASING || this.state === S.STUNNED ? 1.0 : 1.4;
    return this.body.pos.clone().setY(this.body.pos.y + h * (1 - (this.crawl || 0) * 0.5));
  }
  get hitRadius() {
    return 0.55;
  }
  /** Удар оружием: оглушение, отброс, визг; затем бегство или новая атака. */
  onMeleeHit(w, dir) {
    if (this.state === S.DORMANT) return;
    const g = this.game;
    this.meleeHits = (this.meleeHits || []).filter((t) => g.time - t < 60);
    this.meleeHits.push(g.time);
    this.stunDur = w.stun;
    this.knock = dir.clone().multiplyScalar(3.2 + w.dmg);
    this.hitDone = false;
    this.attackWind = 0;
    this.setState(S.STUNNED);
    g.audio.playAt('echoScream', this.headPos(), { volume: 0.8, ref: 4, rate: 1.25 });
    g.flags.echo_hit = true;
    g.events.emit('echo:hit');
  }

  /** Поимка: существо подтягивается вплотную лицом к камере и держит игрока до затемнения. */
  startKill() {
    this.killCam = { t: 0 };
    this.state = S.ATTACKING;
    this.path = null;
    this.direct = null;
    this.speed = 0;
  }

  updateKill(dt) {
    const k = this.killCam;
    k.t += dt;
    const cam = this.game.scene.camera.position;
    const to = this.body.pos.clone().sub(cam).setY(0);
    const d = to.length() || 1;
    to.divideScalar(d);
    // рывок к лицу (≈1.35 м), затем медленно наползает до 1.05 м — только ближе, не в стену за спиной
    const want = k.dist != null ? k.dist : Math.min(Math.max(d, 1.05), k.t < 0.4 ? 1.35 : 1.05);
    const nd = damp(d, want, k.t < 0.4 ? 12 : 2.5, dt);
    this.body.pos.x = cam.x + to.x * nd;
    this.body.pos.z = cam.z + to.z * nd;
    this.yaw = Math.atan2(cam.x - this.body.pos.x, cam.z - this.body.pos.z);
    this.model.group.visible = true;
    this.model.freezeT = 0;
    // нависает и сгибается: корпус опускается, голова — на уровне глаз игрока
    const sink = Math.min(1, k.t / 0.35) * 0.55;
    const pose = this.body.pos.clone();
    pose.y -= sink;
    const floorY = this.body.pos.y;
    this.model.update(dt, {
      pos: pose, yaw: this.yaw, speed: 0, state: S.ATTACKING, look: cam,
      attack: k.attack != null ? k.attack : k.t > 1.45 && k.t < 1.75 ? 0.6 : 0, crouch: k.crouch ?? 0.9, quad: 0, crawl: this.crawl || 0, jaw: k.jaw ?? 1, stagger: 0,
      groundY: () => floorY,
      probe: (a, b) => this.probe(a, b)
    });
    this.model.setReflect(0.5);
    if (this.breath) this.breath.setPos(this.headPos());
  }

  /** Точка, куда смотрит камера смерти: лицо модели (или примерная высота головы). */
  facePos() {
    return this.model.facePos?.() || this.headPos();
  }

  killPlayer() {
    const g = this.game;
    g.flags.killed_by_echo = true;
    this.game.player.cine = null;
    g.story.deathByEcho(this);
  }

  clicks(dt, rate) {
    this.clickT -= dt * rate;
    if (this.clickT <= 0) {
      this.clickT = rand(2.5, 6);
      this.game.audio.playAt('echoClick', this.headPos(), { volume: 0.7, ref: 2.5, send: 1, caption: this.game.settings.data.hohMode ? 'Влажные щелчки' : null });
    }
  }

  mimic(dt, dist) {
    this.mimicT -= dt;
    if (this.mimicT > 0 || dist < 5 || dist > 26) return;
    this.mimicT = rand(55, 110);
    const ch = this.game.story.chapter;
    const lines = MIMIC_LINES.filter((l) => ch >= l.minChapter && (!l.flag || this.game.flags[l.flag]));
    if (!lines.length) return;
    const l = pick(lines);
    this.game.dialogue.bark({ s: l.s, t: l.t, ch: 'echo' }, this.headPos());
  }

  goTo(pos, chasing = false) {
    if (!pos) return false;
    const path = this.game.nav.findPath(this.zone, this.body.pos, pos, { maxIter: chasing ? 4000 : 6000 });
    if (!path || !path.length) {
      this.path = null;
      return false;
    }
    this.path = path;
    this.pathIdx = path.length > 1 ? 1 : 0;
    this.lastGoal = null;
    return true;
  }

  move(dt) {
    let want = 0;
    const hasPath = this.path && this.pathIdx < this.path.length;
    if (hasPath || this.direct) want = this.speedTarget || 1.4;
    if (this.state === S.ATTACKING || this.state === S.RECOVERING || this.state === S.STUNNED) want = 0;
    // двери на пути
    if (hasPath && !this.direct) {
      const wp = this.path[this.pathIdx];
      const cell = this.zone.grid.at(wp.c, wp.r);
      if (cell?.kind === 'door') {
        const door = this.zone.doorAt.get(wp.c + ',' + wp.r);
        if (door && door.progress < 0.6 && this.body.pos.distanceTo(wp.pos) < 2.6) {
          if (door.type === 'hermetic' || !door.unlocked) {
            this.path = null;
            if (this.state === S.CHASING) this.bangDoor(door);
          } else {
            want = 0;
            this.doorWait += dt;
            if (this.doorWait > (this.state === S.CHASING ? 0.35 : 0.9)) {
              this.doorWait = 0;
              if (this.state === S.CHASING) this.game.audio.playAt('echoBash', door.root.position.clone().setY(door.root.position.y + 1), { volume: 0.9 });
              door.open('echo');
            }
          }
        }
      }
    }
    this.speed = damp(this.speed, want, this.state === S.CHASING ? 7 : 5, dt);
    const pos = this.body.pos;
    let goal = null;
    if (this.direct) goal = this.direct;
    else if (this.path) {
      // пропускаем достигнутые точки и «срезаем» до следующей, если до неё свободно
      while (this.pathIdx < this.path.length) {
        const cur = this.path[this.pathIdx];
        const wp = cur.pos;
        const dd = Math.hypot(wp.x - pos.x, wp.z - pos.z);
        const nxt = this.path[this.pathIdx + 1];
        const skip = nxt && dd < 1.4 && this.zone.grid.at(cur.c, cur.r)?.kind !== 'door' &&
          Math.abs(nxt.pos.y - pos.y) < 0.4 && this.game.nav.clearLine(pos, nxt.pos);
        if (dd < 0.4 || skip) this.pathIdx++;
        else break;
      }
      if (this.pathIdx < this.path.length) goal = this.path[this.pathIdx].pos;
    }
    if (goal && this.speed > 0.01) {
      let dx = goal.x - pos.x, dz = goal.z - pos.z;
      const dd = Math.hypot(dx, dz) || 1;
      dx /= dd;
      dz /= dd;
      // обход: если прямо впереди препятствие — пробуем отклониться
      const look = Math.min(0.8, dd);
      const ph = this.game.physics;
      const blockedAt = (ax, az) => ph.headBlocked(pos.x + ax * look, pos.z + az * look, this.body.radius * 0.95, pos.y + 0.45, pos.y + 1.6, 'echo');
      if (blockedAt(dx, dz)) {
        for (const a of [0.45, -0.45, 0.9, -0.9, 1.35, -1.35]) {
          const c = Math.cos(a), sn = Math.sin(a);
          const rx = dx * c - dz * sn, rz = dx * sn + dz * c;
          if (!blockedAt(rx, rz)) {
            dx = rx;
            dz = rz;
            break;
          }
        }
      }
      this.moveYaw = Math.atan2(dx, dz);
      const step = Math.min(this.speed * dt, dd);
      this.game.physics.moveCharacter(this.body, dx * step, dz * step, dt);
      // корпус поворачивается к направлению движения (быстро — в погоне)
      this.yaw += angleDiff(this.yaw, this.moveYaw) * Math.min(1, dt * (this.state === S.CHASING ? 10 : 6));
      // прогресс к цели: если долго нет — застрял
      const prog = this.lastGoal === goal && this.lastGoalDist != null ? this.lastGoalDist - dd : 0.05;
      this.lastGoal = goal;
      this.lastGoalDist = dd;
      this.progT = (this.progT || 0) + dt;
      this.progSum = (this.progSum || 0) + prog;
      if (this.progT > 0.9) {
        if (this.progSum < 0.2 * Math.max(0.6, this.speed)) this.onStuck(dx, dz);
        else this.stuckN = Math.max(0, (this.stuckN || 0) - 1);
        this.progT = 0;
        this.progSum = 0;
      }
    } else {
      this.game.physics.moveCharacter(this.body, 0, 0, dt);
      this.progT = 0;
      this.progSum = 0;
    }
    this.lastPos.copy(this.body.pos);
    // провал в пустоту
    if (this.body.pos.y < this.zone.origin.y - 40) this.toDormant(true);
  }

  /** Упёрлось: запрещаем ячейку впереди на время, ищем новый путь; при повторах — переставляем незаметно. */
  onStuck(dx, dz) {
    const nav = this.game.nav;
    const pos = this.body.pos;
    this.stuckN = (this.stuckN || 0) + 1;
    this.stuckTotal = (this.stuckTotal || 0) + 1;
    const ahead = nav.cellOf(this.zone, pos.clone().add(new THREE.Vector3(dx * 1.1, 0, dz * 1.1)));
    const here = nav.cellOf(this.zone, pos);
    const final = this.path?.[this.path.length - 1];
    if ((ahead.c !== here.c || ahead.r !== here.r) && !(final && final.c === ahead.c && final.r === ahead.r)) nav.blockTemp(this.zone, ahead.c, ahead.r, 25);
    const wasDirect = this.direct;
    this.direct = null;
    if (wasDirect) this.directBan = this.game.time + 2;
    const t = final?.pos || this.target || this.lastKnown;
    if (this.stuckN >= 3) {
      this.stuckN = 0;
      // вернуть в свободную точку; если игрок не смотрит — сразу на следующую точку пути
      const wp = this.path?.[this.pathIdx]?.pos;
      if (wp && !this.inPlayerView(pos) && !this.inPlayerView(wp)) pos.copy(wp);
      else {
        const n = nav.walkable(this.zone, here.c, here.r) ? here : nav.nearestWalkable(this.zone, here.c, here.r);
        if (n) {
          const ctr = nav.navPoint(this.zone, n.c, n.r);
          pos.x = ctr.x;
          pos.z = ctr.z;
        }
      }
      this.body.vel.set(0, 0, 0);
    }
    this.path = null;
    if (t && !this.goTo(t)) {
      const pt = nav.randomNear(this.zone, pos, 3);
      if (pt) this.goTo(pt);
    }
  }

  /** Погоня упёрлась в запертую дверь: бьёт в неё, потом уходит искать обход. */
  bangDoor(door) {
    if (this.game.time - (this.bangT ?? -9) < 1.4) return;
    this.bangT = this.game.time;
    this.game.audio.playAt('echoBash', door.root.position.clone().setY(door.root.position.y + 1), { volume: 1 });
    this.game.player.addTrauma?.(0.12);
    this.bangN = (this.bangN || 0) + 1;
    if (this.bangN >= 3) {
      this.bangN = 0;
      this.setState(S.SEARCHING);
    }
  }

  /** Стоя на месте — осматривается в сторону открытого пространства, а не «в стену». */
  idleLook(dt) {
    this.idleLookT = (this.idleLookT || 0) - dt;
    if (this.idleLookT <= 0 || this.idleYaw == null) {
      this.idleLookT = rand(1.2, 2.8);
      const ph = this.game.physics;
      const o = this.headPos();
      let best = this.yaw, bd = -1;
      for (let i = 0; i < 10; i++) {
        const a = this.yaw + rand(-2.6, 2.6);
        const h = ph.raycast(o.x, o.y - 0.4, o.z, Math.sin(a), 0, Math.cos(a), 12, (c) => c.kind !== 'floor');
        const d = (h ? h.dist : 12) + rand(0, 2);
        if (d > bd) {
          bd = d;
          best = a;
        }
      }
      this.idleYaw = best;
    }
    this.yaw += angleDiff(this.yaw, this.idleYaw) * Math.min(1, dt * 5);
  }

  /** Уходит «в вентиляцию» только тогда, когда игрок этого не видит. */
  vanishWhenUnseen(dt) {
    const seen = this.inPlayerView(this.body.pos) || this.game.physics.lineOfSight(this.game.scene.camera.position, this.headPos());
    if (!seen) return this.toDormant();
    this.speed = 0;
    this.idleLook(dt);
    this.clicks(dt, 1.5);
    this.seenWaitT = (this.seenWaitT || 0) + dt;
    if (this.seenWaitT > 4) {
      // на него смотрят — уходит дальше, за угол
      this.seenWaitT = 0;
      const away = this.body.pos.clone().sub(this.game.player.pos).setY(0).normalize().multiplyScalar(10).add(this.body.pos);
      const pt = this.game.nav.randomNear(this.zone, away, 3) || this.game.nav.randomNear(this.zone, this.body.pos, 5);
      if (pt) this.goTo(pt);
    }
  }

  animate(dt, dist) {
    const m = this.model;
    m.group.visible = true;
    const look = this.state === S.CHASING || this.state === S.ATTACKING || (this.state === S.STALKING && dist < 15) ? this.game.scene.camera.position : null;
    m.update(dt, {
      pos: this.body.pos, yaw: this.yaw, speed: this.speed, state: this.state, look,
      attack: this.state === S.ATTACKING ? clamp(this.attackWind / 0.4, 0, 1) : 0,
      crouch: this.state === S.STALKING || this.state === S.SEARCHING ? 0.6 : this.state === S.LISTENING ? 0.25 : 0,
      // на четвереньках: погоня, быстрый бросок на шум, рывок после удара
      quad: this.state === S.CHASING || (this.state === S.INVESTIGATING && this.speed > 1.5) || this.state === S.RETREATING ? 1 : 0,
      crawl: this.crawl,
      jaw: this.screamT > 0 || this.state === S.STUNNED ? 1 : 0,
      stagger: this.state === S.STUNNED ? Math.max(0, 1 - this.stateT / (this.stunDur || 1.5)) : 0,
      groundY: (v) => {
        const g = this.game.physics.groundAt(v.x, v.z, 0.1, this.body.pos.y + 0.6);
        return g.top > -Infinity ? g.top : this.body.pos.y;
      },
      probe: (a, b) => this.probe(a, b)
    });
    // отблеск светоотражающих полос в луче фонаря
    const fl = this.game.flashlight;
    let refl = 0;
    if (fl.on && dist < 25) {
      const cam = this.game.scene.camera;
      const toE = this.headPos().sub(cam.position).normalize();
      const f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
      refl = clamp((toE.dot(f) - 0.88) / 0.1, 0, 1) * fl.level;
    }
    m.setReflect(refl);
    if (this.breath) this.breath.setPos(this.headPos());
  }

  /** Луч для анимации: где конечность упрётся в стену/препятствие. */
  probe(a, b) {
    const d = b.clone().sub(a);
    const len = d.length();
    if (len < 1e-3) return null;
    d.divideScalar(len);
    const h = this.game.physics.raycast(a.x, a.y, a.z, d.x, d.y, d.z, len, (c) => c.kind !== 'floor' && c.kind !== 'rail' && !c.isDoorOpen);
    if (!h) return null;
    return { point: a.clone().addScaledVector(d, h.dist), normal: new THREE.Vector3(h.normal[0], h.normal[1], h.normal[2]) };
  }

  /** Низкий потолок над/перед существом — ползёт, распластавшись. */
  updateCrawl(dt) {
    const pos = this.body.pos;
    const f = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    let low = false;
    for (const k of [0, 0.9]) {
      const x = pos.x + f.x * k, z = pos.z + f.z * k;
      if (this.game.physics.headBlocked(x, z, 0.25, pos.y + 0.5, pos.y + 2.05, 'echo')) low = true;
    }
    this.crawl = damp(this.crawl || 0, low ? 1 : 0, 6, dt);
    this.body.height = low || this.crawl > 0.3 ? 1.0 : 2.1;
  }

  onFootstep(p) {
    const stalking = this.state === S.STALKING;
    // «чужие шаги»: в режиме выслеживания звучат почти как шаги игрока
    if (stalking) this.game.audio.playAt('step_concrete', p, { volume: 0.55, ref: 2, rateVar: 0.1 });
    else this.game.audio.playAt('echoStep', p, { volume: this.state === S.CHASING ? 1 : 0.6, ref: 2.5, send: 0.8 });
    if (this.state === S.CHASING) this.game.player.addTrauma(clamp(0.25 - p.distanceTo(this.game.player.pos) * 0.02, 0, 0.15));
  }

  /** Короткий проход существа между точками (силуэт вдали) — реальное перемещение, не иллюзия. */
  glimpse(from, to) {
    if (this.state !== S.DORMANT || !this.zone) return false;
    this.spawnAt(from, S.RETREATING);
    this.goTo(to);
    if (!this.path) {
      this.toDormant(true);
      return false;
    }
    this.speedTarget = 2.4;
    return true;
  }

  /** Сюжетная погоня: существо появляется в заданной точке (вне поля зрения) и охотится. */
  forceChase(fromPos) {
    if (!this.zone) return;
    this.spawnAt(fromPos, S.INVESTIGATING);
    this.suspicion = 1.2;
    this.lastKnown = this.game.player.pos.clone();
    this.setState(S.CHASING);
  }

  dispose() {
    this.stopBreath();
    this.model.dispose();
  }
}
