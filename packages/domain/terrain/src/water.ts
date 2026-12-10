// Water surfaces: a still lake held in a hollow, and a river ribbon along a carved channel. Both are flat
// sheets; the renderer's sky reflection and Fresnel do the rest. Shorelines come from the terrain cutting
// through the sheet, so the water only needs to reach a little past the bank.

import { MeshWriter, type MeshData } from '@ee/mesh';
import { material, srgb, type MaterialSpec } from '@ee/material';
import type { AssetDescriptor } from '@ee/asset';
import type { TerrainQuery } from './contract.ts';

const WATER = srgb('#22383a');

export function waterMaterial(): MaterialSpec {
  return material('water', '#ffffff', { roughness: 0.06 });
}

/** A still water sheet at `level` over every cell of a square around `centre` where the ground dips below it. */
export function meshLake(q: TerrainQuery, centre: [number, number], radius: number, level: number, cell = 3): MeshData {
  const w = new MeshWriter().material('water').color(WATER);
  const n = Math.ceil((radius * 2) / cell);
  const x0 = centre[0] - radius, z0 = centre[1] - radius;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const xa = x0 + c * cell, za = z0 + r * cell, xb = xa + cell, zb = za + cell;
      if (Math.hypot(xa + cell / 2 - centre[0], za + cell / 2 - centre[1]) > radius) continue;
      const below = [q.heightAt(xa, za), q.heightAt(xb, za), q.heightAt(xb, zb), q.heightAt(xa, zb)].some((h) => h < level);
      if (!below) continue;
      w.polygon([[xa, level, za], [xa, level, zb], [xb, level, zb], [xb, level, za]], [0, 1, 0]);
    }
  }
  return w.build();
}

type P3 = [number, number, number];

export const waterRibbon: AssetDescriptor = {
  id: 'terrain.water-ribbon',
  version: '1.0.0',
  tier: 'part',
  description: 'A river or canal surface: a flat ribbon of water along a path, set below the path level.',
  frame: 'the coordinates of the given path',
  params: {
    path: { type: 'json', default: [[0, 0.4, -30], [0, 0, 30]], description: 'centreline [[x,y,z],...] metres; y is the bank level' },
    width: { type: 'number', default: 8, min: 0.5, max: 200, description: 'water surface width, metres' },
    drop: { type: 'number', default: 0.8, min: 0, max: 10, description: 'water surface below the path level, metres' },
  },
  budget: { triangles: 40000 },
  build({ params }) {
    const path = params.path as P3[];
    const half = (params.width as number) / 2;
    const drop = params.drop as number;
    const w = new MeshWriter().material('water').color(WATER);
    // open profile right to left so the face is up; a flat sheet
    w.sweep([[half, -drop], [-half, -drop]], path);
    const mesh = w.build();
    for (let i = 1; i < mesh.normals.length; i += 3) { mesh.normals[i - 1] = 0; mesh.normals[i] = 1; mesh.normals[i + 1] = 0; }
    return { mesh, materials: [waterMaterial()] };
  },
};
