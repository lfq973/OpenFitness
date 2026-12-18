import assert from 'node:assert/strict';import {IDs,catalog,sample} from './poses.js';
assert(IDs.length);assert.equal(new Set(IDs).size,IDs.length);
assert.deepEqual(Object.keys(catalog).sort(),[...IDs].sort());
let count=0;for(const id of IDs){assert(catalog[id].title);assert(catalog[id].muscles.length);assert.deepEqual(sample(id,0),sample(id,1));for(let k=0;k<=360;k++){const p=sample(id,k/360);const visit=x=>{if(typeof x==='number')assert(Number.isFinite(x),id);else if(x&&typeof x==='object')Object.values(x).forEach(visit)};visit(p);assert.equal(p.feet.length,2);assert.equal(p.hands.length,2);count++;}}
// Forward locomotion: the planted foot travels backwards relative to the body.
for(const id of ['walk','brisk']){const a=sample(id,.25),b=sample(id,.30);assert(b.feet[0][2]<a.feet[0][2]);assert.equal(b.feet[0][1],.095);}
// Ground movements are distinct and retain their prescribed support.
assert.notDeepEqual(sample('march',.22).feet,sample('heelSlide',.22).feet);
assert.equal(sample('rowBare',.4).props.some(p=>p.type==='dumbbells'),false);
assert.equal(sample('row',.4).props.some(p=>p.type==='dumbbells'),true);
for(const id of ['wallPush','wallPlus']){assert.deepEqual(sample(id,0).hands,sample(id,.4).hands);assert.deepEqual(sample(id,0).feet,sample(id,.4).feet)}
for(const id of ['rdl','floorPress','lateralRaise','gobletSquat']){
 const initial=sample(id,0);
 assert(initial.grip && initial.props.some(x=>x.type===(id==='gobletSquat'?'goblet':'dumbbells')));
 for(let k=0;k<=360;k++)assert.deepEqual(sample(id,k/360).feet,initial.feet);
}
const distance=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
for(let k=0;k<=360;k++){
 const p=k/360, press=sample('floorPress',p),walk=sample('inclineWalk',p);
 for(let i=0;i<2;i++) {
  const e=press.poles[i],w=press.hands[i];
  assert(e[1]>.04&&w[1]-e[1]>.222,'wrist above elbow');
  assert(Math.hypot(w[0]-e[0],w[2]-e[2])<.017,'forearm near vertical');
  assert(Math.abs(distance(e,w)-.22493966805)<1e-6);
 }
 assert(walk.props[0].grade===.06);
 if(p<.53){
  const after=sample('inclineWalk',p+.005);
  const metres=(walk.feet[0][2]-after.feet[0][2])*Math.hypot(1,walk.props[0].grade);
  assert(Math.abs(metres/(.005*catalog.inclineWalk.duration)-1)<1e-7,'stance foot matches 1 m/s belt');
 }
}
assert(sample('rdl',.4).root[2]<-.18);
assert(sample('lateralRaise',.4).hands[0][0]>.59);
assert(sample('gobletSquat',.4).props.some(p=>p.type==='chair'));
console.log(JSON.stringify({motions:IDs.length,poseSamples:count,finite:true,seamlessLoop:true,forwardWalk:true,distinctVariants:true,gradePercent:6,beltMetresPerSecond:1},null,2));
