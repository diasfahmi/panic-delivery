// Phase 3 living city: road graph, traffic, rival couriers, pedestrians, customer twists.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCity, G } from '../../src/world/cityPlan.js';
import { createWorld } from '../../src/world/world.js';
import { buildAddresses } from '../../src/world/addresses.js';
import { buildRoadGraph, pieceAt, LANE } from '../../src/npc/roads.js';
import { Traffic, TRAFFIC_TUNE } from '../../src/npc/traffic.js';
import { Pedestrians, PED_TUNE } from '../../src/npc/pedestrians.js';
import { COMPANIES, LINES } from '../../src/npc/npcLines.js';
import { JobSystem, JOB_TUNE } from '../../src/delivery/jobs.js';
import { _tables } from '../../src/delivery/dialogue.js';
import { rng } from '../../src/core/math.js';

const plan = buildCity();
const world = createWorld(plan);
const addresses = buildAddresses(plan, world.collision);
const DRIVABLE = new Set([G.ROAD, G.STREET, G.PLAZA, G.SIDEWALK]);
const mkTraffic = (seed = 3, counts) => new Traffic({ plan, world, seed, addresses, counts, avoid: plan.spawn });
const run = (tr, seconds, bike = null, peds = [], each = null) => {
  const ev = [];
  for (let i = 0; i < seconds * 60; i++) { for (const e of tr.update(1 / 60, bike, peds)) ev.push(e); if (each) each(i); }
  return ev;
};

// ------------------------------------------------------------------ roads
test('road graph: every lane and junction curve lies on the road, clear of buildings; no dead ends', () => {
  const g = buildRoadGraph();
  assert.ok(g.nodes.length > 25 && g.edges.length > 80);
  for (const e of g.edges) {
    const checks = [g.straight(e), ...g.nextEdges(e).map((f) => g.curve(e, f))];
    for (const p of checks) for (let t = 0; t <= 1; t += 0.05) {
      const q = pieceAt(p, t);
      assert.ok(DRIVABLE.has(plan.groundAt(q.x, q.z)), `edge ${e.id} off road at ${q.x},${q.z}`);
      assert.ok(!world.collision.overlaps(q.x, q.z, 0.9), `edge ${e.id} hits a building at ${q.x},${q.z}`);
    }
  }
  assert.ok(g.nodes.every((n) => n.out.length >= 2), 'no dead ends');
  // Connected: a route between any two nodes.
  for (let i = 0; i < g.nodes.length; i += 3) for (let j = 1; j < g.nodes.length; j += 4) if (i !== j) assert.ok(g.route(i, j), `route ${i}->${j}`);
});

test('traffic keeps LEFT: the lane is on the left of the direction of travel', () => {
  const g = buildRoadGraph();
  for (const e of g.edges) {
    const A = g.nodes[e.from], p = g.lanePoint(e, e.len / 2);
    const cx = A.x + e.dx * e.len / 2, cz = A.z + e.dz * e.len / 2;
    // left of heading (dx, dz) is (dz, -dx)  (x east, z south)
    const side = (p.x - cx) * e.dz + (p.z - cz) * -e.dx;
    assert.ok(Math.abs(side - LANE) < 1e-6, `edge ${e.id}`);
  }
  // Heading east, a vehicle drives on the north side (smaller z) of the road centre.
  const east = g.edges.find((e) => e.dx === 1);
  assert.ok(g.lanePoint(east, 5).z < g.nodes[east.from].z);
});

