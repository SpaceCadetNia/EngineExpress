import {test} from 'node:test';
import assert from 'node:assert/strict';
import {snowCover,meshSnowCover,normalFromHeight,type TerrainQuery} from '@ee/terrain';
const soil:TerrainQuery={heightAt:()=>0,normalAt:()=>[0,1,0]};
const params={seed:118,depth:.8,pillowScale:5};
test('snow pillows are continuous, world anchored and merge over a continuous base',()=>{
 const a=snowCover(soil,params),b=snowCover(soil,params);
 b.depthAt(100,-100);
 const values:number[]=[];
 for(let x=-20;x<=20;x+=.25){
  const d=a.depthAt(x,1.2);values.push(d);
  assert.equal(d,b.depthAt(x,1.2));
  assert.ok(d>=.8*.35 && d<.8*1.3);
  assert.ok(Math.abs(a.depthAt(x+1e-5,1.2)-d)<1e-4,'no cell seam');
  const n=a.normalAt(x,1.2),expected=normalFromHeight(a.heightAt,x,1.2,.01);
  assert.ok(Math.hypot(...n)>0.99999);
  assert.ok(n.reduce((s,v,i)=>s+v*expected[i]!,0)>.999);
 }
 assert.ok(Math.max(...values)-Math.min(...values)>.15,'actual rounded relief, not a white plane');
 assert.notEqual(a.depthAt(0,0),snowCover(soil,{...params,seed:119}).depthAt(0,0));
});
test('snow limits and steep slopes reduce accumulation without raising soil',()=>{
 const cover=snowCover(soil,params,(x,_z,_soil,d)=>x<0?0:Math.min(d,.12));
 assert.equal(cover.depthAt(-1,0),0);assert.ok(cover.depthAt(1,0)<=.12);
 assert.equal(soil.heightAt(1,0),0);
 const cliff={heightAt:(x:number)=>x*4,normalAt:()=>[-4/Math.sqrt(17),1/Math.sqrt(17),0] as [number,number,number]};
 assert.equal(snowCover(cliff,params).depthAt(0,0),0);
 assert.equal(snowCover(soil,{...params,depth:0}).depthAt(0,0),0);
});
test('snow mesh stays rooted in soil, melts in summer and tiles without changing drifts',()=>{
 const cover=snowCover(soil,params),region={x0:0,z0:0,width:10,depth:10,cols:10,rows:10};
 const a=meshSnowCover(soil,cover,region),b=meshSnowCover(soil,snowCover(soil,params),{...region,x0:10});
 for(let r=0;r<=10;r++){
  const va=r*11+10,vb=r*11;
  assert.equal(a.positions[va*3+1],b.positions[vb*3+1]);
  assert.deepEqual(a.normals.slice(va*3,va*3+3),b.normals.slice(vb*3,vb*3+3));
 }
 assert.ok(a.indices.length>0);
 for(let v=0;v<a.positions.length/3;v++){
  assert.equal(a.pivots![v*4+1],0);
  assert.equal(a.seasons![v*16+3],1);
  assert.equal(a.seasons![v*16+11],0);
 }
 assert.equal(meshSnowCover(soil,snowCover(soil,{...params,depth:0}),region).indices.length,0);
});
test('snow mesher reuses heights for normals while preserving displaced positions',()=>{
 let heightCalls=0;
 const ground={heightAt:(x:number,z:number)=>{heightCalls++;return x*.01+z*.02;},normalAt:()=>[-.01/Math.sqrt(1.0005),1/Math.sqrt(1.0005),-.02/Math.sqrt(1.0005)] as [number,number,number]};
 const cover=snowCover(ground,params);
 const mesh=meshSnowCover(ground,cover,{x0:0,z0:0,width:10,depth:10,cols:10,rows:10});
 assert.ok(heightCalls<=13*13*2,'one soil and one snow sample per halo cell');
 for(let v=0;v<mesh.positions.length/3;v++){
  const x=mesh.positions[v*3]!,z=mesh.positions[v*3+2]!;
  assert.ok(Math.abs(mesh.positions[v*3+1]!-cover.heightAt(x,z))<1e-6);
  assert.ok(Math.abs(Math.hypot(mesh.normals[v*3]!,mesh.normals[v*3+1]!,mesh.normals[v*3+2]!)-1)<1e-6);
 }
});

import {gridTerrainQuery,meshTerrainGrid,snowPatchThreshold} from '@ee/terrain';
test('shallow snow subdivisions sit on the rendered soil triangles, including across diagonals',()=>{
 const source={heightAt:(x:number,z:number)=>Math.sin(x*.7)*2+Math.cos(z*.9),normalAt:(x:number,z:number)=>normalFromHeight(source.heightAt,x,z)};
 const region={x0:0,z0:0,width:8,depth:8,cols:4,rows:4};
 const mesh=meshTerrainGrid(source,region),soil=gridTerrainQuery(mesh,region);
 const snow=meshSnowCover(soil,snowCover(source,params),{...region,cols:8,rows:8});
 for(let i=0;i<snow.indices.length;i+=3){
  const ids=[snow.indices[i]!,snow.indices[i+1]!,snow.indices[i+2]!];
  const p=[0,0,0];for(const v of ids)for(let k=0;k<3;k++)p[k]!+=snow.pivots![v*4+k]!/3;
  assert.ok(Math.abs(p[1]!-soil.heightAt(p[0]!,p[2]!))<1e-6,'zero-depth base matches terrain inside every snow triangle');
 }
 assert.ok(snowPatchThreshold(.8,.8)<snowPatchThreshold(.3,.8),'deeper retained pockets establish first');
});
