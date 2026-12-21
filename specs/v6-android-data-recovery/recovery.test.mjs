import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {readFile,writeFile,mkdtemp,mkdir,rm} from 'node:fs/promises';
import {join,dirname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import * as candidateStore from '../../cloud-build/android-track/store.mjs';
import * as candidateArchive from '../../cloud-build/android-track/job-archive.mjs';
import * as candidateWorkflow from '../../cloud-build/android-track/workflow.mjs';

const baseline=process.env.ZS_BASELINE_TRACK;
const v5=process.env.ZS_V5_SRC;
if(!baseline||!v5)throw Error('Pinned baseline sources must be checked out and restored first.');
const loadOld=file=>import(pathToFileURL(resolve(baseline,file)).href);
const pilot={...(await loadOld('store.mjs')),...(await loadOld('job-archive.mjs')),...(await loadOld('workflow.mjs'))};
const candidate={...candidateStore,...candidateArchive,...candidateWorkflow};
const uid='demo-first-account', otherUid='demo-second-account';
const sha=x=>createHash('sha256').update(x).digest('hex');
const before=Buffer.from(await readFile(new URL('./before.jpg.b64',import.meta.url),'utf8'),'base64');
const after=Buffer.from(await readFile(new URL('./after.jpg.b64',import.meta.url),'utf8'),'base64');
const qt={
  before:{kt:'KT0007',jobId:'before-update',serial:'00400',order:'0007',photo:before},
  after:{kt:'KT0008',jobId:'after-update',serial:'00012',order:'0008',photo:after}
};

async function scenario(t){
  const root=await mkdtemp(join(tmpdir(),'zs-local-recovery-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const path=join(root,'track.sqlite');
  const storePath=join(baseline,'store.mjs');
  const schema=/const SCHEMA = `([\s\S]+?)`;/u.exec(await readFile(storePath,'utf8'))?.[1];
  assert.ok(schema);
  const seed=new DatabaseSync(path);seed.exec(schema);seed.close();

  async function stage(module,action,{account=uid,gateway}={}){
    const db=new DatabaseSync(path);
    let active=true;
    try{
      const database={query:async(s,v=[])=>db.prepare(s).all(...v),run:async(s,v=[])=>db.prepare(s).run(...v),
        begin:async()=>db.exec('BEGIN'),commit:async()=>db.exec('COMMIT'),rollback:async()=>db.exec('ROLLBACK')};
      const store=module.createTrackStore({uid:account,can:()=>true,isCurrent:()=>active,database,localDetails:true,gateway});
      const write=async row=>{
        assert.equal(row.photo.subarray(0,2).toString('hex'),'ffd8');
        const path='container-track/'+account+'/photos/'+sha(row.photo)+'.jpg';
        const full=join(root,path);
        await mkdir(dirname(full),{recursive:true});await writeFile(full,row.photo);
        const data=module.startJob({mode:'return',kt:row.kt,reference:row.jobId,order:row.order,type:'400',count:1,loggerStoppedAt:1},row.jobId,1);
        data.containers[0].number=row.serial;
        data.containers[0].photos.content={path,type:'image/jpeg',size:row.photo.length,capturedAt:1};
        return store.saveJob(data);
      };
      const exportJob=async row=>{
        const job=await store.getJob(row.jobId);
        assert.equal(job.kt,row.kt);
        assert.equal(job.returnMeta.order,row.order);
        assert.equal(job.containers[0].number,row.serial);
        assert.equal(module.mayExport(job),true);
        const blob=await module.createJobArchive(job,async photo=>{
          assert.match(photo.path,new RegExp('^container-track/'+account+'/photos/[a-f0-9]{64}\\.jpg$'));
          return new Blob([await readFile(join(root,photo.path))],{type:'image/jpeg'});
        });
        const zip=unpackStored(Buffer.from(await blob.arrayBuffer()));
        assert.deepEqual([...zip.keys()],[row.kt+'/'+row.kt+'.xlsx',row.kt+'/'+row.serial+'/01.jpg']);
        assert.equal(sha(zip.get(row.kt+'/'+row.serial+'/01.jpg')),sha(row.photo));
        const workbook=unpackStored(zip.get(row.kt+'/'+row.kt+'.xlsx'));
        assert.match(workbook.get('xl/worksheets/sheet1.xml').toString(),new RegExp('>'+row.order+'<'));
      };
      const pending=()=>db.prepare("select uid,event_id as eventId,kind,body from track_events where uid=? and state='pending' order by seq").all(account);
      return await action({write,exportJob,store,pending});
    }finally{active=false;db.close();}
  }
  return {stage};
}
function unpackStored(buf){
  const entries=new Map();
  let off=0;
  while(buf.readUInt32LE(off)===0x04034b50){
    assert.equal(buf.readUInt16LE(off+8),0);
    const size=buf.readUInt32LE(off+18), len=buf.readUInt16LE(off+26), extra=buf.readUInt16LE(off+28);
    const base=off+30+len+extra;
    const name=buf.subarray(off+30,off+30+len).toString();
    assert(!entries.has(name));assert(base+size<=buf.length);
    entries.set(name,buf.subarray(base,base+size));off=base+size;
  }
  assert.equal(buf.readUInt32LE(off),0x02014b50);
  return entries;
}

test('V5.3.4 has no built-in Container Track reader',async()=>{
  const doc=await readFile(join(v5,'index.html'),'utf8');
  const config=JSON.parse(await readFile(join(v5,'capacitor.config.json'),'utf8'));
  assert.equal(config.webDir,'www');
  assert.doesNotMatch(doc,/container-track\.js|containerTrackView|startZeroStockTrack/);
});

test('a clean SQLite reopen preserves leading zeros and real JPG content from both sides of a V6 update',async t=>{
  const {stage}=await scenario(t);
  await stage(pilot,async m=>{await m.write(qt.before);await m.exportJob(qt.before);});
  await stage(candidate,async m=>{await m.exportJob(qt.before);await m.write(qt.after);await m.exportJob(qt.after);});
  await stage(pilot, async m=>{
    await m.exportJob(qt.before);await m.exportJob(qt.after);
    assert.equal((await m.store.listOrders()).length,2);
  });
  await stage(candidate,async m=>{
    assert.deepEqual(await m.store.listJobs(),[]);
    assert.equal(await m.store.getJob(qt.after.jobId),null);
    assert.deepEqual(m.pending(),[]);
  },{account:otherUid});
});

test('an interrupted sync retries the exact queued event across reopen and never sends image data',async t=>{
  const {stage}=await scenario(t);
  await stage(candidate,m=>m.write(qt.after));
  let failed=false;
  const attempts=[],applied=new Map();
  const gateway={async sync(command){
    attempts.push(structuredClone(command));
    if(!applied.has(command.eventId))applied.set(command.eventId,structuredClone(command));
    if(command.kind==='job'&&!failed){failed=true;throw Error('response lost');}
    return {revision:1};
  },async list(){return {records:[]};}};
  await stage(candidate,async ({store})=>await assert.rejects(store.sync(),/response lost/),{gateway});
  await stage(pilot,async m=>{
    assert.equal(m.pending().length,1);
    assert.equal((await m.store.sync()).synced,1);
    assert.equal(m.pending().length,0);
    await m.exportJob(qt.after);
  },{gateway});
  const jobs=attempts.filter(a=>a.kind==='job');
  assert.equal(jobs.length,2);
  assert.deepEqual(jobs[0],jobs[1]);
  assert.equal([...applied.values()].filter(a=>a.kind==='job').length,1);
  assert.doesNotMatch(JSON.stringify(jobs[0].body),/photos|contentHash|container-track\//);
});
