import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createFrameLoop} from '../src/frame-loop.ts';
function fixture(paused=true){
 let id=0;const queue=new Map<number,(now:number)=>void>(),draws:{dt:number;advance:boolean}[]=[];
 let release:(()=>void)|undefined,block=false;
 const loop=createFrameLoop({request:cb=>{queue.set(++id,cb);return id;},cancel:id=>{queue.delete(id);},moving:true,paused,
 draw:async(dt,advance)=>{draws.push({dt,advance});if(block)await new Promise<void>(r=>{release=r;});},onError:e=>{throw e;}});
 const step=async(now:number)=>{const callbacks=[...queue.values()];queue.clear();for(const cb of callbacks)cb(now);await Promise.resolve();await Promise.resolve();};
 return {loop,queue,draws,step,block(){block=true;},release(){block=false;release?.();}};
}
test('paused frames idle, coalesce input and never advance simulation',async()=>{
 const f=fixture();f.loop.invalidate();f.loop.invalidate();await f.step(0);
 assert.equal(f.draws.length,1);assert.equal(f.queue.size,0);assert.equal(f.draws[0]!.advance,false);
 await f.step(1000);assert.equal(f.draws.length,1);
 f.loop.invalidate();await f.step(2000);assert.equal(f.draws.length,2);assert.equal(f.queue.size,0);
});
test('pause and hidden views stop scheduling; resume has no elapsed-time jump',async()=>{
 const f=fixture(false);f.loop.invalidate();await f.step(0);await f.step(40);
 assert.equal(f.draws.length,2);assert.equal(f.draws[1]!.advance,true);
 f.loop.setPaused(true);assert.equal(f.queue.size,0);
 f.loop.setPaused(false);await f.step(10000);assert.equal(f.draws[2]!.dt,0);
 f.loop.setVisible(false);assert.equal(f.queue.size,0);
 f.loop.setVisible(true);await f.step(20000);assert.equal(f.draws[3]!.dt,0);
});
test('input arriving during a slow frame is rendered afterwards, without overlap',async()=>{
 const f=fixture();f.block();f.loop.invalidate();await f.step(0);
 f.loop.invalidate();f.loop.invalidate();assert.equal(f.queue.size,0);
 f.release();await Promise.resolve();await Promise.resolve();assert.equal(f.queue.size,1);
 await f.step(100);assert.equal(f.draws.length,2);assert.equal(f.queue.size,0);
});
test('active rendering has a capped cadence',async()=>{
 const f=fixture(false);f.loop.invalidate();await f.step(0);await f.step(16);await f.step(32);
 assert.equal(f.draws.length,1);await f.step(40);assert.equal(f.draws.length,2);
});
