import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash,webcrypto} from 'node:crypto';
import {createApprovalClient} from '../device-access/approval-client.mjs';
import {createDeviceApprovalService,deviceEnrollmentKey} from './device-approval-service.mjs';
import {createApprovalHttpHandler} from './device-approval-http.mjs';
import {authorizeBrowserBooking,bookingProofBytes,issueBookingChallenge} from './browser-booking-policy.mjs';

async function localKey(){
  const pair=await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
  const raw=Buffer.from(await webcrypto.subtle.exportKey('spki',pair.publicKey));
  return {id:createHash('sha256').update(raw).digest('base64url'),publicKey:raw.toString('base64url'),
    sign:async payload=>Buffer.from(await webcrypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},pair.privateKey,
      new TextEncoder().encode(payload))).toString('base64url')};
}
async function fixture(){
  let clock=5_000_000;
  let state={users:{admin:{role:'admin',name:'Admin',active:true},staff:{role:'employee',name:'Team',active:true}}};
  const master=await localKey(),staff=await localKey(),projectId='zerostock-test',adminId=deviceEnrollmentKey('admin',master.id);
  state.devices={[adminId]:{active:true,uid:'admin',deviceId:master.id,publicKey:master.publicKey,platform:'browser',label:'Admin Browser'}};
  const service=createDeviceApprovalService({projectId,verifyIdToken:async idToken=>({uid:idToken}),now:()=>clock,
    repository:{transact:async f=>{const fresh=structuredClone(state);const value=await f(fresh);state=fresh;return value;}}});
  const origin='https://demo.zerostock.test';
  const handle=createApprovalHttpHandler({allowedOrigins:[origin],execute:service});
  const send=async ({idToken,message,signature},from=origin)=>{
    const res=await handle(new Request(origin+'/device-approvals',{method:'POST',headers:{Origin:from,Authorization:'Bearer '+idToken,
      'Content-Type':'application/json'},body:JSON.stringify({message,signature})}));
    if(!res.ok)throw Object.assign(new Error('Request denied'),{status:res.status});
    return res.json();
  };
  const client=(uid,key)=>createApprovalClient({projectId,getUser:()=>({uid,getIdToken:async()=>uid}),now:()=>clock,
    identity:async()=>({deviceId:key.id,publicKey:key.publicKey}),sign:key.sign,send});
  return {master,staff,adminId,projectId,send,admin:client('admin',master),employee:client('staff',staff),client,
    advance:by=>{clock+=by;},now:()=>clock,state:()=>state};
}

test('request, admin approval, booking authorization and revocation use the same live device record',async()=>{
  const {admin,employee,staff,adminId,state,projectId,now}=await fixture();
  await assert.rejects(employee.list(),{status:403});
  const request=await employee.request({label:'Büro-Browser',platform:'browser'});
  assert.equal(request.status,'pending');assert.match(request.code,/^\d{6}$/);
  const {requests:[row]}=await admin.list();assert.equal(row.code,request.code);assert.equal(row.user,'Team');
  assert(!('publicKey'in row)&&!('uid'in row));
  await assert.rejects(employee.approve(row.requestId),{status:403});
  assert.deepEqual(await admin.approve(row.requestId),{status:'approved'});
  await assert.rejects(admin.approve(row.requestId),{status:409});
  assert.deepEqual(await employee.status(),{status:'approved'});
  const body='{"qty":1}',actorUid='staff',challenge=issueBookingChallenge({projectId,actorUid,browserId:staff.id,body,now:now()});
  state().browserChallenges={[challenge.challengeId]:challenge};
  const proof={browserId:staff.id,challengeId:challenge.challengeId,signature:await staff.sign(bookingProofBytes(challenge))};
  const book=()=>authorizeBrowserBooking({state:state(),projectId,actorUid,body,proof,now:now()});
  assert.equal(book().challengeId,challenge.challengeId);
  await assert.rejects(admin.revoke(adminId),{status:409});
  await admin.revoke(deviceEnrollmentKey('staff',staff.id));
  assert.throws(book,{status:403});
  assert.deepEqual(await employee.status(),{status:'revoked'});
});
test('unapproved admin browser, foreign origin, disabled employee and expired request cannot approve',async()=>{
  const {admin,employee,client,advance,send,state}=await fixture();
  const unapproved=client('admin',await localKey());
  await assert.rejects(unapproved.list(),{status:403});
  await assert.rejects(send({idToken:'admin',message:'{}',signature:'a'},'https://other.invalid'),{status:403});
  await employee.request({label:'Browser',platform:'browser'});
  const row=(await admin.list()).requests[0];
  advance(15*60000+1);await assert.rejects(admin.approve(row.requestId),{status:409});
  state().users.staff.active=false;
  await assert.rejects(employee.request({label:'Browser',platform:'browser'}),{status:403});
});
