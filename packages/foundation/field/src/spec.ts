// Fields as data. A FieldSpec is plain JSON describing how to build a field, so a terrain, a mask or a
// biome map can live in a recipe file, be hashed for caching, be edited by an agent without touching
// code, and be rebuilt identically in any runtime that implements these ops.

import { contentHash } from '@ee/random';
import { createNoise2D, DEFAULT_NOISE2D } from '@ee/noise';
import type { Field2D } from './contract.ts';
import * as ops from './ops.ts';

export type FieldSpec =
  | { op: 'constant'; value: number }
  | { op: 'noise'; seed: number; impl?: string }
  | { op: 'fbm' | 'ridged' | 'billow'; source: FieldSpec; octaves: number; lacunarity?: number; gain?: number; seed?: number }
  | { op: 'frequency'; source: FieldSpec; value: number }
  | { op: 'translate'; source: FieldSpec; by: [number, number] }
  | { op: 'add' | 'mul' | 'min' | 'max'; inputs: FieldSpec[] }
  | { op: 'scale'; source: FieldSpec; by: number }
  | { op: 'remap'; source: FieldSpec; from: [number, number]; to: [number, number] }
  | { op: 'clamp'; source: FieldSpec; min: number; max: number }
  | { op: 'blend'; a: FieldSpec; b: FieldSpec; t: FieldSpec }
  | { op: 'warp'; source: FieldSpec; by: [FieldSpec, FieldSpec]; amount: number };

export interface BuildOptions {
  /** Override how noise leaves are created (another registry, a GPU-backed sampler...). */
  noise?: (seed: number, impl: string) => Field2D;
}

export function buildField(spec: FieldSpec, opts: BuildOptions = {}): Field2D {
  const noise = opts.noise ?? ((seed: number, impl: string) => createNoise2D(seed, impl));
  const b = (s: FieldSpec): Field2D => buildField(s, opts);
  switch (spec.op) {
    case 'constant':
      return ops.constant(spec.value);
    case 'noise':
      return noise(spec.seed, spec.impl ?? DEFAULT_NOISE2D);
    case 'fbm':
    case 'ridged':
    case 'billow': {
      const o: ops.OctaveOptions = { octaves: spec.octaves };
      if (spec.lacunarity !== undefined) o.lacunarity = spec.lacunarity;
      if (spec.gain !== undefined) o.gain = spec.gain;
      if (spec.seed !== undefined) o.seed = spec.seed;
      return ops[spec.op](b(spec.source), o);
    }
    case 'frequency':
      return ops.frequency(b(spec.source), spec.value);
    case 'translate':
      return ops.translate(b(spec.source), spec.by[0], spec.by[1]);
    case 'add':
    case 'mul':
    case 'min':
    case 'max':
      return ops[spec.op](...spec.inputs.map(b));
    case 'scale':
      return ops.scale(b(spec.source), spec.by);
    case 'remap':
      return ops.remap(b(spec.source), spec.from, spec.to);
    case 'clamp':
      return ops.clamp(b(spec.source), spec.min, spec.max);
    case 'blend':
      return ops.blend(b(spec.a), b(spec.b), b(spec.t));
    case 'warp':
      return ops.warp(b(spec.source), b(spec.by[0]), b(spec.by[1]), spec.amount);
    default: {
      const unknown: never = spec;
      throw new Error(`buildField: unknown op ${JSON.stringify((unknown as { op?: unknown }).op)}`);
    }
  }
}

/** Identity of a spec, for cache keys. Equal specs (any key order) give equal ids. */
export function fieldSpecId(spec: FieldSpec): string {
  return `field2d:${contentHash(spec)}`;
}
