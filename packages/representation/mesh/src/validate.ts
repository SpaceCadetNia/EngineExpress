// The mesh.meshdata@1 validator: every guarantee in contract.ts, checked, as a JSON report. Asset
// conformance runs it on everything an asset outputs.

import type { MeshData } from './contract.ts';

export interface MeshCheck {
  name: string;
  pass: boolean;
  detail: string;
}

export interface MeshReport {
  pass: boolean;
  vertices: number;
  triangles: number;
  checks: MeshCheck[];
}

export function validateMesh(m: MeshData): MeshReport {
  const checks: MeshCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const nv = m.positions.length / 3;

  add('layout', m.positions.length % 3 === 0 && m.normals.length === m.positions.length && m.colors.length === m.positions.length,
    `positions ${m.positions.length}, normals ${m.normals.length}, colors ${m.colors.length}`);
  add('triangles', m.indices.length % 3 === 0, `${m.indices.length} indices`);

  let outOfRange = 0;
  for (const i of m.indices) if (i >= nv) outOfRange++;
  add('indices.in-range', outOfRange === 0, `${outOfRange} indices >= ${nv} vertices`);

  let nonFinite = 0;
  for (const a of [m.positions, m.normals, m.colors]) for (const v of a) if (!Number.isFinite(v)) nonFinite++;
  add('finite', nonFinite === 0, `${nonFinite} non-finite values`);

  let badNormals = 0;
  for (let i = 0; i < m.normals.length; i += 3) {
    const l = Math.hypot(m.normals[i]!, m.normals[i + 1]!, m.normals[i + 2]!);
    if (Math.abs(l - 1) > 1e-3) badNormals++;
  }
  add('normals.unit', badNormals === 0, `${badNormals} normals not unit length`);

  if (m.seasons || m.dither) {
    const okLen = (m.seasons?.length ?? 0) === nv * 16 && (m.dither?.length ?? 0) === nv;
    let bad = 0;
    if (m.seasons) for (let i = 0; i < m.seasons.length; i++) { const v = m.seasons[i]!; if (!Number.isFinite(v) || v < 0 || ((i & 3) === 3 && v > 1)) bad++; }
    if (m.dither) for (const d of m.dither) if (!(d >= 0 && d < 1)) bad++;
    add('seasons', okLen && bad === 0, okLen ? `${bad} out-of-range season or dither values` : `seasons ${m.seasons?.length ?? 0} (want ${nv * 16}), dither ${m.dither?.length ?? 0} (want ${nv})`);
  }

  if (m.pivots) {
    let bad = 0;
    for (const v of m.pivots) if (!Number.isFinite(v)) bad++;
    add('pivots', m.pivots.length === nv * 4 && bad === 0, `pivots ${m.pivots.length} (want ${nv * 4}), ${bad} not finite`);
  }

  let badColors = 0;
  for (const c of m.colors) if (c < 0) badColors++;
  add('colors.non-negative', badColors === 0, `${badColors} negative colour components`);

  // groups: contiguous, in order, multiples of 3, covering every index exactly once
  let expect = 0;
  let groupProblem = '';
  for (const g of m.groups) {
    if (g.start !== expect) groupProblem ||= `group ${g.material} starts at ${g.start}, expected ${expect}`;
    if (g.count % 3 !== 0) groupProblem ||= `group ${g.material} count ${g.count} is not a multiple of 3`;
    if (!g.material) groupProblem ||= 'group without a material id';
    expect = g.start + g.count;
  }
  if (expect !== m.indices.length) groupProblem ||= `groups cover ${expect} of ${m.indices.length} indices`;
  add('groups.cover', groupProblem === '', groupProblem || `${m.groups.length} groups`);

  // winding agrees with vertex normals (allow a small share of disagreement on sharp, thin features)
  let disagree = 0;
  const P = m.positions, N = m.normals, I = m.indices;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t]! * 3, b = I[t + 1]! * 3, c = I[t + 2]! * 3;
    if (a >= P.length || b >= P.length || c >= P.length) continue;
    const ux = P[b]! - P[a]!, uy = P[b + 1]! - P[a + 1]!, uz = P[b + 2]! - P[a + 2]!;
    const vx = P[c]! - P[a]!, vy = P[c + 1]! - P[a + 1]!, vz = P[c + 2]! - P[a + 2]!;
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    const nx = N[a]! + N[b]! + N[c]!, ny = N[a + 1]! + N[b + 1]! + N[c + 1]!, nz = N[a + 2]! + N[b + 2]! + N[c + 2]!;
    if (fx * nx + fy * ny + fz * nz < 0) disagree++;
  }
  const tris = I.length / 3;
  add('winding', tris === 0 || disagree / tris < 0.01, `${disagree} of ${tris} triangles face against their normals`);

  return { pass: checks.every((c) => c.pass), vertices: nv, triangles: tris, checks };
}
