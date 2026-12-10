// Scenes as data. A SceneSpec (scenes/*.scene.json) says what land, which hour and weather, which
// paths and what stands along them, what grows where, and where the camera is. buildScene turns it into
// SceneData: meshes, instances, materials, an atmosphere and a camera, all plain data that any backend
// can draw. Nothing here knows about railways or trees in particular: objects come from the catalog.

import { compose, multiply, smoothstep, type Mat4 } from '@ee/math';
import { Rng, deriveSeed } from '@ee/random';
import { buildField, type FieldSpec } from '@ee/field';
import { bounds, MeshWriter, triangleCount, type MeshData } from '@ee/mesh';
import { partTransform, resolveParams, type PartMotion } from '@ee/asset';
import { BERKSHIRE_ROLLING, HALL_ROLLING, PathSampler, poseConsist, rollTo, type DriverSpec, type RollingSpec, type RollingState, type VehicleGeometry } from '@ee/motion';
import type { MaterialSpec } from '@ee/material';
import { SEASON_WEATHER, SUN_PATHS, WEATHER, seasonName, sunPathAt, weatherAt, type AtmosphereState, type SunPath, type Weather } from '@ee/atmosphere';
import { gridTerrainQuery, snowPatchThreshold, snowCover, meshSnowCover, type SnowCoverParams, groundwaterMap, moistureHabitat, type GroundwaterData, type GroundwaterParams, terrainGuidance, guidedSurface, meshDepressionWater, type TerrainGuidance, type MapSegment, pastoralPlan, basin, corridor, meshLake, meshTerrainGrid, projectOnPath, terrainFromField, valley, waterMaterial, type TerrainQuery } from '@ee/terrain';
import { canopyField, coverCandidates } from './planting.ts';
import type { Catalog } from './catalog.ts';
import { buildConsist, recipeAsset, type Recipe, type RecipeLock } from './recipe.ts';

type V3 = [number, number, number];

export interface SceneSpec {
  id: string;
  version: string;
  description?: string;
  environment: { model: string; sunPath: string | SunPath; weather: string | Weather; hour: number; seasons?: SeasonsSpec };
  terrain: {
    field: FieldSpec;
    size: number;
    resolution: number;
    surface: { impl: string; params: Record<string, unknown> };
    /** Optional accumulated snow, separate from the soil and frost colors. */
    snowCover?: SnowCoverParams & { step: number; region?: [number,number,number,number]; edgeFade?: number };
    /** Landform shapers applied to the natural ground in order, before paths are laid. */
    shapes?: TerrainShape[];
  };
  /** Still water: each lake presses a basin into the ground and fills it to just below its rim. */
  landUse?: { seed: number; fences?: boolean; guidance?: boolean; groundwater?: Partial<GroundwaterParams> };
  lakes?: { name: string; centre: [number, number]; radius: number; depth: number }[];
  /** Named paths: ground-plane points; heights follow the natural ground, smoothed over `smoothing` metres. */
  paths?: Record<string, { points: [number, number][]; smoothing?: number; lift?: number; maxGrade?: number }>;
  corridors?: { path: string; halfWidth: number; falloff: number; depth?: number }[];
  objects?: SceneObject[];
  scatter?: ScatterSpec[];
  /** Individual grass blades merge into the soil color field across these viewing distances, metres. */
  groundCover?: { detailNear: number; detailFar: number };
  camera: CameraSpec;
}

/**
 * A year passing as the scene plays: the season phase runs from `start` (0 midwinter, .25 spring,
 * .5 summer, .75 autumn) at one year per `secondsPerYear`. The sun's path swings between the winter and
 * summer paths, weather blends between four keys, and every mesh with season keys follows the phase.
 * While seasons play they replace environment.sunPath and environment.weather.
 */
export interface SeasonsSpec {
  start: number;
  secondsPerYear: number;
  /** A SEASON_WEATHER name or four Weather keys: midwinter, spring, summer, autumn. */
  weather: string | [Weather, Weather, Weather, Weather];
  winterSun?: string | SunPath;
  summerSun?: string | SunPath;
}

export type TerrainShape =
  | { op: 'valley'; points: [number, number][]; floorHalfWidth: number; shoulder: number; sink: number; roughness: number; smoothing?: number; maxGrade?: number }
  | { op: 'basin'; centre: [number, number]; radius: number; depth: number };

export interface SceneObject {
  name: string;
  /** Asset id, or "recipe.<name>" for a recipe supplied to buildScene. */
  use: string;
  range?: string;
  seed?: number;
  params?: Record<string, unknown>;
  /** Pass a path to the asset as this parameter. */
  pathParam?: string;
  onPath?: string;
  /** Sideways offset of the passed path, metres (positive = right of travel). */
  pathOffset?: number;
  /** Heights of the passed path: the path's own level, or the ground beneath it. */
  pathY?: 'path' | 'ground';
  /** Place the asset's origin on a path, facing along it. */
  at?: { path: string; distance: number; offset?: number; flip?: boolean };
  position?: V3;
  rotation?: V3;
  /**
   * For consists: how the train moves. Leave out for a train standing still. `preset` picks rolling
   * properties (mass, traction, resistance, brakes); any of them can be overridden.
   */
  motion?: {
    model: 'rolling';
    preset?: 'berkshire' | 'hall';
    rolling?: Partial<RollingSpec>;
    targetSpeed: number;
    throttle?: number;
    startDelay?: number;
    stopMargin?: number;
  };
}

/** A consist placed on a path; poseTrains moves its instances. */
export interface TrainData {
  name: string;
  path: V3[];
  /** Front-coupling distance at time 0. */
  start: number;
  vehicles: { name: string; geometry: VehicleGeometry; body: number; parts: { instance: number; motion: PartMotion }[] }[];
  motion: { rolling: RollingSpec; drive: DriverSpec } | null;
}

