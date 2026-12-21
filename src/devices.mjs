// Group IDs are assigned by the browser. They are hints, not calibration
// identifiers. Never infer a fixed latency from a brand or device name.
export function pairedAudio(devices,camera) {
  const group=devices.find(d=>d.kind==='videoinput' && d.deviceId===camera)?.groupId;
  if(!group)return null;
  const matches=devices.filter(d=>d.kind==='audioinput' && d.groupId===group &&
    d.deviceId && !['default','communications'].includes(d.deviceId));
  return matches.length===1?matches[0]:null;
}

const formats={
  auto:[1920,1080,60],
  '1080p60':[1920,1080,60],
  '1080p30':[1920,1080,30],
  '720p60':[1280,720,60],
  '720p30':[1280,720,30]
};

export function videoInput(id,mode) {
  const [width,height,frameRate]=formats[mode]||formats.auto;
  const video={deviceId:{exact:id},width:{ideal:width},height:{ideal:height},frameRate:{ideal:frameRate}};
  // Target the chosen mode within the capabilities of each device.
  if(mode && mode!=='auto'){
    video.width.max=width;video.height.max=height;video.frameRate.max=frameRate;
  }
  return video;
}

export function describeInput(stream,mode){
  const v=stream.getVideoTracks()[0],a=stream.getAudioTracks()[0];
  const video=v.getSettings(),audio=a.getSettings();
  const parts=[];
  if(video.width && video.height)parts.push(video.width+' × '+video.height);
  if(video.frameRate)parts.push(Number(video.frameRate.toFixed(2))+' fps');
  if(audio.sampleRate)parts.push(audio.sampleRate/1000+' kHz');
  if(audio.channelCount)parts.push(audio.channelCount+' ch');
  return {
    mode,video:v.label,audio:a.label,
    resolution:video.width && video.height?video.width+'×'+video.height:'',
    fps:video.frameRate||'',sampleRate:audio.sampleRate||'',channels:audio.channelCount||'',
    format:parts.join(' · '),
  };
}

export function compare(a,b){
  if(!a||!b||a===b)return {reason:'異なる2件の測定を選んでください。'};
  if(a.demo||b.demo)return {reason:'デモは比較できません。'};
  if(a.live!==b.live)return {reason:'ライブ同士、またはファイル同士で比較してください。'};
  if(a.unstable||b.unstable)return {reason:'値のばらつきが大きいか、検出回数が不足しています。再測定してください。'};
  const delta=b.diff-a.diff;
  if(a.boundary||b.boundary||Math.abs(delta)>500)
    return {reason:'周期の取り違えが起きる範囲です。比較を保留しました。'};
  const notes=[];
  if(!!a.web!==!!b.web)notes.push('タブ共有と機器入力では取得経路が異なります。');
  if(a.live && a.input?.format!==b.input?.format)notes.push('取得形式が異なります。');
  if(a.approx||b.approx)notes.push('受信時刻による概算を含みます。');
  if(a.estimated||b.estimated)notes.push('マーカー位置からの推定を含みます。');
  return {delta,notes};
}
