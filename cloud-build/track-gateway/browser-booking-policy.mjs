import {createHash,randomBytes,verify} from 'node:crypto';
import {pilotPublicKey} from './pilot-device.mjs';
import {deviceEnrollmentKey,approvalProofPayload} from './device-approval-service.mjs';

const domain='zerostock.warehouse.browser.v1';
const fingerprint=/^[A-Za-z0-9_-]{43}$/;
const sigFormat=/^[A-Za-z0-9_-]{86}$/;
const safeUid=/^[A-Za-z0-9_-]{1,128}$/;
const isIssuer=value=>typeof value==='string' && /^[a-z][a-z0-9-]{4,62}$/.test(value);
const hash=value=>createHash('sha256').update(value).digest('base64url');
const keyFor=deviceEnrollmentKey;
const denied=()=>{const e=new Error('Browserbuchung nicht erlaubt.');e.status=403;throw e;};
function own(object,key){return object && Object.hasOwn(object,key)?object[key]:undefined;}

export const browserEnrollmentKey=keyFor;

// The caller must verify Firebase identity and authorize access to this server-only
// operation. Derive actor, project and request bytes from that verified request,
// never from the client-supplied proof. Persist issue/approval only on the server.
export function issueBookingChallenge({projectId,actorUid,browserId,body,now=Date.now()}){
  if(!isIssuer(projectId)||typeof actorUid!=='string'||!safeUid.test(actorUid)||
     typeof browserId!=='string'||!fingerprint.test(browserId)||typeof body!=='string'||
     !body.length||Buffer.byteLength(body)>32768||!Number.isSafeInteger(now)||now<=0||
     !Number.isSafeInteger(now+90000))denied();
  return {projectId,uid:actorUid,browserId,challengeId:randomBytes(32).toString('base64url'),
    bodyHash:hash(body),expiresAt:now+90000};
}

export function bookingProofBytes({projectId,uid,browserId,challengeId,bodyHash,expiresAt}){
  return JSON.stringify([domain,projectId,uid,browserId,challengeId,bodyHash,expiresAt]);
}

// Call from the same atomic transaction as the inventory mutation. Nothing is
// changed here; the caller consumes the returned challenge when it commits, so
// approval revocation and replay are checked against live transaction state.
export function androidBookingProofBytes(challenge,idToken){
  const {projectId,uid,browserId,challengeId,bodyHash,expiresAt}=challenge;
  return approvalProofPayload(projectId,uid,idToken,JSON.stringify(['zerostock.warehouse.android.v1',projectId,uid,browserId,challengeId,bodyHash,expiresAt]));
}
export function authorizeBrowserBooking({state,projectId,actorUid,body,proof,now=Date.now(),platform='browser',idToken}){
  if(!isIssuer(projectId)||typeof actorUid!=='string'||!safeUid.test(actorUid)||
     typeof body!=='string'||!body.length||Buffer.byteLength(body)>32768||
     !Number.isSafeInteger(now)||now<=0)denied();
  const user=own(state?.users,actorUid);
  if(user?.active!==true||!['admin','employee'].includes(user.role))denied();
  const {browserId,challengeId,signature}=proof||{};
  if(typeof browserId!=='string'||!fingerprint.test(browserId)||
     typeof challengeId!=='string'||!fingerprint.test(challengeId)||
     typeof signature!=='string'||(platform==='android'?!/^[A-Za-z0-9_-]{86,108}$/.test(signature):!sigFormat.test(signature)))denied();
  const approval=own(state?.devices,keyFor(actorUid,browserId));
  if(approval?.active!==true||approval.uid!==actorUid||approval.deviceId!==browserId||approval.platform!==platform)denied();
  const challenge=own(state?.browserChallenges,challengeId);
  if(!challenge||(challenge.platform??'browser')!==platform||challenge.usedAt!==undefined||challenge.projectId!==projectId||
     challenge.uid!==actorUid||challenge.browserId!==browserId||challenge.challengeId!==challengeId||
     challenge.bodyHash!==hash(body)||!Number.isSafeInteger(challenge.expiresAt)||challenge.expiresAt<=now||
     challenge.expiresAt>now+90000)denied();
  let accepted=false;
  try{
    const {id,key}=pilotPublicKey(approval.publicKey);
    const bytes=Buffer.from(signature,'base64url');
    accepted=id===browserId&&bytes.toString('base64url')===signature&&
      (platform==='android'&&typeof idToken==='string'
        ?verify('sha256',Buffer.from(androidBookingProofBytes(challenge,idToken)),key,bytes)
        :platform==='browser'&&verify('sha256',Buffer.from(bookingProofBytes(challenge)),{key,dsaEncoding:'ieee-p1363'},bytes));
  }catch{ /* Invalid and unapproved keys fail closed. */ }
  if(!accepted)denied();
  return {challengeId,usedAt:now};
}
