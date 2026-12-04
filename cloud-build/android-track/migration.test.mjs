import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import vm from 'node:vm';
import {prepareImport,isImportedJob,isReadOnlyImportedJob} from './migration.mjs';
import {createTrackStore} from './store.mjs';
import {canBookReturn} from './return-stock.mjs';

const source=await readFile(new URL('./tests/backup-exporter.js',import.meta.url),'utf8');
const window={};
vm.runInNewContext(source,{window,TextEncoder,crypto,Uint8Array,DataView,Blob,File,Object,Array,Number,Error,JSON,Date});
function sqlite(){
  const db=new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE track_records(uid TEXT,kind TEXT,id TEXT,kt TEXT,revision INTEGER,body TEXT,PRIMARY KEY(uid,kind,id));
  CREATE TABLE track_events(seq INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT,event_id TEXT,kind TEXT,record_id TEXT,kt TEXT,base_revision INTEGER,created_at INTEGER,state TEXT,body TEXT,UNIQUE(uid,event_id));`);
  return {query:async(s,v=[])=>db.prepare(s).all(...v),run:async(s,v=[])=>db.prepare(s).run(...v),begin:async()=>db.exec('BEGIN'),commit:async()=>db.exec('COMMIT'),rollback:async()=>db.exec('ROLLBACK')};
}
const fixture=async()=>{
  const blob=new Blob(['photo'],{type:'image/jpeg'});
  const jobs=[
    {jobId:'ret',mode:'return',reference:'00194',containerCount:1,createdAt:1,returnMeta:{order:'not KT'},
      uploadStatus:'historic',history:[{at:1,text:'created'}],containers:[{number:'0004',photos:{content:{blob}},completedAt:9}]},
    {jobId:'draft',mode:'delivery',reference:'D-01',containerCount:1,deliveryMeta:{zrh:'KT0007',loggerReminderId:'timer-id'},
      containers:[{number:'0003',photos:{empty:{blob}},completedAt:null}]},
    {jobId:'open-return',mode:'return',reference:'R-01',containerCount:1,returnMeta:{kt:'KT0007'},
      containers:[{number:'0005',photos:{},completedAt:null}]},
  ];
  return window.ContainerTrackBackup.create(jobs,{'containertrack-v15-logger-reminders':JSON.stringify([
    {id:'timer-id',jobId:'draft',reference:'D-01',dueAt:10,createdAt:1,notificationSent:true}
  ])});
};
function mediaAdapter(log,expectedBackup){
  const describePhoto=async blob=>{
    const hash=Buffer.from(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())).toString('hex');
    return {path:`container-track/pilot/photos/${hash}.jpg`,size:blob.size,type:blob.type,capturedAt:0};
  };
  return {
    describePhoto,
    async saveMigrationBackup(source){assert.equal(source,expectedBackup);log.push('backup');},
    async importPhoto({blob}){assert.equal(log[0],'backup');log.push('photo');return describePhoto(blob);}
  };
}

test('legacy numeric Return Number needs reviewed KT; open imports resume while archived ones stay read-only',async()=>{
  const store=createTrackStore({uid:'pilot',can:()=>true,isCurrent:()=>true,database:sqlite()});
  const source=await fixture(),log=[],media=mediaAdapter(log,source);
  const opts={store,media,uid:'pilot'};
  const preview=await prepareImport(source,opts);
  assert.deepEqual(preview.report.unmapped,[{id:'ret',reference:'00194',kind:'job'}]);
  assert.equal(preview.report.canCommit,false);
  await assert.rejects(preview.commit(),/Testmigration/);
  assert.equal((await store.listJobs()).length,0);
  const links={ret:'KT0007'};
  const reviewed=await prepareImport(source,{...opts,links});
  assert.equal(reviewed.report.resumable,2);
  assert.equal(reviewed.report.archived,1);
  assert.equal(log.length,0);
  assert.equal((await reviewed.commit()).inserted,4);
  assert.equal(log[0],'backup');
  assert.deepEqual((await store.listOrders()).map(o=>o.kt),['KT0007']);
  const ret=await store.getJob('ret'),draft=await store.getJob('draft');
  assert.equal(ret.reference,'00194');
  assert.equal(ret.uploadStatus,'historic');
  assert.deepEqual(ret.history,[{at:1,text:'created'}]);
  assert.ok(ret.containers[0].photos.content.blob.path.endsWith('.jpg'));
  assert.equal(isImportedJob(draft),true);
  assert.equal(isReadOnlyImportedJob(draft),false);
  assert.equal(isReadOnlyImportedJob(ret),true);
  assert.equal((await store.getTimers('KT0007'))[0].notificationSent,true);
  const openReturn=await store.getJob('open-return');
  openReturn.containers[0].photos.content={contentHash:'demo'};
  openReturn.containers[0].completedAt=25;
  assert.equal(canBookReturn(openReturn,0),false,'No legacy return can book stock');
  await store.saveJob(openReturn.kt,openReturn,{expectedRevision:openReturn.revision});
  const again=await prepareImport(source,{...opts,links});
  assert.equal(again.report.duplicates,4);
  assert.equal((await again.commit()).inserted,0);
  assert.equal((await store.getJob('open-return')).containers[0].completedAt,25);
  const wrong=await prepareImport(source,{...opts,links:{ret:'KT999'}});
  assert.equal(wrong.report.conflicts,1);
  assert.equal(wrong.report.canCommit,false);
});

test('preflight rejects repeated IDs and saving the original backup is a hard dependency',async()=>{
  const store=createTrackStore({uid:'pilot',can:()=>true,isCurrent:()=>true,database:sqlite()});
  const repeated={jobId:'dup',mode:'return',kt:'KT0007',reference:'R-01',containers:[]};
  const source=await window.ContainerTrackBackup.create([repeated,repeated],{});
  const duplicate=await prepareImport(source,{store,media:{},uid:'pilot'});
  assert.equal(duplicate.report.conflicts,1);
  assert.equal(duplicate.report.canCommit,false);
  const single=await window.ContainerTrackBackup.create([repeated],{});
  const preview=await prepareImport(single,{store,media:{saveMigrationBackup:async()=>{throw Error('disk full');}},uid:'pilot'});
  await assert.rejects(preview.commit(),/disk full/);
  assert.equal((await store.listJobs()).length,0);
});

test('remote correction keeps exactly matching local photos, separate history metadata and no stale fields',async()=>{
  const h='a'.repeat(64),newHash='b'.repeat(64),path=`container-track/pilot/photos/${h}.jpg`;
  const original={kt:'KT0007',jobId:'job',mode:'return',reference:'R1',operationDate:'2026-12-04',containers:[
    {number:'00235',photos:{content:{path,capturedAt:1},other:{blob:{path,capturedAt:1}},
      wrong:{path},otherUid:{path:path.replace('/pilot/','/other/')}}}
  ]};
  const corrected=structuredClone(original);
  corrected.operationDate='2026-12-05';
  corrected.containers[0].photos={
    content:{contentHash:h,capturedAt:3},other:{blob:{contentHash:h,capturedAt:5}},
    wrong:{contentHash:newHash},otherUid:{contentHash:h}
  };
  const event={eventId:'audit',actorUid:'other',historyId:'history',kind:'job',id:'job',kt:'KT0007',at:25,revision:2,body:corrected,dateCorrection:{from:'2026-12-04',to:'2026-12-05'}};
  const store=createTrackStore({uid:'pilot',can:()=>true,isCurrent:()=>true,database:sqlite(),gateway:{
    sync:async()=>({revision:1}),list:async()=>({records:[{kind:'job',id:'job',kt:'KT0007',revision:2,body:corrected}],events:[event]})
  }});
  await store.saveJob('KT0007',original,{expectedRevision:0});
  await store.sync();
  const result=await store.getJob('job'),photos=result.containers[0].photos;
  assert.equal(result.operationDate,'2026-12-05');
  assert.deepEqual(photos.content,{path,contentHash:h,capturedAt:3});
  assert.deepEqual(photos.other.blob,{path,contentHash:h,capturedAt:5});
  assert.equal(photos.wrong.path,undefined);
  assert.equal(photos.otherUid.path,undefined);
  const audit=(await store.listHistory('KT0007')).find(e=>e.eventId==='remote-history');
  assert.deepEqual(audit.dateCorrection,event.dateCorrection);
  assert.equal(audit.body._auditDateCorrection,undefined);
});
