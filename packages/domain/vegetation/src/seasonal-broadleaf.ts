// vegetation.tree.broadleaf: a broadleaf tree through the year, by species.
//
// The skeleton grows like winter-broadleaf (a wandering trunk, limbs at the golden angle, forks down to
// twigs) with each species' habit: birch tall and narrow with white bark, oak broad and low-limbed,
// beech domed with smooth grey bark, hawthorn and cherry small and dense.
//
// Foliage is leaf clusters: small irregular cards set around the twigs. Each card carries its own season
// keys and one dither value, so as presence falls in autumn the cards drop one by one, and in spring
// they appear one by one. Blossom species add white or pink blossom cards present only in spring. Card
// normals point out from the crown centre, so the crown shades as a soft mass rather than as flat cards.
// Snow pads on the limbs and snow on the bark are midwinter-only keys.
//
// Every decision draws from its own named seed, so editing one rule does not reshuffle the rest.

import { Rng, deriveSeed } from '@ee/random';
import { smoothstep, rotationX, rotationY, scaling, translation } from '@ee/math';
import { MeshWriter, seasonize, type SeasonKeys } from '@ee/mesh';
import { material, srgb } from '@ee/material';
import type { AssetDescriptor } from '@ee/asset';
import { add, mix, norm, perpendicular, rotateAround, scale, type V3 } from './util.ts';

type Rgb = V3;
type Key = [number, number, number, number];

export interface Species {
  height: number;
  trunkRadius: number;
  spread: number;
  depth: number;
  /** Share of the trunk height that is clear of limbs. */
  clearTrunk: number;
  bark: Rgb;
  /** Leaf colour at each key and how much of the crown is in leaf: midwinter, spring, summer, autumn. */
  leaf: [Rgb, Rgb, Rgb, Rgb];
  presence: [number, number, number, number];
  /** Spread of leaf colour between cards, 0..1. */
  variation: number;
  /** Cluster card size relative to tree height. */
  card: number;
  /** Blossom in spring: colour, or null. */
  blossom: Rgb | null;
}

export const SPECIES: Record<string, Species> = {
  oak: {
    height: 12, trunkRadius: 0.32, spread: 1.3, depth: 4, clearTrunk: 0.28, bark: srgb('#4a4239'),
    leaf: [srgb('#6a5a32'), srgb('#9fbf4a'), srgb('#3f6a24'), srgb('#9a6a2a')],
    presence: [0.08, 0.8, 1, 0.75], variation: 0.25, card: 0.075, blossom: null,
  },
  birch: {
    height: 13, trunkRadius: 0.16, spread: 0.75, depth: 4, clearTrunk: 0.25, bark: srgb('#d9d6cc'),
    leaf: [srgb('#8a7a3a'), srgb('#a8cc55'), srgb('#5c8a30'), srgb('#d9b23a')],
    presence: [0, 0.85, 1, 0.55], variation: 0.2, card: 0.06, blossom: null,
  },
  beech: {
    height: 14, trunkRadius: 0.3, spread: 1.1, depth: 4, clearTrunk: 0.22, bark: srgb('#7d7a72'),
    leaf: [srgb('#8a5a2a'), srgb('#9ccf46'), srgb('#3b6422'), srgb('#c0702a')],
    presence: [0.15, 0.9, 1, 0.8], variation: 0.2, card: 0.07, blossom: null,
  },
  hawthorn: {
    height: 5.5, trunkRadius: 0.13, spread: 1.25, depth: 4, clearTrunk: 0.15, bark: srgb('#463d35'),
    leaf: [srgb('#5a4a2a'), srgb('#7fae3e'), srgb('#3c6624'), srgb('#7a3a26')],
    presence: [0, 0.8, 1, 0.7], variation: 0.3, card: 0.11, blossom: srgb('#f2eee6'),
  },
  cherry: {
    height: 8, trunkRadius: 0.18, spread: 1.1, depth: 4, clearTrunk: 0.3, bark: srgb('#4a3530'),
    leaf: [srgb('#6a4a2a'), srgb('#86a848'), srgb('#3d6326'), srgb('#c2502c')],
    presence: [0, 0.55, 1, 0.65], variation: 0.3, card: 0.085, blossom: srgb('#f2c8d4'),
  },
};

