// Sun paths and weather as data. Scenes refer to them by name or give their own values.

import type { SunPath, Weather } from './contract.ts';

export const SUN_PATHS: Record<string, SunPath> = {
  /** Midwinter, northern England: a short, low day. */
  'winter-north': { sunrise: 8.3, sunset: 15.6, noonElevationDeg: 13, noonAzimuthDeg: 180 },
  /** Midsummer, northern England. */
  'summer-north': { sunrise: 4.7, sunset: 21.7, noonElevationDeg: 60, noonAzimuthDeg: 180 },
  equinox: { sunrise: 6, sunset: 18, noonElevationDeg: 38, noonAzimuthDeg: 180 },
};

export const WEATHER: Record<string, Weather> = {
  clear: { cloudCover: 0, visibility: 30000, overcastTint: '#c8ccd2', groundAlbedo: 0.2 },
  hazy: { cloudCover: 0.2, visibility: 6000, overcastTint: '#c8ccd2', groundAlbedo: 0.2 },
  overcast: { cloudCover: 0.9, visibility: 4000, overcastTint: '#b9bec6', groundAlbedo: 0.2 },
  /** Grey-white sky after snowfall, flat light, distance going milky. */
  'snow-overcast': { cloudCover: 0.95, visibility: 900, overcastTint: '#d9dce2', groundAlbedo: 0.85 },
};

// ------------------------------------------------------------------------------------------ seasons

/** Northern-England weather that fits each season key: midwinter, spring, summer, autumn. */
export const SEASON_WEATHER: Record<string, [Weather, Weather, Weather, Weather]> = {
  /** Frost and low winter sun, a fresh spring morning, summer haze, a golden autumn. */
  'clear-year': [
    { cloudCover: 0.15, visibility: 5000, overcastTint: '#d4d8de', groundAlbedo: 0.55 },
    { cloudCover: 0.25, visibility: 14000, overcastTint: '#c8ccd2', groundAlbedo: 0.2 },
    { cloudCover: 0.2, visibility: 9000, overcastTint: '#c8ccd2', groundAlbedo: 0.18 },
    { cloudCover: 0.3, visibility: 5500, overcastTint: '#cfc8bc', groundAlbedo: 0.22 },
  ],
  /** Lying snow under grey skies in winter, otherwise as clear-year. */
  'snowy-year': [
    { cloudCover: 0.9, visibility: 1200, overcastTint: '#d9dce2', groundAlbedo: 0.85 },
    { cloudCover: 0.25, visibility: 14000, overcastTint: '#c8ccd2', groundAlbedo: 0.2 },
    { cloudCover: 0.2, visibility: 9000, overcastTint: '#c8ccd2', groundAlbedo: 0.18 },
    { cloudCover: 0.3, visibility: 5500, overcastTint: '#cfc8bc', groundAlbedo: 0.22 },
  ],
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);

function hexToRgb(h: string): [number, number, number] {
  const n = parseInt(h.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHex(c: [number, number, number]): string {
  return '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
}

/**
 * The key pair and blend at a year phase (0 midwinter, .25 spring, .5 summer, .75 autumn), with the
 * same hold-then-blend timing the renderers use for season keys: each key holds, then eases into the next.
 */
export function seasonBlend(phase: number): { from: number; to: number; t: number } {
  const p = (((phase % 1) + 1) % 1) * 4;
  const from = Math.floor(p) % 4;
  const f = p - Math.floor(p);
  const t = f <= 0.2 ? 0 : f >= 0.8 ? 1 : smooth((f - 0.2) / 0.6);
  return { from, to: (from + 1) % 4, t };
}

/** Name of the season nearest a phase. */
export function seasonName(phase: number): 'winter' | 'spring' | 'summer' | 'autumn' {
  const k = Math.round((((phase % 1) + 1) % 1) * 4) % 4;
  return (['winter', 'spring', 'summer', 'autumn'] as const)[k]!;
}

/** The sun's path at a year phase: midwinter at 0, midsummer at 0.5, a cosine between. */
export function sunPathAt(phase: number, winter: SunPath = SUN_PATHS['winter-north']!, summer: SunPath = SUN_PATHS['summer-north']!): SunPath {
  const t = 0.5 - 0.5 * Math.cos(phase * Math.PI * 2);
  return {
    sunrise: lerp(winter.sunrise, summer.sunrise, t),
    sunset: lerp(winter.sunset, summer.sunset, t),
    noonElevationDeg: lerp(winter.noonElevationDeg, summer.noonElevationDeg, t),
    noonAzimuthDeg: lerp(winter.noonAzimuthDeg, summer.noonAzimuthDeg, t),
  };
}

/** Weather at a year phase, blended between four season keys like the season colours are. */
export function weatherAt(phase: number, keys: [Weather, Weather, Weather, Weather]): Weather {
  const { from, to, t } = seasonBlend(phase);
  const a = keys[from]!, b = keys[to]!;
  const ta = hexToRgb(a.overcastTint), tb = hexToRgb(b.overcastTint);
  return {
    cloudCover: lerp(a.cloudCover, b.cloudCover, t),
    // visibility blends in log space so a foggy key does not dominate
    visibility: Math.exp(lerp(Math.log(a.visibility), Math.log(b.visibility), t)),
    overcastTint: rgbToHex([lerp(ta[0], tb[0], t), lerp(ta[1], tb[1], t), lerp(ta[2], tb[2], t)]),
    groundAlbedo: lerp(a.groundAlbedo, b.groundAlbedo, t),
  };
}
