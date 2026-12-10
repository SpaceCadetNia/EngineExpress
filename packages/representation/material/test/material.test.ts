import { test } from 'node:test';
import assert from 'node:assert/strict';
import { material, srgb, validateMaterial } from '@ee/material';

test('sRGB hex converts to linear', () => {
  assert.deepEqual(srgb('#ffffff'), [1, 1, 1]);
  assert.deepEqual(srgb('#000000'), [0, 0, 0]);
  assert.ok(Math.abs(srgb('#808080')[0] - 0.2158605) < 1e-6);
  assert.throws(() => srgb('red'));
});

test('validation', () => {
  assert.deepEqual(validateMaterial(material('a', '#336633')), []);
  assert.equal(validateMaterial({ id: 'b', baseColor: [2, 0, 0], roughness: 0.5, metalness: 0 }).length, 1);
});
