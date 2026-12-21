// Original gym-machine choreography for the shared muscle rig.
// World coordinates are metres, +Y up, +Z anterior. Props are procedural;
// no external assets or fetched animation clips are used.
const DEG = Math.PI / 180;
const add = (a, b) => a.map((x, i) => x + b[i]);
const sub = (a, b) => a.map((x, i) => x - b[i]);
const mul = (a, k) => a.map(x => x * k);
const mix = (a, b, t) => a + (b - a) * t;
const vMix = (a, b, t) => a.map((x, i) => mix(x, b[i], t));
const dot = (a, b) => a.reduce((n, x, i) => n + x * b[i], 0);
const unit = v => mul(v, 1 / Math.hypot(...v));
const up = angle => [0, Math.cos(angle * DEG), Math.sin(angle * DEG)];
const front = angle => [0, -Math.sin(angle * DEG), Math.cos(angle * DEG)];
const rotateX = (v, angle) => [v[0], v[1] * Math.cos(angle * DEG) - v[2] * Math.sin(angle * DEG), v[1] * Math.sin(angle * DEG) + v[2] * Math.cos(angle * DEG)];
const smooth = t => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };
const phase = (s, d) => ((s % d) + d) % d / d;
// Lift 30%, settle 10%, controlled return 50%, reset 10%; zero end velocity.
function rep(s, duration = 5) {
  const p = phase(s, duration);
  return p < .3 ? smooth(p / .3) : p < .4 ? 1 : p < .9 ? 1 - smooth((p - .4) / .5) : 0;
}
const pair = fn => Object.fromEntries([['L', 1], ['R', -1]].map(([side, sign]) => [side, fn(sign, side)]));
const arm = (wrist, pole, hand, twist = 0, palm) => ({ wrist, pole, hand, twist, palm });
const torso = (root, pitch) => ({ root, rootRotation: [pitch, 0, 0], spine: up(pitch), chest: up(pitch), neck: up(pitch), head: up(pitch) });
const A = .302207, B = .261903, THIGH = .380013, SHIN = .425410;
const neutral = [0, .933, -.026];
const fixedClavicles = pitch => pair(s => rotateX([s * .165, .035, -.029], pitch));
const shoulderAt = (p, sign) => add(p.root, rotateX([sign * .1979, .5069, .0206], p.rootRotation[0]));
const hipAt = (p, sign) => add(p.root, rotateX([sign * .082, -.06, .016], p.rootRotation[0]));
const box = (id, size, position, rotation = [0, 0, 0], material = 'graphite') => ({ id, type: 'box', size, position, rotation, material });
const line = (id, from, to, radius = .012, material = 'metal') => ({ id, type: 'line', from, to, radius, material });
const cylinder = (id, radius, length, position, rotation = [0, 0, 0], material = 'graphite') => ({ id, type: 'cylinder', radius, length, position, rotation, material });
const sphere = (id, radius, position, material = 'metal') => ({ id, type: 'sphere', radius, position, material });
const dumbbells = (size = .7, axis = [1, 0, 0]) => ['L', 'R'].map(hand => ({ id: `dumbbell-${hand}`, type: 'dumbbell', hand, size, axis }));
// Same two-bone triangle as the rig so computed joints match the IK result.
function solve(start, target, hint, a, b) {
  const delta = sub(target, start), raw = Math.hypot(...delta);
  const dist = Math.max(Math.abs(a - b) + .0006, Math.min(a + b - .0006, raw));
  const fwd = raw > 1e-6 ? mul(delta, 1 / raw) : [0, -1, 0];
  const end = add(start, mul(fwd, dist));
  let axis = sub(hint, start);
  axis = sub(axis, mul(fwd, dot(axis, fwd)));
  if (Math.hypot(...axis) < 1e-6) axis = [0, 0, 1];
  axis = unit(axis);
  const along = (a * a - b * b + dist * dist) / (2 * dist), height = Math.sqrt(Math.max(0, a * a - along * along));
  return { joint: add(add(start, mul(fwd, along)), mul(axis, height)), end };
}
function reachArm(p, sign, target, hint, hand, twist = 0, palm) {
  const sol = solve(shoulderAt(p, sign), target, hint, A, B);
  return arm(sol.end, sol.joint, hand, twist, palm);
}
// Place the hand bone head so the closed grip lands on `grip` while the hand
// continues the forearm direction (keeps wrists neutral through bar paths).
function gripArm(shoulder, grip, hint, twist = 0) {
  let distal = [0, 0, 1], sol;
  for (let k = 0; k < 5; k++) {
    const wrist = add(grip, mul(distal, -.072));
    sol = solve(shoulder, wrist, hint, A, B);
    distal = unit(sub(sol.end, sol.joint));
  }
  return arm(sol.end, sol.joint, distal, twist);
}
function reachLeg(p, sign, ankle, hint, foot = [0, 0, 1]) {
  const sol = solve(hipAt(p, sign), ankle, hint, THIGH, SHIN);
  return { leg: { ankle: sol.end, pole: sol.joint, foot }, knee: sol.joint };
}
const flatBenchPieces = () => [
  box('flat-bench-pad', [.38, .08, .705], [0, .440, -.4825]),
  box('flat-seat-pad', [.38, .067, .423], [0, .4335, .0835]),
  box('flat-head-pad', [.275, .025, .17], [0, .4925, -.625]),
  ...[-1, 1].map(s => box('bench-leg-' + s, [.12, .4, .12], [0, .20, -.27 + s * .39])),
];
const cableTower = prefix => [
  box(prefix + '-column', [.17, 2.06, .13], [0, 1.03, .82]),
  box(prefix + '-base', [.70, .06, .60], [0, .03, .74]),
  box(prefix + '-stack', [.28, .92, .10], [0, .50, .74]),
  box(prefix + '-top', [.26, .07, .16], [0, 1.98, .78], [0, 0, 0], 'metal'),
  cylinder(prefix + '-pulley', .06, .04, [0, 1.96, .66], [90, 0, 0], 'metal'),
];
const pulldownSeat = () => [
  box('seat-pad', [.44, .075, .42], [0, .4825, -.08]),
  box('seat-base', [.50, .06, .46], [0, .03, -.08]),
  box('seat-column', [.10, .42, .10], [0, .225, -.08], [0, 0, 0], 'metal'),
  box('thigh-pad', [.48, .07, .26], [0, .70, .24]),
  line('thigh-pad-arm', [0, .70, .37], [0, 1.05, .78], .026, 'metal'),
];

