import assert from 'node:assert/strict';
import {test} from 'node:test';
import {webcrypto,createHash,randomUUID} from 'node:crypto';
import {createStagedWarehouseService} from './browser-warehouse-service.mjs';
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
  let root={users:{[uid]:{active:true,role:'employee'}},cartons:{C:{id:'C',article:'01',name:'Karton',stock:9,kind:'carton'},
    P:{id:'P',article:'02',name:'Plate',stock:12,kind:'plate'},T:{id:'T',article:'400',name:'Container',stock:0,kind:'container'},
    archived:{id:'archived',article:'99',name:'Archiv',active:false,stock:5}},movements:{M:{qty:1}},containerTrack:{deviceApproval:{
    browserDevices:{[id]:{uid,active:true,platform:'browser',deviceId:browserId,publicKey:raw.toString('base64url')}}}}};
  const revoke=()=>{root.containerTrack.deviceApproval.browserDevices[id].active=false;version++;};
  const repo=createRestTrackRepository(async (path,opts)=>{
    assert.equal(path,'');
    if(opts.method==='GET')return Response.json(root,{headers:{etag:String(version)}});
    if(onPut){const call=onPut;onPut=undefined;call();}
    if(opts.headers['If-Match']!==String(version))return new Response(null,{status:412});
    version++;root=JSON.parse(opts.body);return new Response(null,{status:200});
  },{accessPilot:true});
  const execute=createStagedWarehouseService({projectId,verifyIdToken:async token=>({uid:token}),repository:repo,now:()=>time});
  const request=(action,body,options={})=>execute({idToken:options.uid||uid,signature:options.signature,
    message:JSON.stringify({action,body,browserId,challengeId:options.challengeId})});
  const prepare=body=>request('prepare',body);
  const signed=async challenge=>Buffer.from(await webcrypto.subtle.sign(signAlg,pair.privateKey,
    new TextEncoder().encode(bookingProofBytes(challenge)))).toString('base64url');
  async function commit(c,body){return request('commit',body,{challengeId:c.challengeId,signature:await signed(c)});}
  return {request,prepare,commit,getRoot:()=>root,willRevoke:()=>{onPut=revoke;},revoke,expire:()=>{time+=90001;}};
}
const book=(f,articleId,type,qty,extra={})=>JSON.stringify({type,articleId,qty,operationId:randomUUID(),...extra});
const execute=async(f,body)=>f.commit(await f.prepare(body),body);
test('approved browser can list active records and atomically book cartons, plates and container serials',async()=>{
  const f=await fixture(),listed=await execute(f,'{"type":"list"}');
  assert.deepEqual(listed.articles.map(a=>a.id),['C','P','T']);
  assert.equal((await execute(f,book(f,'C','out',3))).stock,6);
  assert.equal((await execute(f,book(f,'P','shrink',2))).stock,10);
  const container=book(f,'T','in',2,{serialNumbers:['0003','0401'],partner:'Demo',reference:'KT0007'});
  const result=await execute(f,container);
  assert.equal(result.stock,2);
  assert.equal((await execute(f,container)).status,'duplicate');
  const stored=f.getRoot().movements[result.movementId];
  assert.deepEqual(stored.serialNumbers,['0003','0401']);
  assert.equal(stored.reference,'KT0007');
  assert.equal(stored.userId,'staff');
  assert.equal(stored.stockAfter,2);
  assert.equal(f.getRoot().cartons.T.serialStock,2);
  assert.equal((await execute(f,book(f,'T','out',1,{serialNumbers:['0003']}))).stock,1);
  assert.equal((await execute(f,book(f,'T','in',1,{serialNumbers:['0003']}))).stock,2);
  assert.equal(f.getRoot().cartons.T.serialStock,2);
  assert.equal(f.getRoot().movements.M.qty,1);
});
test('regular stock rejects invalid movement, stale serial status and a mid-commit revocation',async()=>{
  const f=await fixture(),serialNumbers=['0003'];
  assert.equal((await execute(f,book(f,'C','out',10))).status,'insufficient');
  assert.equal((await execute(f,book(f,'archived','in',1))).status,'missing');
  assert.equal((await execute(f,book(f,'T','in',1))).status,'serials');
  await assert.rejects(f.prepare(book(f,'__proto__','in',1)),{status:400});
  await execute(f,book(f,'T','in',1,{serialNumbers}));
  const oldBody=book(f,'T','out',1,{serialNumbers});
  const old=await f.prepare(oldBody);
  await execute(f,book(f,'T','out',1,{serialNumbers}));
  await execute(f,book(f,'T','in',1,{serialNumbers}));
  assert.equal((await f.commit(old,oldBody)).status,'serials');
  const revokeBody=book(f,'C','out',1),pending=await f.prepare(revokeBody);
  f.willRevoke();
  await assert.rejects(f.commit(pending,revokeBody),{status:403});
  assert.equal(f.getRoot().cartons.C.stock,9);
  assert.equal(f.getRoot().cartons.T.stock,1);
});
