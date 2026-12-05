import assert from 'node:assert/strict';
import {test} from 'node:test';
import {generateKeyPairSync,createHash} from 'node:crypto';
import {createRestTrackRepository} from './worker-firebase.mjs';
import {deviceEnrollmentKey} from './device-approval-service.mjs';

const key=()=>{
  const {publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  const bytes=publicKey.export({format:'der',type:'spki'});
  return {id:createHash('sha256').update(bytes).digest('base64url'),publicKey:bytes.toString('base64url')};
};
test('device changes share the legacy enrollment map and preserve pilot data with a root CAS',async()=>{
  const master=key(),client=key(),id=deviceEnrollmentKey('admin',master.id),cid=deviceEnrollmentKey('staff',client.id);
  let root={'.priority':2,users:{admin:{role:'admin',active:true},staff:{role:'employee',active:true}},
    cartons:{C:{stock:8,'.priority':4}},containerTrack:{records:{existing:true},pilotDevices:{[id]:{uid:'admin',publicKey:master.publicKey,active:true}}}};
  const before=structuredClone(root);
  let puts=0;
  const repository=createRestTrackRepository(async(path,options)=>{
    assert.equal(path,''); 
    if(options.method==='GET'){assert.equal(options.exportFormat,true);return Response.json(root,{headers:{etag:'"'+puts+'"'}});}
    assert.equal(options.headers['If-Match'],'"'+puts+'"');
    if(++puts===1){
      root.users.staff.active=false;
      return new Response(null,{status:412});
    }
    root=JSON.parse(options.body);return new Response(null,{status:200});
  },{accessPilot:true});
  await repository.transact(state=>{
    assert.equal(state.devices[id].deviceId,master.id);
    // A conflicting role change is read again before the conditional update.
    if(state.users.staff.active)throw Object.assign(Error('Unexpected first state'),{code:'first-snapshot'});
    state.devices[cid]={uid:'staff',deviceId:client.id,publicKey:client.publicKey,platform:'android',active:true};
  }).catch(e=>assert.equal(e.code,'first-snapshot'));
  assert.equal(puts,0);
  await repository.transact(state=>{if(state.users.staff.active)state.devices[cid]={uid:'staff',deviceId:client.id,publicKey:client.publicKey,platform:'android',active:true};});
  assert(!root.containerTrack.pilotDevices[cid]);
  assert.equal(puts,2);
  assert.deepEqual(root.cartons,before.cartons);
  assert.deepEqual(root.containerTrack.records,before.containerTrack.records);
  assert.deepEqual(root.containerTrack.pilotDevices[id],before.containerTrack.pilotDevices[id]);
  assert.equal(root['.priority'],before['.priority']);
  await repository.transact(state=>{state.devices[id].active=false;});
  assert.equal(root.containerTrack.pilotDevices[id].active,false);
  assert.deepEqual(root.cartons,before.cartons);
});
