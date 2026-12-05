// Phase 2 delivery gameplay: addresses, package types, handling, damage, jobs, pay, rating, dialogue.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCity, AREA, N, TILE } from '../../src/world/cityPlan.js';
import { createWorld } from '../../src/world/world.js';
import { buildAddresses } from '../../src/world/addresses.js';
import { BIKE_TUNE, createBike, stepBike } from '../../src/vehicle/motorbike.js';
import { PACKAGE_TYPES, TYPE_KEYS, CARGO_SLOTS, cargoTune, damageFor } from '../../src/delivery/packages.js';
import { JobSystem, JOB_TUNE } from '../../src/delivery/jobs.js';
import { CUSTOMERS, PERSONALITY_KEYS, openDialogue, reply, codChoices, situation, _tables } from '../../src/delivery/dialogue.js';
import { rng } from '../../src/core/math.js';
import { NEW_PROFILE, recordResult, avgRating } from '../../src/core/profile.js';

const plan = buildCity();
const world = createWorld(plan);
const addresses = buildAddresses(plan, world.collision);
const mkJobs = (seed = 3) => new JobSystem({ addresses, pickup: plan.pickup, board: plan.board, seed });

// Reachability on a 1 m grid from the spawn, for a bike of the given radius.
function floodFrom(radius) {
  const S = N * TILE, free = new Uint8Array(S * S), seen = new Uint8Array(S * S);
  for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) free[z * S + x] = world.collision.overlaps(x + 0.5, z + 0.5, radius) ? 0 : 1;
  const q = [Math.floor(plan.spawn.z) * S + Math.floor(plan.spawn.x)];
  seen[q[0]] = 1;
  while (q.length) {
    const i = q.pop(), x = i % S, z = (i - x) / S;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, nz = z + dz, j = nz * S + nx;
      if (nx >= 0 && nz >= 0 && nx < S && nz < S && free[j] && !seen[j]) { seen[j] = 1; q.push(j); }
    }
  }
  return (x, z) => { for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (seen[(Math.floor(z) + dz) * S + Math.floor(x) + dx]) return true; return false; };
}

