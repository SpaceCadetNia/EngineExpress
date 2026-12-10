import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapPoint, mapViewUrl } from '../src/train-map.ts';
import { transferBuffers } from '../src/loading.ts';

test('train projection maps world centre and north into the map viewport', () => {
  const view = { left: 8, top: 8, size: 240, worldSize: 2600 };
  assert.deepEqual(mapPoint(0, 0, view), { x: 128, y: 128 });
  assert.deepEqual(mapPoint(-1300, -1300, view), { x: 8, y: 8 });
  assert.ok(mapPoint(0, -500, view).y < mapPoint(0, 0, view).y);
});

test('map navigation preserves time, pause state, seed and scene settings', () => {
  const query = new URLSearchParams('scene=/scenes/pastoral-dale.scene.json&seed=2&software=1&season=0.5');
  const map = new URLSearchParams(mapViewUrl(query, 'topo', 32.125, true).slice(1));
  assert.equal(map.get('time'), '32.125'); assert.equal(map.get('paused'), '1');
  assert.equal(map.get('seed'), '2'); assert.equal(map.get('software'), '1');
  const back = new URLSearchParams(mapViewUrl(map, undefined, 40, false).slice(1));
  assert.equal(back.has('view'), false); assert.equal(back.get('time'), '40.000');
});

test('scene transfer discovers shared buffers only once and handles cyclic plain data', () => {
  const shared = new Float32Array([1, 2, 3]);
  const data: Record<string, unknown> = { a: shared, b: shared.subarray(1), array: [new Uint8Array(2)] }; data.self = data;
  const buffers = transferBuffers(data);
  assert.equal(buffers.length, 2); assert.ok(buffers.includes(shared.buffer));
});
