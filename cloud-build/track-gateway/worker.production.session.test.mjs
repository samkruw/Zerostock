import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {createProductionWorker} from './worker.production.mjs';
import {createWorkerFirebase} from './worker-firebase.mjs';
import {productionDatabaseURL,productionProjectId as project,productionWorkerOrigin as origin} from './production-target.mjs';
const android='https://localhost',locked={TRACK_PROJECT_ID:project,TRACK_DATABASE_URL:productionDatabaseURL,ZS_WORKER_ORIGIN:origin,ZS_ANDROID_ACCESS:'locked'};
const enabled={...locked,ZS_ANDROID_ACCESS:'enabled'};
function fixture(profile={name:'Demo',role:'employee',active:true,privateField:'not for this endpoint'}){
  const calls=[],worker=createProductionWorker({createFirebase:()=>({projectId:project,
    verifyIdToken:async token=>{if(token!=='test-token')throw Object.assign(Error(),{status:401});return {uid:'demo-user'};},
    readOwnProfile:async uid=>{calls.push(uid);return profile;},approvalRepository:{transact:()=>assert.fail('profile endpoint cannot write warehouse')}
  })});
  const request=(options={})=>worker.fetch(new Request((options.host??origin)+'/session',{method:options.method??'POST',headers:{Origin:options.from??android,Authorization:'Bearer '+(options.token??'test-token'),...(options.content?{'Content-Type':'application/json'}:{})},body:options.content}),options.env??enabled);
  return {calls,request};
}
test('authenticated Android session reads its own minimal profile with no device grant or warehouse mutation',async()=>{
  const f=fixture(),res=await f.request();assert.equal(res.status,200);assert.equal(res.headers.get('cache-control'),'no-store');
  assert.deepEqual(await res.json(),{uid:'demo-user',name:'Demo',role:'employee',active:true});assert.deepEqual(f.calls,['demo-user']);
});
test('locked or foreign origin, invalid token, client supplied UID and malformed/inactive profile are not accepted',async()=>{
  const f=fixture();
  assert.equal((await f.request({env:locked})).status,503);
  assert.equal((await f.request({from:origin})).status,403);
  assert.equal((await f.request({host:'https://example.invalid'})).status,404);
  assert.equal((await f.request({token:'invalid'})).status,401);
  assert.equal((await f.request({content:'{"uid":"admin"}'})).status,400);
  assert.deepEqual(f.calls,[]);
  for(const profile of [null,{name:'Demo',role:'admin',active:false},{name:'Demo',role:'admin'},{name:'Demo',role:'unknown',active:true}]){
    assert.equal((await fixture(profile).request()).status,403);
  }
});
test('production Firebase reads only the verified user path under warehouseV6, no write or legacy profile',async()=>{
  const rsa=generateKeyPairSync('rsa',{modulusLength:2048}),now=Date.UTC(2027,0,1,10),sec=now/1000;
  const enc=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url');
  const jwt=enc({alg:'RS256',kid:'fixture'})+'.'+enc({aud:project,iss:'https://securetoken.google.com/'+project,sub:'demo-user',iat:sec-1,exp:sec+3600,auth_time:sec-10,firebase:{sign_in_provider:'password'}});
  const idToken=jwt+'.'+sign('RSA-SHA256',Buffer.from(jwt),rsa.privateKey).toString('base64url');
  const env={...enabled,TRACK_FIREBASE_SERVICE_ACCOUNT_JSON:JSON.stringify({type:'service_account',project_id:project,client_email:'zerostock-v6-gateway@'+project+'.iam.gserviceaccount.com',private_key:rsa.privateKey.export({format:'pem',type:'pkcs8'})})};
  const requests=[];
  const request=async(url,opts)=>{
    const u=new URL(url);requests.push([u.hostname,u.pathname,opts.method??'GET']);assert.equal(opts.redirect,'manual');
    if(u.hostname==='www.googleapis.com')return Response.json({keys:[{...rsa.publicKey.export({format:'jwk'}),kid:'fixture'}]});
    if(u.hostname==='oauth2.googleapis.com')return Response.json({access_token:'dummy',expires_in:3600});
    if(u.hostname==='identitytoolkit.googleapis.com')return Response.json({users:[{localId:'demo-user',validSince:String(sec-20)}]});
    assert.equal(u.href,productionDatabaseURL+'warehouseV6/users/demo-user.json');assert.equal(opts.method,'GET');
    return Response.json({name:'Demo',role:'employee',active:true,privateField:'not exposed'});
  };
  const worker=createProductionWorker({createFirebase:e=>createWorkerFirebase(e,{production:true,now:()=>now,request})});
  const res=await worker.fetch(new Request(origin+'/session',{method:'POST',headers:{Origin:android,Authorization:'Bearer '+idToken}}),env);
  assert.equal(res.status,200);assert.deepEqual(await res.json(),{uid:'demo-user',name:'Demo',role:'employee',active:true});
  assert.equal(requests.length,4);assert.equal(requests.at(-1)[1],'/warehouseV6/users/demo-user.json');
});
test('new profile account lookup uses the existing Firebase viewer scope and exact UID, no account creation or db write',async()=>{
 const rsa=generateKeyPairSync('rsa',{modulusLength:2048});
 const env={...enabled,TRACK_FIREBASE_SERVICE_ACCOUNT_JSON:JSON.stringify({type:'service_account',project_id:project,client_email:'zerostock-v6-gateway@'+project+'.iam.gserviceaccount.com',private_key:rsa.privateKey.export({format:'pem',type:'pkcs8'})})};
 const calls=[];const fb=createWorkerFirebase(env,{production:true,request:async(url,opts)=>{
   const u=new URL(url);calls.push(url);assert.equal(opts.redirect,'manual');
   if(u.hostname==='oauth2.googleapis.com'){
     const assertion=opts.body.get('assertion'),claims=JSON.parse(Buffer.from(assertion.split('.')[1],'base64url'));
     assert.equal(claims.scope,'https://www.googleapis.com/auth/identitytoolkit');return Response.json({access_token:'fixture',expires_in:3600});
   }
   assert.equal(url,'https://identitytoolkit.googleapis.com/v1/projects/'+project+'/accounts:lookup');assert.equal(opts.method,'POST');assert.deepEqual(JSON.parse(opts.body),{localId:['new-user']});
   return Response.json({users:[{localId:'new-user',email:'New@example.invalid',disabled:false,passwordHash:'never return'}]});
 }});
 assert.deepEqual(await fb.lookupProductionUser('new-user'),{uid:'new-user',email:'new@example.invalid',disabled:false});
 assert.equal(calls.length,2);await assert.rejects(fb.lookupProductionUser('../bad'),{status:403});assert.equal(calls.length,2);
});
test('production atomic write requests silent response while preserving ETag compare-and-swap',async()=>{
 const rsa=generateKeyPairSync('rsa',{modulusLength:2048});
 const env={...enabled,TRACK_FIREBASE_SERVICE_ACCOUNT_JSON:JSON.stringify({type:'service_account',project_id:project,client_email:'zerostock-v6-gateway@'+project+'.iam.gserviceaccount.com',private_key:rsa.privateKey.export({format:'pem',type:'pkcs8'})})};
 let state={users:{staff:{active:true,role:'employee'}}},version=1,gets=0,puts=0;
 const fb=createWorkerFirebase(env,{production:true,request:async(url,opts)=>{
   const u=new URL(url);
   if(u.hostname==='oauth2.googleapis.com')return Response.json({access_token:'fixture',expires_in:3600});
   assert.equal(u.pathname,'/warehouseV6.json');
   if(opts.method==='GET'){gets++;assert.equal(u.searchParams.get('format'),'export');assert.equal(u.searchParams.has('print'),false);return Response.json(state,{headers:{etag:'"'+version+'"'}});}
   puts++;assert.equal(opts.method,'PUT');assert.equal(u.searchParams.get('print'),'silent');
   assert.equal(opts.headers.get('If-Match'),'"'+version+'"');state=JSON.parse(opts.body);version++;
   return new Response(null,{status:204});
 }});
 const value=await fb.approvalRepository.transact(s=>{s.cartons={test:{stock:1}};return 'saved';});
 assert.equal(value,'saved');assert.equal(gets,1);assert.equal(puts,1);assert.equal(state.cartons.test.stock,1);
});
