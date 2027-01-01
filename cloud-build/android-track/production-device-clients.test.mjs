import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign,randomUUID} from 'node:crypto';
import {createProductionSnapshotCache} from './production-snapshot-cache.mjs';
import {createProductionOfflineLedger} from './production-offline-ledger.mjs';
import {androidWarehouseSnapshotClient,androidWarehouseMovementClient} from './warehouse-sync.mjs';
import {createProductionDeviceClients} from './production-device-clients.mjs';
import {createProductionWorker} from '../track-gateway/worker.production.mjs';
import {createRestTrackRepository} from '../track-gateway/worker-firebase.mjs';
import {returnMovementId} from './return-stock.mjs';
import {sharedTrackJob} from './sync-shape.mjs';
import {deviceEnrollmentKey} from '../track-gateway/device-approval-service.mjs';
import {productionDatabaseURL,productionProjectId as project,productionWorkerOrigin as origin} from '../track-gateway/production-target.mjs';
function device(uid){
  const k=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),pub=k.publicKey.export({type:'spki',format:'der'}),deviceId=createHash('sha256').update(pub).digest('base64url'),publicKey=pub.toString('base64url');
  return {uid,deviceId,publicKey,entry:{uid,active:true,publicKey},native:{publicIdentity:async()=>({deviceId,publicKey,deviceLabel:'Testgerät'}),sign:async({payload})=>({signature:sign('sha256',Buffer.from(payload),k.privateKey).toString('base64url')})}};
}
function fixture(){
  const admin=device('admin'),staff=device('staff');let epoch=1,version=1,lookupCalls=0,onLookup;
  let state={users:{admin:{active:true,role:'admin',name:'Admin'},staff:{active:true,role:'employee',name:'Staff'}},containerTrack:{pilotDevices:{[deviceEnrollmentKey(admin.uid,admin.deviceId)]:admin.entry}}};
  const dbCalls=[];const repo=createRestTrackRepository(async(path,opts)=>{
    dbCalls.push({path,method:opts.method});
    if(path.startsWith('warehouseV6/containerTrack/pilotDevices/'))return Response.json(state.containerTrack?.pilotDevices?.[path.split('/').at(-1)]??null);
    if(path.startsWith('warehouseV6/containerTrack/deviceApproval/browserDevices/'))return Response.json(state.containerTrack?.deviceApproval?.browserDevices?.[path.split('/').at(-1)]??null);
    if(path.startsWith('warehouseV6/readGate/'))return Response.json(state.readGate?.[path.split('/').at(-1)]??null);
    assert.equal(path,'warehouseV6');if(opts.method==='GET')return Response.json(state,{headers:{etag:String(version)}});
    if(opts.headers['If-Match']!==String(version))return new Response(null,{status:412});state=JSON.parse(opts.body);version++;return new Response(null,{status:200});
  },{accessPilot:true,productionState:true});
  const worker=createProductionWorker({createFirebase:()=>({projectId:project,approvalRepository:repo,verifyIdToken:async uid=>{assert.ok(['admin','staff'].includes(uid));return {uid};},readOwnProfile:async uid=>state.users[uid],lookupProductionUser:async uid=>{lookupCalls++;onLookup?.();return uid==='new-user'?{uid,email:'new@example.invalid',disabled:false}:null;}})});
  const env={TRACK_PROJECT_ID:project,TRACK_DATABASE_URL:productionDatabaseURL,ZS_WORKER_ORIGIN:origin,ZS_ANDROID_ACCESS:'enabled'};
  const calls=[];
  const options=d=>({getAuth:()=>d.auth??= {app:{options:{projectId:project}},currentUser:{uid:d.uid,getIdToken:async()=>d.uid}},getEpoch:()=>epoch,native:d.native,request:async(url,init)=>{
    calls.push(url);assert.equal(new URL(url).origin,origin);assert.equal(init.redirect,'error');
    return worker.fetch(new Request(url,{...init,headers:{...init.headers,Origin:'https://localhost'}}),env);
  }});
  const A=createProductionDeviceClients(options(admin)),S=createProductionDeviceClients(options(staff));
  return {A,S,admin,staff,calls,dbCalls,options,renew:()=>{epoch++;},root:()=>state,lookupCalls:()=>lookupCalls,onLookup:fn=>{onLookup=fn;}};
}
test('new Android can read own profile, request device, receive admin approval and use only assigned Track permissions',async()=>{
  const f=fixture();assert.equal((await f.S.profile('staff')).role,'employee');
  assert.equal((await f.S.approval.status()).status,'not-requested');
  await assert.rejects(f.S.track.authorize(),{status:403});
  const pending=await f.S.approval.request();assert.equal(pending.status,'pending');
  const list=await f.A.approval.list();assert.equal(list.requests.length,1);
  assert.equal((await f.A.approval.approve(list.requests[0].requestId)).status,'approved');
  assert.equal((await f.S.approval.status()).status,'approved');
  await assert.rejects(f.S.track.authorize(),{status:403});
  await f.A.track.request('setGrants',{uid:'staff',permissions:{read:true,write:false,photos:false,export:false,import:false}});
  assert.equal((await f.S.track.authorize()).permissions.read,true);
  assert.deepEqual(await f.S.track.list(),{records:[],events:[]});
  await assert.rejects(f.S.track.approve('write'),{status:403});
  await f.A.approval.revoke(deviceEnrollmentKey('staff',f.staff.deviceId));
  assert.equal((await f.S.approval.status()).status,'revoked');await assert.rejects(f.S.track.authorize(),{status:403});
});
test('session renewals during native signing block network calls for Track and approval',async()=>{
  for(const action of ['track','approval']){
    const f=fixture(),native=f.staff.native,old=native.sign;native.sign=async payload=>{const result=await old(payload);f.renew();return result;};
    const opts=f.options(f.staff);opts.native=native;const client=createProductionDeviceClients(opts);
    await assert.rejects(action==='track'?client.track.authorize():client.approval.request());
    assert.deepEqual(f.calls,[]);
  }
});

