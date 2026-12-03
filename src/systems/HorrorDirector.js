// HorrorDirector: атмосферные события по контексту. Нарастающее напряжение, кулдауны,
// разнообразие, запрет повторов. У каждого события есть понятная физическая причина
// (питание, трубы, реальное существо, сеть оповещения), даже если игрок узнает её позже.
import * as THREE from 'three';
import { rand, pick, clamp } from '../core/utils.js';

export class HorrorDirector {
  constructor(game) {
    this.game = game;
    this.tension = 0.2;
    this.cool = {};
    this.gap = 40;
    this.history = [];
    this.enabled = true;
    this.events = this.defineEvents();
  }

  reset() {
    this.tension = 0.2;
    this.cool = {};
    this.gap = 40;
    this.history = [];
  }

  /** Можно ли существу выходить на патруль (используется AIController). */
  allowEchoPatrol() {
    const g = this.game;
    if (g.flags.safe_zone) return false;
    const cfg = g.story?.echoConfig?.() || {};
    if (!cfg.patrol) return false;
    return this.tension > (cfg.patrolTension ?? 0.35);
  }

  defineEvents() {
    const g = this.game;
    const near = (r = 10) => {
      const p = g.player.pos;
      const a = Math.random() * Math.PI * 2;
      return p.clone().add(new THREE.Vector3(Math.cos(a) * r, 1.5, Math.sin(a) * r));
    };
    return [
      {
        id: 'pipes', w: 3, cd: 60, minT: 0,
        ok: () => true,
        run: () => g.audio.playAt('pipeKnock', near(rand(8, 16)), { volume: 0.8, send: 1, caption: 'Стук в трубах' })
      },
      {
        id: 'wail', w: 1.5, cd: 150, minT: 0.3,
        ok: () => g.ai.state === 'dormant' || g.ai.state === 'listening',
        run: () => g.audio.playAt('echoWail', near(rand(25, 40)), { volume: 0.55, send: 1, caption: 'Далёкий протяжный вой' })
      },
      {
        id: 'creak', w: 2, cd: 70, minT: 0.1,
        ok: () => true,
        run: () => g.audio.playAt('creak', near(rand(10, 20)), { volume: 0.7, send: 1, caption: 'Протяжный скрип металла' })
      },
      {
        id: 'radio', w: 2, cd: 120, minT: 0.25,
        ok: () => g.inventory.has('radio'),
        run: () => {
          g.audio.play('staticBurst', { bus: 'dialogue', volume: 0.5 });
          g.subtitles.caption('Рация шипит. На долю секунды — обрывок дыхания.', null);
        }
      },
      {
        id: 'flicker', w: 2, cd: 90, minT: 0.3,
        ok: () => g.lighting.fixtures.some((f) => f.state === 'on' && f.pos.distanceTo(g.player.pos) < 14),
        run: () => {
          const fs = g.lighting.fixtures.filter((f) => f.state === 'on' && f.pos.distanceTo(g.player.pos) < 14);
          fs.forEach((f) => (f.state = 'flicker'));
          g.audio.playAt('electricBuzz', fs[0].pos, { volume: 0.6 });
          setTimeout(() => fs.forEach((f) => f.state === 'flicker' && (f.state = 'on')), 2500);
        }
      },
      {
        id: 'blackout', w: 1, cd: 200, minT: 0.55,
        ok: () => g.ai.state !== 'chasing' && g.lighting.fixtures.some((f) => f.level > 0.5 && f.pos.distanceTo(g.player.pos) < 12),
        run: () => {
          g.lighting.blackout(g.player.pos, 16, rand(3, 5));
          g.flashlight.stutter(0.5);
          g.subtitles.caption('Свет гаснет. Где-то щёлкает реле.', null);
        }
      },
      {
        id: 'glimpse', w: 2, cd: 240, minT: 0.45,
        ok: () => g.ai.enabled && g.ai.state === 'dormant' && (g.ai.zone?.lairs.length || 0) >= 2,
        run: () => {
          const ls = g.ai.zone.lairs.filter((l) => l.distanceTo(g.player.pos) > 16 && l.distanceTo(g.player.pos) < 40);
          if (ls.length < 2) return false;
          const a = pick(ls);
          const b = pick(ls.filter((x) => x !== a));
          return g.ai.glimpse(a, b);
        }
      },
      {
        id: 'terminal', w: 1, cd: 300, minT: 0.4,
        ok: () => g.terminals.some((t) => t.powered && !t.busy && t.root.position.distanceTo(g.player.pos) < 14),
        run: () => {
          const t = g.terminals.find((x) => x.powered && !x.busy && x.root.position.distanceTo(g.player.pos) < 14);
          const old = t.lines;
          t.busy = true;
          t.setLines(['', '', '   ТЫ УЖЕ ЗДЕСЬ БЫЛ', '', '   ТЫ УЖЕ ЗДЕСЬ БЫЛ'], { color: '#e07a5a' });
          g.audio.playAt('beep', t.root.position, { volume: 0.6 });
          setTimeout(() => {
            t.setLines(old);
            t.busy = false;
          }, 5000);
        }
      },
      {
        id: 'speaker', w: 1, cd: 300, minT: 0.6, minChapter: 2,
        ok: () => !!this.nearestAnchor('pa', 30),
        run: () => {
          const p = this.nearestAnchor('pa', 30);
          g.dialogue.bark({ s: 'pa', t: pick(['Внимание. Внимание. Всем... всем...', 'Ужин в девятнадцать ноль-ноль. Явка обязательна.', 'Не включайте основное освещение.']), ch: 'echo' }, p);
        }
      },
      {
        id: 'knockRoom', w: 1, cd: 220, minT: 0.5,
        ok: () => !!this.nearestAnchor('locked_room', 18),
        run: () => g.audio.playAt('knock3', this.nearestAnchor('locked_room', 18), { volume: 0.9, send: 1, caption: 'Три удара из-за запертой двери' })
      },
      {
        id: 'moved', w: 1, cd: 400, minT: 0.4,
        ok: () => this.movableCandidate() != null,
        run: () => {
          const m = this.movableCandidate();
          const to = m.state === 0 ? m.b : m.a;
          m.mesh.position.copy(to.p);
          m.mesh.rotation.y = to.r;
          m.mesh.updateMatrix?.();
          m.state = 1 - m.state;
        }
      },
      {
        id: 'behind', w: 1.3, cd: 240, minT: 0.6, minChapter: 2,
        ok: () => g.ai.state === 'dormant' && g.player.mode === 'normal',
        run: () => {
          g.audio.playAt('falseStep', g.player.pos.clone().add(new THREE.Vector3(Math.sin(g.player.yaw) * 2.5, 0, Math.cos(g.player.yaw) * 2.5)), { volume: 0.6 });
          g.story.armBehindScare(12);
        }
      },
      // ---------- новые события и скримеры ----------
      {
        id: 'beamFace', w: 2, cd: 200, minT: 0.35, minChapter: 2,
        ok: () => g.ai.state === 'dormant' && g.flashlight.on && g.flashlight.level > 0.5 && g.player.mode === 'normal',
        run: () => g.story.beamGlimpse()
      },
      {
        id: 'lightsOut', w: 1, cd: 360, minT: 0.6, minChapter: 2,
        ok: () => g.ai.state === 'dormant' && g.flashlight.on && g.player.mode === 'normal',
        run: () => {
          g.flashlight.kill(3.4);
          g.audio.play('clickDead', { volume: 0.8 });
          g.lighting.blackout(g.player.pos, 18, 4);
          const back = new THREE.Vector3(Math.sin(g.player.yaw) * 0.9, 1.55, Math.cos(g.player.yaw) * 0.9);
          setTimeout(() => g.audio.playAt('breathClose', g.player.pos.clone().add(back), { volume: 0.9, ref: 1, caption: 'Тяжёлое дыхание за спиной' }), 900);
          setTimeout(() => g.player.mode === 'normal' && g.story.scare({ dur: 0.7, dist: 1.4 }), 3500);
        }
      },
      {
        id: 'doorBang', w: 1.5, cd: 150, minT: 0.35,
        ok: () => !!this.nearestDoor(14),
        run: () => {
          const d = this.nearestDoor(14);
          g.audio.playAt('doorBang', d.root.position, { volume: 1, ref: 3, send: 0.8, caption: 'Кто-то яростно колотит в дверь' });
          g.player.addTrauma(0.35);
          const r0 = d.root.position.clone();
          let k = 0;
          const shake = setInterval(() => {
            k++;
            d.root.position.copy(r0).add(new THREE.Vector3(rand(-0.015, 0.015), 0, rand(-0.015, 0.015)));
            if (k > 24) {
              clearInterval(shake);
              d.root.position.copy(r0);
            }
          }, 60);
        }
      },
      {
        id: 'whisperEar', w: 1, cd: 260, minT: 0.45, minChapter: 2,
        ok: () => g.ai.state === 'dormant' && g.player.mode === 'normal',
        run: () => {
          const side = Math.random() < 0.5 ? 1 : -1;
          const y = g.player.yaw;
          const p = g.player.pos.clone().add(new THREE.Vector3(Math.cos(y) * 0.45 * side, 1.6, -Math.sin(y) * 0.45 * side));
          g.audio.playAt('whisper', p, { volume: 0.8, ref: 0.6, caption: 'Шёпот прямо у уха' });
          g.story.armBehindScare(10);
        }
      },
      {
        id: 'ventCrawl', w: 1.5, cd: 160, minT: 0.3,
        ok: () => true,
        run: () => {
          const y = g.player.yaw;
          const dir = new THREE.Vector3(Math.cos(y), 0, -Math.sin(y));
          for (let k = 0; k < 4; k++)
            setTimeout(() => g.audio.playAt('ventRattle', g.player.pos.clone().addScaledVector(dir, -5 + k * 3.3).setY(g.player.pos.y + 3), { volume: 0.7, ref: 2, caption: k ? null : 'Что-то ползёт по вентиляции над головой' }), k * 550);
          g.player.addTrauma(0.1);
        }
      },
      {
        id: 'runPast', w: 1.2, cd: 180, minT: 0.3, minChapter: 2,
        ok: () => g.ai.state === 'dormant',
        run: () => g.audio.playAt('runningSteps', near(rand(7, 11)), { volume: 0.85, ref: 3, send: 0.8, caption: 'Быстрые шаги совсем рядом — и тишина' })
      },
      {
        id: 'scratch', w: 1.2, cd: 140, minT: 0.25,
        ok: () => true,
        run: () => g.audio.playAt('wallScratch', near(rand(2.5, 4)), { volume: 0.75, ref: 1.5, caption: 'Скрежет когтей по ту сторону стены' })
      },
      {
        id: 'distantBoom', w: 1, cd: 180, minT: 0.3,
        ok: () => true,
        run: () => {
          g.audio.playAt('distantBoom', near(40), { volume: 0.8, ref: 10, send: 1, caption: 'Далёкий тяжёлый удар' });
          g.player.addTrauma(0.15);
        }
      }
    ];
  }

