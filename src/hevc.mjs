import { EncodedPacketSink } from 'mediabunny';
import { HEVCDecoder } from '@hevcjs/core/decoder';

// Read length-delimited parameter sets in the HEVCDecoderConfigurationRecord
// (ISO/IEC 14496-15) and convert samples to Annex B for the fallback decoder.
function configuration(buffer) {
  const b=new Uint8Array(buffer);
  const view=new DataView(b.buffer,b.byteOffset,b.length);
  const width=(b[21]&3)+1, sets=[];
  let pos=23;
  for(let i=0;i<b[22];i++){
    pos++;
    const count=view.getUint16(pos);pos+=2;
    for(let j=0;j<count;j++){
      const n=view.getUint16(pos);pos+=2;
      sets.push(b.slice(pos,pos+n));pos+=n;
    }
  }
  return {width,sets};
}
function annexB(data,width,sets){
  const chunks=sets.slice();
  for(let p=0;p<data.length;){
    let size=0;
    for(let i=0;i<width;i++) size=size*256+data[p++];
    if(!size || size>data.length-p)throw Error('HEVC のサンプル形式を読み取れません。');
    chunks.push(data.subarray(p,p+size));p+=size;
  }
  const a=new Uint8Array(chunks.reduce((n,c)=>n+c.length+4,0));
  let p=0;
  for(const chunk of chunks){a[p+3]=1;p+=4;a.set(chunk,p);p+=chunk.length}
  return a;
}
function toCanvas(f,ctx,img) {
  // Subsample directly into the analysis resolution to avoid materializing
  // a full RGBA frame and uploading it to the GPU for every sample.
  const {width:w,height:h,chromaWidth:cw,chromaHeight:ch,bitDepth:depth}=f;
  const out=img.data,scale=1/(1<<(depth-8));
  for(let y=0;y<270;y++) {
    const lumaRow=Math.floor((y+.5)*h/270)*w;
    const chromaRow=Math.floor((y+.5)*ch/270)*cw;
    for(let x=0,i=y*480*4;x<480;x++,i+=4){
      const p=chromaRow+Math.floor((x+.5)*cw/480);
      const Y=(f.y[lumaRow+Math.floor((x+.5)*w/480)]*scale-16)*1.164;
      const U=f.cb[p]*scale-128,V=f.cr[p]*scale-128;
      out[i]=Y+1.793*V;out[i+1]=Y-.213*U-.533*V;out[i+2]=Y+2.112*U;out[i+3]=255;
    }
  }
  ctx.putImageData(img,0,0);
}
export async function* hevcFrames(track,from,end,signal) {
  const config=await track.getDecoderConfig();
  const cfg=config?.description?configuration(config.description):null;
  const canvas=document.createElement('canvas');canvas.width=480;canvas.height=270;
  const ctx=canvas.getContext('2d'), img=ctx.createImageData(480,270);
  const decoder=await HEVCDecoder.create();
  const times=[];
  let first=true;
  try {
    const packets=new EncodedPacketSink(track);
    for await(const packet of packets.packets()){
      signal.throwIfAborted();
      const data=cfg?annexB(packet.data,cfg.width,first?cfg.sets:[]):packet.data;
      first=false;
      times.push(packet.timestamp);times.sort((a,b)=>a-b);
      decoder.feed(data);
      if(decoder.takeSuppressedPictures().length || times.length>45)
        throw Error('HEVC の表示時刻を取得できません。H.264 形式の MP4 をお試しください。');
      for(const frame of decoder.drain()){
        const timestamp=times.shift();
        if(timestamp>=end)return;
        if(timestamp<from)continue;
        toCanvas(frame,ctx,img);
        yield {canvas,timestamp};
      }
    }
    for(const frame of decoder.flush()){
      const timestamp=times.shift();
      if(timestamp>=end)return;
      if(timestamp<from)continue;
      toCanvas(frame,ctx,img);
      yield {canvas,timestamp};
    }
  } finally {decoder.destroy()}
}
