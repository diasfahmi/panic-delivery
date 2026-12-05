// Arcade motorbike (a "motor matic" scooter). Pure simulation on the XZ plane, no Three.js:
// rendering reads the state, tests drive it directly.
//
// Conventions: heading h, forward = (sin h, cos h), right = (-cos h, sin h).
// Steering right (steer > 0) turns clockwise seen from the rider = heading decreases.
import { clamp, damp, sign } from '../core/math.js';

export const BIKE_TUNE = {
  maxSpeed: 16,          // m/s (~58 km/h)
  boostMax: 22.5,        // m/s while boosting (~81 km/h)
  accel: 9.5,            // m/s^2 at standstill, fades towards top speed
  boostAccel: 9,
  overSpeedDecay: 1.6,   // how fast speed falls back after a boost (1/s)
  brake: 19,
  reverseMax: 3.6,
  reverseAccel: 5,
  coastDecel: 1.5,
  airDrag: 0.012,
  handbrakeDecel: 4.5,
  maxYaw: 2.5,           // rad/s
  fullTurnSpeed: 3.2,    // below this speed you can't turn as sharply (no turning on the spot)
  highSpeedYawLoss: 0.45,
  steerRate: 7,          // input smoothing (1/s)
  grip: 10,              // lateral grip (1/s): high = snappy arcade handling
  driftGrip: 1.7,
  driftYawMult: 1.5,
  driftMinSpeed: 6,
  boostDrain: 0.5,       // energy per second (1 = full tank)
  boostRegen: 0.18,
  boostRegenDelay: 1.2,
  boostMinStart: 0.2,
  radius: 0.6,
  restitution: 0.25,
  crashImpact: 4,        // m/s into a wall = a crash event
  hardCrashImpact: 9.5,  // = wobble / loss of control
  stunTime: 0.9,
  bumpMinSpeed: 3,
  potholeMinSpeed: 4,
  gravity: 30,
};

export function createBike(spawn, tune = BIKE_TUNE) {
  return {
    tune, x: spawn.x, z: spawn.z, heading: spawn.heading || 0, vx: 0, vz: 0,
    steer: 0, lean: 0, y: 0, vy: 0, pitch: 0,
    forward: 0, lateral: 0, speed: 0, rpm: 0.12, skid: 0,
    boost: 1, boosting: false, boostWait: 0,
    drifting: false, driftTime: 0, stun: 0, t: 0,
    wheelAngle: 0, inBump: -1, inPothole: -1, lastGround: null,
    throttle: 0, braking: false,
  };
}

/**
 * Advance the bike by dt. input: { throttle: -1..1, steer: -1..1, handbrake: bool, boost: bool }
 * world: { collision, surfaceAt(x,z) -> {grip, speed}, groundAt(x,z), bumps, potholes }
 * Returns an array of gameplay events ({ type: 'crash' | 'scrape' | 'bump' | 'pothole' | 'land' | 'boostStart' | 'boostEmpty' | 'driftStart' | 'driftEnd' | 'curb' }).
 */
