import { test } from 'node:test';
import assert from 'node:assert/strict';
import { siteResource } from '../src/site-url.ts';

test('scene and recipe requests stay inside repository and nested hosting prefixes', () => {
  for (const prefix of ['/', '/EngineExpress/', '/nested/demo/']) {
    const base = 'https://example.test' + prefix;
    assert.equal(siteResource('/scenes/pastoral-dale.scene.json', base + '?season=0'), base + 'scenes/pastoral-dale.scene.json');
    assert.equal(siteResource('/recipes/pere-marquette-1225.lock.json', base + 'index.html'), base + 'recipes/pere-marquette-1225.lock.json');
  }
});
