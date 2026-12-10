// The regular-grid mesher: a rectangle of terrain as MeshData, coloured by a surface. Vertices sit
// exactly on heightAt, so two patches that share an edge share its heights exactly.

import { MeshWriter, type MeshData } from '@ee/mesh';
import type { TerrainQuery, TerrainSurface } from './contract.ts';

export interface GridRegion {
  x0: number;
  z0: number;
  width: number;
  depth: number;
  /** Quads across x and z. */
  cols: number;
  rows: number;
}

export function meshTerrainGrid(q: TerrainQuery, region: GridRegion, surface?: TerrainSurface, material = 'terrain'): MeshData {
  const w = new MeshWriter().material(material);
  const ids: number[] = [];
  const keys: number[] = [];
  for (let r = 0; r <= region.rows; r++) {
    const z = region.z0 + (r / region.rows) * region.depth;
    for (let c = 0; c <= region.cols; c++) {
      const x = region.x0 + (c / region.cols) * region.width;
      const h = q.heightAt(x, z);
      const n = q.normalAt(x, z);
      const col = surface ? surface.colorAt(x, z, h, n) : ([1, 1, 1] as const);
      ids.push(w.vertex([x, h, z], n, col));
      if (surface?.seasonsAt) for (const k of surface.seasonsAt(x, z, h, n)) keys.push(k[0], k[1], k[2], 1);
    }
  }
  const stride = region.cols + 1;
  for (let r = 0; r < region.rows; r++) {
    for (let c = 0; c < region.cols; c++) {
      const a = ids[r * stride + c]!, b = ids[r * stride + c + 1]!, d = ids[(r + 1) * stride + c]!, e = ids[(r + 1) * stride + c + 1]!;
      w.quad(a, b, e, d);
    }
  }
  const mesh = w.build();
  if (keys.length) {
    mesh.seasons = Float32Array.from(keys);
    mesh.dither = new Float32Array(ids.length);
  }
  return mesh;
}
