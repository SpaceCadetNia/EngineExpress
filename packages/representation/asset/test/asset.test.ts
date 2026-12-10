import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MeshWriter } from '@ee/mesh';
import { material } from '@ee/material';
import { checkAsset, resolveParams, type AssetDescriptor } from '@ee/asset';

const block: AssetDescriptor = {
  id: 'test.block',
  version: '1.0.0',
  tier: 'generator',
  description: 'A box whose height comes from the seed.',
  frame: 'origin at the centre of the base, +Y up',
  params: { width: { type: 'number', default: 1, min: 0.1, description: 'metres' } },
  budget: { triangles: 12 },
  build({ seed, params }) {
    const h = 1 + (seed % 5) * 0.1;
    const w = params.width as number;
    return { mesh: new MeshWriter().material('stone').box(0, h / 2, 0, w, h, w).build(), materials: [material('stone', '#888888')] };
  },
};

test('a well-behaved asset passes', () => {
  const r = checkAsset(block);
  assert.ok(r.pass, JSON.stringify(r.checks.filter((c) => !c.pass)));
});

test('the suite catches non-determinism, missing materials, budget and bad params', () => {
  let calls = 0;
  const flaky: AssetDescriptor = { ...block, build: (i) => block.build({ ...i, seed: i.seed + calls++ }) };
  assert.equal(checkAsset(flaky).checks.find((c) => c.name === 'determinism')?.pass, false);
  const noMat: AssetDescriptor = { ...block, build: (i) => ({ ...block.build(i), materials: [] }) };
  assert.equal(checkAsset(noMat).checks.find((c) => c.name === 'materials.cover')?.pass, false);
  assert.equal(checkAsset({ ...block, budget: { triangles: 2 } }).checks.find((c) => c.name === 'budget')?.pass, false);
  assert.throws(() => resolveParams(block, { width: -1 }), /width must be >= 0.1/);
  assert.throws(() => resolveParams(block, { colour: 'red' }), /unknown parameter "colour"/);
});

import { partTransform, crossheadPin, crankPin, type Crank } from '@ee/asset';
import { transformPoint } from '@ee/math';

test('part motions: wheels roll forward, rods follow their pins exactly', () => {
  // a wheel of radius 1 rolled forward by a quarter turn: its top point moves forward and down
  const top = transformPoint(partTransform({ kind: 'spin', center: [1, 0], radius: 1 }, Math.PI / 2), 0, 2, 0);
  assert.ok(Math.abs(top[1] - 1) < 1e-9 && Math.abs(top[2] - 1) < 1e-9, `top went to ${top}`);
  const crank: Crank = { center: [0.9, -4], wheelRadius: 0.9, crankRadius: 0.38, phase: 0.7 };
  for (const d of [0, 0.5, 2, 7.3]) {
    // a point on a coupling rod at the crankpin stays on the crankpin
    const pin0 = crankPin(crank, 0), pin = crankPin(crank, d);
    const p = transformPoint(partTransform({ kind: 'orbit', crank }, d), 1, pin0[0], pin0[1]);
    assert.ok(Math.abs(p[1] - pin[0]) < 1e-9 && Math.abs(p[2] - pin[1]) < 1e-9);
    // the connecting rod's two ends stay on the crosshead pin and the crankpin
    const ch0 = crossheadPin(crank, 0.96, 3.5, 0), ch = crossheadPin(crank, 0.96, 3.5, d);
    const T = partTransform({ kind: 'conrod', crank, slideY: 0.96, rodLength: 3.5 }, d);
    const a = transformPoint(T, 1, ch0[0], ch0[1]);
    const b = transformPoint(T, 1, pin0[0], pin0[1]);
    assert.ok(Math.hypot(a[1] - ch[0], a[2] - ch[1]) < 1e-9, 'crosshead end');
    assert.ok(Math.hypot(b[1] - pin[0], b[2] - pin[1]) < 1e-9, 'crankpin end');
  }
});