function ogBarbellBench(seconds) {
  const t = rep(seconds);
  const p = torso([0, .61, .03], -90);
  p.clavicles = fixedClavicles(-90);
  const bar = [0, mix(.745, 1.20, t), mix(-.25, -.36, t)];
  p.arms = pair(sign => {
    const grip = [sign * .33, bar[1], bar[2]];
    const sh = shoulderAt(p, sign);
    const hint = add(sh, [sign * .85, mix(-.55, -.20, t), mix(-.15, .12, t)]);
    return gripArm(sh, grip, hint);
  });
  p.legs = pair(sign => ({ ankle: [sign * .20, .075, .48], pole: [sign * .20, .45, .93], foot: [0, 0, 1] }));
  p.grip = { L: 1, R: 1 };
  p.props = [
    ...flatBenchPieces(),
    line('barbell', [-.62, bar[1], bar[2]], [.62, bar[1], bar[2]], .014, 'metal'),
    ...[-1, 1].flatMap(s => [
      cylinder('plate-inner-' + s, .155, .032, [s * .50, bar[1], bar[2]], [0, 0, 90], 'graphite'),
      cylinder('plate-outer-' + s, .155, .032, [s * .54, bar[1], bar[2]], [0, 0, 90], 'graphite'),
      cylinder('collar-' + s, .032, .03, [s * .575, bar[1], bar[2]], [0, 0, 90], 'metal'),
    ]),
    ...[-1, 1].map(s => box('rack-upright-' + s, [.08, 1.40, .08], [s * .82, .70, -.66])),
    ...[-1, 1].map(s => box('rack-foot-' + s, [.26, .05, .72], [s * .82, .025, -.42], [0, 0, 0], 'metal')),
  ];
  return p;
}

