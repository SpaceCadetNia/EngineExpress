// ee: the EngineExpress command line. Every command can print JSON (--json) so any agent, script or CI
// job can read the result without parsing prose.
//
//   ee link                 make @ee/* packages importable (node_modules symlinks); safe to repeat
//   ee list [--json]        packages, layers, contracts and implementations
//   ee check [--json]       all automatic gates (manifests, layering, blobs, protocol)
//   ee test [pkg...]        unit, conformance and known-answer tests (node:test)
//   ee conformance [--json] run each contract's conformance suite on every implementation
//   ee tasks [--json]       open work, from tasks/
//   ee verify               check + test + conformance: what must pass before handing work over
//   ee lock <recipe...>     write or refresh recipes/<name>.lock.json (exact versions + content hash)
//   ee web                  build the static bench site into out/web
//   ee serve [--port 8787]  build and serve the bench for a person to look at
//   ee woodland-suite --scene <file> [--adapter software] [--size WxH] [--name n]
//   ee render-suite --scene <file> [--adapter software] [--size WxH] [--name n]
//   ee render (--scene <file> | --asset <id> [--seed n] [--params json]) [--hour h] [--season phase] [--time s] [--size WxH]
//            [--view three-quarter|side-left|side-right|front|top|wide|overview|topo|groundwater] [--out dir] [--name n]
//            [--adapter auto|hardware|software] [--timeout s]
//                           draw headlessly through the WebGPU backend, save PNG + metrics JSON

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { findRoot, linkPackages, loadPackages, readJson, walkFiles, type PackageInfo } from './workspace.ts';
import { gateBlobs, gateLayering, gateManifests, gateProtocol, SKIP_DIRS, type GateResult } from './gates.ts';
import { buildWeb, serve } from './web.ts';
import { render } from './render.ts';
import { renderSuite, WOODLAND_SHOTS } from './render-suite.ts';

const args = process.argv.slice(2);
const command = args[0] ?? 'help';
const json = args.includes('--json');
const flag = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && i + 1 < args.length && !args[i + 1]!.startsWith('--') ? args[i + 1] : undefined;
};
const VALUED = new Set(['--scene', '--asset', '--seed', '--params', '--hour', '--season', '--time', '--view', '--size', '--out', '--name', '--adapter', '--timeout', '--port']);
const positional = args.slice(1).filter((a, i, all) => !a.startsWith('--') && !VALUED.has(all[i - 1] ?? ''));

function emit(data: unknown, human: () => void): void {
  if (json) process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
  else human();
}

function selectPackages(pkgs: PackageInfo[], names: string[]): PackageInfo[] {
  if (names.length === 0) return pkgs;
  return pkgs.filter((p) => names.some((n) => p.manifest.id === n || p.manifest.id === `@ee/${n}` || p.rel.endsWith(`/${n}`)));
}