test('production client flow books delivery and new serial return exactly once while local photos and notes are never stored',async()=>{
  const f=fixture(),a=f.A,now=Date.now(),kt='KT0007',date='2027-01-01';
  await a.warehouse('admin',{type:'article',mode:'create',articleId:'400',article:'400',name:'Container',location:'TEST',kind:'container',warn:0,min:0,externalRef:''});
  const opening=randomUUID();await a.warehouse('admin',{type:'opening',articleId:'400',operationId:opening,qty:1,serialNumbers:['0003']},'opening-'+opening);
  await a.track.sync({kind:'order',id:kt,kt,baseRevision:0,eventId:randomUUID(),at:now,body:{kt}});
  await assert.rejects(a.track.sync({kind:'timer',id:'local-timer',kt,baseRevision:0,eventId:randomUUID(),at:now,body:{id:'local-timer',kt}}),{status:400});
  const jobs=[{jobId:randomUUID(),kt,reference:'TEST-A',mode:'delivery',operationDate:date,createdAt:now,containers:[{number:'0003',type:'400',cartonId:'400',photos:{content:{path:'local/secret.jpg'}}}]},
    {jobId:randomUUID(),kt,reference:'TEST-B',mode:'return',operationDate:date,createdAt:now,returnMeta:{additionalWork:'LOCAL-NOTE'},containers:[{number:'0401',type:'400',cartonId:'400',completedAt:now+1,photos:{content:{path:'local/secret.jpg'}}}]}];
  for(const job of jobs){
    const envelope={kind:'job',id:job.jobId,kt,baseRevision:0,eventId:randomUUID(),at:now,body:job};
    await assert.rejects(a.track.sync(envelope),{status:400});
    const synced=await a.track.sync({...envelope,eventId:randomUUID(),body:sharedTrackJob(job)});assert.equal(synced.revision,1);
    const move={type:'track',jobId:job.jobId,index:0,revision:1,mode:job.mode},id=returnMovementId(job,0);
    const first=await a.warehouse('admin',move,id),second=await a.warehouse('admin',move,id);
    assert.equal(first.stockAfter,job.mode==='delivery'?0:1);assert.equal(second.stockAfter,first.stockAfter);
  }
  assert.equal(f.root().cartons['400'].stock,1);
  assert.equal(Object.keys(f.root().movements).length,3);
  assert.doesNotMatch(JSON.stringify(f.root()),/local\/secret|LOCAL-NOTE/);
});
test('approved Android admin can list and atomically update users; employee cannot manage accounts',async()=>{
  const f=fixture(),a=f.A,s=f.S;
  await assert.rejects(s.users.list(),{status:403});
  const users=await a.users.list();assert.deepEqual(users.users.map(u=>u.id).sort(),['admin','staff']);
  await assert.rejects(a.users.update({uid:'admin',role:'employee',expectedRole:'admin',expectedActive:true}),{status:403});
  await assert.rejects(a.users.update({uid:'staff',role:'admin',expectedRole:'customer',expectedActive:true}),{status:409});
  const changed=await a.users.update({uid:'staff',active:false,expectedRole:'employee',expectedActive:true});assert.equal(changed.status,'updated');
  assert.equal(f.root().users.staff.active,false);
  await assert.rejects(s.approval.status(),{status:403});
  await a.users.update({uid:'staff',role:'admin',active:true,expectedRole:'employee',expectedActive:false});
  assert.equal(f.root().users.staff.role,'admin');assert.equal(f.root().users.staff.active,true);
  assert.equal(f.root().users.admin.role,'admin');
});

