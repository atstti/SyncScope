import test from 'node:test';
import assert from 'node:assert/strict';
import {measure,markAt,PERIOD,STEP} from '../src/analyze.mjs';
import {evaluate} from '../src/reference.mjs';

function sample(deltas){
  const frames=deltas.flatMap((_,i)=>Array.from({length:60},(_,n)=>({
    time:(i+1)*PERIOD+(n-30)*STEP,k:n-30,zero:n===30
  })));
  return measure(frames,deltas.map((lag,i)=>PERIOD*(i+1)+lag));
}
test('retain raw audio lead even if it repeats on every cycle',()=>{
  const r=sample([-70.2,-70.2,-70.2,-70.2]);
  assert.ok(Math.abs(r.diff+70.2)<.001);
  assert.ok(!evaluate(r).near && !evaluate(r).unstable);
  assert.deepEqual(r.pairs.map(p=>p.mark),[-5,-5,-5,-5]);
});
test('read all three scale rows and the zero frame',()=>{
  for(const k of [-30,-18,-1,0,1,8,14,15,27,28]){
    const r=sample(Array(5).fill(k*STEP+2));
    assert.ok(r.pairs.every(p=>p.mark===k));
  }
});
test('mark comes from the pixels of the matching frame, not the offset',()=>{
  const frames=[{time:0,k:2},{time:17,k:4},{time:34,k:null},{time:51,k:6},{time:101,k:9}];
  assert.equal(markAt(frames,17,27),4);
  for(const t of [-20,35,52,101,200])assert.equal(markAt(frames,t,27),null);
});
test('missing zero is estimated and missing scale is unknown',()=>{
  const v=[1,2,3].flatMap(i=>[-3,-2,-1,1,2,3].map(k=>({time:i*PERIOD+k*STEP,k})));
  const r=measure(v,[1,2,3].map(i=>i*PERIOD+.1));
  assert.ok(r.estimated && r.pairs.every(p=>p.mark===null));
});
test('unstable and near-boundary readings are flagged',()=>{
  for(const offsets of [[-70,-70],[-15,-32,-50,-64,-81,-99,-117,-132,-146],[-70,-70,-70,-70,-5,-6,-5]]){
    assert.ok(evaluate(sample(offsets)).unstable);
  }
  assert.ok(evaluate(sample([490,490,490])).boundary);
});
