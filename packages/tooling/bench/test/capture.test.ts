import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspectFrame } from '../src/capture.ts';

test('captures reject black, uniform and incomplete readbacks', () => {
  assert.throws(() => inspectFrame(new Uint8Array(16), 2, 2), /empty or uniform/);
  assert.throws(() => inspectFrame(new Uint8Array(16).fill(128), 2, 2), /empty or uniform/);
  assert.throws(() => inspectFrame(new Uint8Array(12), 2, 2), /dimensions/);
});

test('capture metrics inspect RGB rather than opaque alpha', () => {
  const px = Uint8Array.from([0, 0, 0, 255, 40, 80, 120, 255]);
  assert.deepEqual(inspectFrame(px, 2, 1), { min: 0, max: 120, nonBlackFraction: 0.5 });
});
