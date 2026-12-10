// Whole-mesh operations: transform, merge, and statistics.

import { normalMatrix, transformNormal, transformPoint, type Mat4 } from '@ee/math';
import type { MeshData } from './contract.ts';

export function transformMesh(m: MeshData, t: Mat4): MeshData {
  const n = normalMatrix(t);
  const positions = new Float32Array(m.positions.length);
  const normals = new Float32Array(m.normals.length);
  for (let i = 0; i < m.positions.length; i += 3) {
    const p = transformPoint(t, m.positions[i]!, m.positions[i + 1]!, m.positions[i + 2]!);
    const q = transformNormal(n, m.normals[i]!, m.normals[i + 1]!, m.normals[i + 2]!);
    positions.set(p, i);
    normals.set(q, i);
  }
  const out: MeshData = { positions, normals, colors: m.colors.slice(), indices: m.indices.slice(), groups: m.groups.map((g) => ({ ...g })) };
  if (m.seasons) out.seasons = m.seasons.slice();
  if (m.dither) out.dither = m.dither.slice();
  if (m.pivots) {
    out.pivots = new Float32Array(m.pivots.length);
    for (let i = 0; i < m.pivots.length; i += 4) {
      out.pivots.set(transformPoint(t, m.pivots[i]!, m.pivots[i + 1]!, m.pivots[i + 2]!), i);
      out.pivots[i + 3] = m.pivots[i + 3]!;
    }
  }
  return out;
}

/** Pivots for a mesh that has none: every vertex its own, not part of a piece. */
export function staticPivots(m: MeshData): Float32Array {
  const n = m.positions.length / 3;
  const p = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) p.set([m.positions[v * 3]!, m.positions[v * 3 + 1]!, m.positions[v * 3 + 2]!, -1], v * 4);
  return p;
}

/** Season keys for a mesh that has none: its own colours all year, always present. */
export function staticSeasons(m: MeshData): Float32Array {
  const n = m.positions.length / 3;
  const s = new Float32Array(n * 16);
  for (let v = 0; v < n; v++) for (let k = 0; k < 4; k++) s.set([m.colors[v * 3]!, m.colors[v * 3 + 1]!, m.colors[v * 3 + 2]!, 1], v * 16 + k * 4);
  return s;
}

export type SeasonKeys = [[number, number, number, number], [number, number, number, number], [number, number, number, number], [number, number, number, number]];

/**
 * Give the vertices used by one material (or all) season keyframes from their position, normal and
 * colour, and optionally a dither value. Vertices not touched keep their colour all year.
 */
export function seasonize(
  m: MeshData,
  fn: (position: [number, number, number], normal: [number, number, number], color: [number, number, number], vertex: number) => SeasonKeys,
  material?: string,
  dither?: (vertex: number) => number,
): MeshData {
  const seasons = m.seasons ? m.seasons.slice() : staticSeasons(m);
  const dith = m.dither ? m.dither.slice() : new Float32Array(m.positions.length / 3);
  const touched = new Uint8Array(m.positions.length / 3);
  for (const g of m.groups) {
    if (material && g.material !== material) continue;
    for (let i = g.start; i < g.start + g.count; i++) touched[m.indices[i]!] = 1;
  }
  for (let v = 0; v < touched.length; v++) {
    if (!touched[v]) continue;
    const k = v * 3;
    const keys = fn([m.positions[k]!, m.positions[k + 1]!, m.positions[k + 2]!], [m.normals[k]!, m.normals[k + 1]!, m.normals[k + 2]!], [m.colors[k]!, m.colors[k + 1]!, m.colors[k + 2]!], v);
    for (let j = 0; j < 4; j++) seasons.set(keys[j]!, v * 16 + j * 4);
    if (dither) dith[v] = dither(v);
  }
  return { ...m, seasons, dither: dith };
}

/** Merge meshes into one, combining groups that share a material. */
export function mergeMeshes(parts: readonly MeshData[]): MeshData {
  let verts = 0;
  for (const p of parts) verts += p.positions.length;
  const positions = new Float32Array(verts);
  const normals = new Float32Array(verts);
  const colors = new Float32Array(verts);
  const byMaterial = new Map<string, number[][]>();
  let base = 0;
  let at = 0;
  const anySeasons = parts.some((p) => p.seasons);
  const seasons = anySeasons ? new Float32Array((verts / 3) * 16) : null;
  const dither = anySeasons ? new Float32Array(verts / 3) : null;
  const anyPivots = parts.some((p) => p.pivots);
  const pivots = anyPivots ? new Float32Array((verts / 3) * 4) : null;
  for (const p of parts) {
    positions.set(p.positions, at);
    normals.set(p.normals, at);
    colors.set(p.colors, at);
    if (seasons && dither) {
      seasons.set(p.seasons ?? staticSeasons(p), (at / 3) * 16);
      if (p.dither) dither.set(p.dither, at / 3);
    }
    if (pivots) pivots.set(p.pivots ?? staticPivots(p), (at / 3) * 4);
    for (const g of p.groups) {
      const idx = Array.from(p.indices.subarray(g.start, g.start + g.count), (i) => i + base);
      const list = byMaterial.get(g.material) ?? [];
      list.push(idx);
      byMaterial.set(g.material, list);
    }
    base += p.positions.length / 3;
    at += p.positions.length;
  }
  let total = 0;
  for (const lists of byMaterial.values()) for (const l of lists) total += l.length;
  const indices = new Uint32Array(total);
  const groups: MeshData['groups'] = [];
  let k = 0;
  for (const material of [...byMaterial.keys()].sort()) {
    const start = k;
    for (const l of byMaterial.get(material)!) {
      indices.set(l, k);
      k += l.length;
    }
    groups.push({ material, start, count: k - start });
  }
  const out: MeshData = { positions, normals, colors, indices, groups };
  if (seasons && dither) {
    out.seasons = seasons;
    out.dither = dither;
  }
  if (pivots) out.pivots = pivots;
  return out;
}

/** Materials a mesh uses, in group order. */
export function materialsOf(m: MeshData): string[] {
  return [...new Set(m.groups.map((g) => g.material))];
}

/**
 * Recolour the vertices used by one material (or all), from each vertex's position and normal: snow on
 * upward faces, moss on the shaded side, soot near a chimney. Returns a new mesh.
 */
export function recolor(
  m: MeshData,
  fn: (position: [number, number, number], normal: [number, number, number], current: [number, number, number]) => [number, number, number],
  material?: string,
): MeshData {
  const colors = m.colors.slice();
  const touched = new Uint8Array(m.positions.length / 3);
  for (const g of m.groups) {
    if (material && g.material !== material) continue;
    for (let i = g.start; i < g.start + g.count; i++) touched[m.indices[i]!] = 1;
  }
  for (let v = 0; v < touched.length; v++) {
    if (!touched[v]) continue;
    const k = v * 3;
    const c = fn([m.positions[k]!, m.positions[k + 1]!, m.positions[k + 2]!], [m.normals[k]!, m.normals[k + 1]!, m.normals[k + 2]!], [colors[k]!, colors[k + 1]!, colors[k + 2]!]);
    colors[k] = c[0];
    colors[k + 1] = c[1];
    colors[k + 2] = c[2];
  }
  return { ...m, colors };
}
