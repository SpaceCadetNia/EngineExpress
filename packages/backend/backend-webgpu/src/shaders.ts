import { SNOW_TRANSITION_WGSL, SNOW_COLOR } from './snow-transition.ts';
import { GRASS_DETAIL_WGSL } from './grass-detail.ts';

// Backend interpretation of foliage and accumulated-snow material families; portable assets stay plain data.
export const FOLIAGE_WGSL = /* wgsl */ `
struct Material { baseColor: vec4f, emissive: vec4f, foliage: vec4f };
@group(1) @binding(0) var<uniform> material: Material;
struct Ground { info: vec4f, heights: array<f32> };
@group(0) @binding(4) var<storage, read> ground: Ground;
fn groundHeight(p: vec2f) -> f32 {
  let n = u32(ground.info.y);
  let uv = clamp((p / ground.info.x + 0.5) * f32(n), vec2f(0.0), vec2f(f32(n)));
  let cell = min(vec2u(floor(uv)), vec2u(n - 1u));
  let t = uv - vec2f(cell);
  let i = cell.y * (n + 1u) + cell.x;
  // Match the terrain mesh's a/b/e and a/e/d triangles, including inside cuttings.
  // Bilinear interpolation can float roots above a coarse, curved terrain cell.
  let a = ground.heights[i]; let b = ground.heights[i + 1u];
  let d = ground.heights[i + n + 1u]; let e = ground.heights[i + n + 2u];
  if (t.x >= t.y) { return a * (1.0 - t.x) + b * (t.x - t.y) + e * t.y; }
  return a * (1.0 - t.y) + e * t.x + d * (t.y - t.x);
}
// The same seasonal color field drives both the terrain and the sward, so receding grass
// reveals its underlying landscape instead of a different colored patchwork.
fn groundColorVertex(i: u32) -> vec4f {
  let n = u32(ground.info.y) + 1u;
  let start = n * n + i * 16u;
  var keys: array<vec4f, 4>;
  for (var k = 0u; k < 4u; k++) {
    let j = start + k * 4u;
    keys[k] = vec4f(ground.heights[j], ground.heights[j + 1u], ground.heights[j + 2u], ground.heights[j + 3u]);
  }
  return seasonBlend(keys[0], keys[1], keys[2], keys[3]);
}
fn groundColor(p: vec2f) -> vec3f {
  let n = u32(ground.info.y);
  let uv = clamp((p / ground.info.x + 0.5) * f32(n), vec2f(0.0), vec2f(f32(n)));
  let cell = min(vec2u(floor(uv)), vec2u(n - 1u));
  let t = uv - vec2f(cell);
  let i = cell.y * (n + 1u) + cell.x;
  let a = groundColorVertex(i); let e = groundColorVertex(i + n + 2u);
  if (t.x >= t.y) { return (a * (1.0 - t.x) + groundColorVertex(i + 1u) * (t.x - t.y) + e * t.y).rgb; }
  return (a * (1.0 - t.y) + e * t.x + groundColorVertex(i + n + 1u) * (t.y - t.x)).rgb;
}
${GRASS_DETAIL_WGSL}
${SNOW_TRANSITION_WGSL}
fn seatFoliage(world: vec4f, pivot: vec4f, m: mat4x4f, dither: f32) -> vec4f {
  var result = world;
  if (material.foliage.z > 0.0 && ground.info.x > 0.0 && pivot.w >= 0.0) {
    let root = m * vec4f(pivot.xyz, 1.0);
    let soil = groundHeight(root.xz);
    result.y += soil - m[3].y;
    let scale = grassDetailScale(length(frame.camPos.xyz - vec3f(root.x, soil, root.z)), ground.info.z, ground.info.w, dither);
    // Collapse into the actual soil plane, never into a floating flower-head pivot.
    result = vec4f(mix(vec3f(root.x, soil, root.z), result.xyz, scale), result.w);
  }
  return result;
}
`;
// WGSL for the WebGPU backend. The atmosphere's own WGSL (ee_sky, ee_fog and the EeAtmosphere struct)
// is spliced in at pipeline creation, so the GPU sky and fog are the atmosphere model's, not ours.

