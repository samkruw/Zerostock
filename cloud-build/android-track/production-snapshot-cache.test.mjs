import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createProductionSnapshotCache} from './production-snapshot-cache.mjs';
test('fresh signed read gate saves full reads only for exact account, device, role and version',async()=>{
 const user={uid:'staff'},auth={currentUser:user,app:{options:{projectId:'zerostock-v6-produktiv'}}};
 let version=randomUUID(),role='employee',deviceId='A'.repeat(43),epoch=1,reads=0,status='approved';
 const cache=createProductionSnapshotCache({getAuth:()=>auth,getEpoch:()=>epoch,getRole:()=>role,
  readGate:async()=>({status,role,deviceId,warehouseVersion:version}),
  read:async()=>{reads++;return {warehouseVersion:version,cartons:[{id:'1',stock:reads}],instructions:[],movements:[]};}});
 assert.equal((await cache.read('staff')).cartons[0].stock,1);
 const previous=await cache.read('staff');previous.cartons[0].stock=99;
 assert.equal((await cache.read('staff')).cartons[0].stock,1);assert.equal(reads,1);
 version=randomUUID();assert.equal((await cache.read('staff')).cartons[0].stock,2);
 deviceId='B'.repeat(43);await cache.read('staff');assert.equal(reads,3);
 role='admin';await cache.read('staff');assert.equal(reads,4);
 epoch++;await cache.read('staff');assert.equal(reads,5);
 status='revoked';await assert.rejects(cache.read('staff'),{code:'WAREHOUSE_ACCESS_PENDING'});
 status='approved';assert.equal((await cache.read('staff')).cartons[0].stock,6);
 cache.clear();await cache.read('staff');assert.equal(reads,7);
});
test('late full response cannot publish after account switch; snapshot version is from the actual read',async()=>{
 const user={uid:'staff'},auth={currentUser:user,app:{options:{projectId:'zerostock-v6-produktiv'}}};const first=randomUUID(),second=randomUUID();
 let version=first,epoch=1,reads=0,resolve;
 const cache=createProductionSnapshotCache({getAuth:()=>auth,getEpoch:()=>epoch,getRole:()=> 'employee',
  readGate:async()=>({status:'approved',role:'employee',deviceId:'A'.repeat(43),warehouseVersion:version}),
  read:async()=>{reads++;if(reads===1){version=second;return {warehouseVersion:second,cartons:[],instructions:[],movements:[]};}return new Promise(r=>resolve=r);}});
 await cache.read('staff');await cache.read('staff');assert.equal(reads,1);
 version=randomUUID();const pending=cache.read('staff');await new Promise(setImmediate);
 auth.currentUser={uid:'other'};epoch++;resolve({warehouseVersion:version,cartons:[],instructions:[],movements:[]});
 await assert.rejects(pending);
});
