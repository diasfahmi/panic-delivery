// Motorbike handling + collision, in a tiny test world.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBike, stepBike, BIKE_TUNE as T } from '../../src/vehicle/motorbike.js';
import { CollisionWorld } from '../../src/world/collision.js';

const DT = 1 / 60;
function makeWorld({ boxes = [], bumps = [], potholes = [], grassX = Infinity } = {}) {
  return {
    collision: new CollisionWorld(boxes, 400),
    bumps, potholes,
    surfaceAt: (x) => (x > grassX ? { grip: 0.7, speed: 0.6 } : { grip: 1, speed: 1 }),
    groundAt: () => 1,
  };
}
function run(b, input, seconds, world, events = []) {
  for (let i = 0; i < Math.round(seconds / DT); i++) events.push(...stepBike(b, input, DT, world));
  return events;
}
const spawn = () => createBike({ x: 50, z: 50, heading: 0 }); // facing +z

test('accelerates to top speed and no further', () => {
  const w = makeWorld(), b = spawn();
  run(b, { throttle: 1 }, 2.5, w);
  assert.ok(b.speed > 10 && b.speed < T.maxSpeed, `2.5s: ${b.speed}`);
  run(b, { throttle: 1 }, 5, w);
  assert.ok(Math.abs(b.speed - T.maxSpeed) < 0.6, `top: ${b.speed}`);
  assert.ok(b.z > 50 && Math.abs(b.x - 50) < 1e-6, 'drives straight forward (+z)');
});

test('boost goes faster, drains, then speed settles back and the tank refills', () => {
  const w = makeWorld(), b = spawn();
  run(b, { throttle: 1 }, 6, w);
  const ev = run(b, { throttle: 1, boost: true }, 1.4, w);
  assert.ok(ev.some((e) => e.type === 'boostStart'));
  assert.ok(b.speed > T.maxSpeed + 3, `boosted: ${b.speed}`);
  assert.ok(b.boost < 0.4, `drained: ${b.boost}`);
  run(b, { throttle: 1 }, 4, w);
  assert.ok(b.speed < T.maxSpeed + 0.8, `settles: ${b.speed}`);
  assert.ok(b.boost > 0.6 - 0.18 * 1.2, 'refills after the delay');
});

test('boost needs a minimum charge and empties', () => {
  const w = makeWorld(), b = spawn();
  run(b, { throttle: 1 }, 3, w);
  const ev = run(b, { throttle: 1, boost: true }, 3, w);
  assert.ok(ev.some((e) => e.type === 'boostEmpty'));
  b.boost = T.boostMinStart / 2; b.boosting = false; b.boostWait = 5;
  run(b, { throttle: 1, boost: true }, 0.2, w);
  assert.equal(b.boosting, false);
});

test('brakes to a stop in a short distance, then reverses slowly', () => {
  const w = makeWorld(), b = spawn();
  run(b, { throttle: 1 }, 8, w);
  const z0 = b.z;
  let t = 0;
  while (b.forward > 0.01 && t < 5) { stepBike(b, { throttle: -1 }, DT, w); t += DT; }
  assert.ok(b.z - z0 < 9, `stopping distance ${b.z - z0}`);
  run(b, { throttle: -1 }, 4, w);
  assert.ok(b.forward < -3 && b.forward >= -T.reverseMax - 1e-6, `reverse ${b.forward}`);
});

test('coasting slows down; cannot turn on the spot', () => {
  const w = makeWorld(), b = spawn();
  run(b, { steer: 1 }, 1, w);
  assert.equal(b.heading, 0);
  run(b, { throttle: 1 }, 3, w);
  const s = b.speed;
  run(b, {}, 2, w);
  assert.ok(b.speed < s - 2);
});

test('steering right turns right (heading decreases, bike moves towards its right)', () => {
  const w = makeWorld(), b = spawn();
  run(b, { throttle: 1 }, 2, w);
  const x0 = b.x;
  run(b, { throttle: 1, steer: 1 }, 0.6, w);
  assert.ok(b.heading < -0.5, `heading ${b.heading}`);
  assert.ok(b.x < x0 - 1, 'facing +z, right is -x');
  assert.ok(b.lean > 0.2, 'leans into the turn');
});

