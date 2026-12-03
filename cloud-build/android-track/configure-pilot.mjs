import {readFile,writeFile} from 'node:fs/promises';
import {pilotGradle,pilotStrings} from './pilot.mjs';

const staged=JSON.parse(await readFile('track-asset-hashes.json','utf8'));
if(staged.variant!=='pilot') throw new Error('Refusing to change Android app ID without separately staged pilot assets.');
const gradle='android/app/build.gradle';
const strings='android/app/src/main/res/values/strings.xml';
const build=pilotGradle(await readFile(gradle,'utf8'));
const labels=pilotStrings(await readFile(strings,'utf8'));
await writeFile(gradle,build);
await writeFile(strings,labels);
