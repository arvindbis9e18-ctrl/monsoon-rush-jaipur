import { CONFIG } from './config.js';
import { clamp } from './utils.js';

/** Decide whether the touch HUD should be active on this device. */
export function detectTouchMode() {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('touch') === '1') return true;
    if (params.get('touch') === '0') return false;
  } catch (err) {
    /* ignore URL parsing issues */
  }
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const smallTouch =
    navigator.maxTouchPoints > 0 && Math.min(window.screen.width, window.screen.height) < 1024;
  return !!(coarse || smallTouch);
}

/**
 * Unified input: keyboard + mouse (pointer lock or drag fallback) and
 * touch controls (floating joystick, swipe aim, fire/jump/sprint/reload).
 */
export class Input {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.onPauseRequest = opts.onPauseRequest || null;
    this.onFirstAim = opts.onFirstAim || null;

    this.enabled = false;
    this.touchMode = this.detectTouch();

    this.keys = new Set();
    this.lookYaw = 0;
    this.lookPitch = 0;

    this.mouseFiring = false;
    this.mouseDragging = false;
    this.touchFire = new Set();
    this.sprintToggle = false;
    this.jumpQueued = false;
    this.reloadQueued = false;

    this.joyX = 0;
    this.joyY = 0;
    this.joy = { id: null, centerX: 0, centerY: 0, limit: 38 };
    this.lookPointers = new Map();
    this.touchAimScale = 1;
    try {
      const saved = parseFloat(window.localStorage.getItem('monsoon-rush-aim-scale'));
      if (Number.isFinite(saved)) this.touchAimScale = clamp(saved, 0.5, 1.8);
    } catch (err) {
      /* storage may be blocked in private mode */
    }