const SNOW = srgb('#f1f3f7');

interface Grow {
  w: MeshWriter;
  depth: number;
  seed: number;
  sp: Species;
  /** Twig segments where leaves grow: [a, b, level]. */
  twigs: [V3, V3][];
  pads: [V3, V3, number][];
  clear: number;
}

function branch(g: Grow, path: string, start: V3, dir: V3, length: number, radius: number, level: number): void {
  const rng = new Rng(deriveSeed(g.seed, 'branch', path));
  const steps = level === 0 ? 7 : level === 1 ? 5 : level === 2 ? 4 : 3;
  const pts: V3[] = [start];
  let d = dir;
  let p = start;
  const upward = level === 0 ? 0.06 : 0.1 + 0.04 * level;
  const sag = 0.05 * level;
  for (let i = 0; i < steps; i++) {
    const wander = rng.unitVec3();
    d = norm(add(add(d, scale(wander as V3, level === 0 ? 0.06 : 0.25)), [0, upward - sag * (i / steps), 0]));
    p = add(p, scale(d, length / steps));
    pts.push(p);
  }
  const sides = level === 0 ? 8 : level === 1 ? 6 : level === 2 ? 4 : 3;
  const flare = level === 0 ? (t: number) => radius * (1 - 0.55 * t) * (1 + 0.7 * Math.pow(1 - t, 6)) : (t: number) => radius * (1 - 0.7 * t);
  g.w.material('bark').tube(pts, flare, { segments: sides, capEnd: false });

  if (level >= g.depth - 1) {
    for (let i = 0; i + 1 < pts.length; i++) {
      g.twigs.push([pts[i]!, pts[i + 1]!]);
      const a = pts[i]!, b = pts[i + 1]!;
      if (b[1] - a[1] < 0.9 * Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) && rng.chance(0.7)) g.pads.push([a, b, flare((i + 0.5) / (pts.length - 1)) * 1.6 + 0.02]);
    }
  }
  if (level >= g.depth) return;
  const children = level === 0 ? rng.int(6, 9) : level === 1 ? rng.int(3, 5) : rng.int(2, 4);
  const side0 = perpendicular(dir);
  for (let k = 0; k < children; k++) {
    const t = level === 0 ? g.clear + (0.92 - g.clear) * (k / children) + rng.range(-0.03, 0.03) : rng.range(0.25, 0.95);
    const i = Math.min(pts.length - 2, Math.floor(t * (pts.length - 1)));
    const at = pts[i + 1]!;
    const parentDir = norm(add(pts[i + 1]!, scale(pts[i]!, -1)));
    const around = k * 2.39996 + rng.range(-0.4, 0.4);
    const sideDir = rotateAround(side0, parentDir, around);
    const tilt = level === 0 ? rng.range(0.7, 1.15) * g.sp.spread : rng.range(0.45, 0.9);
    const childDir = norm(add(scale(parentDir, Math.cos(tilt)), scale(sideDir, Math.sin(tilt))));
    const lenK = level === 0 ? rng.range(0.5, 0.72) * (1.2 - 0.55 * t) : rng.range(0.55, 0.78);
    const r = flare(t) * (level === 0 ? 0.55 : 0.62);
    branch(g, `${path}.${k}`, at, childDir, length * lenK, Math.max(0.005, r), level + 1);
  }
}

function snowPad(w: MeshWriter, a: V3, b: V3, r: number): void {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-3) return;
  w.push()
    .transform(translation((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + r * 0.8, (a[2] + b[2]) / 2))
    .transform(rotationY(Math.atan2(dx, dz)))
    .transform(rotationX(-Math.atan2(dy, Math.hypot(dx, dz))))
    .transform(scaling(r * 1.6, r * 0.9, len * 0.55))
    .sphere(0, 0, 0, 1, 5)
    .pop();
}

