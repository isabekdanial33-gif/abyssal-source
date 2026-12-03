// Контроллер игрока: движение с инерцией, бег/присед/наклоны, выносливость, шаги по поверхностям,
// вода и плавание, лестницы, укрытия, урон и смерть, шум для ИИ.
import * as THREE from 'three';
import { clamp, damp, lerp, rand } from '../core/utils.js';

const STAND_H = 1.75, CROUCH_H = 1.08;
const EYE_STAND = 1.62, EYE_CROUCH = 0.96;
const _o = new THREE.PerspectiveCamera(); // для lookAt камеры (у камеры -Z смотрит на цель)

export class PlayerController {
  constructor(game, camera) {
    this.game = game;
    this.camera = camera;
    this.body = {
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      radius: 0.3,
      height: STAND_H,
      stepHeight: 0.42,
      onGround: false,
      groundSurface: 'concrete',
      tag: 'player'
    };
    this.yaw = 0;
    this.pitch = 0;
    this.eye = EYE_STAND;
    this.crouching = false;
    this.running = false;
    this.stamina = 100;
    this.staminaLock = false;
    this.staminaDelay = 0;
    this.breath = 0; // 0..1 одышка
    this.health = 100;
    this.oxygen = 100;
    this.lean = 0;
    this.bobT = 0;
    this.bobAmt = 0;
    this.stepDist = 0;
    this.trauma = 0;
    this.roll = 0;
    this.mode = 'normal'; // normal | hidden | ladder | swim | dead | cinematic
    this.hideSpot = null;
    this.carried = null;
    this.hvel = new THREE.Vector2();
    this.lastLook = [0, 0];
    this.moveAmount = 0;
    this.noiseLevel = 0; // для HUD/ИИ
    this.inWater = 0;
    this.lastDamageT = 0;
    this.cine = null;
    this.frozen = false;
    this.stats = { runTime: 0, hides: 0, throws: 0 };
    this.eyeSmooth = 0;
  }

  spawn(pos, yaw = 0, pitch = 0) {
    this.body.pos.copy(pos);
    this.body.vel.set(0, 0, 0);
    this.hvel.set(0, 0);
    this.yaw = yaw;
    this.pitch = pitch;
    this.mode = 'normal';
    this.deathLook = null;
    this.deathHold = null;
    this.hideSpot = null;
    this.crouching = false;
    this.body.height = STAND_H;
    this.eye = EYE_STAND;
    this.eyeSmooth = 0;
    this.body.onGround = false;
    this.updateCamera(0);
  }

  get pos() {
    return this.body.pos;
  }
  get eyePos() {
    return this.camera.position;
  }
  forward(out = new THREE.Vector3()) {
    return out.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
  }

  addTrauma(t) {
    this.trauma = Math.min(1, this.trauma + t);
  }

  damage(amount, source = 'echo') {
    if (this.mode === 'dead' || this.game.godMode) return;
    this.health -= amount;
    this.lastDamageT = this.game.time;
    this.addTrauma(0.7);
    this.game.audio.play('hurt');
    this.game.scene.fx.state.damage = 1;
    this.game.events.emit('player:damaged', amount, source);
    if (this.health <= 0) this.die(source);
  }

  heal(amount) {
    this.health = clamp(this.health + amount, 0, 100);
  }

  die(cause) {
    if (this.mode === 'dead') return;
    this.health = 0;
    this.mode = 'dead';
    if (this.carried) this.dropCarried();
    this.game.events.emit('player:died', cause);
  }

  // ---------- укрытия ----------
  enterHide(spot) {
    this.mode = 'hidden';
    this.hideSpot = spot;
    this.crouching = false;
    this.stats.hides++;
    this.game.audio.playAt('lockerOpen', spot.pos, { volume: 0.5 });
    this.hideYaw = spot.yaw;
    this.body.pos.set(spot.eyePos.x, spot.eyePos.y - 1.52, spot.eyePos.z);
    this.yaw = spot.yaw;
    this.pitch = 0;
    this.game.events.emit('player:hide', spot);
  }
  exitHide() {
    if (!this.hideSpot) return;
    const s = this.hideSpot;
    this.game.audio.playAt('lockerOpen', s.pos, { volume: 0.7 });
    this.body.pos.copy(s.exitPos);
    this.body.vel.set(0, 0, 0);
    this.mode = 'normal';
    this.hideSpot = null;
    this.game.ai?.noise(s.pos, 4, 'locker');
    this.game.events.emit('player:unhide', s);
  }

