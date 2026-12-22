import {compare} from './devices.mjs';

// Only the dedicated same-origin player opts in. Do not read page titles or
// infer the selected tab from a URL field or from the order of measurements.
export function isCheckTab(track,origin){
  if(!origin || origin==='null' || !track)return false;
  const h=track.getCaptureHandle?.();
  return h?.origin===origin && h.handle==='SyncScope:check-0ms:1';
}

// Pair the latest opposite tab type with this run, regardless of order.
// Keep the two raw medians, even if a numeric comparison is not reliable.
export function checkPair(current,records){
  if(!current.web)return null;
  const other=records.find(r=>r.web && r.check!==current.check);
  if(!other)return null;
  const [a,b]=current.check?[current,other]:[other,current];
  let reason=compare(a,b).reason;
  if(!reason && (a.approx||b.approx||a.videoClock!==b.videoClock||a.audioClock!==b.audioClock))
    reason='時刻の取得方法に差があるか、受信時刻による概算を含むため、比較を保留しました。';
  if(!reason && (a.input.sampleRate!==b.input.sampleRate||a.input.channels!==b.input.channels||
    Math.abs(a.input.fps-b.input.fps)>1))
    reason='取得条件が異なります。同じ音声出力とフレームレートで再測定してください。';
  if(!reason && Math.abs(a.when-b.when)>10*60*1000)
    reason='測定間隔が10分を超えました。続けて測り直してください。';
  return {a,b,reason,delta:reason?null:b.diff-a.diff};
}
