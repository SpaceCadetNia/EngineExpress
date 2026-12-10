// atmosphere.analytic: a compact analytic sky. Not physically integrated scattering, but every term
// moves together with the sun and the weather, the CPU and GPU versions are line-for-line twins, and it
// is cheap enough to call per pixel. A scattering-based model would be another implementation.

import { smoothstep } from '@ee/math';
import { srgb } from '@ee/material';
import { ATMOSPHERE_CONTRACT, PACKED_FLOATS, type AtmosphereModel, type AtmosphereState, type Vec3 } from '../contract.ts';
import { SKY_WGSL } from '../gpu/sky.wgsl.ts';

const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul3 = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const deg = Math.PI / 180;

function sunElevation(hour: number, sr: number, ss: number, noon: number): number {
  if (hour >= sr && hour <= ss) return noon * Math.sin((Math.PI * (hour - sr)) / (ss - sr));
  // Below the horizon: sinking about 6 degrees an hour toward a floor of -30 degrees.
  const fromEdge = hour < sr ? sr - hour : hour - ss;
  return -Math.min(30, fromEdge * 6);
}

export const analytic: AtmosphereModel = {
  id: 'atmosphere.analytic',
  version: '1.0.0',
  contract: ATMOSPHERE_CONTRACT.id,
  description: 'Analytic sky gradient, sun glow and exponential fog driven by sun path and weather.',

  evaluate({ hour, sun, weather }) {
    const h = ((hour % 24) + 24) % 24;
    const elev = sunElevation(h, sun.sunrise, sun.sunset, sun.noonElevationDeg);
    const dayT = (h - (sun.sunrise + sun.sunset) / 2) / ((sun.sunset - sun.sunrise) / 2);
    const az = sun.noonAzimuthDeg + 60 * Math.max(-1.6, Math.min(1.6, dayT));
    const ce = Math.cos(elev * deg);
    const sunDirection: Vec3 = [Math.sin(az * deg) * ce, Math.sin(elev * deg), -Math.cos(az * deg) * ce];
    const cover = weather.cloudCover;

    // Daylight level: 0 at night, 1 with the sun well up. Twilight fades over the first 8 degrees below.
    const day = smoothstep(-8, 12, elev);
    const low = 1 - smoothstep(2, 25, elev); // how much the low-sun warmth tints things
    const warm: Vec3 = [1.0, 0.62, 0.36];
    const white: Vec3 = [1.0, 0.96, 0.9];
    const sunTint = mix3(white, warm, low);
    const direct = 3.2 * smoothstep(-1, 6, elev) * (1 - 0.92 * cover);

    const clearZenith = mix3([0.1, 0.22, 0.55], [0.18, 0.2, 0.32], low * 0.6);
    const clearHorizon = mix3([0.55, 0.65, 0.8], [0.95, 0.62, 0.42], low * 0.7);
    const grey = srgb(weather.overcastTint);
    const night: Vec3 = [0.004, 0.006, 0.012];
    const level = 0.03 + 0.97 * day;
    const skyZenith = mix3(night, mix3(clearZenith, mul3(grey, 0.95), cover), level);
    const skyHorizon = mix3(night, mix3(clearHorizon, grey, cover), level);
    const ambientSky = mul3(mix3(skyZenith, skyHorizon, 0.4), 1.15);
    const sunColor = mul3(sunTint, direct);
    // light reaching the ground = sun (on flat ground) + sky; a share comes back up
    const groundIrr = mix3([0, 0, 0], sunColor, Math.max(0, sunDirection[1]));
    const bounce = weather.groundAlbedo;
    const ambientGround: Vec3 = [(groundIrr[0] + ambientSky[0]) * bounce * 0.5, (groundIrr[1] + ambientSky[1]) * bounce * 0.5, (groundIrr[2] + ambientSky[2]) * bounce * 0.5];
    const skyGround = mix3(skyHorizon, ambientGround, 0.35);
    const state: AtmosphereState = {
      hour: h,
      sunDirection,
      sunElevationDeg: elev,
      sunAzimuthDeg: az,
      sunColor,
      sunDisc: 40 * (1 - cover) * smoothstep(-1, 2, elev),
      skyZenith,
      skyHorizon,
      skyGround,
      ambientSky,
      ambientGround,
      fogColor: skyHorizon,
      fogDensity: 3 / Math.max(10, weather.visibility),
      cloudCover: cover,
      // keep mid-grey surfaces near mid-grey whatever the light level, within reason
      exposure: 0.7 / Math.max(0.05, ambientSky[1] + sunColor[1] * Math.max(0, sunDirection[1])),
    };
    return state;
  },

  sky(s, dir) {
    const up = Math.max(0, dir[1]);
    let c = mix3(s.skyHorizon, s.skyZenith, Math.pow(up, 0.45));
    c = mix3(c, s.skyGround, smoothstep(0, -0.25, dir[1]));
    const cosA = Math.max(0, dir[0] * s.sunDirection[0] + dir[1] * s.sunDirection[1] + dir[2] * s.sunDirection[2]);
    const glow = 0.06 * Math.pow(cosA, 8) * (1 - s.cloudCover) + 0.12 * s.cloudCover * Math.pow(cosA, 3);
    const disc = s.sunDisc * smoothstep(0.99955, 0.99975, cosA);
    const k = glow + disc;
    return [c[0] + s.sunColor[0] * k, c[1] + s.sunColor[1] * k, c[2] + s.sunColor[2] * k];
  },

  fog(s, color, distance, dir) {
    const f = 1 - Math.exp(-s.fogDensity * Math.max(0, distance));
    const air = this.sky(s, [dir[0], Math.max(dir[1], 0.02), dir[2]]);
    return mix3(color, air, f);
  },

  wgsl: SKY_WGSL,

  pack(s) {
    const p = new Float32Array(PACKED_FLOATS);
    p.set([...s.sunDirection, s.cloudCover], 0);
    p.set([...s.sunColor, s.sunDisc], 4);
    p.set([...s.skyZenith, s.fogDensity], 8);
    p.set([...s.skyHorizon, s.exposure], 12);
    p.set([...s.skyGround, 0], 16);
    p.set([...s.ambientSky, 0], 20);
    p.set([...s.ambientGround, 0], 24);
    p.set([...s.fogColor, 0], 28);
    return p;
  },
};
