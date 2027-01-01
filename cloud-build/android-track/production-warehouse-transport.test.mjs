import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,createHash,sign,randomUUID} from 'node:crypto';
import {createProductionAndroidWarehouseTransport} from './production-warehouse-transport.mjs';
import {createProductionWorker} from '../track-gateway/worker.production.mjs';
import {productionDatabaseURL,productionProjectId as project,productionWorkerOrigin as origin} from '../track-gateway/production-target.mjs';
import {createRestTrackRepository} from '../track-gateway/worker-firebase.mjs';
import {deviceEnrollmentKey} from '../track-gateway/device-approval-service.mjs';
function fixture(){
  const uid='admin',kp=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),pub=kp.publicKey.export({type:'spki',format:'der'}),deviceId=createHash('sha256').update(pub).digest('base64url');
  let state={cartons:{box:{id:'box',article:'001',name:'Karton',kind:'carton',stock:0}},users:{admin:{role:'admin',active:true}},containerTrack:{pilotDevices:{[deviceEnrollmentKey(uid,deviceId)]:{uid,active:true,publicKey:pub.toString('base64url')}}}},revision=1,epoch=1;
  const user={uid,getIdToken:async()=>'demo-token'};
  const auth={app:{options:{projectId:project}},currentUser:user};
  const repository=createRestTrackRepository(async(path,opts)=>{
    assert.equal(path,'warehouseV6');
    if(opts.method==='GET')return Response.json(state,{headers:{etag:String(revision)}});
    if(opts.headers['If-Match']!==String(revision))return new Response(null,{status:412});
    state=JSON.parse(opts.body);revision++;return new Response(null,{status:200});
  },{accessPilot:true,productionState:true});
  const worker=createProductionWorker({createFirebase:()=>({projectId:project,approvalRepository:repository,verifyIdToken:async token=>{assert.equal(token,'demo-token');return {uid};}})});
  const env={TRACK_PROJECT_ID:project,TRACK_DATABASE_URL:productionDatabaseURL,ZS_WORKER_ORIGIN:origin,ZS_ANDROID_ACCESS:'enabled'};
  const calls=[];
  const native={publicIdentity:async()=>({deviceId}),sign:async payload=>sign('sha256',Buffer.from(payload),kp.privateKey).toString('base64url')};
  const options={getAuth:()=>auth,getEpoch:()=>epoch,native,request:async(url,init)=>{
    calls.push(url);assert.equal(url,origin+'/warehouse');assert.equal(init.redirect,'error');
    return worker.fetch(new Request(url,{...init,headers:{...init.headers,Origin:'https://localhost'}}),env);
  }};
  return {uid,user,auth,native,options,calls,epoch:()=>{epoch++;},state:()=>state};
}
test('production Android warehouse transport signs for the fixed Worker and shared protected state only',async()=>{
  const f=fixture(),run=createProductionAndroidWarehouseTransport(f.options);
  assert.equal((await run(f.uid,{type:'snapshot'})).cartons[0].stock,0);
  const id=randomUUID();
  assert.equal((await run(f.uid,{type:'opening',articleId:'box',operationId:id,qty:3},'opening-'+id)).stockAfter,3);
  assert.equal((await run(f.uid,{type:'opening',articleId:'box',operationId:id,qty:3},'opening-'+id)).stockAfter,3);
  assert.equal(f.state().cartons.box.stock,3);
  assert.equal(f.calls.length,6);
});
test('wrong Firebase project or a same-UID session switch cannot transmit booking material',async()=>{
  for(const condition of ['project','new-session','new-auth-object','native-prompt']){
    const f=fixture();
    if(condition==='project')f.auth.app.options.projectId='zerostock-v6-pilot-sk26';
    if(condition==='new-session')f.user.getIdToken=async()=>{f.epoch();return 'demo-token';};
    if(condition==='new-auth-object')f.user.getIdToken=async()=>{f.auth.currentUser={...f.user};return 'demo-token';};
    if(condition==='native-prompt')f.native.publicIdentity=async()=>{f.epoch();return {deviceId:'A'.repeat(43)};};
    const run=createProductionAndroidWarehouseTransport(f.options);
    await assert.rejects(run(f.uid,{type:'snapshot'}),{code:'AUTH_ACTOR_MISMATCH'});
    assert.deepEqual(f.calls,[]);
  }
});
test('session change after prepare prevents commit and keeps inventory unchanged',async()=>{
  const f=fixture(),original=f.native.sign;f.native.sign=async payload=>{const s=await original(payload);f.epoch();return s;};
  const run=createProductionAndroidWarehouseTransport(f.options);
  await assert.rejects(run(f.uid,{type:'opening',articleId:'box',operationId:randomUUID(),qty:1}),{code:'AUTH_ACTOR_MISMATCH'});
  assert.equal(f.calls.length,1);assert.equal(f.state().cartons.box.stock,0);
});
