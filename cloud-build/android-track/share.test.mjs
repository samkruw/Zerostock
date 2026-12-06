import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mailPhotoBatchSize,mailPhotoMaxBytes} from './mail-photos.mjs';

const result=await build({
  entryPoints:[new URL('./media.mjs',import.meta.url).pathname],bundle:true,format:'esm',write:false,platform:'node',
  plugins:[{name:'native-test-adapter',setup(build){
    build.onResolve({filter:/^@capacitor\//},args=>({path:args.path,namespace:'test-native'}));
    build.onLoad({filter:/.*/,namespace:'test-native'},()=>({contents:`
      export const Capacitor={getPlatform:()=> 'android'};
      export const registerPlugin=name=>{
        if(name!=='TrackMedia')throw Error('Unexpected plugin');
        return {shareAttachments:a=>globalThis.shareTest.share(a),prepareEmailPhoto:a=>globalThis.shareTest.prepare(a)};
      };
      export const Directory={Data:'DATA',Cache:'CACHE'};
      export const Filesystem={
        readFile:a=>globalThis.shareTest.readFile(a),
        writeFile:a=>globalThis.shareTest.writeFile(a)
      };
      export const LocalNotifications={};
    `}));
  }}]
});
const {createMedia}=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));
const original='container-track/test/photos/'+'a'.repeat(64)+'.jpg';
const job={kt:'KT0007',reference:'ORDER0001',mode:'return',returnMeta:{order:'0001'},
  containers:[{number:'0003',photos:{content:{path:original,type:'image/jpeg'}}}]};
function setup(){
  const calls={writes:[],shares:[],permissions:[],prepares:[],reads:[]};
  globalThis.shareTest={
    readFile:async request=>{calls.reads.push(request);return {data:Buffer.from('jpeg-photo').toString('base64')};},
    prepare:async value=>{calls.prepares.push(value);return {bytes:42};},
    writeFile:async value=>calls.writes.push(value),
    share:async value=>calls.shares.push(value)
  };
  return {calls,media:createMedia({uid:'test',isCurrent:()=>true,approve:async p=>calls.permissions.push(p)})};
}
test('photos-only Share passes numbered JPG attachments and KT context to mail chooser',async()=>{
  const {calls,media}=setup();
  await media.exportJob(job,{includeWorkbook:false});
  assert.equal(calls.writes.length,0);
  assert.equal(calls.reads.length,0);
  assert.equal(calls.prepares.length,1);
  assert(calls.prepares[0].path.endsWith('/01-0003-01.jpg'));
  assert.equal(calls.prepares[0].source,original);
  assert.equal(calls.shares.length,1);
  assert.deepEqual(calls.shares[0].files,calls.prepares.map(v=>v.path));
  assert.equal(calls.shares[0].dialogTitle,'Fotos per E-Mail teilen');
  assert(calls.shares[0].text.includes('KT0007'));
  assert(calls.permissions.includes('export')&&calls.permissions.includes('photos'));
});
test('existing combined export retains a real XLSX plus photos',async()=>{
  const {calls,media}=setup();
  await media.exportJob(job);
  assert.equal(calls.shares[0].files.length,2);
  assert.equal(calls.prepares.length,0);
  assert.equal(Buffer.from(calls.writes.find(f=>f.path.endsWith('.jpg')).data,'base64').toString(),'jpeg-photo');
  const workbook=calls.writes.find(f=>f.path.endsWith('.xlsx'));
  assert.deepEqual([...Buffer.from(workbook.data,'base64').subarray(0,4)],[80,75,3,4]);
});
test('photos-only action refuses empty attachments and denied exports',async()=>{
  const {calls,media}=setup();
  await assert.rejects(media.exportJob({...job,containers:[]},{includeWorkbook:false}),/Keine Fotos/);
  assert.equal(calls.shares.length,0);
  const denied=createMedia({uid:'test',isCurrent:()=>true,approve:async()=>{throw Error('Denied');}});
  await assert.rejects(denied.exportJob(job),/Denied/);
  assert.equal(calls.shares.length,0);
});

test('equal serial labels on different containers retain separate attachments',async()=>{
  const {calls,media}=setup();
  await media.exportJob({...job,containers:[...job.containers,...job.containers]},{includeWorkbook:false});
  assert.equal(calls.shares[0].files.length,2);
  assert.equal(new Set(calls.shares[0].files).size,2);
  assert(calls.prepares[1].path.endsWith('/02-0003-01.jpg'));
});

test('ZIP export sends a single archive attachment through Android Share',async()=>{
  const {calls,media}=setup();
  await media.exportJob(job,{asArchive:true});
  assert.equal(calls.shares.length,1);
  assert.equal(calls.shares[0].files.length,1);
  assert.equal(calls.shares[0].dialogTitle,'ZIP-Archiv teilen');
  assert(calls.writes[0].path.endsWith('/KT0007.zip'));
  const archive=Buffer.from(calls.writes[0].data,'base64');
  assert.deepEqual([...archive.subarray(0,4)],[80,75,3,4]);
  assert(archive.includes(Buffer.from('KT0007/0003/01.jpg')));
  assert(archive.includes(Buffer.from('KT0007/KT0007.xlsx')));
});

test('photos with a top-level synced content hash resolve only inside the signed-in user folder',async()=>{
  const {calls,media}=setup();
  const photo={type:'image/jpeg',contentHash:'a'.repeat(64)};
  await media.exportJob({...job,containers:[{number:'0003',photos:{content:photo}}]},{includeWorkbook:false});
  assert.deepEqual(calls.prepares.map(entry=>entry.source),[original]);
});

test('a missing local photo does not open a text-only share',async()=>{
  const {calls,media}=setup();
  globalThis.shareTest.prepare=async()=>{throw Error('Das Foto ist nicht auf diesem Gerät gespeichert.');};
  await assert.rejects(media.exportJob(job,{includeWorkbook:false}),/nicht auf diesem Gerät gespeichert/);
  assert.equal(calls.shares.length,0);
});


test('mail parts are explicit, ordered, independently shareable and capped at twelve photos each',async()=>{
  const {calls,media}=setup();
  const large={...job,containers:Array.from({length:mailPhotoBatchSize+1},()=>job.containers[0])};
  await media.exportJob(large,{includeWorkbook:false});
  assert.equal(calls.shares.length,1);
  assert.equal(calls.shares[0].files.length,mailPhotoBatchSize);
  assert.equal(calls.shares[0].title,'KT0007 · Teil 1/2');
  await media.exportJob(large,{includeWorkbook:false,mailPart:1});
  assert.equal(calls.shares[1].title,'KT0007 · Teil 2/2');
  assert.equal(calls.shares[1].files.length,1);
  assert(calls.shares[1].files[0].endsWith('/13-0003-01.jpg'));
  await assert.rejects(media.exportJob(large,{includeWorkbook:false,mailPart:2}),/Mail-Teil/);
  assert.equal(calls.shares.length,2);
});

test('an oversized prepared attachment or another profile path never reaches Android Share',async()=>{
  const {calls,media}=setup();
  globalThis.shareTest.prepare=async()=>({bytes:mailPhotoMaxBytes+1});
  await assert.rejects(media.exportJob(job,{includeWorkbook:false}),/Mailgrösse/);
  await assert.rejects(media.exportJob({...job,containers:[{number:'0003',photos:{
    content:{path:original.replace('/test/','/other/')}}}]},{includeWorkbook:false}),/Ungültiger Fotopfad/);
  assert.equal(calls.shares.length,0);
});
