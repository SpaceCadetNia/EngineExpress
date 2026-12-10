import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAsset } from '@ee/asset';
import { winterBroadleaf, snowConifer } from '@ee/vegetation';

for (const asset of [winterBroadleaf, snowConifer]) {
  test(`${asset.id} passes asset conformance`, () => {
    const r = checkAsset(asset, { seeds: [1, 2, 3, 4] });
    assert.ok(r.pass, JSON.stringify(r.checks.filter((c) => !c.pass)));
  });
}

test('trees reach roughly their requested height', () => {
  for (const asset of [winterBroadleaf, snowConifer]) {
    const out = asset.build({ seed: 7, params: { ...Object.fromEntries(Object.entries(asset.params).map(([k, v]) => [k, v.default])), height: 10 } });
    let top = -Infinity;
    for (let i = 1; i < out.mesh.positions.length; i += 3) top = Math.max(top, out.mesh.positions[i]!);
    assert.ok(top > 6 && top < 15, `${asset.id} top at ${top.toFixed(2)} m`);
  }
});

import { broadleaf, floweringGrass, SPECIES } from '@ee/vegetation';
test('seasonal broadleaf: every species conforms and carries season keys', () => {
  for (const species of Object.keys(SPECIES)) {
    const r = checkAsset(broadleaf, { params: { species, snow: 0.6 } });
    assert.ok(r.pass, `${species}: ${JSON.stringify(r.checks.filter((c: { pass: boolean }) => !c.pass))}`);
    const out = broadleaf.build({ seed: 3, params: { species, height: 0, leafDensity: 1, snow: 0 } });
    assert.ok(out.mesh.seasons && out.mesh.dither);
    // summer has more leaf present than midwinter
    let w = 0, s = 0;
    for (let v = 0; v < out.mesh.dither!.length; v++) { if (out.mesh.dither![v] === 0) continue; if (out.mesh.seasons![v * 16 + 3]! > out.mesh.dither![v]!) w++; if (out.mesh.seasons![v * 16 + 11]! > out.mesh.dither![v]!) s++; }
    assert.ok(s > w * 1.5, `${species}: summer ${s} vs winter ${w}`);
  }
});
test('flowering grass: every kind conforms; bluebells are spring only', () => {
  for (const kind of ['meadow', 'buttercup', 'bluebell', 'rough', 'wild']) {
    const r = checkAsset(floweringGrass, { params: { kind } });
    assert.ok(r.pass, `${kind}: ${JSON.stringify(r.checks.filter((c: { pass: boolean }) => !c.pass))}`);
  }
  const bb = floweringGrass.build({ seed: 1, params: { kind: 'bluebell', radius: 0.6, density: 1, flowers: 1, winterCover: 1 } });
  for (let v = 0; v < bb.mesh.dither!.length; v++) assert.equal(bb.mesh.seasons![v * 16 + 3], 0);
});

import { broadleafV2, floweringGrassV2 } from '@ee/vegetation';
import { resolveParams } from '@ee/asset';
test('new woodland assets conform across species, shrubs and sward families', () => {
  for (const species of Object.keys(SPECIES)) {
    const r = checkAsset(broadleafV2, { seeds: [1, 7], params: { species, depth: 2, snow: 0.3 } });
    assert.ok(r.pass, species + JSON.stringify(r.checks.filter(c => !c.pass)));
  }
  for (const habit of ['tree', 'shrub']) {
    const r = checkAsset(broadleafV2, { seeds: [2, 9], params: { species: 'hawthorn', habit, height: 2, depth: 2 } });
    assert.ok(r.pass, habit + JSON.stringify(r.checks.filter(c => !c.pass)));
  }
  for (const kind of ['meadow', 'rough', 'wild', 'bluebell']) {
    const r = checkAsset(floweringGrassV2, { seeds: [1, 7], params: { kind } });
    assert.ok(r.pass, kind + JSON.stringify(r.checks.filter(c => !c.pass)));
  }
});

test('sward roots fill square corners and keep edge blades at full height', () => {
  const mesh = floweringGrassV2.build({ seed: 7, params: resolveParams(floweringGrassV2, { radius: 1.5, density: 1, flowers: 0 }) }).mesh;
  const pieces = new Map<string, { x: number; z: number; height: number }>();
  for (let v = 0; v < mesh.positions.length / 3; v++) {
    const x = mesh.pivots![v * 4]!, z = mesh.pivots![v * 4 + 2]!, key = `${x},${z}`;
    const p = pieces.get(key) ?? { x, z, height: 0 }; p.height = Math.max(p.height, mesh.positions[v * 3 + 1]!); pieces.set(key, p);
  }
  const roots = [...pieces.values()];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) assert.ok(roots.some(p => p.x * sx > 1 && p.z * sz > 1), 'tile corners are populated');
  const mean = (p: typeof roots) => p.reduce((s, a) => s + a.height, 0) / p.length;
  const edge = roots.filter(p => Math.max(Math.abs(p.x), Math.abs(p.z)) > 1.1), centre = roots.filter(p => Math.max(Math.abs(p.x), Math.abs(p.z)) < 0.6);
  assert.ok(mean(edge) / mean(centre) > 0.85, 'edge height does not reveal clump footprints');
});

import { createHash } from 'node:crypto';
test('legacy and candidate vegetation geometry and season known answers remain distinct and reproducible', () => {
  const answers = [
    [broadleaf, 'a577520988c2f9a93a579cd69eacd2541d12158b0401041e58f5742f51baa828'],
    [floweringGrass, 'c5688f3b510869038708f7ccbd4b2a8e4a08a9cc4ae4fd68221bfb4268fb254b'],
    [broadleafV2, 'dfa1316824b46e1bade9c18a3aea6581b51def6f3c3a26d66ff7ad04857bf27d'],
    [floweringGrassV2, '15d2545aa14418b6216823b9552ffc6189b8755bd40a5d9af482f0ec84d002c5'],
  ] as const;
  for (const [asset, expected] of answers) {
    const m = asset.build({ seed: 7, params: resolveParams(asset, {}) }).mesh;
    const hash = createHash('sha256');
    for (const p of ['positions', 'normals', 'indices', 'seasons', 'pivots'] as const) {
      const data = m[p]; if (data) hash.update(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    }
    assert.equal(hash.digest('hex'), expected, asset.id + '@' + asset.version);
  }
});

test('candidate broadleaf keeps a bare winter skeleton and a much fuller summer canopy', () => {
  const out = broadleafV2.build({ seed: 7, params: resolveParams(broadleafV2, { species: 'birch', depth: 3 }) });
  const leaf = new Set<number>(), bark = new Set<number>();
  for (const group of out.mesh.groups) for (let i = group.start; i < group.start + group.count; i++) {
    if (group.material === 'foliage.leaf') leaf.add(out.mesh.indices[i]!);
    if (group.material === 'bark') bark.add(out.mesh.indices[i]!);
  }
  let winter = 0, summer = 0;
  for (const v of leaf) {
    const d = out.mesh.dither![v]!;
    if (out.mesh.seasons![v * 16 + 3]! > d) winter++;
    if (out.mesh.seasons![v * 16 + 11]! > d) summer++;
    assert.ok(out.mesh.pivots![v * 4 + 3]! >= 0, 'leaves retain growth/fall pivots');
  }
  assert.equal(winter, 0); assert.ok(summer > leaf.size * 0.95);
  for (const v of bark) for (const key of [3, 7, 11, 15]) assert.equal(out.mesh.seasons![v * 16 + key], 1);
});
