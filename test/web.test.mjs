import test from 'node:test';
import assert from 'node:assert/strict';
import {playbackURL,shareTab,shareError,locatePattern} from '../src/web.mjs';
import {compare} from '../src/devices.mjs';

test('navigation preserves timestamps and permits other HTTPS video pages',()=>{
  assert.equal(playbackURL(' youtu.be/abcdef?t=15 '),'https://youtu.be/abcdef?t=15');
  for(const url of ['https://www.youtube.com/watch?v=test&t=12s','https://www.youtube.com/live/test',
    'https://www.youtube.com/shorts/test','https://example.org/sample.mp4'])
    assert.equal(playbackURL(url),url);
});
test('reject non-HTTPS protocols, credentials and malformed links',()=>{
  for(const s of ['','file:///etc/hosts','javascript:alert(1)','http://example.com',
    'https://user@host.example','data:text/html,test','https://test. example/'])
    assert.throws(()=>playbackURL(s),/URL/);
});

function fakeShare(surface='browser',sound=true){
  const track={getSettings:()=>({displaySurface:surface}),stop(){this.ended=true}};
  const audio={stop(){this.ended=true}};
  const stream={getVideoTracks:()=>[track],getAudioTracks:()=>sound?[audio]:[],
    getTracks:()=>sound?[track,audio]:[track]};
  return {stream,async getDisplayMedia(opts){this.options=opts;return stream}};
}
test('request Chrome tab audio without opening a microphone',async()=>{
  const api=fakeShare();
  assert.equal(await shareTab(api,new AbortController().signal),api.stream);
  assert.equal(api.options.video.displaySurface,'browser');
  assert.equal(api.options.selfBrowserSurface,'exclude');
  assert.equal(api.options.audio.suppressLocalAudioPlayback,false);
});
test('release all tracks for wrong share, missing audio or cancellation during picker',async()=>{
  for(const [api,cancel,msg] of [[fakeShare('window'),false,/Chrome/],[fakeShare('browser',false),false,/音声/],[fakeShare(),true,/Abort/]]){
    const ctrl=new AbortController();
    if(cancel)ctrl.abort();
    await assert.rejects(shareTab(api,ctrl.signal),msg);
    assert.ok(api.stream.getTracks().every(t=>t.ended));
  }
  assert.match(shareError({name:'NotAllowedError'}),/キャンセル/);
});
test('locate a 16:9 player embedded within a larger shared tab',()=>{
  const w=1200,h=800;
  const a=new Uint8ClampedArray(w*h*4);
  assert.equal(locatePattern(a,w,h),null);
  for(let i=0;i<29;i++){
    const cx=110+480+(i-14)*32.5;
    for(let y=492;y<508;y++)for(let x=Math.round(cx)-9;x<Math.round(cx)+9;x++)
      a[(y*w+x)*4+2]=255;
  }
  assert.deepEqual(locatePattern(a,w,h),[110,64,960,540]);
});
test('different live paths are labeled in a comparison',()=>{
  const a={live:true,diff:0};
  assert.match(compare(a,{...a,web:true}).notes[0],/タブ共有/);
});
