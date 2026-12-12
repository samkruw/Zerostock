import {randomBytes, generateKeyPairSync, sign, createHash} from 'node:crypto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {payload,check} from './proof.mjs';
const now=1800000000000;
const makeKey=(curve='prime256v1')=>generateKeyPairSync('ec',{namedCurve:curve});
const publicPart=key=>key.publicKey.export({type:'spki',format:'der'});
function fixture(key=makeKey()){
  const raw=publicPart(key), publicKey=raw.toString('base64url');
  const deviceId=createHash('sha256').update(raw).digest('base64url');
  const challenge={project:'demo-zerostock-offline-proof',uid:'demo-admin',deviceId,
    nonce:randomBytes(32).toString('base64url'),issuedAt:now,expiresAt:now+300000};
  const proof={publicKey,signature:sign('sha256',payload(challenge),key.privateKey).toString('base64url')};
  return {challenge,proof,key};
}
test('matches the observed Android key to the issued project/account challenge',()=>{
  const {challenge,proof}=fixture();
  assert.equal(check(challenge,proof,now),true);
});
test('rejects expired, future and oversized validity windows',()=>{
  const {challenge,proof,key}=fixture();
  for(const time of [now-1,now+300000,NaN])assert.equal(check(challenge,proof,time),false);
  const tooLong={...challenge,expiresAt:now+300001};
  const bad={...proof,signature:sign('sha256',payload(tooLong),key.privateKey).toString('base64url')};
  assert.equal(check(tooLong,bad,now),false);
});
test('rejects changes to the project, account, challenge and trusted device',()=>{
  const {challenge,proof}=fixture();
  const other=fixture();
  for(const changes of [{project:'demo-other-project'},{uid:'other-admin'},{nonce:other.challenge.nonce},{deviceId:other.challenge.deviceId}])
    assert.equal(check({...challenge,...changes},proof,now),false);
  assert.equal(check(challenge,other.proof,now),false);
});
test('rejects wrong curves, altered signatures and noncanonical encodings',()=>{
  const {challenge,proof}=fixture();
  const sig=Buffer.from(proof.signature,'base64url');sig[sig.length-1]^=1;
  assert.equal(check(challenge,{...proof,signature:sig.toString('base64url')},now),false);
  assert.equal(check(challenge,{...proof,publicKey:proof.publicKey+'='},now),false);
  const other=fixture(makeKey('secp256k1'));
  assert.equal(check(other.challenge,other.proof,now),false);
  assert.equal(check(challenge,{...proof,uid:challenge.uid},now),false);
});
test('prototype refuses the live project even with a matching signature',()=>{
  const {challenge,proof,key}=fixture();
  const live={...challenge,project:'zerostock-v6-produktiv'};
  assert.equal(check(live,{...proof,signature:sign('sha256',payload(live),key.privateKey).toString('base64url')},now),false);
});
