// Feature: a corridor. Levels the ground along a 3D path to the path's own height (minus a depth),
// at full strength within halfWidth and blending back to natural ground over `falloff` metres.
// Railways, roads, canals and paths all use it; terrain does not need to know which.

import { smoothstep } from '@ee/math';
import { normalFromHeight, type TerrainQuery } from './contract.ts';

export interface CorridorSpec {
  /** Path points [x, y, z]; y is the level the corridor is cut or filled to. */
  path: readonly (readonly [number, number, number])[];
  halfWidth: number;
  falloff: number;
  /** Metres below the path level (a trackbed under ballast, a road base). Default 0. */
  depth?: number;
}

export interface PathProjection {
  /** Distance from the path in the ground plane. */
  distance: number;
  /** Interpolated path y at the nearest point. */
  y: number;
  /** Distance along the path to the nearest point. */
  along: number;
  /** Signed side: positive to the right of the direction of travel. */
  side: number;
}

/** Nearest point of a polyline to (x, z), in the ground plane. */
interface PathIndex {
  acc: Float64Array;
  /** Chunks of consecutive segments with their bounding boxes: [first, last, x0, z0, x1, z1]. */
  chunks: Float64Array;
  count: number;
}
const indexes = new WeakMap<object, PathIndex>();
const CHUNK = 16;

function indexPath(path: CorridorSpec['path']): PathIndex {
  const acc = new Float64Array(path.length);
  for (let i = 1; i < path.length; i++) acc[i] = acc[i - 1]! + Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![2] - path[i - 1]![2]);
  const segs = path.length - 1;
  const count = Math.ceil(segs / CHUNK);
  const chunks = new Float64Array(count * 6);
  for (let c = 0; c < count; c++) {
    const first = c * CHUNK, last = Math.min(segs - 1, first + CHUNK - 1);
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = first; i <= last + 1; i++) {
      const p = path[i]!;
      x0 = Math.min(x0, p[0]); z0 = Math.min(z0, p[2]); x1 = Math.max(x1, p[0]); z1 = Math.max(z1, p[2]);
    }
    chunks.set([first, last, x0, z0, x1, z1], c * 6);
  }
  return { acc, chunks, count };
}

/**
 * Nearest point of a path to (x, z). Exact (the same answer as testing every segment, ties going to the
 * earlier segment), but it skips runs of segments whose bounding box is farther than the best so far,
 * using an index cached per path array, so it stays fast on long paths. With `maxDistance`, a point
 * farther than that from every part of the path returns distance Infinity without searching.
 */
export function projectOnPath(path: CorridorSpec['path'], x: number, z: number, maxDistance = Infinity): PathProjection {
  let best: PathProjection = { distance: Infinity, y: 0, along: 0, side: 0 };
  if (path.length < 2) return path.length ? { distance: Math.hypot(x - path[0]![0], z - path[0]![2]), y: path[0]![1], along: 0, side: 0 } : best;
  let ix = indexes.get(path);
  if (!ix) indexes.set(path, (ix = indexPath(path)));
  const { chunks, count, acc } = ix;
  let bestI = -1;
  const testChunk = (c: number) => {
    const first = chunks[c * 6]!, last = chunks[c * 6 + 1]!;
    for (let i = first; i <= last; i++) {
      const a = path[i]!, b = path[i + 1]!;
      const dx = b[0] - a[0], dz = b[2] - a[2];
      const len2 = dx * dx + dz * dz;
      const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / len2)) : 0;
      const d = Math.hypot(x - (a[0] + dx * t), z - (a[2] + dz * t));
      if (d < best.distance || (d === best.distance && i < bestI)) {
        // Right of travel, +Y up: facing +Z, right is -X (right = forward x up).
        const side = Math.sign(dx * (z - a[2]) - dz * (x - a[0]));
        best = { distance: d, y: a[1] + (b[1] - a[1]) * t, along: acc[i]! + Math.sqrt(len2) * t, side };
        bestI = i;
      }
    }
  };
  const boundOf = (c: number) => {
    const o = c * 6;
    const dx = Math.max(chunks[o + 2]! - x, 0, x - chunks[o + 4]!), dz = Math.max(chunks[o + 3]! - z, 0, z - chunks[o + 5]!);
    return Math.hypot(dx, dz);
  };
  // the nearest-looking chunk first sets a good bound; then only chunks that could beat it
  let first = 0, firstBound = Infinity;
  for (let c = 0; c < count; c++) {
    const bd = boundOf(c);
    if (bd < firstBound) { firstBound = bd; first = c; }
  }
  // nothing within reach: callers that only care inside a distance stop here
  if (firstBound > maxDistance) return best;
  testChunk(first);
  for (let c = 0; c < count; c++) if (c !== first && boundOf(c) <= best.distance) testChunk(c);
  return best;
}

export function corridor(base: TerrainQuery, spec: CorridorSpec): TerrainQuery {
  const depth = spec.depth ?? 0;
  const heightAt = (x: number, z: number): number => {
    const h = base.heightAt(x, z);
    const p = projectOnPath(spec.path, x, z, spec.halfWidth + spec.falloff);
    if (p.distance >= spec.halfWidth + spec.falloff) return h;
    const w = 1 - smoothstep(spec.halfWidth, spec.halfWidth + spec.falloff, p.distance);
    return h + (p.y - depth - h) * w;
  };
  return { heightAt, normalAt: (x, z) => normalFromHeight(heightAt, x, z) };
}
