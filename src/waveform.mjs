import {STEP} from './analyze.mjs';

const maxFrames=2400, maxSamples=4400000;
// Keep small stills only for recognizable test frames. No recording or export.
// The analysis modifies frame.time in place to put it on the AUDIO clock.
export class Trace {
  tracks=[];
  count=0;
  constructor(){
    const c=document.createElement('canvas');
    c.width=112;c.height=63;
    this.ctx=c.getContext('2d',{willReadFrequently:true});
  }
  thumb(source){
    if(this.count>=maxFrames)return;
    this.count++;
    this.ctx.drawImage(source,0,0,112,63);
    return this.ctx.getImageData(0,0,112,63);
  }
  audio(data,rate,start,channel){
    const track=this.tracks[channel]??={blocks:[],count:0};
    if(track.count+data.length>maxSamples)return;
    track.blocks.push({samples:data.slice(),rate,start});
    track.count+=data.length;
  }
  finish(frames,channel){
    return {frames,channel,blocks:this.tracks[channel]?.blocks||[]};
  }
}

// Do not interpolate silence or join samples over a missing packet.
export function samplesIn(blocks,from,to,visit){
  let peak=0;
  for(const {samples,rate,start} of blocks){
    const step=1000/rate;
    if(start>=to||start+samples.length*step<=from)continue;
    const i0=Math.max(0,Math.ceil((from-start)/step));
    const i1=Math.min(samples.length,Math.ceil((to-start)/step));
    for(let i=i0;i<i1;i++){
      const a=samples[i];
      peak=Math.max(peak,Math.abs(a));
      visit(start+i*step,a,step);
    }
  }
  return peak;
}
// The matched 1 kHz windows identify the tone. Find sustained edges using
// original sample timestamps on either side, ignoring isolated transients.
export function refineTone(blocks,coarseStart,coarseEnd){
  const points=[],noise=[];
  let peak=0;
  samplesIn(blocks,coarseStart-6,coarseEnd+6,(time,value,step)=>{
    const a=Math.abs(value);
    if(time<coarseStart-3||time>coarseEnd+3)noise.push(a);
    else {
      points.push({time,a,step});
      if(time>=coarseStart+1 && time<coarseEnd-1)peak=Math.max(a,peak);
    }
  });
  const fallback={start:coarseStart,end:null,coarse:true};
  if(!peak||!noise.length||!points.length)return fallback;
  noise.sort((a,b)=>a-b);
  const threshold=Math.max(.01*peak,noise[noise.length>>1]*6);
  if(threshold>.4*peak)return fallback;
  const edge=(dir,anchor)=>{
    const count=Math.max(3,Math.round(.25/points[0].step));
    for(let i=dir>0?0:points.length-1;i>=0&&i<points.length;i+=dir){
      const p=points[i];
      if(Math.abs(p.time-anchor)>2.5 || p.a<threshold)continue;
      let above=0,contiguous=true;
      for(let j=0;j<count;j++){
        const q=points[i+dir*j];
        if(!q||Math.abs(q.time-p.time-dir*j*p.step)>p.step*.8){contiguous=false;break}
        if(q.a>=Math.max(threshold,.08*peak))above++;
      }
      if(contiguous && above>=count*.5)return p.time;
    }
    return null;
  };
  const start=edge(1,coarseStart),last=edge(-1,coarseEnd);
  if(start===null)return fallback;
  return {start,end:last>start?last:null,coarse:false};
}

