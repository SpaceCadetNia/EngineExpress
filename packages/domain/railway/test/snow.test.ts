import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { checkAsset, resolveParams } from '@ee/asset';
import { track, trackSnow } from '@ee/railway';

const build = (seed: number, depth = 0.14) => trackSnow.build({seed, params: resolveParams(trackSnow, {path: [[0, 0, 0], [0, 0, 100]], snowDepth: depth})});
test('patchy track snow conforms and leaves both concealed and exposed sleeper areas', () => {
  assert.ok(checkAsset(trackSnow).pass);
  const {mesh} = build(3);
  const group = mesh.groups.find(g => g.material === 'snow')!;
  const heights = new Set<number>();
  for (let i = group.start; i < group.start + group.count; i++) {
    const v = mesh.indices[i]! * 3;
    if (Math.abs(mesh.positions[v]!) < 1.3) heights.add(mesh.positions[v + 1]!);
    assert.ok(mesh.positions[v + 1]! <= -0.044, 'rail heads remain clear');
  }
  const h = [...heights];
  assert.ok(h.some(y => y < -0.18), 'scoured patches reveal sleeper tops');
  assert.ok(h.filter(y => y > -0.17).length / h.length > 0.5, 'most of the centre remains covered');
});
test('snowless track preserves the original permanent way', () => {
  const params = resolveParams(trackSnow, {snowDepth: 0});
  assert.deepEqual(trackSnow.build({seed: 7, params}), track.build({seed: 7, params}));
});
test('patchy snow is reproducible and seed dependent', () => {
  const hash = (seed: number) => createHash('sha256').update(new Uint8Array(build(seed).mesh.positions.buffer)).digest('hex');
  assert.equal(hash(3), hash(3));
  assert.notEqual(hash(3), hash(4));
});
test('railway.track@2.0.0 snow geometry known answer', () => {
  const {mesh} = build(3);
  const hash = createHash('sha256').update(new Uint8Array(mesh.positions.buffer)).update(new Uint8Array(mesh.normals.buffer)).update(new Uint8Array(mesh.indices.buffer)).digest('hex');
  assert.equal(hash, 'fa35b935a2da7a2ca67a56ae32090308069a4dfe7333f63ad73cc7024aaac2ed');
});
