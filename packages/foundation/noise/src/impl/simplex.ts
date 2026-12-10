// 2D simplex noise (after Gustavson's reference) with hashed gradients instead of a permutation table:
// no per-seed setup, ports to WGSL unchanged. Fewer directional artefacts than Perlin, three corners per
// sample instead of four. The default noise2d implementation.

import { hash3 } from '@ee/random';
import { NOISE2D_CONTRACT, type Noise2DImplementation } from '../contract.ts';

const F2 = 0.5 * (Math.sqrt(3) - 1);
const G2 = (3 - Math.sqrt(3)) / 6;

// Twelve gradients (the 2D projection of the classic 3D set).
const GX = [1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0];
const GY = [1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1];

function contrib(ix: number, iy: number, s: number, x: number, y: number): number {
  const t = 0.5 - x * x - y * y;
  if (t <= 0) return 0;
  const g = hash3(ix, iy, s) % 12;
  const t2 = t * t;
  return t2 * t2 * ((GX[g] as number) * x + (GY[g] as number) * y);
}

export const simplexNoise2D: Noise2DImplementation = {
  id: 'noise2d.simplex',
  version: '1.0.0',
  contract: NOISE2D_CONTRACT.id,
  description: 'Simplex noise, hashed gradients. Isotropic-looking, cheap; the default.',
  create(seed) {
    const s = seed >>> 0;
    return {
      impl: 'noise2d.simplex',
      seed: s,
      sample(xin, yin) {
        const sk = (xin + yin) * F2;
        const i = Math.floor(xin + sk);
        const j = Math.floor(yin + sk);
        const t = (i + j) * G2;
        const x0 = xin - (i - t);
        const y0 = yin - (j - t);
        const i1 = x0 > y0 ? 1 : 0;
        const j1 = 1 - i1;
        const x1 = x0 - i1 + G2;
        const y1 = y0 - j1 + G2;
        const x2 = x0 - 1 + 2 * G2;
        const y2 = y0 - 1 + 2 * G2;
        const n = contrib(i, j, s, x0, y0) + contrib(i + i1, j + j1, s, x1, y1) + contrib(i + 1, j + 1, s, x2, y2);
        const out = 70 * n;
        return out < -1 ? -1 : out > 1 ? 1 : out;
      },
    };
  },
};
