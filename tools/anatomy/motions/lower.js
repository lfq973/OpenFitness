/* Original lower-body and aerobic motion curves.
 * World: +Y up, +Z forward, +X subject's left. Metres, no skeleton scaling.
 * Copyright source anatomy remains documented by the shared model's CC BY notice.
 * These deterministic pose/prop curves are authored here, not imported motion clips.
 */
const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = x => { const t = clamp(x); return t * t * (3 - 2 * t); };
const unit = (seconds, duration) => ((seconds % duration) + duration) % duration / duration;
const pulse = u => (1 - Math.cos(TAU * u)) / 2;
const vMix = (a, b, t) => a.map((x, i) => mix(x, b[i], t));
const bend = degrees => [0, Math.cos(degrees * Math.PI / 180), Math.sin(degrees * Math.PI / 180)];
// Lower sole hull (Y/Z relative to ankle), measured on the shared 1.8m anatomy
// mesh. Rotating around a fixed-height ankle drove the long forefoot into the
// floor. Lift the ankle just enough for the heel/toe hull to touch the surface.
const soleHull = [[-.074877884,.190780080],[-.075,.142756602],[-.073622658,-.015715727],[-.073321193,-.025335007]];
const ankleOverSurface = (toe, slope = 0) => Math.max(...soleHull.map(([y,z]) => (slope * (z-y*toe)-y-z*toe) / Math.hypot(1,toe)));
const foot = (ankle, pole, direction = [0, 0, 1]) => ({ ankle, pole, foot: direction });
const arm = (wrist, pole, hand = [0, -1, 0], twist = 0) => ({ wrist, pole, hand, twist });
const bell = (side, size = .8) => ({ id: `bell-${side}`, type: 'dumbbell', hand: side, size, axis:[0,0,1] });
const box = (id, size, position, material = 'graphite', rotation = [0, 0, 0]) => ({ id, type: 'box', size, position, material, rotation });
const line = (id, from, to, radius = .012, material = 'metal') => ({ id, type: 'line', from, to, radius, material });
const step = (height, z, depth = .44) => [box('step', [.65, height, depth], [0, height / 2, z]), box('step-tread', [.65, .012, depth], [0, height - .006, z], 'mat')];
// Measured shoulder anchors from the athlete rig for a neutral-height clavicle.
// Torso is two absolute rotations, so the chest's forward offset rotates too.
const shoulders = (root, angle = 0) => {
  const [,c,s] = bend(angle), y = root[1]+.08+c*.4269-s*.0206, z=root[2]+s*.4269+c*.0206;
  return {L:[root[0]+.198,y,z],R:[root[0]-.198,y,z]};
};
const plus = (a,b) => a.map((x,i)=>x+b[i]);
const axial = (a,l) => [0,-l*Math.cos(a*Math.PI/180),l*Math.sin(a*Math.PI/180)];
// Supply the exact elbow as the pole. A forward-pointing generic elbow pole
// put the biceps on the wrong side during the entire backward arm swing.
function swingArm(sh,sign,upper,flex,spread=.025) {
  const elbow=plus(sh,axial(upper,Math.sqrt(.302**2-spread**2)));
  elbow[0]+=sign*spread;
  const wrist=plus(elbow,axial(upper+flex,.261));
  return {wrist,pole:elbow,palm:[-sign,0,0]};
}
function hangingArms(root, angle = 0, back = 0) {
  const s=shoulders(root,angle), out={};
  for (const [side,sign] of [['L',1],['R',-1]]) {
    out[side]=swingArm(s[side],sign, -6-back*90, 16, .054);
  }
  return out;
}
function balanceArms(root, angle = 0) {
  const s=shoulders(root,angle),out={};
  for (const [side,sign] of [['L',1],['R',-1]]) {
    const hand=swingArm(s[side],sign,38,54,.022);
    hand.palm=[0,-1,0];
    out[side]=hand;
  }
  return out;
}
function standingLegs(root, ankleL = [.11, .075, 0], ankleR = [-.11, .075, 0]) {
  return { L: foot(ankleL, [ankleL[0], root[1] - .38, root[2] + .55]), R: foot(ankleR, [ankleR[0], root[1] - .38, root[2] + .55]) };
}
function supportPole(root, freeArm = 'R') {
  const pose = hangingArms(root), sign = freeArm === 'R' ? 1 : -1, supportSide = sign === 1 ? 'L' : 'R';
  pose[supportSide] = {...arm([sign*.432,1.18,.313],[sign*.32,1.01,.05],[sign*.42,.14,1]),palm:[-sign,0,.42]};
  return { arms: pose, grip: { [supportSide]: 1 }, props: [line('balance-pole', [sign*.46,0,.379], [sign*.46,1.65,.379], .018), box('balance-footplate', [.20,.018,.24], [sign*.46,.009,.379])] };
}

