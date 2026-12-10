import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analytic, checkAtmosphere, SUN_PATHS, WEATHER } from '@ee/atmosphere';

test('atmosphere.analytic conforms', () => {
  const r = checkAtmosphere(analytic);
  assert.ok(r.pass, JSON.stringify(r.checks.filter((c) => !c.pass), null, 1));
});

test('snow-overcast: flat light, pale sky, short visibility', () => {
  const s = analytic.evaluate({ hour: 11, sun: SUN_PATHS['winter-north']!, weather: WEATHER['snow-overcast']! });
  assert.ok(s.sunDisc < 3, 'sun disc nearly hidden');
  const z = s.skyZenith, h = s.skyHorizon;
  assert.ok(Math.abs(z[0] - z[2]) < 0.1 && Math.abs(h[0] - h[2]) < 0.1, 'sky close to neutral grey');
  assert.ok(s.ambientGround[1] > 0.2 * s.ambientSky[1], 'snow throws light back up');
  assert.ok(s.fogDensity > 0.002);
});
