import {createHash,randomUUID} from 'node:crypto';
import {grants,validateGrants,validId,requestHash,checkAttestation,fail} from './policy.mjs';
import {normalizeKT,isLegacyOrder,stableJSON,portableRecord} from '../android-track/model.mjs';

import {datedJobKey,jobDate,validOperationDate} from '../android-track/job-date.mjs';
import {sharedTrackJob} from '../android-track/sync-shape.mjs';

const digest=value=>createHash('sha256').update(value).digest('hex');
const keys={order:'kt',job:'jobId',timer:'id'};
const lease=8*60*60*1000;
const pageSize=100;
function object(value){
  if(!value||typeof value!=='object'||Array.isArray(value))fail(400,'Ungültige Anfrage.');
  return value;
}
function checkedBody(command){
  const {kind,id,kt,baseRevision,eventId,at}=command;
  if(!Object.hasOwn(keys,kind))fail(400,'Unbekannte Datensatzart.');
  if(typeof id!=='string'||!id.trim()||id.length>180||/[\u0000-\u001f]/.test(id))fail(400,'Ungültige Kennung.');
  validId(eventId);
  let canonical;try{canonical=normalizeKT(kt);}catch{fail(400,'Ungültige Order.');}
  if(canonical!==kt||!Number.isSafeInteger(baseRevision)||baseRevision<0||
    !Number.isSafeInteger(at)||at<0)fail(400,'Ungültige Datensatzversion.');
  const body=object(command.body);
  if(body.kt!==kt||body[keys[kind]]!==id||Object.hasOwn(body,'revision'))fail(400,'Widersprüchlicher Datensatz.');
  if(kind==='order'&&(id!==kt||Object.keys(body).some(key=>key!=='kt')))fail(400,'Ungültiger KT-Auftrag.');
  if(kind==='job'&&(!['delivery','return'].includes(body.mode)||!Array.isArray(body.containers)||body.containers.length>50))fail(400,'Ungültiger Vorgang.');
  if(kind==='job')for(const container of body.containers){
    object(container);
    if(container.number!==undefined&&(typeof container.number!=='string'||container.number.length>180))fail(400,'Ungültige Containernummer.');
    if(container.photos!==undefined&&container.photos!==null)object(container.photos);
  }
  const encoded=stableJSON(portableRecord(body));
  if(Buffer.byteLength(encoded)>512*1024||/(?:"__proto__"|"constructor"|"prototype")\s*:/.test(encoded))fail(400,'Ungültige Metadaten.');
  return encoded;
}
function datedIdentity(body, fallback=false){
  if(!body?.operationDate&&!fallback)return null;
  try{return datedJobKey(body.kt,body.mode,jobDate(body),body.reference);}
  catch{return null;}
}
function assertAvailableDate(state, recordKey, candidate, current){
  const identity=datedIdentity(candidate);
  if(!identity)fail(400,'Ungültiges Vorgangsdatum oder Referenz.');
  const alias=digest(identity);
  if(state.dateAliases?.[alias] && state.dateAliases[alias]!==recordKey)fail(409,'Vorgang mit diesem Datum existiert bereits.');
  for(const [key,record] of Object.entries(state.records)){
    if(key===recordKey||record.kind!=='job'||record.kt!==candidate.kt)continue;
    if(datedIdentity(JSON.parse(record.bodyJSON),true)===identity)fail(409,'Vorgang mit diesem Datum existiert bereits.');
  }
  if(current){
    const previous=datedIdentity(current,true);
    state.dateAliases??={};
    if(previous)state.dateAliases[digest(previous)]??=recordKey;
    state.dateAliases[alias]=recordKey;
  }
}
function photoState(body){
  return stableJSON((body?.containers||[]).filter(container=>Object.keys(container.photos||{}).length).map(container=>({
    number:container.number,type:container.type,photos:container.photos||{}
  })));
}
function readable(record,rights){
  const body=JSON.parse(record.bodyJSON);
  if(!rights.photos&&Array.isArray(body.containers)){
    for(const container of body.containers)delete container.photos;
  }
  return {kind:record.kind,id:record.id,kt:record.kt,revision:record.revision,body};
}
function page(map,after){
  if(after===false)return {values:[],next:null};
  if(after!==undefined&&(typeof after!=='string'||after.length>300))fail(400,'Ungültige Seitenauswahl.');
  const names=Object.keys(map||{}).sort().filter(key=>!after||key>after);
  const chosen=names.slice(0,pageSize);
  return {values:chosen.map(key=>map[key]),next:names.length>pageSize?chosen.at(-1):null};
}

