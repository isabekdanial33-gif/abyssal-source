// Ввод: клавиатура/мышь, переназначаемые действия, Pointer Lock.

export const DEFAULT_BINDINGS = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  run: ['ShiftLeft', 'ShiftRight'],
  crouch: ['ControlLeft', 'KeyC'],
  jump: ['Space'],
  interact: ['KeyE'],
  flashlight: ['KeyF'],
  drop: ['KeyG'],
  inventory: ['Tab', 'KeyI'],
  journal: ['KeyJ'],
  leanLeft: ['KeyQ'],
  leanRight: ['KeyR'],
  thirdPerson: ['KeyV'],
  battery: ['KeyB'],
  use: ['Mouse0'],
  alt: ['Mouse2']
};

export const ACTION_LABELS = {
  forward: 'act.forward', back: 'act.back', left: 'act.left', right: 'act.right',
  run: 'act.run', crouch: 'act.crouch', jump: 'act.jump', interact: 'act.interact',
  flashlight: 'act.flashlight', drop: 'act.drop', inventory: 'act.inventory', journal: 'act.journal',
  leanLeft: 'act.leanLeft', leanRight: 'act.leanRight', thirdPerson: 'act.third', battery: 'act.battery',
  use: 'act.use', alt: 'act.alt'
};

export function codeLabel(code) {
  if (!code) return '—';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  const map = {
    Mouse0: 'ЛКМ', Mouse1: 'СКМ', Mouse2: 'ПКМ', Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'R-Shift',
    ControlLeft: 'Ctrl', ControlRight: 'R-Ctrl', Tab: 'Tab', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←',
    ArrowRight: '→', AltLeft: 'Alt', Escape: 'Esc', Enter: 'Enter', Backquote: '`'
  };
  return map[code] || code;
}

export class Input {
  constructor(canvas, events) {
    this.canvas = canvas;
    this.events = events;
    this.bindings = structuredClone(DEFAULT_BINDINGS);
    this.down = new Set();
    this.pressedFrame = new Set();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
    this.locked = false;
    this.enabled = true; // игровое управление (выключается в меню)
    this.captureCb = null; // режим переназначения клавиши
    this.anyKeyCbs = [];

    window.addEventListener('keydown', (e) => this._onKeyDown(e), { capture: true });
    window.addEventListener('keyup', (e) => this._onKeyUp(e));
    window.addEventListener('blur', () => {
      this.down.clear();
      this.events.emit('window:blur');
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.down.clear();
        this.events.emit('window:hidden');
      }
    });
    window.addEventListener('mousedown', (e) => this._onMouse(e, true));
    window.addEventListener('mouseup', (e) => this._onMouse(e, false));
    window.addEventListener('contextmenu', (e) => {
      if (this.locked) e.preventDefault();
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      // Защита от редких скачков movementX в некоторых браузерах при захвате.
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
    });
    window.addEventListener('wheel', (e) => {
      this.wheel += Math.sign(e.deltaY);
    }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === this.canvas;
      if (was && !this.locked) this.events.emit('pointerlock:lost');
      if (!was && this.locked) this.events.emit('pointerlock:gained');
    });
    document.addEventListener('pointerlockerror', () => {
      this.events.emit('pointerlock:error');
    });
  }

  setBindings(b) {
    this.bindings = structuredClone(DEFAULT_BINDINGS);
    if (b) for (const k of Object.keys(this.bindings)) if (Array.isArray(b[k])) this.bindings[k] = b[k].slice(0, 2);
  }

  requestLock() {
    if (this.locked) return;
    try {
      const p = this.canvas.requestPointerLock({ unadjustedMovement: false });
      if (p && p.catch) p.catch(() => this.events.emit('pointerlock:error'));
    } catch (e) {
      this.events.emit('pointerlock:error');
    }
  }
  releaseLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  onAnyKey(cb) {
    this.anyKeyCbs.push(cb);
  }

  captureNext(cb) {
    this.captureCb = cb;
  }

  _onKeyDown(e) {
    if (this.captureCb) {
      e.preventDefault();
      e.stopPropagation();
      const cb = this.captureCb;
      this.captureCb = null;
      cb(e.code === 'Escape' ? null : e.code);
      return;
    }
    if (this.anyKeyCbs.length) {
      const cbs = this.anyKeyCbs;
      this.anyKeyCbs = [];
      cbs.forEach((c) => c(e.code));
    }
    // Не даём браузеру съесть игровые клавиши.
    if (e.code === 'F5' || e.code === 'F9' || e.code === 'Tab' || e.code === 'Space' || (this.locked && (e.ctrlKey || e.code.startsWith('Arrow')))) {
      if (!(e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT'))) e.preventDefault();
    }
    if (e.repeat) return;
    if (!this.down.has(e.code)) this.pressedFrame.add(e.code);
    this.down.add(e.code);
    this.events.emit('key', e.code, e);
  }
  _onKeyUp(e) {
    this.down.delete(e.code);
  }
  _onMouse(e, isDown) {
    const code = 'Mouse' + e.button;
    if (this.captureCb && isDown) {
      e.preventDefault();
      const cb = this.captureCb;
      this.captureCb = null;
      cb(code);
      return;
    }
    if (this.anyKeyCbs.length && isDown) {
      const cbs = this.anyKeyCbs;
      this.anyKeyCbs = [];
      cbs.forEach((c) => c(code));
    }
    // клик, которым захватывают мышь (или по окну без захвата), не должен срабатывать в игре — например, щёлкать фонарём
    if (isDown && !this.locked) return;
    if (isDown) {
      if (!this.down.has(code)) this.pressedFrame.add(code);
      this.down.add(code);
    } else this.down.delete(code);
  }

  isDown(action) {
    if (!this.enabled) return false;
    const codes = this.bindings[action];
    if (!codes) return false;
    for (const c of codes) if (c && this.down.has(c)) return true;
    return false;
  }
  pressed(action) {
    if (!this.enabled) return false;
    const codes = this.bindings[action];
    if (!codes) return false;
    for (const c of codes) if (c && this.pressedFrame.has(c)) return true;
    return false;
  }
  /** Нажатие с проверкой без учёта enabled — для UI. */
  rawPressed(action) {
    const codes = this.bindings[action];
    if (!codes) return false;
    return codes.some((c) => c && this.pressedFrame.has(c));
  }
  consumeMouse() {
    const r = [this.mouseDX, this.mouseDY];
    this.mouseDX = 0;
    this.mouseDY = 0;
    return r;
  }
  endFrame() {
    this.pressedFrame.clear();
    this.wheel = 0;
  }
  keyLabel(action) {
    return codeLabel(this.bindings[action]?.[0]);
  }
}
