// Creates a separate source-inspection directory, never the Capacitor webDir.
// It has an intentionally invalid Firebase client configuration, no signing,
// no actual production login, no installable or publishable artifact.
import {readFile,writeFile,mkdir,readdir,copyFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {injectAndroidHtml} from './inject.mjs';
import {productionHostCheckConfig} from './production-host-config.mjs';
const moduleDir=dirname(fileURLToPath(import.meta.url)),source=resolve(moduleDir,'..'),web=resolve(source,'www');
const output=resolve(process.argv[2]||'');
if(process.argv.length!==3||[source,web,resolve(source,'www-android')].includes(output)||output.startsWith(source+'/'))throw Error('Use a new source-only directory outside the build tree.');
await mkdir(output); // Fails rather than overwriting an existing directory.
const shell=await readFile(resolve(web,'index.html'),'utf8');
const anchor=/const FIREBASE_BASE_CONFIG\s*=\s*\{[\s\S]*?\};/g;
if([...shell.matchAll(anchor)].length!==1)throw Error('Unexpected Firebase config anchor');
const invalidConfig={apiKey:'invalid-host-check-no-login',authDomain:'host-check.zerostock.invalid',databaseURL:'https://host-check.zerostock.invalid',projectId:'zerostock-v6-produktiv',appId:'1:0:web:0000',messagingSenderId:'0'};
const sourceOnly=shell.replace(anchor,'const FIREBASE_BASE_CONFIG='+JSON.stringify(invalidConfig)+';')
  .replaceAll('zerostock-c5f5f-default-rtdb.europe-west1.firebasedatabase.app','host-check.zerostock.invalid')
  .replaceAll('zerostock-c5f5f','source-only-host-check')
  .replace('<script src="./native-updates.js"></script>','');
const html=injectAndroidHtml(sourceOnly,{productionHostCheck:true});
if(html.includes('zerostock-c5f5f')||!html.includes('invalid-host-check-no-login')||!html.includes('productionProfile:applyProductionHostProfile'))throw Error('Source check isolation failed');
const bundle=await build({entryPoints:[resolve(moduleDir,'production-host-entry.mjs')],bundle:true,format:'iife',define:{__ZEROSTOCK_TRACK_CONFIG__:JSON.stringify(productionHostCheckConfig)},platform:'browser',target:'es2022',write:false});
if(bundle.outputFiles.length!==1||!bundle.outputFiles[0].text.includes('TrackProductionDevice')||!bundle.outputFiles[0].text.includes('zeroStockProductionSession'))throw Error('Host integration bundle incomplete');
for(const name of await readdir(web)){if(!['index.html','native-updates.js','sw.js','update-config.json','database.rules.json'].includes(name))await copyFile(resolve(web,name),resolve(output,name));}
await writeFile(resolve(output,'index.html'),html);await writeFile(resolve(output,'container-track.js'),bundle.outputFiles[0].contents);
await writeFile(resolve(output,'SOURCE-ONLY.txt'),'ZeroStock V6 source-only host check. Fake Firebase config, no APK, no signing, no deployment.\n');
console.log('Separate source-only host check generated. No Capacitor webDir changes.');