export interface ScatterSpec {
  name: string;
  use: string;
  range?: string;
  /** How many distinct meshes to build; instances share them. */
  variants: number;
  count?: number;
  /** Requested instances per hectare of the region, as an alternative to a fixed count. */
  densityPerHectare?: number;
  seed: number;
  /** [x0, z0, x1, z1] */
  region: [number, number, number, number];
  params?: Record<string, unknown>;
  /** Keep this far from a path (or from each of several). Water is always avoided. */
  avoid?: { path: string; distance: number } | { path: string; distance: number }[];
  /** Stay within this distance of a path. */
  within?: { path: string; distance: number };
  /** With `within` or `avoid`: keep to one side of that path ('right' of travel or 'left'). */
  side?: 'left' | 'right';
  /** Minimum spacing between instances, metres. */
  spacing?: number;
  /** Optional density field: instances only where it is above `threshold`. */
  density?: { field: FieldSpec; threshold: number };
  habitat?: 'woodland' | 'edge' | 'pasture' | 'grass' | 'understory';
  layer?: 'canopy' | 'understory' | 'ground';
  distribution?: 'random' | 'cover';
  /** Alternate generator parameters for nearby instances, using the same variant seed. */
  detail?: { distance: number; params: Record<string, unknown> };
  /** Metres over which ground cover shortens at the outer within-path limit. */
  edgeFade?: number;
  scale?: [number, number];
}

export type CameraSpec = {
  fov: number;
  near?: number;
  far?: number;
} & (
  | { position: V3; target: V3 }
  /**
   * On a path: `offset` is [side (+ right of travel), up, along] from the point `distance` along it. With
   * `follow` (a train's object name) the distance is counted from that train's front coupling and the
   * camera travels with it as the scene plays.
   */
  | { path: string; distance: number; offset: V3; lookAhead: number; lookHeight: number; follow?: string }
);

export interface SceneMesh {
  id: string;
  mesh: MeshData;
  materials: Record<string, MaterialSpec>;
}

export interface SceneInstance {
  mesh: string;
  detail?: { mesh: string; distance: number };
  /** Column-major 4x4. */
  transform: Float32Array;
}

export interface LandscapeData extends Omit<TerrainGuidance, 'sample'> {
  groundwater?: GroundwaterData;
  territories: MapSegment[];
  paths: Record<string, V3[]>;
}

export interface SceneData {
  paths?: Record<string, V3[]>;
  groundCover?: { size: number; resolution: number; heights: Float32Array; detailNear?: number; detailFar?: number; colorKeys?: Float32Array; snow?: {depths:Float32Array;thresholds:Float32Array;seasonal:boolean} };
  landscape?: LandscapeData;
  id: string;
  meshes: SceneMesh[];
  instances: SceneInstance[];
  atmosphere: { model: string; state: AtmosphereState; packed: Float32Array; wgsl: string };
  camera: { position: V3; target: V3; fov: number; near: number; far: number };
  /** Point the shadows and detail should centre on. */
  focus: V3;
  /** Consists on paths, for poseTrains. Empty when nothing moves. */
  trains: TrainData[];
  /** The season shown, when the scene's environment has seasons (renderers read the phase every frame). */
  season?: { phase: number; name: 'winter' | 'spring' | 'summer' | 'autumn' };
  /** What poseScene needs to move the environment and camera; plain data. */
  rig?: SceneRig;
  stats: { meshes: number; instances: number; triangles: number; drawnTriangles: number };
}

export interface SceneRig {
  environment: { model: string; hour: number; seasons?: { start: number; secondsPerYear: number; weather: [Weather, Weather, Weather, Weather]; winterSun: SunPath; summerSun: SunPath } };
  camera?: { path: V3[]; distance: number; offset: V3; lookAhead: number; lookHeight: number; follow?: string };
}

export interface BuildOptions {
  /** Optional platform-neutral assembly progress; generation remains synchronous and deterministic. */
  onProgress?: (fraction: number, stage: string) => void;
  /** Survey without building asset meshes, for the CPU topographic view. */
  analysisOnly?: boolean;
  catalog: Catalog;
  recipes?: Record<string, { recipe: Recipe; lock?: RecipeLock }>;
}

// ------------------------------------------------------------------------------------------- paths

function catmullRom(points: [number, number][], step: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const p0 = points[Math.max(0, i - 1)]!, p1 = points[i]!, p2 = points[i + 1]!, p3 = points[Math.min(points.length - 1, i + 2)]!;
    const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const n = Math.max(1, Math.ceil(len / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(points[points.length - 1]!);
  return out;
}

/** A 3D path: smooth in plan, with heights following the ground averaged over `smoothing` metres. */
function buildPath(ground: TerrainQuery, spec: NonNullable<SceneSpec['paths']>[string]): V3[] {
  const step = 2;
  const plan = catmullRom(spec.points, step);
  const raw = plan.map(([x, z]) => ground.heightAt(x, z));
  const half = Math.max(1, Math.round((spec.smoothing ?? 60) / step / 2));
  // two passes of a moving average: gentle grades, no kinks
  let ys = raw;
  for (let pass = 0; pass < 2; pass++) {
    ys = ys.map((_, i) => {
      let s = 0, n = 0;
      for (let k = i - half; k <= i + half; k++) {
        const j = Math.max(0, Math.min(ys.length - 1, k));
        s += ys[j]!;
        n++;
      }
      return s / n;
    });
  }
  // limit the gradient (rise over run), as an engineered line does: cuttings and embankments take up
  // the difference. Alternate forward and backward passes so neither end is favoured.
  if (spec.maxGrade !== undefined) {
    const g = spec.maxGrade;
    const run = plan.map((p, i) => (i === 0 ? 0 : Math.hypot(p[0] - plan[i - 1]![0], p[1] - plan[i - 1]![1])));
    for (let pass = 0; pass < 6; pass++) {
      for (let i = 1; i < ys.length; i++) ys[i] = Math.min(ys[i - 1]! + g * run[i]!, Math.max(ys[i - 1]! - g * run[i]!, ys[i]!));
      for (let i = ys.length - 2; i >= 0; i--) ys[i] = Math.min(ys[i + 1]! + g * run[i + 1]!, Math.max(ys[i + 1]! - g * run[i + 1]!, ys[i]!));
    }
  }
  return plan.map(([x, z], i) => [x, ys[i]! + (spec.lift ?? 0), z] as V3);
}

function pointOnPath(path: V3[], s: number): { p: V3; yaw: number } {
  let acc = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!, b = path[i]!;
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (acc + len >= s || i === path.length - 1) {
      const f = len > 0 ? Math.max(0, Math.min(1, (s - acc) / len)) : 0;
      return { p: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f], yaw: Math.atan2(b[0] - a[0], b[2] - a[2]) };
    }
    acc += len;
  }
  return { p: path[0]!, yaw: 0 };
}

