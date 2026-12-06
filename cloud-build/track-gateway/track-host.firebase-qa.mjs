import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {createHash,generateKeyPairSync,sign,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {rehearsalProjectId as projectId,rehearsalTrackEndpoint as endpoint} from '../android-track/warehouse-rehearsal.mjs';
import {createTrackOperations} from '../android-track/track-operations.mjs';
import {createTrackStore} from '../android-track/store.mjs';
import {androidTrackWarehouseBookingClient,warehouseStagingEndpoint} from '../android-track/warehouse-sync.mjs';
import {createRehearsalDeviceVerifier,pilotEnrollmentId,createPilotDeviceVerifier} from './pilot-device.mjs';
import {createTrackService} from './service.mjs';
import {createStagedWarehouseService} from './browser-warehouse-service.mjs';
import {warehouseGatewayOnlyRules} from './warehouse-rules-policy.mjs';
import {createRestTrackRepository} from './worker-firebase.mjs';
import {createApprovalHttpHandler} from './device-approval-http.mjs';
import {assignContainerUnits} from '../overrides/src/articles.mjs';

const verifyDevice=createRehearsalDeviceVerifier(projectId);
const authHost=process.env.FIREBASE_AUTH_EMULATOR_HOST,dbHost=process.env.FIREBASE_DATABASE_EMULATOR_HOST;
const digest=v=>createHash('sha256').update(v).digest('hex');
const origin='https://localhost';

function localSQLite(t){
  const raw=new DatabaseSync(':memory:');
  t.after(()=>raw.close());
  raw.exec(`CREATE TABLE track_records(uid TEXT,kind TEXT,id TEXT,kt TEXT,revision INTEGER,body TEXT,PRIMARY KEY(uid,kind,id));
    CREATE TABLE track_events(seq INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT,event_id TEXT,kind TEXT,record_id TEXT,kt TEXT,base_revision INTEGER,created_at INTEGER,state TEXT,body TEXT,UNIQUE(uid,event_id));`);
  return {query:async(q,p)=>raw.prepare(q).all(...p),run:async(q,p)=>raw.prepare(q).run(...p),
    begin:async()=>raw.exec('BEGIN'),commit:async()=>raw.exec('COMMIT'),rollback:async()=>raw.exec('ROLLBACK')};
}
const key=()=>{
  const pair=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),pub=pair.publicKey.export({type:'spki',format:'der'});
  return {deviceId:createHash('sha256').update(pub).digest('base64url'),publicKey:pub.toString('base64url'),
    sign:async message=>sign('sha256',Buffer.from(message),pair.privateKey).toString('base64url')};
};

