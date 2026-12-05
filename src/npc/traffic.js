// City traffic: cars, motorbikes and rival couriers driving on the LEFT along the road graph.
// Pure simulation (no Three.js, no DOM): positions, speeds and events only.
//
// Vehicles ride "on rails" along lane pieces (see roads.js) with a lateral shift for overtaking
// and pulling over. They brake for whatever is in front of them (vehicles, pedestrians, the
// player), honk when the player blocks them, overtake, and react when the player hits them.
// The player's bike is pushed out of a vehicle and gets a crash event (it damages cargo).
import { buildRoadGraph, pieceAt, pieceLength, LANE } from './roads.js';
import { rng, clamp, wrapAngle } from '../core/math.js';
import { COMPANIES, say } from './npcLines.js';
import { AREA, G } from '../world/cityPlan.js';

export const TRAFFIC_TUNE = {
  cars: 9, motos: 9, rivalsPerCompany: 2,
  speed: { car: 9, moto: 11, rival: 13 },   // cruising m/s (the player's top speed is 16)
  radius: { car: 1.05, moto: 0.55, rival: 0.55 },
  halfW: { car: 0.95, moto: 0.45, rival: 0.45, ped: 0.3, bike: 0.5 },  // for "is it in my path"
  halfL: { car: 2.2, moto: 1, rival: 1, ped: 0.3, bike: 1 },
  carHalf: 1.15,                             // a car is two circles, +-this along its heading
  cornerSpeed: 5.5, uTurnSpeed: 2.5,
  accel: 3.5, brake: 9,
  gap: { car: 3.2, moto: 2.2, rival: 1.8 },  // standing gap to the thing in front
  look: 18,                                  // how far ahead they look
  honkAfter: 1.1,                            // seconds blocked by the player before honking
  overtakeAfter: { car: 3.5, moto: 1.2, rival: 0.25 },
  shift: 3.7, shiftRate: 2.4,                // overtaking: metres to the right, m/s sideways
  pullOver: -1.3,                            // stopping at the kerb
  restitution: 0.3,
  hitMin: 1.6,                               // impact (m/s) that counts as a hit
  stop: { depot: [4, 6.5], drop: [2.2, 3.4] },
};

const dist2 = (ax, az, bx, bz) => (ax - bx) ** 2 + (az - bz) ** 2;

export class Traffic {
  /** opts: { plan, world, seed, counts?: { cars, motos, rivalsPerCompany }, addresses? } */
  constructor({ plan, world, seed = 1, counts = {}, addresses = [], avoid = null }) {
    this.T = TRAFFIC_TUNE;
    this.plan = plan; this.world = world;
    this.R = rng(seed);
    this.graph = buildRoadGraph();
    this.straights = new Map(); this.curves = new Map();
    this.vehicles = [];
    this.t = 0;
    this.addresses = addresses;
    this.depots = this.findDepots();
    this.dropSpots = this.findDropSpots(addresses);
    const C = { cars: this.T.cars, motos: this.T.motos, rivalsPerCompany: this.T.rivalsPerCompany, ...counts };
    let id = 1;
    const add = (kind, company = null) => {
      const v = this.spawn(id++, kind, company, avoid);
      if (v) this.vehicles.push(v);
    };
    for (const co of COMPANIES) for (let i = 0; i < C.rivalsPerCompany; i++) add('rival', co);
    for (let i = 0; i < C.cars; i++) add('car');
    for (let i = 0; i < C.motos; i++) add('moto');
  }

  // ---------------------------------------------------------------- geometry helpers
  straight(e) { let p = this.straights.get(e.id); if (!p) { p = this.graph.straight(e); pieceLength(p); this.straights.set(e.id, p); } return p; }
  curve(e, f) {
    const k = e.id * 1000 + f.id;
    let p = this.curves.get(k);
    if (!p) { p = this.graph.curve(e, f); pieceLength(p); this.curves.set(k, p); }
    return p;
  }
  /** Nearest point on any lane: { edge, s (metres from the edge start), d }. */
  project(x, z) {
    let best = null;
    for (const e of this.graph.edges) {
      const A = this.graph.nodes[e.from];
      const lx = A.x + e.lx * LANE, lz = A.z + e.lz * LANE;
      const s = clamp((x - lx) * e.dx + (z - lz) * e.dz, 0, e.len);
      const d = Math.hypot(lx + e.dx * s - x, lz + e.dz * s - z);
      if (!best || d < best.d) best = { edge: e.id, s, d };
    }
    return best;
  }
  /** A usable stopping spot on edge e at distance s (inside its straight piece, not at a junction). */
  spotOk(e, s) {
    const trim = Math.min(5, e.len / 2 - 0.5);
    return s > trim + 6 && s < e.len - trim - 6;
  }

