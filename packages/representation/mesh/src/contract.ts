// Contract mesh.meshdata@1 — the one geometry format every builder outputs and every backend reads.
//
// Plain typed arrays, so it crosses any boundary unchanged: a worker, a WebGPU buffer, a Metal buffer,
// a USD export, a file in the derived-data cache.
//
//   positions  xyz per vertex, metres
//   normals    xyz per vertex, unit length
//   colors     rgb per vertex, linear, multiplied with the material's base colour (1,1,1 = no tint)
//   indices    three per triangle, counter-clockwise seen from the side the normals point to
//   groups     contiguous index ranges, one material id each; together they cover every index once
//
// Optional, added in 1.1 (seasons):
//   seasons    4 keyframes per vertex, rgba each (16 floats): midwinter, spring, summer, autumn at year
//              phases 0, 0.25, 0.5, 0.75. rgb replaces `colors` while seasons play; a is presence, 0..1.
//              Renderers interpolate cyclically by the scene's season.
//   dither     1 float per vertex in (0, 1): a vertex's surface is drawn only while its presence is
//              above its dither. Give every vertex of one leaf, flower or snow pad the same value, so
//              each dissolves whole and the set dissolves one by one as presence falls.

//   pivots     (1.2) 4 floats per vertex: the centre of the piece the vertex belongs to (xyz, mesh
//              coordinates) and w = how far the piece falls, metres, as it goes. A piece grows from its
//              centre as presence rises past its dither and shrinks (and falls by w) as it drops, so
//              leaves bud and fall instead of popping. w < 0 marks a vertex that is not part of a piece:
//              its surface is cut where presence crosses dither (melting snow edges).

export const MESHDATA_CONTRACT = { id: 'mesh.meshdata', version: '1.2.0' } as const;

/** Year phases of the four season keyframes. */
export const SEASON_KEYS = ['midwinter', 'spring', 'summer', 'autumn'] as const;

export interface MeshGroup {
  material: string;
  /** First index (not triangle) of the range. */
  start: number;
  /** Number of indices (a multiple of 3). */
  count: number;
}

export interface MeshData {
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  indices: Uint32Array;
  groups: MeshGroup[];
  seasons?: Float32Array;
  dither?: Float32Array;
  pivots?: Float32Array;
}

export interface Bounds {
  min: [number, number, number];
  max: [number, number, number];
}

export function vertexCount(m: MeshData): number {
  return m.positions.length / 3;
}

export function triangleCount(m: MeshData): number {
  return m.indices.length / 3;
}

export function bounds(m: MeshData): Bounds {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const p = m.positions;
  for (let i = 0; i < p.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const v = p[i + k] as number;
      if (v < min[k]!) min[k] = v;
      if (v > max[k]!) max[k] = v;
    }
  }
  return { min, max };
}

export function emptyMesh(): MeshData {
  return { positions: new Float32Array(0), normals: new Float32Array(0), colors: new Float32Array(0), indices: new Uint32Array(0), groups: [] };
}
