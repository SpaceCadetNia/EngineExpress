// Conformance suite for noise.noise2d@1. Returns a plain JSON report so any agent or tool can read it;
// the unit tests and `ee conformance` both run it. A new implementation is accepted only if it passes.

import type { Noise2DImplementation } from './contract.ts';

export interface Check {
  name: string;
  pass: boolean;
  value: number;
  limit: string;
}

export interface ConformanceReport {
  contract: string;
  implementation: string;
  version: string;
  pass: boolean;
  checks: Check[];
}

function correlation(a: Float64Array, b: Float64Array): number {
  const n = a.length;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < n; i++) {
    ma += a[i] as number;
    mb += b[i] as number;
  }
  ma /= n;
  mb /= n;
  let cov = 0;
  let va = 0;
  let vb = 0;
  for (let i = 0; i < n; i++) {
    const da = (a[i] as number) - ma;
    const db = (b[i] as number) - mb;
    cov += da * db;
    va += da * da;
    vb += db * db;
  }
  return va > 0 && vb > 0 ? cov / Math.sqrt(va * vb) : 0;
}

export function checkNoise2D(impl: Noise2DImplementation, samples = 20000): ConformanceReport {
  const checks: Check[] = [];
  const add = (name: string, pass: boolean, value: number, limit: string) =>
    checks.push({ name, pass, value: Number(value.toFixed(6)), limit });

  const n = impl.create(1234);
  const other = impl.create(98765);
  const again = impl.create(1234);

  // Deterministic sample points spread over a large, non-lattice-aligned area.
  const px = new Float64Array(samples);
  const py = new Float64Array(samples);
  for (let i = 0; i < samples; i++) {
    px[i] = ((i * 0.7548776662466927) % 1) * 400 - 200 + 0.123;
    py[i] = ((i * 0.5698402909980532) % 1) * 400 - 200 + 0.456;
  }

  const v = new Float64Array(samples);
  const vSeed = new Float64Array(samples);
  const vNear = new Float64Array(samples);
  const vFar = new Float64Array(samples);
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  let sumSq = 0;
  let mismatches = 0;
  let maxSlope = 0;
  const h = 1e-3;
  for (let i = 0; i < samples; i++) {
    const x = px[i] as number;
    const y = py[i] as number;
    const s = n.sample(x, y);
    v[i] = s;
    vSeed[i] = other.sample(x, y);
    vNear[i] = n.sample(x + 0.05, y);
    vFar[i] = n.sample(x + 2.5, y + 1.7);
    if (again.sample(x, y) !== s) mismatches++;
    min = Math.min(min, s);
    max = Math.max(max, s);
    sum += s;
    sumSq += s * s;
    maxSlope = Math.max(maxSlope, Math.abs(n.sample(x + h, y) - s) / h);
  }
  const mean = sum / samples;
  const std = Math.sqrt(Math.max(0, sumSq / samples - mean * mean));

  add('range.min', min >= -1, min, '>= -1');
  add('range.max', max <= 1, max, '<= 1');
  add('determinism', mismatches === 0, mismatches, '== 0 mismatches');
  add('centred', Math.abs(mean) < 0.05, mean, '|mean| < 0.05');
  add('spread', std > 0.12 && std < 0.6, std, '0.12 < std < 0.6');
  add('seeding', Math.abs(correlation(v, vSeed)) < 0.1, correlation(v, vSeed), '|corr(seed A, seed B)| < 0.1');
  add('continuity.near', correlation(v, vNear) > 0.9, correlation(v, vNear), 'corr at 0.05 units > 0.9');
  add('feature.far', Math.abs(correlation(v, vFar)) < 0.25, correlation(v, vFar), '|corr at ~3 units| < 0.25');
  add('slope.bounded', maxSlope < 12, maxSlope, 'max |d/dx| < 12');

  return {
    contract: impl.contract,
    implementation: impl.id,
    version: impl.version,
    pass: checks.every((c) => c.pass),
    checks,
  };
}
