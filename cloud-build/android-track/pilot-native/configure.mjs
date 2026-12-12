import {readFile,writeFile,copyFile} from 'node:fs/promises';
import {pilotGradle,pilotStrings} from '../pilot.mjs';

const rehearsal=process.argv.includes('--warehouse-rehearsal');
if(process.argv.length!==2+Number(rehearsal))throw Error('Unknown device plugin configuration.');
const rehearsalId='ch.zerogen.zerostock.rehearsal';
const pilotId='ch.zerogen.zerostock.pilot';

const app='android/app';
let build=await readFile(app+'/build.gradle','utf8');
if(rehearsal){
  const manifest=JSON.parse(await readFile('track-asset-hashes.json','utf8'));
  if(manifest.variant!=='warehouse-rehearsal')throw Error('Rehearsal assets required.');
  if(!/\bapplicationId\s+["']ch\.zerogen\.zerostock\.rehearsal["']/.test(build)){
    const values=app+'/src/main/res/values/strings.xml';
    const strings=pilotStrings(await readFile(values,'utf8')).replaceAll(pilotId,rehearsalId).replaceAll('ZeroStock Pilot','ZeroStock Vorschau');
    build=pilotGradle(build).replaceAll(pilotId,rehearsalId);
    await writeFile(values,strings);
    await writeFile(app+'/build.gradle',build);
  }
}else if(!/\bapplicationId\s+["']ch\.zerogen\.zerostock\.pilot["']/.test(build)){
  throw Error('Configure the isolated pilot Android app ID before registering the device plugin.');
}
const folder=app+'/src/main/java/ch/zerogen/zerostock';
const file=folder+'/MainActivity.java';
const src=await readFile(file,'utf8');
if(!src.includes('extends BridgeActivity'))throw Error('BridgeActivity missing.');
const pluginSource=new URL('./TrackPilotDevicePlugin.java',import.meta.url),pluginTarget=folder+'/TrackPilotDevicePlugin.java';
await copyFile(new URL('./AdminOfflineLabProof.java',import.meta.url),folder+'/AdminOfflineLabProof.java');
if(rehearsal){
  const source=(await readFile(pluginSource,'utf8')).replaceAll(pilotId,rehearsalId)
    .replace('zerostock.track.pilot.device.v1','zerostock.track.rehearsal.device.v1')
    .replace('hardwaregeschützten Pilotschlüssel','hardwaregeschützten Geräteschlüssel')
    .replace('Pilotsignatur','Gerätesignatur');
  await writeFile(pluginTarget,source);
}else{
  await copyFile(pluginSource,pluginTarget);
}
const register='registerPlugin(TrackPilotDevicePlugin.class);';
if(!src.includes(register)){
  const next=src.includes('super.onCreate(') ? src.replace('super.onCreate(',register+'\n        super.onCreate(') :
    src.replace(/extends BridgeActivity\s*\{/, 'extends BridgeActivity {\n    @Override public void onCreate(android.os.Bundle state) {\n        '+register+'\n        super.onCreate(state);\n    }\n');
  await writeFile(file,next);
}