  /** One roadside depot per company, in its home area, with free pavement beside the kerb. */
  findDepots() {
    const home = { petir: AREA.DOWNTOWN, siput: AREA.MARKET, kuy: AREA.RESIDENTIAL };
    const out = {};
    const R = rng(99);
    const used = [];
    for (const co of COMPANIES) {
      // Home area first, then anywhere (never two depots side by side).
      for (const area of [home[co.key], null]) {
        const cands = [];
        for (const e of this.graph.edges) {
          for (let s = 12; s < e.len - 12; s += 4) {
            if (!this.spotOk(e, s)) continue;
            for (const off of [3.4, 4.2]) { // the pavement / verge beside the lane
              const p = this.graph.lanePoint(e, s, LANE + off);
              if (area !== null && this.plan.areaAt(p.x, p.z) !== area) continue;
              if (![G.SIDEWALK, G.PLAZA, G.LOT, G.GRASS, G.DIRT].includes(this.plan.groundAt(p.x, p.z))) continue;
              if (this.world.collision.overlaps(p.x, p.z, 1.1)) continue;
              if (used.some((u) => dist2(u.x, u.z, p.x, p.z) < 40 * 40)) continue;
              cands.push({ edge: e.id, s, booth: { x: p.x, z: p.z, face: Math.atan2(-e.lx, -e.lz) } });
              break;
            }
          }
        }
        if (cands.length) { out[co.key] = R.pick(cands); used.push(out[co.key].booth); break; }
      }
      if (!out[co.key]) out[co.key] = { edge: 0, s: this.graph.edges[0].len / 2, booth: null };
    }
    return out;
  }
  findDropSpots(addresses) {
    const spots = [];
    for (const a of addresses) {
      const p = this.project(a.stand.x, a.stand.z);
      if (p.d < 12 && this.spotOk(this.graph.edges[p.edge], p.s)) spots.push({ edge: p.edge, s: p.s, address: a.id });
    }
    return spots;
  }

  spawn(id, kind, company, avoid) {
    const R = this.R, T = this.T;
    for (let tries = 0; tries < 80; tries++) {
      let e, s;
      if (kind === 'rival' && tries < 20) {
        const d = this.depots[company.key];
        e = this.graph.edges[d.edge]; s = d.s - 10 - R.range(0, 30) - tries;
        if (s < 6) e = R.pick(this.graph.edges), s = R.range(0, 1) * e.len;
      } else { e = R.pick(this.graph.edges); s = R.range(0.15, 0.85) * e.len; }
      const p = this.straight(e);
      const along = clamp(s - (e.len - pieceLength(p)) / 2, 0, pieceLength(p));
      const q = pieceAt(p, along / pieceLength(p));
      if (avoid && dist2(q.x, q.z, avoid.x, avoid.z) < 30 * 30) continue;
      if (this.vehicles.some((o) => dist2(o.x, o.z, q.x, q.z) < 12 * 12)) continue;
      const v = {
        id, kind, company: company ? company.key : null,
        x: q.x, z: q.z, heading: Math.atan2(q.dx, q.dz), dx: q.dx, dz: q.dz,
        speed: T.speed[kind] * 0.6, max: T.speed[kind] * R.range(0.88, 1.1),
        radius: T.radius[kind], e, piece: p, s: along, onCurve: false, f: null,
        shift: 0, wantShift: 0, blockedT: 0, honkCd: 0, hitCd: 0, stun: 0, stop: 0, passCd: 0, lineCd: R.range(2, 8),
        passing: null, overtook: false, yaw: 0, ghost: 0, stuckT: 0, claim: -1, claimTurn: null,
        colorIndex: R.int(0, 7), goal: null, goalKind: null, legs: 0,
      };
      v.f = this.chooseNext(v);
      if (kind === 'rival') this.nextGoal(v);
      return v;
    }
    return null;
  }

