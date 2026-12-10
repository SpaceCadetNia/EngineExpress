import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mirrorSource } from '../packages/tooling/cli/src/share.ts';

const args = process.argv.slice(2);
const target = args.find(arg => !arg.startsWith('--'));
if (!target || args.some(arg => arg.startsWith('--') && !['--check', '--dry-run'].includes(arg))) {
  console.error('Usage: node scripts/mirror-source.mjs <destination> [--check | --dry-run]');
  process.exit(1);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mode = args.includes('--check') ? 'check' : args.includes('--dry-run') ? 'dry-run' : 'copy';
const result = mirrorSource(root, target, mode);
console.log(JSON.stringify({ destination: path.resolve(target), mode, ...result }, null, 2));
if (mode === 'check' && result.mismatches.length) process.exitCode = 1;
