// Operator-only verifier; do not import in the HTTP worker. Verification is not
// identity lookup, licence to write, remote hardware attestation or replay protection.
import {verify} from 'node:crypto';
import {pilotPublicKey} from './pilot-device.mjs';
import {validProductionChallenge,validProductionProofShape,productionProofPayload} from '../android-track/production-admin-proof.mjs';

export function verifyObservedDeviceProof({original,proof,observedDeviceId,now=Date.now()}={}){
  try{
    if(!validProductionChallenge(original,now)||!validProductionProofShape(proof)||
       observedDeviceId!==original.deviceId)return false;
    const enrolled=pilotPublicKey(proof.publicKey);
    if(enrolled.id!==observedDeviceId)return false;
    const der=Buffer.from(proof.signature,'base64url');
    if(der.length<64||der.length>80||der.toString('base64url')!==proof.signature)return false;
    return verify('sha256',Buffer.from(productionProofPayload(original),'utf8'),enrolled.key,der);
  }catch{return false;}
}

export function verifyProductionAdminProof({original,proof,account,observedDeviceId,now=Date.now()}={}){
  return verifyObservedDeviceProof({original,proof,observedDeviceId,now})&&
    account?.project===original.project&&account.uid===original.uid&&account.disabled===false&&account.emailVerified===true;
}
