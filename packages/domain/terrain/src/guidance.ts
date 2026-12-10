import type { GroundwaterMap } from './groundwater.ts';
import { drainage } from './drainage.ts';
import { smoothstep } from '@ee/math';
import type { TerrainQuery, TerrainSurface, Vec3, SeasonColors } from './contract.ts';

export interface MapSegment { a: [number, number]; b: [number, number]; level: number }
export interface TerrainGuidance {
  size: number;
  resolution: number;
  heights: Float64Array;
  flow: Float64Array;
  downstream: Int32Array;
  filled: Float64Array;
  depth: Float64Array;
  catchments: Int32Array;
  divides: MapSegment[];
  contours: MapSegment[];
  contacts: MapSegment[];
  sample(x: number, z: number): { height: number; waterDepth: number; slope: number; wetness: number; shelf: number; rock: number; woodland: number; contour: [number, number]; downhill: [number, number] };
}

/** Marching triangles: one fixed diagonal resolves saddle cells without ambiguous joins. */
export function isolines(values: Float64Array, resolution: number, size: number, interval: number): MapSegment[] {
  if (!Number.isInteger(resolution) || resolution < 2 || !(size > 0) || !Number.isFinite(size) || values.length !== (resolution + 1) ** 2 || values.some(v => !Number.isFinite(v))) throw new Error('Invalid contour grid');
  if (!(interval > 0) || !Number.isFinite(interval)) throw new Error('Contour interval must be positive');
  const stride = resolution + 1, step = size / resolution;
  const segments: MapSegment[] = [];
  for (let row = 0; row < resolution; row++) for (let col = 0; col < resolution; col++) {
    const a = row * stride + col, b = a + 1, c = a + stride, d = c + 1;
    for (const tri of [[a, b, d], [a, d, c]]) {
      const lo = Math.min(...tri.map(i => values[i]!)), hi = Math.max(...tri.map(i => values[i]!));
      for (let level = Math.ceil(lo / interval) * interval; level <= hi; level += interval) {
        const hits: [number, number][] = [];
        for (let k = 0; k < 3; k++) {
          const i = tri[k]!, j = tri[(k + 1) % 3]!, vi = values[i]!, vj = values[j]!;
          // Half-open crossing rule assigns exact vertices consistently to adjoining triangles.
          if ((vi <= level && vj > level) || (vj <= level && vi > level)) {
            const t = (level - vi) / (vj - vi);
            const x = ((i % stride) + ((j % stride) - (i % stride)) * t) * step - size / 2;
            const z = (Math.floor(i / stride) + (Math.floor(j / stride) - Math.floor(i / stride)) * t) * step - size / 2;
            hits.push([x, z]);
          }
        }
        if (hits.length === 2 && Math.hypot(hits[0]![0] - hits[1]![0], hits[0]![1] - hits[1]![1]) > 1e-8) segments.push({ a: hits[0]!, b: hits[1]!, level });
      }
    }
  }
  return segments;
}

