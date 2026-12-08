import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign,randomUUID} from 'node:crypto';
import {createProductionWorker} from './worker.production.mjs';
import {productionDatabaseURL,productionProjectId,productionServerConfiguration,productionWorkerOrigin} from './production-target.mjs';
import {createRestTrackRepository,createWorkerFirebase} from './worker-firebase.mjs';
import {androidBookingProofBytes} from './browser-booking-policy.mjs';
import {approvalProofPayload,deviceEnrollmentKey} from './device-approval-service.mjs';

const config={TRACK_PROJECT_ID:productionProjectId,TRACK_DATABASE_URL:productionDatabaseURL,
  ZS_WORKER_ORIGIN:productionWorkerOrigin,ZS_ANDROID_ACCESS:'locked'};
function req(path,{host=productionWorkerOrigin,origin='https://localhost',message='',signature='',inverse,token='valid'}={}){
  return new Request(host+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Authorization:'Bearer '+token},
    body:JSON.stringify({message,signature,integrityToken:inverse})});
}
test('production is pinned to the exact new worker and database and deny-by-default',async()=>{
  let instantiations=0;
  const worker=createProductionWorker({createFirebase:()=>{instantiations++;throw Error();}});
  assert.equal(await (await worker.fetch(new Request(productionWorkerOrigin+'/healthz'),config)).text(),'locked');
  for(const path of ['/track','/warehouse','/device-approvals'])assert.equal((await worker.fetch(req(path),config)).status,503);
  for(const path of ['/browser-pilot/','/browser-stock','/warehouse-staging','/__qa/approve'])assert.equal((await worker.fetch(req(path),config)).status,404);
  assert.equal((await worker.fetch(req('/track',{host:'https://preview.example'}),config)).status,404);
  for(const bad of [{TRACK_PROJECT_ID:'zerostock-v6-pilot-sk26'},
    {TRACK_DATABASE_URL:'https://zerostock-c5f5f.firebaseio.com/'},{FIREBASE_AUTH_EMULATOR_HOST:'localhost:9099'}]){
    assert.throws(()=>productionServerConfiguration({...config,...bad}));
    assert.equal((await worker.fetch(req('/track'),{...config,...bad})).status,503);
  }
  assert.equal(instantiations,0);
  const badAccount=JSON.stringify({type:'service_account',project_id:productionProjectId,
    client_email:'someone-else@'+productionProjectId+'.iam.gserviceaccount.com'});
  assert.throws(()=>createWorkerFirebase({...config,TRACK_FIREBASE_SERVICE_ACCOUNT_JSON:badAccount},{production:true}),/gateway service account/);
});
test('production track, approvals and warehouse share a bounded store and enforce live roles and device approval',async()=>{
  const pair=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),publicKey=pair.publicKey.export({format:'der',type:'spki'});
  const id=createHash('sha256').update(publicKey).digest('base64url'), uid='test-admin';
  const enrollment=deviceEnrollmentKey(uid,id);
  let state={users:{[uid]:{active:true,role:'admin'}},containerTrack:{pilotDevices:{
    [enrollment]:{uid,active:true,publicKey:publicKey.toString('base64url')}}}}, writes=0, revision=1, changeRole=false;
  const approvalRepository=createRestTrackRepository(async(path,options)=>{
    assert.equal(path,'warehouseV6');
    if(options.method==='GET'){
      assert.equal(options.exportFormat,true);
      return Response.json(state,{headers:{etag:'"'+revision+'"'}});
    }
    assert.equal(options.headers['If-Match'],'"'+revision+'"');
    if(changeRole){
      changeRole=false;state.users[uid].active=false;revision++;
      return new Response(null,{status:412});
    }
    writes++;revision++;state=JSON.parse(options.body);return new Response(null,{status:200});
  },{accessPilot:true,productionState:true});
  const worker=createProductionWorker({createFirebase:()=>({projectId:productionProjectId,approvalRepository,
    verifyIdToken:async token=>{if(token!=='valid')throw Object.assign(Error(),{status:401});return {uid};}})});
  const env={...config,ZS_ANDROID_ACCESS:'enabled'};
  const envelope=(action,input={})=>JSON.stringify({action,input,deviceId:id,nonce:randomUUID(),issuedAt:Date.now()});
  const sig=payload=>sign('sha256',Buffer.from(payload),pair.privateKey).toString('base64url');
  const track=(token='valid')=>{const message=envelope('authorize');return req('/track',{token,message,
    inverse:JSON.stringify([id,sig(JSON.stringify(['zerostock.track.pilot.v1',productionProjectId,uid,token,message]))])});};
  assert.equal((await worker.fetch(req('/warehouse',{origin:'https://unrelated.example'}),env)).status,403);
  assert.equal((await worker.fetch(track('pilot-token'),env)).status,401);
  assert.equal((await worker.fetch(track(),env)).status,200);
  let message=envelope('list');
  assert.equal((await worker.fetch(req('/device-approvals',{message,signature:sig(approvalProofPayload(productionProjectId,uid,'valid',message))}),env)).status,200);
  const warehouse=(command)=> {
    const body=JSON.stringify(command);
    return (async()=>{
      const prepare=await worker.fetch(req('/warehouse',{message:JSON.stringify({action:'prepare',body,browserId:id})}),env);
      assert.equal(prepare.status,200);
      const challenge=await prepare.json();
      const commit=await worker.fetch(req('/warehouse',{message:JSON.stringify({action:'commit',body,browserId:id,challengeId:challenge.challengeId}),
        signature:sig(androidBookingProofBytes(challenge,'valid'))}),env);
      assert.equal(commit.status,200);
      return commit.json();
    })();
  };
  assert.deepEqual((await warehouse({type:'snapshot'})).cartons,[]);
  assert.equal((await warehouse({type:'article',mode:'create',articleId:'400',article:'400',name:'Testcontainer',location:'TEST',
    kind:'container',externalRef:'',warn:0,min:0})).status,'article-saved');
  const opening={type:'opening',articleId:'400',operationId:randomUUID(),qty:1,serialNumbers:['0401']};
  assert.equal((await warehouse(opening)).status,'booked');
  assert.equal((await warehouse(opening)).status,'duplicate');
  assert.equal((await warehouse({type:'snapshot'})).cartons[0].stock,1);
  assert.deepEqual(Object.values(state.movements)[0].serialNumbers,['0401']);
  state.containerTrack.pilotDevices[enrollment].active=false;
  assert.equal((await worker.fetch(track(),env)).status,403);
  state.containerTrack.pilotDevices[enrollment].active=true;
  const previous=writes;changeRole=true;
  assert.equal((await worker.fetch(track(),env)).status,403);
  assert.equal(writes,previous);
});
