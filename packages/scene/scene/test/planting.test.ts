import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canopyField, coverCandidates, plantingSeed } from '../src/planting.ts';

test('canopy has a connected edge gradient tied to occupied trees', () => {
  const f = canopyField(); assert.equal(f.sample(0, 0).cover, 0);
  f.add(0, 0, 5); assert.equal(f.sample(0, 0).cover, 1);
  assert.ok(f.sample(4, 0).edge > 0.8);
  assert.equal(f.sample(10, 0).cover, 0);
  f.add(10, 0, 5); assert.ok(f.sample(5, 0).cover > 0);
});

test('cover traverses every cell once and retains world-anchored roots across regions', () => {
  const a = coverCandidates([0, 0, 20, 20], 2.5, 7), b = coverCandidates([0, 0, 40, 40], 2.5, 7);
  const points = Array.from({ length: a.length }, (_, i) => a.at(i));
  assert.equal(new Set(points.map(p => p.join(','))).size, 64);
  const large = new Set(Array.from({ length: b.length }, (_, i) => b.at(i).join(',')));
  assert.ok(points.every(p => large.has(p.join(','))));
  assert.deepEqual(a.at(0), coverCandidates([0, 0, 20, 20], 2.5, 7).at(0));
  assert.notDeepEqual(a.at(0), coverCandidates([0, 0, 20, 20], 2.5, 8).at(0));
  assert.throws(() => coverCandidates([0, 0, 20, 20], 0, 7));
  assert.notEqual(plantingSeed(10, 1), plantingSeed(10, 2));
});

import { createTrainMapTracker, poseTrains, type SceneSpec, type SceneData, type TrainData } from '@ee/scene';
import { PathSampler, BERKSHIRE_ROLLING } from '@ee/motion';
test('lightweight map positions agree with rolling train fronts, including restart', () => {
  const path: [number, number, number][] = [[0, 0, -300], [30, 3, 0], [0, 0, 300]];
  const spec: SceneSpec = {
    id: 'scene.map-test', version: '1.0.0', environment: { model: 'atmosphere.analytic', sunPath: 'summer-north', weather: 'clear', hour: 12 },
    terrain: { size: 800, resolution: 4, field: { op: 'constant', value: 0 }, surface: { impl: 'surface.snow', params: {} } },
    camera: { position: [0, 10, 0], target: [0, 0, 0], fov: 50 },
    objects: [{ name: 'train', use: 'recipe.test', at: { path: 'main', distance: 60 }, motion: { model: 'rolling', preset: 'berkshire', targetSpeed: 15, startDelay: 1 } }],
  };
  const train: TrainData = { name: 'train', path, start: 60, vehicles: [], motion: { rolling: BERKSHIRE_ROLLING, drive: { targetSpeed: 15, throttle: 1, startDelay: 1, stopMargin: 20 } } };
  const scene = { trains: [train], instances: [] } as unknown as SceneData;
  const tracker = createTrainMapTracker(spec, { main: path }), sampler = new PathSampler(path);
  for (const time of [0, 15, 30, 0]) {
    const state = poseTrains(scene, time)[0]!, marker = tracker(time)[0]!, point = sampler.at(state.s);
    assert.ok(Math.abs(marker.x - point[0]) < 1e-7 && Math.abs(marker.z - point[2]) < 1e-7);
    assert.equal(marker.speed, state.v);
  }
});
