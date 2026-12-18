// Original recovery motion choreography for the CC BY 4.0 muscle athlete.
// World metres: +Y up, +Z forward, +X subject's left. No external assets.
const PI = Math.PI;
const clamp = x => Math.max(0, Math.min(1, x));
const smooth = x => { x = clamp(x); return x*x*(3-2*x); };
const phase = (t,d) => ((t % d) + d) % d;
const lerp = (a,b,u) => a+(b-a)*u;
const mixV = (a,b,u) => a.map((v,i)=>lerp(v,b[i],u));
// Two seconds to enter, most of the cycle to breathe in the stretch, controlled release.
function hold(t,d=10) { const s=phase(t,d)/d; return s<.2?smooth(s/.2):s>.8?smooth((1-s)/.2):1; }
const mat = (z=0) => ({id:'recovery-mat',type:'box',size:[1.28,.025,2.55],position:[0,.0125,z],material:'mat'});
const pole = (id,x,z,height=1.8) => ({id,type:'box',size:[.07,height,.08],position:[x,height/2,z],material:'graphite'});
const roller = (z=0,x=0,r=.085) => ({id:'foam-roller',type:'cylinder',radius:r,length:.57,position:[x,r+.026,z],rotation:[0,0,90],material:'blue'});
const arm = (wrist,pole,hand=[0,0,1],twist=0) => ({wrist,pole,hand,twist});
const leg = (ankle,pole,foot=[0,0,1]) => ({ankle,pole,foot});
const add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]),scale=(a,t)=>a.map(x=>x*t);
const unit=v=>scale(v,1/Math.max(1e-8,Math.hypot(...v)));
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const floorArm=(wrist,pole,hand=[0,0,1])=>({wrist,pole,hand,palm:[0,-1,0]});
const pointed=(ankle,pole,pitch=.095)=>({...leg(ankle,pole,[0,-pitch,-1]),up:[0,-1,pitch]});
// Derive sideways foot orientation from the same two-link triangle as the IK.
// A global up vector would invert the ankle on a bent, externally rotated leg.
function alignedLeg(hip,ankle,pole,pitch=0) {
  const delta=sub(ankle,hip),d=Math.hypot(...delta),forward=unit(delta);
  const hinge=unit(cross(sub(pole,hip),forward)),radial=cross(forward,hinge);
  const thigh=.380013,calf=.425409,k=(thigh**2-calf**2+d*d)/(2*d);
  const knee=add(hip,add(scale(forward,k),scale(radial,Math.sqrt(Math.max(0,thigh**2-k*k)))));
  const shin=unit(sub(ankle,knee));
  return {ankle,pole,foot:unit(add(cross(shin,hinge),scale(shin,pitch))),up:scale(shin,-1)};
}
const stand = () => ({
  root:[0,.939,-.026],spine:[0,1,0],chest:[0,1,0],neck:[0,1,0],head:[0,1,0],
  arms:{L:{wrist:[.26,.899,0],pole:[.25,1.14,-.22]},R:{wrist:[-.26,.899,0],pole:[-.25,1.14,-.22]}},
  legs:{L:leg([.10,.075,0],[.1,.5,.3]),R:leg([-.10,.075,0],[-.1,.5,.3])}
});
// A single kneeling support frame keeps the knees and insteps on the same mat.
// Avoid snapping a too-low knee to the opposite side of its IK axis.
function quadruped(){
  return {root:[0,.458,-.24],rootRotation:[90,0,0],spine:[0,0,1],chest:[0,0,1],neck:[0,0,1],head:[0,0,1],
    arms:{L:floorArm([.20,.057,.26],[.26,.35,.14]),R:floorArm([-.20,.057,.26],[-.26,.35,.14])},
    legs:{L:pointed([.108,.062,-.715],[.108,.056,-.29]),R:pointed([-.108,.062,-.715],[-.108,.056,-.29])},props:[mat()]};
}
function supine(){
  return {root:[0,.144,.19],rootRotation:[-90,0,0],spine:[0,0,-1],chest:[0,0,-1],neck:[0,0,-1],head:[0,0,-1],
    arms:{L:floorArm([.28,.067,.12],[.37,.12,-.07]),R:floorArm([-.28,.067,.12],[-.37,.12,-.07])},
    legs:{L:leg([.11,.100,.78],[.11,.40,.49]),R:leg([-.11,.100,.78],[-.11,.40,.49])},props:[mat()]};
}
function orientClavicles(p) {
  // Match the runtime's shortest-arc torso orientation, then roll with the chest.
  const raw=p.chest||[0,1,0],length=Math.hypot(...raw),d=raw.map(v=>v/length);
  const axis=[d[2],0,-d[0]],s=Math.hypot(...axis),c=d[1];
  const rotate=(v,a,cos,sin)=>{
    const dot=v[0]*a[0]+v[1]*a[1]+v[2]*a[2];
    const cross=[a[1]*v[2]-a[2]*v[1],a[2]*v[0]-a[0]*v[2],a[0]*v[1]-a[1]*v[0]];
    return v.map((n,i)=>n*cos+cross[i]*sin+a[i]*dot*(1-cos));
  };
  const turn=v=>{let q=s<1e-8?(c>0?v:[v[0],-v[1],-v[2]]):rotate(v,axis.map(n=>n/s),c,s);const a=(p.chestTwist||0)*PI/180;return rotate(q,d,Math.cos(a),Math.sin(a));};
  p.clavicles={L:turn([.165,.035,-.029]),R:turn([-.165,.035,-.029])};return p;
}
const motion = (duration,muscles,highlights,view,sample) => ({duration,muscles,highlights,view,sample:t=>orientClavicles(sample(t))});

