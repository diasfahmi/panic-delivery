// Pedestrians: people walking the pavements, the market plaza and the kampung alleys, sometimes
// crossing the road; residents chatting at their gates. They jump out of the way of a fast bike
// (with a comedy line), and fall over if you hit them (the courier pays "ganti rugi").
// Pure simulation (no Three.js, no DOM).
import { rng, clamp } from '../core/math.js';
import { G, N, TILE, AREA } from '../world/cityPlan.js';
import { say } from './npcLines.js';

export const PED_TUNE = {
  walkers: 34, idlers: 12,
  speed: [1.0, 1.55],        // m/s walking
  radius: 0.35,
  crossChance: 0.2,          // at a kerb, chance to cross the road
  idleChance: 0.08,          // at a tile, chance to stop for a bit
  dodgeLook: 1.0,            // seconds of bike travel that count as "about to be hit"
  dodgeMinSpeed: 5,
  dodgeSpeed: 4.2, dodgeTime: 0.45,
  hitSpeed: 2.6,             // bike speed that knocks someone over
  downTime: 2.8,
  fine: 5000,                // Rupiah "ganti rugi"
};
const WALK = new Set([G.SIDEWALK, G.PLAZA, G.ALLEY]);
const CROSS = new Set([G.ROAD, G.STREET]);
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export class Pedestrians {
  constructor({ plan, world, seed = 1, counts = {}, addresses = [], avoid = null }) {
    this.T = PED_TUNE;
    this.plan = plan; this.world = world;
    this.R = rng(seed);
    const T = this.T, C = { walkers: T.walkers, idlers: T.idlers, ...counts };
    // Walkable tiles: pavement-type ground whose centre is clear of buildings and props.
    this.walk = new Uint8Array(N * N);
    const tiles = [];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const x = (c + 0.5) * TILE, z = (r + 0.5) * TILE;
      if (WALK.has(plan.groundAt(x, z)) && !world.collision.overlaps(x, z, 0.5)) { this.walk[r * N + c] = 1; tiles.push([c, r]); }
    }
    this.peds = [];
    let id = 1;
    for (let i = 0; i < C.walkers && tiles.length; i++) {
      for (let tries = 0; tries < 30; tries++) {
        const [c, r] = this.R.pick(tiles);
        const p = this.make(id, c, r);
        if (avoid && Math.hypot(p.x - avoid.x, p.z - avoid.z) < 12) continue;
        this.peds.push(p); id++; break;
      }
    }
    // Idlers: residents standing between their gate and the street.
    const homes = addresses.filter((a) => a.area === AREA.RESIDENTIAL || a.area === AREA.KAMPUNG);
    for (let i = 0, tries = 0; i < C.idlers && homes.length && tries < 200; tries++) {
      const a = this.R.pick(homes);
      const spot = this.gateSpot(a);
      if (!spot || this.peds.some((p) => p.idle && Math.hypot(p.x - spot.x, p.z - spot.z) < 10)) continue;
      const p = this.make(id++, Math.floor(spot.x / TILE), Math.floor(spot.z / TILE));
      Object.assign(p, { x: spot.x, z: spot.z, tx: spot.x, tz: spot.z, idle: true, home: spot, state: 'idle', timer: 1e9, heading: Math.atan2(a.stand.x - spot.x, a.stand.z - spot.z) });
      this.peds.push(p); i++;
    }
  }

  /** A point between an address's street stand and its door that is off the roadway and free. */
  gateSpot(a) {
    const dx = a.door.x - a.stand.x, dz = a.door.z - a.stand.z, L = Math.hypot(dx, dz);
    if (L < 1.5) return null;
    for (let s = 1.2; s < L - 0.6; s += 0.4) {
      const x = a.stand.x + (dx / L) * s, z = a.stand.z + (dz / L) * s;
      if (CROSS.has(this.plan.groundAt(x, z))) continue;
      if (this.world.collision.overlaps(x, z, 0.4)) continue;
      return { x, z };
    }
    // Houses with a fenced front yard: stand in the yard, just behind the fence (out of reach).
    const x = a.door.x + (dx / L) * 1.1, z = a.door.z + (dz / L) * 1.1;
    return this.plan.groundAt(x, z) === G.GRASS ? { x, z, yard: true } : null;
  }

  make(id, c, r) {
    const R = this.R;
    const p = {
      id, x: (c + 0.5) * TILE, z: (r + 0.5) * TILE, c, r, heading: R.range(-Math.PI, Math.PI),
      ox: R.range(-1.1, 1.1), oz: R.range(-1.1, 1.1),                 // where in a tile this person walks
      speed: R.range(...this.T.speed), dir: R.pick(DIRS), state: 'walk', timer: 0,
      tx: 0, tz: 0, path: null, vx: 0, vz: 0, moving: 0, lineCd: R.range(0, 4), down: false, fallDir: 0,
      look: R.int(0, 7), hair: R.int(0, 3), kid: R.chance(0.15), idle: false, step: R.range(0, 6),
    };
    p.x += p.ox; p.z += p.oz; p.tx = p.x; p.tz = p.z;
    return p;
  }

  walkable(c, r) { return c >= 0 && r >= 0 && c < N && r < N && this.walk[r * N + c] === 1; }

  /** Choose the next tile to walk to (or a road crossing). */
  nextTile(p) {
    const R = this.R, T = this.T;
    if (R.chance(T.idleChance)) { p.state = 'pause'; p.timer = R.range(1, 4); return; }
    // Crossing: the tile ahead is road, and there is pavement within 5 tiles straight across.
    const [dc, dr] = p.dir;
    if (CROSS.has(this.plan.groundAt((p.c + dc + 0.5) * TILE, (p.r + dr + 0.5) * TILE)) && R.chance(T.crossChance)) {
      const path = [];
      for (let k = 1; k <= 5; k++) {
        const c = p.c + dc * k, r = p.r + dr * k;
        path.push([c, r]);
        if (this.walkable(c, r)) { p.path = path; p.state = 'cross'; break; }
        if (!CROSS.has(this.plan.groundAt((c + 0.5) * TILE, (r + 0.5) * TILE))) break;
      }
      if (p.path) { this.target(p); return; }
    }
    const opts = DIRS.filter(([a, b]) => this.walkable(p.c + a, p.r + b));
    if (!opts.length) { p.state = 'pause'; p.timer = 2; return; }
    const fwd = opts.find(([a, b]) => a === dc && b === dr);
    const back = opts.length > 1 ? opts.filter(([a, b]) => !(a === -dc && b === -dr)) : opts;
    p.dir = fwd && R.chance(0.7) ? fwd : R.pick(back);
    p.c += p.dir[0]; p.r += p.dir[1];
    this.target(p);
  }
  target(p) {
    const [c, r] = p.path ? p.path[0] : [p.c, p.r], k = p.path ? 0.4 : 1;
    p.tx = (c + 0.5) * TILE + p.ox * k; p.tz = (r + 0.5) * TILE + p.oz * k;
    // Keep clear of props at the tile's edge (the straight walk there stays clear: tiles are convex-ish).
    if (this.world.collision.overlaps(p.tx, p.tz, this.T.radius + 0.1)) { p.tx = (c + 0.5) * TILE; p.tz = (r + 0.5) * TILE; }
  }

  /**
   * Advance by dt. bike: the player's bike or null. Returns events: dodge, hit, getUp, greet.
   * A hit slows the bike (mutates bike.vx/vz).
   */
  update(dt, bike = null) {
    const T = this.T, ev = [];
    const bs = bike ? Math.hypot(bike.vx, bike.vz) : 0;
    const bfx = bs > 0.1 ? bike.vx / bs : 0, bfz = bs > 0.1 ? bike.vz / bs : 0;
    for (const p of this.peds) {
      p.px = p.x; p.pz = p.z;
      p.lineCd -= dt;
      // ---- the bike: dodge, get hit, or get greeted
      if (bike && !p.down) {
        const rx = p.x - bike.x, rz = p.z - bike.z, d = Math.hypot(rx, rz);
        const br = (bike.tune && bike.tune.radius) || 0.6;
        if (d < T.radius + br) {
          if (bs > T.hitSpeed) {
            p.down = true; p.state = 'down'; p.timer = T.downTime; p.fallDir = Math.atan2(bfx, bfz); p.vx = p.vz = 0; p.path = null;
            bike.vx *= 0.55; bike.vz *= 0.55;
            ev.push({ type: 'hit', ped: p, speed: bs, text: say('hitPed', this.R) });
            p.lineCd = 3;
            continue;
          }
          // Slow contact: just step aside.
          const k = (T.radius + br - d) / Math.max(d, 0.01);
          p.x += rx * k; p.z += rz * k;
        } else if (bs > T.dodgeMinSpeed && d < bs * T.dodgeLook + 2 && p.state !== 'dodge') {
          const along = rx * bfx + rz * bfz, lat = rx * -bfz + rz * bfx;
          if (along > 0 && Math.abs(lat) < 1.3 && along / bs < T.dodgeLook) {
            const side = lat === 0 ? (this.R.chance(0.5) ? 1 : -1) : Math.sign(lat);
            p.state = 'dodge'; p.timer = T.dodgeTime;
            p.vx = -bfz * side * T.dodgeSpeed; p.vz = bfx * side * T.dodgeSpeed;
            const text = p.lineCd <= 0 ? say('dodge', this.R) : null; // the line has a cooldown, the event doesn't
            if (text) p.lineCd = 4;
            ev.push({ type: 'dodge', ped: p, text });
          }
        } else if (bs < 1 && d < 3.5 && p.lineCd <= 0 && this.R.chance(dt * 0.4)) {
          p.lineCd = 25; ev.push({ type: 'greet', ped: p, text: say('greet', this.R) });
        }
      }
      // ---- own movement
      p.moving = 0;
      switch (p.state) {
        case 'down':
          p.timer -= dt;
          if (p.timer <= 0) {
            p.down = false; p.state = p.idle ? 'idle' : 'walk'; p.timer = 0;
            ev.push({ type: 'getUp', ped: p, text: say('getUp', this.R) });
            if (!p.idle) { p.c = clamp(Math.floor(p.x / TILE), 0, N - 1); p.r = clamp(Math.floor(p.z / TILE), 0, N - 1); this.snapToWalk(p); }
          }
          break;
        case 'dodge': {
          p.timer -= dt;
          const pos = { x: p.x + p.vx * dt, z: p.z + p.vz * dt };
          this.world.collision.resolveCircle(pos, T.radius);
          p.x = pos.x; p.z = pos.z; p.moving = 1.6;
          if (p.timer <= 0) {
            p.state = p.idle ? 'idle' : 'walk';
            if (!p.idle) { p.c = clamp(Math.floor(p.x / TILE), 0, N - 1); p.r = clamp(Math.floor(p.z / TILE), 0, N - 1); this.snapToWalk(p); }
          }
          break;
        }
        case 'pause':
          p.timer -= dt;
          if (p.timer <= 0) { p.state = 'walk'; this.nextTile(p); }
          break;
        case 'idle':
          // Residents shuffle around their gate.
          if (p.home && Math.hypot(p.x - p.home.x, p.z - p.home.z) > 0.25) this.moveTo(p, p.home.x, p.home.z, 0.8, dt);
          break;
        default: { // walk / cross
          const sp = p.state === 'cross' ? p.speed * 1.35 : p.speed;
          p.legT = (p.legT || 0) + dt;
          if (p.legT > 8) { p.legT = 0; p.path = null; p.state = 'walk'; p.c = clamp(Math.floor(p.x / TILE), 0, N - 1); p.r = clamp(Math.floor(p.z / TILE), 0, N - 1); this.snapToWalk(p); break; } // wedged: pick again
          if (this.moveTo(p, p.tx, p.tz, sp, dt)) {
            p.legT = 0;
            if (p.path) {
              p.path.shift();
              if (!p.path.length) { p.path = null; p.state = 'walk'; p.c = Math.floor(p.x / TILE); p.r = Math.floor(p.z / TILE); this.nextTile(p); }
              else this.target(p);
            } else this.nextTile(p);
          }
        }
      }
    }
    return ev;
  }

  /** Walk towards a point; returns true on arrival. */
  moveTo(p, x, z, sp, dt) {
    const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
    if (d < 0.15) return true;
    const s = Math.min(d, sp * dt);
    p.x += (dx / d) * s; p.z += (dz / d) * s;
    if (!p.home || !p.home.yard) { // slide round trees, poles and corners
      const pos = { x: p.x, z: p.z };
      this.world.collision.resolveCircle(pos, this.T.radius, 2);
      p.x = pos.x; p.z = pos.z;
    }
    p.heading = Math.atan2(dx, dz);
    p.moving = sp; p.step += sp * dt * 2.2;
    return false;
  }

  /** After being knocked about: continue from the nearest walkable tile. */
  snapToWalk(p) {
    if (this.walkable(p.c, p.r)) { this.target(p); return; }
    for (let k = 1; k < 6; k++) for (const [a, b] of DIRS) {
      if (this.walkable(p.c + a * k, p.r + b * k)) { p.c += a * k; p.r += b * k; p.path = null; this.target(p); return; }
    }
  }

  snapshot() { return this.peds.map((p) => ({ id: p.id, x: p.x, z: p.z, state: p.state, down: p.down, idle: p.idle })); }
}
