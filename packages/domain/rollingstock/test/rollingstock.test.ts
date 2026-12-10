import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAsset, resolveParams, restMeshes } from '@ee/asset';
import { bounds, mergeMeshes } from '@ee/mesh';
import { berkshire284, steamLoco460, tender6w, tenderTrucks, wheel } from '@ee/rollingstock';

for (const asset of [wheel, steamLoco460, tender6w, berkshire284, tenderTrucks]) {
  test(`${asset.id} passes asset conformance`, () => {
    const r = checkAsset(asset);
    assert.ok(r.pass, JSON.stringify(r.checks.filter((c) => !c.pass)));
  });
}

test('the 4-6-0 stands on the rails with Hall-like overall dimensions', () => {
  const out = steamLoco460.build({ seed: 1, params: resolveParams(steamLoco460) });
  const b = bounds(mergeMeshes(restMeshes(out)));
  assert.ok(Math.abs(b.min[1]) < 0.05, `lowest point ${b.min[1].toFixed(3)} m (wheel flanges just below rail head)`);
  assert.ok(b.max[1] > 3.9 && b.max[1] < 4.2, `height ${b.max[1].toFixed(2)} m (chimney top about 13 ft 4 in)`);
  assert.ok(b.max[2] - b.min[2] > 12 && b.max[2] - b.min[2] < 12.8, `length ${(b.max[2] - b.min[2]).toFixed(2)} m`);
  assert.ok(b.max[0] - b.min[0] < 2.95, `width ${(b.max[0] - b.min[0]).toFixed(2)} m within the loading gauge`);
  assert.deepEqual(out.anchors?.rear, [0, 1.04, -11.75]);
});

test('the 2-8-4 has Berkshire proportions (NKP/PM Lima class: 15 ft high, ~55 ft over couplers)', () => {
  const out = berkshire284.build({ seed: 1, params: resolveParams(berkshire284) });
  const b = bounds(mergeMeshes(restMeshes(out)));
  assert.ok(Math.abs(b.min[1]) < 0.05, `lowest point ${b.min[1].toFixed(3)} m`);
  assert.ok(b.max[1] > 4.55 && b.max[1] < 4.8, `height ${b.max[1].toFixed(2)} m`);
  assert.ok(b.max[2] - b.min[2] > 16.8 && b.max[2] - b.min[2] < 18.2, `length ${(b.max[2] - b.min[2]).toFixed(2)} m`);
  assert.ok(b.max[0] - b.min[0] < 3.4, `width ${(b.max[0] - b.min[0]).toFixed(2)} m`);
  // four coupled wheelsets, a leading and two trailing wheelsets, rods both sides
  const names = out.parts!.map((p) => p.name);
  assert.equal(names.filter((n) => n.startsWith('driver.')).length, 4);
  assert.ok(names.includes('leading') && names.includes('trailing.1') && names.includes('connecting-rod.right'));
});