// ------------------------------------------------------------------ traffic
test('traffic: 3 minutes of driving stays on the road, keeps moving, never NaN', () => {
  const tr = mkTraffic(3);
  assert.equal(tr.vehicles.filter((v) => v.kind === 'rival').length, COMPANIES.length * TRAFFIC_TUNE.rivalsPerCompany);
  assert.ok(tr.vehicles.filter((v) => v.kind === 'car').length >= 6 && tr.vehicles.filter((v) => v.kind === 'moto').length >= 6);
  const still = new Map();
  let maxStill = 0, speedSum = 0, samples = 0;
  run(tr, 180, null, [], (i) => {
    if (i % 10) return;
    for (const v of tr.vehicles) {
      assert.ok(Number.isFinite(v.x) && Number.isFinite(v.z) && Number.isFinite(v.speed), `vehicle ${v.id}`);
      assert.ok(DRIVABLE.has(plan.groundAt(v.x, v.z)), `vehicle ${v.id} off road at ${v.x.toFixed(1)},${v.z.toFixed(1)}`);
      const s = v.speed < 0.2 && v.stop <= 0 ? (still.get(v.id) || 0) + 1 / 6 : 0;
      still.set(v.id, s); maxStill = Math.max(maxStill, s);
      speedSum += v.speed; samples++;
    }
  });
  assert.ok(maxStill < 14, `a vehicle stood still for ${maxStill.toFixed(1)} s (gridlock?)`);
  assert.ok(speedSum / samples > 5, `average speed ${(speedSum / samples).toFixed(1)}`);
});

test('traffic is deterministic for a seed', () => {
  const a = mkTraffic(9), b = mkTraffic(9);
  run(a, 20); run(b, 20);
  assert.deepEqual(a.snapshot(), b.snapshot());
});

test('rival couriers: one depot per fictional company, they stop at it and drop parcels at addresses', () => {
  const tr = mkTraffic(5);
  for (const co of COMPANIES) {
    assert.ok(tr.depots[co.key].booth, `${co.name} has a depot`);
    assert.doesNotMatch(co.name, /JNE|J&T|SICEPAT|ANTERAJA|NINJA|POS INDONESIA|LION|TIKI|GOJEK|GRAB|SHOPEE/i);
  }
  assert.ok(tr.dropSpots.length > 50);
  const stops = { depot: 0, drop: 0 };
  const ev = run(tr, 240, null, [], () => { for (const v of tr.vehicles) if (v.kind === 'rival' && v.stop > 0 && !v.counted) { v.counted = true; stops[v.stopped]++; } else if (v.stop <= 0) v.counted = false; });
  assert.ok(stops.depot >= 2, `depot stops ${stops.depot}`);
  assert.ok(stops.drop >= 3, `drop stops ${stops.drop}`);
  assert.ok(ev.some((e) => e.type === 'line' && LINES.rivalDrop.includes(e.text)));
});

/** A straight stretch for scripted tests: a long edge, with the vehicle at its start. */
function onLongEdge(tr, v) {
  const e = tr.graph.edges.filter((x) => x.len > 55).sort((p, q) => q.len - p.len)[0];
  Object.assign(v, { e, piece: tr.straight(e), onCurve: false, s: 0, speed: v.max, shift: 0, wantShift: 0, goal: null, stop: 0, passing: null });
  v.f = tr.chooseNext(v);
  tr.update(0, null, []);
  return e;
}

test('a car stuck behind the parked player brakes, honks, and never drives into the bike', () => {
  const tr = mkTraffic(4, { cars: 1, motos: 0, rivalsPerCompany: 0 });
  const car = tr.vehicles[0];
  const e = onLongEdge(tr, car);
  const p = tr.graph.lanePoint(e, 30);
  const bike = { x: p.x, z: p.z, vx: 0, vz: 0, tune: { radius: 0.6 } };
  let minGap = Infinity;
  const ev = run(tr, 6, bike, [], () => { minGap = Math.min(minGap, Math.hypot(car.x - bike.x, car.z - bike.z)); });
  assert.ok(ev.some((x) => x.type === 'honk'), 'honked');
  assert.ok(minGap > 2.5, `car came within ${minGap.toFixed(2)} m of the bike`);
  assert.ok(!ev.some((x) => x.type === 'hit'));
});

