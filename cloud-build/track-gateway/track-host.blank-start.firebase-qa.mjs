import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {webcrypto,createHash,generateKeyPairSync,sign,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {Readable} from 'node:stream';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {rehearsalProjectId as projectId,rehearsalTrackEndpoint as endpoint,rehearsalApprovalEndpoint} from '../android-track/warehouse-rehearsal.mjs';
import {createAndroidApprovalClient} from '../android-track/pilot-approval-client.mjs';
import {createApprovalClient} from '../device-access/approval-client.mjs';
import {createDeviceApprovalService} from './device-approval-service.mjs';
import {calculateConfiguration} from '../overrides/src/articles.mjs';
import {createTrackOperations} from '../android-track/track-operations.mjs';
import {createTrackStore} from '../android-track/store.mjs';
import {androidTrackWarehouseBookingClient,androidWarehouseArticleClient,androidWarehouseSnapshotClient,androidWarehouseInstructionClient,androidWarehouseOpeningClient,androidWarehouseMovementClient,warehouseStagingEndpoint} from '../android-track/warehouse-sync.mjs';
import {createRehearsalDeviceVerifier,createPilotDeviceVerifier} from './pilot-device.mjs';
import {createTrackService} from './service.mjs';
import {createStagedWarehouseService} from './browser-warehouse-service.mjs';
import {warehouseGatewayOnlyRules} from './warehouse-rules-policy.mjs';
import {createRestTrackRepository} from './worker-firebase.mjs';
import {createApprovalHttpHandler} from './device-approval-http.mjs';
import {deviceEnrollmentKey} from './device-approval-service.mjs';
import {createRehearsalFirstAdmin} from './rehearsal-first-admin.mjs';
import {bookingProofBytes} from './browser-booking-policy.mjs';
import {createWorkerHandler} from './worker-http.mjs';
import {createFieldDemoRtdb,fieldScope} from './warehouse-field-scope.qa.mjs';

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

test('isolated warehouse over loopback HTTP: protected approval and stock movement leave the neighboring pilot untouched',async t=>{
  assert.throws(()=>createRehearsalDeviceVerifier(projectId,{}),/Local warehouse/);
  assert.throws(()=>createPilotDeviceVerifier(projectId),/Pilot project/);
  const app=initializeApp({projectId,databaseURL:'https://'+projectId+'.firebaseio.com',
    credential:{getAccessToken:async()=>({access_token:'owner',expires_in:3600})}},'track-host-qa');
  t.after(()=>deleteApp(app));
  const auth=getAuth(app),authHeaders={Authorization:'Bearer owner','Content-Type':'application/json'};
  const demoRest=async(path,options)=>{
    const url=new URL('http://'+dbHost+'/'+path+'.json');
    url.searchParams.set('ns',projectId);
    if(options.exportFormat)url.searchParams.set('format','export');
    return fetch(url,{method:options.method,body:options.body,headers:{...authHeaders,...options.headers}});
  };
  const rtdb=createFieldDemoRtdb(projectId,demoRest);
  assert.throws(()=>createFieldDemoRtdb('zerostock-v6-pilot-xyz',demoRest),/Isolated warehouse demo/);
  assert.throws(()=>rtdb('../cartons',{method:'GET'}),/Invalid warehouse demo path/);
  const existingRecord={id:'400',article:'400',name:'Bestehender Pilot',stock:17};
  const existingPath='cartons/400';
  const existing=await demoRest(existingPath,{method:'PUT',body:JSON.stringify(existingRecord)});
  assert.equal(existing.status,200);
  assert.deepEqual(await existing.json(),existingRecord);
  const db={ref:path=>({
    async get(){const r=await rtdb(path,{method:'GET'});assert.equal(r.status,200);const value=await r.json();return {val:()=>value};},
    async set(value){const r=await rtdb(path,{method:'PUT',body:JSON.stringify(value)});assert.equal(r.status,200);}
  })};
  const rules=await readFile(new URL('../../docs/pilot-database.rules.json',import.meta.url),'utf8');
  const ruleResult=await fetch('http://'+dbHost+'/.settings/rules.json?ns='+projectId,{method:'PUT',
    headers:authHeaders,body:JSON.stringify(warehouseGatewayOnlyRules(JSON.parse(rules),{protectReads:true}))});
  assert.equal(ruleResult.status,200);
  // This reset and cleanup cannot address the neighboring simulated pilot.
  await db.ref('').set(null);
  t.after(()=>db.ref('').set(null));
  const email=randomUUID()+'@example.invalid',password=randomUUID()+'Z9';
  const account=await auth.createUser({email,password});
  const login=await fetch('http://'+authHost+'/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})});
  assert.equal(login.status,200);
  const token=(await login.json()).idToken,{uid}=await auth.verifyIdToken(token,true);
  assert.equal(account.uid,uid);
  const profile={role:'admin',name:'Demo',active:true},first=key(),second=key();
  const cartons={CT:{id:'400',kind:'container',article:'400',name:'TEST-400',location:'TEST',stock:0}};
  await db.ref('users/'+uid).set(profile);
  const verifyIdToken=token=>auth.verifyIdToken(token,true);
  const execute=createTrackService({verifyDevice,verifyIdToken,readProfile:async id=>(await db.ref('users/'+id).get()).val(),
    repository:createRestTrackRepository(rtdb)});
  const warehouse=createApprovalHttpHandler({pathname:'/warehouse-staging',allowedOrigins:[origin],
    execute:createStagedWarehouseService({projectId,platform:'android',verifyIdToken,repository:createRestTrackRepository(rtdb,{accessPilot:true})})});
  const approvalService=createDeviceApprovalService({projectId,verifyIdToken,repository:createRestTrackRepository(rtdb,{accessPilot:true})});
  const approvals=platform=>createApprovalHttpHandler({allowedOrigins:[platform==='browser'?'https://browser.qa.invalid':origin],
    execute:input=>approvalService({...input,platform})});
  const approvalAndroid=approvals('android'),approvalBrowser=approvals('browser');
  const bk=await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
  const browserPublic=Buffer.from(await webcrypto.subtle.exportKey('spki',bk.publicKey));
  const browserId=createHash('sha256').update(browserPublic).digest('base64url');
  const browserEnrollment=deviceEnrollmentKey(uid,browserId);
  const browserOrigin='https://browser.qa.invalid';
  const browserService=createStagedWarehouseService({projectId,verifyIdToken,repository:createRestTrackRepository(rtdb,{accessPilot:true})});
  const routes=new Map([
    ['/track',createWorkerHandler(execute)],
    ['/warehouse-staging',warehouse],
    ['/device-approvals',req=>req.headers.get('origin')===browserOrigin?approvalBrowser(req):approvalAndroid(req)],
    ['/warehouse-browser-test',createApprovalHttpHandler({pathname:'/warehouse-browser-test',allowedOrigins:[browserOrigin],execute:browserService})],
  ]);
  const server=createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,'http://127.0.0.1');
      const handle=routes.get(url.pathname);
      if(!handle||url.search){res.writeHead(404).end();return;}
      const incoming=new Request(url,{method:req.method,headers:req.headers,
        ...(req.method==='POST'?{body:Readable.toWeb(req),duplex:'half'}:{})});
      const reply=await handle(incoming);
      res.writeHead(reply.status,Object.fromEntries(reply.headers));
      res.end(Buffer.from(await reply.arrayBuffer()));
    }catch{res.writeHead(500).end();}
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  const localFetch=(pathname,init)=>fetch(base+pathname,{...init,signal:AbortSignal.timeout(6000)});
  const post=async(pathname,body,requestOrigin=origin)=>{
    const response=await localFetch(pathname,{method:'POST',headers:{
      'Content-Type':'application/json',Origin:requestOrigin,Authorization:'Bearer '+token,
    },body:JSON.stringify(body)});
    if(!response.ok)throw Object.assign(Error('Request rejected'),{status:response.status});
    return response.json();
  };
  assert.equal((await localFetch('/cartons')).status,404);
  assert.equal((await localFetch('/warehouse-staging',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:'{}'})).status,401);
  const browser=async(action,challenge)=>post('/warehouse-browser-test',{
    message:JSON.stringify({action,body:JSON.stringify({type:'list'}),browserId,challengeId:challenge?.challengeId}),
    signature:challenge?Buffer.from(await webcrypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},bk.privateKey,
      new TextEncoder().encode(bookingProofBytes(challenge)))).toString('base64url'):undefined},browserOrigin);
  const browserStock=async expected=>{
    const response=await browser('commit',await browser('prepare'));
    assert.deepEqual(response.articles,[{id:'400',article:'400',name:'TEST-400',kind:'container',stock:expected}]);
  };
  await assert.rejects(browser('prepare'),{status:403});
  const browserApproval=createApprovalClient({projectId,getUser:()=>({uid,getIdToken:async()=>token}),
    identity:async()=>({deviceId:browserId,publicKey:browserPublic.toString('base64url')}),
    sign:async payload=>Buffer.from(await webcrypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},bk.privateKey,new TextEncoder().encode(payload))).toString('base64url'),
    send:async({idToken,message,signature})=>{
      assert.equal(idToken,token);
      return post('/device-approvals',{message,signature},browserOrigin);
    }});
  function device(k){
    const request=async(action,input={})=>{
      const message=JSON.stringify({action,input,issuedAt:Date.now(),nonce:randomUUID()});
      const signature=await k.sign(JSON.stringify(['zerostock.track.pilot.v1',projectId,uid,token,message]));
      return post('/track',{message,integrityToken:JSON.stringify([k.deviceId,signature])});
    };
    const getUser=()=>({uid,getIdToken:async()=>token});
    const options={projectId,getUser,getDevice:async()=>k,sign:k.sign,request:(url,options)=>{
      assert.equal(url,warehouseStagingEndpoint);
      return localFetch('/warehouse-staging',{...options,headers:{...options.headers,Origin:origin}});
    }};
    const stageTrackBooking=androidTrackWarehouseBookingClient(options),saveArticle=androidWarehouseArticleClient(options),snapshot=androidWarehouseSnapshotClient(options),saveInstruction=androidWarehouseInstructionClient(options);
    const opening=androidWarehouseOpeningClient(options),move=androidWarehouseMovementClient(options);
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
    const approval=createAndroidApprovalClient({getUser,config,platform:'android',
      device:{publicIdentity:async()=>({...k,deviceLabel:'QA-Handy'}),sign:async({payload})=>({signature:await k.sign(payload)})},
      request:(url,options)=>{
        assert.equal(url,rehearsalApprovalEndpoint);
        return localFetch('/device-approvals',{...options,headers:{...options.headers,Origin:origin}});
      }});
    assert.equal(createAndroidApprovalClient({getUser,config:{...config,pilotProjectId:'zerostock-v6-pilot-demo'},platform:'android',device:k}),null);
    return {s,ops,request,saveArticle,saveInstruction,approval,opening,move,snapshot:()=>snapshot(uid)};
  }
  const a=device(first),b=device(second);
  await assert.rejects(a.s.approve('write'),{status:403});
  await assert.rejects(a.approval.list(),{status:403});
  assert.deepEqual(await a.approval.status(),{status:'not-requested'});
  const firstRequest=await a.approval.request();
  assert.match(firstRequest.code,/^[0-9]{6}$/);
  const firstAdmin=createRehearsalFirstAdmin({projectId,readAuthUser:uid=>auth.getUser(uid),
    repository:createRestTrackRepository(rtdb,{accessPilot:true})});
  const firstInput={uid,deviceId:first.deviceId,code:firstRequest.code};
  const wrongCode=String((Number(firstRequest.code)+1)%1_000_000).padStart(6,'0');
  await assert.rejects(firstAdmin({...firstInput,code:wrongCode}),{status:403});
  await assert.rejects(a.s.approve('write'),{status:403});
  assert.throws(()=>createRehearsalFirstAdmin({projectId:'zerostock-v6-pilot-xyz'}),/local ZeroStock emulators/);
  const attempts=await Promise.allSettled([firstAdmin(firstInput),firstAdmin(firstInput)]);
  assert.equal(attempts.filter(attempt=>attempt.status==='fulfilled').length,1);
  assert.equal(attempts.find(attempt=>attempt.status==='rejected').reason.status,409);
  assert.deepEqual(await a.approval.status(),{status:'approved'});
  const openingArticle={id:'0400',article:'0400',name:'Erstaufnahme Demo',location:'TEST',kind:'container',warn:0,min:0,externalRef:''};
  await a.saveArticle(openingArticle,{uid});
  const firstCount={articleId:'0400',operationId:randomUUID(),qty:2,serialNumbers:['0003','0401']};
  await assert.rejects(b.opening(firstCount,uid),{code:'WAREHOUSE_ACCESS_PENDING'});
  await db.ref('users/'+uid+'/role').set('employee');
  await assert.rejects(a.opening(firstCount,uid),{code:'WAREHOUSE_ACCESS_PENDING'});
  await db.ref('users/'+uid+'/role').set('admin');
  await assert.rejects(a.opening({...firstCount,serialNumbers:['0003','0003']},uid),{code:'INVALID_WAREHOUSE_MOVEMENT'});
  const counted=await a.opening(firstCount,uid);
  assert.equal(counted.stockAfter,2);
  assert.deepEqual(await a.opening(firstCount,uid),counted);
  await assert.rejects(a.opening({...firstCount,operationId:randomUUID()},uid),{code:'INVALID_CONTAINER_SERIAL'});
  const extraCount={articleId:'0400',operationId:randomUUID(),qty:1,serialNumbers:['0402']};
  assert.equal((await a.opening(extraCount,uid)).stockAfter,3);
  const openingJournal=(await a.snapshot()).movements.find(row=>row.id===counted.serverId);
  assert.equal(openingJournal.movementSource,'opening');
  assert.equal(openingJournal.reason,'Erstaufnahme');
  assert.deepEqual(openingJournal.serialNumbers,['0003','0401']);
  const regularMove={type:'out',cartonId:'0400',id:randomUUID(),qty:1,article:'0400',articleKind:'container',userId:uid,ts:Date.now(),
    serialNumbers:['0003'],serialOrigins:['move:'+counted.serverId]};
  assert.equal((await a.move(regularMove)).stockAfter,2);
  await assert.rejects(a.opening({...extraCount,operationId:randomUUID(),serialNumbers:['0403']},uid),{code:'WAREHOUSE_OPENING_CONFLICT'});
  assert.equal((await db.ref('cartons/0400/stock').get()).val(),2);
  await a.saveArticle({...openingArticle,id:'OPEN-P',article:'OPEN-P',kind:'plate'},{uid});
  const countedPlate={articleId:'OPEN-P',operationId:randomUUID(),qty:12};
  assert.equal((await a.opening(countedPlate,uid)).stockAfter,12);
  await assert.rejects(a.opening({...countedPlate,operationId:randomUUID()},uid),{code:'WAREHOUSE_OPENING_CONFLICT'});
  await db.ref('cartons/0400').set(null);
  await db.ref('cartons/OPEN-P').set(null);
  await db.ref('movements/'+counted.serverId).set(null);
  await db.ref('movements/opening-'+extraCount.operationId).set(null);
  await db.ref('movements/'+regularMove.id).set(null);
  await db.ref('movements/opening-'+countedPlate.operationId).set(null);
  const audit=(await db.ref('containerTrack/deviceApproval/deviceApprovalAudit').get()).val();
  assert.equal(Object.values(audit).filter(row=>row.action==='rehearsal-first-admin').length,1);
  await a.s.approve('write');
  await assert.rejects(b.s.approve('read'),{status:403});
  assert.deepEqual(await b.approval.status(),{status:'not-requested'});
  await assert.rejects(b.snapshot(),{code:'WAREHOUSE_ACCESS_PENDING'});
  await assert.rejects(b.approval.list(),{status:403});
  const pending=await b.approval.request();
  assert.match(pending.code,/^[0-9]{6}$/);
  assert.deepEqual(await b.approval.status(),pending);
  await assert.rejects(b.s.approve('read'),{status:403});
  const approvalsList=await a.approval.list();
  assert.equal(approvalsList.requests.length,1);
  assert.equal(approvalsList.requests[0].code,pending.code);
  assert.deepEqual(await a.approval.approve(approvalsList.requests[0].requestId),{status:'approved'});
  assert.deepEqual(await b.approval.status(),{status:'approved'});
  const browserRequest=await browserApproval.request({label:'QA-Browser',platform:'browser'});
  const browserRow=(await a.approval.list()).requests.find(row=>row.platform==='browser');
  assert.equal(browserRow.code,browserRequest.code);
  assert.deepEqual(await a.approval.approve(browserRow.requestId),{status:'approved'});
  await b.s.approve('read');
  const article={...cartons.CT,kind:'container',warn:0,min:0,externalRef:''};
  await db.ref('users/'+uid+'/role').set('employee');
  await assert.rejects(a.saveArticle(article,{uid}),{code:'WAREHOUSE_ACCESS_PENDING'});
  await db.ref('users/'+uid+'/role').set('admin');
  assert.deepEqual(await a.saveArticle({...article,stock:500},{uid}),{status:'article-saved',articleId:'400',catalogRevision:1});
  await assert.rejects(a.saveArticle(article,{uid}),{code:'WAREHOUSE_ARTICLE_EXISTS'});
  assert.equal((await db.ref('cartons/400/stock').get()).val(),0);
  const kt='KT0007',date='2026-12-06',createdAt=Date.now()-100,hash='a'.repeat(64),photoPath='container-track/'+uid+'/photos/'+hash+'.jpg';
  const job=(mode,number)=>({kt,jobId:randomUUID(),mode,reference:'Test',operationDate:date,createdAt,
    containers:[{type:'400',number,cartonId:'400',...(mode==='return'?{completedAt:createdAt+20,photos:{content:{path:photoPath}}}:{})}]});
  assert.equal((await db.ref('cartons/400/stock').get()).val(),0);
  await browserStock(0);
  const packing={id:'Packtest',name:'Packtest',description:'Demo',version:'1.0',active:true,kind:'packing',materials:[{cartonId:'400',qty:1}]};
  await db.ref('users/'+uid+'/role').set('employee');
  await assert.rejects(a.saveInstruction(packing,{uid}),{code:'WAREHOUSE_ACCESS_PENDING'});
  await db.ref('users/'+uid+'/role').set('admin');
  assert.deepEqual(await a.saveInstruction(packing,{uid}),{status:'instruction-saved',instructionId:'Packtest',instructionRevision:1});
  await assert.rejects(a.saveInstruction(packing,{uid}),{code:'WAREHOUSE_INSTRUCTION_EXISTS'});
  await a.saveInstruction({...packing,version:'1.1'},{uid,editing:true,revision:1});
  await assert.rejects(a.saveInstruction({...packing,version:'1.2'},{uid,editing:true,revision:1}),{code:'WAREHOUSE_INSTRUCTION_CONFLICT'});
  await db.ref('instructions/Packtest/internal').set('not in projection');
  await assert.rejects(a.saveInstruction({id:'Fehlt',name:'Fehlt',description:'',version:'1',kind:'packing',active:true,materials:[{cartonId:'missing',qty:1}]},{uid}),{code:'WAREHOUSE_INSTRUCTION_MATERIALS'});
  let view=await b.snapshot();
  assert.equal(view.cartons[0].stock,0);
  assert.deepEqual(view.movements,[]);
  assert.equal(view.instructions[0].materials[0].cartonId,'400');
  assert.equal(view.instructions[0].version,'1.1');
  assert.equal(view.instructions[0].instructionRevision,2);
  assert.equal(view.instructions[0].internal,undefined);
  for(const path of ['cartons','cartons/400/stock','movements','instructions','customerSummary','containerTrack','warehouseBrowserGateway',fieldScope,fieldScope+'/cartons/400/stock']){
    const denied=await fetch('http://'+dbHost+'/'+path+'.json?ns='+projectId+'&auth='+encodeURIComponent(token));
    assert([401,403].includes(denied.status),'direct stock read: '+path);
  }
  const ret=await b.s.store.saveJob(kt,job('return','0401'),{expectedRevision:0});
  await b.ops.bookReturn(ret,0);
  await b.ops.bookReturn(ret,0);
  assert.equal((await db.ref('cartons/400/stock').get()).val(),1);
  await a.s.store.sync();
  await browserStock(1);
  view=await a.snapshot();
  assert.equal(view.cartons[0].stock,1);
  assert.equal(Object.values(view.cartons[0].containerUnits)[0].number,'0401');
  assert.equal(view.movements[0].type,'in');
  assert.equal(view.movements[0].browserDigest,undefined);
  assert.equal(Math.floor(view.cartons[0].stock/view.instructions[0].materials[0].qty),1);
  await a.saveArticle({...article,location:'REGAL A'},{uid,editing:true,revision:1});
  await assert.rejects(a.saveArticle({...article,location:'REGAL B'},{uid,editing:true,revision:1}),{code:'WAREHOUSE_ARTICLE_CONFLICT'});
  assert.equal((await db.ref('cartons/400/stock').get()).val(),1);
  const delivery=await a.s.store.saveJob(kt,job('delivery','0401'),{expectedRevision:0});
  await a.s.store.sync();
  await a.ops.bookDelivery(delivery,0);
  await a.ops.bookDelivery(delivery,0);
  assert.equal((await db.ref('cartons/400/stock').get()).val(),0);
  await b.s.store.sync();
  assert.equal((await b.s.store.getJob(delivery.jobId)).containers[0].number,'0401');
  const movementPath='movements';
  const before=(await db.ref(movementPath).get()).val();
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
  assert.deepEqual(Object.values(moves).map(m=>[m.type,m.serialNumbers[0]]).sort(),[['in','0401'],['out','0401']]);
  assert.deepEqual(Object.keys(moves).sort(),Object.keys(before).sort());
  assert(!JSON.stringify((await db.ref('containerTrack/records/job:'+digest(ret.jobId)).get()).val()).includes(photoPath));
  assert.equal((await db.ref('cartons/400/stock').get()).val(),0);
  await browserStock(0);
  await a.saveArticle({...article,id:'P1',article:'P1',kind:'plate',name:'Test-Plate'},{uid});
  const config={id:'Containerplan',name:'Containerplan',description:'',version:'1',active:true,kind:'container',containerId:'400',
    materials:[{cartonId:'400',qty:1},{cartonId:'P1',qty:2}]};
  const invalid={...config,materials:[{cartonId:'400',qty:2},{cartonId:'P1',qty:1}]};
  await assert.rejects(a.saveInstruction(invalid,{uid}),{code:'WAREHOUSE_INSTRUCTION_MATERIALS'});
  await a.saveInstruction(config,{uid});
  view=await a.snapshot();
  const calculated=calculateConfiguration(view.instructions.find(i=>i.id===config.id),view.cartons,1);
  assert.equal(calculated.capacity,0);
  assert.deepEqual(calculated.lines.map(l=>[l.article,l.missing]),[['400',1],['P1',2]]);
  assert.deepEqual(await a.approval.revoke(browserEnrollment),{status:'revoked'});
  await assert.rejects(browser('prepare'),{status:403});
  const direct=await fetch('http://'+dbHost+'/'+fieldScope+'/cartons/400/stock.json?ns='+projectId+'&auth='+encodeURIComponent(token),{
    method:'PUT',headers:{'Content-Type':'application/json'},body:'999'});
  assert([401,403].includes(direct.status));
  const firstEnrollment=deviceEnrollmentKey(uid,first.deviceId);
  const secondEnrollment=deviceEnrollmentKey(uid,second.deviceId);
  await assert.rejects(firstAdmin(firstInput),{status:409});
  assert.deepEqual(await b.approval.revoke(firstEnrollment),{status:'revoked'});
  assert.deepEqual(await a.approval.status(),{status:'revoked'});
  await assert.rejects(a.approval.list(),{status:403});
  await assert.rejects(a.s.approve('write'),{status:403});
  await assert.rejects(a.saveArticle(article,{uid}),{code:'WAREHOUSE_ACCESS_PENDING'});
  await assert.rejects(a.snapshot(),{code:'WAREHOUSE_ACCESS_PENDING'});
  await assert.rejects(a.saveInstruction(packing,{uid}),{code:'WAREHOUSE_ACCESS_PENDING'});
  await assert.rejects(b.approval.revoke(secondEnrollment),{status:409});
  assert.equal((await b.snapshot()).cartons.find(c=>c.id==='400').stock,0);
  const recovery=device(key());
  const pendingRecovery=await recovery.approval.request();
  const recoveryRow=(await b.approval.list()).requests.find(r=>r.code===pendingRecovery.code);
  assert(recoveryRow);
  assert.deepEqual(await b.approval.approve(recoveryRow.requestId),{status:'approved'});
  assert.deepEqual(await recovery.approval.status(),{status:'approved'});
  assert.equal((await recovery.snapshot()).cartons.find(c=>c.id==='400').stock,0);
  const untouched=await demoRest(existingPath,{method:'GET'});
  assert.equal(untouched.status,200);
  assert.deepEqual(await untouched.json(),existingRecord);
});