export const FRAME_STRUCT_WGSL = /* wgsl */ `
struct Frame {
  viewProj: mat4x4f,
  invViewProj: mat4x4f,
  lightViewProj: mat4x4f,
  camPos: vec4f,       // xyz, w = exposure
  params: vec4f,       // x = shadow map texel size, y = shadow strength, z = season phase 0..1 (0 midwinter), w = accumulated snow amount
};
@group(0) @binding(0) var<uniform> frame: Frame;
`;

export const FRAME_WGSL = /* wgsl */ `
@group(0) @binding(1) var<uniform> atmos: EeAtmosphere;
@group(0) @binding(2) var shadowMap: texture_depth_2d;
@group(0) @binding(3) var shadowSampler: sampler_comparison;

fn tonemap(c: vec3f) -> vec3f {
  // ACES filmic fit (Narkowicz 2015), then sRGB-ish encode.
  let x = c * frame.camPos.w;
  let a = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  return pow(clamp(a, vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2));
}
`;

export const INSTANCES_WGSL = /* wgsl */ `
@group(2) @binding(0) var<storage, read> instances: array<mat4x4f>;

// Season keyframes: midwinter, spring, summer, autumn at phases 0, .25, .5, .75. Each key holds for a
// while and blends into the next, so a time-lapse reads as seasons rather than a constant smear.
fn seasonBlend(k0: vec4f, k1: vec4f, k2: vec4f, k3: vec4f) -> vec4f {
  let p = fract(frame.params.z) * 4.0;
  let seg = u32(floor(p)) % 4u;
  let t = smoothstep(0.2, 0.8, fract(p));
  var keys = array<vec4f, 4>(k0, k1, k2, k3);
  return mix(keys[seg], keys[(seg + 1u) % 4u], t);
}

// Whether presence is falling at this phase (leaves dropping) rather than rising (leaves budding).
fn seasonFalling(k0: vec4f, k1: vec4f, k2: vec4f, k3: vec4f) -> bool {
  let p = fract(frame.params.z) * 4.0;
  let seg = u32(floor(p)) % 4u;
  var keys = array<vec4f, 4>(k0, k1, k2, k3);
  return keys[(seg + 1u) % 4u].a < keys[seg].a;
}

// How much of a piece is there: it grows over a short span of presence past its dither, so pieces fade
// in and out one after another instead of popping.
const SEASON_FADE: f32 = 0.14;
fn pieceScale(presence: f32, dither: f32) -> f32 {
  let d = dither * (1.0 - SEASON_FADE);
  return smoothstep(d, d + SEASON_FADE, presence);
}

// A vertex placed for the season: pieces (pivot.w >= 0) scale about their centre and, while falling,
// drop by up to pivot.w with a little drift. Other vertices stay put.
fn seasonPlace(p: vec3f, pivot: vec4f, presence: f32, dither: f32, falling: bool) -> vec3f {
  if (pivot.w < 0.0) { return p; }
  let s = pieceScale(presence, dither);
  var q = pivot.xyz + (p - pivot.xyz) * s;
  if (falling) {
    let g = 1.0 - s;
    q += vec3f(sin(dither * 91.0) * 0.4 * g, -pivot.w * g * g, cos(dither * 57.0) * 0.4 * g);
  }
  return q;
}
`;

