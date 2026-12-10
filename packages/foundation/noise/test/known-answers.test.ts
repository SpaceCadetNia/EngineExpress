// Frozen outputs per implementation version. An implementation's output may only change with a major
// version bump of that implementation (registered under the new version; old recipes pin the old one).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getNoise2D } from '@ee/noise';

const KNOWN: Record<string, [string, number]> = {
  'noise2d.value': ['1.0.0', 0.31973355333320796],
  'noise2d.perlin': ['1.0.0', 0.5616409805248124],
  'noise2d.simplex': ['1.0.0', -0.32393858523333174],
};

for (const [id, [version, value]] of Object.entries(KNOWN)) {
  test(`${id}@${version} known answer`, () => {
    const impl = getNoise2D(id);
    assert.equal(impl.version, version);
    assert.equal(impl.create(7).sample(1.25, -3.5), value);
  });
}
