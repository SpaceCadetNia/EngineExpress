// Integer hashing. Everything here uses only 32-bit unsigned arithmetic (Math.imul, >>>, ^), so each
// function has a line-for-line WGSL twin and CPU and GPU produce bit-identical results.
// Contract random.hash@1: outputs for a given input never change within major version 1.
// test/known-answers.test.ts freezes them; changing an output is a breaking change.

/** PCG hash (Jarzynski & Olano 2020, "Hash Functions for GPU Rendering"). u32 -> u32. */
export function pcg(v: number): number {
  const state = (Math.imul(v >>> 0, 747796405) + 2891336453) >>> 0;
  const word = Math.imul(((state >>> ((state >>> 28) + 4)) ^ state) >>> 0, 277803737) >>> 0;
  return ((word >>> 22) ^ word) >>> 0;
}

/** Hash of two integers (negative values are fine: they wrap to u32). */
export function hash2(x: number, y: number): number {
  return pcg((pcg(x >>> 0) + (y >>> 0)) >>> 0);
}

/** Hash of three integers. The usual use is (cellX, cellY, seed). */
export function hash3(x: number, y: number, z: number): number {
  return pcg((pcg((pcg(x >>> 0) + (y >>> 0)) >>> 0) + (z >>> 0)) >>> 0);
}

/** Hash of four integers, e.g. (cellX, cellY, cellZ, seed). */
export function hash4(x: number, y: number, z: number, w: number): number {
  return pcg((hash3(x, y, z) + (w >>> 0)) >>> 0);
}

/** u32 -> float in [0, 1) using the top 24 bits, exactly representable in f32. */
export function toUnit(h: number): number {
  return (h >>> 8) * (1 / 16777216);
}

/** u32 -> float in [-1, 1). */
export function toSigned(h: number): number {
  return toUnit(h) * 2 - 1;
}
