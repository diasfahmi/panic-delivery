import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CollisionWorld } from '../../src/world/collision.js';

const box = { minX: 10, maxX: 20, minZ: 10, maxZ: 20, h: 5 };
const W = new CollisionWorld([box, { minX: 30, maxX: 40, minZ: 10, maxZ: 20, h: 1 }], 64);

test('circle is pushed out of a face', () => {
  const p = { x: 9.8, z: 15 };
  const c = W.resolveCircle(p, 0.5);
  assert.equal(c.length, 1);
  assert.ok(Math.abs(p.x - 9.5) < 1e-9 && p.z === 15);
  assert.deepEqual([c[0].nx, c[0].nz], [-1, 0]);
});

test('circle is pushed out of a corner diagonally', () => {
  const p = { x: 9.8, z: 9.8 };
  W.resolveCircle(p, 0.5);
  assert.ok(Math.hypot(p.x - 10, p.z - 10) >= 0.5 - 1e-9);
});

test('centre inside a box leaves through the nearest face', () => {
  const p = { x: 19, z: 15 };
  W.resolveCircle(p, 0.5);
  assert.ok(p.x >= 20.5 - 1e-9);
});

test('overlaps / segmentClear', () => {
  assert.ok(W.overlaps(10.2, 15, 0.5));
  assert.ok(!W.overlaps(5, 5, 0.5));
  assert.ok(W.segmentClear(0, 3, 15, 25, 3, 15) < 0.45, 'tall box blocks');
  assert.equal(W.segmentClear(25, 3, 15, 45, 3, 15), 1, 'low box (h 1) does not block a ray at y 3');
});
