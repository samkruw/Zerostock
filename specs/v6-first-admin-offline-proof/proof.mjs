// Isolated test prototype. This module does not access Firebase or grant roles.
import {createHash,createPublicKey,verify} from 'node:crypto';
const demoProject='demo-zerostock-offline-proof';
const domain='zerostock.admin-offline-proof.v1';
export function payload({project,uid,deviceId,nonce,issuedAt,expiresAt}){
  return Buffer.from(JSON.stringify([domain,project,uid,deviceId,nonce,issuedAt,expiresAt]),'utf8');
}
function decode(value,min,max){
  if(typeof value!=='string'||value.length>Math.ceil(max*4/3)||!/^[A-Za-z0-9_-]+$/.test(value))
    throw Error('invalid encoding');
  const bytes=Buffer.from(value,'base64url');
  if(bytes.length<min||bytes.length>max||bytes.toString('base64url')!==value)throw Error('invalid encoding');
  return bytes;
}
// expected must be the original operator-side record, not fields supplied by the device.
// A real approval must additionally consume the nonce atomically with enrolment.
export function check(expected,proof,now){
  try{
    if(Object.keys(expected).length!==6||Object.keys(proof).length!==2||
      expected.project!==demoProject||typeof expected.uid!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(expected.uid)||
      ![now,expected.issuedAt,expected.expiresAt].every(Number.isSafeInteger)||expected.issuedAt<0||
      expected.issuedAt>now||expected.expiresAt<=now||expected.expiresAt-expected.issuedAt>300000)return false;
    decode(expected.nonce,32,32);decode(expected.deviceId,32,32);
    const der=decode(proof.publicKey,70,130);
    const key=createPublicKey({key:der,format:'der',type:'spki'});
    if(key.asymmetricKeyType!=='ec'||key.asymmetricKeyDetails?.namedCurve!=='prime256v1'||
       !key.export({format:'der',type:'spki'}).equals(der)||
       createHash('sha256').update(der).digest('base64url')!==expected.deviceId)return false;
    return verify('sha256',payload(expected),key,decode(proof.signature,64,80));
  }catch{return false;}
}