test('handbrake + steer at speed drifts (more slide) and ends on release', () => {
  const w = makeWorld();
  const a = spawn(), d = spawn();
  run(a, { throttle: 1 }, 2.5, w); run(d, { throttle: 1 }, 2.5, w);
  run(a, { throttle: 1, steer: 1 }, 0.5, w);
  const ev = run(d, { throttle: 1, steer: 1, handbrake: true }, 0.5, w);
  assert.ok(ev.some((e) => e.type === 'driftStart') && d.drifting);
  assert.ok(Math.abs(d.lateral) > Math.abs(a.lateral) * 2, `slip ${d.lateral} vs ${a.lateral}`);
  assert.ok(d.heading < a.heading, 'drifting turns tighter');
  const ev2 = run(d, { throttle: 1 }, 0.1, w);
  assert.ok(ev2.some((e) => e.type === 'driftEnd') && !d.drifting);
});

test('hitting a wall hard: crash event, wobble, never inside the wall', () => {
  const wall = { minX: 0, maxX: 100, minZ: 80, maxZ: 82, h: 5 };
  const w = makeWorld({ boxes: [wall] }), b = spawn();
  let maxZ = 0;
  const ev = [];
  for (let i = 0; i < 300; i++) { ev.push(...stepBike(b, { throttle: 1, boost: true }, DT, w)); maxZ = Math.max(maxZ, b.z); }
  const crash = ev.find((e) => e.type === 'crash');
  assert.ok(crash && crash.hard, `crash ${JSON.stringify(crash)}`);
  assert.ok(maxZ <= wall.minZ - T.radius + 1e-6, `max z ${maxZ}`);
  assert.ok(b.speed < 8);
});

test('rolling gently into a wall is not a crash', () => {
  const w = makeWorld({ boxes: [{ minX: 0, maxX: 100, minZ: 53, maxZ: 55, h: 5 }] }), b = spawn();
  const ev = run(b, { throttle: 0.3 }, 3, w);
  assert.ok(!ev.some((e) => e.type === 'crash'));
});

test('speed bump: big bounce when fast, nothing when slow', () => {
  const bump = { minX: 0, maxX: 100, minZ: 70, maxZ: 70.7 };
  const w = makeWorld({ bumps: [bump] });
  const fast = spawn(); fast.vz = 14;
  let maxY = 0; const ev = [];
  for (let i = 0; i < 120; i++) { ev.push(...stepBike(fast, { throttle: 1 }, DT, w)); maxY = Math.max(maxY, fast.y); }
  const e = ev.filter((x) => x.type === 'bump');
  assert.equal(e.length, 1);
  assert.ok(e[0].severity > 0.5 && maxY > 0.3, `sev ${e[0].severity}, y ${maxY}`);
  const slow = spawn(); slow.z = 66; slow.vz = 2;
  const ev2 = run(slow, { throttle: 0.05 }, 3, w);
  assert.ok(!ev2.some((x) => x.type === 'bump'));
});

test('pothole jolts', () => {
  const w = makeWorld({ potholes: [{ x: 50, z: 60, r: 0.8 }] }), b = spawn(); b.vz = 12;
  const ev = run(b, { throttle: 1 }, 1.5, w);
  assert.equal(ev.filter((e) => e.type === 'pothole').length, 1);
});

test('grass limits speed', () => {
  const w = makeWorld({ grassX: 0 }), b = spawn();
  run(b, { throttle: 1 }, 8, w);
  assert.ok(b.speed < T.maxSpeed * 0.62, `grass ${b.speed}`);
});

test('deterministic and never NaN under random input', () => {
  const boxes = [];
  for (let i = 0; i < 40; i++) boxes.push({ minX: (i * 37) % 300, maxX: ((i * 37) % 300) + 6, minZ: (i * 53) % 300, maxZ: ((i * 53) % 300) + 6, h: 6 });
  const sim = () => {
    const w = makeWorld({ boxes }), b = createBike({ x: 150, z: 150, heading: 1 });
    let s = 12345;
    const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let i = 0; i < 60 * 60; i++) {
      stepBike(b, { throttle: rnd() * 2 - 0.6, steer: rnd() * 2 - 1, handbrake: rnd() < 0.2, boost: rnd() < 0.3 }, DT, w);
      for (const k of ['x', 'z', 'vx', 'vz', 'heading', 'y']) assert.ok(Number.isFinite(b[k]), `${k} finite`);
    }
    return [b.x, b.z, b.heading];
  };
  assert.deepEqual(sim(), sim());
});
