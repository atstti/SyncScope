// The gain belongs to the listening branch only. The detector always reads
// the unmodified MediaStreamTrack, including when the monitor is muted.
export const audioInput=id=>({
  deviceId:{exact:id},echoCancellation:false,noiseSuppression:false,autoGainControl:false
});

export class AudioMonitor {
  current=null;
  constructor(volume,onChange,onLevel,onError){
    this.volume=volume;
    this.onChange=onChange;
    this.onLevel=onLevel;
    this.onError=onError;
  }
  setVolume(value){
    this.volume=value;
    const s=this.current;
    if(s?.gain) s.gain.gain.setTargetAtTime(value,s.ctx.currentTime,0.01);
  }
  async start(deviceId,captureTrack){
    if(this.current)return;
    const s={owned:!captureTrack,track:captureTrack};
    this.current=s;
    this.onChange('connecting');
    try{
      s.ctx=new AudioContext({latencyHint:'interactive'});
      await s.ctx.resume();
      if(this.current!==s)return;
      if(!s.track){
        const input=await navigator.mediaDevices.getUserMedia({audio:audioInput(deviceId),video:false});
        if(this.current!==s){input.getTracks().forEach(t=>t.stop());return}
        s.track=input.getAudioTracks()[0];
      }
      if(s.track?.readyState!=='live')throw Error('音声入力が切断されました。');
      s.onEnded=()=>{
        if(this.current!==s)return;
        this.stop();
        this.onError(Error('音声入力が切断されたため、音声モニターを停止しました。'));
      };
      s.track.addEventListener('ended',s.onEnded);
      s.source=s.ctx.createMediaStreamSource(new MediaStream([s.track]));
      s.gain=s.ctx.createGain();
      s.gain.gain.value=this.volume;
      s.source.connect(s.gain);
      s.gain.connect(s.ctx.destination);
      if(s.owned){
        s.meter=s.ctx.createAnalyser();
        s.meter.fftSize=4096;
        s.source.connect(s.meter);
        const samples=new Float32Array(s.meter.fftSize);
        s.timer=setInterval(()=>{
          s.meter.getFloatTimeDomainData(samples);
          let peak=0;
          for(const sample of samples)peak=Math.max(peak,Math.abs(sample));
          this.onLevel(peak);
        },65);
      }
      this.onChange('on');
    }catch(error){
      if(this.current!==s)return;
      this.stop();
      this.onError(error);
    }
  }
  stop(){
    const s=this.current;
    if(!s)return;
    this.current=null;
    clearInterval(s.timer);
    s.source?.disconnect();
    s.gain?.disconnect();
    if(s.onEnded)s.track.removeEventListener('ended',s.onEnded);
    if(s.owned){
      s.track?.stop();
      this.onLevel(0);
    }
    if(s.ctx && s.ctx.state!=='closed')s.ctx.close().catch(()=>{});
    this.onChange('off');
  }
}
