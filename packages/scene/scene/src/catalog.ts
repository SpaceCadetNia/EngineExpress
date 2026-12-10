// The asset catalog interface. A scene or recipe names assets by id and a version range; a catalog
// answers with the matching descriptor. Which assets exist is decided by whoever builds the catalog
// (see @ee/catalog), so this package stays free of any particular domain.

import type { AssetDescriptor } from '@ee/asset';
import type { AtmosphereModel } from '@ee/atmosphere';
import type { AnyTerrainSurface } from '@ee/terrain';

export interface Catalog {
  /** The newest asset with this id whose version satisfies `range` ("*", "1.2.3", "^1", "^1.2"). */
  asset(id: string, range?: string): AssetDescriptor;
  assets(): AssetDescriptor[];
  atmosphere(id: string): AtmosphereModel;
  surface(id: string): AnyTerrainSurface;
}

function parse(v: string): [number, number, number] {
  const m = /^(\d+)(?:\.(\d+))?(?:\.(\d+))?$/.exec(v);
  if (!m) throw new Error(`bad version "${v}"`);
  return [Number(m[1]), Number(m[2] ?? 0), Number(m[3] ?? 0)];
}

/** Minimal semver ranges: "*", exact "1.2.3", caret "^1", "^1.2", "^1.2.3". */
export function satisfies(version: string, range = '*'): boolean {
  if (range === '*' || range === '') return true;
  const v = parse(version);
  if (range.startsWith('^')) {
    const r = parse(range.slice(1));
    if (v[0] !== r[0]) return false;
    if (v[1] !== r[1]) return v[1] > r[1];
    return v[2] >= r[2];
  }
  const r = parse(range);
  return v[0] === r[0] && v[1] === r[1] && v[2] === r[2];
}

function newer(a: string, b: string): number {
  const x = parse(a), y = parse(b);
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

export function createCatalog(parts: {
  assets: AssetDescriptor[];
  atmospheres: AtmosphereModel[];
  surfaces: AnyTerrainSurface[];
}): Catalog {
  const byId = new Map<string, AssetDescriptor[]>();
  for (const a of parts.assets) byId.set(a.id, [...(byId.get(a.id) ?? []), a].sort((x, y) => newer(y.version, x.version)));
  return {
    asset(id, range = '*') {
      const found = (byId.get(id) ?? []).find((a) => satisfies(a.version, range));
      if (!found) throw new Error(`catalog: no asset ${id} matching ${range} (have: ${(byId.get(id) ?? []).map((a) => a.version).join(', ') || 'none'})`);
      return found;
    },
    assets: () => [...byId.values()].flat(),
    atmosphere(id) {
      const m = parts.atmospheres.find((x) => x.id === id);
      if (!m) throw new Error(`catalog: no atmosphere model ${id}`);
      return m;
    },
    surface(id) {
      const s = parts.surfaces.find((x) => x.id === id);
      if (!s) throw new Error(`catalog: no terrain surface ${id}`);
      return s;
    },
  };
}
