import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAsset } from '@ee/asset';
import { validateMesh } from '@ee/mesh';
import { checkTerrainQuery, checkTerrainSurface, corridor, fieldQuery, fieldTerrain, meshTerrainGrid, projectOnPath, ROLLING_HILLS, snow, terrainPatch } from '@ee/terrain';

test('terrain-query.field conforms', () => {
  const r = checkTerrainQuery(fieldQuery);
  assert.ok(r.pass, JSON.stringify(r.checks.filter((c) => !c.pass)));
});

test('surface.snow conforms', () => {
  const r = checkTerrainSurface(snow);
  assert.ok(r.pass, JSON.stringify(r.checks.filter((c) => !c.pass)));
});

test('a corridor levels the ground to its path and blends back', () => {
  const base = fieldTerrain(ROLLING_HILLS);
  const path = [[0, 5, -100], [0, 5, 100]] as const;
  const q = corridor(base, { path, halfWidth: 3, falloff: 10, depth: 0.5 });
  assert.ok(Math.abs(q.heightAt(1, 0) - 4.5) < 1e-9, 'inside: path level minus depth');
  assert.equal(q.heightAt(40, 0), base.heightAt(40, 0), 'outside: untouched');
  const mid = q.heightAt(8, 0);
  const lo = Math.min(4.5, base.heightAt(8, 0)), hi = Math.max(4.5, base.heightAt(8, 0));
  assert.ok(mid >= lo - 1e-9 && mid <= hi + 1e-9, 'falloff blends between the two');
  // facing +Z, a point at negative x is on the right
  assert.equal(projectOnPath(path, -2, 0).side, 1);
  assert.equal(projectOnPath(path, 2, 0).side, -1);
  const r = checkTerrainQuery({ ...fieldQuery, id: 'corridor-over-field', example: () => q });
  assert.ok(r.pass, JSON.stringify(r.checks.filter((c) => !c.pass)));
});

test('neighbouring grid patches share edge heights exactly', () => {
  const q = fieldTerrain(ROLLING_HILLS);
  const a = meshTerrainGrid(q, { x0: 0, z0: 0, width: 50, depth: 50, cols: 10, rows: 10 });
  const b = meshTerrainGrid(q, { x0: 50, z0: 0, width: 50, depth: 50, cols: 10, rows: 10 });
  assert.ok(validateMesh(a).pass && validateMesh(b).pass);
  for (let r = 0; r <= 10; r++) {
    const ia = (r * 11 + 10) * 3, ib = r * 11 * 3;
    assert.equal(a.positions[ia + 1], b.positions[ib + 1]);
  }
});

test('terrain.patch passes asset conformance', () => {
  const r = checkAsset(terrainPatch, { params: { resolution: 32 } });
  assert.ok(r.pass, JSON.stringify(r.checks.filter((c) => !c.pass)));
});

import { seasonal, checkTerrainSurface as _cts } from '@ee/terrain';
test('surface.seasonal: conforms, keys differ by season, mesher stores them', () => {
  assert.ok(_cts(seasonal as never).pass);
  const s = seasonal.example();
  const k = s.seasonsAt!(10, 20, 5, [0, 1, 0]);
  // winter frost is light, summer green is green-dominant
  assert.ok(k[0][0] > 0.3 && k[0][1] > 0.3);
  assert.ok(k[2][1] > k[2][0] && k[2][1] > k[2][2]);
});

test('projectOnPath: indexed search equals testing every segment', () => {
  const path: [number, number, number][] = [];
  for (let i = 0; i < 400; i++) path.push([Math.sin(i / 30) * 80, i * 0.1, i * 4 - 800]);
  const brute = (x: number, z: number) => {
    let best = { distance: Infinity, y: 0, along: 0, side: 0 }, acc = 0;
    for (let i = 0; i + 1 < path.length; i++) {
      const a = path[i]!, b = path[i + 1]!, dx = b[0] - a[0], dz = b[2] - a[2], len2 = dx * dx + dz * dz, segLen = Math.sqrt(len2);
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / len2));
      const d = Math.hypot(x - (a[0] + dx * t), z - (a[2] + dz * t));
      if (d < best.distance) best = { distance: d, y: a[1] + (b[1] - a[1]) * t, along: acc + segLen * t, side: Math.sign(dx * (z - a[2]) - dz * (x - a[0])) };
      acc += segLen;
    }
    return best;
  };
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
  for (let k = 0; k < 3000; k++) {
    const x = (rnd() - 0.5) * 900, z = (rnd() - 0.5) * 2200;
    const a = projectOnPath(path, x, z), b = brute(x, z);
    assert.equal(a.distance, b.distance);
    assert.equal(a.side, b.side);
    assert.ok(Math.abs(a.along - b.along) < 1e-6);
  }
});

