import test from 'node:test';
import assert from 'node:assert/strict';
import {checkPair,isCheckTab} from '../src/tabcheck.mjs';

const origin='https://example.org';
test('only the marked player on the same origin identifies the control',()=>{
  const h={origin,handle:'SyncScope:check-0ms:1'};
  const track={getCaptureHandle:()=>h};
  assert.equal(isCheckTab(track,origin),true);
  assert.equal(isCheckTab(track,'https://other.example'),false);
  assert.equal(isCheckTab({label:'SyncScope 0 ms'},origin),false);
  assert.equal(isCheckTab({getCaptureHandle:()=>null},origin),false);
  h.handle='other';
  assert.equal(isCheckTab(track,origin),false);
});

const tab=(diff,check=false)=>({web:true,live:true,diff,check,when:0,
  videoClock:'capture',audioClock:'track',input:{sampleRate:48000,channels:2,fps:60}});
test('always show normal tab minus control, preserving both offsets',()=>{
  const a=Object.freeze(tab(42,true)),b=Object.freeze(tab(47));
  assert.equal(checkPair(a,[a,b]).delta,5);
  assert.equal(checkPair(b,[b,a]).delta,5);
  assert.equal(checkPair(tab(-30),[a]).delta,-72);
  assert.equal(checkPair(b,[tab(11),a]).a.diff,42);
  assert.equal(a.diff,42);assert.equal(b.diff,47);
});
test('only compare other shared tabs in the same session',()=>{
  const b=tab(47);
  assert.equal(checkPair(b,[b,tab(20),{...tab(0,true),web:false}]),null);
  assert.equal(checkPair({web:false},[b]),null);
});
test('unreliable or different conditions never produce a suggested adjustment',()=>{
  const a=tab(41,true),b=tab(50);
  for(const change of [{approx:true},{unstable:true},{boundary:true},{videoClock:'presentation'},
    {when:600001},{input:{...a.input,sampleRate:44100}},{input:{...a.input,fps:30}}]){
    const pair=checkPair(b,[{...a,...change},a]);
    assert.equal(pair.delta,null);
    assert.ok(pair.reason);
  }
});
