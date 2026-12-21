import test from 'node:test';
import assert from 'node:assert/strict';
import {AudioMonitor} from '../src/monitor.mjs';

const noop=()=>{};
function input(){
  return Object.assign(new EventTarget(),{readyState:'live',stop(){this.readyState='ended'}});
}
class MockContext {
  destination={};
  state='running';
  async resume(){}
  async close(){this.state='closed'}
  createGain(){return {gain:{value:0,setTargetAtTime(v){this.value=v}},connect:noop,disconnect:noop}}
  createMediaStreamSource(){return {connect:noop,disconnect:noop}}
  createAnalyser(){return {getFloatTimeDomainData:noop}}
}
function setup(t,open=noop){
  for(const [name,value] of Object.entries({AudioContext:MockContext,MediaStream:class {},
    navigator:{mediaDevices:{getUserMedia:open}}})){
    const prior=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{configurable:true,value});
    t.after(()=>{if(prior)Object.defineProperty(globalThis,name,prior);else delete globalThis[name]});
  }
  const monitor=new AudioMonitor(.2,noop,noop,noop);
  t.after(()=>monitor.stop());
  return monitor;
}
test('listening during a measurement uses the supplied track and leaves it live',async t=>{
  const track=input();
  const monitor=setup(t,()=>assert.fail('no second input should be opened'));
  await monitor.start('selected',track);
  const {gain,ctx}=monitor.current;
  assert.equal(gain.gain.value,.2);
  monitor.setVolume(.6);
  assert.equal(gain.gain.value,.6);
  monitor.stop();
  assert.equal(ctx.state,'closed');
  assert.equal(track.readyState,'live');
});
test('standalone monitor opens only the chosen input and releases it',async t=>{
  const track=input();
  let constraints;
  const monitor=setup(t,async options=>{constraints=options;return {getAudioTracks:()=>[track]}});
  await monitor.start('hdmi');
  assert.equal(constraints.audio.deviceId.exact,'hdmi');
  assert.equal(constraints.video,false);
  monitor.stop();
  assert.equal(track.readyState,'ended');
});
test('cancel during permission request releases the late stream',async t=>{
  const track=input();
  const pending=Promise.withResolvers();
  const monitor=setup(t,()=>pending.promise);
  const started=monitor.start('usb');
  await Promise.resolve();
  monitor.stop();
  pending.resolve({getTracks:()=>[track]});
  await started;
  assert.equal(monitor.current,null);
  assert.equal(track.readyState,'ended');
});