import { pastoral, pastoralPlan } from '@ee/terrain';
test('pastoral plan shares surveyed boundaries and preserves open valley interiors', () => {
  const p = pastoralPlan(3);
  for (const [u, v] of [[0, 55], [-180, -61], [360, 490]]) {
    const [x, z] = p.toWorld(u!, v!);
    assert.ok(p.sample(x, z).edge < 1e-8);
    assert.deepEqual(p.sample(x, z), pastoralPlan(3).sample(x, z));
  }
  const [x, z] = p.toWorld(90, 100);
  assert.equal(p.sample(x, z).woodland, 0);
  assert.ok(p.sample(800, 100).rough > 0.9);
  assert.ok(p.sample(x, z, 0.7).rough > 0.9);
  assert.ok(checkTerrainSurface(pastoral as never).pass);
  assert.notDeepEqual(p.sample(x, z), pastoralPlan(4).sample(x, z));
});

import { createHash } from 'node:crypto';
test('surface.pastoral@1.0.0 known answer', () => {
  const s = pastoral.example();
  const keys = [[-91, 123], [450, -200], [900, 700]].map(([x, z]) => s.seasonsAt!(x!, z!, 0, [0, 1, 0]));
  assert.equal(createHash('sha256').update(JSON.stringify(keys)).digest('hex'), '86e31ed018d812ff52dae5ecea34017a3dc705e513257d4819f98d053fac199d');
});

import { drainage, terrainGuidance, meshDepressionWater, terrainFromField } from '@ee/terrain';
test('priority flood fills a closed bowl to its lowest boundary saddle and conserves runoff', () => {
  const n = 20, size = 200, stride = n + 1;
  const heights = Float64Array.from({ length: stride * stride }, (_, i) => ((i % stride * 10 - 100) ** 2 + (Math.floor(i / stride) * 10 - 100) ** 2) / 100);
  const a = drainage(heights, n), b = drainage(heights, n);
  assert.deepEqual(a, b);
  assert.equal(a.filled[10 * stride + 10], 100);
  assert.equal(a.depth[10 * stride + 10], 100);
  let runoff = 0;
  for (let i = 0; i < heights.length; i++) {
    const j = a.downstream[i]!;
    if (j < 0) runoff += a.flow[i]!;
    else {
      assert.ok(a.filled[j]! <= a.filled[i]!, 'flow follows a nonascending filled surface');
      let k = i, hops = 0;
      while (a.downstream[k]! >= 0) { k = a.downstream[k]!; assert.ok(++hops <= heights.length, 'no drainage cycles'); }
      assert.equal(a.catchments[i], k);
    }
  }
  assert.equal(runoff, heights.length);
});

test('contour geometry and tangent direction agree with an analytic hillside', () => {
  const ground = { heightAt: (x: number, z: number) => 0.2 * x + 0.1 * z, normalAt: () => [0, 1, 0] as [number, number, number] };
  const g = terrainGuidance(ground, 200, 20);
  assert.ok(g.contours.length > 20);
  for (const s of g.contours) for (const p of [s.a, s.b]) assert.ok(Math.abs(ground.heightAt(...p) - s.level) < 1e-8);
  const p = g.sample(0, 0);
  assert.ok(Math.abs(p.contour[0] * 0.2 + p.contour[1] * 0.1) < 1e-9);
  assert.ok(p.downhill[0] * 0.2 + p.downhill[1] * 0.1 < 0);
  assert.ok(g.depth.every(v => v < 1e-8), 'an open hillside has no impounded water');
});

