import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createWorkerHandler} from './worker-http.mjs';
import {createRestTrackRepository} from './worker-firebase.mjs';
import {pilotWorkerEndpoint} from '../android-track/pilot-endpoint.mjs';
const project='zerostock-v6-pilot-test';
test('the pilot accepts only canonical HTTPS URLs for its own Worker',()=>{
  assert.equal(pilotWorkerEndpoint('https://'+project+'.owner.workers.dev/track',project),true);
  for(const host of ['evil.owner.workers.dev','other.onrender.com',project+'.owner.workers.dev.evil.test'])
    assert.equal(pilotWorkerEndpoint('https://'+host+'/track',project),false);
  assert.equal(pilotWorkerEndpoint('https://'+project+'.owner.workers.dev:443/track',project),false);
});
test('Worker health, CORS, authentication and bounded bodies behave as expected',async()=>{
  let calls=0;
  const h=createWorkerHandler(async req=>{calls++; assert.equal(req.idToken,'fake-token'); return {ok:true};});
  const url='https://pilot.example';
  assert.equal((await h(new Request(url+'/healthz'))).status,200);
  assert.equal((await h(new Request(url+'/track',{method:'OPTIONS',headers:{Origin:'https://evil.example'}}))).status,403);
  const preflight=await h(new Request(url+'/track',{method:'OPTIONS',headers:{Origin:'https://localhost'}}));
  assert.equal(preflight.status,204);
  assert.equal(preflight.headers.get('access-control-allow-origin'),'https://localhost');
  assert.equal((await h(new Request(url+'/track',{method:'POST',headers:{'content-type':'application/json'},body:'{}'}))).status,401);
  const headers={Authorization:'Bearer fake-token','Content-Type':'application/json'};
  assert.equal((await h(new Request(url+'/track',{method:'POST',headers,body:'{'}))).status,400);
  assert.equal((await h(new Request(url+'/track',{method:'POST',headers,body:' '.repeat(1331201)}))).status,413);
  assert.deepEqual(await (await h(new Request(url+'/track',{method:'POST',headers,body:'{}'}))).json(),{ok:true});
  assert.equal(calls,1);
});
test('a concurrent device revocation invalidates the conditional commit',async()=>{
  let writes=0,reads=0;
  const repo=createRestTrackRepository(async (path,opts)=>{
    assert.equal(path,'containerTrack');
    if(opts.method==='GET'){
      reads++;
      return Response.json({deviceActive:reads===1},{headers:{etag:'"'+reads+'"'}});
    }
    writes++;
    assert.equal(opts.headers['If-Match'],'"1"');
    return new Response(null,{status:412});
  });
  await assert.rejects(repo.transact(state=>{
    if(!state.deviceActive)throw Object.assign(Error('revoked'),{status:403});
    return 'allowed';
  }),{status:403});
  assert.equal(writes,1);assert.equal(reads,2);
});

import {generateKeyPairSync,sign} from 'node:crypto';
import {createWorkerFirebase} from './worker-firebase.mjs';
import {createTrackService} from './service.mjs';
import {createPilotDeviceVerifier,pilotPublicKey,pilotEnrollmentId} from './pilot-device.mjs';