function ogMachineDeclinePress(seconds) {
  const t = rep(seconds);
  const root = [0, .58, -.06], pitch = -12;
  const p = torso(root, pitch);
  p.clavicles = fixedClavicles(pitch);
  p.arms = pair(sign => {
    const grip = [sign * mix(.30, .23, t), mix(1.03, .905, t), mix(.19, .45, t)];
    const sh = shoulderAt(p, sign);
    const hint = add(sh, [sign * .85, mix(-.55, -.30, t), mix(-.10, .20, t)]);
    return gripArm(sh, grip, hint);
  });
  p.legs = pair(sign => ({ ankle: [sign * .17, .075, .36], pole: [sign * .20, .46, .60], foot: [0, 0, 1] }));
  p.grip = { L: 1, R: 1 };
  const padCenter = add(add(root, mul(up(pitch), .30)), mul(front(pitch), -.09));
  p.props = [
    box('seat-pad', [.44, .08, .44], [0, .44, -.04]),
    box('back-pad', [.36, .09, .56], padCenter, [pitch + 90, 0, 0]),
    box('machine-base', [.72, .06, 1.05], [0, .03, .06]),
    box('weight-stack', [.34, .95, .20], [0, .55, -.62]),
    box('stack-cover', [.40, .10, .26], [0, 1.075, -.62], [0, 0, 0], 'metal'),
    ...[-1, 1].map(s => box('frame-post-' + s, [.08, 1.28, .08], [s * .52, .68, .06])),
    ...[-1, 1].map(s => sphere('press-pivot-' + (s > 0 ? 'L' : 'R'), .045, [s * .52, 1.30, .08], 'metal')),
    ...[-1, 1].map(s => line('press-arm-' + (s > 0 ? 'L' : 'R'), [s * .52, 1.30, .08], 'grip' + (s > 0 ? 'L' : 'R'), .024, 'metal')),
  ];
  return p;
}

function ogDumbbellFly(seconds) {
  const t = rep(seconds);
  const p = torso([0, .61, .03], -90);
  p.clavicles = fixedClavicles(-90);
  const R = mix(.545, .544, t);
  p.arms = pair(sign => {
    const sh = shoulderAt(p, sign);
    // t=0: arms open wide beside the chest; t=1: dumbbells meet above the chest.
    const open = unit([sign * .994, -.057, .068]);
    const close = unit([sign * -.125, .990, .031]);
    const dir = unit(vMix(open, close, t));
    const wrist = add(sh, mul(dir, R));
    const hint = add(sh, [sign * mix(.25, .9, t), mix(-1, -.2, t), .02]);
    const sol = solve(sh, wrist, hint, A, B);
    const fore = unit(sub(sol.end, sol.joint));
    return arm(sol.end, sol.joint, fore, 0, [-sign, 0, 0]);
  });
  p.legs = pair(sign => ({ ankle: [sign * .20, .075, .48], pole: [sign * .20, .45, .93], foot: [0, 0, 1] }));
  p.grip = { L: 1, R: 1 };
  p.props = [...flatBenchPieces(), ...dumbbells(.68, [0, 0, 1])];
  return p;
}

function ogCablePushdown(seconds) {
  const t = rep(seconds);
  const p = torso(neutral, 0);
  p.clavicles = fixedClavicles(0);
  const a = mix(98, 10, t) * DEG, k = mix(.26, .10, t);
  p.arms = pair(sign => {
    const elbow = add(shoulderAt(p, sign), mul(unit([sign * .06, -.98, .16]), A));
    const f = unit([-sign * k, -Math.cos(a), Math.sin(a)]);
    const wrist = add(elbow, mul(f, B));
    return arm(wrist, elbow, f, -sign * 90, [-sign, 0, 0]);
  });
  p.legs = pair(sign => ({ ankle: [sign * .14, .075, 0], pole: [sign * .14, .46, .48], foot: [0, 0, 1] }));
  p.grip = { L: 1, R: 1 };
  p.props = [
    ...cableTower('cable'),
    line('stack-cable', [0, 1.06, .76], [0, 1.94, .70], .009, 'graphite'),
    line('cable-rope-L', [0, 1.96, .66], 'gripL', .012, 'graphite'),
    line('cable-rope-R', [0, 1.96, .66], 'gripR', .012, 'graphite'),
  ];
  return p;
}

