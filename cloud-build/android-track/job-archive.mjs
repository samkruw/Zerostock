import {makeZip} from './zip.mjs';
import {createWorkbook} from './workbook.mjs';
import {galleryEntries} from './workflow.mjs';
import {normalizeKT} from './model.mjs';

const defaultByteLimit=24*1024*1024;
const part=value=>encodeURIComponent(String(value)).replaceAll('.','%2E').replaceAll('*','%2A');
const two=value=>String(value).padStart(2,'0');

export async function createJobArchive(job,readPhoto,{byteLimit=defaultByteLimit}={}){
  const kt=part(normalizeKT(job.kt)),entries=galleryEntries(job);
  if(!entries.length)throw Error('Keine Fotos für das ZIP-Archiv vorhanden.');
  const files=[];
  let bytes=0;
  async function file(name,blob){
    if(bytes+blob.size>byteLimit)throw Error('Das ZIP wäre grösser als 24 MiB. Bitte die Fotos separat teilen.');
    bytes+=blob.size;
    files.push({name,data:new Uint8Array(await blob.arrayBuffer())});
  }
  await file(kt+'/'+kt+'.xlsx',createWorkbook(job));
  const groups=new Map();
  const repeated=new Map();
  for(const entry of entries){
    const label=entry.container.number;
    if(typeof label!=='string'||!label||label.length>120)throw Error('Container ohne gültige Seriennummer kann nicht archiviert werden.');
    if(!groups.has(entry.index)){
      const identity=part(label).toLowerCase();
      const previous=repeated.get(identity)||0;
      repeated.set(identity,previous+1);
      // Encode user text so slashes/dots are literal. Use a separator never
      // produced unescaped by part() to distinguish legitimately reused labels.
      groups.set(entry.index,part(label)+(previous?'[Container-'+two(entry.index+1)+']':''));
    }
    const folder=groups.get(entry.index);
    await file(kt+'/'+folder+'/'+two(entry.ordinal)+'.jpg',await readPhoto(entry.photo));
  }
  return makeZip(files);
}