  // ---------------------------------------------------------------- routing
  chooseNext(v) {
    const e = v.e, g = this.graph;
    if (v.goal) {
      const ge = g.edges[v.goal.edge];
      if (e.to === ge.from && ge.to !== e.from) return ge;
      const route = g.route(e.to, ge.from);
      if (route && route.length) {
        const first = g.edges[route[0]];
        if (first.to !== e.from) return first; // no U-turn mid-route when there's another way
      }
    }
    const opts = g.nextEdges(e);
    const straight = opts.find((o) => o.dx * e.dx + o.dz * e.dz > 0.9);
    if (straight && this.R.chance(0.45)) return straight;
    return this.R.pick(opts);
  }
  nextGoal(v) {
    const R = this.R;
    if (v.goalKind !== 'depot' && (v.legs <= 0 || !this.dropSpots.length)) {
      v.goal = this.depots[v.company]; v.goalKind = 'depot'; v.legs = R.int(1, 3);
    } else {
      v.goal = R.pick(this.dropSpots); v.goalKind = 'drop'; v.legs--;
    }
  }

  // ---------------------------------------------------------------- simulation
  /**
   * Advance traffic by dt. bike: the player's bike (pushed on contact). peds: pedestrians to brake
   * for ([{x, z, down}]). Returns events: honk, hit, overtake, passBy, nearMiss, line, brakePed.
   */
  update(dt, bike = null, peds = []) {
    const T = this.T, ev = [];
    this.t += dt;
    for (const v of this.vehicles) {
      v.px = v.x; v.pz = v.z; v.ph = v.heading; // previous step, for render interpolation
      v.honkCd -= dt; v.hitCd -= dt; v.passCd -= dt; v.lineCd -= dt;
      if (v.stun > 0) v.stun -= dt;
      const fx = v.dx, fz = v.dz, rx = -fz, rz = fx;

      // ---- target speed: road shape
      let target = v.stop > 0 ? 0 : v.max;
      const L = pieceLength(v.piece), left = L - v.s;
      if (v.onCurve) target = Math.min(target, v.piece.turn === 'straight' ? v.max : (v.f && v.f.to === v.e.from ? T.uTurnSpeed : T.cornerSpeed));
      else if (v.f) {
        const c = this.curve(v.e, v.f);
        const cs = c.turn === 'straight' ? v.max : (v.f.to === v.e.from ? T.uTurnSpeed : T.cornerSpeed);
        target = Math.min(target, Math.sqrt(cs * cs + T.brake * left));
        // One vehicle turns through a junction at a time (two kerb-side left turns may share it).
        if (left < 9 && v.claim !== v.e.to) {
          if (this.junctionBusy(v, c)) target = Math.min(target, Math.max(0, left - 0.6) * 1.6);
          else { v.claim = v.e.to; v.claimTurn = c.turn; }
        }
      }
      // ---- rival stop at its goal
      if (v.goal && !v.onCurve && v.e.id === v.goal.edge && v.stop <= 0) {
        const trim = (v.e.len - L) / 2, toGo = v.goal.s - trim - v.s;
        if (toGo > -1 && toGo < 30) {
          target = Math.min(target, Math.sqrt(Math.max(0, toGo) * T.brake * 0.8));
          v.wantShift = T.pullOver;
          if (toGo < 0.8 && v.speed < 1.5) {
            const [a, b] = T.stop[v.goalKind];
            v.stop = this.R.range(a, b); v.stopped = v.goalKind;
            if (v.goalKind === 'drop') ev.push({ type: 'line', v, text: say('rivalDrop', this.R) });
          }
        }
      }
      // ---- things in front: vehicles, pedestrians, the player
      let blockedBy = null, limit = Infinity;
      const consider = (ox, oz, kind, ohx, ohz, who) => {
        const relx = ox - v.x, relz = oz - v.z;
        const ahead = relx * fx + relz * fz;
        if (ahead <= 0 || ahead > T.look) return;
        const lat = relx * rx + relz * rz;
        if (Math.abs(lat) > T.halfW[v.kind] + T.halfW[kind] + 0.45) return;
        if (who.kind && who !== bike) { // another vehicle
          const align = ohx * fx + ohz * fz;
          if (align < 0.5 && ahead > 7) return;                  // crossing traffic far away
          if (align < 0.5 && align > -0.5 && who.id > v.id) return; // at a junction the lower id goes first
        }
        const gap = ahead - T.halfL[v.kind] - T.halfL[kind];
        const allowed = Math.max(0, gap - T.gap[v.kind]) * 1.6;
        if (allowed < limit) { limit = allowed; blockedBy = who; }
      };
      if (v.ghost > 0) v.ghost -= dt; // gridlock breaker: briefly ignores other vehicles
      else for (const o of this.vehicles) {
        if (o === v) continue;
        if (Math.abs(o.x - v.x) > T.look + 3 || Math.abs(o.z - v.z) > T.look + 3) continue;
        consider(o.x, o.z, o.kind, o.dx, o.dz, o);
      }
      for (const p of peds) {
        if (p.down || Math.abs(p.x - v.x) > T.look || Math.abs(p.z - v.z) > T.look) continue;
        consider(p.x, p.z, 'ped', 0, 0, p);
      }
      let playerAhead = false;
      if (bike) {
        const bs = Math.hypot(bike.vx, bike.vz) || 1;
        consider(bike.x, bike.z, 'bike', bike.vx / bs, bike.vz / bs, bike);
        playerAhead = blockedBy === bike;
      }
      // Stuck behind another vehicle for ages (a rare tangle): drive through it for a moment.
      v.stuckT = blockedBy && blockedBy.kind && blockedBy !== bike && v.speed < 0.3 && v.stop <= 0 ? (v.stuckT || 0) + dt : 0;
      if (v.stuckT > 9) { v.ghost = 2.5; v.stuckT = 0; }
      if (limit < target) {
        target = limit;
        if (blockedBy && !blockedBy.kind && blockedBy !== bike && v.lineCd <= 0 && v.speed > 4) { v.lineCd = 8; ev.push({ type: 'brakePed', v, ped: blockedBy }); }
      }
      // ---- blocked: honk at the player, overtake slow things
      const slowBlock = blockedBy && limit < v.max * 0.55 && v.stop <= 0;
      v.blockedT = slowBlock ? v.blockedT + dt : Math.max(0, v.blockedT - dt * 2);
      if (playerAhead && v.blockedT > T.honkAfter && v.honkCd <= 0) {
        v.honkCd = this.R.range(1.6, 3);
        ev.push({ type: 'honk', v });
        if (v.lineCd <= 0) { v.lineCd = 6; ev.push({ type: 'line', v, text: say('blocked', this.R) }); }
      }
      const canPass = v.kind !== 'car' || playerAhead;
      // Room needed to get past: ~14 m relative to the thing in front, at the closing speed.
      const otherSpeed = !blockedBy ? 0 : blockedBy === bike ? Math.hypot(bike.vx, bike.vz) : blockedBy.kind ? blockedBy.speed : 0;
      const room = clamp(14 / Math.max(1, v.max - otherSpeed) * v.max, 20, 60);
      if (slowBlock && canPass && !v.passing && v.blockedT > T.overtakeAfter[v.kind] && !v.onCurve && left > room && (blockedBy.kind || blockedBy === bike) && !this.oncoming(v, 34)) {
        v.passing = blockedBy; v.wantShift = T.shift; v.overtook = false;
      }
      if (v.passing) {
        const p = v.passing, ahead = (p.x - v.x) * fx + (p.z - v.z) * fz;
        const done = ahead < -(4 + (v.kind === 'car' ? 2 : 0));
        const abort = ahead > 1 && (this.oncoming(v, 16) || v.onCurve || left < 12); // only while still behind it
        if (done || abort) {
          if (ahead < -3 && p === bike && v.kind === 'rival' && !v.overtook) { v.overtook = true; ev.push({ type: 'overtake', v, text: say('overtake', this.R) }); }
          v.passing = null; v.wantShift = 0;
        }
      } else if (v.stop <= 0 && !(v.goal && v.e.id === v.goal.edge && !v.onCurve)) v.wantShift = 0;

      // ---- speed and lateral shift
      if (v.stun > 0) target = Math.min(target, 1);
      const a = target > v.speed ? T.accel * (1 - v.speed / (v.max * 1.25)) + 0.6 : -T.brake;
      v.speed = target > v.speed ? Math.min(target, v.speed + a * dt) : Math.max(target, v.speed + a * dt);
      v.speed = Math.max(0, v.speed);
      v.shift += clamp(v.wantShift - v.shift, -T.shiftRate * dt, T.shiftRate * dt);
      if (v.stop > 0) {
        v.stop -= dt;
        if (v.stop <= 0) {
          if (v.stopped === 'depot' || v.stopped === 'drop') this.nextGoal(v);
          v.stopped = null; v.wantShift = 0;
          v.f = this.chooseNext(v);
        } else if (v.stopped === 'depot' && v.lineCd <= 0) {
          const mate = this.vehicles.find((o) => o !== v && o.kind === 'rival' && dist2(o.x, o.z, v.x, v.z) < 20 * 20);
          if (mate) { v.lineCd = this.R.range(6, 12); ev.push({ type: 'line', v, text: say('banter', this.R) }); }
        }
      }

      // ---- move along the pieces
      v.s += v.speed * dt;
      while (v.s >= pieceLength(v.piece)) {
        v.s -= pieceLength(v.piece);
        if (v.onCurve) { v.claim = -1; v.e = v.f; v.piece = this.straight(v.e); v.onCurve = false; v.f = this.chooseNext(v); }
        else { v.piece = this.curve(v.e, v.f); v.onCurve = true; }
      }
      const q = pieceAt(v.piece, v.s / pieceLength(v.piece));
      const h = Math.atan2(q.dx, q.dz);
      v.yaw = dt > 0 ? wrapAngle(h - v.heading) / dt : 0;
      v.heading = h; v.dx = q.dx; v.dz = q.dz;
      v.x = q.x - q.dz * v.shift; v.z = q.z + q.dx * v.shift; // right = (-dz, dx)
    }
    if (bike) this.collidePlayer(bike, ev);
    return ev;
  }

