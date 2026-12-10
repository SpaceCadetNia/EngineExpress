// Finding the repository root and its packages. Packages live at packages/<group>/<name>/ and are
// identified by their ee.json manifest.

import fs from 'node:fs';
import path from 'node:path';

export interface ContractEntry {
  id: string;
  version: string;
  source: string;
  schema?: string;
  frozenBy?: string;
  conformance?: { module: string; export: string };
}

export interface ImplementationEntry {
  id: string;
  contract: string;
  version: string;
  module: string;
  export: string;
  status: 'candidate' | 'available' | 'default' | 'deprecated';
}

export interface Manifest {
  id: string;
  layer: number;
  group: string;
  environment: 'portable' | 'browser' | 'node' | 'native';
  stability: string;
  purpose: string;
  dependsOn: string[];
  contracts: ContractEntry[];
  implementations: ImplementationEntry[];
}

export interface PackageInfo {
  dir: string;
  rel: string;
  manifest: Manifest;
  packageJson: { name?: string; dependencies?: Record<string, string> };
}

export function findRoot(start = process.cwd()): string {
  let dir = path.resolve(start);
  for (;;) {
    if (fs.existsSync(path.join(dir, 'AGENTS.md')) && fs.existsSync(path.join(dir, 'packages'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error('Not inside an EngineExpress checkout (no AGENTS.md + packages/ found).');
    dir = parent;
  }
}

export function readJson<T = unknown>(file: string): T {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

export function loadPackages(root: string): PackageInfo[] {
  const out: PackageInfo[] = [];
  const pkgRoot = path.join(root, 'packages');
  for (const group of fs.readdirSync(pkgRoot, { withFileTypes: true })) {
    if (!group.isDirectory()) continue;
    for (const name of fs.readdirSync(path.join(pkgRoot, group.name), { withFileTypes: true })) {
      if (!name.isDirectory()) continue;
      const dir = path.join(pkgRoot, group.name, name.name);
      const manifestFile = path.join(dir, 'ee.json');
      if (!fs.existsSync(manifestFile)) continue;
      const pj = path.join(dir, 'package.json');
      out.push({
        dir,
        rel: path.relative(root, dir).split(path.sep).join('/'),
        manifest: readJson<Manifest>(manifestFile),
        packageJson: fs.existsSync(pj) ? readJson(pj) : {},
      });
    }
  }
  return out.sort((a, b) => a.manifest.layer - b.manifest.layer || a.manifest.id.localeCompare(b.manifest.id));
}

/** Every file under dir, skipping the given directory names. Paths relative to dir, '/'-separated. */
export function walkFiles(dir: string, skip: Set<string>, base = dir): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip.has(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walkFiles(full, skip, base));
    else if (e.isFile()) out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out;
}

/** Make @ee/* importable from anywhere in the repo: node_modules/@ee/<name> -> the package. */
export function linkPackages(root: string, pkgs: PackageInfo[]): string[] {
  const scope = path.join(root, 'node_modules', '@ee');
  fs.mkdirSync(scope, { recursive: true });
  const linked: string[] = [];
  for (const p of pkgs) {
    const link = path.join(scope, p.manifest.id.slice('@ee/'.length));
    const target = path.relative(scope, p.dir);
    let current: string | null = null;
    try {
      current = fs.readlinkSync(link);
    } catch {
      current = null;
    }
    if (current === target) continue;
    if (current !== null || fs.existsSync(link)) fs.rmSync(link, { recursive: true, force: true });
    fs.symlinkSync(target, link, 'dir');
    linked.push(p.manifest.id);
  }
  return linked;
}
