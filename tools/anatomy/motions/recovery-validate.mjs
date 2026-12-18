import assert from 'node:assert/strict';
import {recoveryMotions} from './recovery.js';
const expected=Object.keys(recoveryMotions);
const finite=(obj,path='pose')=>{
 if(typeof obj==='number') assert(Number.isFinite(obj),`${path} finite`);
 if(Array.isArray(obj))obj.forEach((v,i)=>finite(v,`${path}[${i}]`));
 else if(obj&&typeof obj==='object')Object.entries(obj).forEach(([k,v])=>finite(v,`${path}.${k}`));
};
const difference=(a,b)=>{
 if(typeof a==='number'&&typeof b==='number')return Math.abs(a-b);
 if(Array.isArray(a)&&Array.isArray(b))return Math.max(0,...a.map((v,i)=>difference(v,b[i])));
 if(a&&b&&typeof a==='object'&&typeof b==='object')return Math.max(0,...Object.keys(a).map(k=>difference(a[k],b[k])));
 return 0;
};
assert(expected.includes("foamRollSequence") && expected.includes("foamRollLowerSequence"));
let frames=0,maxLoopError=0;
for(const [name,m] of Object.entries(recoveryMotions)){
 assert(m.duration>0&&m.duration<=60);assert(typeof m.sample==='function');
 assert(m.muscles&&m.highlights&&m.view);
 for(let i=0;i<=m.duration*60;i++){
  const t=i/60,p=m.sample(t);finite(p);assert.deepEqual(p,m.sample(t),'deterministic');
  assert(p.root?.length===3); assert(p.root[1]>=0&&p.root[1]<=1.8);
  for(const side of ['L','R'])for(const family of ['arms','legs']){
   const end=p[family][side][family==='arms'?'wrist':'ankle'];
   assert.equal(end.length,3);assert(end[1]>=.025,`${name} ${family}.${side} above mat/floor`);
  }
  assert.equal(new Set(p.props?.map(p=>p.id)).size,p.props?.length??0,'unique prop IDs');
  frames++;
 }
 const loopError=difference(m.sample(0),m.sample(m.duration-.000001));
 if(name.includes('Sequence')){
  assert.equal(m.sample(0).opacity,1,'paused and Reduce Motion initial pose remains visible');
  assert.equal(m.sample(m.duration-.000001).opacity,1);
  assert(loopError<.001,`${name} visible loop wrap: ${loopError}`);
  for(let t=9;t<m.duration;t+=10){assert.equal(m.sample(t).opacity,0);assert(m.sample(t-.000001).opacity<.000001);}
  const stages=new Set();for(let t=0;t<m.duration;t+=.5)stages.add(m.sample(t).stage);
  assert.equal(stages.size,name==='foamRollLowerSequence'?3:4);
 }else{assert(loopError<.001,`${name} continuous wrap: ${loopError}`);maxLoopError=Math.max(maxLoopError,loopError);}
}
console.log(JSON.stringify({motions:expected.length,sampledFrames:frames,finite:true,deterministic:true,continuousWrap:true,maxVisibleLoopError:maxLoopError,foamSequences:'4 / 3 distinct stages, transitions only at zero opacity'},null,2));
