import {createHash,randomInt,randomUUID,verify} from 'node:crypto';
import {rehearsalProjectId} from '../android-track/warehouse-rehearsal.mjs';
import {pilotPublicKey} from './pilot-device.mjs';
import {customerPlan} from './customer-plan.mjs';
import {fail,validId} from './policy.mjs';

const domain='zerostock.device-approval.v1';
const keyFormat=/^[A-Za-z0-9_-]{43}$/;
const signatureFormat=/^[A-Za-z0-9_-]{86,108}$/;
const actions=new Set(['request','status','list','approve','revoke','users.list','users.update','users.register','customer.plan']);
const requestMs=15*60*1000;
const proofMs=90000;
const hash=value=>createHash('sha256').update(value).digest('hex');
export const deviceEnrollmentKey=(uid,deviceId)=>hash(uid+'\n'+deviceId);
export const approvalProofPayload=(projectId,uid,idToken,message)=>JSON.stringify([domain,projectId,uid,idToken,message]);
const own=(map,key)=>map&&Object.hasOwn(map,key)?map[key]:undefined;
const staff=profile=>profile?.active===true&&['admin','employee'].includes(profile.role);
const requestView=(entry,profile)=>({requestId:entry.requestId,user:String(profile?.name||'Mitarbeiter').slice(0,100),
  label:entry.label,platform:entry.platform,code:entry.code,expiresAt:entry.expiresAt});
const deviceView=(entry,profile)=>({id:deviceEnrollmentKey(entry.uid,entry.deviceId),user:String(profile?.name||'Mitarbeiter').slice(0,100),
  label:entry.label,platform:entry.platform,approvedAt:entry.approvedAt});

function publicKey(identity,deviceId){
  try{const value=pilotPublicKey(identity.publicKey);if(value.id===deviceId)return value.key;}catch{}
  fail(403,'Gerätenachweis ungültig.');
}
function parse(message,clock){
  let e;
  try{e=JSON.parse(message);}catch{fail(400,'Ungültige Anfrage.');}
  if(!e||!actions.has(e.action)||!e.input||typeof e.input!=='object'||Array.isArray(e.input)||
     typeof e.deviceId!=='string'||!keyFormat.test(e.deviceId)||
     !Number.isSafeInteger(e.issuedAt)||e.issuedAt>clock+10000||e.issuedAt<clock-proofMs)fail(403,'Ungültige oder abgelaufene Anfrage.');
  validId(e.nonce);
  return e;
}
function signatureIsValid(key,platform,payload,encoded){
  try{
    const sig=Buffer.from(encoded,'base64url');
    if(sig.toString('base64url')!==encoded)return false;
    const options=platform==='browser'?{key,dsaEncoding:'ieee-p1363'}:key;
    return verify('sha256',Buffer.from(payload),options,sig);
  }catch{return false;}
}

