import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkNoise2D, createNoise2D, getNoise2D, listNoise2D, DEFAULT_NOISE2D } from '@ee/noise';

for (const impl of listNoise2D()) {
  test(`${impl.id}@${impl.version} conforms to ${impl.contract}`, () => {
    const report = checkNoise2D(impl);
    const failed = report.checks.filter((c) => !c.pass);
    assert.equal(failed.length, 0, JSON.stringify(failed, null, 2));
  });
}

test('registry', () => {
  assert.equal(getNoise2D().id, DEFAULT_NOISE2D);
  assert.throws(() => getNoise2D('noise2d.nope'), /unknown implementation/);
  assert.equal(createNoise2D(5).sample(1.5, 2.5), createNoise2D(5).sample(1.5, 2.5));
});
