import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
import {createHash,generateKeyPairSync,randomUUID,sign,webcrypto} from 'node:crypto';
import * as articles from '../overrides/src/articles.mjs';
import {createRestTrackRepository} from './worker-firebase.mjs';
import {createStagedWarehouseService} from './browser-warehouse-service.mjs';
import {createApprovalHttpHandler} from './device-approval-http.mjs';
import {deviceEnrollmentKey} from './device-approval-service.mjs';
import {androidWarehouseMovementClient,androidWarehouseOpeningClient,androidWarehouseSnapshotClient,androidWarehouseArchiveClient,warehouseStagingEndpoint} from '../android-track/warehouse-sync.mjs';
import {injectAndroidHtml} from '../android-track/inject.mjs';

const projectId='demo-zerostock-warehouse';
const uid='staff';
const encode=bytes=>Buffer.from(bytes).toString('base64url');
const original=readFileSync(new URL('../overrides/src/offline-core.js',import.meta.url),'utf8').replace(/^import[^\n]*\n/gm,'');
function local(t){
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  let failAck=false;
  const sqlite={async createConnection(){},async open(){},async execute({statements}){db.exec(statements);},
    async run({statement,values=[]}){
      if(failAck&&statement.includes("UPDATE movements SET server_id="))throw Error('Local DB unavailable during acknowledgement');
      const r=db.prepare(statement).run(...values);return {changes:{changes:Number(r.changes),lastId:Number(r.lastInsertRowid)}};
    },
    async query({statement,values=[]}){return {values:db.prepare(statement).all(...values)};},
    async beginTransaction(){db.exec('BEGIN');},async commitTransaction(){db.exec('COMMIT');},async rollbackTransaction(){db.exec('ROLLBACK');}};
  return {crashAck:v=>{failAck=v;},load:()=>{
    const ctx=createContext({console,window:{},crypto:{randomUUID},Capacitor:{isNativePlatform:()=>true},CapacitorSQLite:sqlite,...articles});
    runInContext(original,ctx);
    return ctx.window.ZeroStockOffline;
  }};
}
function fixture(t){
  const pair=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),pub=pair.publicKey.export({type:'spki',format:'der'});
  const deviceId=createHash('sha256').update(pub).digest('base64url');
  const key=deviceEnrollmentKey(uid,deviceId);
  let root={users:{[uid]:{active:true,role:'employee',name:'Testteam'}},
    cartons:{X:{id:'X',article:'001',name:'Karton',stock:9,kind:'carton'},
      C:articles.assignContainerUnits({id:'C',article:'400',name:'Container',stock:1,kind:'container'},['0003'],1)},
    containerTrack:{pilotDevices:{[key]:{uid,publicKey:encode(pub),active:true}}}};
  let version=0,loss=false,user={uid,getIdToken:async()=>uid+'-token'},connected=true;
  const verifyIdToken=async token=>{assert.equal(token,uid+'-token');return {uid};};
  const repository=createRestTrackRepository(async(path,opts)=>{
    assert.equal(path,'');
    if(opts.method==='GET')return Response.json(root,{headers:{etag:String(version)}});
    if(opts.headers['If-Match']!==String(version))return new Response(null,{status:412});
    version++;root=JSON.parse(opts.body);return new Response(null,{status:200});
  },{accessPilot:true});
  const create=platform=>createStagedWarehouseService({projectId,verifyIdToken,repository,platform});
  const service=create('android');
  const handle=createApprovalHttpHandler({pathname:'/warehouse-staging',allowedOrigins:['https://localhost'],execute:service});
  const request=async(url,init)=>{
    assert.equal(url,warehouseStagingEndpoint);
    assert.equal(init.redirect,'error');
    if(!connected)throw Error('NETWORK_OFFLINE');
    const res=await handle(new Request(url,{...init,headers:{...init.headers,Origin:'https://localhost'}}));
    if(loss&&JSON.parse(JSON.parse(init.body).message).action==='commit'){loss=false;throw Error('NETWORK_RESPONSE_LOST');}
    return res;
  };
  const config={projectId,getUser:()=>user,getDevice:async()=>({deviceId}),
    sign:async s=>encode(sign('sha256',Buffer.from(s),pair.privateKey)),request};
  const client=androidWarehouseMovementClient(config);
  return {client,opening:androidWarehouseOpeningClient(config),snapshot:androidWarehouseSnapshotClient(config),archive:androidWarehouseArchiveClient(config),
    db:local(t),root:()=>root,lose:()=>{loss=true;},net:v=>{connected=v;},
    makeAdmin:()=>{root.users[uid].role='admin';version++;},
    signOut:()=>{user=null;},revoke:()=>{root.containerTrack.pilotDevices[key].active=false;version++;},
    wrongPlatform:async movement=>create('browser')({idToken:uid+'-token',message:JSON.stringify({action:'prepare',browserId:deviceId,body:JSON.stringify(movement)})})};
}
test('an offline carton movement survives a lost response and SQLite acknowledgement, counting once',async t=>{
  const f=fixture(t);let queue=f.db.load();await queue.cacheCartons(Object.values(f.root().cartons));
  f.net(false);
  const move=await queue.recordMovement({cartonId:'X',type:'out',qty:2,userId:uid});
  assert.equal((await queue.getCartons()).find(a=>a.id==='X').stock,7);
  await assert.rejects(f.client((await queue.getSyncBatch(20,uid))[0]),/NETWORK_OFFLINE/);
  assert.equal(f.root().cartons.X.stock,9);
  f.net(true);
  await queue.markSyncing(move.id);
  f.lose();
  await assert.rejects(f.client(move),/NETWORK_RESPONSE_LOST/);
  assert.equal(f.root().cartons.X.stock,7);
  assert.equal(f.root().movements[move.id].stockAfter,7);
  await queue.cacheCartons(Object.values(f.root().cartons));
  assert.equal((await queue.getCartons()).find(a=>a.id==='X').stock,7,'listener must not apply queued debit twice');
  queue=f.db.load();
  const retry=(await queue.getSyncBatch(20,uid))[0];
  assert.equal(retry.id,move.id);
  const ack=await f.client(retry);
  f.db.crashAck(true);
  await assert.rejects(queue.markSynced(move.id,ack),/Local DB unavailable/);
  f.db.crashAck(false);
  queue=f.db.load();
  const second=(await queue.getSyncBatch(20,uid))[0];
  assert.equal(second.id,move.id);
  await queue.markSynced(move.id,await f.client(second));
  assert.equal((await queue.getSyncBatch(20,uid)).length,0);
  assert.equal((await queue.getMovements()).find(m=>m.id===move.id).serverId,move.id);
  assert.equal(f.root().cartons.X.stock,7);
  assert.equal(Object.keys(f.root().movements).length,1);
});
test('dependent offline serial movements preserve original identity and a revoked device cannot change stock',async t=>{
  const f=fixture(t),queue=f.db.load();await queue.cacheCartons(Object.values(f.root().cartons));
  const one=await queue.recordMovement({cartonId:'C',type:'out',qty:1,userId:uid,serialNumbers:['0003']});
  const two=await queue.recordMovement({cartonId:'C',type:'in',qty:1,userId:uid,serialNumbers:['0003']});
  assert.equal(two.serialOrigins[0],'move:'+one.id);
  await queue.markSynced(one.id,await f.client(one));
  await queue.markSynced(two.id,await f.client(two));
  assert.equal(f.root().cartons.C.stock,1);
  assert.deepEqual(f.root().movements[two.id].serialNumbers,['0003']);
  await assert.rejects(f.wrongPlatform({type:'list'}),{status:403});
  const next=await queue.recordMovement({cartonId:'C',type:'out',qty:1,userId:uid,serialNumbers:['0003']});
  f.revoke();
  await assert.rejects(f.client(next),{code:'WAREHOUSE_ACCESS_PENDING'});
  assert.equal(f.root().cartons.C.stock,1);
  f.signOut();
  await assert.rejects(f.client(next),{code:'AUTH_ACTOR_MISMATCH'});
});
test('a legacy stock marker without its journal is not silently applied again',async t=>{
  const f=fixture(t),queue=f.db.load();await queue.cacheCartons(Object.values(f.root().cartons));
  const m=await queue.recordMovement({cartonId:'X',type:'out',qty:2,userId:uid});
  f.root().cartons.X.stock=7;f.root().cartons.X._zsApplied={[m.id]:{stockAfter:7,appliedAt:1,userId:uid}};
  await assert.rejects(f.client(m),{code:'ID_COLLISION_OR_MOVEMENT_MISMATCH'});
  assert.equal(f.root().cartons.X.stock,7);
  assert.equal(f.root().movements,undefined);
});
test('only the Android staging shell substitutes the queue writer and bypasses old direct-write recovery',()=>{
  const html=readFileSync(new URL('../overrides/index.html',import.meta.url),'utf8');
  const normal=injectAndroidHtml(html), stage=injectAndroidHtml(html,{warehouseStaging:true});
  assert.match(normal,/const apply=\(\)=>applyMovementOnce\(move\)/);
  assert.doesNotMatch(normal,/window\.zeroStockWarehouseStaging/);
  assert.match(stage,/return window\.zeroStockWarehouseStaging\(move\)/);
  const sync=stage.slice(stage.indexOf('async function runSyncEngine'),stage.indexOf('async function renderSyncQueue'));
  assert.doesNotMatch(sync,/retryWebBookings|removeSyncedMovementMarker/);
});

