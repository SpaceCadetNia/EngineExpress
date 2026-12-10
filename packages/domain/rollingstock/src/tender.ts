// rollingstock.tender-6w: a six-wheeled tender of British outline. Water tank with flared coping, coal
// space heaped with coal, outside frames with axleboxes and leaf springs, buffers at the rear.
// Defaults are close to a GWR Collett 4,000-gallon tender: 4 ft 1.5 in wheels on a 7 ft 6 in + 7 ft 6 in
// wheelbase.
//
// Local frame: origin on the track centreline at rail-head height at the front of the tender frame;
// +Z forward (toward the engine), the tender extends toward -Z.

import { rotationZ, translation } from '@ee/math';
import { MeshWriter } from '@ee/mesh';
import { createNoise2D } from '@ee/noise';
import { deriveSeed } from '@ee/random';
import { material } from '@ee/material';
import type { AssetDescriptor } from '@ee/asset';
import { latheZ } from './shapes.ts';
import { wheelsetPart } from './running-gear.ts';
import { GWR_GREEN, liveryMaterials, type Livery } from './loco.ts';

export const tender6w: AssetDescriptor = {
  id: 'rollingstock.tender-6w',
  version: '2.0.0',
  tier: 'part',
  description: 'Six-wheeled tender, British outline: flared tank, coal space, outside frames, rear buffers.',
  frame: 'origin on the track centreline at rail-head height at the front of the frame; extends toward -Z',
  params: {
    gauge: { type: 'number', default: 1.435, description: 'track gauge, metres' },
    length: { type: 'number', default: 7.0, min: 3, max: 12, description: 'frame length, front to rear beam, metres' },
    width: { type: 'number', default: 2.5, min: 1.5, max: 3.2, description: 'tank width, metres' },
    wheelDiameter: { type: 'number', default: 1.257, min: 0.6, max: 1.8, description: 'metres' },
    axles: { type: 'json', default: [-1.2, -3.49, -5.78], description: 'axle positions along z, metres' },
    footplate: { type: 'number', default: 1.33, description: 'tender footplate height, metres' },
    tankTop: { type: 'number', default: 2.9, description: 'top of the tank sides, metres' },
    coalHeight: { type: 'number', default: 3.3, description: 'top of the coal heap, metres' },
    livery: { type: 'json', default: GWR_GREEN, description: 'colours as sRGB hex (see the locomotive)' },
  },
  budget: { triangles: 60000 },
  build({ seed, params: p }) {
    const n = (k: string) => p[k] as number;
    const w = new MeshWriter();
    const L = n('length');
    const W = n('width');
    const fp = n('footplate');
    const top = n('tankTop');
    const rw = n('wheelDiameter') / 2;
    const wheelX = n('gauge') / 2 + 0.035;
    const axles = p.axles as number[];
    const tankF = -0.55;
    const tankR = -L + 0.1;

    // frames, buffer beams, footplate
    w.material('black');
    for (const x of [-1.18, 1.18]) w.box(x, (0.45 + fp) / 2, -L / 2, 0.04, fp - 0.45, L);
    w.box(0, fp, -L / 2, W + 0.1, 0.04, L);
    w.material('buffer-beam').box(0, 1.04, -L + 0.09, W + 0.1, 0.55, 0.18);
    w.material('black').box(0, 1.04, -0.1, W, 0.45, 0.2);
    for (const x of [-0.87, 0.87]) {
      w.material('black');
      // housing from 0.3 m behind the beam up to the beam; the plunger and head stand behind it
      latheZ(w, x, 1.04, -L - 0.3, [[0, 0], [0.085, 0], [0.085, 0.06], [0.15, 0.12], [0.15, 0.3], [0, 0.3]], 12);
      w.material('steel');
      latheZ(w, x, 1.04, -L - 0.6, [[0, 0], [0.23, 0.02], [0.23, 0.1], [0.07, 0.12], [0.07, 0.32], [0, 0.32]], 16);
    }

    // tank: body, flared coping on the sides and rear, front bulkhead
    w.material('body');
    w.box(0, (fp + top) / 2, (tankF + tankR) / 2, W, top - fp, tankF - tankR);
    const flare = 0.12, copeH = 0.32;
    for (const side of [-1, 1]) {
      w.push().transform(translation(side * (W / 2), top, (tankF + tankR) / 2)).transform(rotationZ(-side * 0.32));
      w.box(side * 0.0, copeH / 2, 0, 0.035, copeH, tankF - tankR);
      w.pop();
    }
    w.push().transform(translation(0, top, tankR));
    w.box(0, copeH / 2, -flare / 2, W + 2 * flare, copeH, 0.035);
    w.pop();
    w.box(0, top + 0.45, tankF - 0.02, W * 0.8, 0.9, 0.05); // coal plate at the front
    // tank top behind the coal space, and the water filler
    w.box(0, top + 0.02, tankR + 1.0, W, 0.04, 2.0);
    w.material('black');
    latheZ(w, 0, top + 0.1, tankR + 0.6, [[0, 0], [0.25, 0], [0.25, 0.4], [0, 0.4]], 14);

    // coal: a lumpy heap over the front of the tank
    const lump = createNoise2D(deriveSeed(seed, 'coal'));
    w.material('coal');
    const cols = 18, rows = 22;
    const cz0 = tankF - 0.05, cz1 = tankR + 2.0;
    const ids: number[] = [];
    for (let r = 0; r <= rows; r++) {
      const z = cz0 + ((cz1 - cz0) * r) / rows;
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const x = (u - 0.5) * (W - 0.05);
        const edge = Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, (r / rows) * 1.15 + 0.05));
        const y = top + (n('coalHeight') - top) * edge + 0.06 * lump.sample(x * 3, z * 3) + 0.04 * lump.sample(x * 9 + 5, z * 9);
        ids.push(w.vertex([x, y, z], [0, 1, 0]));
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = ids[r * (cols + 1) + c]!, b = ids[r * (cols + 1) + c + 1]!, d = ids[(r + 1) * (cols + 1) + c]!, e = ids[(r + 1) * (cols + 1) + c + 1]!;
        w.quad(a, b, e, d);
      }
    }

    // wheelsets (moving parts), axleboxes and springs (body)
    const parts = axles.map((z, i) => wheelsetPart({ name: `wheelset.${i}`, z, radius: rw, spokes: 12, wheelX, body: 'black', tyre: 'tyre', axleMaterial: 'black' }));
    for (const z of axles) {
      for (const side of [-1, 1] as const) {
        w.material('black');
        w.box(side * 1.23, rw + 0.05, z, 0.12, 0.32, 0.35);       // axlebox
        for (let k = 0; k < 5; k++) w.box(side * 1.25, rw + 0.3 + k * 0.035, z, 0.1, 0.03, 1.1 - k * 0.18); // leaf spring
      }
    }

    const mesh = w.build();
    const used = new Set([mesh, ...parts.map((q) => q.mesh)].flatMap((m) => m.groups.map((g) => g.material)));
    const mats = [...liveryMaterials(p.livery as Livery), material('coal', '#121212', { roughness: 0.6 })];
    return {
      mesh,
      parts,
      materials: mats.filter((m) => used.has(m.id)),
      // rigid six-wheeler: the outer axles rest on the rails
      anchors: { front: [0, 1.04, 0], rear: [0, 1.04, -L - 0.6], 'pivot.front': [0, 0, axles[0]!], 'pivot.rear': [0, 0, axles[axles.length - 1]!] },
    };
  },
};
