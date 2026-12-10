// The vertical slice, end to end on the CPU: the goalpost scene builds from its JSON with the standard
// catalog, every mesh is valid, and the recipe lockfile guards the train against silent changes.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildScene, lockRecipe, poseTrains, recipeAsset, recipeHash, type Recipe, type RecipeLock, type SceneSpec } from '@ee/scene';
import { checkAsset } from '@ee/asset';
import { validateMesh } from '@ee/mesh';
import { standardCatalog } from '@ee/catalog';

const root = new URL('../../../../', import.meta.url);
const read = <T>(rel: string): T => JSON.parse(fs.readFileSync(new URL(rel, root), 'utf8')) as T;

test('the Hall-like recipe matches its lockfile and passes asset conformance', () => {
  const catalog = standardCatalog();
  const recipe = read<Recipe>('recipes/gwr-hall-like.recipe.json');
  const lock = read<RecipeLock>('recipes/gwr-hall-like.lock.json');
  assert.equal(lock.recipeHash, recipeHash(recipe), 'lockfile hash is current');
  assert.deepEqual(lockRecipe(recipe, catalog).resolved, lock.resolved);
  const r = checkAsset(recipeAsset(recipe, catalog, lock));
  assert.ok(r.pass, JSON.stringify(r.checks.filter((c) => !c.pass)));
  const edited = { ...recipe, description: 'changed' };
  assert.throws(() => recipeAsset(edited, catalog, lock), /recipe changed since it was locked/);
});

test('scenes/snowy-hall builds on the CPU into valid scene data', () => {
  const catalog = standardCatalog();
  const spec = read<SceneSpec>('scenes/snowy-hall.scene.json');
  spec.terrain.resolution = 120; // keep the test quick; the layout does not depend on it
  for (const s of spec.scatter ?? []) s.count = Math.min(s.count ?? 40, 40);
  const scene = buildScene(spec, {
    catalog,
    recipes: { 'recipe.gwr-hall-like': { recipe: read('recipes/gwr-hall-like.recipe.json'), lock: read('recipes/gwr-hall-like.lock.json') } },
  });
  for (const m of scene.meshes) assert.ok(validateMesh(m.mesh).pass, `mesh ${m.id} is valid`);
  for (const m of scene.meshes) for (const g of m.mesh.groups) assert.ok(m.materials[g.material], `${m.id} defines material ${g.material}`);
  assert.ok(scene.instances.some((i) => i.mesh === 'hall.engine') && scene.instances.some((i) => i.mesh === 'hall.tender'), 'engine and tender placed separately');
  assert.equal(scene.trains.length, 1);
  assert.ok(scene.trains[0]!.vehicles[0]!.parts.length >= 9, 'wheelsets and rods are parts');
  assert.ok(scene.atmosphere.wgsl.includes('fn ee_sky('), 'the atmosphere supplies its WGSL');
  assert.ok(scene.atmosphere.state.cloudCover > 0.9, 'snow-overcast weather');
  const hall = scene.instances.find((i) => i.mesh === 'hall.engine')!;
  const [cx, , cz] = scene.camera.position;
  assert.ok(Math.hypot(hall.transform[12]! - cx, hall.transform[14]! - cz) < 60, 'the camera is near the train');
});

