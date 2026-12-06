import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash,generateKeyPairSync,randomUUID,sign} from 'node:crypto';
import {fieldProjectId,fieldWorkerOrigin,fieldDatabaseURL,fieldTrackEndpoint,fieldWarehouseEndpoint,isWarehouseField} from '../android-track/warehouse-field.mjs';
import {androidTrackWarehouseBookingClient} from '../android-track/warehouse-sync.mjs';
import {returnMovementId} from '../android-track/return-stock.mjs';
import {assignContainerUnits} from '../overrides/src/articles.mjs';
import {createFieldWorker} from './worker.field.mjs';
import {pilotEnrollmentId} from './pilot-device.mjs';
import {pilotApprovalState} from './pilot-approval-repository.mjs';

const env={TRACK_PROJECT_ID:fieldProjectId,TRACK_DATABASE_URL:fieldDatabaseURL},android='https://localhost';
const uid='staff',token='demo-fixture-token',kt='KT0007',createdAt=Date.now()-1000;
const hash=x=>createHash('sha256').update(x).digest('hex');
const config={warehouseFieldProjectId:fieldProjectId,endpoint:fieldTrackEndpoint};
const call=(worker,path,body,origin=android)=>worker.fetch(new Request(fieldWorkerOrigin+path,{
  method:'POST',headers:{Origin:origin,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)
}),env);

test('field routes pin the exact hostname, closed database boundary and Android origin',async()=>{
  let called=0;const worker=createFieldWorker({connect(){called++;throw Error('Unexpected upstream');}});
  assert(isWarehouseField(config));
  for(const x of [{pilotProjectId:'zerostock-v6-pilot-sk26'},{warehouseStaging:true},{endpoint:'https://example.invalid/track'}])
    assert.equal(isWarehouseField({...config,...x}),false);
  assert.equal((await worker.fetch(new Request(fieldWorkerOrigin+'/healthz'),env)).status,200);
  assert.equal((await worker.fetch(new Request(fieldWorkerOrigin+'/healthz'),{...env,TRACK_PROJECT_ID:'zerostock-v6-pilot-sk26'})).status,503);
  assert.equal((await worker.fetch(new Request(fieldWorkerOrigin+'/healthz'),{...env,TRACK_DATABASE_URL:'https://example.invalid'})).status,503);
  assert.equal((await worker.fetch(new Request('https://example.invalid/healthz'),env)).status,404);
  for(const path of ['/warehouse-staging','/device-approvals','/track']){
    assert.equal((await call(worker,path,{},'https://example.invalid')).status,403);
    assert.equal((await worker.fetch(new Request(fieldWorkerOrigin+path,{method:'POST',headers:{Origin:android,'Content-Type':'application/json'}}),env)).status,401);
  }
  assert.equal((await call(worker,'/browser-stock',{})).status,404);
  assert.equal(called,0);
});
test('one field handset device can sync and book once, then revocation blocks both',async()=>{
  const kp=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),raw=kp.publicKey.export({type:'spki',format:'der'});
  const deviceId=createHash('sha256').update(raw).digest('base64url'),enrollment=pilotEnrollmentId(uid,deviceId);
  const s=async value=>sign('sha256',Buffer.from(value),kp.privateKey).toString('base64url');
  const profile={role:'admin',name:'Test',active:true},job={jobId:randomUUID(),mode:'delivery',kt,reference:'Demo',
    operationDate:'2026-12-06',createdAt,containers:[{cartonId:'CT',number:'0400',type:'400'}]};
  let root={users:{[uid]:profile},cartons:{CT:assignContainerUnits({id:'CT',kind:'container',article:'400',stock:1},['0400'],createdAt)},
    containerTrack:{pilotDevices:{[enrollment]:{uid,publicKey:raw.toString('base64url'),active:true}}}};
  const txn=cb=>{const draft=structuredClone(root);const result=cb(draft);root=draft;return result;};
  const worker=createFieldWorker({connect(){
    return {verifyIdToken:async raw=>{assert.equal(raw,token);return {uid};},readProfile:async()=>profile,
      repository:{transact:async cb=>txn(r=>cb(r.containerTrack))},
      approvalRepository:{transact:async cb=>txn(r=>pilotApprovalState(r,cb))}};
  }});
  async function track(action,input={}){
    const message=JSON.stringify({action,input,issuedAt:Date.now(),nonce:randomUUID()});
    const proof=await s(JSON.stringify(['zerostock.track.pilot.v1',fieldProjectId,uid,token,message]));
    return call(worker,'/track',{message,integrityToken:JSON.stringify([deviceId,proof])});
  }
  for(const [kind,id,body] of [['order',kt,{kt}],['job',job.jobId,job]]){
    const r=await track('sync',{eventId:randomUUID(),kind,id,kt,at:Date.now(),body,baseRevision:0});
    assert.equal(r.status,200,await r.text());
  }
  const booking=androidTrackWarehouseBookingClient({projectId:fieldProjectId,getDevice:async()=>({deviceId}),sign:s,
    getUser:()=>({uid,getIdToken:async()=>token}),request:(url,opts)=>{
      assert.equal(url,fieldWarehouseEndpoint);
      return worker.fetch(new Request(url,{...opts,headers:{...opts.headers,Origin:android}}),env);
    }});
  const operation={id:returnMovementId(job,0),jobId:job.jobId,index:0,revision:1,mode:'delivery'};
  assert.equal((await booking(operation,uid)).pending,false);
  assert.equal((await booking(operation,uid)).pending,false);
  assert.equal(root.cartons.CT.stock,0);
  assert.equal(Object.keys(root.movements).length,1);
  assert.equal(root.containerTrack.records['job:'+hash(job.jobId)].revision,1);
  root.containerTrack.pilotDevices[enrollment].active=false;
  assert.equal((await track('authorize')).status,403);
  await assert.rejects(booking(operation,uid),/Freigabe|freigeben|Berechtigung/);
  assert.equal(root.cartons.CT.stock,0);
});
