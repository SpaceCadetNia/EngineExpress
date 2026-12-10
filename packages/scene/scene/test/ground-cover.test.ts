import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildScene, createCatalog, type SceneSpec} from '@ee/scene';
import {analytic} from '@ee/atmosphere';
import {pastoral} from '@ee/terrain';
const catalog=createCatalog({assets:[],atmospheres:[analytic],surfaces:[pastoral]});
const base: SceneSpec={id:'scene.cover-test',version:'1.0.0',environment:{model:'atmosphere.analytic',sunPath:'summer-north',weather:'clear',hour:10},terrain:{size:40,resolution:4,field:{op:'constant',value:0},surface:{impl:'surface.pastoral',params:{seed:3}}},camera:{position:[0,5,10],target:[0,0,0],fov:45}};
test('ground cover carries the same seasonal field as the rendered terrain',()=>{
 const s=buildScene({...base,groundCover:{detailNear:12,detailFar:70}},{catalog});
 assert.equal(s.groundCover!.detailNear,12);
 assert.equal(s.groundCover!.detailFar,70);
 assert.equal(s.groundCover!.colorKeys,s.meshes.find(m=>m.id==='terrain')!.mesh.seasons);
 assert.equal(s.groundCover!.colorKeys!.length,s.groundCover!.heights.length*16);
 const legacy=buildScene(base,{catalog});
 assert.equal(legacy.groundCover!.detailFar,undefined);
 assert.equal(legacy.groundCover!.colorKeys,undefined);
});
test('invalid cover distances fail before generating a world',()=>{
 for(const [detailNear,detailFar] of ([[-1,70],[20,20],[40,20],[0,Infinity],[NaN,70]] as [number,number][])) assert.throws(()=>buildScene({...base,groundCover:{detailNear,detailFar}},{catalog}),/groundCover requires/);
});
