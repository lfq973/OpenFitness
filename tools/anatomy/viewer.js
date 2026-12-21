// OpenFitness offline viewer. Renderer: three.js (MIT), bundled at build time.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ExerciseRig } from './rig-runtime.js';
import { fullMotions } from './full-motions.js';

const base = new URL('.', document.currentScript?.src || location.href).href;
const ids = Object.keys(fullMotions);
const poster = (key,n=0) => n ? base+'frames/'+key+'-'+n+'.webp' : base+'full3d-'+key+'-poster.png';

// The host owns all DOM created by its player. No document-wide event handlers
// or scriptable query parameters. Destroy always settles the ready promise.
function release(root) {
  root?.traverse(o => {
    o.geometry?.dispose();
    const materials = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of materials.filter(Boolean)) {
      Object.values(m).filter(x => x?.isTexture).forEach(t => t.dispose());
      m.dispose();
    }
    o.skeleton?.dispose();
    o.shadow?.dispose();
  });
}
const lift = ['向上推起','顶端稳定','缓慢下放','回到起点'];
const row = ['肘向髋拉','短暂停留','控制伸臂','回到起点'];
const fly = ['向两侧展开','顶端稳定','控制合拢','回到起点'];
const curl = ['屈肘上提','短暂停留','缓慢下放','保持上臂稳定'];
const pushup = ['屈肘下降','底部稳定','推地撑起','身体成线'];
const wheel = ['收腹向前推','保持稳定','收腹回拉','重新站稳'];
const reps = {
  shoulderPass:['宽握上举','停在舒适位置','原路绕回','放松肩颈'],
  pullApart:['水平拉开','停住肩胛','控制收回','放松肩颈'],
  facePull:['拉向面部','保持外旋','控制伸臂','回到起点'],
  externalRotation:['前臂向外','短暂停留','慢慢转回','肘贴身侧'],
  pullUp:['沉肩上拉','顶部停留','缓慢下放','稳定悬垂'],
  scapularPullUp:['直臂沉肩','保持下沉','缓慢还原','稳定悬垂'],
  hangingLegRaise:['收腹抬腿','稳定骨盆','控制下放','停止摆动'],
  inclinePress:lift,declinePress:lift,shoulderPress:lift,flatPress:lift,
  singleArmRow:row,chestRow:row,reverseFly:fly,chestSupportedReverseFly:fly,
  bandFly:['向下合拢','顶端夹紧','控制展开','肩部稳定'],
  straightArm:['直臂下拉','短暂停留','缓慢回放','肩部稳定'],
  pushUp:pushup,floorPushUp:pushup,
  kneelingCrunch:['卷起躯干','保持收缩','缓慢还原','稳定髋部'],
  weightedCrunch:['呼气卷起','保持收缩','缓慢还原','肩背落垫'],
  reverseCrunch:['卷起骨盆','短暂停留','缓慢还原','腰背稳定'],
  standingAbWheel:wheel,abWheel:[...wheel.slice(0,3),'回到跪姿'],
  inclineCurl:curl,dumbbellCurl:curl,'hammerCurl':curl,
  overheadTriceps:['伸肘上推','上臂稳定','缓慢屈肘','回到起点'],
  tricepsPushdown:['伸肘下压','短暂停留','控制回放','肘贴身侧'],
  ogBarbellBench:lift,ogMachineDeclinePress:lift,
  ogDumbbellFly:['向中间夹拢','顶端夹紧','控制展开','回到起点'],
  ogCablePushdown:['伸肘下压','底端分开停顿','控制回放','肘贴身侧'],
  ogLatPulldown:['沉肩下拉','拉向上胸','控制还原','手臂伸直'],
  ogNeutralGripPulldown:['沉肩下拉','拉向上胸','控制还原','手臂伸直'],
  ogNeutralGripRow:['向后拉向肋部','夹紧肩胛','控制还原','手臂伸直'],
  ogMachineSingleArmRow:row,
  ogReversePecDeck:['向后向外打开','顶峰停顿','控制还原','回到起点'],
  ogHipAbduction:['双腿向外打开','末端停顿','控制合拢','回到起点'],
  ogBarbellSquat:['缓慢下蹲','底部稳定','蹬地站起','站直还原'],
  ogLegExtension:['伸膝抬起','顶端停顿','控制下放','回到起点'],
  ogHipAdduction:['双腿向内夹紧','顶峰停顿','控制打开','回到起点'],
  ogCableCrunch:['向下卷腹','底部停顿','控制还原','保持髋部稳定'],
  ogBarbellCurl:curl
};
const alternating = {
  'lateralRaise':['肘带动上抬','缓慢下放'],'leanAway':['肘带动上抬','缓慢下放'],
  rdl:['向后送髋','伸髋站起'],singleLegRDL:['折髋后伸','伸髋站稳'],bodyweightHipHinge:['向后送髋','伸髋站起'],
  stepUp:['踩稳上蹬','缓慢落地'],stepDown:['缓慢下踩','支撑腿蹬起'],
  calfRaise:['脚跟抬高','缓慢下放'],bilateralCalfRaise:['脚跟抬高','缓慢下放'],
  splitSquat:['屈膝下降','前脚蹬起'],bodyweightSplitSquat:['屈膝下降','前脚蹬起'],halfSquat:['向后下蹲','蹬地站起']
};
function cueAt(id, t) {
  if (alternating[id]) return alternating[id][t<.5?0:1];
  if (!reps[id]) return '';
  const end = .9;
  return reps[id][t<.3?0:t<.4?1:t<end?2:3];
}