  // ---------- переносимые предметы ----------
  carry(ent) {
    if (this.carried) this.dropCarried();
    this.carried = ent;
    ent.onCarry?.();
  }
  dropCarried(throwIt = false) {
    const ent = this.carried;
    if (!ent) return;
    this.carried = null;
    const f = this.forward();
    const p = this.camera.position.clone().addScaledVector(f, 0.55);
    // не выбрасывать сквозь стену
    const hit = this.game.physics.raycast(this.camera.position.x, this.camera.position.y, this.camera.position.z, f.x, f.y, f.z, 0.7);
    if (hit) p.copy(this.camera.position).addScaledVector(f, Math.max(0.1, hit.dist - 0.2));
    const pw = this.throwPower || 11;
    this.throwPower = 0;
    const v = throwIt ? f.clone().multiplyScalar(pw).add(new THREE.Vector3(0, 1.2 + pw * 0.12, 0)) : f.clone().multiplyScalar(0.8);
    if (throwIt) this.throwAnim = 1;
    if (throwIt) this.stats.throws++;
    ent.release(p, v);
  }

  // ---------- кадр ----------
  /** Админ-полёт: свободное перемещение по направлению взгляда, без столкновений. */
  updateFly(dt) {
    const input = this.game.input;
    let fx = 0, fz = 0, fy = 0;
    if (!this.frozen) {
      if (input.isDown('forward')) fz -= 1;
      if (input.isDown('back')) fz += 1;
      if (input.isDown('left')) fx -= 1;
      if (input.isDown('right')) fx += 1;
      if (input.isDown('jump')) fy += 1;
      if (input.isDown('crouch')) fy -= 1;
    }
    const sp = (input.isDown('run') ? 16 : 6) * (this.game.admin.speedMul || 1);
    const cp = Math.cos(this.pitch), sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    this.body.pos.x += ((-sy * cp) * -fz + cy * fx) * sp * dt;
    this.body.pos.z += ((-cy * cp) * -fz - sy * fx) * sp * dt;
    this.body.pos.y += (Math.sin(this.pitch) * -fz + fy) * sp * dt;
    this.body.vel.set(0, 0, 0);
    this.body.onGround = false;
    this.body.landSpeed = 0;
    this.crouching = false;
    this.body.height = STAND_H;
    this.running = false;
    this.moveAmount = 0;
    this.updateCamera(dt);
  }

