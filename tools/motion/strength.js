// World coordinates: +Y up, +Z forward, +X athlete's left. Distances in metres.
// Lengths and shoulder/hip offsets measured on the shipped female-athlete.glb.
const add=(a,b)=>a.map((v,i)=>v+b[i]), mul=(a,b)=>a.map(v=>v*b);
const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
const unit=a=>mul(a,1/Math.hypot(...a));
const cross=(a,b)=>a.map((v,i)=>a[(i+1)%3]*b[(i+2)%3]-a[(i+2)%3]*b[(i+1)%3]);
const orthogonal=(v,n)=>unit(add(v,mul(n,-dot(v,n))));
const rotate=(v,r)=>[v[0],v[1]*Math.cos(r)-v[2]*Math.sin(r),v[1]*Math.sin(r)+v[2]*Math.cos(r)];
const {sin,cos,PI}=Math, deg=PI/180;
const upper=.24923129864,fore=.22493966805;
const hipOffset=[.1002132,-.0108902,-.00693294];
const shoulder=(p,s)=>add(p.root,rotate([s*.16390687,.46814525,-.00309521],p.pitch));
const entry=(title,muscles,view='angle',duration=5)=>({title,muscles,view,duration});
export const added={
  rdl:entry('哑铃罗马尼亚硬拉',['Hamstrings','Glutes'],'hinge'),
  floorPress:entry('哑铃地板卧推',['Chest','Arms'],'press'),
  lateralRaise:entry('哑铃侧平举',['Shoulders'],'front'),
  inclineWalk:entry('跑步机坡度走',['Glutes','Quadriceps','Calves'],'treadmill',1.08),
  gobletSquat:entry('抱铃触凳深蹲',['Glutes','Quadriceps'])
};

