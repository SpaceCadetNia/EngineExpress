// Landform shapers: wrap a TerrainQuery and reshape it at landscape scale, before paths and corridors
// are laid. Noise alone gives a uniformly lumpy country; real valleys have broad floors, rising sides
// and hollows that hold water. Shapers are data (a scene lists them), so an agent can move a valley or
// add a lake without code.

import { smoothstep } from '@ee/math';
import { normalFromHeight, type TerrainQuery } from './contract.ts';
import { projectOnPath } from './corridor.ts';

type P3 = [number, number, number];

export interface ValleySpec {
  /** The valley's line on the ground plane, dense enough to follow (a few metres to tens of metres apart). */
  line: [number, number][];
  /** Half-width of the flat floor, metres. */
  floorHalfWidth: number;
  /** Width of the slope from the floor up to the untouched hills, metres. */
  shoulder: number;
  /** How far the floor sits below the broad ground level along the line, metres. */
  sink: number;
  /** Share of the local relief kept on the floor (0 flat as a table, 1 untouched). */
  roughness: number;
  /** Length over which the floor level is averaged along the line, metres. */
  smoothing?: number;
  /** Steepest the floor may fall along the line (rise over run). Keep it under a railway's ruling grade
   * so a line laid along the floor does not have to stand on embankments. Default 0.008. */
  maxGrade?: number;
}

/**
 * A valley: a broad, nearly flat floor along a line, its level the ground averaged along the line minus
 * `sink`, rising through a smooth shoulder to the natural hills. Some local relief survives on the floor
 * so it undulates gently instead of being planed.
 */
export function valley(base: TerrainQuery, spec: ValleySpec): TerrainQuery {
  const line = spec.line;
  const along: number[] = [0];
  for (let i = 1; i < line.length; i++) along.push(along[i - 1]! + Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]));
  const raw = line.map(([x, z]) => base.heightAt(x, z));
  const win = (spec.smoothing ?? 300) / 2;
  // moving average by distance, two passes
  let ys = raw;
  for (let pass = 0; pass < 2; pass++) {
    ys = ys.map((_, i) => {
      let s = 0, n = 0;
      for (let k = i; k >= 0 && along[i]! - along[k]! <= win; k--) { s += ys[k]!; n++; }
      for (let k = i + 1; k < ys.length && along[k]! - along[i]! <= win; k++) { s += ys[k]!; n++; }
      return s / n;
    });
  }
  // grade the floor like an engineered line: alternating passes limit the slope between neighbours
  const g = spec.maxGrade ?? 0.008;
  for (let pass = 0; pass < 8; pass++) {
    for (let i = 1; i < ys.length; i++) { const run = along[i]! - along[i - 1]!; ys[i] = Math.min(ys[i - 1]! + g * run, Math.max(ys[i - 1]! - g * run, ys[i]!)); }
    for (let i = ys.length - 2; i >= 0; i--) { const run = along[i + 1]! - along[i]!; ys[i] = Math.min(ys[i + 1]! + g * run, Math.max(ys[i + 1]! - g * run, ys[i]!)); }
  }
  const floorPath: P3[] = line.map(([x, z], i) => [x, ys[i]! - spec.sink, z]);
  const reach = spec.floorHalfWidth + spec.shoulder;
  const heightAt = (x: number, z: number) => {
    const h = base.heightAt(x, z);
    const p = projectOnPath(floorPath, x, z, reach);
    if (p.distance >= reach) return h;
    const w = 1 - smoothstep(spec.floorHalfWidth, reach, p.distance);
    const floor = p.y + spec.roughness * (h - (p.y + spec.sink));
    return h + (floor - h) * w;
  };
  return { heightAt, normalAt: (x, z) => normalFromHeight(heightAt, x, z) };
}

export interface BasinSpec {
  centre: [number, number];
  radius: number;
  /** Depth at the centre below the ground there, metres. */
  depth: number;
}

/** A smooth bowl pressed into the ground: a hollow for a pond or lake. */
export function basin(base: TerrainQuery, spec: BasinSpec): TerrainQuery {
  const [cx, cz] = spec.centre;
  const rim = base.heightAt(cx, cz);
  const heightAt = (x: number, z: number) => {
    const h = base.heightAt(x, z);
    const d = Math.hypot(x - cx, z - cz) / spec.radius;
    if (d >= 1) return h;
    // flatten toward the rim level, then dish below it
    const bowl = rim - spec.depth * (0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, d / 0.85)));
    const w = 1 - smoothstep(0.55, 1, d);
    return h + (Math.min(h, bowl) - h) * w;
  };
  return { heightAt, normalAt: (x, z) => normalFromHeight(heightAt, x, z) };
}
