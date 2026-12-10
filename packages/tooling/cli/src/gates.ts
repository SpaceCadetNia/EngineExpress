// The automatic gates. Each returns problems as data; `ee check` prints them or emits JSON.
// They run without a GPU, network or installed dependencies, so every agent can run them before handing
// work over.

import fs from 'node:fs';
import path from 'node:path';
import { builtinModules } from 'node:module';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { validate } from './schema.ts';
import { readJson, walkFiles, type PackageInfo } from './workspace.ts';

export interface Problem {
  file: string;
  message: string;
}

export interface GateResult {
  gate: string;
  description: string;
  pass: boolean;
  problems: Problem[];
}

const GROUP_LAYER: Record<string, number> = {
  foundation: 0,
  representation: 1,
  domain: 2,
  scene: 3,
  backend: 4,
  tooling: 5,
};

/** Directories never scanned: dependencies, VCS data, caches and derived output. */
export const SKIP_DIRS = new Set(['.git', 'node_modules', '.cache', 'out', '.renders', 'reference', '.DS_Store', '.venv', 'venv', '__pycache__']);

function result(gate: string, description: string, problems: Problem[]): GateResult {
  return { gate, description, pass: problems.length === 0, problems };
}

// ---------------------------------------------------------------------------------------------- manifests

export function gateManifests(root: string, pkgs: PackageInfo[]): GateResult {
  const schema = readJson<Record<string, unknown>>(path.join(root, 'schemas/package.schema.json'));
  const problems: Problem[] = [];
  const ids = new Map<string, string>();
  const implIds = new Map<string, string>();
  const implOwners = new Map<string, string>();
  const contractIds = new Map<string, string>();
  for (const p of pkgs) {
    const file = `${p.rel}/ee.json`;
    for (const e of validate(schema, p.manifest)) problems.push({ file, message: `${e.path} ${e.message}` });
    const m = p.manifest;
    if (ids.has(m.id)) problems.push({ file, message: `duplicate package id ${m.id} (also ${ids.get(m.id)})` });
    ids.set(m.id, file);
    if (p.packageJson.name !== m.id) problems.push({ file, message: `package.json name "${p.packageJson.name}" must equal ${m.id}` });
    if (GROUP_LAYER[m.group] !== undefined && GROUP_LAYER[m.group] !== m.layer) {
      problems.push({ file, message: `group "${m.group}" is layer ${GROUP_LAYER[m.group]}, manifest says ${m.layer}` });
    }
    const groupDir = p.rel.split('/')[1];
    if (groupDir !== m.group) problems.push({ file, message: `lives in packages/${groupDir}/ but declares group "${m.group}"` });
    const declared = Object.keys(p.packageJson.dependencies ?? {}).filter((d) => d.startsWith('@ee/')).sort();
    const listed = [...m.dependsOn].sort();
    if (JSON.stringify(declared) !== JSON.stringify(listed)) {
      problems.push({ file, message: `dependsOn ${JSON.stringify(listed)} must match package.json @ee dependencies ${JSON.stringify(declared)}` });
    }
    for (const c of m.contracts ?? []) {
      if (contractIds.has(c.id)) problems.push({ file, message: `contract ${c.id} is also declared in ${contractIds.get(c.id)}` });
      contractIds.set(c.id, file);
      for (const f of [c.source, c.frozenBy, c.schema, c.conformance?.module]) {
        if (f && !fs.existsSync(path.resolve(p.dir, f))) problems.push({ file, message: `contract ${c.id}: missing file ${f}` });
      }
    }
    const defaults = new Map<string, number>();
    for (const i of m.implementations ?? []) {
      const key = i.id + '@' + i.version;
      if (implIds.has(key)) problems.push({ file, message: `implementation ${key} is also declared in ${implIds.get(key)}` });
      if (implOwners.has(i.id) && implOwners.get(i.id) !== file) problems.push({ file, message: `implementation ${i.id} belongs to ${implOwners.get(i.id)}` });
      implIds.set(key, file); implOwners.set(i.id, file);
      if (!fs.existsSync(path.resolve(p.dir, i.module))) problems.push({ file, message: `implementation ${i.id}: missing ${i.module}` });
      if (i.status === 'default') defaults.set(i.contract, (defaults.get(i.contract) ?? 0) + 1);
    }
    for (const [contract, n] of defaults) {
      if (n > 1) problems.push({ file, message: `${n} implementations claim to be the default for ${contract}` });
    }
  }
  // Every implementation must point at a declared contract.
  for (const p of pkgs) {
    for (const i of p.manifest.implementations ?? []) {
      if (!contractIds.has(i.contract)) problems.push({ file: `${p.rel}/ee.json`, message: `implementation ${i.id} names unknown contract ${i.contract}` });
    }
  }
  return result('manifests', 'ee.json files are valid, consistent with package.json and with each other', problems);
}