function offsetPoints(path: V3[], offset: number): V3[] {
  return path.map((p, i) => {
    const a = path[Math.max(0, i - 1)]!, b = path[Math.min(path.length - 1, i + 1)]!;
    const dx = b[0] - a[0], dz = b[2] - a[2];
    const l = Math.hypot(dx, dz) || 1;
    return [p[0] - (dz / l) * offset, p[1], p[2] + (dx / l) * offset] as V3;
  });
}

// ------------------------------------------------------------------------------------------- build

export function buildScene(spec: SceneSpec, opts: BuildOptions): SceneData {
  const { catalog } = opts;
  const report = (fraction: number, stage: string) => opts.onProgress?.(fraction, stage);
  report(0, 'Shaping the landscape');
  if (spec.groundCover && (!Number.isFinite(spec.groundCover.detailNear) || !Number.isFinite(spec.groundCover.detailFar) || spec.groundCover.detailNear < 0 || spec.groundCover.detailFar <= spec.groundCover.detailNear)) throw new Error('groundCover requires finite distances with 0 <= detailNear < detailFar');
  if (spec.landUse?.groundwater && !spec.landUse.guidance) throw new Error('Groundwater requires terrain guidance');
  if (spec.scatter?.some(s => s.habitat) && !spec.landUse) throw new Error('scatter habitat requires a landUse plan');
  if (spec.landUse && spec.terrain.surface.impl === 'surface.pastoral' && (spec.terrain.surface.params.seed ?? 3) !== spec.landUse.seed) throw new Error('pastoral surface and landUse seeds must match');
  // land: natural ground first, paths settle on it, then corridors cut and fill along the paths
  let natural: TerrainQuery = terrainFromField(buildField(spec.terrain.field));
  for (const sh of spec.terrain.shapes ?? []) {
    if (sh.op === 'valley') {
      const line = catmullRom(sh.points, 10);
      line.push(sh.points[sh.points.length - 1]!);
      natural = valley(natural, { line, floorHalfWidth: sh.floorHalfWidth, shoulder: sh.shoulder, sink: sh.sink, roughness: sh.roughness, ...(sh.smoothing ? { smoothing: sh.smoothing } : {}), ...(sh.maxGrade !== undefined ? { maxGrade: sh.maxGrade } : {}) });
    } else if (sh.op === 'basin') natural = basin(natural, { centre: sh.centre, radius: sh.radius, depth: sh.depth });
  }
  const lakes = (spec.lakes ?? []).map((l) => {
    const level = natural.heightAt(l.centre[0], l.centre[1]) - 0.4;
    natural = basin(natural, { centre: l.centre, radius: l.radius, depth: l.depth });
    return { ...l, level };
  });
  const paths: Record<string, V3[]> = {};
  for (const [name, p] of Object.entries(spec.paths ?? {})) paths[name] = buildPath(natural, p);
  let ground: TerrainQuery = natural;
  for (const c of spec.corridors ?? []) {
    const path = paths[c.path];
    if (!path) throw new Error(`corridor on unknown path "${c.path}"`);
    ground = corridor(ground, { path, halfWidth: c.halfWidth, falloff: c.falloff, depth: c.depth ?? 0 });
  }

  const meshes: SceneMesh[] = [];
  const instances: SceneInstance[] = [];
  const addMesh = (id: string, mesh: MeshData, materials: MaterialSpec[]) => {
    meshes.push({ id, mesh, materials: Object.fromEntries(materials.map((m) => [m.id, m])) });
  };
  const place = (mesh: string, m: Mat4, detail?: SceneInstance['detail']) => instances.push({ mesh, transform: Float32Array.from(m), ...(detail ? { detail } : {}) });

  report(0.1, 'Surveying terrain and water');
  // terrain mesh
  const surfaceImpl = catalog.surface(spec.terrain.surface.impl);
  const S = spec.terrain.size;
  const guidance = spec.landUse?.guidance ? terrainGuidance(natural, S) : null;
  const waterReaches = (spec.objects ?? []).filter(o => o.use === 'terrain.water-ribbon' && o.onPath && paths[o.onPath]).map(o => ({
    path: paths[o.onPath!]!.map(p => [p[0], p[1] - Number(o.params?.drop ?? 0.8), p[2]] as V3), width: Number(o.params?.width ?? 8),
  }));
  for (const l of lakes) waterReaches.push({ path: [[l.centre[0] - l.radius * 0.7, l.level, l.centre[1]], [l.centre[0] + l.radius * 0.7, l.level, l.centre[1]]], width: l.radius });
  const groundwater = guidance && spec.landUse?.groundwater ? groundwaterMap(guidance, waterReaches, spec.landUse.groundwater) : null;
  const baseSurface = surfaceImpl.create(spec.terrain.surface.params as never);
  const surface = guidance ? guidedSurface(baseSurface, guidance, groundwater ?? undefined) : baseSurface;
  const territories: MapSegment[] = [];
  report(0.18, 'Building the ground');
  const terrainMesh = meshTerrainGrid(ground, { x0: -S / 2, z0: -S / 2, width: S, depth: S, cols: spec.terrain.resolution, rows: spec.terrain.resolution }, surface);
  addMesh('terrain', terrainMesh, [{ id: 'terrain', baseColor: [1, 1, 1], roughness: 0.92, metalness: 0 }]);
  place('terrain', compose([0, 0, 0]));
  for (const l of lakes) {
    addMesh(`lake.${l.name}`, meshLake(ground, l.centre, l.radius, l.level), [waterMaterial()]);
    place(`lake.${l.name}`, compose([0, 0, 0]));
  }
  if (guidance) {
    const water = meshDepressionWater(guidance);
    if (water.indices.length) { addMesh('basin-water', water, [waterMaterial()]); place('basin-water', compose([0, 0, 0])); }
  }
  const inWater = (x: number, z: number) => (guidance?.sample(x, z).waterDepth ?? 0) > 0.3 || lakes.some((l) => Math.hypot(x - l.centre[0], z - l.centre[1]) < l.radius && ground.heightAt(x, z) < l.level + 0.15);

  let snowSurvey:NonNullable<SceneData['groundCover']>['snow'];
  if (spec.terrain.snowCover && !opts.analysisOnly) {
    const config = spec.terrain.snowCover;
    const requested = config.region ?? [-S/2,-S/2,S/2,S/2];
    const cell=S/spec.terrain.resolution;
    const snapped=requested.map((v,i)=>Math.max(0,Math.min(spec.terrain.resolution,(i<2?Math.floor:Math.ceil)((v+S/2)/cell))));
    const region=snapped.map(v=>-S/2+v*cell);
    if (!Number.isFinite(config.step) || config.step <= 0 || !region.every(Number.isFinite) || region[2]! <= region[0]! || region[3]! <= region[1]!) throw new Error('snowCover requires a positive step and ordered finite region');
    const refinement=Math.max(1,Math.ceil(cell/config.step));
    const cols=(snapped[2]!-snapped[0]!)*refinement,rows=(snapped[3]!-snapped[1]!)*refinement;
    if (cols*rows>1000000) throw new Error('snowCover mesh exceeds one million cells; use a larger step or smaller region');
    const railPaths=(spec.objects??[]).filter(o=>o.use==='railway.track' && o.onPath).map(o=>paths[o.onPath!]!);
    const cover=snowCover(ground,config,(x,z,soil,depth)=>{
      if(inWater(x,z) || waterReaches.some(r => projectOnPath(r.path,x,z,r.width/2).distance < r.width/2))return 0;
      let allowed=depth;
      for(const path of railPaths){
        const p=projectOnPath(path,x,z,4.5);
        const influence=1-smoothstep(2.2,4.5,p.distance);
        const railLimit=Math.max(0,p.y-.025-soil);
        allowed=Math.min(allowed,depth*(1-influence)+Math.min(depth,railLimit)*influence);
      }
      return allowed;
    });
    const renderedSoil=gridTerrainQuery(terrainMesh,{x0:-S/2,z0:-S/2,width:S,depth:S,cols:spec.terrain.resolution,rows:spec.terrain.resolution});
    snowSurvey={depths:new Float32Array(terrainMesh.positions.length/3),thresholds:new Float32Array(terrainMesh.positions.length/3),seasonal:!!spec.environment.seasons};
    for(let v=0;v<snowSurvey.depths.length;v++){
      const depth=cover.depthAt(terrainMesh.positions[v*3]!,terrainMesh.positions[v*3+2]!);
      snowSurvey.depths[v]=depth;snowSurvey.thresholds[v]=snowPatchThreshold(depth,config.depth);
    }
    const snowMesh=meshSnowCover(renderedSoil,cover,{x0:region[0]!,z0:region[1]!,width:region[2]!-region[0]!,depth:region[3]!-region[1]!,cols,rows},!!spec.environment.seasons,config.edgeFade??0);
    if(snowMesh.indices.length){addMesh('snow-cover',snowMesh,[{id:'snow.cover',baseColor:[1,1,1],roughness:.98,metalness:0}]);place('snow-cover',compose([0,0,0]));}
  }

  const plan = spec.landUse ? pastoralPlan(spec.landUse.seed) : null;
  if (plan && spec.landUse?.fences) {
    const w = new MeshWriter();
    const clear = (x: number, z: number) => Math.abs(x) < S / 2 - 8 && Math.abs(z) < S / 2 - 8 && !inWater(x, z)
      && Object.values(paths).every(p => projectOnPath(p, x, z).distance > 12)
      && plan.sample(x, z, ground.normalAt(x, z)[1]).rough < 0.55;
    // Sample the exact survey lines used by the surface, with gates at parcel midpoints.
    for (let axis = 0; axis < 2; axis++) for (let line = -10; line <= 10; line++) {
      let previous: V3 | null = null;
      for (let d = -S; d <= S; d += 4) {
        const [x, z] = plan.toWorld(axis === 0 ? line * 180 : d, axis === 0 ? d : line * 240);
        const span = axis === 0 ? 240 : 180;
        const gate = Math.abs(((d % span) + span) % span - span / 2) < 5;
        if (!clear(x, z) || gate) { previous = null; continue; }
        const p: V3 = [x, ground.heightAt(x, z), z];
        w.material('fence').box(x, p[1] + 0.6, z, 0.13, 1.3, 0.13);
        if (previous) territories.push({ a: [previous[0], previous[2]], b: [x, z], level: 0 });
        if (previous) for (const h of [0.5, 1.0]) w.material('fence').tube([[previous[0], previous[1] + h, previous[2]], [x, p[1] + h, z]], 0.018, { segments: 3 });
        previous = p;
      }
    }
    // Grazing boundaries can follow a contour shelf instead of the ownership survey grid.
    for (const segment of guidance?.contours ?? []) {
      if (segment.level % 20 !== 0) continue;
      const length = Math.hypot(segment.b[0] - segment.a[0], segment.b[1] - segment.a[1]);
      const steps = Math.max(1, Math.ceil(length / 4));
      let previous: V3 | null = null;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps, x = segment.a[0] + (segment.b[0] - segment.a[0]) * t, z = segment.a[1] + (segment.b[1] - segment.a[1]) * t;
        if (!clear(x, z) || plan.sample(x, z).rough < 0.25) { previous = null; continue; }
        const y = ground.heightAt(x, z), p: V3 = [x, y, z];
        w.material('fence').box(x, y + 0.6, z, 0.13, 1.3, 0.13);
        if (previous) {
          territories.push({ a: [previous[0], previous[2]], b: [x, z], level: segment.level });
          for (const h of [0.5, 1]) w.material('fence').tube([[previous[0], previous[1] + h, previous[2]], [x, y + h, z]], 0.018, { segments: 3 });
        }
        previous = p;
      }
    }
    addMesh('pasture-fences', w.build(), [{ id: 'fence', baseColor: [0.16, 0.12, 0.08], roughness: 0.9, metalness: 0 }]);
    place('pasture-fences', compose([0, 0, 0]));
  }

  report(0.3, 'Laying out the scene');
  // objects
  const assetFor = (use: string, range?: string) => {
    if (use.startsWith('recipe.')) {
      const r = opts.recipes?.[use];
      if (!r) throw new Error(`scene uses ${use}, which was not supplied`);
      return recipeAsset(r.recipe, catalog, r.lock);
    }
    return catalog.asset(use, range);
  };
  const trains: TrainData[] = [];
  let objectIndex = 0;
  for (const o of opts.analysisOnly ? [] : spec.objects ?? []) {
    report(0.3 + 0.12 * objectIndex++ / Math.max(1, spec.objects!.length), 'Building ' + o.name);
    const consistRecipe = o.use.startsWith('recipe.') ? opts.recipes?.[o.use] : undefined;
    // a consist on a path rides it vehicle by vehicle; without a path it stands as one piece, at rest
    if (consistRecipe?.recipe.consist && o.at) {
      trains.push(placeTrain(o, consistRecipe.recipe, consistRecipe.lock, catalog, paths, addMesh, instances));
      continue;
    }
    const asset = assetFor(o.use, o.range);
    const given: Record<string, unknown> = { ...(o.params ?? {}) };
    if (o.pathParam && o.onPath) {
      const base = paths[o.onPath];
      if (!base) throw new Error(`object ${o.name}: unknown path "${o.onPath}"`);
      let p = o.pathOffset ? offsetPoints(base, o.pathOffset) : base;
      if (o.pathY === 'ground') p = p.map(([x, , z]) => [x, ground.heightAt(x, z), z] as V3);
      given[o.pathParam] = p;
    }
    const out = asset.build({ seed: o.seed ?? 0, params: asset.tier === 'recipe' ? {} : resolveParams(asset, given) });
    addMesh(o.name, out.mesh, out.materials);
    if (o.at) {
      const path = paths[o.at.path];
      if (!path) throw new Error(`object ${o.name}: unknown path "${o.at.path}"`);
      const { p, yaw } = pointOnPath(path, o.at.distance);
      const off = o.at.offset ?? 0;
      place(o.name, compose([p[0] - Math.cos(yaw) * off, p[1], p[2] + Math.sin(yaw) * off], [0, yaw + (o.at.flip ? Math.PI : 0), 0]));
    } else {
      place(o.name, compose(o.position ?? [0, 0, 0], o.rotation ?? [0, 0, 0]));
    }
  }

  const canopy = canopyField();
  // scatter: a few variant meshes, many instances
  let scatterIndex = 0;
  for (const sc of opts.analysisOnly ? [] : spec.scatter ?? []) {
    const groupStart = 0.42 + 0.52 * scatterIndex++ / Math.max(1, spec.scatter!.length);
    const groupSpan = 0.52 / Math.max(1, spec.scatter!.length);
    report(groupStart, 'Growing ' + sc.name.replaceAll('-', ' '));
    const asset = catalog.asset(sc.use, sc.range);
    const params = resolveParams(asset, sc.params ?? {});
    const ids: string[] = [];
    const crownRadius: number[] = [];
    const detailIds: string[] = [];
    if (sc.detail && (!(sc.detail.distance > 0) || !Number.isFinite(sc.detail.distance))) throw new Error('Invalid detail distance: ' + sc.name);
    for (let v = 0; v < sc.variants; v++) {
      const out = asset.build({ seed: deriveSeed(sc.seed, 'variant', v), params });
      const id = `${sc.name}#${v}`;
      addMesh(id, out.mesh, out.materials);
      ids.push(id);
      if (sc.detail) {
        const near = asset.build({ seed: deriveSeed(sc.seed, 'variant', v), params: resolveParams(asset, { ...sc.params, ...sc.detail.params }) });
        const detailId = id + '.near'; addMesh(detailId, near.mesh, near.materials); detailIds.push(detailId);
      }
      const box = bounds(out.mesh); crownRadius.push(Math.max(box.max[0] - box.min[0], box.max[2] - box.min[2]) * 0.5);
    }
    const rng = new Rng(deriveSeed(sc.seed, 'placement'));
    const density = sc.density ? buildField(sc.density.field) : null;
    const spacing = sc.spacing ?? 4;
    // spacing test through a grid of cells one spacing wide: only the 3x3 cells around a point can clash
    const taken = new Map<string, [number, number][]>();
    const cellOf = (x: number, z: number) => [Math.floor(x / spacing), Math.floor(z / spacing)] as const;
    const clashes = (x: number, z: number) => {
      const [cx, cz] = cellOf(x, z);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        for (const [tx, tz] of taken.get(`${cx + dx},${cz + dz}`) ?? []) if ((tx - x) ** 2 + (tz - z) ** 2 < spacing * spacing) return true;
      }
      return false;
    };
    const [x0, z0, x1, z1] = sc.region;
    if ((sc.count === undefined) === (sc.densityPerHectare === undefined)) throw new Error('Scatter requires either count or densityPerHectare: ' + sc.name);
    const count = sc.densityPerHectare === undefined ? sc.count! : Math.floor((x1 - x0) * (z1 - z0) / 10000 * sc.densityPerHectare);
    if (!Number.isInteger(count) || count < 0) throw new Error('Invalid scatter density: ' + sc.name);
    const avoids = (sc.avoid ? (Array.isArray(sc.avoid) ? sc.avoid : [sc.avoid]) : []).map((a) => {
      const p = paths[a.path];
      if (!p) throw new Error(`scatter ${sc.name}: avoid on unknown path "${a.path}"`);
      return { path: p, distance: a.distance };
    });
    const avoidPath = avoids[0]?.path;
    const withinPath = sc.within ? paths[sc.within.path] : undefined;
    const cover = sc.distribution === 'cover' ? coverCandidates(sc.region, spacing, sc.seed) : null;
    let tries = 0;
    let placedCount = 0;
    while (placedCount < count && tries < (cover?.length ?? count * 80)) {
      tries++;
      if (tries % 4096 === 0) report(groupStart + groupSpan * Math.min(0.95, placedCount / Math.max(1, count)), 'Planting ' + sc.name.replaceAll('-', ' '));
      const [x, z] = cover ? cover.at(tries - 1) : [rng.range(x0, x1), rng.range(z0, z1)];
      if (x < x0 || z < z0 || x > x1 || z > z1) continue;
      if (plan && sc.habitat) {
        const land = plan.sample(x, z, ground.normalAt(x, z)[1]);
        const guide = guidance?.sample(x, z);
        const soil = groundwater?.sample(x, z);
        const growth = soil ? moistureHabitat(soil.moisture, guide?.slope ?? 0) : null;
        const openPasture = land.rough < 0.2 && land.edge > 20 ? 0.25 : 1;
        const forest = growth ? growth.woodland * openPasture * (0.5 + 0.5 * Math.max(land.woodland, guide?.woodland ?? 0)) : guide ? Math.min(1, land.woodland * 0.2 + guide.woodland * (0.4 + land.rough * 0.6)) : land.woodland;
        const shelter = canopy.sample(x, z);
        const chance = sc.habitat === 'understory' ? shelter.edge * (0.3 + (growth?.woodland ?? 0.5) * 0.7) : sc.habitat === 'grass' ? (cover ? 1 : (growth?.grass ?? 1)) * (1 - shelter.cover * 0.35) : sc.habitat === 'woodland' ? forest : sc.habitat === 'edge' ? (1 - Math.min(1, land.edge / 12)) : (1 - land.rough) * 0.7;
        // Independent of the placement RNG so habitat decisions do not shift scale or yaw draws.
        if (new Rng(deriveSeed(sc.seed, 'habitat', tries)).range(0, 1) > chance) continue;
        if (!guidance && sc.habitat === 'woodland' && land.rough < 0.15 && land.edge > 18) continue;
      }
      if (density && density.sample(x, z) < sc.density!.threshold) continue;
      if (avoids.some((a) => projectOnPath(a.path, x, z).distance < a.distance)) continue;
      if (inWater(x, z)) continue;
      if (withinPath && projectOnPath(withinPath, x, z).distance > sc.within!.distance) continue;
      if (sc.side) {
        const sidePath = withinPath ?? avoidPath;
        if (sidePath && projectOnPath(sidePath, x, z).side !== (sc.side === 'right' ? 1 : -1)) continue;
      }
      if (!cover && clashes(x, z)) continue;
      const [kx, kz] = cellOf(x, z);
      const key = `${kx},${kz}`;
      const list = taken.get(key);
      if (list) list.push([x, z]);
      else taken.set(key, [[x, z]]);
      const [s0, s1] = sc.scale ?? [1, 1];
      const k = rng.range(s0, s1);
      const y = ground.heightAt(x, z) - 0.05;
      const variant = rng.int(0, ids.length);
      const taper = sc.edgeFade && withinPath ? 0.15 + 0.85 * smoothstep(0, sc.edgeFade, sc.within!.distance - projectOnPath(withinPath, x, z).distance) : 1;
      place(ids[variant]!, compose([x, y, z], [0, cover ? 0 : rng.range(0, Math.PI * 2), 0], [k, k * taper, k]), sc.detail ? { mesh: detailIds[variant]!, distance: sc.detail.distance } : undefined);
      if (sc.layer === 'canopy') canopy.add(x, z, crownRadius[variant]! * k);
      placedCount++;
    }
  }

  report(0.96, 'Preparing the view');
  // environment
  const model = catalog.atmosphere(spec.environment.model);
  const sun = typeof spec.environment.sunPath === 'string' ? SUN_PATHS[spec.environment.sunPath] : spec.environment.sunPath;
  const weather = typeof spec.environment.weather === 'string' ? WEATHER[spec.environment.weather] : spec.environment.weather;
  if (!sun) throw new Error(`unknown sun path "${String(spec.environment.sunPath)}"`);
  if (!weather) throw new Error(`unknown weather "${String(spec.environment.weather)}"`);
  const rig: SceneRig = { environment: { model: model.id, hour: spec.environment.hour } };
  const sea = spec.environment.seasons;
  if (sea) {
    const keys = typeof sea.weather === 'string' ? SEASON_WEATHER[sea.weather] : sea.weather;
    if (!keys || keys.length !== 4) throw new Error(`seasons: unknown season weather "${String(sea.weather)}" (${Object.keys(SEASON_WEATHER).join(', ')})`);
    const named = (v: string | SunPath | undefined, d: string) => {
      const r = typeof v === 'object' ? v : SUN_PATHS[v ?? d];
      if (!r) throw new Error(`seasons: unknown sun path "${String(v)}"`);
      return r;
    };
    if (!(sea.secondsPerYear > 0)) throw new Error('seasons: secondsPerYear must be positive');
    rig.environment.seasons = { start: sea.start, secondsPerYear: sea.secondsPerYear, weather: keys, winterSun: named(sea.winterSun, 'winter-north'), summerSun: named(sea.summerSun, 'summer-north') };
  }
  const env0 = environmentAt(rig, 0, catalog, { sun, weather });
  const state = env0.state;

  // camera
  const cam = spec.camera;
  let position: V3, target: V3;
  if ('position' in cam) {
    position = cam.position;
    target = cam.target;
  } else {
    const path = paths[cam.path];
    if (!path) throw new Error(`camera on unknown path "${cam.path}"`);
    const { p, yaw } = pointOnPath(path, cam.distance);
    const [side, up, along] = cam.offset;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    position = [p[0] - fz * side + fx * along, 0, p[2] + fx * side + fz * along];
    position[1] = Math.max(ground.heightAt(position[0], position[2]) + 0.5, p[1] + up);
    const t = pointOnPath(path, cam.distance + cam.lookAhead).p;
    target = [t[0], t[1] + cam.lookHeight, t[2]];
    if (cam.follow && !opts.analysisOnly) {
      const train = trains.find((x) => x.name === cam.follow);
      if (!train) throw new Error(`camera follows unknown train "${cam.follow}"`);
      rig.camera = { path, distance: cam.distance, offset: cam.offset, lookAhead: cam.lookAhead, lookHeight: cam.lookHeight, follow: cam.follow };
      ({ position, target } = followCamera(rig.camera, train.start));
    }
  }

  let triangles = 0;
  for (const m of meshes) triangles += triangleCount(m.mesh);
  const triBy = new Map(meshes.map((m) => [m.id, triangleCount(m.mesh)]));
  let drawn = 0;
  for (const i of instances) drawn += triBy.get(i.mesh) ?? 0;
  const landscape = guidance ? (({ sample: _sample, ...data }) => ({ ...data, ...(groundwater ? { groundwater: (({ sample: _sample, ...data }) => data)(groundwater) } : {}), territories, paths }))(guidance) : undefined;
  report(1, 'Scene assembled');
  return {
    paths,
    ...(landscape ? { landscape } : {}),
    groundCover: { ...spec.groundCover, ...((spec.groundCover||snowSurvey) ? { colorKeys: terrainMesh.seasons??Float32Array.from({length:terrainMesh.colors.length/3*16},(_,i)=>i%4===3?1:terrainMesh.colors[Math.floor(i/16)*3+i%4]!) } : {}), ...(snowSurvey?{snow:snowSurvey}:{}), size: S, resolution: spec.terrain.resolution, heights: Float32Array.from({ length: terrainMesh.positions.length / 3 }, (_, i) => terrainMesh.positions[i * 3 + 1]!) },
    id: spec.id,
    meshes,
    instances,
    atmosphere: { model: model.id, state, packed: env0.packed, wgsl: model.wgsl },
    trains,
    ...(env0.season ? { season: env0.season } : {}),
    rig,
    camera: { position, target, fov: cam.fov, near: cam.near ?? 0.2, far: cam.far ?? 3000 },
    focus: target,
    stats: { meshes: meshes.length, instances: instances.length, triangles, drawnTriangles: drawn },
  };
}