function catCow(t) {
  const q=quadruped(),c=Math.sin(2*PI*phase(t,7)/7);
  // Counter-rotate the thoracic and lumbar segments, keeping hands and knees
  // fixed rather than pushing the whole torso forward during cow.
  q.root[1]=.449;q.spine=[0,.486+.26*c,1];q.chest=[0,.50-.31*c,1];q.neck=[0,.14-.38*c,1];q.head=[0,.10-.48*c,1];
  return q;
}
function hipRotation(t){
  // Keep the two ankles on their own sides. Sweep both knees in a continuous
  // arc about the hip-to-ankle axes, using a 90-degree flexion triangle.
  const angle=1.47*Math.cos(2*PI*phase(t,9)/9);
  const q={root:[0,.175,0],spine:[0,.75,-.66],chest:[0,.88,-.48],neck:[0,1,0],head:[0,1,0],
    arms:{L:floorArm([.28,.061,-.314],[.33,.31,-.44],[1,0,.46]),R:floorArm([-.28,.061,-.314],[-.33,.31,-.44],[-1,0,.46])},legs:{},props:[mat()]};
  for(const [s,sign] of [['L',1],['R',-1]]){
    const hip=[sign*.082,.115,.016],ankle=[sign*.441,.106-.032*Math.sin(angle)**2,.458];
    const axis=unit(sub(ankle,hip)),right=unit(cross([0,1,0],axis)),up=unit(cross(axis,right));
    const radial=add(scale(right,Math.sin(angle)),scale(up,Math.cos(angle)));
    const pole=add(hip,add(scale(axis,.253),scale(radial,.284)));
    const shin=unit(sub(ankle,pole)),hinge=unit(cross(radial,axis));
    const toes=unit(add(cross(shin,hinge),scale(shin,.27)));
    q.legs[s]={ankle,pole,foot:toes,up:scale(shin,-1)};
  }
  q.spineTwist=angle*4;return q;
}
function hipFlexorStretch(t){
  const u=hold(t,10),z=lerp(-.055,.018,u),rearOffset=z+.131;
  const q={root:[0,.125+Math.sqrt(.38**2-.03**2-rearOffset**2),z],spine:[0,1,.01],chest:[0,1,0],neck:[0,1,0],head:[0,1,0],
    arms:{L:{wrist:[.143,.575,.279],pole:[.28,.71,.03],palm:[0,-1,0]},R:{wrist:[-.187,.59,.105],pole:[-.35,.76,-.18]}},
    legs:{L:leg([.12,.100,.426],[.12,.47,.42]),R:pointed([-.111,.062,-.54],[-.111,.065,-.115])},props:[mat()]};
  return q;
}
function gluteStretch(t){
  // Begin with the figure-four already seated on the thigh. Pull the support
  // leg toward the chest as a unit so the ankle cannot pass through the knee.
  const u=hold(t,11),q=supine();
  const a=(21-21*u)*PI/180;
  const knee=[-.08,.16+.38*Math.cos(a),.25+.38*Math.sin(a)];
  const shin=(-37+18*u)*PI/180;
  const ankle=add(knee,[0,.425*Math.sin(shin),.425*Math.cos(shin)]);
  const crossed=[-.079, .16+.276*Math.cos(a),.25+.276*Math.sin(a)+.078];
  q.legs={L:alignedLeg([.082,.16,.25],crossed,[.43,.40,.46],.2),R:leg(ankle,knee,[0,Math.cos(shin),-Math.sin(shin)])};
  const grasp=[-.074,.16+.225*Math.cos(a),.25+.225*Math.sin(a)-.086];
  q.arms={L:{wrist:add(grasp,[.101,-.044,-.052]),pole:[.32,.18,-.11],hand:[-.83,.31,.50],palm:[0,.12,1]},R:{wrist:add(grasp,[-.105,-.044,-.052]),pole:[-.36,.17,-.10],hand:[.83,.31,.5],palm:[0,.12,1]}};
  return q;
}
function calfStretch(t) {
  const u=hold(t,10),q=stand();q.root=[0,lerp(.867,.849,u),lerp(-.07,-.01,u)];q.spine=[0,1,lerp(.05,.18,u)];q.chest=[0,1,.10];
  q.arms={};
  for(const [s,sign] of [['L',1],['R',-1]])q.arms[s]={wrist:[sign*.23,1.24,.491],pole:[sign*.36,1.03,.18],hand:[0,1,0],palm:[0,0,1]};
  q.legs={L:leg([.11,.075,-.357],[.11,.48,.32]),R:leg([-.11,.075,.24],[-.11,.43,.38])};
  q.props=[{id:'stretch-wall',type:'box',size:[1.12,1.72,.045],position:[0,.86,.544],material:'graphite'}];return q;
}
function chestStretch(t) {
  const u=hold(t,10),q=stand();q.root=[0,.905,lerp(-.07,.01,u)];q.chestTwist=-18*u;q.spineTwist=-5*u;
  q.arms.L={...arm([.454,1.59,.045],[.47,1.31,.045],[0,1,0]),palm:[1,0,0]};
  q.legs={L:leg([.12,.075,.14],[.12,.48,.22]),R:leg([-.13,.075,-.18],[-.13,.5,.02])};
  q.props=[pole('door-frame',.52,.06,2.05)];return q;
}
function latStretch(t){
  const u=hold(t,10),q=quadruped();q.root=[0,.457,lerp(-.217,-.275,u)];q.rootRotation=[83,0,0];
  q.spine=[0,lerp(.235,-.08,u),1];q.chest=[0,lerp(.10,-.13,u),1];
  q.arms={L:floorArm([.18,.516,.751],[.33,.456,.46]),R:floorArm([-.18,.516,.751],[-.33,.456,.46])};
  q.legs={L:pointed([.13,.062,-.725],[.13,.068,-.30]),R:pointed([-.13,.062,-.725],[-.13,.068,-.30])};
  q.props=[mat(),{id:'lat-bench-pad',type:'box',size:[.65,.095,.43],position:[0,.438,.79],material:'graphite'},
    {id:'lat-bench-leg-L',type:'box',size:[.055,.39,.32],position:[.245,.195,.79],material:'metal'},
    {id:'lat-bench-leg-R',type:'box',size:[.055,.39,.32],position:[-.245,.195,.79],material:'metal'}];return q;
}
function lateralChildPose(t){
  const s=phase(t,14),u=hold(s%7,7),v=(s<7?1:-1)*u,q=quadruped();
  q.root=[0,.303,-.42];q.rootRotation=[73,0,0];q.spine=[.10*v,.06,1];q.chest=[.16*v,-.12,1];q.neck=[0,-.06,1];q.head=[0,-.06,1];
  q.arms={};
  for(const [s,sign]of [['L',1],['R',-1]])q.arms[s]=floorArm([sign*.183+.194*v,.054,.579-.035*u],
    [sign*.39+.12*v,.11,.30],[.24*v,0,1]);
  q.legs={L:pointed([.16,.062,-.584],[.20,.065,-.16]),R:pointed([-.16,.062,-.584],[-.20,.065,-.16])};return q;
}
function threadNeedle(t){
  const u=hold(t,9),q=quadruped();
  q.spine=[-.05*u,lerp(.44,-.22,u),1];q.chest=[-.12*u,lerp(.44,-.27,u),1];q.chestTwist=-56*u;
  q.neck=[-.1*u,-.08*u,1];q.head=[-.08*u,0,1];q.headTwist=-42*u;q.neckTwist=-35*u;
  const angle=u*PI/2;
  q.arms={
    L:{wrist:mixV([.20,.057,.26],[-.446,.059,.32],u),pole:mixV([.28,.30,.10],[-.16,.09,.19],u),
      hand:[-Math.sin(angle),0,Math.cos(angle)],palm:[-Math.sin(2*angle)*Math.cos(angle),-Math.cos(2*angle),-Math.sin(2*angle)*Math.sin(angle)]},
    R:floorArm([-.22,.056,lerp(.26,.504,u)],[-.39,.23,.18])};
  return q;
}
function greatestStretch(t){
  const s=phase(t,12)/12,down=s<.22?smooth(s/.22):s<.4?1:s<.52?1-smooth((s-.4)/.12):0;
  // Ease just the ends of this long arm sweep. Compressing the full arc into
  // a short smoothstep accelerated the elbow too sharply near shoulder height.
  const sweep=x=>{
    x=clamp(x);
    if(x<.18)return x*x/(.36*.82);
    if(x>.82)return 1-(1-x)**2/(.36*.82);
    return (x-.09)/.82;
  };
  const open=sweep((s-.43)/.25)*sweep((1-s)/.24);
  const a=PI*open;
  const q={root:[0,.435,-.175],rootRotation:[68,0,0],spine:[0,.27-.312*down,1],chest:[.05*open,.265-.26*down,1],neck:[0,.10,1],head:[0,.10,1],chestTwist:63*open,
    legs:{L:leg([.286,.100,.148],[.305,.46,.32]),R:leg([-.13,.232,-1.003],[-.13,.15,-.52],[0,-2.45,1])},
    arms:{R:floorArm([-.22,.057,.482],[-.37,.22,.19])},props:[mat()]};
  // Move the opening arm around the trunk in an arc, never through its shoulder.
  const x=.105+.46*Math.sin(a)+.084*open;
  const y=.658-.602*Math.cos(a);
  q.arms.L={wrist:[x,y,.415+.11*down],pole:[x*.66+.11,.2+.70*open-.14*down,.105],
    hand:[.64*Math.sin(a),open,1-open],palm:[-.2*open,-1+open,open]};
  q.neck=[.10*open,.10+.22*open,1];q.head=[.2*open,.12+.35*open,1];q.neckTwist=50*open;q.headTwist=65*open;return q;
}
function crossBodyShoulderStretch(t){
  const u=hold(t,10),q=stand();
  q.arms.L={wrist:mixV([-.203,1.31,.345],[-.316,1.36,.177],u),pole:[0,1.29,.35],palm:[0,0,-1]};
  q.arms.R={wrist:mixV([.002,1.253,.30],[-.054,1.299,.218],u),pole:[-.26,1.05,.10],hand:[.35,1,.03],palm:[0,0,-1]};return q;
}
function thoracicExtension(t) {
  const u=.5-.5*Math.cos(2*PI*phase(t,9)/9),q=supine();q.root=[0,.15,.19];q.rootRotation=[-68,0,0];
  q.spine=[0,.25,-1];q.chest=[0,lerp(.48,-.12,u),-1];q.neck=[0,lerp(.38,-.08,u),-1];q.head=[0,lerp(.36,-.06,u),-1];
  q.arms={};
  for(const [s,sign] of [['L',1],['R',-1]])q.arms[s]={wrist:[sign*.142,lerp(.379,.204,u),-.531],pole:[sign*.41,.52,-.35],palm:[-sign,.18,0]};
  q.legs={L:leg([.14,.100,.71],[.14,.42,.47]),R:leg([-.14,.100,.71],[-.14,.42,.47])};q.props=[mat(),roller(-.09,0,.09)];return q;
}
function quadricepsStretch(t){
  // Sweep the heel about a nearly fixed knee. Straight interpolation of the
  // ankle to the hip used to make the foot pass through the back of the knee.
  const u=hold(t,11),q=stand();q.root=[-.055,.927,-.01];
  q.arms.R={wrist:[-.496,1.167,.253],pole:[-.37,1.025,-.02],hand:[-.25,.2,1],palm:[.31,-.77,.2]};
  const phi=(8+4*u)*PI/180,theta=(7+129*u)*PI/180;
  const knee=[.039,.867-.3796*Math.cos(phi),.006+.3796*Math.sin(phi)];
  const ankle=add(knee,[.027,.4245*-Math.cos(theta),-.4245*Math.sin(theta)]);
  // Delay pointing the foot until the heel lifts clear of the floor.
  const toe=Math.max(0,theta-.43*(1-u));
  ankle[1]=Math.max(.075,ankle[1]);
  q.legs.L=leg(ankle,knee,[0,-Math.sin(toe),Math.cos(toe)]);
  q.arms.L={wrist:mixV([.206,.893,-.035],[.107,.909,-.181],u),pole:[.255,1.136,-.235],palm:[-1,0,0]};
  q.legs.R=leg([-.10,.075,0],[-.10,.51,.19]);q.props=[pole('quad-support',-.55,.325,1.45)];return q;
}
function hamstringStretch(t) {
  const u=hold(t,11),q={root:[0,.216,-.17],spine:[0,1,.36*u],chest:[0,1,.27*u],neck:[0,1,.09*u],head:[0,1,.04*u],
    legs:{L:leg([.105,.083,.646],[.105,.40,.25],[0,1,.16]),R:alignedLeg([-.082,.156,-.154],[-.155,.092,.152],[-.48,.15,.13])},
    arms:{L:{wrist:[.178,.324-.104*u,.168+.108*u],pole:[.32,.27,.036],palm:[0,-1,.25]},R:{wrist:[-.01,.358-.113*u,.137+.084*u],pole:[-.30,.28,.02],palm:[0,-1,.25]}},props:[mat()]};return q;
}
function forearmBicepsStretch(t) {
  const u=hold(t,10),q=stand();
  q.arms.L={wrist:[.031,1.315,.511],pole:[.12,1.24,.23],hand:[-.26,-.21-.68*u,1],palm:[0,1,.38]};
  q.arms.R={wrist:mixV([-.17,1.13,.405],[-.033,1.206,.461],u),pole:[-.23,1.025,.1],palm:[0,-1,.25]};return q;
}
function abdominalStretch(t) {
  const u=hold(t,11),q={root:[0,.154,-.15],rootRotation:[90,0,0],spine:[0,lerp(.10,.45,u),1],chest:[0,lerp(.03,.58,u),1],neck:[0,.32,1],head:[0,.28,1],
    arms:{L:floorArm([.268,.055,.526],[.355,.286,.108]),R:floorArm([-.268,.055,.526],[-.355,.286,.108])},
    legs:{L:pointed([.12,.058,-1.006],[.12,.042,-.55]),R:pointed([-.12,.058,-1.006],[-.12,.042,-.55])},props:[mat()]};return q;
}