  nearestAnchor(prefix, maxD) {
    let best = null, bd = maxD;
    for (const z of this.game.streaming.zones.values())
      for (const [k, v] of Object.entries(z.anchors))
        if (k.startsWith(prefix)) {
          const d = v.distanceTo(this.game.player.pos);
          if (d < bd) {
            bd = d;
            best = v;
          }
        }
    return best;
  }

  nearestDoor(maxD) {
    let best = null, bd = maxD;
    for (const d of this.game.doors.values()) {
      if (!d.root?.parent) continue;
      const dist = d.root.position.distanceTo(this.game.player.pos);
      if (dist > 3 && dist < bd) {
        bd = dist;
        best = d;
      }
    }
    return best;
  }

  movableCandidate() {
    const g = this.game;
    const cam = g.scene.camera;
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    for (const z of g.streaming.zones.values())
      for (const m of z.movables) {
        const d = m.mesh.position.distanceTo(cam.position);
        if (d < 10 || d > 40) continue;
        const dir = m.mesh.position.clone().sub(cam.position).normalize();
        if (dir.dot(f) > 0.2) continue; // не на глазах
        return m;
      }
    return null;
  }

  /** Сигнал от сюжета: напряжение после сильной сцены снижается. */
  relief(amount = 0.5) {
    this.tension = Math.max(0, this.tension - amount);
    this.gap = Math.max(this.gap, 45);
  }

