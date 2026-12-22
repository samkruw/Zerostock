import {readFile, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const [phase]=process.argv.slice(2);
if(!['baseline','candidate','recovery'].includes(phase))throw Error('Explicit recovery phase required.');
const project=process.cwd();
const testDir=path.dirname(fileURLToPath(import.meta.url));
const stage=JSON.parse(await readFile('track-asset-hashes.json','utf8'));
if(stage.variant!=='warehouse-rehearsal')throw Error('Rehearsal shell required.');
const req=createRequire(path.join(project,'package.json'));
const {build}=req('esbuild');
const photos=Object.fromEntries(await Promise.all(['before','after'].map(async key=>
  [key,(await readFile(path.join(testDir,key+'.jpg.b64'),'utf8')).trim()])));
const trackDir=phase==='candidate'?'android-track':'pinned-track';
const entry=await readFile(path.join(testDir,'native-proof.mjs'),'utf8');
const count=entry.match(/from '\.\/android-track\//g)?.length;
if(count!==4)throw Error('Unexpected proof data module import set.');
await writeFile('native-proof.mjs',entry.replaceAll("from './android-track/","from './"+trackDir+"/"));
await writeFile('native-fixture.mjs','export const phase='+JSON.stringify(phase)+',photos='+JSON.stringify(photos)+';\n');
const result=await build({metafile:true,entryPoints:['native-proof.mjs'],outfile:'www-android/native-proof.js',bundle:true,platform:'browser',format:'iife',target:'es2022'});
const inputs=Object.keys(result.metafile.inputs);
for(const module of ['store.mjs','media.mjs','job-archive.mjs','workflow.mjs']){
  if(!inputs.includes(trackDir+'/'+module))throw Error('Missing expected '+trackDir+'/'+module);
}
const other=phase==='candidate'?'pinned-track/':'android-track/';
if(inputs.some(name=>name.startsWith(other)))throw Error('Mixed data module sources.');
console.log('Proof',phase,'uses',trackDir,'and',inputs.filter(n=>n.startsWith(trackDir+'/')).length,'source modules.');
await writeFile('www-android/index.html','<!doctype html><html lang="de"><meta charset="utf-8"><title>ZeroStock Android Recovery Lab</title><body>Recovery Lab<script src="./native-proof.js" defer></script></body></html>\n');
