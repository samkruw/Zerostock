import {readFile,writeFile,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
export function protectManifest(value){
 if(!value.includes('android:allowBackup="false"')||!value.includes('android:usesCleartextTraffic="false"')||value.includes('xmlns:tools='))throw Error('Unexpected base Android manifest.');
 const root='<manifest xmlns:android="http://schemas.android.com/apk/res/android">';
 if(value.split(root).length!==2)throw Error('Unexpected manifest anchor.');
 const next=value.replace(root,root.slice(0,-1)+' xmlns:tools="http://schemas.android.com/tools">');
 const permission=/<uses-permission android:name="android\.permission\.INTERNET"\s*\/>/g;
 if([...next.matchAll(permission)].length!==1)throw Error('Unexpected network permission.');
 return next.replace(permission,'<uses-permission android:name="android.permission.INTERNET" tools:node="remove" />');
}
export function registerProductionDevice(source){
 if(!source.includes('extends BridgeActivity')||source.includes('TrackPilotDevicePlugin')||source.includes('TrackProductionDevicePlugin'))throw Error('Unexpected bridge host.');
 const register='registerPlugin(TrackProductionDevicePlugin.class);';
 if(source.includes('super.onCreate(')){
   if(source.split('super.onCreate(').length!==2)throw Error('Ambiguous onCreate.');
   return source.replace('super.onCreate(',register+'\n        super.onCreate(');
 }
 const anchor=/extends BridgeActivity\s*\{/;
 if(!anchor.test(source))throw Error('BridgeActivity missing.');
 return source.replace(anchor,'extends BridgeActivity {\n    @Override public void onCreate(android.os.Bundle state) {\n        '+register+'\n        super.onCreate(state);\n    }\n');
}
async function configure(){
 if(process.env.ZEROSTOCK_UNSIGNED_CHECK!=='1'||process.argv.length!==2)throw Error('Unsigned check explicitly required.');
 const base='android/app',web='www-android',folder=base+'/src/main/java/ch/zerogen/zerostock';
 const gradle=await readFile(base+'/build.gradle','utf8');
 if(!/applicationId\s+["']ch\.zerogen\.zerostock["']/.test(gradle)||gradle.includes('signingConfigs'))throw Error('Unexpected package or signing config.');
 const html=await readFile(web+'/index.html','utf8'),marker=await readFile(web+'/SOURCE-ONLY.txt','utf8');
 if(!html.includes('invalid-host-check-no-login')||!marker.includes('Fake Firebase config'))throw Error('Fake source-only stage required.');
 for(const name of ['ProductionAdminProofPolicy.java','ProductionNativeDevicePolicy.java','TrackProductionDevicePlugin.java'])
   await copyFile(new URL('./'+name,import.meta.url),folder+'/'+name);
 const activity=folder+'/MainActivity.java',manifest=base+'/src/main/AndroidManifest.xml';
 await writeFile(activity,registerProductionDevice(await readFile(activity,'utf8')));
 await writeFile(manifest,protectManifest(await readFile(manifest,'utf8')));
 console.log('Production device bridge registered inside unsigned, network-disabled compile check.');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await configure();
