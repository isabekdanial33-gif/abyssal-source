// Катсцены: управляемая камера, кадры с текстом, полосы кино, пропуск пробелом.
// Камера ставится напрямую (игрок в режиме cine), мир продолжает жить (свет, звук, частицы).
import * as THREE from 'three';

const ease = (k) => k * k * (3 - 2 * k);

export class Cutscenes {
  constructor(game) {
    this.game = game;
    this.active = null;
    this.text = document.createElement('div');
    this.text.className = 'cinetext';
    this.skipHint = document.createElement('div');
    this.skipHint.className = 'cineskip';
    this.skipHint.textContent = 'ПРОБЕЛ — пропустить';
    this.black = document.createElement('div');
    this.black.className = 'cineblack';
    const root = document.getElementById('ui-root') || document.body;
    root.append(this.black, this.text, this.skipHint);
    window.addEventListener('keydown', (e) => {
      if (this.active && (e.code === 'Space' || e.code === 'Enter')) {
        e.preventDefault();
        this.active.skip = true;
      }
    });
  }

  /** Показать строки текста (по центру или внизу). */
  showText(lines, opts = {}) {
    this.text.className = 'cinetext ' + (opts.pos || 'center') + (opts.big ? ' big' : '');
    this.text.innerHTML = lines.map((l) => `<div>${l}</div>`).join('');
    this.text.style.opacity = 1;
  }
  hideText() {
    this.text.style.opacity = 0;
  }
  setBlack(v, dur = 1) {
    this.black.style.transition = `opacity ${dur}s`;
    this.black.style.opacity = v;
  }

  /**
   * Проиграть сцену. shots: [{ dur, cam(t, k) -> {pos, look} | null, enter(), text, textAt, textOut, black }]
   * Возвращает промис; при пропуске — сразу завершает (onSkip).
   */
  play(shots, opts = {}) {
    const g = this.game;
    const p = g.player;
    return new Promise((resolve) => {
      const S = (this.active = { skip: false });
      g.ui.showHUD(false);
      g.ui.setLetterbox(true);
      document.body.classList.add('cine-on');
      this.skipHint.style.opacity = opts.skippable === false ? 0 : 0.5;
      const cam = g.scene.camera;
      let i = -1, t = 0, shot = null;
      const next = () => {
        i++;
        t = 0;
        shot = shots[i];
        this.hideText();
        if (shot) shot.enter?.();
      };
      next();
      const look = new THREE.PerspectiveCamera(); // камера: lookAt направляет -Z на цель
      p.cine = (dt) => {
        if (S.skip) {
          finish(true);
          return;
        }
        if (!shot) return finish(false);
        t += dt;
        const k = Math.min(1, t / shot.dur);
        if (shot.cam) {
          const c = shot.cam(t, ease(k));
          if (c) {
            cam.position.copy(c.pos);
            look.position.copy(c.pos);
            look.lookAt(c.look);
            cam.quaternion.copy(look.quaternion);
            if (c.roll) cam.rotateZ(c.roll);
          }
        }
        if (shot.text && t >= (shot.textAt ?? 0.4) && !shot._shown) {
          shot._shown = true;
          this.showText(shot.text, shot.textOpts || {});
        }
        if (shot.text && shot._shown && t >= (shot.textOut ?? shot.dur - 0.6) && !shot._hid) {
          shot._hid = true;
          this.hideText();
        }
        shot.update?.(t, dt);
        if (t >= shot.dur) next();
      };
      const finish = (skipped) => {
        if (this.active !== S) return;
        this.active = null;
        p.cine = null;
        this.hideText();
        this.skipHint.style.opacity = 0;
        g.ui.setLetterbox(false);
        document.body.classList.remove('cine-on');
        g.ui.showHUD(true);
        if (skipped) opts.onSkip?.();
        resolve(skipped);
      };
    });
  }
}
