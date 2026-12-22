// Timing for PhotoJoseph's 59.94 fps pattern. All times are in milliseconds.
export const STEP = 1001/60, PERIOD = 60*STEP;
export function median(a) {
  const b = [...a].sort((x,y)=>x-y), i=b.length>>1;
  return b.length%2 ? b[i] : (b[i-1]+b[i])/2;
}

// Reduce the lower portion of the pattern to the location of the red speaker.
// Use the three blue/green rows to reject other red objects, and measure the
// pitch from the full width of the middle row (including horizontal padding).
export function marker(data, w=480, h=270) {
  const cols = new Uint16Array(w), rows=new Uint16Array(h);
  let blue=0, green=0;
  for(let y=Math.floor(h*.55);y<h;y++) {
    for(let x=0,i=y*w*4;x<w;x++,i+=4) {
      const r=data[i],g=data[i+1],b=data[i+2];
      if(g>95 && g>r+38 && g>b+32) green++;
      else if(b>110 && b>r+65 && b>g+32) blue++;
      else continue;
      cols[x]++; rows[y]++;
    }
  }
  if(blue+green<550) return null;
  // The longest band of dots is the middle row. Search only the gap
  // above it, excluding the red rules running through the numbers.
  let mid=0,best=0;
  for(let y=165;y<h-10;y++) {
    let area=0;
    for(let j=y-4;j<=y+4;j++) area+=rows[j];
    if(area>best){mid=y;best=area}
  }
  if(best<w*1.3 || !rows.slice(mid-37,mid-14).some(v=>v>w*.11) ||
      !rows.slice(mid+13,mid+36).some(v=>v>w*.11)) return null;
  let left=0,right=w-1;
  while(cols[left]<3 && left<w-1) left++;
  while(cols[right]<3 && right>0) right--;
  if(right-left<w*.48) return null;
  const pitch=(right-left)/28.75;
  const zero=green>blue*2;
  // Top row -30..-15, middle -14..+14, bottom +15..+29.
  // Look only in the gaps between rows. Keep the marker with the most
  // red pixels, rejecting the thin red lines through the blue dots.
  let winner=0, position=null;
  for(const [dy,base,min,max] of [[0,0,-14,14],[-28,-16,-30,-15],[24,15,15,29]]) {
    let n=0,xsum=0;
    for(let y=mid+dy-19;y<=mid+dy-5;y++){
      if(y<0||y>=h||rows[y]>w*.07)continue;
      for(let x=left;x<=right;x++){
        const i=(y*w+x)*4,r=data[i];
        if(r>125 && r>data[i+1]+65 && r>data[i+2]+55) {xsum+=x;n++}
      }
    }
    if(n<12 || n>200 || n<=winner)continue;
    const cell=(xsum/n-(left+right)/2)/pitch;
    const k=Math.round(cell)+base;
    if(k<min||k>max||Math.abs(cell-Math.round(cell))>.42)continue;
    winner=n;position=k;
  }
  if(position===null || (zero && Math.abs(position)>1))return null;
  return {k:zero?0:position,zero};
}

// A two-millisecond quadrature detector rejects noise, speech and constant tones.
// Keep the original timestamps across packets, including gaps and edit offsets.
export class Beeps {
  events=[]; ends=[]; n=0; re=0; im=0; energy=0; burst=[]; peak=0;
  push(samples,sr,start) {
    const len=Math.round(sr/500);
    if(this.rate!==sr || Math.abs(start-this.end)>1.5) {
      this.n=this.re=this.im=this.energy=0;
      this.rate=sr;
      this.cos=Float32Array.from({length:len},(_,i)=>Math.cos(2000*Math.PI*i/sr));
      this.sin=Float32Array.from({length:len},(_,i)=>Math.sin(2000*Math.PI*i/sr));
    }
    this.end=start+samples.length*1000/sr;
    for(let i=0;i<samples.length;i++) {
      const v=samples[i];
      if(!this.n) this.time=start+i*1000/sr;
      this.peak=Math.max(this.peak,Math.abs(v));
      this.re+=this.cos[this.n]*v;
      this.im+=this.sin[this.n]*v;
      this.energy+=v*v;
      if(++this.n===len) {
        const power=2*(this.re**2+this.im**2)/len;
        const strength=Math.sqrt(power/len);
        if(strength>.003 && power>.52*this.energy) {
          if(this.burst.length && this.time-this.last>4.5) this.finish();
          if(this.burst.length<55) this.burst.push({t:this.time,a:strength});
          this.last=this.time;
        } else if(this.time-this.last>3.5) this.finish();
        this.n=this.re=this.im=this.energy=0;
      }
    }
  }
  finish() {
    const b=this.burst;
    if(b.length>=4 && b.length<=35) {
      const max=Math.max(...b.map(p=>p.a));
      const first=b.find(p=>p.a>=.23*max);
      if(b.filter(p=>p.a>=.23*max).length>=4) {
        const t=first.t+Math.max(0,1-first.a/max)*2;
        if(!this.events.length || t-this.events.at(-1)>100){
          this.events.push(t);
          this.ends.push(b.at(-1).t+2);
        }
      }
    }
    this.burst=[];
  }
}