  update(dt) {
    const input = this.game.input;
    const s = this.game.settings.data;
    const [mdx, mdy] = input.consumeMouse();
    this.lastLook = [mdx, mdy];
    if (this.mode === 'dead') {
      this.updateCamera(dt);
      return;
    }
    if (this.cine) {
      this.cine(dt);
      return;
    }
    // обзор
    if (!this.frozen && input.enabled) {
      const sens = 0.0021 * s.sensitivity;
      this.yaw -= mdx * sens;
      this.pitch -= mdy * sens * (s.invertY ? -1 : 1);
      this.pitch = clamp(this.pitch, -1.5, 1.5);
      if (this.mode === 'hidden') {
        const lim = 0.6;
        let d = this.yaw - this.hideYaw;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        this.yaw = this.hideYaw + clamp(d, -lim, lim);
        this.pitch = clamp(this.pitch, -0.4, 0.3);
      }
    }
    if (this.game.admin?.fly && this.mode !== 'hidden') {
      this.updateFly(dt);
      return;
    }
    if (this.mode === 'hidden') {
      if (input.pressed('interact') || input.pressed('jump')) this.exitHide();
      this.breath = damp(this.breath, 0, 0.5, dt);
      this.updateCamera(dt);
      return;
    }

    // ввод движения
    let fx = 0, fz = 0;
    if (!this.frozen) {
      if (input.isDown('forward')) fz -= 1;
      if (input.isDown('back')) fz += 1;
      if (input.isDown('left')) fx -= 1;
      if (input.isDown('right')) fx += 1;
    }
    const len = Math.hypot(fx, fz);
    if (len > 0) {
      fx /= len;
      fz /= len;
    }
    // присед (удержание или переключение)
    const wantCrouchBtn = !this.frozen && (s.crouchToggle ? null : input.isDown('crouch'));
    if (s.crouchToggle && input.pressed('crouch')) this.crouchToggled = !this.crouchToggled;
    let wantCrouch = s.crouchToggle ? !!this.crouchToggled : !!wantCrouchBtn;
    if (this.mode === 'swim') wantCrouch = false;
    if (!wantCrouch && this.crouching) {
      if (this.game.physics.headBlocked(this.body.pos.x, this.body.pos.z, this.body.radius * 0.9, this.body.pos.y + 0.1, this.body.pos.y + STAND_H)) wantCrouch = true;
    }
    this.crouching = wantCrouch;
    this.body.height = this.crouching ? CROUCH_H : STAND_H;

    // вода
    const water = this.game.streaming.waterAt(this.body.pos.x, this.body.pos.z);
    const depth = water ? water.level - this.body.pos.y : 0;
    this.inWater = water && depth > 0 ? depth : 0;
    if (water && depth > 1.35 && this.mode !== 'ladder') this.mode = 'swim';
    else if (this.mode === 'swim' && (!water || depth < 1.1)) this.mode = 'normal';

    // бег и выносливость
    const moving = len > 0;
    const runHeld = input.isDown('run') && moving && fz < 0.2 && !this.crouching && this.mode === 'normal';
    if (this.staminaLock && this.stamina > 30) this.staminaLock = false;
    this.running = runHeld && !this.staminaLock && this.stamina > 0;
    if (this.running) {
      this.stamina = Math.max(0, this.stamina - 13 * dt);
      this.staminaDelay = 1.0;
      this.stats.runTime += dt;
      if (this.stamina <= 0) this.staminaLock = true;
    } else {
      this.staminaDelay -= dt;
      if (this.staminaDelay <= 0) this.stamina = Math.min(100, this.stamina + (moving ? 9 : 16) * dt);
    }
    const breathTarget = this.running ? 0.6 + (1 - this.stamina / 100) * 0.4 : (1 - this.stamina / 100) * 0.8;
    this.breath = damp(this.breath, breathTarget, this.running ? 1.5 : 0.5, dt);

    // скорость
    let speed = this.crouching ? 1.35 : this.running ? 5.0 : 2.7;
    if (this.inWater > 0.15 && this.mode !== 'swim') speed *= clamp(1 - this.inWater * 0.6, 0.45, 1);
    if (this.carried?.heavy) speed *= 0.75;
    if (this.health < 30) speed *= 0.9;
    speed *= this.game.admin?.speedMul || 1;
    const sinY = Math.sin(this.yaw), cosY = Math.cos(this.yaw);
    const wx = fx * cosY + fz * sinY;
    const wz = -fx * sinY + fz * cosY;

    if (this.mode === 'swim') {
      this.updateSwim(dt, wx, wz, len, water);
      this.checkLadder(fz);
    } else if (this.mode === 'ladder') {
      this.updateLadder(dt, fz);
    } else {
      const accel = this.body.onGround ? (len > 0 ? 14 : 18) : 2.5;
      this.hvel.x = damp(this.hvel.x, wx * speed, accel, dt);
      this.hvel.y = damp(this.hvel.y, wz * speed, accel, dt);
      if (!this.frozen && input.pressed('jump') && this.body.onGround && !this.crouching && this.stamina > 8) {
        this.body.vel.y = 4.6;
        this.body.onGround = false;
        this.stamina -= 8;
        this.game.audio.footstep(this.body.groundSurface, 0.8);
      }
      const prev = this.body.pos.clone();
      this.body.stepDelta = 0;
      this.game.physics.moveCharacter(this.body, this.hvel.x * dt, this.hvel.y * dt, dt);
      // фактическая скорость (упёрлись в стену — шаги не идут)
      const moved = Math.hypot(this.body.pos.x - prev.x, this.body.pos.z - prev.z);
      this.moveAmount = damp(this.moveAmount, this.body.onGround ? clamp(moved / dt / 5, 0, 1) : 0, 10, dt);
      if (this.body.stepDelta > 0) this.eyeSmooth -= this.body.stepDelta;
      // приземление
      if (this.body.landSpeed > 4) {
        const ls = this.body.landSpeed;
        this.game.audio.footstep(this.body.groundSurface, clamp(ls / 6, 0.6, 1.6));
        this.addTrauma(clamp((ls - 4) / 10, 0, 0.6));
        this.emitNoise(clamp(ls * 1.4, 5, 20), 'land');
        if (ls > 10) this.damage((ls - 10) * 11, 'fall');
        this.body.landSpeed = 0;
      }
      // шаги
      if (this.body.onGround && moved > 0.001) {
        this.stepDist += moved;
        const stride = this.crouching ? 0.6 : this.running ? 1.05 : 0.78;
        if (this.stepDist >= stride) {
          this.stepDist = 0;
          this.footstep();
        }
      }
      this.checkLadder(fz);
    }

    // наклон
    let leanT = 0;
    if (!this.frozen && this.mode === 'normal') {
      if (input.isDown('leanLeft')) leanT -= 1;
      if (input.isDown('leanRight')) leanT += 1;
    }
    if (leanT !== 0) {
      // ограничение стеной
      const side = new THREE.Vector3(Math.cos(this.yaw) * leanT, 0, -Math.sin(this.yaw) * leanT);
      const eyeY = this.body.pos.y + this.eye;
      const hit = this.game.physics.raycast(this.body.pos.x, eyeY, this.body.pos.z, side.x, 0, side.z, 0.75);
      if (hit) leanT *= clamp((hit.dist - 0.2) / 0.55, 0, 1);
    }
    this.lean = damp(this.lean, leanT, 9, dt);

    // глубокая пропасть / вода без воздуха
    const cell = this.game.streaming.cellAt(this.body.pos);
    if (cell && cell.cell.kind === 'void' && this.body.pos.y < cell.zone.origin.y + cell.cell.h - 4) this.die('fall');
    if (this.body.pos.y < -3000) this.die('fall');

    // регенерация
    if (this.health < 35 && this.game.time - this.lastDamageT > 8) this.health = Math.min(35, this.health + dt * 1.5);
    const fx2 = this.game.scene.fx.state;
    fx2.damage = damp(fx2.damage, this.health < 35 ? 0.35 * (1 - this.health / 35) + 0.15 : 0, 2, dt);

    this.updateCamera(dt);
  }

