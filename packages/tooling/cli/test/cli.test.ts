import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { validate } from '../src/schema.ts';
import { importsOf, stripComments } from '../src/gates.ts';

test('schema validator: types, required, enums, patterns, refs, oneOf', () => {
  const schema = {
    type: 'object',
    required: ['id', 'kind'],
    additionalProperties: false,
    properties: {
      id: { type: 'string', pattern: '^T-\\d{4}$' },
      kind: { enum: ['a', 'b'] },
      n: { type: 'integer', minimum: 0 },
      node: { $ref: '#/$defs/node' },
    },
    $defs: {
      node: { oneOf: [{ type: 'number' }, { type: 'object', required: ['child'], properties: { child: { $ref: '#/$defs/node' } } }] },
    },
  };
  assert.deepEqual(validate(schema, { id: 'T-0001', kind: 'a', n: 2, node: { child: { child: 3 } } }), []);
  const errors = validate(schema, { id: 'T-1', kind: 'c', n: 1.5, extra: true, node: 'x' }).map((e) => e.path + ' ' + e.message);
  assert.ok(errors.some((e) => e.includes('$.id must match')));
  assert.ok(errors.some((e) => e.includes('$.kind must be one of')));
  assert.ok(errors.some((e) => e.includes('$.n must be integer')));
  assert.ok(errors.some((e) => e.includes('unexpected property "extra"')));
  assert.ok(errors.some((e) => e.startsWith('$.node matches none')));
  assert.ok(validate(schema, { kind: 'a' }).some((e) => e.message.includes('missing required "id"')));
});

test('import scanner ignores comments and finds every form', () => {
  const src = fs.readFileSync(new URL('./fixtures/imports.txt', import.meta.url), 'utf8');
  assert.deepEqual(importsOf(src), ['@ee/random', './b.ts', './c.ts', './side-effect.ts', 'node:fs']);
  assert.ok(stripComments(src).includes('https://example.com/path'));
});

test('field-spec schema accepts real specs and rejects malformed ones', () => {
  const schema = JSON.parse(fs.readFileSync(new URL('../../../../schemas/field-spec.schema.json', import.meta.url), 'utf8'));
  const terrain = {
    op: 'add',
    inputs: [
      { op: 'remap', from: [-1, 1], to: [0, 80], source: { op: 'fbm', octaves: 6, seed: 3, source: { op: 'frequency', value: 0.003, source: { op: 'noise', seed: 3 } } } },
      { op: 'scale', by: 120, source: { op: 'ridged', octaves: 4, source: { op: 'warp', amount: 40, by: [{ op: 'noise', seed: 4 }, { op: 'noise', seed: 5 }], source: { op: 'frequency', value: 0.001, source: { op: 'noise', seed: 6, impl: 'noise2d.perlin' } } } } },
    ],
  };
  assert.deepEqual(validate(schema, terrain), []);
  assert.notDeepEqual(validate(schema, { op: 'fbm', source: { op: 'noise', seed: 1 } }), []); // octaves missing
  assert.notDeepEqual(validate(schema, { op: 'noise', seed: -1 }), []);
  assert.notDeepEqual(validate(schema, { op: 'blur', source: { op: 'constant', value: 1 } }), []);
});

import { validateRenderOptions, type RenderOptions } from '../src/render.ts';
test('render validation rejects invalid dimensions, adapter and timeouts before starting a browser', () => {
  const opts: RenderOptions = { scene: 'scenes/pastoral-dale.scene.json', width: 1280, height: 800, name: 'test', outDir: 'out', adapter: 'software', timeoutSec: 60 };
  assert.doesNotThrow(() => validateRenderOptions(opts));
  for (const width of [0, -1, NaN, 2.5, 8193]) assert.throws(() => validateRenderOptions({ ...opts, width }), /size/);
  assert.throws(() => validateRenderOptions({ ...opts, adapter: 'bogus' as never }), /adapter/);
  assert.throws(() => validateRenderOptions({ ...opts, timeoutSec: Infinity }), /timeout/);
});

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderSuite } from '../src/render-suite.ts';
test('a failing render suite replaces stale success and preserves completed shot evidence', async () => {
  const root = fileURLToPath(new URL('../../../../', import.meta.url));
  fs.mkdirSync(path.join(root, '.cache'), { recursive: true });
  const outDir = fs.mkdtempSync(path.join(root, '.cache', 'suite-test-'));
  const manifest = path.join(outDir, 'test-suite.json');
  fs.writeFileSync(manifest, '{"status":"done"}');
  let calls = 0;
  await assert.rejects(renderSuite(root, [], { scene: 'scenes/pastoral-dale.scene.json', width: 640, height: 400, name: 'test', outDir, adapter: 'software', timeoutSec: 60 }, async (_root, _pkgs, opts) => {
    if (++calls === 4) {
      assert.equal(opts.season, 0.25 - 15 / 160, 'motion time is compensated to capture spring');
      throw new Error('device lost');
    }
    return { png: opts.name + '.png', json: opts.name + '.json', report: { pixels: { min: 10, max: 200 }, season: { phase: 0.5 } } };
  }), /device lost/);
  const result = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  assert.equal(result.status, 'error');
  assert.equal(result.shots.length, 3);
  assert.equal(result.error, 'device lost');
});

import { gateManifests } from '../src/gates.ts';
import { loadPackages } from '../src/workspace.ts';
test('manifest gates permit legacy and candidate versions but reject identical id/version duplicates', () => {
  const root = fileURLToPath(new URL('../../../../', import.meta.url));
  const packages = loadPackages(root);
  assert.ok(gateManifests(root, packages).pass);
  const vegetation = packages.find(p => p.manifest.id === '@ee/vegetation')!;
  vegetation.manifest.implementations.push({ ...vegetation.manifest.implementations[0]! });
  assert.ok(gateManifests(root, packages).problems.some(p => p.message.includes('is also declared')));
});