test('scenes/pm1225-run: the Berkshire rolls along the line, seated on the rails, wheels turning', () => {
  const catalog = standardCatalog();
  const spec = read<SceneSpec>('scenes/pm1225-run.scene.json');
  spec.terrain.resolution = 100;
  spec.scatter = [];
  const scene = buildScene(spec, {
    catalog,
    recipes: { 'recipe.pere-marquette-1225': { recipe: read('recipes/pere-marquette-1225.recipe.json'), lock: read('recipes/pere-marquette-1225.lock.json') } },
  });
  const train = scene.trains[0]!;
  const engine = train.vehicles[0]!;
  const before = scene.instances[engine.body]!.transform.slice();
  const wheel0 = scene.instances[engine.parts.find((p) => p.motion.kind === 'spin')!.instance]!.transform.slice();
  const [state] = poseTrains(scene, 30);
  assert.ok(state!.v > 5 && state!.s > train.start + 50, `moving: ${state!.v.toFixed(1)} m/s at ${state!.s.toFixed(0)} m`);
  const after = scene.instances[engine.body]!.transform;
  assert.ok(Math.hypot(after[12]! - before[12]!, after[14]! - before[14]!) > 50, 'the engine has moved along the line');
  const wheel1 = scene.instances[engine.parts.find((p) => p.motion.kind === 'spin')!.instance]!.transform;
  assert.notDeepEqual([...wheel1.slice(0, 12)], [...wheel0.slice(0, 12)], 'wheels have turned');
  // tender pivots stay on the path
  const tender = train.vehicles[1]!;
  const m = scene.instances[tender.body]!.transform;
  for (const z of tender.geometry.pivots) {
    const p = [m[8]! * z + m[12]!, m[9]! * z + m[13]!, m[10]! * z + m[14]!];
    let best = Infinity;
    for (const q of train.path) best = Math.min(best, Math.hypot(p[0]! - q[0], p[1]! - q[1], p[2]! - q[2]));
    assert.ok(best < 1.2, `tender pivot ${best.toFixed(2)} m from the nearest path point (2 m spacing)`);
  }
});

test('a consist recipe placed without a path still builds (straight, at rest), as previews need', () => {
  const catalog = standardCatalog();
  const scene = buildScene({
    id: 'scene.stage', version: '1.0.0',
    environment: { model: 'atmosphere.analytic', sunPath: 'winter-north', weather: 'snow-overcast', hour: 11 },
    terrain: { size: 60, resolution: 10, field: { op: 'constant', value: 0 }, surface: { impl: 'surface.snow', params: { seed: 1, coverage: 0.9, tufts: 0.3, holdSlope: 0.7 } } },
    objects: [{ name: 'subject', use: 'recipe.pere-marquette-1225' }],
    camera: { position: [20, 3, 0], target: [0, 2, -10], fov: 30 },
  }, { catalog, recipes: { 'recipe.pere-marquette-1225': { recipe: read('recipes/pere-marquette-1225.recipe.json'), lock: read('recipes/pere-marquette-1225.lock.json') } } });
  assert.equal(scene.trains.length, 0);
  assert.ok(scene.meshes.some((m) => m.id === 'subject'));
});

test('pastoral dale builds fences and keeps woodland out of pasture interiors', () => {
  const spec = read<SceneSpec>('scenes/pastoral-dale.scene.json');
  delete spec.terrain.snowCover; // This fixture exercises planting/terrain, not full-size snow meshing.
  spec.terrain.resolution = 40;
  spec.scatter = spec.scatter!.filter(s => s.habitat === 'woodland').slice(0, 1);
  delete spec.scatter[0]!.densityPerHectare;
  spec.scatter[0]!.count = 40;
  spec.objects = [];
  spec.camera = { position: [100, 100, 100], target: [0, 0, 0], fov: 50 };
  const scene = buildScene(spec, { catalog: standardCatalog() });
  const fence = scene.meshes.find(m => m.id === 'pasture-fences')!;
  assert.ok(fence.mesh.indices.length > 0 && validateMesh(fence.mesh).pass);
  assert.ok(scene.instances.filter(i => i.mesh.startsWith('woods-')).length > 10);
  for (const m of scene.meshes) assert.ok(validateMesh(m.mesh).pass, m.id);
});