function ogLatPulldown(seconds) {
  const t = rep(seconds);
  const root = [0, .64, -.08], pitch = mix(3, -10, t);
  const p = torso(root, pitch);
  p.clavicles = fixedClavicles(pitch);
  const bar = [0, mix(1.55, 1.21, t), mix(.20, .15, t)];
  p.arms = pair(sign => {
    const grip = [sign * .38, bar[1], bar[2]];
    const sh = shoulderAt(p, sign);
    const hint = add(sh, [sign * mix(.9, .55, t), mix(.1, -1, t), mix(.3, -.3, t)]);
    return gripArm(sh, grip, hint);
  });
  p.legs = pair(sign => ({ ankle: [sign * .11, .075, .30], pole: [sign * .13, .58, .64], foot: [0, 0, 1] }));
  p.grip = { L: 1, R: 1 };
  p.props = [
    ...pulldownSeat(),
    ...cableTower('tower'),
    line('cable', [0, 1.96, .66], [0, bar[1], bar[2]], .009, 'graphite'),
    line('lat-bar', [-.68, bar[1], bar[2]], [.68, bar[1], bar[2]], .014, 'metal'),
  ];
  return p;
}

function ogNeutralGripPulldown(seconds) {
  const t = rep(seconds);
  const root = [0, .64, -.08], pitch = mix(3, -10, t);
  const p = torso(root, pitch);
  p.clavicles = fixedClavicles(pitch);
  const bar = [0, mix(1.56, 1.22, t), mix(.25, .18, t)];
  p.arms = pair(sign => {
    const grip = [sign * .13, bar[1], bar[2]];
    const sh = shoulderAt(p, sign);
    const hint = add(sh, [sign * mix(.75, .42, t), mix(.1, -1, t), mix(.32, -.22, t)]);
    return gripArm(sh, grip, hint);
  });
  p.legs = pair(sign => ({ ankle: [sign * .11, .075, .30], pole: [sign * .13, .58, .64], foot: [0, 0, 1] }));
  p.grip = { L: 1, R: 1 };
  const joint = [0, bar[1] + .10, bar[2]];
  p.props = [
    ...pulldownSeat(),
    ...cableTower('tower'),
    line('cable', [0, 1.96, .66], joint, .009, 'graphite'),
    line('neutral-handle-L', joint, 'gripL', .016, 'metal'),
    line('neutral-handle-R', joint, 'gripR', .016, 'metal'),
  ];
  return p;
}

function ogNeutralGripRow(seconds) {
  const t = rep(seconds);
  const root = [0, .52, -.18], pitch = mix(8, -4, t);
  const p = torso(root, pitch);
  p.clavicles = fixedClavicles(pitch);
  p.arms = pair(sign => {
    const grip = [sign * .11, mix(.80, .90, t), mix(.48, .10, t)];
    const sh = shoulderAt(p, sign);
    const hint = add(sh, vMix([sign * .5, -.55, .35], [sign * .5, -.35, -.7], t));
    return gripArm(sh, grip, hint);
  });
  p.legs = pair(sign => ({ ankle: [sign * .13, .235, .56], pole: [sign * .13, .54, .78], foot: [0, 0, 1] }));
  p.grip = { L: 1, R: 1 };
  const center = [0, mix(.80, .90, t), mix(.53, .15, t)];
  p.props = [
    box('row-seat', [.42, .08, .42], [0, .40, -.20]),
    box('row-seat-base', [.44, .05, .42], [0, .03, -.20]),
    box('footrest', [.72, .06, .38], [0, .13, .60]),
    box('low-pulley-housing', [.26, .34, .18], [0, .29, .98]),
    box('row-tower-base', [.60, .06, .46], [0, .03, 1.00]),
    box('row-weight-stack', [.30, .85, .12], [0, .50, 1.10]),
    cylinder('low-pulley', .065, .045, [0, .31, .90], [0, 0, 90], 'metal'),
    line('row-cable', [0, .31, .90], center, .009, 'graphite'),
    line('vbar-L', center, 'gripL', .016, 'metal'),
    line('vbar-R', center, 'gripR', .016, 'metal'),
  ];
  return p;
}