// ------------------------------------------------------------------------------------------- trains

const PRESETS: Record<string, RollingSpec> = { berkshire: BERKSHIRE_ROLLING, hall: HALL_ROLLING };

function placeTrain(
  o: SceneObject,
  recipe: Recipe,
  lock: RecipeLock | undefined,
  catalog: Catalog,
  paths: Record<string, V3[]>,
  addMesh: (id: string, mesh: MeshData, materials: MaterialSpec[]) => void,
  instances: SceneInstance[],
): TrainData {
  if (!o.at) throw new Error(`object ${o.name}: a consist needs "at" (a path and a distance)`);
  const path = paths[o.at.path];
  if (!path) throw new Error(`object ${o.name}: unknown path "${o.at.path}"`);
  const vehicles: TrainData['vehicles'] = [];
  for (const v of buildConsist(recipe, catalog, lock)) {
    const id = `${o.name}.${v.name}`;
    addMesh(id, v.output.mesh, v.output.materials);
    const body = instances.push({ mesh: id, transform: new Float32Array(16) }) - 1;
    const parts = (v.output.parts ?? []).map((part) => {
      const pid = `${id}.${part.name}`;
      addMesh(pid, part.mesh, v.output.materials);
      return { instance: instances.push({ mesh: pid, transform: new Float32Array(16) }) - 1, motion: part.motion };
    });
    vehicles.push({ name: v.name, geometry: { front: v.front[2], rear: v.rear[2], pivots: v.pivots, gap: v.gap }, body, parts });
  }
  let motion: TrainData['motion'] = null;
  if (o.motion) {
    const base = PRESETS[o.motion.preset ?? 'berkshire'] ?? BERKSHIRE_ROLLING;
    motion = {
      rolling: { ...base, ...(o.motion.rolling ?? {}) },
      drive: { targetSpeed: o.motion.targetSpeed, throttle: o.motion.throttle ?? 1, startDelay: o.motion.startDelay ?? 0, stopMargin: o.motion.stopMargin ?? 20 },
    };
  }
  const train: TrainData = { name: o.name, path, start: o.at.distance, vehicles, motion };
  poseTrain(train, instances, 0);
  return train;
}

