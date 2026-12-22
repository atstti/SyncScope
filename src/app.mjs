import {initWaveform} from './waveform.mjs';
import {isCheckTab,checkPair} from './tabcheck.mjs';
import {playbackURL,shareTab,shareError,TabRegion} from './web.mjs';
import {pairedAudio,videoInput,describeInput,compare} from './devices.mjs';
import { AudioMonitor, audioInput } from './monitor.mjs';
import { Session } from './media.mjs';
import { evaluate } from './reference.mjs';
import { STEP } from './analyze.mjs';
const $=s=>document.querySelector(s);
const icons={
 link:'<path d="m10 14 4-4m-6 0-3 3a4.24 4.24 0 0 0 6 6l3-3m2-2 3-3a4.24 4.24 0 0 0-6-6l-3 3"/>',
 external:'<path d="M14 4h6v6m0-6L10 14m0-9H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5"/>',
 phones:'<path d="M3 14v-2a9 9 0 0 1 18 0v2M3 14q0-2 2-2h2v9H5q-2 0-2-2Zm18 0q0-2-2-2h-2v9h2q2 0 2-2Z"/>',
 demo:'<circle cx="12" cy="12" r="9"/><path d="M10 8.5v7l5-3.5Z"/>',
 help:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.6 2.6 0 1 1 4 2.2A3 3 0 0 0 12 14m0 2.7h.01"/>',
 monitor:'<rect x="2.5" y="4" width="19" height="13.5" rx="2"/><path d="M8 21h8m-4-3v3"/>',
 expand:'<path d="M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5"/>',
 off:'<path d="m3 3 18 18M8 6H4a2 2 0 0 0-2 2v8q0 2 2 2h10q2 0 2-2M10 6h4q2 0 2 2v4l6-4v9l-2-1"/>',
 vol:'<path d="M11 4 5 9H2v6h3l6 5zM15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
 sliders:'<path d="M3 6h3m4 0h11M3 12h11m4 0h3M3 18h5m4 0h9"/><circle cx="8" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="10" cy="18" r="2"/>',
 refresh:'<path d="M3.5 11a8.5 8.5 0 0 1 15-4L21 10m0-6v6h-6M20.5 13a8.5 8.5 0 0 1-15 4L3 14m0 6v-6h6"/>',
 cam:'<rect x="2" y="6" width="14" height="12" rx="2"/><path d="m16 10 6-3v10l-6-3"/>',
 file:'<path d="M4 4q0-2 2-2h8l5 5v13q0 2-2 2H6q-2 0-2-2ZM14 2v6h5M10 11v7l5-3.5Z"/>',
 mic:'<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4M9 22h6"/>',
 down:'<path d="m6 9 6 6 6-6"/>',
 timer:'<circle cx="12" cy="13.5" r="8"/><path d="M10 2h4m-2 0v3.5M18 8l2-2m-8 7.5V9"/>',
 play:'<path d="M6 4q0-1.4 1.2-.7L20 11.2q1 .8 0 1.6L7.2 20.7Q6 21.4 6 20Z" fill="currentColor" stroke="none"/>',
 stop:'<rect x="5" y="5" width="14" height="14" fill="currentColor" rx="1"/>',
 pulse:'<path d="M2 12h5l3-9 4 18 3-9h5"/>',
 history:'<path d="M3 4v6h6M3 10a9 9 0 1 1 2 8m7-11v5l3 2"/>',
 left:'<path d="M21 12H3m7-7-7 7 7 7"/>',right:'<path d="M3 12h18m-7-7 7 7-7 7"/>',
 lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 4v3"/>',
 upload:'<path d="M4 15v5h16v-5M12 3v13M6 9l6-6 6 6"/>',
 download:'<path d="M4 15v5h16v-5M12 3v13m-6-6 6 6 6-6"/>',
 close:'<path d="m5 5 14 14M5 19 19 5"/>'
};
const svg=name=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[name]+'</svg>';
document.querySelectorAll('i[data-i]').forEach(i=>i.innerHTML=svg(i.dataset.i));
const records=[];
const waveform=initWaveform();
let mode='cam', selected, running, requesting=false, result, liveStream;
const cam=$('#cam'), mic=$('#mic'), files=$('#file'), start=$('#start');
const text=(id,s)=>$(id).textContent=s;
const stopTracks=s=>s?.getTracks().forEach(t=>t.stop());
const fps=()=>parseFloat($('#rate').value);
const signed=n=>(n>=.05?'+':'')+(Math.abs(n)<.05?0:n).toFixed(1);
function notify(message=''){
  text('#notice',message);$('#notice').hidden=!message;
}
function explain(e){
  const errors={
    NotAllowedError:'アクセスが拒否されました。ブラウザとOSでカメラ・マイクの使用を許可してください。',
    NotFoundError:'映像と音声の入力機器が必要です。接続を確認して、入力設定の更新ボタンを押してください。',
    NotReadableError:'機器を開けません。他のアプリが使用中でないか確認してください。',
    OverconstrainedError:'入力機器を確認し、映像の取得設定を「自動」に戻してください。'
  };
  return errors[e.name] || (/[ぁ-んァ-ン]/.test(e.message)?e.message:
    mode==='file'?'動画を読み込めません。H.264 / AAC の MP4 または WebM をお試しください。':'入力を開始できません。PC版の最新の Chrome または Edge でお試しください。');
}
const listen=$('#listen'),volume=$('#listenVolume');
const monitor=new AudioMonitor(Number(volume.value)/100,state=>{
  const active=state==='on';
  listen.setAttribute('aria-checked',String(active));
  text('#listenState',active?'ON':state==='connecting'?'…':'OFF');
  text('#listenHint',state==='connecting'?'接続中…':active?'再生中 ・ ヘッドホン推奨':'ヘッドホン推奨');
  if(!running)start.disabled=state==='connecting';
},showLevel,e=>notify(explain(e)));
volume.oninput=()=>{
  monitor.setVolume(Number(volume.value)/100);
  text('#listenValue',volume.value+'%');
};
listen.onclick=()=>{
  if(monitor.current){monitor.stop();return}
  if(mode!=='cam'||requesting)return;
  if(!mic.value){if(mic.options.length>1){mic.focus();notify('聴きたい音声入力を選んでください。');return}return authorize(mic)}
  if(running&&!liveStream)return;
  notify();
  monitor.start(mic.value,liveStream?.getAudioTracks()[0]);
};
function status(label){
  text('#status',label);$('#status').classList.toggle('active',!!running||!!result);
}
function reset(){
  waveform.clear();
  result=null;status('待機中');notify();$('#valueType').hidden=true;
  text('#offset','--');text('#frames','--');text('#verdict','同期');
  $('#pin').style.left='50%';$('#range').style.width='0';
  $('#summary').hidden=true;text('#detail','');text('#adjust','');$('#preview').hidden=true;
  $('#test').style.display='';
  $('#idle').hidden=false;$('#liveTag').hidden=true;text('#info','');
}
function switchMode(next){
  if(running) return;
  monitor.stop();
  reset();mode=next;
  $('#listenBar').hidden=mode!=='cam';
  text('#start span',startLabel());
  for(const m of ['cam','file','web']){
    $('#'+m+'Tab').setAttribute('aria-pressed',next===m);
    $('#'+m+'Area').hidden=next!==m;
  }
  $('#refresh').hidden=$('#deviceOptions').hidden=mode!=='cam';
  if(mode==='cam'&&!supported)notify(unsupported);
}
function startLabel(){return mode==='web'?'タブを共有して測定':'測定を開始'}
const urlInput=$('#webUrl');
$('#openCheck').onclick=()=>{
  if(!running)window.open(location.protocol==='file:'?'https://atstti.github.io/SyncScope/check.html':'./check.html','_blank','noopener,noreferrer');
};
$('#webTab').onclick=()=>switchMode('web');
$('#openWeb').onclick=()=>{
  if(running)return;
  try{
    const url=playbackURL(urlInput.value);
    reset();
    window.open(url,'_blank','noopener,noreferrer');
  }catch(e){notify(e.message);urlInput.focus()}
};
urlInput.onkeydown=e=>{if(e.key==='Enter')$('#openWeb').click()};
urlInput.oninput=()=>{if(!running)reset()};
$('#camTab').onclick=()=>switchMode('cam');
$('#fileTab').onclick=()=>switchMode('file');
function useFile(f){
  if(!f||running)return;
  switchMode('file');selected=f;text('#filename',f.name);
}
$('#drop').onclick=()=>files.click();
files.onchange=()=>useFile(files.files[0]);
document.ondragover=e=>{e.preventDefault();$('#drop').classList.add('drag')};
document.ondragleave=()=>$('#drop').classList.remove('drag');
document.ondrop=e=>{e.preventDefault();$('#drop').classList.remove('drag');useFile(e.dataTransfer.files[0])};
let devices=[],pendingRefresh=false,enumeration=0;
const format=$('#format');
function matchInputs(auto=false){
  const pair=pairedAudio(devices,cam.value);
  const hint=$('#matchHint');
  if(auto && pair)mic.value=pair.deviceId;
  const matches=pair && mic.value===pair.deviceId;
  hint.dataset.kind=matches?'match':'check';
  const desc=mic.selectedOptions[0]?.text||'';
  hint.textContent=!mic.value || !cam.value ? '' : matches
    ?'映像と音声は同じ機器として認識されています。'
    :pair?'別の音声入力を選択中です。機器名を確認してください。'
    :/built.in|macbook|内蔵|integrated/i.test(desc)?'内蔵マイクの可能性があります。音声入力を確認してください。'
    :'映像と音声が目的の機器か確認してください。';
}
async function listDevices(hotplug=false){
  const revision=++enumeration;
  const found=await navigator.mediaDevices.enumerateDevices();
  if(revision!==enumeration)return;
  if(running){pendingRefresh=true;return}
  const oldCam=cam.value,oldMic=mic.value;
  devices=found;
  for(const [el,kind,label] of [[cam,'videoinput','映像'],[mic,'audioinput','音声']]){
    const old=el.value;
    const options=devices.filter(d=>d.kind===kind&&d.deviceId);
    el.replaceChildren(...options.map((d,i)=>new Option(d.label||label+'入力 '+(i+1),d.deviceId)));
    if(options.some(d=>d.deviceId===old))el.value=old;
    else if(old || hotplug || !options.length){
      const option=new Option(label+'デバイスを選択','',true,true);
      option.disabled=true;el.prepend(option);el.value='';
    }
  }
  if((oldCam && cam.value!==oldCam)||(oldMic && mic.value!==oldMic)){
    monitor.stop();
    if(mode==='cam')notify('選択中の機器が外れました。映像と音声の入力を選び直してください。');
  }
  matchInputs(!hotplug && !oldCam && !oldMic);
}
function missingSelection(){
  const el=!cam.value?cam:!mic.value?mic:null;
  if(!el)return false;
  if(el.options.length<=1)authorize(el);
  else {notify('映像と音声の入力を選んでください。');el.focus()}
  return true;
}
const supported=!!(window.MediaStreamTrackProcessor && window.VideoFrame &&
  window.AudioData && HTMLVideoElement.prototype.requestVideoFrameCallback);
