import { MeshWriter } from '@ee/mesh';
import type { TerrainGuidance } from './guidance.ts';

/** Clip water to surveyed closed depressions, held at each depression's escape saddle. */
export function meshDepressionWater(g: TerrainGuidance) {
  const w = new MeshWriter().material('water').color([0.025, 0.065, 0.07]);
  const stride = g.resolution + 1, step = g.size / g.resolution;
  for (let r = 0; r < g.resolution; r++) for (let c = 0; c < g.resolution; c++) {
    const a = r * stride + c, b = a + 1, d = a + stride, e = d + 1;
    for (const tri of [[a, b, e], [a, e, d]]) {
      const wet = tri.filter(i => g.depth[i]! > 0.3);
      if (!wet.length) continue;
      const level = Math.min(...wet.map(i => g.filled[i]!)) - 0.1;
      const input = tri.map(i => [i % stride * step - g.size / 2, g.heights[i]!, Math.floor(i / stride) * step - g.size / 2] as [number, number, number]);
      const polygon: [number, number, number][] = [];
      for (let k = 0; k < 3; k++) {
        const p = input[k]!, q = input[(k + 1) % 3]!, inside = p[1] < level, next = q[1] < level;
        if (inside) polygon.push([p[0], level, p[2]]);
        if (inside !== next) { const t = (level - p[1]) / (q[1] - p[1]); polygon.push([p[0] + (q[0] - p[0]) * t, level, p[2] + (q[2] - p[2]) * t]); }
      }
      if (polygon.length >= 3) w.polygon(polygon, [0, 1, 0]);
    }
  }
  return w.build();
}