// +Z is forward: a PLANTED foot travels front -> back during stance; an AIRBORNE
// foot travels back -> front. This deliberately avoids the earlier backward-run bug.
function gaitFoot(u, sign, { stance, stride, lift, slope = 0, surface = 0 }) {
  const swing = u >= stance;
  let z, height, toe;
  if (!swing) {
    const q = u / stance;
    z = mix(stride, -stride, q);
    const toeOff = smooth((q - .70) / .30);
    toe = mix(.10 * (1 - smooth(q / .3)), -.55, toeOff);
    height = ankleOverSurface(toe+slope,slope);
  } else {
    const q = (u - stance) / (1 - stance);
    z = mix(-stride, stride, smooth(q));
    // Dorsiflex for landing, after clearing the trailing toe.
    toe = -.55 * (1 - smooth(q / .75)) + .10 * smooth((q - .7) / .3);
    if (lift>.15) toe -= .35*Math.sin(Math.PI*q)**2;
    height = ankleOverSurface(toe+slope,slope) + lift * Math.sin(Math.PI * q);
  }
  const x = sign * .086;
  return foot([x, surface + slope * z + height, z], [x, surface + .55, .65], [0, toe + slope, 1]);
}
function gait(seconds, duration, running = false, incline = false, carrying = false) {
  const u = unit(seconds, duration), half = (u * 2) % 1;
  let rootY;
  if (running) {
    // Lowest in mid-stance; a brief higher flight phase between successive contacts.
    rootY = half < .8 ? .898 - .022 * Math.pow(Math.sin(Math.PI * half / .8), 2)
      : .898 + .033 * Math.pow(Math.sin(Math.PI * (half - .8) / .2), 2);
  } else rootY = .902 + .01 * Math.cos(TAU * u * 2);
  const surface = incline ? .10 : 0, slope = incline ? .10 : 0;
  const root = [0, rootY + surface, -.026], trunk = incline ? 7 : running ? 6 : 1;
  const config = { stance: running ? .42 : .62, stride: running ? .225 : .175, lift: running ? .28 : .085, surface, slope };
  const legs = { L: gaitFoot(u, 1, config), R: gaitFoot((u + .5) % 1, -1, config) };
  const s = shoulders(root, trunk), arms = {};
  for (const [side, sign, phase] of [['L', 1, u], ['R', -1, (u + .5) % 1]]) {
    const swing=-Math.cos(TAU*phase), sh=s[side];
    arms[side]=carrying?swingArm(sh,sign,-6+1.3*swing,15,.084)
      : running?swingArm(sh,sign,-18+31*swing,83+7*swing,.04)
      : swingArm(sh,sign,-9+22*swing,24+5*swing,.038);
  }
  const props = carrying ? [bell('L', 1.04), bell('R', 1.04)] : [];
  if (incline) {
    props.push(box('incline-deck', [.78, .09, 1.6], [0, .055, 0], 'graphite', [-Math.atan(slope) * 180 / Math.PI, 0, 0]));
    props.push(line('rail-L', [.355, .165, .63], [.355, 1.25, .63], .018), line('rail-R', [-.355, .165, .63], [-.355, 1.25, .63], .018), line('rail-front', [-.355, 1.25, .63], [.355, 1.25, .63], .018));
    props.push(line('deck-edge-L', [.31, .039, -.68], [.31, .175, .68], .005, 'orange'), line('deck-edge-R', [-.31, .039, -.68], [-.31, .175, .68], .005, 'orange'));
  }
  return { root, spine: bend(trunk), chest: bend(trunk), neck: [0, 1, 0], head: [0, 1, 0], arms, legs, props };
}
function hinge(seconds, single) {
  const p = pulse(unit(seconds, 5)), angle = (single ? 68 : 60) * p;
  const root = [single ? .055 : 0, .933 - (single ? .029 : .052) * p, -.026 - (single ? .114 : .177) * p];
  let legs;
  if (single) {
    const a = 66 * Math.PI / 180 * p, hip = [root[0] - .082, root[1] - .06, root[2] + .016];
    // Keep the trailing leg long. Delay pointing its toes until the heel
    // clears the ground, rather than flexing the knee just to clear the floor.
    const toe=a*smooth((p-.20)/.32);
    legs = {
      L: foot([.135, .075, 0], [.14, .52, .48]),
      R: foot([hip[0], hip[1]-.796*Math.cos(a), hip[2]-.796*Math.sin(a)], [hip[0], hip[1]-.38, hip[2]+.10], [0,-Math.sin(toe),Math.cos(toe)])
    };
  } else legs = standingLegs(root, [.115, .075, 0], [-.115, .075, 0]);
  return { root, spine: bend(angle), chest: bend(angle), neck: bend(angle * .9), head: bend(angle * .85), legs, arms: hangingArms(root, angle, .11 * p-.062), props: [bell('L', .82), bell('R', .82)] };
}
function squat(seconds, duration, depth, split = false, elevated = false, loaded = false) {
  const p = pulse(unit(seconds, duration)), tilt = (split ? 10 : 20) * p;
  const root = split ? [.025, .885 - depth * p, .035 + .015 * p] : [0, .932 - depth * p, -.026 - .065 * p];
  let legs, props = [];
  if (split) {
    legs = {
      L: foot([.12, .075, .32], [.14, .40, .72]),
      // In the rear-foot-elevated variation the instep, not the sole, meets the pad.
      R: elevated ? {...foot([-.10,.425,-.50],[-.1,.22,.06],[0,-.73,-1]),up:[0,-1,.73]}
        : foot([-.10,ankleOverSurface(-1.15),-.35],[-.10,.22,.06],[0,-1.15,1])
    };
    if (elevated) props = step(.367, -.60, .32);
  } else legs = standingLegs(root, [.175, .075, .025], [-.175, .075, .025]);
  if (loaded) props.push(bell('L', .74), bell('R', .74));
  return { root, spine: bend(tilt), chest: bend(tilt), neck: [0, 1, 0], head: [0, 1, 0], legs, arms: loaded ? hangingArms(root, tilt) : balanceArms(root, tilt), props };
}
function stepping(seconds, up) {
  const p = pulse(unit(seconds, up ? 5.5 : 5)), h = up ? .26 : .18;
  let root, legs;
  if (up) {
    root = [.045 * Math.sin(Math.PI * p), mix(.886, 1.184, p), mix(-.07, .315, p)];
    // The trailing foot leaves as the pelvis rises, then clears the front edge
    // before settling on the tread; holding it on the floor would overreach.
    const follow = p;
    legs = {
      L: foot([.11, h + .075, .34], [.12, root[1] - .37, .72]),
      R: foot([-.11,.075 + h*follow + .183*Math.sin(Math.PI*follow),mix(-.28,.30,follow)],[-.11,root[1]-.36,root[2]+.56],[0,-.42*Math.sin(Math.PI*follow),1])
    };
  } else {
    root = [.063, mix(1.083, .855, p), -.022 - .100 * p];
    legs = {
      L: foot([.11, h + .075, -.025], [.12, .52, .52]),
      R: foot([-.12, mix(h+.075, ankleOverSurface(.18), p), mix(.208,.218,p)],[-.12,.52,.56],[0,.18,1])
    };
  }
  const tilt = up ? 5 * (1 - p) : 17 * p;
  return { root, spine: bend(tilt), chest: bend(tilt), neck: [0, 1, 0], head: [0, 1, 0], legs, arms: balanceArms(root, tilt), props: step(h, up ? .375 : -.041, up ? .50 : .435) };
}
function travelFoot(a, b, t, lift = .042) {
  const q = smooth(t), p = vMix(a, b, q);
  p[1] += lift * Math.sin(Math.PI * clamp(t));
  return p;
}
function resistanceWalk(seconds, diagonal) {
  const u = unit(seconds, 7);
  const l0 = [.17, .075, diagonal ? -.16 : 0], r0 = [-.17, .075, diagonal ? -.12 : 0];
  const l1 = [diagonal ? .32 : .44, .075, diagonal ? .17 : 0], r1 = [diagonal ? -.13 : .10, .075, diagonal ? .33 : 0];
  let l = l0.slice(), r = r0.slice();
  if (u < .23) l = travelFoot(l0, l1, u / .23);
  else if (u < .46) { l = l1.slice(); r = travelFoot(r0, r1, (u - .23) / .23); }
  else if (u < .50) { l = l1.slice(); r = r1.slice(); }
  else if (u < .73) { l = l1.slice(); r = travelFoot(r1, r0, (u - .5) / .23); }
  else if (u < .96) l = travelFoot(l1, l0, (u - .73) / .23);
  const root = [(l[0] + r[0]) / 2, .809, (l[2] + r[2]) / 2 - .065];
  const legs={L:foot(l,[l[0]+.015,.46,l[2]+.52]), R:foot(r,[r[0]-.015,.46,r[2]+.52])};
  // The band belongs above the knees. Calculate its anchors from the same
  // two bone geometry rather than translating it with the ankles.
  const anchor=(s,leg)=>{
    const hip=plus(root,[s*.082,-.06,.016]),delta=leg.ankle.map((x,i)=>x-hip[i]);
    const d=Math.hypot(...delta),axis=delta.map(x=>x/d);
    const along=(.380**2-.4254**2+d*d)/(2*d),height=Math.sqrt(Math.max(0,.380**2-along**2));
    const v=leg.pole.map((x,i)=>x-hip[i]),bias=v.reduce((t,x,i)=>t+x*axis[i],0);
    const pole=v.map((x,i)=>x-bias*axis[i]),length=Math.hypot(...pole);
    return hip.map((x,i)=>x+.79*(along*axis[i]+height*pole[i]/length));
  };
  const left=anchor(1,legs.L),right=anchor(-1,legs.R),band=[];
  // A closed rounded loop follows both moving thighs.
  const o=[left,right].flatMap((a,i)=>Array.from({length:7},(_,j)=>{
    const angle=(i===0?-1:1)*Math.PI/2+j*Math.PI/6;
    return plus(a,[.076*Math.cos(angle),.035*Math.sin(angle),.068*Math.sin(angle)]);
  }));
  o.forEach((a,i)=>band.push(line('band-'+i,a,o[(i+1)%o.length],.012,'orange')));
  return {root,spine:bend(11),chest:bend(11),neck:[0,1,0],head:[0,1,0],legs,arms:balanceArms(root,11),props:band};
}
function calves(seconds, bilateral) {
  const p = pulse(unit(seconds, 3.8)), rise = ankleOverSurface(-.60*p)-.075;
  // Rotate about a planted forefoot. The ankle moves forward as the heel rises.
  const z=.19078-(.19078-.074878*.60*p)/Math.hypot(1,.60*p);
  const root = [bilateral ? 0 : .045, .927 + rise, -.026+z];
  const support = supportPole(root);
  const legs = bilateral
    ? { L: foot([.12, .075 + rise, z], [.12, .55, .45], [0, -.60 * p, 1]), R: foot([-.12, .075 + rise, z], [-.12, .55, .45], [0, -.60 * p, 1]) }
    : { L: foot([.13, .075 + rise, z], [.13, .55, .45], [0, -.60 * p, 1]), R: foot([-.11, .30 + rise, -.13+z], [-.1, .54, .35], [0, -.60, 1]) };
  return { root, legs, arms: bilateral ? hangingArms(root) : support.arms, grip: bilateral ? {} : support.grip, props: bilateral ? [] : support.props };
}
function freestyle(seconds) {
  const u = unit(seconds, 3.2), root = [0, .82 + .008 * Math.sin(TAU * u * 2), -.05], arms = {}, legs = {};
  for (const [side, sign, phase] of [['L', 1, u], ['R', -1, (u + .5) % 1]]) {
    const theta = TAU * phase, recovery = Math.max(0, -Math.sin(theta));
    // Reaching / pulling / bent-elbow recovery in the shoulder's longitudinal
    // plane. Both segment angles run continuously through the stroke.
    const x=.045+.188*recovery, upper=theta+.28;
    const elbow=[sign*(.198+x), root[1]-.021-.30*Math.sin(upper)*Math.sqrt(1-(x/.302)**2), .457+.30*Math.cos(upper)*Math.sqrt(1-(x/.302)**2)];
    const fore=theta-.28-1.0*Math.sin(theta)**2;
    const wrist=plus(elbow,[0,-.26*Math.sin(fore),.26*Math.cos(fore)]);
    arms[side]={wrist,pole:elbow,palm:[-sign,.5*Math.cos(fore),-.5*Math.sin(fore)]};
    const kick = Math.sin(TAU * (u * 3 + (sign > 0 ? 0 : .5)));
    legs[side] = {...foot([sign*.09,.81+.065*kick,-.899+.005*(1-kick*kick)],[sign*.10,.67,-.40],[0,-.54-.10*kick,-1]),up:[0,-1,.5]};
  }
  return { root, rootRotation: [90, 0, 0], spine: [0, 0, 1], chest: [0, 0, 1], neck: [0, -.06, 1], head: [0, -.10, 1], arms, legs,
    props: [{...box('pool-plane', [1.2, .012, 2.45], [0, .785, .05], 'blue'), opacity:.27},
      line('lane-left', [.63, .79, -1.2], [.63, .79, 1.3], .008, 'blue'),
      line('lane-right', [-.63, .79, -1.2], [-.63, .79, 1.3], .008, 'blue')] };
}
function wallBall(seconds) {
  const u = unit(seconds, 6), down = u < .22 ? smooth(u / .22) : u < .44 ? 1 - smooth((u - .22) / .22) : 0;
  const extension = smooth((u - .27) / .21) * (1 - smooth((u - .66) / .17));
  const heel = ankleOverSurface(-.28*extension)-.075;
  const root = [0, .928 - .29 * down + .02 * extension, -.026 - .085 * down], tilt = 18 * down;
  const chestBall = [0,root[1]+.408,.255],released = [0,2.024,.25], target = [0, 2.30, 1.18];
  const handsCenter = vMix(chestBall,released,extension);handsCenter[2]+=.175*Math.sin(Math.PI*extension);
  let ball = handsCenter.slice();
  if (u >= .48 && u < .64) { const q = (u - .48) / .16; ball = vMix(released, target, q); ball[1] += .06 * Math.sin(Math.PI * q); }
  else if (u >= .64 && u < .84) { const q = (u - .64) / .20; ball = [0, mix(target[1], chestBall[1], q * q), mix(target[2], chestBall[2], q)]; }
  const arms = {};
  for (const [side,sign] of [['L',1],['R',-1]]) {
    const wrist=plus(handsCenter,[sign*.12,-.054,-.042]);
    const pole=[sign*.33,root[1]+.18+.53*extension,.03+.42*extension];
    arms[side]={wrist,pole,hand:[-.12*sign,.73,.58],palm:[-sign,0,0]};
  }
  return { root, spine: bend(tilt), chest: bend(tilt), neck: [0, 1, 0], head: [0, 1, 0], arms,
    legs: { L: foot([.18, .075 + heel, .02], [.20, .5, .57], [0, -.28 * extension, 1]), R: foot([-.18, .075 + heel, .02], [-.20, .5, .57], [0, -.28 * extension, 1]) },
    props: [box('wall', [1.0, 2.39, .055], [0, 1.195, 1.325]), box('target', [.34, .25, .014], [0, 2.30, 1.29], 'orange'), { id: 'wall-ball', type: 'sphere', radius: .108, position: ball, material: 'orange' }] };
}
function ankleCircles(seconds) {
  const u = unit(seconds, 5), theta = TAU * u, root = [0, .55, -.20];
  return { root, arms: { L: arm([.15, .59, .10], [.3, .78, -.03], [0, -.1, 1]), R: arm([-.15, .59, .10], [-.3, .78, -.03], [0, -.1, 1]) },
    legs: { L: foot([.14, .235, .43], [.14, .55, .47], [.24 * Math.cos(theta), .68+.21*Math.sin(theta), 1]), R: foot([-.11, .075, .22], [-.11, .50, .31]) }, props: [box('seat', [.55, .075, .43], [0, .4225, -.19]), box('seat-base', [.44, .385, .35], [0, .1925, -.19])] };
}
function singleBalance(seconds) {
  const u = unit(seconds, 6), root = [.05 + .008 * Math.sin(TAU * u), .922, -.026 + .006 * Math.cos(TAU * u)];
  const support = supportPole(root);
  return { root, arms: support.arms, grip: support.grip, legs: { L: foot([.13, .075, 0], [.13, .52, .50]), R: foot([-.105, .32, .10], [-.11, .66, .52], [0, -.12, 1]) }, props: support.props };
}
function hipOpener(seconds) {
  const u = unit(seconds, 7);
  const lift = u < .2 ? smooth(u / .2) : u < .78 ? 1 : 1 - smooth((u - .78) / .22);
  const opening = u < .2 ? 0 : u < .46 ? smooth((u - .2) / .26) : u < .55 ? 1 : u < .78 ? 1 - smooth((u - .55) / .23) : 0;
  const root = [.05, .924, -.026], support = supportPole(root);
  return { root, arms: support.arms, grip: support.grip, legs: { L: foot([.13, .075, 0], [.13, .55, .47]),
    R: foot([-.11 - .20 * opening, .075 + .26 * lift, .03 + .065 * lift * (1 - opening)], [-.11 - .48 * opening, .66, .49 - .43 * opening], [-.9*opening, -.14 * lift, 1-.5*opening]) }, props: support.props };
}
function resting(seconds) {
  const u = unit(seconds, 5), root = [0, .928 + .002 * Math.sin(TAU * u), -.026];
  return { root, arms: hangingArms(root), legs: standingLegs(root), chest: [0, 1, .005 * Math.sin(TAU * u)], props: [] };
}

