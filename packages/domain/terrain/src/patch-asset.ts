// terrain.patch: a square of terrain as an asset, for previews and asset conformance. Scenes use the
// query directly (they need heights for placement), and the same mesher.

import type { AssetDescriptor } from '@ee/asset';
import { material } from '@ee/material';
import type { FieldSpec } from '@ee/field';
import { fieldTerrain, ROLLING_HILLS } from './impl/field-query.ts';
import { DEFAULT_SNOW, snowSurface } from './impl/snow.ts';
import { meshTerrainGrid } from './mesher.ts';

export const terrainPatch: AssetDescriptor = {
  id: 'terrain.patch',
  version: '1.0.0',
  tier: 'part',
  description: 'A square of snow-covered terrain from a FieldSpec.',
  frame: 'centred on the origin in x and z; heights as the field gives them',
  params: {
    field: { type: 'json', default: ROLLING_HILLS, description: 'FieldSpec of heights in metres' },
    size: { type: 'number', default: 200, min: 1, description: 'side length, metres' },
    resolution: { type: 'integer', default: 128, min: 2, max: 512, description: 'quads per side' },
    snowCoverage: { type: 'number', default: DEFAULT_SNOW.coverage, min: 0, max: 1, description: 'snow depth, 0 bare to 1 deep' },
  },
  budget: { triangles: 2 * 512 * 512 },
  build({ seed, params }) {
    const size = params.size as number;
    const res = params.resolution as number;
    const q = fieldTerrain(params.field as FieldSpec);
    const surface = snowSurface({ ...DEFAULT_SNOW, seed, coverage: params.snowCoverage as number });
    const mesh = meshTerrainGrid(q, { x0: -size / 2, z0: -size / 2, width: size, depth: size, cols: res, rows: res }, surface);
    return { mesh, materials: [material('terrain', '#ffffff', { roughness: 0.9 })] };
  },
};
