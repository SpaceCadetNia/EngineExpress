// Value noise: a random value at each lattice point, blended with a quintic curve. Cheapest, and the
// most visibly grid-aligned. Useful as a baseline and for distant, low-detail octaves.

import { hash3, toSigned } from '@ee/random';
import { NOISE2D_CONTRACT, type Noise2DImplementation } from '../contract.ts';

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

export const valueNoise2D: Noise2DImplementation = {
  id: 'noise2d.value',
  version: '1.0.0',
  contract: NOISE2D_CONTRACT.id,
  description: 'Lattice value noise with quintic blending. Cheapest; shows its grid.',
  create(seed) {
    const s = seed >>> 0;
    return {
      impl: 'noise2d.value',
      seed: s,
      sample(x, y) {
        const ix = Math.floor(x);
        const iy = Math.floor(y);
        const fx = x - ix;
        const fy = y - iy;
        const a = toSigned(hash3(ix, iy, s));
        const b = toSigned(hash3(ix + 1, iy, s));
        const c = toSigned(hash3(ix, iy + 1, s));
        const d = toSigned(hash3(ix + 1, iy + 1, s));
        const u = fade(fx);
        const v = fade(fy);
        return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
      },
    };
  },
};
