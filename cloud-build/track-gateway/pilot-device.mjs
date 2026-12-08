import {createHash,createPublicKey,verify} from 'node:crypto';
import {fail,validId} from './policy.mjs';
import {rehearsalProjectId} from '../android-track/warehouse-rehearsal.mjs';
import {productionProjectId} from './production-target.mjs';
import {serverConfiguration} from './configuration.mjs';

export const pilotDomain='zerostock.track.pilot.v1';
export const pilotProjectPattern=/^zerostock-v6-pilot-[a-z0-9]{3,11}$/;
const idFormat=/^[A-Za-z0-9_-]{43}$/;
const encoded=/^[A-Za-z0-9_-]+$/;

function decode(value,low,high){
  if(typeof value!=='string'||!encoded.test(value)||value.length>high*2) throw Error('invalid key or signature');
  const bytes=Buffer.from(value,'base64url');
  if(bytes.length<low||bytes.length>high||bytes.toString('base64url')!==value)throw Error('invalid encoding');
  return bytes;
}
export function pilotPublicKey(value){
  const bytes=decode(value,70,130);
  const key=createPublicKey({key:bytes,format:'der',type:'spki'});
  if(key.asymmetricKeyType!=='ec'||key.asymmetricKeyDetails?.namedCurve!=='prime256v1'||
    !key.export({format:'der',type:'spki'}).equals(bytes))throw Error('expected canonical P-256 public key');
  const id=createHash('sha256').update(bytes).digest('base64url');
  return {id,key};
}

export function pilotServerConfiguration(env){
  const cfg=serverConfiguration(env);
  const p=cfg.projectId;
  if(!pilotProjectPattern.test(p)||
     ![p+'.firebaseio.com',p+'-default-rtdb.firebaseio.com',p+'-default-rtdb.europe-west1.firebasedatabase.app'].includes(new URL(cfg.databaseURL).hostname)){
    throw Error('Pilot gateway only accepts the separate ZeroStock pilot Firebase project and its own database.');
  }
  return cfg;
}

export function pilotEnrollmentId(uid,deviceId){
  return createHash('sha256').update(uid+'\n'+deviceId).digest('hex');
}

export function parsePilotEnrollment(value){
  const obj=JSON.parse(value);
  const result={uid:validId(obj.uid),publicKey:obj.publicKey};
  const derived=pilotPublicKey(result.publicKey);
  if(obj.deviceId!==derived.id)throw Error('Device fingerprint does not match its public key.');
  return {deviceId:derived.id, ...result};
}

export function createPilotDeviceVerifier(projectId){
  if(!pilotProjectPattern.test(projectId))throw Error('Pilot project required.');
  return signedDeviceVerifier(projectId);
}
export function createProductionDeviceVerifier(projectId){
  if(projectId!==productionProjectId)throw Error('ZeroStock V6 production project required.');
  return signedDeviceVerifier(projectId);
}
// Emulator-only entry point. Keep the live worker's project guards intact.
export function createRehearsalDeviceVerifier(projectId,env=process.env){
  if(projectId!==rehearsalProjectId||['FIREBASE_AUTH_EMULATOR_HOST','FIREBASE_DATABASE_EMULATOR_HOST'].some(
      key=>!/^(127\.0\.0\.1|localhost):[1-9][0-9]{0,4}$/.test(env[key]||'')))throw Error('Local warehouse rehearsal required.');
  return signedDeviceVerifier(projectId);
}
function signedDeviceVerifier(projectId){
  return ({uid,idToken,message,integrityToken,envelope,time})=>{
    let deviceId,signature;
    try{
      const proof=JSON.parse(integrityToken);
      if(!Array.isArray(proof)||proof.length!==2||typeof proof[0]!=='string'||!idFormat.test(proof[0]))throw Error('invalid proof');
      [deviceId]=proof;
      signature=decode(proof[1],64,80);
    }catch{fail(403,'Gerätenachweis ungültig.');}
    if(!Number.isSafeInteger(envelope.issuedAt)||envelope.issuedAt>time+10000||envelope.issuedAt<time-90000){
      fail(403,'Gerätenachweis abgelaufen.');
    }
    const payload=Buffer.from(JSON.stringify([pilotDomain,projectId,uid,idToken,message]));
    // Check against the transaction's live enrollment state, not a cached grant.
    // A concurrent revocation therefore participates in the same commit boundary.
    return state=>{
      const trusted=state.pilotDevices?.[pilotEnrollmentId(uid,deviceId)];
      if(!trusted||trusted.uid!==uid||trusted.active!==true)fail(403,'Gerät nicht freigegeben.');
      let verified=false;
      try{
        const enrolled=pilotPublicKey(trusted.publicKey);
        verified=enrolled.id===deviceId && verify('sha256',payload,enrolled.key,signature);
      }catch{ /* malformed approved key or proof is never accepted */ }
      if(!verified)fail(403,'Gerätenachweis ungültig.');
    };
  };
}
