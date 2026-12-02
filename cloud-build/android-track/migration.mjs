import {jobKt, normalizeKT} from './model.mjs';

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

export async function prepareImport(file,{store,media,links={},uid}){
  const {manifest,photos}=await readBackup(file);
  const unmapped=[],jobs=[];
  for(const original of manifest.jobs){
    if(typeof original.jobId!=='string')throw Error('Vorgangskennung fehlt.');
    let kt;
    try{kt=links[original.jobId]?normalizeKT(links[original.jobId]):jobKt(original);}
    catch{unmapped.push({id:original.jobId,reference:original.reference});continue;}
    // A stable source identity makes repeat imports converge on the same record.
    jobs.push({...original,kt,imported:true,legacySource:'containertrack-v12-db'});
  }
  let timers=[];
  const raw=manifest.localStorage?.['containertrack-v15-logger-reminders'];
  if(raw){
    const items=JSON.parse(raw);
    if(!Array.isArray(items))throw Error('Ungültige Timer-Sicherung.');
    timers=items.map(timer=>{
      const job=jobs.find(j=>j.reference===timer.reference);
      return {...timer,id:timer.id,kt:timer.kt?normalizeKT(timer.kt):job?.kt};
    });
  }
  // Blob data is validated in preview and persisted only after explicit confirmation.
  const converted=await serializePhotos(jobs,async(blob,path)=>media.describePhoto(blob));
  const preview=await store.importRecords({jobs:converted,timers:timers.filter(t=>t.kt)},{dryRun:true});
  const report={...preview,jobs:jobs.length,photos:photos.length,timers:timers.length,unmapped,
    canCommit:unmapped.length===0&&preview.conflicts===0&&timers.every(t=>t.kt)};
  let consumed=false;
  return {report,async commit(){
    if(consumed||!report.canCommit)throw Error('Testmigration zuerst erfolgreich abschließen.');
    // Preserve the verified backup itself locally before any imported record is committed.
    if(!media.saveMigrationBackup)throw Error('Lokale Sicherung vor dem Import ist nicht verfügbar.');
    await media.saveMigrationBackup(file);
    const records=await serializePhotos(jobs,(blob,path)=>media.importPhoto({uid,blob,filename:path.join('-')+'.jpg'}));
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
