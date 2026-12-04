import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createTrackStore} from './store.mjs';
import {normalizeKT,warehouseLinks} from './model.mjs';
import {readBackup} from './migration.mjs';
import {DELIVERY_STEPS,RETURN_STEPS,mayExport} from './workflow.mjs';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

function adapter(){
  const db=new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE track_records(uid TEXT,kind TEXT,id TEXT,kt TEXT,revision INTEGER,body TEXT,PRIMARY KEY(uid,kind,id));
    CREATE TABLE track_events(seq INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT,event_id TEXT,kind TEXT,record_id TEXT,kt TEXT,base_revision INTEGER,created_at INTEGER,state TEXT,body TEXT,UNIQUE(uid,event_id));`);
  return {query:async(s,v=[])=>db.prepare(s).all(...v),run:async(s,v=[])=>db.prepare(s).run(...v),
    begin:async()=>db.exec('BEGIN'),commit:async()=>db.exec('COMMIT'),rollback:async()=>db.exec('ROLLBACK')};
}
test('KT identity keeps zeros and simultaneous creates have one root',async()=>{
  const store=createTrackStore({uid:'one',can:()=>true,isCurrent:()=>true,database:adapter()});
  await Promise.all([store.ensureOrder('kt 0007'),store.ensureOrder('KT0007')]);
  assert.equal(normalizeKT('0007'),'KT0007');
  assert.equal((await store.listOrders()).length,1);
  assert.equal((await store.listHistory('0007')).length,1);
});
test('account isolation and revision conflicts preserve local edits',async()=>{
  const db=adapter();
  let current=true;
  const a=createTrackStore({uid:'a',can:()=>true,isCurrent:()=>current,database:db});
  const b=createTrackStore({uid:'b',can:()=>true,isCurrent:()=>true,database:db});
  const first=await a.saveJob('0001',{jobId:'job',reference:'R1',mode:'return',containers:[]});
  assert.equal((await b.listJobs()).length,0);
  await a.saveJob('0001',{...first,reference:'R2'});
  await assert.rejects(a.saveJob('0001',{...first,reference:'stale'}),/Versionskonflikt/);
  current=false;assert.throws(()=>a.listJobs(),/Kein Zugriff/);
});
test('retried sync retains event identity after lost response',async()=>{
  const attempts=[];let failed=true;
  const store=createTrackStore({uid:'one',can:()=>true,isCurrent:()=>true,database:adapter(),
    gateway:{sync:async c=>{attempts.push(c.eventId);if(failed){failed=false;throw Error('offline');}return {revision:1};},list:async()=>({records:[]})}});
  await store.ensureOrder('KT0001');
  await assert.rejects(store.sync(),/offline/);
  await store.sync();
  assert.equal(attempts[0],attempts[1]);
});
test('backup restores original photos and catches corrupt bytes',async()=>{
  const window={};
  vm.runInNewContext(await readFile(new URL('./tests/backup-exporter.js',import.meta.url),'utf8'),
    {window,TextEncoder,crypto,Uint8Array,DataView,Blob,File,Object,Array,Number,Error,JSON,Date});
  const jobs=[{jobId:'legacy',mode:'delivery',reference:'ORDER01',deliveryMeta:{zrh:'KT0001'},containers:[{number:'0007',photos:{old:{blob:new Blob(['photo'],{type:'image/jpeg'})}}}]}];
  const blob=await window.ContainerTrackBackup.create(jobs,{'containertrack-v15-logger-reminders':'[]'});
  const parsed=await readBackup(blob);
  assert.equal(await parsed.manifest.jobs[0].containers[0].photos.old.blob.text(),'photo');
  const bytes=new Uint8Array(await blob.arrayBuffer());bytes[bytes.length-1]^=1;
  await assert.rejects(readBackup(new Blob([bytes])),/Prüfsumme/);
});
test('legacy photo cardinality and warehouse reference joins survive',()=>{
  assert.equal(DELIVERY_STEPS.length,6);assert.equal(RETURN_STEPS.length,1);
  assert(mayExport({imported:true,containers:[{number:'0007',photos:{one:{}}}]}));
  const linked=warehouseLinks('KT0001',{movements:[{reference:'KT0001',cartonId:'C'},{reference:'KT1',cartonId:'D'}],cartons:[{id:'C'}]});
  assert.equal(linked.movements.length,1);
});

test('import preview is read-only and repeated confirmed records converge',async()=>{
  const store=createTrackStore({uid:'one',can:()=>true,isCurrent:()=>true,database:adapter()});
  const records={jobs:[{kt:'KT0003',jobId:'old',reference:'return-original',mode:'return',containers:[],imported:true}],timers:[]};
  const preview=await store.importRecords(records,{dryRun:true});
  assert.equal(preview.inserted,1);assert.equal((await store.listJobs()).length,0);
  assert.equal((await store.importRecords(records)).inserted,1);
  assert.equal((await store.importRecords(records)).duplicates,1);
  const conflict=structuredClone(records);conflict.jobs[0].reference='changed';
  assert.equal((await store.importRecords(conflict)).conflicts,1);
  assert.equal((await store.getJob('old')).reference,'return-original');
});

test('archive is a real OOXML workbook with textual references',async()=>{
  const {createWorkbook}=await import('./workbook.mjs');
  const blob=createWorkbook({kt:'KT0001',mode:'return',createdAt:1,returnMeta:{order:'0007'},containers:[]});
  const bytes=new Uint8Array(await blob.arrayBuffer());
  assert.deepEqual([...bytes.slice(0,4)],[80,75,3,4]);
  const raw=new TextDecoder().decode(bytes);
  assert(raw.includes('xl/worksheets/sheet1.xml'));
  assert(raw.includes('t="inlineStr"'));assert(raw.includes('0007'));
});

test('an existing server revision rebases later offline edits and sync callers share one run',async()=>{
  const sent=[];
  const store=createTrackStore({uid:'one',can:()=>true,isCurrent:()=>true,database:adapter(),
    gateway:{sync:async command=>{
      sent.push(command);
      if(command.kind==='order')return {revision:1};
      return {revision:command.body.reference==='original'?5:6};
    },list:async()=>({records:[]})}});
  const first=await store.saveJob('KT0001',{jobId:'shared',mode:'return',reference:'original',containers:[]});
  await store.saveJob('KT0001',{...first,reference:'edited'});
  await Promise.all([store.sync(),store.sync()]);
  const jobs=sent.filter(c=>c.kind==='job');
  assert.equal(jobs.length,2);
  assert.equal(jobs[0].baseRevision,0);assert.equal(jobs[1].baseRevision,5);
  assert.equal((await store.getJob('shared')).revision,6);
});
test('later edits to a conflicting record wait for resolution',async()=>{
  let attempts=0;
  const store=createTrackStore({uid:'one',can:()=>true,isCurrent:()=>true,database:adapter(),
    gateway:{sync:async command=>{if(command.kind==='job'){attempts++;throw Object.assign(Error('Conflict'),{status:409});}return {revision:1};},
    list:async()=>({records:[]})}});
  const first=await store.saveJob('KT0001',{jobId:'shared',mode:'return',reference:'original',containers:[]});
  await store.saveJob('KT0001',{...first,reference:'later'});
  await assert.rejects(store.sync(),{status:409});
  const again=await store.sync();
  assert.equal(attempts,1);assert.equal(again.blocked,1);
});

test('pilot sends only shared job data, keeps photos and notes across pulls, and does not sync logger records',async()=>{
  const sent=[],records=new Map();
  const gateway={
    sync:async command=>{
      sent.push(structuredClone(command));
      const revision=command.baseRevision+1;
      records.set(command.id,{kind:command.kind,id:command.id,kt:command.kt,revision,body:structuredClone(command.body)});
      return {revision};
    },
    list:async()=>({records:structuredClone([...records.values()])})
  };
  const db=adapter();
  const store=createTrackStore({uid:'one',can:()=>true,isCurrent:()=>true,database:db,gateway,localDetails:true});
  const hash='a'.repeat(64), photo={path:'container-track/one/photos/'+hash+'.jpg',capturedAt:11,type:'image/jpeg',size:200};
  const first=await store.saveJob('KT0001',{jobId:'job',reference:'0006',mode:'delivery',
    operationDate:'2026-12-04',createdAt:1000,updatedAt:1000,deliveryMeta:{order:'0006',additionalWork:'internal',quick:'local'},
    containers:[{type:'400',number:'0040',photos:{},completedAt:null}]});
  await store.sync();assert.equal(sent.length,2);
  const partial=await store.saveJob('KT0001',{...first,updatedAt:2000,containers:[{...first.containers[0],photos:{empty:photo}}]});
  assert.equal(partial.revision,first.revision);
  await store.sync();assert.equal(sent.length,2);
  assert.deepEqual((await store.getJob('job')).containers[0].photos.empty,photo);
  const completed=await store.saveJob('KT0001',{...partial,containers:[{...partial.containers[0],completedAt:2000}]});
  const done=await store.completeExport({...completed,deliveryMeta:{...completed.deliveryMeta,loggerReminderId:'timer',loggerDueAt:9999}},
    {id:'timer',kt:'KT0001',jobId:'job',dueAt:9999});
  await store.sync();
  assert.equal(sent.length,3);
  assert.equal(sent[2].body.containers[0].completedAt,2000);
  assert.equal(sent[2].body.containers[0].number,'0040');
  assert.equal(sent[2].body.deliveryMeta.order,'0006');
  assert.doesNotMatch(JSON.stringify(sent),/photos|capturedAt|logger|additionalWork|internal|local|timer/);
  assert.equal((await store.getJob('job')).deliveryMeta.loggerReminderId,'timer');
  assert.equal((await store.getJob('job')).deliveryMeta.additionalWork,'internal');
  assert.equal((await store.getJob('job')).containers[0].photos.empty.path,photo.path);
  assert.equal((await store.getTimers()).length,1);
  assert.equal(done.job.revision,completed.revision);
  assert.equal(done.timer.id,'timer');
  const other=createTrackStore({uid:'two',can:()=>true,isCurrent:()=>true,database:db,gateway,localDetails:true});
  await other.sync();
  assert.equal((await other.getJob('job')).containers[0].completedAt,2000);
  assert.equal((await other.getJob('job')).containers[0].photos,undefined);
  assert.equal((await other.getJob('job')).deliveryMeta.additionalWork,undefined);
  assert.deepEqual(await other.getTimers(),[]);
  const incoming=records.get('job');incoming.revision++;incoming.body.containers[0].number='0041';
  await store.sync();
  assert.equal((await store.getJob('job')).containers[0].number,'0041');
  assert.equal((await store.getJob('job')).containers[0].photos,undefined);
});

test('queued pre-upgrade loggers stay local and legacy server photo metadata does not recreate photos',async()=>{
  const database=adapter(),sent=[];
  const same={uid:'one',can:()=>true,isCurrent:()=>true,database,
    gateway:{
      sync:async command=>{sent.push(command.kind);return {revision:1};},
      list:async()=>({records:[
        {kind:'timer',id:'remote-timer',kt:'KT0002',revision:1,body:{id:'remote-timer',kt:'KT0002'}},
        {kind:'job',id:'remote-job',kt:'KT0002',revision:1,body:{jobId:'remote-job',kt:'KT0002',mode:'return',
          containers:[{type:'400',number:'0007',photos:{content:{contentHash:'f'.repeat(64),size:71}}}]}}
      ]})
    }};
  const old=createTrackStore(same);
  await old.saveTimer({id:'local-timer',kt:'KT0002',dueAt:123});
  const newStore=createTrackStore({...same,localDetails:true});
  await newStore.sync();
  assert.deepEqual(sent,['order']);
  assert.deepEqual((await newStore.getTimers()).map(t=>t.id),['local-timer']);
  assert.equal((await newStore.getJob('remote-job')).containers[0].photos,undefined);
});
