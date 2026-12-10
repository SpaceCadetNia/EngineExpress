// Recipes: specific, stable assets as data. A recipe is a tree of nodes; each node uses an asset from
// the catalog with fixed parameters and seed, and is placed by a transform or by attaching one of its
// anchors to an anchor of an earlier node (a tender coupled behind its engine). The lockfile pins the
// exact versions the recipe was approved with.

import { compose, identity, multiply, transformPoint, translation, type Mat4 } from '@ee/math';
import { mergeMeshes, transformMesh, type MeshData } from '@ee/mesh';
import { resolveParams, restMeshes, type AssetDescriptor, type AssetOutput } from '@ee/asset';
import type { MaterialSpec } from '@ee/material';
import { contentHash } from '@ee/random';
import type { Catalog } from './catalog.ts';

export interface RecipeNode {
  name: string;
  use?: string;
  params?: Record<string, unknown>;
  seed?: number;
  transform?: { position?: [number, number, number]; rotation?: [number, number, number]; scale?: [number, number, number] };
  /** Put this node's `own` anchor on the `anchor` of the earlier node called `to`. */
  attach?: { to: string; anchor: string; own: string; gap?: [number, number, number] };
  children?: RecipeNode[];
}

/** One vehicle of a consist: coupled behind the one before it. */
export interface ConsistVehicle {
  name: string;
  use: string;
  params?: Record<string, unknown>;
  seed?: number;
  /** Slack between this vehicle's front coupling and the previous one's rear, metres. Default 0. */
  gap?: number;
}

export interface Recipe {
  id: string;
  name: string;
  version: string;
  description?: string;
  uses: Record<string, { ref: string; range: string }>;
  /** A rigid assembly (one body). Give this or `consist`. */
  root?: RecipeNode;
  /**
   * Vehicles coupled front to back. Each is placed on the track separately, so the train bends with the
   * line and every vehicle rests on the rails. Vehicles must provide front, rear and pivot anchors.
   */
  consist?: ConsistVehicle[];
}

export interface RecipeLock {
  recipe: string;
  recipeHash: string;
  resolved: Record<string, { ref: string; version: string }>;
  approvedIn?: string;
}

/** Identity of a recipe's content, as recorded in its lockfile. Editor hints ($schema) do not count. */
export function recipeHash(r: Recipe): string {
  const { $schema: _hint, ...content } = r as Recipe & { $schema?: string };
  return contentHash(content);
}

/** Exact versions the catalog would pick for each alias today (to write or refresh a lockfile). */
export function lockRecipe(r: Recipe, catalog: Catalog): RecipeLock {
  const resolved: RecipeLock['resolved'] = {};
  for (const [alias, u] of Object.entries(r.uses)) resolved[alias] = { ref: u.ref, version: catalog.asset(u.ref, u.range).version };
  return { recipe: r.id, recipeHash: recipeHash(r), resolved };
}

function resolver(r: Recipe, catalog: Catalog, lock?: RecipeLock): (alias: string) => AssetDescriptor {
  return (alias: string) => {
    const u = r.uses[alias];
    if (!u) throw new Error(`${r.id}: node uses unknown alias "${alias}"`);
    const pinned = lock?.resolved[alias];
    return catalog.asset(u.ref, pinned ? pinned.version : u.range);
  };
}

export interface BuiltVehicle {
  name: string;
  output: AssetOutput;
  front: [number, number, number];
  rear: [number, number, number];
  pivots: [number, number];
  gap: number;
}

/** Build each vehicle of a consist recipe in its own frame, checking it has what a consist needs. */
export function buildConsist(r: Recipe, catalog: Catalog, lock?: RecipeLock): BuiltVehicle[] {
  if (!r.consist) throw new Error(`${r.id} is not a consist`);
  if (lock && lock.recipeHash !== recipeHash(r)) throw new Error(`${r.id}: recipe changed since it was locked (hash ${recipeHash(r)} vs ${lock.recipeHash}); re-lock and review`);
  const resolve = resolver(r, catalog, lock);
  return r.consist.map((v) => {
    const asset = resolve(v.use);
    const output = asset.build({ seed: v.seed ?? 0, params: resolveParams(asset, v.params ?? {}) });
    const a = output.anchors ?? {};
    const need = ['front', 'rear', 'pivot.front', 'pivot.rear'].filter((k) => !a[k]);
    if (need.length) throw new Error(`${r.id}: vehicle ${v.name} (${asset.id}) lacks anchors ${need.join(', ')}`);
    return { name: v.name, output, front: a['front']!, rear: a['rear']!, pivots: [a['pivot.front']![2], a['pivot.rear']![2]], gap: v.gap ?? 0 };
  });
}

