import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createProductionOfflineLedger} from './production-offline-ledger.mjs';
import {applyStockMovement,assignContainerUnits} from '../overrides/src/articles.mjs';

function fixture(){
 const uid='staff',user={uid},auth={app:{options:{projectId:'zerostock-v6-produktiv'}},currentUser:user},deviceId='A'.repeat(43);
 let epoch=1,online=true,foreground=true,approved=true,boot=1,elapsed=1000,lose=false,failAck=false,terminal=false;
 let rows=[{id:'box',article:'001',kind:'carton',name:'Box',stock:6},assignContainerUnits({id:'c',article:'400',kind:'container',name:'Container',stock:1},['0003'],1)];
 const data=new Map(),committed=new Map(),seen=[];
 const storage={get:async key=>structuredClone(data.get(key)??null),set:async(key,value)=>{
   if(failAck&&value.queue.length===0)throw Error('local acknowledgement failed');
   data.set(key,structuredClone(value));}};
 const options={getAuth:()=>auth,getEpoch:()=>epoch,isOnline:()=>online,isForeground:()=>foreground,
   getLiveProfile:()=>approved?{uid:auth.currentUser.uid,role:'employee',active:true,approved:true}:null,
   native:{publicIdentity:async()=>({deviceId}),clock:async()=>({boot,elapsed})},storage,
   readSnapshot:async()=>{if(!online||!approved)throw Object.assign(Error(),{code:'WAREHOUSE_ACCESS_PENDING'});return {cartons:structuredClone(rows),instructions:[],movements:[]};},
   sendMove:async m=>{
     if(!online||!approved)throw Object.assign(Error(),{code:'WAREHOUSE_ACCESS_PENDING'});
     seen.push(m.id);if(terminal)throw Object.assign(Error(),{code:'INSUFFICIENT_STOCK_SERVER'});
     if(committed.has(m.id))return committed.get(m.id);
     const i=rows.findIndex(a=>a.id===m.cartonId);rows[i]=applyStockMovement(rows[i],m);
     const r={serverId:m.id,stockAfter:rows[i].stock};committed.set(m.id,r);
     if(lose){lose=false;throw Error('lost network acknowledgement');}return r;
   }};
 const make=()=>createProductionOfflineLedger(options);
 return {make,ledger:make(),uid,user,auth,data,seen,rows:()=>rows,committed,
   online:v=>online=v,foreground:v=>foreground=v,approved:v=>approved=v,advance:n=>elapsed+=n,reboot:()=>{boot++;elapsed=0;},
   terminal:v=>terminal=v,lose:()=>lose=true,failAck:v=>failAck=v,switchUser:()=>{auth.currentUser={uid:'other'};epoch++;}};
}
const request=(id='box',type='out',qty=1,extra={})=>({operationId:randomUUID(),cartonId:id,type,qty,...extra});
test('offline serial movements and ordinary stock survive process restart and server ACK loss exactly once',async()=>{
 const f=fixture(),l=f.ledger;await l.refresh(f.uid);
 f.online(false);
 const first=request(),out=request('c','out',1,{serialNumbers:['0003']}),back=request('c','in',1,{serialNumbers:['0003']});
 await l.enqueue(f.uid,first);await l.enqueue(f.uid,first);await l.enqueue(f.uid,out);await l.enqueue(f.uid,back);
 const offline=await l.readOffline(f.uid);
 assert.equal(offline.cartons.find(a=>a.id==='box').stock,5);
 assert.equal(offline.cartons.find(a=>a.id==='c').stock,1);assert.equal(offline.pending,3);
 const restarted=f.make();await assert.rejects(restarted.readOffline(f.uid),{code:'OFFLINE_LEASE_REQUIRED'});
 f.online(true);f.lose();await assert.rejects(restarted.refresh(f.uid),/lost network/);
 assert.equal(f.rows()[0].stock,5);assert.equal(f.committed.size,1);
 const current=await restarted.refresh(f.uid);
 assert.equal(current.pending,0);assert.equal(f.committed.size,3);assert.equal(f.rows()[1].stock,1);
 assert.equal(f.seen[0],f.seen[1]);assert.equal(f.seen[2],out.operationId);assert.equal(f.seen[3],back.operationId);
});
test('local ACK failure never silently removes pending data or doubles booking',async()=>{
 const f=fixture(),l=f.ledger;await l.refresh(f.uid);const job=request();await l.enqueue(f.uid,job);
 f.failAck(true);await assert.rejects(l.refresh(f.uid),/local acknowledgement failed/);
 assert.equal(f.committed.size,1);assert.equal(f.data.values().next().value.queue.length,1);
 f.failAck(false);const done=await f.make().refresh(f.uid);
 assert.equal(done.pending,0);assert.equal(f.committed.size,1);assert.equal(f.rows()[0].stock,5);assert.deepEqual(f.seen,[job.operationId,job.operationId]);
});
test('offline grant is monotonic, same boot, same account, visible foreground and explicitly invalidatable',async()=>{
 for(const invalidate of [f=>f.advance(30*60*1000),f=>f.reboot(),f=>f.foreground(false),f=>f.switchUser(),f=>f.ledger.close()]){
   const f=fixture();await f.ledger.refresh(f.uid);f.online(false);invalidate(f);
   await assert.rejects(f.ledger.readOffline(f.uid));await assert.rejects(f.ledger.enqueue(f.uid,request()));
 }
});
test('device or role revoked on reconnect keeps encrypted pending queue but never sends or displays it',async()=>{
 const f=fixture(),l=f.ledger;await l.refresh(f.uid);f.online(false);await l.enqueue(f.uid,request());
 f.online(true);f.approved(false);await assert.rejects(l.refresh(f.uid));assert.equal(f.seen.length,0);
 f.online(false);await assert.rejects(l.readOffline(f.uid));
 assert.equal(f.data.values().next().value.queue.length,1);
 f.switchUser();f.online(true);f.approved(true);assert.equal((await f.make().refresh('other')).pending,0);
 assert.equal(f.seen.length,0);
});

