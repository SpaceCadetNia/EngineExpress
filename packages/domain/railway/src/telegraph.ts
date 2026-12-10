// railway.telegraph-line: lineside telegraph poles with crossarms, insulators and sagging wires,
// following a path at a fixed offset. Wires hang as shallow catenaries between matching insulators on
// neighbouring poles. Snow lies on the tops of the crossarms.

import { smoothstep, rotationY, translation } from '@ee/math';
import { MeshWriter, recolor, seasonize } from '@ee/mesh';
import { material, srgb } from '@ee/material';
import { Rng, deriveSeed } from '@ee/random';
import type { AssetDescriptor } from '@ee/asset';
import { headingOf, offsetPath, pathLength, pointAt, type P3 } from './path.ts';

const POLE = srgb('#4a3d33');
const SNOW = srgb('#e9ecf1');

export const telegraphLine: AssetDescriptor = {
  id: 'railway.telegraph-line',
  version: '2.0.0',
  tier: 'part',
  description: 'Lineside telegraph poles with crossarms, insulators and catenary wires along a path.',
  frame: 'the coordinates of the given path',
  params: {
    path: { type: 'json', default: [[0, 0, -60], [0, 0, 60]], description: 'line to follow, [[x,y,z],...]' },
    offset: { type: 'number', default: 4.5, description: 'metres to the right of the path (negative = left)' },
    spacing: { type: 'number', default: 50, min: 10, max: 120, description: 'pole spacing, metres' },
    height: { type: 'number', default: 7.5, min: 3, max: 15, description: 'pole height above ground, metres' },
    arms: { type: 'integer', default: 2, min: 1, max: 6, description: 'crossarms per pole' },
    groundY: { type: 'json', default: null, description: 'optional ground height at each pole, [y, ...]; otherwise the path y' },
    snow: { type: 'number', default: 1, min: 0, max: 1, description: 'snow on crossarm tops, 0..1' },
    seasonal: { type: 'boolean', default: false, description: 'snow on the tops in midwinter only (season keys)' },
  },
  budget: { triangles: 60000 },
  build({ seed, params }) {
    const line = offsetPath(params.path as P3[], params.offset as number);
    const L = pathLength(line);
    const n = Math.max(1, Math.floor(L / (params.spacing as number)));
    const H = params.height as number;
    const arms = params.arms as number;
    const ground = params.groundY as number[] | null;
    const w = new MeshWriter();
    const insulators: P3[][] = [];

    for (let i = 0; i <= n; i++) {
      const rng = new Rng(deriveSeed(seed, 'pole', i));
      const { p, t } = pointAt(line, (i / n) * L);
      const y = ground?.[i] ?? p[1];
      // Crossarms run across the line; a slight random twist so the poles are not ruled straight.
      const yaw = headingOf(t) + rng.range(-0.03, 0.03);
      // In the pole's frame local +X (along the arm) points to world (cos yaw, 0, -sin yaw).
      const ax = Math.cos(yaw), az = -Math.sin(yaw);
      w.push().transform(translation(p[0], y, p[2])).transform(rotationY(yaw));
      w.material('pole').cylinder(-0.5, H, 0.13, 0.09, 7);
      const tops: P3[] = [];
      for (let a = 0; a < arms; a++) {
        const ay = H - 0.35 - a * 0.55;
        w.material('pole').box(0, ay, 0, 1.6, 0.09, 0.09);
        for (const u of [-0.65, -0.25, 0.25, 0.65]) {
          w.material('insulator').push().transform(translation(u, ay + 0.045, 0)).cylinder(0, 0.12, 0.035, 0.028, 6).pop();
          tops.push([p[0] + ax * u, y + ay + 0.165, p[2] + az * u]);
        }
      }
      w.pop();
      insulators.push(tops);
    }

    for (let i = 0; i + 1 < insulators.length; i++) {
      const A = insulators[i]!, B = insulators[i + 1]!;
      for (let k = 0; k < A.length; k++) {
        const a = A[k]!, b = B[k]!;
        const sag = Math.hypot(b[0] - a[0], b[2] - a[2]) * 0.012;
        const pts: P3[] = [];
        for (let s = 0; s <= 12; s++) {
          const f = s / 12;
          pts.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f - 4 * sag * f * (1 - f), a[2] + (b[2] - a[2]) * f]);
        }
        w.material('wire').tube(pts, 0.012, { segments: 3 });
      }
    }

    const snow = params.snow as number;
    let mesh = recolor(w.build(), (_p, nrm) => {
      const s = snow * smoothstep(0.6, 0.9, nrm[1]);
      return [POLE[0] + (SNOW[0] - POLE[0]) * s, POLE[1] + (SNOW[1] - POLE[1]) * s, POLE[2] + (SNOW[2] - POLE[2]) * s];
    }, 'pole');
    if (params.seasonal) {
      const p4 = [POLE[0], POLE[1], POLE[2], 1] as [number, number, number, number];
      mesh = seasonize(mesh, (_p, _n, c) => [[c[0], c[1], c[2], 1], p4, p4, p4], 'pole');
    }
    return {
      mesh,
      materials: [
        material('insulator', '#d9d6cf', { roughness: 0.3 }),
        material('pole', '#ffffff', { roughness: 0.9 }),
        material('wire', '#2a2a2a', { roughness: 0.5, metalness: 0.5 }),
      ],
    };
  },
};
