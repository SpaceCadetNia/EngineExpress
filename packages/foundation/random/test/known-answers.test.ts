// Frozen outputs for the random.* contracts (v1). Recipes, seeds and caches all depend on these numbers:
// if one changes, every stored asset changes with it. A failure here means a breaking change. Bump the
// contract's major version and say so; never just update the numbers to make the test pass.
// pcg(0) = 129708002 matches the reference implementation of the PCG hash. The GPU (WGSL) twins must
// reproduce this same table.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Rng, contentHash, deriveSeed, hash2, hash3, hash4, pcg } from '@ee/random';

test('random.hash@1 known answers', () => {
  assert.deepEqual([0, 1, 2, 0xffffffff, 123456789].map(pcg), [129708002, 2831084092, 2055130248, 3861530882, 4272394698]);
  assert.equal(hash2(-3, 7), 2496090450);
  assert.equal(hash3(10, -20, 30), 1431526605);
  assert.equal(hash4(1, 2, 3, 4), 1787075052);
});

test('random.seed@1 known answers', () => {
  assert.equal(deriveSeed(1, 'trunk'), 2505623851);
  assert.equal(deriveSeed(1, 'leaves', 3), 229858493);
  const r = new Rng(2026);
  assert.deepEqual([r.nextU32(), r.nextU32(), r.nextU32()], [1588752412, 429169908, 3489657510]);
});

test('random.content@1 known answers', () => {
  assert.equal(contentHash({ op: 'noise', seed: 9 }), '632fee2abd784fcd');
});

import { hashArray } from '@ee/random';
test('random.content@1.1 hashArray known answers', () => {
  assert.equal(hashArray(new Float32Array([1, 2, 3])), hashArray(new Float32Array([1, 2, 3])));
  assert.notEqual(hashArray(new Float32Array([1, 2, 3])), hashArray(new Float32Array([1, 2, 4])));
  assert.match(hashArray(new Uint32Array([7])), /^[0-9a-f]{16}$/);
});
