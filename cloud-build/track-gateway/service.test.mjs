import {test} from 'node:test';
import {serverConfiguration} from './configuration.mjs';
import assert from 'node:assert/strict';
import {createTrackService} from './service.mjs';
import {requestHash,appPackage,checkAttestation} from './policy.mjs';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createHttpHandler} from './http.mjs';
const now=1800000000000;
const all={read:true,write:true,photos:true,export:true,import:true};
const certificate=Buffer.from('ea278794174af099e57faae01bc8c209a0fbc4fd95dfb3b702d8fa75a9436f8a','hex').toString('base64url');

function setup({repeat=false}={}){
  let state={grants:{a:{...all},b:{...all}}},turn=Promise.resolve(),sequence=0;
  const profiles={admin:{role:'admin'},a:{role:'employee'},b:{role:'employee'},customer:{role:'customer'},disabled:{role:'employee',active:false}};
  const repository={transact(work){
    const next=turn.then(()=>{const copy=structuredClone(state);let result=work(copy);if(repeat)result=work(copy);state=copy;return result;});
    turn=next.catch(()=>{});return next;
  }};
  const verdict=hash=>({requestDetails:{requestPackageName:appPackage,requestHash:hash,timestampMillis:String(now)},
    appIntegrity:{packageName:appPackage,appRecognitionVerdict:'PLAY_RECOGNIZED',certificateSha256Digest:[certificate]},
    deviceIntegrity:{deviceRecognitionVerdict:['MEETS_DEVICE_INTEGRITY']}});
  const execute=createTrackService({repository,now:()=>now,readProfile:async uid=>profiles[uid],
    verifyIdToken:async token=>{if(!token.startsWith('token:'))throw {status:401};return {uid:token.slice(6)};},
    decodeIntegrity:async token=>token==='browser'?{}:verdict(token)});
  function envelope(uid,action,input={},nonce='n-'+(++sequence)){
    const idToken='token:'+uid,message=JSON.stringify({action,input,nonce});
    return {idToken,message,integrityToken:requestHash(uid,idToken,message)};
  }
  return {profiles,execute,envelope,call:(uid,action,input)=>execute(envelope(uid,action,input)),state:()=>state};
}
const order=(kt='KT0007',eventId=crypto.randomUUID())=>({eventId,kind:'order',id:kt,kt,baseRevision:0,at:1,body:{kt}});
const job=(overrides={})=>({eventId:crypto.randomUUID(),kind:'job',id:'job-1',kt:'KT0007',baseRevision:0,at:1,
  body:{kt:'KT0007',jobId:'job-1',reference:'ORDER0001',mode:'return',containers:[{number:'0003',photos:{}}]},...overrides});

