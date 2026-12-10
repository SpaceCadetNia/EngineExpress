import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clamp, fract, invLerp, lerp, mod, remap, smoothstep, smootherstep, v2, v3 } from '@ee/math';

test('scalar helpers follow WGSL semantics', () => {
  assert.equal(clamp(5, 0, 1), 1);
  assert.equal(clamp(-5, 0, 1), 0);
  assert.equal(lerp(2, 4, 0.5), 3);
  assert.equal(invLerp(2, 2, 7), 0);
  assert.equal(remap(5, 0, 10, 100, 200), 150);
  assert.equal(smoothstep(0, 1, 0.5), 0.5);
  assert.equal(smoothstep(0, 1, -1), 0);
  assert.equal(smootherstep(0, 1, 1.5), 1);
  assert.equal(fract(-0.25), 0.75);
  assert.equal(mod(-1, 4), 3);
});

test('vectors', () => {
  assert.deepEqual(v2.add([1, 2], [3, 4]), [4, 6]);
  assert.deepEqual(v3.cross([1, 0, 0], [0, 1, 0]), [0, 0, 1]);
  assert.equal(v3.length(v3.normalize([3, 4, 12])), 1);
  const r = v2.rotate([1, 0], Math.PI / 2);
  assert.ok(Math.abs(r[0]) < 1e-12 && Math.abs(r[1] - 1) < 1e-12);
});

import { compose, identity, lookAt, multiply, normalMatrix, perspective, transformNormal, transformPoint, translation, rotationY, scaling } from '@ee/math';

test('mat4: compose, transform, normals under non-uniform scale', () => {
  const m = multiply(translation(1, 2, 3), rotationY(Math.PI / 2));
  const p = transformPoint(m, 1, 0, 0);
  assert.ok(Math.abs(p[0] - 1) < 1e-9 && Math.abs(p[1] - 2) < 1e-9 && Math.abs(p[2] - 2) < 1e-9);
  assert.deepEqual([...multiply(identity(), m)], [...m]);
  // A 45-degree surface squashed in y: its normal must tilt toward y, not stay at 45 degrees.
  const s = scaling(1, 0.5, 1);
  const n = transformNormal(normalMatrix(s), Math.SQRT1_2, Math.SQRT1_2, 0);
  assert.ok(n[1] > n[0]);
  const c = compose([5, 0, 0], [0, Math.PI, 0], [2, 2, 2]);
  const q = transformPoint(c, 1, 0, 0);
  assert.ok(Math.abs(q[0] - 3) < 1e-9);
});

test('mat4: camera matrices put the target in the middle of the view', () => {
  const view = lookAt([0, 0, 10], [0, 0, 0]);
  const proj = perspective(Math.PI / 3, 1, 0.1, 100);
  const vp = multiply(proj, view);
  const x = vp[0]! * 0 + vp[4]! * 0 + vp[8]! * 0 + vp[12]!;
  const w = vp[3]! * 0 + vp[7]! * 0 + vp[11]! * 0 + vp[15]!;
  const z = vp[2]! * 0 + vp[6]! * 0 + vp[10]! * 0 + vp[14]!;
  assert.ok(Math.abs(x / w) < 1e-9);
  assert.ok(z / w > 0 && z / w < 1, 'depth within [0, 1]');
});

import { invert } from '@ee/math';
test('mat4: invert undoes a composed transform', () => {
  const m = multiply(perspective(1, 1.5, 0.1, 500), lookAt([3, 4, 5], [0, 1, 0]));
  const id = multiply(m, invert(m));
  for (let i = 0; i < 16; i++) assert.ok(Math.abs(id[i]! - (i % 5 === 0 ? 1 : 0)) < 1e-9, `element ${i}`);
});
