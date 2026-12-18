import esbuild from 'esbuild';
import fs from 'node:fs';
import {catalog,IDs} from './poses.js';
import {fileURLToPath} from 'node:url';import path from 'node:path';
const root=path.dirname(fileURLToPath(import.meta.url));
await esbuild.build({entryPoints:[path.join(root,'viewer-entry.js')],bundle:true,minify:true,format:'iife',target:['chrome90'],outfile:path.join(root,'../../web/motion/viewer.js'),legalComments:'eof'});
fs.writeFileSync(path.join(root,'../../web/motion/catalog.json'),JSON.stringify(catalog,null,2)+'\n');
console.log('Built offline classic viewer.js for all '+IDs.length+' movements');
