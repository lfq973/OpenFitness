// Integration checks for the OpenGym-imported gym motions on the real rig.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {ExerciseRig} from '../rig-runtime.js';
import {openGymMotions} from './open-gym.js';
import {fullMotions} from '../full-motions.js';

const resource = new URL('../../../web/anatomy/', import.meta.url);
const raw = fs.readFileSync(new URL('athlete-full.glb', resource));
globalThis.self = globalThis;
const ids = Object.keys(openGymMotions);
const grounded = new Set(['ogBarbellCurl', 'ogCablePushdown', 'ogBarbellSquat']);
const finite = v => {
  if (typeof v === 'number') assert(Number.isFinite(v), 'non-finite');
  else if (v && typeof v === 'object') Object.values(v).forEach(finite);
};
let pureSamples = 0, rigSamples = 0;
const rows = [];
for (const id of ids) {
  const def = openGymMotions[id];
  assert.equal(fullMotions[id], def, id + ' exported in fullMotions');
  assert.equal(typeof def.sample(0).root[0], 'number');
  assert.deepEqual(def.sample(0), def.sample(def.duration), id + ' loop continuity');
  assert.notDeepEqual(def.sample(0), def.sample(def.duration * .35), id + ' must move');
  for (let n = 0; n <= 360; n++) { finite(def.sample(def.duration * n / 360)); pureSamples++; }
  const gltf = await new GLTFLoader().parseAsync(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength), '');
  const scene = new THREE.Scene();
  scene.add(gltf.scene);
  const model = gltf.scene;
  const rig = new ExerciseRig(model, scene, {...def, id});
  let maxReach = 0, maxWrist = 0, maxAnkle = 0, minSole = Infinity, minAnkle = Infinity, maxY = -Infinity;
  const sole = [];
  model.traverse(o => {
    if (!o.isSkinnedMesh) return;
    const ix = o.geometry.getAttribute('skinIndex'), w = o.geometry.getAttribute('skinWeight');
    const indices = [];
    for (let i = 0; i < ix.count; i++) for (let j = 0; j < 4; j++)
      if (w.getComponent(i, j) > .8 && o.skeleton.bones[ix.getComponent(i, j)].name.replace(/[^a-zA-Z0-9_]/g, '') === 'footL') indices.push(i);
    if (indices.length) sole.push({o, indices});
  });
  for (let n = 0; n <= 240; n++) {
    const time = def.duration * n / 240, p = def.sample(time), state = rig.sample(time);
    rigSamples++;
    maxReach = Math.max(maxReach, state.reachError);
    const v = new THREE.Vector3();
    for (const side of ['L', 'R']) {
      const wrist = rig.point('hand' + side), ankle = rig.point('foot' + side);
      maxWrist = Math.max(maxWrist, wrist.distanceTo(new THREE.Vector3(...p.arms[side].wrist)));
      maxAnkle = Math.max(maxAnkle, ankle.distanceTo(new THREE.Vector3(...p.legs[side].ankle)));
      minAnkle = Math.min(minAnkle, ankle.y);
    }
    for (const o of rig.propRoot.children) {
      o.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(o);
      if (!o.userData.excludeFromFit && o.visible) maxY = Math.max(maxY, b.max.y);
    }
    if (grounded.has(id) && n % 24 === 0) for (const {o, indices} of sole) {
      o.skeleton.update();
      for (const i of indices) minSole = Math.min(minSole, o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld).y);
    }
  }
  assert(maxReach < .001, id + ' unreachable target ' + maxReach);
  assert(maxWrist < .002, id + ' wrist mismatch ' + maxWrist);
  assert(maxAnkle < .002, id + ' ankle mismatch ' + maxAnkle);
  if (grounded.has(id)) {
    assert(Math.abs(minSole) < .01, id + ' sole off floor ' + minSole);
    assert(minAnkle > 0.03, id + ' ankle under floor ' + minAnkle);
  }
  rows.push({id, maxReach: +maxReach.toFixed(5), maxWrist: +maxWrist.toFixed(5), maxAnkle: +maxAnkle.toFixed(5),
    minAnkle: +minAnkle.toFixed(3), minSole: grounded.has(id) ? +minSole.toFixed(4) : null, maxPropY: +maxY.toFixed(2)});
}
for (const r of rows) {
  console.log(`  ${r.id}: reach=${r.maxReach} wrist=${r.maxWrist} ankle=${r.maxAnkle} minAnkle=${r.minAnkle} sole=${r.minSole} top=${r.maxPropY}`);
}
console.log(`PASS ${ids.length} OpenGym scenes, ${pureSamples} pure samples, ${rigSamples} rig samples.`);