// ------------------------------------------------------------------ addresses
test('addresses exist in all four delivery areas, with unique ids and readable text', () => {
  for (const a of [AREA.RESIDENTIAL, AREA.KAMPUNG, AREA.MARKET, AREA.DOWNTOWN]) {
    assert.ok(addresses.filter((x) => x.area === a).length >= 10, `area ${a} has at least 10 addresses`);
  }
  assert.equal(new Set(addresses.map((a) => a.id)).size, addresses.length);
  for (const a of addresses) {
    assert.ok(a.title && a.detail && a.areaName, `text for ${a.id}`);
    assert.ok(!/undefined|NaN|\{/.test(a.title + a.detail), `no broken text in ${a.id}: ${a.title} / ${a.detail}`);
  }
});

test('every address stand point is free and reachable from the hub (normal bike)', () => {
  const reach = floodFrom(BIKE_TUNE.radius);
  const bad = addresses.filter((a) => world.collision.overlaps(a.stand.x, a.stand.z, BIKE_TUNE.radius) || !reach(a.stand.x, a.stand.z));
  assert.deepEqual(bad.map((a) => a.id), []);
});

test('an oversized (wider) bike can still reach every address, alleys included', () => {
  const r = cargoTune(BIKE_TUNE, ['oversized']).radius;
  const reach = floodFrom(r);
  const bad = addresses.filter((a) => world.collision.overlaps(a.stand.x, a.stand.z, r) || !reach(a.stand.x, a.stand.z));
  assert.deepEqual(bad.map((a) => a.id), []);
});

test('the pickup counter and the order board are reachable', () => {
  const reach = floodFrom(cargoTune(BIKE_TUNE, ['oversized']).radius);
  assert.ok(reach(plan.pickup.x, plan.pickup.z), 'pickup reachable even with an oversized load');
  assert.ok(!world.collision.overlaps(plan.pickup.x, plan.pickup.z, 1.0));
  assert.ok(floodFrom(BIKE_TUNE.radius)(plan.board.x + 2.5, plan.board.z));
});

// ------------------------------------------------------------------ package types
test('six package types, each different', () => {
  assert.deepEqual(TYPE_KEYS, ['regular', 'fragile', 'heavy', 'oversized', 'cod', 'special']);
  const sig = TYPE_KEYS.map((k) => { const P = PACKAGE_TYPES[k]; return JSON.stringify([P.slots, P.pay, P.time, P.damage, P.chip, P.handling, !!P.pristineBonus]); });
  assert.equal(new Set(sig).size, 6, 'no two types play the same');
  for (const k of TYPE_KEYS) assert.ok(PACKAGE_TYPES[k].name && PACKAGE_TYPES[k].desc && PACKAGE_TYPES[k].slots <= CARGO_SLOTS);
});

/** Top speed and a 90-degree turn time on open asphalt with the given cargo. */
function drive(types) {
  const tune = cargoTune(BIKE_TUNE, types);
  const flat = { collision: { resolveCircle: () => [] }, surfaceAt: () => ({ grip: 1, speed: 1 }), groundAt: () => 1, bumps: [], potholes: [] };
  const b = createBike({ x: 0, z: 0, heading: 0 }, tune);
  for (let i = 0; i < 60 * 8; i++) stepBike(b, { throttle: 1 }, 1 / 60, flat);
  const top = b.speed;
  const h0 = b.heading;
  let t = 0;
  while (Math.abs(b.heading - h0) < Math.PI / 2 && t < 10) { stepBike(b, { throttle: 1, steer: 1 }, 1 / 60, flat); t += 1 / 60; }
  return { top, turn: t, radius: tune.radius };
}

test('heavy cargo is slower and turns slower; oversized is wider; light cargo changes nothing', () => {
  const base = drive([]), heavy = drive(['heavy']), big = drive(['oversized']), fragile = drive(['fragile', 'cod']);
  assert.ok(heavy.top < base.top * 0.85, `heavy top speed ${heavy.top.toFixed(1)} < ${base.top.toFixed(1)}`);
  assert.ok(heavy.turn > base.turn * 1.1, `heavy turns slower (${heavy.turn.toFixed(2)}s vs ${base.turn.toFixed(2)}s)`);
  assert.ok(big.radius > base.radius * 1.4, 'oversized makes the bike wider');
  assert.ok(big.turn > base.turn * 1.15, 'oversized turns slower');
  assert.equal(fragile.top, base.top);
  assert.equal(cargoTune(BIKE_TUNE, []), BIKE_TUNE, 'no cargo = the original tune object');
  // Mixed load: strongest effect of each kind wins (not multiplied together).
  const mix = cargoTune(BIKE_TUNE, ['heavy', 'oversized']);
  assert.equal(mix.maxYaw, BIKE_TUNE.maxYaw * Math.min(PACKAGE_TYPES.heavy.handling.maxYaw, PACKAGE_TYPES.oversized.handling.maxYaw));
});

test('damage: fragile > regular > heavy on crashes; only fragile/special chip on bumps; scrapes do nothing', () => {
  const crash = { type: 'crash', impact: 9 };
  assert.ok(damageFor('fragile', crash) > damageFor('regular', crash));
  assert.ok(damageFor('regular', crash) > damageFor('heavy', crash));
  assert.equal(damageFor('regular', { type: 'crash', impact: 2 }), 0, 'tiny knocks are free');
  const bump = { type: 'bump', severity: 0.8 };
  assert.ok(damageFor('fragile', bump) > 5);
  assert.ok(damageFor('special', bump) > 0);
  for (const k of ['regular', 'heavy', 'oversized', 'cod']) assert.equal(damageFor(k, bump), 0, `${k} shrugs off bumps`);
  assert.equal(damageFor('fragile', { type: 'scrape' }), 0);
});

test('every job can be made on time: the shortest road path never needs an unfair average speed', () => {
  // Dijkstra on the 1 m grid from the counter (8-connected), then compare with each type's time limit.
  const S = N * TILE, D = new Int32Array(S * S).fill(1e9), buckets = [];
  const ok = new Uint8Array(S * S);
  for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) ok[z * S + x] = world.collision.overlaps(x + 0.5, z + 0.5, BIKE_TUNE.radius) ? 0 : 1;
  const s0 = Math.floor(plan.pickup.z) * S + Math.floor(plan.pickup.x);
  D[s0] = 0; buckets[0] = [s0];
  for (let d = 0; d < buckets.length; d++) for (const i of buckets[d] || []) {
    if (D[i] !== d) continue;
    const x = i % S, z = (i - x) / S;
    for (const [dx, dz, c] of [[1, 0, 10], [-1, 0, 10], [0, 1, 10], [0, -1, 10], [1, 1, 14], [1, -1, 14], [-1, 1, 14], [-1, -1, 14]]) {
      const nx = x + dx, nz = z + dz, j = nz * S + nx;
      if (nx < 0 || nz < 0 || nx >= S || nz >= S || !ok[j] || D[j] <= d + c) continue;
      D[j] = d + c; (buckets[d + c] ||= []).push(j);
    }
  }
  // Allowed share of the (cargo-adjusted) top speed, as an average over the whole trip.
  const share = { regular: 0.6, fragile: 0.6, cod: 0.6, heavy: 0.62, oversized: 0.62, special: 0.75 };
  for (const t of TYPE_KEYS) {
    const top = cargoTune(BIKE_TUNE, [t]).maxSpeed;
    let worst = 0, at = '';
    for (const a of addresses) {
      const man = Math.abs(a.stand.x - plan.pickup.x) + Math.abs(a.stand.z - plan.pickup.z);
      const limit = Math.round((JOB_TUNE.timeBase + man / JOB_TUNE.pace) * PACKAGE_TYPES[t].time);
      const need = D[Math.floor(a.stand.z) * S + Math.floor(a.stand.x)] / 10 / limit;
      if (need > worst) { worst = need; at = a.id; }
    }
    assert.ok(worst <= top * share[t], `${t}: worst trip needs ${worst.toFixed(1)} m/s average (${at}), allowed ${(top * share[t]).toFixed(1)}`);
  }
});