test('registration requires an approved admin, independently identified Firebase account and no existing profile overwrite',async()=>{
 const f=fixture(),input={uid:'new-user',email:'new@example.invalid',name:'Neu',role:'employee',language:'de'};
 await assert.rejects(f.S.users.register(input),{status:403});assert.equal(f.lookupCalls(),0);
 await assert.rejects(f.A.users.register({...input,email:'another@example.invalid'}),{status:403});
 assert.equal(f.root().users['new-user'],undefined);
 assert.equal((await f.A.users.register(input)).status,'registered');
 assert.equal((await f.A.users.register(input)).status,'duplicate');
 assert.equal(f.root().users['new-user'].email,input.email);
 assert.equal(f.root().users['new-user'].active,true);
 assert.equal(Object.values(f.root().containerTrack.pilotDevices).some(row=>row.uid==='new-user'),false);
 await assert.rejects(f.A.users.register({...input,role:'admin'}),{status:409});
 assert.equal(f.root().users['new-user'].role,'employee');
});
test('admin revocation during external account lookup cannot create a profile',async()=>{
 const f=fixture();f.onLookup(()=>{f.root().users.admin.active=false;});
 await assert.rejects(f.A.users.register({uid:'new-user',email:'new@example.invalid',name:'Neu',role:'employee',language:'de'}),{status:403});
 assert.equal(f.root().users['new-user'],undefined);
});

test('customer device approval gates a current aggregate plan and never permits warehouse, Track or admin access',async()=>{
 const f=fixture(),a=f.A,c=f.S;
 await a.users.update({uid:'staff',role:'customer',expectedRole:'employee',expectedActive:true});
 await assert.rejects(c.customerPlan(),{status:403});
 assert.equal((await c.approval.status()).status,'not-requested');
 assert.equal((await c.approval.request()).status,'pending');
 assert.equal((await a.approval.list()).requests.length,1);
 await a.approval.approve((await a.approval.list()).requests[0].requestId);
 await assert.rejects(c.warehouse('staff',{type:'snapshot'}),{code:'WAREHOUSE_ACCESS_PENDING'});
 await assert.rejects(c.track.authorize(),{status:403});await assert.rejects(c.users.list(),{status:403});
 await assert.rejects(a.customerPlan(),{status:403});
 f.root().cartons={box:{id:'box',article:'INTERNAL-123',name:'Stock secret',stock:8,kind:'carton'},
   plate:{id:'plate',article:'INTERNAL-PLATE',name:'Hidden plate',stock:6,kind:'plate'},
   cont:{id:'cont',article:'INTERNAL-CONTAINER',name:'Hidden container',stock:4,kind:'container',containerUnits:{one:{number:'0401'}}}};
 f.root().instructions={P:{id:'P',name:'Packing A',description:'Visible',version:'1.0',kind:'packing',active:true,materials:[{cartonId:'box',qty:2}]},
   C:{id:'C',name:'Container A',description:'Visible',version:'2',kind:'container',active:true,containerId:'cont',materials:[{cartonId:'cont',qty:1},{cartonId:'plate',qty:2}]},
   secret:{id:'secret',name:'Hidden inactive',active:false,materials:[{cartonId:'box',qty:1}]}};
 f.root().movements={secret:{serialNumbers:['0003'],note:'PRIVATE'}};
 const plan=await c.customerPlan();
 assert.match(plan.warehouseVersion,/^[a-f0-9-]{36}$/);
 assert.deepEqual({instructions:plan.instructions},{instructions:[{id:'P',name:'Packing A',description:'Visible',version:'1.0',kind:'packing',active:true,capacity:4},
   {id:'C',name:'Container A',description:'Visible',version:'2',kind:'container',active:true,capacity:3}]});
 assert.doesNotMatch(JSON.stringify(plan),/INTERNAL|0401|0003|PRIVATE|materials|containerId|stock/);
 f.root().cartons.box.stock=2;assert.equal((await c.customerPlan()).instructions[0].capacity,1);
 await a.approval.revoke(deviceEnrollmentKey('staff',f.staff.deviceId));
 await assert.rejects(c.customerPlan(),{status:403});
});

