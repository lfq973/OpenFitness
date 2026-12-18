// Integration checks exercise the shipped skin and the real IK/prop runtime.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {ExerciseRig} from '../rig-runtime.js';
import {v3Motions} from './v3.js';
import {fullMotions} from '../full-motions.js';
const resource=new URL('../../../web/anatomy/',import.meta.url);
const raw=fs.readFileSync(new URL('athlete-full.glb',resource));
globalThis.self=globalThis;
const ids=['flatPress','inclineCurl','dumbbellCurl','overheadTriceps','tricepsPushdown','chestSupportedReverseFly','tricepsStretch','bodyweightHipHinge'];
for(const id of ids)assert(v3Motions[id]);
const fixedElbow=new Set(['inclineCurl','dumbbellCurl','overheadTriceps','tricepsPushdown']);
function finite(v){if(typeof v==='number')assert(Number.isFinite(v));else if(v&&typeof v==='object')Object.values(v).forEach(finite);}
let pureSamples=0,rigSamples=0;const results=[];
for(const id of ids){
 const def=v3Motions[id];assert.equal(fullMotions[id],def);
 assert.deepEqual(def.sample(0),def.sample(def.duration),id+' loop');
 assert.notDeepEqual(def.sample(0),def.sample(def.duration*.35),id+' must demonstrate movement');
 const poster=fs.readFileSync(new URL(`full3d-${id}-poster.png`,resource));
 assert.equal(poster.readUInt32BE(16),384);assert.equal(poster.readUInt32BE(20),384);
 for(let n=0;n<=360;n++){const p=def.sample(def.duration*n/360);finite(p);pureSamples++;}
 const gltf=await new GLTFLoader().parseAsync(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),'');
 const scene=new THREE.Scene();scene.add(gltf.scene);const rig=new ExerciseRig(gltf.scene,scene,def),baseElbows={},baseFeet={};
 let maxReach=0,maxWristError=0,maxElbowDrift=0,minSole=Infinity;
 const sole=[];
 gltf.scene.traverse(o=>{if(!o.isSkinnedMesh)return;const ix=o.geometry.getAttribute('skinIndex'),w=o.geometry.getAttribute('skinWeight'),indices=[];
  for(let i=0;i<ix.count;i++)for(let j=0;j<4;j++)if(w.getComponent(i,j)>.8&&o.skeleton.bones[ix.getComponent(i,j)].name.replace(/[^a-zA-Z0-9_]/g,'')==='footL')indices.push(i);
  if(indices.length)sole.push({o,indices});});
 for(let n=0;n<=240;n++){
  const time=def.duration*n/240,p=def.sample(time),state=rig.sample(time);rigSamples++;maxReach=Math.max(maxReach,state.reachError);
  for(const side of ['L','R']){
   const wrist=rig.point('hand'+side),elbow=rig.point('forearm'+side),foot=rig.point('foot'+side);
   maxWristError=Math.max(maxWristError,wrist.distanceTo(new THREE.Vector3(...p.arms[side].wrist)));
   if(n===0){baseElbows[side]=elbow;baseFeet[side]=foot;}
   maxElbowDrift=Math.max(maxElbowDrift,elbow.distanceTo(baseElbows[side]));
   assert(foot.distanceTo(baseFeet[side])<.00001,id+' planted foot drift');
  }
  if(n%24===0)for(const{o,indices}of sole){o.skeleton.update();for(const i of indices)minSole=Math.min(minSole,o.getVertexPosition(i,new THREE.Vector3()).applyMatrix4(o.matrixWorld).y);}
  if(id==='overheadTriceps'){
   assert.equal(p.props.filter(x=>x.id==='single-dumbbell-shaft').length,1);
   assert.equal(p.props.filter(x=>x.id.startsWith('single-dumbbell-plate-')).length,2);
   // Both grips remain under the same top plate, with no separate dumbbells.
   assert(Math.abs(rig.namedPoints.gripL.y-rig.namedPoints.gripR.y)<.00001);
   assert(Math.abs(rig.namedPoints.gripL.z-rig.namedPoints.gripR.z)<.00001);
   assert(rig.namedPoints.gripL.distanceTo(rig.namedPoints.gripR)<.065);
  }
  if(id==='flatPress'){const pad=p.props.find(x=>x.id==='flat-bench-pad');assert(pad);assert.deepEqual(pad.rotation,[0,0,0]);}
  if(id==='inclineCurl')assert(p.props.some(x=>x.id==='incline-back-pad'));
  if(id==='dumbbellCurl')assert(!p.props.some(x=>x.id.includes('pad')));
  if(id==='tricepsPushdown')assert.equal(p.props.filter(x=>x.type==='line'&&x.to.startsWith('grip')).length,2);
  if(id==='chestSupportedReverseFly')assert(p.props.some(x=>x.id==='chest-support-pad'));
  if(id==='bodyweightHipHinge')assert.equal(p.props.length,0);
 }
 assert.equal(maxReach,0,id+' unreachable IK');assert(maxWristError<.00001,id+' wrist mismatch');
 assert(Math.abs(minSole)<.001,id+' sole must contact floor');
 if(fixedElbow.has(id))assert(maxElbowDrift<.001,id+' upper arm must stay stable');
 results.push({id,maxReach,maxWristError,maxElbowDrift,minSole});
}
console.log(JSON.stringify({pureSamples,rigSamples,results},null,2));
console.log('PASS 8 V3 scenes: deterministic loops, real rig, fixed supports, equipment, elbow isolation, 384px posters');
