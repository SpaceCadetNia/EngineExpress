// Build-only entry point. Visitors need a WebGPU browser, never Node or a local server.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildWeb } from '../packages/tooling/cli/src/web.ts';
import { loadPackages } from '../packages/tooling/cli/src/workspace.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'out', 'pages');
const result = buildWeb(root, loadPackages(root), out, {
  defaultScene: 'scenes/pastoral-dale.scene.json',
  title: 'EngineExpress · Pastoral Dale',
});
fs.copyFileSync(path.join(root, 'LICENSE'), path.join(out, 'LICENSE'));
fs.writeFileSync(path.join(out, '.nojekyll'), '');
console.log(`Static pastoral demo: ${path.relative(root, result.outDir)} (${result.files} generated files)`);
console.log('Publish this directory to an HTTPS static host; no application server is required.');
