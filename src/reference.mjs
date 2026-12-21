import {STEP} from './analyze.mjs';

// Never subtract an input baseline from the reference video's zero.
export function evaluate(r){
  const diff=r.diff;
  const unit=r.step>0?r.step:STEP;
  const limit=Math.max(20,Math.min(35,unit*1.15));
  const unstable=r.pairs.length<3 || r.spread>limit || r.span>2*limit ||
    Math.abs(r.change)>limit || r.pairs.length<.75*r.observed.length;
  const boundary=Math.abs(diff)>440;
  return {unstable,boundary,near:Math.abs(diff)<unit*.5};
}
