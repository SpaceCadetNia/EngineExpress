import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Rng, contentHash, deriveSeed, hash2, hash3, pcg, stableStringify, toUnit } from '@ee/random';

test('hashes are deterministic and spread', () => {
  assert.equal(pcg(1), pcg(1));
  assert.notEqual(hash2(1, 2), hash2(2, 1));
  assert.notEqual(hash3(0, 0, 1), hash3(0, 0, 2));
  // negative integers wrap rather than collide with their positive twins
  assert.notEqual(hash2(-1, 0), hash2(1, 0));
  let sum = 0;
  const n = 20000;
  for (let i = 0; i < n; i++) sum += toUnit(hash2(i, 7));
  assert.ok(Math.abs(sum / n - 0.5) < 0.01, 'toUnit mean near 0.5');
});

test('deriveSeed: named paths are independent and stable', () => {
  const s = 12345;
  assert.equal(deriveSeed(s, 'trunk'), deriveSeed(s, 'trunk'));
  assert.notEqual(deriveSeed(s, 'trunk'), deriveSeed(s, 'leaves'));
  assert.notEqual(deriveSeed(s, 'leaves', 0), deriveSeed(s, 'leaves', 1));
  assert.notEqual(deriveSeed(s, 'a', 'b'), deriveSeed(s, 'b', 'a'));
});

test('Rng: same seed, same stream; fork does not advance', () => {
  const a = new Rng(42);
  const b = new Rng(42);
  for (let i = 0; i < 100; i++) assert.equal(a.nextU32(), b.nextU32());
  const before = new Rng(7);
  const after = new Rng(7);
  after.fork('x');
  assert.equal(before.nextU32(), after.nextU32());
  const r = new Rng(1);
  for (let i = 0; i < 1000; i++) {
    const f = r.float();
    assert.ok(f >= 0 && f < 1);
    const k = r.int(3, 9);
    assert.ok(k >= 3 && k < 9 && Number.isInteger(k));
  }
});

test('content identity ignores key order and rejects lossy values', () => {
  assert.equal(stableStringify({ b: 1, a: [1, { d: 2, c: 3 }] }), '{"a":[1,{"c":3,"d":2}],"b":1}');
  assert.equal(contentHash({ x: 1, y: 2 }), contentHash({ y: 2, x: 1 }));
  assert.notEqual(contentHash({ x: 1 }), contentHash({ x: 2 }));
  assert.match(contentHash({}), /^[0-9a-f]{16}$/);
  assert.throws(() => stableStringify({ a: undefined }));
  assert.throws(() => stableStringify({ a: Number.NaN }));
});
