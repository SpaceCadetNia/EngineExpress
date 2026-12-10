// Seed derivation: the rule that keeps procedural assets stable while they are edited.
//
// Never draw unrelated decisions from one shared random stream. If a tree draws its trunk height and
// then its leaf colour from the same stream, adding one new draw for the trunk shifts every colour after
// it. Instead, derive a named child seed per decision:
//
//   const trunk = deriveSeed(seed, 'trunk');
//   const leaves = deriveSeed(seed, 'leaves', clumpIndex);
//
// Each path gives an independent, reproducible seed, so new decisions can be added without disturbing
// the old ones.

import { pcg } from './hash.ts';
import { hashString } from './content.ts';

export type SeedPart = string | number;

export function deriveSeed(seed: number, ...path: SeedPart[]): number {
  let h = pcg(seed >>> 0);
  for (const part of path) {
    const v = typeof part === 'number' ? part >>> 0 : hashString(part);
    h = pcg((h ^ v) >>> 0);
  }
  return h;
}