test('per-request Android proof, identity binding, freshness and replay are enforced',async()=>{
  const t=setup(),request=t.envelope('a','authorize');
  assert.equal((await t.execute(request)).uid,'a');
  await assert.rejects(t.execute(request),{status:409});
  await assert.rejects(t.execute({...t.envelope('a','authorize'),integrityToken:'browser'}),{status:403});
  await assert.rejects(t.execute({...t.envelope('a','authorize'),idToken:'token:b'}),{status:403});
  for(const uid of ['customer','disabled','missing'])await assert.rejects(t.call(uid,'authorize'),{status:403});
});
test('parallel KT creation by two employees converges and keeps leading zeros',async()=>{
  const t=setup();
  const results=await Promise.all([t.call('a','sync',order()),t.call('b','sync',order())]);
  assert.deepEqual(results,[{revision:1},{revision:1}]);
  assert.equal(Object.keys(t.state().records).length,1);
  assert.equal((await t.call('a','list')).records[0].body.kt,'KT0007');
});
test('replayed event acknowledges lost response and rejects altered content',async()=>{
  const t=setup(),event=order();
  await t.call('a','sync',event);
  await t.call('a','sync',event);
  assert.equal(Object.keys(t.state().events).length,1);
  await assert.rejects(t.call('a','sync',{...event,at:2}),{status:409});
});
test('concurrent job edits preserve one winner and reject stale versions',async()=>{
  const t=setup();await t.call('a','sync',order());await t.call('a','sync',job());
  const update=(ref)=>job({eventId:crypto.randomUUID(),baseRevision:1,body:{...job().body,reference:ref}});
  const results=await Promise.allSettled([t.call('a','sync',update('first')),t.call('b','sync',update('second'))]);
  assert.equal(results.filter(v=>v.status==='fulfilled').length,1);
  assert.equal(results.find(v=>v.status==='rejected').reason.status,409);
  const record=(await t.call('b','list')).records.find(r=>r.kind==='job');
  assert.equal(record.revision,2);
});
test('only administrators can grant employee features and revocation takes effect immediately',async()=>{
  const t=setup(),none={read:false,write:false,photos:false,export:false,import:false};
  await assert.rejects(t.call('a','setGrants',{uid:'a',permissions:all}),{status:403});
  await assert.rejects(t.call('admin','setGrants',{uid:'admin',permissions:all}),{status:403});
  await t.call('admin','setGrants',{uid:'a',permissions:none});
  await assert.rejects(t.call('a','list'),{status:403});
  await t.call('admin','setGrants',{uid:'a',permissions:{...all,write:false}});
  await assert.rejects(t.call('a','sync',order()),{status:403});
  assert((await t.call('a','authorize')).permissions.read);
  t.profiles.a.role='customer';
  await assert.rejects(t.call('a','authorize'),{status:403});
});
test('photos have their own server-side grant and device paths stay private',async()=>{
  const t=setup();await t.call('a','sync',order());
  const photoJob=job();
  photoJob.body.containers[0].photos={content:{path:'container-track/a/photos/'+'a'.repeat(64)+'.jpg',type:'image/jpeg'}};
  await t.call('a','sync',photoJob);
  const body=(await t.call('a','list')).records.find(r=>r.kind==='job').body;
  assert.equal(body.containers[0].photos.content.path,undefined);
  assert.equal(body.containers[0].photos.content.contentHash,'a'.repeat(64));
  await t.call('admin','setGrants',{uid:'b',permissions:{...all,photos:false}});
  const redacted=(await t.call('b','list')).records.find(r=>r.kind==='job').body;
  assert.equal(redacted.containers[0].photos,undefined);
  await assert.rejects(t.call('b','sync',{...photoJob,eventId:crypto.randomUUID(),baseRevision:1}),{status:403});
});
test('import-only employees can sync imported roots and jobs without regular write permission',async()=>{
  const t=setup();
  await t.call('admin','setGrants',{uid:'a',permissions:{...all,write:false}});
  await t.call('a','sync',order('KT0007','import-'+crypto.randomUUID()));
  await t.call('a','sync',job({eventId:'import-'+crypto.randomUUID()}));
  await assert.rejects(t.call('a','sync',job({id:'job-2',body:{...job().body,jobId:'job-2'}})),{status:403});
});
test('listing pages includes all records and can skip an exhausted collection',async()=>{
  const t=setup();
  for(let i=0;i<105;i++)await t.call('a','sync',order('KT'+String(i).padStart(4,'0')));
  const first=await t.call('a','list');
  assert.equal(first.records.length,100);
  const second=await t.call('a','list',{recordsAfter:first.recordsAfter,eventsAfter:false});
  assert.equal(second.records.length,5);assert.equal(second.events.length,0);
  assert.equal(second.recordsAfter,null);
});
test('HTTP handler denies web requests without attestation and omits private errors',async t=>{
  const fixture=setup(),server=createServer(createHttpHandler(fixture.execute));
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>server.close());
  const url='http://127.0.0.1:'+server.address().port;
  const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer token:a','Origin':'https://example.com'},
    body:JSON.stringify({...fixture.envelope('a','list'),integrityToken:'browser'})});
  assert.equal(response.status,403);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'),null);
  assert.deepEqual(await response.json(),{error:'rejected'});
});

test('expired proofs, wrong signing certificates and non-genuine devices are rejected',()=>{
  const good={requestDetails:{requestPackageName:appPackage,requestHash:'hash',timestampMillis:String(now)},
    appIntegrity:{packageName:appPackage,appRecognitionVerdict:'PLAY_RECOGNIZED',certificateSha256Digest:[certificate]},
    deviceIntegrity:{deviceRecognitionVerdict:['MEETS_DEVICE_INTEGRITY']}};
  for(const change of [
    proof=>proof.requestDetails.timestampMillis=String(now-121000),
    proof=>proof.appIntegrity.certificateSha256Digest=['other'],
    proof=>proof.deviceIntegrity.deviceRecognitionVerdict=[],
    proof=>proof.appIntegrity.appRecognitionVerdict='UNRECOGNIZED_VERSION'
  ]){
    const proof=structuredClone(good);change(proof);
    assert.throws(()=>checkAttestation(proof,'hash',now),{status:403});
  }
});

