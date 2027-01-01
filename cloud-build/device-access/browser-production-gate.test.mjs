import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createBrowserApprovalClient} from './browser-approval-client.mjs';
test('browser customer polls only compact signed gate when plan revision is unchanged',async()=>{
 const user={uid:'customer',getIdToken:async()=> 'fixture'},owner='https://zerostock-v6-produktiv.blackwhitereligion.workers.dev';
 let current=user,version=randomUUID(),status='approved',reads=0,polls=0;
 const client=createBrowserApprovalClient({projectId:'zerostock-v6-produktiv',origin:owner,getUser:()=>current,
  makeIdentity:()=>({identity:async()=>({deviceId:'A'.repeat(43),publicKey:'fixture'}),sign:async()=> 'fixture'}),
  fetcher:async(url,opts)=>{
   const action=JSON.parse(JSON.parse(opts.body).message).action;
   if(url.pathname==='/read-gate'){polls++;assert.equal(action,'read-gate');return Response.json(status==='approved'?{status,role:'customer',warehouseVersion:version}:{status});}
   assert.equal(action,'customer.plan');reads++;return Response.json({warehouseVersion:version,instructions:[{id:'P',capacity:reads}]});
  }});
 assert.equal((await client.status()).role,'customer');
 assert.equal((await client.customerPlan()).instructions[0].capacity,1);
 assert.equal((await client.customerPlan()).instructions[0].capacity,1);assert.equal(reads,1);
 version=randomUUID();assert.equal((await client.customerPlan()).instructions[0].capacity,2);
 status='revoked';await assert.rejects(client.customerPlan());assert.equal(reads,2);
 current=null;await assert.rejects(client.customerPlan());assert.ok(polls>=5);
});
