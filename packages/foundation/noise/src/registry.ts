// The noise2d method group: every implementation, and which one is the default. Callers name an
// implementation by id (so recipes stay text); promoting a better one only changes DEFAULT_NOISE2D.

import type { Noise2D, Noise2DImplementation } from './contract.ts';
import { valueNoise2D } from './impl/value.ts';
import { perlinNoise2D } from './impl/perlin.ts';
import { simplexNoise2D } from './impl/simplex.ts';

const implementations = new Map<string, Noise2DImplementation>();

export function registerNoise2D(impl: Noise2DImplementation): void {
  const existing = implementations.get(impl.id);
  if (existing && existing !== impl) throw new Error(`noise2d: "${impl.id}" is already registered`);
  implementations.set(impl.id, impl);
}

for (const impl of [valueNoise2D, perlinNoise2D, simplexNoise2D]) registerNoise2D(impl);

export const DEFAULT_NOISE2D = 'noise2d.simplex';

export function getNoise2D(id: string = DEFAULT_NOISE2D): Noise2DImplementation {
  const impl = implementations.get(id);
  if (!impl) throw new Error(`noise2d: unknown implementation "${id}" (have: ${[...implementations.keys()].join(', ')})`);
  return impl;
}

export function listNoise2D(): Noise2DImplementation[] {
  return [...implementations.values()];
}

export function createNoise2D(seed: number, id: string = DEFAULT_NOISE2D): Noise2D {
  return getNoise2D(id).create(seed);
}
