/** Distance detail selection with a small dead band to prevent flicker while orbiting. */
export function useDetailed(distanceSquared: number, threshold: number, previous?: boolean): boolean {
  const radius = threshold * (previous === undefined ? 1 : previous ? 1.05 : 0.95);
  return distanceSquared < radius * radius;
}