function ogMachineSingleArmRow(seconds) {
  const t = rep(seconds);
  const root = [0, .563, -.22], pitch = 46;
  const p = torso(root, pitch);
  p.clavicles = fixedClavicles(pitch);
  p.arms = {
    L: (() => {
      const sh = shoulderAt(p, 1);
      const sol = solve(sh, [.24, .70, .07], add(sh, [.65, -.30, -.32]), A, B);
      return arm(sol.end, sol.joint, undefined, 0);
    })(),
    R: (() => {
      const grip = vMix([-.20, .68, .72], [-.25, .80, -.08], t);
      const sh = shoulderAt(p, -1);
      const hint = add(sh, [-mix(.42, .5, t), mix(-.75, -.55, t), mix(.35, -.7, t)]);
      return gripArm(sh, grip, hint);
    })(),
  };
  p.legs = pair(sign => ({ ankle: [sign * .14, .075, .14], pole: [sign * .16, .58, .62], foot: [0, 0, 1] }));
  p.grip = { L: 0, R: 1 };
  const pad = add(add(root, mul(up(pitch), .29)), mul(front(pitch), .14));
  p.props = [
    box('row-chest-pad', [.34, .09, .46], pad, [pitch + 90, 0, 0]),
    line('row-pad-support', [0, .06, .34], add(pad, [0, -.05, 0]), .045, 'metal'),
    box('row-seat-pad', [.42, .08, .42], [0, .40, -.24]),
    box('row-machine-base', [1.06, .06, .60], [0, .03, -.30]),
    ...[-1, 1].map(s => box('row-foot-' + s, [.18, .05, .64], [s * .50, .025, .08], [0, 0, 0], 'metal')),
    box('row-machine-top', [1.06, .09, .10], [0, 1.02, .10]),
    ...[-1, 1].map(s => box('row-post-' + s, [.09, 1.00, .09], [s * .50, .50, .10])),
    box('row-stack', [.20, .80, .16], [.42, .44, -.16]),
    sphere('row-pivot-R', .05, [-.46, 1.00, .10], 'metal'),
    line('row-lever-R', [-.46, 1.00, .10], 'gripR', .022, 'metal'),
  ];
  return p;
}

function ogReversePecDeck(seconds) {
  const t = rep(seconds);
  const root = [0, .62, -.06], pitch = 30;
  const p = torso(root, pitch);
  p.clavicles = fixedClavicles(pitch);
  const a = mix(10, 78, t) * DEG;
  p.arms = pair(sign => {
    const u = unit([sign * Math.sin(a), -.06, Math.cos(a)]);
    const f = unit([sign * Math.sin(a + .21), -.02, Math.cos(a + .21)]);
    const elbow = add(shoulderAt(p, sign), mul(u, A));
    return arm(add(elbow, mul(f, B)), elbow, f, 0, [0, -1, 0]);
  });
  p.legs = pair(sign => ({ ankle: [sign * .14, .075, .24], pole: [sign * .15, .55, .60], foot: [0, 0, 1] }));
  p.grip = { L: 1, R: 1 };
  const pad = add(add(root, mul(up(pitch), .29)), mul(front(pitch), .15));
  p.props = [
    box('pec-seat-pad', [.44, .08, .44], [0, .44, -.10]),
    box('pec-seat-column', [.12, .42, .12], [0, .22, -.10], [0, 0, 0], 'metal'),
    box('pec-chest-pad', [.34, .09, .48], pad, [pitch + 90, 0, 0]),
    line('pec-pad-support', [0, .07, .40], add(pad, [0, -.06, 0]), .05, 'metal'),
    box('pec-base', [1.40, .06, .90], [0, .03, .10]),
    box('pec-stack', [.30, .86, .14], [0, .47, -.40]),
    ...[-1, 1].map(s => box('pec-post-' + s, [.09, 1.46, .09], [s * .64, .73, .22])),
    ...[-1, 1].map(s => box('pec-top-' + s, [.09, .09, .52], [s * .64, 1.44, .30])),
    ...[-1, 1].map(s => sphere('pec-pivot-' + (s > 0 ? 'L' : 'R'), .05, [s * .64, 1.40, .52], 'metal')),
    ...[-1, 1].map(s => line('pec-arm-' + (s > 0 ? 'L' : 'R'), [s * .64, 1.40, .52], 'grip' + (s > 0 ? 'L' : 'R'), .022, 'metal')),
  ];
  return p;
}