const samplers = new WeakMap<TrainData, { path: PathSampler; last: RollingState | null }>();

function poseTrain(train: TrainData, instances: SceneInstance[], time: number): { s: number; v: number } {
  let cache = samplers.get(train);
  if (!cache) samplers.set(train, (cache = { path: new PathSampler(train.path), last: null }));
  let s = train.start, v = 0;
  if (train.motion) {
    const st = rollTo(time, train.start, train.motion.rolling, train.motion.drive, cache.path, cache.path.length, cache.last ?? undefined);
    cache.last = st;
    s = st.s;
    v = st.v;
  }
  const travelled = s - train.start;
  const poses = poseConsist(cache.path, train.vehicles.map((x) => x.geometry), s);
  train.vehicles.forEach((veh, i) => {
    const m = poses[i]!;
    instances[veh.body]!.transform.set(m);
    for (const part of veh.parts) instances[part.instance]!.transform.set(multiply(m, partTransform(part.motion, travelled)));
  });
  return { s, v };
}

/**
 * Move every train to its state at `time` seconds: rolls it along its path, seats each vehicle on the
 * rails and turns its wheels and rods. Updates scene.instances in place; returns each train's distance
 * and speed. Time may only be replayed from the start (states are simulated forward).
 */
export function poseTrains(scene: SceneData, time: number): { name: string; s: number; v: number }[] {
  return scene.trains.map((t) => ({ name: t.name, ...poseTrain(t, scene.instances, time) }));
}

