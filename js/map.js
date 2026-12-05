// Town generation, static rendering (pre-baked to an offscreen canvas) and tile collision.
(function (PD) {
  const TILE = 40;
  const W = 50, H = 38; // 4 x 3 city blocks, 12 tiles apart, 2-lane roads on every edge
  const BLOCK = 12;
  const T = { GRASS: 0, ROAD: 1, SIDEWALK: 2, BUILDING: 3, TREE: 4, LOT: 5 };
  PD.TILE = TILE;
  PD.T = T;

  const COLORS = {
    grass: '#8fcb7a', road: '#4a5170', sidewalk: '#eadfc8', lot: '#5b6178',
    lane: '#ffd166', curb: '#c9b99b',
  };
  const BUILDING_COLORS = ['#ff7b6b', '#3fb8af', '#f2c14e', '#9b8bd9', '#ff9f68', '#5fa8d3', '#e56b9f', '#7bc96f'];
  // Each destination gets a ribbon colour so packages, arrows and markers match.
  PD.PKG_COLORS = ['#ff4d6d', '#4cc9f0', '#ffbe0b', '#8338ec', '#06d6a0', '#fb5607'];

  const NAMES = [
    'Grandma Hilda', 'Dr. Waffles', 'The Hendersons', 'Suspicious Man', 'Cat Café', 'Mayor Bob',
    'Unlicensed Dentist', 'Gym Bro Gary', 'Llama Rescue', 'Haunted House', 'Mrs. Puddington',
    'Clown College', 'Retired Pirate', 'Sir Reginald III', 'Lonely Wizard', 'Twin Accountants',
    'Pickle Museum', 'Nervous Chef', 'Karaoke Kevin', 'Ghost (Friendly)', 'Yoga Goats',
    'Conspiracy Carl', 'Baby Shark Fan Club', 'Professor Beans', 'Nana Disco', 'Duck Lawyer',
    'The Mime', 'Vampire (Dentist)', 'Aunt Gertrude', 'Self-Help Steve',
  ];

  class TownMap {
    constructor() {
      this.w = W; this.h = H;
      this.pw = W * TILE; this.ph = H * TILE;
      this.tiles = new Uint8Array(W * H);
      this.buildings = [];
      this.trees = [];
      this.destinations = [];
      this.depot = null;
      this.generate();
      this.canvas = this.render();
    }

    get(tx, ty) { return tx < 0 || ty < 0 || tx >= W || ty >= H ? -1 : this.tiles[ty * W + tx]; }
    set(tx, ty, v) { if (tx >= 0 && ty >= 0 && tx < W && ty < H) this.tiles[ty * W + tx] = v; }
    isSolid(tx, ty) { const t = this.get(tx, ty); return t === -1 || t === T.BUILDING || t === T.TREE; }
    tileAt(x, y) { return this.get(Math.floor(x / TILE), Math.floor(y / TILE)); }

    generate() {
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const mx = x % BLOCK, my = y % BLOCK;
          let t = T.GRASS;
          if (mx < 2 || my < 2) t = T.ROAD;
          else if (mx === 2 || mx === 11 || my === 2 || my === 11) t = T.SIDEWALK;
          this.set(x, y, t);
        }
      }
      const names = PD.shuffle(NAMES.slice());
      let nameIdx = 0;
      const nextName = () => (nameIdx < names.length ? names[nameIdx++] : `Apt #${nameIdx++}`);

      const parks = ['3,0', '0,2'];
      for (let by = 0; by < 3; by++) {
        for (let bx = 0; bx < 4; bx++) {
          const ox = bx * BLOCK + 3, oy = by * BLOCK + 3;
          const key = `${bx},${by}`;
          if (bx === 1 && by === 1) this.makeDepot(ox, oy);
          else if (parks.includes(key)) this.makePark(ox, oy);
          else this.makeResidential(ox, oy, nextName);
        }
      }
    }

    addBuilding(tx, ty, w, h, door, name, color) {
      for (let y = ty; y < ty + h; y++) for (let x = tx; x < tx + w; x++) this.set(x, y, T.BUILDING);
      const b = { tx, ty, w, h, door, name, color: color || PD.pick(BUILDING_COLORS), seed: Math.random() };
      // Door tile on the chosen side, delivery zone is the tile just outside it.
      let dx, dy, zx, zy;
      if (door === 'top') { dx = tx + Math.floor(w / 2); dy = ty; zx = dx; zy = ty - 1; }
      else if (door === 'bottom') { dx = tx + Math.floor(w / 2); dy = ty + h - 1; zx = dx; zy = ty + h; }
      else if (door === 'left') { dx = tx; dy = ty + Math.floor(h / 2); zx = tx - 1; zy = dy; }
      else { dx = tx + w - 1; dy = ty + Math.floor(h / 2); zx = tx + w; zy = dy; }
      b.doorTile = { x: dx, y: dy };
      b.zone = { x: (zx + 0.5) * TILE, y: (zy + 0.5) * TILE };
      this.buildings.push(b);
      if (name) {
        b.destIndex = this.destinations.length;
        this.destinations.push(b);
      }
      return b;
    }

    makeResidential(ox, oy, nextName) {
      const layout = PD.randInt(0, 2);
      if (layout === 0) {
        // Four little houses, doors face the outer sidewalks.
        this.addBuilding(ox, oy, 3, 3, PD.pick(['top', 'left']), nextName());
        this.addBuilding(ox + 5, oy, 3, 3, PD.pick(['top', 'right']), nextName());
        this.addBuilding(ox, oy + 5, 3, 3, PD.pick(['bottom', 'left']), nextName());
        this.addBuilding(ox + 5, oy + 5, 3, 3, PD.pick(['bottom', 'right']), nextName());
      } else if (layout === 1) {
        // Two long apartment blocks with a garden in between.
        this.addBuilding(ox, oy, 8, 3, 'top', nextName());
        this.addBuilding(ox, oy + 5, 8, 3, 'bottom', nextName());
        for (const [x, y] of [[ox + 1, oy + 3], [ox + 6, oy + 4]]) {
          this.set(x, y, T.TREE);
          this.trees.push({ x: (x + 0.5) * TILE, y: (y + 0.5) * TILE, r: 17, s: Math.random(), solid: true });
        }
      } else {
        // Big shop + two narrow houses.
        this.addBuilding(ox, oy, 5, 8, 'left', nextName());
        this.addBuilding(ox + 6, oy, 2, 3, 'right', nextName());
        this.addBuilding(ox + 6, oy + 5, 2, 3, 'right', nextName());
      }
    }

    makePark(ox, oy) {
      const spots = [];
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) spots.push([x, y]);
      PD.shuffle(spots);
      let placed = 0;
      for (const [x, y] of spots) {
        if (placed >= 7) break;
        // Keep a walkable cross path through the middle of the park.
        if (x === 3 || x === 4 || y === 3 || y === 4) continue;
        this.set(ox + x, oy + y, T.TREE);
        this.trees.push({ x: (ox + x + 0.5) * TILE, y: (oy + y + 0.5) * TILE, r: 18, s: Math.random(), solid: true });
        placed++;
      }
      this.parks = this.parks || [];
      this.parks.push({ ox, oy });
    }

    makeDepot(ox, oy) {
      const b = this.addBuilding(ox, oy, 8, 4, 'bottom', null, '#6c4ab6');
      b.isDepot = true;
      for (let y = oy + 4; y < oy + 8; y++) for (let x = ox; x < ox + 8; x++) this.set(x, y, T.LOT);
      this.depot = { x: (ox + 4) * TILE, y: (oy + 6) * TILE, r: 64, building: b };
    }

    // Circle vs solid tiles. Pushes the entity out and reflects velocity. Returns impact info or null.
    collideCircle(e, bounce = 0.4) {
      let hit = null;
      const r = e.r;
      const x0 = Math.floor((e.x - r) / TILE), x1 = Math.floor((e.x + r) / TILE);
      const y0 = Math.floor((e.y - r) / TILE), y1 = Math.floor((e.y + r) / TILE);
      for (let ty = y0; ty <= y1; ty++) {
        for (let tx = x0; tx <= x1; tx++) {
          if (!this.isSolid(tx, ty)) continue;
          const rx = tx * TILE, ry = ty * TILE;
          const cx = PD.clamp(e.x, rx, rx + TILE), cy = PD.clamp(e.y, ry, ry + TILE);
          let dx = e.x - cx, dy = e.y - cy;
          const d2 = dx * dx + dy * dy;
          if (d2 >= r * r) continue;
          let d = Math.sqrt(d2), nx, ny;
          if (d < 0.0001) { // centre inside the tile: push out along the shallowest axis
            const l = e.x - rx, rr = rx + TILE - e.x, t = e.y - ry, b = ry + TILE - e.y;
            const m = Math.min(l, rr, t, b);
            nx = m === l ? -1 : m === rr ? 1 : 0; ny = m === t ? -1 : m === b ? 1 : 0;
            if (nx && ny) ny = 0;
            d = -m;
          } else { nx = dx / d; ny = dy / d; }
          e.x += nx * (r - d); e.y += ny * (r - d);
          const vn = e.vx * nx + e.vy * ny;
          if (vn < 0) {
            e.vx -= (1 + bounce) * vn * nx; e.vy -= (1 + bounce) * vn * ny;
            if (!hit || -vn > hit.impact) hit = { nx, ny, impact: -vn };
          }
        }
      }
      return hit;
    }

    randomTileOfType(types, avoid = []) {
      for (let i = 0; i < 500; i++) {
        const tx = PD.randInt(0, W - 1), ty = PD.randInt(0, H - 1);
        if (!types.includes(this.get(tx, ty))) continue;
        const x = (tx + 0.5) * TILE, y = (ty + 0.5) * TILE;
        if (avoid.some((a) => PD.dist(x, y, a.x, a.y) < a.r)) continue;
        return { tx, ty, x, y };
      }
      return null;
    }

    // ---------- static rendering ----------
    render() {
      const c = document.createElement('canvas');
      c.width = this.pw; c.height = this.ph;
      const g = c.getContext('2d');
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) this.drawTile(g, x, y);
      this.drawRoadMarkings(g);
      for (const p of this.parks || []) this.drawParkPath(g, p);
      for (const b of this.buildings) this.drawShadow(g, b);
      for (const t of this.trees) this.drawTreeShadow(g, t);
      for (const b of this.buildings) this.drawBuilding(g, b);
      for (const t of this.trees) this.drawTree(g, t);
      return c;
    }

    // Two-triangle facets give the ground a low-poly feel.
    facet(g, px, py, base, x, y, amt) {
      const a = (PD.hash(x, y, 1) - 0.5) * amt, b = (PD.hash(x, y, 2) - 0.5) * amt;
      const flip = PD.hash(x, y, 3) > 0.5;
      g.fillStyle = PD.shade(base, a);
      g.beginPath();
      if (flip) { g.moveTo(px, py); g.lineTo(px + TILE, py); g.lineTo(px, py + TILE); }
      else { g.moveTo(px, py); g.lineTo(px + TILE, py); g.lineTo(px + TILE, py + TILE); }
      g.closePath(); g.fill();
      g.fillStyle = PD.shade(base, b);
      g.beginPath();
      if (flip) { g.moveTo(px + TILE, py); g.lineTo(px + TILE, py + TILE); g.lineTo(px, py + TILE); }
      else { g.moveTo(px, py); g.lineTo(px + TILE, py + TILE); g.lineTo(px, py + TILE); }
      g.closePath(); g.fill();
    }

    drawTile(g, x, y) {
      const t = this.get(x, y), px = x * TILE, py = y * TILE;
      if (t === T.ROAD) {
        this.facet(g, px, py, COLORS.road, x, y, 0.06);
      } else if (t === T.SIDEWALK) {
        g.fillStyle = COLORS.sidewalk; g.fillRect(px, py, TILE, TILE);
        g.strokeStyle = 'rgba(150,120,90,0.25)'; g.lineWidth = 1;
        g.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
        g.beginPath(); g.moveTo(px + TILE / 2, py); g.lineTo(px + TILE / 2, py + TILE); g.stroke();
        // Curb where the sidewalk meets the road.
        g.fillStyle = COLORS.curb;
        if (this.get(x, y - 1) === T.ROAD) g.fillRect(px, py, TILE, 4);
        if (this.get(x, y + 1) === T.ROAD) g.fillRect(px, py + TILE - 4, TILE, 4);
        if (this.get(x - 1, y) === T.ROAD) g.fillRect(px, py, 4, TILE);
        if (this.get(x + 1, y) === T.ROAD) g.fillRect(px + TILE - 4, py, 4, TILE);
      } else if (t === T.LOT) {
        this.facet(g, px, py, COLORS.lot, x, y, 0.05);
      } else {
        this.facet(g, px, py, COLORS.grass, x, y, 0.12);
        if (PD.hash(x, y, 7) > 0.75 && t === T.GRASS) { // little flowers
          g.fillStyle = PD.pick(['#fff3b0', '#ffafcc', '#ffffff']);
          for (let i = 0; i < 3; i++) {
            g.beginPath();
            g.arc(px + 8 + PD.hash(x, y, 10 + i) * 24, py + 8 + PD.hash(x, y, 20 + i) * 24, 2, 0, Math.PI * 2);
            g.fill();
          }
        }
      }
    }

    drawRoadMarkings(g) {
      g.fillStyle = COLORS.lane;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          if (this.get(x, y) !== T.ROAD) continue;
          const mx = x % BLOCK, my = y % BLOCK;
          const px = x * TILE, py = y * TILE;
          const horiz = my < 2, vert = mx < 2;
          if (horiz && vert) continue; // intersection
          if (horiz && my === 0) { g.fillRect(px + 8, py + TILE - 2, 22, 4); }
          if (vert && mx === 0) { g.fillRect(px + TILE - 2, py + 8, 4, 22); }
          // Zebra crossings beside intersections.
          g.fillStyle = 'rgba(255,255,255,0.85)';
          if (horiz && (mx === 2 || mx === 11)) for (let i = 0; i < 4; i++) g.fillRect(px + 3 + i * 9, py + 2, 5, TILE - 4);
          if (vert && (my === 2 || my === 11)) for (let i = 0; i < 4; i++) g.fillRect(px + 2, py + 3 + i * 9, TILE - 4, 5);
          g.fillStyle = COLORS.lane;
        }
      }
      // Depot lot parking lines and hatch.
      const d = this.depot;
      g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 3;
      for (let i = 0; i <= 8; i++) {
        const x = d.x - 4 * TILE + i * TILE;
        g.beginPath(); g.moveTo(x, d.y - 2 * TILE); g.lineTo(x, d.y - 2 * TILE + 26); g.stroke();
      }
    }

    drawParkPath(g, p) {
      g.fillStyle = '#e6d3a8';
      g.fillRect((p.ox + 3) * TILE + 10, p.oy * TILE, TILE * 2 - 20, 8 * TILE);
      g.fillRect(p.ox * TILE, (p.oy + 3) * TILE + 10, 8 * TILE, TILE * 2 - 20);
      // Fountain decoration in the middle (walk-through, it is shallow).
      const cx = (p.ox + 4) * TILE, cy = (p.oy + 4) * TILE;
      g.fillStyle = '#bfc8d6'; g.beginPath(); g.arc(cx, cy, 26, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#6ec6ff'; g.beginPath(); g.arc(cx, cy, 20, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#b8e6ff'; g.beginPath(); g.arc(cx - 5, cy - 5, 7, 0, Math.PI * 2); g.fill();
    }

    drawShadow(g, b) {
      g.fillStyle = 'rgba(40,30,70,0.28)';
      g.fillRect(b.tx * TILE + 10, b.ty * TILE + 10, b.w * TILE, b.h * TILE);
    }
    drawTreeShadow(g, t) {
      g.fillStyle = 'rgba(40,30,70,0.25)';
      g.beginPath(); g.ellipse(t.x + 6, t.y + 8, t.r, t.r * 0.8, 0, 0, Math.PI * 2); g.fill();
    }

    drawBuilding(g, b) {
      const x = b.tx * TILE + 2, y = b.ty * TILE + 2, w = b.w * TILE - 4, h = b.h * TILE - 4;
      const base = b.color;
      // Walls (visible as a rim around the roof).
      g.fillStyle = PD.shade(base, -0.35); g.fillRect(x, y, w, h);
      // Hip roof made of four flat-shaded facets.
      const i = 5, rx = x + i, ry = y + i, rw = w - 2 * i, rh = h - 2 * i;
      const s = Math.min(rw, rh) / 2;
      const r1 = rw >= rh ? { x: rx + s, y: ry + rh / 2 } : { x: rx + rw / 2, y: ry + s };
      const r2 = rw >= rh ? { x: rx + rw - s, y: ry + rh / 2 } : { x: rx + rw / 2, y: ry + rh - s };
      const tl = { x: rx, y: ry }, tr = { x: rx + rw, y: ry }, br = { x: rx + rw, y: ry + rh }, bl = { x: rx, y: ry + rh };
      const poly = (pts, col) => {
        g.fillStyle = col; g.beginPath(); g.moveTo(pts[0].x, pts[0].y);
        for (let k = 1; k < pts.length; k++) g.lineTo(pts[k].x, pts[k].y);
        g.closePath(); g.fill();
      };
      poly([tl, tr, r2, r1], PD.shade(base, 0.22));
      poly([tr, br, r2], PD.shade(base, -0.05));
      poly([br, bl, r1, r2], PD.shade(base, -0.2));
      poly([bl, tl, r1], PD.shade(base, 0.08));
      g.strokeStyle = PD.shade(base, -0.45); g.lineWidth = 2; g.strokeRect(x, y, w, h);
      g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(r1.x, r1.y); g.lineTo(r2.x, r2.y); g.stroke();

      if (b.isDepot) {
        g.fillStyle = '#ffbe0b'; g.fillRect(x, y + h - 14, w, 8);
        g.fillStyle = '#fff'; g.font = '900 34px "Trebuchet MS", sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = 6; g.strokeStyle = '#3a2370';
        g.strokeText('DEPOT', x + w / 2, y + h / 2 - 4); g.fillText('DEPOT', x + w / 2, y + h / 2 - 4);
        // Roller doors.
        for (let k = 0; k < 3; k++) {
          const dx = x + 30 + k * 100;
          g.fillStyle = '#d8d0e8'; g.fillRect(dx, y + h - 6, 60, 8);
        }
        return;
      }
      // Chimney / rooftop AC for variety.
      if (b.seed > 0.4) {
        const cx = x + w * (0.2 + b.seed * 0.5), cy = y + h * 0.3;
        g.fillStyle = PD.shade('#8d99ae', -0.1); g.fillRect(cx - 6, cy - 6, 12, 12);
        g.fillStyle = '#5c677d'; g.fillRect(cx - 3, cy - 3, 6, 6);
      }
      // Door.
      const dt = b.doorTile, dx = (dt.x + 0.5) * TILE, dy = (dt.y + 0.5) * TILE;
      g.fillStyle = '#6b4226';
      if (b.door === 'top') g.fillRect(dx - 9, y - 2, 18, 8);
      if (b.door === 'bottom') g.fillRect(dx - 9, y + h - 6, 18, 8);
      if (b.door === 'left') g.fillRect(x - 2, dy - 9, 8, 18);
      if (b.door === 'right') g.fillRect(x + w - 6, dy - 9, 8, 18);
      // Doormat on the delivery tile.
      g.fillStyle = 'rgba(120,70,40,0.35)';
      g.fillRect(b.zone.x - 12, b.zone.y - 9, 24, 18);
    }

    drawTree(g, t) {
      const n = 7, cols = ['#2d6a4f', '#40916c', '#52b788', '#74c69d'];
      for (let k = 0; k < n; k++) {
        const a0 = (k / n) * Math.PI * 2 + t.s, a1 = ((k + 1) / n) * Math.PI * 2 + t.s;
        g.fillStyle = cols[(k + Math.floor(t.s * 10)) % cols.length];
        g.beginPath(); g.moveTo(t.x, t.y - 2);
        g.lineTo(t.x + Math.cos(a0) * t.r, t.y + Math.sin(a0) * t.r);
        g.lineTo(t.x + Math.cos(a1) * t.r, t.y + Math.sin(a1) * t.r);
        g.closePath(); g.fill();
      }
      g.fillStyle = 'rgba(255,255,255,0.18)';
      g.beginPath(); g.arc(t.x - t.r * 0.3, t.y - t.r * 0.35, t.r * 0.3, 0, Math.PI * 2); g.fill();
    }
  }

  PD.TownMap = TownMap;
  PD.MAP_BLOCK = BLOCK;
})(window.PD);
