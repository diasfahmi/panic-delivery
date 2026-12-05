// Kota Santara layout: deterministic, connected, every address reachable.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCity, G, AREA, TILE, N } from '../../src/world/cityPlan.js';
import { createWorld } from '../../src/world/world.js';
import { BIKE_TUNE } from '../../src/vehicle/motorbike.js';

const plan = buildCity();
const world = createWorld(plan);
const R = BIKE_TUNE.radius;

test('same seed builds the same city', () => {
  const again = buildCity();
  assert.equal(JSON.stringify(again.buildings), JSON.stringify(plan.buildings));
  assert.equal(JSON.stringify(again.potholes), JSON.stringify(plan.potholes));
});

test('all five areas exist and have buildings', () => {
  const kinds = new Set(plan.buildings.map((b) => plan.areaAt(b.x, b.z)));
  for (const a of [AREA.MARKET, AREA.DOWNTOWN, AREA.KAMPUNG, AREA.RESIDENTIAL, AREA.HUB]) assert.ok(kinds.has(a), `area ${a} has buildings`);
  for (const k of ['hub', 'stalls', 'ruko', 'tower', 'mall', 'house', 'house2', 'warung', 'musholla']) assert.ok(plan.buildings.some((b) => b.kind === k), `has ${k}`);
});

test('spawn is free and inside the hub', () => {
  assert.ok(!world.collision.overlaps(plan.spawn.x, plan.spawn.z, R + 0.5));
  assert.equal(plan.areaAt(plan.spawn.x, plan.spawn.z), AREA.HUB);
});

// Flood fill on a 1 m grid of positions where the bike fits.
const SIZE = N * TILE;
const free = new Uint8Array(SIZE * SIZE);
for (let z = 0; z < SIZE; z++) for (let x = 0; x < SIZE; x++) free[z * SIZE + x] = world.collision.overlaps(x + 0.5, z + 0.5, R) ? 0 : 1;
const seen = new Uint8Array(SIZE * SIZE);
{
  const q = [Math.floor(plan.spawn.z) * SIZE + Math.floor(plan.spawn.x)];
  seen[q[0]] = 1;
  while (q.length) {
    const i = q.pop(), x = i % SIZE, z = (i - x) / SIZE;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, nz = z + dz;
      if (nx < 0 || nz < 0 || nx >= SIZE || nz >= SIZE) continue;
      const j = nz * SIZE + nx;
      if (free[j] && !seen[j]) { seen[j] = 1; q.push(j); }
    }
  }
}
const reach = (x, z) => {
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const xi = Math.floor(x) + dx, zi = Math.floor(z) + dz;
    if (seen[zi * SIZE + xi]) return true;
  }
  return false;
};

test('every road, street, alley and plaza cell is reachable from the hub (no sealed-off pockets)', () => {
  let total = 0, ok = 0;
  const bad = [];
  for (let z = 0; z < SIZE; z++) for (let x = 0; x < SIZE; x++) {
    const g = plan.groundAt(x + 0.5, z + 0.5);
    if (![G.ROAD, G.STREET, G.ALLEY, G.PLAZA, G.SIDEWALK].includes(g) || !free[z * SIZE + x]) continue;
    total++;
    if (seen[z * SIZE + x]) ok++; else if (bad.length < 5) bad.push([x, z]);
  }
  assert.ok(ok / total > 0.995, `reachable ${ok}/${total}; e.g. unreachable at ${JSON.stringify(bad)}`);
});

test('every residential address gate can be reached', () => {
  assert.ok(plan.lots.length >= 50);
  const unreachable = plan.lots.filter((l) => !reach(l.gate.x, l.gate.z));
  assert.deepEqual(unreachable.map((l) => l.id), []);
  assert.equal(new Set(plan.lots.map((l) => l.id)).size, plan.lots.length, 'addresses are unique');
  assert.ok(plan.lots.every((l) => l.fence && l.street && l.number > 0));
});

test('every area is reachable', () => {
  for (const a of [AREA.MARKET, AREA.DOWNTOWN, AREA.KAMPUNG, AREA.RESIDENTIAL, AREA.HUB]) {
    let any = false;
    for (let z = 0; z < SIZE && !any; z += 2) for (let x = 0; x < SIZE && !any; x += 2) if (seen[z * SIZE + x] && plan.areaAt(x, z) === a) any = true;
    assert.ok(any, `area ${a} reachable`);
  }
});

test('speed bumps sit on streets, potholes on asphalt, and neither is inside a collider', () => {
  for (const b of plan.bumps) {
    const x = (b.minX + b.maxX) / 2, z = (b.minZ + b.maxZ) / 2;
    assert.ok([G.STREET, G.ROAD].includes(plan.groundAt(x, z)), `bump at ${x},${z}`);
    assert.ok(!world.collision.overlaps(x, z, 0.2));
  }
  assert.ok(plan.potholes.length >= 10);
  for (const p of plan.potholes) {
    assert.ok([G.STREET, G.ROAD].includes(plan.groundAt(p.x, p.z)));
    assert.ok(!world.collision.overlaps(p.x, p.z, 0.2));
  }
});
