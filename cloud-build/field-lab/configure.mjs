import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {build} from 'esbuild';
const [manifest,gradle,strings,index,bundle,hashes]=['android/app/src/main/AndroidManifest.xml',
  'android/app/build.gradle','android/app/src/main/res/values/strings.xml','www-android/index.html','www-android/container-track.js','track-asset-hashes.json'];
function once(src,pattern,replacement){
  if([...src.matchAll(new RegExp(pattern.source,'g'))].length!==1)throw Error('Unexpected field APK template.');
  return src.replace(pattern,()=>replacement);
}
const report=JSON.parse(await readFile(hashes,'utf8'));
if(report.variant!=='pilot')throw Error('Field APK requires separately staged pilot assets.');
let xml=once(await readFile(manifest,'utf8'),/<uses-permission android:name="android.permission.INTERNET"\s*\/>/,
  '<uses-permission android:name="android.permission.INTERNET" tools:node="remove" />');
xml=once(xml,/<manifest xmlns:android="http:\/\/schemas\.android\.com\/apk\/res\/android">/,
  '<manifest xmlns:android="http://schemas.android.com/apk/res/android" xmlns:tools="http://schemas.android.com/tools">');
const buildFile=once(await readFile(gradle,'utf8'),/applicationId "ch\.zerogen\.zerostock\.pilot"/,'applicationId "ch.zerogen.zerostock.fieldlab"');
let labels=await readFile(strings,'utf8');
for(const name of ['app_name','title_activity_main']){
  labels=once(labels,new RegExp('<string name="'+name+'">ZeroStock Pilot</string>'),'<string name="'+name+'">ZeroStock Testlabor</string>');
}
const application=await build({entryPoints:['field-lab/main.mjs'],bundle:true,platform:'browser',format:'iife',target:'es2022',
  alias:{'node:crypto':'./field-lab/crypto.mjs'},inject:['field-lab/crypto.mjs'],write:false});
const contents=application.outputFiles[0].contents, shell=await readFile('field-lab/index.html','utf8');
for(const [filename,data] of [['index.html',shell],['container-track.js',contents]]){
  if(/zerostock-c5f5f|workers\.dev|identitytoolkit\.googleapis/.test(String(Buffer.from(data))))throw Error('Network configuration in offline test entry point.');
  report.android[filename]=createHash('sha256').update(data).digest('hex');
}
await Promise.all([writeFile(manifest,xml),writeFile(gradle,buildFile),writeFile(strings,labels),
  writeFile(index,shell),writeFile(bundle,contents),writeFile(hashes,JSON.stringify(report,null,2)+'\n')]);