export const MESH_WGSL = /* wgsl */ `
struct VsOut {
  @builtin(position) pos: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) color: vec3f,
  @location(3) presence: vec2f,  // x presence, y dither
};

@vertex
fn vs(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) c: vec3f,
      @location(3) k0: vec4f, @location(4) k1: vec4f, @location(5) k2: vec4f, @location(6) k3: vec4f, @location(7) dither: f32,
      @location(8) pivot: vec4f, @builtin(instance_index) i: u32) -> VsOut {
  let m = instances[i];
  let s = seasonBlend(k0, k1, k2, k3);
  var local=seasonPlace(p,pivot,s.a,dither,seasonFalling(k0,k1,k2,k3));
  if(isSnowPiece() && pivot.w>=0.0){local=pivot.xyz+(p-pivot.xyz)*snowPieceScale(s.a,dither);}
  let placed=m*vec4f(local,1.0);
  var w = seatFoliage(placed, pivot, m, dither);
  if(isSnowCover()){w=snowPlace(p,pivot,m);}
  var o: VsOut;
  o.pos = frame.viewProj * w;
  o.world = w.xyz;
  o.normal = normalize((m * vec4f(n, 0.0)).xyz);
  o.color = s.rgb;
  // pieces never cut: they have already faded by scale. Other surfaces cut where presence crosses dither.
  o.presence = select(vec2f(s.a, dither), vec2f(1.0, 0.0), pivot.w >= 0.0);
  if(isSnowCover()){o.presence=vec2f(frame.params.w,dither);}
  if(isSnowPiece()){o.presence=vec2f(s.a,dither);}
  // a piece that is fully gone collapses, so its triangles cost no fragments at all
  if (!isSnowCover() && !isSnowPiece() && pivot.w >= 0.0 && pieceScale(s.a, dither) <= 0.0) { o.pos = vec4f(0.0, 0.0, -2.0, 1.0); }
  return o;
}

fn shadowAt(world: vec3f, n: vec3f) -> f32 {
  let lp = frame.lightViewProj * vec4f(world + n * 0.08, 1.0);
  let uv = vec2f(lp.x * 0.5 + 0.5, 0.5 - lp.y * 0.5);
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 || lp.z > 1.0) { return 1.0; }
  let t = frame.params.x;
  var s = 0.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      s += textureSampleCompareLevel(shadowMap, shadowSampler, uv + vec2f(f32(x), f32(y)) * t, lp.z - 0.0015);
    }
  }
  return mix(1.0, s / 9.0, frame.params.y);
}

@fragment
fn fs(in: VsOut, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  if (!isSnowCover() && !isSnowPiece() && in.presence.x <= in.presence.y) { discard; }
  var alpha=1.0;
  if(isSnowCover()){alpha=snowOverlayAlpha(in.world);if(alpha<0.01){discard;}}
  if(isSnowPiece()){alpha=snowPieceCoverage(in.presence.x,in.presence.y);if(alpha<0.01){discard;}}
  var n = normalize(in.normal);
  if (!front) { n = -n; }
  // A sward reads as one soft surface: avoid black backfaces on upright blade strips.
  // Preserve actual geometry and cast shadows; only the grass/flower lighting normal is softened.
  if (material.foliage.z > 0.0 && ground.info.w > ground.info.z) {
    n = normalize(vec3f(n.x * 0.2, abs(n.y) + 0.8, n.z * 0.2));
  }
  var albedo = material.baseColor.rgb * in.color;
  if (material.foliage.w > 0.0) { albedo = mix(albedo, groundColor(in.world.xz), material.foliage.w); }
  // Broad tuft leaves expose a paler underside as their arch turns; avoid one uniform ribbon tone.
  if (material.foliage.z > 1.5) { albedo *= select(0.78, 1.16, !front); }
  if(isSnowGround() && frame.params.w>0.0){albedo=mix(albedo,vec3f(${SNOW_COLOR.join(",")}),snowAt(in.world.xz)*snowTint(frame.params.w));}
  if(isSnowCover() || isSnowPiece()){albedo=mix(groundColor(in.world.xz),albedo,snowTint(in.presence.x));}
  let rough = material.baseColor.a;
  let metal = material.emissive.a;
  let v = normalize(frame.camPos.xyz - in.world);
  let l = atmos.sunDir.xyz;
  let ndl = max(dot(n, l), 0.0);
  let shadow = select(1.0, shadowAt(in.world, n), ndl > 0.0);
  // sky light from above, snow and ground light from below
  let ambient = mix(atmos.ambientGround.rgb, atmos.ambientSky.rgb, n.y * 0.5 + 0.5);
  let h = normalize(l + v);
  let shininess = mix(256.0, 4.0, rough);
  let f0 = mix(vec3f(0.04), albedo, metal);
  let fres = f0 + (1.0 - f0) * pow(1.0 - max(dot(v, h), 0.0), 5.0);
  let spec = fres * pow(max(dot(n, h), 0.0), shininess) * (shininess + 8.0) / 25.0 * ndl;
  // Sky reflection with Fresnel: every surface mirrors more of the sky at grazing angles, glossy ones
  // most of all. This is what makes glossy black paint read as shaped, not as a flat cutout.
  let r = reflect(-v, n);
  let nv = max(dot(n, v), 0.0);
  let fenv = f0 + (max(vec3f(1.0 - rough), f0) - f0) * pow(1.0 - nv, 5.0);
  let gloss = (1.0 - rough) * (1.0 - rough);
  let env = ee_sky(normalize(vec3f(r.x, max(r.y, -0.2), r.z)), atmos) * fenv * mix(gloss, 1.0 - rough * 0.7, metal);
  let wrap = material.foliage.y;
  let leafDiffuse = max((dot(n, l) + wrap) / (1.0 + wrap), 0.0);
  let transmission = material.foliage.x * pow(max(dot(-l, v), 0.0), 2.0) * (0.35 + 0.65 * shadow);
  let direct = select(ndl, leafDiffuse + transmission, material.foliage.x > 0.0);
  let diffuse = albedo * (1.0 - metal) * (ambient + atmos.sunColor.rgb * direct * shadow);
  var color = diffuse + spec * atmos.sunColor.rgb * shadow + env + material.emissive.rgb;
  let d = length(frame.camPos.xyz - in.world);
  color = ee_fog(color, d, -v, atmos);
  return vec4f(tonemap(color), alpha);
}
`;