/** A consist laid out on straight, level track, every part at rest, as one mesh (for previews). */
function buildConsistAtRest(r: Recipe, resolve: (alias: string) => AssetDescriptor): AssetOutput {
  const meshes: MeshData[] = [];
  const materials = new Map<string, MaterialSpec>();
  const anchors: Record<string, [number, number, number]> = {};
  let couple = 0; // z where the next vehicle's front coupling goes
  r.consist!.forEach((v, i) => {
    const asset = resolve(v.use);
    const out = asset.build({ seed: v.seed ?? 0, params: resolveParams(asset, v.params ?? {}) });
    const front = out.anchors?.['front'] ?? [0, 0, 0];
    const rear = out.anchors?.['rear'] ?? [0, 0, 0];
    const dz = i === 0 ? 0 : couple - (v.gap ?? 0) - front[2];
    const m = translation(0, 0, dz);
    for (const mesh of [out.mesh, ...(out.parts ?? []).map((p) => p.mesh)]) meshes.push(transformMesh(mesh, m));
    for (const spec of out.materials) {
      const prev = materials.get(spec.id);
      if (prev && JSON.stringify(prev) !== JSON.stringify(spec)) throw new Error(`${r.id}: vehicles disagree on material "${spec.id}"`);
      materials.set(spec.id, spec);
    }
    for (const [k, p] of Object.entries(out.anchors ?? {})) anchors[`${v.name}.${k}`] = [p[0], p[1], p[2] + dz];
    couple = rear[2] + dz;
  });
  return { mesh: mergeMeshes(meshes), materials: [...materials.values()], anchors };
}

/** A recipe as an asset descriptor (tier "recipe"), so it builds, places and passes conformance like any other. */
export function recipeAsset(r: Recipe, catalog: Catalog, lock?: RecipeLock): AssetDescriptor {
  if (lock) {
    if (lock.recipe !== r.id) throw new Error(`lockfile is for ${lock.recipe}, not ${r.id}`);
    if (lock.recipeHash !== recipeHash(r)) throw new Error(`${r.id}: recipe changed since it was locked (hash ${recipeHash(r)} vs ${lock.recipeHash}); re-lock and review`);
  }
  const resolve = resolver(r, catalog, lock);
  if (!r.root && !r.consist) throw new Error(`${r.id}: a recipe needs a root or a consist`);
  return {
    id: r.id,
    version: r.version,
    tier: 'recipe',
    description: r.description ?? r.name,
    frame: 'the root node frame of the recipe',
    params: {},
    budget: { triangles: 2_000_000 },
    build() {
      if (r.consist) return buildConsistAtRest(r, resolve);
      const parts: MeshData[] = [];
      const materials = new Map<string, MaterialSpec>();
      const anchors: Record<string, [number, number, number]> = {};
      const placed = new Map<string, { m: Mat4; out: AssetOutput | null }>();
      const visit = (node: RecipeNode, parent: Mat4) => {
        let local = node.transform ? compose(node.transform.position ?? [0, 0, 0], node.transform.rotation ?? [0, 0, 0], node.transform.scale ?? [1, 1, 1]) : identity();
        let out: AssetOutput | null = null;
        if (node.use) {
          const asset = resolve(node.use);
          out = asset.build({ seed: node.seed ?? 0, params: resolveParams(asset, node.params ?? {}) });
        }
        let m = multiply(parent, local);
        if (node.attach) {
          const target = placed.get(node.attach.to);
          const theirs = target?.out?.anchors?.[node.attach.anchor];
          const mine = out?.anchors?.[node.attach.own];
          if (!target || !theirs || !mine) throw new Error(`${r.id}: cannot attach ${node.name}.${node.attach.own} to ${node.attach.to}.${node.attach.anchor}`);
          const world = transformPoint(target.m, theirs[0], theirs[1], theirs[2]);
          const gap = node.attach.gap ?? [0, 0, 0];
          // place so that our anchor lands on theirs (orientation follows the parent frame)
          local = translation(world[0] - mine[0] + gap[0], world[1] - mine[1] + gap[1], world[2] - mine[2] + gap[2]);
          m = local;
        }
        placed.set(node.name, { m, out });
        if (out) {
          // materials: keep ids, but give a node its own namespace if it disagrees with an earlier one
          let mesh = out.parts?.length ? mergeMeshes(restMeshes(out)) : out.mesh;
          const rename = new Map<string, string>();
          for (const spec of out.materials) {
            const prev = materials.get(spec.id);
            if (prev && JSON.stringify(prev) !== JSON.stringify(spec)) rename.set(spec.id, `${node.name}.${spec.id}`);
          }
          for (const spec of out.materials) {
            const id = rename.get(spec.id) ?? spec.id;
            materials.set(id, { ...spec, id });
          }
          if (rename.size) mesh = { ...mesh, groups: mesh.groups.map((g) => ({ ...g, material: rename.get(g.material) ?? g.material })) };
          parts.push(transformMesh(mesh, m));
          for (const [k, v] of Object.entries(out.anchors ?? {})) anchors[`${node.name}.${k}`] = transformPoint(m, v[0], v[1], v[2]);
        }
        for (const child of node.children ?? []) visit(child, m);
      };
      visit(r.root!, identity());
      return { mesh: mergeMeshes(parts), materials: [...materials.values()], anchors };
    },
  };
}