// ----------------------------------------------------------------------------------- environment

function environmentAt(rig: SceneRig, time: number, catalog: Catalog, fallback?: { sun: SunPath; weather: Weather }) {
  const model = catalog.atmosphere(rig.environment.model);
  const sea = rig.environment.seasons;
  let sun: SunPath, weather: Weather, season: SceneData['season'];
  if (sea) {
    const phase = (((sea.start + time / sea.secondsPerYear) % 1) + 1) % 1;
    sun = sunPathAt(phase, sea.winterSun, sea.summerSun);
    weather = weatherAt(phase, sea.weather);
    season = { phase, name: seasonName(phase) };
  } else {
    if (!fallback) throw new Error('environmentAt: no seasons and no fixed environment');
    ({ sun, weather } = fallback);
  }
  const state = model.evaluate({ hour: rig.environment.hour, sun, weather });
  return { state, packed: model.pack(state), season };
}

function smoothYaw(path: V3[], s: number): number {
  const a = pointOnPath(path, s - 12).p, b = pointOnPath(path, s + 12).p;
  return Math.atan2(b[0] - a[0], b[2] - a[2]);
}

function followCamera(c: NonNullable<SceneRig['camera']>, front: number): { position: V3; target: V3 } {
  const s = front + c.distance;
  const p = pointOnPath(c.path, s).p;
  const yaw = smoothYaw(c.path, s);
  const [side, up, along] = c.offset;
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  const position: V3 = [p[0] - fz * side + fx * along, p[1] + up, p[2] + fx * side + fz * along];
  const t = pointOnPath(c.path, s + c.lookAhead).p;
  return { position, target: [t[0], t[1] + c.lookHeight, t[2]] };
}