// The repository commits the callback's complete private subtree atomically.
// All dependencies are supplied by the server adapter, never by an HTTP caller.
export function createTrackService({verifyIdToken,decodeIntegrity,verifyDevice,readProfile,repository,atomicProfiles=false,productionSharedOnly=false,now=Date.now}){
  return async function execute({idToken,message,integrityToken}){
    if(typeof idToken!=='string'||idToken.length>16000||typeof message!=='string'||
       Buffer.byteLength(message)>600*1024||typeof integrityToken!=='string'||integrityToken.length>40000)fail(400,'Ungültige Anfrage.');
    const identity=await verifyIdToken(idToken);
    const uid=validId(identity.uid);
    const verdict=verifyDevice?null:await decodeIntegrity(integrityToken);
    const time=now();
    if(!verifyDevice)checkAttestation(verdict,requestHash(uid,idToken,message),time);
    let envelope;
    try{envelope=JSON.parse(message);}catch{fail(400,'Ungültige Anfrage.');}
    object(envelope);object(envelope.input);
    validId(envelope.nonce);
    const checkDevice=verifyDevice?.({uid,idToken,message,integrityToken,envelope,time});
    const allowed=['authorize','list','sync','getGrants','setGrants','correctJobDate'];
    if(!allowed.includes(envelope.action))fail(400,'Unbekannte Aktion.');
    const management=['getGrants','setGrants'].includes(envelope.action);
    const target=management?validId(envelope.input.uid):undefined;
    const requireRole=(profile,employee)=>{
      if(!profile||(atomicProfiles?profile.active!==true:profile.active===false)||!['admin','employee'].includes(profile.role))
        fail(403,'Kein Modulzugriff.');
      if(management){
        if(profile.role!=='admin')fail(403,'Adminberechtigung erforderlich.');
        if(target===uid||employee?.role!=='employee'||(atomicProfiles&&employee.active!==true))
          fail(403,'Mitarbeiterkonto erforderlich.');
      }
    };
    let externalProfile;
    if(!atomicProfiles){
      externalProfile=await readProfile(uid);
      requireRole(externalProfile,management?await readProfile(target):undefined);
    }
    if(envelope.action==='setGrants')validateGrants(envelope.input.permissions);
    const nonceKey=digest(uid+'\n'+envelope.nonce);
    const executionId=randomUUID();
    return repository.transact((state,users)=>{
      const profile=atomicProfiles&&users&&Object.hasOwn(users,uid)?users[uid]:externalProfile;
      if(atomicProfiles)requireRole(profile,management&&users&&Object.hasOwn(users,target)?users[target]:undefined);
      checkDevice?.(state);
      state.grants??={};state.records??={};state.events??={};state.nonces??={};
      const rights=grants(profile,state.grants[uid]);
      for(const [key,entry] of Object.entries(state.nonces))if((typeof entry==='number'?entry:entry.expiresAt)<=time)delete state.nonces[key];
      if(state.nonces[nonceKey]&&state.nonces[nonceKey].owner!==executionId)fail(409,'Anfrage wurde bereits verwendet.');
      if(!state.nonces[nonceKey]&&Object.keys(state.nonces).length>=10000)fail(429,'Zu viele Anfragen.');
      state.nonces[nonceKey]={expiresAt:time+120000,owner:executionId};
      const {action,input}=envelope;
      if(action==='authorize')return {uid,permissions:rights,issuedAt:time,expiresAt:time+lease,features:{dateCorrection:true,freeOrder:true}};
      if(action==='getGrants')return state.grants[target]||Object.fromEntries(Object.keys(rights).map(key=>[key,false]));
      if(action==='setGrants'){
        state.grants[target]=validateGrants(input.permissions);
        return {saved:true};
      }
      if(action==='list'){
        const records=page(state.records,input.recordsAfter),events=page(state.events,input.eventsAfter);
        const visible=values=>input.freeOrder===true?values:values.filter(entry=>isLegacyOrder(entry.kt));
        return {records:visible(records.values).map(record=>readable(record,rights)),
          events:visible(events.values).map(event=>({historyId:event.historyId,actorUid:event.uid,eventId:event.eventId,kind:event.kind,id:event.id,kt:event.kt,at:event.at,revision:event.revision,...(event.dateCorrection?{dateCorrection:event.dateCorrection}:{}),body:readable(event,rights).body})),
          recordsAfter:records.next,eventsAfter:events.next};
      }
      if(action==='correctJobDate'){
        if(!rights.write)fail(403,'Schreibberechtigung fehlt.');
        const {id,date,eventId,baseRevision}=input;
        if(typeof id!=='string'||id.length>180||!validOperationDate(date)||!Number.isSafeInteger(baseRevision)||baseRevision<1)
          fail(400,'Ungültige Datumskorrektur.');
        validId(eventId);
        const key='job:'+digest(id), eventKey=digest(uid+'\n'+eventId);
        const fingerprint=digest(stableJSON({action,id,date,eventId,baseRevision}));
        const duplicate=state.events[eventKey];
        if(duplicate){
          if(duplicate.fingerprint!==fingerprint)fail(409,'Abweichende Datumskorrektur.');
          return {revision:duplicate.revision};
        }
        const record=state.records[key];
        if(!record||record.revision!==baseRevision)fail(409,'Vorgang erneut öffnen.');
        const old=JSON.parse(record.bodyJSON);
        if(old.imported||old.legacy||old.legacySource||old.source==='migration')fail(403,'Archivdatum bleibt unverändert.');
        if(date===old.operationDate)return {revision:record.revision};
        const correction={from:jobDate(old),to:date,at:time,actorUid:uid};
        const body={...old,operationDate:date,updatedAt:time,lastDateCorrection:correction};
        assertAvailableDate(state,key,body,old);
        const bodyJSON=stableJSON(body), revision=record.revision+1;
        state.records[key]={...record,revision,bodyJSON};
        state.events[eventKey]={uid,eventId,kind:'job',id,kt:record.kt,at:time,clientAt:time,historyId:eventKey,revision,fingerprint,bodyJSON,dateCorrection:correction};
        return {revision};
      }
      if(productionSharedOnly&&(input.kind==='timer'||input.kind==='job'&&stableJSON(input.body)!==stableJSON(sharedTrackJob(object(input.body)))))
        fail(400,'Lokale Fotos, Notizen und Timer dürfen nicht synchronisiert werden.');
      const encoded=checkedBody(input), key=input.kind+':'+digest(input.id);
      const eventKey=digest(uid+'\n'+input.eventId);
      const fingerprint=digest(stableJSON(input));
      const duplicate=state.events[eventKey];
      if(!(input.eventId.startsWith('import-')?rights.import:rights.write))fail(403,'Schreibberechtigung fehlt.');
      if(duplicate){
        if(duplicate.fingerprint!==fingerprint)fail(409,'Bewegungskennung widerspricht gespeicherten Daten.');
        return {revision:duplicate.revision};
      }
      const previous=state.records[key];
      if(previous&&previous.kt!==input.kt)fail(409,'Datensatz gehört zu einem anderen Auftrag.');
      const oldBody=previous?JSON.parse(previous.bodyJSON):null;
      if(input.kind==='job'&&!rights.photos&&photoState(input.body)!==photoState(oldBody))fail(403,'Fotoberechtigung fehlt.');
      if(input.kind==='job'){
        const locked=state.bookedWarehouseSlots?.[digest(input.id)];
        for(const [index,receipt] of Object.entries(locked||{})){
          const c=input.body.containers[index],before=oldBody?.containers?.[index];
          if(!c||c.number!==before?.number||c.cartonId!==receipt.cartonId||c.type!==before?.type||
             input.body.createdAt!==oldBody?.createdAt||input.body.mode!==oldBody?.mode||
             input.body.kt!==receipt.order||(receipt.type==='in'&&!c.completedAt))
            fail(409,'Gebuchte Containerdaten können nicht geändert werden.');
        }
        if(oldBody&&(oldBody.operationDate!==undefined||input.body.operationDate!==undefined)&&(oldBody.operationDate!==input.body.operationDate||
           oldBody.createdAt!==input.body.createdAt||oldBody.reference!==input.body.reference||oldBody.mode!==input.body.mode))
          fail(409,'Datierte Vorgangsidentität darf nicht überschrieben werden.');
        if(stableJSON(input.body.lastDateCorrection ?? null)!==stableJSON(oldBody?.lastDateCorrection ?? null))
          fail(409,'Datumskorrekturen müssen über die eigene Aktion erfolgen.');
        if(input.body.operationDate!==undefined){
          if(!validOperationDate(input.body.operationDate)||!Number.isSafeInteger(input.body.createdAt)||input.body.createdAt<1)
            fail(400,'Ungültiges Vorgangsdatum.');
          assertAvailableDate(state,key,input.body);
        }
      }

      if(!previous&&input.kind!=='order'&&!state.records['order:'+digest(input.kt)])fail(409,'KT-Auftrag fehlt.');
      let revision=previous?.revision||0;
      // Concurrent identical creation and replay converge without overwriting.
      if(previous?.bodyJSON!==encoded){
        if(revision!==input.baseRevision)fail(409,'Versionskonflikt.');
        revision++;
        state.records[key]={kind:input.kind,id:input.id,kt:input.kt,revision,bodyJSON:encoded};
      }
      state.events[eventKey]={uid,eventId:input.eventId,kind:input.kind,id:input.id,kt:input.kt,
        at:time,clientAt:input.at,historyId:eventKey,revision,fingerprint,bodyJSON:encoded};
      return {revision};
    });
  };
}
