import {readFile, writeFile, copyFile} from 'node:fs/promises';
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
await copyFile(path.join(testDir,'native-proof.mjs'),'native-proof.mjs');
await writeFile('native-fixture.mjs','export const phase='+JSON.stringify(phase)+',photos='+JSON.stringify(photos)+';\n');
await build({entryPoints:['native-proof.mjs'],outfile:'www-android/native-proof.js',bundle:true,platform:'browser',format:'iife',target:'es2022'});
await writeFile('www-android/index.html','<!doctype html><html lang="de"><meta charset="utf-8"><title>ZeroStock Android Recovery Lab</title><body>Recovery Lab<script src="./native-proof.js" defer></script></body></html>\n');
