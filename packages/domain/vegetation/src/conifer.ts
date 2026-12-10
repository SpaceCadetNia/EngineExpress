// vegetation.tree.snow-conifer: a spruce-like conifer under snow.
//
// A straight trunk carries whorls of branches. Each branch is a spray: a roof-shaped strip swept along a
// curve that leaves the trunk, droops under its own length and lifts slightly at the tip, tapering as it
// goes. The spray's two upper faces hold snow; its flat underside stays dark green. Whorls shrink toward
// the leader and every branch varies in angle, length and droop, so the outline is ragged, not conical.

import { Rng, deriveSeed } from '@ee/random';
import { smoothstep } from '@ee/math';
import { MeshWriter, recolor, seasonize } from '@ee/mesh';
import { createNoise2D } from '@ee/noise';
import { material, srgb } from '@ee/material';
import type { AssetDescriptor } from '@ee/asset';
import { mix, type V3 } from './util.ts';

const NEEDLES = srgb('#1c2e22');
const NEEDLES_LIT = srgb('#2b4231');
const SNOW = srgb('#eef1f6');
const NEW_GROWTH = srgb('#6f9a3a');

export const snowConifer: AssetDescriptor = {
  id: 'vegetation.tree.snow-conifer',
  version: '2.1.0',
  tier: 'generator',
  description: 'Spruce-like conifer: whorls of drooping branch sprays with snow lying on them.',
  frame: 'origin at the base of the trunk on the ground, +Y up',
  params: {
    height: { type: 'number', default: 12, min: 2, max: 40, description: 'height, metres' },
    width: { type: 'number', default: 0.32, min: 0.15, max: 0.6, description: 'crown radius at the base as a share of height' },
    whorls: { type: 'integer', default: 20, min: 4, max: 40, description: 'branch whorls up the trunk' },
    branches: { type: 'integer', default: 9, min: 3, max: 14, description: 'branches per whorl' },
    snow: { type: 'number', default: 1, min: 0, max: 1, description: 'snow load, 0 none to 1 heavy' },
    seasonal: { type: 'boolean', default: false, description: 'snow lies only at midwinter; light new growth in spring (season keys)' },
  },
  budget: { triangles: 30000 },
  build({ seed, params }) {
    const H = params.height as number;
    const R = H * (params.width as number);
    const n = params.whorls as number;
    const per = params.branches as number;
    const snow = params.snow as number;
    const patch = createNoise2D(deriveSeed(seed, 'snow-patch'));
    const w = new MeshWriter();
    w.material('bark').color(srgb('#3a2f27')).cylinder(-0.3, H * 0.96, H * 0.02, H * 0.004, 7);
    w.color([1, 1, 1]);
    const crownBase = H * 0.1;
    for (let i = 0; i < n; i++) {
      const rng = new Rng(deriveSeed(seed, 'whorl', i));
      const t = i / (n - 1); // 0 bottom .. 1 top
      const y = crownBase + (H * 0.95 - crownBase) * Math.pow(t, 0.9);
      const reach = (R * Math.pow(1 - t, 0.95) + 0.25) * rng.range(0.85, 1.1);
      const k = per - Math.floor(t * (per - 3));
      const turn = rng.range(0, Math.PI * 2);
      for (let b = 0; b < k; b++) {
        const a = turn + (b / k) * Math.PI * 2 + rng.range(-0.25, 0.25);
        const len = reach * rng.range(0.85, 1.15);
        const droop = len * rng.range(0.28, 0.45) * (1 - 0.5 * t);
        const dx = Math.cos(a), dz = Math.sin(a);
        const path: V3[] = [];
        for (let s = 0; s <= 6; s++) {
          const f = s / 6;
          // out along the branch; down by droop in a curve that flattens and lifts a little at the tip
          const down = droop * (Math.sin(f * Math.PI * 0.85) * 0.9 + f * 0.25);
          path.push([dx * len * f, Math.max(0.35, y + 0.15 - down), dz * len * f]);
        }
        const width = Math.max(0.3, len * 0.36);
        // roof-shaped section, counter-clockwise: right eave, ridge, left eave, then the flat underside
        w.material('needles').sweep([[width / 2, -0.06], [0, 0.09], [-width / 2, -0.06]], path, { closed: true, scale: (f) => 1 - 0.85 * f * f });
      }
    }
    w.material('needles').push().cylinder(H * 0.92, H * 1.0, 0.12, 0.0, 6).pop(); // leader
    // a dark inner cone so the crown never reads as see-through between sprays
    w.material('needles').cylinder(crownBase + 0.6, H * 0.88, R * 0.28, 0.1, 9, false);
    let mesh = recolor(w.build(), (p, nrm) => {
      const lie = smoothstep(0.45, 0.85, nrm[1]) * snow * smoothstep(0.0, 0.5, patch.sample(p[0] * 1.1, p[2] * 1.1 + p[1] * 0.7));
      return mix(nrm[1] < -0.2 ? NEEDLES : NEEDLES_LIT, SNOW, lie);
    }, 'needles');
    if (params.seasonal) {
      mesh = seasonize(mesh, (p, nrm, c) => {
        const base = nrm[1] < -0.2 ? NEEDLES : NEEDLES_LIT;
        const tips = smoothstep(0.3, 0.8, patch.sample(p[0] * 2.3, p[2] * 2.3 + p[1])) * smoothstep(0.2, 0.7, nrm[1]);
        const spring = mix(base, NEW_GROWTH, tips * 0.5);
        return [[c[0], c[1], c[2], 1], [spring[0], spring[1], spring[2], 1], [base[0], base[1], base[2], 1], [base[0], base[1], base[2], 1]];
      }, 'needles');
    }
    return { mesh, materials: [material('bark', '#ffffff', { roughness: 0.95 }), material('needles', '#ffffff', { roughness: 0.9 })] };
  },
};
