import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createProductionUserSetup} from './production-user-setup.mjs';
const profile={name:'Neu',email:'new@example.invalid',role:'employee',language:'de'};
function fixture(){
 let epoch=1,error=true,created=0,registered=0,emails=0;const user={uid:'admin'},auth={app:{options:{projectId:'zerostock-v6-produktiv'}},currentUser:user};const saved=new Map();
 const options={getAuth:()=>auth,getEpoch:()=>epoch,canManage:()=>true,storage:{get:async key=>saved.get(key),set:async(k,v)=>saved.set(k,structuredClone(v)),remove:async key=>saved.delete(key)},
   client:{list:async()=>({users:[]}),register:async input=>{registered++;assert.equal(input.uid,'new-user');if(error)throw Error('temporary');return {status:'registered'};}},
   createIdentity:async input=>{created++;assert.equal(input.email,profile.email);return {uid:'new-user'};},resetPassword:async email=>{emails++;assert.equal(email,profile.email);}};
 return {options,ok:()=>{error=false;},renew:()=>{epoch++;},counts:()=>({created,registered,emails}),saved};
}
test('profile write failure retains UID for retry and never creates a second Firebase account or sends mail before registration',async()=>{
  const f=fixture(),run=createProductionUserSetup(f.options);
  await assert.rejects(run(profile));assert.deepEqual(f.counts(),{created:1,registered:1,emails:0});assert.equal([...f.saved.values()][0].uid,'new-user');
  f.ok();await run(profile);assert.deepEqual(f.counts(),{created:1,registered:2,emails:1});assert.equal(f.saved.size,0);
});
test('account switch during preflight or invalid input stops before Firebase account creation',async()=>{
  const f=fixture();f.options.client.list=async()=>{f.renew();return {users:[]};};
  await assert.rejects(createProductionUserSetup(f.options)(profile));assert.equal(f.counts().created,0);
  const g=fixture();await assert.rejects(createProductionUserSetup(g.options)({...profile,email:'invalid'}));assert.equal(g.counts().created,0);
});

test('lost creation outcome or unreadable pending storage cannot trigger another account creation',async()=>{
 const f=fixture();let calls=0;f.options.createIdentity=async()=>{calls++;throw Error('network');};
 const run=createProductionUserSetup(f.options);await assert.rejects(run(profile));await assert.rejects(run(profile),{code:'USER_SETUP_UNKNOWN'});assert.equal(calls,1);
 const g=fixture();g.options.storage.get=async()=>{throw Error('storage');};await assert.rejects(createProductionUserSetup(g.options)(profile));assert.equal(g.counts().created,0);
});