/**
 * Move the whole scene to `time` seconds: trains roll (as poseTrains), the season advances when the
 * environment has seasons (scene.atmosphere and scene.season are replaced), and a following camera
 * travels with its train (scene.camera and scene.focus). Backends then re-upload instances and the
 * atmosphere. Time may only be replayed from the start, as for poseTrains.
 */
export function poseScene(scene: SceneData, time: number, catalog: Catalog): { trains: { name: string; s: number; v: number }[]; season?: SceneData['season'] } {
  const trains = poseTrains(scene, time);
  if (scene.rig?.environment.seasons) {
    const env = environmentAt(scene.rig, time, catalog);
    scene.atmosphere = { ...scene.atmosphere, state: env.state, packed: env.packed };
    if (env.season) scene.season = env.season;
  }
  const cam = scene.rig?.camera;
  if (cam?.follow) {
    const st = trains.find((t) => t.name === cam.follow);
    if (st) {
      const { position, target } = followCamera(cam, st.s);
      scene.camera = { ...scene.camera, position, target };
      scene.focus = target;
    }
  }
  return { trains, ...(scene.season ? { season: scene.season } : {}) };
}

export interface TrainMapMarker { name: string; x: number; z: number; yaw: number; speed: number }

/** The same rolling model as the 3D train, without building any vehicle meshes. */
export function createTrainMapTracker(spec: SceneSpec, paths: Record<string, V3[]>) {
  const tracks = (spec.objects ?? []).filter(o => o.at && (o.motion || o.use.startsWith('recipe.'))).map(o => {
    const points = paths[o.at!.path];
    if (!points) throw new Error('Train map: unknown path ' + o.at!.path);
    return { object: o, path: new PathSampler(points), last: null as RollingState | null };
  });
  return (time: number): TrainMapMarker[] => tracks.map(track => {
    const o = track.object; let distance = o.at!.distance, speed = 0;
    if (o.motion) {
      const motion = o.motion, base = PRESETS[motion.preset ?? 'berkshire'] ?? BERKSHIRE_ROLLING;
      const state = rollTo(time, distance, { ...base, ...motion.rolling }, { targetSpeed: motion.targetSpeed, throttle: motion.throttle ?? 1, startDelay: motion.startDelay ?? 0, stopMargin: motion.stopMargin ?? 20 }, track.path, track.path.length, track.last ?? undefined);
      track.last = state; distance = state.s; speed = state.v;
    }
    const p = track.path.at(distance), a = track.path.at(distance - 1), b = track.path.at(distance + 1);
    return { name: o.name, x: p[0], z: p[2], yaw: Math.atan2(b[0] - a[0], b[2] - a[2]), speed };
  });
}
