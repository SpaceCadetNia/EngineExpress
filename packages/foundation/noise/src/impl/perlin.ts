// Gradient (Perlin) noise with hashed gradients instead of a permutation table, so it ports to WGSL
// unchanged and needs no per-seed setup.

import { hash3 } from '@ee/random';
import { NOISE2D_CONTRACT, type Noise2DImplementation } from '../contract.ts';

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

// Eight unit gradients around the circle.
const GX = [1, -1, 0, 0, Math.SQRT1_2, -Math.SQRT1_2, Math.SQRT1_2, -Math.SQRT1_2];
const GY = [0, 0, 1, -1, Math.SQRT1_2, Math.SQRT1_2, -Math.SQRT1_2, -Math.SQRT1_2];

function corner(ix: number, iy: number, s: number, dx: number, dy: number): number {
  const g = hash3(ix, iy, s) & 7;
  return (GX[g] as number) * dx + (GY[g] as number) * dy;
}

export const perlinNoise2D: Noise2DImplementation = {
  id: 'noise2d.perlin',
  version: '1.0.0',
  contract: NOISE2D_CONTRACT.id,
  description: 'Gradient noise, hashed gradients, quintic fade. Smooth; faint axis alignment.',
  create(seed) {
    const s = seed >>> 0;
    return {
      impl: 'noise2d.perlin',
      seed: s,
      sample(x, y) {
        const ix = Math.floor(x);
        const iy = Math.floor(y);
        const fx = x - ix;
        const fy = y - iy;
        const a = corner(ix, iy, s, fx, fy);
        const b = corner(ix + 1, iy, s, fx - 1, fy);
        const c = corner(ix, iy + 1, s, fx, fy - 1);
        const d = corner(ix + 1, iy + 1, s, fx - 1, fy - 1);
        const u = fade(fx);
        const v = fade(fy);
        const r = a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
        // Unit gradients bound 2D Perlin to ±√½; scale to ±1.
        const out = r * Math.SQRT2;
        return out < -1 ? -1 : out > 1 ? 1 : out;
      },
    };
  },
};
