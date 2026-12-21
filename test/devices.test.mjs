import test from 'node:test';
import assert from 'node:assert/strict';
import {pairedAudio,videoInput,describeInput,compare} from '../src/devices.mjs';

const camera={kind:'videoinput',deviceId:'cam',groupId:'usb'};
const mic={kind:'audioinput',deviceId:'mic',groupId:'usb'};
const live=diff=>({diff,live:true,input:{format:'60 fps'}});

test('Only pair a unique physical audio device from a known group',()=>{
  const devices=[camera,{...mic,deviceId:'default'},mic,{...mic,deviceId:'communications'}];
  assert.equal(pairedAudio(devices,'cam'),mic);
  assert.equal(pairedAudio([...devices,{...mic,deviceId:'mic2'}],'cam'),null);
  assert.equal(pairedAudio(devices,'unknown'),null);
  assert.equal(pairedAudio(devices.map(d=>({...d,groupId:''})),'cam'),null);
  assert.equal(pairedAudio([camera,{...mic,groupId:'builtin'}],'cam'),null);
});
test('Keep the selected device and constrain only requested modes',()=>{
  assert.deepEqual(videoInput('cam','auto').deviceId,{exact:'cam'});
  assert.equal(videoInput('cam','auto').frameRate.max,undefined);
  const v=videoInput('cam','720p30');
  assert.deepEqual([v.width.max,v.height.max,v.frameRate.max],[1280,720,30]);
});
test('Comparison uses actual settings even for a lower than requested rate',()=>{
  const input=describeInput({
    getVideoTracks:()=>[{label:'USB',getSettings:()=>({width:1280,height:720,frameRate:29.97})}],
    getAudioTracks:()=>[{label:'HDMI',getSettings:()=>({sampleRate:48000,channelCount:2})}]
  },'1080p60');
  assert.equal(input.format,'1280 × 720 · 29.97 fps · 48 kHz · 2 ch');
  assert.deepEqual(compare(live(10),{...live(10),input}).notes,['取得形式が異なります。']);
});
test('B minus A leaves both readings relative to the video zero',()=>{
  const a=live(-70),b=live(-30);
  assert.equal(compare(a,b).delta,40);
  assert.equal(compare(b,a).delta,-40);
  assert.equal(compare(a,live(30)).delta,100);
  assert.equal(compare(b,live(70)).delta,100);
  assert.deepEqual([a.diff,b.diff],[-70,-30]);
});
test('Reject ambiguous cycles, unstable data, invalid combinations and demos',()=>{
  const a=live(-300);
  for(const b of [null,a,live(300),{...a,boundary:true},{...a,unstable:true},{...a,live:false},{...a,demo:true}])
    assert.ok(compare(a,b).reason);
  assert.equal(compare(a,{...a,approx:true,estimated:true}).notes.length,2);
});
