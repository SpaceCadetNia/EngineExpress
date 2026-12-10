import { siteResource } from './site-url.ts';
import { createFrameLoop } from './frame-loop.ts';
// The bench: renders one scene or one asset in the browser, then exposes the result for tools.
//
//   /?scene=/scenes/snowy-hall.scene.json            a scene
//   /?asset=vegetation.tree.snow-conifer&seed=3      one asset on a patch of snow, framed automatically
//       &view=three-quarter (default) | side-left | side-right | front | top   for elevations, e.g. to
//       compare a vehicle against a side drawing (long lens, so perspective barely distorts)
//   common: &w=1280&h=720  &hour=11.5  &software=1  &headless=1  &time=20 (seconds into the run)
//
// Moving trains animate when a person is looking: space pauses, R restarts, F follows the lead train.
//
// The scene is built here, in the browser, from the same portable packages the CLI uses. window.__ee
// reports status, timings and stats, and capture() returns the frame as a PNG data URL.

import { createTrainMapTracker, plantingSeed, poseScene, recipeAsset, type Recipe, type RecipeLock, type SceneSpec } from '@ee/scene';
import { standardCatalog } from '@ee/catalog';
import { createRenderer, type CameraState } from '@ee/backend-webgpu';
import { bounds } from '@ee/mesh';
import { assembleScene, showLoading, finishLoading, paintLoading } from './loading.ts';
import { drawMinimapBase, drawTrainMarkers, mapViewUrl } from './train-map.ts';
import { drawTopographic } from './topographic.ts';
import { inspectFrame } from './capture.ts';
import { resolveParams } from '@ee/asset';

declare const navigator: { gpu?: unknown };
declare const location: { search: string };
declare const document: { querySelector(s: string): any; createElement(s: string): any; body: any; baseURI: string; hidden?: boolean; addEventListener(type:string,cb:()=>void):void };
declare const window: any;
declare function fetch(url: string): Promise<{ ok: boolean; status: number; json(): Promise<any> }>;
declare const performance: { now(): number };
declare function cancelAnimationFrame(id:number):void;
declare function requestAnimationFrame(cb: (t: number) => void): number;

const q = new URLSearchParams(location.search);
const defaultScene = document.querySelector('meta[name="ee-default-scene"]')?.content;
if (!q.has('scene') && !q.has('asset')) {
  if (defaultScene) q.set('scene', defaultScene);
}
const status: Record<string, unknown> = { status: 'starting' };
window.__ee = status;

const ms = (t0: number) => Math.round(performance.now() - t0);

async function json<T>(url: string): Promise<T> {
  // Scene query strings and recipe paths are relative to this deployment, not the domain root.
  const r = await fetch(siteResource(url, document.baseURI));
  if (!r.ok) throw new Error(`fetch ${url}: HTTP ${r.status}`);
  return (await r.json()) as T;
}

async function loadRecipe(id: string): Promise<{ recipe: Recipe; lock?: RecipeLock }> {
  const name = id.replace(/^recipe\./, '');
  const recipe = await json<Recipe>(`/recipes/${name}.recipe.json`);
  let lock: RecipeLock | undefined;
  try { lock = await json<RecipeLock>(`/recipes/${name}.lock.json`); } catch { lock = undefined; }
  return lock ? { recipe, lock } : { recipe };
}

/** A small snowy stage for one asset, with the camera framing it from the front three-quarters. */
function assetStage(id: string, seed: number, params: Record<string, unknown>, size: [number, number, number][], view = 'three-quarter', aspect = 16 / 9): SceneSpec {
  const [min, max] = size as unknown as [[number, number, number], [number, number, number]];
  const c: [number, number, number] = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const r = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2 + 0.5;
  const VIEWS: Record<string, [number, number, number]> = {
    'three-quarter': [0.75, 0.32, 0.58],
    'side-left': [1, 0.0001, 0],
    'side-right': [-1, 0.0001, 0],
    front: [0, 0.0001, 1],
    top: [0.0001, 1, 0],
  };
  const elevation = view !== 'three-quarter';
  const fov = elevation ? 6 : 35;
  // elevations: fit the subject's extent across the view (horizontal for sides, from the aspect)
  const span = view === 'side-left' || view === 'side-right' ? Math.max((max[2] - min[2]) / aspect, max[1] - min[1]) : view === 'front' ? Math.max((max[0] - min[0]) / aspect, max[1] - min[1]) : 2 * r;
  const dist = elevation ? ((span / 2) / Math.tan((fov * Math.PI) / 360)) * 1.08 : (r / Math.sin((fov * Math.PI) / 360)) * 1.08;
  const d = VIEWS[view] ?? VIEWS['three-quarter']!;
  const l = Math.hypot(d[0]!, d[1]!, d[2]!);
  return {
    id: `stage.${id}`,
    version: '1.0.0',
    // elevations are for measuring: overcast light, but no haze across the long camera distance
    environment: { model: 'atmosphere.analytic', sunPath: 'winter-north', weather: elevation ? { cloudCover: 0.95, visibility: 1e7, overcastTint: '#d9dce2', groundAlbedo: 0.6 } : 'snow-overcast', hour: 11.5 },
    terrain: { size: Math.max(60, r * 8), resolution: 60, field: { op: 'constant', value: 0 }, surface: { impl: 'surface.snow', params: { seed: 1, coverage: 0.9, tufts: 0.3, holdSlope: 0.7 } } },
    objects: [{ name: 'subject', use: id, seed, params }],
    camera: { position: [c[0] + (d[0]! / l) * dist, elevation ? c[1] + (d[1]! / l) * dist : Math.max(0.6, c[1] + (d[1]! / l) * dist), c[2] + (d[2]! / l) * dist], target: c, fov, near: 1, far: dist * 3 },
  };
}

