// surface.snow: lying snow. Flat ground is evenly covered and faintly blue in its own shade; slopes too
// steep to hold snow show dark earth; tufts of dead grass poke through in drifting patches, more where
// the snow is thin. Parameters are data, so a scene can thaw or deepen the snow without code.

import { smoothstep } from '@ee/math';
import { createNoise2D } from '@ee/noise';
import { deriveSeed } from '@ee/random';
import { srgb } from '@ee/material';
import { TERRAIN_SURFACE_CONTRACT, type TerrainSurface, type TerrainSurfaceImplementation, type Vec3 } from '../contract.ts';

export interface SnowParams {
  seed: number;
  /** 0 bare .. 1 deep, unbroken snow. */
  coverage: number;
  /** How much dead grass shows through, 0..1. */
  tufts: number;
  /** Slope (normal.y) below which snow starts to slide off. */
  holdSlope: number;
}

export const DEFAULT_SNOW: SnowParams = { seed: 1, coverage: 0.85, tufts: 0.35, holdSlope: 0.72 };

const SNOW = srgb('#eef1f6');
const SNOW_SHADE = srgb('#c9d3e2');
const EARTH = srgb('#4a4036');
const GRASS = srgb('#8a7f62');

function mix(a: Vec3, b: Vec3, t: number): Vec3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function snowSurface(p: SnowParams): TerrainSurface {
  const drift = createNoise2D(deriveSeed(p.seed, 'drift'));
  const tuft = createNoise2D(deriveSeed(p.seed, 'tuft'));
  const fine = createNoise2D(deriveSeed(p.seed, 'fine'));
  return {
    colorAt(x, z, _h, n) {
      // snow depth: broad drifts, thinner on slopes
      const d = p.coverage + 0.25 * drift.sample(x / 40, z / 40) + 0.08 * fine.sample(x / 3, z / 3);
      const hold = smoothstep(p.holdSlope - 0.12, p.holdSlope + 0.06, n[1]);
      const depth = Math.max(0, Math.min(1, d * hold));
      // grass tufts where the snow is thin, in clumps
      const clump = smoothstep(0.15, 0.7, tuft.sample(x / 6, z / 6) * 0.5 + 0.5 + (p.tufts - 0.5)) * (1 - depth * 0.85);
      const ground = mix(EARTH, GRASS, 0.5 + 0.5 * fine.sample(x / 1.5, z / 1.5));
      let c = mix(ground, mix(SNOW_SHADE, SNOW, 0.6 + 0.4 * n[1]), smoothstep(0.25, 0.6, depth));
      c = mix(c, GRASS, clump * 0.55 * p.tufts);
      return c;
    },
  };
}

export const snow: TerrainSurfaceImplementation<SnowParams> = {
  id: 'surface.snow',
  version: '1.0.0',
  contract: TERRAIN_SURFACE_CONTRACT.id,
  description: 'Lying snow with drifts, bare steep banks and dead grass showing through.',
  create: snowSurface,
  example: () => snowSurface(DEFAULT_SNOW),
};