test('Firebase internal callback retries stay idempotent while a new HTTP replay is denied',async()=>{
  const t=setup({repeat:true}),request=t.envelope('a','sync',order());
  assert.deepEqual(await t.execute(request),{revision:1});
  assert.equal(Object.keys(t.state().events).length,1);
  await assert.rejects(t.execute(request),{status:409});
});

test('server configuration supports the existing European database and rejects credential-bearing URLs',()=>{
  const base={TRACK_PROJECT_ID:'zerostock-c5f5f',TRACK_DATABASE_URL:'https://zerostock-c5f5f-default-rtdb.europe-west1.firebasedatabase.app'};
  assert.equal(serverConfiguration(base).databaseURL,base.TRACK_DATABASE_URL+'/');
  for(const url of ['http://example.com','https://user:secret@test.firebaseio.com','https://test.firebaseio.com?token=value','https://test.firebaseio.com.evil.invalid']){
    assert.throws(()=>serverConfiguration({...base,TRACK_DATABASE_URL:url}));
  }
  assert.throws(()=>serverConfiguration({...base,FIREBASE_DATABASE_EMULATOR_HOST:'127.0.0.1:9000'}));
});

test('pilot date corrections are atomic, journalled, protect both dates and do not change booking identity',async()=>{
  const t=setup();await t.call('a','sync',order());
  const make=(id,date,createdAt=123)=>job({id,body:{kt:'KT0007',jobId:id,operationDate:date,
    createdAt,reference:'TEST-R01',mode:'return',containers:[{number:'00235',cartonId:'A',photos:{}}]}});
  const original=make('original','2026-12-04'), conflicting=make('conflict','2026-12-03');
  await t.call('a','sync',original);
  await t.call('b','sync',conflicting);
  const correct={id:'original',date:'2026-12-03',baseRevision:1,eventId:'correct-1'};
  await assert.rejects(t.call('a','correctJobDate',correct),{status:409});
  const allowed={...correct,date:'2026-12-05',eventId:'correct-2'};
  await t.call('admin','setGrants',{uid:'b',permissions:{...all,write:false}});
  await assert.rejects(t.call('b','correctJobDate',allowed),{status:403});
  assert.deepEqual(await t.call('a','correctJobDate',allowed),{revision:2});
  assert.deepEqual(await t.call('a','correctJobDate',allowed),{revision:2});
  const read=await t.call('a','list'), actual=read.records.find(x=>x.id==='original');
  assert.equal(actual.body.createdAt,original.body.createdAt);
  assert.equal(actual.body.jobId,original.id);
  assert.deepEqual(actual.body.containers,original.body.containers);
  assert.equal(actual.body.operationDate,'2026-12-05');
  assert.equal(read.events.filter(x=>x.dateCorrection).length,1);
  assert.deepEqual(read.events.find(x=>x.dateCorrection).dateCorrection,{from:'2026-12-04',to:'2026-12-05',at:now,actorUid:'a'});
  for(const date of ['2026-12-04','2026-12-05'])await assert.rejects(t.call('a','sync',make('duplicate-'+date,date)),{status:409});
  const stale={...actual.body,operationDate:'2026-12-06'};
  await assert.rejects(t.call('a','sync',{...original,body:stale,baseRevision:2,eventId:'avoid-date-action'}),{status:409});
  assert.equal((await t.call('a','authorize')).features.dateCorrection,true);
});

test('free orders sync only to aware clients while existing KT keys remain unchanged',async()=>{
  const t=setup(), id='ORD-AB/005';
  assert.equal((await t.call('a','authorize')).features.freeOrder,true);
  await t.call('a','sync',order());
  assert.deepEqual(await t.call('a','sync',order(id)),{revision:1});
  const freeJob=job({kt:id});
  freeJob.body.kt=id;
  await t.call('a','sync',freeJob);
  const old=await t.call('b','list');
  assert.deepEqual(old.records.map(r=>r.kt),['KT0007']);
  assert(old.events.every(e=>e.kt==='KT0007'));
  const current=await t.call('b','list',{freeOrder:true});
  assert.equal(current.records.find(r=>r.kind==='job').body.kt,id);
  assert(current.records.some(r=>r.kt==='KT0007'));
  await assert.rejects(t.call('a','sync',order('ord-ab/005')),{status:400});
  await assert.rejects(t.call('a','sync',order('BAD\nORDER')),{status:400});
});
