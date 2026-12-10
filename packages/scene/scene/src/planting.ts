import { smoothstep } from '@ee/math';
import { Rng, deriveSeed } from '@ee/random';

/** Occupied canopy, in metres. Queries concern actual planted trees rather than a second noise mask. */
export function canopyField() {
  const cells = new Map<string, { x: number; z: number; radius: number }[]>(), cell = 20;
  let reach = 1;
  return {
    add(x: number, z: number, radius: number) {
      radius = Math.max(0.5, radius); reach = Math.max(reach, Math.ceil(radius * 1.4 / cell));
      const key = `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
      const list = cells.get(key) ?? []; list.push({ x, z, radius }); cells.set(key, list);
    },
    sample(x: number, z: number) {
      const cx = Math.floor(x / cell), cz = Math.floor(z / cell); let cover = 0;
      for (let dz = -reach; dz <= reach; dz++) for (let dx = -reach; dx <= reach; dx++) for (const tree of cells.get(`${cx + dx},${cz + dz}`) ?? []) {
        cover = Math.max(cover, 1 - smoothstep(tree.radius * 0.3, tree.radius * 1.4, Math.hypot(x - tree.x, z - tree.z)));
      }
      return { cover, edge: 4 * cover * (1 - cover) };
    },
  };
}

/** World-anchored jittered cells. A coprime traversal spreads capped populations over the region. */
export function coverCandidates(region: [number, number, number, number], spacing: number, seed: number) {
  if (!(spacing > 0) || !Number.isFinite(spacing)) throw new Error('Cover spacing must be positive');
  const [x0, z0, x1, z1] = region, c0 = Math.floor(x0 / spacing), r0 = Math.floor(z0 / spacing);
  const cols = Math.ceil(x1 / spacing) - c0, rows = Math.ceil(z1 / spacing) - r0, length = cols * rows;
  if (!(length > 0) || !Number.isSafeInteger(length)) throw new Error('Invalid cover region');
  const rng = new Rng(deriveSeed(seed, 'cover-traversal')), offset = rng.int(0, length);
  const gcd = (a: number, b: number): number => { while (b) [a, b] = [b, a % b]; return a; };
  let stride = Math.max(1, rng.int(1, length + 1));
  while (gcd(stride, length) !== 1) stride++;
  return { length, at(index: number): [number, number] {
    const i = (index * stride + offset) % length, col = c0 + i % cols, row = r0 + Math.floor(i / cols);
    const jitter = new Rng(deriveSeed(seed, 'cover-cell', col, row));
    return [(col + 0.5 + jitter.range(-0.06, 0.06)) * spacing, (row + 0.5 + jitter.range(-0.06, 0.06)) * spacing];
  } };
}

/** Change vegetation only, keeping land and infrastructure fixed for useful comparisons. */
export function plantingSeed(seed: number, variant: number): number { return deriveSeed(seed, 'planting-variant', variant); }