export function centers(frames) {
  const groups=[];
  for(const {time,k,zero} of frames) {
    if(!Number.isInteger(k)||Math.abs(k)>10)continue;
    const t=time-k*STEP;
    let group=groups.at(-1);
    if(!group || Math.abs(t-group[0].t)>85) groups.push(group=[]);
    group.push({t,k,zero});
  }
  const result=[];
  for(const g of groups) {
    const exact=g.find(p=>p.zero);
    if(!exact && (new Set(g.map(p=>p.k)).size<3 ||
       !g.some(p=>p.k<=0) || !g.some(p=>p.k>=0))) continue;
    const t=exact?.t ?? median(g.map(p=>p.t));
    if(!result.length || t-result.at(-1).time>500)
      result.push({time:t,estimated:!exact});
  }
  return result;
}
// Read the scale on the observed frame whose timestamp interval includes
// the beep. Do not synthesize a scale value from the calculated offset.
export function markAt(frames,audio,maxGap) {
  for(let i=1;i<frames.length;i++){
    const a=frames[i-1],b=frames[i];
    if(a.time<=audio && audio<b.time){
      if(!Number.isInteger(a.k) || b.time-a.time>maxGap)return null;
      return a.k;
    }
  }
  return null;
}
export function measure(frames,beeps) {
  const video=centers(frames);
  if(video.length<2) throw Error('映像の「0」を検出できません。59.94 fps のテスト映像を全画面で、4秒以上再生してください。');
  if(beeps.length<2) throw Error('ビープ音を検出できません。音声入力と音量を確認してください。');
  const elapsed=frames.slice(1).map((f,i)=>f.time-frames[i].time).filter(dt=>dt>0);
  const maxGap=Math.min(75,Math.max(STEP,median(elapsed))*1.6);
  const pairs=[];
  for(const v of video) {
    const audio=beeps.reduce((a,b)=>Math.abs(b-v.time)<Math.abs(a-v.time)?b:a);
    const diff=audio-v.time;
    if(Math.abs(diff)<=PERIOD/2 && audio!==pairs.at(-1)?.audio)
      pairs.push({...v,audio,diff,mark:markAt(frames,audio,maxGap)});
  }
  // Wrap at half a cycle, then find the densest group of offsets.
  const wrap=x=>x-PERIOD*Math.round(x/PERIOD);
  const cluster=pairs.map(p=>pairs.filter(q=>Math.abs(wrap(q.diff-p.diff))<47))
    .sort((a,b)=>b.length-a.length)[0] || [];
  const stable=cluster.filter(p=>cluster.some(q=>{
    const d=Math.abs(p.time-q.time);
    return d>800 && Math.abs(wrap(d))<65;
  }));
  if(stable.length<2 || stable.length<pairs.length*.5)
    throw Error('周期が安定しません。映像と音声が同じテスト信号か確認し、もう一度測定してください。');
  const ref=stable[0].diff;
  const diff=wrap(ref+median(stable.map(p=>wrap(p.diff-ref))));
  const spread=Math.max(...stable.map(p=>Math.abs(wrap(p.diff-diff))));
  // Check the whole measurement. The cluster alone can look consistent
  // when there is clock drift or a step change over the capture.
  const offsets=pairs.map(p=>wrap(p.diff-diff));
  const span=Math.max(...offsets)-Math.min(...offsets);
  const n=Math.max(1,Math.floor(offsets.length/3));
  const change=median(offsets.slice(-n))-median(offsets.slice(0,n));
  return {diff,spread,span,change,pairs:stable,observed:pairs,estimated:stable.some(p=>p.estimated)};
}