/** An irregular flat card of `n` corners around c, facing roughly `face`, shaded with normal `shade`. */
function card(w: MeshWriter, rng: Rng, c: V3, face: V3, size: number, shade: V3, n = 6): void {
  const u = perpendicular(face);
  const v = norm([face[1] * u[2] - face[2] * u[1], face[2] * u[0] - face[0] * u[2], face[0] * u[1] - face[1] * u[0]]);
  const spin = rng.range(0, Math.PI * 2);
  const pts: V3[] = [];
  for (let i = 0; i < n; i++) {
    const a = spin + (i / n) * Math.PI * 2;
    const r = size * rng.range(0.6, 1);
    pts.push(add(c, add(scale(u, Math.cos(a) * r), scale(v, Math.sin(a) * r * 0.8))));
  }
  w.polygon(pts, shade);
}

const jitter = (c: Rgb, rng: Rng, k: number): Rgb => {
  const t = rng.range(-k, k);
  const warm = rng.range(-k, k) * 0.5;
  return [Math.min(1, Math.max(0, c[0] * (1 + t + warm))), Math.min(1, Math.max(0, c[1] * (1 + t))), Math.min(1, Math.max(0, c[2] * (1 + t - warm)))];
};

export const broadleaf: AssetDescriptor = {
  id: 'vegetation.tree.broadleaf',
  version: '1.0.0',
  tier: 'generator',
  description: 'Broadleaf tree through the seasons by species (oak, birch, beech, hawthorn, cherry): leaf clusters that come and fall card by card, spring blossom, midwinter snow.',
  frame: 'origin at the base of the trunk on the ground, +Y up; crown roughly centred on the trunk',
  params: {
    species: { type: 'string', default: 'oak', description: 'oak | birch | beech | hawthorn | cherry' },
    height: { type: 'number', default: 0, min: 0, max: 30, description: 'approximate height, metres (0 = the species default)' },
    leafDensity: { type: 'number', default: 1, min: 0.2, max: 2, description: 'leaf clusters per twig, 1 = typical' },
    depth: { type: 'integer', default: 0, min: 0, max: 5, description: 'levels of branching (0 = the species default; 3 for cheap distant woods, with bigger leaf clusters)' },
    snow: { type: 'number', default: 0, min: 0, max: 1, description: 'midwinter snow load, 0 none (frost) to 1 heavy' },
  },
  budget: { triangles: 120000 },
  build({ seed, params }) {
    const sp = SPECIES[params.species as string];
    if (!sp) throw new Error(`vegetation.tree.broadleaf: unknown species "${String(params.species)}" (${Object.keys(SPECIES).join(', ')})`);
    const h = (params.height as number) || sp.height;
    const k = h / sp.height;
    const snow = params.snow as number;
    const w = new MeshWriter();
    const rng = new Rng(deriveSeed(seed, 'trunk'));
    const lean: V3 = norm([rng.range(-0.1, 0.1), 1, rng.range(-0.1, 0.1)]);
    const depth = (params.depth as number) || sp.depth;
    const g: Grow = { w, depth, seed, sp, twigs: [], pads: [], clear: sp.clearTrunk };
    branch(g, 't', [0, -0.3, 0], lean, h * 0.6, sp.trunkRadius * k, 0);

    // crown centre for soft card shading
    let cx = 0, cy = 0, cz = 0;
    for (const [a] of g.twigs) { cx += a[0]; cy += a[1]; cz += a[2]; }
    const n = Math.max(1, g.twigs.length);
    const centre: V3 = [cx / n, cy / n * 0.9, cz / n];

    // leaves
    const leafRng = new Rng(deriveSeed(seed, 'leaves'));
    // fewer branch levels mean fewer, larger clusters so the crown stays as full
    const size = sp.card * h * Math.pow(1.6, sp.depth - depth);
    const density = params.leafDensity as number;
    w.material('leaf');
    for (const [a, b] of g.twigs) {
      const count = Math.floor(density * 2.2 + leafRng.range(0, 1));
      for (let i = 0; i < count; i++) {
        const t = leafRng.range(0.2, 1);
        const at = add(add(a, scale(add(b, scale(a, -1)), t)), scale(leafRng.unitVec3() as V3, size * 0.5));
        const out = norm(add(at, scale(centre, -1)));
        const shade = norm(add(out, [0, 1.1, 0]));
        const face = norm(add(scale(leafRng.unitVec3() as V3, 0.7), [0, 0.6, 0]));
        // one card's keys: colours jittered together so a card stays itself through the year
        const j = leafRng.range(-sp.variation, sp.variation);
        const keyCol = (c: Rgb, kk: number): Key => {
          const cc = jitter(c, new Rng(deriveSeed(seed, 'card', i, Math.floor(at[0] * 97), kk)), sp.variation * 0.6);
          return [Math.min(1, cc[0] * (1 + j)), Math.min(1, cc[1] * (1 + j)), Math.min(1, cc[2] * (1 + j)), sp.presence[kk]!];
        };
        // presence is shared; the dither decides when this card is there. Outer cards turn first.
        const outer = smoothstep(0, 1, Math.hypot(at[0] - centre[0], at[2] - centre[2]) / (h * 0.35));
        const dither = Math.min(0.98, Math.max(0.01, leafRng.range(0.02, 0.95) * 0.8 + outer * 0.15));
        w.seasons([keyCol(sp.leaf[0], 0), keyCol(sp.leaf[1], 1), keyCol(sp.leaf[2], 2), keyCol(sp.leaf[3], 3)], dither, { centre: at, fall: Math.min(at[1] + 0.3, h * leafRng.range(0.15, 0.35)) });
        card(w, leafRng, at, face, size * leafRng.range(0.55, 0.9), shade);
      }
      if (sp.blossom && leafRng.chance(0.85 * density)) {
        const at = add(b, scale(leafRng.unitVec3() as V3, size * 0.4));
        const shade = norm(add(norm(add(at, scale(centre, -1))), [0, 0.8, 0]));
        const bl = jitter(sp.blossom, leafRng, 0.05);
        const blossomKeys: Key[] = [[bl[0], bl[1], bl[2], 0], [bl[0], bl[1], bl[2], 1], [bl[0], bl[1], bl[2], 0], [bl[0], bl[1], bl[2], 0]];
        w.material('blossom').seasons(blossomKeys, leafRng.range(0.05, 0.9), { centre: at, fall: 0.8 });
        card(w, leafRng, at, norm(add(leafRng.unitVec3() as V3, [0, 1, 0])), size * 0.45, shade, 5);
        w.material('leaf');
      }
    }
    w.seasons(null);

    // snow pads: midwinter only, melting in a random order
    if (snow > 0) {
      const padRng = new Rng(deriveSeed(seed, 'pads'));
      w.material('snow');
      for (const [a, b, r] of g.pads) {
        if (!padRng.chance(snow)) continue;
        w.seasons([[SNOW[0], SNOW[1], SNOW[2], 1], [SNOW[0], SNOW[1], SNOW[2], 0], [SNOW[0], SNOW[1], SNOW[2], 0], [SNOW[0], SNOW[1], SNOW[2], 0]], padRng.range(0.05, 0.95), { centre: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2] });
        snowPad(w, a, b, r);
      }
      w.seasons(null);
    }

    let mesh = w.build();
    // bark: species colour, snow on upper faces at midwinter
    const barkKeys = (_p: V3, nrm: V3): SeasonKeys => {
      const s = snow * smoothstep(0.35, 0.8, nrm[1]);
      const winter = mix(sp.bark, SNOW, s);
      const b4: Key = [sp.bark[0], sp.bark[1], sp.bark[2], 1];
      return [[winter[0], winter[1], winter[2], 1], b4, b4, b4];
    };
    mesh = seasonize(mesh, barkKeys, 'bark');
    for (let v = 0; v < mesh.colors.length / 3; v++) {
      // plain colours: the midwinter look, for viewers that ignore seasons
      mesh.colors[v * 3] = mesh.seasons![v * 16]!;
      mesh.colors[v * 3 + 1] = mesh.seasons![v * 16 + 1]!;
      mesh.colors[v * 3 + 2] = mesh.seasons![v * 16 + 2]!;
    }
    const mats = [
      material('bark', '#ffffff', { roughness: 0.95 }),
      material('leaf', '#ffffff', { roughness: 0.8 }),
      material('blossom', '#ffffff', { roughness: 0.7 }),
      material('snow', '#ffffff', { roughness: 0.85 }),
    ].filter((m) => mesh.groups.some((gr) => gr.material === m.id));
    return { mesh, materials: mats };
  },
};
