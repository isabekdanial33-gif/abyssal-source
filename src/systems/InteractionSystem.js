// Взаимодействие: луч из центра экрана, проверка стен, подсказка «[E] ...», удержание.
import * as THREE from 'three';

export class InteractionSystem {
  constructor(game) {
    this.game = game;
    this.items = new Set();
    this.ray = new THREE.Raycaster();
    this.ray.far = 3;
    this.current = null;
    this.holdT = 0;
    this._dir = new THREE.Vector3();
    this._p = new THREE.Vector3();
  }
  add(it) {
    this.items.add(it);
  }
  remove(it) {
    this.items.delete(it);
    if (this.current === it) this.current = null;
  }
  clearZone(zoneId) {
    for (const it of [...this.items]) if (it.zone === zoneId) this.items.delete(it);
  }

  update(dt) {
    const g = this.game;
    const p = g.player;
    if (p.mode === 'dead' || p.mode === 'hidden' || p.cine || !g.input.enabled) {
      this.setCurrent(null);
      return;
    }
    const cam = g.scene.camera;
    const origin = cam.position;
    cam.getWorldDirection(this._dir);
    // кандидаты рядом
    const cands = [];
    for (const it of this.items) {
      const o = it.object3D;
      if (!o || !it.alive && it.alive !== undefined) continue;
      o.getWorldPosition(this._p);
      if (this._p.distanceToSquared(origin) > 16) continue;
      cands.push(it);
    }
    let best = null, bestD = Infinity;
    if (cands.length) {
      this.ray.set(origin, this._dir);
      for (const it of cands) {
        const hits = this.ray.intersectObject(it.object3D, true);
        const h = hits.find((x) => x.object.visible !== false || x.object.material?.visible === false);
        if (!h) continue;
        if (h.distance > (it.range || 2.2)) continue;
        if (h.distance < bestD) {
          best = it;
          bestD = h.distance;
        }
      }
      if (best) {
        // стена между игроком и объектом?
        const wall = g.physics.raycast(origin.x, origin.y, origin.z, this._dir.x, this._dir.y, this._dir.z, bestD, (c) => c.kind !== 'rail' && !c.isDoorOpen && !c.door && !c.hide && c.kind !== 'glass_ok');
        if (wall && wall.dist < bestD - 0.25) best = null;
      }
    }
    const prompt = best ? best.getPrompt() : null;
    this.setCurrent(prompt ? best : null, prompt);
    if (!this.current) return;
    const holdTime = this.current.hold || 0;
    if (holdTime > 0) {
      if (g.input.isDown('interact')) {
        this.holdT += dt;
        g.ui.setHoldProgress(this.holdT / holdTime);
        if (this.holdT >= holdTime) {
          this.holdT = 0;
          g.ui.setHoldProgress(0);
          this.fire(this.current);
        }
      } else if (this.holdT > 0) {
        this.holdT = 0;
        g.ui.setHoldProgress(0);
      }
    } else if (g.input.pressed('interact')) this.fire(this.current);
    if (g.input.pressed('alt') && this.current.alt) this.current.alt();
  }

  fire(it) {
    // рука тянется к предмету (короткая анимация)
    try {
      this.game.body?.reach?.(it.root?.getWorldPosition?.(new (this.game.player.pos.constructor)()));
    } catch {
      /* без анимации */
    }
    try {
      it.interact();
    } catch (e) {
      console.error('[Interaction] ошибка действия', e);
    }
  }

  setCurrent(it, prompt) {
    if (it !== this.current) {
      this.holdT = 0;
      this.game.ui.setHoldProgress(0);
    }
    this.current = it;
    const key = this.game.input.keyLabel('interact');
    this.game.ui.setPrompt(it ? `[${key}] ${prompt}${it.hold && (!it.opts?.enabled || it.opts.enabled(this.game)) ? ` (${this.game.t('hud.hold')})` : ''}` : null);
  }
}
