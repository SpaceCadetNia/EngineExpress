// Conformance for terrain.query@1 and terrain.surface@1, as JSON reports.

import type { AnyTerrainSurface, TerrainQueryImplementation } from './contract.ts';

export interface Check { name: string; pass: boolean; value: number; limit: string }
export interface Report { contract: string; implementation: string; version: string; pass: boolean; checks: Check[] }

const points = (n: number): [number, number][] =>
  Array.from({ length: n }, (_, i) => [((i * 0.7548776662466927) % 1) * 600 - 300, ((i * 0.5698402909980532) % 1) * 600 - 300]);

export function checkTerrainQuery(impl: TerrainQueryImplementation): Report {
  const q = impl.example();
  const q2 = impl.example();
  const checks: Check[] = [];
  const add = (name: string, pass: boolean, value: number, limit: string) => checks.push({ name, pass, value: Number(value.toFixed(6)), limit });
  let mismatch = 0, nonFinite = 0, notUnit = 0, maxAngle = 0, maxJump = 0;
  for (const [x, z] of points(4000)) {
    const h = q.heightAt(x, z);
    if (h !== q2.heightAt(x, z)) mismatch++;
    if (!Number.isFinite(h)) nonFinite++;
    const n = q.normalAt(x, z);
    if (Math.abs(Math.hypot(...n) - 1) > 1e-6) notUnit++;
    // normal against the slope measured independently at a finer step
    const e = 0.05;
    const dx = (q.heightAt(x + e, z) - q.heightAt(x - e, z)) / (2 * e);
    const dz = (q.heightAt(x, z + e) - q.heightAt(x, z - e)) / (2 * e);
    const l = Math.hypot(dx, 1, dz);
    const dot = (-dx * n[0] + n[1] - dz * n[2]) / l;
    maxAngle = Math.max(maxAngle, (Math.acos(Math.min(1, dot)) * 180) / Math.PI);
    maxJump = Math.max(maxJump, Math.abs(q.heightAt(x + 0.01, z) - h) / 0.01);
  }
  add('determinism', mismatch === 0, mismatch, '== 0');
  add('finite', nonFinite === 0, nonFinite, '== 0');
  add('normals.unit', notUnit === 0, notUnit, '== 0');
  add('normals.match-slope', maxAngle < 8, maxAngle, 'max angle < 8 degrees');
  add('continuity', maxJump < 50, maxJump, 'max |dh/dx| at 1 cm < 50 (no cliffs or jumps)');
  return { contract: impl.contract, implementation: impl.id, version: impl.version, pass: checks.every((c) => c.pass), checks };
}

export function checkTerrainSurface(impl: AnyTerrainSurface): Report {
  const s = impl.example();
  const s2 = impl.example();
  const checks: Check[] = [];
  const add = (name: string, pass: boolean, value: number, limit: string) => checks.push({ name, pass, value: Number(value.toFixed(6)), limit });
  let mismatch = 0, outOfRange = 0;
  const normals: [number, number, number][] = [[0, 1, 0], [0.5, 0.866, 0], [0.9, 0.436, 0], [0, 0.6, 0.8]];
  for (const [x, z] of points(2000)) {
    for (const n of normals) {
      const c = s.colorAt(x, z, 10, n);
      const c2 = s2.colorAt(x, z, 10, n);
      if (c.some((v, i) => v !== c2[i])) mismatch++;
      if (c.some((v) => !Number.isFinite(v) || v < 0 || v > 1)) outOfRange++;
      if (s.seasonsAt) {
        const k = s.seasonsAt(x, z, 10, n), k2 = s2.seasonsAt!(x, z, 10, n);
        if (k.length !== 4) outOfRange++;
        for (let j = 0; j < 4; j++) {
          if (k[j]!.some((v, i) => v !== k2[j]![i])) mismatch++;
          if (k[j]!.some((v) => !Number.isFinite(v) || v < 0 || v > 1)) outOfRange++;
        }
      }
    }
  }
  add('determinism', mismatch === 0, mismatch, '== 0');
  add('range', outOfRange === 0, outOfRange, 'linear rgb in [0, 1]');
  return { contract: impl.contract, implementation: impl.id, version: impl.version, pass: checks.every((c) => c.pass), checks };
}
