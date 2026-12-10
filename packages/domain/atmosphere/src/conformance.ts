// Conformance for atmosphere.model@1.

import type { AtmosphereModel, AtmosphereState, Vec3 } from './contract.ts';
import { PACKED_FLOATS } from './contract.ts';
import { SUN_PATHS, WEATHER } from './presets.ts';

export interface Check { name: string; pass: boolean; value: number; limit: string }
export interface Report { contract: string; implementation: string; version: string; pass: boolean; checks: Check[] }

const lum = (c: Vec3) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

export function checkAtmosphere(model: AtmosphereModel): Report {
  const checks: Check[] = [];
  const add = (name: string, pass: boolean, value: number, limit: string) => checks.push({ name, pass, value: Number(value.toFixed(6)), limit });
  let badDir = 0, badColor = 0, mismatch = 0, maxStep = 0;
  const colorsOf = (s: AtmosphereState): Vec3[] => [s.sunColor, s.skyZenith, s.skyHorizon, s.skyGround, s.ambientSky, s.ambientGround, s.fogColor];
  for (const sun of Object.values(SUN_PATHS)) {
    for (const weather of Object.values(WEATHER)) {
      let prev: AtmosphereState | null = null;
      for (let h = 0; h <= 24; h += 0.05) {
        const s = model.evaluate({ hour: h, sun, weather });
        const s2 = model.evaluate({ hour: h, sun, weather });
        if (JSON.stringify(s) !== JSON.stringify(s2)) mismatch++;
        if (Math.abs(Math.hypot(...s.sunDirection) - 1) > 1e-6) badDir++;
        for (const c of colorsOf(s)) if (c.some((v) => !Number.isFinite(v) || v < 0)) badColor++;
        if (!(s.fogDensity >= 0) || !(s.exposure > 0)) badColor++;
        if (prev && h < 23.9) maxStep = Math.max(maxStep, Math.abs(lum(s.skyHorizon) - lum(prev.skyHorizon)));
        prev = s;
      }
    }
  }
  add('determinism', mismatch === 0, mismatch, '== 0');
  add('sun.unit', badDir === 0, badDir, '== 0');
  add('colors.valid', badColor === 0, badColor, 'finite, >= 0; exposure > 0');
  add('continuity.time', maxStep < 0.05, maxStep, 'horizon luminance change per 3 minutes < 0.05');

  const sun = SUN_PATHS['equinox']!, weather = WEATHER['clear']!;
  const noon = model.evaluate({ hour: 12, sun, weather });
  const midnight = model.evaluate({ hour: 0, sun, weather });
  add('day-brighter-than-night', lum(noon.skyZenith) > 10 * lum(midnight.skyZenith), lum(noon.skyZenith) / Math.max(1e-9, lum(midnight.skyZenith)), 'noon / midnight > 10');
  add('noon-sun-up', noon.sunElevationDeg > 30 && noon.sunDirection[1] > 0.5, noon.sunElevationDeg, 'equinox noon elevation > 30');

  // sky continuous across the horizon and finite in every direction
  let maxJump = 0, nonFinite = 0;
  for (let i = 0; i < 360; i += 5) {
    const a = (i * Math.PI) / 180;
    for (let y = -0.5; y < 0.5; y += 0.01) {
      const l1 = Math.hypot(1, y), l2 = Math.hypot(1, y + 0.01);
      const c1 = model.sky(noon, [Math.cos(a) / l1, y / l1, Math.sin(a) / l1]);
      const c2 = model.sky(noon, [Math.cos(a) / l2, (y + 0.01) / l2, Math.sin(a) / l2]);
      if (c1.some((v) => !Number.isFinite(v))) nonFinite++;
      maxJump = Math.max(maxJump, Math.abs(lum(c1) - lum(c2)));
    }
  }
  add('sky.finite', nonFinite === 0, nonFinite, '== 0');
  add('sky.continuous', maxJump < 0.08, maxJump, 'luminance step per 0.01 in elevation < 0.08 (steep but unbroken at the horizon)');

  const near = model.fog(noon, [0, 0, 0], 1, [1, 0, 0]);
  const far = model.fog(noon, [0, 0, 0], 1e6, [1, 0, 0]);
  const air = model.sky(noon, [Math.cos(0.02), 0.02, 0].map((v, i) => (i === 1 ? 0.02 : v)) as Vec3);
  add('fog.near-clear', lum(near) < 0.01, lum(near), 'black at 1 m stays dark');
  add('fog.far-is-sky', Math.abs(lum(far) - lum(air)) < 0.02, Math.abs(lum(far) - lum(air)), 'at great distance, the colour of the sky behind');
  add('pack.size', model.pack(noon).length === PACKED_FLOATS, model.pack(noon).length, `== ${PACKED_FLOATS}`);
  add('wgsl.defines', model.wgsl.includes('fn ee_sky(') && model.wgsl.includes('fn ee_fog('), 0, 'defines ee_sky and ee_fog');
  return { contract: model.contract, implementation: model.id, version: model.version, pass: checks.every((c) => c.pass), checks };
}
