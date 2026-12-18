// node motions/upper-anatomy-check.mjs
// Exercise the shipped GLBs and runtime. These tolerances are animation
// regression guards for this model, not clinical range-of-motion advice.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Quaternion, Scene, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ExerciseRig } from '../rig-runtime.js';
import { additions } from './arm-accessories.js';
import { upperMotions } from './upper.js';
import { v3Motions } from './v3.js';

globalThis.self = globalThis;
async function asset(name) {
  const url = new URL(`../../../web/anatomy/${name}.glb`, import.meta.url);
  const b = readFileSync(url);
  return new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
}
const angle = (a,b) => a.angleTo(b)*180/Math.PI;
const worldRotation = b => b.getWorldQuaternion(new Quaternion());
const model = (await asset('athlete-full')).scene;
const scene = new Scene();
scene.add(model);
const rig = new ExerciseRig(model, scene, upperMotions.pullUp);
const delta = name => worldRotation(rig.bone(name)).multiply(rig.rest[name].worldQ.clone().invert());
const motions = { ...upperMotions, ...v3Motions, ...additions };
const report = [];

// Check actual deformed head and chest vertices, not just the head pivot.
const torso = [];
for (const mesh of rig.meshes) {
  if (!mesh.isSkinnedMesh) continue;
  const { skinIndex, skinWeight } = mesh.geometry.attributes;
  const indices = [];
  for (let i = 0; i < skinIndex.count; i++) {
    let best = -1, bone;
    for (let k = 0; k < 4; k++) {
      const weight = skinWeight.getComponent(i,k);
      if (weight <= best) continue;
      best = weight;
      bone = mesh.skeleton.bones[skinIndex.getComponent(i,k)].name;
    }
    if (bone === 'head' || bone === 'chest') indices.push(i);
  }
  if (indices.length) torso.push({mesh, indices});
}
assert(torso.length, 'missing torso skin');
function clearance(props, bar) {
  let gap = Infinity;
  const v = new Vector3();
  for (const {mesh, indices} of torso) {
    mesh.skeleton.update();
    for (const i of indices) {
      mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld);
      if (bar) {
        gap = Math.min(gap, Math.hypot(v.y-bar.from[1],v.z-bar.from[2])-bar.radius);
      } else {
        for (const {position:[x,y,z], radius, length} of props) {
          const axial = Math.abs(v.y-y)-length/2;
          const radial = Math.hypot(v.x-x,v.z-z)-radius;
          gap = Math.min(gap, Math.max(axial,radial));
        }
      }
    }
  }
  return gap;
}

for (const [id, motion] of Object.entries(motions)) {
  rig.definition = motion;
  rig.propRoot.clear();
  rig.items.clear();
  const previous = {};
  let maxStep = 0, maxWrist = 0, minGap = Infinity;
  assert.deepEqual(motion.sample(0), motion.sample(motion.duration), id+' discontinuous loop');
  for (let i = 0; i <= 100; i++) {
    const t = motion.duration*i/100;
    const { props } = motion.sample(t);
    const state = rig.sample(t);
    const where = id+' @ '+i+'%';
    assert.equal(state.reachError, 0, where+' unreachable target');
    for (const [name, bone] of Object.entries(rig.bones)) {
      const q = worldRotation(bone);
      if (i) maxStep = Math.max(maxStep,angle(previous[name],q));
      previous[name] = q;
    }
    const bar = props.find(p=>p.id==='pull-up-bar');
    const wheel = props.find(p=>p.id==='ab-wheel');
    for (const side of ['L','R']) {
      for (const leg of [true,false]) {
        const chain = leg ? ['thigh','shin','foot'] : ['upper_arm','forearm','hand'];
        const [a,b,c] = chain.map(n=>n+side);
        const proximal = rig.point(b).sub(rig.point(a));
        const distal = rig.point(c).sub(rig.point(b)).normalize();
        const bend = angle(proximal,distal);
        assert(bend < 150, where+' overfolded '+b);
        // In this bind pose, elbows bend toward the local anterior axis,
        // knees away from it. Skip almost straight, indeterminate hinges.
        if (bend > 10) {
          const forward = new Vector3(0,0,1).applyQuaternion(delta(a));
          assert(forward.dot(distal)*(leg ? -1 : 1)>0, where+' reversed '+b);
        }
        if (!leg) {
          const hand = new Vector3(0,-1,0).applyQuaternion(delta(c));
          const wrist = angle(distal,hand);
          const support = id==='floorPushUp' || id==='pushUp' || (id==='singleArmRow' && side==='L');
          assert(wrist < (support ? 90 : 32), where+' wrist '+side);
          if (!support) maxWrist = Math.max(maxWrist,wrist);
        }
      }
      // Assess the point of contact. A moving wrist can still grip a fixed bar.
      const grip = rig.namedPoints['grip'+side];
      if (bar || wheel) {
        const [,y,z] = bar ? bar.from : wheel.position;
        const x = (side==='L' ? 1 : -1)*(bar ? .255 : .115);
        assert(grip.distanceTo(new Vector3(x,y,z)) < .001, where+' grip slipped');
      }
    }
    if ((id==='pullUp' || id==='overheadTriceps') && i%3===0) {
      minGap = Math.min(minGap,clearance(props,bar));
      assert(minGap > .01, where+' torso collision');
    }
  }
  assert(maxStep < 16, id+' abrupt change per 1% cycle');
  report.push({id, maxStep, maxWrist, minGap: Number.isFinite(minGap) ? minGap : undefined});
}

console.log(JSON.stringify(report,null,2));
console.error(`PASS ${Object.keys(motions).length} real-rig motions × 101 frames`);
