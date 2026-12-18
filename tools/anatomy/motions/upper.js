// Original, deterministic exercise choreography for the licensed muscle rig.
// Metres, Y up, +Z anterior. Props are authored geometry, never remote assets.
const DEG = Math.PI / 180;
const add = (a, b) => a.map((x, i) => x + b[i]);
const mul = (a, k) => a.map(x => x * k);
const mix = (a, b, t) => a + (b - a) * t;
const blend = (a, b, t) => a.map((x, i) => mix(x, b[i], t));
const up = angle => [0, Math.cos(angle * DEG), Math.sin(angle * DEG)];
const front = angle => [0, -Math.sin(angle * DEG), Math.cos(angle * DEG)];
const rotateX = (v, angle) => [v[0], v[1] * Math.cos(angle * DEG) - v[2] * Math.sin(angle * DEG), v[1] * Math.sin(angle * DEG) + v[2] * Math.cos(angle * DEG)];
const smooth = t => t * t * (3 - 2 * t);
const phase = (s, d) => ((s % d) + d) % d / d;
// Lift 30%, settle 10%, controlled return 50%, reset 10%; zero end velocity.
function rep(s, duration = 5) {
  const p = phase(s, duration);
  if (p < .30) return smooth(p / .30);
  if (p < .40) return 1;
  if (p < .90) return 1 - smooth((p - .40) / .50);
  return 0;
}
const arms = fn => Object.fromEntries([['L', 1], ['R', -1]].map(([side, sign]) => [side, fn(sign, side)]));
const legs = (ankle, pole = [0, .45, .35], foot = [0, 0, 1]) =>
  Object.fromEntries([['L', 1], ['R', -1]].map(([side, sign]) => [side, {
    ankle: [sign * ankle[0], ankle[1], ankle[2]],
    pole: [sign * Math.max(.10, pole[0]), pole[1], pole[2]], foot: [...foot],
  }]));
const arm = (wrist, pole, hand, twist = 0, palm) => ({ wrist, pole, hand, twist, palm });
const unit = v => mul(v, 1 / Math.hypot(...v));
const A = .302207, B = .261903;
const fixedClavicles = pitch => arms(s => rotateX([s * .165, .035, -.029], pitch));
const shoulderAt = (p, sign) => add(p.root, rotateX([sign * .1979, .5069, .0206], p.rootRotation[0]));
const neutral = [0, .933, -.026];
// Author an elbow path explicitly. Use the same elbow as the pole so the IK
// solution cannot flip at the top of a press or across a horizontal fly.
function linkedArm(sh, upper, fore, twist = 0, palm) {
  const e = add(sh, mul(unit(upper), A)), f = unit(fore);
  return arm(add(e, mul(f, B)), e, f, twist, palm);
}
// Press in an oblique plane with the hand stacked over the elbow at the
// bottom and the bell tracking inward as the elbow extends.
function pressArm(sh, sign, angle, elevation, tilt) {
  const v = [sign * Math.sin(angle * DEG), 0, Math.cos(angle * DEG)];
  const a = elevation * DEG, b = tilt * DEG;
  return linkedArm(sh, add(mul(v, Math.cos(a)), [0, Math.sin(a), 0]),
    add(mul(v, Math.sin(b)), [0, Math.cos(b), 0]), 0, [0, 0, 1]);
}
const torso = (root, pitch) => ({ root, rootRotation: [pitch, 0, 0], spine: up(pitch), chest: up(pitch), neck: up(pitch), head: up(pitch) });
const box = (id, size, position, rotation = [0, 0, 0], material = 'graphite') => ({ id, type: 'box', size, position, rotation, material });
const line = (id, from, to, radius = .008, material = 'orange') => ({ id, type: 'line', from, to, radius, material });
const dumbbells = (size = .72, axis = [1, 0, 0]) => ['L', 'R'].map(hand => ({ id: `dumbbell-${hand}`, type: 'dumbbell', hand, size, axis }));
const mat = (z = 0, length = 2.25) => box('floor-mat', [.9, .035, length], [0, .0175, z], [0, 0, 0], 'mat');
const flatBench = (height = .52, z = 0, width = .42, length = 1.25, x = 0) => [
  box('bench-pad', [width, .08, length], [x, height - .04, z]),
  ...[-1, 1].map(s => box(`bench-leg-${s}`, [.10, height - .08, .10], [x, (height - .08) / 2, z + s * length * .33], [0, 0, 0], 'metal')),
];
function slopedBench(root, pitch, length = .86) {
  const center = add(add(root, mul(up(pitch), .355)), mul(front(pitch), -.175));
  return [box('bench-back-pad', [.38, .08, length], center, [pitch + 90, 0, 0]),
    box('bench-head-pad', [.275,.027,.17], add(add(root,mul(up(pitch),.655)),mul(front(pitch),-.122)), [pitch + 90, 0, 0]),
    box('bench-base', [.50, .09, .95], [0, .045, root[2] - .14]),
    line('bench-support', [0, .09, center[2]], add(center, [0, -.05, 0]), .042, 'metal')];
}
const post = (id, x, z, height = 2.2) => box(id, [.075, height, .075], [x, height / 2, z]);
function highAnchor(z = 1.05, y = 2.12) {
  return [post('band-anchor-post', 0, z, y + .12),
    { id: 'band-anchor-ring', type: 'sphere', radius: .04, position: [0, y, z], material: 'metal' }];
}
const barRig = () => [post('bar-post-L', .76, -.04, 2.22), post('bar-post-R', -.76, -.04, 2.22),
  line('pull-up-bar', [-.80, 2.20, -.04], [.80, 2.20, -.04], .019, 'metal'),
  box('bar-base-L', [.32, .06, .70], [.76, .03, -.04]), box('bar-base-R', [.32, .06, .70], [-.76, .03, -.04])];
