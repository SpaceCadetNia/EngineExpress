// Contract asset.descriptor@1 — what every buildable asset provides, whatever its tier.
//
//   generator  a family: the seed picks a member (trees, rocks)
//   part       a designed object whose parameters have real meaning (a wheel, a length of track)
//   recipe     a fixed assembly of generators and parts (a particular locomotive)
//
// build() must be pure: the same seed and parameters give the same output, bit for bit. Its output is
// plain data (MeshData plus MaterialSpecs), so any scene or backend can use it.

import type { MeshData } from '@ee/mesh';
import type { MaterialSpec } from '@ee/material';
import type { PartMotion } from './motion.ts';

export const ASSET_CONTRACT = { id: 'asset.descriptor', version: '1.1.0' } as const;

export type Tier = 'generator' | 'part' | 'recipe';

export interface ParamSpec {
  type: 'number' | 'integer' | 'boolean' | 'string' | 'json';
  default: unknown;
  min?: number;
  max?: number;
  options?: readonly string[];
  /** Units and meaning, e.g. "driving wheel diameter, metres". */
  description: string;
}

export type Params = Record<string, unknown>;

export interface AssetInput {
  seed: number;
  params: Params;
}

/** A moving part (a wheelset, a rod), authored in its rest pose; see motion.ts. Added in 1.1. */
export interface AssetPart {
  name: string;
  mesh: MeshData;
  motion: PartMotion;
}

export interface AssetOutput {
  /** The fixed body. */
  mesh: MeshData;
  /** One entry per material id used by the mesh's or the parts' groups. */
  materials: MaterialSpec[];
  /**
   * Named points in the asset's own frame, metres. Vehicles provide `front` and `rear` (coupling faces)
   * and `pivot.front` and `pivot.rear` (where the body rests on the track: the ends of a rigid
   * wheelbase, or truck centres), so a scene can sit each vehicle on a curve.
   */
  anchors?: Record<string, [number, number, number]>;
  /** Moving parts. Leave out for static assets. */
  parts?: AssetPart[];
}

/** The body and every part in its rest pose, merged: what a still picture of the asset shows. */
export function restMeshes(o: AssetOutput): MeshData[] {
  return [o.mesh, ...(o.parts ?? []).map((p) => p.mesh)];
}

export interface AssetDescriptor {
  /** Stable id, e.g. "vegetation.tree.winter-broadleaf". Never reused for something else. */
  id: string;
  /** Semver. Any change to the output for the same input is a major bump. */
  version: string;
  tier: Tier;
  description: string;
  params: Record<string, ParamSpec>;
  /** Most triangles build() may produce for any valid input. */
  budget: { triangles: number };
  /** Origin and orientation, so placement is predictable. */
  frame: string;
  build(input: AssetInput): AssetOutput;
}

/** Fill defaults and check every parameter against its spec. Throws with every problem listed. */
export function resolveParams(asset: AssetDescriptor, given: Params = {}): Params {
  const out: Params = {};
  const problems: string[] = [];
  for (const key of Object.keys(given)) if (!(key in asset.params)) problems.push(`unknown parameter "${key}"`);
  for (const [key, spec] of Object.entries(asset.params)) {
    const v = key in given ? given[key] : spec.default;
    switch (spec.type) {
      case 'number':
      case 'integer':
        if (typeof v !== 'number' || !Number.isFinite(v)) problems.push(`${key} must be a number`);
        else {
          if (spec.type === 'integer' && !Number.isInteger(v)) problems.push(`${key} must be an integer`);
          if (spec.min !== undefined && v < spec.min) problems.push(`${key} must be >= ${spec.min}`);
          if (spec.max !== undefined && v > spec.max) problems.push(`${key} must be <= ${spec.max}`);
        }
        break;
      case 'boolean':
        if (typeof v !== 'boolean') problems.push(`${key} must be true or false`);
        break;
      case 'string':
        if (typeof v !== 'string') problems.push(`${key} must be a string`);
        else if (spec.options && !spec.options.includes(v)) problems.push(`${key} must be one of ${spec.options.join(', ')}`);
        break;
      case 'json':
        break;
    }
    out[key] = v;
  }
  if (problems.length) throw new Error(`${asset.id}@${asset.version}: ${problems.join('; ')}`);
  return out;
}
