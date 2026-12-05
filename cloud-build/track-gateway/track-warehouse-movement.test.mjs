import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {createStagedWarehouseService} from './browser-warehouse-service.mjs';
import {createRestTrackRepository} from './worker-firebase.mjs';
import {createApprovalHttpHandler} from './device-approval-http.mjs';
import {deviceEnrollmentKey} from './device-approval-service.mjs';
import {createTrackService} from './service.mjs';
import {androidTrackWarehouseBookingClient,warehouseStagingEndpoint} from '../android-track/warehouse-sync.mjs';
import {stableJSON} from '../android-track/model.mjs';
import {returnMovementId} from '../android-track/return-stock.mjs';
import {assignContainerUnits} from '../overrides/src/articles.mjs';

const uid='staff', projectId='demo-zerostock-warehouse',now=1800000000400,kt='KT0007';
const hash=v=>createHash('sha256').update(v).digest('hex');
const date='2026-12-05', ids=['c23a6ac1-ab8b-43e4-b138-1c716934b3a8','b23a6ac1-ab8b-43e4-b138-1c716934b3a8'];
function fixture(){
  const p=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),raw=p.publicKey.export({type:'spki',format:'der'});
  const deviceId=createHash('sha256').update(raw).digest('base64url'),ek=deviceEnrollmentKey(uid,deviceId);
  const orders=[kt,'KT0008'],job=(index,mode,kt=orders[index])=>({jobId:ids[index],kt,mode,createdAt:now-10,
    reference:'Testkunde',operationDate:date,containers:[{cartonId:'C',type:'400',number:index?'0401':'0003',completedAt:index?now-3:null}]});
  const delivery=job(0,'delivery'),ret=job(1,'return');
  const record=(kind,id,kt,body,revision=1)=>({kind,id,kt,bodyJSON:stableJSON(body),revision});
  const jobRecord=v=>record('job',v.jobId,v.kt,v);
  const row=(k,rev=1)=>({id:returnMovementId(k,0),jobId:k.jobId,index:0,revision:rev,mode:k.mode});
  let root={users:{[uid]:{role:'employee',name:'Test',active:true}},cartons:{C:assignContainerUnits({id:'C',kind:'container',article:'400',name:'Container',stock:1},['0003'],now-20)},
    containerTrack:{pilotDevices:{[ek]:{uid,active:true,publicKey:raw.toString('base64url')}},
      grants:{[uid]:{read:true,write:true,photos:true}},records:{
        ...Object.fromEntries(orders.map(k=>['order:'+hash(k),record('order',k,k,{kt:k})])),
        ['job:'+hash(delivery.jobId)]:jobRecord(delivery),['job:'+hash(ret.jobId)]:jobRecord(ret)}}};
  let version=0,loss=false,changeAtPut=null,race=null;
  const repository=createRestTrackRepository(async(path,opts)=>{
    assert.equal(path,'');
    if(opts.method==='GET')return Response.json(root,{headers:{etag:String(version)}});
    if(changeAtPut){const fn=changeAtPut;changeAtPut=null;fn(root);version++;}
    if(opts.headers['If-Match']!==String(version))return new Response(null,{status:412});
    version++;root=JSON.parse(opts.body);return new Response(null,{status:200});
  },{accessPilot:true});
  const verifyIdToken=async t=>{assert.equal(t,'local-token');return {uid};};
  const service=createStagedWarehouseService({projectId,platform:'android',verifyIdToken,repository,now:()=>now});
  const http=createApprovalHttpHandler({pathname:'/warehouse-staging',allowedOrigins:['https://localhost'],execute:service});
  const client=androidTrackWarehouseBookingClient({getUser:()=>({uid,getIdToken:async()=> 'local-token'}),projectId,getDevice:async()=>({deviceId}),
    sign:async data=>sign('sha256',Buffer.from(data),p.privateKey).toString('base64url'),request:async(url,opts)=>{
      assert.equal(url,warehouseStagingEndpoint);
      if(race&&JSON.parse(JSON.parse(opts.body).message).action==='commit'){changeAtPut=race;race=null;}
      const response=await http(new Request(url,{...opts,headers:{...opts.headers,Origin:'https://localhost'}}));
      if(loss&&JSON.parse(JSON.parse(opts.body).message).action==='commit'){loss=false;throw Error('Lost response');}
      return response;
    }});
  const store=createTrackService({verifyIdToken,verifyDevice:()=>()=>{},readProfile:async()=>root.users[uid],
    repository:{transact:async cb=>cb(root.containerTrack)},now:()=>now});
  const sync=(action,input,nonce)=>store({idToken:'local-token',integrityToken:'fixture',message:JSON.stringify({action,input,nonce})});
  return {root:()=>root,delivery,ret,row,client,sync,lose:()=>{loss=true;},set:v=>{root.containerTrack.records['job:'+hash(v.jobId)]=jobRecord(v);},
    changeOnCommit:fn=>{race=fn;}};
}
test('syncing and selecting do not move stock; explicit delivery and new-serial return move it exactly once',async()=>{
  const f=fixture();
  assert.equal(f.root().cartons.C.stock,1);
  const dbShape={...f.delivery,containers:[{...f.delivery.containers[0],photos:undefined}]};
  await f.sync('sync',{kind:'job',id:f.delivery.jobId,kt,baseRevision:1,eventId:'confirm-a',at:now,body:dbShape},'assign');
  assert.equal(f.root().cartons.C.stock,1);
  f.lose();
  await assert.rejects(f.client(f.row(f.delivery),uid),/nicht bestätigt/);
  assert.equal(f.root().cartons.C.stock,0);
  await f.client(f.row(f.delivery),uid);
  assert.equal(f.root().cartons.C.stock,0);
  await f.client(f.row(f.ret),uid);
  await f.client(f.row(f.ret),uid);
  assert.equal(f.root().cartons.C.stock,1);
  const moves=Object.values(f.root().movements);
  assert.equal(moves.length,2);
  assert.deepEqual(moves.map(m=>[m.order,m.type,m.operationDate,m.serialNumbers[0]]),[
    ['KT0007','out',date,'0003'],['KT0008','in',date,'0401']]);
  assert(!JSON.stringify(moves).includes('photos'));
  assert.equal(f.root().cartons.C.serialStock,1);
});
test('a booked slot keeps its identity; an editable date cannot produce another movement',async()=>{
  const f=fixture(),job=f.delivery;
  await f.client(f.row(job),uid);
  const updated={...job,containers:[{...job.containers[0],number:'9999'}]};
  await assert.rejects(f.sync('sync',{kind:'job',id:job.jobId,kt,baseRevision:1,eventId:'e-edit',at:now,body:updated},'edit'),{status:409});
  const correction=await f.sync('correctJobDate',{id:job.jobId,date:'2026-12-06',eventId:'e-date',baseRevision:1},'date');
  await f.client(f.row(job,correction.revision),uid);
  assert.equal(Object.keys(f.root().movements).length,1);
  assert.equal(f.root().cartons.C.stock,0);
});
test('a return must be complete and have photo rights; a stale revision cannot book',async()=>{
  const f=fixture();
  f.set({...f.ret,containers:[{...f.ret.containers[0],completedAt:null}]});
  await assert.rejects(f.client(f.row(f.ret),uid),{code:'WAREHOUSE_JOB_NOT_READY'});
  f.set(f.ret);
  f.root().containerTrack.grants[uid].photos=false;
  await assert.rejects(f.client(f.row(f.ret),uid),{code:'WAREHOUSE_ACCESS_PENDING'});
  await assert.rejects(f.client(f.row(f.delivery,2),uid),{code:'WAREHOUSE_JOB_STALE'});
  assert.equal(f.root().cartons.C.stock,1);
  assert.equal(f.root().movements,undefined);
});
test('a mismatched ticket or historic orphan marker cannot write stock',async()=>{
  const f=fixture();
  const record=f.root().containerTrack.records['job:'+hash(f.delivery.jobId)];
  record.kt='KT9999';
  await assert.rejects(f.client(f.row(f.delivery),uid),{code:'ID_COLLISION_OR_MOVEMENT_MISMATCH'});
  record.kt=kt;
  const id=f.row(f.delivery).id;
  f.root().cartons.C._zsApplied={[id]:{stockAfter:0}};
  await assert.rejects(f.client(f.row(f.delivery),uid),{code:'ID_COLLISION_OR_MOVEMENT_MISMATCH'});
  assert.equal(f.root().cartons.C.stock,1);
  assert.equal(f.root().movements,undefined);
});

test('grant revocation during the conditional commit stops the stock write',async()=>{
  const f=fixture();
  f.changeOnCommit(root=>{root.containerTrack.grants[uid].write=false;});
  await assert.rejects(f.client(f.row(f.delivery),uid),{code:'WAREHOUSE_ACCESS_PENDING'});
  assert.equal(f.root().cartons.C.stock,1);
  assert.equal(f.root().movements,undefined);
});
