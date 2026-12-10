import {meshBox,transformBox,seatBox,frustumPlanes,boxVisible,grassInRange,maxSeasonPresence,type Box} from './visibility.ts';
// A raw WebGPU backend for SceneData. No engine, no dependencies: it uploads plain typed arrays and
// draws them with one shadow pass and one multisampled main pass, using the atmosphere's own WGSL for
// sky and fog. It can present to a canvas and read pixels back for captures.
//
// WebGPU types are not available offline here, so GPU objects are typed loosely (Gpu = any). Adopting
// @webgpu/types is a follow-up once package installs are possible.

import { useDetailed } from './detail.ts';
import { invert, lookAt, multiply, orthographic, perspective } from '@ee/math';
import type { SceneData } from '@ee/scene';
import { FOLIAGE_WGSL, BLIT_WGSL, FRAME_STRUCT_WGSL, FRAME_WGSL, INSTANCES_WGSL, MESH_WGSL, SHADOW_WGSL, SKY_PASS_WGSL } from './shaders.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Gpu = any;
declare const navigator: { gpu?: Gpu };
declare const GPUBufferUsage: { VERTEX: number; INDEX: number; UNIFORM: number; STORAGE: number; COPY_DST: number; COPY_SRC: number; MAP_READ: number };
declare const GPUTextureUsage: { RENDER_ATTACHMENT: number; COPY_SRC: number; TEXTURE_BINDING: number };
declare const GPUMapMode: { READ: number };

export interface RendererOptions {
  width: number;
  height: number;
  /** An HTMLCanvasElement to present to; omit for offscreen capture only. */
  canvas?: Gpu;
  /** Ask for the fallback (software) adapter. */
  software?: boolean;
  shadowMapSize?: number;
  /** Half-size of the shadow box around the scene's focus, metres. */
  shadowExtent?: number;
}

export interface CameraState {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  near: number;
  far: number;
}

export interface Renderer {
  adapterInfo: Record<string, string>;
  load(scene: SceneData): void;
  /** Re-upload instance transforms after they changed (moving trains); meshes stay as loaded. */
  updateInstances(scene: SceneData): void;
  /** Re-upload the atmosphere after scene.atmosphere changed (time-lapse); scene.season is read every frame. */
  updateEnvironment(scene: SceneData): void;
  render(camera?: CameraState): Promise<{ gpuMs: number; visibleInstances: number; drawnTriangles: number; shadowTriangles:number }>;
  /** RGBA8 pixels of the last frame, row 0 at the top. */
  capture(): Promise<Uint8Array>;
  readonly width: number;
  readonly height: number;
}

interface DrawMesh {
  id: string;
  box:Box;
  ground:boolean;
  presence:number[];
  padding:number;
  shadowInst:Gpu;shadowBind:Gpu;shadowCount:number;
  data:Float32Array;shadowData:Float32Array;
  previous:Float32Array;previousShadow:Float32Array;
  /** Indices into scene.instances drawn with this mesh, in buffer order. */
  members: number[];
  vbuf: Gpu;
  sbuf: Gpu;
  ibuf: Gpu;
  groups: { start: number; count: number; bind: Gpu; presence:number[]; active:boolean }[];
  inst: Gpu;
  instBind: Gpu;
  count: number;
}

const SAMPLES = 4;

