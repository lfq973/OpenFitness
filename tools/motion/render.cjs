// npm install --no-save playwright, install a browser or point CHROME at one.
// node render.cjs [--write] [walk anatomy:pullUp ...]
// Without --write, perform checks only. Every request is intercepted on disk.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const args = process.argv.slice(2);
const writing = args.includes('--write');
const selected = args.filter(id=>!id.startsWith('--'));
const root = path.resolve(__dirname,'../../web');
const names = Object.keys(require(path.join(root,'motion/catalog.json')));
const anatomy = Object.keys(require(path.join(root,'anatomy/Full3D-catalog.json'))).map(id=>'anatomy:'+id);
const ids = [...names,...anatomy];
const tasks = selected.length ? selected : ids;
const html = '<!doctype html><meta charset="utf-8"><style>body {margin:0;}#stage{width:100vw;height:100vh}</style><div id="stage"></div><script src="motion/viewer.js"></script><script src="anatomy/viewer.js"></script><script src="motion/bridge.js"></script>';
const errors = [];
const url = 'http://127.0.0.1/';
const recipe = {
  run:.095, walk:.1, foamRollSequence:.13, foamRollLowerSequence:.13, hipRotation:.045, standingAbWheel:.39,
  abWheel:.39, swim:.19, wallBall:.28, pullUp:.305, stepUp:.275, hipOpener:.31, lateralRaise:.37, hammerCurl:.37, leanAway:.37
};
function phases(id) {
  if (id.startsWith('anatomy:')) {
    const k=id.slice(8);
    if (k==='foamRollSequence') return [.13,.36,.65];
    if (k==='foamRollLowerSequence') return [.13,.46,.80];
    if (['walk','run','swim','inclineWalk'].includes(k))return [recipe[k]??.13,.33,.63];
    return [recipe[k]??.42,0,k.startsWith('og')?.71:.82];
  }
  if(id==='inclineWalk')return [.03,.29,.54];
  if(id==='floorPress')return [.06,.20,.46];
  return [['heelSlide','march','quadSlide'].includes(id)?.22:.42,0,.75];
}
function target(id,i) {
  if (id.startsWith('anatomy:'))return path.join(root,'anatomy',i?'frames/'+id.slice(8)+'-'+i+'.webp':'full3d-'+id.slice(8)+'-poster.png');
  return path.join(root,'motion/posters',id+(i?'-'+i:'')+'.webp');
}
async function pageFor(browser,frames=false) {
  const page=await browser.newPage({viewport:{width:384,height:384}});
  page.on('pageerror',err=>errors.push(err.message));
  if(frames) await page.addInitScript(()=>{
    const orig=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(kind,...args){
      return kind.startsWith('webgl') ? null : orig.call(this,kind,...args);
    };
  });
  await page.route('**/*',route=>{
    const u=new URL(route.request().url());
    if(u.origin!==url.slice(0,-1)){errors.push(u.href);return route.abort()}
    if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:html});
    if(!/^\/(motion|anatomy)\/[a-zA-Z0-9./_-]+$/.test(u.pathname) || u.pathname.includes('..')) return route.abort();
    const src=path.join(root,u.pathname);
    if(!fs.existsSync(src)){errors.push(u.pathname);return route.abort()}
    return route.fulfill({path:src});
  });
  await page.goto(url);
  const registered=await page.evaluate(()=>[...OFMotion.ids]);assert.deepEqual(registered.sort(),[...ids].sort());
  return page;
}
async function verify(browser) {
  const p=await pageFor(browser);
  try{
    for(const id of tasks){
      assert(ids.includes(id),'unknown ID '+id);
      const size=id.startsWith('anatomy:') ? 384 : 640;
      await p.setViewportSize({width:size,height:size});
      const shots=await p.evaluate(async ({id,ps})=>{
        const host=document.querySelector('#stage'), player=OFMotion.mount(host,id,{capture:true});
        const next=()=>new Promise(resolve=>requestAnimationFrame(resolve));
        player.pause();await player.ready;
        if(player.state.mode!=='webgl') throw Error(player.state.error);
        if(player.state.id!==id)throw Error('Wrong controller');
        const canvas=host.querySelector('canvas');
        const data=[];
        for(const [i,phase] of ps.entries()){
          player.setPhase(phase);await next();await next();
          data.push(canvas.toDataURL(i===0&&id.startsWith('anatomy:')?'image/png':'image/webp',.92).split(',')[1]);
        }
        player.front();player.back();player.replay();await next();
        player.destroy();
        if (host.children.length || player.state.mode!=='destroyed')throw Error('Failed to dispose '+id);
        return data;
      },{id,ps:phases(id)});
      assert.equal(shots.length,3);
      for(const [i,b64] of shots.entries()){
        const bytes=Buffer.from(b64,'base64');
        assert(bytes.length>800,'empty render '+id+' frame '+i);
        const output=target(id,i);
        if(writing){fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,bytes)}
        else assert(fs.existsSync(output),'missing '+output);
      }
      console.log(writing?'Rendered':'Verified',id);
    }
  }finally{await p.close()}
}
async function verifyHomeRig(browser){
  const page=await pageFor(browser), metrics=[];
  const extras=['rdl','floorPress','lateralRaise','gobletSquat','inclineWalk'];
  try{
  await page.setViewportSize({width:270,height:270});
  for(const id of names.filter(id=>tasks.includes(id))){
    const metric=await page.evaluate(async({id,fresh})=>{
    const player=OFMotion.mount(document.getElementById('stage'),id);
    player.pause();
    await player.ready;
    if(player.state.mode!=='webgl')throw Error('A real rig is required');
    const out={id:player.state.id,mode:player.state.mode,finite:true,maxFootError:0,maxHandError:0};
    const distance=(a,b)=>Math.hypot(...a.map((v,j)=>v-b[j]));
    let prior=null;
    if(fresh){out.maxTurn=0;out.maxGripError=0;out.minKneeForward=Infinity;}
    for(let k=0;k<=120;k++){
     player.setPhase(k/120);const d=player.diagnostics();
     for(const v of [...Object.values(d.joints),...Object.values(d.rotations)])if(!v.every(Number.isFinite))out.finite=false;
     for(let i=0;i<2;i++){
      const s=i?'r':'l',f=d.joints['foot_'+s],h=d.joints['hand_'+s];
      out.maxFootError=Math.max(out.maxFootError,distance(f,d.pose.feet[i]));
      out.maxHandError=Math.max(out.maxHandError,distance(h,d.pose.hands[i]));
      if(fresh){
       if(prior)for(const [b,q]of Object.entries(d.rotations)){
        const dot=q.reduce((n,c,j)=>n+c*prior[b][j],0);
        out.maxTurn=Math.max(out.maxTurn,360/Math.PI*Math.acos(Math.min(1,Math.abs(dot))));
       }
       // A knee should sit anterior to the hip-to-ankle line in the
       // sagittal plane. For a supine lift the anterior axis is up.
       const t=d.joints['thigh_'+s],knee=d.joints['calf_'+s],a=out.id==='floorPress'?1:2;
       out.minKneeForward=Math.min(out.minKneeForward,knee[a]-(t[a]+f[a])*.5);
       if(d.weights[i]){
        const grip=d.weights[i];out.maxGripError=Math.max(out.maxGripError,Math.abs(distance(grip,h)-Math.hypot(.071,.017)));
       }
      }
     }
     prior=d.rotations;
    }
    player.destroy();
    return out;
   },{id,fresh:extras.includes(id)});
   metrics.push(metric);
   if(extras.includes(id))console.log(id,metric);
   assert(metric.finite&&metric.maxHandError<.003&&metric.maxFootError<.003);
   if(extras.includes(id)){
    assert(metric.maxTurn<15,id+' rotation discontinuity');
    assert(metric.maxGripError<.0001,id+' sliding weight');
    assert(metric.minKneeForward>0,id+' knee bend');
    assert(metric.maxFootError<.00001&&metric.maxHandError<.00001,id+' unreachable target');
   }
  }

  console.log('Verified',metrics.length*121,'home rig samples');
  } finally {await page.close()}
}
async function lifecycle(browser){
  const page=await pageFor(browser);
  try{
    for(const id of [names[0],anatomy[0]]) {
      await page.evaluate(async id=>{
        const host=document.querySelector('#stage');
        const cancelled=OFMotion.mount(host,id);
        cancelled.destroy();
        await cancelled.ready;
        if(cancelled.state.mode!=='destroyed')throw Error('Cancelled load');
        const next=()=>new Promise(r=>requestAnimationFrame(r));
        const player=OFMotion.mount(host,id);
        player.pause();await player.ready;
        player.setPhase(.31);
        await next();await next();
        const phase=player.state.phase;
        if(Math.abs(phase-.31)>.0001)throw Error('Seek failed');
        await next();
        if(player.state.phase!==phase)throw Error('Moved while paused');
        player.replay();await next();await next();
        if(player.state.phase>=.31)throw Error('Replay failed');
        player.destroy();player.destroy();
        if(host.childNodes.length)throw Error('Leaking viewport');
      },id);
    }
    assert(await page.evaluate(()=>{
      for(const key of ['../x','anatomy:../../x','constructor','__proto__','anatomy:toString','']) {
        if(OFMotion.poster(key)!=='')return false;
        try{OFMotion.mount(document.body,key);return false}catch{}
      }
      return true;
    }));
  }finally{await page.close()}
}

