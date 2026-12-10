import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createNoise2D } from '@ee/noise';
import { add, buildField, constant, fbm, fieldSpecId, gradient, ridged, sampleGrid, type FieldSpec } from '@ee/field';

test('combinators', () => {
  assert.equal(add(constant(1), constant(2)).sample(0, 0), 3);
  const g = gradient({ sample: (x, y) => 3 * x - 2 * y }, 5, 5);
  assert.ok(Math.abs(g[0] - 3) < 1e-9 && Math.abs(g[1] + 2) < 1e-9);
});

test('octave fields stay in range', () => {
  const n = createNoise2D(3);
  const f = fbm(n, { octaves: 6, seed: 1 });
  const r = ridged(n, { octaves: 5, seed: 1 });
  for (let i = 0; i < 5000; i++) {
    const x = i * 0.731;
    const y = i * 0.377;
    const a = f.sample(x, y);
    const b = r.sample(x, y);
    assert.ok(a >= -1 && a <= 1, `fbm ${a}`);
    assert.ok(b >= 0 && b <= 1, `ridged ${b}`);
  }
});

test('sampleGrid includes both edges, row-major', () => {
  const grid = sampleGrid({ sample: (x, y) => x + 10 * y }, { x0: 0, y0: 0, width: 2, height: 1, cols: 3, rows: 2 });
  assert.deepEqual([...grid], [0, 1, 2, 10, 11, 12]);
});

test('a spec builds the same field as code, and has a stable id', () => {
  const spec: FieldSpec = {
    op: 'remap',
    from: [-1, 1],
    to: [0, 120],
    source: { op: 'fbm', octaves: 5, seed: 9, source: { op: 'frequency', value: 1 / 300, source: { op: 'noise', seed: 9 } } },
  };
  const fromSpec = buildField(spec);
  const byHand = fbm({ sample: (x, y) => createNoise2D(9).sample(x / 300, y / 300) }, { octaves: 5, seed: 9 });
  for (const [x, y] of [[0, 0], [123.4, -56.7], [1000, 2000]] as const) {
    assert.ok(Math.abs(fromSpec.sample(x, y) - (byHand.sample(x, y) + 1) * 60) < 1e-9);
  }
  const reordered = JSON.parse('{"to":[0,120],"from":[-1,1],"source":' + JSON.stringify(spec.source) + ',"op":"remap"}');
  assert.equal(fieldSpecId(spec), fieldSpecId(reordered));
  assert.throws(() => buildField({ op: 'nope' } as unknown as FieldSpec), /unknown op/);
});
