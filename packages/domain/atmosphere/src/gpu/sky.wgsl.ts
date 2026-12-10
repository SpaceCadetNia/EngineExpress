// WGSL twin of atmosphere.analytic's sky() and fog(). Must stay line-for-line equivalent to
// impl/analytic.ts; the GPU parity test (task T-0002) holds them together. Layout matches pack().

export const SKY_WGSL = /* wgsl */ `
struct EeAtmosphere {
  sunDir: vec4f,      // xyz toward sun, w cloud cover
  sunColor: vec4f,    // rgb direct light, w sun disc brightness
  zenith: vec4f,      // rgb, w fog density per metre
  horizon: vec4f,     // rgb, w exposure
  skyGround: vec4f,
  ambientSky: vec4f,
  ambientGround: vec4f,
  fogColor: vec4f,
};

fn ee_sky(dir: vec3f, a: EeAtmosphere) -> vec3f {
  let up = max(0.0, dir.y);
  var c = mix(a.horizon.rgb, a.zenith.rgb, pow(up, 0.45));
  c = mix(c, a.skyGround.rgb, smoothstep(0.0, -0.25, dir.y));
  let cosA = max(0.0, dot(dir, a.sunDir.xyz));
  let cover = a.sunDir.w;
  let glow = 0.06 * pow(cosA, 8.0) * (1.0 - cover) + 0.12 * cover * pow(cosA, 3.0);
  let disc = a.sunColor.w * smoothstep(0.99955, 0.99975, cosA);
  return c + a.sunColor.rgb * (glow + disc);
}

fn ee_fog(color: vec3f, dist: f32, dir: vec3f, a: EeAtmosphere) -> vec3f {
  let f = 1.0 - exp(-a.zenith.w * max(0.0, dist));
  let air = ee_sky(vec3f(dir.x, max(dir.y, 0.02), dir.z), a);
  return mix(color, air, f);
}
`;
