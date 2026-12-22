import {Trace,refineTone} from './waveform.mjs';
import { hevcFrames } from './hevc.mjs';
import { Input, BlobSource, ALL_FORMATS, CanvasSink, AudioBufferSink } from 'mediabunny';
import { Beeps, marker, measure, median, STEP } from './analyze.mjs';

export class Session {
  trace=new Trace(); frames=[]; channels=[]; times=[]; approx=false;
  constructor(canvas,update,signal) {
    this.ctx=canvas.getContext('2d',{willReadFrequently:true});
    this.update=update;
    this.signal=signal;
  }
  frame(source,time,box) {
    if(box)this.ctx.drawImage(source,...box,0,0,480,270);
    else this.ctx.drawImage(source,0,0,480,270);
    this.times.push(time);
    const image=this.ctx.getImageData(0,0,480,270);
    const p=marker(image.data);
    if(p?.zero) this.zero=image;
    this.frames.push({k:null,...p,time,thumb:p?this.trace.thumb(this.ctx.canvas):null});
    return !!p;
  }
  audio(data,rate,t,c) {
    (this.channels[c]??=new Beeps()).push(data,rate,t);
    this.trace.audio(data,rate,t,c);
  }
  meter(){
    const level=Math.max(0,...this.channels.map(b=>b.peak));
    for(const b of this.channels) b.peak=0;
    return level;
  }
  result() {
    for(const b of this.channels) b.finish();
    let error, best;
    for(const [channel,b] of (this.channels.length?this.channels:[new Beeps()]).entries()) {
      try {
        const blocks=this.trace.tracks[channel]?.blocks||[];
        const tones=b.events.map((t,i)=>refineTone(blocks,t,b.ends[i]));
        const r=measure(this.frames,tones.map(t=>t.start));
        for(const pair of r.observed){
          const tone=tones.find(t=>t.start===pair.audio);
          pair.audioEnd=tone.end;
          pair.coarse=tone.coarse;
        }
        if(!best || r.pairs.length>best.pairs.length) best={...r,channel};
      } catch(e){error=e}
    }
    if(!best) throw error;
    if(this.zero) this.ctx.putImageData(this.zero,0,0);
    const step=median(this.times.slice(1).map((t,i)=>t-this.times[i]));
    return {...best,step,approx:this.approx};
  }
  async file(file,duration) {
    const input=new Input({formats:ALL_FORMATS,source:new BlobSource(file)});
    const cleanup=()=>input.dispose();
    this.signal.addEventListener('abort',cleanup,{once:true});
    try {
      const [v,a]=await Promise.all([input.getPrimaryVideoTrack(),input.getPrimaryAudioTrack()]);
      if(!v || !a) throw Error('映像と音声の両方が入った動画を選んでください。');
      const native=await v.canDecode();
      const software=!native && await v.getCodec()==='hevc';
      if((!native && !software) || !await a.canDecode())
        throw Error('このブラウザでは映像または音声をデコードできません。H.264 / AAC の MP4 または WebM をお試しください。');
      const from=Math.max(await v.getFirstTimestamp(),await a.getFirstTimestamp(),0);
      const end=Math.min(from+duration,await input.computeDuration());
      if(end-from<1)throw Error('映像と音声が重なる区間が短すぎます。4秒以上の録画をお試しください。');
      const video=software?hevcFrames(v,from,end,this.signal):new CanvasSink(v,{width:480,height:270,fit:'fill',poolSize:2}).canvases(from,end);
      const as=new AudioBufferSink(a);
      const audio=as.buffers(from,end);
      let until=-Infinity,prev=0;
      try {
        for await (const {canvas,timestamp} of video) {
          this.signal.throwIfAborted();
          this.frame(canvas,timestamp*1000);
          while(until<timestamp+.05) {
            const packet=await audio.next();
            if(packet.done){until=Infinity;break}
            const {buffer,timestamp:t}=packet.value;
            for(let c=0;c<Math.min(buffer.numberOfChannels,2);c++)
              this.audio(buffer.getChannelData(c),buffer.sampleRate,t*1000,c);
            until=t+buffer.duration;
          }
          if(performance.now()-prev>55){
            prev=performance.now();
            this.update((timestamp-from)/(end-from),this.meter());
            await new Promise(r=>setTimeout(r,0));
          }
        }
      } finally {await audio.return()}
      return this.result();
    } finally {
      this.signal.removeEventListener('abort',cleanup);cleanup();
    }
  }
  async live(stream,duration,region,onPattern) {
    if(!window.MediaStreamTrackProcessor || !HTMLVideoElement.prototype.requestVideoFrameCallback)
      throw Error('ライブ測定には PC 版の最新の Chrome または Edge をお使いください。');
    const v=document.createElement('video');
    v.playsInline=true;v.muted=true;
    v.srcObject=new MediaStream(stream.getVideoTracks());
    const reader=new MediaStreamTrackProcessor({track:stream.getAudioTracks()[0]}).readable.getReader();
    let id,timer,stopped=false;
    const abort=()=>{stopped=true; reader.cancel().catch(()=>{}); v.pause()};
    this.signal.addEventListener('abort',abort,{once:true});
    const videoOffsets=[],audioOffsets=[];
    try {
      await v.play();
      this.signal.throwIfAborted();
      const connected=performance.now();
      let start=region?null:connected;
      await new Promise((resolve,reject)=>{
        function tick(){
          if(stopped) return reject(Error('中止しました'));
          if(stream.getTracks().some(t=>t.readyState==='ended')) return reject(Error(region?'タブの共有が終了しました。':'機器との接続が切れました。'));
          if(start===null){
            session.update(0,session.meter());
            if(performance.now()-connected>12000)
              reject(Error('同期テストの目盛りが見つかりません。広告が終わり、動画全体が大きく映った状態で再度共有してください。'));
            return;
          }
          const f=(performance.now()-start)/(duration*1000);
          session.update(f,session.meter());
          if(f>=1) resolve();
        }
        const session=this;
        timer=setInterval(tick,80);
        const frame=(_,m)=>{
          if(stopped) return;
          try {
            const now=performance.now();
            const valid=Number.isFinite(m.captureTime) && m.captureTime>0 && Math.abs(now-m.captureTime)<1500;
            // A busy compositor can advance the element between scheduling
            // a callback and sampling the pixels. Keep the actual frame's PTS.
            const snapshot=new VideoFrame(v);
            try {
              const media=snapshot.timestamp/1000;
              if(Math.abs(media-m.mediaTime*1000)>1) return;
              const arrival=Number.isFinite(m.presentationTime)?m.presentationTime:now;
              videoOffsets.push({offset:(valid?m.captureTime:arrival)-media,valid});
              const box=region?.region(snapshot,media);
              if(region && !box)return;
              const detected=this.frame(snapshot,media,box);
              region?.observe(detected);
              if(detected && start===null){start=now;onPattern?.()}
              if(this.frames.at(-1)?.time===media && valid)
                this.frames.at(-1).capture=m.captureTime;
            } finally {
              snapshot.close();
              if(!stopped)id=v.requestVideoFrameCallback(frame);
            }
          } catch(e){reject(e)}
        };
        id=v.requestVideoFrameCallback(frame);
        (async()=>{
          while(!stopped){
            const {value:a,done}=await reader.read();
            if(done) break;
            try{
              const t=a.timestamp/1000;
              audioOffsets.push(performance.now()-t);
              for(let c=0;c<Math.min(a.numberOfChannels,2);c++){
                const arr=new Float32Array(a.numberOfFrames);
                a.copyTo(arr,{planeIndex:c,format:'f32-planar'});
                this.audio(arr,a.sampleRate,t,c);
              }
            } finally {a.close()}
          }
        })().catch(reject);
      });
      if(!videoOffsets.length || !audioOffsets.length)
        throw Error('入力時刻を取得できませんでした。入力機器を再接続し、このタブを開いたまま測定してください。');
      const valid=videoOffsets.filter(o=>o.valid).map(o=>o.offset);
      const vOrigin=valid.length?median(valid):Math.min(...videoOffsets.map(o=>o.offset));
      const audioLag=median(audioOffsets);
      const sameClock=audioLag>=-20 && audioLag<250;
      const aOrigin=sameClock?0:Math.min(...audioOffsets);
      this.approx=!valid.length || !sameClock;
      if(region && !this.channels.some(b=>b.events.length>=2))
        throw Error('ビープ音を検出できません。再生タブのミュートを解除し、音量とテスト信号を確認してください。');
      // Use each frame's own capture time where available. Only translate
      // a media timestamp when a browser omitted the capture timestamp.
      for(const f of this.frames) f.time=(f.capture??(f.time+vOrigin))-aOrigin;
      return {...this.result(),videoClock:valid.length?'capture':'presentation',
        audioClock:sameClock?'track':'arrival'};
    } finally {
      clearInterval(timer);
      if(id) v.cancelVideoFrameCallback(id);
      this.signal.removeEventListener('abort',abort);
      abort(); v.srcObject=null;
    }
  }
}