export async function createRenderer(opts: RendererOptions): Promise<Renderer> {
  if (!navigator.gpu) throw new Error('WebGPU is not available in this browser (navigator.gpu missing; it also needs a secure context such as localhost)');
  const adapter = await navigator.gpu.requestAdapter(opts.software ? { forceFallbackAdapter: true } : { powerPreference: 'high-performance' });
  if (!adapter) throw new Error(opts.software ? 'no fallback WebGPU adapter' : 'no WebGPU adapter');
  const device = await adapter.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize, maxBufferSize: adapter.limits.maxBufferSize } });
  let failure: Error | null = null;
  const failed = (message: string) => { failure ??= new Error(message); };
  device.addEventListener('uncapturederror', (event: Gpu) => failed('WebGPU validation: ' + event.error.message));
  void device.lost.then((info: Gpu) => failed('WebGPU device lost (' + info.reason + '): ' + info.message));
  const assertHealthy = () => { if (failure) throw failure; };
  const info = adapter.info ?? {};
  const adapterInfo: Record<string, string> = { vendor: String(info.vendor ?? ''), architecture: String(info.architecture ?? ''), description: String(info.description ?? ''), fallback: String(Boolean(opts.software)) };
  const W = opts.width, H = opts.height;
  const shadowSize = opts.shadowMapSize ?? 2048;
  const shadowExtent = opts.shadowExtent ?? 70;

  const color = device.createTexture({ size: [W, H], format: 'rgba8unorm', sampleCount: SAMPLES, usage: GPUTextureUsage.RENDER_ATTACHMENT });
  const output = device.createTexture({ size: [W, H], format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC | GPUTextureUsage.TEXTURE_BINDING });
  const depth = device.createTexture({ size: [W, H], format: 'depth24plus', sampleCount: SAMPLES, usage: GPUTextureUsage.RENDER_ATTACHMENT });
  const shadow = device.createTexture({ size: [shadowSize, shadowSize], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
  const frameBuf = device.createBuffer({ size: 224, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const atmosBuf = device.createBuffer({ size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const shadowSampler = device.createSampler({ compare: 'less', magFilter: 'linear', minFilter: 'linear' });

  let scene: SceneData | null = null;
  let draws: DrawMesh[] = [];
  let pipelines: { mesh: Gpu; shadow: Gpu; sky: Gpu; frameBind: Gpu; shadowFrameBind: Gpu } | null = null;
  let blit: { pipe: Gpu; bind: Gpu; ctx: Gpu } | null = null;

  const vertexLayout = {
    arrayStride: 36,
    attributes: [
      { shaderLocation: 0, offset: 0, format: 'float32x3' },
      { shaderLocation: 1, offset: 12, format: 'float32x3' },
      { shaderLocation: 2, offset: 24, format: 'float32x3' },
    ],
  };
  // Season keys (4 × rgba), dither and pivot: 21 floats per vertex, in a second buffer.
  const seasonLayout = {
    arrayStride: 84,
    attributes: [
      { shaderLocation: 3, offset: 0, format: 'float32x4' },
      { shaderLocation: 4, offset: 16, format: 'float32x4' },
      { shaderLocation: 5, offset: 32, format: 'float32x4' },
      { shaderLocation: 6, offset: 48, format: 'float32x4' },
      { shaderLocation: 7, offset: 64, format: 'float32' },
      { shaderLocation: 8, offset: 68, format: 'float32x4' },
    ],
  };

  let groundBuf: Gpu;
  function buildPipelines(wgsl: string) {
    const module = device.createShaderModule({ code: FOLIAGE_WGSL + wgsl + FRAME_STRUCT_WGSL + FRAME_WGSL + INSTANCES_WGSL + MESH_WGSL + SKY_PASS_WGSL });
    const frameLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: 3, buffer: { type: 'uniform' } },
        { binding: 1, visibility: 3, buffer: { type: 'uniform' } },
        { binding: 2, visibility: 2, texture: { sampleType: 'depth' } },
        { binding: 3, visibility: 2, sampler: { type: 'comparison' } },
        { binding: 4, visibility: 3, buffer: { type: 'read-only-storage' } },
      ],
    });
    const shadowFrameLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: 3, buffer: { type: 'uniform' } },
        { binding: 4, visibility: 3, buffer: { type: 'read-only-storage' } },
      ],
    });
    const matLayout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: 3, buffer: { type: 'uniform' } }] });
    const instLayout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: 1, buffer: { type: 'read-only-storage' } }] });
    const emptyLayout = device.createBindGroupLayout({ entries: [] });
    const mesh = device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [frameLayout, matLayout, instLayout] }),
      vertex: { module, entryPoint: 'vs', buffers: [vertexLayout, seasonLayout] },
      fragment: { module, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
      multisample: { count: SAMPLES, alphaToCoverageEnabled:true },
    });
    // The shadow pass reads nothing but the frame matrices and the instances.
    const shadowModule = device.createShaderModule({ code: FOLIAGE_WGSL + FRAME_STRUCT_WGSL + INSTANCES_WGSL + SHADOW_WGSL });
    const shadowPipe = device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [shadowFrameLayout, matLayout, instLayout] }),
      vertex: { module: shadowModule, entryPoint: 'vsShadow', buffers: [vertexLayout, seasonLayout] },
      fragment: { module: shadowModule, entryPoint: 'fsShadow', targets: [] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less', depthBias: 2, depthBiasSlopeScale: 2.5 },
    });
    const sky = device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [frameLayout] }),
      vertex: { module, entryPoint: 'vsSky' },
      fragment: { module, entryPoint: 'fsSky', targets: [{ format: 'rgba8unorm' }] },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'always' },
      multisample: { count: SAMPLES },
    });
    const frameBind = device.createBindGroup({
      layout: frameLayout,
      entries: [
        { binding: 0, resource: { buffer: frameBuf } },
        { binding: 1, resource: { buffer: atmosBuf } },
        { binding: 2, resource: shadow.createView() },
        { binding: 3, resource: shadowSampler },
        { binding: 4, resource: { buffer: groundBuf } },
      ],
    });
    const shadowFrameBind = device.createBindGroup({ layout: shadowFrameLayout, entries: [{ binding: 0, resource: { buffer: frameBuf } }, { binding: 4, resource: { buffer: groundBuf } }] });
    return { mesh, shadow: shadowPipe, sky, frameBind, shadowFrameBind, matLayout, instLayout, emptyBind: device.createBindGroup({ layout: emptyLayout, entries: [] }) };
  }

  let extra: { matLayout: Gpu; instLayout: Gpu; emptyBind: Gpu } | null = null;

  function load(s: SceneData) {
    detailState.clear();
    scene = s;
    const cover = s.groundCover;
    const grid = new Float32Array(Math.max(8, 4 + (cover?.heights.length ?? 0) + (cover?.colorKeys?.length ?? 0) + (cover?.snow?cover.snow.depths.length*2:0)));
    if (cover) { grid.set([cover.size, cover.resolution, cover.detailNear ?? 0, cover.detailFar ?? 0]); grid.set(cover.heights, 4); if (cover.colorKeys) grid.set(cover.colorKeys, 4 + cover.heights.length); if(cover.snow){const offset=4+cover.heights.length+(cover.colorKeys?.length??0);grid.set(cover.snow.depths,offset);grid.set(cover.snow.thresholds,offset+cover.snow.depths.length);} }
    groundBuf = device.createBuffer({ size: grid.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(groundBuf, 0, grid);
    const p = buildPipelines(s.atmosphere.wgsl);
    pipelines = p;
    extra = p;
    device.queue.writeBuffer(atmosBuf, 0, s.atmosphere.packed);
    const byMesh = new Map<string, number[]>();
    s.instances.forEach((inst, k) => {
      byMesh.set(inst.mesh, [...(byMesh.get(inst.mesh) ?? []), k]);
      if (inst.detail) byMesh.set(inst.detail.mesh, [...(byMesh.get(inst.detail.mesh) ?? []), k]);
    });
    const matCache = new Map<string, Gpu>();
    draws = [];
    for (const m of s.meshes) {
      const list = byMesh.get(m.id);
      if (!list || list.length === 0) continue;
      const nv = m.mesh.positions.length / 3;
      const inter = new Float32Array(nv * 9);
      for (let v = 0; v < nv; v++) {
        inter.set(m.mesh.positions.subarray(v * 3, v * 3 + 3), v * 9);
        inter.set(m.mesh.normals.subarray(v * 3, v * 3 + 3), v * 9 + 3);
        inter.set(m.mesh.colors.subarray(v * 3, v * 3 + 3), v * 9 + 6);
      }
      const vbuf = device.createBuffer({ size: inter.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(vbuf, 0, inter);
      const presence=[0,0,0,0];let padding=0;
      const S = 21;
      const sea = new Float32Array(nv * S);
      const M = m.mesh;
      for (let v = 0; v < nv; v++) {
        if (M.seasons) sea.set(M.seasons.subarray(v * 16, v * 16 + 16), v * S);
        else for (let k = 0; k < 4; k++) sea.set([M.colors[v * 3]!, M.colors[v * 3 + 1]!, M.colors[v * 3 + 2]!, 1], v * S + k * 4);
        for(let k=0;k<4;k++)presence[k]=Math.max(presence[k]!,M.seasons?.[v*16+k*4+3]??1);
        padding=Math.max(padding,M.pivots?.[v*4+3]??0);
        sea[v * S + 16] = M.dither?.[v] ?? 0;
        if (M.pivots) sea.set(M.pivots.subarray(v * 4, v * 4 + 4), v * S + 17);
        else sea.set([M.positions[v * 3]!, M.positions[v * 3 + 1]!, M.positions[v * 3 + 2]!, -1], v * S + 17);
      }
      const sbuf = device.createBuffer({ size: sea.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(sbuf, 0, sea);
      const ibuf = device.createBuffer({ size: Math.max(4, m.mesh.indices.byteLength), usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(ibuf, 0, m.mesh.indices);
      const instData = new Float32Array(list.length * 16);
      list.forEach((idx, k) => instData.set(s.instances[idx]!.transform, k * 16));
      const inst = device.createBuffer({ size: instData.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(inst, 0, instData);
      const groups = m.mesh.groups.map((g) => {
        const spec = m.materials[g.material] ?? { baseColor: [1, 0, 1], roughness: 0.5, metalness: 0 };
        const key = JSON.stringify([g.material,m.id==='terrain',spec]);
        let bind = matCache.get(key);
        if (!bind) {
          const e = (spec as { emissive?: number[] }).emissive ?? [0, 0, 0];
          const thin = g.material.startsWith('foliage.');
          // Positive z values seat foliage; negative values select snow blanket, soil tint and deposits.
          const conforms = g.material === 'foliage.grass' || g.material === 'foliage.flower' || g.material === 'foliage.tuft';
          const data = new Float32Array([...spec.baseColor, spec.roughness, e[0]!, e[1]!, e[2]!, spec.metalness, thin ? 0.28 : 0, thin ? 0.22 : 0, g.material==='snow'&&cover?.snow ? -3 : g.material==='snow.cover' ? -1 : m.id==='terrain'&&g.material==='terrain'&&cover?.snow ? -2 : g.material === 'foliage.tuft' ? 2 : conforms ? 1 : 0, cover?.colorKeys ? g.material === 'foliage.grass' ? 0.72 : g.material === 'foliage.tuft' ? 0.22 : 0 : 0]);
          const buf = device.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
          device.queue.writeBuffer(buf, 0, data);
          bind = device.createBindGroup({ layout: p.matLayout, entries: [{ binding: 0, resource: { buffer: buf } }] });
          matCache.set(key, bind);
        }
        const groupPresence=M.seasons?[0,0,0,0]:[1,1,1,1];
        if(M.seasons)for(let i=g.start;i<g.start+g.count;i++)for(let k=0;k<4;k++)groupPresence[k]=Math.max(groupPresence[k]!,M.seasons[M.indices[i]!*16+k*4+3]!);
        return {start:g.start,count:g.count,bind,presence:groupPresence,active:true};
      });
      const shadowInst=device.createBuffer({size:instData.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
      draws.push({id:m.id,box:meshBox(M.positions),ground:M.groups.every(g=>['foliage.grass','foliage.flower','foliage.tuft'].includes(g.material)),presence,padding,
        members:list,vbuf,sbuf,ibuf,groups,inst,instBind:device.createBindGroup({layout:p.instLayout,entries:[{binding:0,resource:{buffer:inst}}]}),count:0,
        shadowInst,shadowBind:device.createBindGroup({layout:p.instLayout,entries:[{binding:0,resource:{buffer:shadowInst}}]}),shadowCount:0,
        data:new Float32Array(instData.length),shadowData:new Float32Array(instData.length),previous:new Float32Array(0),previousShadow:new Float32Array(0)});
    }
  }

  function updateInstances(s:SceneData){scene=s;}

  function updateEnvironment(s: SceneData) {
    scene = s;
    device.queue.writeBuffer(atmosBuf, 0, s.atmosphere.packed);
  }

  const detailState = new Map<number, boolean>();
  function updateDraws(cam:CameraState,vp:ArrayLike<number>,lightVP:ArrayLike<number>){
    if(!scene)return;
    const planes=frustumPlanes(vp),lightPlanes=frustumPlanes(lightVP);
    scene.instances.forEach((instance,i)=>{
      if(!instance.detail)return;
      const m=instance.transform,distance=(m[12]!-cam.position[0])**2+(m[13]!-cam.position[1])**2+(m[14]!-cam.position[2])**2;
      detailState.set(i,useDetailed(distance,instance.detail.distance,detailState.get(i)));
    });
    const upload=(buffer:Gpu,data:Float32Array,count:number,previous:Float32Array)=>{
      const next=data.subarray(0,count*16);
      if(next.length!==previous.length||next.some((v,i)=>v!==previous[i])){
        if(next.length)device.queue.writeBuffer(buffer,0,next);
        return next.slice();
      }
      return previous;
    };
    for(const d of draws){
      d.count=0;d.shadowCount=0;
      for(const g of d.groups)g.active=maxSeasonPresence(g.presence,scene.season?.phase??0)>0;
      if(maxSeasonPresence(d.presence,scene.season?.phase??0)<=0)continue;
      for(const i of d.members){
        const instance=scene.instances[i]!;
        const mesh=instance.detail&&detailState.get(i)?instance.detail.mesh:instance.mesh;
        if(mesh!==d.id)continue;
        let box=transformBox(d.box,instance.transform,d.padding);
        if(d.ground&&!grassInRange(box,cam.position,scene.groundCover?.detailFar??0))continue;
        if(d.ground&&scene.groundCover)box=seatBox(box,instance.transform[13]!,scene.groundCover);
        if(boxVisible(box,planes)){d.data.set(instance.transform,d.count++*16);}
        // Shadow casters use the light volume, independently of the viewing frustum.
        if(boxVisible(box,lightPlanes)){d.shadowData.set(instance.transform,d.shadowCount++*16);}
      }
      d.previous=upload(d.inst,d.data,d.count,d.previous);
      d.previousShadow=upload(d.shadowInst,d.shadowData,d.shadowCount,d.previousShadow);
    }
  }

  async function render(camera?: CameraState) {
    if (!scene || !pipelines || !extra) throw new Error('render: no scene loaded');
    const cam = camera ?? scene.camera;
    const view = lookAt(cam.position, cam.target);
    const proj = perspective((cam.fov * Math.PI) / 180, W / H, cam.near, cam.far);
    const vp = multiply(proj, view);
    const sun = scene.atmosphere.state.sunDirection;
    const f = scene.focus;
    const lightView = lookAt([f[0] + sun[0] * 400, f[1] + sun[1] * 400, f[2] + sun[2] * 400], f, Math.abs(sun[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0]);
    const lightVP = multiply(orthographic(-shadowExtent, shadowExtent, -shadowExtent, shadowExtent, 1, 900), lightView);
    updateDraws(cam,vp,lightVP);
    const exposure = scene.atmosphere.state.exposure;
    const shadowOn = sun[1] > 0.02 ? 1 : 0;
    const frame = new Float32Array(56);
    frame.set(vp, 0);
    frame.set(invert(vp), 16);
    frame.set(lightVP, 32);
    frame.set([cam.position[0], cam.position[1], cam.position[2], exposure], 48);
    frame.set([1 / shadowSize, shadowOn * 0.85, scene.season?.phase ?? 0, scene.groundCover?.snow ? scene.groundCover.snow.seasonal ? maxSeasonPresence([1,0,0,0],scene.season?.phase??0) : 1 : 0], 52);
    device.queue.writeBuffer(frameBuf, 0, frame);

    const enc = device.createCommandEncoder();
    const sp = enc.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: shadow.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
    if (shadowOn) {
      sp.setPipeline(pipelines.shadow);
      sp.setBindGroup(0, pipelines.shadowFrameBind);
      for (const d of draws) {
        if(!d.shadowCount)continue;
        sp.setVertexBuffer(0, d.vbuf);
        sp.setVertexBuffer(1, d.sbuf);
        sp.setIndexBuffer(d.ibuf, 'uint32');
        sp.setBindGroup(2, d.shadowBind);
        for (const g of d.groups) { if(!g.active)continue;sp.setBindGroup(1, g.bind); sp.drawIndexed(g.count, d.shadowCount, g.start, 0, 0); }
      }
    }
    sp.end();
    const mp = enc.beginRenderPass({
      colorAttachments: [{ view: color.createView(), resolveTarget: output.createView(), clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: 'clear', storeOp: 'discard' }],
      depthStencilAttachment: { view: depth.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
    });
    mp.setPipeline(pipelines.sky);
    mp.setBindGroup(0, pipelines.frameBind);
    mp.draw(3);
    mp.setPipeline(pipelines.mesh);
    mp.setBindGroup(0, pipelines.frameBind);
    for (const d of draws) {
      if(!d.count)continue;
      mp.setVertexBuffer(0, d.vbuf);
      mp.setVertexBuffer(1, d.sbuf);
      mp.setIndexBuffer(d.ibuf, 'uint32');
      mp.setBindGroup(2, d.instBind);
      for (const g of d.groups) {
        if(!g.active)continue;
        mp.setBindGroup(1, g.bind);
        mp.drawIndexed(g.count, d.count, g.start, 0, 0);
      }
    }
    mp.end();
    if (opts.canvas) {
      if (!blit) {
        const ctx = opts.canvas.getContext('webgpu');
        const format = navigator.gpu.getPreferredCanvasFormat();
        ctx.configure({ device, format, alphaMode: 'opaque' });
        const module = device.createShaderModule({ code: BLIT_WGSL });
        const pipe = device.createRenderPipeline({ layout: 'auto', vertex: { module, entryPoint: 'vsBlit' }, fragment: { module, entryPoint: 'fsBlit', targets: [{ format }] } });
        blit = { pipe, ctx, bind: device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: output.createView() }] }) };
      }
      const bp = enc.beginRenderPass({ colorAttachments: [{ view: blit.ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 1 } }] });
      bp.setPipeline(blit.pipe);
      bp.setBindGroup(0, blit.bind);
      bp.draw(3);
      bp.end();
    }
    const t0 = Date.now();
    device.queue.submit([enc.finish()]);
    await device.queue.onSubmittedWorkDone();
    assertHealthy();
    return { gpuMs: Date.now() - t0, visibleInstances: draws.reduce((n, d) => n + d.count, 0), drawnTriangles: draws.reduce((n, d) => n + d.groups.reduce((s, g) => s + (g.active?g.count/3:0), 0) * d.count, 0),shadowTriangles:draws.reduce((n,d)=>n+d.groups.reduce((s,g)=>s+(g.active?g.count/3:0),0)*d.shadowCount,0) };
  }

  async function capture(): Promise<Uint8Array> {
    const row = Math.ceil((W * 4) / 256) * 256;
    const buf = device.createBuffer({ size: row * H, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = device.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: output }, { buffer: buf, bytesPerRow: row }, [W, H]);
    device.queue.submit([enc.finish()]);
    try { await buf.mapAsync(GPUMapMode.READ); }
    catch (error) { buf.destroy(); assertHealthy(); throw error; }
    assertHealthy();
    const src = new Uint8Array(buf.getMappedRange());
    const out = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) out.set(src.subarray(y * row, y * row + W * 4), y * W * 4);
    buf.unmap();
    buf.destroy();
    return out;
  }

  return { adapterInfo, load, updateInstances, updateEnvironment, render, capture, width: W, height: H };
}
