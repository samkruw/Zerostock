// This module is bundled exclusively into the installed Android asset set.
import { registerPlugin, Capacitor } from '@capacitor/core';
import {isWarehouseField} from './warehouse-field.mjs';
import {isWarehouseRehearsal} from './warehouse-rehearsal.mjs';
import {pilotWorkerEndpoint} from './pilot-endpoint.mjs';
import { SecureStorage } from '@aparajita/capacitor-secure-storage';

const integrity = registerPlugin('TrackIntegrity');
const pilotDevice = registerPlugin('TrackPilotDevice');
const eightHours = 8 * 60 * 60 * 1000;
const names = ['read','write','photos','export','import'];

function denied(message = 'Container Track ist nicht freigeschaltet.', status = 403) {
  return Object.assign(new Error(message), {status});
}
async function hash(text) {
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(digest))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/, '');
}

export function createGatewayClient({getUser,endpoint,cloudProjectNumber,pilotProjectId,config}) {
  if(config)({endpoint,cloudProjectNumber,pilotProjectId}=config);
  const rehearsal=isWarehouseRehearsal(config),field=isWarehouseField(config);
  const project = String(cloudProjectNumber || '');
  let url;
  try {
    const candidate = new URL(endpoint);
    if (candidate.protocol === 'https:' && !candidate.username && !candidate.password && !candidate.search && !candidate.hash) url = candidate.href;
  } catch { /* An unconfigured build cannot access protected data. */ }
  const pilot=typeof pilotProjectId==='string' && /^zerostock-v6-pilot-[a-z0-9]{3,11}$/.test(pilotProjectId);
  if (pilot && url && !pilotWorkerEndpoint(endpoint,pilotProjectId)) url=undefined;
  if(config?.warehouseStaging===true&&!rehearsal||config?.warehouseFieldProjectId&&!field)url=undefined;
  const signedDevice=pilot||rehearsal||field;
  const deviceProject=rehearsal?config.warehouseStageProjectId:field?config.warehouseFieldProjectId:pilotProjectId;
  const clockPlugin=signedDevice?pilotDevice:integrity;
  const blocked = new Set();
  // One short, in-memory window for local UI actions. Server requests still authorize individually.
  const localApprovalMs=30_000;
  let recent,flight,epoch=0;
  const cacheKey = uid => 'zs.track.lease.' + encodeURIComponent(url) + '.' + (signedDevice?deviceProject:project) + '.' + encodeURIComponent(uid);

  function user() {
    const current = getUser();
    if (!url || (!signedDevice && !/^[1-9][0-9]{0,15}$/.test(project)) || Capacitor.getPlatform() !== 'android' || !current?.uid) throw denied();
    return current;
  }
  const same = uid => { if (getUser()?.uid !== uid) throw denied('Sitzung beendet.'); };
  async function clear(uid) {
    epoch++;recent=undefined;flight=undefined;
    blocked.add(uid);
    try { await SecureStorage.remove(cacheKey(uid)); } catch { /* Block memory fallback in this session. */ }
  }

  async function request(action,input = {}) {
    const current = user(), uid = current.uid;
    let response;
    if (navigator.onLine === false) throw denied('Gerät ist offline.',503);
    let token;
    try{token=await current.getIdToken();}
    catch(error){
      if(error?.code==='auth/network-request-failed')throw denied('Gerät ist offline.',503);
      await clear(uid);
      throw denied('Anmeldung nicht mehr gültig.',401);
    }
    const message = JSON.stringify({action,input,nonce:crypto.randomUUID(),...(signedDevice?{issuedAt:Date.now()}:{})});
    same(uid);
    let proof;
    if(signedDevice){
      const device=await pilotDevice.publicIdentity();
      same(uid);
      const payload=JSON.stringify(['zerostock.track.pilot.v1',deviceProject,uid,token,message]);
      const result=await pilotDevice.sign({payload});
      proof=JSON.stringify([device.deviceId,result.signature]);
    } else {
      const requestHash=await hash(JSON.stringify(['zerostock.track.v1',uid,token,message]));
      proof=(await integrity.attest({requestHash,cloudProjectNumber:project})).token;
    }
    same(uid);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(),signedDevice?75000:20000);
    try {
      response = await fetch(url, {method:'POST', headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},
        body:JSON.stringify({message,integrityToken:proof}), signal:controller.signal,
        credentials:'omit', cache:'no-store', redirect:'error'});
    } catch { throw denied('Container-Track-Dienst nicht erreichbar.',503); }
    finally { clearTimeout(timeout); }
    same(uid);
    if (!response.ok) {
      if ([401,403].includes(response.status)) await clear(uid);
      throw denied(response.status === 409 ? 'Synchronisationskonflikt.' : 'Container-Track-Anfrage abgelehnt.',response.status);
    }
    const body = await response.json();
    same(uid);
    return body;
  }
  async function authorize({allowOffline=false} = {}) {
    const uid=user().uid;
    if(flight?.uid===uid && flight.allowOffline===allowOffline)return flight.promise;
    const pending={uid,allowOffline};
    pending.promise=refreshGrant({allowOffline}).finally(()=>{if(flight===pending)flight=undefined;});
    flight=pending;
    return pending.promise;
  }
  async function refreshGrant({allowOffline}) {
    const uid = user().uid, key = cacheKey(uid), currentEpoch=epoch, started=performance.now();
    try {
      const grant = await request('authorize');
      if (grant.uid !== uid || !Number.isSafeInteger(grant.expiresAt) || !Number.isSafeInteger(grant.issuedAt) ||
        grant.expiresAt <= grant.issuedAt || grant.expiresAt-grant.issuedAt > eightHours ||
        !names.every(n => typeof grant.permissions?.[n] === 'boolean') || !grant.permissions.read) {
        await clear(uid); throw denied();
      }
      const ttl = Math.min(grant.expiresAt-grant.issuedAt, eightHours);
      if(epoch!==currentEpoch)throw denied();
      blocked.delete(uid);
      try {
        const clock = await clockPlugin.clock();
        await SecureStorage.set(key,{grant,boot:clock.boot,elapsed:clock.elapsed,ttl});
      } catch { /* Current online request can still proceed. */ }
      same(uid);
      if(epoch!==currentEpoch)throw denied();
      const current={...grant,expiresAt:Date.now()+ttl};
      recent={uid,until:started+localApprovalMs,grant:current};
      return current;
    } catch (error) {
      if (!allowOffline || ![502,503,504].includes(error.status) || blocked.has(uid)) throw error;
      const cached = await SecureStorage.get(key);
      const clock = await clockPlugin.clock();
      const age = clock.elapsed - cached?.elapsed;
      if (!cached || cached.grant?.uid !== uid || clock.boot < 0 || cached.boot !== clock.boot ||
          !Number.isSafeInteger(age) || age < 0 || !Number.isSafeInteger(cached.ttl) || cached.ttl > eightHours || age >= cached.ttl) throw denied();
      same(uid);
      return {...cached.grant,expiresAt:Date.now()+cached.ttl-age};
    }
  }
  async function approve(name, options) {
    const uid=user().uid;
    const grant = signedDevice&&(options?.allowOffline||navigator.onLine!==false)&&
      flight?.uid!==uid&&!blocked.has(uid)&&recent?.uid===uid&&
      performance.now()<recent.until&&Date.now()<recent.grant.expiresAt ? recent.grant : await authorize(options);
    same(uid);
    if (!names.includes(name) || grant.permissions[name] !== true) throw denied();
    return grant;
  }
  async function list(){
    const result={records:[],events:[]};
    let recordsAfter,eventsAfter;
    do{
      const page=await request('list',{recordsAfter,eventsAfter,freeOrder:true});
      if(!Array.isArray(page.records)||!Array.isArray(page.events))throw denied('Ungültige Serverantwort.');
      result.records.push(...page.records);result.events.push(...page.events);
      if((page.recordsAfter && page.recordsAfter===recordsAfter)||(page.eventsAfter && page.eventsAfter===eventsAfter))throw denied('Ungültige Seitenauswahl.');
      recordsAfter=page.recordsAfter||false;eventsAfter=page.eventsAfter||false;
    }while(recordsAfter||eventsAfter);
    return result;
  }
  async function pairingCode(){
    if(!(pilot||field))throw denied();
    const {uid}=user();
    const device=await pilotDevice.publicIdentity();
    same(uid);
    return JSON.stringify({uid,deviceId:device.deviceId,publicKey:device.publicKey});
  }
  return {request, authorize, approve, pairingCode, sync:command=>request('sync',command), list};
}
