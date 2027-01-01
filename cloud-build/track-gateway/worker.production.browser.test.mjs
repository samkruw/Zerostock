import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,randomUUID,sign} from 'node:crypto';
import {createProductionWorker} from './worker.production.mjs';
import {productionDatabaseURL,productionProjectId as project,productionWorkerOrigin as origin} from './production-target.mjs';
import {createRestTrackRepository} from './worker-firebase.mjs';
import {approvalProofPayload,deviceEnrollmentKey} from './device-approval-service.mjs';
import {bookingProofBytes,androidBookingProofBytes} from './browser-booking-policy.mjs';
const locked={TRACK_PROJECT_ID:project,TRACK_DATABASE_URL:productionDatabaseURL,ZS_WORKER_ORIGIN:origin,ZS_ANDROID_ACCESS:'locked'};
const android='https://localhost';
function identity(uid,platform){
  const pair=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  const key=pair.publicKey.export({type:'spki',format:'der'}),deviceId=createHash('sha256').update(key).digest('base64url');
  const publicKey=key.toString('base64url');
  return {uid,platform,deviceId,publicKey,sign:body=>sign('sha256',Buffer.from(body),platform==='browser'?{key:pair.privateKey,dsaEncoding:'ieee-p1363'}:pair.privateKey).toString('base64url')};
}
function fixture(){
  const staff=identity('staff','browser'),admin=identity('admin','android'),customer=identity('customer','browser');
  const key=deviceEnrollmentKey(admin.uid,admin.deviceId);
  let state={users:{admin:{active:true,role:'admin'},staff:{active:true,role:'employee'},customer:{active:true,role:'customer'}},
    cartons:{T:{id:'T',article:'400',kind:'container',name:'Testcontainer',stock:0}},
    containerTrack:{pilotDevices:{[key]:{uid:admin.uid,active:true,publicKey:admin.publicKey}}}},version=1,writes=0,initializations=0;
  const repository=createRestTrackRepository(async(path,opts)=>{
    assert.equal(path,'warehouseV6');
    if(opts.method==='GET')return Response.json(state,{headers:{etag:String(version)}});
    if(opts.headers['If-Match']!==String(version))return new Response(null,{status:412});
    state=JSON.parse(opts.body);version++;writes++;return new Response(null,{status:200});
  },{accessPilot:true,productionState:true});
  const worker=createProductionWorker({createFirebase:()=>{initializations++;return {projectId:project,approvalRepository:repository,verifyIdToken:async uid=>{if(!['admin','staff','customer'].includes(uid))throw Object.assign(Error(),{status:401});return {uid};}};}});
  const enabled={...locked,ZS_ANDROID_ACCESS:'enabled',ZS_BROWSER_ACCESS:'enabled'};
  function req(path,actor,message,signature,from=actor.platform==='browser'?origin:android,env=enabled){
    return worker.fetch(new Request(origin+path,{method:'POST',headers:{Origin:from,'Content-Type':'application/json',Authorization:'Bearer '+actor.uid},body:JSON.stringify({message,signature})}),env);
  }
  function approval(actor,action,input={},from,env){
    const message=JSON.stringify({action,input,deviceId:actor.deviceId,nonce:randomUUID(),issuedAt:Date.now()});
    return req('/device-approvals',actor,message,actor.sign(approvalProofPayload(project,actor.uid,actor.uid,message)),from,env);
  }
  function prepare(actor,body,from,env){return req(actor.platform==='browser'?'/browser-warehouse':'/warehouse',actor,JSON.stringify({action:'prepare',body,browserId:actor.deviceId}),undefined,from,env);}
  function commit(actor,body,challenge,from,env){return req(actor.platform==='browser'?'/browser-warehouse':'/warehouse',actor,JSON.stringify({action:'commit',body,browserId:actor.deviceId,challengeId:challenge.challengeId}),actor.sign(actor.platform==='browser'?bookingProofBytes(challenge):androidBookingProofBytes(challenge,actor.uid)),from,env);}
  async function book(actor,body){const p=await prepare(actor,body);assert.equal(p.status,200);const c=await commit(actor,body,await p.json());assert.equal(c.status,200);return c.json();}
  return {worker,staff,admin,customer,approval,prepare,commit,book,req,enabled,get:()=>({state,writes,initializations})};
}
test('browser route is unavailable by default and an independent browser flag cannot unlock Android',async()=>{
  const f=fixture();
  const list=JSON.stringify({type:'list'});
  assert.equal((await f.prepare(f.staff,list,origin,locked)).status,503);
  assert.equal((await f.prepare(f.staff,list,origin,{...locked,ZS_BROWSER_ACCESS:'enabled'})).status,503);
  assert.equal((await f.prepare(f.staff,list,origin,{...locked,ZS_ANDROID_ACCESS:'enabled'})).status,503);
  assert.equal((await f.approval(f.staff,'status',{publicKey:f.staff.publicKey},origin,{...locked,ZS_ANDROID_ACCESS:'enabled'})).status,403);
  assert.equal(f.get().initializations,0);
});
test('same-origin enrolled browser shares the Android warehouse and cannot administer devices',async()=>{
  const f=fixture(),{staff,admin}=f;
  const list=JSON.stringify({type:'list'});
  assert.equal((await f.prepare(staff,list)).status,403);
  const status=await f.approval(staff,'status',{publicKey:staff.publicKey});
  assert.equal(status.status,200);assert.equal((await status.json()).status,'not-requested');
  const pending=await f.approval(staff,'request',{platform:'browser',label:'Testbrowser',publicKey:staff.publicKey});
  assert.equal(pending.status,200);assert.equal((await pending.json()).status,'pending');
  const viewed=await f.approval(admin,'list');assert.equal(viewed.status,200);
  const {requests}=await viewed.json();assert.equal(requests.length,1);
  assert.equal((await f.approval(admin,'approve',{requestId:requests[0].requestId})).status,200);
  assert.equal((await f.approval(staff,'list')).status,403);
  assert.equal((await f.prepare(staff,list,'https://example.invalid')).status,403);
  assert.equal((await f.prepare(staff,list,android)).status,403);
  assert.equal((await f.req('/warehouse',staff,'{}',undefined)).status,403);
  assert.equal((await f.req('/track',staff,'{}',undefined)).status,403);
  assert.equal((await f.book(staff,list)).articles[0].stock,0);
  const movement=JSON.stringify({type:'in',articleId:'T',operationId:randomUUID(),qty:1,serialNumbers:['0401']});
  assert.equal((await f.book(staff,movement)).status,'booked');
  assert.equal((await f.book(staff,movement)).status,'duplicate');
  assert.equal((await f.book(admin,JSON.stringify({type:'snapshot'}))).cartons[0].stock,1);
  const full=await f.book(staff,JSON.stringify({type:'snapshot'}));
  assert.equal(full.cartons[0].stock,1);assert.equal(Object.values(full.cartons[0].containerUnits)[0].number,'0401');
  assert.equal(full.movements.length,1);assert.ok(Array.isArray(full.instructions));
  assert.equal((await f.prepare(staff,JSON.stringify({type:'article',mode:'create',articleId:'other'}))).status,400);

  const body=JSON.stringify({type:'out',articleId:'T',operationId:randomUUID(),qty:1,serialNumbers:['0401']});
  const c=await f.prepare(staff,body);assert.equal(c.status,200);const issued=await c.json();
  assert.equal((await f.approval(admin,'revoke',{id:deviceEnrollmentKey(staff.uid,staff.deviceId)})).status,200);
  assert.equal((await f.commit(staff,body,issued)).status,403);
  assert.equal((await f.prepare(staff,list)).status,403);
  assert.equal(f.get().state.cartons.T.stock,1);
});