// Individual rolling drills keep their support contacts and one fixed physical roller.
function gluteFoamRoll(t) {
  const move=.035*Math.sin(2*PI*phase(t,7)/7),q={root:[.025,.245,move],spine:[0,.50,-.865],chest:[0,.55,-.835],neck:[0,1,-.08],head:[0,1,-.02],
    arms:{L:floorArm([.28,.056,-.47],[.33,.30,-.539],[1,0,.46]),R:floorArm([-.28,.056,-.47],[-.33,.30,-.539],[-1,0,.46])},
    legs:{L:leg([.15,.100,.482],[.17,.38,.32]),R:leg([-.15,.100,.482],[-.17,.38,.32])},props:[mat(),roller(0,0,.075)]};return q;
}
function calfFoamRoll(t) {
  const move=.045*Math.sin(2*PI*phase(t,8)/8),q={root:[0,.197,-.21+move],spine:[0,.677,-.736],chest:[0,.74,-.67],neck:[0,1,0],head:[0,1,0],
    arms:{L:floorArm([.27,.056,-.52],[.35,.30,-.58],[1,0,.46]),R:floorArm([-.27,.056,-.52],[-.35,.30,-.58],[-1,0,.46])},
    legs:{L:leg([.115,.205,.57+move],[.115,.24,.18+move],[0,.96,.28]),R:leg([-.115,.205,.57+move],[-.115,.24,.18+move],[0,.96,.28])},props:[mat(),roller(.37,0,.075)]};return q;
}
function quadricepsFoamRoll(t) {
  const move=.04*Math.sin(2*PI*phase(t,8)/8),q={root:[0,.39,-.105+move],rootRotation:[90,0,0],spine:[0,0,1],chest:[0,0,1],neck:[0,.07,1],head:[0,.07,1],
    arms:{L:floorArm([.18,.055,.69],[.19,.075,.42]),R:floorArm([-.18,.055,.69],[-.19,.075,.42])},
    legs:{L:pointed([.13,.14,-.88+move],[.13,.17,-.53+move],.6),R:pointed([-.13,.14,-.88+move],[-.13,.17,-.53+move],.6)},props:[mat(),roller(-.40,0,.09)]};return q;
}
function latFoamRoll(t) {
  const move=.032*Math.sin(2*PI*phase(t,8)/8),q={root:[0,.32,-.20+move],rootRotation:[90,-90,0],spine:[0,0,1],chest:[0,0,1],spineTwist:-90,chestTwist:-90,neck:[0,0,1],head:[0,0,1],neckTwist:-90,headTwist:-90,
    arms:{L:floorArm([.08,.056,.814+move],[.13,.106,.50]),R:floorArm([-.33,.056,.29],[-.27,.24,.17],[-1,0,.3])},
    legs:{L:alignedLeg([-.016,.238,-.26+move],[.02,.110,-.987+move],[-.35,.144,-.51]),R:alignedLeg([-.016,.402,-.26+move],[-.39,.10,-.746],[-.54,.43,-.34])},props:[mat(),roller(.17,0,.085)]};return q;
}
function rollSequence(t,includeLat=true) {
  const stages=[
    {sample:gluteFoamRoll,title:'臀部放松',muscles:'臀肌',highlights:['glutes']},
    {sample:quadricepsFoamRoll,title:'大腿前侧放松',muscles:'股四头肌',highlights:['quads']},
    {sample:calfFoamRoll,title:'小腿放松',muscles:'小腿肌群',highlights:['calves']},
    ...(includeLat?[{sample:latFoamRoll,title:'背阔肌放松',muscles:'背阔肌',highlights:['back']}]:[])];
  const span=10,s=phase(t+1,span*stages.length),i=Math.floor(s/span),local=s-i*span,stage=stages[i];
  const q=stage.sample(Math.max(0,local-1));
  // Changing floor orientations happens while the figure and prop are fully hidden.
  // This avoids physically impossible interpolation between seated, prone and side-lying poses.
  q.opacity=local<.8?smooth(local/.8):local>9.2?smooth((10-local)/.8):1;
  q.highlights=stage.highlights;q.muscles=stage.muscles;q.stage=`${i+1}/${stages.length} · ${stage.title}`;
  return q;
}