export function viewport(pair,zoom,pan){
  if(zoom==='tone' && pair.audioEnd!=null){
    const span=Math.max(6,(pair.audioEnd-pair.audio)*1.8);
    const center=(pair.audio+pair.audioEnd)/2+pan;
    return {from:center-span/2,to:center+span/2,span};
  }
  const span=Math.max(10*STEP,Math.abs(pair.diff)+6*STEP)/(zoom==='tone'?1:zoom);
  const center=pair.time+(zoom===1||zoom==='tone'?pair.diff/2:pair.diff)+pan;
  return {from:center-span/2,to:center+span/2,span};
}
export function visibleFrames(frames,step,from,to){
  const out=[];
  const gap=Math.min(75,Math.max(step,STEP)*1.6);
  for(const [i,f] of frames.entries()){
    if(f.time>=to||f.time+gap<from)continue;
    const next=frames[i+1]?.time;
    const end=next>f.time&&next-f.time<=gap?next:f.time+Math.min(gap,step);
    if(end>from)out.push({frame:f,end});
  }
  return out;
}
const signed=n=>(n>=.05?'+':'')+(Math.abs(n)<.05?0:n).toFixed(1);
const cyan='#49e2c3',amber='#ffb454',ice='#d9e7fa';
const el=id=>document.getElementById(id);
export function initWaveform(){
  const wrap=el('waveform'),canvas=el('wavePlot'),ctx=canvas.getContext('2d');
  const scratch=document.createElement('canvas');
  scratch.width=112;scratch.height=63;
  const select=el('waveSelect');
  let r,trace,index,zoom=1,pan=0,drag,hover;
  function draw(){
    if(!trace||wrap.hidden||!canvas.clientWidth)return;
    const p=r.observed[index];
    const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(3,window.devicePixelRatio||1);
    const {from,to,span}=viewport(p,zoom,pan);
    const x=t=>w*(t-from)/span;
    const video=x(p.time),audio=x(p.audio),endX=p.audioEnd==null?null:x(p.audioEnd);
    const zeroText=p.estimated?'映像 0（推定）':'映像 0';
    const top=45,bottom=top+Math.min(72,Math.max(42,w*.068)),mid=bottom+27;
    const y0=mid+(h-34-mid)/2,amp=(h-34-mid)*.42;
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    ctx.scale(dpr,dpr);
    const line=(ax,ay,bx,by,color,weight=1)=>{
      ctx.strokeStyle=color;ctx.lineWidth=weight;ctx.beginPath();ctx.moveTo(ax,ay);ctx.lineTo(bx,by);ctx.stroke();
    };
    const rect=(left,y,width,height,color)=>{ctx.fillStyle=color;ctx.fillRect(left,y,width,height)};
    const label=(str,left,y,color=ice,size=12,bold=false,align='center')=>{
      ctx.font=(bold?'600 ':'')+size+'px Arial, "Hiragino Sans", "Noto Sans CJK JP", sans-serif';
      ctx.fillStyle=color;ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillText(str,left,y);
    };
    rect(0,0,w,h,'#101b30');
    rect(0,top,w,mid-top,'#192841');
    rect(0,mid,w,h-34-mid,'#0b1528');
    const tick=[.1,.2,.5,1,2,5,10,20,25,50,100,200,500].find(t=>t*w/span>=62)||500;
    const unit=tick/5;
    for(let i=Math.floor((from-p.time)/unit);i*unit<=to-p.time;i++){
      const l=x(p.time+i*unit),major=i%5===0;
      if(major)line(l,mid,l,h-34,'#243451');
      line(l,h-34,l,h-(major?27:30),'#65809d');
      if(major&&l>22&&l<w-34){
        const n=Number((i*unit).toFixed(2));
        label((n>0?'+':'')+n,l,h-14,n?'#b5c6dc':cyan,11);
      }
    }
    label('ms',w-9,h-14,'#9bafca',11,false,'right');
    rect(video,mid,audio-video,h-34-mid,'#558dff1c');
    for(const {frame:f,end} of visibleFrames(trace.frames,r.step,from,to)){
      const l=x(f.time),width=x(end)-l;
      const left=Math.max(0,l),right=Math.min(w,l+width);
      const c=f.zero?cyan:'#b7cbe6';
      if(width<=0)continue;
      if(f.thumb){
        const dw=Math.min(width-2,(bottom-top)*16/9);
        const dh=dw*9/16;
        if(dw>0){
          scratch.getContext('2d').putImageData(f.thumb,0,0);
          const offset=Math.max(l+1,Math.min(l+width-dw-1,(left+right-dw)/2));
          ctx.drawImage(scratch,offset,top+(bottom-top-dh)/2,dw,dh);
        }
      }
      if(f.zero)rect(l,top,width,mid-top,'#33dfb119');
      line(l,top,l,mid,'#41516c');
      if(right-left>=23){
        const k=f.k;
        label(k===null?'·':(k>0?'+':'')+k,(left+right)/2,bottom+12,c,13,true);
      }
    }
    line(0,y0,w,y0,'#485c78');
    // Sample-accurate at high zoom. At low zoom keep both extrema per physical pixel.
    const bins=canvas.width;
    const lo=new Float32Array(bins).fill(Infinity),hi=new Float32Array(bins).fill(-Infinity);
    let stepSize=0;
    const peak=samplesIn(trace.blocks,from,to,(t,a,dt)=>{
      const i=Math.floor(x(t)*dpr);
      if(i<0||i>=bins)return;
      stepSize=dt;
      lo[i]=Math.min(lo[i],a);hi[i]=Math.max(hi[i],a);
    });
    const gain=amp/Math.max(.005,peak);
    const stride=Math.max(1,Math.ceil(stepSize*bins/span));
    ctx.strokeStyle='#8bbcff';ctx.beginPath();ctx.lineWidth=1.4;
    let last=-Infinity;
    for(let i=0;i<bins;i++){
      if(lo[i]===Infinity)continue;
      const u=i/dpr;
      if(i-last>stride+1)ctx.moveTo(u,y0-hi[i]*gain);
      else ctx.lineTo(u,y0-hi[i]*gain);
      if(hi[i]!==lo[i])ctx.lineTo(u,y0-lo[i]*gain);
      last=i;
    }
    ctx.stroke();
    if(!stepSize)label('波形データなし',w/2,y0,'#e5ebfa',12,true);
    const pin=(l,str,color,align,dashed)=>{
      if(l<0||l>w)return;
      if(dashed)ctx.setLineDash([5,4]);
      line(l,34,l,h-34,color,2);
      ctx.setLineDash([]);
      ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(l-5,31);ctx.lineTo(l+5,31);ctx.lineTo(l,39);ctx.fill();
      const extra=str.includes('推定')?49:30;
      const target=align==='right'?l-extra-4:align==='left'?l+extra+4:l;
      label(str,Math.min(w-extra,Math.max(extra,target)),17,color,12,true);
    };
    const gap=Math.abs(video-audio);
    if(gap>134&&Math.min(video,audio)>0&&Math.max(video,audio)<w){
      const center=(video+audio)/2;
      line(Math.min(video,audio)+12,30,center-42,30,'#788ea9');
      line(center+42,30,Math.max(video,audio)-12,30,'#788ea9');
      label(signed(p.diff)+' ms',center,29,ice,13,true);
    }
    const tight=gap<112;
    if(endX!==null && endX>=0 && endX<=w){
      ctx.setLineDash([4,3]);
      line(endX,mid,endX,h-34,'#d9b4ff',2);
      ctx.setLineDash([]);
      if(endX-audio>65 && endX<w-35 && Math.abs(video-endX)>65)
        label('音声終了',endX,17,'#d9b4ff',12,true);
    }
    pin(video,zeroText,cyan,tight?(p.diff>=0?'right':'left'):'center',p.estimated);
    pin(audio,p.coarse?'開始（推定）':'音声開始',amber,tight?(p.diff>=0?'left':'right'):'center',p.coarse);
    if(w>470 && Math.min(Math.abs(audio-w+52),Math.abs(video-w+52),Math.abs((endX??0)-w+52))>90)
      label('時間  →',w-15,17,'#adbed7',12,true,'right');
    if(hover!=null&&!drag){
      const time=from+hover*span/w-p.time;
      line(hover,top,hover,h-34,'#f7faffaa');
      const left=Math.max(0,Math.min(w-84,hover-42));
      rect(left,h-32,84,32,'#2b4262');
      label(signed(time)+' ms',left+42,h-15,'white',12,true);
    }
    const raw=signed(p.diff)+' ms';
    el('waveDiff').textContent=raw+'  /  '+signed(p.diff*parseFloat(el('rate').value)/1000)+' フレーム';
    el('waveKind').textContent=(r.demo?'デモ  ·  ':'')+'CH '+(trace.channel+1)+'  ·  '+(trace.blocks[0].rate/1000)+' kHz';
    el('waveZoom').textContent=zoom==='tone'?'音幅':zoom+'×';
    el('waveTone').disabled=endX===null;
    el('waveTone').setAttribute('aria-pressed',String(zoom==='tone'));
    el('endLegend').hidden=endX===null;
    el('waveLess').disabled=zoom===1;
    el('waveMore').disabled=zoom===16;
    el('wavePrev').disabled=index===0;
    el('waveNext').disabled=index===r.observed.length-1;
    el('waveLegend').textContent=zeroText;
    el('waveNote').textContent=(p.coarse?'音の開始位置は概算です。':'')+
      (p.estimated?'緑のフレームが取得できず、目盛りから「0」を推定しました。':'')+
      (r.approx?'受信時刻による概算です。':'')+
      (r.pairs.includes(p)?'':'この検出は集計対象外です。')+
      '時間は左から右に進みます。'+(endX===null?'':'音声開始 '+signed(p.diff)+' ms　／　音声終了 '+signed(p.audioEnd-p.time)+' ms　／　長さ '+(p.audioEnd-p.audio).toFixed(1)+' ms');
    canvas.setAttribute('aria-label',zeroText+' に対する音声開始 '+raw+'。表示範囲 '+signed(from-p.time)+' ～ '+signed(to-p.time)+' ms');
  }
  function choose(i){
    index=i;select.selectedIndex=i;hover=undefined;pan=0;
    if(zoom==='tone'&&r.observed[i].audioEnd==null)zoom=1;
    draw();
  }
  function scale(z){zoom=z;pan=0;hover=undefined;draw()}
  select.onchange=()=>choose(select.selectedIndex);
  el('wavePrev').onclick=()=>choose(index-1);
  el('waveNext').onclick=()=>choose(index+1);
  el('waveTone').onclick=()=>scale('tone');
  const nextZoom=dir=>{
    const p=r.observed[index];
    const z=viewport(p,1,0).span/viewport(p,zoom,0).span;
    const next=dir>0?Math.floor(Math.log2(z)+1e-6)+1:Math.ceil(Math.log2(z)-1e-6)-1;
    scale(Math.max(1,Math.min(16,2**next)));
  };
  el('waveMore').onclick=()=>nextZoom(1);
  el('waveLess').onclick=()=>nextZoom(-1);
  el('waveFit').onclick=()=>scale(1);
  el('waveFocus').onclick=()=>scale(16);
  function move(next){
    const p=r.observed[index],{span,from}=viewport(p,zoom,0);
    const start=Math.min(p.time,p.audio)-160,end=Math.max(p.time,p.audio)+160;
    pan=Math.max(start-from,Math.min(end-from-span,next));draw();
  }
  canvas.onpointerdown=e=>{
    drag={at:e.clientX,pan};canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove=e=>{
    if(!trace)return;
    hover=e.clientX-canvas.getBoundingClientRect().left;
    if(drag)move(drag.pan+(drag.at-e.clientX)*viewport(r.observed[index],zoom,0).span/canvas.clientWidth);
    else draw();
  };
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=()=>{drag=null;hover=undefined;draw()};
  canvas.onpointerleave=()=>{hover=undefined;draw()};
  canvas.onkeydown=e=>{
    if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
      e.preventDefault();move(pan+(e.key==='ArrowRight'?1:-1)*viewport(r.observed[index],zoom,0).span*.2);
    }
  };
  new ResizeObserver(draw).observe(canvas);
  el('rate').addEventListener('change',draw);
  return {
    clear(){
      r=null;trace=null;drag=null;hover=undefined;wrap.hidden=true;
      canvas.width=1;scratch.width=112;select.replaceChildren();
    },
    show(result,data){
      if(!data?.blocks?.length||!result.observed.length)return;
      r=result;trace=data;zoom=1;wrap.hidden=false;
      select.replaceChildren(...r.observed.map((p,i)=>new Option('検出 '+(i+1)+' / '+r.observed.length+'　'+signed(p.diff)+' ms'+(r.pairs.includes(p)?'':'（除外）'),i)));
      const closest=r.pairs.reduce((a,b)=>Math.abs(b.diff-r.diff)<Math.abs(a.diff-r.diff)?b:a);
      choose(r.observed.indexOf(closest));
    }
  };
}
