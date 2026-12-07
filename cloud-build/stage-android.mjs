import {ocrAssets,stageOcr} from '../android-track/ocr-assets.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import { injectAndroidHtml } from '../android-track/inject.mjs';
import { pilotWorkerEndpoint } from '../android-track/pilot-endpoint.mjs';
import { rehearsalProjectId, rehearsalTrackEndpoint } from '../android-track/warehouse-rehearsal.mjs';
import { pilotHtml } from '../android-track/pilot.mjs';

const sha = data => createHash('sha256').update(data).digest('hex');
const webDir = 'www';
const androidDir = 'www-android';
const allowed = ['articles.js','database.rules.json','icon-1024.png','icon-192.png','icon-512.png','index.html',
  'manifest.webmanifest','native-firebase.js','native-notifications.js','native-scanner.js','native-secure.js',
  'native-share.js','native-updates.js','offline-core.js','sw.js','update-config.json'];
assert.deepEqual((await fs.readdir(webDir)).sort(), allowed);
const config = JSON.parse(await fs.readFile('capacitor.config.json','utf8'));
assert.equal(config.webDir,androidDir);
assert.equal(config.appId,'ch.zerogen.zerostock');

const pwa = {};
for (const name of allowed) pwa[name] = sha(await fs.readFile(path.join(webDir,name)));
const html = await fs.readFile(path.join(webDir,'index.html'),'utf8');
assert(!html.includes('container-track.js'));
assert(!(await fs.readFile(path.join(webDir,'sw.js'),'utf8')).includes('container-track'));
const pilotConfigPath=process.env.ZEROSTOCK_PILOT_FIREBASE_CONFIG;
const pilot=Boolean(pilotConfigPath);
const pilotConfig=pilot?JSON.parse(await fs.readFile(pilotConfigPath,'utf8')):null;
const rehearsal=process.argv.includes('--warehouse-rehearsal');
if(process.argv.length!==2+Number(rehearsal))throw Error('Unknown staging option.');
if(rehearsal&&(pilot||process.env.ZEROSTOCK_PILOT_ENDPOINT||process.env.ZEROSTOCK_TRACK_ENDPOINT||process.env.ZEROSTOCK_TRACK_PROJECT_NUMBER))
  throw Error('Warehouse rehearsal must not use a live project or endpoint.');
const demoFirebase={apiKey:'local-demo-not-a-real-key',authDomain:'warehouse-staging.zerostock.invalid',
  databaseURL:'https://warehouse-staging.zerostock.invalid',projectId:rehearsalProjectId,appId:'1:0:web:0000',messagingSenderId:'0'};
const firebaseAnchor=/const FIREBASE_BASE_CONFIG\s*=\s*\{[\s\S]*?\};/g;
if(rehearsal&&[...html.matchAll(firebaseAnchor)].length!==1)throw Error('Unexpected Firebase configuration in shell.');
const shell=rehearsal?html.replace(firebaseAnchor,()=> 'const FIREBASE_BASE_CONFIG='+JSON.stringify(demoFirebase)+';')
  .replaceAll('zerostock-c5f5f-default-rtdb.europe-west1.firebasedatabase.app','warehouse-staging.zerostock.invalid')
  .replaceAll('zerostock-c5f5f',rehearsalProjectId).replace('<script src="./native-updates.js"></script>','')
  :pilot?pilotHtml(html,pilotConfig):html;
const injected=injectAndroidHtml(shell,{warehouseStaging:rehearsal});
assert.notEqual(injected,html);
assert(injected.includes('container-track.js'));

const regularEndpoint=process.env.ZEROSTOCK_TRACK_ENDPOINT||'';
const pilotEndpoint=process.env.ZEROSTOCK_PILOT_ENDPOINT||'';
const endpoint=pilot?pilotEndpoint:regularEndpoint;
const cloudProjectNumber=process.env.ZEROSTOCK_TRACK_PROJECT_NUMBER||'';
if(pilot && (regularEndpoint || cloudProjectNumber))throw Error('Pilot cannot use the existing Play Integrity gateway.');
if(!pilot && pilotEndpoint)throw Error('Set the separate pilot Firebase project before enabling a pilot endpoint.');
if(pilot && pilotEndpoint && !pilotWorkerEndpoint(pilotEndpoint,pilotConfig.projectId)){
  throw Error('Pilot requires its own matching Cloudflare Workers HTTPS URL.');
}
if(!pilot && (endpoint||cloudProjectNumber)){
  const url=new URL(endpoint);
  assert(url.protocol==='https:'&&!url.username&&!url.password&&!url.search&&!url.hash,'Use a public HTTPS gateway URL.');
  assert(/^[1-9][0-9]{0,15}$/.test(cloudProjectNumber),'Use the Google Cloud project number.');
}
const trackConfig=rehearsal?{endpoint:rehearsalTrackEndpoint,warehouseStageProjectId:rehearsalProjectId,warehouseStaging:true}
  :{endpoint,cloudProjectNumber,...(pilot?{pilotProjectId:pilotConfig.projectId}:{})};
const bundle = await build({entryPoints:['android-track/host.mjs'],bundle:true,format:'iife',
  define:{__ZEROSTOCK_TRACK_CONFIG__:JSON.stringify(trackConfig)},
  platform:'browser',target:'es2022',legalComments:'inline',write:false});
assert.equal(bundle.outputFiles.length,1);
// Rebuild from the complete allowlist on each invocation; reject stale payloads.
await fs.mkdir(androidDir,{recursive:true});
for (const previous of await fs.readdir(androidDir)) {
  assert(allowed.includes(previous) || previous === 'container-track.js' || previous === 'track-ocr', 'Unexpected Android staging file: '+previous);
}
for (const name of allowed) {
  if (name === 'index.html') await fs.writeFile(path.join(androidDir,name),injected);
  else await fs.copyFile(path.join(webDir,name),path.join(androidDir,name));
}
await fs.writeFile(path.join(androidDir,'container-track.js'),bundle.outputFiles[0].contents);
stageOcr(androidDir);
const android = {...pwa,'index.html':sha(injected),'container-track.js':sha(bundle.outputFiles[0].contents)};
for(const file of ocrAssets)android[file]=sha(await fs.readFile(path.join(androidDir,file)));
await fs.writeFile('track-asset-hashes.json',JSON.stringify({pwa,android,...(rehearsal?{variant:'warehouse-rehearsal'}:pilot?{variant:'pilot'}:{})},null,2)+'\n');
console.log('Android module staged; validated separate PWA allowlist.');
