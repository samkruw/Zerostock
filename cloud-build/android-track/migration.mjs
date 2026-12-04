import {normalizeKT, portableRecord, stableJSON} from './model.mjs';
import {containerComplete, stepsForMode} from './workflow.mjs';

const utf8=new TextDecoder('utf-8',{fatal:true});
const forbidden=new Set(['__proto__','constructor','prototype']);
async function digest(bytes){
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(v=>v.toString(16).padStart(2,'0')).join('');
}
export async function readBackup(file){
  if(file.size<44 || file.size>1024*1024*1024)throw Error('Ungültige Backup-Größe.');
  const header=new Uint8Array(await file.slice(0,44).arrayBuffer());
  if(utf8.decode(header.slice(0,8))!=='CTBACK01')throw Error('Unbekanntes Backup-Format.');
  const length=new DataView(header.buffer).getUint32(8,true);
  if(length>64*1024*1024 || 44+length>file.size)throw Error('Beschädigtes Backup.');
  const bytes=await file.slice(44,44+length).arrayBuffer();
  if(await digest(bytes)!==[...header.slice(12)].map(v=>v.toString(16).padStart(2,'0')).join(''))throw Error('Backup-Prüfsumme stimmt nicht.');
  const manifest=JSON.parse(utf8.decode(bytes));
  if(manifest.version!==1 || !Array.isArray(manifest.jobs)||!Array.isArray(manifest.blobs))throw Error('Ungültiges Backup.');
  let offset=44+length;
  const photos=[];
  for(const blob of manifest.blobs){
    if(!Number.isSafeInteger(blob.size)||blob.size<0||offset+blob.size>file.size||!Array.isArray(blob.path))throw Error('Beschädigter Fotoeintrag.');
    const data=file.slice(offset,offset+blob.size,blob.type);offset+=blob.size;
    if(await digest(await data.arrayBuffer())!==blob.sha256)throw Error('Foto-Prüfsumme stimmt nicht.');
    let target=manifest.jobs;
    for(const key of blob.path.slice(0,-1)){
      if(forbidden.has(String(key))||!Object.hasOwn(target,key))throw Error('Ungültiger Fotopfad.');
      target=target[key];
    }
    const key=blob.path.at(-1);
    if(forbidden.has(String(key))||!Object.hasOwn(target,key)||target[key]!==null)throw Error('Ungültiger Fotopfad.');
    target[key]=data;
    photos.push(blob);
  }
  if(offset!==file.size)throw Error('Zusätzliche Backup-Daten.');
  return {manifest,photos};
}

export function isImportedJob(job){
  return Boolean(job?.imported || job?.legacySource || job?.legacy || job?.source==='migration');
}
export function isReadOnlyImportedJob(job){
  return isImportedJob(job) && job.migrationState!=='resumable';
}
function migrationKT(...candidates){
  const known=[...new Set(candidates.filter(v=>v!==undefined && v!==null && v!=='').map(normalizeKT))];
  if(known.length!==1)throw Error('Keine eindeutige KT-Zuordnung.');
  return known[0];
}
function explicitLink(links,id){
  return Object.hasOwn(links,id)&&links[id]?normalizeKT(links[id]):null;
}
function migrationState(job){
  const steps=stepsForMode(job.mode);
  const expected=job.containerCount??job.containers.length;
  if(!Number.isInteger(expected)||expected<1||expected!==job.containers.length)return 'archived';
  return job.containers.every(c=>c?.number&&(c.completedAt||containerComplete(c,steps)))?'archived':'resumable';
}
async function identify(record){
  const bytes=new TextEncoder().encode(stableJSON(portableRecord(record)));
  return {...record,migrationFingerprint:await digest(bytes)};
}

