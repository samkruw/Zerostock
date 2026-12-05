import assert from 'node:assert/strict';
import {test} from 'node:test';
import {webcrypto,createHash,randomUUID} from 'node:crypto';
import {createBrowserStockService} from './browser-stock-service.mjs';
import {bookingProofBytes,browserEnrollmentKey} from './browser-booking-policy.mjs';
import {createRestTrackRepository} from './worker-firebase.mjs';

const projectId='zerostock-v6-pilot-sk26';
const uid='staff';
const signAlg={name:'ECDSA',hash:'SHA-256'};
async function fixture(){
  let time=1800000000000,version=0,onPut;
  const pair=await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
  const raw=Buffer.from(await webcrypto.subtle.exportKey('spki',pair.publicKey));
  const browserId=createHash('sha256').update(raw).digest('base64url');
  const id=browserEnrollmentKey(uid,browserId);
  let root={users:{[uid]:{active:true,role:'employee'}},cartons:{C:{stock:9}},movements:{M:{qty:1}},containerTrack:{deviceApproval:{
    browserDevices:{[id]:{uid,active:true,platform:'browser',deviceId:browserId,publicKey:raw.toString('base64url')}}}}};
  const revoke=()=>{root.containerTrack.deviceApproval.browserDevices[id].active=false;version++;};
  const repo=createRestTrackRepository(async (path,opts)=>{
    assert.equal(path,'');
    if(opts.method==='GET')return Response.json(root,{headers:{etag:String(version)}});
    if(onPut){const call=onPut;onPut=undefined;call();}
    if(opts.headers['If-Match']!==String(version))return new Response(null,{status:412});
    version++;root=JSON.parse(opts.body);return new Response(null,{status:200});
  },{accessPilot:true});
  const execute=createBrowserStockService({projectId,verifyIdToken:async token=>({uid:token}),repository:repo,now:()=>time});
  const request=(action,body,options={})=>execute({idToken:options.uid||uid,signature:options.signature,
    message:JSON.stringify({action,body,browserId,challengeId:options.challengeId})});
  const prepare=body=>request('prepare',body);
  const signed=async challenge=>Buffer.from(await webcrypto.subtle.sign(signAlg,pair.privateKey,
    new TextEncoder().encode(bookingProofBytes(challenge)))).toString('base64url');
  async function commit(c,body){return request('commit',body,{challengeId:c.challengeId,signature:await signed(c)});}
  return {request,prepare,commit,getRoot:()=>root,willRevoke:()=>{onPut=revoke;},revoke,expire:()=>{time+=90001;}};
}
const movement=(type,qty)=>JSON.stringify({type,qty,operationId:randomUUID()});
test('signed movements change the exercise stock only and retry of the same operation does not double-book',async()=>{
  const f=await fixture(),body=movement('in',2);
  const first=await f.prepare(body);
  assert.deepEqual(await f.commit(first,body),{status:'booked',article:'TEST-400',name:'Übungsartikel',stock:2});
  await assert.rejects(f.commit(first,body),{status:403});
  const next=await f.prepare(body);
  assert.equal((await f.commit(next,body)).status,'duplicate');
  const r=movement('out',3);
  assert.equal((await f.commit(await f.prepare(r),r)).status,'insufficient');
  const shrink=movement('shrink',1);
  assert.equal((await f.commit(await f.prepare(shrink),shrink)).stock,1);
  assert.equal(f.getRoot().cartons.C.stock,9);
  assert.equal(f.getRoot().movements.M.qty,1);
  assert.equal(Object.keys(f.getRoot().browserStockPilot.movements).length,2);
});
test('live revocation at the database commit boundary prevents inventory changes',async()=>{
  const f=await fixture(),body=movement('in',1),challenge=await f.prepare(body);
  f.willRevoke();
  await assert.rejects(f.commit(challenge,body),{status:403});
  await assert.rejects(f.prepare(body),{status:403});
  assert.equal(f.getRoot().browserStockPilot.stock,0);
  assert.equal(Object.keys(f.getRoot().browserStockPilot.movements||{}).length,0);
});
test('stock is available only to authorized staff with a fresh signed request',async()=>{
  const f=await fixture(),body='{"type":"read"}';
  await assert.rejects(f.request('prepare',body,{uid:'unknown'}),{status:403});
  await assert.rejects(f.prepare('{"type":"in","qty":1,"article":"real"}'),{status:400});
  const c=await f.prepare(body);f.expire();
  await assert.rejects(f.commit(c,body),{status:403});
  const current=await f.prepare(body);
  assert.equal((await f.commit(current,body)).stock,0);
});
test('concurrent valid bookings against one available piece cannot take stock below zero',async()=>{
  const f=await fixture(),stock=movement('in',1);
  await f.commit(await f.prepare(stock),stock);
  const a=movement('out',1),b=movement('out',1);
  const ca=await f.prepare(a),cb=await f.prepare(b);
  const out=await Promise.all([f.commit(ca,a),f.commit(cb,b)]);
  assert.deepEqual(out.map(x=>x.status).sort(),['booked','insufficient']);
  assert.equal(f.getRoot().browserStockPilot.stock,0);
});
