// Operator-only first-admin bootstrap. Never import into the public Worker
// router. The caller must independently read the verified Firebase account and
// explicitly approve the precise UID, device fingerprint and issued nonce.
import {randomUUID} from 'node:crypto';
import {verifyObservedDeviceProof,verifyProductionAdminProof} from './production-admin-proof.mjs';
import {deviceEnrollmentKey} from './device-approval-service.mjs';
import {projectReadGates} from './production-read-gate.mjs';
import {productionProjectId} from './production-target.mjs';

export function createProductionFirstAdmin({projectId,repository,lookupVerifiedAccount,now=Date.now}){
 if(projectId!==productionProjectId||typeof repository?.transactBlank!=='function'||typeof lookupVerifiedAccount!=='function')throw Error('Produktives ZeroStock-Erstfreigabeverfahren erforderlich.');
 return async function grant(input){
  const denied=()=>Error('Erstfreigabe abgelehnt.');
  const original=Object.freeze({...input?.original}),proof=Object.freeze({...input?.proof}),approval=Object.freeze({...input?.approval}),observedDeviceId=input?.observedDeviceId;
  const approved=()=>approval.purpose==='first-admin-on-blank-root'&&approval.uid===original.uid&&approval.deviceId===original.deviceId&&approval.nonce===original.nonce&&typeof approval.name==='string'&&approval.name.trim().length>0&&approval.name.trim().length<=120&&typeof approval.email==='string'&&approval.email.trim().length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(approval.email);
  if(!approved()||!verifyObservedDeviceProof({original,proof,observedDeviceId,now:now()}))throw denied();
  const account=await lookupVerifiedAccount(original.uid);
  const allowed=()=>verifyProductionAdminProof({original,proof,account,observedDeviceId,now:now()})&&typeof account?.email==='string'&&account.email.trim().toLowerCase()===approval.email.trim().toLowerCase();
  if(!allowed())throw denied();
  return repository.transactBlank(root=>{
   if(root!==null&&(!root||typeof root!=='object'||Array.isArray(root)||Object.keys(root).length!==0))throw Error('Nicht leerer Produktivbestand; keine Erstfreigabe.');
   if(!allowed())throw denied();
   const time=now(),uid=original.uid,id=deviceEnrollmentKey(uid,original.deviceId),warehouseVersion=randomUUID(),auditId=randomUUID();
   const users={[uid]:{name:approval.name.trim(),email:approval.email.trim().toLowerCase(),role:'admin',language:'de',active:true,createdAt:time,createdBy:'first-admin-operator'}};
   const devices={[id]:{uid,deviceId:original.deviceId,publicKey:proof.publicKey,label:'Erstadmin Android',platform:'android',active:true,approvedAt:time,approvedBy:'first-admin-operator'}};
   return {users,warehouseVersion,containerTrack:{pilotDevices:devices,deviceApproval:{deviceApprovalAudit:{[auditId]:{action:'first-admin-operator',targetId:id,uid,time,nonce:original.nonce}}}},readGate:projectReadGates({users,devices,warehouseVersion})};
  });
 };
}