test('signed tokens and devices authorize, replay and revocations fail closed',async()=>{
  const now=1760000000000, sec=Math.floor(now/1000);
  const databaseURL='https://'+project+'-default-rtdb.europe-west1.firebasedatabase.app';
  const keys=generateKeyPairSync('rsa',{modulusLength:2048});
  const device=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  const publicKey=device.publicKey.export({type:'spki',format:'der'}).toString('base64url');
  const {id}=pilotPublicKey(publicKey);
  const enrollment=pilotEnrollmentId('tester',id);
  let state={pilotDevices:{[enrollment]:{uid:'tester',publicKey,active:true}}}, revision=1;
  let validSince=sec-30,disabled=false,active=true,writes=0;
  const env={TRACK_PROJECT_ID:project,TRACK_DATABASE_URL:databaseURL,TRACK_FIREBASE_SERVICE_ACCOUNT_JSON:JSON.stringify({
    type:'service_account',project_id:project,client_email:'gateway@'+project+'.iam.gserviceaccount.com',
    private_key:keys.privateKey.export({type:'pkcs8',format:'pem'})
  })};
  const request=async (url,opts)=>{
    assert.equal(opts.redirect,'manual');
    if(url.startsWith('https://www.googleapis.com/service_accounts/v1/jwk/')){
      return Response.json({keys:[{...keys.publicKey.export({format:'jwk'}),kid:'test-key'}]});
    }
    if(url==='https://oauth2.googleapis.com/token'){
      assert.match(opts.body.get('assertion'),/^[\w-]+\.[\w-]+\.[\w-]+$/);
      return Response.json({access_token:'test-oauth',expires_in:3600});
    }
    if(url.startsWith('https://identitytoolkit.googleapis.com/')){
      assert.equal(url,'https://identitytoolkit.googleapis.com/v1/projects/'+project+'/accounts:lookup');
      assert.equal(opts.headers.Authorization,'Bearer test-oauth');
      assert.deepEqual(JSON.parse(opts.body),{localId:['tester']});
      return Response.json({users:[{localId:'tester',disabled,validSince:String(validSince)}]});
    }
    assert.equal(opts.headers.get('authorization'),'Bearer test-oauth');
    if(url===databaseURL+'/users/tester.json')return Response.json({role:'admin',active});
    assert.equal(url,databaseURL+'/containerTrack.json');
    if(opts.method==='GET')return Response.json(state,{headers:{etag:'"'+revision+'"'}});
    assert.equal(opts.headers.get('if-match'),'"'+revision+'"');
    state=JSON.parse(opts.body);revision++;writes++;return Response.json(state);
  };
  const fb=createWorkerFirebase(env,{request,now:()=>now});
  const execute=createTrackService({...fb,verifyDevice:createPilotDeviceVerifier(project),now:()=>now});
  const h=createWorkerHandler(execute);
  const encode=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url');
  const mk=(claims={})=>{
    const unsigned=encode({alg:'RS256',kid:'test-key'})+'.'+encode({
      aud:project,iss:'https://securetoken.google.com/'+project,sub:'tester',
      exp:sec+3600,iat:sec,auth_time:sec-10,...claims
    });
    return unsigned+'.'+sign('RSA-SHA256',Buffer.from(unsigned),keys.privateKey).toString('base64url');
  };
  const send=(nonce,token=mk())=>{
    const message=JSON.stringify({action:'authorize',input:{},nonce,issuedAt:now});
    const payload=Buffer.from(JSON.stringify(['zerostock.track.pilot.v1',project,'tester',token,message]));
    const integrityToken=JSON.stringify([id,sign('sha256',payload,device.privateKey).toString('base64url')]);
    return h(new Request('https://pilot.example/track',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({message,integrityToken})}));
  };
  assert.equal((await send('a',mk({aud:'wrong'}))).status,401);
  assert.equal((await send('a',mk().replace(/\.[^.]+$/,'.AA'))).status,401);
  assert.equal((await send('a')).status,200);
  assert.equal((await send('a')).status,409);
  state.pilotDevices[enrollment].active=false;
  assert.equal((await send('b')).status,403);
  state.pilotDevices[enrollment].active=true;
  active=undefined;
  assert.equal((await send('c')).status,403);
  active=true;validSince=sec;
  assert.equal((await send('d')).status,401);
  validSince=sec-30;disabled=true;
  assert.equal((await send('e')).status,401);
  assert.equal(writes,1);
  assert.throws(()=>createWorkerFirebase({...env,TRACK_FIREBASE_SERVICE_ACCOUNT_JSON:JSON.stringify({type:'service_account',project_id:'production'})}));
});

test('upstream redirects fail closed without forwarding any credentials',async()=>{
  const key=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey;
  const env={TRACK_PROJECT_ID:project,TRACK_DATABASE_URL:'https://'+project+'-default-rtdb.europe-west1.firebasedatabase.app',TRACK_FIREBASE_SERVICE_ACCOUNT_JSON:JSON.stringify({
    type:'service_account',project_id:project,client_email:'probe@'+project+'.iam.gserviceaccount.com',private_key:key.export({type:'pkcs8',format:'pem'})
  })};
  let requests=0;
  const fb=createWorkerFirebase(env,{request:async (url,opts)=>{
    requests++;
    assert.equal(opts.redirect,'manual');
    assert.equal(new URL(url).hostname,'oauth2.googleapis.com');
    return new Response(null,{status:302,headers:{Location:'https://example.invalid/'}});
  }});
  await assert.rejects(()=>fb.readProfile('pilot-probe'), {status:503,message:'Unexpected Firebase redirect'});
  assert.equal(requests,1);
});