test('a rival overtakes a slow player and taunts them ("Duluan ya, Bang!")', () => {
  const tr = mkTraffic(6, { cars: 0, motos: 0, rivalsPerCompany: 1 });
  const rival = tr.vehicles[0];
  tr.vehicles.length = 1;
  const e = onLongEdge(tr, rival);
  const p = tr.graph.lanePoint(e, 14);
  const bike = { x: p.x, z: p.z, vx: e.dx * 3, vz: e.dz * 3, tune: { radius: 0.6 } };
  let ev = [], maxShift = 0;
  for (let i = 0; i < 60 * 8 && !ev.some((x) => x.type === 'overtake'); i++) {
    bike.x += bike.vx / 60; bike.z += bike.vz / 60;
    ev = ev.concat(tr.update(1 / 60, bike, []));
    maxShift = Math.max(maxShift, rival.shift);
  }
  const o = ev.find((x) => x.type === 'overtake');
  assert.ok(o, 'overtook');
  assert.ok(LINES.overtake.includes(o.text));
  assert.ok(maxShift > 2.5, 'swung out to pass');
  assert.ok(!ev.some((x) => x.type === 'hit'), 'without touching the bike');
});

test('riding into a car: the bike bounces off, the driver reacts, and a hit event reports the impact', () => {
  const tr = mkTraffic(4, { cars: 1, motos: 0, rivalsPerCompany: 0 });
  const car = tr.vehicles[0];
  onLongEdge(tr, car);
  car.speed = 0; car.stop = 5;
  const bike = { x: car.x - car.dx * 8, z: car.z - car.dz * 8, vx: car.dx * 12, vz: car.dz * 12, tune: { radius: 0.6 } };
  let hit = null;
  for (let i = 0; i < 90 && !hit; i++) {
    bike.x += bike.vx / 60; bike.z += bike.vz / 60;
    hit = tr.update(1 / 60, bike, []).find((x) => x.type === 'hit');
  }
  assert.ok(hit, 'hit');
  assert.ok(hit.impact > 8 && hit.impact < 20, `impact ${hit.impact}`);
  assert.ok(LINES.hitCar.includes(hit.text));
  assert.ok(bike.vx * car.dx + bike.vz * car.dz < 0, 'bike bounced back');
  const gap = Math.min(...tr.circles(car).map(([x, z]) => Math.hypot(bike.x - x, bike.z - z)));
  assert.ok(gap >= TRAFFIC_TUNE.radius.car + 0.6 - 1e-6, 'pushed out of the car');
  assert.ok(car.stun > 0);
});

test('vehicles brake for a pedestrian standing in the lane', () => {
  const tr = mkTraffic(4, { cars: 1, motos: 0, rivalsPerCompany: 0 });
  const car = tr.vehicles[0];
  const e = onLongEdge(tr, car);
  const p = tr.graph.lanePoint(e, 30);
  let minGap = Infinity;
  run(tr, 6, null, [{ x: p.x, z: p.z, down: false }], () => { minGap = Math.min(minGap, Math.hypot(car.x - p.x, car.z - p.z)); });
  assert.ok(minGap > 2.5, `stopped ${minGap.toFixed(2)} m from the pedestrian`);
});

// ------------------------------------------------------------------ pedestrians
test('pedestrians walk the pavements (never through walls), cross roads, and residents stand at their gates', () => {
  const P = new Pedestrians({ plan, world, seed: 4, addresses, avoid: plan.spawn });
  assert.equal(P.peds.filter((p) => !p.idle).length, PED_TUNE.walkers);
  assert.ok(P.peds.filter((p) => p.idle).length >= 6);
  const start = P.peds.map((p) => ({ x: p.x, z: p.z }));
  let crossing = 0;
  for (let i = 0; i < 60 * 90; i++) {
    P.update(1 / 60, null);
    if (i % 20) continue;
    for (const p of P.peds) {
      if (!p.idle) assert.ok(!world.collision.overlaps(p.x, p.z, 0.2), `ped ${p.id} in a wall at ${p.x.toFixed(1)},${p.z.toFixed(1)}`);
      if (p.state === 'cross') crossing++;
    }
  }
  assert.ok(crossing > 0, 'someone crossed a road');
  const moved = P.peds.filter((p, i) => !p.idle && Math.hypot(p.x - start[i].x, p.z - start[i].z) > 6).length;
  assert.ok(moved > PED_TUNE.walkers * 0.6, `${moved} walkers got somewhere`);
});

