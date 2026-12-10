import {test} from 'node:test';import assert from 'node:assert/strict';
import {snowCoverage,snowTint} from '../src/snow-transition.ts';
test('snow onset is faint, patches establish separately, and all retained areas eventually cover',()=>{
 for(const threshold of [.05,.2,.4,.6,.8]){
  assert.equal(snowCoverage(0,threshold),0);assert.equal(snowCoverage(1,threshold),1);
  let previous=0;
  for(let i=0;i<=1000;i++){
   const value=snowCoverage(i/1000,threshold)*snowTint(i/1000);
   assert.ok(value>=previous && value-previous<.02,'gradual monotonic onset across the full seasonal blend');previous=value;
  }
 }
 assert.ok(snowCoverage(.08,.05)*snowTint(.08)<.02,'first snow is a faint coating');
 assert.ok(snowCoverage(.3,.05)>.8 && snowCoverage(.3,.8)===0,'deep patches establish while exposed areas remain clear');
 assert.equal(snowCoverage(1,.05,0),0,'water/exclusions stay free of snow');
});
import {maxSeasonPresence} from '../src/visibility.ts';
test('accumulation and melting use the same retained patches in reverse without a season-wrap jump',()=>{
 for(const phase of [.8,.82,.85,.89,.95]){
  const entering=maxSeasonPresence([1,0,0,0],phase),leaving=maxSeasonPresence([1,0,0,0],1-phase);
  for(const threshold of [.05,.4,.8])assert.ok(Math.abs(snowCoverage(entering,threshold)-snowCoverage(leaving,threshold))<1e-12);
 }
 assert.equal(snowCoverage(maxSeasonPresence([1,0,0,0],1),.8),snowCoverage(maxSeasonPresence([1,0,0,0],0),.8));
});
