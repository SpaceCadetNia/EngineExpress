import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rotationY, translation } from '@ee/math';
import { MeshWriter, bounds, mergeMeshes, transformMesh, triangleCount, validateMesh, type MeshData } from '@ee/mesh';

const ok = (m: MeshData) => {
  const r = validateMesh(m);
  assert.ok(r.pass, JSON.stringify(r.checks.filter((c) => !c.pass)));
  return r;
};

test('every primitive produces a valid mesh', () => {
  const w = new MeshWriter();
  w.material('a').box(0, 0, 0, 1, 2, 3);
  w.material('b').cylinder(0, 2, 0.5, 0.3, 12);
  w.lathe([[0, 0], [0.4, 0], [0.5, 0.3], [0.2, 0.8], [0, 0.9]], 16);
  w.sphere(3, 0, 0, 1, 12);
  w.tube([[0, 0, 0], [0, 1, 0.2], [0.3, 2, 0.5]], (t) => 0.2 * (1 - t) + 0.02, { segments: 6, capStart: true, capEnd: true });
  w.sweep([[-0.5, 0], [0.5, 0], [0.3, 0.2], [-0.3, 0.2]], [[0, 0, 0], [0, 0, 5], [2, 0, 10]], { closed: true });
  const m = w.build();
  const r = ok(m);
  assert.ok(r.triangles > 200);
  assert.deepEqual(m.groups.map((g) => g.material), ['a', 'b']);
});

test('transform stack applies to positions and normals', () => {
  const w = new MeshWriter();
  w.push().transform(translation(10, 0, 0)).transform(rotationY(Math.PI / 2)).box(0, 0, 0, 2, 2, 2).pop();
  w.box(0, 0, 0, 2, 2, 2);
  const m = w.build();
  ok(m);
  const b = bounds(m);
  assert.ok(Math.abs(b.max[0] - 11) < 1e-5 && Math.abs(b.min[0] + 1) < 1e-5);
  assert.throws(() => new MeshWriter().pop(), /stack is empty/);
});

test('winding is fixed from normals whatever order triangles are given in', () => {
  const w = new MeshWriter();
  const a = w.vertex([0, 0, 0], [0, 1, 0]);
  const b = w.vertex([1, 0, 0], [0, 1, 0]);
  const c = w.vertex([0, 0, 1], [0, 1, 0]);
  w.tri(a, b, c); // clockwise from above: must be flipped
  ok(w.build());
});

test('merge and transform keep meshes valid and groups combined', () => {
  const one = new MeshWriter().material('x').box(0, 0, 0, 1, 1, 1).build();
  const two = new MeshWriter().material('y').box(0, 0, 0, 1, 1, 1).material('x').box(2, 0, 0, 1, 1, 1).build();
  const merged = mergeMeshes([one, transformMesh(two, translation(0, 5, 0))]);
  ok(merged);
  assert.equal(triangleCount(merged), 36);
  assert.deepEqual(merged.groups.map((g) => [g.material, g.count]), [['x', 72], ['y', 36]]);
});

test('the validator catches each defect', () => {
  const good = new MeshWriter().material('m').box(0, 0, 0, 1, 1, 1).build();
  const fail = (m: MeshData, name: string) => assert.equal(validateMesh(m).checks.find((c) => c.name === name)?.pass, false, name);
  fail({ ...good, indices: Uint32Array.from([...good.indices.slice(0, -1), 999]) }, 'indices.in-range');
  const nan = good.positions.slice(); nan[0] = Number.NaN;
  fail({ ...good, positions: nan }, 'finite');
  const long = good.normals.slice(); long[0] = 2;
  fail({ ...good, normals: long }, 'normals.unit');
  fail({ ...good, groups: [{ material: 'm', start: 0, count: 6 }] }, 'groups.cover');
  const flipped = good.indices.slice();
  for (let i = 0; i < flipped.length; i += 3) { const t = flipped[i + 1]!; flipped[i + 1] = flipped[i + 2]!; flipped[i + 2] = t; }
  fail({ ...good, indices: flipped }, 'winding');
});

import { seasonize } from '@ee/mesh';
test('season keys: set per material, carried through merge and transform, validated', () => {
  const leaves = new MeshWriter().material('leaf').box(0, 0, 0, 1, 1, 1).material('bark').box(0, -2, 0, 0.3, 2, 0.3).build();
  const s = seasonize(leaves, () => [[0, 0, 0, 0], [0.4, 0.8, 0.3, 1], [0.1, 0.4, 0.1, 1], [0.9, 0.5, 0.1, 1]], 'leaf', (v) => 0.1 + (v % 7) / 10);
  assert.ok(validateMesh(s).pass, JSON.stringify(validateMesh(s).checks.filter((c) => !c.pass)));
  const plain = new MeshWriter().material('stone').box(5, 0, 0, 1, 1, 1).build();
  const merged = mergeMeshes([s, transformMesh(plain, translation(0, 1, 0))]);
  assert.ok(validateMesh(merged).pass);
  assert.equal(merged.seasons!.length, (merged.positions.length / 3) * 16);
  // the plain mesh keeps its colour all year and is always present
  const last = merged.positions.length / 3 - 1;
  assert.deepEqual([...merged.seasons!.slice(last * 16, last * 16 + 4)], [1, 1, 1, 1]);
  assert.equal(merged.dither![last], 0);
  const broken = { ...s, dither: new Float32Array(3) };
  assert.equal(validateMesh(broken).checks.find((c) => c.name === 'seasons')?.pass, false);
});