const unsupported='ライブ測定にはデスクトップ版の最新の Chrome または Edge をご利用ください。Mac では HTML を右クリックし「このアプリケーションで開く」から Google Chrome を選択します。';
if(!supported)notify(unsupported);
async function authorize(target){
  if(requesting||running)return;
  requesting=true;monitor.stop();reset();
  let temp;
  try{
    if(!navigator.mediaDevices)throw Error('HTTPS またはダウンロードした HTML ファイルで開いてください。');
    status('接続中');
    temp=await navigator.mediaDevices.getUserMedia({video:true,audio:true});
    await listDevices();
    if(!cam.value||!mic.value)throw Error('入力一覧の取得に失敗しました。機器を再接続してください。');
    if(mode==='cam'){
      target?.focus();
      notify('機器を読み込みました。入力を選び、音を聴くには「音声モニター」を、測定するには「測定を開始」を押してください。');
    }
  }catch(e){notify(explain(e))}
  finally{stopTracks(temp);requesting=false;if(!running&&!result)status('待機中')}
}
if(navigator.mediaDevices){
  listDevices().catch(()=>{});
  navigator.mediaDevices.addEventListener('devicechange',()=>{
    if(requesting)return;
    if(running){pendingRefresh=true;return}
    listDevices(true).catch(()=>{});
  });
}
format.onchange=()=>{monitor.stop();reset()};
for(const el of [cam,mic]){
  const open=e=>{if(!el.value && el.options.length<=1){e.preventDefault();authorize(el)}};
  el.onpointerdown=open;
  el.onkeydown=e=>{if(['Enter',' ','ArrowDown','ArrowUp'].includes(e.key))open(e)};
  el.onchange=()=>{monitor.stop();reset();matchInputs(el===cam)};
}
$('#refresh').onclick=async()=>{
  if(running||requesting)return;
  monitor.stop();reset();
  if(!cam.value||!mic.value) return authorize();
  try{await listDevices();notify('入力機器の一覧を更新しました。')}catch(e){notify(explain(e))}
};
const markName=k=>Number.isInteger(k)?(k>0?'+':'')+k:'読取不可';
function showMarks(r){
  const counts=new Map();
  for(const {mark} of r.pairs) {
    if(Number.isInteger(mark))counts.set(mark,(counts.get(mark)||0)+1);
  }
  const marks=[...counts].sort((a,b)=>b[1]-a[1]||a[0]-b[0]);
  const unread=r.pairs.length-marks.reduce((n,[,v])=>n+v,0);
  if(unread)marks.push([null,unread]);
  $('#markCounts').replaceChildren(...marks.map(([k,count])=>{
    const cell=document.createElement('span');
    const num=document.createElement('b');
    num.textContent=markName(k);
    cell.append(num,' × '+count+' 回');
    return cell;
  }));
}
function showTabCheck(r){
  $('#checkResult').hidden=!r.web;
  if(!r.web)return;
  const pair=checkPair(r,records);
  $('#checkStats').hidden=!pair;
  if(!pair){
    text('#checkHint',r.check
      ?'確認用タブを閉じ、同じ音声出力で配信タブを測定すると、ここに両方の実測値と差が出ます。'
      :'「0 ms 確認用動画を開く」で再生し、同じ方法で確認用タブを測定すると、再生・共有時のズレと比較できます。自動識別には Chrome の通常ウィンドウで Web 版をお使いください。識別できない場合は「履歴・比較」で測定時刻から選択できます。');
    return;
  }
  const {a,b,delta,reason}=pair;
  text('#checkA',signed(a.diff)+' ms');
  text('#checkB',signed(b.diff)+' ms');
  text('#checkDelta',reason?'比較保留':signed(delta)+' ms');
  text('#checkHint','確認用 '+a.date+' ／ 測定対象 '+b.date+'　'+(reason||
    '再生環境の影響も含む参考差です。配信側の補正量はこの値だけでは決められません。'));
}
function showResult(r){
  const {diff:d,near,unstable,boundary}=r;
  const abs=Math.abs(d);

  $('#valueType').hidden=false;
  text('#valueType','動画の「0」との差');
  text('#offset',signed(d));text('#frames',signed(d*fps()/1000));
  const label=unstable?'要再測定':boundary?'範囲付近':near?'ほぼ同期':d>0?'音声遅延':'音声先行';
  text('#verdict',label);
  const pos=Math.max(-50,Math.min(50,d/10));
  $('#pin').style.left=50+pos+'%';
  $('#range').style.left=50+Math.min(pos,0)+'%';
  $('#range').style.width=Math.abs(pos)+'%';
  let advice;
  if(unstable)advice='検出回数が少ないか、ズレが変動しています。固定の遅延は設定せず、同じ入力で再測定してください。';
  else if(boundary)advice='約 ±500 ms の測定限界付近です。別の周期と取り違える可能性があります。';
  else if(near)advice='音の開始と動画の「0」の差は、入力映像の半フレーム未満です。';
  else advice='ビープ音は動画の「0」より '+abs.toFixed(1)+' ms '+(d<0?'早く':'遅く')+'始まっています。';
  $('#summary').classList.toggle('warn',unstable||boundary);
  if(r.web)advice+=' 再生とタブ共有の遅延も含みます。';
  else if(r.live)advice+=' 入力機器やブラウザの遅延も含みます。';
  text('#adjust',(r.demo?'デモ結果　':'')+advice);
  const notes=[r.pairs.length+' 回の中央値','中央値からの最大差 '+r.spread.toFixed(1)+' ms','入力間隔 約 '+r.step.toFixed(1)+' ms'];
  if(r.observed.length>2) notes.push('序盤から終盤の変化 '+signed(r.change)+' ms');
  if(r.estimated) notes.push('マーカー位置からの推定を含む');
  if(r.approx) notes.push('受信時刻で概算');
  text('#detail',notes.join('　·　'));
  $('#inputDetail').hidden=!r.live;
  if(r.live)text('#inputDetail',r.name+'　／　'+r.input.format);
  showTabCheck(r);
  showMarks(r);
  const first=r.observed[0].time;
  $('#events').replaceChildren(...r.observed.map((p,i)=>{
    const tr=document.createElement('tr');
    const values=[String(i+1)+(r.pairs.includes(p)?'':' 除外'),(p.time-first).toFixed(1)+(p.estimated?'*':''),
      (p.audio-first).toFixed(1),signed(p.diff),markName(p.mark)];
    for(const v of values)tr.insertCell().textContent=v;
    return tr;
  }));
  $('#summary').hidden=false;
}
$('#rate').onchange=()=>{if(result)showResult(result)};
function update(p,level){
  const n=Math.round(Math.min(1,Math.max(0,p))*100);
  $('.progress div').style.width=n+'%';
  showLevel(level);
  text('#start span','停止　'+n+'%');
}
function showLevel(level){
  const db=20*Math.log10(level);
  $('#segments').style.setProperty('--remaining',Math.max(0,Math.min(100,-db/0.6))+'%');
  text('#db',db<-60?'−∞ dB':Math.round(db)+' dB');
}
function lock(on){
  document.querySelectorAll('.settings select,.settings button:not(#start),#webUrl,#demo').forEach(el=>el.disabled=on);
  start.classList.toggle('stop',on);
  $('#start i').innerHTML=svg(on?'stop':'play');
  $('.progress').hidden=!on;
  update(0,0);
  if(!on)text('#start span',startLabel());
}
async function run(demo=false){
  if(running){running.abort();monitor.stop();stopTracks(liveStream);return}
  if(requesting)return;
  const web=mode==='web'&&!demo;
  const live=(mode==='cam'||web)&&!demo;
  if(!live)monitor.stop();
  if(live&&!supported)return notify(unsupported);
  if(live&&!web&&missingSelection())return;
  if(!demo&&!live&&!selected)return files.click();
  reset();
  const duration=Number($('#seconds').value);
  running=new AbortController();
  const signal=running.signal;
  lock(true);
  $('#listenBar').hidden=!live||web;
  listen.disabled=true;
  const session=new Session($('#preview'),update,signal);
  let input;
  let check=false;
  let name=demo?'デモ信号':web?'共有タブ':live?cam.selectedOptions[0].text+' / '+mic.selectedOptions[0].text:selected.name;
  try{
    if(web){
      status('タブを選択中');
      liveStream=await shareTab(navigator.mediaDevices,signal);
      signal.throwIfAborted();
      check=isCheckTab(liveStream.getVideoTracks()[0],location.origin);
      if(check)name='0 ms 確認用タブ';
      input=describeInput(liveStream,'tab');
      // Track labels can include page titles. Keep these out of history and CSV.
      input.video='共有タブ';input.audio='タブ音声';
      text('#info',input.resolution);
    }else if(live){
      status('接続中');
      // Always request both tracks together, even after listening first.
      // A standalone preview input must never supply the measurement clock.
      const resumeMonitor=!!monitor.current;
      monitor.stop();
      liveStream=await navigator.mediaDevices.getUserMedia({
        video:videoInput(cam.value,format.value),
        audio:audioInput(mic.value)
      });
      signal.throwIfAborted();
      if(resumeMonitor)monitor.start(mic.value,liveStream.getAudioTracks()[0]);
      listen.disabled=false;
      input=describeInput(liveStream,format.value);
      const s=liveStream.getVideoTracks()[0].getSettings();
      text('#info',s.width && s.height ? input.resolution+(input.fps?'　'+Number(input.fps.toFixed(2))+' fps':''):'');
    }
    $('#test').style.display='none';$('#idle').hidden=true;
    session.ctx.clearRect(0,0,480,270);$('#preview').hidden=false;$('#liveTag').hidden=false;
    text('#liveTag',demo?'DEMO　音声 +3 フレーム':web?'目盛りを探しています':live?'● LIVE':'ファイル解析');
    status(demo?'デモ実行中':web?'目盛りを検索中':live?'測定中':'解析中');
    const r=demo?await simulate(session):live?
      await session.live(liveStream,duration,web?new TabRegion():null,()=>{
        status('測定中');text('#liveTag','● '+name);
      }):await session.file(selected,duration);
    signal.throwIfAborted();
    if(web && isCheckTab(liveStream.getVideoTracks()[0],location.origin)!==check)
      throw Error('共有タブが変わったため、もう一度測定してください。');
    result={...r,...evaluate(r),live,web,demo,name,input,check,when:Date.now(),date:new Date().toLocaleTimeString('ja-JP'),fps:fps()};
    records.unshift(result);text('#count',records.length);$('#count').hidden=false;
    showResult(result);
    waveform.show(result,session.trace.finish(session.frames,result.channel));
    text('#liveTag',demo?'DEMO　模擬信号':session.zero?'検出した「0」の映像':'測定終了');
    status(demo?'デモ':'測定完了');
    if(demo)$('#waveform').scrollIntoView({block:'center'});
    else if(!document.fullscreenElement && $('.results').getBoundingClientRect().bottom>innerHeight)
      $('.results').scrollIntoView({block:'nearest',behavior:'smooth'});
  }catch(e){
    reset();
    if(!signal.aborted){notify(web?shareError(e):explain(e));if(!web)console.warn(e);$('#notice').scrollIntoView({block:'nearest'})}
  }finally{
    monitor.stop();
    stopTracks(liveStream);liveStream=null;running=null;lock(false);
    listen.disabled=false;
    $('#listenBar').hidden=mode!=='cam';
    if(!result)status('待機中');
    if(pendingRefresh){pendingRefresh=false;listDevices(true).catch(()=>{})}
  }
}
start.onclick=()=>run();