export const lowerMotions = {
  run: { duration: 1.1, muscles: '下肢与心肺 · 向前跑', highlights: ['quads', 'hamstrings', 'calves'], view: 'side', sample: t => gait(t, 1.1, true) },
  walk: { duration: 1.8, muscles: '下肢 · 交替迈步', highlights: ['glutes', 'calves'], view: 'side', sample: t => gait(t, 1.8) },
  inclineWalk: { duration: 2.2, muscles: '臀腿与小腿 · 坡度走', highlights: ['glutes', 'hamstrings', 'calves'], view: 'side', sample: t => gait(t, 2.2, false, true) },
  swim: { duration: 3.2, muscles: '背肩与核心 · 自由泳', highlights: ['back', 'shoulders', 'abs'], view: 'side', sample: freestyle },
  singleLegRDL: { duration: 5, muscles: '臀肌与腘绳肌 · 单腿髋折叠', highlights: ['glutes', 'hamstrings'], view: 'side', sample: t => hinge(t, true) },
  rdl: { duration: 5, muscles: '臀肌与腘绳肌 · 髋折叠', highlights: ['glutes', 'hamstrings'], view: 'side', sample: t => hinge(t, false) },
  stepDown: { duration: 5, muscles: '股四头与臀肌 · 支撑腿控制下放', highlights: ['quads', 'glutes'], view: 'side', sample: t => stepping(t, false) },
  stepUp: { duration: 5.5, muscles: '股四头与臀肌 · 踩凳站起', highlights: ['quads', 'glutes'], view: 'side', sample: t => stepping(t, true) },
  monsterWalk: { duration: 7, muscles: '髋外展与臀肌 · 屈膝斜向迈步', highlights: ['glutes', 'hips'], view: 'front', sample: t => resistanceWalk(t, true) },
  calfRaise: { duration: 3.8, muscles: '小腿 · 单腿提踵', highlights: ['calves'], view: 'side', sample: t => calves(t, false) },
  splitSquat: { duration: 4.8, muscles: '股四头与臀肌 · 保加利亚分腿蹲', highlights: ['quads', 'glutes'], view: 'side', sample: t => squat(t, 4.8, .22, true, true, true) },
  wallBall: { duration: 6, muscles: '臀腿、肩与核心 · 深蹲抛接球', highlights: ['quads', 'glutes', 'shoulders', 'abs'], view: 'side', sample: wallBall },
  farmerWalk: { duration: 2.0, muscles: '握力、核心与下肢 · 农夫行走', highlights: ['forearms', 'abs', 'glutes'], view: 'angle', sample: t => gait(t, 2, false, false, true) },
  ankleCircles: { duration: 5, muscles: '踝关节活动 · 坐姿抬脚绕环', highlights: ['calves'], view: 'angle', sample: ankleCircles },
  singleLegBalance: { duration: 6, muscles: '足踝与髋稳定 · 单腿轻扶站立', highlights: ['calves', 'glutes', 'hips'], view: 'front', sample: singleBalance },
  bandLateralWalk: { duration: 7, muscles: '臀肌与髋外展 · 屈膝侧向迈步', highlights: ['glutes', 'hips'], view: 'front', sample: t => resistanceWalk(t, false) },
  halfSquat: { duration: 4.6, muscles: '股四头与臀肌 · 空手半蹲', highlights: ['quads', 'glutes'], view: 'side', sample: t => squat(t, 4.6, .12) },
  bodyweightSplitSquat: { duration: 4.8, muscles: '股四头与臀肌 · 前后站稳升降', highlights: ['quads', 'glutes'], view: 'side', sample: t => squat(t, 4.8, .20, true) },
  hipOpener: { duration: 7, muscles: '髋关节活动 · 抬膝向外开合', highlights: ['hips', 'glutes'], view: 'front', sample: hipOpener },
  bilateralCalfRaise: { duration: 3.8, muscles: '小腿 · 双腿提踵', highlights: ['calves'], view: 'side', sample: t => calves(t, true) },
  rest: { duration: 5, muscles: '休息与调整呼吸', highlights: [], view: 'angle', sample: resting }
};