// ------------------------------------------------------------------ jobs
test('the first board has 4 offers, a nearby regular job first, and offers are deterministic per seed', () => {
  const J = mkJobs(11);
  assert.equal(J.offers.length, JOB_TUNE.offers);
  assert.equal(J.offers[0].type, 'regular');
  assert.ok(J.offers[0].dist < 170, `first job is not across town (${J.offers[0].dist} m)`);
  assert.deepEqual(mkJobs(11).offers.map((o) => o.address.id), J.offers.map((o) => o.address.id));
  for (const o of J.offers) {
    assert.ok(o.pay >= JOB_TUNE.basePay && o.pay % 500 === 0, `pay ${o.pay} is a round Rupiah amount`);
    assert.ok(o.timeLimit >= 10 && o.timeLimit < 200, `time limit ${o.timeLimit}`);
    assert.ok(Math.hypot(o.address.stand.x - plan.pickup.x, o.address.stand.z - plan.pickup.z) >= JOB_TUNE.minDistance);
  }
  assert.equal(new Set(J.offers.map((o) => o.address.id)).size, J.offers.length, 'no two offers to the same door');
});

test('over many boards every type, every area and every personality shows up', () => {
  const J = mkJobs(2), types = new Set(), areas = new Set(), pers = new Set();
  for (let i = 0; i < 300; i++) { const o = J.makeOffer(); types.add(o.type); areas.add(o.address.area); pers.add(o.personality); }
  assert.equal(types.size, 6); assert.equal(areas.size, 4); assert.equal(pers.size, PERSONALITY_KEYS.length);
});

test('special jobs pay more per metre and give less time; COD jobs carry a price and a bigger note', () => {
  const J = mkJobs(4);
  const sp = J.makeOffer('special'), reg = J.makeOffer('regular'), cod = J.makeOffer('cod');
  assert.ok(sp.pay / (JOB_TUNE.basePay + sp.dist * JOB_TUNE.payPerMetre) > 2);
  assert.ok(sp.timeLimit < (JOB_TUNE.timeBase + sp.dist / JOB_TUNE.pace) * 0.8);
  assert.equal(reg.cod, null);
  assert.ok(cod.cod.price > 0 && cod.cod.paid > cod.cod.price && cod.cod.price % 500 === 0);
});

test('cargo space: 3 slots; oversized fills the bike; accepting refills the board', () => {
  const J = mkJobs(5);
  J.offers = ['oversized', 'regular', 'heavy', 'fragile'].map((t) => J.makeOffer(t));
  const big = J.accept(J.offers[0].id);
  assert.ok(big && J.usedSlots() === 3);
  assert.equal(J.offers.length, 4, 'board refilled');
  assert.equal(J.accept(J.offers.find((o) => o.type === 'regular').id), null, 'no room left');
  const J2 = mkJobs(5);
  J2.offers = ['heavy', 'regular', 'fragile', 'cod'].map((t) => J2.makeOffer(t));
  assert.ok(J2.accept(J2.offers[0].id) && J2.accept(J2.offers[0].id));
  assert.equal(J2.usedSlots(), 3);
  assert.equal(J2.accept(999), null, 'unknown id');
});

