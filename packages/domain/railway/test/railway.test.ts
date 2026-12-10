import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAsset } from '@ee/asset';
import { offsetPath, pathLength, pointAt, track, telegraphLine } from '@ee/railway';

const curve = Array.from({ length: 21 }, (_, i) => {
  const a = (i / 20) * 0.6;
  return [Math.sin(a) * 150 - 0, 2 + i * 0.05, Math.cos(a) * -150 + 150] as [number, number, number];
});

test('railway.track passes asset conformance on a curve', () => {
  const r = checkAsset(track, { params: { path: curve } });
  assert.ok(r.pass, JSON.stringify(r.checks.filter((c) => !c.pass)));
});

test('railway.telegraph-line passes asset conformance', () => {
  const r = checkAsset(telegraphLine, { params: { path: curve } });
  assert.ok(r.pass, JSON.stringify(r.checks.filter((c) => !c.pass)));
});

test('rail heads sit at the path height; gauge is right', () => {
  const out = track.build({ seed: 1, params: { path: [[0, 5, 0], [0, 5, 20]], gauge: 1.435, railHeight: 0.141, sleeperSpacing: 0.76, sleeperLength: 2.6, snowDepth: 0 } });
  const g = out.mesh.groups.find((x) => x.material === 'rail')!;
  let top = -Infinity, minX = Infinity, maxX = -Infinity;
  for (let i = g.start; i < g.start + g.count; i++) {
    const v = out.mesh.indices[i]! * 3;
    top = Math.max(top, out.mesh.positions[v + 1]!);
    minX = Math.min(minX, out.mesh.positions[v]!);
    maxX = Math.max(maxX, out.mesh.positions[v]!);
  }
  assert.ok(Math.abs(top - 5) < 1e-4, `rail head at ${top}`);
  // outer faces: gauge + two head widths (2 x 0.07) = 1.575
  assert.ok(Math.abs(maxX - minX - 1.575) < 0.005, `outer width ${maxX - minX}`);
});

test('path helpers', () => {
  const p = [[0, 0, 0], [0, 0, 10]] as [number, number, number][];
  assert.equal(pathLength(p), 10);
  assert.deepEqual(pointAt(p, 5).p, [0, 0, 5]);
  // facing +Z, right is -X
  assert.equal(offsetPath(p, 2)[0]![0], -2);
});

import { resolveParams } from '@ee/asset';
test('telegraph crossarms span across straight and diagonal wire directions', () => {
  for (const angle of [0, Math.PI / 4, Math.PI / 2]) {
    const dx = Math.sin(angle), dz = Math.cos(angle);
    const out = telegraphLine.build({ seed: 5, params: resolveParams(telegraphLine, { path: [[0, 0, 0], [dx * 50, 0, dz * 50]], offset: 0, snow: 0 }) });
    const points: [number, number][] = [];
    for (const g of out.mesh.groups.filter(g => g.material === 'insulator')) for (let i = g.start; i < g.start + g.count; i++) {
      const v = out.mesh.indices[i]! * 3;
      const x = out.mesh.positions[v]!, z = out.mesh.positions[v + 2]!;
      if (Math.hypot(x, z) < 2) points.push([x * dz - z * dx, x * dx + z * dz]);
    }
    const span = (axis: number) => Math.max(...points.map(p => p[axis]!)) - Math.min(...points.map(p => p[axis]!));
    assert.ok(span(0) > 1.3 && span(1) < 0.15, 'insulators across line, not along it');
  }
});

import { createHash } from 'node:crypto';
test('railway.telegraph-line@2.0.0 known geometry', () => {
  const { mesh } = telegraphLine.build({ seed: 5, params: resolveParams(telegraphLine, { path: [[0, 0, 0], [0, 0, 50]], offset: 0, snow: 0 }) });
  const hash = createHash('sha256').update(new Uint8Array(mesh.positions.buffer)).update(new Uint8Array(mesh.indices.buffer)).digest('hex');
  assert.equal(hash, '4126065555d07585e08712c4a153e9a84914e7e2efb61d873282e736bb5a7655');
});
