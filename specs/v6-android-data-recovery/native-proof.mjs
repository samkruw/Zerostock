import {Filesystem, Directory, Encoding} from '@capacitor/filesystem';
import {createMedia} from './android-track/media.mjs';
import {createTrackStore} from './android-track/store.mjs';
import {startJob} from './android-track/workflow.mjs';
import {createJobArchive} from './android-track/job-archive.mjs';
import {phase, photos} from './native-fixture.mjs';

const uid='recovery-synthetic';
const access={uid,isCurrent:()=>true};
const store=createTrackStore({...access,can:()=>true,localDetails:true});
const media=createMedia({...access,approve:async()=>{}});
const other=createTrackStore({...access,uid:'recovery-other',can:()=>true,localDetails:true});
const directory=Directory.Data;
const report=(data,path='proof-'+phase+'.txt')=>Filesystem.writeFile({directory,path,data,encoding:Encoding.UTF8});
const load=async path=>(await Filesystem.readFile({directory,path,encoding:Encoding.UTF8})).data;
const check=(condition,label)=>{if(!condition)throw Error(label);};
const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const asBlob=row=>new Blob([bytes(photos[row.key])],{type:'image/jpeg'});
const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await b.arrayBuffer())),v=>v.toString(16).padStart(2,'0')).join('');
const fixtures=[
  {key:'before',id:'before-update',kt:'KT0007',order:'0007',serial:'00400'},
  {key:'after',id:'after-update',kt:'KT0008',order:'0008',serial:'00012'},
];

async function create(row){
  check(!await store.getJob(row.id),'synthetic job already exists');
  const photo=await media.importPhoto({blob:asBlob(row)});
  const job=startJob({mode:'return',kt:row.kt,reference:row.id,order:row.order,type:'400',count:1,loggerStoppedAt:1},row.id,1);
  job.containers[0].number=row.serial;
  job.containers[0].photos.content=photo;
  await store.saveJob(job);
}
async function read(row){
  const job=await store.getJob(row.id);
  check(job?.kt===row.kt && job.returnMeta.order===row.order && job.containers[0].number===row.serial,'identity/leading zeros: '+row.key);
  const archive=await createJobArchive(job, async photo=>{
    const url=await media.preview(photo);
    const response=await fetch(url);
    check(response.ok,'cannot read photo: '+row.key);
    const blob=await response.blob();
    check(await sha(blob)===await sha(asBlob(row)),'photo digest mismatch: '+row.key);
    return blob;
  });
  check(archive.size>asBlob(row).size,'archive missing: '+row.key);
  check(!await other.getJob(row.id),'synthetic account isolation');
}
async function queue(row){
  const sql=globalThis.Capacitor.Plugins.CapacitorSQLite;
  const {values}=await sql.query({database:'zerostock_track_v6',
    statement:"SELECT event_id,body FROM track_events WHERE uid=? AND record_id=? AND kind='job' AND state='pending' ORDER BY seq",
    values:[uid,row.id]});
  check(values?.length===1 && typeof values[0].event_id==='string','expected one pending event '+row.key);
  return JSON.stringify([values[0].event_id,values[0].body]);
}
async function runProof(){
try {
  check(globalThis.Capacitor?.getPlatform?.()==='android','native Android required');
  if(phase==='baseline'){
    await create(fixtures[0]);
    await read(fixtures[0]);
    await report(await queue(fixtures[0]),'pending-before.json');
  } else if (phase==='candidate' || phase==='recovery') {
    await read(fixtures[0]);
    check(await queue(fixtures[0])===await load('pending-before.json'),'baseline pending event changed');
    if(phase==='candidate')await create(fixtures[1]);
    await read(fixtures[1]);
    if(phase==='candidate')await report(await queue(fixtures[1]),'pending-after.json');
    else check(await queue(fixtures[1])===await load('pending-after.json'),'candidate pending event changed');
  } else throw Error('unknown phase');
  media.dispose();
  await report('PASS '+phase);
  document.body.textContent='PASS '+phase;
} catch(e) {
  const status='FAIL '+phase+': '+(e?.stack||e);
  document.body.textContent=status;
  await report(status);
}

}
void runProof();
