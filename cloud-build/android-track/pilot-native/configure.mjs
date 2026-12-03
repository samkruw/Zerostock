import {readFile,writeFile,copyFile} from 'node:fs/promises';

const app='android/app';
const build=await readFile(app+'/build.gradle','utf8');
if(!/\bapplicationId\s+["']ch\.zerogen\.zerostock\.pilot["']/.test(build)){
  throw Error('Configure the isolated pilot Android app ID before registering the device plugin.');
}
const folder=app+'/src/main/java/ch/zerogen/zerostock';
const file=folder+'/MainActivity.java';
const src=await readFile(file,'utf8');
if(!src.includes('extends BridgeActivity'))throw Error('BridgeActivity missing.');
await copyFile(new URL('./TrackPilotDevicePlugin.java',import.meta.url),folder+'/TrackPilotDevicePlugin.java');
const register='registerPlugin(TrackPilotDevicePlugin.class);';
if(!src.includes(register)){
  const next=src.includes('super.onCreate(') ? src.replace('super.onCreate(',register+'\n        super.onCreate(') :
    src.replace(/extends BridgeActivity\s*\{/, 'extends BridgeActivity {\n    @Override public void onCreate(android.os.Bundle state) {\n        '+register+'\n        super.onCreate(state);\n    }\n');
  await writeFile(file,next);
}