function hipMachine(seconds, opening) {
  const t = rep(seconds);
  const open = opening ? t : 1 - t;
  const root = [0, .64, -.08], pitch = -5;
  const p = torso(root, pitch);
  p.clavicles = fixedClavicles(pitch);
  p.arms = pair(sign => {
    const wrist = [sign * .335, .72, 0];
    const hint = add(shoulderAt(p, sign), [sign * .65, -.35, -.15]);
    return reachArm(p, sign, wrist, hint, [0, -.98, .20], 0, [0, 0, 1]);
  });
  p.legs = {};
  const pads = [];
  for (const [side, sign] of [['L', 1], ['R', -1]]) {
    const ankle = [sign * mix(.105, .44, open), .235, mix(.47, .34, open)];
    const hint = [sign * mix(.09, .75, open), mix(.60, .62, open), mix(.95, .55, open)];
    const r = reachLeg(p, sign, ankle, hint, [0, 0, 1]);
    p.legs[side] = r.leg;
    const hip = hipAt(p, sign), thigh = unit(sub(r.knee, hip));
    let out = unit([thigh[2], 0, -thigh[0]]);
    if (out[0] * sign < 0) out = mul(out, -1);
    const dir = opening ? 1 : -1;
    const padPos = add(r.knee, mul(out, dir * .092));
    const yaw = Math.atan2(thigh[0], thigh[2]) / DEG;
    pads.push(box('thigh-pad-' + side, [.08, .16, .24], padPos, [0, yaw, 0], 'graphite'));
  }
  p.grip = { L: 1, R: 1 };
  p.props = [
    box('hip-seat-pad', [.42, .075, .42], [0, .485, -.08]),
    box('hip-back-pad', [.36, .55, .08], [0, .86, -.215], [pitch, 0, 0]),
    box('hip-base', [.96, .06, .96], [0, .03, .06]),
    box('hip-seat-column', [.12, .40, .12], [0, .24, -.08], [0, 0, 0], 'metal'),
    box('hip-footplate', [.96, .06, .34], [0, .13, .40]),
    ...[-1, 1].map(s => box('hip-sideframe-' + s, [.07, .62, .07], [s * .40, .34, -.02])),
    ...[-1, 1].map(s => cylinder('hip-handle-' + s, .022, .16, [s * .335, .62, 0])),
    ...pads,
  ];
  return p;
}

function ogBarbellSquat(seconds) {
  const t = rep(seconds);
  const root = [0, .932 - .30 * t, -.026 - .11 * t];
  const lean = 24 * t;
  const p = { root, spine: up(lean * .55), chest: up(lean), neck: up(lean * .5), head: up(lean * .45) };
  const [, c, s] = up(lean);
  const sy = root[1] + .08 + c * .4269 - s * .0206;
  const sz = root[2] + s * .4269 + c * .0206;
  const barY = sy + .035, barZ = sz - .075;
  p.arms = pair(sign => {
    const grip = [sign * .32, barY, barZ];
    const sh = [sign * .198, sy, sz];
    return gripArm(sh, grip, add(sh, [sign * .62, -.72, -.18]));
  });
  p.legs = pair(sign => ({ ankle: [sign * .175, .075, .015], pole: [sign * .21, .45, .60], foot: [sign * .14, 0, 1] }));
  p.grip = { L: 1, R: 1 };
  p.props = [
    line('barbell', [-.70, barY, barZ], [.70, barY, barZ], .014, 'metal'),
    ...[-1, 1].flatMap(side => [
      cylinder('squat-plate-inner-' + side, .20, .032, [side * .53, barY, barZ], [0, 0, 90], 'graphite'),
      cylinder('squat-plate-outer-' + side, .155, .026, [side * .562, barY, barZ], [0, 0, 90], 'graphite'),
      cylinder('squat-collar-' + side, .034, .03, [side * .60, barY, barZ], [0, 0, 90], 'metal'),
    ]),
    ...[-1, 1].map(side => box('squat-rack-post-' + side, [.09, 1.72, .09], [side * .88, .86, -.46])),
    ...[-1, 1].map(side => box('squat-rack-foot-' + side, [.30, .06, .72], [side * .88, .03, -.20], [0, 0, 0], 'metal')),
  ];
  return p;
}

