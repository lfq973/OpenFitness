// OpenFitness motion rig. Three.js MIT. Human geometry CC BY 4.0.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
const V = a => new THREE.Vector3(...a);
const X = new THREE.Vector3(1,0,0), Y = new THREE.Vector3(0,1,0), Z = new THREE.Vector3(0,0,1);
// The skin's anatomical lateral axis is the bind-space world X, *not*
// bone-local X (the latter has ~17 degrees of artist-authored bone roll).
// Constructing complete frames resolves the free axial rotation of a ray.
function perpendicular(hint,axis,fallback) {
 let d=hint.clone().projectOnPlane(axis);
 if(d.lengthSq()<1e-9)d=fallback.clone().projectOnPlane(axis);
 if(d.lengthSq()<1e-9)d=(Math.abs(axis.y)<.9?Y:X).clone().projectOnPlane(axis);
 return d.normalize();
}
function frame(lateral,along) {
 const x=perpendicular(lateral,along,Z);
 return new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().makeBasis(x,along,x.clone().cross(along))
 );
}
const radians = a => THREE.MathUtils.degToRad(a || 0);
const canonical = n => n.replace(/[^a-zA-Z0-9_]/g,'');
const colors = {graphite:'#262d35',metal:'#8b98a8',orange:'#ff6b2b',mat:'#20262c',blue:'#287088'};

// The shared GLB has one rigid forearm bone. Rotating the entire palm at
// the wrist by 180 degrees would collapse the intervening blend weights.
// Divide only its existing forearm weights among four twist intervals. The
// added helpers are coaxial, so neither bone length nor the IK target moves.
// The original mesh, animation files and skin on disk are never changed.
const skinCache=new WeakMap();
function prepareSkin(meshes,bones){
 const skeleton=meshes.find(m=>m.isSkinnedMesh)?.skeleton;
 if(!skeleton)return {};
 if(skinCache.has(skeleton))return skinCache.get(skeleton);
 const chest=skeleton.bones.indexOf(bones.chest),neck=skeleton.bones.indexOf(bones.neck),head=skeleton.bones.indexOf(bones.head);
 const helpers={},groups=new Map();
 for(const side of ['L','R']){
  const arm=bones['forearm'+side],index=skeleton.bones.indexOf(arm);
  if(index<0)continue;
  const indices=[index],rings=[];
  for(let level=1;level<=4;level++){
   const ring=new THREE.Bone();ring.name='radiusRoll'+side+level;ring.userData.isTwist=true;
   arm.add(ring);rings.push(ring);indices.push(skeleton.bones.length);
   skeleton.bones.push(ring);skeleton.boneInverses.push(skeleton.boneInverses[index].clone());
  }
  groups.set(index,{indices,length:bones['hand'+side].position.length()});
  helpers[side]=rings;
 }
 const vertex=new THREE.Vector3(),processed=new Set();
 for(const m of meshes){
  if(m.skeleton!==skeleton||processed.has(m.geometry))continue;
  processed.add(m.geometry);
  const {position,skinIndex,skinWeight}=m.geometry.attributes;
  for(let i=0;i<position.count;i++){
   // On this mesh the central nuchal strip up to the base of the skull
   // (bind Y 1.655) was 100% attached to chest. It stuck out of the back
   // during cat/cow. Ease just that strip onto the neck and skull.
   if(skinIndex.getX(i)===chest && skinWeight.getX(i)===1){
    vertex.fromBufferAttribute(position,i).applyMatrix4(m.bindMatrix);
    const {x,y}=vertex;
    if(y>1.47&&Math.abs(x)<.105){
     const neckWeight=THREE.MathUtils.smoothstep(y,1.47,1.535)*(1-THREE.MathUtils.smoothstep(Math.abs(x),.059,.105));
     const headWeight=neckWeight*THREE.MathUtils.smoothstep(y,1.535,1.585);
     skinIndex.setXYZW(i,chest,neck,head,0);
     skinWeight.setXYZW(i,1-neckWeight,neckWeight-headWeight,headWeight,0);
     continue;
    }
   }
   // Every forearm vertex of the shared skin uses at most three slots.
   if(skinWeight.getW(i)>0)continue;
   for(let j=0;j<3;j++){
    const index=skinIndex.getComponent(i,j),group=groups.get(index);
    if(!group)continue;
    const weight=skinWeight.getComponent(i,j);if(!weight)continue;
    vertex.fromBufferAttribute(position,i).applyMatrix4(m.bindMatrix).applyMatrix4(skeleton.boneInverses[index]);
    const t=4*THREE.MathUtils.clamp((vertex.y/group.length-.14)/.74,0,1);
    const k=Math.min(3,Math.floor(t)),frac=t-k;
    skinIndex.setComponent(i,j,group.indices[k]);skinWeight.setComponent(i,j,weight*(1-frac));
    skinIndex.setW(i,group.indices[k+1]);skinWeight.setW(i,weight*frac);
    break;
   }
  }
  skinIndex.needsUpdate=skinWeight.needsUpdate=true;
 }
 skeleton.dispose();skeleton.init();skinCache.set(skeleton,helpers);
 return helpers;
}