export function stepBike(b, input, dt, world) {
  const T = b.tune, ev = [];
  b.t += dt;
  let throttle = clamp(input.throttle || 0, -1, 1);
  let steerIn = clamp(input.steer || 0, -1, 1);
  if (b.stun > 0) { // wobbling after a hard crash
    b.stun -= dt;
    steerIn = Math.sin(b.t * 18) * 0.35;
    throttle *= 0.25;
  }
  b.steer += clamp(steerIn - b.steer, -T.steerRate * dt, T.steerRate * dt);
  b.throttle = throttle;

  const fx = Math.sin(b.heading), fz = Math.cos(b.heading);
  const rx = -fz, rz = fx;
  let f = b.vx * fx + b.vz * fz;
  let l = b.vx * rx + b.vz * rz;
  const surf = world.surfaceAt(b.x, b.z);

  // ---- boost
  const wantBoost = input.boost && throttle > 0 && f > 1;
  const wasBoosting = b.boosting;
  if (wantBoost && b.boost > (wasBoosting ? 0 : T.boostMinStart)) {
    b.boosting = true;
    b.boost = Math.max(0, b.boost - T.boostDrain * dt);
    b.boostWait = T.boostRegenDelay;
    if (b.boost <= 0) { b.boosting = false; ev.push({ type: 'boostEmpty' }); }
  } else {
    b.boosting = false;
    if (b.boostWait > 0) b.boostWait -= dt; else b.boost = Math.min(1, b.boost + T.boostRegen * dt);
  }
  if (b.boosting && !wasBoosting) ev.push({ type: 'boostStart' });

  // ---- longitudinal
  const top = (b.boosting ? T.boostMax : T.maxSpeed) * surf.speed;
  b.braking = false;
  if (throttle > 0) {
    if (f < -0.3) { f = Math.min(0, f + T.brake * throttle * dt); b.braking = true; }
    else {
      const k = clamp(1 - (f / top) * (f / top), 0, 1);
      f += (T.accel * throttle * k + (b.boosting ? T.boostAccel : 0)) * dt;
    }
  } else if (throttle < 0) {
    if (f > 0.5) { f = Math.max(0, f - T.brake * -throttle * dt); b.braking = true; }
    else f = Math.max(-T.reverseMax, f - T.reverseAccel * -throttle * dt);
  } else {
    const decel = T.coastDecel + T.airDrag * f * f;
    f -= sign(f) * Math.min(Math.abs(f), decel * dt);
  }
  if (f > top) f -= (f - top) * damp(T.overSpeedDecay, dt);

  // ---- handbrake / drift
  const hb = !!input.handbrake;
  if (hb) f -= sign(f) * Math.min(Math.abs(f), T.handbrakeDecel * dt);
  if (!b.drifting && hb && f > T.driftMinSpeed && Math.abs(b.steer) > 0.2) { b.drifting = true; b.driftTime = 0; ev.push({ type: 'driftStart' }); }
  else if (b.drifting && (!hb || f < 3)) { b.drifting = false; ev.push({ type: 'driftEnd', time: b.driftTime }); }
  if (b.drifting) b.driftTime += dt;

  // ---- lateral grip, then recompose velocity on the current axes and turn
  const grip = (b.drifting ? T.driftGrip : T.grip) * surf.grip;
  l *= Math.exp(-grip * dt);
  b.vx = f * fx + l * rx;
  b.vz = f * fz + l * rz;
  const af = Math.abs(f);
  const turnable = clamp(af / T.fullTurnSpeed, 0, 1) * (1 - T.highSpeedYawLoss * clamp((af - 8) / (T.boostMax - 8), 0, 1));
  const yaw = T.maxYaw * b.steer * turnable * (f >= 0 ? 1 : -1) * (b.drifting ? T.driftYawMult : 1);
  b.heading -= yaw * dt;

  // ---- move + collide
  b.x += b.vx * dt; b.z += b.vz * dt;
  const contacts = world.collision.resolveCircle(b, T.radius);
  let impact = 0;
  for (const c of contacts) {
    const vn = b.vx * c.nx + b.vz * c.nz;
    if (vn < 0) {
      impact = Math.max(impact, -vn);
      b.vx -= (1 + T.restitution) * vn * c.nx;
      b.vz -= (1 + T.restitution) * vn * c.nz;
      const fr = 1 - 0.35 * Math.min(1, -vn / 8);
      const vn2 = b.vx * c.nx + b.vz * c.nz;
      const tx = b.vx - vn2 * c.nx, tz = b.vz - vn2 * c.nz;
      b.vx = vn2 * c.nx + tx * fr; b.vz = vn2 * c.nz + tz * fr;
    }
  }
  if (impact >= T.crashImpact) {
    const hard = impact >= T.hardCrashImpact;
    ev.push({ type: 'crash', impact, hard, x: b.x, z: b.z });
    if (hard) { b.stun = T.stunTime; b.vx *= 0.55; b.vz *= 0.55; b.vy = 3; if (b.drifting) { b.drifting = false; ev.push({ type: 'driftEnd', time: b.driftTime }); } }
  } else if (contacts.length && Math.hypot(b.vx, b.vz) > 3) ev.push({ type: 'scrape' });

  // ---- speed bumps / potholes / curbs
  const speedNow = Math.hypot(b.vx, b.vz);
  let inBump = -1;
  for (let i = 0; i < world.bumps.length; i++) {
    const q = world.bumps[i];
    if (b.x > q.minX - 0.1 && b.x < q.maxX + 0.1 && b.z > q.minZ - 0.1 && b.z < q.maxZ + 0.1) { inBump = i; break; }
  }
  if (inBump >= 0 && inBump !== b.inBump && speedNow > T.bumpMinSpeed) {
    const sev = clamp((speedNow - T.bumpMinSpeed) / 12, 0, 1);
    b.vy = Math.max(b.vy, 2 + 4 * sev);
    const k = 1 - 0.14 * sev; b.vx *= k; b.vz *= k;
    ev.push({ type: 'bump', kind: 'speedbump', severity: sev });
  }
  b.inBump = inBump;
  let inHole = -1;
  for (let i = 0; i < world.potholes.length; i++) {
    const p = world.potholes[i];
    if ((b.x - p.x) ** 2 + (b.z - p.z) ** 2 < p.r * p.r) { inHole = i; break; }
  }
  if (inHole >= 0 && inHole !== b.inPothole && speedNow > T.potholeMinSpeed) {
    const sev = 0.25 + 0.75 * clamp((speedNow - T.potholeMinSpeed) / 12, 0, 1);
    b.vy = Math.max(b.vy, 1.2 + 2.2 * sev);
    const k = 1 - 0.07 * sev; b.vx *= k; b.vz *= k;
    ev.push({ type: 'pothole', severity: sev });
  }
  b.inPothole = inHole;
  const g = world.groundAt ? world.groundAt(b.x, b.z) : null;
  if (b.lastGround !== null && g !== b.lastGround && (g === 4 || b.lastGround === 4) && speedNow > 5) ev.push({ type: 'curb' });
  b.lastGround = g;

  // ---- vertical bounce (visual + "air" feel)
  b.vy -= T.gravity * dt;
  b.y += b.vy * dt;
  if (b.y <= 0) { if (b.vy < -4.5) ev.push({ type: 'land', speed: -b.vy }); b.y = 0; b.vy = 0; }

  // ---- derived values for rendering / audio
  const f2 = b.vx * fx + b.vz * fz, l2 = b.vx * rx + b.vz * rz; // (axes before the turn: good enough)
  b.forward = f2; b.lateral = l2; b.speed = Math.hypot(b.vx, b.vz);
  const leanTarget = clamp(b.steer * clamp(af / 9, 0, 1) * 0.55 + (b.drifting ? b.steer * 0.2 : 0), -0.75, 0.75);
  b.lean += (leanTarget - b.lean) * damp(8, dt);
  b.pitch += ((b.braking ? 0.06 : throttle > 0 && af < 6 ? -0.05 : 0) - b.pitch) * damp(6, dt);
  const sp = clamp(af / T.maxSpeed, 0, 1.3);
  const rpmTarget = throttle > 0 ? 0.55 + 0.35 * sp + (b.boosting ? 0.12 : 0) : 0.12 + 0.28 * sp;
  b.rpm += (rpmTarget - b.rpm) * damp(rpmTarget > b.rpm ? 5 : 2.2, dt);
  const brakeSkid = b.braking && af > 7 ? 0.5 : 0;
  b.skid += (clamp(Math.max((Math.abs(l2) - 1.2) / 5, brakeSkid), 0, 1) - b.skid) * damp(10, dt);
  b.wheelAngle += f * dt / 0.3;
  return ev;
}
