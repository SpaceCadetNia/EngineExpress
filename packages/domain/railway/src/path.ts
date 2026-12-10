// Helpers for paths given as polylines of [x, y, z] points.

export type P3 = [number, number, number];

export function pathLength(path: readonly P3[]): number {
  let s = 0;
  for (let i = 1; i < path.length; i++) s += Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1], path[i]![2] - path[i - 1]![2]);
  return s;
}

/** Point and unit tangent at distance s along the path (clamped to its ends). */
export function pointAt(path: readonly P3[], s: number): { p: P3; t: P3 } {
  let acc = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!, b = path[i]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (acc + len >= s || i === path.length - 1) {
      const f = len > 0 ? Math.max(0, Math.min(1, (s - acc) / len)) : 0;
      const t: P3 = len > 0 ? [(b[0] - a[0]) / len, (b[1] - a[1]) / len, (b[2] - a[2]) / len] : [0, 0, 1];
      return { p: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f], t };
    }
    acc += len;
  }
  return { p: path[0]!, t: [0, 0, 1] };
}

/** Evenly re-sampled copy, points no more than `step` metres apart. */
export function resample(path: readonly P3[], step: number): P3[] {
  const L = pathLength(path);
  const n = Math.max(1, Math.ceil(L / step));
  return Array.from({ length: n + 1 }, (_, i) => pointAt(path, (i / n) * L).p);
}

/** The path moved sideways by `offset` metres (positive = right of travel), and up by `up`. */
export function offsetPath(path: readonly P3[], offset: number, up = 0): P3[] {
  return path.map((p, i) => {
    const a = path[Math.max(0, i - 1)]!, b = path[Math.min(path.length - 1, i + 1)]!;
    const dx = b[0] - a[0], dz = b[2] - a[2];
    const l = Math.hypot(dx, dz) || 1;
    // right of travel with +Y up: forward x up = (-dz, 0, dx)
    return [p[0] - (dz / l) * offset, p[1] + up, p[2] + (dx / l) * offset];
  });
}

/** Yaw that turns local +Z onto the tangent t (for rotationY). */
export const headingOf = (t: P3): number => Math.atan2(t[0], t[2]);
