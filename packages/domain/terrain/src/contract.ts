// Terrain contracts. Terrain is a height function over the ground plane (x, z in metres, +Y up), with
// no knowledge of what stands on it: a railway, a road, a city or nothing.
//
//   terrain.query@1    heightAt / normalAt. Normals must agree with the height's own slope.
//   terrain.surface@1  colour of the ground at a point, given its height and normal (snow, grass...).

import type { Field2D } from '@ee/field';

export const TERRAIN_QUERY_CONTRACT = { id: 'terrain.query', version: '1.0.0' } as const;
export const TERRAIN_SURFACE_CONTRACT = { id: 'terrain.surface', version: '1.1.0' } as const;

export type Vec3 = [number, number, number];

export interface TerrainQuery {
  heightAt(x: number, z: number): number;
  /** Unit normal of the surface y = heightAt(x, z). */
  normalAt(x: number, z: number): Vec3;
}

/** Linear RGB of the ground at a point. */
/** Colours at the four season keys: midwinter, spring, summer, autumn. */
export type SeasonColors = [Vec3, Vec3, Vec3, Vec3];

export interface TerrainSurface {
  colorAt(x: number, z: number, height: number, normal: Vec3): Vec3;
  /** Optional (1.1): the ground's colour at each season key. Meshers store them as mesh season keys. */
  seasonsAt?(x: number, z: number, height: number, normal: Vec3): SeasonColors;
}

export interface TerrainQueryImplementation {
  id: string;
  version: string;
  contract: typeof TERRAIN_QUERY_CONTRACT.id;
  description: string;
  /** A representative instance for conformance and previews. */
  example(): TerrainQuery;
}

export interface TerrainSurfaceImplementation<P = Record<string, unknown>> {
  id: string;
  version: string;
  contract: typeof TERRAIN_SURFACE_CONTRACT.id;
  description: string;
  create(params: P): TerrainSurface;
  example(): TerrainSurface;
}

/** Any surface implementation, whatever its parameter type (for catalogs and conformance). */
// `never` parameters: a catalog can hold every implementation; callers pass params checked elsewhere.
export type AnyTerrainSurface = TerrainSurfaceImplementation<never>;

/** Normal of y = h(x, z) by central differences. eps in metres. */
export function normalFromHeight(h: (x: number, z: number) => number, x: number, z: number, eps = 0.25): Vec3 {
  const dx = (h(x + eps, z) - h(x - eps, z)) / (2 * eps);
  const dz = (h(x, z + eps) - h(x, z - eps)) / (2 * eps);
  const l = Math.hypot(dx, 1, dz);
  return [-dx / l, 1 / l, -dz / l];
}

/** A TerrainQuery from any Field2D (heights in metres). */
export function terrainFromField(field: Field2D, eps = 0.25): TerrainQuery {
  const heightAt = (x: number, z: number) => field.sample(x, z);
  return { heightAt, normalAt: (x, z) => normalFromHeight(heightAt, x, z, eps) };
}
