import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';

const manifest='android/app/src/main/AndroidManifest.xml';
const gradle='android/app/build.gradle';
const strings='android/app/src/main/res/values/strings.xml';
const index='www-android/index.html';
const hashes='track-asset-hashes.json';
function replaceOnce(text,regexp,replacement){
  if([...text.matchAll(new RegExp(regexp.source,'g'))].length!==1)throw Error('Install-check template mismatch.');
  return text.replace(regexp,()=>replacement);
}
const report=JSON.parse(await readFile(hashes,'utf8'));
if(report.variant!=='pilot')throw Error('Stage an isolated pilot before applying install-check mode.');
let xml=replaceOnce(await readFile(manifest,'utf8'),/<uses-permission android:name="android.permission.INTERNET"\s*\/>/,
  '<uses-permission android:name="android.permission.INTERNET" tools:node="remove" />');
xml=replaceOnce(xml,/<manifest xmlns:android="http:\/\/schemas\.android\.com\/apk\/res\/android">/,
  '<manifest xmlns:android="http://schemas.android.com/apk/res/android" xmlns:tools="http://schemas.android.com/tools">');
const build=replaceOnce(await readFile(gradle,'utf8'),/applicationId "ch\.zerogen\.zerostock\.pilot"/,'applicationId "ch.zerogen.zerostock.pilot.installcheck"');
let labels=await readFile(strings,'utf8');
for(const name of ['app_name','title_activity_main']){
  labels=replaceOnce(labels,new RegExp('<string name="'+name+'">ZeroStock Pilot</string>'),'<string name="'+name+'">ZeroStock Installtest</string>');
}
const shell=`<!doctype html><html lang="de-CH"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ZeroStock Installtest</title><style>body{background:#102d29;color:#fff;font:1rem system-ui;margin:0;min-height:100svh;display:grid;place-items:center}
main{padding:2rem;max-width:28rem}p{line-height:1.5}</style><main><h1>ZeroStock Installtest</h1>
<p>Die Test-App wurde erfolgreich geöffnet.</p><p>Dieser GitHub-Build prüft nur Installation und Start. Login, Kamera und Datenabgleich sind in diesem Build deaktiviert.</p>
<p>Die Arbeits-App bleibt separat installiert.</p></main></html>`;
report.android['index.html']=createHash('sha256').update(shell).digest('hex');
await Promise.all([writeFile(manifest,xml),writeFile(gradle,build),writeFile(strings,labels),
  writeFile(index,shell),writeFile(hashes,JSON.stringify(report,null,2)+'\n')]);