test('browser customers get only approved aggregate planning under both production gates',async()=>{
 const f=fixture(),c=f.customer,a=f.admin;
 const plan=()=>f.approval(c,'customer.plan');
 assert.equal((await plan()).status,403);
 assert.equal((await f.approval(c,'status',{publicKey:c.publicKey})).status,200);
 assert.equal((await f.approval(c,'request',{platform:'browser',label:'Kunde',publicKey:c.publicKey})).status,200);
 const list=await (await f.approval(a,'list')).json();
 assert.equal((await f.approval(a,'approve',{requestId:list.requests[0].requestId})).status,200);
 assert.deepEqual(await (await f.approval(c,'status')).json(),{status:'approved',role:'customer'});
 const projected=await (await plan()).json();assert.deepEqual(projected.instructions,[]);assert.match(projected.warehouseVersion,/^[a-f0-9-]{36}$/);
 assert.equal((await f.prepare(c,'{"type":"list"}')).status,403);
 assert.equal((await f.prepare(c,'{"type":"snapshot"}')).status,403);
 assert.equal((await f.approval(c,'list')).status,403);
 assert.equal((await f.approval(c,'customer.plan',{},origin,{...f.enabled,ZS_BROWSER_ACCESS:'locked'})).status,403);
 assert.equal((await f.approval(a,'revoke',{id:deviceEnrollmentKey(c.uid,c.deviceId)})).status,200);
 assert.equal((await plan()).status,403);
});
test('approved browser admin can manage catalogue only; employee and wrong revision cannot alter it',async()=>{
 const f=fixture(),b=f.staff,a=f.admin;
 const pending=await (await f.approval(b,'request',{platform:'browser',label:'Büro',publicKey:b.publicKey})).json();
 assert.equal(pending.status,'pending');await f.approval(a,'approve',{requestId:(await (await f.approval(a,'list')).json()).requests[0].requestId});
 const create={type:'article',mode:'create',articleId:'001',article:'001',name:'Box',location:'TEST',kind:'carton',warn:2,min:1,externalRef:''};
 assert.equal((await f.prepare(b,JSON.stringify(create))).status,403);
 await f.approval(a,'users.update',{uid:'staff',role:'admin',expectedRole:'employee',expectedActive:true});
 let result=await f.book(b,JSON.stringify(create));assert.equal(result.status,'article-saved');
 const config={type:'instruction',mode:'create',id:'Packing',name:'Packing',description:'Demo',version:'1',active:true,kind:'packing',materials:[{cartonId:'001',qty:2}]};
 assert.equal((await f.book(b,JSON.stringify(config))).status,'instruction-saved');
 assert.equal((await f.book(b,JSON.stringify({...create,mode:'edit',expectedRevision:0,name:'Changed'}))).status,'article-conflict');
 assert.equal((await f.book(b,JSON.stringify({...create,mode:'edit',expectedRevision:1,name:'Changed'}))).status,'article-saved');
 const archive={type:'archive',articleId:'001',operationId:randomUUID(),expectedRevision:2};
 assert.equal((await f.book(b,JSON.stringify(archive))).status,'archive-blocked');
 await f.book(b,JSON.stringify({...create,articleId:'002',article:'002'}));
 const safeArchive={type:'archive',articleId:'002',operationId:randomUUID(),expectedRevision:1};
 assert.equal((await f.book(b,JSON.stringify(safeArchive))).status,'article-archived');
 assert.equal((await f.book(b,JSON.stringify(safeArchive))).status,'article-archived');
 assert.equal((await f.prepare(b,JSON.stringify({type:'opening',articleId:'001',operationId:randomUUID(),qty:1}))).status,400);
 assert.equal((await f.approval(b,'list')).status,403);
});
