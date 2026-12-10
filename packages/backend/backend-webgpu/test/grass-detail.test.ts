import {test} from 'node:test';
import assert from 'node:assert/strict';
import {grassDetailScale, GRASS_DETAIL_WGSL} from '../src/grass-detail.ts';
import {FOLIAGE_WGSL, MESH_WGSL, SHADOW_WGSL} from '../src/shaders.ts';

test('individual blades resolve continuously into broad ground with distance', () => {
  for(const dither of [0,.25,.5,.75,1]) {
    assert.equal(grassDetailScale(10,12,70,dither),1);
    assert.equal(grassDetailScale(70,12,70,dither),0);
    let previous=1;
    for(let distance=12;distance<=70;distance+=.1) {
      const scale=grassDetailScale(distance,12,70,dither);
      assert.ok(scale<=previous+1e-12 && scale>=0 && scale<=1);
      assert.ok(previous-scale<.02,'no hard distance ring');
      previous=scale;
    }
  }
  assert.ok(grassDetailScale(41,12,70,.1)>grassDetailScale(41,12,70,.9),'pieces thin selectively');
  assert.equal(grassDetailScale(1000,0,0,.5),1,'older scenes keep full detail');
});
test('main and shadow passes share camera-dependent ground placement', () => {
  assert.ok(FOLIAGE_WGSL.includes(GRASS_DETAIL_WGSL));
  assert.ok(FOLIAGE_WGSL.includes('frame.camPos.xyz'));
  assert.ok(MESH_WGSL.includes('seatFoliage(placed, pivot, m, dither)'));
  assert.match(SHADOW_WGSL,/seatFoliage\([\s\S]*?pivot,\s*instances\[i\],\s*dither\)/);
});
