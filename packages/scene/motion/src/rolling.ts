// A simple rolling model for a train on rails: one point mass moving along the path.
//
//   force = traction - resistance - gravity on the grade - braking
//   traction    min(adhesion-limited tractive effort, power / speed) x throttle
//   resistance  Davis form a + b v + c v^2 (rolling, flange and journal friction, air)
//   grade       m g sin(grade), from the path's own heights
//
// Integrated with a fixed step, so the state at any time is reproducible exactly. A small driver holds a
// target speed (throttle up, coast, brake) and brakes in time to stop before the end of the line.

import type { PathSampler } from './path.ts';

export interface RollingSpec {
  /** Total mass in working order, kg. */
  mass: number;
  /** Starting (adhesion-limited) tractive effort, N. */
  tractiveEffort: number;
  /** Power at the rail, W; limits traction at speed. */
  power: number;
  /** Davis coefficients: N, N per m/s, N per (m/s)^2. */
  davis: [number, number, number];
  /** Full service braking force, N. */
  brakeForce: number;
}

export interface DriverSpec {
  /** Speed to hold, m/s. */
  targetSpeed: number;
  /** Throttle used to accelerate, 0..1. */
  throttle: number;
  /** Seconds to wait at rest before starting. */
  startDelay: number;
  /** Stop this far before the end of the path, metres. */
  stopMargin: number;
}

export interface RollingState {
  t: number;
  s: number;
  v: number;
}

export const G = 9.81;
export const STEP = 1 / 60;

/** Advance one fixed step. */
export function stepRolling(st: RollingState, spec: RollingSpec, drive: DriverSpec, path: PathSampler, sMax: number): RollingState {
  const { v, s } = st;
  const m = spec.mass;
  const [a, b, c] = spec.davis;
  // driver: wait, then hold the target speed, then brake to stop before sMax
  const toEnd = sMax - drive.stopMargin - s;
  const brakeDecel = spec.brakeForce / m;
  const mustStop = toEnd <= (v * v) / (2 * brakeDecel) + v * 0.5;
  let throttle = 0;
  let brake = 0;
  if (st.t < drive.startDelay) brake = v > 0 ? 1 : 0;
  else if (mustStop || toEnd <= 0) brake = 1;
  else if (v < drive.targetSpeed - 0.3) throttle = drive.throttle;
  else if (v > drive.targetSpeed + 0.5) brake = Math.min(1, (v - drive.targetSpeed) / 3);
  const traction = throttle * Math.min(spec.tractiveEffort, spec.power / Math.max(v, 0.1));
  const resistance = v > 0 ? a + b * v + c * v * v : 0;
  const gravity = m * G * path.grade(s);
  let force = traction - resistance - gravity - brake * spec.brakeForce;
  // at rest, friction and brakes hold the train unless the net push overcomes them
  if (v <= 0 && force < 0 && brake > 0) force = 0;
  let nv = v + (force / m) * STEP;
  if (nv < 0) nv = brake > 0 || traction === 0 ? 0 : nv;
  if (nv < 0) nv = 0; // no running backwards in this model
  return { t: st.t + STEP, s: Math.min(sMax, s + ((v + nv) / 2) * STEP), v: nv };
}

/** State at time t, simulated from rest at s0 (continuing from `from` when it is earlier than t). */
export function rollTo(t: number, s0: number, spec: RollingSpec, drive: DriverSpec, path: PathSampler, sMax: number, from?: RollingState): RollingState {
  let st: RollingState = from && from.t <= t ? from : { t: 0, s: s0, v: 0 };
  while (st.t + STEP / 2 < t) st = stepRolling(st, spec, drive, path, sMax);
  return st;
}

/** A Pere Marquette-class Berkshire with tender: about 370 t, 308 kN with booster, about 2.6 MW. */
export const BERKSHIRE_ROLLING: RollingSpec = { mass: 370_000, tractiveEffort: 308_000, power: 2_600_000, davis: [5_500, 70, 14], brakeForce: 250_000 };

/** A GWR Hall-class 4-6-0 with tender: about 123 t, 120 kN, about 1.2 MW. */
export const HALL_ROLLING: RollingSpec = { mass: 123_000, tractiveEffort: 120_000, power: 1_200_000, davis: [2_000, 30, 9], brakeForce: 90_000 };
