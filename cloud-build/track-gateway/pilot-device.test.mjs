import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {createTrackService} from './service.mjs';
import * as pilot from './pilot-device.mjs';

const now=1780000000000, uid='employee', idToken='test-id-token', projectId='zerostock-v6-pilot-t1x';
const key=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const publicKey=key.publicKey.export({type:'spki',format:'der'}).toString('base64url');
const deviceId=createHash('sha256').update(Buffer.from(publicKey,'base64url')).digest('base64url');
const enrollmentId=createHash('sha256').update(uid+'\n'+deviceId).digest('hex');
const rights={read:true,write:true,photos:false,export:false,import:false};
function init(){
  let state={grants:{employee:rights}};
  const run=createTrackService({
    verifyIdToken:async token=>({uid:token===idToken?uid:'other'}),
    readProfile:async()=>({role:'employee'}),
    verifyDevice:pilot.createPilotDeviceVerifier(projectId), now:()=>now,
    repository:{async transact(work){const snapshot=structuredClone(state);const output=work(snapshot);state=snapshot;return output;}}
  });
  const packet=({at=now,nonce='one',message,token=idToken,signing=key.privateKey}={})=>{
    const original=JSON.stringify({action:'authorize',input:{},nonce,issuedAt:at});
    const payload=Buffer.from(JSON.stringify(['zerostock.track.pilot.v1',projectId,uid,idToken,original]));
    const integrityToken=JSON.stringify([deviceId,sign('sha256',payload,signing).toString('base64url')]);
    return {idToken:token,message:message??original,integrityToken};
  };
  const enroll=()=>{state.pilotDevices={[enrollmentId]:{uid,publicKey,active:true}};};
  return {run,packet,enroll,revoke:()=>{state.pilotDevices[enrollmentId].active=false;}};
}

test('pilot rejects unenrolled devices, accepts an approved key for its account, and honors revocation',async()=>{
  const x=init();
  await assert.rejects(x.run(x.packet()),{status:403});
  x.enroll();
  assert.equal((await x.run(x.packet())).uid,uid);
  x.revoke();
  await assert.rejects(x.run(x.packet({nonce:'two'})),{status:403});
});
test('device proof is bound to exact message, account, registered key and time; repeat is denied',async()=>{
  const x=init();x.enroll();
  await assert.rejects(x.run(x.packet({at:now-121000})),{status:403});
  await assert.rejects(x.run(x.packet({token:'different-identity'})),{status:403});
  const altered=JSON.stringify({action:'list',input:{},nonce:'one',issuedAt:now});
  await assert.rejects(x.run(x.packet({message:altered})),{status:403});
  const wrong=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey;
  await assert.rejects(x.run(x.packet({signing:wrong})),{status:403});
  await x.run(x.packet());
  await assert.rejects(x.run(x.packet()),{status:409});
});
test('pilot will not start against the live project or a database outside its test project',()=>{
  const env={TRACK_PROJECT_ID:projectId, TRACK_DATABASE_URL:'https://'+projectId+'-default-rtdb.europe-west1.firebasedatabase.app'};
  assert.equal(pilot.pilotServerConfiguration(env).projectId,projectId);
  assert.throws(()=>pilot.pilotServerConfiguration({...env,TRACK_PROJECT_ID:'zerostock-c5f5f'}));
  assert.throws(()=>pilot.pilotServerConfiguration({...env,TRACK_DATABASE_URL:'https://zerostock-c5f5f.firebaseio.com'}));
});

test('same physical device has an independent record for a second signed-in account',()=>{
  assert.notEqual(pilot.pilotEnrollmentId('employee',deviceId),pilot.pilotEnrollmentId('other',deviceId));
  assert.equal(pilot.parsePilotEnrollment(JSON.stringify({deviceId,uid,publicKey})).deviceId,deviceId);
  assert.throws(()=>pilot.parsePilotEnrollment(JSON.stringify({deviceId:'wrong',uid,publicKey})));
});