// The adapter verifies current Firebase identity and makes a single atomic
// transaction across profiles, device approvals, audit and replay records.
// No public route, live storage binding or bootstrap bypass is created here.
export function createDeviceApprovalService({projectId,verifyIdToken,repository,now=Date.now,allowedPlatforms=['android','browser'],allowUnregisteredAndroidStatus=false,enableUserManagement=false,enableCustomerPlanning=false,lookupProductionUser}){
  if(typeof projectId!=='string'||!/^[a-z][a-z0-9-]{4,62}$/.test(projectId))throw Error('Missing device approval project.');
  const eligible=(profile,platform)=>staff(profile)||enableCustomerPlanning===true&&['android','browser'].includes(platform)&&profile?.active===true&&profile.role==='customer';
  return async function execute({idToken,message,signature,platform}){
    if(typeof idToken!=='string'||!idToken||idToken.length>16000||typeof message!=='string'||
      Buffer.byteLength(message)>4096||typeof signature!=='string'||!signatureFormat.test(signature))fail(400,'Ungültiger Gerätenachweis.');
    const uid=validId((await verifyIdToken(idToken)).uid),time=now(),e=parse(message,time);
    const enrollmentId=deviceEnrollmentKey(uid,e.deviceId),nonceKey=hash(uid+'\n'+e.nonce),executionId=randomUUID();
    const requestId=randomUUID(),code=String(randomInt(0,1000000)).padStart(6,'0');
    const payload=approvalProofPayload(projectId,uid,idToken,message);
    const outcome=await repository.transact(state=>{
      const profile=own(state.users,uid);if(!eligible(profile,platform))fail(403,'Kein aktives berechtigtes Konto.');
      if(e.action==='customer.plan'&&(!enableCustomerPlanning||!['android','browser'].includes(platform)||profile.role!=='customer'||Object.keys(e.input).length))fail(403,'Planer nicht verfügbar.');
      state.devices??={};state.openDeviceRequests??={};state.deviceApprovalNonces??={};state.deviceApprovalAudit??={};
      const device=own(state.devices,enrollmentId),pending=own(state.openDeviceRequests,enrollmentId);
      const approvalStatus=device?.active===true?'approved':device?.active===false?'revoked':null;
      const userAction=['users.list','users.update','users.register'].includes(e.action);
      if(userAction&&(!enableUserManagement||platform!=='android'))fail(403,'Geschützte Benutzerverwaltung nicht verfügbar.');
      const adminAction=userAction||['list','approve','revoke'].includes(e.action);
      if(adminAction&&(profile.role!=='admin'||approvalStatus!=='approved'))fail(403,'Freigegebenes Admin-Gerät erforderlich.');
      let identity=device||pending;
      if(adminAction&&platform==='browser')fail(403,'Pilotverwaltung nur auf dem Admin-Handy.');
      if(!identity && e.action==='status' && (platform==='browser'||((projectId===rehearsalProjectId||allowUnregisteredAndroidStatus)&&platform==='android')) && typeof e.input.publicKey==='string'){
        const candidate={publicKey:e.input.publicKey};
        if(!signatureIsValid(publicKey(candidate,e.deviceId),platform,payload,signature))fail(403,'Gerätenachweis ungültig.');
        return {status:'not-requested'};
      }
      if(e.action==='request'&&!identity){
        const label=e.input.label;
        if(!allowedPlatforms.includes(e.input.platform)||(platform&&platform!==e.input.platform)||typeof label!=='string'||!label.trim()||
           label.length>60||/[\p{Cc}\p{Cf}]/u.test(label))fail(400,'Ungültige Gerätebezeichnung.');
        identity={uid,deviceId:e.deviceId,publicKey:e.input.publicKey,platform:e.input.platform,label:label.trim()};
      }
      if(!identity||(platform&&identity.platform!==platform)||identity.uid!==uid||identity.deviceId!==e.deviceId||
         !signatureIsValid(publicKey(identity,e.deviceId),identity.platform,payload,signature)) fail(403,'Gerätenachweis ungültig.');
      const nonces=state.deviceApprovalNonces;
      for(const [k,v] of Object.entries(nonces))if(v.expiresAt<=time)delete nonces[k];
      if(own(nonces,nonceKey)&&nonces[nonceKey].owner!==executionId)fail(409,'Anfrage bereits verwendet.');
      if(!own(nonces,nonceKey)&&Object.keys(nonces).length>=10000)fail(429,'Zu viele Anfragen.');
      nonces[nonceKey]={expiresAt:time+proofMs+10000,owner:executionId};
      for(const [k,v] of Object.entries(state.openDeviceRequests))if(v.expiresAt<=time)delete state.openDeviceRequests[k];
      if(e.action==='request'||e.action==='status'){
        if(approvalStatus)return {status:approvalStatus,...(approvalStatus==='approved'&&profile.role==='customer'?{role:'customer'}:{})};
        if(pending&&pending.expiresAt>time)return {status:'pending',code:pending.code,expiresAt:pending.expiresAt};
        if(e.action==='status')return {status:'not-requested'};
        const open=Object.values(state.openDeviceRequests);
        if(open.length>=300||open.filter(row=>row.uid===uid).length>=2)fail(429,'Zu viele offene Freigabeanfragen.');
        state.openDeviceRequests[enrollmentId]={...identity,requestId,code,expiresAt:time+requestMs};
        return {status:'pending',code,expiresAt:time+requestMs};
      }
      if(e.action==='customer.plan'){
        if(approvalStatus!=='approved')fail(403,'Gerätefreigabe erforderlich.');
        return customerPlan(state);
      }
      if(e.action==='users.register'){
        const {uid:targetUid,email,name,role,language}=e.input;
        if(Object.keys(e.input).length!==5||typeof targetUid!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(targetUid)||targetUid===uid||
           typeof email!=='string'||email!==email.trim().toLowerCase()||email.length>254||!/^([^\s@]+)@([^\s@]+)\.([^\s@]+)$/.test(email)||
           typeof name!=='string'||!name.trim()||name!==name.trim()||name.length>120||/[\p{Cc}\p{Cf}]/u.test(name)||
           !['admin','employee','customer'].includes(role)||!['de','en'].includes(language))fail(400,'Ungültige Benutzerregistrierung.');
        if(typeof lookupProductionUser!=='function')fail(503,'Kontoprüfung nicht verfügbar.');
        return {registration:{uid:targetUid,email,name,role,language}};
      }
      if(e.action==='users.list'){
        if(Object.keys(e.input).length)fail(400,'Ungültige Benutzerabfrage.');
        const rows=Object.entries(state.users);
        if(rows.length>500)fail(429,'Benutzerlimit erreicht.');
        const clean=(value,max)=>typeof value==='string'?value.replace(/[\p{Cc}\p{Cf}]/gu,'').slice(0,max):'';
        return {users:rows.map(([id,row])=>({id:validId(id),name:clean(row?.name,120),email:clean(row?.email,254),
          role:['admin','employee','customer'].includes(row?.role)?row.role:'unknown',active:row?.active===true}))};
      }
      if(e.action==='users.update'){
        const {uid:targetUid,role,active,expectedRole,expectedActive}=e.input;
        const roles=['admin','employee','customer'];
        if(Object.keys(e.input).some(k=>!['uid','role','active','expectedRole','expectedActive'].includes(k))||
           typeof targetUid!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(targetUid)||!roles.includes(expectedRole)||typeof expectedActive!=='boolean'||
           (role===undefined&&active===undefined)||(role!==undefined&&!roles.includes(role))||(active!==undefined&&typeof active!=='boolean'))fail(400,'Ungültige Benutzeränderung.');
        if(targetUid===uid)fail(403,'Eigenes Konto kann hier nicht verändert werden.');
        const target=own(state.users,targetUid);
        if(!target||target.role!==expectedRole||target.active!==expectedActive)fail(409,'Benutzerprofil wurde geändert.');
        state.users[targetUid]={...target,...(role===undefined?{}:{role}),...(active===undefined?{}:{active}),updatedAt:time};
        audit(state,{action:'user-update',targetId:targetUid,uid,time,executionId});
        return {status:'updated'};
      }
      if(e.action==='list'){
        const requests=Object.values(state.openDeviceRequests)
          .filter(row=>eligible(own(state.users,row.uid),row.platform)).sort((a,b)=>a.expiresAt-b.expiresAt)
          .map(row=>requestView(row,own(state.users,row.uid)));
        const devices=Object.values(state.devices).filter(row=>row.active===true)
          .map(row=>deviceView(row,own(state.users,row.uid)));
        if(devices.length>500)fail(429,'Geräteliste überschreitet das erlaubte Limit.');
        return {requests,devices};
      }
      if(e.action==='approve'){
        const targetRequest=validId(e.input.requestId);
        const match=Object.entries(state.openDeviceRequests).find(([,row])=>row.requestId===targetRequest);
        if(!match)fail(409,'Freigabeanfrage nicht mehr offen.');
        const [targetId,target]=match;
        if(!eligible(own(state.users,target.uid),target.platform))fail(403,'Kein aktives berechtigtes Konto.');
        if(targetId!==deviceEnrollmentKey(target.uid,target.deviceId)||own(state.devices,targetId))fail(409,'Gerät ist bereits erfasst.');
        if(Object.keys(state.devices).length>=500)fail(429,'Gerätelimit erreicht.');
        state.devices[targetId]={uid:target.uid,deviceId:target.deviceId,publicKey:target.publicKey,
          label:target.label,platform:target.platform,active:true,approvedAt:time,approvedBy:uid};
        delete state.openDeviceRequests[targetId];
        audit(state,{action:'approve',targetId,uid,time,executionId});
        return {status:'approved'};
      }
      const targetId=e.input.id;
      if(typeof targetId!=='string'||!/^[a-f0-9]{64}$/.test(targetId)||own(state.devices,targetId)?.active!==true)fail(409,'Gerät ist nicht freigegeben.');
      const otherAdmin=Object.entries(state.devices).some(([key,row])=>key!==targetId&&row.active===true&&(!platform||platform!=='android'||row.platform==='android')&&
        staff(own(state.users,row.uid))&&own(state.users,row.uid).role==='admin');
      if(!otherAdmin)fail(409,'Letztes freigegebenes Admin-Gerät kann nicht gesperrt werden.');
      state.devices[targetId]={...state.devices[targetId],active:false,revokedAt:time,revokedBy:uid};
      audit(state,{action:'revoke',targetId,uid,time,executionId});
      return {status:'revoked'};
    });
    if(e.action!=='users.register')return outcome;
    // Only a transaction-confirmed Android admin reaches this account lookup.
    // No identity creation or password access with the server account. After
    // external lookup, re-authorize against current atomic roles and devices.
    const registration=outcome.registration,observed=await lookupProductionUser(registration.uid);
    if(!observed||observed.uid!==registration.uid||observed.email!==registration.email||observed.disabled===true)fail(403,'Firebase-Konto stimmt nicht überein.');
    return repository.transact(state=>{
      const checkedAt=now(),actor=own(state.users,uid),device=own(state.devices,enrollmentId),nonce=own(state.deviceApprovalNonces,nonceKey);
      if(!staff(actor)||actor.role!=='admin'||device?.active!==true||device.platform!=='android'||device.uid!==uid||device.deviceId!==e.deviceId||
         !nonce||nonce.owner!==executionId||nonce.expiresAt<=checkedAt||e.issuedAt<checkedAt-proofMs||
         !signatureIsValid(publicKey(device,e.deviceId),'android',payload,signature))fail(403,'Freigegebenes Admin-Gerät erforderlich.');
      const existing=own(state.users,registration.uid);
      if(existing){
        if(existing.active===true&&['email','name','role','language'].every(key=>existing[key]===registration[key]))return {status:'duplicate'};
        fail(409,'Benutzerprofil existiert bereits.');
      }
      if(Object.keys(state.users).length>=500||Object.entries(state.users).some(([id,row])=>id!==registration.uid&&String(row?.email||'').toLowerCase()===registration.email))fail(409,'Benutzerprofil konnte nicht angelegt werden.');
      const {uid:target,...profile}=registration;
      state.users[target]={...profile,active:true,createdAt:checkedAt,createdBy:uid};
      audit(state,{action:'user-register',targetId:target,uid,time:checkedAt,executionId});
      return {status:'registered'};
    });
  };
}
function audit(state,entry){
  const events=state.deviceApprovalAudit,entries=Object.entries(events);
  if(entries.length>=1000){
    entries.sort(([,a],[,b])=>a.time-b.time);
    for(const [key] of entries.slice(0,entries.length-999))delete events[key];
  }
  const {executionId,...event}=entry;
  events[executionId]=event;
}
