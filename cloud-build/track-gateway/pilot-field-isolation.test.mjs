import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRestTrackRepository} from './worker-firebase.mjs';

const field='warehouseV6FieldDemo';
const pilotFixture=()=>({users:{demoAdmin:{role:'admin',active:true}},cartons:{400:{stock:17}}});
const fieldFixture=()=>({users:{demoAdmin:{role:'admin',active:true}},cartons:{400:{stock:1}}});

// Simulate parent/child Firebase versions. We only call the actual repository
// adapter against an in-memory fixture, never a deployed endpoint.
function siblingStore(nested){
  const root={...pilotFixture(),[field]:nested};
  let rootETag=0,fieldETag=0,rejected=0;
  const read=where=>where===field?root[field]:root;
  return {
    root,
    rejected:()=>rejected,
    async rtdb(where,{method,headers={},body}){
      assert([field,''].includes(where));
      const etag=()=>String(where===field?fieldETag:rootETag);
      if(method==='GET')return new Response(JSON.stringify(read(where)),{headers:{etag:etag()}});
      assert.equal(method,'PUT');
      if(headers['If-Match']!==etag()){
        rejected++;
        return new Response(null,{status:412});
      }
      const state=JSON.parse(body);
      if(where===field){root[field]=state;fieldETag++;}
      else Object.assign(root,state);
      rootETag++;
      return new Response(null,{status:200});
    },
  };
}

test('an adjacent V6 test write forces the current Pilot root writer to retry',async ()=>{
  const db=siblingStore(fieldFixture());
  const oldPilot=createRestTrackRepository(db.rtdb,{accessPilot:true});
  const newField=createRestTrackRepository((path,opts)=>{
    assert.equal(path,'');
    return db.rtdb(field,opts);
  },{accessPilot:true});
  let started,unblock;
  const startedWaiting=new Promise(r=>{started=r});
  const siblingDone=new Promise(r=>{unblock=r});
  let first=true;
  const old=createRestTrackRepository(async(path,opts)=>{
    if(opts.method==='PUT'&&first){first=false;started();await siblingDone;}
    return db.rtdb(path,opts);
  },{accessPilot:true});
  const update=old.transact(state=>{state.cartons[400].stock+=1});
  await startedWaiting;
  await newField.transact(state=>{state.cartons[400].stock=2});
  unblock();
  await update;
  assert.equal(await oldPilot.transact(state=>state.cartons[400].stock),18);
  assert.equal(db.root[field].cartons[400].stock,2);
  assert.equal(db.rejected(),1);
});

test('the current Pilot root read budget includes the adjacent V6 test data', async ()=>{
  const db=siblingStore(fieldFixture());
  const oldPilot=createRestTrackRepository(db.rtdb,{accessPilot:true});
  assert.equal(await oldPilot.transact(state=>state.cartons[400].stock),17);
  // This represents an accumulated fixture, not individual requests or user data.
  db.root[field].fixtureHistory='X'.repeat(2*1024*1024);
  await assert.rejects(oldPilot.transact(()=>assert.fail('must not mutate an oversized snapshot')),
    {status:503,message:'Pilot data limit'});
  assert.equal(db.root.cartons[400].stock,17);
});
