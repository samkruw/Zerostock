import assert from 'node:assert/strict';
import {test} from 'node:test';
import {webcrypto,createHash} from 'node:crypto';
import {issueBookingChallenge,bookingProofBytes,browserEnrollmentKey,authorizeBrowserBooking} from './browser-booking-policy.mjs';

async function fixture(){
  const now=100_000,projectId='zerostock-booking-demo',actorUid='staff',body='{"qty":1}';
  const key=await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
  assert.equal(key.privateKey.extractable,false);
  const spki=Buffer.from(await webcrypto.subtle.exportKey('spki',key.publicKey));
  const browserId=createHash('sha256').update(spki).digest('base64url');
  const challenge=issueBookingChallenge({projectId,actorUid,browserId,body,now});
  const signature=Buffer.from(await webcrypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key.privateKey,
    new TextEncoder().encode(bookingProofBytes(challenge)))).toString('base64url');
  const proof={signature,browserId,challengeId:challenge.challengeId},approvalKey=browserEnrollmentKey(actorUid,browserId);
  const state={users:{staff:{active:true,role:'employee'},other:{active:true,role:'employee'}},
    approvedBrowsers:{[approvalKey]:{uid:actorUid,browserId,publicKey:spki.toString('base64url'),active:true}},
    browserChallenges:{[challenge.challengeId]:challenge}};
  return {input:{state,projectId,actorUid,body,proof,now},approvalKey,challenge};
}

test('valid browser proof authorizes only the exact booking and returns the transaction consumption marker',async()=>{
  const {input,challenge}=await fixture();
  assert.deepEqual(authorizeBrowserBooking(input),{challengeId:challenge.challengeId,usedAt:input.now});
  assert.equal(challenge.usedAt,undefined);
});
test('unknown browser, login without proof, other account, changed request and expired proof are denied',async()=>{
  const {input,challenge}=await fixture();
  for(const change of [{proof:null},{state:{...input.state,approvedBrowsers:{}}},{actorUid:'other'}, {projectId:'zerostock-other'},
    {body:'{"qty":2}'},{now:challenge.expiresAt}]){
    assert.throws(()=>authorizeBrowserBooking({...input,...change}),{status:403});
  }
});
test('request proof also fails on browser revocation, lost role and a committed challenge',async()=>{
  const {input,approvalKey,challenge}=await fixture();
  const denial=()=>assert.throws(()=>authorizeBrowserBooking(input),{status:403});
  input.state.approvedBrowsers[approvalKey].active=false;denial();
  input.state.approvedBrowsers[approvalKey].active=true;
  input.state.users.staff.role='customer';denial();
  input.state.users.staff.role='employee';
  Object.assign(challenge,authorizeBrowserBooking(input));denial();
});