test('area-based scatter density scales with hectares and repeats with the same seed', () => {
  const spec = read<SceneSpec>('scenes/pastoral-dale.scene.json');
  delete spec.terrain.snowCover; // This fixture exercises planting/terrain, not full-size snow meshing.
  spec.terrain = { size: 400, resolution: 8, field: { op: 'constant', value: 0 }, surface: { impl: 'surface.pastoral', params: { seed: 3 } } };
  delete spec.landUse; delete spec.lakes; delete spec.paths; delete spec.corridors;
  spec.objects = [];
  spec.camera = { position: [100, 100, 100], target: [0, 0, 0], fov: 50 };
  spec.scatter = [{ name: 'population', use: 'vegetation.flowering-grass', variants: 1, densityPerHectare: 10, seed: 71, spacing: 2, region: [-50, -50, 50, 50], params: { radius: 0.3, density: 0.1 } }];
  const catalog = standardCatalog();
  const a = buildScene(spec, { catalog }), b = buildScene(spec, { catalog });
  const plants = (s: typeof a) => s.instances.filter(i => i.mesh.startsWith('population#'));
  assert.equal(plants(a).length, 10);
  assert.deepEqual(plants(a), plants(b));
  spec.scatter[0]!.region = [-100, -100, 100, 100];
  assert.equal(plants(buildScene(spec, { catalog })).length, 40);
  spec.scatter[0]!.count = 12;
  assert.throws(() => buildScene(spec, { catalog }), /either count or densityPerHectare/);
});

test('groundwater biases reusable woodland and grass placement toward a known river', () => {
  const spec = read<SceneSpec>('scenes/pastoral-dale.scene.json');
  delete spec.terrain.snowCover; // This fixture exercises planting/terrain, not full-size snow meshing.
  spec.terrain = { size: 400, resolution: 12, field: { op: 'constant', value: 0 }, surface: { impl: 'surface.pastoral', params: { seed: 3 } } };
  spec.landUse = { seed: 3, guidance: true, groundwater: {} };
  delete spec.lakes;
  spec.paths = { river: { points: [[0, -180], [0, 180]] } };
  spec.corridors = [];
  spec.objects = [{ name: 'water', use: 'terrain.water-ribbon', onPath: 'river', pathParam: 'path', params: { width: 8, drop: 0 } }];
  spec.camera = { position: [100, 100, 100], target: [0, 0, 0], fov: 50 };
  spec.scatter = ['woodland', 'grass'].map((habitat, i) => ({ name: habitat, use: 'vegetation.flowering-grass', variants: 1, count: 120, seed: 90 + i, spacing: 4, region: [-180, -180, 180, 180] as [number, number, number, number], habitat: habitat as 'woodland' | 'grass', avoid: { path: 'river', distance: 12 }, params: { radius: 0.3, density: 0.1 } }));
  const scene = buildScene(spec, { catalog: standardCatalog() });
  assert.ok(scene.landscape?.groundwater);
  for (const habitat of ['woodland', 'grass']) {
    const points = scene.instances.filter(i => i.mesh.startsWith(habitat + '#')).map(i => Math.abs(i.transform[12]!));
    assert.equal(points.length, 120);
    assert.ok(points.every(x => x >= 12), 'planting respects the river exclusion');
    const mean = points.reduce((a, b) => a + b, 0) / points.length;
    assert.ok(mean < 85, `${habitat} favors moist banks over uniform placement: mean distance ${mean}`);
  }
});

test('legacy and woodland generators coexist; ground-cover survey matches rendered terrain vertices', () => {
  const catalog = standardCatalog();
  assert.equal(catalog.asset('vegetation.tree.broadleaf', '^1').version, '1.0.0');
  assert.equal(catalog.asset('vegetation.tree.broadleaf', '^2').version, '2.0.0');
  assert.equal(catalog.asset('vegetation.flowering-grass', '^1').version, '1.0.0');
  assert.equal(catalog.asset('vegetation.flowering-grass', '^2').version, '2.0.0');
  const spec = read<SceneSpec>('scenes/pastoral-dale.scene.json');
  delete spec.terrain.snowCover; // This fixture exercises planting/terrain, not full-size snow meshing.
  spec.terrain.resolution = 16; spec.objects = []; spec.scatter = [];
  spec.camera = { position: [100, 100, 100], target: [0, 0, 0], fov: 50 };
  const scene = buildScene(spec, { catalog });
  const terrain = scene.meshes.find(m => m.id === 'terrain')!.mesh;
  assert.equal(scene.groundCover!.heights.length, 17 * 17);
  for (let v = 0; v < scene.groundCover!.heights.length; v++) assert.equal(scene.groundCover!.heights[v], terrain.positions[v * 3 + 1]);
});