async function testFallback(browser) {
  const p=await pageFor(browser,true);
  try{
    for(const id of [names[0],anatomy[0]]) {
      const seen=await p.evaluate(async id=>{
        const host=document.querySelector('#stage'),player=OFMotion.mount(host,id);
        await player.ready;
        if(player.state.mode!=='frames')throw Error('fallback mode');
        const img=host.querySelector('img'), seen=new Set();
        const pause=ms=>new Promise(r=>setTimeout(r,ms));
        for(let n=0;n<24;n++){if(img.naturalWidth)seen.add(img.src);await pause(100)}
        player.pause();const src=img.src;await pause(1050);
        if(src!==img.src)throw Error('paused animation changed');
        player.replay();
        if (!img.src.endsWith(OFMotion.poster(id))) throw Error('Replay did not reset frame');
        player.destroy();
        return seen.size;
      },id);
      assert.equal(seen,3);
    }
  }finally{await p.close()}
}
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME||process.env.BROWSER||undefined,
    args:['--enable-webgl','--ignore-gpu-blocklist',...(process.platform==='darwin'?['--use-angle=metal']:['--enable-unsafe-swiftshader'])]});
  try {
    await verify(browser);
    if (!writing) {
      await lifecycle(browser);await testFallback(browser);
      if(args.includes('--rig'))await verifyHomeRig(browser);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS',tasks.length,'scenes, no external requests');
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
