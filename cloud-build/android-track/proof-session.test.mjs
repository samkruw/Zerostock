import {test} from 'node:test';
import assert from 'node:assert/strict';
import {proofSession} from './proof-session.mjs';
test('same UID signed in again is not the same session',async()=>{
  const user={uid:'demo',emailVerified:true};
  const auth={currentUser:user,app:{options:{projectId:'demo-project'}}};
  let epoch=1;
  const guard=proofSession({getAuth:()=>auth,getEpoch:()=>epoch,project:'demo-project',uid:'demo',valid:()=>true});
  assert.equal(await guard.within(async()=>true),true);
  await assert.rejects(guard.within(async()=>{epoch++;return true;}));
  await assert.rejects(guard.within(async()=>{assert.fail('No work can start for an old session');}));
});
test('a new user object and lost foreground both invalidate the proof',async()=>{
  const user={uid:'demo',emailVerified:true};
  const auth={currentUser:user,app:{options:{projectId:'demo-project'}}};
  let visible=true;
  const create=()=>proofSession({getAuth:()=>auth,getEpoch:()=>2,project:'demo-project',uid:'demo',valid:()=>visible});
  await assert.rejects(create().within(async()=>{auth.currentUser={...user};return true;}));
  await assert.rejects(create().within(async()=>{visible=false;return true;}));
});
