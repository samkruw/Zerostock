// Read-only gate. Atomic root writes maintain a tiny per-device authorization
// projection. It reveals only the caller's status, role and inventory version;
// no inventory, other accounts or permission grant is issued.
import {randomUUID,verify} from 'node:crypto';
import {approvalProofPayload,deviceEnrollmentKey} from './device-approval-service.mjs';
import {pilotPublicKey} from './pilot-device.mjs';
import {fail} from './policy.mjs';
const key=/^[A-Za-z0-9_-]{43}$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const uidCheck=/^[A-Za-z0-9_-]{1,128}$/;
const own=(o,k)=>o&&Object.hasOwn(o,k)?o[k]:undefined;
const roles=['admin','employee','customer'];
export function initialWarehouseVersion(value){
  if(value==null)return randomUUID();
  if(typeof value!=='string'||!uuid.test(value))fail(503,'Ungültiger Bestandsstand.');
  return value;
}
export function projectReadGates(state){
  const result={};
  const warehouseVersion=initialWarehouseVersion(state.warehouseVersion);
  if(Object.keys(state.devices||{}).length>500)fail(503,'Geräteprojektionsgrenze.');
  for(const [id,device] of Object.entries(state.devices||{})){
    const profile=own(state.users,device.uid);
    if(!uidCheck.test(device.uid)||!key.test(device.deviceId)||id!==deviceEnrollmentKey(device.uid,device.deviceId)||
       !['android','browser'].includes(device.platform)||typeof device.active!=='boolean')fail(503,'Ungültiges Gerät.');
    if(!profile||profile.active!==true||!roles.includes(profile.role))continue;
    result[id]={uid:device.uid,deviceId:device.deviceId,publicKey:device.publicKey,platform:device.platform,
      active:device.active,role:profile.role,warehouseVersion};
  }
  return result;
}
export function createProductionReadGate({projectId,verifyIdToken,readGate,readOwnProfile,readDevice,now=Date.now}){
  return async ({idToken,message,signature,platform})=>{
    if(typeof idToken!=='string'||!idToken||idToken.length>16000||typeof message!=='string'||Buffer.byteLength(message)>4096||
       typeof signature!=='string'||!/^[A-Za-z0-9_-]{86,108}$/.test(signature)||!['android','browser'].includes(platform))fail(400,'Ungültiger Gerätenachweis.');
    const actor=(await verifyIdToken(idToken))?.uid;
    if(typeof actor!=='string'||!uidCheck.test(actor))fail(401,'Ungültiges Konto.');
    let e;try{e=JSON.parse(message);}catch{fail(400,'Ungültige Anfrage.');}
    const t=now();
    if(!e||Object.keys(e).length!==5||e.action!=='read-gate'||typeof e.deviceId!=='string'||!key.test(e.deviceId)||typeof e.nonce!=='string'||!uuid.test(e.nonce)||
       !Number.isSafeInteger(e.issuedAt)||e.issuedAt>t+10000||e.issuedAt<t-90000||
       !e.input||Object.keys(e.input).length!==1||typeof e.input.publicKey!=='string'||e.input.publicKey.length>200)fail(403,'Ungültiger Gerätenachweis.');
    const row=await readGate(deviceEnrollmentKey(actor,e.deviceId));
    const publicKey=row?.publicKey??e.input.publicKey;
    let valid=false;
    try{
      const p=pilotPublicKey(publicKey),sig=Buffer.from(signature,'base64url');
      valid=p.id===e.deviceId&&sig.toString('base64url')===signature&&verify('sha256',Buffer.from(approvalProofPayload(projectId,actor,idToken,message)),
        platform==='browser'?{key:p.key,dsaEncoding:'ieee-p1363'}:p.key,sig);
    }catch{}
    if(!valid)fail(403,'Ungültiger Gerätenachweis.');
    if(!row){
      // Only an actual eligible account may request the slower registration
      // status path. No legacy DB or old pilot access.
      const profile=await readOwnProfile(actor);
      if(profile?.active!==true||!roles.includes(profile.role))fail(403,'Kein aktives Konto.');
      return {status:'not-projected'};
    }
    if(row.publicKey!==e.input.publicKey||row.uid!==actor||row.deviceId!==e.deviceId||row.platform!==platform||!roles.includes(row.role)||
       !uuid.test(row.warehouseVersion||'')||typeof row.active!=='boolean')fail(403,'Ungültiges Gerät.');
    // Recheck compact authoritative records too, so privileged emergency
    // console revocation cannot be masked by a stale mirrored projection.
    const [profile,device]=await Promise.all([readOwnProfile(actor),readDevice(deviceEnrollmentKey(actor,e.deviceId),platform)]);
    if(profile?.active!==true||profile.role!==row.role)fail(403,'Kein aktives Konto.');
    if(!device||device.uid!==actor||device.publicKey!==row.publicKey||typeof device.active!=='boolean'||
       (platform==='browser'&&(device.deviceId!==e.deviceId||device.platform!=='browser')))fail(403,'Gerät nicht freigegeben.');
    if(!row.active||!device.active)return {status:'revoked'};
    return {status:'approved',role:row.role,warehouseVersion:row.warehouseVersion};
  };
}