function ogLegExtension(seconds) {
  const t = rep(seconds);
  const root = [0, .60, -.16], pitch = -8;
  const p = torso(root, pitch);
  p.clavicles = fixedClavicles(pitch);
  p.arms = pair(sign => {
    const wrist = [sign * .335, .655, -.12];
    const hint = add(shoulderAt(p, sign), [sign * .65, -.32, -.22]);
    return reachArm(p, sign, wrist, hint, [0, -.98, .20], 0, [0, 0, 1]);
  });
  const ext = mix(4, 86, t) * DEG;
  const shinDir = [0, -Math.cos(ext), Math.sin(ext)];
  const normal = [0, Math.sin(ext), Math.cos(ext)];
  const kneeY = .528, kneeZ = .2434;
  p.legs = {};
  for (const [side, sign] of [['L', 1], ['R', -1]]) {
    const K = [sign * .10, kneeY, kneeZ];
    const ankle = add(K, mul(shinDir, SHIN));
    p.legs[side] = reachLeg(p, sign, ankle, K, unit([0, mix(0, .60, t), mix(1, .80, t)])).leg;
  }
  const pad = add(add([0, kneeY, kneeZ], mul(shinDir, .355)), mul(normal, .085));
  p.grip = { L: 1, R: 1 };
  p.props = [
    box('leg-seat-pad', [.42, .08, .42], [0, .45, -.16]),
    box('leg-back-pad', [.36, .60, .08], [0, .86, -.30], [pitch, 0, 0]),
    box('leg-machine-base', [.92, .06, .98], [0, .03, .02]),
    box('leg-seat-column', [.12, .36, .12], [0, .22, -.16], [0, 0, 0], 'metal'),
    ...[-1, 1].map(s => box('leg-sideframe-' + s, [.08, .50, .08], [s * .44, .28, kneeZ])),
    line('leg-axle', [-.46, kneeY, kneeZ], [.46, kneeY, kneeZ], .026, 'metal'),
    ...[-1, 1].map(s => cylinder('leg-handle-' + s, .022, .16, [s * .335, .56, -.12])),
    cylinder('leg-roller', .085, .36, [0, pad[1], pad[2]], [0, 0, 90], 'graphite'),
    ...[-1, 1].map(s => line('leg-lever-' + s, [s * .44, kneeY, kneeZ], [s * .18, pad[1], pad[2]], .022, 'metal')),
    ...[-1, 1].map(s => sphere('leg-pivot-' + (s > 0 ? 'L' : 'R'), .045, [s * .44, kneeY, kneeZ], 'metal')),
  ];
  return p;
}

function ogCableCrunch(seconds) {
  const t = rep(seconds);
  const root = [0, .493, -.06], p = torso(root, 0);
  p.spine = up(mix(5, 17, t)); p.chest = up(mix(10, 58, t)); p.neck = p.chest; p.head = p.chest;
  const head = add(add(add(root, [0, .08, 0]), mul(p.spine, .23)), mul(p.chest, .31));
  p.arms = pair(sign => arm(add(head, [sign * .15, .04, -.06]), add(head, [sign * .30, -.22, .20]), undefined, 0, [-sign, 0, 0]));
  p.legs = pair(sign => ({ ankle: [sign * .11, .168, -.45], pole: [sign * .11, .053, -.040], foot: front(120) }));
  p.grip = { L: 1, R: 1 };
  p.props = [
    box('floor-mat', [.95, .035, 1.55], [0, .0175, -.16], [0, 0, 0], 'mat'),
    box('crunch-column', [.17, 2.06, .13], [0, 1.03, -.90]),
    box('crunch-base', [.70, .06, .60], [0, .03, -.80]),
    box('crunch-stack', [.28, .90, .10], [0, .50, -.84]),
    box('crunch-top', [.26, .08, .16], [0, 1.96, -.86], [0, 0, 0], 'metal'),
    cylinder('crunch-pulley', .06, .04, [0, 2.02, -.78], [90, 0, 0], 'metal'),
    line('crunch-cable', [0, 1.02, -.84], [0, 2.00, -.80], .009, 'graphite'),
    line('crunch-rope-L', [0, 2.02, -.78], 'gripL', .012, 'graphite'),
    line('crunch-rope-R', [0, 2.02, -.78], 'gripR', .012, 'graphite'),
  ];
  return p;
}