$('#demo').onclick=()=>run(true);
window.addEventListener('pagehide',()=>{running?.abort();monitor.stop();stopTracks(liveStream)});
$('#expand').onclick=async()=>{
  try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else await $('.monitor').requestFullscreen();
  }catch{notify('このブラウザでは全画面表示を利用できません。')}
};
$('#help').onclick=()=>$('#guide').showModal();
for(const b of document.querySelectorAll('.close'))b.onclick=()=>b.closest('dialog').close();
const compareA=$('#compareA'),compareB=$('#compareB');
function updateComparison(){
  const a=records[Number(compareA.value)],b=records[Number(compareB.value)];
  const {delta,notes,reason}=compare(a,b);
  text('#compareValue',reason?'比較できません':'B − A　'+signed(delta)+' ms');
  text('#compareInfo',reason||((Math.abs(delta)<.05?'表示上の差はありません。':
    'B の音声は A と比べて '+Math.abs(delta).toFixed(1)+' ms '+(delta>0?'遅い':'早い')+'結果です。')+
    notes.join('')+' 動画の「0」からの実測値は変わりません。'));
}
compareA.onchange=compareB.onchange=updateComparison;
$('#history').onclick=()=>{
  const ids=records.map((r,i)=>({r,i})).filter(x=>!x.r.demo);
  $('#comparePanel').hidden=ids.length<2;
  if(ids.length>=2){
    for(const select of [compareA,compareB]){
      select.replaceChildren(...ids.map(({r,i})=>new Option(r.date+'　'+signed(r.diff)+' ms　'+r.name,i)));
    }
    compareA.value=(ids.slice(1).find(x=>x.r.live===ids[0].r.live)||ids[1]).i;
    compareB.value=ids[0].i;
    updateComparison();
  }
  const entries=$('#entries');
  entries.replaceChildren();
  if(!records.length)entries.textContent='まだ測定履歴がありません。';
  for(const r of records){
    const el=document.createElement('article');
    const b=document.createElement('b');
    b.textContent=r.date+'　'+signed(r.diff)+' ms　'+signed(r.diff*r.fps/1000)+' フレーム';
    el.append(b,document.createElement('br'),r.name+'　·　'+r.pairs.length+' 回'+(r.unstable?'　要再測定':''));
    if(r.live){
      const info=document.createElement('small');
      info.textContent=r.input.format+(r.approx?'　受信時刻で概算':'')+(r.estimated?'　目盛りからの推定を含む':'');
      el.append(info);
    }
    entries.append(el);
  }
  $('#save').disabled=!records.length;
  $('#log').showModal();$('#log').scrollTop=0;
};
$('#save').onclick=()=>{
  const rows=[['測定時刻','入力','換算fps','中央値(ms)','フレーム','検出番号','映像時刻(ms)','音声時刻(ms)','差(ms)','映像時刻の推定','受信時刻による概算','音の開始時の目盛り','集計対象','要再測定','測定方式','映像入力','音声入力','取得設定','取得解像度','取得fps','音声Hz','音声ch数','映像時刻の取得方法','音声時刻の取得方法']];
  for(const r of records)r.observed.forEach((p,i)=>rows.push([r.date,r.name,r.fps,r.diff.toFixed(2),(r.diff*r.fps/1000).toFixed(2),i+1,p.time.toFixed(2),p.audio.toFixed(2),p.diff.toFixed(2),p.estimated,r.approx,p.mark??'読取不可',r.pairs.includes(p),r.unstable,r.web?'タブ共有':r.live?'ライブ':r.demo?'デモ':'ファイル',r.input?.video??'',r.input?.audio??'',r.input?.mode??'',r.input?.resolution??'',r.input?.fps??'',r.input?.sampleRate??'',r.input?.channels??'',r.videoClock??'',r.audioClock??'']));
  const csv=rows.map(row=>row.map((v,i)=>{
    const s=[1,15,16].includes(i)&&/^[\s=+@-]/.test(v)?"'"+v:String(v);
    return '"'+s.replaceAll('"','""')+'"';
  }).join(',')).join('\r\n');
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
  a.download='SyncScope.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
};

