import {readFile,writeFile,copyFile} from 'node:fs/promises';
import path from 'node:path';
const root = path.resolve(process.argv[2]);
const folder = path.join(root,'app/src/main/java/ch/zerogen/zerostock');
await copyFile(new URL('./TrackIntegrityPlugin.java',import.meta.url), path.join(folder,'TrackIntegrityPlugin.java'));
const gradle = path.join(root,'app/build.gradle');
let src = await readFile(gradle,'utf8');
if (!src.includes('com.google.android.play:integrity:')) {
  if (!src.includes('dependencies {')) throw Error('Android dependencies block missing');
  await writeFile(gradle,src.replace('dependencies {','dependencies {\n    implementation "com.google.android.play:integrity:1.4.0"'));
}
const activity = path.join(folder,'MainActivity.java');
src = await readFile(activity,'utf8');
if (!src.includes('registerPlugin(TrackIntegrityPlugin.class)')) {
  const register = 'registerPlugin(TrackIntegrityPlugin.class);';
  if (src.includes('super.onCreate(')) src = src.replace('super.onCreate(', register+'\n        super.onCreate(');
  else if (/extends BridgeActivity\s*\{/.test(src)) src = src.replace(/extends BridgeActivity\s*\{/, 'extends BridgeActivity {\n    @Override public void onCreate(android.os.Bundle state) {\n        '+register+'\n        super.onCreate(state);\n    }\n');
  else throw Error('BridgeActivity missing');
  await writeFile(activity,src);
}