const entry = (duration, muscles, highlights, view, sample) => ({ duration, muscles, highlights, view, sample });

function benchPress(seconds, pitch) {
  const t = rep(seconds), root = [0, pitch < -90 ? .71 : .61, .03];
  const p = torso(root, pitch);
  p.clavicles = fixedClavicles(pitch);
  p.arms = arms(sign => pressArm(shoulderAt(p, sign), sign, pitch < -90 ? 52 : 57,
    mix(pitch < -90 ? -6 : -17, 79, t), -6 * t));
  p.legs = legs([.20, .075, .48], [.21, .45, .48]);
  p.props = [...slopedBench(root, pitch, .80), ...dumbbells(.78)];
  if (pitch < -90) {
    p.props.push(line('decline-shin-stop', [-.30, .25, .526], [.30, .25, .526], .045, 'graphite'),
      ...[-1, 1].map(side => line('decline-stop-leg'+side, [side*.28,.02,.526], [side*.28,.25,.526], .027, 'metal')));
  } else {
    p.props.push(box('seat', [.40, .075, .30], [0, .411, .17]));
  }
  return p;
}

function hanging(seconds, kind) {
  const t = kind === 'passive' ? .5 - .5 * Math.cos(2 * Math.PI * phase(seconds, 8)) : rep(seconds, kind === 'pull' ? 6 : 5);
  const pull = kind === 'pull' ? t : 0;
  const depression = kind === 'passive' ? 0 : kind === 'pull' ? smooth(Math.min(1, 2.6*t)) : t;
  // Scapular depression initiates the movement. Moving the shoulder girdle
  // behind the bar *before* the face crosses it leaves room for the chin.
  const rise = .028 * depression + .488 * pull + (kind === 'passive' ? .0015*t : 0);
  const shift = .179 * smooth(Math.min(1, 1.65*pull));
  const root = [0, 1.0394 + rise, -.04 - shift];
  const pitch = -8 * pull;
  const p = torso(root, pitch);
  p.neck = p.head = up(pitch * .45);
  p.clavicles = arms(sign => rotateX([sign * .165, mix(.060, .030, depression), -.01], pitch));
  // Keep the knuckles on the bar while allowing the wrist to follow the
  // forearm sideways. The arc starts after the scapular set.
  const tilt = .31 * Math.sin(Math.PI * smooth(Math.min(1, pull * 1.15))) + .13 * pull;
  p.arms = arms(sign => {
    const hand = [-sign*Math.sin(tilt), Math.cos(tilt), 0];
    return arm(add([sign*.255,2.20,-.04],mul(hand,-.072)),
      [sign * mix(.435,.295,pull), 1.58 + .286*pull, -.129+.089*pull], hand, 0, [0,0,1]);
  });
  p.legs = legs([.095, .184 + rise + .013*pull, .03 - shift + .055*pull], [.12, .567 + rise, .22 - shift], [0, -.18, 1]);
  p.props = barRig();
  p.grip = { L: 1, R: 1 };
  return p;
}

