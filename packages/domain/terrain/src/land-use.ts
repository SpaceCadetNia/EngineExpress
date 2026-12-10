// A shared plan in metres: parcels first, slope suitability second, local detail last.
// The invertible shear bends boundaries gently without tearing neighbouring fields apart.
import { smoothstep } from '@ee/math';
import { createNoise2D } from '@ee/noise';
import { Rng, deriveSeed } from '@ee/random';

export function pastoralPlan(seed: number) {
  const groves = createNoise2D(deriveSeed(seed, 'groves'));
  const shift = new Rng(deriveSeed(seed, 'survey')).range(-100, 100);
  const toWorld = (u: number, v: number): [number, number] => [u + 0.14 * v + 18 * Math.sin(v / 320) - shift, v];
  const sample = (x: number, z: number, ny = 1) => {
    const u = x - 0.14 * z - 18 * Math.sin(z / 320) + shift;
    const col = Math.floor(u / 180), row = Math.floor(z / 240);
    const edge = Math.min(u - col * 180, (col + 1) * 180 - u, z - row * 240, (row + 1) * 240 - z);
    const rng = new Rng(deriveSeed(seed, `parcel:${col}:${row}`));
    const tone = rng.range(0, 1), hay = rng.range(0, 1) < 0.28;
    // Valley floor is farmed; shoulders gradually yield to woodland and open fell.
    const upland = smoothstep(240, 650, Math.abs(x - 30));
    const steep = 1 - smoothstep(0.86, 0.97, ny);
    const rough = Math.max(upland, steep);
    // Shared low-frequency groves prevent the uplands reading as evenly peppered trees.
    const grove = smoothstep(0.42, 0.68, groves.sample(x / 260, z / 260) * 0.5 + 0.5);
    const woodland = Math.min(1, rough * grove + (1 - smoothstep(4, 22, edge)) * (1 - rough) * 0.65);
    return { col, row, edge, tone, hay, rough, woodland };
  };
  return { sample, toWorld };
}