  update(dt) {
    const g = this.game;
    if (!this.enabled || g.player.mode === 'dead') return;
    const ai = g.ai;
    // напряжение растёт со временем, быстрее в темноте, падает во время погони и после событий
    const dark = g.flashlight.on ? 0.6 : 1;
    if (ai.state === 'chasing') this.tension = Math.max(0, this.tension - dt * 0.05);
    else this.tension = clamp(this.tension + dt * 0.004 * dark * (g.story?.tensionRate ?? 1), 0, 1);
    this.gap -= dt;
    if (this.gap > 0) return;
    if (g.dialogue.playing || ai.state === 'chasing' || ai.state === 'attacking' || g.flags.safe_zone) {
      this.gap = 5;
      return;
    }
    const ch = g.story.chapter;
    const now = g.time;
    const cands = this.events.filter((e) => this.tension >= e.minT && (!e.minChapter || ch >= e.minChapter) && now >= (this.cool[e.id] || 0) && this.history.slice(-2).indexOf(e.id) < 0 && e.ok());
    if (!cands.length) {
      this.gap = 8;
      return;
    }
    let sum = cands.reduce((s, e) => s + e.w, 0);
    let r = Math.random() * sum;
    let ev = cands[0];
    for (const e of cands) {
      r -= e.w;
      if (r <= 0) {
        ev = e;
        break;
      }
    }
    const res = ev.run();
    if (res === false) {
      this.cool[ev.id] = now + 30;
      this.gap = 6;
      return;
    }
    this.cool[ev.id] = now + ev.cd;
    this.history.push(ev.id);
    if (this.history.length > 6) this.history.shift();
    this.tension = Math.max(0, this.tension - 0.15);
    this.gap = rand(24, 52) * (1.2 - this.tension * 0.5);
  }
}