  updateSwim(dt, wx, wz, len, water) {
    const input = this.game.input;
    const f = this.forward();
    const speed = 1.8;
    let vy = 0;
    if (input.isDown('jump')) vy += 1.6;
    if (input.isDown('crouch')) vy -= 1.6;
    const dirY = len > 0 && input.isDown('forward') ? f.y * 1.6 : 0;
    this.hvel.x = damp(this.hvel.x, wx * speed, 4, dt);
    this.hvel.y = damp(this.hvel.y, wz * speed, 4, dt);
    const headY = this.body.pos.y + 1.55;
    const target = water.level - 1.45; // естественная плавучесть — голова над водой
    let buoy = (target - this.body.pos.y) * 1.5;
    if (vy < 0 || dirY < -0.3) buoy = 0;
    this.body.vel.y = damp(this.body.vel.y, vy + dirY + buoy, 3, dt);
    this.game.physics.moveCharacter(this.body, this.hvel.x * dt, this.hvel.y * dt, dt, { noGravity: true });
    this.moveAmount = damp(this.moveAmount, len * 0.4, 4, dt);
    // кислород
    if (headY < water.level - 0.05) {
      this.oxygen = Math.max(0, this.oxygen - dt * 4.5);
      if (this.oxygen <= 0) {
        this.drownT = (this.drownT || 0) + dt;
        if (this.drownT > 1) {
          this.drownT = 0;
          this.damage(18, 'drown');
        }
      }
      this.underwater = true;
    } else {
      if (this.underwater && this.oxygen < 70) this.game.audio.play('gasp');
      this.oxygen = Math.min(100, this.oxygen + dt * 25);
      this.underwater = false;
    }
    this.stepDist += Math.hypot(this.hvel.x, this.hvel.y) * dt;
    if (this.stepDist > 1.4) {
      this.stepDist = 0;
      this.game.audio.play('swimStroke', { volume: 0.5 });
      this.emitNoise(4, 'swim');
    }
  }

