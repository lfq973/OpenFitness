// node rig-check.mjs [optional output.json]
// Actual GLB, CPU skeletal evaluation and skin-weight validation, no WebGL needed.
// RIG_REFERENCE=path/to/an/older/Tools/Open3D measures the identical metrics
// without applying the new acceptance thresholds to a historical snapshot.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

const reference = process.env.RIG_REFERENCE;
const source = reference ? pathToFileURL(path.resolve(reference) + path.sep) : import.meta.url;
const {ExerciseRig} = await import(new URL('rig-runtime.js', source));
const {fullMotions} = await import(new URL('full-motions.js', source));
const raw = fs.readFileSync(new URL('../../web/anatomy/athlete-full.glb',source));
globalThis.self=globalThis;
const gltf=await new GLTFLoader().parseAsync(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),'');
const scene=new THREE.Scene();scene.add(gltf.scene);
const rig=new ExerciseRig(gltf.scene,scene,fullMotions.pullUp);
const X=new THREE.Vector3(1,0,0),Y=new THREE.Vector3(0,1,0),Z=new THREE.Vector3(0,0,1);
const vec=a=>new THREE.Vector3(...a), Q=()=>new THREE.Quaternion();
const angle=(u,v)=>THREE.MathUtils.radToDeg(u.isQuaternion?u.clone().normalize().angleTo(v.clone().normalize()):u.angleTo(v));
const delta=name=>rig.bone(name).getWorldQuaternion(Q()).multiply(rig.rest[name].worldQ.clone().invert());
const lateral=(name,direction)=>X.clone().applyQuaternion(delta(name)).projectOnPlane(direction).normalize();
const skeleton=rig.meshes.find(m=>m.isSkinnedMesh).skeleton, result={};
let checkedWeights=0,hinges=0;
for(const mesh of rig.meshes){
 if(!mesh.isSkinnedMesh)continue;
 const {skinIndex,skinWeight}=mesh.geometry.attributes;
 for(let i=0;i<skinWeight.count;i++){
  let sum=0;
  for(let j=0;j<4;j++){
   const w=skinWeight.getComponent(i,j);
   assert(w>=0&&w<=1);
   assert(skeleton.bones[skinIndex.getComponent(i,j)]);
   sum+=w;
  }
  assert(Math.abs(sum-1)<1e-5);checkedWeights++;
 }
}
const samples=200;
for(const [id,def] of Object.entries(fullMotions)){
 rig.definition=def;rig.propRoot.clear();rig.items.clear();
 const metrics={};let prior={},lastStage;
 const collect=(key,value,phase,bone)=>{
  assert(Number.isFinite(value),id+' '+key);
  if(!metrics[key]||value>metrics[key].value) metrics[key]={value,phase,bone};
 };
 for(let i=0;i<=samples;i++){
  const phase=i/samples,time=def.duration*phase,p=def.sample(time % def.duration);
  const state=rig.sample(time);
  // Floor orientation changes are staged in a deliberate fade to black.
  if(lastStage!==state.stage || !rig.model.visible)prior={};
  lastStage=state.stage;
  if(!rig.model.visible)continue;
  for(const b of skeleton.bones){
   const q=b.getWorldQuaternion(Q());
   assert(Math.abs(q.length()-1)<1e-5,id+' '+b.name+' unit rotation');
   if(prior[b.name])collect('maxTurn',angle(q,prior[b.name]),phase,b.name);
   prior[b.name]=q;
  }
  for(const side of ['L','R']){
   for(const leg of [false,true]){
    const [a,b,c]=(leg?['thigh','shin','foot']:['upper_arm','forearm','hand']).map(n=>n+side);
    const u=rig.point(b).sub(rig.point(a)),v=rig.point(c).sub(rig.point(b));
    collect('lengthError',Math.abs(u.length()-rig.rest[b].worldP.distanceTo(rig.rest[a].worldP)),phase,a);
    collect('lengthError',Math.abs(v.length()-rig.rest[c].worldP.distanceTo(rig.rest[b].worldP)),phase,b);
    u.normalize();v.normalize();
    const axis=u.clone().cross(v).normalize().multiplyScalar(leg?1:-1);
    collect('hingeError',angle(axis,lateral(a,u)),phase,a);
    collect('hingeError',angle(axis,lateral(b,v)),phase,b);
    hinges++;
    if(leg){
     collect('footRoll',angle(axis,X.clone().applyQuaternion(delta(c))),phase,c);
     const foot=p.legs?.[side]?.foot||[0,0,1];
     collect('toeError',angle(vec(foot),Z.clone().applyQuaternion(delta(c))),phase,c);
    }else{
     const palm=p.arms?.[side]?.palm,digit=Y.clone().negate().applyQuaternion(delta(c));
     collect('wristBend',angle(v,digit),phase,c);
     if(palm)collect('palmError',angle(vec(palm).projectOnPlane(digit),Z.clone().applyQuaternion(delta(c))),phase,c);
     collect('gripError',rig.namedPoints['grip'+side].distanceTo(rig.point(c).addScaledVector(digit,.072)),phase,c);
    }
   }
  }
 }
 // Scrubbing and replay must give the same pose without dependence on a
 // previous frame's pole, camera, or angle winding.
 rig.sample(.325*def.duration);
 const ref=skeleton.bones.map(b=>b.getWorldQuaternion(Q()));
 rig.sample(.923*def.duration);rig.sample(.325*def.duration);
 skeleton.bones.forEach((b,i)=>assert(angle(ref[i],b.getWorldQuaternion(Q()))<.001,id+' deterministic replay'));
 result[id]=metrics;
}
const worst={};
for(const [id,row]of Object.entries(result))for(const [key,m] of Object.entries(row)){
 if(!worst[key]||m.value>worst[key].value)worst[key]={id,...m};
}
const summary={motions:Object.keys(result).length,poses:Object.keys(result).length*(samples+1),hinges,checkedWeights,worst};
if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify({summary,result},null,2));
console.log(JSON.stringify(summary,null,2));
if(!reference){
 assert(worst.lengthError.value<1e-5);
 assert(worst.hingeError.value<.001);
 assert(worst.toeError.value<.001);
 assert(worst.palmError.value<.001);
 assert(worst.gripError.value<1e-5);
 assert(worst.maxTurn.value<30,'visible joint snap');
 assert(worst.wristBend.value<96,'folded wrist');
 assert(worst.footRoll.value<65,'inverted foot');
}