/** A reusable CPU survey of natural land, before engineered cuttings can distort its geology. */
export function terrainGuidance(ground: TerrainQuery, size: number, resolution = 128): TerrainGuidance {
  if (!(size > 0) || !Number.isFinite(size) || !Number.isInteger(resolution) || resolution < 2 || resolution > 512) throw new Error('Invalid guidance grid');
  const stride = resolution + 1, count = stride * stride, step = size / resolution;
  const heights = new Float64Array(count);
  const strata = new Float64Array(count);
  for (let r = 0; r <= resolution; r++) for (let c = 0; c <= resolution; c++) {
    const i = r * stride + c, x = c * step - size / 2, z = r * step - size / 2;
    heights[i] = ground.heightAt(x, z);
    // A deliberately simple tilted-strata model, not a claim of geological reconstruction.
    strata[i] = heights[i]! + x * 0.012 + z * 0.006;
  }
  const { flow, downstream, filled, depth, catchments } = drainage(heights, resolution);
  const divides: MapSegment[] = [];
  for (let r = 0; r < resolution; r++) for (let c = 0; c < resolution; c++) {
    const i = r * stride + c, x = c * step - size / 2, z = r * step - size / 2;
    for (const [j, a, b] of [
      [i + 1, [x + step / 2, z - step / 2], [x + step / 2, z + step / 2]],
      [i + stride, [x - step / 2, z + step / 2], [x + step / 2, z + step / 2]],
    ] as [number, [number, number], [number, number]][]) {
      if (catchments[i] !== catchments[j] && flow[catchments[i]!]! >= 40 && flow[catchments[j]!]! >= 40) divides.push({ a, b, level: 0 });
    }
  }
  const at = (values: Float64Array, x: number, z: number) => {
    const u = Math.max(0, Math.min(resolution, (x + size / 2) / step)), v = Math.max(0, Math.min(resolution, (z + size / 2) / step));
    const c = Math.min(resolution - 1, Math.floor(u)), r = Math.min(resolution - 1, Math.floor(v)), tx = u - c, tz = v - r, i = r * stride + c;
    return (values[i]! * (1 - tx) + values[i + 1]! * tx) * (1 - tz) + (values[i + stride]! * (1 - tx) + values[i + stride + 1]! * tx) * tz;
  };
  const sample = (x: number, z: number) => {
    const h = at(heights, x, z);
    const gx = (at(heights, x + step, z) - at(heights, x - step, z)) / (2 * step);
    const gz = (at(heights, x, z + step) - at(heights, x, z - step)) / (2 * step);
    const slope = Math.hypot(gx, gz), inv = slope > 1e-9 ? 1 / slope : 0;
    const wetness = Math.min(1, Math.log(at(flow, x, z)) / Math.log(80));
    // Bands have widths in metres on the ground, rather than expanding on flat valley floors.
    const contourDistance = Math.abs(h / 20 - Math.round(h / 20)) * 20 / Math.max(0.025, slope);
    const shelf = (1 - smoothstep(5, 20, contourDistance)) * smoothstep(0.025, 0.12, slope);
    const strataHeight = h + x * 0.012 + z * 0.006;
    const contactDistance = Math.abs(strataHeight / 25 - Math.round(strataHeight / 25)) * 25 / Math.max(0.03, slope);
    const rock = (1 - smoothstep(2, 7, contactDistance)) * smoothstep(0.12, 0.4, slope);
    const woodland = Math.min(1, shelf * 0.8 + wetness * wetness * 0.9) * (1 - smoothstep(0.65, 1, slope));
    return { height: h, waterDepth: at(depth, x, z), slope, wetness, shelf, rock, woodland, contour: [-gz * inv, gx * inv] as [number, number], downhill: [-gx * inv, -gz * inv] as [number, number] };
  };
  return { size, resolution, heights, flow, downstream, filled, depth, catchments, divides, contours: isolines(heights, resolution, size, 10), contacts: isolines(strata, resolution, size, 25), sample };
}

/** Contextual scene treatment leaves the registered surface implementation's frozen output intact. */
export function guidedSurface(base: TerrainSurface, guidance: TerrainGuidance, groundwater?: Pick<GroundwaterMap, 'sample'>): TerrainSurface {
  const tint = (color: Vec3, x: number, z: number): Vec3 => {
    const g = guidance.sample(x, z);
    const moisture = groundwater?.sample(x, z).moisture ?? 0;
    const shade = 1 - Math.max(g.woodland * 0.15, moisture * 0.2);
    const rock: Vec3 = [0.22, 0.21, 0.17];
    return color.map((v, i) => v * shade * (1 - g.rock * 0.45) + rock[i]! * g.rock * 0.45) as Vec3;
  };
  return {
    colorAt: (x, z, h, n) => tint(base.colorAt(x, z, h, n), x, z),
    ...(base.seasonsAt ? { seasonsAt: (x: number, z: number, h: number, n: Vec3) => base.seasonsAt!(x, z, h, n).map(c => tint(c, x, z)) as SeasonColors } : {}),
  };
}