test('preview returns 250 synthetic articles but refuses an oversized inventory rather than truncating it',async t=>{
  const f=fixture(t);
  function add(n){
    const id='D'+n;
    f.root().cartons[id]={id,article:String(n).padStart(4,'0'),name:'Zählprobe '+n,kind:'carton',stock:10};
  }
  for(let n=0;n<248;n++)add(n);
  const within=await f.snapshot(uid);
  assert.equal(within.cartons.length,250);
  add(248);
  await assert.rejects(f.snapshot(uid),{code:'WAREHOUSE_SYNC_RETRY'});
  assert.equal(Object.keys(f.root().cartons).length,251);
});

test('preview returns 2,000 serials for one article but refuses 2,001 rather than hiding serials',async t=>{
  const f=fixture(t);
  const serials=Array.from({length:2001},(_,i)=>String(i+1).padStart(5,'0'));
  const make=qty=>articles.assignContainerUnits({id:'C',article:'400',name:'Container',stock:qty,kind:'container'},serials.slice(0,qty),1);
  f.root().cartons.C=make(2000);
  assert.equal(Object.keys((await f.snapshot(uid)).cartons.find(row=>row.id==='C').containerUnits).length,2000);
  f.root().cartons.C=make(2001);
  await assert.rejects(f.snapshot(uid),{code:'WAREHOUSE_SYNC_RETRY'});
});

