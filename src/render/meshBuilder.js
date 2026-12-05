// Accumulates flat-shaded, vertex-coloured triangles and turns them into one BufferGeometry.
// The whole static city is built from these (merged per chunk), so it renders in a handful of draw
// calls: the main mobile-performance lever.
import * as THREE from 'three';

const _c = new THREE.Color();

export class MeshBuilder {
  constructor() { this.p = []; this.n = []; this.c = []; this.uv = null; }

  get triangles() { return this.p.length / 9; }

  /** Triangle a, b, c ([x,y,z]) counter-clockwise seen from the front. color: hex or THREE.Color. */
  tri(a, b, c, color, shade = 1) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    _c.set(color); if (shade !== 1) _c.multiplyScalar(shade);
    for (const v of [a, b, c]) { this.p.push(v[0], v[1], v[2]); this.n.push(nx, ny, nz); this.c.push(_c.r, _c.g, _c.b); }
  }
  quad(a, b, c, d, color, shade = 1) { this.tri(a, b, c, color, shade); this.tri(a, c, d, color, shade); }
  /** Both sides (flags, tarps). */
  quad2(a, b, c, d, color) { this.quad(a, b, c, d, color); this.quad(a, d, c, b, color, 0.85); }

  /**
   * Box with its base at y0. (cx, cz) = centre, rotY around the centre. opts: { top, bottom: false, sides: [n,s,e,w] colors }.
   */
  box(cx, y0, cz, sx, sy, sz, color, rotY = 0, opts = {}) {
    const hx = sx / 2, hz = sz / 2, y1 = y0 + sy;
    const cs = Math.cos(rotY), sn = Math.sin(rotY);
    const P = (x, y, z) => [cx + x * cs + z * sn, y, cz - x * sn + z * cs];
    const a = P(-hx, y0, -hz), b = P(hx, y0, -hz), c = P(hx, y0, hz), d = P(-hx, y0, hz);
    const e = P(-hx, y1, -hz), f = P(hx, y1, -hz), g = P(hx, y1, hz), h = P(-hx, y1, hz);
    const side = opts.sides || [];
    this.quad(h, g, f, e, opts.top ?? color, 1);           // top
    this.quad(d, c, g, h, side[1] ?? color, 0.94);         // +z (south)
    this.quad(b, a, e, f, side[0] ?? color, 0.94);         // -z (north)
    this.quad(c, b, f, g, side[2] ?? color, 0.86);         // +x (east)
    this.quad(a, d, h, e, side[3] ?? color, 0.86);         // -x (west)
    if (opts.bottom) this.quad(a, b, c, d, color, 0.6);
  }

  /** Gable roof over a w x d footprint (ridge along the longer side unless alongX given). */
  gable(cx, y0, cz, w, d, h, color, alongX = w >= d, over = 0.35) {
    const hx = w / 2 + over, hz = d / 2 + over, y1 = y0 + h;
    if (alongX) {
      const A = [cx - hx, y0, cz - hz], B = [cx + hx, y0, cz - hz], C = [cx + hx, y0, cz + hz], D = [cx - hx, y0, cz + hz];
      const E = [cx - hx, y1, cz], F = [cx + hx, y1, cz];
      this.quad(A, E, F, B, color, 0.95); this.quad(C, F, E, D, color, 1.05);
      this.tri(D, E, A, color, 0.8); this.tri(B, F, C, color, 0.8);
      this.quad(A, B, C, D, color, 0.5); // underside of the overhang
    } else {
      const A = [cx - hx, y0, cz - hz], B = [cx + hx, y0, cz - hz], C = [cx + hx, y0, cz + hz], D = [cx - hx, y0, cz + hz];
      const E = [cx, y1, cz - hz], F = [cx, y1, cz + hz];
      this.quad(D, F, E, A, color, 0.95); this.quad(B, E, F, C, color, 1.05);
      this.tri(A, E, B, color, 0.8); this.tri(C, F, D, color, 0.8);
      this.quad(A, B, C, D, color, 0.5);
    }
  }

  /** Vertical cylinder / cone (r1 = top radius). */
  cyl(cx, y0, cz, r0, r1, h, color, seg = 8) {
    const y1 = y0 + h;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const p0 = [cx + Math.cos(a0) * r0, y0, cz + Math.sin(a0) * r0], p1 = [cx + Math.cos(a1) * r0, y0, cz + Math.sin(a1) * r0];
      const q0 = [cx + Math.cos(a0) * r1, y1, cz + Math.sin(a0) * r1], q1 = [cx + Math.cos(a1) * r1, y1, cz + Math.sin(a1) * r1];
      const sh = 0.85 + 0.15 * Math.cos(a0 - 0.8);
      if (r1 > 0) this.quad(p0, q0, q1, p1, color, sh); else this.tri(p0, [cx, y1, cz], p1, color, sh);
      if (r1 > 0) this.tri([cx, y1, cz], q1, q0, color, 1);
    }
  }

  /** Low-poly blob (icosahedron-ish) for tree crowns. */
  blob(cx, cy, cz, r, color, ry = r) {
    const t = (1 + Math.sqrt(5)) / 2;
    const V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]
      .map(([x, y, z]) => { const l = Math.hypot(x, y, z); return [cx + (x / l) * r, cy + (y / l) * ry, cz + (z / l) * r]; });
    const F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
      [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    for (const [i, j, k] of F) this.tri(V[i], V[j], V[k], color, 0.88 + 0.12 * ((i + j + k) % 3) / 2);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere();
    return g;
  }
}

/** Routes geometry into square chunks (by the position you give) so the GPU can skip off-screen chunks. */
export class ChunkedBuilder {
  constructor(size, chunk) {
    this.chunk = chunk; this.n = Math.ceil(size / chunk);
    this.b = Array.from({ length: this.n * this.n }, () => new MeshBuilder());
  }
  at(x, z) {
    const c = Math.max(0, Math.min(this.n - 1, Math.floor(x / this.chunk)));
    const r = Math.max(0, Math.min(this.n - 1, Math.floor(z / this.chunk)));
    return this.b[r * this.n + c];
  }
  meshes(material) {
    return this.b.filter((b) => b.p.length).map((b) => new THREE.Mesh(b.build(), material));
  }
}
