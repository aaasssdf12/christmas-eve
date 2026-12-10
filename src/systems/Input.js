export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.mouseButtons = new Set();
    this.locked = false;
    this.enabled = false;
    this.ignoreNextUnlock = false;
    this.onKeyDown = null;
    this.onPrimary = null;
    this.onSecondary = null;
    this.onLockChange = null;
    this.onWheel = null;
    this.onMouseMove = null;
    this.onWindowBlur = null;
    this.bind();
  }

  bind() {
    window.addEventListener('keydown', (event) => {
      if (event.code === 'Tab' || event.code === 'Space' || event.code.startsWith('Arrow')) {
        if (this.locked || this.enabled) event.preventDefault();
      }
      if (event.repeat) return;
      this.keys.add(event.code);
      this.pressed.add(event.code);
      this.onKeyDown?.(event.code, event);
    });
    window.addEventListener('keyup', (event) => {
      this.keys.delete(event.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseButtons.clear();
      this.onWindowBlur?.();
    });
    document.addEventListener('mousemove', (event) => {
      if (!this.locked || !this.enabled) return;
      this.mouseDX += event.movementX || 0;
      this.mouseDY += event.movementY || 0;
      this.onMouseMove?.(event.movementX || 0, event.movementY || 0);
    });
    document.addEventListener('mousedown', (event) => {
      if (!this.locked || !this.enabled) return;
      this.mouseButtons.add(event.button);
      if (event.button === 0) this.onPrimary?.(event);
      if (event.button === 2) this.onSecondary?.(event);
    });
    document.addEventListener('mouseup', (event) => {
      this.mouseButtons.delete(event.button);
    });
    document.addEventListener('contextmenu', (event) => {
      if (this.locked) event.preventDefault();
    });
    document.addEventListener('wheel', (event) => {
      if (!this.enabled) return;
      this.onWheel?.(Math.sign(event.deltaY));
    }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      const wasLocked = this.locked;
      this.locked = document.pointerLockElement === this.canvas;
      if (!this.locked) {
        this.mouseDX = 0;
        this.mouseDY = 0;
      }
      if (wasLocked && !this.locked) {
        if (this.ignoreNextUnlock) {
          this.ignoreNextUnlock = false;
        } else {
          this.onLockChange?.(false);
        }
      } else if (!wasLocked && this.locked) {
        this.onLockChange?.(true);
      }
    });
    document.addEventListener('pointerlockerror', () => {
      this.locked = false;
      this.onLockChange?.(false);
    });
  }

  async requestLock() {
    if (this.locked) return true;
    try {
      const result = this.canvas.requestPointerLock({ unadjustedMovement: false });
      if (result && typeof result.then === 'function') {
        await result;
      }
      return true;
    } catch (error) {
      return false;
    }
  }

  exitLock(intentional = false) {
    if (!this.locked) return;
    if (intentional) this.ignoreNextUnlock = true;
    document.exitPointerLock?.();
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (!enabled) {
      this.keys.clear();
      this.mouseButtons.clear();
    }
  }

  isDown(code) {
    return this.keys.has(code);
  }

  isMouseDown(button = 0) {
    return this.mouseButtons.has(button);
  }

  wasPressed(code) {
    return this.pressed.has(code);
  }

  consumeMouseDelta() {
    const delta = { x: this.mouseDX, y: this.mouseDY };
    this.mouseDX = 0;
    this.mouseDY = 0;
    return delta;
  }

  endFrame() {
    this.pressed.clear();
  }

  getMovementAxis() {
    let forward = 0;
    let right = 0;
    if (this.isDown('KeyW')) forward += 1;
    if (this.isDown('KeyS')) forward -= 1;
    if (this.isDown('KeyD')) right += 1;
    if (this.isDown('KeyA')) right -= 1;
    return { forward, right };
  }
}
