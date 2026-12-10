// Scalar helpers. Pure functions, no allocation, identical semantics to the WGSL built-ins of the same
// name where one exists (clamp, mix -> lerp, smoothstep, fract, step), so CPU and GPU code read alike.

export const TAU = Math.PI * 2;

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

export function saturate(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Where x lies between a and b, unclamped. Returns 0 when a === b. */
export function invLerp(a: number, b: number, x: number): number {
  return a === b ? 0 : (x - a) / (b - a);
}

/** Map x from [inMin, inMax] to [outMin, outMax], unclamped. */
export function remap(x: number, inMin: number, inMax: number, outMin: number, outMax: number): number {
  return lerp(outMin, outMax, invLerp(inMin, inMax, x));
}

/** WGSL smoothstep: Hermite between edge0 and edge1, clamped. */
export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = saturate(invLerp(edge0, edge1, x));
  return t * t * (3 - 2 * t);
}

/** Quintic (C2) version of smoothstep, as used for noise interpolation. */
export function smootherstep(edge0: number, edge1: number, x: number): number {
  const t = saturate(invLerp(edge0, edge1, x));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** WGSL step: 0 below the edge, 1 at or above it. */
export function step(edge: number, x: number): number {
  return x < edge ? 0 : 1;
}

/** WGSL fract: x - floor(x), always in [0, 1). */
export function fract(x: number): number {
  return x - Math.floor(x);
}

/** Modulo that is never negative for a positive divisor (unlike %). */
export function mod(x: number, m: number): number {
  return ((x % m) + m) % m;
}

export function degToRad(d: number): number {
  return (d * Math.PI) / 180;
}

export function radToDeg(r: number): number {
  return (r * 180) / Math.PI;
}

export function approxEqual(a: number, b: number, eps = 1e-9): boolean {
  return Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b));
}
