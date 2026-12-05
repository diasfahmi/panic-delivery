// All shop signs / gang names / labels are drawn once into a single canvas texture (one material,
// one draw call for every sign in town).
import * as THREE from 'three';

const W = 1024, H = 1024, CW = 256, CH = 40;

export class SignAtlas {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = W; this.canvas.height = H;
    this.ctx = this.canvas.getContext('2d');
    this.cells = new Map();
    this.next = 0;
  }

  /** Returns UV rect {u0,v0,u1,v1} for a sign; identical (text, style) pairs share a cell. */
  get(text, bg = '#fff7e8', fg = '#2b2140') {
    const key = `${text}|${bg}|${fg}`;
    if (this.cells.has(key)) return this.cells.get(key);
    const cols = W / CW, i = this.next++;
    const cx = (i % cols) * CW, cy = Math.floor(i / cols) * CH;
    if (cy + CH > H) return this.cells.values().next().value; // atlas full: reuse a cell rather than crash
    const g = this.ctx;
    g.fillStyle = bg; g.fillRect(cx, cy, CW, CH);
    g.strokeStyle = fg; g.lineWidth = 3; g.strokeRect(cx + 2, cy + 2, CW - 4, CH - 4);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    let size = 26;
    do { g.font = `900 ${size}px "Trebuchet MS", "Arial Black", sans-serif`; size--; } while (g.measureText(text).width > CW - 16 && size > 10);
    g.fillText(text, cx + CW / 2, cy + CH / 2 + 1);
    const uv = { u0: cx / W, v0: 1 - (cy + CH) / H, u1: (cx + CW) / W, v1: 1 - cy / H, aspect: CW / CH };
    this.cells.set(key, uv);
    return uv;
  }

  texture() {
    const t = new THREE.CanvasTexture(this.canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
}

/** Collects textured sign quads. */
export class SignBuilder {
  constructor(atlas) { this.atlas = atlas; this.p = []; this.uv = []; this.n = []; }
  /**
   * A sign quad centred at (x, y, z), facing direction (fx, fz), width w (height from the atlas aspect unless h given).
   */
  add(text, x, y, z, fx, fz, w, opts = {}) {
    const uv = this.atlas.get(text, opts.bg, opts.fg);
    const h = opts.h || w / uv.aspect;
    const rx = fz, rz = -fx; // right vector when looking at the sign's front
    const off = 0.03;
    const cx = x + fx * off, cz = z + fz * off;
    const A = [cx - rx * w / 2, y - h / 2, cz - rz * w / 2], B = [cx + rx * w / 2, y - h / 2, cz + rz * w / 2];
    const C = [cx + rx * w / 2, y + h / 2, cz + rz * w / 2], D = [cx - rx * w / 2, y + h / 2, cz - rz * w / 2];
    // Facing (fx, fz): when looking at it, A is bottom-left.
    for (const [v, u, vv] of [[A, uv.u0, uv.v0], [B, uv.u1, uv.v0], [C, uv.u1, uv.v1], [A, uv.u0, uv.v0], [C, uv.u1, uv.v1], [D, uv.u0, uv.v1]]) {
      this.p.push(...v); this.uv.push(u, vv); this.n.push(fx, 0, fz);
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.computeBoundingSphere();
    return g;
  }
}
