// PANIC DELIVERY - shared helpers, input and colour utilities.
// Everything hangs off one global namespace so the game runs from file:// with plain <script> tags.
window.PD = window.PD || {};

(function (PD) {
  PD.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  PD.lerp = (a, b, t) => a + (b - a) * t;
  PD.rand = (a, b) => a + Math.random() * (b - a);
  PD.randInt = (a, b) => Math.floor(PD.rand(a, b + 1));
  PD.pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  PD.dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  PD.shuffle = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };
  // Deterministic hash for per-tile decoration so the town looks the same every frame.
  PD.hash = (x, y, s = 0) => {
    let h = (x * 374761393 + y * 668265263 + s * 2246822519) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };

  // Colour helpers: shade('#ff8800', 0.2) lightens, negative darkens.
  PD.shade = (hex, amt) => {
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    const t = amt < 0 ? 0 : 255, p = Math.abs(amt);
    r = Math.round((t - r) * p + r);
    g = Math.round((t - g) * p + g);
    b = Math.round((t - b) * p + b);
    return `rgb(${r},${g},${b})`;
  };

  // Keyboard input with "pressed this frame" tracking.
  const Input = {
    keys: Object.create(null),
    pressed: Object.create(null),
    init() {
      const block = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);
      // Typing in a text box (nickname) must not move the courier or trigger shortcuts.
      const typing = (e) => e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
      window.addEventListener('keydown', (e) => {
        if (typing(e)) return;
        if (block.has(e.code)) e.preventDefault();
        if (!e.repeat) this.pressed[e.code] = true;
        this.keys[e.code] = true;
      });
      window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });
      window.addEventListener('blur', () => { this.keys = Object.create(null); });
    },
    down(...codes) { return codes.some((c) => this.keys[c]); },
    hit(...codes) { return codes.some((c) => this.pressed[c]); },
    endFrame() { this.pressed = Object.create(null); },
    axis() {
      let x = 0, y = 0;
      if (this.down('KeyA', 'ArrowLeft')) x -= 1;
      if (this.down('KeyD', 'ArrowRight')) x += 1;
      if (this.down('KeyW', 'ArrowUp')) y -= 1;
      if (this.down('KeyS', 'ArrowDown')) y += 1;
      const l = Math.hypot(x, y);
      return l ? { x: x / l, y: y / l } : { x: 0, y: 0 };
    },
  };
  PD.Input = Input;
})(window.PD);