export class ExerciseRig {
 constructor(model, scene, definition) {
  this.model=model;this.scene=scene;this.definition=definition;this.bones={};this.rest={};this.items=new Map();this.meshes=[];this.namedPoints={};this.lastStage='';
  model.updateMatrixWorld(true);
  model.traverse(o=>{
   if(o.isBone&&!o.userData.isTwist){const name=canonical(o.name);this.bones[name]=o;this.rest[name]={position:o.position.clone(),quaternion:o.quaternion.clone(),worldQ:o.getWorldQuaternion(new THREE.Quaternion()),worldP:o.getWorldPosition(new THREE.Vector3())};}
   if(o.isMesh){o.material=Array.isArray(o.material)?o.material.map(m=>m.clone()):o.material.clone();this.meshes.push(o);o.castShadow=true;o.receiveShadow=true;o.frustumCulled=false;}
  });
  for(const n of ['root','spine','chest','neck','head','upper_armL','forearmL','handL','upper_armR','forearmR','handR','thighL','shinL','footL','thighR','shinR','footR'])if(!this.bones[n])throw Error('Missing anatomy bone '+n);
  for(const r of Object.values(this.rest)){
   const shaft=Y.clone().applyQuaternion(r.worldQ).normalize();
   r.bindRoll=frame(X,shaft).invert().multiply(r.worldQ);
  }
  this.twistBones=prepareSkin(this.meshes,this.bones);
  this.propRoot=new THREE.Group();scene.add(this.propRoot);
  this.audit={maxReachError:0};
 }
 bone(n){return this.bones[canonical(n)];}
 point(n){return this.bone(n).getWorldPosition(new THREE.Vector3());}
 worldRotation(n,q){const b=this.bone(n);const parent=b.parent.getWorldQuaternion(new THREE.Quaternion());b.quaternion.copy(parent.invert().multiply(q));b.updateWorldMatrix(false,true);}
 aim(n,direction,twist=0,parentDelta=null){
  const r=this.rest[canonical(n)],d=V(direction).normalize();if(d.lengthSq()<.5)throw Error('Zero direction '+n);
  // Carry clavicles with chest roll before solving their small local swing.
  // An absolute shoulder aim alone leaves scapulae protruding when prone.
  const source=parentDelta?parentDelta.clone().multiply(r.worldQ):r.worldQ;
  const restDir=Y.clone().applyQuaternion(source).normalize();
  const world=new THREE.Quaternion().setFromUnitVectors(restDir,d).multiply(source);
  if(twist)world.premultiply(new THREE.Quaternion().setFromAxisAngle(d,radians(twist)));
  this.worldRotation(n,world);
 }
 foot(n,leg,hinge){
  const toes=V(leg.foot||[0,0,1]).normalize();
  // A planted foot follows the specified ground pitch, independent of the
  // moving knee. For a pointed kneeling foot the dorsum faces the mat. A
  // shortest arc Z -> -Z used to choose an arbitrary axis and invert the sole.
  const lateral=leg.up ? V(leg.up).cross(toes)
   : Y.clone().cross(toes).multiplyScalar(toes.z<0?-1:1);
  const right=perpendicular(lateral,toes,hinge);
  const up=toes.clone().cross(right);
  this.worldRotation(n,frame(right,up).multiply(this.rest[n].worldQ));
 }
 limb(upper,lower,end,target,pole,isLeg){
  const start=this.point(upper),wanted=V(target),delta=wanted.clone().sub(start),distance=delta.length();
  const a=this.rest[canonical(lower)].worldP.distanceTo(this.rest[canonical(upper)].worldP);
  const b=this.rest[canonical(end)].worldP.distanceTo(this.rest[canonical(lower)].worldP);
  const d=THREE.MathUtils.clamp(distance,Math.abs(a-b)+.0005,a+b-.0005);
  this.audit.maxReachError=Math.max(this.audit.maxReachError,Math.abs(distance-d));
  const forward=delta.normalize();if(distance<1e-5)forward.set(0,-1,0);
  const axis=perpendicular(V(pole).sub(start),forward,isLeg?Z:Z.clone().negate());
  const along=(a*a-b*b+d*d)/(2*d),height=Math.sqrt(Math.max(0,a*a-along*along));
  const elbow=start.clone().addScaledVector(forward,along).addScaledVector(axis,height);
  // A knee flexes towards the back of the thigh, an elbow towards the
  // biceps. Both segments share the exact same oriented hinge line. Do not
  // shortest-arc aim them separately: a straight overhead reach then turns
  // the elbow crease inside out when one segment crosses its antipode.
  const hinge=forward.clone().cross(axis).multiplyScalar(isLeg?-1:1).normalize();
  const humerus=elbow.clone().sub(start).normalize();
  const distal=start.clone().addScaledVector(forward,d).sub(elbow).normalize();
  this.worldRotation(upper,frame(hinge,humerus).multiply(this.rest[upper].bindRoll));
  this.worldRotation(lower,frame(hinge,distal).multiply(this.rest[lower].bindRoll));
  return {hinge,distal};
 }
 hand(side,sign,arm,{hinge,distal}){
  const digit=arm.hand?V(arm.hand).normalize():distal.clone();
  // Transport the neutral grip along the forearm through wrist flexion.
  // Positive s*90 twist means supination (palms anterior at rest). Floor
  // and bar poses can instead prescribe a world-space palm normal.
  const neutral=hinge.clone().multiplyScalar(-sign)
   .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(distal,digit));
  const palm=arm.palm?perpendicular(V(arm.palm),digit,neutral)
   :neutral.clone().applyAxisAngle(digit,-radians(arm.twist));
  const pronation=arm.palm
   ?Math.atan2(digit.dot(neutral.clone().cross(palm)),neutral.dot(palm))
   :-radians(arm.twist);
  const twist=sign*THREE.MathUtils.clamp(Math.PI/2+sign*pronation,0,Math.PI);
  const rings=this.twistBones[side];
  if(rings)for(let i=0;i<rings.length;i++)rings[i].quaternion.setFromAxisAngle(Y,twist*(i+1)/rings.length);
  const lateral=palm.clone().cross(digit).normalize();
  // The authored neutral grip curls about bind X. Its straight middle
  // finger follows bind -Y. Do not use the oblique tail of the hand bone
  // as a proxy for the contact surface or the dumbbell shaft.
  const handFrame=frame(lateral,digit.clone().negate());
  this.worldRotation('hand'+side,handFrame.multiply(this.rest['hand'+side].worldQ));
  return digit;
 }
 sample(seconds){
  const p=this.definition.sample(seconds%this.definition.duration);this.audit.maxReachError=0;
  for(const[n,b]of Object.entries(this.bones)){b.position.copy(this.rest[n].position);b.quaternion.copy(this.rest[n].quaternion);}
  this.model.updateMatrixWorld(true);
  const root=this.bone('root'),rootAt=V(p.root||[0,.94,-.026]);root.position.copy(root.parent.worldToLocal(rootAt));
  const rot=p.rootRotation||[0,0,0];this.worldRotation('root',new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot.map(radians),'XYZ')).multiply(this.rest.root.worldQ));
  for(const n of ['spine','chest','neck','head'])this.aim(n,p[n]||[0,1,0],p[n+'Twist']||0);
  const chestDelta=this.bone('chest').getWorldQuaternion(new THREE.Quaternion()).multiply(this.rest.chest.worldQ.clone().invert());
  const torsoUp=Y.clone().applyQuaternion(chestDelta);
  for(const [s,sign] of [['L',1],['R',-1]]){
   const arm=p.arms?.[s]||{}, wrist=arm.wrist||[sign*.35,.90,0];
   const lift=THREE.MathUtils.clamp((wrist[1]-1.40)*.12,0,.07);
   const clav=p.clavicles?.[s]||V([sign*.165,.035+lift,-.029]).applyQuaternion(chestDelta).toArray();this.aim('clavicle'+s,clav,0,chestDelta);
   const elbow=this.limb('upper_arm'+s,'forearm'+s,'hand'+s,wrist,arm.pole||[sign*.32,1.14,-.3],false);
   const handDirection=this.hand(s,sign,arm,elbow);
   const leg=p.legs?.[s]||{};
   const knee=this.limb('thigh'+s,'shin'+s,'foot'+s,leg.ankle||[sign*.09,.075,0],leg.pole||[sign*.09,.5,.6],true);
   this.foot('foot'+s,leg,knee.hinge);
   this.namedPoints['wrist'+s]=this.point('hand'+s);
   this.namedPoints['grip'+s]=this.point('hand'+s).addScaledVector(handDirection,.072);
   this.namedPoints['ankle'+s]=this.point('foot'+s);
   this.namedPoints['elbow'+s]=this.point('forearm'+s);
   this.namedPoints['knee'+s]=this.point('shin'+s);
  }
  const opacity=p.opacity??1;this.model.visible=opacity>.002;this.propRoot.visible=opacity>.002;
  const highlights=p.highlights||this.definition.highlights||[];
  for(const mesh of this.meshes){
   for(const mat of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
    if(mat.name.startsWith('LP_region_'))mat.color.set(highlights.includes(mat.name.slice(10))?'#ef571b':'#a39285');
    mat.transparent=opacity<.999;mat.opacity=opacity;mat.depthWrite=opacity>.98;
   }
   if(mesh.morphTargetDictionary){
    for(const s of ['L','R']){
     const dir=this.point('forearm'+s).sub(this.point('upper_arm'+s)).normalize();
     const lift=THREE.MathUtils.clamp((dir.dot(torsoUp)+.95)/.95,0,1);
     const idx=mesh.morphTargetDictionary['ShoulderVolume'+s];if(idx!==undefined)mesh.morphTargetInfluences[idx]=lift;
     const grip=mesh.morphTargetDictionary['Grip'+s];const gripValue=p.grip?.[s]??((p.props||[]).some(x=>x.type==='dumbbell'&&x.hand===s)?1:0);
     if(grip!==undefined)mesh.morphTargetInfluences[grip]=gripValue;
     const palm=mesh.morphTargetDictionary['OpenPalm'+s];if(palm!==undefined)mesh.morphTargetInfluences[palm]=1-gripValue;
    }
   }
  }
  this.updateProps(p.props||[],opacity);this.model.updateMatrixWorld(true);
  this.current={muscles:p.muscles||this.definition.muscles,stage:p.stage||'',highlights,reachError:this.audit.maxReachError};
  return this.current;
 }
 resolve(value){if(typeof value==='string'){if(!this.namedPoints[value])throw Error('Unknown attachment '+value);return this.namedPoints[value].clone();}return V(value||[0,0,0]);}
 makeItem(p){
  const material=()=>new THREE.MeshStandardMaterial({color:colors[p.material]||p.material||colors.graphite,roughness:p.material==='metal'?.25:.55,metalness:p.material==='metal'?.7:.12});
  let o;
  if(p.type==='dumbbell'){
   o=new THREE.Group();
   const add=(radius,length,x,color)=>{const m=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,length,24),new THREE.MeshStandardMaterial({color,roughness:.36,metalness:.5}));m.rotation.z=Math.PI/2;m.position.x=x;o.add(m);};
   add(.014,.16,0,colors.metal);for(const sign of [-1,1]){add(.060,.048,sign*.095,colors.graphite);add(.025,.051,sign*.095,colors.metal);}
  }else if(p.type==='sphere')o=new THREE.Mesh(new THREE.SphereGeometry(1,24,16),material());
  else if(p.type==='cylinder'||p.type==='line')o=new THREE.Mesh(new THREE.CylinderGeometry(1,1,1,24),material());
  else if(p.type==='box')o=new THREE.Mesh(new RoundedBoxGeometry(1,1,1,2,.035),material());
  else throw Error('Unknown prop '+p.type);
  o.traverse(x=>{if(x.isMesh){x.castShadow=true;x.receiveShadow=true;}});this.propRoot.add(o);return o;
 }
 updateProps(props,opacity){
  const active=new Set();
  for(const p of props){
   active.add(p.id);let o=this.items.get(p.id);if(!o){o=this.makeItem(p);this.items.set(p.id,o);}
   o.userData.excludeFromFit = /(?:floor-mat|recovery-mat|water)/.test(p.id);
   o.visible=p.visible!==false;if(!o.visible)continue;
   o.quaternion.identity();o.scale.set(1,1,1);
   if(p.type==='line'){
    const a=this.resolve(p.from),b=this.resolve(p.to),v=b.clone().sub(a);o.position.copy(a).add(b).multiplyScalar(.5);o.quaternion.setFromUnitVectors(Y,v.clone().normalize());o.scale.set(p.radius||.008,v.length(),p.radius||.008);
   }else if(p.type==='dumbbell'){
    o.position.copy(this.resolve('grip'+p.hand));const s=p.size||1;o.scale.setScalar(s);
    if(p.axis)o.quaternion.setFromUnitVectors(new THREE.Vector3(1,0,0),V(p.axis).normalize());
    else o.quaternion.copy(this.bone('hand'+p.hand).getWorldQuaternion(new THREE.Quaternion())).multiply(this.rest['hand'+p.hand].worldQ.clone().invert());
   }else{
    o.position.copy(this.resolve(p.position));o.rotation.set(...(p.rotation||[0,0,0]).map(radians));
    if(p.type==='box')o.scale.set(...p.size);else if(p.type==='sphere')o.scale.setScalar(p.radius);else o.scale.set(p.radius,p.length,p.radius);
   }
   if(p.offset)o.position.add(V(p.offset));
   const alpha=opacity*(p.opacity??1);
   o.traverse(x=>{if(x.material){x.castShadow=alpha>.98;x.material.transparent=alpha<.999;x.material.opacity=alpha;x.material.depthWrite=alpha>.98;}});
  }
  for(const [id,o]of this.items)if(!active.has(id))o.visible=false;
 }
 bounds(){
  const b=new THREE.Box3();for(const bone of Object.values(this.bones))b.expandByPoint(bone.getWorldPosition(new THREE.Vector3()));
  b.expandByScalar(.25);this.propRoot.updateMatrixWorld(true);
  for(const o of this.items.values())if(o.visible&&!o.userData.excludeFromFit)b.union(new THREE.Box3().setFromObject(o));return b;
 }
}