  checkLadder(fz) {
    const ladders = this.game.streaming.ladders;
    const p = this.body.pos;
    for (const l of ladders) {
      if (p.x < l.min[0] || p.x > l.max[0] || p.z < l.min[2] || p.z > l.max[2]) continue;
      if (p.y < l.min[1] - 0.2 || p.y > l.max[1]) continue;
      // смотрим на лестницу и жмём вперёд
      const face = Math.sin(this.yaw) * -l.dir[0] + Math.cos(this.yaw) * -l.dir[2];
      if (fz < 0 && face > 0.2) {
        this.mode = 'ladder';
        this.ladder = l;
        this.body.vel.set(0, 0, 0);
        this.hvel.set(0, 0);
        return;
      }
    }
  }

  updateLadder(dt, fz) {
    const l = this.ladder;
    const p = this.body.pos;
    const climb = -fz * 2.0;
    p.y += climb * dt;
    // прижимаемся к лестнице
    const cx = (l.min[0] + l.max[0]) / 2, cz = (l.min[2] + l.max[2]) / 2;
    p.x = damp(p.x, cx, 6, dt);
    p.z = damp(p.z, cz, 6, dt);
    this.stepDist += Math.abs(climb) * dt;
    if (this.stepDist > 0.45) {
      this.stepDist = 0;
      this.game.audio.play('ladder', { volume: 0.6 });
      this.emitNoise(5, 'ladder');
    }
    this.moveAmount = Math.abs(climb) * 0.2;
    if (p.y >= l.max[1] - 0.05) {
      // вылезаем наверх
      p.y = l.max[1] + 0.02;
      p.x += l.dir[0] * 0.9;
      p.z += l.dir[2] * 0.9;
      this.mode = 'normal';
      this.body.vel.set(0, 0, 0);
    } else if (p.y <= l.min[1] && fz > 0) {
      this.mode = 'normal';
    } else if (this.game.input.pressed('jump')) {
      this.mode = 'normal';
      p.x -= l.dir[0] * 0.4;
      p.z -= l.dir[2] * 0.4;
    }
  }

  footstep() {
    let surface = this.body.groundSurface || 'concrete';
    if (this.inWater > 0.05) surface = 'water';
    const intensity = this.crouching ? 0.35 : this.running ? 1.0 : 0.65;
    this.game.audio.footstep(surface, intensity);
    // громкость для ИИ: базовый радиус × поверхность
    const surfMul = { metal: 1.35, glass: 2.1, water: 1.5, gravel: 1.2, concrete: 1, wood: 0.9 }[surface] || 1;
    const base = this.crouching ? 1.6 : this.running ? 13 : 5.5;
    this.emitNoise(base * surfMul, this.running ? 'run' : 'step');
    if (surface === 'glass' && !this.crouching) this.game.audio.play('glassCrunch', { volume: 0.6 });
  }

  emitNoise(radius, type) {
    this.noiseLevel = Math.max(this.noiseLevel, radius);
    this.game.ai?.noise(this.body.pos.clone().setY(this.body.pos.y + 0.3), radius, type, 'player');
  }

