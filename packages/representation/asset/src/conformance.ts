// Conformance for asset.descriptor@1. One suite for every asset in every package: an agent adding a
// tree, a wheel or a locomotive gets the same checks for free.

import { hashArray } from '@ee/random';
import { validateMesh, triangleCount, bounds } from '@ee/mesh';
import { validateMaterial } from '@ee/material';
import { identity } from '@ee/math';
import { resolveParams, type AssetDescriptor, type AssetOutput, type Params } from './contract.ts';
import { partTransform } from './motion.ts';

export interface AssetCheck {
  name: string;
  pass: boolean;
  detail: string;
}

export interface AssetReport {
  asset: string;
  version: string;
  tier: string;
  pass: boolean;
  triangles: number;
  buildMs: number;
  checks: AssetCheck[];
}

/** Identity of an output: changes whenever any vertex, index, group or material changes. */
export function outputHash(o: AssetOutput): string {
  const meshes = [o.mesh, ...(o.parts ?? []).map((p) => p.mesh)];
  const parts = meshes.flatMap((m) => [hashArray(m.positions), hashArray(m.normals), hashArray(m.colors), hashArray(m.indices)]);
  const meta = JSON.stringify([meshes.map((m) => m.groups), o.materials, o.anchors ?? null, (o.parts ?? []).map((p) => [p.name, p.motion])]);
  let h = 0;
  for (let i = 0; i < meta.length; i++) h = Math.imul(h ^ meta.charCodeAt(i), 16777619);
  return hashArray(new Uint32Array([...parts.map((p) => Number.parseInt(p.slice(0, 8), 16)), h >>> 0]));
}

export interface CheckOptions {
  params?: Params;
  /** Seeds to test. Generators need at least two. */
  seeds?: number[];
  /** Clock for the timing figure; injected so this module stays portable. */
  now?: () => number;
}

export function checkAsset(asset: AssetDescriptor, opts: CheckOptions = {}): AssetReport {
  const checks: AssetCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const now = opts.now ?? (() => 0);
  const seeds = opts.seeds ?? [1, 2, 3];
  let params: Params = {};
  try {
    params = resolveParams(asset, opts.params);
    add('params', true, `${Object.keys(params).length} parameters resolved`);
  } catch (e) {
    add('params', false, (e as Error).message);
    return { asset: asset.id, version: asset.version, tier: asset.tier, pass: false, triangles: 0, buildMs: 0, checks };
  }
  add('metadata', /^[a-z][a-z0-9]*(\.[a-z0-9-]+)+$/.test(asset.id) && /^\d+\.\d+\.\d+$/.test(asset.version) && asset.description.length > 10 && asset.frame.length > 5,
    'id, semver version, description and frame are present and well formed');

  const t0 = now();
  const first = asset.build({ seed: seeds[0]!, params });
  const buildMs = now() - t0;
  const again = asset.build({ seed: seeds[0]!, params });
  add('determinism', outputHash(first) === outputHash(again), 'same seed and parameters give an identical output');

  const mr = validateMesh(first.mesh);
  const failed = mr.checks.filter((c) => !c.pass);
  add('mesh', mr.pass, mr.pass ? `${mr.vertices} vertices, ${mr.triangles} triangles` : failed.map((c) => `${c.name}: ${c.detail}`).join('; '));

  const parts = first.parts ?? [];
  if (parts.length) {
    const bad = parts.filter((p) => !validateMesh(p.mesh).pass).map((p) => p.name);
    add('parts.meshes', bad.length === 0, bad.length ? `invalid part meshes: ${bad.join(', ')}` : `${parts.length} parts`);
    const names = new Set<string>();
    let dup = '';
    for (const p of parts) { if (names.has(p.name)) dup ||= p.name; names.add(p.name); }
    add('parts.names', dup === '', dup ? `duplicate part name ${dup}` : 'unique');
    // every motion is the identity at rest and finite while rolling
    let restOff = 0, nonFinite = 0;
    const id = identity();
    for (const p of parts) {
      const m0 = partTransform(p.motion, 0);
      for (let i = 0; i < 16; i++) restOff = Math.max(restOff, Math.abs(m0[i]! - id[i]!));
      for (const d of [0.3, 1.7, 12.5, 300]) if (partTransform(p.motion, d).some((v) => !Number.isFinite(v))) nonFinite++;
    }
    add('parts.motion', restOff < 1e-9 && nonFinite === 0, `rest offset ${restOff.toExponential(1)}, ${nonFinite} non-finite poses`);
  }

  const ids = new Set(first.materials.map((m) => m.id));
  const used = new Set([first.mesh, ...parts.map((p) => p.mesh)].flatMap((m) => m.groups.map((g) => g.material)));
  const missing = [...used].filter((m) => !ids.has(m));
  const unused = [...ids].filter((m) => !used.has(m));
  add('materials.cover', missing.length === 0, missing.length ? `groups use undefined materials: ${missing.join(', ')}` : `${used.size} materials`);
  add('materials.unused', unused.length === 0, unused.length ? `defined but unused: ${unused.join(', ')}` : 'none');
  const matProblems = first.materials.flatMap(validateMaterial);
  add('materials.valid', matProblems.length === 0, matProblems.join('; ') || 'all valid');

  const tris = triangleCount(first.mesh) + parts.reduce((s2, p) => s2 + triangleCount(p.mesh), 0);
  add('budget', tris <= asset.budget.triangles, `${tris} of ${asset.budget.triangles} triangles`);
  const b = bounds(first.mesh);
  add('non-empty', tris > 0 && b.max[1] > b.min[1], `height ${(b.max[1] - b.min[1]).toFixed(3)} m`);

  if (asset.tier === 'generator') {
    const hashes = new Set(seeds.map((s) => outputHash(asset.build({ seed: s, params }))));
    add('seed-variety', hashes.size === seeds.length, `${hashes.size} distinct outputs from ${seeds.length} seeds`);
    let over = 0;
    for (const s of seeds) if (triangleCount(asset.build({ seed: s, params }).mesh) > asset.budget.triangles) over++;
    add('budget.all-seeds', over === 0, `${over} seeds over budget`);
  }

  return { asset: asset.id, version: asset.version, tier: asset.tier, pass: checks.every((c) => c.pass), triangles: tris, buildMs, checks };
}
