// Explicit non-distributable integration build. Reuse the fake source-only
// host, with network removed by the native configurator. Never production config.
import {readFile,cp,access} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
const dir=dirname(fileURLToPath(import.meta.url)),root=resolve(dir,'..'),web=resolve(root,'www-android');
if(process.argv.length!==3||process.env.ZEROSTOCK_UNSIGNED_CHECK!=='1')throw Error('Unsigned check explicitly required.');
const config=JSON.parse(await readFile(resolve(root,'capacitor.config.json'),'utf8'));
if(config.appId!=='ch.zerogen.zerostock'||config.webDir!=='www-android')throw Error('Unexpected production package or web path.');
try{await access(web);throw Error('Existing Android web assets may not be replaced.');}catch(e){if(e.code!=='ENOENT')throw e;}
const outside=resolve(process.argv[2]);
execFileSync(process.execPath,[resolve(dir,'stage-production-host-check.mjs'),outside],{stdio:'inherit'});
const html=await readFile(resolve(outside,'index.html'),'utf8'),mark=await readFile(resolve(outside,'SOURCE-ONLY.txt'),'utf8');
if(!html.includes('invalid-host-check-no-login')||!mark.includes('Fake Firebase config'))throw Error('Missing offline check marker');
await cp(outside,web,{recursive:true,force:false,errorOnExist:true});
console.log('Unsigned-only native stage: no real Firebase configuration.');
