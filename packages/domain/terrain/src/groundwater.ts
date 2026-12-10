import { smoothstep } from '@ee/math';
import type { TerrainGuidance } from './guidance.ts';

export interface GroundwaterParams {
  /** Metres of lateral moisture spread. */
  spread: number;
  /** Metres of water-table depth over which capillary influence falls by e. */
  capillaryDepth: number;
  /** Extra effective distance for each metre climbed over terrain barriers. */
  ridgeResistance: number;
  /** Share of soil moisture supplied by accumulated runoff, 0..1. */
  drainageWeight: number;
}
export const DEFAULT_GROUNDWATER: GroundwaterParams = { spread: 140, capillaryDepth: 12, ridgeResistance: 5, drainageWeight: 0.18 };

export interface WaterReach { path: readonly (readonly [number, number, number])[]; width: number }
export interface GroundwaterData { moisture: Float64Array; waterTable: Float64Array; waterDistance: Float64Array }
export interface GroundwaterMap extends GroundwaterData {
  sample(x: number, z: number): { moisture: number; waterTable: number; waterDistance: number };
}

/** A shallow-groundwater proxy: nearby surface-water head, terrain barriers and runoff.
 * This is a planting model, not a porous-media or rainfall simulation. */
export function groundwaterMap(g: TerrainGuidance, reaches: readonly WaterReach[] = [], params: Partial<GroundwaterParams> = {}): GroundwaterMap {
  const p = { ...DEFAULT_GROUNDWATER, ...params };
  if (!(p.spread > 0) || !(p.capillaryDepth > 0) || p.ridgeResistance < 0 || p.drainageWeight < 0 || p.drainageWeight > 1 || Object.values(p).some(v => !Number.isFinite(v))) throw new Error('Invalid groundwater parameters');
  const n = g.resolution, stride = n + 1, count = stride * stride, step = g.size / n;
  const waterDistance = new Float64Array(count).fill(Infinity), head = new Float64Array(count);
  const heap: [number, number][] = [];
  const push = (id: number, distance: number) => {
    heap.push([id, distance]); let i = heap.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (heap[p]![1] <= distance) break; [heap[p], heap[i]] = [heap[i]!, heap[p]!]; i = p; }
  };
  const seed = (i: number, level: number) => {
    if (waterDistance[i] === 0) { head[i] = Math.max(head[i]!, level); return; }
    waterDistance[i] = 0; head[i] = level; push(i, 0);
  };
  for (let i = 0; i < count; i++) if (g.depth[i]! > 0.3) seed(i, g.filled[i]! - 0.1);
  for (const reach of reaches) {
    if (!(reach.width > 0) || !Number.isFinite(reach.width) || !reach.path.length || reach.path.some(p => p.some(v => !Number.isFinite(v)))) throw new Error('Invalid water reach');
    const path = reach.path.length === 1 ? [reach.path[0]!, reach.path[0]!] : reach.path;
    for (let p = 1; p < path.length; p++) {
      const a = path[p - 1]!, b = path[p]!, length = Math.hypot(b[0] - a[0], b[2] - a[2]);
      const samples = Math.max(1, Math.ceil(length / (step / 2)));
      for (let k = 0; k <= samples; k++) {
        const t = k / samples, x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t, level = a[1] + (b[1] - a[1]) * t;
        const col = Math.round((x + g.size / 2) / step), row = Math.round((z + g.size / 2) / step), radius = Math.ceil(reach.width / 2 / step);
        for (let dz = -radius; dz <= radius; dz++) for (let dx = -radius; dx <= radius; dx++) {
          const c = col + dx, r = row + dz;
          if (r < 0 || c < 0 || r > n || c > n || Math.hypot(c * step - g.size / 2 - x, r * step - g.size / 2 - z) > reach.width / 2 + step * 0.55) continue;
          seed(r * stride + c, level);
        }
      }
    }
  }
  while (heap.length) {
    const [i, distance] = heap[0]!, end = heap.pop()!;
    if (heap.length) {
      heap[0] = end; let k = 0;
      while (true) { let c = k * 2 + 1; if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1]![1] < heap[c]![1]) c++;
        if (heap[k]![1] <= heap[c]![1]) break;
        [heap[k], heap[c]] = [heap[c]!, heap[k]!]; k = c;
      }
    }
    if (distance !== waterDistance[i]) continue;
    const row = Math.floor(i / stride), col = i % stride;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const r = row + dz, c = col + dx;
      if ((!dx && !dz) || r < 0 || c < 0 || r > n || c > n) continue;
      const j = r * stride + c;
      // Moving over a ridge costs more than spreading along a valley or contour shelf.
      const next = distance + Math.hypot(dx, dz) * step + Math.max(0, g.heights[j]! - g.heights[i]!) * p.ridgeResistance;
      if (next < waterDistance[j]! || (next === waterDistance[j] && head[i]! > head[j]!)) { waterDistance[j] = next; head[j] = head[i]!; push(j, next); }
    }
  }
  const moisture = new Float64Array(count), waterTable = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    if (!Number.isFinite(waterDistance[i])) { waterDistance[i] = g.size * 2; head[i] = g.heights[i]! - 30; }
    waterTable[i] = Math.min(g.heights[i]!, head[i]! - waterDistance[i]! * 0.012);
    const depth = Math.max(0, g.heights[i]! - waterTable[i]!);
    const capillary = Math.exp(-waterDistance[i]! / p.spread) * Math.exp(-depth / p.capillaryDepth);
    const runoff = Math.min(1, Math.log(g.flow[i]!) / Math.log(100));
    moisture[i] = Math.min(1, 0.08 + capillary * 0.84 + runoff * p.drainageWeight);
  }
  const at = (values: Float64Array, x: number, z: number) => {
    const u = Math.max(0, Math.min(n, (x + g.size / 2) / step)), v = Math.max(0, Math.min(n, (z + g.size / 2) / step));
    const c = Math.min(n - 1, Math.floor(u)), r = Math.min(n - 1, Math.floor(v)), tx = u - c, tz = v - r, i = r * stride + c;
    return (values[i]! * (1 - tx) + values[i + 1]! * tx) * (1 - tz) + (values[i + stride]! * (1 - tx) + values[i + stride + 1]! * tx) * tz;
  };
  return { moisture, waterTable, waterDistance, sample: (x, z) => ({ moisture: at(moisture, x, z), waterTable: at(waterTable, x, z), waterDistance: at(waterDistance, x, z) }) };
}

/** Trees favor damp aerated soils; wet meadow persists across a wider moisture range. */
export function moistureHabitat(moisture: number, slope: number) {
  return { woodland: smoothstep(0.18, 0.62, moisture) * (1 - smoothstep(0.7, 1.2, slope)), grass: 0.18 + smoothstep(0.1, 0.7, moisture) * 0.82 };
}
