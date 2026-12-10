// Contract atmosphere.model@1 — time of day and weather in, everything that depends on them out:
// sun direction and colour, sky colours, ambient light and fog. Sky, fog, ambient light and any water
// reflection must all come from one state, so distant land fades into exactly the sky behind it.
//
// World orientation: +X east, +Z south, +Y up. Azimuth is measured clockwise from north (-Z).
// All colours are linear RGB radiance; backends apply exposure and tone mapping.

export const ATMOSPHERE_CONTRACT = { id: 'atmosphere.model', version: '1.0.0' } as const;

export type Vec3 = [number, number, number];

/** Where the sun goes through the day. */
export interface SunPath {
  /** Hours, local solar time. */
  sunrise: number;
  sunset: number;
  noonElevationDeg: number;
  /** Azimuth at solar noon (180 = due south). */
  noonAzimuthDeg: number;
}

export interface Weather {
  /** 0 clear .. 1 fully overcast. */
  cloudCover: number;
  /** Metres at which distant things fade to about 5% contrast. */
  visibility: number;
  /** sRGB hex of the cloud base under full overcast. */
  overcastTint: string;
  /** Reflectance of the ground for bounced light (fresh snow about 0.85, grass about 0.2). */
  groundAlbedo: number;
}

export interface AtmosphereInput {
  hour: number;
  sun: SunPath;
  weather: Weather;
}

export interface AtmosphereState {
  hour: number;
  /** Unit vector toward the sun. */
  sunDirection: Vec3;
  sunElevationDeg: number;
  sunAzimuthDeg: number;
  /** Direct sunlight reaching the ground (after cloud). */
  sunColor: Vec3;
  /** Brightness of the visible sun disc, 0 under full cloud. */
  sunDisc: number;
  skyZenith: Vec3;
  skyHorizon: Vec3;
  /** Colour seen below the horizon line in the sky (ground haze). */
  skyGround: Vec3;
  /** Light from the sky on an upward-facing surface. */
  ambientSky: Vec3;
  /** Light bounced from the ground onto a downward-facing surface. */
  ambientGround: Vec3;
  fogColor: Vec3;
  /** Extinction per metre. */
  fogDensity: number;
  cloudCover: number;
  /** Suggested exposure multiplier for this light level. */
  exposure: number;
}

export interface AtmosphereModel {
  id: string;
  version: string;
  contract: typeof ATMOSPHERE_CONTRACT.id;
  description: string;
  evaluate(input: AtmosphereInput): AtmosphereState;
  /** Sky radiance looking along unit vector dir. */
  sky(state: AtmosphereState, dir: Vec3): Vec3;
  /** Blend a surface colour seen at `distance` metres along unit vector dir into the air. */
  fog(state: AtmosphereState, color: Vec3, distance: number, dir: Vec3): Vec3;
  /** WGSL source defining ee_sky(dir, a) and ee_fog(color, dist, dir, a) over the packed state. */
  wgsl: string;
  /** The state packed for the GPU, matching the WGSL struct (Float32Array of length PACKED_FLOATS). */
  pack(state: AtmosphereState): Float32Array;
}

export const PACKED_FLOATS = 32;
