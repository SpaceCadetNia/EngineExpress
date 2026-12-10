// Running gear as moving parts: wheelsets that spin, coupling rods carried round by the crankpins, and
// for each cylinder a crosshead with piston rod and a connecting rod to the driven crankpin. Each comes
// back as an AssetPart authored in its rest pose with a data-defined motion (see @ee/asset motion.ts),
// so a scene can roll the vehicle any distance and every rod stays exactly on its pins.

import { rotationX, translation } from '@ee/math';
import { MeshWriter } from '@ee/mesh';
import { crossheadPin, type AssetPart, type Crank } from '@ee/asset';
import { writeWheel } from './wheel.ts';

/** A rod between two points in a plane of constant x, as a box. */
export function rod(w: MeshWriter, x: number, a: [number, number], b: [number, number], depth: number, width: number, overhang = 0): void {
  const dy = b[0] - a[0], dz = b[1] - a[1];
  const len = Math.hypot(dy, dz);
  // rotationX(t) turns +Z toward -Y by t; we want +Z along (dy, dz)
  w.push().transform(translation(x, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)).transform(rotationX(-Math.atan2(dy, dz)));
  w.box(0, 0, 0, width, depth, len + overhang);
  w.pop();
}

export interface WheelsetSpec {
  name: string;
  z: number;
  radius: number;
  spokes: number;
  wheelX: number;
  body: string;
  tyre: string;
  axleMaterial: string;
}

/** A plain wheelset (carrying axle, truck or tender wheels) as a spinning part. */
export function wheelsetPart(s: WheelsetSpec): AssetPart {
  const w = new MeshWriter();
  for (const side of [-1, 1] as const) {
    writeWheel(w, side * s.wheelX, s.radius, s.z, { diameter: 2 * s.radius, spokes: s.spokes, balanceDeg: 0, crank: 0, crankRadius: 0, body: s.body, tyre: s.tyre }, side);
  }
  w.material(s.axleMaterial).push().transform(translation(0, s.radius, s.z)).box(0, 0, 0, 2 * s.wheelX, 0.14, 0.14).pop();
  return { name: s.name, mesh: w.build(), motion: { kind: 'spin', center: [s.radius, s.z], radius: s.radius } };
}

export interface DriveSpec {
  /** Coupled axle positions along z, front first. */
  axles: number[];
  radius: number;
  spokes: number;
  balanceDeg: number;
  wheelX: number;
  crankRadius: number;
  /** Left-hand crank angle at rest; the right side leads by 90 degrees (quartered). */
  phaseLeft: number;
  /** Index of the axle the cylinders drive. */
  driven: number;
  cylinderX: number;
  /** Height of the slide bars and piston rod. */
  slideY: number;
  /** z of the rear cylinder cover (the piston rod comes out here). */
  cylinderRearZ: number;
  /** x of the coupling rods (outside the wheels). */
  rodX: number;
  /** Connecting rod length; default puts the crosshead mid-stroke 0.7 m behind the cylinder. */
  rodLength?: number;
  materials: { wheel: string; tyre: string; rods: string; axle: string };
  /** Size of the coupling rod section [depth, width]. */
  rodSection?: [number, number];
}

/** Coupled wheels, coupling rods, crossheads and connecting rods, as parts. */
export function drivingGear(s: DriveSpec): AssetPart[] {
  const parts: AssetPart[] = [];
  const phase = { left: s.phaseLeft, right: s.phaseLeft + Math.PI / 2 };
  const crankAt = (z: number, side: 'left' | 'right'): Crank => ({ center: [s.radius, z], wheelRadius: s.radius, crankRadius: s.crankRadius, phase: phase[side] });

  s.axles.forEach((z, i) => {
    const w = new MeshWriter();
    for (const side of [-1, 1] as const) {
      const c = side === 1 ? phase.left : phase.right;
      writeWheel(w, side * s.wheelX, s.radius, z, { diameter: 2 * s.radius, spokes: s.spokes, balanceDeg: s.balanceDeg, crank: c, crankRadius: s.crankRadius, body: s.materials.wheel, tyre: s.materials.tyre }, side);
    }
    w.material(s.materials.axle).push().transform(translation(0, s.radius, z)).box(0, 0, 0, 2 * s.wheelX, 0.18, 0.18).pop();
    parts.push({ name: `driver.${i}`, mesh: w.build(), motion: { kind: 'spin', center: [s.radius, z], radius: s.radius } });
  });

  const rodLength = s.rodLength ?? s.cylinderRearZ - 0.7 - s.axles[s.driven]!;
  const [depth, width] = s.rodSection ?? [0.1, 0.05];
  for (const side of ['left', 'right'] as const) {
    const sx = side === 'left' ? 1 : -1;
    const pins = s.axles.map((z) => {
      const c = crankAt(z, side);
      return [c.center[0] + Math.sin(c.phase) * c.crankRadius, c.center[1] + Math.cos(c.phase) * c.crankRadius] as [number, number];
    });
    // coupling rods: every crank on a side shares one phase, so the whole rod moves as one body
    const cw = new MeshWriter().material(s.materials.rods);
    for (let k = 0; k + 1 < pins.length; k++) rod(cw, sx * s.rodX, pins[k]!, pins[k + 1]!, depth, width, 0.12);
    parts.push({ name: `coupling-rods.${side}`, mesh: cw.build(), motion: { kind: 'orbit', crank: crankAt(s.axles[0]!, side) } });

    const crank = crankAt(s.axles[s.driven]!, side);
    const [cy, cz] = crossheadPin(crank, s.slideY, rodLength, 0);
    const pin = pins[s.driven]!;
    // crosshead and piston rod slide together; the rod runs on into the cylinder
    const hw = new MeshWriter().material(s.materials.rods);
    hw.box(sx * s.cylinderX, cy, cz, 0.12, 0.22, 0.3);
    const rodFront = s.cylinderRearZ + 0.4;
    hw.box(sx * s.cylinderX, cy, (cz + rodFront) / 2, 0.06, 0.06, rodFront - cz);
    parts.push({ name: `crosshead.${side}`, mesh: hw.build(), motion: { kind: 'crosshead', crank, slideY: s.slideY, rodLength } });
    // connecting rod, set just outside the coupling rods
    const mw = new MeshWriter().material(s.materials.rods);
    rod(mw, sx * (s.cylinderX + 0.03), [cy, cz], pin, depth * 1.2, width * 1.2, 0.1);
    parts.push({ name: `connecting-rod.${side}`, mesh: mw.build(), motion: { kind: 'conrod', crank, slideY: s.slideY, rodLength } });
  }
  return parts;
}
