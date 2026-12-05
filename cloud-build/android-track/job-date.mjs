import {normalizeKT} from './model.mjs';
const dateParts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Zurich',year:'numeric',month:'2-digit',day:'2-digit'});

export function validOperationDate(value){
  if(typeof value!=='string'||!/^(?:19|20)[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(value))return false;
  const ts=Date.parse(value+'T00:00:00Z');
  return Number.isFinite(ts)&&new Date(ts).toISOString().slice(0,10)===value;
}
export function operationDateAt(ts){
  if(!Number.isFinite(ts)||ts<=0||!Number.isFinite(new Date(ts).getTime()))return '';
  const p=Object.fromEntries(dateParts.formatToParts(ts).map(({type,value})=>[type,value]));
  return [p.year,p.month,p.day].join('-');
}
export function jobDate(job){
  return validOperationDate(job?.operationDate)?job.operationDate:operationDateAt(job?.createdAt);
}
export function formatOperationDate(value){
  return validOperationDate(value)?value.split('-').reverse().join('.'):'';
}
export function datedJobKey(kt,mode,date,reference){
  if(!validOperationDate(date))throw Error('Bitte ein gültiges Vorgangsdatum wählen.');
  if(!['delivery','return'].includes(mode))throw Error('Ungültige Vorgangsart.');
  const ref=typeof reference==='string'?reference.trim().replace(/\s+/g,' ').toUpperCase():'';
  if(!ref||ref.length>120||!/[\p{L}\p{N}]/u.test(ref))throw Error('Bitte einen eindeutigen Kunden oder eine gültige Referenz eingeben.');
  return JSON.stringify([normalizeKT(kt),mode,date,ref]);
}
export function matchingDatedJob(jobs,key){
  return jobs.find(j=>{
    try{return datedJobKey(j.kt,j.mode,jobDate(j),j.reference)===key;}
    catch{return false;}
  });
}
export async function datedJobId(key){
  const raw=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('zerostock.track.dated-job.v1\n'+key))).slice(0,16);
  // UUID variant/version bits keep compatibility with the stable stock-receipt identity.
  raw[6]=(raw[6]&15)|128;raw[8]=(raw[8]&63)|128;
  const hex=Array.from(raw,b=>b.toString(16).padStart(2,'0')).join('');
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}