// Draw a local test signal and send both streams through the same detectors.
async function simulate(session){
  const src=document.createElement('canvas');src.width=480;src.height=270;
  const ctx=src.getContext('2d');
  for(let n=0;n<240;n++){
    session.signal.throwIfAborted();
    const t=n*STEP,k=n%60-30;
    ctx.fillStyle='#0c1426';ctx.fillRect(0,0,480,270);
    ctx.textAlign='center';ctx.fillStyle='#92a8ce';ctx.font='bold 12px Arial';ctx.fillText('S Y N C S C O P E',240,79);
    ctx.fillStyle=k?'#fff':'#42e09e';ctx.font='bold 54px Arial';ctx.fillText((k>0?'+':'')+k,240,143);
    for(let i=-30;i<30;i++){
      const x=240+(i<-14?i+16:i>14?i-15:i)*16.3,y=i<-14?190:i>14?242:218;
      ctx.fillStyle=k?'#408afe':'#46e494';ctx.beginPath();ctx.arc(x,y,6,0,Math.PI*2);ctx.fill();
      if(k===i){ctx.fillStyle='#ff4939';ctx.beginPath();ctx.arc(x,y-12,6,0,Math.PI*2);ctx.fill()}
    }
    session.frame(src,t);
    const wave=new Float32Array(801);
    if(k===3)for(let i=0;i<wave.length;i++)
      wave[i]=.5*Math.sin(i*Math.PI/24)*Math.min(1,i/6,(800-i)/6);
    session.audio(wave,48000,t,0);
    if(n%12===11){session.update(n/240,session.meter());await new Promise(r=>setTimeout(r,10))}
  }
  return session.result();
}
