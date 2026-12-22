import test from 'node:test';
import assert from 'node:assert/strict';
import {Beeps,STEP} from '../src/analyze.mjs';
import {refineTone,samplesIn,viewport,visibleFrames} from '../src/waveform.mjs';
test('match samples to original audio timestamps, preserve gaps and clipping boundaries',()=>{
  const blocks=[{start:54,rate:2000,samples:[0,-.5,1,0]},
    {start:70,rate:1000,samples:[.25,0]}];
  const drawn=[];
  assert.equal(samplesIn(blocks,54.5,71,(t,a)=>drawn.push([t,a])),1);
  assert.deepEqual(drawn,[[54.5,-.5],[55,1],[55.5,0],[70,.25]]);
});
test('overview fits both markers and the detailed view centers on the actual onset',()=>{
  for(const diff of [-499,-70,0,3*STEP,490]){
    const p={time:100,audio:100+diff,diff};
    const a=viewport(p,1,0),b=viewport(p,16,0);
    assert.ok(a.from<Math.min(p.time,p.audio)&&a.to>Math.max(p.time,p.audio));
    assert.ok(Math.abs((b.from+b.to)/2-p.audio)<1e-7);
    assert.equal(a.span,16*b.span);
  }
});
test('preserve capture intervals without stretching thumbnails over missing frames',()=>{
  const frames=[{time:0},{time:19},{time:80}];
  assert.deepEqual(visibleFrames(frames,STEP,-1,78).map(f=>f.end),[19,19+STEP]);
  assert.deepEqual(visibleFrames(frames,STEP,40,70),[]);
});
test('demo tones start on the first audible sample and end on the last across window phases',()=>{
  const b=new Beeps(),blocks=[];
  for(let n=0;n<240;n++){
    const samples=new Float32Array(801);
    if(n%60===33){
      for(let i=0;i<samples.length;i++)
        samples[i]=.5*Math.sin(i*Math.PI/24)*Math.min(1,i/6,(800-i)/6);
    }
    b.push(samples,48000,n*STEP);
    blocks.push({samples,rate:48000,start:n*STEP});
  }
  b.finish();
  assert.equal(b.events.length,4);
  for(let i=0;i<4;i++){
    const p=refineTone(blocks,b.events[i],b.ends[i]);
    const zero=(i*60+30)*STEP;
    assert.ok(Math.abs(p.start-(zero+3*STEP+1/48))<1e-7);
    assert.ok(Math.abs(p.end-(zero+3*STEP+799/48))<1e-7);
    const {from,to}=viewport({time:zero,audio:p.start,audioEnd:p.end,diff:p.start-zero},'tone',0);
    assert.ok(from<p.start&&p.start<p.end&&p.end<to);
  }
});
test('missing samples leave the end unknown and retain the original estimate',()=>{
  assert.deepEqual(refineTone([],50,67),{start:50,end:null,coarse:true});
});
