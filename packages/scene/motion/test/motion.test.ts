import { test } from 'node:test';
import assert from 'node:assert/strict';
import { transformPoint } from '@ee/math';
import { BERKSHIRE_ROLLING, PathSampler, consistLength, poseConsist, rollTo, type DriverSpec, type VehicleGeometry } from '@ee/motion';

// a gentle curve, radius 300 m, rising 1 in 100
const R = 300;
const curve = new PathSampler(Array.from({ length: 201 }, (_, i) => {
  const a = (i / 200) * 1.2;
  return [R - R * Math.cos(a), (R * a) / 100, R * Math.sin(a)] as [number, number, number];
}));
const engine: VehicleGeometry = { front: 0.6, rear: -15.55, pivots: [-4.16, -9.19], gap: 0 };
const tender: VehicleGeometry = { front: 0, rear: -12.6, pivots: [-2.55, -9.25], gap: 0.1 };

test('every pivot of every vehicle sits on the path, on a curve and a grade', () => {
  const poses = poseConsist(curve, [engine, tender], 200);
  for (const [i, v] of [engine, tender].entries()) {
    for (const z of v.pivots) {
      const p = transformPoint(poses[i]!, 0, 0, z);
      // distance from the path: nearest of many samples
      let best = Infinity;
      for (let s = 0; s <= curve.length; s += 0.05) { const q = curve.at(s); best = Math.min(best, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])); }
      assert.ok(best < 0.05, `vehicle ${i} pivot ${z} is ${best.toFixed(3)} m off the rails`);
    }
  }
});

test('couplings meet: the tender front sits a gap behind the engine rear', () => {
  const [pe, pt] = poseConsist(curve, [engine, tender], 150);
  const a = transformPoint(pe!, 0, 0.9, engine.rear);
  const b = transformPoint(pt!, 0, 0.9, tender.front);
  const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  assert.ok(Math.abs(d - 0.1) < 0.05, `coupling gap ${d.toFixed(3)} m`);
  assert.ok(Math.abs(consistLength([engine, tender]) - (16.15 + 0.1 + 12.6)) < 1e-9);
});

test('rolling: accelerates to the target speed, holds it, stops before the end', () => {
  const straight = new PathSampler([[0, 0, 0], [0, 0, 3000]]);
  const drive: DriverSpec = { targetSpeed: 15, throttle: 1, startDelay: 2, stopMargin: 30 };
  const early = rollTo(1.5, 100, BERKSHIRE_ROLLING, drive, straight, 3000);
  assert.equal(early.s, 100, 'waits at rest during the start delay');
  const at40 = rollTo(40, 100, BERKSHIRE_ROLLING, drive, straight, 3000);
  assert.ok(Math.abs(at40.v - 15) < 1, `speed at 40 s ${at40.v.toFixed(2)} m/s`);
  const end = rollTo(400, 100, BERKSHIRE_ROLLING, drive, straight, 3000);
  assert.equal(end.v, 0);
  assert.ok(end.s <= 3000 - 30 + 0.5 && end.s > 2900, `stopped at ${end.s.toFixed(1)} m`);
  // same answer whether simulated in one go or continued from an earlier state
  const mid = rollTo(25, 100, BERKSHIRE_ROLLING, drive, straight, 3000);
  const cont = rollTo(40, 100, BERKSHIRE_ROLLING, drive, straight, 3000, mid);
  assert.equal(cont.s, at40.s);
});

test('rolling: a steep grade slows a loaded train', () => {
  const hill = new PathSampler([[0, 0, 0], [0, 60, 2000]]); // 3 percent
  const flat = new PathSampler([[0, 0, 0], [0, 0, 2000]]);
  const drive: DriverSpec = { targetSpeed: 30, throttle: 1, startDelay: 0, stopMargin: 10 };
  assert.ok(rollTo(60, 0, BERKSHIRE_ROLLING, drive, hill, 2000).v < rollTo(60, 0, BERKSHIRE_ROLLING, drive, flat, 2000).v);
});
