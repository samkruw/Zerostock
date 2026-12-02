import {readFile, writeFile, copyFile} from 'node:fs/promises';
import path from 'node:path';

const android=path.resolve(process.argv[2]);
const folder=path.join(android,'app/src/main/java/ch/zerogen/zerostock');
await copyFile(new URL('./TrackMediaPlugin.java',import.meta.url),path.join(folder,'TrackMediaPlugin.java'));
async function insert(file,marker,check,addition) {
  const source=await readFile(file,'utf8');
  if(source.includes(check))return;
  if(source.split(marker).length!==2)throw new Error('Unerwartete Android-Vorlage: '+file);
  await writeFile(file,source.replace(marker,addition));
}
await insert(path.join(android,'app/build.gradle'),'dependencies {','com.google.mlkit:text-recognition:','dependencies {\n    implementation "com.google.mlkit:text-recognition:16.0.1"');
const activity=path.join(folder,'MainActivity.java');
const java=await readFile(activity,'utf8');
const register='registerPlugin(TrackMediaPlugin.class);';
if(java.includes('super.onCreate('))await insert(activity,'super.onCreate(',register,register+'\n        super.onCreate(');
else await insert(activity,'extends BridgeActivity {',register,'extends BridgeActivity {\n    @Override public void onCreate(android.os.Bundle state) {\n        '+register+'\n        super.onCreate(state);\n    }\n');
const manifest=path.join(android,'app/src/main/AndroidManifest.xml');
await insert(manifest,'</activity>','android:host="onedrive"',`    <intent-filter>
                <action android:name="android.intent.action.VIEW"/>
                <category android:name="android.intent.category.DEFAULT"/>
                <category android:name="android.intent.category.BROWSABLE"/>
                <data android:scheme="ch.zerogen.zerostock" android:host="onedrive" android:path="/auth"/>
            </intent-filter>
        </activity>`);