export const recoveryMotions={
  catCow:motion(7,'脊柱活动与腹部控制',['abs','back'],'side',catCow),
  hipRotation:motion(9,'髋部旋转活动',['hips','glutes'],'angle',hipRotation),
  hipFlexorStretch:motion(10,'后侧腿髋前方',['hips'],'side',hipFlexorStretch),
  gluteStretch:motion(11,'搭腿侧臀肌',['glutes'],'angle',gluteStretch),
  calfStretch:motion(10,'后侧腿小腿肌群',['calves'],'side',calfStretch),
  chestStretch:motion(10,'扶门框侧胸肌',['chest'],'angle',chestStretch),
  latStretch:motion(10,'背阔肌与肩部活动',['back'],'side',latStretch),
  foamRoll:motion(8,'小腿肌肉放松',['calves'],'angle',calfFoamRoll),
  calfFoamRoll:motion(8,'小腿肌肉放松',['calves'],'angle',calfFoamRoll),
  quadricepsFoamRoll:motion(8,'股四头肌放松',['quads'],'side',quadricepsFoamRoll),
  gluteFoamRoll:motion(7,'臀肌放松',['glutes'],'angle',gluteFoamRoll),
  latFoamRoll:motion(8,'背阔肌放松',['back'],'angle',latFoamRoll),
  lateralChildPose:motion(14,'背阔肌与躯干侧方',['back'],'angle',lateralChildPose),
  threadNeedle:motion(9,'胸椎旋转与肩后侧',['back','shoulders'],'angle',threadNeedle),
  greatestStretch:motion(12,'髋部与胸椎活动',['hips','back'],'angle',greatestStretch),
  crossBodyShoulderStretch:motion(10,'横拉侧肩后方',['shoulders'],'front',crossBodyShoulderStretch),
  thoracicExtension:motion(9,'胸椎活动',['back'],'side',thoracicExtension),
  quadricepsStretch:motion(11,'屈膝侧大腿前方',['quads'],'side',quadricepsStretch),
  hamstringStretch:motion(11,'伸腿侧大腿后方',['hamstrings'],'side',hamstringStretch),
  forearmBicepsStretch:motion(10,'前臂掌侧',['forearms'],'angle',forearmBicepsStretch),
  abdominalStretch:motion(11,'身体前侧与腹部',['abs'],'side',abdominalStretch),
  foamRollSequence:motion(40,'臀部、股四头肌、小腿、背阔肌',['glutes','quads','calves','back'],'angle',t=>rollSequence(t,true)),
  foamRollLowerSequence:motion(30,'臀部、股四头肌、小腿',['glutes','quads','calves'],'angle',t=>rollSequence(t,false))
};