test('job flow: target is the board, then the counter, then the address; timers only run after pickup', () => {
  const J = mkJobs(6);
  assert.equal(J.target().kind, 'board');
  const job = J.accept(J.offers[0].id);
  assert.equal(J.target().kind, 'pickup');
  J.update(10);
  assert.equal(job.remaining, job.timeLimit, 'timer waits until the package is picked up');
  assert.ok(J.nearPickup(plan.pickup.x, plan.pickup.z) && !J.nearPickup(plan.pickup.x + 10, plan.pickup.z));
  assert.deepEqual(J.pickUp().map((j) => j.id), [job.id]);
  assert.equal(J.target().kind, 'drop');
  assert.deepEqual([J.target().x, J.target().z], [job.address.stand.x, job.address.stand.z]);
  assert.equal(J.destinationAt(job.address.stand.x + 1, job.address.stand.z), job);
  assert.equal(J.destinationAt(job.address.stand.x + 30, job.address.stand.z), null);
  const ev = [];
  for (let i = 0; i < (job.timeLimit + 2) * 10; i++) ev.push(...J.update(0.1).map((e) => e.type));
  assert.deepEqual(ev, ['timeLow', 'late'], 'one warning, then one late notice');
});

test('tracking cycles through carried jobs', () => {
  const J = mkJobs(7);
  J.offers = ['regular', 'cod', 'fragile', 'regular'].map((t) => J.makeOffer(t));
  for (let i = 0; i < 3; i++) J.accept(J.offers[0].id);
  J.pickUp();
  const seen = new Set();
  for (let i = 0; i < 3; i++) seen.add(J.trackNext(1).id);
  assert.equal(seen.size, 3);
});

/** Accept + pick up one job of a type, then set its state for the handoff. */
function carry(type, { condition = 100, remaining = null, personality = 'ramah', seed = 8, twist = null } = {}) {
  const J = mkJobs(seed);
  J.offers = [J.makeOffer(type)];
  const job = J.accept(J.offers[0].id);
  J.pickUp();
  job.condition = condition; job.personality = personality; job.twist = twist; // twists have their own tests (npc.test.mjs)
  if (remaining !== null) job.remaining = remaining;
  return { J, job };
}

test('pay: on time beats late; pristine beats damaged; late pay never drops below the floor', () => {
  const fast = (() => { const { J, job } = carry('regular', { remaining: 60 }); return J.complete(job, 'quick'); })();
  const late = (() => { const { J, job } = carry('regular', { remaining: -20 }); return J.complete(job, 'quick'); })();
  const veryLate = (() => { const { J, job } = carry('regular', { remaining: -600 }); return J.complete(job, 'quick'); })();
  const dented = (() => { const { J, job } = carry('regular', { remaining: 60, condition: 50 }); return J.complete(job, 'quick'); })();
  assert.ok(fast.total > late.total && fast.total > dented.total);
  assert.ok(fast.lines.some((l) => l.label === 'Bonus cepat'));
  const pay = fast.job.pay;
  const lateCut = veryLate.lines.find((l) => l.label === 'Potongan telat').amount;
  assert.ok(pay + lateCut >= pay * JOB_TUNE.lateFloor - 500, 'late cut stops at the floor');
  assert.equal(fast.total, fast.lines.filter((l) => !l.note).reduce((s, l) => s + l.amount, 0), 'total = sum of the lines');
  assert.ok(fast.rating >= late.rating && late.rating >= veryLate.rating);
});

test('fragile pristine bonus; broken packages are refused for nothing', () => {
  const { J, job } = carry('fragile', { remaining: 30 });
  const r = J.complete(job, 'quick');
  assert.ok(r.lines.some((l) => l.label === 'Bonus mulus'));
  const b = carry('fragile', { condition: 0 });
  const d = b.J.talk(b.job);
  assert.equal(d.situation, 'broken');
  const rr = b.J.complete(b.job, d.choices[0].key);
  assert.equal(rr.ok, false); assert.equal(rr.total, 0); assert.equal(rr.rating, 1);
  assert.equal(b.J.active.length, 0, 'job is closed either way');
});

test('hits damage only carried packages, and report "broken" once', () => {
  const J = mkJobs(9);
  J.offers = ['fragile', 'heavy', 'regular', 'regular'].map((t) => J.makeOffer(t));
  const f = J.accept(J.offers[0].id), h = J.accept(J.offers[0].id);
  assert.deepEqual(J.hit({ type: 'crash', impact: 12 }), [], 'not picked up yet = no damage');
  J.pickUp();
  const ev = J.hit({ type: 'crash', impact: 12 });
  assert.ok(f.condition < h.condition, 'fragile took more damage than heavy');
  assert.ok(ev.length === 2);
  let all = [];
  for (let i = 0; i < 10; i++) all = all.concat(J.hit({ type: 'crash', impact: 14 }).filter((e) => e.job === f).map((e) => e.type));
  assert.equal(all.filter((t) => t === 'broken').length, 1);
  assert.equal(f.condition, 0);
});