// ---------------------------------------------------------------------------------------------- imports

const IMPORT_RE = /(?:import|export)\s+(?:type\s+)?(?:[^'"]*?\sfrom\s*)?['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

export function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/.*$/gm, '$1');
}

export function importsOf(src: string): string[] {
  const out: string[] = [];
  for (const m of stripComments(src).matchAll(IMPORT_RE)) out.push((m[1] ?? m[2]) as string);
  return out;
}

const NODE_BUILTINS = new Set(builtinModules);
const PLATFORM_GLOBALS = /\b(window|document|navigator|process|Buffer|require|globalThis\.process|self\.postMessage)\s*[.(\[]/;
const NONDETERMINISM = /\bMath\.random\b|\bDate\.now\b|\bnew Date\s*\(|\bperformance\.now\b|\bcrypto\.getRandomValues\b/;
const ENGINE_PACKAGES =/^(three|three\/|@react-three|babylonjs|@babylonjs|pixi)/;

export function gateLayering(root: string, pkgs: PackageInfo[]): GateResult {
  const problems: Problem[] = [];
  const byId = new Map(pkgs.map((p) => [p.manifest.id, p]));

  for (const p of pkgs) {
    const m = p.manifest;
    for (const dep of m.dependsOn) {
      const d = byId.get(dep);
      if (!d) problems.push({ file: `${p.rel}/ee.json`, message: `depends on unknown package ${dep}` });
      else if (d.manifest.layer > m.layer) {
        problems.push({ file: `${p.rel}/ee.json`, message: `layer ${m.layer} package depends on ${dep} (layer ${d.manifest.layer}); dependencies must point down` });
      } else if (m.environment === 'portable' && d.manifest.environment !== 'portable') {
        problems.push({ file: `${p.rel}/ee.json`, message: `portable package depends on ${dep}, which is ${d.manifest.environment}` });
      }
    }

    for (const sub of ['src', 'test']) {
      const dir = path.join(p.dir, sub);
      if (!fs.existsSync(dir)) continue;
      for (const rel of walkFiles(dir, SKIP_DIRS)) {
        if (!/\.(ts|js|mjs)$/.test(rel)) continue;
        const file = `${p.rel}/${sub}/${rel}`;
        const src = fs.readFileSync(path.join(dir, rel), 'utf8');
        for (const spec of importsOf(src)) {
          if (spec.startsWith('.')) {
            const target = path.resolve(path.dirname(path.join(dir, rel)), spec);
            if (!target.startsWith(p.dir + path.sep)) problems.push({ file, message: `relative import "${spec}" leaves the package; import it by its @ee/ name` });
            else if (!/\.(ts|js|mjs|json)$/.test(spec)) problems.push({ file, message: `relative import "${spec}" needs its file extension (.ts)` });
            continue;
          }
          if (spec.startsWith('@ee/')) {
            const target = spec.split('/').slice(0, 2).join('/');
            if (target !== m.id && !m.dependsOn.includes(target) && sub === 'src') {
              problems.push({ file, message: `imports ${target} without declaring it in dependsOn` });
            }
            if (target !== m.id && sub === 'test' && !m.dependsOn.includes(target)) {
              problems.push({ file, message: `test imports ${target}; tests may use only the package itself and its declared dependencies` });
            }
            continue;
          }
          const bare = spec.replace(/^node:/, '');
          const isNode = spec.startsWith('node:') || NODE_BUILTINS.has(bare);
          if (sub === 'src' && m.environment === 'portable') {
            if (isNode) problems.push({ file, message: `portable package imports Node module "${spec}"` });
            else if (ENGINE_PACKAGES.test(spec)) problems.push({ file, message: `portable package imports engine "${spec}"; engines belong in backend packages` });
            else problems.push({ file, message: `portable package imports external "${spec}"; foundation code stays dependency-free unless agreed in ARCHITECTURE.md` });
          }
        }
        // tooling may name the folder (to skip it); nothing that builds assets may
        if (m.group !== 'tooling' && /['"`][^'"`]*\breference\//.test(src)) {
          problems.push({ file, message: 'code refers to the reference/ folder; reference material is for looking at, never for building from' });
        }
        if (sub === 'src' && m.environment === 'portable') {
          const code = stripComments(src);
          const hit = code.match(PLATFORM_GLOBALS);
          if (hit) problems.push({ file, message: `portable package uses platform global "${hit[1]}"` });
          const nd = code.match(NONDETERMINISM);
          if (nd) problems.push({ file, message: `"${nd[0]}" makes output depend on time or chance; use @ee/random with a seed` });
        }
      }
    }
  }

  // No dependency cycles.
  const state = new Map<string, 'visiting' | 'done'>();
  const visit = (id: string, trail: string[]): void => {
    if (state.get(id) === 'done') return;
    if (state.get(id) === 'visiting') {
      problems.push({ file: 'packages', message: `dependency cycle: ${[...trail, id].join(' -> ')}` });
      return;
    }
    state.set(id, 'visiting');
    for (const d of byId.get(id)?.manifest.dependsOn ?? []) visit(d, [...trail, id]);
    state.set(id, 'done');
  };
  for (const p of pkgs) visit(p.manifest.id, []);

  return result('layering', 'dependencies point down, are declared, and portable code stays platform-free', problems);
}

// ---------------------------------------------------------------------------------------------- blobs

const BLOB_EXT = /\.(png|jpe?g|gif|webp|avif|bmp|tiff?|exr|hdr|ktx2?|dds|basis|glb|gltf|fbx|obj|usdz?|usdc|blend|abc|ply|stl|wav|mp3|ogg|flac|aac|m4a|mp4|mov|webm|bin|dat|npy|zip|gz|tar|7z|ttf|otf|woff2?)$/i;
const MAX_TEXT_BYTES = 512 * 1024;

/**
 * The files a commit would include: everything git tracks or would add, honouring every .gitignore up
 * the tree (so a local .venv or build folder is never mistaken for source). Falls back to walking the
 * folder, minus SKIP_DIRS, where git is unavailable.
 */
export function sourceFiles(root: string): string[] {
  const git = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', '.'], { cwd: root, encoding: 'utf8' });
  if (git.status === 0) {
    return git.stdout.split('\0').filter((f) => f && fs.existsSync(path.join(root, f)) && !f.split('/').some((part) => SKIP_DIRS.has(part)));
  }
  return walkFiles(root, SKIP_DIRS);
}

export function gateBlobs(root: string): GateResult {
  const problems: Problem[] = [];
  const allowFile = path.join(root, 'blob-allowlist.json');
  const allowed = new Set<string>();
  if (fs.existsSync(allowFile)) {
    const data = readJson<{ entries: { path: string }[] }>(allowFile);
    const schema = readJson<Record<string, unknown>>(path.join(root, 'schemas/blob-allowlist.schema.json'));
    for (const e of validate(schema, data)) problems.push({ file: 'blob-allowlist.json', message: `${e.path} ${e.message}` });
    for (const e of data.entries ?? []) allowed.add(e.path);
  }
  // fulfilled data: data/<output>/ folders with a manifest listing each file and its hash
  const dataDir = path.join(root, 'data');
  const manifestSchema = readJson<Record<string, unknown>>(path.join(root, 'schemas/data-manifest.schema.json'));
  if (fs.existsSync(dataDir)) {
    for (const e of fs.readdirSync(dataDir, { withFileTypes: true })) {
      if (!e.isDirectory() || e.name === 'requests') continue;
      const folder = `data/${e.name}`;
      const mf = path.join(dataDir, e.name, 'manifest.json');
      if (!fs.existsSync(mf)) {
        problems.push({ file: folder, message: 'data folder without manifest.json (see data/README.md)' });
        continue;
      }
      const manifest = readJson<{ files?: { path: string; sha256: string }[] }>(mf);
      for (const err of validate(manifestSchema, manifest)) problems.push({ file: `${folder}/manifest.json`, message: `${err.path} ${err.message}` });
      const listed = new Map((manifest.files ?? []).map((f) => [f.path, f.sha256]));
      for (const rel of walkFiles(path.join(dataDir, e.name), SKIP_DIRS)) {
        if (rel === 'manifest.json') continue;
        const want = listed.get(rel);
        const got = createHash('sha256').update(fs.readFileSync(path.join(dataDir, e.name, rel))).digest('hex');
        if (!want) problems.push({ file: `${folder}/${rel}`, message: 'not listed in the folder manifest' });
        else if (want !== got) problems.push({ file: `${folder}/${rel}`, message: 'content does not match the sha256 in the manifest' });
        allowed.add(`${folder}/${rel}`);
      }
    }
  }
  for (const rel of sourceFiles(root)) {
    if (allowed.has(rel) || rel === 'pnpm-lock.yaml' || rel === 'package-lock.json') continue;
    const full = path.join(root, rel);
    const size = fs.statSync(full).size;
    if (BLOB_EXT.test(rel)) {
      problems.push({ file: rel, message: 'binary asset in source; generate it instead, or add it to blob-allowlist.json with a reason' });
      continue;
    }
    const head = Buffer.alloc(Math.min(size, 8192));
    const fd = fs.openSync(full, 'r');
    fs.readSync(fd, head, 0, head.length, 0);
    fs.closeSync(fd);
    if (head.includes(0)) problems.push({ file: rel, message: 'binary content in source' });
    else if (size > MAX_TEXT_BYTES) problems.push({ file: rel, message: `text file is ${Math.round(size / 1024)} KB; bulk data should be generated or derived, not committed` });
  }
  return result('blobs', 'source branches hold code and text recipes only: no binary or bulk data', problems);
}

// ---------------------------------------------------------------------------------------------- protocol files

/** Which schema checks which protocol files. */
const PROTOCOL: { dir: string; match: RegExp; schema: string }[] = [
  { dir: 'tasks', match: /^T-\d{4}\.json$/, schema: 'task.schema.json' },
  { dir: 'reviews', match: /(^|\/)request\.json$/, schema: 'review-request.schema.json' },
  { dir: 'reviews', match: /(^|\/)review-[^/]+\.json$/, schema: 'review.schema.json' },
  { dir: 'renders/queue', match: /^RQ-\d{4}\.json$/, schema: 'render-request.schema.json' },
  { dir: 'recipes', match: /\.recipe\.json$/, schema: 'recipe.schema.json' },
  { dir: 'recipes', match: /\.lock\.json$/, schema: 'recipe-lock.schema.json' },
  { dir: 'data/requests', match: /^DR-\d{4}\.json$/, schema: 'data-request.schema.json' },
  { dir: 'scenes', match: /\.scene\.json$/, schema: 'scene.schema.json' },
];

export function gateProtocol(root: string): GateResult {
  const problems: Problem[] = [];
  for (const file of fs.readdirSync(path.join(root, 'schemas'))) {
    if (!file.endsWith('.json')) continue;
    try {
      readJson(path.join(root, 'schemas', file));
    } catch (e) {
      problems.push({ file: `schemas/${file}`, message: `invalid JSON: ${(e as Error).message}` });
    }
  }
  const seenIds = new Map<string, string>();
  for (const rule of PROTOCOL) {
    const dir = path.join(root, rule.dir);
    if (!fs.existsSync(dir)) continue;
    const schema = readJson<Record<string, unknown>>(path.join(root, 'schemas', rule.schema));
    for (const rel of walkFiles(dir, SKIP_DIRS)) {
      if (!rule.match.test(rel)) continue;
      const file = `${rule.dir}/${rel}`;
      let data: unknown;
      try {
        data = readJson(path.join(dir, rel));
      } catch (e) {
        problems.push({ file, message: `invalid JSON: ${(e as Error).message}` });
        continue;
      }
      for (const e of validate(schema, data)) problems.push({ file, message: `${e.path} ${e.message}` });
      const id = (data as { id?: unknown }).id;
      if (typeof id === 'string') {
        if (seenIds.has(id)) problems.push({ file, message: `id ${id} is also used by ${seenIds.get(id)}` });
        seenIds.set(id, file);
        const stem = path.basename(rel, '.json');
        if (/^(T|RQ|DR)-\d{4}$/.test(stem) && stem !== id) problems.push({ file, message: `file name ${stem} must match id ${id}` });
      }
    }
  }
  return result('protocol', 'schemas parse; tasks, reviews, render requests and recipes match their schemas', problems);
}
