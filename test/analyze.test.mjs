import test from 'node:test';
import assert from 'node:assert/strict';
import { Beeps, measure, STEP, PERIOD } from '../src/analyze.mjs';

function pattern(fpsDivisor=1){
  const frames=[];
  for(let pulse=1;pulse<=5;pulse++)
    for(let k=-9;k<10;k+=fpsDivisor)
      frames.push({time:pulse*PERIOD+k*STEP,k,zero:k===0});
  return frames;
}
for(const lag of [-350,-80,0,125,440]) {
  for(const sr of [44100,48000]){
    test('tone offset '+lag+' ms @ '+sr,()=>{
      const b=new Beeps();
      for(let n=0;n<6*sr;n+=1024){
        const a=Float32Array.from({length:1024},(_,i)=>{
          const t=(i+n)*1000/sr-lag;
          return t>0 && t%PERIOD<STEP ? .2*Math.cos(2*Math.PI*t):0;
        });
        b.push(a,sr,n*1000/sr);
      }
      b.finish();
      const r=measure(pattern(),b.events);
      assert.ok(Math.abs(r.diff-lag)<1.6);
      assert.equal(r.pairs.length,5);
    });
  }
}
test('missed zero frames and a single outlier',()=>{
  const r=measure(pattern(2),[1,2,3,4,5].map(n=>n*PERIOD+(n===3?280:50)));
  assert.equal(r.estimated,true);
  assert.equal(r.pairs.length,4);
  assert.equal(r.diff,50);
});
test('reject absent signal, constant tone and wrong frequency',()=>{
  for(const hz of [0,1000,1800]){
    const b=new Beeps();
    const x=Float32Array.from({length:48000},(_,i)=>hz===1800&&i%12000>900?0:.5*Math.sin(2*Math.PI*i*hz/48000));
    b.push(x,48000,0);b.finish();
    assert.equal(b.events.length,0);
    assert.throws(()=>measure(pattern(),b.events));
  }
  assert.throws(()=>measure([],[1001,2002]));
});
