// Original V3 choreography. Reuses the licensed, unchanged athlete-full mesh.
// World metres: Y up, Z anterior. No fetched animation or paid asset.
import {lowerMotions} from './lower.js';
const D=Math.PI/180, A=.302207, B=.261903;
const add=(a,b)=>a.map((x,i)=>x+b[i]), mul=(a,k)=>a.map(x=>x*k);
const norm=a=>mul(a,1/Math.hypot(...a));
const mix=(a,b,t)=>a+(b-a)*t;
const rot=(v,a)=>{a*=D;return[v[0],v[1]*Math.cos(a)-v[2]*Math.sin(a),v[1]*Math.sin(a)+v[2]*Math.cos(a)]};
const up=a=>rot([0,1,0],a), front=a=>rot([0,0,1],a);
const smooth=t=>t*t*(3-2*t), phase=(s,d)=>((s%d)+d)%d/d;
function rep(s,d=5){const p=phase(s,d);return p<.3?smooth(p/.3):p<.4?1:p<.9?1-smooth((p-.4)/.5):0;}
function hold(s,d=8){const p=phase(s,d);return p<.2?smooth(p/.2):p<.8?1:1-smooth((p-.8)/.2);}
const pair=f=>Object.fromEntries([['L',1],['R',-1]].map(([side,sign])=>[side,f(sign,side)]));
const arm=(wrist,pole,hand,twist=0,palm)=>({wrist,pole,hand,twist,palm});
const box=(id,size,position,rotation=[0,0,0],material='graphite')=>({id,type:'box',size,position,rotation,material});
const line=(id,from,to,radius=.008,material='orange')=>({id,type:'line',from,to,radius,material});
const bells=(size=.72,axis=[1,0,0])=>['L','R'].map(hand=>({id:'dumbbell-'+hand,type:'dumbbell',hand,size,axis}));
function body(root=[0,.933,-.026],pitch=0){return{root,rootRotation:[pitch,0,0],spine:up(pitch),chest:up(pitch),neck:up(pitch),head:up(pitch),clavicles:pair(s=>rot([s*.165,.035,-.029],pitch))};}
// Calibrated shoulder head from the shared rig with the explicit clavicle above.
const shoulder=(p,sign)=>add(p.root,rot([sign*.1979,.5069,.0206],p.rootRotation[0]));
const planted=(x=.14,z=0)=>pair(s=>({ankle:[s*x,.075,z],pole:[s*x,.45,z+.45],foot:[0,0,1]}));
function bench(p,pitch){const c=add(add(p.root,mul(up(pitch),.355)),mul(front(pitch),-.175));return[
 box('incline-back-pad',[.34,.08,.80],c,[pitch+90,0,0]),
 box('incline-head-pad',[.275,.027,.17],add(add(p.root,mul(up(pitch),.655)),mul(front(pitch),-.122)),[pitch+90,0,0]),
 box('seat-pad',[.38,.08,.28],[0,.406,p.root[2]+.08]),
 box('bench-base',[.50,.08,.92],[0,.04,p.root[2]-.1]),
 line('bench-support',[0,.08,c[2]],add(c,[0,-.05,0]),.035,'metal')];}
