// railway.track: plain line along any path. Bullhead rail in cast chairs on timber sleepers, a ballast
// shoulder, and optionally lying snow that buries sleepers and ballast and leaves the rails showing as
// two dark lines, as track looks after a snowfall.
//
// The path is the track centreline at rail-head height, so a train placed on the path stands on the
// rails. Dimensions are British standard-gauge practice; all are parameters.

import { rotationY, translation } from '@ee/math';
import { MeshWriter, recolor, seasonize } from '@ee/mesh';
import { material, srgb } from '@ee/material';
import { createNoise2D } from '@ee/noise';
import type { AssetDescriptor } from '@ee/asset';
import { headingOf, pathLength, pointAt, resample, type P3 } from './path.ts';

// Bullhead rail, half-profile mirrored, metres. Origin at the top of the head, centred.
// Counter-clockwise with u to the right and v up, as MeshWriter.sweep expects.
function bullhead(h: number): [number, number][] {
  const s = h / 0.141; // scale from the 95 lb/yd section (141 mm tall)
  const half: [number, number][] = [
    [0.0, 0], [0.025, -0.002], [0.035, -0.012], [0.035, -0.04], [0.012, -0.055],
    [0.01, -0.085], [0.034, -0.1], [0.034, -0.13], [0.025, -0.141], [0.0, -0.141],
  ];
  const right = half.map(([u, v]) => [u * s, v * s] as [number, number]);
  // Closed and counter-clockwise: up the right side from the bottom centre, over the head, then down
  // the mirrored left side.
  return [...right.slice().reverse(), ...right.slice(1, -1).map(([u, v]) => [-u, v] as [number, number])];
}

export const track: AssetDescriptor = {
  id: 'railway.track',
  version: '1.1.0',
  tier: 'part',
  description: 'Standard-gauge plain line with bullhead rail, chairs, timber sleepers, ballast and optional lying snow.',
  frame: 'the coordinates of the given path; the path is the centreline at rail-head height',
  params: {
    path: { type: 'json', default: [[0, 0, -20], [0, 0, 20]], description: 'centreline at rail-head height, [[x,y,z],...] metres' },
    gauge: { type: 'number', default: 1.435, min: 0.3, max: 2, description: 'between the inner faces of the rail heads, metres' },
    railHeight: { type: 'number', default: 0.141, min: 0.05, max: 0.2, description: 'rail height, metres' },
    sleeperSpacing: { type: 'number', default: 0.76, min: 0.4, max: 1.5, description: 'centre to centre, metres' },
    sleeperLength: { type: 'number', default: 2.6, min: 1, max: 4, description: 'metres' },
    snowDepth: { type: 'number', default: 0.18, min: 0, max: 0.6, description: 'lying snow above sleeper tops, metres (0 = none)' },
    seasonal: { type: 'boolean', default: false, description: 'snow lies only in midwinter and melts away in patches (season keys)' },
  },
  budget: { triangles: 250000 },
  build({ seed, params }) {
    const path = params.path as P3[];
    const gauge = params.gauge as number;
    const rh = params.railHeight as number;
    const snowDepth = params.snowDepth as number;
    const fine = resample(path, 1.0);
    const w = new MeshWriter();
    const chairH = 0.035;
    const sleeperTop = -rh - chairH;
    const sleeperH = 0.13;
    const railU = gauge / 2 + 0.035 * (rh / 0.141);

    // ballast: a trapezoid shoulder, top just under the sleeper tops
    const bt = sleeperTop - 0.02;
    // open profiles run right to left over the top, so their outward side faces up and out
    w.material('ballast').sweep([[2.3, bt - 0.45], [1.75, bt], [-1.75, bt], [-2.3, bt - 0.45]], fine);

    // sleepers and chairs
    const L = pathLength(fine);
    const n = Math.floor(L / (params.sleeperSpacing as number));
    for (let i = 0; i <= n; i++) {
      const s = (i + 0.5) * (L / (n + 1));
      const { p, t } = pointAt(fine, s);
      w.push().transform(translation(p[0], p[1], p[2])).transform(rotationY(headingOf(t)));
      w.material('timber').box(0, sleeperTop - sleeperH / 2, 0, params.sleeperLength as number, sleeperH, 0.25);
      for (const side of [-1, 1]) w.material('iron').box(side * railU, sleeperTop + chairH / 2, 0, 0.16, chairH, 0.3);
      w.pop();
    }

    // rails
    const profile = bullhead(rh);
    for (const side of [-1, 1]) {
      const railPath = fine.map((p, i) => {
        const a = fine[Math.max(0, i - 1)]!, b = fine[Math.min(fine.length - 1, i + 1)]!;
        const dx = b[0] - a[0], dz = b[2] - a[2];
        const l = Math.hypot(dx, dz) || 1;
        return [p[0] - (dz / l) * side * railU, p[1], p[2] + (dx / l) * side * railU] as P3;
      });
      w.material('rail').sweep(profile, railPath, { closed: true });
    }

    // snow: an undulating blanket over everything but the rail heads
    if (snowDepth > 0) {
      const top = Math.min(sleeperTop + snowDepth, -0.04);
      const edge = bt - 0.45;
      w.material('snow').sweep([[2.6, edge], [2.1, top - 0.05], [1.2, top], [-1.2, top], [-2.1, top - 0.05], [-2.6, edge]], fine);
    }

    const drift = createNoise2D(seed + 17);
    let mesh = w.build();
    // weathering: rails rusty-dark with a polished running band; snow faintly uneven
    mesh = recolor(mesh, (_p, nrm) => (nrm[1] > 0.85 ? srgb('#6d6a66') : srgb('#3b2e26')), 'rail');
    mesh = recolor(mesh, (p) => {
      const k = 0.94 + 0.06 * drift.sample(p[0] * 0.6, p[2] * 0.6);
      return [k, k, Math.min(1, k * 1.01)];
    }, 'snow');
    if (params.seasonal && snowDepth > 0) {
      const melt = createNoise2D(seed + 29);
      // present at midwinter only; the dither follows a noise, so it melts in patches, not all at once
      mesh = seasonize(mesh, (_p, _n, c) => [[c[0], c[1], c[2], 1], [c[0], c[1], c[2], 0], [c[0], c[1], c[2], 0], [c[0], c[1], c[2], 0]], 'snow', (v) => {
        const x = mesh.positions[v * 3]!, z = mesh.positions[v * 3 + 2]!;
        return Math.min(0.98, Math.max(0.02, 0.5 + 0.45 * melt.sample(x * 0.15, z * 0.15)));
      });
    }
    const used = new Set(mesh.groups.map((g) => g.material));
    const mats = [
      material('ballast', '#6b655c', { roughness: 0.95 }),
      material('timber', '#3d3128', { roughness: 0.9 }),
      material('iron', '#2b2724', { roughness: 0.7, metalness: 0.4 }),
      material('rail', '#ffffff', { roughness: 0.45, metalness: 0.6 }),
      material('snow', '#f1f3f7', { roughness: 0.85 }),
    ].filter((m) => used.has(m.id));
    return { mesh, materials: mats };
  },
};