async function main() {
  if (defaultScene && !['topo', 'groundwater'].includes(q.get('view') ?? '') && !navigator.gpu) {
    throw new Error('This scene needs a WebGPU-capable browser with graphics acceleration enabled. Open the demo over HTTPS, for example in a current Chrome or Edge browser.');
  }
  const W = Number(q.get('w') ?? 1280), H = Number(q.get('h') ?? 720);
  const loading = (percent: number, stage: string) => { status.loading = { percent, stage }; showLoading(percent, stage); };
  loading(3, 'Opening the scene'); await paintLoading();
  const catalog = standardCatalog();
  const recipes: Record<string, { recipe: Recipe; lock?: RecipeLock }> = {};
  let spec: SceneSpec;
  const t0 = performance.now();
  if (q.get('scene')) {
    spec = await json<SceneSpec>(q.get('scene')!);
  } else if (q.get('asset')) {
    const id = q.get('asset')!;
    const seed = Number(q.get('seed') ?? 1);
    const params = q.get('params') ? JSON.parse(q.get('params')!) : {};
    if (id.startsWith('recipe.')) recipes[id] = await loadRecipe(id);
    const asset = id.startsWith('recipe.') ? recipeAsset(recipes[id]!.recipe, catalog, recipes[id]!.lock) : catalog.asset(id);
    const out = asset.build({ seed, params: asset.tier === 'recipe' ? {} : resolveParams(asset, params) });
    const b = bounds(out.mesh);
    spec = assetStage(id, seed, params, [b.min, b.max], q.get('view') ?? 'three-quarter', W / H);
  } else {
    throw new Error('give ?scene=<path> or ?asset=<id>');
  }
  if (q.get('scene') && q.get('seed') !== null) for (const sc of spec.scatter ?? []) sc.seed = plantingSeed(sc.seed, Number(q.get('seed')));
  const startTime = Number(q.get('time') ?? 0);
  const mapMode = q.get('view') === 'groundwater' ? 'groundwater' : 'topo';
  const topo = ['topo', 'groundwater'].includes(q.get('view') ?? '');
  if (topo) { spec.landUse = { ...spec.landUse, seed: spec.landUse?.seed ?? Number(spec.terrain.surface.params.seed ?? 3), guidance: true, ...(mapMode === 'groundwater' ? { groundwater: spec.landUse?.groundwater ?? {} } : {}) }; spec.terrain.resolution = Math.min(128, spec.terrain.resolution); }
  for (const o of topo ? [] : spec.objects ?? []) if (o.use.startsWith('recipe.') && !recipes[o.use]) recipes[o.use] = await loadRecipe(o.use);
  if (q.get('hour')) spec.environment.hour = Number(q.get('hour'));
  if (q.get('asset') && q.get('season') && !spec.environment.seasons) spec.environment.seasons = { start: Number(q.get('season')), secondsPerYear: 160, weather: 'clear-year' };
  // season=<phase>: start the year at this phase (0 midwinter, .25 spring, .5 summer, .75 autumn)
  if (q.get('season') && spec.environment.seasons) spec.environment.seasons.start = Number(q.get('season'));
  status.status = 'building';
  loading(12, topo ? 'Preparing the map' : 'Assembling the landscape');
  const scene = await assembleScene(spec, recipes, topo, (fraction, stage) => loading(12 + fraction * 68, stage));
  const buildMs = ms(t0);
  status.plantingSeed = q.get('scene') && q.get('seed') !== null ? Number(q.get('seed')) : null;

  status.status = 'rendering';
  const canvas = document.querySelector('#scene-canvas');
  canvas.width = W;
  canvas.height = H;
  if (topo) {
    let mapTime = startTime, mapPaused = q.get('paused') === '1';
    const tracker = createTrainMapTracker(spec, scene.paths ?? scene.landscape!.paths);
    const base = document.createElement('canvas'); base.width = W; base.height = H;
    const layers = { geology: mapMode !== 'groundwater', hydrology: true, territories: true };
    let viewport: ReturnType<typeof drawTopographic>['viewport'];
    const renderMarkers = () => {
      canvas.getContext('2d').drawImage(base, 0, 0);
      const markers = tracker(mapTime); status.mapTrains = markers; status.time = mapTime;
      status.mapMarkers = drawTrainMarkers(canvas, markers, viewport);
    };
    const redraw = () => { const map = drawTopographic(base, scene.landscape!, layers, mapMode); status.map = map; viewport = map.viewport; renderMarkers(); };
    redraw();
    loading(100, 'Ready'); finishLoading();
    Object.assign(status, { status: 'done', scene: scene.id, stats: scene.stats, adapter: { architecture: 'canvas2d' }, timings: { buildMs, uploadMs: 0, gpuMs: 0 }, size: [W, H], view: mapMode });
    status.capture = async () => {
      const pixels = canvas.getContext('2d').getImageData(0, 0, W, H).data;
      status.pixels = inspectFrame(new Uint8Array(pixels.buffer), W, H);
      return canvas.toDataURL('image/png');
    };
    if (q.get('headless') !== '1') {
      const mapLoop=createFrameLoop({request:cb=>requestAnimationFrame(cb),cancel:id=>cancelAnimationFrame(id),moving:true,paused:mapPaused,visible:!document.hidden,fps:10,
        draw:async(dt,advance)=>{if(advance)mapTime+=dt;renderMarkers();},
        onError:error=>{status.status='error';status.error=String(error);},
      });
      document.addEventListener('visibilitychange',()=>mapLoop.setVisible(!document.hidden));
      mapLoop.invalidate();
      window.addEventListener('keydown',(e:any)=>{
        if(e.target?.closest?.('input,button,a,select,textarea'))return;
        if(e.key===' '){mapPaused=!mapPaused;status.paused=mapPaused;mapLoop.setPaused(mapPaused);e.preventDefault();}
        if(e.key.toLowerCase()==='r'){mapTime=0;mapLoop.invalidate();}
      });
      const controls = document.createElement('div');
      controls.style.cssText = 'padding:12px;display:flex;gap:20px;align-items:center';
      for (const key of ['geology', 'hydrology', 'territories'] as const) {
        const label = document.createElement('label'), input = document.createElement('input');
        input.type = 'checkbox'; input.checked = layers[key];
        input.addEventListener('change', () => { layers[key] = input.checked; redraw(); });
        label.append(input, key); controls.append(label);
      }
      const switchMap = document.createElement('a'); switchMap.href = mapViewUrl(q, mapMode === 'topo' ? 'groundwater' : 'topo', mapTime, mapPaused); switchMap.addEventListener('click', () => { switchMap.href = mapViewUrl(q, mapMode === 'topo' ? 'groundwater' : 'topo', mapTime, mapPaused); }); switchMap.textContent = mapMode === 'topo' ? 'Groundwater & planting' : 'Topographic survey'; switchMap.style.color = '#cde0c5'; controls.append(switchMap);
      const back = document.createElement('a'); back.href = mapViewUrl(q, undefined, mapTime, mapPaused); back.addEventListener('click', () => { back.href = mapViewUrl(q, undefined, mapTime, mapPaused); }); back.textContent = 'Return to landscape'; back.style.color = '#cde0c5'; controls.append(back); document.body.append(controls);
    }
    return;
  }
  loading(84, 'Preparing the first view'); await paintLoading();
  const renderer = await createRenderer({ width: W, height: H, canvas, software: q.get('software') === '1' });
  const t1 = performance.now();
  const posed = poseScene(scene, startTime, catalog);
  const trainState = posed.trains;
  if (q.get('scene') && ['wide', 'overview'].includes(q.get('view') ?? '')) {
    const overview = q.get('view') === 'overview';
    const size = spec.terrain.size;
    const t = overview ? [0, scene.focus[1], 0] as [number, number, number] : scene.focus;
    const radius = size * (overview ? 0.5 : 0.22);
    scene.camera = { ...scene.camera, position: [t[0] - radius, t[1] + radius * (overview ? 1.1 : 0.6), t[2] - radius], target: t, fov: 48, far: size * 4 };
  }
  loading(89, 'Preparing the scene for display'); await paintLoading();
  renderer.load(scene);
  const uploadMs = ms(t1);
  loading(95, 'Drawing the first view'); await paintLoading();
  const { gpuMs, ...visibility } = await renderer.render();
  loading(100, 'Ready'); finishLoading();
  Object.assign(status, { status: 'done', visibility, scene: scene.id, stats: scene.stats, adapter: renderer.adapterInfo, timings: { buildMs, uploadMs, gpuMs }, size: [W, H], time: startTime, trains: trainState, season: scene.season });

  status.capture = async () => {
    const px = await renderer.capture();
    status.pixels = inspectFrame(px, W, H);
    const c2 = document.createElement('canvas');
    c2.width = W;
    c2.height = H;
    const ctx = c2.getContext('2d');
    const img = ctx.createImageData(W, H);
    img.data.set(px);
    ctx.putImageData(img, 0, 0);
    return c2.toDataURL('image/png');
  };

  // interactive camera when a person is looking: drag orbits, wheel zooms, [F] focuses on the train.
  // With focus on, the orbit centre rides with the leading vehicle and the orbit turns with its heading,
  // so a chosen angle (say, three-quarter front from above) holds while the train runs through curves.
  if (q.get('headless') !== '1') {
    const cam: CameraState = { ...scene.camera, far: Math.max(scene.camera.far, 6000) };
    const leadTrain = scene.trains.find((t) => t.motion) ?? scene.trains[0];
    const leadPose = (): { at: [number, number, number]; heading: number } | null => {
      if (!leadTrain) return null;
      const m = scene.instances[leadTrain.vehicles[0]!.body]!.transform;
      return { at: [m[12]!, m[13]! + 2, m[14]!], heading: Math.atan2(m[8]!, m[10]!) };
    };
    let focus = Boolean(scene.rig?.camera?.follow);
    let target: [number, number, number] = [...cam.target];
    // orbit from the scene's camera; in focus, relative to the train's position and heading
    let dist = 1, yaw = 0, pitch = 0;
    const fromCamera = (pos: [number, number, number], tgt: [number, number, number], heading: number) => {
      const dx = pos[0] - tgt[0], dy = pos[1] - tgt[1], dz = pos[2] - tgt[2];
      dist = Math.max(1, Math.hypot(dx, dy, dz));
      yaw = Math.atan2(dx, dz) - heading;
      pitch = Math.asin(Math.max(-1, Math.min(1, dy / dist)));
    };
    const lp0 = leadPose();
    if (focus && lp0) fromCamera(cam.position, lp0.at, lp0.heading);
    else fromCamera(cam.position, target, 0);
    const redraw = async () => {
      const lp = focus ? leadPose() : null;
      if (lp) target = lp.at;
      const a = yaw + (lp ? lp.heading : 0);
      cam.target = target;
      cam.position = [target[0] + Math.sin(a) * Math.cos(pitch) * dist, target[1] + Math.sin(pitch) * dist, target[2] + Math.cos(a) * Math.cos(pitch) * dist];
      status.visibility = await renderer.render(cam);
      counters.frames++;
    };
    const toggleFocus = () => {
      const lp = leadPose();
      if (!lp) return;
      // keep the view where it is on the switch: re-express the orbit in the new frame
      const pos: [number, number, number] = [...cam.position];
      focus = !focus;
      if (focus) fromCamera(pos, lp.at, lp.heading);
      else fromCamera(pos, target, 0);
      loop.invalidate();
    };

    // animation: moving trains roll in real time, seasons turn; HUD shows time, speed and season
    const moving = scene.trains.some((t) => t.motion) || Boolean(scene.rig?.environment.seasons);
    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const hud = document.createElement('div');
    hud.setAttribute('style', 'position:fixed;left:12px;top:10px;font:13px ui-monospace,monospace;color:#fff;text-shadow:0 1px 2px #000;pointer-events:none');
    document.body.appendChild(hud);
    let paused = q.get('paused') === '1', simTime = startTime;
    const counters={frames:1,updates:0};status.rendering=counters;
    let sceneDirty=false;
    let states = trainState;
    const tracker = createTrainMapTracker(spec, scene.paths ?? {});
    let minimap: any = null, mapBase: any = null, miniViewport: ReturnType<typeof drawMinimapBase> | null = null;
    if (q.get('scene') && scene.groundCover) {
      const button = document.createElement('div'); button.id = 'minimap'; button.setAttribute('role', 'img'); button.setAttribute('aria-label', 'Topographic minimap showing train position');
      button.style.cssText = 'position:absolute;left:12px;bottom:12px;width:min(240px,32vw);padding:0;overflow:hidden;border:1px solid #f1f2e6;border-radius:10px;background:#f0eddf;box-shadow:0 3px 18px #0008;pointer-events:none;color:#273b31';
      minimap = document.createElement('canvas'); minimap.width = 256; minimap.height = 256; minimap.style.cssText = 'width:100%;height:auto';
      mapBase = document.createElement('canvas'); mapBase.width = 256; mapBase.height = 256; miniViewport = drawMinimapBase(mapBase, scene);
      const caption = document.createElement('div'); caption.textContent = 'Train position'; caption.style.cssText = 'padding:6px;font:12px system-ui';
      button.append(minimap, caption); document.querySelector('#scene-frame').append(button);
    }
    const showHud = () => {
      status.paused=paused;
      const markers = tracker(simTime); status.mapTrains = markers; status.time = simTime; status.trains = states;
      if (minimap && miniViewport) { minimap.getContext('2d').drawImage(mapBase, 0, 0); status.minimap = drawTrainMarkers(minimap, markers, miniViewport, false); }
      const season = scene.season ? `   ${MONTHS[Math.floor(scene.season.phase * 12 + 11.5) % 12]} · ${scene.season.name}` : '';
      const keys = moving ? '[space] pause  [R] restart  ' : '';
      hud.textContent = `t ${simTime.toFixed(1)} s${season}   ` + states.map((st) => `${st.name} ${(st.v * 3.6).toFixed(0)} km/h`).join('   ') + `   ${keys}[F] focus${focus ? ' (on)' : ''}  drag: orbit  wheel: zoom  [M] topo map  [G] groundwater${paused ? '   PAUSED' : ''}`;
    };
    window.addEventListener('keydown', (e: any) => {
      if (e.target?.closest?.('input,button,a,select,textarea')) return;
      if ((e.key === 'm' || e.key === 'M') && q.get('scene')) window.location.href = mapViewUrl(q, 'topo', simTime, paused);
      if ((e.key === 'g' || e.key === 'G') && q.get('scene')) window.location.href = mapViewUrl(q, 'groundwater', simTime, paused);
      if (e.key === ' ') { paused = !paused; loop.setPaused(paused); e.preventDefault(); }
      if (e.key === 'r' || e.key === 'R') { simTime = 0; sceneDirty=true; loop.invalidate(); }
      if (e.key === 'f' || e.key === 'F') toggleFocus();
      showHud();
    });
    showHud();
    const loop=createFrameLoop({request:cb=>requestAnimationFrame(cb),cancel:id=>cancelAnimationFrame(id),moving,paused,visible:!document.hidden,
      draw:async(dt,advance)=>{
        if(advance)simTime+=dt;
        if(advance||sceneDirty){
          states=poseScene(scene,simTime,catalog).trains;
          if(scene.rig?.environment.seasons)renderer.updateEnvironment(scene);
          renderer.updateInstances(scene);counters.updates++;sceneDirty=false;
        }
        await redraw();showHud();
      },
      onError:(error)=>{status.status='error';status.error=String(error);},
    });
    document.addEventListener('visibilitychange',()=>loop.setVisible(!document.hidden));
    loop.invalidate();
    let drag: [number, number] | null = null;
    canvas.addEventListener('pointerdown', (e: any) => { drag = [e.clientX, e.clientY]; });
    window.addEventListener('pointerup', () => { drag = null; });
    window.addEventListener('pointermove', (e: any) => {
      if (!drag) return;
      yaw -= (e.clientX - drag[0]) * 0.005;
      pitch = Math.max(-0.15, Math.min(1.5, pitch + (e.clientY - drag[1]) * 0.005));
      drag = [e.clientX, e.clientY];
      loop.invalidate();
    });
    canvas.addEventListener('wheel', (e: any) => {
      dist = Math.max(3, Math.min(2500, dist * Math.exp(e.deltaY * 0.001)));
      loop.invalidate();
      e.preventDefault();
    }, { passive: false });

  }
}

main().catch((e: unknown) => {
  finishLoading(e instanceof Error ? e.message : String(e));
  status.status = 'error';
  status.error = e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e);
  const pre = document.createElement('pre');
  pre.textContent = defaultScene ? (e instanceof Error ? e.message : String(e)) : String(status.error);
  document.body.appendChild(pre);
});