// Forward kinematics for authored arm angles. The viewer solves back to this
// elbow, keeping the forearm in line with the wrist even near full reach.
function arm(p,i,u,v,shaft) {
  const e=add(shoulder(p,i?-1:1),mul(unit(u),upper));
  p.hands[i]=add(e,mul(unit(v),fore));
  p.poles[i]=e;
  p.gripAxes[i]=orthogonal(shaft,unit(v));
}
function base() {
  return {root:[0,.892,.023],pitch:0,yaw:0,
    feet:[[.153,.091,.02],[-.153,.091,.02]],hands:[],poles:[],gripAxes:[],
    anatomical:true,grip:true,props:[{type:'dumbbells'}]};
}
function floorPress(t) {
  const a=base();
  // Body and shoulder blades rest on the mat. The small tilt compensates
  // for the difference between the model's hip and upper-back thickness.
  a.root=[0,.1285,0];a.pitch=-PI/2-.037;
  a.feet=[[.15,.094,.525],[-.15,.094,.525]];
  a.kneePoles=[[.143,1,.11],[-.143,1,.11]];
  a.props.push({type:'mat'},{type:'headSupport'});
  // 43° upper arm from torso, elbow centre just above mat at the bottom.
  const low=Math.asin((.0405-shoulder(a,1)[1])/upper);
  const angle=low+(79*deg-low)*t;
  for(const [i,s] of [[0,1],[1,-1]]) {
    const v=[s*sin(43*deg),0,cos(43*deg)], tilt=-4*deg*t;
    arm(a,i,add(mul(v,cos(angle)),[0,sin(angle),0]),
      add(mul(v,sin(tilt)),[0,cos(tilt),0]),mul(v,-1));
  }
  return a;
}
function rdl(t) {
  const a=base(); a.pitch=deg*(2+55*t);
  const hipZ=.018-.218*t;
  // Slight persistent knee flexion. Keep the bell beside the shins.
  const hipY=.091+Math.sqrt((.792-.029*t)**2-(hipZ-.02)**2-(.153-hipOffset[0])**2);
  a.root=add([0,hipY,hipZ],mul(rotate([0,hipOffset[1],hipOffset[2]],a.pitch),-1));
  for(const [i,s] of [[0,1],[1,-1]]) {
    arm(a,i,[s*.166,-1,-.04-.16*t],[s*.127,-1,.085-.16*t],[0,0,1]);
  }
  return a;
}
function raise(t) {
  const a=base(), theta=(12+74*t)*deg,sc=14*deg;
  for(const [i,s] of [[0,1],[1,-1]]) {
    const u=[s*sin(theta)*cos(sc),-cos(theta),sin(theta)*sin(sc)];
    const v=add(mul(u,cos(13*deg)),mul([-s*sin(sc),0,cos(sc)],sin(13*deg)));
    arm(a,i,u,v,[0,0,1]);
  }
  return a;
}
function goblet(t) {
  const a=base();a.pitch=(3+20*t)*deg;
  a.root=[0,.887-.251*t,.043-.251*t];
  a.feet=[[.180,.091,.115],[-.180,.091,.115]];
  a.kneePoles=[[.204,.50,.58],[-.204,.50,.58]];
  // A single vertical dumbbell, both hands cupping the upper weight.
  a.props=[{type:'chair',at:[0,0,-.25]},{type:'goblet'}];
  a.goblet=add(a.root,rotate([0,.313,.240],a.pitch));
  a.gobletPitch=a.pitch;
  for(const [i,s] of [[0,1],[1,-1]]) {
    const wrist=add(a.goblet,rotate([s*.085,.006,-.028],a.pitch));
    a.hands[i]=wrist;
    a.poles[i]=add(a.root,rotate([s*.16,.120,.12],a.pitch));
    a.gripAxes[i]=rotate([0,0,-1],a.pitch);
  }
  return a;
}
// Neutral demo parameters for the model only. One stride follows the animation loop.
export const grade=.06,deck=.163;
const beltMetresPerSecond=1;
const slopeAngle=Math.atan(grade);
const smooth=u=>u*u*(3-2*u);
function uphill(p) {
  const a=base();
  a.props=[{type:'treadmill',deck,grade}];a.pitch=.092;a.grip=false;
  // A stance foot moves at the belt's speed. The return curve matches
  // both its velocity and its position at the two ends. 54% stance.
  const contact=.54,travel=beltMetresPerSecond*added.inclineWalk.duration*cos(slopeAngle);
  a.footPitch=[];
  for(const [i,s] of [[0,1],[1,-1]]) {
    const x=(p+i*.5)%1, u=Math.max(0,(x-contact)/(1-contact));
    const phase=x<contact?x/contact:1;
    const z=travel*(contact/2-x+smooth(u));
    const toe=.49*smooth(Math.max(0,(phase-.63)/.37))*(1-smooth(Math.min(1,u/.70)));
    // Keep the sole tangent during toe-off. Offsets match the trainer hull.
    const h=Math.max(.07302*cos(toe)+.05213*sin(toe)+Math.hypot(.018*cos(toe),.133*sin(toe)),
      .07902*cos(toe)+.12613*sin(toe),.07702*cos(toe)+.17113*sin(toe));
    const y=deck+grade*z+h/cos(slopeAngle)+.074*sin(PI*u)**2;
    a.feet[i]=[s*.095,y,z];a.footPitch[i]=-slopeAngle+toe;
  }
  a.root=[0,1.026-.023*cos(4*PI*(p-.038)),0];
  for(const [i,s] of [[0,1],[1,-1]]) {
    const swing=-s*cos(p*2*PI)*.323;
    arm(a,i,[s*.1,-cos(swing-.23),sin(swing-.23)],[s*.12,-cos(swing+.27),sin(swing+.27)],[0,0,1]);
  }
  return a;
}
export function strengthPose(id,p,t) {
  if(id==='floorPress')return floorPress(t);
  if(id==='rdl')return rdl(t);
  if(id==='lateralRaise')return raise(t);
  if(id==='gobletSquat')return goblet(t);
  if(id==='inclineWalk')return uphill(p);
}
