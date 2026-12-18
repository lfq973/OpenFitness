import { writeFile } from 'node:fs/promises';
import { fullMotions } from './full-motions.js';
const catalog = Object.fromEntries(Object.entries(fullMotions).map(([id,x])=>[id,{duration:x.duration,muscles:x.muscles,view:x.view,highlights:x.highlights}]));
await writeFile(new URL('../../web/anatomy/Full3D-catalog.json',import.meta.url),JSON.stringify(catalog));
console.log(Object.keys(catalog).length+' offline exercise recipes');
