import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {checkAsset,resolveParams} from '@ee/asset';
import {grassTuft} from '@ee/vegetation';
const build=()=>grassTuft.build({seed:7,params:resolveParams(grassTuft,{})});
test('arching grass fans conform and carry rooted seasonal blades',()=>{
 assert.ok(checkAsset(grassTuft).pass);
 const {mesh}=build();
 assert.ok(mesh.seasons && mesh.pivots && mesh.dither);
 let wide=0;
 // Each blade has four paired sections and a tip. Its middle is broad and its tip sweeps away.
 for(let v=0;v<mesh.positions.length/3;v+=9){
  const p=mesh.positions;
  const width=Math.hypot(p[(v+4)*3]!-p[(v+5)*3]!,p[(v+4)*3+2]!-p[(v+5)*3+2]!);
  if(width>.035)wide++;
  assert.ok(Math.hypot(p[(v+8)*3]!-mesh.pivots![v*4]!,p[(v+8)*3+2]!-mesh.pivots![v*4+2]!)>.1,'tip arches away from root');
  assert.ok(mesh.seasons![v*16+3]!<mesh.seasons![v*16+11]!,'winter thins the fans');
 }
 assert.ok(wide>mesh.positions.length/3/9*.5);
});
test('arching grass fans known geometry',()=>{
 const m=build().mesh,h=createHash('sha256');for(const a of [m.positions,m.normals,m.indices,m.seasons,m.pivots])if(a)h.update(new Uint8Array(a.buffer));
 assert.equal(h.digest('hex'),'3ed1968eb789e80441623d5491e7a9f5981e9b61a04839dc4de7fe99c4c60ba9');
});
