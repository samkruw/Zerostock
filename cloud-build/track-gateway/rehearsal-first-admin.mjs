// Operator-side demo exercise only. This module is not imported by any HTTP
// handler. It must never be configured against the pilot or working inventory.
import {randomUUID,timingSafeEqual} from 'node:crypto';
import {rehearsalProjectId} from '../android-track/warehouse-rehearsal.mjs';
import {deviceEnrollmentKey} from './device-approval-service.mjs';
import {pilotPublicKey} from './pilot-device.mjs';
import {fail,validId} from './policy.mjs';

const loopback=/^(?:127\.0\.0\.1|localhost):[1-9][0-9]{0,4}$/;
const own=(obj,key)=>obj&&Object.hasOwn(obj,key)?obj[key]:undefined;
const codeShape=/^[0-9]{6}$/;

export function createRehearsalFirstAdmin({projectId,repository,readAuthUser,now=Date.now}){
  if(projectId!==rehearsalProjectId||
     ['FIREBASE_AUTH_EMULATOR_HOST','FIREBASE_DATABASE_EMULATOR_HOST'].some(key=>!loopback.test(process.env[key]||'')))
    throw Error('First-admin rehearsal requires both local ZeroStock emulators.');
  return async ({uid,deviceId,code})=>{
    validId(uid);
    if(typeof deviceId!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(deviceId)||
       typeof code!=='string'||!codeShape.test(code))fail(400,'Ungültige Erstfreigabe.');
    const authUser=await readAuthUser(uid);
    if(authUser?.uid!==uid||authUser.disabled!==false)fail(403,'Aktives Testkonto erforderlich.');
    const enrollmentId=deviceEnrollmentKey(uid,deviceId),auditId=randomUUID();
    return repository.transact(state=>{
      const profile=own(state.users,uid);
      if(profile?.role!=='admin'||profile.active!==true)fail(403,'Aktives Admin-Konto erforderlich.');
      if(!state.devices||Object.keys(state.devices).length)fail(409,'Erstfreigabe nicht mehr möglich.');
      const row=own(state.openDeviceRequests,enrollmentId),time=now();
      if(!row||row.uid!==uid||row.deviceId!==deviceId||row.platform!=='android'||
         !Number.isSafeInteger(row.expiresAt)||row.expiresAt<=time||
         typeof row.code!=='string'||!codeShape.test(row.code)||
         !timingSafeEqual(Buffer.from(code),Buffer.from(row.code)))fail(403,'Testanfrage oder Prüfcode ungültig.');
      let derived;
      try{derived=pilotPublicKey(row.publicKey).id;}catch{fail(403,'Gerätenachweis ungültig.');}
      if(derived!==deviceId)fail(403,'Gerätenachweis ungültig.');
      state.devices[enrollmentId]={uid,deviceId,publicKey:row.publicKey,label:row.label,platform:'android',
        active:true,approvedAt:time,approvedBy:'rehearsal-operator'};
      delete state.openDeviceRequests[enrollmentId];
      const audit=state.deviceApprovalAudit??={};
      audit[auditId]={action:'rehearsal-first-admin',targetId:enrollmentId,uid,time};
      return {status:'approved'};
    });
  };
}
