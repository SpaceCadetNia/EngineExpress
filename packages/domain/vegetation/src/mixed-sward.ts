// vegetation.flowering-grass: a clump of grass with flowers, through the year.
//
// Blades are bent, tapering strips rooted inside the clump's radius, leaning out and drooping with
// length; each blade grades from a darker base to a lighter tip. Flowers stand on thin stems above the
// grass. Every blade and every flower is one piece with one dither, so a clump thins, browns and fills
// out blade by blade, and flowers open and go one by one as the year turns.
//
// Kinds:
//   meadow     pasture-edge grass with buttercups, ox-eye daisies and red campion in late spring and summer
//   buttercup  shorter grass thick with buttercups
//   bluebell   strap leaves and arching stems of drooping blue bells: spring only, gone by midsummer
//   rough      tall lineside grass with seed heads, green in summer, golden in autumn, straw in winter
//   wild       rough and meadow grass grown together, with seed heads and every meadow flower: the
//              unmown margin between pasture and lineside
//
// Season keys: midwinter, spring, summer, autumn. In a snowy winter, set `winterCover` low so only a
// few blades show through the snow.

import { Rng, deriveSeed } from '@ee/random';
import { MeshWriter } from '@ee/mesh';
import { material, srgb } from '@ee/material';
import type { AssetDescriptor } from '@ee/asset';
import { add, norm, scale, type V3 } from './util.ts';

type Rgb = V3;
type Key = [number, number, number, number];

interface GrassLook {
  /** Blade tip colour at each key. */
  blade: [Rgb, Rgb, Rgb, Rgb];
  presence: [number, number, number, number];
  height: [number, number];
  blades: number;
}

interface FlowerLook {
  color: Rgb;
  /** Centre colour, if any. */
  eye?: Rgb;
  presence: [number, number, number, number];
  size: number;
  height: [number, number];
  share: number;
  shape: 'disc' | 'bell' | 'seed';
}

const GRASS: Record<string, GrassLook> = {
  meadow: { blade: [srgb('#b4ad8c'), srgb('#7fae46'), srgb('#5a8a30'), srgb('#9c9a52')], presence: [0.75, 0.9, 1, 0.95], height: [0.25, 0.55], blades: 70 },
  buttercup: { blade: [srgb('#aaa68a'), srgb('#80b04a'), srgb('#5f8f34'), srgb('#8e9a50')], presence: [0.7, 0.9, 1, 0.9], height: [0.15, 0.35], blades: 55 },
  bluebell: { blade: [srgb('#4f6a33'), srgb('#3f7a2e'), srgb('#5a7a34'), srgb('#6a6a3a')], presence: [0, 1, 0.35, 0], height: [0.2, 0.35], blades: 14 },
  rough: { blade: [srgb('#c2b48a'), srgb('#7aa046'), srgb('#6a8e3a'), srgb('#c9a25a')], presence: [0.85, 0.85, 1, 1], height: [0.45, 0.95], blades: 80 },
};

/** Blade sets per kind: which grass looks grow together and in what share. */
const BLADES: Record<string, { look: string; share: number }[]> = {
  meadow: [{ look: 'meadow', share: 1 }],
  buttercup: [{ look: 'buttercup', share: 1 }],
  bluebell: [{ look: 'bluebell', share: 1 }],
  rough: [{ look: 'rough', share: 1 }],
  wild: [{ look: 'meadow', share: 0.55 }, { look: 'rough', share: 0.45 }],
};

