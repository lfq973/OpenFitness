// Pure curve checks, no renderer or Apple tools needed: node lower-check.mjs
import assert from 'node:assert/strict';
import {lowerMotions} from './lower.js';
const keys=Object.keys(lowerMotions);
assert(keys.length>0);
const flatten = (x,path='',out={})=>{
 if(typeof x==='number'){assert(Number.isFinite(x),'Nonfinite '+path);out[path]=x;}
 else if(x&&typeof x==='object')for(const[k,v]of Object.entries(x))flatten(v,path+'/'+k,out);
 return out;
};
let samples=0,maxSeam=0;
for(const[id,m]of Object.entries(lowerMotions)){
 assert(m.duration>0);let ids;
 for(let i=0;i<=720;i++){
  const t=i/720*m.duration,a=m.sample(t);flatten(a);
  assert.equal(JSON.stringify(a),JSON.stringify(m.sample(t)),id+' nondeterministic');
  const props=(a.props||[]).map(p=>p.id).sort();assert.equal(props.length,new Set(props).size);
  if(ids)assert.deepEqual(props,ids,id+' unstable prop IDs');else ids=props;
  for(const side of ['L','R'])for(const v of [a.arms?.[side]?.hand,a.legs?.[side]?.foot])if(v)assert(Math.hypot(...v)>.001,id+' zero orientation');
  samples++;
 }
 // Test every percent boundary, including wrap, with samples only 2 microseconds apart.
 for(let i=0;i<=100;i++){
  const t=i/100*m.duration,a=flatten(m.sample(t-1e-6)),b=flatten(m.sample(t+1e-6));
  assert.deepEqual(Object.keys(a),Object.keys(b),id+' discontinuous pose schema');
  const jump=Math.max(...Object.keys(a).map(k=>Math.abs(a[k]-b[k])));maxSeam=Math.max(maxSeam,jump);
  assert(jump<.0003,id+' seam jump '+jump+' at '+i+'%');
 }
}
// Forward movement: stance foot always moves rearward relative to the trunk;
// swing foot moves forward and is higher than the corresponding support plane.
for(const[id,stance,surface,slope]of [['run',.42,0,0],['walk',.62,0,0],['inclineWalk',.62,.10,.10],['farmerWalk',.62,0,0]]){
 const m=lowerMotions[id];
 for(const q of [.1,.3,.6]){
  const u=q*stance,a=m.sample(u*m.duration).legs.L.ankle,b=m.sample((u+.0001)*m.duration).legs.L.ankle;
  assert(b[2]<a[2],id+' backward stance');
 }
 for(const q of [.15,.5,.85]){
  const u=stance+(1-stance)*q,a=m.sample(u*m.duration).legs.L.ankle,b=m.sample((u+.0001)*m.duration).legs.L.ankle;
  assert(b[2]>a[2],id+' backward swing');assert(a[1]>.075+surface+slope*a[2],id+' grounded swing');
 }
}
// Fixed supporting feet remain exactly planted on the explicit platform/floor.
for(const[id,foot,expected]of [['stepUp','L',[.11,.335,.34]],['stepDown','L',[.11,.255,-.025]],['singleLegRDL','L',[.135,.075,0]],['splitSquat','L',[.12,.075,.32]],['bodyweightSplitSquat','L',[.12,.075,.32]]]){
 const m=lowerMotions[id];for(let i=0;i<=180;i++)assert.deepEqual(m.sample(m.duration*i/180).legs[foot].ankle,expected,id+' support drift');
}
// Resistance walks always have at least one foot planted; lead and following
// steps are separate rather than moving the entire figure sideways at once.
for(const id of ['monsterWalk','bandLateralWalk']){
 const m=lowerMotions[id];for(let i=0;i<=720;i++){
  const p=m.sample(m.duration*i/720);assert(Math.min(p.legs.L.ankle[1],p.legs.R.ankle[1])<=.075000001,id+' both feet airborne');
 }
}
console.log(JSON.stringify({motions:keys.length,samples,maxBoundaryDifference:maxSeam,forwardGaits:4,plantedSupports:5,resistanceWalks:2,status:'passed'},null,2));
