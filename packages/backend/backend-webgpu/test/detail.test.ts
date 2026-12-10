import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useDetailed } from '../src/detail.ts';

test('nearby geometry selection has a stable dead band when the camera moves', () => {
  assert.equal(useDetailed(100 ** 2, 160), true);
  assert.equal(useDetailed(220 ** 2, 160), false);
  assert.equal(useDetailed(165 ** 2, 160, true), true, 'fine geometry persists just beyond the boundary');
  assert.equal(useDetailed(170 ** 2, 160, true), false);
  assert.equal(useDetailed(155 ** 2, 160, false), false, 'coarse geometry persists inside the dead band');
  assert.equal(useDetailed(150 ** 2, 160, false), true);
});
