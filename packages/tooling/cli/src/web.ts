// The web build: every portable and browser package, type-stripped to plain JavaScript by Node itself
// (no compiler, no bundler), plus an import map, the scenes and the recipes. The result is a static
// site a WebGPU browser can open over HTTPS or localhost, including at a repository subpath.

import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { stripTypeScriptTypes } from 'node:module';
import { walkFiles, type PackageInfo } from './workspace.ts';
import { SKIP_DIRS } from './gates.ts';

export interface WebBuildOptions {
  defaultScene?: string;
  title?: string;
}

export function buildWeb(root: string, pkgs: PackageInfo[], outDir = path.join(root, 'out', 'web'), options: WebBuildOptions = {}): { outDir: string; files: number } {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  const imports: Record<string, string> = {};
  let files = 0;
  for (const p of pkgs) if (['portable', 'browser'].includes(p.manifest.environment)) imports[p.manifest.id] = './' + p.rel.split(path.sep).join('/') + '/src/' + (p.manifest.id === '@ee/bench' ? 'main' : 'index') + '.js';
  for (const p of pkgs) {
    if (p.manifest.environment !== 'portable' && p.manifest.environment !== 'browser') continue;
    const src = path.join(p.dir, 'src');
    for (const rel of walkFiles(src, SKIP_DIRS)) {
      if (!rel.endsWith('.ts')) continue;
      const code = fs.readFileSync(path.join(src, rel), 'utf8');
      let js = stripTypeScriptTypes(code, { mode: 'strip' });
      js = js.replace(/(from\s*['"]|import\s*\(\s*['"]|import\s+['"])(\.{1,2}\/[^'"]+)\.ts(['"])/g, '$1$2.js$3');
      // Workers have no document import map. Relative module URLs also survive Pages' /repo/ prefix.
      js = js.replace(/(from\s*['"]|import\s*\(\s*['"]|import\s+['"])(@ee\/[^'"]+)(['"])/g, (_m, before, name, after) => {
        if (!imports[name]) throw new Error('Unknown browser module ' + name);
        const current = path.posix.join(p.rel.split(path.sep).join('/'), 'src', rel.split(path.sep).join('/'));
        const relative = path.posix.relative(path.posix.dirname(current), imports[name]!.slice(2));
        return before + (relative.startsWith('.') ? relative : './' + relative) + after;
      });
      const dest = path.join(outDir, p.rel, 'src', rel.replace(/\.ts$/, '.js'));
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, js);
      files++;
    }
  }
  for (const dir of ['scenes', 'recipes']) {
    const from = path.join(root, dir);
    if (fs.existsSync(from)) fs.cpSync(from, path.join(outDir, dir), { recursive: true });
  }
  const escape = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
  fs.writeFileSync(
    path.join(outDir, 'index.html'),
    `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(options.title ?? 'EngineExpress bench')}</title>
${options.defaultScene ? `<meta name="ee-default-scene" content="${escape(options.defaultScene)}">` : ''}
<style>
#loading{position:fixed;inset:0;z-index:100;background:#101b22;display:flex;align-items:center;justify-content:center;color:#eef3e8}#loading[hidden]{display:none}.loading-card{width:min(380px,80vw)}.loading-card h1{font:500 24px system-ui;margin:0 0 20px}#load-stage{font:14px system-ui;color:#bacbbb;min-height:36px}#load-progress{width:100%;height:10px;accent-color:#a5c58c}#load-percent{font:12px system-ui;color:#aebcac;margin-top:8px;text-align:right}
html,body{margin:0;background:#111;color:#ddd;font:13px system-ui}canvas{display:block;max-width:100vw;height:auto}pre{white-space:pre-wrap;padding:1em}</style>
<script type="importmap">${JSON.stringify({ imports }, null, 1)}</script>
</head><body><div id="loading" role="status" aria-live="polite"><div class="loading-card"><h1>Bringing the landscape to life</h1><div id="load-stage">Opening the scene…</div><progress id="load-progress" aria-label="Loading landscape" max="100" value="0"></progress><div id="load-percent">0%</div></div></div><div id="scene-frame" style="position:relative;width:fit-content;max-width:100vw"><canvas id="scene-canvas"></canvas></div><script type="module" src="${imports['@ee/bench']}"></script></body></html>
`,
  );
  return { outDir, files: files + 1 };
}

const MIME: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };

/** Serve a directory on localhost (a secure context, which WebGPU requires). */
export function serve(dir: string, port = 0): Promise<{ url: string; close: () => void }> {
  dir = path.resolve(dir);
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    let file = path.resolve(dir, '.' + decodeURIComponent(url.pathname));
    if (file !== dir && !file.startsWith(dir + path.sep)) {
      res.writeHead(404).end('not found');
      return;
    }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404).end('not found');
      return;
    }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => {
      const addr = server.address();
      const p = typeof addr === 'object' && addr ? addr.port : port;
      resolve({ url: `http://localhost:${p}`, close: () => server.close() });
    });
  });
}