function mount(host, motionID, options = {}) {
 if (!ids.includes(motionID)) throw Error('Unknown anatomy motion');
 const motionDefinition = {...fullMotions[motionID],id:motionID};
 const {duration} = motionDefinition;
 const state = {id:'anatomy:'+motionID,ready:false,mode:'loading',phase:0,stage:'',error:null};
 let complete, playing = true, elapsed = 0, last = performance.now(), speed = 1;
 let renderer, controls, scene, camera, rig, observer, environment, frameTimer, frameImage, frameIndex=0;
 let requestedView = motionDefinition.view, disposed = false, loaded = false, raf = 0;
 const ready = new Promise(resolve=>{complete=resolve;});
 const target = new THREE.Vector3(0,.95,0);
 let viewDistance = 3.5;
 const api = {
   state, ready,
   play() { if(!disposed&&!playing){ playing=true;start(); } },
   pause() { playing=false; },
   replay() { this.setPhase(0);this.play(); },
   setPhase(p) {
     this.pause();
     if (disposed || !Number.isFinite(p)) return;
     elapsed = duration * ((p%1 + 1)%1);
     if (loaded) { updatePose();start(); }
     else if (state.mode==='frames') showFrame(Math.floor(elapsed/duration*3)%3);
   },
   front(){cameraView('front')},back(){cameraView('back')},view:cameraView,
   setSpeed(v){ if ([.25,.5,1].includes(v)) speed=v; },
   destroy(){
     if(disposed)return;
     disposed=true;playing=false;
     clearInterval(frameTimer);freeRenderer();
     frameImage?.remove();state.ready=false;state.mode='destroyed';complete(api);
   }
 };
 function freeRenderer(){
   loaded=false;
   if(raf)cancelAnimationFrame(raf);
   raf=0;
   observer?.disconnect();controls?.dispose();
   release(scene);environment?.dispose();
   renderer?.dispose();renderer?.forceContextLoss();renderer?.domElement.remove();
   rig=undefined;renderer=undefined;scene=undefined;camera=undefined;
   environment=undefined;observer=undefined;controls=undefined;
 }
 function finish(mode){
   if(disposed)return;
   state.mode=mode;state.ready=true;
   host.dispatchEvent(new CustomEvent('motionready',{detail:state}));
   complete(api);
 }
 function showFrame(n){
    frameIndex=n;state.phase=n/3;
    frameImage.src=poster(motionID,n);
 }
 function fallback(error){
    if(disposed||state.mode==='frames')return;
    state.error=String(error);
    freeRenderer();
    frameImage=document.createElement('img');
    frameImage.style.cssText='width:100%;height:100%;object-fit:contain;display:block';
    frameImage.alt=motionDefinition.muscles+'分步图';
    showFrame(0);
    frameImage.onerror=()=>{
      clearInterval(frameTimer);frameImage.onerror=null;frameImage.src=poster(motionID);
    };
    host.appendChild(frameImage);
    frameTimer=setInterval(()=>{
      if(!playing || disposed || document.hidden)return;
      showFrame((frameIndex+1)%3);
    },950);
    finish('frames');
 }
 function updatePose(){
   const sample=rig.sample(elapsed);
   state.phase=elapsed/duration;
   const cue=sample.stage||cueAt(motionID,state.phase);
   if(cue!==state.stage){
     state.stage=cue;
     host.dispatchEvent(new CustomEvent('motionstage',{detail:{stage:cue,muscles:sample.muscles}}));
   }
 }
 function loop(now) {
   raf=0;
   if(disposed||!loaded)return;
   if(playing) {
     const dt=Math.min(.05,Math.max(0,(now-last)/1000));
     elapsed=(elapsed+dt*speed)%duration;
     updatePose();
   }
   last=now;
   const changed=controls.update();
   renderer.render(scene,camera);
   if((playing||changed)&&!raf)raf=requestAnimationFrame(loop);
 }
 function start(){
   if(disposed||raf||!loaded)return;
   last=performance.now();
   raf=requestAnimationFrame(loop);
 }
function cameraView(name) {
  if(name)requestedView=name;
  if (!camera || !controls || !loaded) return;
  const directions = { front: [0, 0.12, 1], side: [1, 0.12, 0], back: [0, 0.12, -1], angle: [0.6, 0.13, 1], otherAngle: [-0.6, 0.13, 1] };
  if (name === 'default') name = motionDefinition?.view || 'angle';
  const v = new THREE.Vector3(...(directions[name] || directions.angle)).normalize();
  camera.position.copy(target).addScaledVector(v, viewDistance);
  controls.target.copy(target);
  controls.update();
  start();
}
async function initialize() {
  renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer:!!options.capture, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.03;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.cssText='width:100%;height:100%;display:block;outline:none';
  renderer.domElement.setAttribute('aria-label',motionDefinition.muscles+'三维动作');
  renderer.domElement.addEventListener('webglcontextlost', e=>{
    if(!disposed&&renderer){e.preventDefault();fallback('WebGL context lost');}
  }, {once:true});
  host.appendChild(renderer.domElement);
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#181a1e');
  camera = new THREE.PerspectiveCamera(34, 1, 0.05, 100);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.addEventListener('change', start);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 1.7;
  controls.maxDistance = 6;
  controls.minPolarAngle = Math.PI * 0.15;
  controls.maxPolarAngle = Math.PI * 0.78;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  environment=pmrem.fromScene(room, 0.035);
  scene.environment=environment.texture;
  room.dispose(); pmrem.dispose();
  scene.environmentIntensity = 0.45;
  const key = new THREE.DirectionalLight('#fff6ed', 2.65);
  key.position.set(-3, 5, 5); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -2; key.shadow.camera.right = 2;
  key.shadow.camera.top = 3; key.shadow.camera.bottom = -1;
  key.shadow.normalBias = 0.015;
  scene.add(key, new THREE.HemisphereLight('#dce8ff', '#22262d', 0.7));
  const rim = new THREE.DirectionalLight('#d8e6ff', 2.25);
  rim.position.set(2, 3, -3); scene.add(rim);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(12, 12),
    new THREE.ShadowMaterial({ color: '#000000', opacity: 0.3 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; ground.position.y = -0.012;
  scene.add(ground);
  let extent;
  const fit = () => {
    if (!extent) return;
    const halfFov = THREE.MathUtils.degToRad(camera.fov) / 2;
    const width = Math.max(extent.x, extent.z);
    // Leave room for the near foot and the bench when viewed obliquely.
    const margin = {flatPress:1.25,inclinePress:1.21,hipRotation:1.23,hipFlexorStretch:1.17,
      quadricepsFoamRoll:1.18,thoracicExtension:1.16}[motionDefinition?.id] ?? 1.11;
    viewDistance = Math.max(extent.y, width / camera.aspect) * margin / (2 * Math.tan(halfFov));
    controls.minDistance = viewDistance * 0.4;
    controls.maxDistance = viewDistance * 1.9;
  };
  const resize = () => {
    if(disposed||!renderer)return;
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    if(loaded && camera.position.sub) {
      const oldDistance = viewDistance; fit();
      camera.position.sub(target).multiplyScalar(viewDistance / oldDistance).add(target);
    }
    start();
  };
  observer = new ResizeObserver(resize); observer.observe(host); resize();
  const gltf = await new GLTFLoader().loadAsync(base+'athlete-full.glb');
  if (disposed || !renderer) { release(gltf.scene); return; }
  const model = gltf.scene;
  model.traverse(o => {
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; }
  });
  scene.add(model);
  const bounds = new THREE.Box3();
  rig = new ExerciseRig(model,scene,motionDefinition);
  for(let i=0;i<24;i++){
    rig.sample(duration*i/24);
    bounds.union(rig.bounds());
  }
  updatePose();
  extent=bounds.getSize(new THREE.Vector3());
  bounds.getCenter(target);
  fit();
  loaded=true;
  cameraView(requestedView || 'angle');
  renderer.render(scene,camera);
  start();finish('webgl');
 }
 initialize().catch(fallback);
 return api;
}
window.OFAnatomy = Object.freeze({ mount,ids:Object.freeze(ids) });