test('COD: right change keeps the money, too much change costs the difference, too little angers the customer', () => {
  const run = (kind) => {
    const { J, job } = carry('cod', { remaining: 40, personality: 'ramah', seed: 12 });
    const d = J.talk(job);
    const ch = d.choices.find((c) => c.key === `cod:${kind}`);
    assert.ok(ch, `${kind} option offered`);
    return { res: J.complete(job, ch.key), job, d };
  };
  const right = run('right'), over = run('over'), under = run('under');
  assert.equal(right.d.choices.length, 3);
  assert.equal(new Set(right.d.choices.map((c) => c.change)).size, 3, 'three different amounts');
  assert.equal(right.d.choices.find((c) => c.key === 'cod:right').change, right.job.cod.paid - right.job.cod.price);
  assert.ok(right.res.total > over.res.total, 'overpaying change costs you');
  assert.ok(right.res.rating > under.res.rating, 'short change costs rating');
  assert.ok(/Rp/.test(right.d.line), 'the customer names the price');
});

test('personalities react differently to the same answer', () => {
  const rate = (personality, key) => { const { J, job } = carry('regular', { remaining: 40, personality }); return J.complete(job, key).rating; };
  assert.ok(rate('buru', 'quick') > rate('buru', 'chat'), 'busy customers hate small talk');
  assert.ok(rate('ramah', 'chat') >= rate('ramah', 'quick'));
  assert.ok(rate('cerewet', 'photo') > rate('buru', 'photo'), 'picky customers like proof photos');
});

test('ratings always stay between 1 and 5', () => {
  const R = rng(1);
  for (let i = 0; i < 300; i++) {
    const type = R.pick(TYPE_KEYS);
    const { J, job } = carry(type, { remaining: R.range(-200, 100), condition: R.range(0, 100), personality: R.pick(PERSONALITY_KEYS), seed: i });
    const d = J.talk(job);
    const r = J.complete(job, R.pick(d.choices).key);
    assert.ok(Number.isInteger(r.rating) && r.rating >= 1 && r.rating <= 5);
    assert.ok(Number.isFinite(r.total));
  }
});

// ------------------------------------------------------------------ dialogue
test('every personality has lines for every situation; replies exist for every choice', () => {
  for (const p of PERSONALITY_KEYS) {
    for (const sit of ['ok', 'late', 'damaged', 'broken']) assert.ok(_tables.OPENING[p][sit].length >= 2, `${p}/${sit}`);
    for (const k of ['quick', 'chat', 'photo', 'sorry']) for (const bad of [false, true]) {
      const [line, delta] = _tables.REPLY[p][k](bad);
      assert.ok(line.length > 5 && Number.isInteger(delta));
    }
  }
  assert.ok(CUSTOMERS.length >= 12);
});

test('dialogue text is fully filled in (no {placeholders}), choices are numbered keys the reply understands', () => {
  const R = rng(3);
  for (let i = 0; i < 200; i++) {
    const { J, job } = carry(R.pick(TYPE_KEYS), { remaining: R.range(-60, 60), condition: R.pick([100, 80, 40, 0]), personality: R.pick(PERSONALITY_KEYS), seed: 100 + i });
    const d = J.talk(job);
    assert.equal(d.situation, situation(job));
    assert.ok(!/[{}]/.test(d.line), d.line);
    assert.ok(d.choices.length >= 2 && d.choices.length <= 3);
    for (const c of d.choices) {
      assert.ok(!/[{}]/.test(c.text), c.text);
      const r = reply(job, c.key, rng(i));
      assert.ok(r.line && !/[{}]/.test(r.line));
    }
  }
});

test('COD change options never repeat an amount, even for small change', () => {
  for (const [price, paid] of [[49500, 50000], [45000, 50000], [99000, 100000], [100000, 100000], [23500, 50000]]) {
    const opts = codChoices({ cod: { price, paid } }, rng(price));
    assert.equal(new Set(opts.map((o) => o.change)).size, 3, `${price}/${paid}: ${opts.map((o) => o.change)}`);
    assert.ok(opts.every((o) => o.change >= 0));
  }
});

// ------------------------------------------------------------------ profile
test('profile records money, rating and counts', () => {
  const p = { ...NEW_PROFILE };
  recordResult(p, { ok: true, total: 15000, rating: 5 });
  recordResult(p, { ok: false, total: 0, rating: 1 });
  assert.equal(p.money, 15000); assert.equal(p.delivered, 1); assert.equal(p.refused, 1);
  assert.equal(avgRating(p), 3); assert.equal(p.bestPay, 15000);
});
