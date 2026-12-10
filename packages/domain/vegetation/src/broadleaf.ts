// vegetation.tree.winter-broadleaf: a bare broadleaf tree in winter, snow lying along its limbs.
//
// Growth: a trunk that leans and wanders a little; limbs set around it at the golden angle, spreading
// wide; each limb forking into smaller branches and then fine twigs for `depth` levels. Branches bend
// toward the light and sag with length. Snow settles where surfaces face up (vertex colour) and lies in
// long pads along the upper side of the finer branches, which is what makes a snow-laden crown read as a
// white mass of fine lines rather than a bare skeleton.
// Every decision draws from its own named seed, so editing one rule does not reshuffle the rest.

import { Rng, deriveSeed } from '@ee/random';
import { smoothstep, rotationX, rotationY, scaling, translation } from '@ee/math';
import { MeshWriter, recolor } from '@ee/mesh';
import { material, srgb } from '@ee/material';
import type { AssetDescriptor } from '@ee/asset';
import { add, mix, norm, perpendicular, rotateAround, scale, type V3 } from './util.ts';

const BARK = srgb('#3a332d');
const SNOW = srgb('#f1f3f7');

interface Grow {
  w: MeshWriter;
  depth: number;
  snow: number;
  seed: number;
  spread: number;
}

/** A pad of snow lying along the segment a->b on its upper side. */
function snowPad(w: MeshWriter, a: V3, b: V3, r: number): void {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-3) return;
  const yaw = Math.atan2(dx, dz);
  const pitch = -Math.atan2(dy, Math.hypot(dx, dz));
  w.push()
    .transform(translation((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + r * 0.8, (a[2] + b[2]) / 2))
    .transform(rotationY(yaw))
    .transform(rotationX(pitch))
    .transform(scaling(r * 1.6, r * 0.9, len * 0.55))
    .sphere(0, 0, 0, 1, 6)
    .pop();
}

function branch(g: Grow, path: string, start: V3, dir: V3, length: number, radius: number, level: number): void {
  const rng = new Rng(deriveSeed(g.seed, 'branch', path));
  const steps = level === 0 ? 7 : level === 1 ? 5 : level === 2 ? 4 : 3;
  const pts: V3[] = [start];
  let d = dir;
  let p = start;
  const upward = level === 0 ? 0.06 : 0.12 + 0.04 * level;
  const sag = 0.05 * level;
  for (let i = 0; i < steps; i++) {
    const wander = rng.unitVec3();
    d = norm(add(add(d, scale(wander as V3, level === 0 ? 0.07 : 0.25)), [0, upward - sag * (i / steps), 0]));
    p = add(p, scale(d, length / steps));
    pts.push(p);
  }
  const sides = level === 0 ? 8 : level === 1 ? 6 : level === 2 ? 4 : 3;
  const flare = level === 0 ? (t: number) => radius * (1 - 0.55 * t) * (1 + 0.7 * Math.pow(1 - t, 6)) : (t: number) => radius * (1 - 0.7 * t);
  g.w.material('bark').tube(pts, flare, { segments: sides, capEnd: false });

  // snow pads along the upper side of the finer branches, where flakes collect
  if (level >= g.depth - 1 && g.snow > 0) {
    for (let i = 0; i + 1 < pts.length; i++) {
      if (!rng.chance(0.75 * g.snow)) continue;
      const a = pts[i]!, b = pts[i + 1]!;
      if (b[1] - a[1] > 0.9 * Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])) continue; // too steep to hold
      snowPad(g.w.material('snow'), a, b, flare((i + 0.5) / (pts.length - 1)) * 1.6 + 0.02);
    }
  }

  if (level >= g.depth) return;
  const children = level === 0 ? rng.int(6, 9) : level === 1 ? rng.int(3, 5) : rng.int(2, 4);
  const side0 = perpendicular(dir);
  for (let k = 0; k < children; k++) {
    const t = level === 0 ? 0.32 + 0.6 * (k / children) + rng.range(-0.04, 0.04) : rng.range(0.25, 0.95);
    const i = Math.min(pts.length - 2, Math.floor(t * (pts.length - 1)));
    const at = pts[i + 1]!;
    const parentDir = norm(add(pts[i + 1]!, scale(pts[i]!, -1)));
    const around = k * 2.39996 + rng.range(-0.4, 0.4); // golden angle
    const sideDir = rotateAround(side0, parentDir, around);
    const tilt = level === 0 ? rng.range(0.7, 1.15) * g.spread : rng.range(0.45, 0.9);
    const childDir = norm(add(scale(parentDir, Math.cos(tilt)), scale(sideDir, Math.sin(tilt))));
    const lenK = level === 0 ? rng.range(0.5, 0.72) * (1.2 - 0.55 * t) : rng.range(0.55, 0.78);
    const r = flare(t) * (level === 0 ? 0.55 : 0.62);
    branch(g, `${path}.${k}`, at, childDir, length * lenK, Math.max(0.005, r), level + 1);
  }
}

export const winterBroadleaf: AssetDescriptor = {
  id: 'vegetation.tree.winter-broadleaf',
  version: '2.0.0',
  tier: 'generator',
  description: 'Bare broadleaf tree in winter (birch, ash, oak-like habit) with snow lying along its limbs and twigs.',
  frame: 'origin at the base of the trunk on the ground, +Y up; crown roughly centred on the trunk',
  params: {
    height: { type: 'number', default: 11, min: 2, max: 30, description: 'approximate height, metres' },
    trunkRadius: { type: 'number', default: 0.2, min: 0.03, max: 1, description: 'trunk radius at the base, metres' },
    depth: { type: 'integer', default: 4, min: 1, max: 5, description: 'levels of branching beyond the trunk' },
    spread: { type: 'number', default: 1, min: 0.4, max: 1.4, description: 'how wide the limbs reach, 1 = typical' },
    snow: { type: 'number', default: 1, min: 0, max: 1, description: 'snow load, 0 none to 1 heavy' },
  },
  budget: { triangles: 90000 },
  build({ seed, params }) {
    const h = params.height as number;
    const w = new MeshWriter();
    const rng = new Rng(deriveSeed(seed, 'trunk'));
    const lean: V3 = norm([rng.range(-0.12, 0.12), 1, rng.range(-0.12, 0.12)]);
    branch({ w, depth: params.depth as number, snow: params.snow as number, seed, spread: params.spread as number }, 't', [0, -0.3, 0], lean, h * 0.6, params.trunkRadius as number, 0);
    const snow = params.snow as number;
    const mesh = recolor(w.build(), (_p, n) => mix(BARK, SNOW, snow * smoothstep(0.35, 0.8, n[1])), 'bark');
    return {
      mesh,
      materials: [material('bark', '#ffffff', { roughness: 0.95 }), material('snow', '#f4f6fa', { roughness: 0.85 })].filter((m) => mesh.groups.some((g) => g.material === m.id)),
    };
  },
};
