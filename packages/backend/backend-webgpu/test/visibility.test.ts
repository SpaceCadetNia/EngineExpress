import {test} from 'node:test';import assert from 'node:assert/strict';
import {boxVisible,frustumPlanes,transformBox,grassInRange,maxSeasonPresence,seatBox} from '../src/visibility.ts';
const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
const box={center:[0,0,.5] as [number,number,number],half:[.1,.1,.1] as [number,number,number]};
test('WebGPU frustum keeps near-plane intersections and rejects outside geometry',()=>{
 const planes=frustumPlanes(identity);
 assert.ok(boxVisible(box,planes));assert.ok(!boxVisible({...box,center:[3,0,.5]},planes));
 assert.ok(boxVisible({...box,center:[0,0,0]},planes));assert.ok(!boxVisible({...box,center:[0,0,-1]},planes));
 const shadow=frustumPlanes([...identity.slice(0,12),-3,0,0,1]);
 const offscreen={...box,center:[3,0,.5] as [number,number,number]};
 assert.ok(!boxVisible(offscreen,planes)&&boxVisible(offscreen,shadow),'offscreen shadow casters use the light volume');
});
test('transformed bounds enclose scaling and shear; grass range includes whole tile',()=>{
 const m=[...identity];m[4]=2;m[12]=100;
 const b=transformBox(box,m);assert.ok(b.half[0]>=.3);
 assert.ok(grassInRange({...box,center:[71,0,0],half:[2,1,2]},[0,0,0],70));
 assert.ok(!grassInRange({...box,center:[75,0,0],half:[2,1,2]},[0,0,0],70));
});
test('seated bounds enclose high and low grid heights without assuming gentle slopes',()=>{
 const b=seatBox({center:[0,0,0],half:[1,1,1]},0,{size:4,resolution:1,heights:[-20,80,0,40]});
 assert.ok(b.center[1]-b.half[1]<=-21 && b.center[1]+b.half[1]>=81);
});
test('seasonal pass can skip fully absent geometry but preserves transitional pieces',()=>{
 assert.equal(maxSeasonPresence([1,0,0,0],.5),0);assert.equal(maxSeasonPresence([1,0,0,0],0),1);
 assert.ok(maxSeasonPresence([1,0,0,0],.125)>0);assert.equal(maxSeasonPresence([1,1,1,1],.72),1);
});
