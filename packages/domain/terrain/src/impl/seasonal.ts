// surface.seasonal: Pennine valley ground through the year, as four season keys per point.
//
//   midwinter  lying snow (as surface.snow) or hoar frost on short grass, by `winter`
//   spring     fresh green pasture, darker rough ground, bluebell drifts where `bluebells` allows
//   summer     deep green pasture, some fields cut to hay, buttercup and clover specks
//   autumn     pasture stays green but tired; rough ground and banks go to golden grass and bracken
//
// Which ground is pasture and which is rough comes from a broad noise and the slope: steep banks and
// lineside are rough. Everything is data, so a scene can move the balance without code.

import { smoothstep } from '@ee/math';
import { createNoise2D } from '@ee/noise';
import { deriveSeed } from '@ee/random';
import { srgb } from '@ee/material';
import { TERRAIN_SURFACE_CONTRACT, type SeasonColors, type TerrainSurface, type TerrainSurfaceImplementation, type Vec3 } from '../contract.ts';
import { snowSurface } from './snow.ts';

export interface SeasonalParams {
  seed: number;
  /** How winter looks: 'snow' (lying snow) or 'frost' (white hoar frost on grass). */
  winter: 'snow' | 'frost';
  /** Snow coverage when winter is 'snow', 0..1. */
  snowCoverage: number;
  /** Share of the ground that is rough grass and bracken rather than pasture, 0..1. */
  rough: number;
  /** How much of the rough ground carries bluebells in spring, 0..1. */
  bluebells: number;
  /** Share of pasture cut for hay by summer, 0..1. */
  hay: number;
}

export const DEFAULT_SEASONAL: SeasonalParams = { seed: 1, winter: 'frost', snowCoverage: 0.85, rough: 0.4, bluebells: 0.6, hay: 0.25 };

const C = {
  frost: srgb('#bcc6bf'), frostShade: srgb('#9eaaa8'), frostGrass: srgb('#88906a'),
  springPasture: srgb('#79a443'), springPasture2: srgb('#5f8f36'), springRough: srgb('#6b7a3a'), bluebell: srgb('#6c5cb4'), bluebellLeaf: srgb('#3f6a2c'),
  summerPasture: srgb('#4f7f2c'), summerPasture2: srgb('#3f6c25'), summerRough: srgb('#5c6f2e'), hay: srgb('#bba566'), buttercup: srgb('#d9c43a'),
  autumnPasture: srgb('#66803a'), autumnPasture2: srgb('#56702f'), golden: srgb('#b39250'), golden2: srgb('#c4a462'), bracken: srgb('#8c5c34'),
  earth: srgb('#4a4036'),
};

function mix(a: Vec3, b: Vec3, t: number): Vec3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function seasonalSurface(p: SeasonalParams): TerrainSurface {
  const fields = createNoise2D(deriveSeed(p.seed, 'fields'));
  const patch = createNoise2D(deriveSeed(p.seed, 'patch'));
  const fine = createNoise2D(deriveSeed(p.seed, 'fine'));
  const speck = createNoise2D(deriveSeed(p.seed, 'speck'));
  const hayN = createNoise2D(deriveSeed(p.seed, 'hay'));
  const snow = snowSurface({ seed: p.seed, coverage: p.snowCoverage, tufts: 0.35, holdSlope: 0.72 });

  const seasonsAt = (x: number, z: number, h: number, n: Vec3): SeasonColors => {
    const f = fine.sample(x / 1.7, z / 1.7) * 0.5 + 0.5;
    const steep = 1 - smoothstep(0.82, 0.95, n[1]);
    // rough ground: broad patches plus steep banks
    const roughPatch = smoothstep(0.55 - p.rough * 0.5, 0.75 - p.rough * 0.5, fields.sample(x / 150, z / 150) * 0.5 + 0.5);
    const rough = Math.min(1, roughPatch + steep);
    const pasture = 1 - rough;
    const bare = smoothstep(0.55, 0.35, n[1]);

    // winter
    let winter: Vec3;
    if (p.winter === 'snow') winter = snow.colorAt(x, z, h, n);
    else {
      const grassThrough = smoothstep(0.25, 0.8, patch.sample(x / 5, z / 5) * 0.5 + 0.5) * 0.55 + rough * 0.35;
      winter = mix(mix(C.frostShade, C.frost, 0.5 + 0.5 * n[1]), C.frostGrass, grassThrough * (0.6 + 0.4 * f));
    }

    // spring
    let spring = mix(mix(C.springPasture2, C.springPasture, f), C.springRough, rough * 0.8);
    // bluebell drifts read as a violet haze over dark leaves, never as solid blue
    const bb = smoothstep(0.6, 0.85, patch.sample(x / 11, z / 11) * 0.5 + 0.5) * roughPatch * (1 - steep) * p.bluebells;
    spring = mix(spring, mix(C.bluebellLeaf, C.bluebell, 0.35 + 0.3 * smoothstep(0.3, 0.7, speck.sample(x / 0.9, z / 0.9) * 0.5 + 0.5)), bb * 0.55);

    // summer
    let summer = mix(mix(C.summerPasture2, C.summerPasture, f), C.summerRough, rough * 0.8);
    const hayField = smoothstep(1 - p.hay - 0.03, 1 - p.hay + 0.03, hayN.sample(x / 55, z / 55) * 0.5 + 0.5) * pasture;
    summer = mix(summer, mix(C.hay, C.summerPasture, 0.15 * f), hayField);
    summer = mix(summer, C.buttercup, smoothstep(0.78, 0.92, speck.sample(x / 1.3, z / 1.3) * 0.5 + 0.5) * pasture * (1 - hayField) * 0.6);

    // autumn
    let autumn = mix(C.autumnPasture2, C.autumnPasture, f);
    const golden = mix(C.golden, C.golden2, f);
    const brackenAmt = smoothstep(0.5, 0.75, patch.sample(x / 9, z / 9) * 0.5 + 0.5) * rough;
    autumn = mix(autumn, mix(golden, C.bracken, brackenAmt * 0.6), rough);

    const earthy = (c: Vec3) => mix(c, C.earth, bare * 0.7);
    return [winter, earthy(spring), earthy(summer), earthy(autumn)];
  };
  return {
    colorAt: (x, z, h, n) => seasonsAt(x, z, h, n)[0],
    seasonsAt,
  };
}

export const seasonal: TerrainSurfaceImplementation<SeasonalParams> = {
  id: 'surface.seasonal',
  version: '1.0.0',
  contract: TERRAIN_SURFACE_CONTRACT.id,
  description: 'Valley pasture and rough ground through the year: frost or snow, spring green with bluebells, summer hay and buttercups, autumn golden grass and bracken.',
  create: (params) => seasonalSurface({ ...DEFAULT_SEASONAL, ...params }),
  example: () => seasonalSurface(DEFAULT_SEASONAL),
};
