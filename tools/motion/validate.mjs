// Asset and registry checks. Node built-ins only; no build tools or GPU required.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {catalog, IDs} from './poses.js';
import {fullMotions} from '../anatomy/full-motions.js';
const read = path => readFileSync(new URL('../../web/'+path,import.meta.url));
const json = path => JSON.parse(read(path));
const simple = json('motion/catalog.json'), muscle = json('anatomy/Full3D-catalog.json');
assert.deepEqual(simple,catalog,'Rebuild tools/motion');
const expected = Object.fromEntries(Object.entries(fullMotions).map(([id,m]) =>
  [id,{duration:m.duration,muscles:m.muscles,view:m.view,highlights:m.highlights}]));
assert.deepEqual(muscle,JSON.parse(JSON.stringify(expected)),'Rebuild tools/anatomy');
const names = [...IDs,...Object.keys(fullMotions).map(id=>'anatomy:'+id)];
assert(names.length>0 && names.length === new Set(names).size, 'Motion IDs must be unique');
const assets=new Set();
function image(path) {
  const buffer = read(path);
  if(path.endsWith('.webp')) {
    assert.equal(buffer.toString('ascii',0,4),'RIFF',path);
    assert.equal(buffer.toString('ascii',8,12),'WEBP',path);
  } else {
    assert.equal(buffer.toString('hex',0,8),'89504e470d0a1a0a',path);
  }
  assets.add(path);
}
for (const [id,spec] of Object.entries(simple)) {
  assert(/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(id) && spec.id === id && spec.duration>0);
  for (const suffix of ['','-1','-2']) image('motion/posters/'+id+suffix+'.webp');
}
for (const [id,spec] of Object.entries(muscle)) {
  assert(/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(id) && spec.muscles && spec.duration>0);
  image('anatomy/full3d-'+id+'-poster.png');
  for (const suffix of ['-1','-2']) image('anatomy/frames/'+id+suffix+'.webp');
}
assert.equal(assets.size,names.length*3,'Each demonstration needs three offline frames');
for(const path of ['motion/female-athlete.glb','anatomy/athlete-full.glb']) {
  const data=read(path);
  assert.equal(data.toString('ascii',0,4),'glTF',path);
  assert.equal(data.readUInt32LE(4),2,path);
  assert.equal(data.readUInt32LE(8),data.length,path);
  const header=JSON.parse(data.toString('utf8',20,20+data.readUInt32LE(12)));
  for(const dep of [...header.buffers,...header.images||[]]) {
    assert(!dep.uri || dep.uri.startsWith('data:'),path+' external dependency');
  }
}
const library=json('exercises/library.json');
for(const item of library)if(item.motionId)assert(names.includes(item.motionId),item.id+' unknown motion '+item.motionId);
for(const path of ['motion/credits.txt','motion/MakeHuman-CC0.txt','motion/ThreeJS-LICENSE.txt','anatomy/MuscleModel-LICENSE.txt','anatomy/MuscleModel-NOTICE.txt','anatomy/ThreeJS-LICENSE.txt'])assert(read(path).length>100,path);
console.log('Verified '+names.length+' motion IDs, '+assets.size+' offline frames, both GLBs and all exercise references.');
