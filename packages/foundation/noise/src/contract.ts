// Contract noise.noise2d@1 — the stable interface every 2D noise implementation provides.
//
// Guarantees an implementation must keep (checked by conformance.ts):
//   range        sample() is always within [-1, 1]
//   determinism  the same (seed, x, y) always gives the same value, on any engine
//   seeding      different seeds give uncorrelated fields
//   continuity   no jumps: nearby points give nearby values
//   feature size about one feature per unit, so callers set scale with frequency alone and can swap
//                implementations without retuning
//   centred      mean close to 0 over a large area
//
// Implementations may differ in look (cell artefacts, isotropy, cost). That is what they compete on.

export const NOISE2D_CONTRACT = { id: 'noise.noise2d', version: '1.0.0' } as const;

export interface Noise2D {
  /** Implementation id, e.g. "noise2d.simplex". */
  readonly impl: string;
  readonly seed: number;
  sample(x: number, y: number): number;
}

export interface Noise2DImplementation {
  /** Stable id, never reused for a different algorithm. */
  readonly id: string;
  /** Semver of this implementation. A change to any output is a major bump. */
  readonly version: string;
  readonly contract: typeof NOISE2D_CONTRACT.id;
  readonly description: string;
  create(seed: number): Noise2D;
}
