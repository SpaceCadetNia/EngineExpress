// terrain-query.field: heights straight from a FieldSpec. The basic implementation; erosion or baked
// grids would be others behind the same contract.

import { buildField, type FieldSpec } from '@ee/field';
import { TERRAIN_QUERY_CONTRACT, terrainFromField, type TerrainQuery, type TerrainQueryImplementation } from '../contract.ts';

/** Gentle snow-country hills: the reference spec used by conformance, previews and the sample scene. */
export const ROLLING_HILLS: FieldSpec = {
  op: 'add',
  inputs: [
    { op: 'scale', by: 18, source: { op: 'fbm', octaves: 5, seed: 11, source: { op: 'frequency', value: 1 / 180, source: { op: 'noise', seed: 11 } } } },
    { op: 'scale', by: 2.2, source: { op: 'fbm', octaves: 3, seed: 12, source: { op: 'frequency', value: 1 / 35, source: { op: 'noise', seed: 12 } } } },
  ],
};

export function fieldTerrain(spec: FieldSpec): TerrainQuery {
  return terrainFromField(buildField(spec));
}

export const fieldQuery: TerrainQueryImplementation = {
  id: 'terrain-query.field',
  version: '1.0.0',
  contract: TERRAIN_QUERY_CONTRACT.id,
  description: 'Heights from a FieldSpec, normals by central differences.',
  example: () => fieldTerrain(ROLLING_HILLS),
};