export async function prepareImport(file,{store,media,links={},uid}){
  const {manifest,photos}=await readBackup(file);
  const unmapped=[],jobs=[];
  for(const original of manifest.jobs){
    if(typeof original.jobId!=='string'||!['delivery','return'].includes(original.mode)||!Array.isArray(original.containers)||
       original.containers.some(c=>!c||typeof c!=='object'||Array.isArray(c)))throw Error('Ungültiger Altvorgang.');
    let kt;
    try{
      kt=explicitLink(links,original.jobId)||migrationKT(original.kt,
        original.mode==='delivery'?original.deliveryMeta?.zrh:original.returnMeta?.kt);
    }catch{
      unmapped.push({id:original.jobId,reference:original.reference,kind:'job'});continue;
    }
    // Return Number is preserved verbatim; it is not a KT, even if it is numeric.
    const record={...original,kt,imported:true,legacySource:'containertrack-v12-db',migrationState:migrationState(original)};
    // Imported metadata may not supply an identity used as proof of a previous import.
    delete record.migrationFingerprint;
    jobs.push(record);
  }
  const timers=[];
  const raw=manifest.localStorage?.['containertrack-v15-logger-reminders'];
  if(raw){
    const items=JSON.parse(raw);
    if(!Array.isArray(items))throw Error('Ungültige Timer-Sicherung.');
    for(const timer of items){
      if(!timer||typeof timer.id!=='string')throw Error('Ungültiger Timer in der Sicherung.');
      const mapKey='timer:'+timer.id;
      const candidates=timer.jobId
        ?jobs.filter(j=>j.jobId===timer.jobId)
        :jobs.filter(j=>j.deliveryMeta?.loggerReminderId===timer.id);
      const linked=candidates.length?candidates:(!timer.jobId && typeof timer.reference==='string' && timer.reference
        ?jobs.filter(j=>j.mode==='delivery' && j.reference===timer.reference):[]);
      let kt;
      try{
        kt=explicitLink(links,mapKey)||migrationKT(timer.kt,...linked.map(j=>j.kt));
      }catch{
        unmapped.push({id:mapKey,reference:timer.reference||timer.id,kind:'timer'});continue;
      }
      const record={...timer,kt};
      delete record.migrationFingerprint;
      timers.push(await identify(record));
    }
  }
  // Blob data is validated in preview and persisted only after explicit confirmation.
  const descriptions=await serializePhotos(jobs,blob=>media.describePhoto(blob));
  const converted=await Promise.all(descriptions.map(identify));
  const preview=await store.importRecords({jobs:converted,timers},{dryRun:true});
  const report={...preview,jobs:jobs.length,photos:photos.length,timers:timers.length,unmapped,
    resumable:jobs.filter(j=>j.migrationState==='resumable').length,archived:jobs.filter(j=>j.migrationState==='archived').length,
    canCommit:unmapped.length===0&&preview.conflicts===0};
  let consumed=false;
  return {report,async commit(){
    if(consumed||!report.canCommit)throw Error('Testmigration zuerst erfolgreich abschließen.');
    // Preserve the verified backup itself locally before any imported record is committed.
    if(!media.saveMigrationBackup)throw Error('Lokale Sicherung vor dem Import ist nicht verfügbar.');
    await media.saveMigrationBackup(file);
    const persisted=await serializePhotos(jobs,(blob,path)=>media.importPhoto({uid,blob,filename:path.join('-')+'.jpg'}));
    const records=await Promise.all(persisted.map(identify));
    if(records.some((r,i)=>r.migrationFingerprint!==converted[i].migrationFingerprint))throw Error('Importierte Fotos entsprechen nicht der geprüften Sicherung.');
    const result=await store.importRecords({jobs:records,timers},{dryRun:false});
    if(result.conflicts)throw Error('Daten haben sich geändert. Testmigration erneut ausführen.');
    consumed=true;
    return result;
  }};
}
async function serializePhotos(value,save,path=[]){
  if(value instanceof Blob)return save(value,path);
  if(Array.isArray(value)){const out=[];for(let i=0;i<value.length;i++)out.push(await serializePhotos(value[i],save,[...path,i]));return out;}
  if(value&&typeof value==='object'){
    const out={};
    for(const [key,child]of Object.entries(value)){
      if(forbidden.has(key))throw Error('Ungültiger Metadatenschlüssel.');
      out[key]=await serializePhotos(child,save,[...path,key]);
    }return out;
  }
  return value;
}
