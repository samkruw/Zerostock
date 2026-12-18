import {labRequest,labResponse} from './admin-offline-lab.mjs';
import {proofSession} from './proof-session.mjs';

const encode=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
function decode(text){
  const bytes=Uint8Array.from(atob(text.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
  if(encode(bytes)!==text)throw Error('Ungültiger Testnachweis.');
  return bytes;
}
// Android's SHA256withECDSA produces DER, while Web Crypto consumes padded r||s.
function p1363(der){
  if(der.length<8||der[0]!==0x30||der[1]!==der.length-2)throw Error('Ungültige Testsignatur.');
  const result=new Uint8Array(64);
  let i=2;
  for(const margin of [32,64]){
    if(der[i++]!==2)throw Error('Ungültige Testsignatur.');
    const length=der[i++];
    if(length<1||length>33||i+length>der.length||der[i]>=128||
       (length>1&&der[i]===0&&der[i+1]<128))throw Error('Ungültige Testsignatur.');
    const begin=i+(length>1&&der[i]===0?1:0);
    if(i+length-begin>32)throw Error('Ungültige Testsignatur.');
    result.set(der.subarray(begin,i+length),margin-(i+length-begin));
    i+=length;
  }
  if(i!==der.length)throw Error('Ungültige Testsignatur.');
  return result;
}

async function verify(challenge,deviceId,proof,now){
  let row;
  try{row=labRequest(challenge,deviceId,now);}catch{return false;}
  const {publicKey,signature}=JSON.parse(labResponse(proof));
  const spki=decode(publicKey);
  if(encode(await crypto.subtle.digest('SHA-256',spki))!==deviceId)return false;
  const key=await crypto.subtle.importKey('spki',spki,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
  const payload=new TextEncoder().encode(JSON.stringify(['zerostock.admin-offline-proof.v1',
    row.project,row.uid,row.deviceId,row.nonce,row.issuedAt,row.expiresAt]));
  return crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,p1363(decode(signature)),payload);
}

export async function runOfflineSelfTest(device,isCurrent=()=>true){
  if(!globalThis.crypto?.subtle)throw Error('Lokale Signaturprüfung nicht verfügbar.');
  const {deviceId}=await device.publicIdentity();
  if(!isCurrent())throw Error('Test beendet.');
  const now=Date.now(),expiresAt=now+300000;
  const request=JSON.stringify({project:'demo-zerostock-offline-proof',uid:'demo-admin',
    deviceId,nonce:encode(crypto.getRandomValues(new Uint8Array(32))),issuedAt:now,expiresAt});
  labRequest(request,deviceId,now);
  const row=JSON.parse(request);
  const user={uid:row.uid,emailVerified:true};
  const auth={currentUser:user,app:{options:{projectId:row.project}}};
  let epoch=1;
  const makeGuard=()=>proofSession({getAuth:()=>auth,getEpoch:()=>epoch,project:row.project,uid:row.uid,
    valid:()=>isCurrent()&&Date.now()<expiresAt});
  const original=makeGuard();
  const proof=await original.within(()=>device.prepareOfflineLabProof({request}));
  if(!await original.within(()=>verify(request,deviceId,proof,Date.now()))||
     await verify(request,deviceId,proof,expiresAt))
    throw Error('Testnachweis nicht bestätigt.');

  // Reuse the demonstrably valid proof, then change the session before its result.
  // These are in-memory demo users, never Firebase accounts.
  async function mustRefuse(change){
    let entered=false,wouldVerify=false;
    const guard=makeGuard();
    try{
      await guard.within(async()=>{
        entered=true;
        wouldVerify=await verify(request,deviceId,proof,Date.now());
        change();
        return wouldVerify;
      });
    }catch{
      if(entered&&wouldVerify&&isCurrent()&&Date.now()<expiresAt)return;
      throw Error('Sitzungswechsel konnte nicht getestet werden.');
    }
    throw Error('Alte Sitzung wurde nicht abgelehnt.');
  }
  await mustRefuse(()=>{auth.currentUser={uid:'demo-employee',emailVerified:true};});
  auth.currentUser=user;
  await mustRefuse(()=>{epoch++;});
  if(!isCurrent())throw Error('Test beendet.');
  return true;
}
