import fs from 'node:fs';
import path from 'node:path';
import { render, type RenderOptions } from './render.ts';
import type { PackageInfo } from './workspace.ts';

/** The same paused scene judged across scale, season, and progress along its route. */
export const LANDSCAPE_SHOTS = [
  { name: 'groundwater', view: 'groundwater', season: 0.5, time: 0 },
  { name: 'topographic', view: 'topo', season: 0.5, time: 0 },
  { name: 'trackside-summer', season: 0.5, time: 0 },
  { name: 'valley-spring', view: 'wide', season: 0.25, time: 15 },
  { name: 'overview-summer', view: 'overview', season: 0.5, time: 0 },
  { name: 'valley-autumn', view: 'wide', season: 0.75, time: 35 },
  { name: 'trackside-winter', season: 0, time: 55 },
] as const;

interface VerificationShot { name: string; season: number; time: number; view?: string; seed?: number }

export const WOODLAND_SHOTS: VerificationShot[] = [
  { name: 'seed1-spring-close', seed: 1, season: 0.25, time: 0 },
  { name: 'seed1-summer-close', seed: 1, season: 0.5, time: 0 },
  { name: 'seed1-autumn-wide', seed: 1, season: 0.75, time: 25, view: 'wide' },
  { name: 'seed1-winter-wide', seed: 1, season: 0, time: 40, view: 'wide' },
  { name: 'seed2-spring-wide', seed: 2, season: 0.25, time: 15, view: 'wide' },
  { name: 'seed2-summer-wide', seed: 2, season: 0.5, time: 0, view: 'wide' },
  { name: 'seed2-autumn-close', seed: 2, season: 0.75, time: 30 },
  { name: 'seed2-winter-close', seed: 2, season: 0, time: 55 },
];

export async function renderSuite(root: string, pkgs: PackageInfo[], options: RenderOptions, renderShot = render, verificationShots: readonly VerificationShot[] = LANDSCAPE_SHOTS) {
  if (!options.scene) throw new Error('render-suite requires --scene');
  const spec = JSON.parse(fs.readFileSync(path.resolve(root, options.scene), 'utf8'));
  const year = spec.environment?.seasons?.secondsPerYear as number | undefined;
  const shots: { name: string; png: string; metrics: string; pixels: unknown }[] = [];
  const manifest = path.join(options.outDir, options.name + '-suite.json');
  fs.mkdirSync(options.outDir, { recursive: true });
  const record = (status: string, error?: string) => fs.writeFileSync(manifest, JSON.stringify({ status, scene: options.scene, shots, ...(error ? { error } : {}) }, null, 2) + '\n');
  record('rendering');
  try {
    for (const shot of verificationShots) {
      // Each view starts with the authored camera; do not inherit a view from the previous shot.
      const { view: _view, ...base } = options;
      // --season sets the starting phase; compensate for motion time so shot labels match the rendered season.
      const season = year ? ((shot.season - shot.time / year) % 1 + 1) % 1 : shot.season;
      const result = await renderShot(root, pkgs, { ...base, ...shot, season, name: options.name + '-' + shot.name });
      const phase = (result.report.season as { phase: number } | undefined)?.phase;
      if (year && !('view' in shot && ['topo', 'groundwater'].includes(shot.view ?? '')) && (phase === undefined || Math.abs(phase - shot.season) > 1e-6)) throw new Error('Season mismatch in ' + shot.name + ': expected ' + shot.season + ', received ' + phase);
      if (shot.seed !== undefined && result.report.plantingSeed !== shot.seed) throw new Error('Planting seed mismatch in ' + shot.name);
      shots.push({ name: shot.name, png: result.png, metrics: result.json, pixels: result.report.pixels });
      record('rendering');
    }
    record('done');
  } catch (error) {
    record('error', error instanceof Error ? error.message : String(error));
    throw error;
  }
  return { manifest, shots };
}
