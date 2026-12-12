import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash,generateKeyPairSync,randomBytes,sign} from 'node:crypto';
import {payload} from './proof.mjs';
import {planFirstAdminDryRun} from './operator-dry-run.mjs';

const now=1800000000000;
function demo(){
  const key=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  const der=key.publicKey.export({type:'spki',format:'der'});
  const deviceId=createHash('sha256').update(der).digest('base64url');
  const project='demo-zerostock-offline-proof', uid='demo-admin';
  const challenge={project,uid,deviceId,nonce:randomBytes(32).toString('base64url'),issuedAt:now,expiresAt:now+300000};
  const proof={publicKey:der.toString('base64url'),signature:sign('sha256',payload(challenge),key.privateKey).toString('base64url')};
  return {challenge,proof,observedDeviceId:deviceId,now,account:{project,uid,disabled:false,emailVerified:true},
    snapshot:{project,profiles:[],androidDevices:[],browserDevices:[],pending:[],firstAdminRecorded:false}};
}
test('valid empty target yields a read-only projection, with no identifiers in the output',()=>{
  const input=demo(),before=structuredClone(input);
  const result=planFirstAdminDryRun(input);
  assert.deepEqual(result,{status:'ready-in-demo',writes:0,expectedChanges:['profile','android-device','first-admin-audit']});
  assert.deepEqual(input,before);
  assert(!JSON.stringify(result).includes(input.observedDeviceId));
});
test('wrong or unverified user, projected snapshot and device cannot start a first grant',()=>{
  for(const changes of [{disabled:true},{emailVerified:false},{uid:'someone-else'},{project:'zerostock-v6-produktiv'}]){
    const input=demo();Object.assign(input.account,changes);
    assert.equal(planFirstAdminDryRun(input).status,'blocked');
  }
  const input=demo();input.observedDeviceId=demo().observedDeviceId;
  assert.equal(planFirstAdminDryRun(input).status,'blocked');
  assert.equal(planFirstAdminDryRun({...demo(),snapshot:{}}).status,'blocked');
  assert.equal(planFirstAdminDryRun({...demo(),proof:{}}).status,'blocked');
});
test('reserved projects, used bootstrap, nonempty roles or devices and open approvals fail closed',()=>{
  for(const change of [{project:'zerostock-v6-produktiv'},{firstAdminRecorded:true},{profiles:[{role:'admin'}]},
      {androidDevices:[{active:false}]},{browserDevices:[{active:true}]},{pending:[{}]}]){
    const input=demo();Object.assign(input.snapshot,change);
    assert.equal(planFirstAdminDryRun(input).status,'blocked');
  }
});
test('cannot write or use the proof after expiry, or accept a different mode',()=>{
  const input=demo();
  assert.equal(planFirstAdminDryRun({...input,now:input.challenge.expiresAt}).status,'blocked');
  assert.equal(planFirstAdminDryRun({...input,mode:'apply'}).status,'blocked');
  assert.equal(planFirstAdminDryRun({...input,write(){assert.fail('Never call a writer');}}).status,'blocked');
  assert.deepEqual(planFirstAdminDryRun(input),planFirstAdminDryRun(input));
});
