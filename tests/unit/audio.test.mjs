import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VoiceLimiter } from '../../src/audio/voiceLimiter.js';

test('same sound cannot retrigger faster than minInterval', () => {
  const L = new VoiceLimiter({ minInterval: 0.05 });
  assert.ok(L.allow('bump', 0, 0.3));
  assert.ok(!L.allow('bump', 0.01, 0.3));
  assert.ok(L.allow('bump', 0.06, 0.3));
});

test('at most maxPerSound overlapping copies; slots free up when they end', () => {
  const L = new VoiceLimiter({ maxPerSound: 2, minInterval: 0 });
  assert.ok(L.allow('crash', 0, 1)); assert.ok(L.allow('crash', 0.1, 1));
  assert.ok(!L.allow('crash', 0.2, 1));
  assert.ok(L.allow('crash', 1.05, 1), 'first copy ended');
});

test('global voice cap', () => {
  const L = new VoiceLimiter({ maxTotal: 3, minInterval: 0 });
  assert.ok(L.allow('a', 0, 5)); assert.ok(L.allow('b', 0, 5)); assert.ok(L.allow('c', 0, 5));
  assert.ok(!L.allow('d', 0, 5));
  assert.equal(L.count(0), 3);
  assert.equal(L.count(6), 0);
});

test('per-call overrides', () => {
  const L = new VoiceLimiter({ maxPerSound: 3, minInterval: 0.05 });
  assert.ok(L.allow('horn', 0, 0.3, { maxPerSound: 1, minInterval: 0 }));
  assert.ok(!L.allow('horn', 0.01, 0.3, { maxPerSound: 1, minInterval: 0 }));
});