test('a pedestrian jumps out of the way of a fast bike, or falls over (and gets up) when hit', () => {
  const P = new Pedestrians({ plan, world, seed: 4, addresses, counts: { idlers: 0 } });
  const p = P.peds[0];
  p.lineCd = 0;
  const bike = { x: p.x - 14, z: p.z, vx: 14, vz: 0, tune: { radius: 0.6 } };
  const ev = [];
  for (let i = 0; i < 70; i++) { bike.x += bike.vx / 60; ev.push(...P.update(1 / 60, bike)); }
  const dodge = ev.find((e) => e.type === 'dodge' && e.ped === p);
  assert.ok(dodge && LINES.dodge.includes(dodge.text), 'dodged with a line');
  assert.ok(!ev.some((e) => e.type === 'hit'), 'not hit');

  // Pinned (already mid-dodge, going nowhere): a direct hit knocks them down.
  const q = P.peds[1];
  Object.assign(q, { state: 'dodge', timer: 5, vx: 0, vz: 0 });
  const b2 = { x: q.x - 3, z: q.z, vx: 10, vz: 0, tune: { radius: 0.6 } };
  let hit = null;
  for (let i = 0; i < 30 && !hit; i++) { b2.x += b2.vx / 60; hit = P.update(1 / 60, b2).find((e) => e.type === 'hit'); }
  assert.ok(hit && hit.ped === q && q.down, 'knocked down');
  assert.ok(b2.vx < 10 * 0.6, 'the bike lost speed');
  const later = [];
  for (let i = 0; i < 60 * (PED_TUNE.downTime + 0.5); i++) later.push(...P.update(1 / 60, null));
  assert.ok(later.some((e) => e.type === 'getUp' && e.ped === q) && !q.down, 'got up again');
});

// ------------------------------------------------------------------ customer twists
const mkJobs = (seed = 3) => new JobSystem({ addresses, pickup: plan.pickup, board: plan.board, seed });
function carryTwist(twist, { type = 'regular', seed = 8, personality = 'ramah' } = {}) {
  const J = mkJobs(seed);
  J.offers = [J.makeOffer(type)];
  const job = J.accept(J.offers[0].id);
  J.pickUp();
  Object.assign(job, { twist, personality, remaining: 60, timeLimit: 90 });
  return { J, job };
}

test('twists are rolled per job: never on the first easy job, never "absent" for COD', () => {
  const J = mkJobs(11);
  assert.equal(J.offers[0].twist, null);
  const counts = {};
  for (let i = 0; i < 2000; i++) { const o = J.makeOffer(); counts[o.twist] = (counts[o.twist] || 0) + 1; if (o.cod) assert.notEqual(o.twist, 'absent'); }
  const share = (k) => (counts[k] || 0) / 2000;
  for (const [k, p] of Object.entries(JOB_TUNE.twistChance)) assert.ok(Math.abs(share(k) - p) < (k === 'absent' ? 0.04 : 0.03), `${k}: ${share(k)}`);
  assert.ok(share('null') > 0.5);
});

test('absent customer: phone them, leave it with a neighbour (short reroute, rating max 4), or at the gate', () => {
  // Neighbour.
  let { J, job } = carryTwist('absent');
  let d = J.talk(job);
  assert.equal(d.stage, 'twist');
  assert.deepEqual(d.choices.map((c) => c.key), ['phone', 'neighbour', 'gate']);
  const before = job.address, rem = job.remaining;
  const r = J.answer(job, 'neighbour');
  assert.ok(r.reroute && r.reroute.job === job);
  assert.notEqual(job.address, before);
  assert.ok(Math.hypot(job.address.stand.x - before.stand.x, job.address.stand.z - before.stand.z) <= 45);
  assert.ok(job.remaining > rem, 'extra time for the ride next door');
  d = J.talk(job);
  assert.equal(d.stage, 'neighbour');
  const res = J.answer(job, d.choices[0].key).result;
  assert.ok(res.ok && res.rating <= 4);
  assert.ok(res.lines.some((l) => l.label === 'Dititip ke tetangga'));

  // Gate: delivered at once, but the rating suffers (more for fragile).
  ({ J, job } = carryTwist('absent', { type: 'fragile' }));
  J.talk(job);
  const g = J.answer(job, 'gate').result;
  assert.ok(g.ok && g.rating <= 3);
  assert.ok(g.lines.some((l) => l.label === 'Ditaruh di depan pagar'));

  // Phone: either they come out (normal handoff) or not (phone option gone).
  const outcomes = new Set();
  for (let seed = 1; seed < 30; seed++) {
    ({ J, job } = carryTwist('absent', { seed }));
    J.talk(job);
    const p = J.answer(job, 'phone');
    assert.ok(p.dialogue);
    outcomes.add(p.dialogue.stage);
    if (p.dialogue.stage === 'twist') assert.ok(!p.dialogue.choices.some((c) => c.key === 'phone'));
    else assert.ok(J.answer(job, p.dialogue.choices[0].key).result.ok);
  }
  assert.deepEqual([...outcomes].sort(), ['final', 'twist']);
});