const FLOWERS: Record<string, FlowerLook[]> = {
  meadow: [
    { color: srgb('#e6c81e'), presence: [0, 0.5, 1, 0.1], size: 0.03, height: [0.3, 0.6], share: 0.5, shape: 'disc' },
    { color: srgb('#f2f0e8'), eye: srgb('#e0b820'), presence: [0, 0.1, 1, 0.15], size: 0.045, height: [0.35, 0.65], share: 0.3, shape: 'disc' },
    { color: srgb('#d0507a'), presence: [0, 0.6, 0.8, 0.05], size: 0.03, height: [0.35, 0.6], share: 0.2, shape: 'disc' },
  ],
  buttercup: [{ color: srgb('#ecd020'), presence: [0, 0.7, 1, 0.1], size: 0.032, height: [0.2, 0.45], share: 1, shape: 'disc' }],
  bluebell: [{ color: srgb('#5560b8'), presence: [0, 1, 0, 0], size: 0.022, height: [0.25, 0.4], share: 1, shape: 'bell' }],
  rough: [{ color: srgb('#b8a070'), presence: [0.4, 0, 1, 0.9], size: 0.05, height: [0.7, 1.1], share: 1, shape: 'seed' }],
  wild: [
    { color: srgb('#b8a070'), presence: [0.4, 0, 1, 0.9], size: 0.05, height: [0.6, 1.0], share: 0.35, shape: 'seed' },
    { color: srgb('#e6c81e'), presence: [0, 0.5, 1, 0.1], size: 0.03, height: [0.3, 0.6], share: 0.25, shape: 'disc' },
    { color: srgb('#f2f0e8'), eye: srgb('#e0b820'), presence: [0, 0.1, 1, 0.15], size: 0.045, height: [0.35, 0.65], share: 0.2, shape: 'disc' },
    { color: srgb('#d0507a'), presence: [0, 0.6, 0.8, 0.05], size: 0.03, height: [0.35, 0.6], share: 0.12, shape: 'disc' },
    { color: srgb('#8a6ac8'), presence: [0, 0, 1, 0.3], size: 0.028, height: [0.3, 0.55], share: 0.08, shape: 'disc' },
  ],
};

const STEM_GREEN = srgb('#4e7a2c');