test('terminal stock conflict preserves rejected and dependent movements without replaying them blindly',async()=>{
 const f=fixture(),l=f.ledger;await l.refresh(f.uid);
 f.online(false);await l.enqueue(f.uid,request());await l.enqueue(f.uid,request());
 f.online(true);f.terminal(true);const result=await l.refresh(f.uid);
 assert.equal(result.pending,1);assert.equal(result.conflicts.length,1);assert.equal(f.seen.length,1);
 f.terminal(false);const next=await l.refresh(f.uid);
 assert.equal(next.pending,1);assert.equal(f.seen.length,1);assert.equal(next.cartons[0].stock,6);
 await assert.rejects(l.enqueue(f.uid,request()),{code:'OFFLINE_CONFLICT_PENDING'});
});
test('invalid native clock permits approved online intent but never grants offline access',async()=>{
 const f=fixture(),l=f.ledger;f.advance(-1001);await l.refresh(f.uid);await l.enqueue(f.uid,request());
 f.online(false);await assert.rejects(l.readOffline(f.uid),{code:'OFFLINE_LEASE_REQUIRED'});
});

test('explicit online review retains conflict record before remaining queued intents are checked',async()=>{
 const f=fixture(),l=f.ledger;await l.refresh(f.uid);
 const first=request(),next=request();await l.enqueue(f.uid,first);await l.enqueue(f.uid,next);
 f.terminal(true);let result=await l.refresh(f.uid);assert.equal(result.conflicts.length,1);
 f.online(false);await assert.rejects(l.review(f.uid,first.operationId));
 f.online(true);f.terminal(false);
 await l.review(f.uid,first.operationId);
 const stored=f.data.values().next().value;assert.equal(stored.reviewed[0].move.id,first.operationId);
 assert.equal(stored.queue[0].move.id,next.operationId);
 result=await l.refresh(f.uid);assert.equal(result.pending,0);assert.equal(result.conflicts.length,0);
 assert.equal(f.rows()[0].stock,5);assert.deepEqual(f.seen,[first.operationId,next.operationId]);
});
test('local delivery and return tasks are encrypted per account, kept across restart and never sent to warehouse',async()=>{
 const f=fixture(),l=f.ledger;await l.refresh(f.uid);
 const id=randomUUID(),ret=randomUUID();await l.addTask(f.uid,{id,category:'DELIVERY',title:'KT0007 packen',detail:'Lokal',priority:'HIGH'});
 f.online(false);await l.addTask(f.uid,{id:ret,category:'RETURN',title:'Retoure kontrollieren',detail:'',priority:'MEDIUM'});
 assert.equal((await l.listTasks(f.uid)).length,2);
 await l.setTaskStatus(f.uid,id,'RESOLVED');assert.deepEqual((await l.listTasks(f.uid)).map(x=>x.id),[ret]);
 assert.equal((await l.listTasks(f.uid,true)).find(x=>x.id===id).status,'RESOLVED');
 const restarted=f.make();await assert.rejects(restarted.listTasks(f.uid));
 f.online(true);await restarted.refresh(f.uid);await restarted.setTaskStatus(f.uid,id,'OPEN');
 assert.equal((await restarted.listTasks(f.uid)).length,2);
 assert.equal(f.seen.length,0);
 f.switchUser();await restarted.refresh('other');assert.deepEqual(await restarted.listTasks('other'),[]);
 await assert.rejects(restarted.listTasks(f.uid));
});
test('manual task creation is idempotent and never overwrites a different existing task',async()=>{
 const f=fixture(),l=f.ledger;await l.refresh(f.uid);
 const task={id:randomUUID(),category:'DELIVERY',title:'Order 0400 vorbereiten',detail:'',priority:'MEDIUM'};
 await l.addTask(f.uid,task);await l.addTask(f.uid,task);
 assert.equal((await l.listTasks(f.uid)).length,1);
 await assert.rejects(l.addTask(f.uid,{...task,title:'Andere Aufgabe'}),{code:'TASK_CONFLICT'});
 await assert.rejects(l.addTask(f.uid,{...task,id:randomUUID(),category:'STOCK'}),{code:'TASK_INVALID'});
 f.approved(false);await assert.rejects(l.listTasks(f.uid));
});