test('closed depressions produce valid clipped water geometry; flat land does not', () => {
  const bowl = { heightAt: (x: number, z: number) => (x * x + z * z) / 100, normalAt: () => [0, 1, 0] as [number, number, number] };
  const water = meshDepressionWater(terrainGuidance(bowl, 200, 20));
  assert.ok(water.indices.length > 0 && validateMesh(water).pass);
  const flat = { ...bowl, heightAt: () => 0 };
  assert.equal(meshDepressionWater(terrainGuidance(flat, 200, 20)).indices.length, 0);
});

test('a ridge separates drainage destinations on its two sides', () => {
  const n = 20, stride = n + 1;
  const heights = Float64Array.from({ length: stride * stride }, (_, i) => -Math.abs(i % stride - 10) + Math.floor(i / stride) * 0.01);
  const g = drainage(heights, n);
  assert.notEqual(g.catchments[10 * stride + 5], g.catchments[10 * stride + 15]);
  for (const start of [10 * stride + 5, 10 * stride + 15]) {
    let i = start;
    while (g.downstream[i]! >= 0) { const j = g.downstream[i]!; assert.ok(heights[j]! <= heights[i]!); i = j; }
  }
});

import { groundwaterMap, moistureHabitat } from '@ee/terrain';
test('groundwater moisture follows known water and diminishes with distance and head depth', () => {
  const slope = { heightAt: (x: number) => Math.max(0, x) * 0.2, normalAt: () => [0, 1, 0] as [number, number, number] };
  const g = terrainGuidance(slope, 400, 40);
  const water = [{ path: [[0, 0, -200], [0, 0, 200]] as [number, number, number][], width: 8 }];
  const a = groundwaterMap(g, water), b = groundwaterMap(g, water);
  assert.deepEqual(a.moisture, b.moisture);
  assert.ok(a.sample(0, 0).moisture > 0.8);
  assert.ok(a.sample(-20, 0).moisture > a.sample(-150, 0).moisture);
  assert.ok(a.sample(-100, 0).moisture > a.sample(100, 0).moisture, 'an uphill bank has a deeper water table');
  assert.ok(a.sample(100, 0).waterDistance > a.sample(-100, 0).waterDistance, 'terrain barriers impede moisture spread');
  assert.ok(a.moisture.every(v => Number.isFinite(v) && v >= 0 && v <= 1));
  const broader = groundwaterMap(g, water, { spread: 300 });
  assert.ok(broader.sample(-150, 0).moisture > a.sample(-150, 0).moisture);
  assert.ok(moistureHabitat(0.7, 0.1).woodland > moistureHabitat(0.1, 0.1).woodland);
  assert.ok(moistureHabitat(0.7, 0.1).grass > moistureHabitat(0.1, 0.1).grass);
  assert.throws(() => groundwaterMap(g, water, { spread: 0 }), /parameters/);
});

test('groundwater remains finite without water and is seeded by closed-basin water', () => {
  const flat = { heightAt: () => 0, normalAt: () => [0, 1, 0] as [number, number, number] };
  const dry = groundwaterMap(terrainGuidance(flat, 200, 20));
  assert.ok(dry.waterDistance.every(Number.isFinite));
  assert.ok(dry.moisture.every(v => v < 0.3));
  const bowl = { ...flat, heightAt: (x: number, z: number) => (x * x + z * z) / 100 };
  const wet = groundwaterMap(terrainGuidance(bowl, 200, 20));
  assert.ok(wet.sample(0, 0).moisture > 0.9);
});

test('groundwater rules respond to moved water sources without scene-specific coordinates', () => {
  const flat = { heightAt: () => 0, normalAt: () => [0, 1, 0] as [number, number, number] };
  const g = terrainGuidance(flat, 400, 40);
  const reach = (x: number) => [{ path: [[x, 0, -200], [x, 0, 200]] as [number, number, number][], width: 8 }];
  const a = groundwaterMap(g, reach(0)), b = groundwaterMap(g, reach(80));
  assert.ok(Math.abs(a.sample(0, 0).moisture - b.sample(80, 0).moisture) < 1e-9);
  assert.ok(b.sample(80, 0).moisture > b.sample(-100, 0).moisture);
});
