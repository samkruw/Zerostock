import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {test} from 'node:test';
import {rehearsalProjectId} from '../android-track/warehouse-rehearsal.mjs';
import {deviceEnrollmentKey} from './device-approval-service.mjs';
import {pilotPublicKey} from './pilot-device.mjs';
import {createRehearsalFirstAdmin} from './rehearsal-first-admin.mjs';

const uid='demo-first-admin';
const local={
  FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9199',
  FIREBASE_DATABASE_EMULATOR_HOST:'127.0.0.1:9109',
};
function fixture(t,{role='admin',disabled=false,platform='android',expiresAt=2000,devices={}}={}){
  for(const [key,value] of Object.entries(local)){
    const before=process.env[key];
    t.after(()=>{if(before===undefined)delete process.env[key];else process.env[key]=before;});
    process.env[key]=value;
  }
  const publicKey=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).publicKey.export({type:'spki',format:'der'}).toString('base64url');
  const deviceId=pilotPublicKey(publicKey).id, code='012345';
  const state={users:{[uid]:{active:true,role}},devices,
    openDeviceRequests:{[deviceEnrollmentKey(uid,deviceId)]:{uid,deviceId,code,publicKey,platform,expiresAt,label:'Test'}}};
  const make=(projectId=rehearsalProjectId)=>createRehearsalFirstAdmin({projectId,now:()=>1000,
    readAuthUser:async()=>({uid,disabled}),repository:{transact:async work=>work(state)}});
  return {make,state,input:{uid,deviceId,code}};
}

test('rejects all non-demo projects and non-loopback hosts',t=>{
  const {make}=fixture(t);
  assert.throws(()=>make('zerostock-v6-pilot-xyz'),/local ZeroStock emulators/);
  process.env.FIREBASE_DATABASE_EMULATOR_HOST='db.example.invalid:9109';
  assert.throws(()=>make(),/local ZeroStock emulators/);
});

for(const options of [{role:'employee'},{disabled:true},{platform:'browser'},{expiresAt:1000}]){
  test('rejects unsuitable test admin request: '+JSON.stringify(options),async t=>{
    const {make,state,input}=fixture(t,options);
    await assert.rejects(make()(input),{status:403});
    assert.equal(Object.keys(state.devices).length,0);
  });
}

test('leading zeros remain significant and the first grant is recorded exactly once',async t=>{
  const {make,state,input}=fixture(t);
  await assert.rejects(make()({...input,code:'12345'}),{status:400});
  await assert.rejects(make()({...input,code:'112345'}),{status:403});
  const approve=make();
  assert.deepEqual(await approve(input),{status:'approved'});
  await assert.rejects(approve(input),{status:409});
  assert.equal(Object.keys(state.openDeviceRequests).length,0);
  assert.equal(Object.values(state.deviceApprovalAudit)[0].action,'rehearsal-first-admin');
  assert.equal(Object.values(state.devices)[0].active,true);
});

test('a previously revoked device still prevents a second bootstrap',async t=>{
  const {make,input}=fixture(t,{devices:{prior:{active:false}}});
  await assert.rejects(make()(input),{status:409});
});
