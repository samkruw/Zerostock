// Unwired source for the production candidate. It has no network/DB access and
// still needs a native bridge pinned to the working APK and its Keystore identity.
export const adminProofProject='zerostock-v6-produktiv';
export const adminProofPackage='ch.zerogen.zerostock';
const domain='zerostock.admin-owner-proof.v1';
const id32=/^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/;
const uidFormat=/^[A-Za-z0-9_-]{1,128}$/;
const own=(row,fields)=>Boolean(row&&typeof row==='object'&&!Array.isArray(row)&&
  Object.keys(row).length===fields.length&&fields.every(key=>Object.hasOwn(row,key)));
const fields=['project','appPackage','uid','deviceId','nonce','issuedAt','expiresAt'];
const valid=(value,pattern)=>typeof value==='string'&&pattern.test(value);

export function validProductionChallenge(c,now){
  return own(c,fields)&&c.project===adminProofProject&&c.appPackage===adminProofPackage&&
    valid(c.uid,uidFormat)&&valid(c.deviceId,id32)&&valid(c.nonce,id32)&&
    [now,c.issuedAt,c.expiresAt].every(Number.isSafeInteger)&&c.issuedAt>=0&&
    c.issuedAt<=now&&c.expiresAt>now&&c.expiresAt-c.issuedAt<=300000;
}
export function productionProofPayload(c){
  return JSON.stringify([domain,c.project,c.appPackage,c.uid,c.deviceId,c.nonce,c.issuedAt,c.expiresAt]);
}
export function validProductionProofShape(row){
  return own(row,['publicKey','signature'])&&valid(row.publicKey,/^[A-Za-z0-9_-]{94,174}$/)&&
    valid(row.signature,/^[A-Za-z0-9_-]{86,107}$/);
}

export async function prepareProductionAdminProof({config,native,challenge,getSession,clock=Date.now}){
  const error=()=>Error('Produktiver Gerätenachweis nicht verfügbar.');
  // Snapshot the exact original; asynchronous confirmations must never mutate it.
  if(config?.project!==adminProofProject||config?.appPackage!==adminProofPackage||
     !validProductionChallenge(challenge,clock()))throw error();
  const request=Object.freeze(Object.fromEntries(fields.map(key=>[key,challenge[key]])));
  const epoch=getSession()?.epoch;
  const current=()=>{
    const s=getSession();
    return s?.project===request.project&&s.uid===request.uid&&s.emailVerified===true&&
      Number.isSafeInteger(epoch)&&s.epoch===epoch&&validProductionChallenge(request,clock());
  };
  if(!current())throw error();
  const device=await native.publicIdentity();
  if(!current()||device?.deviceId!==request.deviceId||!valid(device?.publicKey,/^[A-Za-z0-9_-]{94,174}$/))throw error();
  const publicKey=device.publicKey;
  // The adapter shows a natively confirmed, structured request; no arbitrary
  // byte-signing method can be used here. It must independently enforce the pin.
  const answer=await native.confirmAndSign(request);
  if(!current()||!validProductionProofShape(answer)||answer.publicKey!==publicKey)throw error();
  return {publicKey,signature:answer.signature};
}
