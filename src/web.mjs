// The URL is used only for user-initiated navigation. Only the tab chosen in
// Chrome's picker is measured. Never infer its identity from the pasted URL.
export function playbackURL(value) {
  let raw=value.trim();
  if(/^(?:(?:www|m|music)\.)?(?:youtube\.com|youtu\.be|youtube-nocookie\.com)\//i.test(raw))raw='https://'+raw;
  let url;
  try {url=new URL(raw)} catch {}
  if(!url || !/^https:\/\//i.test(raw) || url.username || url.password || /[\s\\]/.test(raw))
    throw Error('YouTube などの動画ページの URL（https://…）を入力してください。');
  return url.href;
}

export async function shareTab(api,signal) {
  if(!api?.getDisplayMedia)throw Error('タブ共有には PC 版 Chrome の最新版をお使いください。');
  const controller=typeof CaptureController==='function'?new CaptureController():undefined;
  controller?.setFocusBehavior?.('no-focus-change');
  const stream=await api.getDisplayMedia({
    video:{displaySurface:'browser',frameRate:{ideal:60}},
    audio:{suppressLocalAudioPlayback:false,echoCancellation:false,noiseSuppression:false,autoGainControl:false},
    controller,selfBrowserSurface:'exclude',surfaceSwitching:'exclude',
    monitorTypeSurfaces:'exclude',systemAudio:'exclude'
  });
  try {
    signal.throwIfAborted();
    if(stream.getVideoTracks()[0]?.getSettings().displaySurface!=='browser')
      throw Error('「Chrome タブ」から動画を再生しているタブを選んでください。');
    if(!stream.getAudioTracks().length)
      throw Error('音声が共有されていません。「Chrome タブ」で「タブの音声も共有」をオンにして、もう一度お試しください。');
    return stream;
  } catch(e) {
    stream.getTracks().forEach(t=>t.stop());
    throw e;
  }
}

export function shareError(e) {
  if(e.name==='NotAllowedError'||e.name==='AbortError')
    return '共有がキャンセルされたか、許可されていません。動画のタブを音声付きで共有してください。';
  if(e.name==='NotReadableError')
    return 'タブを取得できません。Mac の画面収録権限と Chrome の共有設定を確認してください。';
  return /[ぁ-んァ-ン]/.test(e.message)?e.message:'タブを共有できません。PC 版 Chrome の最新版をお使いください。';
}

// Find the 29 evenly spaced dots in the middle scale row, even if the
// player occupies just a portion of the page. Scan across the upper and
// lower edges of dots, where the numerals do not split the colored runs.
export function locatePattern(data,w,h) {
  let found;
  for(let y=0;y<h;y++){
    const runs=[];
    let start=-1;
    for(let x=0,i=y*w*4;x<=w;x++,i+=4){
      const r=data[i],g=data[i+1],b=data[i+2];
      if(x<w && ((b>110 && b>r+65 && b>g+32)||(g>95 && g>r+38 && g>b+32))){
        if(start<0)start=x;
      }else if(start>=0){
        if(x-start>=3)runs.push((start+x)/2);
        start=-1;
      }
    }
    for(let i=0;i+28<runs.length;i++){
      const pitch=(runs[i+28]-runs[i])/28;
      if(pitch<8 || pitch*480/16.25>w+5)continue;
      let k=1;
      while(k<28 && Math.abs(runs[i+k]-runs[i]-k*pitch)<pitch*.15)k++;
      if(k!==28)continue;
      const cx=runs[i+14];
      if(found && Math.abs(found.cx-cx)<2 && Math.abs(found.mid-y)<pitch && Math.abs(found.pitch-pitch)<.5){
        found.bottom=y;
      }else if(!found || pitch>found.pitch){
        found={cx,pitch,mid:y,bottom:y};
      }
    }
  }
  if(!found)return null;
  const scale=found.pitch/16.25;
  const width=Math.min(w,Math.round(scale*480)),height=Math.min(h,Math.round(scale*270));
  const x=Math.round(found.cx-width/2),y=Math.round((found.mid+found.bottom+1)/2-scale*218);
  if(x<-5||y<-5||x+width>w+5||y+height>h+5||height<scale*265)return null;
  return [Math.min(w-width,Math.max(0,x)),Math.min(h-height,Math.max(0,y)),width,height];
}

export class TabRegion {
  scan=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
  nextScan=-Infinity;
  misses=0;
  region(frame,time){
    const w=frame.displayWidth,h=frame.displayHeight;
    if(this.w!==w||this.h!==h){
      this.w=w;this.h=h;this.box=null;this.nextScan=-Infinity;
    }
    if(!this.box && time>=this.nextScan){
      this.nextScan=time+200;
      const ratio=Math.min(1,1120/w,900/h);
      const ctx=this.scan;
      const sw=ctx.canvas.width=Math.round(w*ratio),sh=ctx.canvas.height=Math.round(h*ratio);
      ctx.drawImage(frame,0,0,sw,sh);
      const rect=locatePattern(ctx.getImageData(0,0,sw,sh).data,sw,sh);
      if(rect)this.box=rect.map((n,i)=>n*(i%2?h/sh:w/sw));
    }
    return this.box;
  }
  observe(detected){
    this.misses=detected?0:this.misses+1;
    if(this.misses>=6){this.box=null;this.misses=0}
  }
}
