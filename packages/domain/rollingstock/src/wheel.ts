// rollingstock.wheel: a spoked railway wheel with tyre and flange, hub, optional balance weight and
// crankpin boss. Also used directly by the locomotive and tender builders.

import { rotationX, translation } from '@ee/math';
import { MeshWriter } from '@ee/mesh';
import { material } from '@ee/material';
import type { AssetDescriptor } from '@ee/asset';
import { latheX } from './shapes.ts';

export interface WheelSpec {
  diameter: number;
  spokes: number;
  /** Balance weight arc in degrees (0 = none), opposite the crank. */
  balanceDeg: number;
  /** Crank angle in radians (where the crankpin sits). */
  crank: number;
  /** Radius of the crankpin from the axle centre (0 = no crankpin). */
  crankRadius: number;
  /** Materials for the centre (spokes, hub) and the tyre. */
  body: string;
  tyre: string;
}

/**
 * Write one wheel with its axle centre at (x, y, z), the disc facing ±X. `outward` = +1 when the wheel's
 * outer face looks toward +X (the left side of the vehicle), -1 for the right side.
 */
export function writeWheel(w: MeshWriter, x: number, y: number, z: number, s: WheelSpec, outward: 1 | -1): void {
  const R = s.diameter / 2;
  const tw = 0.14; // tyre tread width
  const rim = R - 0.07;
  // Profile [radius, axial]: axial +y is the outer face. Flange on the inner side (axial -tw/2).
  const tyre: [number, number][] = [
    [rim, -tw / 2], [R + 0.028, -tw / 2], [R + 0.028, -tw / 2 + 0.012], [R, -tw / 2 + 0.035], [R, tw / 2], [rim, tw / 2], [rim, -tw / 2],
  ];
  const mirror = outward === -1;
  w.material(s.tyre);
  latheX(w, x, y, z, tyre, 28, mirror, 30);
  // hub and boss
  w.material(s.body);
  latheX(w, x, y, z, [[0, -0.05], [R * 0.22, -0.05], [R * 0.22, 0.06], [R * 0.12, 0.09], [0, 0.09]], 14, mirror, 30);
  // spokes 0 means a solid disc centre (truck and tender wheels); otherwise boxes from hub to rim
  if (s.spokes === 0) latheX(w, x, y, z, [[R * 0.2, -0.025], [rim, -0.025], [rim, 0.025], [R * 0.2, 0.025], [R * 0.2, -0.025]], 24, mirror, 30);
  for (let i = 0; i < s.spokes; i++) {
    const a = s.crank + (i / s.spokes) * Math.PI * 2 + Math.PI / s.spokes;
    const len = rim - R * 0.2;
    const mid = R * 0.2 + len / 2;
    // Angle convention for the whole wheel: angle a puts a point at (y + r sin a, z + r cos a).
    // rotationX(t) turns angle a into a - t, and a box along +Y sits at angle pi/2.
    w.push().transform(translation(x, y, z)).transform(rotationX(Math.PI / 2 - a));
    w.box(0, mid, 0, 0.045, len, R * 0.05 + 0.02);
    w.pop();
  }
  // balance weight: a sector between rim and hub opposite the crank
  if (s.balanceDeg > 0) {
    const arc = (s.balanceDeg * Math.PI) / 180;
    // latheX's arc starts at angle -pi/2; turn it so it is centred opposite the crank
    const centre = s.crank + Math.PI;
    w.push().transform(translation(x, y, z)).transform(rotationX(arc / 2 - Math.PI / 2 - centre));
    latheX(w, 0, 0, 0, [[R * 0.42, -0.035], [rim, -0.035], [rim, 0.035], [R * 0.42, 0.035], [R * 0.42, -0.035]], 10, mirror, 30, arc);
    w.pop();
  }
  // crankpin boss
  if (s.crankRadius > 0) {
    const cy = y + Math.sin(s.crank) * s.crankRadius;
    const cz = z + Math.cos(s.crank) * s.crankRadius;
    latheX(w, x + outward * 0.06, cy, cz, [[0, -0.04], [0.09, -0.04], [0.09, 0.04], [0.06, 0.1], [0, 0.1]], 10, mirror, 30);
  }
}

export const wheel: AssetDescriptor = {
  id: 'rollingstock.wheel',
  version: '1.0.0',
  tier: 'part',
  description: 'Spoked railway wheel with flanged tyre, hub, balance weight and crankpin boss.',
  frame: 'axle centre at the origin, axle along X, outer face toward +X',
  params: {
    diameter: { type: 'number', default: 1.829, min: 0.3, max: 3, description: 'tread diameter, metres' },
    spokes: { type: 'integer', default: 20, min: 0, max: 30, description: 'number of spokes (0 = solid disc)' },
    balanceDeg: { type: 'number', default: 80, min: 0, max: 160, description: 'balance weight arc, degrees (0 = none)' },
    crankRadius: { type: 'number', default: 0.38, min: 0, max: 1, description: 'crankpin radius, metres (0 = none)' },
  },
  budget: { triangles: 8000 },
  build({ params }) {
    const w = new MeshWriter();
    const d = params.diameter as number;
    writeWheel(w, 0, 0, 0, { diameter: d, spokes: params.spokes as number, balanceDeg: params.balanceDeg as number, crank: 0, crankRadius: params.crankRadius as number, body: 'centre', tyre: 'tyre' }, 1);
    return { mesh: w.build(), materials: [material('centre', '#1d4a2e', { roughness: 0.45 }), material('tyre', '#2a2826', { roughness: 0.5, metalness: 0.6 })] };
  },
};
