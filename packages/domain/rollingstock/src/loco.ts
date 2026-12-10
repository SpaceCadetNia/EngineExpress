// rollingstock.steam-tender-loco-4-6-0: a parametric two-cylinder 4-6-0 tender engine of British outline.
//
// Every dimension is a parameter with a real meaning (wheel diameters, axle positions, boiler pitch...),
// so one builder makes a family of engines; a recipe fixes the numbers for a particular class. Defaults
// are close to a GWR Hall: 6 ft 0 in drivers, 3 ft bogie wheels, a coned boiler pitched at 8 ft 6 in,
// a Belpaire firebox, outside cylinders driving the middle coupled axle, copper-capped chimney.
//
// Local frame: origin on the track centreline at rail-head height, at the front face of the buffer
// beam. +Z forward (buffers stand forward of z = 0), +X to the engine's left, +Y up.

import { translation } from '@ee/math';
import { MeshWriter } from '@ee/mesh';
import { material, type MaterialSpec } from '@ee/material';
import type { AssetDescriptor, AssetPart } from '@ee/asset';
import { circle, latheZ, loftZ, roundTop } from './shapes.ts';
import { drivingGear, rod, wheelsetPart } from './running-gear.ts';

export interface Livery {
  body: string;
  black: string;
  smokebox: string;
  bufferBeam: string;
  copper: string;
  brass: string;
  steel: string;
}

export const GWR_GREEN: Livery = {
  body: '#1f4a2c',
  black: '#141414',
  smokebox: '#1a1a1a',
  bufferBeam: '#9e2316',
  copper: '#b36a3a',
  brass: '#c8a04a',
  steel: '#7d7b78',
};

export function liveryMaterials(l: Livery): MaterialSpec[] {
  return [
    material('body', l.body, { roughness: 0.35 }),
    material('black', l.black, { roughness: 0.55 }),
    material('smokebox', l.smokebox, { roughness: 0.75 }),
    material('buffer-beam', l.bufferBeam, { roughness: 0.4 }),
    material('copper', l.copper, { roughness: 0.3, metalness: 0.9 }),
    material('brass', l.brass, { roughness: 0.3, metalness: 0.9 }),
    material('steel', l.steel, { roughness: 0.35, metalness: 0.8 }),
    material('tyre', '#3a3734', { roughness: 0.45, metalness: 0.7 }),
    material('glass', '#1b2026', { roughness: 0.1 }),
  ];
}

/** A splasher over a wheel: the part of an arc that stands above the running plate, both side faces and the top. */
function splasher(w: MeshWriter, zc: number, yc: number, R: number, x0: number, x1: number, plateY: number): void {
  if (yc + R <= plateY) return;
  const a0 = Math.asin(Math.min(1, (plateY - yc) / R));
  const steps = 14;
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const a = a0 + (i / steps) * (Math.PI - 2 * a0);
    pts.push([yc + Math.sin(a) * R, zc + Math.cos(a) * R]);
  }
  for (const [x, nx] of [[x0, -1], [x1, 1]] as const) w.polygon(pts.map(([y, z]) => [x, y, z] as [number, number, number]), [nx, 0, 0]);
  for (let i = 0; i < steps; i++) {
    const [y0, z0] = pts[i]!, [y1, z1] = pts[i + 1]!;
    const my = (y0 + y1) / 2 - yc, mz = (z0 + z1) / 2 - zc;
    const l = Math.hypot(my, mz) || 1;
    w.polygon([[x0, y0, z0], [x1, y0, z0], [x1, y1, z1], [x0, y1, z1]], [0, my / l, mz / l]);
  }
}