function hangingLegRaise(seconds) {
  const t = rep(seconds, 6), pelvisPitch = -8 * t;
  // Keep the shoulder girdle and both closed grips in the same place. The
  // small pelvic curl is compensated at the lumbar origin, not by swinging.
  const root = [0, 1.0385 + .08 * (1 - Math.cos(pelvisPitch * DEG)), -.04 - .08 * Math.sin(pelvisPitch * DEG)];
  const p = torso(root, 0); p.rootRotation = [pelvisPitch, 0, 0];
  p.clavicles = arms(sign => [sign * .165, .060, -.010]);
  p.arms = arms(sign => arm([sign * .255, 2.128, -.04], [sign * .40, 1.48, -.08], [0, 1, 0], 0, [0,0,1]));
  const a = 95 * t * DEG, hip = add(root, rotateX([0, -.06, .016], pelvisPitch));
  const legDirection = [0, -Math.cos(a), Math.sin(a)], kneeFront = [0, Math.sin(a), Math.cos(a)];
  p.legs = Object.fromEntries([['L',1],['R',-1]].map(([side,sign]) => [side, {
    ankle: add(add(hip, [sign * .095, 0, 0]), mul(legDirection, .798)),
    pole: add(add(add(hip, [sign * .095, 0, 0]), mul(legDirection, .38)), mul(kneeFront, .18)),
    foot: [0, Math.sin(a-.22), Math.cos(a-.22)],
  }]));
  p.grip = { L: 1, R: 1 }; p.props = barRig();
  return p;
}

function pushup(seconds, elevated) {
  const t = rep(seconds, 5), surface = elevated ? .53 : .018;
  // Body pivots about fixed forefoot supports. The knees point towards
  // the mat, not upwards, and the elbows move behind the planted palms.
  const toeAngle = (elevated ? 54 : 70) * DEG;
  const ankleY = (elevated ? 0 : surface) + .075*Math.cos(toeAngle) + .191*Math.sin(toeAngle) + .002;
  const ankle = [0, ankleY, -.90], a = elevated ? mix(52, 61.7, t) : mix(75.2, 84.9, t);
  const root = add(ankle, mul(up(a), .863)), p = torso(root, a);
  const handZ = elevated ? .38 : .326;
  p.arms = arms(sign => arm([sign * .278, surface + .028, handZ],
    [sign * .485, surface + .36, handZ-.27], [0, 0, 1], 0, [0,-1,0]));
  p.legs = legs([.105, ankleY, -.90], [.105, -.23, -.35], [0,-Math.sin(toeAngle),Math.cos(toeAngle)]);
  p.props = elevated ? flatBench(surface, .485, .82, .42)
    : [box('floor-mat', [.95, surface, 2.15], [0, surface / 2, -.03], [0,0,0], 'mat')];
  p.grip = { L: 0, R: 0 };
  return p;
}

