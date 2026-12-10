// Field combinators. Each returns a new Field2D; nothing is evaluated until sample() is called.

import { clamp as clampScalar, remap as remapScalar } from '@ee/math';
import { deriveSeed, toUnit } from '@ee/random';
import type { Field2D, GridSpec } from './contract.ts';

export const constant = (value: number): Field2D => ({ sample: () => value });

/** Scale the domain: frequency 2 makes features half as large. */
export const frequency = (f: Field2D, freq: number): Field2D => ({
  sample: (x, y) => f.sample(x * freq, y * freq),
});

export const translate = (f: Field2D, dx: number, dy: number): Field2D => ({
  sample: (x, y) => f.sample(x - dx, y - dy),
});

export const map = (f: Field2D, fn: (v: number) => number): Field2D => ({
  sample: (x, y) => fn(f.sample(x, y)),
});

export const add = (...fs: Field2D[]): Field2D => ({
  sample: (x, y) => {
    let s = 0;
    for (const f of fs) s += f.sample(x, y);
    return s;
  },
});

export const mul = (...fs: Field2D[]): Field2D => ({
  sample: (x, y) => {
    let p = 1;
    for (const f of fs) p *= f.sample(x, y);
    return p;
  },
});

export const min = (...fs: Field2D[]): Field2D => ({
  sample: (x, y) => Math.min(...fs.map((f) => f.sample(x, y))),
});

export const max = (...fs: Field2D[]): Field2D => ({
  sample: (x, y) => Math.max(...fs.map((f) => f.sample(x, y))),
});

export const scale = (f: Field2D, k: number): Field2D => map(f, (v) => v * k);

export const remap = (f: Field2D, from: [number, number], to: [number, number]): Field2D =>
  map(f, (v) => remapScalar(v, from[0], from[1], to[0], to[1]));

export const clamp = (f: Field2D, lo: number, hi: number): Field2D => map(f, (v) => clampScalar(v, lo, hi));

/** Blend a and b by a weight field t in [0, 1]. */
export const blend = (a: Field2D, b: Field2D, t: Field2D): Field2D => ({
  sample: (x, y) => {
    const w = t.sample(x, y);
    return a.sample(x, y) * (1 - w) + b.sample(x, y) * w;
  },
});

/** Offset the lookup by two other fields: organic, swirled shapes from plain noise. */
export const warp = (f: Field2D, wx: Field2D, wy: Field2D, amount: number): Field2D => ({
  sample: (x, y) => f.sample(x + amount * wx.sample(x, y), y + amount * wy.sample(x, y)),
});

export interface OctaveOptions {
  octaves: number;
  /** Frequency multiplier per octave. Default 2. */
  lacunarity?: number;
  /** Amplitude multiplier per octave. Default 0.5. */
  gain?: number;
  /** Seed for the per-octave rotation and offset, so octaves do not line up. Default 0. */
  seed?: number;
}

type Shape = 'fbm' | 'ridged' | 'billow';

function octaves(source: Field2D, o: OctaveOptions, shape: Shape): Field2D {
  const n = Math.max(1, Math.floor(o.octaves));
  const lac = o.lacunarity ?? 2;
  const gain = o.gain ?? 0.5;
  const seed = o.seed ?? 0;
  // Per-octave rotation and offset, fixed by the seed.
  const cos: number[] = [];
  const sin: number[] = [];
  const ox: number[] = [];
  const oy: number[] = [];
  let norm = 0;
  let amp = 1;
  for (let i = 0; i < n; i++) {
    const a = toUnit(deriveSeed(seed, 'octave-angle', i)) * Math.PI * 2;
    cos.push(Math.cos(a));
    sin.push(Math.sin(a));
    ox.push(toUnit(deriveSeed(seed, 'octave-x', i)) * 1000);
    oy.push(toUnit(deriveSeed(seed, 'octave-y', i)) * 1000);
    norm += amp;
    amp *= gain;
  }
  return {
    sample(x, y) {
      let sum = 0;
      let a = 1;
      let f = 1;
      for (let i = 0; i < n; i++) {
        const c = cos[i] as number;
        const s = sin[i] as number;
        const u = (x * c - y * s) * f + (ox[i] as number);
        const v = (x * s + y * c) * f + (oy[i] as number);
        let val = source.sample(u, v);
        if (shape === 'ridged') {
          val = 1 - Math.abs(val);
          val *= val;
        } else if (shape === 'billow') {
          val = Math.abs(val) * 2 - 1;
        }
        sum += val * a;
        a *= gain;
        f *= lac;
      }
      return sum / norm;
    },
  };
}

/** Fractal sum of octaves. Output stays within the source's range (normalised by total amplitude). */
export const fbm = (source: Field2D, o: OctaveOptions): Field2D => octaves(source, o, 'fbm');

/** Sharp crests and smooth valleys, in [0, 1] for a [-1, 1] source: mountain ridgelines. */
export const ridged = (source: Field2D, o: OctaveOptions): Field2D => octaves(source, o, 'ridged');

/** Rounded bumps with creases between them: hills, clouds. */
export const billow = (source: Field2D, o: OctaveOptions): Field2D => octaves(source, o, 'billow');

/** Central-difference gradient [d/dx, d/dy]. */
export function gradient(f: Field2D, x: number, y: number, eps = 0.01): [number, number] {
  return [
    (f.sample(x + eps, y) - f.sample(x - eps, y)) / (2 * eps),
    (f.sample(x, y + eps) - f.sample(x, y - eps)) / (2 * eps),
  ];
}

/** Sample a field onto a grid, row-major (row 0 at y0). */
export function sampleGrid(f: Field2D, g: GridSpec): Float32Array {
  if (g.cols < 2 || g.rows < 2) throw new Error('sampleGrid: cols and rows must be >= 2');
  const out = new Float32Array(g.cols * g.rows);
  const dx = g.width / (g.cols - 1);
  const dy = g.height / (g.rows - 1);
  for (let r = 0; r < g.rows; r++) {
    const y = g.y0 + r * dy;
    for (let c = 0; c < g.cols; c++) out[r * g.cols + c] = f.sample(g.x0 + c * dx, y);
  }
  return out;
}
