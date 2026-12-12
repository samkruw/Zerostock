import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {labRequest,labResponse} from './admin-offline-lab.mjs';
const now=1800000000000;
const random=()=>randomBytes(32).toString('base64url');
const deviceId=random();
const fixture={project:'demo-zerostock-offline-proof',uid:'demo-admin',deviceId,nonce:random(),issuedAt:now,expiresAt:now+300000};
test('offline lab accepts the exact demo request and known device',()=>{
  assert.deepEqual(labRequest(JSON.stringify(fixture),deviceId,now),fixture);
});
test('offline lab does not forward foreign, ambiguous or stale requests',()=>{
  for(const bad of [{uid:'real-admin'},{project:'zerostock-v6-produktiv'},{deviceId:random()},{extra:'no'},{nonce:'='},{issuedAt:now+1},{expiresAt:now},{expiresAt:now+300001},{issuedAt:String(now)}]){
    assert.throws(()=>labRequest(JSON.stringify({...fixture,...bad}),deviceId,now));
  }
  assert.throws(()=>labRequest('x'.repeat(513),deviceId,now));
});
test('offline lab never shows additional native response fields',()=>{
  const row={publicKey:randomBytes(91).toString('base64url'),signature:randomBytes(72).toString('base64url')};
  assert.equal(labResponse(row),JSON.stringify(row));
  assert.throws(()=>labResponse({...row,idToken:'not permitted'}));
});
