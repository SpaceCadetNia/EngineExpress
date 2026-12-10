import {Rng,deriveSeed} from '@ee/random';
import {smoothstep} from '@ee/math';
import {MeshWriter,type MeshData} from '@ee/mesh';
import {srgb} from '@ee/material';
import {normalFromHeight,type TerrainQuery} from './contract.ts';
import type {GridRegion} from './mesher.ts';

export interface SnowCoverParams {
 seed:number;
 /** Characteristic accumulation in metres, independent of ground color. */
 depth:number;
 /** Spacing of rounded drifts in metres. */
 pillowScale:number;
 /** Prevailing drift orientation in radians, not tied to the camera. */
 wind?:number;
}
export interface SnowCover extends TerrainQuery {depthAt(x:number,z:number):number;referenceDepth:number}
/** Deep, well-retained deposits establish first; thin exposed spots fill last. */
export function snowPatchThreshold(depth:number,referenceDepth:number):number {
 const fullness=referenceDepth>0?Math.max(0,Math.min(1,(depth/referenceDepth-.35)/.65)):0;
 return .8-.75*fullness;
}
type Pillow={x:number;z:number;rx:number;rz:number;cos:number;sin:number;weight:number};

/** Overlapping compact pillows merge over a continuous base layer. The field is world anchored,
 * so extending or tiling the mesh does not move an existing drift. Soil stays available separately. */
export function snowCover(soil:TerrainQuery,params:SnowCoverParams,limit?:(x:number,z:number,soilHeight:number,depth:number)=>number):SnowCover {
 if(!Number.isFinite(params.depth)||params.depth<0||!Number.isFinite(params.pillowScale)||params.pillowScale<=0||!Number.isFinite(params.wind??0))throw new Error('snowCover requires nonnegative finite depth, positive pillowScale and finite wind');
 const cells=new Map<string,Pillow>();
 const spacing=params.pillowScale;
 const pillow=(ix:number,iz:number)=>{
  const key=`${ix},${iz}`;
  let p=cells.get(key);
  if(!p){
   const rng=new Rng(deriveSeed(params.seed,'snow-pillow',key));
   const a=(params.wind??.35)+rng.range(-.4,.4);
   p={x:(ix+rng.range(.25,.75))*spacing,z:(iz+rng.range(.25,.75))*spacing,rx:spacing*rng.range(.75,1.05),rz:spacing*rng.range(.5,.8),cos:Math.cos(a),sin:Math.sin(a),weight:rng.range(.65,1.3)};
   cells.set(key,p);
  }
  return p;
 };
 const depthAt=(x:number,z:number)=>{
  if(params.depth===0)return 0;
  const ix=Math.floor(x/spacing),iz=Math.floor(z/spacing);
  let accumulation=0;
  // Two neighbor rings cover every rotated pillow's support, avoiding seams at cell boundaries.
  for(let j=iz-2;j<=iz+2;j++)for(let i=ix-2;i<=ix+2;i++){
   const p=pillow(i,j),dx=x-p.x,dz=z-p.z;
   const u=(dx*p.cos+dz*p.sin)/p.rx,v=(-dx*p.sin+dz*p.cos)/p.rz;
   const r=1-u*u-v*v;
   if(r>0)accumulation+=r*r*r*p.weight;
  }
  const retention=smoothstep(.35,.9,soil.normalAt(x,z)[1]);
  const d=params.depth*(.35+.95*(1-Math.exp(-accumulation)))*retention;
  return limit?Math.max(0,Math.min(d,limit(x,z,soil.heightAt(x,z),d))):d;
 };
 const heightAt=(x:number,z:number)=>soil.heightAt(x,z)+depthAt(x,z);
 return {referenceDepth:params.depth,depthAt,heightAt,normalAt:(x,z)=>normalFromHeight(heightAt,x,z,.08)};
}

/** Geometric snow remains rooted at the original soil, so season scaling settles it rather than
 * lifting grass onto the snow. A zero seasonal presence clips the whole surface in existing backends. */
export function meshSnowCover(soil:TerrainQuery,snow:SnowCover,region:GridRegion,seasonal=true,edgeFade=0):MeshData {
 const w=new MeshWriter().material('snow.cover');
 const white=srgb('#f0f3fa');
 const smoothEdge=(x:number,z:number)=>edgeFade>0?smoothstep(0,edgeFade,Math.min(x-region.x0,z-region.z0,region.x0+region.width-x,region.z0+region.depth-z)):1;
 // A halo shares the same world-space neighbors at tile borders. Reusing heights also avoids
 // evaluating the terrain and snow field four extra times per vertex just to form its normal.
 const haloStride=region.cols+3, dx=region.width/region.cols,dz=region.depth/region.rows;
 const heights=new Float64Array(haloStride*(region.rows+3)),bases=new Float64Array(heights.length);
 for(let r=-1;r<=region.rows+1;r++)for(let c=-1;c<=region.cols+1;c++){
  const x=region.x0+c*dx,z=region.z0+r*dz,i=(r+1)*haloStride+c+1;
  bases[i]=soil.heightAt(x,z);
  heights[i]=bases[i]!+snow.depthAt(x,z)*smoothEdge(x,z);
 }
 const keys=(seasonal?[1,0,0,0]:[1,1,1,1]).map(p=>[...white,p] as [number,number,number,number]);
 const ids:number[]=[],depths:number[]=[];
 for(let r=0;r<=region.rows;r++)for(let c=0;c<=region.cols;c++){
  const x=region.x0+c/region.cols*region.width,z=region.z0+r/region.rows*region.depth;
  const i=(r+1)*haloStride+c+1;
  const base=bases[i]!,h=heights[i]!;
  const nx=-(heights[i+1]!-heights[i-1]!)/(2*dx),nz=-(heights[i+haloStride]!-heights[i-haloStride]!)/(2*dz);
  const length=Math.hypot(nx,1,nz),n:[number,number,number]=[nx/length,1/length,nz/length];
  depths.push(h-base);
  // Seasonal height settles onto the same soil, preserving the field during the melt.
  w.seasons(keys,snowPatchThreshold(h-base,snow.referenceDepth),{centre:[x,base,z]});
  ids.push(w.vertex([x,h,z],n,white));
 }
 const stride=region.cols+1;
 for(let r=0;r<region.rows;r++)for(let c=0;c<region.cols;c++){
  const a=ids[r*stride+c]!,b=ids[r*stride+c+1]!,d=ids[(r+1)*stride+c]!,e=ids[(r+1)*stride+c+1]!;
  // Water/clearance exclusions leave no coplanar white triangles over soil or open water.
  if([a,b,d,e].every(v=>depths[v]!>0.002))w.quad(a,b,e,d);
 }
 return w.build();
}
