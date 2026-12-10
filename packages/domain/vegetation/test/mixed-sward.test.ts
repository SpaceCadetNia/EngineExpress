import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {checkAsset,resolveParams} from '@ee/asset';
import {floweringGrassV2,floweringGrassV3} from '@ee/vegetation';
const build=(broadBlades:number)=>floweringGrassV3.build({seed:7,params:resolveParams(floweringGrassV3,{broadBlades,flowers:0,segments:2})});
test('mixed grass preserves fine roots and adds broader blades without more triangles',()=>{
 const old=floweringGrassV2.build({seed:7,params:resolveParams(floweringGrassV2,{flowers:0,segments:2})});
 assert.deepEqual(build(0),old,'zero broad share reproduces the previous sward');
 const mixed=build(.28).mesh;
 assert.deepEqual(mixed.indices,old.mesh.indices);
 assert.deepEqual(mixed.pivots,old.mesh.pivots);
 const ratios:number[]=[];
 for(let v=0;v<mixed.positions.length/3;v+=5){
  const width=(p:Float32Array)=>Math.hypot(p[v*3]!-p[(v+1)*3]!,p[v*3+2]!-p[(v+1)*3+2]!);
  ratios.push(width(mixed.positions)/width(old.mesh.positions));
 }
 assert.ok(ratios.filter(r=>r>1.75).length>ratios.length*.15,'substantial broad variation');
 assert.ok(ratios.filter(r=>r<1.01).length>ratios.length*.55,'fine blades remain dominant');
 assert.ok(ratios.every(r=>r>=.999 && r<=3.51));
});
test('mixed sward conforms across its parameter bounds',()=>assert.ok(checkAsset(floweringGrassV3).pass));
test('mixed sward version 3 known geometry',()=>{
 const m=floweringGrassV3.build({seed:7,params:resolveParams(floweringGrassV3,{})}).mesh;
 const hash=createHash('sha256');for(const a of [m.positions,m.normals,m.indices,m.seasons,m.pivots])if(a)hash.update(new Uint8Array(a.buffer));
 assert.equal(hash.digest('hex'),'7ed42d9198c49f89c9ff1679af5690fa2f594e64a50854efdd04c2d6d23057aa');
});
