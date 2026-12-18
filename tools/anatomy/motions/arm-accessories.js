// Shared-mesh arm work. World coordinates are metres, +Y up, +Z anterior.
// s=+1 denotes the athlete's left. Hand targets come from the elbow arc,
// keeping a neutral wrist on the hammer handle and a soft elbow on raises.
const rad = degrees => degrees * Math.PI / 180;
const shift = (a, d, k = 1) => a.map((v, i) => v + d[i]*k);
const unit = a => a.map(v => v / Math.hypot(...a));
const pair = f => ({ L:f(1), R:f(-1) });
const smooth = p => p*p*(3-2*p);
function rep(seconds) {
  const p = (seconds % 5)/5;
  return p < .3 ? smooth(p/.3) : p < .4 ? 1 : p < .9 ? smooth((.9-p)/.5) : 0;
}
function armWork(mode, seconds) {
  const lift = rep(seconds);
  const lean = mode === 'leanAway';
  const roll = rad(lean ? 10 : 0);
  const sn = Math.sin(roll), cs = Math.cos(roll);
  const turn = ([x,y,z]) => [x*cs+y*sn,y*cs-x*sn,z];
  const axis = turn([0,1,0]);
  const root = lean ? [.137,.907,-.026] : [0,.933,-.026];
  const bells = [];
  const arms = pair(s => {
    const shoulder = shift(root, turn([s*.1979,.5069,.0206]));
    if (lean && s<0) {
      // The right fist closes on the pole; offset the wrist by palm length.
      const hand = unit([-.93,.25,.26]);
      const wrist = shift([-.49,1.44,.09],hand,-.072);
      return {wrist, pole:[-.30,1.13,-.22], hand, palm:[0,0,1]};
    }
    const hand = s>0 ? 'L' : 'R';
    if (mode === 'hammerCurl') {
      const a = rad(11 + 110*lift);
      const pole = shift(shoulder,unit([s*.13,-1,.005]),.302207);
      const f = [0,-Math.cos(a),Math.sin(a)];
      bells.push({id:'weight-'+hand,type:'dumbbell',hand,size:.68,axis:[0,Math.sin(a),Math.cos(a)]});
      return {wrist:shift(pole,f,.261903),pole,hand:f,palm:[-s,0,0]};
    }
    // Upper arm follows the scapular plane. The forearm tilts slightly
    // forward. Both shafts run perpendicular to the forearms throughout.
    const a = rad(7+(lean?9:0)+(76-(lean?9:0))*lift);
    const forward = rad(10);
    const upper = [s*Math.sin(a)*Math.cos(forward),-Math.cos(a),Math.sin(a)*Math.sin(forward)];
    const pole = shift(shoulder, turn(upper), .302207);
    const f = unit(shift(upper,[0,0,.256]));
    const palm = unit([-s*Math.cos(a),-Math.sin(a)*Math.cos(forward),0]);
    const shaft = unit([-f[2]*palm[1],f[2]*palm[0],f[0]*palm[1]-f[1]*palm[0]]);
    bells.push({id:'weight-'+hand,type:'dumbbell',hand,size:.59,axis:turn(shaft)});
    return {wrist:shift(pole,turn(f),.261903),pole,hand:turn(f),palm:turn(palm)};
  });
  if (lean) {
    bells.push({id:'pole',type:'line',from:[-.49,.04,.09],to:[-.49,1.90,.09],radius:.021,material:'metal'});
    bells.push({id:'foot',type:'box',position:[-.49,.026,.09],size:[.32,.052,.4],material:'graphite'});
  }
  return {
    root,rootRotation:[0,0,lean?-10:0],spine:axis,chest:axis,neck:axis,head:axis,
    clavicles:pair(s=>turn([s*.165,.035,-.029])),
    legs:pair(s=>({ankle:[s*(lean?.09:.14),.075,0],pole:[s*.12,.42,.47],foot:[0,0,1]})),
    arms,props:bells,grip:{L:1,R:1}
  };
}
const movement = (id,muscles,highlights,view) => ({duration:5,muscles,highlights,view,sample:t=>armWork(id,t)});
export const additions = {
  lateralRaise:movement('lateralRaise','肩部 · 三角肌中束',['shoulders'],'front'),
  leanAway:movement('leanAway','肩部 · 三角肌中束',['shoulders'],'front'),
  hammerCurl:movement('hammerCurl','肱肌 · 肱桡肌',['biceps','forearms'],'angle'),
};
