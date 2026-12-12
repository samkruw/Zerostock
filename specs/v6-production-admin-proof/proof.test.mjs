import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,randomBytes,sign} from 'node:crypto';
import {prepareProductionAdminProof,productionProofPayload} from '../../cloud-build/android-track/production-admin-proof.mjs';
import {verifyProductionAdminProof} from '../../cloud-build/track-gateway/production-admin-proof.mjs';
const now=Date.UTC(2026,11,12,15);
function fixture(){
  const keys=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  const der=keys.publicKey.export({type:'spki',format:'der'}),publicKey=der.toString('base64url');
  const deviceId=createHash('sha256').update(der).digest('base64url');
  const project='zerostock-v6-produktiv',appPackage='ch.zerogen.zerostock',uid='synthetic-owner';
  const original={project,appPackage,uid,deviceId,nonce:randomBytes(32).toString('base64url'),issuedAt:now,expiresAt:now+300000};
  const active={project,uid,emailVerified:true,epoch:5};
  const config={project,appPackage};
  const account={project,uid,disabled:false,emailVerified:true};
  const signBytes=bytes=>sign('sha256',Buffer.from(bytes),keys.privateKey).toString('base64url');
  const native={publicIdentity:async()=>({deviceId,publicKey}),confirmAndSign:async c=>({publicKey,signature:signBytes(productionProofPayload(c))})};
  const options={config,native,challenge:original,getSession:()=>active,clock:()=>now};
  return {original,options,active,account,publicKey,signBytes,observedDeviceId:deviceId};
}
test('client and operator interoperate with P-256 without exposing the session',async()=>{
  const {options,original,account,observedDeviceId}=fixture();
  const result=await prepareProductionAdminProof(options);
  assert.deepEqual(Object.keys(result).sort(),['publicKey','signature']);
  assert.equal(verifyProductionAdminProof({original,proof:result,account,observedDeviceId,now}),true);
});
test('production proof cannot be requested with a demo package, wrong project or unverified/switching account',async()=>{
  const {options,active}=fixture();
  const stop={publicIdentity:async()=>assert.fail('No device prompt for the wrong account')};
  await assert.rejects(prepareProductionAdminProof({...options,config:{...options.config,appPackage:'ch.zerogen.zerostock.rehearsal.adminlab'},native:stop}));
  await assert.rejects(prepareProductionAdminProof({...options,native:stop,challenge:{...options.challenge,project:'demo-zerostock-offline-proof'}}));
  await assert.rejects(prepareProductionAdminProof({...options,native:stop,getSession:()=>({...active,emailVerified:false})}));
  const changed={...options.native,confirmAndSign:async data=>{active.epoch++;return options.native.confirmAndSign(data);}};
  await assert.rejects(prepareProductionAdminProof({...options,native:changed}));
});
test('operator rejects a lab-domain signature even with the same key, and requires an independently verified account and device',async()=>{
  const f=fixture(),{original,account,observedDeviceId}=f;
  const proof=await prepareProductionAdminProof(f.options);
  const base={original,proof,account,observedDeviceId,now};
  assert.equal(verifyProductionAdminProof({...base,proof:{...proof,signature:f.signBytes(JSON.stringify(['zerostock.admin-offline-proof.v1',original.project,original.uid,original.deviceId,original.nonce,original.issuedAt,original.expiresAt]))}}),false);
  assert.equal(verifyProductionAdminProof({...base,account:{...account,emailVerified:false}}),false);
  assert.equal(verifyProductionAdminProof({...base,observedDeviceId:fixture().observedDeviceId}),false);
  assert.equal(verifyProductionAdminProof({...base,now:original.expiresAt}),false);
  assert.equal(verifyProductionAdminProof({...base,original:{...original,nonce:fixture().original.nonce}}),false);
});
test('client keeps no proof when the request expires while awaiting confirmation',async()=>{
  const {options,original}=fixture();let timestamp=now;
  const native={...options.native,confirmAndSign:async data=>{timestamp=original.expiresAt;return options.native.confirmAndSign(data);}};
  await assert.rejects(prepareProductionAdminProof({...options,native,clock:()=>timestamp}));
});
