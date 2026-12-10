// rollingstock.tender-trucks: a large American tender riding on two trucks (six-wheel by default, as
// behind the Lima Berkshires). Rectangular tank, raised coal bunker at the front with a heaped load,
// water hatches on the rear deck, ladder and back-up light at the rear, road name along the sides.
//
// Local frame: origin on the track centreline at rail-head height at the front coupling face; +Z forward
// (toward the engine), the tender extends toward -Z. The trucks' centres are the pivots that rest on
// the track.

import { translation } from '@ee/math';
import { MeshWriter } from '@ee/mesh';
import { createNoise2D } from '@ee/noise';
import { deriveSeed } from '@ee/random';
import { material } from '@ee/material';
import { writeText } from '@ee/lettering';
import type { AssetDescriptor, AssetPart } from '@ee/asset';
import { berkshireMaterials, PM_BLACK, type BerkshireLivery } from './berkshire.ts';
import { latheZ } from './shapes.ts';
import { wheelsetPart } from './running-gear.ts';

export const tenderTrucks: AssetDescriptor = {
  id: 'rollingstock.tender-trucks',
  version: '2.0.0',
  tier: 'part',
  description: 'Large American tender on two multi-axle trucks: tank, raised coal bunker with load, rear deck, lettered sides.',
  frame: 'origin on the track centreline at rail-head height at the front coupling face; extends toward -Z',
  params: {
    gauge: { type: 'number', default: 1.435, description: 'track gauge, metres' },
    length: { type: 'number', default: 12.1, min: 5, max: 16, description: 'body length, metres' },
    width: { type: 'number', default: 3.15, description: 'body width, metres' },
    sill: { type: 'number', default: 1.07, description: 'height of the bottom of the body, metres' },
    tankTop: { type: 'number', default: 3.5, description: 'top of the tank sides, metres' },
    bunkerTop: { type: 'number', default: 3.85, description: 'top of the coal bunker sides, metres' },
    bunkerLength: { type: 'number', default: 7.0, description: 'metres, from the front' },
    trucks: { type: 'json', default: [-2.54, -9.1], description: 'truck centres along z, metres' },
    axlesPerTruck: { type: 'integer', default: 3, min: 2, max: 3, description: 'axles in each truck' },
    axleSpacing: { type: 'number', default: 1.47, description: 'metres' },
    wheelDiameter: { type: 'number', default: 0.914, description: 'metres (36 in)' },
    roadName: { type: 'string', default: 'PERE MARQUETTE', description: 'lettered along both sides ("" for none)' },
    number: { type: 'string', default: '1225', description: 'lettered on the rear ("" for none)' },
    livery: { type: 'json', default: PM_BLACK, description: 'colours as sRGB hex (see the 2-8-4)' },
  },
  budget: { triangles: 120000 },
  build({ seed, params: p }) {
    const n = (k: string) => p[k] as number;
    const w = new MeshWriter();
    const L = n('length'), W = n('width'), sill = n('sill'), top = n('tankTop'), bunker = n('bunkerTop'), bL = n('bunkerLength');
    const r = n('wheelDiameter') / 2;
    const wheelX = n('gauge') / 2 + 0.035;
    const z0 = -0.35, z1 = -0.35 - L;

    // body: underframe, tank, bunker sides and front, rear deck
    w.material('body');
    w.box(0, sill - 0.12, (z0 + z1) / 2, W - 0.1, 0.24, L + 0.3);                    // sills and underframe
    w.box(0, (sill + top) / 2, (z0 + z1) / 2, W, top - sill, L);                      // tank
    for (const side of [-1, 1]) w.box(side * (W / 2 - 0.02), (top + bunker) / 2, z0 - bL / 2, 0.04, bunker - top, bL); // bunker sides
    w.box(0, (top + bunker) / 2, z0 - bL - 0.02, W, bunker - top, 0.04);              // bunker back wall
    w.box(0, (sill + bunker) / 2, z0 + 0.02, W * 0.86, bunker - sill, 0.04);          // front bulkhead
    w.material('stripe');
    for (const side of [-1, 1]) w.box(side * (W / 2 + 0.006), sill + 0.05, (z0 + z1) / 2, 0.012, 0.07, L);
    // riveted seams: vertical bands up the sides and a band along the top, as on the real tank
    w.material('body');
    const seams = Math.round(L / 0.62);
    for (const side of [-1, 1]) {
      for (let k = 1; k < seams; k++) {
        const z = z0 - (L * k) / seams;
        const h = z > z0 - bL ? bunker : top;
        w.box(side * (W / 2 + 0.006), (sill + h) / 2, z, 0.012, h - sill - 0.04, 0.035);
      }
      w.box(side * (W / 2 + 0.006), top - 0.05, (z0 + z1) / 2, 0.012, 0.035, L);
    }
    // water hatches and vents on the rear deck
    w.material('body');
    for (const dz of [1.4, 3.0]) latheZ(w, 0, top, z1 + dz - 0.35, [[0, 0], [0.32, 0], [0.32, 0.12], [0, 0.12]], 14);
    // handrails along the top of the rear tank, on short stanchions
    w.material('rods');
    for (const side of [-1, 1]) {
      const x = side * (W / 2 - 0.08);
      w.box(x, top + 0.32, (z0 - bL + z1) / 2, 0.03, 0.03, z0 - bL - z1 - 0.3);
      for (let k = 0; k <= 5; k++) w.box(x, top + 0.16, z0 - bL - 0.15 - ((z0 - bL - z1 - 0.3) * k) / 5, 0.03, 0.32, 0.03);
    }
    // ladder and back-up light at the rear
    w.material('rods');
    for (const x of [-0.25, 0.25]) w.box(x, (sill + top) / 2, z1 - 0.06, 0.04, top - sill, 0.04);
    for (let k = 0; k < 7; k++) w.box(0, sill + 0.3 + k * 0.3, z1 - 0.06, 0.5, 0.03, 0.03);
    w.material('lamp');
    latheZ(w, -0.9, top - 0.25, z1 - 0.12, [[0, 0], [0.11, 0], [0.11, 0.03], [0, 0.04]], 12);

    // coal heaped in the bunker
    const lump = createNoise2D(deriveSeed(seed, 'coal'));
    w.material('coal');
    const cols = 22, rows = 26;
    const ids: number[] = [];
    for (let i = 0; i <= rows; i++) {
      const z = z0 - 0.05 - ((bL - 0.1) * i) / rows;
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const x = (u - 0.5) * (W - 0.08);
        const edge = Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, (i / rows) * 1.1 + 0.05));
        const y = bunker - 0.3 + 0.85 * edge + 0.07 * lump.sample(x * 3, z * 3) + 0.04 * lump.sample(x * 9 + 5, z * 9);
        ids.push(w.vertex([x, y, z], [0, 1, 0]));
      }
    }
    for (let i = 0; i < rows; i++) {
      for (let c = 0; c < cols; c++) {
        const a = ids[i * (cols + 1) + c]!, b = ids[i * (cols + 1) + c + 1]!, d = ids[(i + 1) * (cols + 1) + c]!, e = ids[(i + 1) * (cols + 1) + c + 1]!;
        w.quad(a, b, e, d);
      }
    }

    // lettering
    w.material('lettering');
    const road = String(p.roadName);
    if (road) {
      for (const side of [-1, 1]) {
        writeText(w, road, { origin: [side * (W / 2 + 0.002), (sill + top) / 2 - 0.12, (z0 + z1) / 2 - 0.3], right: [0, 0, -side], up: [0, 1, 0], height: 0.4, align: 'center', weight: 0.12, tracking: 0.32 });
      }
    }
    if (String(p.number)) writeText(w, String(p.number), { origin: [0.75, top - 0.75, z1 - 0.002], right: [-1, 0, 0], up: [0, 1, 0], height: 0.3, align: 'center', weight: 0.13 });

    // couplings
    w.material('rods').box(0, 0.9, z1 - 0.35, 0.3, 0.25, 0.6);
    w.material('body').box(0, 0.9, -0.18, 0.9, 0.3, 0.36);

    // trucks: side frames and bolsters (body), wheelsets (moving parts)
    const parts: AssetPart[] = [];
    const k = p.axlesPerTruck as number;
    (p.trucks as number[]).forEach((tz, t) => {
      w.material('body');
      const span = (k - 1) * n('axleSpacing');
      for (const side of [-1, 1]) {
        w.box(side * 1.0, r + 0.08, tz, 0.12, 0.42, span + 0.9);
        for (let a = 0; a < k; a++) w.box(side * 1.04, r + 0.02, tz + span / 2 - a * n('axleSpacing'), 0.16, 0.3, 0.32); // journal boxes
      }
      w.box(0, r + 0.35, tz, 2.0, 0.22, 0.5);
      for (let a = 0; a < k; a++) {
        parts.push(wheelsetPart({ name: `truck${t}.axle${a}`, z: tz + span / 2 - a * n('axleSpacing'), radius: r, spokes: 0, wheelX, body: 'body', tyre: 'tyre', axleMaterial: 'body' }));
      }
    });

    const mesh = w.build();
    const used = new Set([mesh, ...parts.map((q) => q.mesh)].flatMap((m) => m.groups.map((g) => g.material)));
    const mats = [...berkshireMaterials(p.livery as BerkshireLivery), material('coal', '#121212', { roughness: 0.6 })];
    const trucks = p.trucks as number[];
    return {
      mesh,
      parts,
      materials: mats.filter((m) => used.has(m.id)),
      anchors: { front: [0, 0.9, 0], rear: [0, 0.9, z1 - 0.65], 'pivot.front': [0, 0, trucks[0]!], 'pivot.rear': [0, 0, trucks[trucks.length - 1]!] },
    };
  },
};
