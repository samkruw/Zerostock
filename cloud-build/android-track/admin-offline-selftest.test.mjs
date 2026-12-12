import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {runOfflineSelfTest} from './admin-offline-selftest.mjs';

function fixture(mutate){
  const key=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  const raw=key.publicKey.export({type:'spki',format:'der'});
  const deviceId=createHash('sha256').update(raw).digest('base64url');
  return {
    publicIdentity:async()=>({deviceId}),
    prepareOfflineLabProof:async({request})=>{
      const r=JSON.parse(request);
      const payload=JSON.stringify(['zerostock.admin-offline-proof.v1',r.project,r.uid,r.deviceId,r.nonce,r.issuedAt,r.expiresAt]);
      const sig=sign('sha256',Buffer.from(payload),key.privateKey);
      return mutate?.(sig,raw)??{signature:sig.toString('base64url'),publicKey:raw.toString('base64url')};
    }
  };
}
test('self-test accepts a fresh signed challenge and rejects it after expiry',async()=>{
  assert.equal(await runOfflineSelfTest(fixture()),true);
});
test('self-test refuses an altered signature',async()=>{
  await assert.rejects(runOfflineSelfTest(fixture((sig,raw)=>{
    sig[sig.length-1]^=1;
    return {signature:sig.toString('base64url'),publicKey:raw.toString('base64url')};
  })));
});
test('self-test refuses a different device key',async()=>{
  await assert.rejects(runOfflineSelfTest(fixture((sig)=>{
    const key=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).publicKey;
    return {signature:sig.toString('base64url'),publicKey:key.export({type:'spki',format:'der'}).toString('base64url')};
  })));
});
test('self-test cannot sign after losing the visible session during key lookup',async()=>{
  let calls=0;
  const d=fixture(),old=d.publicIdentity;
  d.publicIdentity=async()=>{calls++;return old();};
  d.prepareOfflineLabProof=async()=>assert.fail('Must not request a signature');
  await assert.rejects(runOfflineSelfTest(d,()=>false));
  assert.equal(calls,1);
});