    this.dom = {};
    this.bind();
  }

  detectTouch() {
    return detectTouchMode();
  }

  setTouchMode(on) {
    this.touchMode = !!on;
    if (document.body) document.body.classList.toggle('touch-mode', this.touchMode);
  }

  getTouchAimScale() {
    return this.touchAimScale;
  }

  setTouchAimScale(value) {
    const v = clamp(Number(value) || 1, 0.5, 1.8);
    this.touchAimScale = v;
    try {
      window.localStorage.setItem('monsoon-rush-aim-scale', String(v));
    } catch (err) {
      /* storage may be blocked in private mode */
    }
  }

  bindTouch(elements) {
    this.dom = elements;
    const { moveZone, joystickBase, joystickKnob, fireBtn, jumpBtn, sprintBtn, reloadBtn } = elements;

    const resetJoystick = () => {
      this.joy.id = null;
      this.joyX = 0;
      this.joyY = 0;
      if (joystickKnob) joystickKnob.style.transform = 'translate(0px, 0px)';
      if (joystickBase) {
        joystickBase.classList.remove('active', 'floating');
        joystickBase.style.left = '';
        joystickBase.style.top = '';
        joystickBase.style.bottom = '';
      }
    };
    this.resetJoystick = resetJoystick;

    const updateJoystick = (clientX, clientY) => {
      const baseSize = joystickBase.offsetWidth || 128;
      const limit = baseSize * 0.34;
      let dx = clientX - this.joy.centerX;
      let dy = clientY - this.joy.centerY;
      const len = Math.hypot(dx, dy);
      if (len > limit) {
        dx = (dx / len) * limit;
        dy = (dy / len) * limit;
      }
      if (joystickKnob) joystickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
      const nx = dx / limit;
      const ny = dy / limit;
      const mag = Math.hypot(nx, ny);
      const dead = 0.12;
      if (mag < dead) {
        this.joyX = 0;
        this.joyY = 0;
      } else {
        const scaled = clamp((mag - dead) / (1 - dead), 0, 1);
        this.joyX = (nx / mag) * scaled;
        this.joyY = (-ny / mag) * scaled;
      }
    };

    if (moveZone) {
      moveZone.addEventListener('pointerdown', (e) => {
        if (!this.enabled || this.joy.id !== null) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        e.preventDefault();
        try {
          moveZone.setPointerCapture(e.pointerId);
        } catch (err) {
          /* older browsers do not support pointer capture */
        }
        const rect = moveZone.getBoundingClientRect();
        const baseSize = joystickBase.offsetWidth || 128;
        const half = baseSize / 2;
        let cx = e.clientX - rect.left;
        let cy = e.clientY - rect.top;
        cx = clamp(cx, half + 8, Math.max(half + 8, rect.width - half - 8));
        cy = clamp(cy, half + 8, Math.max(half + 8, rect.height - half - 8));
        joystickBase.style.left = `${cx - half}px`;
        joystickBase.style.top = `${cy - half}px`;
        joystickBase.style.bottom = 'auto';
        joystickBase.classList.add('active', 'floating');
        this.joy.id = e.pointerId;
        this.joy.centerX = rect.left + cx;
        this.joy.centerY = rect.top + cy;
        this.joy.limit = baseSize * 0.34;
        updateJoystick(e.clientX, e.clientY);
        if (this.onFirstAim) this.onFirstAim();
      });
    }

    window.addEventListener('pointermove', (e) => {
      if (this.joy.id !== e.pointerId) return;
      updateJoystick(e.clientX, e.clientY);
    });

    const endJoy = (e) => {
      if (this.joy.id !== e.pointerId) return;
      resetJoystick();
    };
    window.addEventListener('pointerup', endJoy);
    window.addEventListener('pointercancel', endJoy);
    window.addEventListener('blur', () => {
      if (this.joy.id !== null) resetJoystick();
    });

    const isActive = (e) => this.enabled && this.touchMode;

    if (fireBtn) {
      fireBtn.addEventListener('pointerdown', (e) => {
        if (!isActive(e)) return;
        e.preventDefault();
        try {
          fireBtn.setPointerCapture(e.pointerId);
        } catch (err) {
          /* pointer capture is optional */
        }
        this.touchFire.add(e.pointerId);
        fireBtn.classList.add('pressed');
        this.unlockAudioHint();
      });
    }
    const endFire = (e) => {
      if (this.touchFire.delete(e.pointerId) && fireBtn && this.touchFire.size === 0) {
        fireBtn.classList.remove('pressed');
      }
    };
    window.addEventListener('pointerup', endFire);
    window.addEventListener('pointercancel', endFire);

    if (jumpBtn) {
      jumpBtn.addEventListener('pointerdown', (e) => {
        if (!isActive(e)) return;
        e.preventDefault();
        this.jumpQueued = true;
        jumpBtn.classList.add('pressed');
        setTimeout(() => jumpBtn.classList.remove('pressed'), 130);
      });
    }

    if (sprintBtn) {
      sprintBtn.addEventListener('pointerdown', (e) => {
        if (!isActive(e)) return;
        e.preventDefault();
        this.sprintToggle = !this.sprintToggle;
        sprintBtn.classList.toggle('active', this.sprintToggle);
        sprintBtn.setAttribute('aria-pressed', String(this.sprintToggle));
      });
    }

    if (reloadBtn) {
      reloadBtn.addEventListener('pointerdown', (e) => {
        if (!isActive(e)) return;
        e.preventDefault();
        this.reloadQueued = true;
        reloadBtn.classList.add('pressed');
        setTimeout(() => reloadBtn.classList.remove('pressed'), 150);
      });
    }
  }

  unlockAudioHint() {
    // Reserved for optional first-use feedback.
  }

  bind() {
    window.addEventListener('keydown', (e) => {
      const code = e.code;
      const tracked = [
        'KeyW',
        'KeyA',
        'KeyS',
        'KeyD',
        'ArrowUp',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
        'ShiftLeft',
        'ShiftRight',
        'Space',
        'KeyR',
      ];
      if (tracked.includes(code) && this.enabled) e.preventDefault();
      if (!this.enabled) return;
      if (e.repeat) return;
      this.keys.add(code);
      if (code === 'Space') this.jumpQueued = true;
      if (code === 'KeyR') this.reloadQueued = true;
      if (code === 'Escape' && !this.touchMode && this.onPauseRequest) this.onPauseRequest();
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseFiring = false;
      this.mouseDragging = false;
      this.touchFire.clear();
      this.lookPointers.clear();
      if (this.joy.id !== null && this.resetJoystick) this.resetJoystick();
      if (this.dom.fireBtn) this.dom.fireBtn.classList.remove('pressed');
    });

    // Mouse look.
    window.addEventListener('mousemove', (e) => {
      if (!this.enabled || this.touchMode) return;
      const locked = document.pointerLockElement === this.canvas;
      if (locked) {
        this.applyLook(e.movementX || 0, e.movementY || 0, CONFIG.CAMERA.mouseSensitivity);
      } else if (this.mouseDragging) {
        this.applyLook(e.movementX || 0, e.movementY || 0, CONFIG.CAMERA.mouseSensitivity * 1.15);
      }
    });

    window.addEventListener('mousedown', (e) => {
      if (!this.enabled || this.touchMode) return;
      if (e.target && e.target.closest && e.target.closest('button')) return;
      if (e.button === 0) {
        this.mouseFiring = true;
        this.mouseDragging = true;
      }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        this.mouseFiring = false;
        this.mouseDragging = false;
      }
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // Touch look: any touch on the canvas that is not the joystick / buttons.
    this.canvas.addEventListener(
      'pointerdown',
      (e) => {
        if (!this.enabled || e.pointerType === 'mouse') return;
        this.lookPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.onFirstAim) this.onFirstAim();
        e.preventDefault();
      },
      { passive: false }
    );

    window.addEventListener('pointermove', (e) => {
      if (!this.enabled) return;
      const p = this.lookPointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (e.pointerType === 'mouse') return;
      this.applyLook(dx, dy, CONFIG.CAMERA.touchSensitivity * this.touchAimScale);
    });

    const endLook = (e) => {
      this.lookPointers.delete(e.pointerId);
    };
    window.addEventListener('pointerup', endLook);
    window.addEventListener('pointercancel', endLook);

    this.canvas.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  }

  applyLook(dx, dy, sens) {
    const C = CONFIG.CAMERA;
    this.lookYaw -= dx * sens;
    this.lookPitch -= dy * sens;
  }

  setEnabled(on) {
    this.enabled = on;
    if (!on) this.clear();
  }

  clear() {
    this.keys.clear();
    this.mouseFiring = false;
    this.mouseDragging = false;
    this.touchFire.clear();
    this.lookPointers.clear();
    this.jumpQueued = false;
    this.reloadQueued = false;
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.sprintToggle = false;
    this.joyX = 0;
    this.joyY = 0;
    if (this.resetJoystick) this.resetJoystick();
    if (this.dom.fireBtn) this.dom.fireBtn.classList.remove('pressed');
    if (this.dom.sprintBtn) {
      this.dom.sprintBtn.classList.remove('active');
      this.dom.sprintBtn.setAttribute('aria-pressed', 'false');
    }
  }

  get sprinting() {
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.sprintToggle;
  }

  get firing() {
    return this.mouseFiring || this.touchFire.size > 0;
  }

  getMove() {
    let x = 0;
    let y = 0;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y -= 1;
    x += this.joyX;
    y += this.joyY;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  consumeLook() {
    const out = { yaw: this.lookYaw, pitch: this.lookPitch };
    this.lookYaw = 0;
    this.lookPitch = 0;
    return out;
  }

  consumeJump() {
    if (!this.jumpQueued) return false;
    this.jumpQueued = false;
    return true;
  }

  consumeReload() {
    if (!this.reloadQueued) return false;
    this.reloadQueued = false;
    return true;
  }
}
