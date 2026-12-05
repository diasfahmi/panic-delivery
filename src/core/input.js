// Unified input: keyboard + on-screen touch controls feed the same driving state and actions.
const KEYMAP = {
  throttle: ['KeyW', 'ArrowUp'], brake: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  handbrake: ['Space'], boost: ['ShiftLeft', 'ShiftRight'],
};
const ACTIONS = {
  KeyE: 'interact', KeyM: 'map', Escape: 'pause', KeyP: 'pause', KeyH: 'horn', F3: 'stats', Enter: 'confirm', NumpadEnter: 'confirm', Tab: 'track',
  Digit1: 'choice1', Digit2: 'choice2', Digit3: 'choice3', Digit4: 'choice4', Numpad1: 'choice1', Numpad2: 'choice2', Numpad3: 'choice3', Numpad4: 'choice4',
};
const BLOCK_DEFAULT = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'F3']);

export class Input {
  constructor() {
    this.keys = new Set();
    this.pressed = [];
    this.touch = { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false };
    this.override = null; // tests / debugging can force a driving state
    this.lastDevice = 'keyboard';
    this.captureTab = false; // true while driving: Tab cycles the delivery target instead of focus
  }

  attach(target = window) {
    const typing = (e) => e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range';
    target.addEventListener('keydown', (e) => {
      if (typing(e)) return;
      if (BLOCK_DEFAULT.has(e.code) || (e.code === 'Tab' && this.captureTab)) e.preventDefault();
      if (e.code === 'Tab' && !this.captureTab) return; // menus: Tab moves focus as usual
      this.lastDevice = 'keyboard'; this.keySeen = true;
      if (!e.repeat && ACTIONS[e.code]) this.pressed.push(ACTIONS[e.code]);
      this.keys.add(e.code);
    });
    target.addEventListener('keyup', (e) => this.keys.delete(e.code));
    target.addEventListener('blur', () => this.keys.clear());
    return this;
  }

  /** Queue an action from a button (touch UI, menus). */
  fire(action) { this.pressed.push(action); }

  /** Returns and clears the edge-triggered actions since the last call. */
  takeActions() { const a = this.pressed; this.pressed = []; return a; }

  // Reset in place: the touch controls keep a reference to this.touch.
  clear() { this.keys.clear(); Object.assign(this.touch, { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false }); }

  /** Driving state for this frame. */
  state() {
    if (this.override) return { throttle: 0, steer: 0, handbrake: false, boost: false, ...this.override };
    const k = (name) => KEYMAP[name].some((c) => this.keys.has(c));
    const t = this.touch;
    const throttle = Math.max(k('throttle') ? 1 : 0, t.throttle) - Math.max(k('brake') ? 1 : 0, t.brake);
    let steer = (k('right') ? 1 : 0) - (k('left') ? 1 : 0);
    if (Math.abs(t.steer) > Math.abs(steer)) steer = t.steer;
    return { throttle, steer, handbrake: k('handbrake') || t.handbrake, boost: k('boost') || t.boost };
  }
}
