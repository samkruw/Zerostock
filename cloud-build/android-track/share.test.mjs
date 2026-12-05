import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

const result=await build({
  entryPoints:[new URL('./media.mjs',import.meta.url).pathname],bundle:true,format:'esm',write:false,platform:'node',
  plugins:[{name:'native-test-adapter',setup(build){
    build.onResolve({filter:/^@capacitor\//},args=>({path:args.path,namespace:'test-native'}));
    build.onLoad({filter:/.*/,namespace:'test-native'},()=>({contents:`
      export const Capacitor={getPlatform:()=> 'android'};
      export const registerPlugin=name=>{
        if(name!=='TrackMedia')throw Error('Unexpected plugin');
        return {shareAttachments:a=>globalThis.shareTest.share(a)};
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
const job={kt:'KT0007',reference:'ORDER0001',mode:'return',returnMeta:{order:'0001'},
  containers:[{number:'0003',photos:{content:{path:'container-track/test/photos/a.jpg',type:'image/jpeg'}}}]};
function setup(){
  const calls={writes:[],shares:[],permissions:[]};
  globalThis.shareTest={
    readFile:async()=>({data:Buffer.from('jpeg-photo').toString('base64')}),
    writeFile:async value=>calls.writes.push(value),
    share:async value=>calls.shares.push(value)
  };
  return {calls,media:createMedia({uid:'test',isCurrent:()=>true,approve:async p=>calls.permissions.push(p)})};
}
test('photos-only Share passes numbered JPG attachments and KT context to mail chooser',async()=>{
  const {calls,media}=setup();
  await media.exportJob(job,{includeWorkbook:false});
  assert.equal(calls.writes.length,1);
  assert(calls.writes[0].path.endsWith('/01-0003-01.jpg'));
  assert.equal(Buffer.from(calls.writes[0].data,'base64').toString(),'jpeg-photo');
  assert.equal(calls.shares.length,1);
  assert.deepEqual(calls.shares[0].files,calls.writes.map(v=>v.path));
  assert.equal(calls.writes[0].directory,'CACHE');
  assert.equal(calls.shares[0].dialogTitle,'Fotos per E-Mail teilen');
  assert(calls.shares[0].text.includes('KT0007'));
  assert(calls.permissions.includes('export')&&calls.permissions.includes('photos'));
});
test('existing combined export retains a real XLSX plus photos',async()=>{
  const {calls,media}=setup();
  await media.exportJob(job);
  assert.equal(calls.shares[0].files.length,2);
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
  assert(calls.writes[1].path.endsWith('/02-0003-01.jpg'));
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
  const calls=[];
  const {media}=setup();
  globalThis.shareTest.readFile=async req=>{calls.push(req.path);return {data:Buffer.from('jpg').toString('base64')};};
  const photo={type:'image/jpeg',contentHash:'a'.repeat(64)};
  await media.exportJob({...job,containers:[{number:'0003',photos:{content:photo}}]},{includeWorkbook:false});
  assert.deepEqual(calls,['container-track/test/photos/'+'a'.repeat(64)+'.jpg']);
});

test('a missing local photo does not open a text-only share',async()=>{
  const {calls,media}=setup();
  globalThis.shareTest.readFile=async()=>{throw Error('not local');};
  await assert.rejects(media.exportJob(job,{includeWorkbook:false}),/nicht gespeichert/);
  assert.equal(calls.shares.length,0);
});
