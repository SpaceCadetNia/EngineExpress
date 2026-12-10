// Contract field.field2d@1 — a scalar value defined everywhere on a plane.
//
// Terrain heights, moisture, biome weights, masks and densities are all Field2Ds. Coordinates are in
// metres on the ground plane (x, y here map to world x, z in 3D packages). A field must be pure:
// sample() depends only on its inputs and how the field was built, never on call order or time.

export const FIELD2D_CONTRACT = { id: 'field.field2d', version: '1.0.0' } as const;

export interface Field2D {
  sample(x: number, y: number): number;
}

/** An axis-aligned rectangle and the grid laid over it, for sampling fields in bulk. */
export interface GridSpec {
  x0: number;
  y0: number;
  width: number;
  height: number;
  /** Number of samples across (>= 2); samples include both edges. */
  cols: number;
  rows: number;
}