test('"wait a moment": waiting costs every package time but pleases the customer; rushing does the opposite', () => {
  const rate = (key) => {
    const { J, job } = carryTwist('wait');
    const other = J.accept(J.offers[0].id); J.pickUp(); other.remaining = 80;
    J.talk(job);
    const d = J.answer(job, key).dialogue;
    assert.equal(d.stage, 'final');
    const lost = 80 - other.remaining;
    return { lost, rating: J.answer(job, 'quick').result.rating };
  };
  const w = rate('wait'), r = rate('rush');
  assert.equal(w.lost, JOB_TUNE.waitCost);
  assert.equal(r.lost, JOB_TUNE.rushCost);
  assert.ok(w.rating > r.rating, `${w.rating} vs ${r.rating}`);
});

test('wrong house ("Lho, kok rumah saya?") sends you next door; arguing first costs time', () => {
  for (const key of ['check', 'insist']) {
    const { J, job } = carryTwist('wrong');
    const d = J.talk(job);
    assert.match(d.line, /nggak pesen|salah rumah/);
    const before = job.address;
    const t0 = job.remaining;
    const r = J.answer(job, key);
    assert.ok(r.reroute);
    assert.notEqual(job.address, before);
    assert.equal(J.talk(job).stage, 'final', 'the real customer at the new address');
    if (key === 'insist') assert.ok(job.remaining < t0 + 60);
  }
});

test('"moved": a phone call on the way changes the address once, with more time and +20% pay; impatient customers ring', () => {
  const { J, job } = carryTwist('moved');
  const before = job.address, pay = job.pay;
  const ev = [];
  for (let i = 0; i < 60 * 40; i++) ev.push(...J.update(1 / 60));
  const calls = ev.filter((e) => e.type === 'call' && e.kind === 'moved');
  assert.equal(calls.length, 1);
  assert.notEqual(job.address, before);
  assert.ok(job.pay > pay && Math.abs(job.pay - pay * 1.2) <= 500);
  assert.match(calls[0].line, new RegExp(job.address.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.equal(J.talk(job).stage, 'final');

  const nag = carryTwist(null, { personality: 'buru' });
  const ev2 = [];
  for (let i = 0; i < 60 * 60; i++) ev2.push(...nag.J.update(1 / 60));
  const n = ev2.filter((e) => e.type === 'call' && e.kind === 'nag');
  assert.equal(n.length, 1);
  assert.ok(_tables.CALLS.buru.includes(n[0].line));
});

test('every twist line and choice is filled in (no {placeholders})', () => {
  const R = rng(5);
  for (let i = 0; i < 120; i++) {
    const twist = R.pick(['absent', 'wait', 'wrong']);
    const { J, job } = carryTwist(twist, { seed: 200 + i, personality: R.pick(['ramah', 'buru', 'cerewet', 'santai']) });
    let d = J.talk(job), steps = 0;
    while (d && steps++ < 4) {
      assert.ok(!/[{}]/.test(d.line), d.line);
      for (const c of d.choices) assert.ok(!/[{}]/.test(c.text), c.text);
      const r = J.answer(job, R.pick(d.choices).key);
      if (r.result) { assert.ok(!/[{}]/.test(r.result.reply)); break; }
      if (r.reroute) { assert.ok(!/[{}]/.test(r.reroute.line)); d = J.talk(job); } else d = r.dialogue;
    }
  }
});
