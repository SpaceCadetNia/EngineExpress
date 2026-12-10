import { srgb } from '@ee/material';
import { TERRAIN_SURFACE_CONTRACT, type Vec3, type SeasonColors, type TerrainSurfaceImplementation } from '../contract.ts';
import { pastoralPlan } from '../land-use.ts';

const mix = (a: Vec3, b: Vec3, t: number): Vec3 => a.map((v, i) => v + (b[i]! - v) * t) as Vec3;
const palette = [
  ['#a1aea1', '#b7c1b3', '#8c9177'],
  ['#678343', '#78964c', '#68704a'],
  ['#536d39', '#698346', '#77774b'],
  ['#6e7544', '#82814e', '#998354'],
].map(row => row.map(srgb));

export const pastoral: TerrainSurfaceImplementation<{ seed: number }> = {
  id: 'surface.pastoral', version: '1.0.0', contract: TERRAIN_SURFACE_CONTRACT.id,
  description: 'Surveyed pasture parcels giving way to rough shoulders; quiet broad color, shared with foliage and fences.',
  create(params) {
    const plan = pastoralPlan(params.seed ?? 3);
    const seasonsAt = (x: number, z: number, _h: number, n: Vec3): SeasonColors => {
      const p = plan.sample(x, z, n[1]);
      return palette.map((row, i) => {
        let c = mix(row[0]!, row[1]!, p.tone * 0.65);
        if (i === 2 && p.hay) c = mix(c, srgb('#aa995f'), (1 - p.rough) * 0.7);
        return mix(c, row[2]!, p.rough);
      }) as SeasonColors;
    };
    return { colorAt: (x, z, h, n) => seasonsAt(x, z, h, n)[0], seasonsAt };
  },
  example() { return this.create({ seed: 3 }); },
};