  updateCamera(dt) {
    const s = this.game.settings.data;
    const cam = this.camera;
    this.noiseLevel = Math.max(0, this.noiseLevel - dt * 12);
    if (this.mode === 'hidden' && this.hideSpot) {
      cam.position.copy(this.hideSpot.eyePos);
      cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
      return;
    }
    if (this.mode === 'dead' && this.deathHold) {
      this.deathHold(dt, cam);
      return;
    }
    if (this.mode === 'dead' && this.deathLook) {
      // поймало существо: камера не отрывается от его лица, мелкая дрожь, медленно оседаем
      this.deadT = (this.deadT || 0) + dt;
      const f = this.deathLook();
      cam.position.y = lerp(cam.position.y, this.body.pos.y + 1.15, Math.min(1, dt * 0.8));
      if (f) {
        _o.position.copy(cam.position);
        _o.lookAt(f);
        cam.quaternion.slerp(_o.quaternion, Math.min(1, dt * 14));
      }
      const sh = Math.max(0.15, 1 - this.deadT) * 0.012;
      cam.rotateX((Math.random() - 0.5) * sh);
      cam.rotateY((Math.random() - 0.5) * sh);
      return;
    }
    if (this.mode === 'dead') {
      // камера падает на пол
      this.deadT = (this.deadT || 0) + dt;
      const t = Math.min(1, this.deadT / 0.9);
      cam.position.y = lerp(cam.position.y, this.body.pos.y + 0.25, t * 0.15);
      cam.rotation.z = lerp(cam.rotation.z, 1.2, t * 0.08);
      return;
    }
    this.deadT = 0;
    const eyeT = this.crouching ? EYE_CROUCH : this.mode === 'swim' ? 1.5 : EYE_STAND;
    this.eye = damp(this.eye, eyeT, 10, dt);
    this.eyeSmooth = damp(this.eyeSmooth, 0, 12, dt);
    // покачивание
    const bobScale = s.headBob ?? 1;
    const freq = this.running ? 13 : this.crouching ? 6.5 : 8.6;
    if (this.moveAmount > 0.05) this.bobT += dt * freq;
    const amp = this.moveAmount * (this.running ? 0.055 : 0.03) * bobScale;
    this.bobAmt = damp(this.bobAmt, amp, 6, dt);
    const bobY = Math.abs(Math.sin(this.bobT)) * this.bobAmt * 1.4 - this.bobAmt * 0.7;
    const bobX = Math.cos(this.bobT) * this.bobAmt * 0.6;
    // дыхание (лёгкое движение камеры в покое)
    const tt = this.game.time;
    const breathY = Math.sin(tt * (1.4 + this.breath * 2.5)) * (0.006 + this.breath * 0.012) * bobScale;
    // тряска
    this.trauma = Math.max(0, this.trauma - dt * 1.2);
    const sh = this.trauma * this.trauma * (s.shake ?? 1);
    const shx = (Math.random() - 0.5) * 0.08 * sh, shy = (Math.random() - 0.5) * 0.08 * sh, shr = (Math.random() - 0.5) * 0.05 * sh;
    const leanOff = this.lean * 0.42;
    const sinY = Math.sin(this.yaw), cosY = Math.cos(this.yaw);
    cam.position.set(
      this.body.pos.x + cosY * (leanOff + bobX),
      this.body.pos.y + this.eye + bobY + breathY + this.eyeSmooth - Math.abs(this.lean) * 0.06,
      this.body.pos.z - sinY * (leanOff + bobX)
    );
    this.roll = damp(this.roll, -this.lean * 0.16 + (this.hvel.x * cosY - this.hvel.y * sinY) * -0.004 * bobScale, 8, dt);
    // «ручная камера»: едва заметный дрейф взгляда, сильнее при сбитом дыхании; кивок на шаге
    const hk = (0.0022 + this.breath * 0.005) * bobScale;
    const hx = (Math.sin(tt * 0.63) * 0.6 + Math.sin(tt * 1.71 + 1.3) * 0.4) * hk;
    const hy = (Math.sin(tt * 0.81 + 2.1) * 0.6 + Math.sin(tt * 2.13) * 0.4) * hk - bobY * 0.05;
    cam.rotation.set(this.pitch + shy + hy, this.yaw + shx + hx, this.roll + shr, 'YXZ');
    if (false) {
      const back = new THREE.Vector3(0, 0, 1).applyQuaternion(cam.quaternion);
      const pivot = new THREE.Vector3(this.body.pos.x, this.body.pos.y + 1.6, this.body.pos.z);
      const hit = this.game.physics.raycast(pivot.x, pivot.y, pivot.z, back.x, back.y, back.z, 2.8);
      const d = hit ? Math.max(0.3, hit.dist - 0.25) : 2.8;
      cam.position.copy(pivot).addScaledVector(back, d).add(new THREE.Vector3(Math.cos(this.yaw) * 0.45, 0.15, -Math.sin(this.yaw) * 0.45));
    }
  }
}