function ogBarbellCurl(seconds) {
  const t = rep(seconds), p = torso(neutral, 0);
  p.clavicles = fixedClavicles(0);
  const a = mix(9, 116, t) * DEG;
  const f = [0, -Math.cos(a), Math.sin(a)];
  const elbow = add(shoulderAt(p, 1), mul(unit([.09, -1, 0]), A));
  const grip = add(elbow, mul(f, B + .072));
  p.arms = pair(sign => {
    const sh = shoulderAt(p, sign);
    const e = add(sh, mul(unit([sign * .09, -1, 0]), A));
    const wrist = add(e, mul(f, B));
    return arm(wrist, e, f, sign * 90);
  });
  p.legs = pair(sign => ({ ankle: [sign * .14, .075, 0], pole: [sign * .14, .46, .48], foot: [0, 0, 1] }));
  p.grip = { L: 1, R: 1 };
  const y = grip[1], z = grip[2];
  p.props = [
    line('barbell', [-.58, y, z], [.58, y, z], .013, 'metal'),
    ...[-1, 1].flatMap(side => [
      cylinder('curl-plate-inner-' + side, .14, .030, [side * .455, y, z], [0, 0, 90], 'graphite'),
      cylinder('curl-plate-outer-' + side, .14, .030, [side * .485, y, z], [0, 0, 90], 'graphite'),
      cylinder('curl-collar-' + side, .03, .028, [side * .515, y, z], [0, 0, 90], 'metal'),
    ]),
  ];
  return p;
}

const entry = (duration, muscles, highlights, view, sample) => ({ duration, muscles, highlights, view, sample });
export const openGymMotions = {
  ogBarbellBench: entry(5, '胸肌 · 肱三头肌 · 肩前侧', ['chest', 'triceps', 'shoulders'], 'angle', ogBarbellBench),
  ogMachineDeclinePress: entry(5, '下胸 · 肱三头肌', ['chest', 'triceps'], 'angle', ogMachineDeclinePress),
  ogDumbbellFly: entry(5, '胸肌', ['chest', 'shoulders'], 'angle', ogDumbbellFly),
  ogCablePushdown: entry(5, '肱三头肌', ['triceps'], 'angle', ogCablePushdown),
  ogLatPulldown: entry(5, '背阔肌 · 上背', ['back', 'biceps'], 'angle', ogLatPulldown),
  ogNeutralGripPulldown: entry(5, '背阔肌 · 中背', ['back', 'biceps'], 'angle', ogNeutralGripPulldown),
  ogNeutralGripRow: entry(5, '中背 · 背阔肌 · 肱二头肌', ['back', 'biceps'], 'side', ogNeutralGripRow),
  ogMachineSingleArmRow: entry(5, '背阔肌 · 中背', ['back', 'biceps'], 'otherAngle', ogMachineSingleArmRow),
  ogReversePecDeck: entry(5, '肩后束 · 上背', ['shoulders', 'back'], 'back', ogReversePecDeck),
  ogHipAbduction: entry(5, '臀中肌 · 臀小肌', ['glutes', 'hips'], 'front', seconds => hipMachine(seconds, true)),
  ogBarbellSquat: entry(5, '股四头肌 · 臀肌', ['quads', 'glutes'], 'angle', ogBarbellSquat),
  ogLegExtension: entry(5, '股四头肌', ['quads'], 'side', ogLegExtension),
  ogHipAdduction: entry(5, '大腿内侧肌群', ['hips'], 'front', seconds => hipMachine(seconds, false)),
  ogCableCrunch: entry(5, '腹肌', ['abs'], 'side', ogCableCrunch),
  ogBarbellCurl: entry(5, '肱二头肌', ['biceps'], 'angle', ogBarbellCurl),
};