export const floweringGrassV3: AssetDescriptor = {
  id: 'vegetation.flowering-grass',
  version: '3.0.0',
  tier: 'generator',
  description: 'Mixed-width sward with seeded broader blades among fine grass, seasonal flowers and terrain-conforming roots.',
  frame: 'origin at the centre of the clump on the ground, +Y up',
  params: {
    broadBlades: { type: 'number', default: 0.28, min: 0, max: 1, description: 'fraction of broader arching blades mixed into the fine sward' },
    bladeWidth: { type: 'number', default: 1, min: 0.5, max: 3, description: 'overall blade width multiplier' },
    kind: { type: 'string', default: 'meadow', description: 'meadow | buttercup | bluebell | rough | wild' },
    radius: { type: 'number', default: 0.6, min: 0.1, max: 3, description: 'clump radius, metres' },
    density: { type: 'number', default: 1, min: 0.1, max: 4, description: 'blades and flowers, 1 = typical' },
    flowers: { type: 'number', default: 1, min: 0, max: 4, description: 'flower count, 1 = typical' },
    winterCover: { type: 'number', default: 1, min: 0, max: 1, description: 'how much grass shows at midwinter (low under snow)' },
    segments: { type: 'integer', default: 3, min: 2, max: 4, description: 'segments per blade (2 is cheaper for big ground cover)' },
  },
  budget: { triangles: 150000 },
  build({ seed, params }) {
    const kind = params.kind as string;
    const sets = BLADES[kind];
    const flowers = FLOWERS[kind];
    const look = GRASS[sets?.[0]?.look ?? ''];
    if (!sets || !look || !flowers) throw new Error(`vegetation.flowering-grass: unknown kind "${kind}" (${Object.keys(GRASS).join(', ')})`);
    const R = params.radius as number;
    const area = Math.max(0.2, (R * R) / 0.36);
    const w = new MeshWriter();
    const presence = (p: [number, number, number, number]): [number, number, number, number] => [p[0] * (params.winterCover as number), p[1], p[2], p[3]];

    // blades
    const br = new Rng(deriveSeed(seed, 'blades'));
    const widths = new Rng(deriveSeed(seed, 'blade-widths'));
    const SEG = (params.segments as number) || 3;
    w.material('foliage.grass');
    for (const set of sets) {
    const look = GRASS[set.look]!;
    const nBlades = Math.round(look.blades * set.share * (params.density as number) * area);
    const pres = presence(look.presence);
    for (let i = 0; i < nBlades; i++) {
      const grid = Math.ceil(Math.sqrt(nBlades));
      const x = ((i % grid + br.range(0.12, 0.88)) / grid * 2 - 1) * R;
      const z = ((Math.floor(i / grid) + br.range(0.12, 0.88)) / grid * 2 - 1) * R;
      const a = br.range(0, Math.PI * 2);
      const base: V3 = [x, -0.02, z];
      const h = br.range(look.height[0], look.height[1]);
      const out = norm([Math.cos(a) + br.range(-0.6, 0.6), 0, Math.sin(a) + br.range(-0.6, 0.6)]);
      const lean = br.range(0.15, 0.55) * (kind === 'bluebell' ? 1.6 : 1);
      const broad = widths.float() < (params.broadBlades as number) ? widths.range(1.8, 3.5) : 1;
      const width = (kind === 'bluebell' ? 0.014 : 0.006) * br.range(0.8, 1.3) * (set.look === 'rough' ? 1.3 : 1) * broad * (params.bladeWidth as number);
      const side: V3 = [-out[2], 0, out[0]];
      const dither = br.range(0.02, 0.97);
      const tone = br.range(0.85, 1.12);
      // some blades lean yellow, some blue-green, so a sward is not one flat colour
      const hue = br.range(-0.08, 0.08);
      const ids: number[] = [];
      for (let s = 0; s <= SEG; s++) {
        const f = s / SEG;
        const bend = lean * f * f;
        const c: V3 = add(base, add(scale(out, bend * h), [0, h * f * (1 - 0.35 * lean * f), 0]));
        const shade = 0.55 + 0.45 * f;
        const keys = look.blade.map((col, k) => [Math.min(1, col[0] * shade * tone * (1 + hue)), Math.min(1, col[1] * shade * tone), Math.min(1, col[2] * shade * tone * (1 - hue)), pres[k]!] as Key);
        w.seasons(keys, dither, { centre: base });
        const n = norm(add([0, 1, 0], scale(out, 0.4)));
        const wd = width * (1 - f * 0.85);
        if (s < SEG) {
          ids.push(w.vertex(add(c, scale(side, wd)), n, keys[2]!.slice(0, 3) as Rgb));
          ids.push(w.vertex(add(c, scale(side, -wd)), n, keys[2]!.slice(0, 3) as Rgb));
        } else ids.push(w.vertex(c, n, keys[2]!.slice(0, 3) as Rgb));
      }
      for (let s = 0; s < SEG - 1; s++) w.quad(ids[s * 2]!, ids[s * 2 + 2]!, ids[s * 2 + 3]!, ids[s * 2 + 1]!);
      w.tri(ids[(SEG - 1) * 2]!, ids[SEG * 2]!, ids[(SEG - 1) * 2 + 1]!);
    }
    }

    // flowers
    const fr = new Rng(deriveSeed(seed, 'flowers'));
    const nFlowers = Math.round((kind === 'bluebell' ? 9 : 14) * (params.flowers as number) * (params.density as number) * area);
    for (let i = 0; i < nFlowers; i++) {
      let pick = fr.float(), f = flowers[0]!;
      for (const cand of flowers) { if (pick < cand.share) { f = cand; break; } pick -= cand.share; }
      const fp = presence(f.presence);
      const a = fr.range(0, Math.PI * 2), r = R * 0.85 * Math.sqrt(fr.float());
      const base: V3 = [Math.cos(a) * r, -0.02, Math.sin(a) * r];
      const h = fr.range(f.height[0], f.height[1]);
      const out = norm([Math.cos(a) + fr.range(-0.5, 0.5), 0, Math.sin(a) + fr.range(-0.5, 0.5)]);
      const dither = fr.range(0.02, 0.97);
      const arch = f.shape === 'bell' ? 0.35 : fr.range(0.02, 0.12);
      const top: V3 = add(base, add(scale(out, arch * h), [0, h, 0]));
      // stem: a thin strip
      const stemKeys = [0, 1, 2, 3].map((k) => [STEM_GREEN[0], STEM_GREEN[1], STEM_GREEN[2], fp[k]! > 0 ? Math.max(fp[k]!, 0.6) : 0] as Key);
      if (f.shape === 'seed') stemKeys.forEach((k, j) => { const c = look.blade[j]!; k[0] = c[0] * 0.9; k[1] = c[1] * 0.9; k[2] = c[2] * 0.9; });
      w.material('foliage.grass').seasons(stemKeys, dither, { centre: base });
      const sd: V3 = [-out[2] * 0.003, 0, out[0] * 0.003];
      const mid: V3 = add(base, add(scale(out, arch * h * 0.3), [0, h * 0.7, 0]));
      const s0 = w.vertex(add(base, sd), [0, 1, 0], STEM_GREEN), s1 = w.vertex(add(base, scale(sd, -1)), [0, 1, 0], STEM_GREEN);
      const s2 = w.vertex(add(mid, sd), [0, 1, 0], STEM_GREEN), s3 = w.vertex(add(mid, scale(sd, -1)), [0, 1, 0], STEM_GREEN);
      const s4 = w.vertex(top, [0, 1, 0], STEM_GREEN);
      w.quad(s0, s2, s3, s1).tri(s2, s4, s3);
      const keys = fp.map((p) => [f.color[0], f.color[1], f.color[2], p] as Key);
      w.material('foliage.flower').seasons(keys, dither, { centre: top, fall: 0.1 });
      if (f.shape === 'disc') {
        const pts: V3[] = [];
        const tilt = norm(add([0, 1, 0], scale(out, 0.5)));
        const u = norm([tilt[1], -tilt[0], 0]);
        const v = norm([tilt[1] * u[2] - tilt[2] * u[1], tilt[2] * u[0] - tilt[0] * u[2], tilt[0] * u[1] - tilt[1] * u[0]]);
        for (let k = 0; k < 6; k++) {
          const ang = (k / 6) * Math.PI * 2;
          pts.push(add(top, add(scale(u, Math.cos(ang) * f.size), scale(v, Math.sin(ang) * f.size))));
        }
        w.polygon(pts, tilt);
        if (f.eye) {
          w.seasons(fp.map((p) => [f.eye![0], f.eye![1], f.eye![2], p] as Key), dither, { centre: top, fall: 0.1 });
          w.polygon(pts.map((p) => add(add(top, scale(add(p, scale(top, -1)), 0.35)), scale(tilt, 0.004))), tilt);
        }
      } else if (f.shape === 'bell') {
        // a row of drooping bells along the arching top of the stem
        for (let b = 0; b < 5; b++) {
          const along = add(top, add(scale(out, -0.03 * b), [0, -0.035 * b - 0.01, 0]));
          const sz = f.size * (1 - b * 0.1);
          w.polygon([add(along, [-sz * out[2], sz * 0.3, sz * out[0]]), add(along, [sz * out[2], sz * 0.3, -sz * out[0]]), add(along, [sz * 0.6 * out[2], -sz * 1.4, -sz * 0.6 * out[0]]), add(along, [-sz * 0.6 * out[2], -sz * 1.4, sz * 0.6 * out[0]])], norm(add(out, [0, 0.3, 0])));
        }
      } else {
        // seed head: a slim spike
        const side: V3 = [-out[2] * f.size * 0.25, 0, out[0] * f.size * 0.25];
        const tip = add(top, [out[0] * f.size * 0.6, f.size * 2.2, out[2] * f.size * 0.6]);
        w.polygon([add(top, side), add(add(top, scale(add(tip, scale(top, -1)), 0.5)), scale(side, 1.6)), tip, add(add(top, scale(add(tip, scale(top, -1)), 0.5)), scale(side, -1.6)), add(top, scale(side, -1))], norm(add(out, [0, 0.5, 0])));
      }
    }
    w.seasons(null);
    const mesh = w.build();
    return {
      mesh,
      materials: [material('foliage.grass', '#ffffff', { roughness: 0.85 }), material('foliage.flower', '#ffffff', { roughness: 0.6 })].filter((m) => mesh.groups.some((g) => g.material === m.id)),
    };
  },
};
