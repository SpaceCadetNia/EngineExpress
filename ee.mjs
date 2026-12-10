#!/usr/bin/env node
// Entry point for the ee command. Plain JavaScript on purpose: it runs on any Node version, checks that
// this one can run TypeScript directly, then hands over to the CLI in packages/tooling/cli.
//
//   node ee.mjs <command> [options]      (node ee.mjs help for the list)

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 18)) {
  console.error(`EngineExpress needs Node 22.18 or newer; this is Node ${process.versions.node}.
Node 22.18 is the first 22.x that runs TypeScript files directly, which is how the repo avoids a build step.

Upgrade, for example:
  nvm install          (reads .nvmrc)       or   fnm install
  brew upgrade node    (Homebrew)           or   download from https://nodejs.org`);
  process.exit(1);
}

const cli = fileURLToPath(new URL('./packages/tooling/cli/src/main.ts', import.meta.url));
const run = spawnSync(process.execPath, [cli, ...process.argv.slice(2)], { stdio: 'inherit' });
process.exit(run.status ?? 1);