test('opening stock is not queued offline and a lost acknowledgement cannot double book',async t=>{
  const f=fixture(t);f.makeAdmin();
  f.root().cartons.C={id:'C',article:'400',name:'Container',stock:0,kind:'container'};
  const count={articleId:'C',operationId:randomUUID(),qty:1,serialNumbers:['0401']};
  f.net(false);
  await assert.rejects(f.opening(count,uid),/NETWORK_OFFLINE/);
  assert.equal(f.root().cartons.C.stock,0);
  f.net(true);f.lose();
  await assert.rejects(f.opening(count,uid),/NETWORK_RESPONSE_LOST/);
  assert.equal(f.root().cartons.C.stock,1);
  const again=await f.opening(count,uid);
  assert.equal(again.stockAfter,1);
  assert.equal(Object.keys(f.root().movements).length,1);
  assert.deepEqual(f.root().movements[again.serverId].serialNumbers,['0401']);
});

test('combined response size is bounded even when each article and serial count is individually allowed',async t=>{
  const f=fixture(t);
  const labels=Array.from({length:1000},(_,i)=>'X'.repeat(105)+String(i+1).padStart(8,'0'));
  const article=id=>articles.assignContainerUnits({id,article:id,name:'Langetiketten',stock:1000,kind:'container'},labels,1);
  f.root().cartons.C=article('C');
  const shown=Object.values((await f.snapshot(uid)).cartons.find(row=>row.id==='C').containerUnits);
  assert.equal(shown.length,1000);
  assert.equal(shown[0].number,labels[0]);
  f.root().cartons.D=article('D');
  await assert.rejects(f.snapshot(uid),{code:'WAREHOUSE_SYNC_RETRY'});
});


