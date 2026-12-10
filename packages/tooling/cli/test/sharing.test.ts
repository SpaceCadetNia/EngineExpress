import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildWeb } from '../src/web.ts';
import { findRoot, loadPackages, walkFiles } from '../src/workspace.ts';
import { importsOf } from '../src/gates.ts';
import { mirrorSource, shareFiles } from '../src/share.ts';

const root = findRoot(path.dirname(fileURLToPath(import.meta.url)));
const fixture = () => { fs.mkdirSync(path.join(root, 'out'), { recursive: true }); return fs.mkdtempSync(path.join(root, 'out', 'sharing-test-')); };

test('static build defaults to pastoral and every browser/worker import resolves below a hosting prefix', () => {
  const dir = fixture();
  try {
    const site = path.join(dir, 'site');
    buildWeb(root, loadPackages(root), site, { defaultScene: 'scenes/pastoral-dale.scene.json', title: 'EngineExpress <demo>' });
    const html = fs.readFileSync(path.join(site, 'index.html'), 'utf8');
    assert.ok(html.includes('ee-default-scene') && html.includes('scenes/pastoral-dale.scene.json'));
    assert.ok(html.includes('EngineExpress &lt;demo&gt;'));
    const map = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)![1]!);
    const prefix = 'https://example.test/EngineExpress/';
    for (const url of Object.values(map.imports) as string[]) assert.ok(new URL(url, prefix).href.startsWith(prefix));
    for (const rel of walkFiles(site, new Set()).filter(file => file.endsWith('.js'))) {
      for (const spec of importsOf(fs.readFileSync(path.join(site, rel), 'utf8'))) {
        assert.ok(spec.startsWith('.'), `${rel} has a non-relative browser import: ${spec}`);
        const url = new URL(spec, prefix + rel.split(path.sep).join('/'));
        assert.ok(url.href.startsWith(prefix));
        assert.ok(fs.existsSync(path.join(site, decodeURIComponent(url.pathname.slice('/EngineExpress/'.length)))));
      }
    }
    assert.ok(fs.existsSync(path.join(site, 'packages/tooling/bench/src/scene-worker.js')));
    assert.ok(!fs.existsSync(path.join(site, 'reference')));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('source mirror excludes references and local artifacts, preserves Git metadata and verifies hashes', () => {
  const dir = fixture();
  try {
    const source = path.join(dir, 'source'), target = path.join(dir, 'target');
    fs.mkdirSync(source); fs.mkdirSync(path.join(target, '.git'), { recursive: true });
    fs.writeFileSync(path.join(target, '.git', 'HEAD'), 'preserve this');
    fs.writeFileSync(path.join(source, 'LICENSE'), 'MIT');
    fs.writeFileSync(path.join(source, 'launch.sh'), '#!/bin/sh\n'); fs.chmodSync(path.join(source, 'launch.sh'), 0o755);
    for (const name of ['reference', 'node_modules', 'out', '.cache', '.git']) {
      fs.mkdirSync(path.join(source, name)); fs.writeFileSync(path.join(source, name, 'excluded.txt'), 'local');
    }
    fs.writeFileSync(path.join(source, '.env'), 'local');
    assert.deepEqual(shareFiles(source), ['LICENSE', 'launch.sh']);
    assert.equal(mirrorSource(source, target, 'dry-run').copied, 0);
    assert.ok(!fs.existsSync(path.join(target, 'LICENSE')));
    assert.equal(mirrorSource(source, target).copied, 2);
    assert.equal(mirrorSource(source, target, 'check').mismatches.length, 0);
    assert.equal(fs.readFileSync(path.join(target, '.git', 'HEAD'), 'utf8'), 'preserve this');
    assert.equal(fs.statSync(path.join(target, 'launch.sh')).mode & 0o777, 0o755);
    assert.ok(!fs.existsSync(path.join(target, 'reference')));
    fs.rmSync(path.join(target, 'LICENSE')); fs.symlinkSync('missing-license', path.join(target, 'LICENSE'));
    assert.throws(() => mirrorSource(source, target), /symlink/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
