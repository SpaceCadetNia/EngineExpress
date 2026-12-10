// Sitting a consist on a path. Each vehicle rests on two pivots (the ends of its rigid wheelbase, or
// its truck centres) which are put on the path; the vehicle's yaw and pitch follow the chord between
// them, so a train bends round curves and over changes of grade instead of cutting through the ground.
// Couplings chain the vehicles: each one's front face sits `gap` metres behind the previous one's rear.
// Distances are measured along the path, which is exact on straights and very close on railway curves.

import { multiply, rotationX, rotationY, translation, type Mat4 } from '@ee/math';
import type { PathSampler } from './path.ts';

export interface VehicleGeometry {
  /** z of the front and rear coupling faces in the vehicle's frame (+Z forward). */
  front: number;
  rear: number;
  /** z of the front and rear pivots in the vehicle's frame. */
  pivots: [number, number];
  /** Slack ahead of this vehicle's front coupling, metres. */
  gap: number;
}

/**
 * Vehicle-to-world matrix for a vehicle whose front coupling face is `s` metres along the path,
 * facing toward increasing s.
 */
export function poseVehicle(path: PathSampler, v: VehicleGeometry, s: number): Mat4 {
  const [zf, zr] = v.pivots;
  const pf = path.at(s - (v.front - zf));
  const pr = path.at(s - (v.front - zr));
  const dx = pf[0] - pr[0], dy = pf[1] - pr[1], dz = pf[2] - pr[2];
  const yaw = Math.atan2(dx, dz);
  const pitch = Math.atan2(dy, Math.hypot(dx, dz));
  // rotationX(-pitch) lifts +Z by `pitch`; then turn to the yaw; then put the front pivot on the path
  return multiply(multiply(multiply(translation(pf[0], pf[1], pf[2]), rotationY(yaw)), rotationX(-pitch)), translation(0, 0, -zf));
}

/** Front-coupling distance of every vehicle when the leading one's front is at s. */
export function consistDistances(vehicles: readonly VehicleGeometry[], s: number): number[] {
  const out: number[] = [];
  let at = s;
  vehicles.forEach((v, i) => {
    if (i > 0) at -= v.gap;
    out.push(at);
    at -= v.front - v.rear;
  });
  return out;
}

export function poseConsist(path: PathSampler, vehicles: readonly VehicleGeometry[], s: number): Mat4[] {
  return consistDistances(vehicles, s).map((d, i) => poseVehicle(path, vehicles[i]!, d));
}

/** Total length from the first front coupling to the last rear coupling. */
export function consistLength(vehicles: readonly VehicleGeometry[]): number {
  return vehicles.reduce((sum, v, i) => sum + (v.front - v.rear) + (i > 0 ? v.gap : 0), 0);
}