function flatPress(seconds){
 const t=rep(seconds),p=body([0,.61,.03],-90);
 // Upper arm in a 55-degree plane away from the trunk. The elbows remain
 // below the knuckles, then extend without passing through the straight arm.
 p.arms=pair(s=>{
   const sh=shoulder(p,s), a=mix(-8,79,t)*D, b=-6*t*D;
   const v=[s*Math.sin(55*D),0,Math.cos(55*D)];
   const e=add(sh,mul(add(mul(v,Math.cos(a)),[0,Math.sin(a),0]),A));
   const f=add(mul(v,Math.sin(b)),[0,Math.cos(b),0]);
   return arm(add(e,mul(f,B)),e,f,0,[0,0,1]);
 });
 // Separate the slightly compressed seat from the back pad at the lumbar curve.
 p.legs=planted(.20,.48);p.props=[box('flat-bench-pad',[.38,.08,.705],[0,.440,-.4825]),
 box('flat-seat-pad',[.38,.067,.423],[0,.4335,.0835]),
 box('flat-head-pad',[.275,.025,.17],[0,.4925,-.625]),
 ...[-1,1].map(s=>box('bench-leg-'+s,[.12,.4,.12],[0,.20,-.27+s*.39],[0,0,0],'metal')),...bells(.78)];
 return p;
}
function curl(seconds,incline){
 const p=body(incline?[0,.64,-.035]:[0,.933,-.026],incline?-30:0),t=rep(seconds),a=mix(9,124,t)*D;
 p.arms=pair(s=>{const sh=shoulder(p,s),e=add(sh,mul(norm([s*(incline ? .18 : .09),-1,0]),A)),f=[0,-Math.cos(a),Math.sin(a)];return arm(add(e,mul(f,B)),e,f,s*90)});
 p.legs=incline?planted(.20,.40):planted();p.props=[...(incline?bench(p,-30):[]),...bells(.70)];p.grip={L:1,R:1};return p;
}
function overhead(seconds){
 const p=body(),t=rep(seconds),a=mix(106,16,t)*D;
 // Keep the upper arm steady. Both wrists travel along the same circular
 // arc behind the head. The hands are cupped under the upper plate, not
 // bent backwards to follow a rigid thumb direction in world space.
 const sh=shoulder(p,1),elbow=add(sh,mul(norm([-.15,.97,-.19]),A));
 const wristX=.055,rad=Math.sqrt(B*B-(elbow[0]-wristX)**2);
 const w=[wristX,elbow[1]+rad*Math.cos(a),elbow[2]-rad*Math.sin(a)];
 const hand=s=>norm([-s*.45,Math.cos(a),-Math.sin(a)]);
 p.arms=pair(s=>arm([s*w[0],w[1],w[2]],[s*elbow[0],elbow[1],elbow[2]],hand(s),0,[-s,1,0]));
 p.legs=planted();p.grip={L:.72,R:.72};
 const grip=add(w,mul(hand(1),.072));
 const center=add([0,grip[1],grip[2]],[0,-.065,0]);
 p.props=[{id:'single-dumbbell-shaft',type:'cylinder',radius:.014,length:.17,position:center,material:'metal'},
 ...[-1,1].map(s=>({id:'single-dumbbell-plate-'+s,type:'cylinder',radius:.077,length:.048,position:add(center,[0,s*.105,0]),material:'graphite'}))];
 return p;
}
function pushdown(seconds){
 const p=body(),t=rep(seconds),a=mix(98,10,t)*D;
 p.arms=pair(s=>{const e=add(shoulder(p,s),mul(norm([s*.10,-.99,.06]),A)),f=[0,-Math.cos(a),Math.sin(a)];return arm(add(e,mul(f,B)),e,f,-s*90)});
 p.legs=planted();p.grip={L:1,R:1};p.props=[box('anchor-post',[.07,2.1,.07],[0,1.05,.84]),box('anchor-base',[.54,.055,.46],[0,.0275,.84]),
 line('band-left',[0,2.02,.84],'gripL'),line('band-right',[0,2.02,.84],'gripR')];return p;
}
function supportedFly(seconds){
 const t=rep(seconds),pitch=40,p=body([0,.84,-.28],pitch),a=mix(5,83,t)*D;
 // Both arm segments move about the same arc. Their angular separation
 // stays constant even when the wrists cross the shoulder line.
 p.arms=pair(s=>{
   const e=add(shoulder(p,s),mul(norm([s*Math.sin(a),-Math.cos(a),-.10]),A));
   const f=norm([s*Math.sin(a),-Math.cos(a),.235]);
   const palm=[-s*Math.cos(a),-Math.sin(a),0];
   return arm(add(e,mul(f,B)),e,f,0,palm);
 });
 p.legs=planted(.22,-.38);
 const c=add(add(p.root,mul(up(pitch),.30)),mul(front(pitch),.203));
 p.props=[box('chest-support-pad',[.30,.085,.53],c,[pitch+90,0,0]),box('bench-base',[.55,.055,.51],[0,.0275,.14]),line('bench-support',[0,.055,c[2]],add(c,[0,-.06,0]),.038,'metal'),...bells(.55,[0,0,1])];return p;
}
function tricepsStretch(seconds){
 const t=hold(seconds),p=body();
 // Left arm remains flexed behind the head; right palm gently supports the elbow.
 const e=add(shoulder(p,1),mul(norm([mix(.02,-.09,t),.98,-.18]),A));
 const f=norm([-.48,mix(-.72,-.84,t),-.29]),w=add(e,mul(f,B));
 p.arms={L:arm(w,e,f),R:arm(add(e,[-.065,.026,.028]),[-.23,1.70,.22],[1,0,-.15])};
 p.legs=planted();p.grip={L:0,R:.4};p.props=[];return p;
}
function hipHinge(seconds){
 // Reuse the verified lower-chain hinge mechanics with no external load.
 const p=lowerMotions.rdl.sample(seconds);p.props=[];p.grip={L:0,R:0};
 const angle=Math.atan2(p.spine[2],p.spine[1])/D;
 p.arms=pair(s=>{
   const h=add(p.root,rot([s*.185,.046,.024],angle));
   const e=add(p.root,rot([s*.32,.24,-.16],angle));
   return arm(h,e,undefined,0,[-s,0,0]);
 });return p;
}
const entry=(muscles,highlights,view,sample,duration=5)=>({duration,muscles,highlights,view,sample});
export const v3Motions={
 flatPress:entry('胸肌 · 肱三头肌',['chest','triceps'],'angle',flatPress),
 inclineCurl:entry('肱二头肌 · 肱肌',['biceps'],'angle',s=>curl(s,true)),
 dumbbellCurl:entry('肱二头肌 · 肱肌',['biceps'],'angle',s=>curl(s,false)),
 overheadTriceps:entry('肱三头肌',['triceps'],'side',overhead),
 tricepsPushdown:entry('肱三头肌',['triceps'],'angle',pushdown),
 chestSupportedReverseFly:entry('肩后束 · 上背',['shoulders','back'],'back',supportedFly),
 tricepsStretch:entry('肱三头肌伸展',['triceps'],'back',tricepsStretch,8),
 bodyweightHipHinge:entry('臀肌 · 腘绳肌 · 髋折叠',['glutes','hamstrings'],'side',hipHinge),
};