  junctionBusy(v, c) {
    for (const o of this.vehicles) {
      if (o === v || o.claim !== v.e.to || o.e.id === v.e.id) continue;
      if (o.claimTurn === 'left' && c.turn === 'left') continue;
      return true;
    }
    return false;
  }

  /** Something coming the other way in the lane we'd pass in, within `range` metres. */
  oncoming(v, range) {
    for (const o of this.vehicles) {
      if (o === v || o.dx * v.dx + o.dz * v.dz > -0.5) continue;
      const relx = o.x - v.x, relz = o.z - v.z;
      const ahead = relx * v.dx + relz * v.dz;
      if (ahead < -2 || ahead > range) continue;
      const lat = relx * -v.dz + relz * v.dx;
      if (lat > 1.5 && lat < 6.5) return true;
      if (Math.abs(lat) < 1.6) return true;
    }
    return false;
  }

  /** Circles of a vehicle's body. */
  circles(v) {
    if (v.kind !== 'car') return [[v.x, v.z, v.radius]];
    const h = this.T.carHalf;
    return [[v.x + v.dx * h, v.z + v.dz * h, v.radius], [v.x - v.dx * h, v.z - v.dz * h, v.radius]];
  }

  collidePlayer(b, ev) {
    const T = this.T, br = (b.tune && b.tune.radius) || 0.6;
    for (const v of this.vehicles) {
      if (Math.abs(v.x - b.x) > 8 || Math.abs(v.z - b.z) > 8) continue;
      let hit = false, impact = 0;
      for (const [cx, cz, r] of this.circles(v)) {
        const dx = b.x - cx, dz = b.z - cz, d = Math.hypot(dx, dz), minD = r + br;
        if (d >= minD || d < 1e-4) continue;
        const nx = dx / d, nz = dz / d;
        b.x += nx * (minD - d); b.z += nz * (minD - d);
        const rel = (b.vx - v.dx * v.speed) * nx + (b.vz - v.dz * v.speed) * nz;
        if (rel < 0) {
          b.vx -= (1 + T.restitution) * rel * nx; b.vz -= (1 + T.restitution) * rel * nz;
          impact = Math.max(impact, -rel);
        }
        hit = true;
      }
      const d = Math.hypot(v.x - b.x, v.z - b.z);
      const relSpeed = Math.hypot(b.vx - v.dx * v.speed, b.vz - v.dz * v.speed);
      if (hit && impact >= T.hitMin && v.hitCd <= 0) {
        v.hitCd = 1.2; v.stun = 1.2; v.stop = Math.max(v.stop, 1.3); v.speed *= 0.3;
        ev.push({ type: 'hit', v, impact, hard: impact > 9.5, x: (v.x + b.x) / 2, z: (v.z + b.z) / 2,
          text: say(v.kind === 'car' ? 'hitCar' : v.kind === 'rival' ? 'hitRival' : 'hitMoto', this.R) });
      } else if (!hit && d < 6 && relSpeed > 7 && v.passCd <= 0) {
        v.passCd = 4;
        ev.push({ type: d < 2.6 + (v.kind === 'car' ? 1 : 0) && relSpeed > 11 ? 'nearMiss' : 'passBy', v, relSpeed, x: v.x, z: v.z });
      }
    }
  }

  /** Plain data for tests / debug. */
  snapshot() {
    return this.vehicles.map((v) => ({ id: v.id, kind: v.kind, company: v.company, x: v.x, z: v.z, heading: v.heading, speed: v.speed, shift: v.shift, stop: v.stop, goalKind: v.goalKind }));
  }
}