test('production-like Android callbacks use one protected demo stock, never a pilot or direct writer',async t=>{
  assert.throws(()=>createRehearsalDeviceVerifier(projectId,{}),/Local warehouse/);
  assert.throws(()=>createPilotDeviceVerifier(projectId),/Pilot project/);
  const app=initializeApp({projectId,databaseURL:'https://'+projectId+'.firebaseio.com',
    credential:{getAccessToken:async()=>({access_token:'owner',expires_in:3600})}},'track-host-qa');
  t.after(()=>deleteApp(app));
  const auth=getAuth(app),authHeaders={Authorization:'Bearer owner','Content-Type':'application/json'};
  const rtdb=async(path,options)=>{
    const url=new URL('http://'+dbHost+'/'+path+'.json');
    url.searchParams.set('ns',projectId);
    if(options.exportFormat)url.searchParams.set('format','export');
    return fetch(url,{method:options.method,body:options.body,headers:{...authHeaders,...options.headers}});
  };
  const db={ref:path=>({
    async get(){const r=await rtdb(path,{method:'GET'});assert.equal(r.status,200);const value=await r.json();return {val:()=>value};},
    async set(value){const r=await rtdb(path,{method:'PUT',body:JSON.stringify(value)});assert.equal(r.status,200);}
  })};
  const rules=await readFile(new URL('../../docs/pilot-database.rules.json',import.meta.url),'utf8');
  const ruleResult=await fetch('http://'+dbHost+'/.settings/rules.json?ns='+projectId,{method:'PUT',
    headers:authHeaders,body:JSON.stringify(warehouseGatewayOnlyRules(JSON.parse(rules)))});
  assert.equal(ruleResult.status,200);
  // Reset only the guard-verified local demo namespace after earlier emulator tests.
  await db.ref('').set(null);
  const email=randomUUID()+'@example.invalid',password=randomUUID()+'Z9';
  const account=await auth.createUser({email,password});
  const login=await fetch('http://'+authHost+'/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})});
  assert.equal(login.status,200);
  const token=(await login.json()).idToken,{uid}=await auth.verifyIdToken(token,true);
  assert.equal(account.uid,uid);
  const profile={role:'admin',name:'Demo',active:true},first=key(),second=key();
  const cartons={CT:assignContainerUnits({id:'CT',kind:'container',article:'400',name:'TEST-400',location:'TEST',stock:1},['0400'],Date.now())};
  await db.ref('users/'+uid).set(profile);
  await db.ref('cartons/CT').set(cartons.CT);
  const enroll=async k=>db.ref('containerTrack/pilotDevices/'+pilotEnrollmentId(uid,k.deviceId)).set({uid,publicKey:k.publicKey,active:true});
  await enroll(first);
  const verifyIdToken=token=>auth.verifyIdToken(token,true);
  const execute=createTrackService({verifyDevice,verifyIdToken,readProfile:async id=>(await db.ref('users/'+id).get()).val(),
    repository:createRestTrackRepository(rtdb)});
  const warehouse=createApprovalHttpHandler({pathname:'/warehouse-staging',allowedOrigins:[origin],
    execute:createStagedWarehouseService({projectId,platform:'android',verifyIdToken,repository:createRestTrackRepository(rtdb,{accessPilot:true})})});
  function device(k){
    const request=async(action,input={})=>{
      const message=JSON.stringify({action,input,issuedAt:Date.now(),nonce:randomUUID()});
      const signature=await k.sign(JSON.stringify(['zerostock.track.pilot.v1',projectId,uid,token,message]));
      return execute({idToken:token,message,integrityToken:JSON.stringify([k.deviceId,signature])});
    };
    const getUser=()=>({uid,getIdToken:async()=>token});
    const stageTrackBooking=androidTrackWarehouseBookingClient({projectId,getUser,getDevice:async()=>k,sign:k.sign,request:(url,options)=>{
      assert.equal(url,warehouseStagingEndpoint);
      return warehouse(new Request(url,{...options,headers:{...options.headers,Origin:origin}}));
    }});
    const gateway={request,sync:input=>request('sync',input),list:()=>request('list',{freeOrder:true})};
    const s={uid,grant:null,can:name=>s.grant?.permissions[name]===true,
      approve:async name=>{s.grant=await request('authorize');assert(s.can(name));}};
    s.store=createTrackStore({uid,can:s.can,isCurrent:()=>true,gateway,database:localSQLite(t),localDetails:true});
    const config={endpoint,warehouseStaging:true,warehouseStageProjectId:projectId};
    const bad=()=>assert.fail('must never fall back to a direct or pilot write');
    const shell={bookDelivery:bad,bookReturn:bad,state:()=>({connected:true,cartons:Object.values(cartons)})};
    const ops=createTrackOperations({config,shell,session:s,gateway,stageTrackBooking,isOnline:()=>true});
    assert.deepEqual(Object.keys(createTrackOperations({config:{...config,endpoint:'https://example.invalid/track'},shell,
      session:s,gateway,stageTrackBooking,isOnline:()=>true})),[]);
    assert.deepEqual(Object.keys(createTrackOperations({config,shell,session:s,gateway,isOnline:()=>true})),[]);
    return {s,ops,request};
  }
  const a=device(first),b=device(second);
  await a.s.approve('write');
  await assert.rejects(b.s.approve('read'),{status:403});
  await enroll(second);
  await b.s.approve('read');
  const kt='KT0007',date='2026-12-06',createdAt=Date.now()-100,hash='a'.repeat(64),photoPath='container-track/'+uid+'/photos/'+hash+'.jpg';
  const job=(mode,number)=>({kt,jobId:randomUUID(),mode,reference:'Test',operationDate:date,createdAt,
    containers:[{type:'400',number,cartonId:'CT',...(mode==='return'?{completedAt:createdAt+20,photos:{content:{path:photoPath}}}:{})}]});
  const delivery=await a.s.store.saveJob(kt,job('delivery','0400'),{expectedRevision:0});
  await a.s.store.sync();
  assert.equal((await db.ref('cartons/CT/stock').get()).val(),1);
  await a.ops.bookDelivery(delivery,0);
  await a.ops.bookDelivery(delivery,0);
  assert.equal((await db.ref('cartons/CT/stock').get()).val(),0);
  await b.s.store.sync();
  assert.equal((await b.s.store.getJob(delivery.jobId)).containers[0].number,'0400');
  const ret=await b.s.store.saveJob(kt,job('return','0401'),{expectedRevision:0});
  await b.ops.bookReturn(ret,0);
  await b.ops.bookReturn(ret,0);
  assert.equal((await db.ref('cartons/CT/stock').get()).val(),1);
  await a.s.store.sync();
  const observed=await a.s.store.getJob(ret.jobId);
  assert.equal(observed.containers[0].number,'0401');
  assert.equal(observed.containers[0].photos?.content?.path,undefined);
  assert.equal((await b.s.store.getJob(ret.jobId)).containers[0].photos.content.path,photoPath);
  assert.equal(a.ops.canCorrectDate(),true);
  const revised=await a.ops.correctDate(observed,'2026-12-07');
  assert.equal(revised.operationDate,'2026-12-07');
  await b.s.store.sync();
  assert.equal((await b.s.store.getJob(ret.jobId)).operationDate,'2026-12-07');
  const moves=(await db.ref('movements').get()).val();
  assert.deepEqual(Object.values(moves).map(m=>[m.type,m.serialNumbers[0]]).sort(),[['in','0401'],['out','0400']]);
  assert(!JSON.stringify((await db.ref('containerTrack/records/job:'+digest(ret.jobId)).get()).val()).includes(photoPath));
  assert.equal((await db.ref('cartons/CT/stock').get()).val(),1);
  const direct=await fetch('http://'+dbHost+'/cartons/CT/stock.json?ns='+projectId+'&auth='+encodeURIComponent(token),{
    method:'PUT',headers:{'Content-Type':'application/json'},body:'999'});
  assert([401,403].includes(direct.status));
  await db.ref('containerTrack/pilotDevices/'+pilotEnrollmentId(uid,second.deviceId)+'/active').set(false);
  await assert.rejects(b.s.approve('write'),{status:403});
});