test('production offline ledger replays original serial chain against actual guarded Worker after lost commit response',async()=>{
 const f=fixture(),a=f.A;
 await a.warehouse('admin',{type:'article',mode:'create',articleId:'400',article:'400',name:'Container',location:'TEST',kind:'container',warn:0,min:0,externalRef:''});
 const opening=randomUUID();await a.warehouse('admin',{type:'opening',articleId:'400',operationId:opening,qty:1,serialNumbers:['0003']},'opening-'+opening);
 const opts=f.options(f.admin),request=opts.request;let loss=false,online=true;
 opts.request=async(url,init)=>{
   const response=await request(url,init);
   if(loss&&url.endsWith('/warehouse')&&JSON.parse(JSON.parse(init.body).message).action==='commit'){
     loss=false;throw Error('lost actual commit response');
   }
   return response;
 };
 const c=createProductionDeviceClients(opts),storage=new Map();
 const offline=createProductionOfflineLedger({...opts,native:{...opts.native,clock:async()=>({boot:1,elapsed:1000})},isOnline:()=>online,isForeground:()=>true,
   getLiveProfile:()=>({uid:'admin',role:'admin',active:true,approved:true}),storage:{get:async k=>structuredClone(storage.get(k)??null),set:async(k,v)=>storage.set(k,structuredClone(v))},
   readSnapshot:androidWarehouseSnapshotClient({perform:c.warehouse}),sendMove:androidWarehouseMovementClient({perform:c.warehouse})});
 await offline.refresh('admin');online=false;
 const out=randomUUID(),back=randomUUID();
 await offline.enqueue('admin',{operationId:out,cartonId:'400',type:'out',qty:1,serialNumbers:['0003']});
 await offline.enqueue('admin',{operationId:back,cartonId:'400',type:'in',qty:1,serialNumbers:['0003']});
 assert.equal((await offline.readOffline('admin')).pending,2);
 online=true;loss=true;await assert.rejects(offline.refresh('admin'),/lost actual commit response/);
 assert.equal(f.root().cartons['400'].stock,0);
 const result=await offline.refresh('admin');assert.equal(result.pending,0);assert.equal(f.root().cartons['400'].stock,1);
 assert.equal(Object.keys(f.root().movements).length,3);
 assert.deepEqual(f.root().movements[back].serialOrigins,['move:'+out]);
});

test('actual Worker projected poll bypasses all root reads for unchanged approved stock',async()=>{
 const f=fixture(),a=f.A,opts=f.options(f.admin);
 await a.approval.status();
 await a.warehouse('admin',{type:'article',mode:'create',articleId:'001',article:'001',name:'Box',location:'TEST',kind:'carton',warn:0,min:0,externalRef:''});
 const cache=createProductionSnapshotCache({...opts,getRole:()=> 'admin',readGate:a.readGate,read:androidWarehouseSnapshotClient({perform:a.warehouse})});
 const first=await cache.read('admin');assert.equal(first.cartons[0].stock,0);
 const rootBefore=f.dbCalls.filter(c=>c.path==='warehouseV6'&&c.method==='GET').length;
 for(let n=0;n<10;n++){await a.approval.status();await cache.read('admin');}
 assert.equal(f.dbCalls.filter(c=>c.path==='warehouseV6'&&c.method==='GET').length,rootBefore);
 const id=randomUUID();await a.warehouse('admin',{type:'opening',articleId:'001',qty:2,operationId:id},'opening-'+id);
 assert.equal((await cache.read('admin')).cartons[0].stock,2);
 await a.users.update({uid:'staff',role:'customer',expectedRole:'employee',expectedActive:true});
 const before=f.dbCalls.filter(c=>c.path==='warehouseV6'&&c.method==='GET').length;
 await cache.read('admin');assert.equal(f.dbCalls.filter(c=>c.path==='warehouseV6'&&c.method==='GET').length,before);
});