test('woodland instances carry fine nearby meshes without moving their planted roots', () => {
  const spec = read<SceneSpec>('scenes/pastoral-dale.scene.json');
  delete spec.terrain.snowCover; // This fixture exercises planting/terrain, not full-size snow meshing.
  spec.terrain.resolution = 12; spec.objects = [];
  spec.camera = { position: [100, 100, 100], target: [0, 0, 0], fov: 50 };
  spec.scatter = spec.scatter!.filter(s => s.name === 'woods-oak');
  const sc = spec.scatter[0]!; delete sc.densityPerHectare; sc.count = 10; sc.variants = 1;
  const scene = buildScene(spec, { catalog: standardCatalog() });
  const trees = scene.instances.filter(i => i.mesh === 'woods-oak#0');
  assert.equal(trees.length, 10);
  assert.ok(trees.every(i => i.detail?.mesh === 'woods-oak#0.near' && i.detail.distance === 160));
  const coarse = scene.meshes.find(m => m.id === 'woods-oak#0')!, fine = scene.meshes.find(m => m.id === 'woods-oak#0.near')!;
  assert.ok(fine.mesh.indices.length > coarse.mesh.indices.length);
  assert.ok(validateMesh(fine.mesh).pass && validateMesh(coarse.mesh).pass);
});

test('pastoral seasonal snow integrates ground, track and open water on a bounded fixture', () => {
  const spec = read<SceneSpec>('scenes/pastoral-dale.scene.json');
  const snow = spec.terrain.snowCover!;
  assert.ok(snow.depth > 0);
  spec.terrain = {size:80,resolution:16,field:{op:'constant',value:0},surface:{impl:'surface.pastoral',params:{seed:3}},snowCover:{...snow,step:2}};
  delete spec.landUse;delete spec.lakes;
  spec.paths={main:{points:[[0,-38],[0,38]]},river:{points:[[20,-38],[20,38]]}};
  spec.corridors=[{path:'main',halfWidth:3,falloff:4,depth:.66}];
  spec.objects=[spec.objects!.find(o=>o.use==='railway.track')!,{name:'river',use:'terrain.water-ribbon',onPath:'river',pathParam:'path',params:{width:6,drop:0}}];
  spec.scatter=[];
  spec.camera={position:[10,5,10],target:[0,0,0],fov:50};
  const scene=buildScene(spec,{catalog:standardCatalog()});
  const mesh=scene.meshes.find(m=>m.id==='snow-cover')!.mesh;
  assert.ok(mesh.indices.length>0 && validateMesh(mesh).pass);
  assert.equal(scene.groundCover!.snow!.depths.length,scene.groundCover!.heights.length);
  assert.equal(scene.groundCover!.snow!.thresholds.length,scene.groundCover!.heights.length);
  assert.ok(scene.groundCover!.snow!.thresholds.some(t=>t<.8),'shared patch survey includes retained snow pockets');
  let nearTrack=0;
  for(let v=0;v<mesh.positions.length/3;v++){
    const x=mesh.positions[v*3]!,z=mesh.positions[v*3+2]!;
    if(Math.abs(x)<1 && Math.abs(z)<30){nearTrack++;assert.ok(mesh.positions[v*3+1]!<=-.0249,'snow leaves the rail heads exposed');}
    assert.equal(mesh.seasons![v*16+11],0,'ground cover melts in summer');
  }
  assert.ok(nearTrack>0);
  for(const v of mesh.indices)assert.ok(Math.abs(mesh.positions[v*3]!-20)>=3,'open river stays free of snow geometry');
  const track=scene.meshes.find(m=>m.id==='track')!.mesh;
  assert.ok(track.groups.some(g=>g.material==='snow'),'track includes winter cover');
});
