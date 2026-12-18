// Original beginner exercise trajectories. Coordinates: metres, Y up, +Z front.
import {added,strengthPose} from './strength.js';
export const IDs=['walk','brisk','wallSlide','sitStand','rowBare','wallPush','bridge','heelSlide','chestStretch','hipStretch','squat','row','wallPlus','march','hinge','splitSquat','quadSlide','openBook','breathing',...Object.keys(added)];
const ease=x=>x*x*(3-2*x), mix=(a,b,t)=>a+(b-a)*t;
export const rep=p=>p<.4?ease(p/.4):p<.5?1:p<.95?1-ease((p-.5)/.45):0;
const titles=['轻松走','稍快走','靠墙滑手','坐凳起立','胸托空手划船','墙面俯卧撑','仰卧臀桥','仰卧脚跟滑动','门框胸肌拉伸','扶墙髋前侧拉伸','坐凳深蹲','胸托哑铃划船','墙面俯卧撑加前推','仰卧交替抬脚','靠墙屈髋','扶墙分腿浅蹲','四点跪姿滑腿','侧卧开书式','仰卧呼吸'];
export const catalog=Object.fromEntries(IDs.map((id,i)=>[id,added[id]?{id,...added[id]}:{id,title:titles[i],duration:['walk','brisk'].includes(id)?(id==='brisk'?1.4:2):['breathing','chestStretch','hipStretch','openBook'].includes(id)?8:5,view:id==='openBook'?'overhead':['bridge','heelSlide','march','quadSlide','breathing'].includes(id)?'side':'angle',muscles:({walk:['Calves','Quadriceps'],brisk:['Calves','Glutes'],wallSlide:['Shoulders','Back'],sitStand:['Quadriceps','Glutes'],rowBare:['Back','Arms'],wallPush:['Chest','Arms'],bridge:['Glutes','Hamstrings'],heelSlide:['Core'],chestStretch:['Chest'],hipStretch:['Leggings'],squat:['Quadriceps','Glutes'],row:['Back','Arms'],wallPlus:['Chest','Shoulders'],march:['Core'],hinge:['Glutes','Hamstrings'],splitSquat:['Quadriceps','Glutes'],quadSlide:['Core','Glutes'],openBook:['Back','Chest'],breathing:['Core']})[id]}]));
export function sample(id,p){
 p=((p%1)+1)%1;const t=rep(p),s=Math.sin(2*Math.PI*p),c=Math.cos(2*Math.PI*p);
 if(added[id])return {...strengthPose(id,p,t),camera:added[id].view};
 const a={root:[0,.902,0],pitch:0,yaw:0,feet:[[.172,.095,.034],[-.172,.095,.034]],hands:[[.23,.93,.04],[-.23,.93,.04]],poles:[[.55,1.1,-.1],[-.55,1.1,-.1]],kneePole:[0,.5,1],props:[],handDir:null,camera:catalog[id]?.view||'angle'};
 if(id==='walk'||id==='brisk'){
  const amp=id==='brisk'?.22:.15;
  a.root[1]-=id==='brisk'?.04:.015;a.root[1]+=.005*Math.cos(4*Math.PI*p);
  a.feet=a.feet.map((f,i)=>{const phase=2*Math.PI*p+i*Math.PI;return [f[0]*.75,.095+.045*Math.max(0,Math.cos(phase)),.034+amp*Math.sin(phase)]});
  a.hands=a.hands.map((h,i)=>[h[0],.94,.04-(i? -s:s)*amp*.7]);
  a.poles=[[.20,1.05,-.35],[-.20,1.05,-.35]];a.pitch=id==='brisk'?.055:.025;
 }
 if(id==='sitStand'||id==='squat'){
  a.root=[0,mix(.89,.605,t),mix(.04,-.22,t)];a.pitch=mix(.02,.32,t);a.feet=[[.18,.095,.15],[-.18,.095,.15]];
  a.hands=id==='squat'?[[.13,1.10-.32*t,.27],[-.13,1.10-.32*t,.27]]:[[.17,.93-.15*t,.20],[-.17,.93-.15*t,.20]];
  a.props=[{type:'chair',at:[0,0,-.25]}];
 }
 if(id==='wallSlide'){
  a.root[2]=-.055;a.feet.forEach(f=>f[2]=-.09);a.hands=[[.19,mix(1.49,1.70,t),.23],[-.19,mix(1.49,1.70,t),.23]];a.poles=[[.20,1.30,.6],[-.20,1.30,.6]];a.handDir=[0,1,0];a.props=[{type:'wall',z:.26}];
 }
 if(id==='row'||id==='rowBare'){
  a.root=[0,.85,-.27];a.pitch=.70;a.feet=[[.22,.095,-.33],[-.22,.095,-.33]];
  a.hands=[[.22,mix(.79,1.0,t),mix(.17,.03,t)],[-.22,mix(.79,1.0,t),mix(.17,.03,t)]];
  a.poles=[[.27,1.08,-.18],[-.27,1.08,-.18]];a.props=[{type:'bench'}];a.grip=id==='row';if(a.grip)a.props.push({type:'dumbbells'});
 }
 if(id==='wallPush'||id==='wallPlus'){
  let u=t;if(id==='wallPlus'){u=p<.67?rep(p/.67):0;a.protract=p>.67?Math.sin(Math.PI*(p-.67)/.33)*.025:0;}
  a.root=[0,mix(.845,.79,u),mix(.11,.25,u)];a.pitch=mix(.10,.17,u);a.feet=[[.16,.095,-.10],[-.16,.095,-.10]];
  a.hands=[[.20,1.27,.60],[-.20,1.27,.60]];a.poles=[[.46,1.1,.37],[-.46,1.1,.37]];a.handDir=[0,1,0];a.props=[{type:'wall',z:.63}];
 }
 if(['bridge','heelSlide','march','breathing'].includes(id)){
  a.root=[0,.17,0];a.pitch=-Math.PI/2;a.feet=[[.17,.095,.64],[-.17,.095,.64]];
  a.hands=[[.29,.06,-.33],[-.29,.06,-.33]];a.poles=[[.40,.15,-.39],[-.40,.15,-.39]];a.handDir=[0,0,1];a.kneePole=[0,1,0];a.props=[{type:'mat'}];
  if(id==='bridge'){const lift=.18*t,ang=Math.asin(lift/.46);a.root=[0,.17+lift,.46*(Math.cos(ang)-1)];a.pitch=-Math.PI/2-ang;a.feet.forEach(f=>f[2]=.56);}
  if(id==='heelSlide'){a.feet.forEach(f=>f[2]=.55);const i=p<.5?0:1,u=rep((p*2)%1);a.feet[i][2]=mix(.55,.79,u);}
  if(id==='march'){const i=p<.5?0:1,u=rep((p*2)%1);a.feet[i][1]+=.13*u;a.feet[i][2]-=.07*u;}
  if(id==='breathing'){a.breath=.5-.5*c;a.hands=[[.12,.285,-.12],[-.12,.285,-.12]];a.handDir=[-.6,0,.3];}
 }
 if(id==='chestStretch'){
  a.root=[0,.88,-.015];a.yaw=-.08-.17*t;a.feet=[[.14,.095,.17],[-.14,.095,-.15]];
  a.hands=[[.31,1.51,.16],[-.23,.92,.04]];a.poles=[[.38,1.24,.13],[-.40,1.1,-.05]];a.handDirs=[[0,1,0],[0,-1,0]];a.props=[{type:'door'}];
 }
 if(id==='hipStretch'||id==='splitSquat'){
  a.root=[0,id==='hipStretch'?.79+.012*t:mix(.79,.66,t),id==='hipStretch'?.025+.035*t:0];a.pitch=.035;
  a.feet=[[.14,.095,.31],[-.14,.115,-.36]];a.footPitch=[0,.18];a.hands=[[.395,1.20,.04],[-.20,a.root[1]+.03,.08]];a.handDirs=[[0,1,0],[0,-1,0]];
  a.poles=[[.35,.85,.02],[-.4,1.02,-.05]];a.props=[{type:'sideWall',x:.43}];
 }
 if(id==='hinge'){
  a.root=[0,mix(.89,.82,t),mix(-.04,-.27,t)];a.pitch=.65*t;a.feet=[[.17,.095,.065],[-.17,.095,.065]];
  a.hands=[[.15,a.root[1]+.04,a.root[2]+.12],[-.15,a.root[1]+.04,a.root[2]+.12]];a.props=[{type:'wall',z:-.40}];
 }
 if(id==='quadSlide'){
  a.root=[0,.49,-.14];a.pitch=Math.PI/2;a.feet=[[.16,.075,-.54],[-.16,.075,-.54]];
  const i=p<.5?0:1;a.feet[i][2]-=.26*rep((p*2)%1);
  a.hands=[[.19,.045,.46],[-.19,.045,.46]];a.poles=[[.30,.24,.41],[-.30,.24,.41]];a.handDir=[0,0,1];a.kneePole=[0,-1,.3];a.props=[{type:'mat'}];
 }
 if(id==='openBook'){
  a.root=[0,.22,.0];a.sideLying=true;a.feet=[[-.24,.17,.47],[-.24,.07,.47]];a.kneePole=[-1,0,0];
  const theta=Math.PI*t;a.hands=[[mix(-.37,.63,t),.11+.55*Math.sin(theta),-.45],[-.45,.075,-.45]];a.handDirs=[[-Math.cos(theta),Math.sin(theta),0],[-1,0,0]];
  a.poles=[[-.1,.52,-.54],[-.28,.10,-.47]];a.handDir=[-1,0,0];a.twist=.70*t;a.props=[{type:'mat'},{type:'pillow',at:[0,.055,-.71]}];
 }
 return a;
}