test('archive is admin-only, revision-bound, idempotent and preserves journal and article identity',async t=>{
  const f=fixture(t),r=f.root(),op={articleId:'X',expectedRevision:0,operationId:randomUUID()};
  await assert.rejects(f.archive(op,uid),{code:'WAREHOUSE_ACCESS_PENDING'});
  f.makeAdmin();
  await assert.rejects(f.archive(op,uid),{code:'WAREHOUSE_ARCHIVE_BLOCKED'});
  f.root().cartons.X.stock=0;f.root().cartons.X.catalogRevision=1;
  await assert.rejects(f.archive(op,uid),{code:'WAREHOUSE_ARTICLE_CONFLICT'});
  op.expectedRevision=1;
  f.root().instructions={I:{id:'I',active:false,materials:[{cartonId:'X',qty:1}]}};
  await assert.rejects(f.archive(op,uid),{code:'WAREHOUSE_ARCHIVE_BLOCKED'});
  delete f.root().instructions;
  f.root().movements={history:{id:'history',cartonId:'X',qty:9,type:'out',stockAfter:0}};
  f.root().cartons.X._zsApplied={history:{stockAfter:0}};
  f.lose();await assert.rejects(f.archive(op,uid),/NETWORK_RESPONSE_LOST/);
  const reply=await f.archive(op,uid);
  assert.equal(reply.status,'article-archived');assert.equal(reply.catalogRevision,2);
  assert.equal(f.root().cartons.X.active,false);
  assert.equal(f.root().movements.history.qty,9);
  assert.ok(!(await f.snapshot(uid)).cartons.some(a=>a.id==='X'));
  await assert.rejects(f.archive({...op,operationId:randomUUID()},uid),{code:'CARTON_NOT_FOUND'});
  await assert.rejects(f.wrongPlatform({type:'archive',...op}),{status:400});
  f.revoke();await assert.rejects(f.archive(op,uid),{code:'WAREHOUSE_ACCESS_PENDING'});
});
test('archive rejects containers with serial lifecycle, unresolved markers or planned Track references',async t=>{
  const f=fixture(t);f.makeAdmin();
  const attempt=()=>f.archive({articleId:'C',operationId:randomUUID(),expectedRevision:0},uid);
  f.root().cartons.C.stock=0;await assert.rejects(attempt(),{code:'WAREHOUSE_ARCHIVE_BLOCKED'});
  delete f.root().cartons.C.containerUnits;delete f.root().cartons.C.serialStock;
  f.root().cartons.C._zsApplied={orphan:{stockAfter:0}};
  await assert.rejects(attempt(),{code:'WAREHOUSE_ARCHIVE_BLOCKED'});
  delete f.root().cartons.C._zsApplied;
  f.root().containerTrack.records={job1:{kind:'job',bodyJSON:JSON.stringify({containers:[{cartonId:'C'}]})}};
  await assert.rejects(attempt(),{code:'WAREHOUSE_ARCHIVE_BLOCKED'});
  assert.notEqual(f.root().cartons.C.active,false);
});