function crunch(seconds, reverse = false) {
  const t = rep(seconds, 5), root = [0, .168 + (reverse ? .045 * t : 0), .08];
  const p = torso(root, -90);
  p.spine = up(reverse ? -90 : mix(-90, -80, t));
  p.chest = up(reverse ? -90 : mix(-90, -59, t));
  p.neck = p.chest; p.head = p.chest;
  if (reverse) {
    const pelvisAngle = -90 - 12 * t;
    p.rootRotation = [pelvisAngle, 0, 0];
    // Pelvis curls up while shoulder blades and head retain their mat height.
    // Compensate with the lumbar direction, never translating the whole body.
    const sy = (-.045 * t - .08 * Math.cos(pelvisAngle * DEG)) / .23;
    p.spine = [0, sy, -Math.sqrt(1 - sy * sy)];
    p.root[2] -= .08 * (Math.sin(pelvisAngle * DEG) + 1) + .23 * (p.spine[2] + 1);
    // Bent knees above the hips, shins directed toward the feet end of mat.
    // Curl the pelvis a few centimetres; never fling both feet over the head.
    p.legs = legs([.105, .57 + .075 * t, .55 - .11 * t], [.105, .58 + .07 * t, .10 - .10 * t], [0, 1, .28 - .1*t]);
    p.arms = arms(sign => arm([sign * .24, .064, .105], [sign * .40, .075, -.16], [0, 0, 1], 0, [0,-1,0]));
  } else {
    const c = add(add(add(root, mul(p.spine, .31)), mul(p.chest, .10)), mul(front(mix(-90,-59,t)), .216));
    p.arms = arms(sign => arm(add(c, [sign * .186, 0, 0]), add(c, [sign * .40, -.035, .08]), [-sign, .18, -.32], 0, [0,-1,0]));
    p.legs = legs([.16, .11, .53], [.17, .43, .43]);
    p.props = [{ id: 'chest-dumbbell', type: 'dumbbell', hand: 'L', size: .90, axis: [1, 0, 0], offset: [-.1184, -.0122, .0216] }];
  }
  p.props = [mat(0, 2.1), ...(p.props || [])];
  p.grip = reverse ? { L: 0, R: 0 } : { L: .42, R: .42 };
  return p;
}

function wheel(seconds, standing) {
  const t = rep(seconds, 6), angle = standing ? mix(124, 82, t) : mix(65, 84, t);
  let hip, legPose;
  if (standing) {
    // Rotate each rigid foot about a planted toe, then solve back from a
    // fixed hip-to-ankle length. This avoids shooting the knees backwards.
    const a = mix(33, 82, t) * DEG, foot = mix(16, 69, t) * DEG;
    const ankle = [0,.075*Math.cos(foot)+.191*Math.sin(foot)+.002,
      -.27-.191*Math.cos(foot)+.075*Math.sin(foot)];
    hip = add(ankle, [0, .793*Math.cos(a), .793*Math.sin(a)]);
    const knee = add(add(ankle, mul(up(a/DEG), .410)), mul(front(a/DEG), .24));
    legPose = legs([.105, ankle[1], ankle[2]], [.105,knee[1],knee[2]], front(foot/DEG));
  } else {
    const thigh = mix(0, 55, t) * DEG;
    hip = [0, .058 + .38 * Math.cos(thigh), .02 + .38 * Math.sin(thigh)];
    legPose = legs([.091,.168,-.3906], [.087,.058,.02], front(120));
  }
  const root = add(hip, rotateX([0,.06,-.016], angle));
  const p = torso(root, angle); p.clavicles = fixedClavicles(angle);
  // Solve to the axle, not the wrist: knuckles continue along the forearm
  // as the wheel rolls away, instead of pointing straight down at full reach.
  const axleY = .123, shoulder = shoulderAt(p, 1);
  const span = .631, axleZ = shoulder[2] + Math.sqrt(span**2 - (shoulder[1]-axleY)**2 - (.115-shoulder[0])**2);
  p.arms = arms(sign => {
    const sh = shoulderAt(p, sign), axle = [sign*.115, axleY, axleZ];
    const hand = unit(add(axle, mul(sh,-1)));
    return arm(add(axle, mul(hand,-.072)), add(sh, [sign*.047,-.23*hand[2],.23*hand[1]]), hand, 0, [0,-hand[2],hand[1]]);
  });
  p.legs = legPose;
  p.grip = { L: 1, R: 1 };
  p.props = [...(standing ? [] : [mat(-.19, 1.0)]),
    { id: 'ab-wheel', type: 'cylinder', radius: axleY, length: .095, position: [0, axleY, axleZ], rotation: [0, 0, 90], material: 'graphite' },
    { id: 'ab-wheel-rim', type: 'cylinder', radius: .109, length: .098, position: [0, axleY, axleZ], rotation: [0, 0, 90], material: 'orange' },
    { id: 'ab-wheel-core', type: 'cylinder', radius: .084, length: .101, position: [0, axleY, axleZ], rotation: [0, 0, 90], material: 'metal' },
    line('ab-wheel-axle', [ -.176, axleY, axleZ ], [ .176, axleY, axleZ ], .014, 'metal'),
    { id: 'ab-wheel-hub', type: 'cylinder', radius: .045, length: .105, position: [0, axleY, axleZ], rotation: [0, 0, 90], material: 'orange' }];
  return p;
}

