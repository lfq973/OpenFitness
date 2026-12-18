import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {catalog,sample,IDs} from './poses.js';
const BASE=new URL('.',document.currentScript?.src||location.href).href;
const V=a=>new THREE.Vector3(...a);const Q=()=>new THREE.Quaternion();
const UP=new THREE.Vector3(0,1,0);
function mount(container,id,options={}){
 if(!Object.hasOwnProperty.call(catalog,id))throw Error('Unknown movement: '+id);
 let disposed=false,playing=true,phase=0,raf=0,last=performance.now(),actor=null,rigMeta=null,bones={},rest={},restWorld={},props=new THREE.Group(),dumbbells=[],fallbackTimer=0,hero=false;
 let renderer,scene,camera,controls,ground,observer,environment,goblet,frameImage,frameIndex=0;
 const state={id,ready:false,mode:'loading',phase:0,error:null};
 container.style.position='relative';container.style.overflow='hidden';container.style.touchAction='none';
 const render=()=>{if(!disposed&&state.mode!=="frames"&&renderer&&actor){renderer.render(scene,camera)}};
 function showFrame(index) {
  frameIndex=index;
  state.phase=frameIndex/3;
  if(frameImage)frameImage.src=BASE+'posters/'+id+(frameIndex===0?'':'-'+frameIndex)+'.webp';
 }
 const fallback=()=>{
  if(disposed||state.mode==="frames")return;state.mode='frames';state.ready=true;cancelAnimationFrame(raf);raf=0;renderer?.domElement.remove();observer?.disconnect();
  const img=frameImage=document.createElement('img');img.alt=catalog[id].title+'动作示意';img.style.cssText='width:100%;height:100%;object-fit:contain;display:block';container.appendChild(img);
  showFrame(0);
  fallbackTimer=setInterval(()=>{if(playing&&!disposed&&!document.hidden)showFrame((frameIndex+1)%3)},900);
 };
 const finish=()=>{state.ready=true;container.dispatchEvent(new CustomEvent('motionready',{detail:state}));};
 let resolveReady;const ready=new Promise(r=>resolveReady=r);
 function setWorldQuaternion(b,q){b.parent.updateWorldMatrix(true,false);const pq=b.parent.getWorldQuaternion(Q());b.quaternion.copy(pq.invert().multiply(q));b.updateWorldMatrix(false,true);}
 function setWorldPosition(b,p){b.parent.updateWorldMatrix(true,false);b.position.copy(b.parent.worldToLocal(p.clone()));b.updateWorldMatrix(false,true);}
 function aim(name,direction){const b=bones[name];if(!b)return;const dir=direction.clone().normalize();const from=V(rigMeta[name].tail).sub(V(rigMeta[name].head)).normalize().applyQuaternion(actor.quaternion);const q=Q().setFromUnitVectors(from,dir).multiply(actor.quaternion.clone().multiply(restWorld[name]));setWorldQuaternion(b,q);}
 const axisOf=name=>V(rigMeta[name].tail).sub(V(rigMeta[name].head)).normalize();
 function frame(d,axis) {
  const x=d.clone().normalize(), z=x.clone().cross(axis).normalize(), y=z.clone().cross(x);
  return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,y,z));
 }
 // Map a rest-axis pair onto a world pair. This fixes the unconstrained
 // twist of a shortest-arc aim, especially for supine pressing.
 function orient(name,restDir,restAxis,dir,axis) {
  const delta=frame(dir,axis).multiply(frame(restDir,restAxis).invert());
  setWorldQuaternion(bones[name],delta.multiply(restWorld[name]));
 }
 function ik(upper,lower,target,pole,framed){
  const b=bones[upper],l=bones[lower];const start=b.getWorldPosition(new THREE.Vector3()),goal=V(target),raw=goal.clone().sub(start);
  const A=V(rigMeta[upper].tail).distanceTo(V(rigMeta[upper].head)),B=V(rigMeta[lower].tail).distanceTo(V(rigMeta[lower].head));
  const d=THREE.MathUtils.clamp(raw.length(),Math.abs(A-B)+.001,A+B-(framed?.0001:.001));const dir=raw.normalize();const p=V(pole).sub(start);p.addScaledVector(dir,-p.dot(dir));if(p.length()<.0001)p.set(1,0,0);p.normalize();
  const along=(A*A+d*d-B*B)/(2*d),h=Math.sqrt(Math.max(0,A*A-along*along));const elbow=start.clone().addScaledVector(dir,along).addScaledVector(p,h);
  if(framed) {
   const u=elbow.clone().sub(start).normalize(),v=goal.clone().sub(elbow).normalize();
   const a=axisOf(upper),b=axisOf(lower),restAxis=a.clone().cross(b).normalize();
   const bend=u.clone().cross(v).normalize();
   orient(upper,a,restAxis,u,bend);orient(lower,b,restAxis,v,bend);
  }else{
   aim(upper,elbow.sub(start));aim(lower,goal.sub(l.getWorldPosition(new THREE.Vector3())));
  }
 }
 function hand(a,side,i){
  const name='hand_'+side, joint=key=>V(rigMeta[key].head);
  const wrist=bones[name].getWorldPosition(new THREE.Vector3());
  const fore=wrist.clone().sub(bones['lowerarm_'+side].getWorldPosition(new THREE.Vector3())).normalize();
  const grip=V(a.gripAxes[i]).projectOnPlane(fore).normalize();
  const palm=fore.clone().cross(grip).multiplyScalar(i?-1:1).normalize();
  const fingers=joint('middle_01_'+side).sub(joint(name));
  const width=joint('index_01_'+side).sub(joint('pinky_01_'+side));
  orient(name,fingers,width,fore,grip);
  // The handle tracks the palm rather than a vertical offset from the wrist.
  if(dumbbells[i]){
   dumbbells[i].position.copy(wrist).addScaledVector(fore,.071).addScaledVector(palm,.017);
   dumbbells[i].quaternion.setFromUnitVectors(UP,grip);
  }
  if(a.grip){
   const flex=grip.clone().multiplyScalar(i?1:-1);
   const angles=a.goblet?[.65,.39,.23]:[1.14,1.08,.74];
   for(const finger of ['index','middle','ring','pinky'])for(let j=0;j<3;j++) {
    const bone=bones[finger+'_0'+(j+1)+'_'+side];
    setWorldQuaternion(bone,Q().setFromAxisAngle(flex,angles[j]).multiply(bone.getWorldQuaternion(Q())));
   }
  }
 }
 function apply(p){
  if(disposed||state.mode==='frames'||!actor)return;
  Object.entries(bones).forEach(([name,b])=>{const r=rest[name];b.position.copy(r.position);b.quaternion.copy(r.quaternion);b.scale.copy(r.scale)});
  const a=sample(id,p);if(hero){a.root=[0,.88,0];a.pitch=.045;a.yaw=-.10;a.hands=[[.23,1.09,.20],[-.21,1.00,.18]];a.poles=[[.20,1.0,-.30],[-.20,.94,-.28]];a.grip=true;a.handDir=null;}let aq=Q().setFromEuler(new THREE.Euler(a.pitch,a.yaw,0,'YXZ'));
  if(a.sideLying){const basis=new THREE.Matrix4().makeBasis(V([0,1,0]),V([0,0,-1]),V([-1,0,0]));aq.setFromRotationMatrix(basis);}
  actor.quaternion.copy(aq);actor.position.copy(V(a.root).sub(V(rigMeta.pelvis.head).applyQuaternion(aq)));actor.updateMatrixWorld(true);
  if(a.bridge){
   const amounts={pelvis:1,spine_01:.85,spine_02:.65,spine_03:.40,neck_01:0,head:0,clavicle_l:0,clavicle_r:0};
   const baseline={};for(const name of Object.keys(amounts))baseline[name]={p:bones[name].getWorldPosition(new THREE.Vector3()),q:bones[name].getWorldQuaternion(Q())};
   for(const [name,w]of Object.entries(amounts)){setWorldPosition(bones[name],baseline[name].p.clone().add(V([0,a.bridge*w,0])));setWorldQuaternion(bones[name],baseline[name].q);}
   for(const [name,next]of [['pelvis','spine_01'],['spine_01','spine_02'],['spine_02','spine_03']])aim(name,bones[next].getWorldPosition(new THREE.Vector3()).sub(bones[name].getWorldPosition(new THREE.Vector3())));
   // Preserve the shoulder/head support position after lower-spine rotations.
   for(const name of ['spine_03','neck_01','head','clavicle_l','clavicle_r']){setWorldPosition(bones[name],baseline[name].p.clone().add(V([0,a.bridge*amounts[name],0])));setWorldQuaternion(bones[name],baseline[name].q);}
  }
  if(a.twist){const support=bones.upperarm_r.getWorldPosition(new THREE.Vector3());const b=bones.spine_03;setWorldQuaternion(b,Q().setFromAxisAngle(V([0,0,-1]),a.twist).multiply(b.getWorldQuaternion(Q())));const shift=support.sub(bones.upperarm_r.getWorldPosition(new THREE.Vector3()));setWorldPosition(b,b.getWorldPosition(new THREE.Vector3()).add(shift));}
  if(a.protract)for(const side of ['l','r']){const b=bones['clavicle_'+side];setWorldPosition(b,b.getWorldPosition(new THREE.Vector3()).add(V([0,0,a.protract])));}
  if(a.breath){bones.spine_03.scale.x=1+.018*a.breath;bones.spine_03.scale.z=1+.014*a.breath;actor.updateMatrixWorld(true);}
  for(let i=0;i<2;i++){
   const side=i?'r':'l';ik('thigh_'+side,'calf_'+side,a.feet[i],a.kneePoles?.[i]||a.kneePole||[a.feet[i][0],.5,1],a.anatomical);
   if(a.anatomical){
    setWorldQuaternion(bones['foot_'+side],Q().setFromAxisAngle(V([1,0,0]),a.footPitch?.[i]||0).multiply(restWorld['foot_'+side]));
    ik('upperarm_'+side,'lowerarm_'+side,a.hands[i],a.poles[i],true);
    hand(a,side,i);
    continue;
   }
   aim('foot_'+side,V([0,-.065,.127]).applyAxisAngle(V([1,0,0]),a.footPitch?.[i]||0));
   ik('upperarm_'+side,'lowerarm_'+side,a.hands[i],a.poles[i]);
   const hd=a.handDirs?.[i]||a.handDir;aim('hand_'+side,hd?V(hd):bones['hand_'+side].getWorldPosition(new THREE.Vector3()).sub(bones['lowerarm_'+side].getWorldPosition(new THREE.Vector3())));
   if(a.grip)for(const finger of ['index','middle','ring','pinky'])for(const n of ['01','02','03'])bones[finger+'_'+n+'_'+side]?.rotateX(.55);
  }
  actor.updateMatrixWorld(true);
  if(!a.anatomical)dumbbells.forEach((bell,i)=>{const b=bones['hand_'+(i?'r':'l')];bell.position.copy(b.getWorldPosition(new THREE.Vector3())).add(V([0,-.055,0]));bell.quaternion.setFromAxisAngle(V([0,0,1]),Math.PI/2)});
  if(goblet){goblet.position.fromArray(a.goblet);goblet.rotation.x=a.gobletPitch}
  state.phase=p;render();
 }
 function disposeObject(object){object.traverse(o=>{o.geometry?.dispose();o.shadow?.dispose();o.skeleton?.dispose();const mats=Array.isArray(o.material)?o.material:[o.material];mats.forEach(m=>m?.dispose())})}
 function box(size,at,color=0x3a3d44,opacity=1){const m=new THREE.Mesh(new THREE.BoxGeometry(...size),new THREE.MeshStandardMaterial({color,roughness:.7,transparent:opacity<1,opacity}));m.position.fromArray(at);m.castShadow=true;m.receiveShadow=true;props.add(m);return m;}
 function rod(a,b,r=.018,color=0x4c515b){const d=V(b).sub(V(a));const m=new THREE.Mesh(new THREE.CylinderGeometry(r,r,d.length(),16),new THREE.MeshStandardMaterial({color,roughness:.48,metalness:.25}));m.position.copy(V(a).add(V(b)).multiplyScalar(.5));m.quaternion.setFromUnitVectors(UP,d.normalize());m.castShadow=true;props.add(m);return m;}
 function buildProps(){
  // Keep the tied hair out of the mat, pillow or bench on supine and side poses.
  if(['floorPress','bridge','heelSlide','march','openBook','breathing'].includes(id)){
   for(const name of ['Ponytail','HairTie'])actor.getObjectByName(name).visible=false;
  }
  scene.add(props);for(const p of sample(id,0).props){
   if(p.type==='wall'){box([1.35,1.90,.022],[0,.95,p.z],0x9da2aa,.10);rod([-.68,.012,p.z],[.68,.012,p.z],.009,0x80858c);rod([-.68,0,p.z],[-.68,1.9,p.z],.008,0x555c65);}
   if(p.type==='sideWall'){box([.02,1.8,1.4],[p.x,.9,0],0x9da2aa,.10);rod([p.x,.012,-.7],[p.x,.012,.7],.009,0x80858c);}
   if(p.type==='door'){rod([.34,0,.18],[.34,1.95,.18],.028,0x777c84);rod([.34,1.95,.18],[-.8,1.95,.18],.028,0x777c84);box([.10,1.95,.03],[.41,.975,.18],0x767a81,.18);}
   if(p.type==='mat'){const m=box([1.03,.018,2.1],[0,-.006,-.06],0x303d43);m.receiveShadow=true;box([1.03,.003,.022],[0,.006,.98],0xe77551);}
   if(p.type==='headSupport'){
    box([.31,.018,.206],[0,.012,-.723],0x617280);
   }
   if(p.type==='pillow'){box([.37,.10,.27],p.at,0x535e69);}
   if(p.type==='chair'){const z=p.at[2];box([.47,.05,.43],[0,id==='gobletSquat'?.4525:.455,z],0x424a52);box([.47,.33,.035],[0,.68,z-.215],0x424a52);for(const x of [-.19,.19])for(const dz of [-.17,.17])rod([x,.015,z+dz],[x,.43,z+dz],.021,0x767d83);}
   if(p.type==='bench'){
    const b=box([.32,.075,.60],[0,.94,0],0x3c4a54);b.rotation.x=-.87;box([.35,.06,.30],[0,.66,-.29],0x3c4a54);
    for(const z of [-.46,.31]){rod([-.32,.035,z],[.32,.035,z],.027,0x727c83);rod([0,.035,z],[0,.73,z*.5],.026,0x727c83)}rod([0,.69,-.27],[0,1.12,.15],.024,0x727c83);
   }
   if(p.type==='treadmill') {
    const point=(x,y,z)=>[x,p.deck+y+p.grade*z,z];
    const slab=(w,h,l,dy,color)=>{const b=box([w,h,l],point(0,dy,0),color);b.rotation.x=-Math.atan(p.grade);};
    slab(.75,.085,1.53,-.052,0x48505a);slab(.58,.013,1.47,-.00655,0x262d34);
    for(const x of [-.325,.325]){
     rod(point(x,-.006,-.73),point(x,-.006,.72),.007,0xff7145);
     rod(point(x,0,.69),point(x,.94,.54),.024);
     rod(point(x,.87,.55),point(x,.87,.425),.017);
     box([.06,p.deck+p.grade*.58-.09,.09],[x,(p.deck+p.grade*.58-.09)/2,.58]);
    }
    rod(point(-.33,.94,.54),point(.33,.94,.54),.026);
    box([.4,.14,.07],point(0,.976,.54),0x465260).rotation.x=-.32;
    box([.3,.08,.01],point(0,.98,.50),0x222833).rotation.x=-.32;
   }
   if(p.type==='dumbbells'||p.type==='goblet')for(let i=0;i<(p.type==='goblet'?1:2);i++){
    const g=new THREE.Group();const shaft=new THREE.Mesh(new THREE.CylinderGeometry(.013,.013,.18,16),new THREE.MeshStandardMaterial({color:0x9b9e9f,metalness:.7,roughness:.35}));g.add(shaft);
    for(const y of [-.085,.085]){const plate=new THREE.Mesh(new THREE.CylinderGeometry(.052,.052,.047,10),new THREE.MeshStandardMaterial({color:0x354047,roughness:.5}));plate.position.y=y;g.add(plate);}
    if(sample(id,0).anatomical){
     for(const sign of [-1,1]){
      const cap=new THREE.Mesh(new THREE.CylinderGeometry(.032,.032,.004,20),new THREE.MeshStandardMaterial({color:0xf16a3c,roughness:.4}));
      cap.position.y=sign*.109;g.add(cap);
      const bolt=new THREE.Mesh(new THREE.CylinderGeometry(.016,.016,.006,18),shaft.material);
      bolt.position.y=sign*.110;g.add(bolt);
     }
    }
    props.add(g);if(p.type==='goblet'){goblet=g;g.scale.set(1.32,1,1.32)}else dumbbells.push(g);
   }
  }
 }
 function setCamera(view){
  if(!camera)return;const floor=['bridge','heelSlide','march','quadSlide','openBook','breathing','floorPress'].includes(id);const cy=id==='inclineWalk'?.95:floor?.35:.86;
  controls.target.set(0,cy,floor?.025:0);
  const dist=floor?3.1:3.65;
  camera.position.set(view==='side'?dist:view==='angle'?dist*.78:view==='left'?-dist*.78:0,cy+(['angle','left'].includes(view)?.70:.30),view==='back'?-dist:view==='side'?.01:['angle','left'].includes(view)?dist*.80:dist);
  if(view==='overhead')camera.position.set(.15,2.6,-1.6);
  if(view==='press')camera.position.set(1.73,2.15,1.82);
  if(view==='hinge')camera.position.set(2.99,1.48,1.58);
  if(view==='treadmill')camera.position.set(3.4,1.68,-.69);
  controls.update();render();
 }
 const api={ready,state,diagnostics(){return {rotations:Object.fromEntries(Object.entries(bones).map(([n,b])=>[n,b.getWorldQuaternion(Q()).toArray()])),weights:dumbbells.map(b=>b.position.toArray()),joints:Object.fromEntries(Object.entries(bones).map(([n,b])=>[n,b.getWorldPosition(new THREE.Vector3()).toArray()])),pose:sample(id,phase)}},play(){if(disposed)return;playing=true;last=performance.now();if(state.mode==='webgl'&&renderer&&!raf)raf=requestAnimationFrame(tick)},pause(){playing=false;if(raf)cancelAnimationFrame(raf);raf=0;render()},replay(){if(disposed)return;phase=0;if(state.mode==='frames')showFrame(0);else apply(0);this.play()},front(){setCamera('front')},back(){setCamera('back')},view(v){setCamera(v)},setPhase(p){if(!Number.isFinite(p)||disposed)return;this.pause();phase=p;if(state.mode==='frames')showFrame(Math.floor(3*((p%1+1)%1)));else apply(p)},hero(){hero=true;this.setPhase(.18);ground.visible=false;props.visible=false;scene.background=null;renderer.setClearAlpha(0);controls.target.set(0,1.24,.02);camera.position.set(1.80,1.28,2.9);camera.fov=25;camera.updateProjectionMatrix();controls.update();render()},destroy(){if(disposed)return;disposed=true;playing=false;cancelAnimationFrame(raf);clearInterval(fallbackTimer);observer?.disconnect();controls?.dispose();if(scene)disposeObject(scene);environment?.dispose();renderer?.dispose();renderer?.forceContextLoss();renderer?.domElement.remove();frameImage?.remove();state.ready=false;state.mode='destroyed';resolveReady(api)}};
 function tick(now){raf=0;if(disposed||state.mode!=='webgl'||!playing||!actor)return;phase=(phase+Math.min((now-last)/1000,.1)/catalog[id].duration)%1;last=now;apply(phase);raf=requestAnimationFrame(tick)}
 try{
  renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:!!options.capture,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.75));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.domElement.style.cssText='width:100%;height:100%;display:block;outline:none';renderer.domElement.setAttribute('aria-label',catalog[id].title+'女性运动员三维动作');container.appendChild(renderer.domElement);
  scene=new THREE.Scene();scene.background=new THREE.Color('#191b20');camera=new THREE.PerspectiveCamera(37,1,.05,30);
  controls=new OrbitControls(camera,renderer.domElement);controls.enablePan=false;controls.minDistance=1.7;controls.maxDistance=6.5;controls.minPolarAngle=.15;controls.maxPolarAngle=Math.PI*.87;controls.addEventListener('change',render);
  const pmrem=new THREE.PMREMGenerator(renderer);const room=new RoomEnvironment();environment=pmrem.fromScene(room,.05);room.dispose();scene.environment=environment.texture;pmrem.dispose();scene.environmentIntensity=.32;
  scene.add(new THREE.HemisphereLight(0xffffff,0x303944,1.2));const key=new THREE.DirectionalLight(0xffeadb,2.0);key.position.set(-3,5,4);key.castShadow=true;key.shadow.mapSize.set(1024,1024);key.shadow.camera.left=-2;key.shadow.camera.right=2;key.shadow.camera.top=2;key.shadow.camera.bottom=-2;key.shadow.normalBias=.015;scene.add(key);const rim=new THREE.DirectionalLight(0xaacbff,1.4);rim.position.set(3,3,-3);scene.add(rim);
  ground=new THREE.Mesh(new THREE.PlaneGeometry(200,200),new THREE.ShadowMaterial({color:0x000000,opacity:.27}));ground.rotation.x=-Math.PI/2;ground.position.y=-.014;ground.receiveShadow=true;scene.add(ground);
  observer=new ResizeObserver(()=>{const w=Math.max(container.clientWidth,1),h=Math.max(container.clientHeight,1);renderer.setSize(w,h,false);camera.aspect=w/h;if(id==='floorPress'&&!hero)camera.zoom=Math.min(1,camera.aspect/.90);camera.updateProjectionMatrix();render()});observer.observe(container);setCamera(catalog[id].view);
  renderer.domElement.addEventListener('webglcontextlost',e=>{if(disposed)return;e.preventDefault();state.error='WebGL context lost';const active=playing;api.pause();playing=active;fallback();finish();resolveReady(api)},{once:true});
  Promise.all([new GLTFLoader().loadAsync(BASE+'female-athlete.glb'),fetch(BASE+'athlete-rig.json').then(r=>r.json())]).then(([gltf,meta])=>{
   if(disposed||state.mode==="frames"){disposeObject(gltf.scene);return}actor=gltf.scene;rigMeta=meta;scene.add(actor);actor.updateMatrixWorld(true);
   actor.traverse(o=>{if(o.isBone){bones[o.name]=o;rest[o.name]={position:o.position.clone(),quaternion:o.quaternion.clone(),scale:o.scale.clone()};restWorld[o.name]=o.getWorldQuaternion(Q())}if(o.isMesh){o.castShadow=true;o.receiveShadow=true;const mats=Array.isArray(o.material)?o.material:[o.material];mats.forEach(m=>{m.roughness=Math.max(.42,m.roughness);})}});
   actor.updateMatrixWorld(true);
   actor.traverse(o=>{if(!o.isMesh||!['Skin','Leggings','Chest'].includes(o.material?.name))return;const pos=o.geometry.attributes.position;const colors=new Float32Array(pos.count*3),base=o.material.color.clone(),hot=new THREE.Color('#ff7549');const active=catalog[id].muscles;const gauss=(x,y,z,cx,cy,cz,rx,ry,rz)=>Math.exp(-2*((x-cx)**2/rx**2+(y-cy)**2/ry**2+(z-cz)**2/rz**2));for(let i=0;i<pos.count;i++){const v=new THREE.Vector3().fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld);let w=0;const x=Math.abs(v.x),y=v.y,z=v.z;for(const m of active){let q=0;if(m==='Quadriceps')q=gauss(x,y,z,.145,.62,.08,.10,.24,.12);if(m==='Calves')q=gauss(x,y,z,.17,.30,-.01,.07,.16,.10);if(m==='Glutes')q=gauss(x,y,z,.105,.86,-.065,.14,.14,.12);if(m==='Hamstrings')q=gauss(x,y,z,.145,.63,-.045,.09,.23,.10);if(m==='Shoulders')q=gauss(x,y,z,.17,1.35,.02,.095,.10,.11);if(m==='Arms')q=gauss(x,y,z,.24,1.24,.04,.09,.16,.09);if(m==='Chest')q=gauss(x,y,z,.07,1.285,.11,.14,.12,.12);if(m==='Back')q=gauss(x,y,z,.08,1.29,-.07,.15,.16,.09);if(m==='Core')q=gauss(x,y,z,.06,1.10,.075,.14,.17,.10);if(m==='Leggings')q=gauss(x,y,z,.12,.86,.09,.11,.16,.10);w=Math.max(w,q)}const col=(o.geometry.attributes.color?new THREE.Color().fromBufferAttribute(o.geometry.attributes.color,i):base.clone()).lerp(hot,Math.min(.90,w*.95));col.toArray(colors,i*3)}o.material=o.material.clone();o.material.color.set(0xffffff);o.material.vertexColors=true;o.geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));});
   if(sample(id,0).anatomical)ground.position.y=0;
   buildProps();apply(phase);state.mode='webgl';finish();resolveReady(api);if(playing){last=performance.now();raf=requestAnimationFrame(tick)}
  }).catch(e=>{if(disposed)return;state.error=String(e);fallback();finish();resolveReady(api)});
 }catch(e){state.error=String(e);fallback();finish();resolveReady(api)}
 return api;
}
window.Motion={mount,catalog,ids:IDs,version:'1.0.2',sample};