export const steamLoco460: AssetDescriptor = {
  id: 'rollingstock.steam-tender-loco-4-6-0',
  version: '2.0.0',
  tier: 'part',
  description: 'Parametric two-cylinder 4-6-0 tender engine, British outline, coned boiler and Belpaire firebox.',
  frame: 'origin on the track centreline at rail-head height at the front face of the buffer beam; +Z forward, +X to the left',
  params: {
    gauge: { type: 'number', default: 1.435, description: 'track gauge, metres' },
    drivingWheelDiameter: { type: 'number', default: 1.829, min: 1, max: 2.5, description: 'metres' },
    bogieWheelDiameter: { type: 'number', default: 0.965, min: 0.6, max: 1.3, description: 'metres' },
    bogieAxles: { type: 'json', default: [-0.85, -2.98], description: 'bogie axle positions along z, metres' },
    drivingAxles: { type: 'json', default: [-4.66, -6.8, -9.16], description: 'coupled axle positions along z, metres' },
    drivenAxle: { type: 'integer', default: 1, min: 0, max: 2, description: 'index of the coupled axle the cylinders drive' },
    spokes: { type: 'integer', default: 20, min: 8, max: 30, description: 'spokes on the coupled wheels' },
    boilerPitch: { type: 'number', default: 2.59, min: 1.5, max: 3.5, description: 'boiler centre line above rail, metres' },
    smokeboxFront: { type: 'number', default: -0.73, description: 'z of the smokebox door, metres' },
    smokeboxLength: { type: 'number', default: 1.55, min: 0.5, description: 'metres' },
    smokeboxRadius: { type: 'number', default: 0.85, min: 0.4, description: 'metres' },
    barrelLength: { type: 'number', default: 4.52, min: 1, description: 'metres' },
    barrelFrontRadius: { type: 'number', default: 0.75, min: 0.3, description: 'radius at the smokebox end (coned boilers taper)' },
    barrelRearRadius: { type: 'number', default: 0.84, min: 0.3, description: 'radius at the firebox end' },
    fireboxLength: { type: 'number', default: 2.55, min: 1, description: 'metres' },
    fireboxWidth: { type: 'number', default: 1.72, min: 0.8, description: 'metres' },
    fireboxTop: { type: 'number', default: 3.71, description: 'height of the Belpaire top at its front, metres' },
    cabLength: { type: 'number', default: 2.0, min: 1, description: 'metres' },
    cabWidth: { type: 'number', default: 2.72, min: 1.5, description: 'over the side sheets, metres' },
    cabRoof: { type: 'number', default: 4.0, description: 'height of the roof crown, metres' },
    runningPlate: { type: 'number', default: 1.66, description: 'running plate height, metres' },
    bodyWidth: { type: 'number', default: 2.6, description: 'running plate and buffer beam width, metres' },
    rear: { type: 'number', default: -11.75, description: 'z of the rear drag beam, metres' },
    chimneyZ: { type: 'number', default: -1.6, description: 'metres' },
    safetyValveZ: { type: 'number', default: -6.1, description: 'metres' },
    cylinderZ: { type: 'number', default: -1.75, description: 'cylinder centre, metres' },
    crankAngle: { type: 'number', default: 0.7, description: 'left-hand crank angle, radians (right leads by 90 degrees)' },
    livery: { type: 'json', default: GWR_GREEN, description: 'colours as sRGB hex: body, black, smokebox, bufferBeam, copper, brass, steel' },
  },
  budget: { triangles: 120000 },
  build({ params: p }) {
    const n = (k: string) => p[k] as number;
    const w = new MeshWriter();
    const plate = n('runningPlate');
    const bw = n('bodyWidth');
    const rear = n('rear');
    const pitch = n('boilerPitch');
    const rd = n('drivingWheelDiameter') / 2;
    const rb = n('bogieWheelDiameter') / 2;
    const wheelX = n('gauge') / 2 + 0.035;
    const drivers = p.drivingAxles as number[];
    const bogie = p.bogieAxles as number[];

    // ---- frames, buffer beam, buffers, drag beam
    w.material('black');
    for (const x of [-0.62, 0.62]) w.box(x, 1.05, (rear - 0.3) / 2, 0.04, 1.1, -rear - 0.3);
    w.material('buffer-beam').box(0, 1.04, -0.09, bw, 0.6, 0.18);
    w.material('black').box(0, 1.04, rear + 0.1, bw * 0.9, 0.5, 0.2);
    for (const x of [-0.87, 0.87]) {
      w.material('black');
      latheZ(w, x, 1.04, 0, [[0, 0], [0.15, 0], [0.15, 0.24], [0.085, 0.3], [0, 0.3]], 12);
      w.material('steel');
      latheZ(w, x, 1.04, 0.28, [[0, 0], [0.07, 0], [0.07, 0.2], [0.23, 0.22], [0.23, 0.3], [0, 0.32]], 16);
    }
    w.material('steel').box(0, 1.0, 0.18, 0.08, 0.12, 0.36); // coupling hook

    // ---- running plate: low at the buffer beam, rising over the cylinders, then level to the cab
    w.material('black');
    const low = 1.34;
    w.box(0, low + 0.015, -0.3, bw, 0.03, 0.6);
    rod(w, 0, [low, -0.6], [plate, -1.25], 0.03, bw);
    w.box(0, plate + 0.015, (-1.25 + rear) / 2, bw, 0.03, -1.25 - rear);
    for (const x of [-bw / 2 + 0.02, bw / 2 - 0.02]) w.box(x, plate - 0.06, (-1.25 + rear) / 2, 0.03, 0.15, -1.25 - rear); // valances

    // ---- smokebox, door, saddle
    const sbF = n('smokeboxFront');
    const sbL = n('smokeboxLength');
    const sbR = n('smokeboxRadius');
    w.material('smokebox');
    latheZ(w, 0, pitch, sbF - sbL, [[0, 0], [sbR, 0], [sbR, sbL], [sbR * 0.97, sbL + 0.02]], 32, 30);
    latheZ(w, 0, pitch, sbF + 0.02, [[sbR * 0.97, 0], [sbR * 0.9, 0.05], [sbR * 0.62, 0.12], [0, 0.16]], 32, 60);
    w.material('steel');
    latheZ(w, 0, pitch, sbF + 0.15, [[0, 0], [0.07, 0], [0.05, 0.05], [0, 0.06]], 10);
    w.material('black').box(0, (plate + pitch - sbR + 0.2) / 2, sbF - sbL / 2, 1.1, pitch - sbR + 0.2 - plate, sbL * 0.8);

    // ---- coned boiler barrel: straight along the bottom, rising along the top
    const bF = sbF - sbL;
    const bL = n('barrelLength');
    const rF = n('barrelFrontRadius');
    const rR = n('barrelRearRadius');
    const bottom = pitch - rF;
    const ringAt = (z: number) => {
      const t = (bF - z) / bL;
      const r = rF + (rR - rF) * t;
      return { z, ring: circle(0, bottom + r, r, 28) };
    };
    w.material('body');
    loftZ(w, [ringAt(bF + 0.02), ringAt(bF - bL * 0.5), ringAt(bF - bL - 0.05)].reverse(), false);
    // boiler bands
    w.material('black');
    for (let k = 1; k < 4; k++) {
      const z = bF - (bL * k) / 4;
      const t = k / 4;
      const r = rF + (rR - rF) * t;
      latheZ(w, 0, bottom + r, z - 0.03, [[r + 0.008, 0], [r + 0.008, 0.06]], 28);
    }

    // ---- Belpaire firebox: square-shouldered top, falling slightly toward the cab
    const fF = bF - bL;
    const fL = n('fireboxLength');
    const fW = n('fireboxWidth');
    const fTop = n('fireboxTop');
    w.material('body');
    loftZ(w, [
      { z: fF + 0.05, ring: roundTop(fW, plate, fTop, 0.42, 5) },
      { z: fF - fL, ring: roundTop(fW * 0.93, plate, fTop - 0.16, 0.42, 5) },
    ].reverse());

    // ---- safety valve bonnet (brass) and chimney (black with copper cap)
    const sv = n('safetyValveZ');
    const svR = rF + (rR - rF) * ((bF - sv) / bL);
    w.material('brass').push().transform(translation(0, bottom + 2 * svR - 0.04, sv));
    w.lathe([[0.3, 0], [0.22, 0.08], [0.16, 0.2], [0.13, 0.34], [0.16, 0.4], [0.1, 0.45], [0, 0.46]], 20, { creaseDeg: 35 });
    w.pop();
    const cz = n('chimneyZ');
    w.push().transform(translation(0, pitch + sbR - 0.07, cz));
    w.material('black').lathe([[0.5, 0], [0.31, 0.09], [0.27, 0.18], [0.27, 0.46]], 24, { creaseDeg: 35 });
    w.material('copper').lathe([[0.27, 0.46], [0.31, 0.52], [0.345, 0.6], [0.335, 0.66], [0.25, 0.66], [0.24, 0.5]], 24, { creaseDeg: 35 });
    w.material('smokebox').lathe([[0.24, 0.5], [0.24, 0.62], [0, 0.62]], 16);
    w.pop();

    // ---- handrails along the boiler
    w.material('steel');
    for (const side of [-1, 1]) {
      const path: [number, number, number][] = [];
      for (let k = 0; k <= 8; k++) {
        const z = bF - 0.1 - ((bL + 0.1) * k) / 8;
        const t = (bF - z) / bL;
        const r = rF + (rR - rF) * Math.min(1, t);
        path.push([side * (r + 0.1), bottom + r + 0.32, z]);
      }
      w.tube(path, 0.016, { segments: 5 });
    }

    // ---- cab: side sheets with a window, front plate with spectacles, curved roof, backhead
    const cF = fF - fL;
    const cL = n('cabLength');
    const cW = n('cabWidth');
    const roof = n('cabRoof');
    const eave = roof - 0.42;
    w.material('body');
    for (const side of [-1, 1]) {
      const x = side * (cW / 2 - 0.02);
      w.box(x, (plate + 2.75) / 2, cF - cL / 2, 0.04, 2.75 - plate, cL);          // lower side sheet
      w.box(x, (2.75 + eave) / 2, cF - 0.18, 0.04, eave - 2.75, 0.36);              // front pillar
      w.box(x, (2.75 + eave) / 2, cF - 0.95, 0.04, eave - 2.75, 0.2);               // pillar behind the window
      w.box(x, eave - 0.06, cF - cL / 2, 0.04, 0.12, cL);                           // cant rail
      w.material('glass').box(x, (2.75 + eave) / 2 + 0.05, cF - 0.6, 0.02, eave - 2.95, 0.42);
      w.material('body');
    }
    w.box(0, (plate + eave) / 2, cF - 0.02, cW, eave - plate, 0.04); // spectacle plate
    w.material('glass');
    for (const x of [-0.78, 0.78]) latheZ(w, x, eave - 0.32, cF + 0.0, [[0, 0], [0.17, 0], [0.17, 0.03], [0, 0.03]], 14);
    w.material('black');
    const outer: [number, number][] = [];
    const inner: [number, number][] = [];
    for (let i = 0; i <= 16; i++) {
      const a = Math.PI * (i / 16);
      const x = Math.cos(a) * (cW / 2 + 0.08);
      const y = eave + Math.sin(a) * (roof - eave);
      outer.push([x, y]);
      inner.unshift([x * 0.985, y - 0.035]);
    }
    loftZ(w, [{ z: cF + 0.05, ring: [...outer, ...inner] }, { z: cF - cL - 0.25, ring: [...outer, ...inner] }].reverse());
    w.box(0, (plate + 2.6) / 2, cF - 0.1, fW * 0.95, 2.6 - plate, 0.1); // backhead
    w.box(0, plate + 0.02, cF - cL / 2, cW - 0.1, 0.04, cL);            // cab floor

    // ---- wheels and running gear (moving parts), splashers (body)
    const parts: AssetPart[] = bogie.map((z, i) => wheelsetPart({ name: `bogie.${i}`, z, radius: rb, spokes: 10, wheelX, body: 'black', tyre: 'tyre', axleMaterial: 'black' }));
    w.material('black');
    for (const x of [-0.55, 0.55]) w.box(x, rb + 0.05, (bogie[0]! + bogie[bogie.length - 1]!) / 2, 0.05, 0.45, Math.abs(bogie[0]! - bogie[bogie.length - 1]!) + 1.1);

    for (const z of drivers) {
      for (const side of [-1, 1]) {
        w.material('body');
        splasher(w, z, rd, rd + 0.07, side === 1 ? wheelX - 0.1 : -wheelX - 0.16, side === 1 ? wheelX + 0.16 : -wheelX + 0.1, plate);
        w.material('brass');
        const beadX = side * (wheelX + 0.165);
        const arc: [number, number, number][] = [];
        const a0 = Math.asin(Math.min(1, (plate - rd) / (rd + 0.07)));
        for (let k = 0; k <= 14; k++) {
          const a = a0 + (k / 14) * (Math.PI - 2 * a0);
          arc.push([beadX, rd + Math.sin(a) * (rd + 0.075), z + Math.cos(a) * (rd + 0.075)]);
        }
        w.tube(arc, 0.014, { segments: 4 });
      }
    }

    // ---- outside cylinders and slide bars (body); crossheads and rods move
    const cyz = n('cylinderZ');
    const cyY = 0.96;
    const cyX = 1.02;
    for (const side of [-1, 1] as const) {
      const x = side * cyX;
      w.material('black');
      latheZ(w, x, cyY, cyz - 0.6, [[0, 0], [0.36, 0], [0.36, 0.06], [0.33, 0.07], [0.33, 1.13], [0.36, 1.14], [0.36, 1.2], [0, 1.2]], 20);
      w.material('steel');
      for (const dy of [-0.13, 0.13]) w.box(x, cyY + dy, cyz - 0.6 - 0.7, 0.05, 0.04, 1.4);
    }
    parts.push(...drivingGear({
      axles: drivers, radius: rd, spokes: n('spokes'), balanceDeg: 75, wheelX, crankRadius: 0.38, phaseLeft: n('crankAngle'),
      driven: Math.min(drivers.length - 1, p.drivenAxle as number), cylinderX: cyX, slideY: cyY, cylinderRearZ: cyz - 0.6,
      rodX: wheelX + 0.16, materials: { wheel: 'body', tyre: 'tyre', rods: 'steel', axle: 'black' },
    }));

    const mesh = w.build();
    const used = new Set([mesh, ...parts.map((q) => q.mesh)].flatMap((m) => m.groups.map((g) => g.material)));
    return {
      mesh,
      parts,
      materials: liveryMaterials(p.livery as Livery).filter((m) => used.has(m.id)),
      // rigid wheelbase: the outer coupled axles rest on the rails
      anchors: { front: [0, 1.04, 0.6], rear: [0, 1.04, rear], 'pivot.front': [0, 0, drivers[0]!], 'pivot.rear': [0, 0, drivers[drivers.length - 1]!] },
    };
  },
};
