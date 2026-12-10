// Source-only mirror. Never follows symlinks, copies dependencies/references, deletes files, or touches Git metadata.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const EXCLUDED = new Set(['.git', 'node_modules', 'reference', 'refs', '.cache', 'out', '.renders', 'tmp', '.venv', 'venv', '__pycache__', '.DS_Store']);
const excluded = (name: string) => EXCLUDED.has(name) || name === '.env' || (name.startsWith('.env.') && name !== '.env.example');
export function shareFiles(root: string): string[] {
  const files: string[] = [];
  const walk = (dir: string, prefix = '') => {
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      if (excluded(item.name)) continue;
      const rel = path.join(prefix, item.name);
      if (item.isSymbolicLink()) throw new Error(`Source symlink cannot be shared: ${rel}`);
      if (item.isDirectory()) walk(path.join(dir, item.name), rel);
      else if (item.isFile()) files.push(rel);
    }
  };
  walk(root);
  return files.sort();
}
const hash = (file: string) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

export function mirrorSource(source: string, target: string, mode: 'copy' | 'check' | 'dry-run' = 'copy') {
  source = fs.realpathSync(source);
  target = path.resolve(target);
  if (fs.existsSync(target) && fs.realpathSync(target) !== target) throw new Error('Mirror target must not resolve through a symlink');
  if (source === target || target.startsWith(source + path.sep) || source.startsWith(target + path.sep)) throw new Error('Mirror source and target must be separate directories');
  const files = shareFiles(source);
  let copied = 0, unchanged = 0, bytes = 0;
  const mismatches: string[] = [];
  for (const rel of files) {
    const from = path.join(source, rel), to = path.join(target, rel);
    // Check every existing component before writing so a destination symlink cannot redirect a copy.
    let component = target;
    for (const name of rel.split(path.sep)) {
      component = path.join(component, name);
      let stat: fs.Stats | undefined;
      try { stat = fs.lstatSync(component); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
      if (stat?.isSymbolicLink()) throw new Error(`Destination symlink cannot be overwritten: ${rel}`);
    }
    bytes += fs.statSync(from).size;
    if (fs.existsSync(to) && fs.statSync(to).isFile() && hash(from) === hash(to)
      && (fs.statSync(from).mode & 0o777) === (fs.statSync(to).mode & 0o777)) { unchanged++; continue; }
    mismatches.push(rel);
    if (mode === 'copy') {
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(from, to);
      fs.chmodSync(to, fs.statSync(from).mode & 0o777);
      copied++;
    }
  }
  return { files: files.length, bytes, copied, unchanged, mismatches };
}