export const upperMotions = {
  shoulderPass: entry(7, '肩部活动度', ['shoulders'], 'angle', seconds => {
    const t = rep(seconds, 7), a = mix(-52, 116, t) * DEG;
    const p = torso(neutral, 0); p.clavicles = fixedClavicles(0);
    // Constant pole spacing and a gentle bend; keep the dowel level with
    // the palm normal perpendicular to it as the shoulders rotate.
    p.arms = arms(s => {
      const v = [0, Math.sin(a), Math.cos(a)], n=[0,-Math.cos(a),Math.sin(a)];
      return linkedArm(shoulderAt(p,s), [s*.54, v[1]*.84+.06*n[1], v[2]*.84+.06*n[2]],
        [s*.46, v[1]*.88-.06*n[1], v[2]*.88-.06*n[2]], 0, n);
    });
    p.props = [line('shoulder-dowel', 'gripL', 'gripR', .014, 'metal')];
    p.grip = { L: 1, R: 1 };
    return p;
  }),
  pullApart: entry(5, '后肩 · 上背', ['shoulders', 'back'], 'angle', seconds => {
    const t = rep(seconds), a = mix(13, 77, t) * DEG;
    const p = torso(neutral, 0); p.clavicles = fixedClavicles(0);
    p.arms = arms(s => linkedArm(shoulderAt(p,s),
      [s*Math.sin(a+.105),-.06,Math.cos(a+.105)],
      [s*Math.sin(a-.105),.06,Math.cos(a-.105)], 0, [0,-1,0]));
    p.grip = { L: 1, R: 1 };
    p.props = [line('pull-apart-band', 'gripL', 'gripR', .007)];
    return p;
  }),
  facePull: entry(5, '后肩 · 肩胛周围', ['shoulders', 'back'], 'angle', seconds => {
    const t = rep(seconds);
    return { root: neutral, clavicles: fixedClavicles(0),
      arms: arms(sign => arm([sign * mix(.17, .314, t), mix(1.435, 1.644, t), mix(.545, .097, t)],
        [sign * .565, 1.384, -.055], undefined, 0, [-sign,0,0])),
      grip: { L: 1, R: 1 }, props: [...highAnchor(1.05, 1.60), line('face-pull-left', [0, 1.60, 1.05], 'gripL'), line('face-pull-right', [0, 1.60, 1.05], 'gripR')] };
  }),
  externalRotation: entry(5, '肩外旋肌群', ['shoulders'], 'front', seconds => {
    const t = rep(seconds), a = mix(-25, 55, t) * DEG;
    const p=torso(neutral,0); p.clavicles=fixedClavicles(0);
    p.arms = {
      L: linkedArm(shoulderAt(p,1), [.145,-1,0], [Math.sin(a),0,Math.cos(a)]),
      R: arm([-.327,.897,0], [-.315,1.13,-.29]),
    };
    p.grip = { L: 1, R: 0 };
    p.props = [post('rotation-anchor', -.72, .23, 1.18), line('external-rotation-band', [-.72, 1.14, .23], 'gripL')];
    return p;
  }),
  inclinePress: entry(5, '上胸 · 肩前侧 · 肱三头肌', ['chest', 'shoulders', 'triceps'], 'angle', s => benchPress(s, -60)),
  declinePress: entry(5, '胸部 · 肱三头肌', ['chest', 'triceps'], 'side', s => benchPress(s, -100)),
  shoulderPress: entry(5, '肩部 · 肱三头肌', ['shoulders', 'triceps'], 'angle', seconds => {
    const t = rep(seconds), root = [0, .66, -.05], p = torso(root, -5);
    p.clavicles = fixedClavicles(-5);
    p.arms = arms(sign => pressArm(shoulderAt(p,sign), sign, 63, mix(-20, 78, t), -6*t));
    p.legs = legs([.20, .075, .34], [.23, .47, .36]);
    p.props = [...flatBench(.46, .01, .43, .30), ...slopedBench(root, -5, .79), ...dumbbells(.68)];
    return p;
  }),
  bandFly: entry(5, '胸部', ['chest', 'shoulders'], 'front', seconds => {
    const t = rep(seconds);
    const p=torso([0,.915,-.026],0);
    p.clavicles=fixedClavicles(0);
    // Fixed, slight elbow bend. A spherical sweep, rather than a straight
    // chord passing through the elbow pole, keeps the elbow behind the hand.
    p.arms=arms(s=>{
      const az=mix(71,-12,t)*DEG, down=mix(6,32,t)*DEG;
      const dir=a=>[s*Math.sin(a)*Math.cos(down),-Math.sin(down),Math.cos(a)*Math.cos(down)];
      return linkedArm(shoulderAt(p,s),dir(az+.23),dir(az-.23));
    });
    p.legs = { L: { ankle: [.14, .075, .16], pole: [.14, .46, .30] }, R: { ankle: [-.14, .075, -.15], pole: [-.14, .45, .17] } };
    p.grip = { L: 1, R: 1 };
    p.props = [post('fly-anchor-L', .95, -.18, 2.04), post('fly-anchor-R', -.95, -.18, 2.04),
      line('fly-band-L', [.95, 1.99, -.18], 'gripL'), line('fly-band-R', [-.95, 1.99, -.18], 'gripR')];
    return p;
  }),
  pullUp: entry(6, '背阔肌 · 肱二头肌', ['back', 'biceps'], 'angle', s => hanging(s, 'pull')),
  passiveHang: entry(8, '肩带 · 握力', ['back', 'forearms'], 'front', s => hanging(s, 'passive')),
  scapularPullUp: entry(5, '肩胛稳定肌群', ['back'], 'back', s => hanging(s, 'scapular')),
  hangingLegRaise: entry(6, '腹部 · 髋部 · 悬垂稳定', ['abs', 'hips'], 'angle', hangingLegRaise),
  singleArmRow: entry(5, '背阔肌 · 肱二头肌', ['back', 'biceps'], 'otherAngle', seconds => {
    const t = rep(seconds), pitch = 65, p = torso([0, .893, -.28], pitch);
    p.clavicles = fixedClavicles(pitch);
    // Opposite hand and knee support the torso. The pulling elbow travels
    // towards the hip, forearm hanging nearly perpendicular to the floor.
    const a = mix(6, 89, t) * DEG;
    p.arms = {
      L: arm([.186, .543, .318], [.26, .76, -.15], [0, 0, 1], 0, [0,-1,0]),
      R: linkedArm(shoulderAt(p,-1),[-.20,-Math.cos(a),-Math.sin(a)],[0,-1,.09],0,[1,0,0]),
    };
    p.legs = {
      L: { ankle: [.082, .674, -.938], pole: [.082, .535, -.535], foot: front(120) },
      R: { ankle: [-.222, .075, -.385], pole: [-.245, .43, -.105], foot: [0, 0, 1] },
    };
    p.props = [...flatBench(.515, -.231, .34, 1.525, .08), { id: 'row-dumbbell', type: 'dumbbell', hand: 'R', size: .78, axis: [0, 0, 1] }];
    p.grip = { L: 0, R: 1 };
    return p;
  }),
  chestRow: entry(5, '上背 · 背阔肌 · 肱二头肌', ['back', 'biceps'], 'otherAngle', seconds => {
    const t = rep(seconds), root = [0, .838, -.28], pitch = 50, p = torso(root, pitch);
    p.clavicles = fixedClavicles(pitch);
    p.arms = arms(s => {
      const a = mix(6, 95, t) * DEG;
      return linkedArm(shoulderAt(p,s), [s*(.19+.16*t),-Math.cos(a),-Math.sin(a)],
        [-s*.07,-1,.10], 0, [-s,0,0]);
    });
    p.legs = legs([.22, .075, -.38], [.185, .43, -.18]);
    const pad = add(add(root, mul(up(pitch), .30)), mul(front(pitch), .203));
    p.props = [box('chest-row-pad', [.30, .085, .53], pad, [pitch + 90, 0, 0]),
      box('chest-row-base', [.55, .075, .51], [0, .0375, .14]),
      line('chest-row-upright', [0, .07, pad[2]], add(pad, [0, -.05, 0]), .047, 'metal'), ...dumbbells(.72, [0, 0, 1])];
    return p;
  }),
  straightArm: entry(5, '背阔肌', ['back'], 'side', seconds => {
    const t = rep(seconds), p = torso([0, .91, -.07], 12);
    const a = mix(-40, 79, t) * DEG;
    p.clavicles = fixedClavicles(12);
    p.arms = arms(s => linkedArm(shoulderAt(p,s),[0,-Math.sin(a+.10),Math.cos(a+.10)],
      [0,-Math.sin(a-.10),Math.cos(a-.10)], 0, [0,-Math.cos(a),-Math.sin(a)]));
    p.props = [...highAnchor(1.0, 2.15), line('straight-arm-band-L', [0, 2.15, 1], 'gripL'), line('straight-arm-band-R', [0, 2.15, 1], 'gripR')];
    p.grip = { L: 1, R: 1 };
    return p;
  }),
  reverseFly: entry(5, '后肩 · 上背', ['shoulders', 'back'], 'angle', seconds => {
    const t = rep(seconds), pitch = 55, root = [0, .88, -.16], p = torso(root, pitch);
    p.clavicles = fixedClavicles(pitch);
    const a = mix(4, 83, t) * DEG;
    p.arms = arms(s => linkedArm(shoulderAt(p,s),
      [s*Math.sin(a),-Math.cos(a),-.10],[s*Math.sin(a),-Math.cos(a),.235],0,
      [-s*Math.cos(a),-Math.sin(a),0]));
    p.legs = legs([.15, .075, -.09], [.16, .48, .20]);
    p.props = dumbbells(.55, [0, 0, 1]); return p;
  }),
  pushUp: entry(5, '胸部 · 肱三头肌 · 核心', ['chest', 'triceps', 'abs'], 'angle', seconds => pushup(seconds, true)),
  floorPushUp: entry(5, '胸部 · 肱三头肌 · 核心', ['chest', 'triceps', 'abs'], 'angle', seconds => pushup(seconds, false)),
  kneelingCrunch: entry(5, '腹部', ['abs'], 'side', seconds => {
    const t = rep(seconds), root = [0, .493, -.06], p = torso(root, 0);
    p.spine = up(mix(5, 17, t)); p.chest = up(mix(10, 58, t)); p.neck = p.chest; p.head = p.chest;
    const head = add(add(add(root, [0, .08, 0]), mul(p.spine, .23)), mul(p.chest, .31));
    p.arms = arms(sign => arm(add(head, [sign * .166, .028, .14]), add(head, [sign * .29, -.35, .19]), undefined, 0, [-sign,0,0]));
    p.legs = legs([.11, .168, -.45], [.11, .053, -.040], front(120));
    p.props = [mat(-.12, 1.45), ...highAnchor(.85, 2.1), line('kneeling-band-L', [0, 2.1, .85], 'gripL'), line('kneeling-band-R', [0, 2.1, .85], 'gripR')];
    p.grip = { L: 1, R: 1 };
    return p;
  }),
  weightedCrunch: entry(5, '腹部', ['abs'], 'angle', seconds => crunch(seconds, false)),
  reverseCrunch: entry(5, '腹部', ['abs'], 'side', seconds => crunch(seconds, true)),
  abWheel: entry(6, '腹部 · 肩带', ['abs', 'shoulders'], 'side', seconds => wheel(seconds, false)),
  standingAbWheel: entry(6, '腹部 · 肩带', ['abs', 'shoulders'], 'side', seconds => wheel(seconds, true)),
};
