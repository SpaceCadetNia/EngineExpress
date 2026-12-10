// Moving parts as data. A part is authored in its rest pose (distance travelled = 0); its motion says how
// it moves as the vehicle rolls. partTransform returns the matrix that takes the rest pose to the pose
// after `distance` metres, in the vehicle's own frame. Every motion here is a closed-form function of
// distance, so any frame can be computed exactly, in any order, on any platform.
//
// Vehicle frame: +Z forward, +X left, +Y up. Angles follow the wheel convention: angle a puts a point at
// (y + r sin a, z + r cos a) around an axle at (y, z). Rolling forward turns every wheel so its top moves
// toward +Z, which decreases a.

import { invert, multiply, rotationX, translation, type Mat4, identity } from '@ee/math';

export interface Crank {
  /** Axle centre [y, z] in the vehicle frame. */
  center: [number, number];
  /** Rolling radius of the wheel that turns the crank. */
  wheelRadius: number;
  /** Crankpin radius. */
  crankRadius: number;
  /** Crank angle at rest. */
  phase: number;
}

export type PartMotion =
  /** A wheelset turning about the X axis through `center`, rolling on `radius`. */
  | { kind: 'spin'; center: [number, number]; radius: number }
  /** A coupling rod: carried round by the crankpins, without turning. */
  | { kind: 'orbit'; crank: Crank }
  /** Crosshead and piston rod: slide along Z at height slideY, driven by a connecting rod of rodLength. */
  | { kind: 'crosshead'; crank: Crank; slideY: number; rodLength: number }
  /** Connecting rod: from the crosshead pin to the crankpin. */
  | { kind: 'conrod'; crank: Crank; slideY: number; rodLength: number };

export function crankAngle(c: Crank, distance: number): number {
  return c.phase - distance / c.wheelRadius;
}

export function crankPin(c: Crank, distance: number): [number, number] {
  const a = crankAngle(c, distance);
  return [c.center[0] + Math.sin(a) * c.crankRadius, c.center[1] + Math.cos(a) * c.crankRadius];
}

/** Crosshead pin [y, z]: on the slide line, rodLength ahead of the crankpin. */
export function crossheadPin(c: Crank, slideY: number, rodLength: number, distance: number): [number, number] {
  const [py, pz] = crankPin(c, distance);
  const dy = py - slideY;
  return [slideY, pz + Math.sqrt(Math.max(0, rodLength * rodLength - dy * dy))];
}

/** Pose of a connecting rod: rod frame with origin at the crosshead pin and -Z pointing at the crankpin. */
function conrodPose(c: Crank, slideY: number, rodLength: number, distance: number): Mat4 {
  const [cy, cz] = crossheadPin(c, slideY, rodLength, distance);
  const [py, pz] = crankPin(c, distance);
  // rotationX(t) turns angle a into a - t; -Z has angle pi; we want the angle of (py - cy, pz - cz)
  const target = Math.atan2(py - cy, pz - cz);
  return multiply(translation(0, cy, cz), rotationX(Math.PI - target));
}

export function partTransform(m: PartMotion, distance: number): Mat4 {
  switch (m.kind) {
    case 'spin': {
      const [y, z] = m.center;
      return multiply(multiply(translation(0, y, z), rotationX(distance / m.radius)), translation(0, -y, -z));
    }
    case 'orbit': {
      const [y0, z0] = crankPin(m.crank, 0);
      const [y1, z1] = crankPin(m.crank, distance);
      return translation(0, y1 - y0, z1 - z0);
    }
    case 'crosshead': {
      const [, z0] = crossheadPin(m.crank, m.slideY, m.rodLength, 0);
      const [, z1] = crossheadPin(m.crank, m.slideY, m.rodLength, distance);
      return translation(0, 0, z1 - z0);
    }
    case 'conrod':
      return multiply(conrodPose(m.crank, m.slideY, m.rodLength, distance), invert(conrodPose(m.crank, m.slideY, m.rodLength, 0)));
    default:
      return identity();
  }
}