async function main(): Promise<number> {
  const root = findRoot();
  const pkgs = loadPackages(root);

  switch (command) {
    case 'link': {
      const linked = linkPackages(root, pkgs);
      emit({ linked }, () => console.log(linked.length ? `linked ${linked.join(', ')}` : 'all packages already linked'));
      return 0;
    }

    case 'list': {
      const rows = pkgs.map((p) => ({
        id: p.manifest.id,
        layer: p.manifest.layer,
        group: p.manifest.group,
        environment: p.manifest.environment,
        stability: p.manifest.stability,
        path: p.rel,
        contracts: p.manifest.contracts.map((c) => `${c.id}@${c.version}`),
        implementations: p.manifest.implementations.map((i) => `${i.id}@${i.version}${i.status === 'default' ? ' (default)' : ''}`),
      }));
      emit(rows, () => {
        for (const r of rows) {
          console.log(`L${r.layer} ${r.id.padEnd(16)} ${r.environment.padEnd(9)} ${r.path}`);
          for (const c of r.contracts) console.log(`     contract  ${c}`);
          for (const i of r.implementations) console.log(`     impl      ${i}`);
        }
      });
      return 0;
    }

    case 'check': {
      const results: GateResult[] = [gateManifests(root, pkgs), gateLayering(root, pkgs), gateBlobs(root), gateProtocol(root)];
      const pass = results.every((r) => r.pass);
      emit({ pass, gates: results }, () => {
        for (const r of results) {
          console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.gate.padEnd(10)} ${r.description}`);
          for (const p of r.problems) console.log(`        ${p.file}: ${p.message}`);
        }
        console.log(pass ? '\nAll gates pass.' : '\nSome gates failed.');
      });
      return pass ? 0 : 1;
    }

    case 'test': {
      linkPackages(root, pkgs);
      const files: string[] = [];
      for (const p of selectPackages(pkgs, positional)) {
        const dir = path.join(p.dir, 'test');
        if (!fs.existsSync(dir)) continue;
        for (const rel of walkFiles(dir, SKIP_DIRS)) if (/\.test\.(ts|js|mjs)$/.test(rel)) files.push(path.join(dir, rel));
      }
      if (files.length === 0) {
        console.log('no test files found');
        return 1;
      }
      const reporter = json ? ['--test-reporter=tap'] : ['--test-reporter=spec'];
      const run = spawnSync(process.execPath, ['--test', ...reporter, ...files], { stdio: 'inherit', cwd: root });
      return run.status ?? 1;
    }

    case 'conformance': {
      linkPackages(root, pkgs);
      const contracts = new Map<string, { pkg: PackageInfo; module: string; export: string }>();
      for (const p of pkgs) {
        for (const c of p.manifest.contracts) if (c.conformance) contracts.set(c.id, { pkg: p, ...c.conformance });
      }
      const reports: unknown[] = [];
      let pass = true;
      for (const p of pkgs) {
        for (const impl of p.manifest.implementations) {
          const suite = contracts.get(impl.contract);
          if (!suite) continue;
          const check = (await import(pathToFileURL(path.resolve(suite.pkg.dir, suite.module)).href))[suite.export];
          const subject = (await import(pathToFileURL(path.resolve(p.dir, impl.module)).href))[impl.export];
          if (typeof check !== 'function' || !subject) {
            reports.push({ implementation: impl.id, pass: false, error: 'conformance suite or implementation export not found' });
            pass = false;
            continue;
          }
          const report = check(subject) as { pass: boolean };
          if (subject.version !== impl.version) {
            Object.assign(report, { pass: false, error: `ee.json says ${impl.version}, code says ${subject.version}` });
          }
          pass &&= report.pass;
          // asset reports name their subject `asset`; normalise so every report reads the same
          reports.push({ status: impl.status, implementation: impl.id, ...report });
        }
      }
      emit({ pass, reports }, () => {
        for (const r of reports as { implementation: string; version?: string; pass: boolean; status?: string; error?: string; checks?: { name: string; pass: boolean; value: number; limit: string }[] }[]) {
          console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.implementation}@${r.version ?? '?'}${r.status === 'default' ? ' (default)' : ''}${r.error ? `  ${r.error}` : ''}`);
          for (const c of r.checks ?? []) console.log(`        ${c.pass ? ' ' : '!'} ${c.name.padEnd(16)} ${String(c.value).padEnd(12)} ${c.limit}`);
        }
      });
      return pass ? 0 : 1;
    }

    case 'tasks': {
      const dir = path.join(root, 'tasks');
      const tasks = fs.existsSync(dir)
        ? fs.readdirSync(dir).filter((f) => /^T-\d{4}\.json$/.test(f)).sort().map((f) => readJson<Record<string, unknown>>(path.join(dir, f)))
        : [];
      const show = args.includes('--all') ? tasks : tasks.filter((t) => t.status !== 'done');
      emit(show, () => {
        for (const t of show) {
          const gpu = t.needsGpu ? ' [gpu]' : '';
          const who = t.claimedBy ? ` (${t.claimedBy})` : '';
          console.log(`${t.id}  ${String(t.status).padEnd(9)} ${String(t.kind).padEnd(14)} ${t.title}${gpu}${who}`);
        }
        if (show.length === 0) console.log('no open tasks');
      });
      return 0;
    }

    case 'verify': {
      // each step in its own process, so one step's failure cannot hide another's output
      for (const step of ['check', 'test', 'conformance']) {
        console.log(`\n== ee ${step}`);
        const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), step], { stdio: 'inherit', cwd: root });
        if (r.status !== 0) {
          console.log(`\nverify: ${step} failed`);
          return r.status ?? 1;
        }
      }
      console.log('\nverify: everything passed');
      return 0;
    }

    case 'lock': {
      linkPackages(root, pkgs);
      const { lockRecipe } = await import('@ee/scene');
      const { standardCatalog } = await import('@ee/catalog');
      const names = positional.length ? positional : fs.readdirSync(path.join(root, 'recipes')).filter((f) => f.endsWith('.recipe.json')).map((f) => f.replace(/\.recipe\.json$/, ''));
      const out: Record<string, unknown> = {};
      for (const name of names) {
        const file = path.join(root, 'recipes', `${name.replace(/^recipe\./, '')}.recipe.json`);
        const recipe = readJson(file);
        const lock = { $schema: '../schemas/recipe-lock.schema.json', ...lockRecipe(recipe as never, standardCatalog()) };
        fs.writeFileSync(file.replace(/\.recipe\.json$/, '.lock.json'), JSON.stringify(lock, null, 2) + '\n');
        out[name] = lock;
      }
      emit(out, () => { for (const [k, v] of Object.entries(out)) console.log(`locked ${k}: ${JSON.stringify((v as { resolved: unknown }).resolved)}`); });
      return 0;
    }

    case 'web': {
      const r = buildWeb(root, pkgs);
      emit(r, () => console.log(`built ${r.files} files into ${path.relative(root, r.outDir)}`));
      return 0;
    }

    case 'serve': {
      const r = buildWeb(root, pkgs);
      const s = await serve(r.outDir, Number(flag('port') ?? 8787));
      console.log(`bench at ${s.url}/?scene=/scenes/snowy-hall.scene.json   (Ctrl-C to stop)`);
      console.log(`one asset: ${s.url}/?asset=recipe.gwr-hall-like   or   ${s.url}/?asset=vegetation.tree.snow-conifer&seed=3`);
      await new Promise(() => {});
      return 0;
    }

    case 'woodland-suite':
    case 'render-suite':
    case 'render': {
      const [w, h] = (flag('size') ?? '1280x720').split('x').map(Number) as [number, number];
      const scene = flag('scene');
      const asset = flag('asset');
      if (!scene && !asset) throw new Error('ee render needs --scene <file> or --asset <id>');
      const seedFlag = flag('seed');
      const hourFlag = flag('hour');
      const paramsFlag = flag('params');
      const opts: Parameters<typeof render>[2] = {
        width: w,
        height: h,
        outDir: path.resolve(root, flag('out') ?? 'out/renders'),
        name: flag('name') ?? (scene ? path.basename(scene).replace(/\.scene\.json$|\.json$/, '') : `${asset}-${seedFlag ?? 1}`),
        adapter: (flag('adapter') ?? 'auto') as 'auto' | 'hardware' | 'software',
        timeoutSec: Number(flag('timeout') ?? 900),
      };
      if (scene) opts.scene = scene;
      if (asset) opts.asset = asset;
      if (seedFlag !== undefined) opts.seed = Number(seedFlag);
      if (hourFlag !== undefined) opts.hour = Number(hourFlag);
      if (flag('season') !== undefined) opts.season = Number(flag('season'));
      const viewFlag = flag('view');
      if (viewFlag !== undefined) opts.view = viewFlag;
      const timeFlag = flag('time');
      if (timeFlag !== undefined) opts.time = Number(timeFlag);
      if (paramsFlag !== undefined) opts.params = paramsFlag;
      if (command === 'render-suite' || command === 'woodland-suite') {
        const suite = await renderSuite(root, pkgs, opts, render, command === 'woodland-suite' ? WOODLAND_SHOTS : undefined);
        emit(suite, () => console.log(path.relative(root, suite.manifest) + '  ' + suite.shots.length + ' verified captures'));
        return 0;
      }
      const r = await render(root, pkgs, opts);
      emit(r.report, () => {
        const t = r.report.timings as Record<string, number>;
        const st = r.report.stats as Record<string, number>;
        console.log(`${path.relative(root, r.png)}  ${w}x${h}  ${(r.report.adapter as Record<string, string>)?.architecture === 'canvas2d' ? 'CPU Canvas2D' : (r.report.software ? 'software adapter' : 'hardware adapter')}`);
        console.log(`  build ${t.buildMs} ms, upload ${t.uploadMs} ms, gpu ${t.gpuMs} ms; ${st.instances} instances, ${st.drawnTriangles} triangles drawn`);
        for (const l of r.report.logs as string[]) console.log(`  ${l}`);
      });
      return 0;
    }

    default:
      console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n'));
      return command === 'help' ? 0 : 1;
  }
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(2);
  },
);
