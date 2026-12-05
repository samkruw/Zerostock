import {readFile, writeFile, copyFile} from 'node:fs/promises';
import path from 'node:path';

const android=path.resolve(process.argv[2]);
const folder=path.join(android,'app/src/main/java/ch/zerogen/zerostock');
for(const file of ['TrackMediaPlugin.java','TrackLiveScanActivity.java','StablePlate.java'])
  await copyFile(new URL('./'+file,import.meta.url),path.join(folder,file));
async function insert(file,marker,check,addition) {
  const source=await readFile(file,'utf8');
  if(source.includes(check))return;
  if(source.split(marker).length!==2)throw new Error('Unerwartete Android-Vorlage: '+file);
  await writeFile(file,source.replace(marker,addition));
}
await insert(path.join(android,'app/build.gradle'),'dependencies {','com.google.mlkit:text-recognition:','dependencies {\n    implementation "com.google.mlkit:text-recognition:16.0.1"');
const gradle=path.join(android,'app/build.gradle');
const camera=['camera-core','camera-camera2','camera-lifecycle','camera-view']
  .map(name=>'    implementation "androidx.camera:'+name+':1.5.2"').join('\n');
await insert(gradle,'dependencies {','androidx.camera:camera-view:', 'dependencies {\n'+camera);
await insert(path.join(android,'app/src/main/AndroidManifest.xml'),'</application>',
  'android:name=".TrackLiveScanActivity"',
  '<activity android:name=".TrackLiveScanActivity" android:exported="false" />\n    </application>');
const activity=path.join(folder,'MainActivity.java');
const java=await readFile(activity,'utf8');
const register='registerPlugin(TrackMediaPlugin.class);';
if(java.includes('super.onCreate('))await insert(activity,'super.onCreate(',register,register+'\n        super.onCreate(');
else await insert(activity,'extends BridgeActivity {',register,'extends BridgeActivity {\n    @Override public void onCreate(android.os.Bundle state) {\n        '+register+'\n        super.onCreate(state);\n    }\n');
