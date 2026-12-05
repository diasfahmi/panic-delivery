// Static collision world: axis-aligned boxes on the XZ plane (with a height), bucketed in a grid.
// Pure JS, no Three.js. Used by vehicle physics and the camera.
export class CollisionWorld {
  constructor(boxes, size, cell = 8) {
    this.boxes = boxes;
    this.cell = cell;
    this.n = Math.ceil(size / cell);
    this.grid = Array.from({ length: this.n * this.n }, () => []);
    boxes.forEach((b, i) => {
      const c0 = this._c(b.minX), c1 = this._c(b.maxX), r0 = this._c(b.minZ), r1 = this._c(b.maxZ);
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) this.grid[r * this.n + c].push(i);
    });
    this._stamp = new Uint32Array(boxes.length);
    this._tick = 0;
  }

  _c(v) { return Math.max(0, Math.min(this.n - 1, Math.floor(v / this.cell))); }

  /** Calls fn(box) once for every box whose bucket overlaps the given rectangle. */
  each(minX, minZ, maxX, maxZ, fn) {
    this._tick++;
    const c0 = this._c(minX), c1 = this._c(maxX), r0 = this._c(minZ), r1 = this._c(maxZ);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      for (const i of this.grid[r * this.n + c]) {
        if (this._stamp[i] === this._tick) continue;
        this._stamp[i] = this._tick;
        if (fn(this.boxes[i], i) === false) return;
      }
    }
  }

  /**
   * Push a circle out of all boxes. Returns contacts [{nx, nz, depth, box}] (normal points out of the box).
   * pos is mutated ({x, z}).
   */
  resolveCircle(pos, radius, iterations = 3) {
    const contacts = [];
    for (let it = 0; it < iterations; it++) {
      let moved = false;
      this.each(pos.x - radius, pos.z - radius, pos.x + radius, pos.z + radius, (b) => {
        const qx = Math.max(b.minX, Math.min(pos.x, b.maxX));
        const qz = Math.max(b.minZ, Math.min(pos.z, b.maxZ));
        let dx = pos.x - qx, dz = pos.z - qz;
        let d2 = dx * dx + dz * dz;
        if (d2 >= radius * radius) return;
        let nx, nz, depth;
        if (d2 > 1e-10) {
          const d = Math.sqrt(d2);
          nx = dx / d; nz = dz / d; depth = radius - d;
        } else {
          // Centre is inside the box: leave by the nearest face.
          const l = pos.x - b.minX, r = b.maxX - pos.x, t = pos.z - b.minZ, bo = b.maxZ - pos.z;
          const m = Math.min(l, r, t, bo);
          if (m === l) { nx = -1; nz = 0; depth = l + radius; } else if (m === r) { nx = 1; nz = 0; depth = r + radius; }
          else if (m === t) { nx = 0; nz = -1; depth = t + radius; } else { nx = 0; nz = 1; depth = bo + radius; }
        }
        pos.x += nx * depth; pos.z += nz * depth;
        moved = true;
        if (it === 0 || !contacts.some((c) => c.box === b)) contacts.push({ nx, nz, depth, box: b });
      });
      if (!moved) break;
    }
    return contacts;
  }

  /** True if a circle overlaps any box. */
  overlaps(x, z, radius) {
    let hit = false;
    this.each(x - radius, z - radius, x + radius, z + radius, (b) => {
      const qx = Math.max(b.minX, Math.min(x, b.maxX)), qz = Math.max(b.minZ, Math.min(z, b.maxZ));
      if ((x - qx) ** 2 + (z - qz) ** 2 < radius * radius) { hit = true; return false; }
    });
    return hit;
  }

  /**
   * Walk the segment from (x0,y0,z0) to (x1,y1,z1); return the fraction [0..1] where it first enters a box
   * taller than the segment at that point (1 = clear). Used to keep the camera out of buildings.
   */
  segmentClear(x0, y0, z0, x1, y1, z1, step = 0.4) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(1, Math.ceil(len / step));
    for (let i = 1; i <= n; i++) {
      const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, y = y0 + (y1 - y0) * t;
      let blocked = false;
      this.each(x, z, x, z, (b) => {
        if (b.h > y && x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ) { blocked = true; return false; }
      });
      if (blocked) return (i - 1) / n;
    }
    return 1;
  }
}
