// Sampling a polyline path by distance along it.

import type { Vec3 } from './types.ts';

export class PathSampler {
  readonly points: readonly Vec3[];
  readonly length: number;
  #acc: number[];

  constructor(points: readonly Vec3[]) {
    if (points.length < 2) throw new Error('PathSampler: a path needs at least two points');
    this.points = points;
    this.#acc = [0];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!, b = points[i]!;
      this.#acc.push(this.#acc[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
    }
    this.length = this.#acc[this.#acc.length - 1]!;
  }

  /** Point at distance s (clamped to the ends), by binary search and linear interpolation. */
  at(s: number): Vec3 {
    const d = Math.max(0, Math.min(this.length, s));
    let lo = 0, hi = this.#acc.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.#acc[mid]! <= d) lo = mid;
      else hi = mid;
    }
    const a = this.points[lo]!, b = this.points[hi]!;
    const seg = this.#acc[hi]! - this.#acc[lo]!;
    const f = seg > 0 ? (d - this.#acc[lo]!) / seg : 0;
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
  }

  /** Sine of the grade at s (positive uphill in the direction of increasing s). */
  grade(s: number, span = 10): number {
    const a = this.at(s - span / 2), b = this.at(s + span / 2);
    const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    return d > 0 ? (b[1] - a[1]) / d : 0;
  }
}
