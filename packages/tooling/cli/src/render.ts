// ee render: draw a scene or an asset headlessly through the real WebGPU backend and save a PNG with a
// metrics file. Uses Playwright's Chromium. On machines without a GPU (most cloud agents) it uses
// Chromium's software WebGPU adapter (SwiftShader): slower, but the same code path and shaders.

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { buildWeb, serve } from './web.ts';
import type { PackageInfo } from './workspace.ts';

export interface RenderOptions {
  scene?: string;
  asset?: string;
  seed?: number;
  params?: string;
  hour?: number;
  /** Year phase to start a seasonal scene at (0 midwinter .. 1). */
  season?: number;
  /** Seconds into the scene's motion. */
  time?: number;
  /** Asset elevations, or scene wide/overview framing. */
  view?: string;
  width: number;
  height: number;
  outDir: string;
  name: string;
  /** 'auto': software on Linux, hardware elsewhere, falling back to software. */
  adapter: 'auto' | 'hardware' | 'software';
  timeoutSec: number;
}

export function validateRenderOptions(o: RenderOptions): void {
  if (![o.width, o.height].every(n => Number.isInteger(n) && n > 0 && n <= 8192)) throw new Error('Render size must be positive integer dimensions up to 8192');
  if (!['auto', 'hardware', 'software'].includes(o.adapter)) throw new Error('Unknown render adapter: ' + o.adapter);
  if (!Number.isFinite(o.timeoutSec) || o.timeoutSec <= 0) throw new Error('Render timeout must be positive');
}

async function loadPlaywright(root: string): Promise<any> {
  process.env.PLAYWRIGHT_BROWSERS_PATH ??= path.join(root, '.cache', 'browsers');
  const tries: string[] = [];
  const fromEnv = process.env.EE_PLAYWRIGHT;
  if (fromEnv) tries.push(fromEnv);
  try {
    tries.push(createRequire(path.join(root, 'package.json')).resolve('playwright'));
  } catch { /* not installed in the repo */ }
  for (const t of tries) {
    try {
      const mod = await import(t.startsWith('/') || /^[A-Za-z]:/.test(t) ? pathToFileURL(t).href : t);
      return mod.chromium ? mod : mod.default;
    } catch { /* try next */ }
  }
  throw new Error('ee render needs Playwright. Install it (npm i -D playwright && npx playwright install chromium) or point EE_PLAYWRIGHT at its index.mjs.');
}

const SOFTWARE_FLAGS = ['--enable-unsafe-webgpu', '--use-angle=swiftshader', '--use-webgpu-adapter=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const HARDWARE_FLAGS = ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'];

async function renderAttempt(root: string, pkgs: PackageInfo[], o: RenderOptions): Promise<{ png: string; json: string; report: Record<string, unknown> }> {
  const { outDir: web } = buildWeb(root, pkgs);
  const pw = await loadPlaywright(root);
  const server = await serve(web);
  const mapOnly = ['topo', 'groundwater'].includes(o.view ?? '');
  const software = o.adapter === 'software' || (o.adapter === 'auto' && process.platform === 'linux');
  let browser: any;
  const logs: string[] = [];
  try {
    browser = await pw.chromium.launch({ args: mapOnly ? [] : software ? SOFTWARE_FLAGS : HARDWARE_FLAGS });
    const page = await browser.newPage({ viewport: { width: Math.min(o.width, 1920), height: Math.min(o.height, 1080) } });
    if (mapOnly) await page.addInitScript(() => Object.defineProperty((globalThis as any).navigator, 'gpu', { value: undefined, configurable: true }));
    page.on('console', (m: any) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`${m.type()}: ${m.text()}`); });
    page.on('pageerror', (e: any) => logs.push(`pageerror: ${e.message}`));
    const q = new URLSearchParams({ w: String(o.width), h: String(o.height), headless: '1' });
    if (o.scene) q.set('scene', '/' + o.scene.replace(/^\/+/, ''));
    if (o.asset) q.set('asset', o.asset);
    if (o.seed !== undefined) q.set('seed', String(o.seed));
    if (o.params) q.set('params', o.params);
    if (o.hour !== undefined) q.set('hour', String(o.hour));
    if (o.season !== undefined) q.set('season', String(o.season));
    if (o.time !== undefined) q.set('time', String(o.time));
    if (o.view !== undefined) q.set('view', o.view);
    if (software) q.set('software', '1');
    await page.goto(`${server.url}/?${q}`);
    await page.waitForFunction(() => {
      const s = (globalThis as any).__ee;
      return s && (s.status === 'done' || s.status === 'error');
    }, null, { timeout: o.timeoutSec * 1000, polling: 500 });
    const report = await page.evaluate(() => {
      const s = (globalThis as any).__ee;
      return JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(s).filter(([, v]) => typeof v !== 'function'))));
    });
    if (report.status === 'error') throw new Error(`bench failed: ${report.error}\n${logs.join('\n')}`);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let dataUrl: string;
    try {
      dataUrl = await Promise.race([
        page.evaluate(() => (globalThis as any).__ee.capture()) as Promise<string>,
        new Promise<never>((_resolve, reject) => { timer = setTimeout(() => reject(new Error('Timed out reading the rendered frame')), o.timeoutSec * 1000); }),
      ]);
    } finally { clearTimeout(timer); }
    fs.mkdirSync(o.outDir, { recursive: true });
    const png = path.join(o.outDir, `${o.name}.png`);
    const json = path.join(o.outDir, `${o.name}.json`);
    fs.writeFileSync(png, Buffer.from(dataUrl.split(',')[1]!, 'base64'));
    const pixels = await page.evaluate(() => (globalThis as any).__ee.pixels);
    const full = { ...report, pixels, ...(mapOnly ? { webgpuDisabled: true } : {}), request: { ...o, outDir: undefined }, software, logs };
    fs.writeFileSync(json, JSON.stringify(full, null, 2) + '\n');
    return { png, json, report: full };
  } catch (error) {
    fs.mkdirSync(o.outDir, { recursive: true });
    const message = error instanceof Error ? error.message : String(error);
    fs.writeFileSync(path.join(o.outDir, o.name + '.json'), JSON.stringify({ status: 'error', error: message, software, logs }, null, 2) + '\n');
    throw new Error(message + (logs.length ? '\nBrowser diagnostics:\n' + logs.join('\n') : ''));
  } finally {
    try { await browser?.close(); } finally { server.close(); }
  }
}

/** Auto retries the same scene with the CPU adapter if hardware fails. */
export async function render(root: string, pkgs: PackageInfo[], o: RenderOptions) {
  validateRenderOptions(o);
  try { return await renderAttempt(root, pkgs, o); }
  catch (error) {
    if (o.adapter !== 'auto' || process.platform === 'linux') throw error;
    const result = await renderAttempt(root, pkgs, { ...o, adapter: 'software' });
    result.report.hardwareFailure = error instanceof Error ? error.message : String(error);
    fs.writeFileSync(result.json, JSON.stringify(result.report, null, 2) + '\n');
    return result;
  }
}
