// Explicit test-APK build only, never a deployment. Public Firebase client
// configuration arrives from an Actions secret (not source or logs). No
// Firebase service-account credential is accepted or embedded.
import {readFile,writeFile,cp,access,unlink} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
export function publicFirebaseConfig(text){
  let c;try{c=JSON.parse(text);}catch{throw Error('Public Firebase client configuration missing or invalid.');}
  const fields=['apiKey','authDomain','databaseURL','projectId','appId','messagingSenderId','storageBucket','measurementId'];
  if(!c||typeof c!=='object'||Array.isArray(c)||Object.keys(c).some(k=>!fields.includes(k))||
     c.projectId!=='zerostock-v6-produktiv'||c.authDomain!=='zerostock-v6-produktiv.firebaseapp.com'||
     c.databaseURL?.replace(/\/$/,'')!=='https://zerostock-v6-produktiv-default-rtdb.europe-west1.firebasedatabase.app'||
     typeof c.apiKey!=='string'||!/^AIza[A-Za-z0-9_-]{20,90}$/.test(c.apiKey)||
     typeof c.appId!=='string'||!/^1:[0-9]{5,20}:web:[A-Za-z0-9]{8,64}$/.test(c.appId)||
     typeof c.messagingSenderId!=='string'||!/^\d{5,20}$/.test(c.messagingSenderId)||c.appId.split(':')[1]!==c.messagingSenderId)
    throw Error('Public Firebase configuration does not match the production project.');
  // No Storage, Analytics or Gemini: only SDK settings needed for standard Auth.
  return Object.fromEntries(['apiKey','authDomain','databaseURL','projectId','appId','messagingSenderId'].map(k=>[k,c[k]]));
}
async function stage(){
 const dir=dirname(fileURLToPath(import.meta.url)),root=resolve(dir,'..'),web=resolve(root,'www-android');
 if(process.argv.length!==3||process.env.ZEROSTOCK_SIGNED_TEST_APPROVAL!=='approved-test-only')throw Error('Signed test candidate approval marker missing.');
 const cap=JSON.parse(await readFile(resolve(root,'capacitor.config.json'),'utf8'));
 if(cap.appId!=='ch.zerogen.zerostock'||cap.webDir!=='www-android')throw Error('Unexpected package.');
 try{await access(web);throw Error('Existing Android web assets may not be replaced.');}catch(e){if(e.code!=='ENOENT')throw e;}
 const config=publicFirebaseConfig(process.env.ZEROSTOCK_PRODUCTION_FIREBASE_CONFIG_JSON);
 const outside=resolve(process.argv[2]);execFileSync(process.execPath,[resolve(dir,'stage-production-host-check.mjs'),outside],{stdio:'inherit'});
 const path=resolve(outside,'index.html'),html=await readFile(path,'utf8');
 const anchor=/const FIREBASE_BASE_CONFIG\s*=\s*\{[\s\S]*?\};/g;
 if([...html.matchAll(anchor)].length!==1||!html.includes('invalid-host-check-no-login'))throw Error('Fake source stage missing.');
 const next=html.replace(anchor,()=> 'const FIREBASE_BASE_CONFIG='+JSON.stringify(config)+';');
 if(next.includes('invalid-host-check-no-login')||next.includes('zerostock-c5f5f'))throw Error('Unexpected Firebase configuration.');
 await writeFile(path,next);await unlink(resolve(outside,'SOURCE-ONLY.txt'));
 await writeFile(resolve(outside,'CANDIDATE-ONLY.txt'),'Signed test APK candidate; no automatic updates or deployment. Separate device or backup required.\n');
 await cp(outside,web,{recursive:true,force:false,errorOnExist:true});
 console.log('Configured production-bound test-APK source. Public client config not printed. No deployment.');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await stage();
