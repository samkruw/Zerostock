import {readFile,writeFile,copyFile} from 'node:fs/promises';
import {registerProductionDevice} from './configure-production-unsigned-check.mjs';
if(process.env.ZEROSTOCK_SIGNED_TEST_APPROVAL!=='approved-test-only'||process.argv.length!==2)throw Error('Signed test candidate approval missing.');
const base='android/app',folder=base+'/src/main/java/ch/zerogen/zerostock';
const gradle=await readFile(base+'/build.gradle','utf8'),manifest=await readFile(base+'/src/main/AndroidManifest.xml','utf8');
if(!/applicationId\s+["']ch\.zerogen\.zerostock["']/.test(gradle)||gradle.includes('signingConfigs')||
  !manifest.includes('android:allowBackup="false"')||!manifest.includes('android:usesCleartextTraffic="false"')||
  !manifest.includes('android.permission.INTERNET')||manifest.includes('tools:node="remove"'))throw Error('Unexpected package, signing or network settings.');
const marker=await readFile('www-android/CANDIDATE-ONLY.txt','utf8'),html=await readFile('www-android/index.html','utf8');
if(!marker.includes('Signed test APK candidate')||html.includes('invalid-host-check-no-login')||!html.includes('zerostock-v6-produktiv'))throw Error('Real candidate stage required.');
for(const name of ['ProductionAdminProofPolicy.java','ProductionNativeDevicePolicy.java','TrackProductionDevicePlugin.java'])
 await copyFile(new URL('./'+name,import.meta.url),folder+'/'+name);
const activity=folder+'/MainActivity.java';
await writeFile(activity,registerProductionDevice(await readFile(activity,'utf8')));
console.log('Candidate bridge configured; no signing or deployment at this step.');