/** Depth-only pass from the sun: the frame matrices, the instances, and presence so gone leaves cast nothing. */
export const SHADOW_WGSL = /* wgsl */ `
struct ShOut { @builtin(position) pos: vec4f, @location(0) presence: vec2f, @location(1) world:vec3f };
@vertex
fn vsShadow(@location(0) p: vec3f, @location(3) k0: vec4f, @location(4) k1: vec4f, @location(5) k2: vec4f, @location(6) k3: vec4f,
            @location(7) dither: f32, @location(8) pivot: vec4f, @builtin(instance_index) i: u32) -> ShOut {
  var o: ShOut;
  let a = seasonBlend(k0, k1, k2, k3).a;
  var local=seasonPlace(p,pivot,a,dither,seasonFalling(k0,k1,k2,k3));
  if(isSnowPiece() && pivot.w>=0.0){local=pivot.xyz+(p-pivot.xyz)*snowPieceScale(a,dither);}
  var world=seatFoliage(instances[i]*vec4f(local,1.0),pivot,instances[i],dither);
  if(isSnowCover()){world=snowPlace(p,pivot,instances[i]);}
  o.pos=frame.lightViewProj*world;o.world=world.xyz;
  o.presence = select(vec2f(a, dither), vec2f(1.0, 0.0), pivot.w >= 0.0);
  if(isSnowPiece()){o.presence=vec2f(a,dither);}
  if (!isSnowCover() && !isSnowPiece() && pivot.w >= 0.0 && pieceScale(a, dither) <= 0.0) { o.pos = vec4f(0.0, 0.0, -2.0, 1.0); }
  return o;
}
@fragment
fn fsShadow(in: ShOut) {
  if(isSnowCover() || isSnowPiece()){
    var coverage=snowOverlayAlpha(in.world);
    if(isSnowPiece()){coverage=snowPieceCoverage(in.presence.x,in.presence.y);}
    let cell=floor(in.world.xz*8.0);
    let noise=fract(sin(dot(cell,vec2f(12.9898,78.233)))*43758.5453);
    if(coverage<=noise){discard;}
  }
  if (!isSnowCover() && !isSnowPiece() && in.presence.x <= in.presence.y) { discard; }
}
`;

export const SKY_PASS_WGSL = /* wgsl */ `
struct SkyOut {
  @builtin(position) pos: vec4f,
  @location(0) ndc: vec2f,
};

@vertex
fn vsSky(@builtin(vertex_index) i: u32) -> SkyOut {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: SkyOut;
  o.pos = vec4f(p[i], 1.0, 1.0);
  o.ndc = p[i];
  return o;
}

@fragment
fn fsSky(in: SkyOut) -> @location(0) vec4f {
  let far = frame.invViewProj * vec4f(in.ndc, 1.0, 1.0);
  let dir = normalize(far.xyz / far.w - frame.camPos.xyz);
  return vec4f(tonemap(ee_sky(dir, atmos)), 1.0);
}
`;

export const BLIT_WGSL = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
struct BOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex
fn vsBlit(@builtin(vertex_index) i: u32) -> BOut {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: BOut;
  o.pos = vec4f(p[i], 0.0, 1.0);
  o.uv = vec2f(p[i].x * 0.5 + 0.5, 0.5 - p[i].y * 0.5);
  return o;
}
@fragment
fn fsBlit(in: BOut) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(src));
  return textureLoad(src, vec2i(in.uv * size), 0);
}
`;
