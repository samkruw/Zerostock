import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash,generateKeyPairSync,randomBytes,sign} from 'node:crypto';
import {productionProofPayload} from '../../cloud-build/android-track/production-admin-proof.mjs';
import {createFirebaseBoundProductionProofVerifier} from '../../cloud-build/track-gateway/production-admin-firebase.mjs';
import {productionProjectId as project,productionDatabaseURL,productionWorkerOrigin} from '../../cloud-build/track-gateway/production-target.mjs';

const rsa=generateKeyPairSync('rsa',{modulusLength:2048});
const device=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const key=device.publicKey.export({type:'spki',format:'der'});
const deviceId=createHash('sha256').update(key).digest('base64url');
const form=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url');
const time=Date.UTC(2026,11,18,11);
const sec=time/1000;
const uid='test-first-admin';
const email='owner@example.invalid';
function token(claims={},header={},privateKey=rsa.privateKey){
  const unverified=form({alg:'RS256',kid:'local-test-key',...header})+'.'+form({
    aud:project,iss:'https://securetoken.google.com/'+project,sub:uid,iat:sec-4,exp:sec+3600,
    auth_time:sec-10,email,email_verified:true,firebase:{sign_in_provider:'password'},...claims
  });
  return unverified+'.'+sign('RSA-SHA256',Buffer.from(unverified),privateKey).toString('base64url');
}
function fixture(input={}){
  const clock={now:time};
  const calls=[];
  const env={TRACK_PROJECT_ID:project,TRACK_DATABASE_URL:productionDatabaseURL,ZS_WORKER_ORIGIN:productionWorkerOrigin,
    TRACK_FIREBASE_SERVICE_ACCOUNT_JSON:JSON.stringify({type:'service_account',project_id:project,
      client_email:'zerostock-v6-gateway@'+project+'.iam.gserviceaccount.com',private_key:rsa.privateKey.export({type:'pkcs8',format:'pem'})})};
  const original={project,appPackage:'ch.zerogen.zerostock',uid,deviceId,nonce:randomBytes(32).toString('base64url'),
    issuedAt:time,expiresAt:time+300000};
  const proof={publicKey:key.toString('base64url'),signature:sign('sha256',Buffer.from(productionProofPayload(original)),device.privateKey).toString('base64url')};
  const entry={localId:uid,email,emailVerified:true,disabled:false,validSince:String(sec-20),...input};
  const request=async (url,opts)=>{
    const host=new URL(url).hostname;
    calls.push(host);
    assert.equal(opts.redirect,'manual');
    if(host==='www.googleapis.com')return Response.json({keys:[{...rsa.publicKey.export({format:'jwk'}),kid:'local-test-key'}]});
    if(host==='oauth2.googleapis.com'){
      const assertion=JSON.parse(Buffer.from(opts.body.get('assertion').split('.')[1],'base64url'));
      assert.equal(assertion.scope,'https://www.googleapis.com/auth/identitytoolkit');
      return Response.json({access_token:'mock-oauth',expires_in:3600});
    }
    if(host==='identitytoolkit.googleapis.com'){
      assert.equal(url,'https://identitytoolkit.googleapis.com/v1/projects/'+project+'/accounts:lookup');
      assert.equal(opts.method,'POST');
      assert.deepEqual(JSON.parse(opts.body),{localId:[uid]});
      if(input.delay)clock.now+=300000;
      if(input.outage)return new Response(null,{status:503});
      return Response.json({users:[entry]});
    }
    assert.fail('No database or other destination allowed');
  };
  const verify=createFirebaseBoundProductionProofVerifier({env,request,now:()=>clock.now});
  return {verify,calls,input:{original,proof,idToken:token(),observedDeviceId:deviceId}};
}
test('genuine signed inputs combine through the simulated Firebase lookups without returning tokens or granting rights',async()=>{
  const f=fixture();
  assert.equal(await f.verify(f.input),true);
  assert.deepEqual(f.calls,['www.googleapis.com','oauth2.googleapis.com','identitytoolkit.googleapis.com']);
});
test('invalid token properties stop before reading an account',async()=>{
  for(const change of [{aud:'wrong'},{iss:'https://example.invalid'},{sub:'another-user'},{email_verified:false},
    {auth_time:sec-301},{exp:sec},{iat:sec+60},{auth_time:sec-1,iat:sec-2},{firebase:{tenant:'other',sign_in_provider:'password'}},
    {firebase:{sign_in_provider:'custom'}}]){
    const f=fixture();
    assert.equal(await f.verify({...f.input,idToken:token(change)}),false);
    assert.equal(f.calls.includes('identitytoolkit.googleapis.com'),false);
  }
  const f=fixture();
  assert.equal(await f.verify({...f.input,idToken:f.input.idToken.replace(/\.[^.]+$/,'.AA')}),false);
  assert.deepEqual(f.calls,['www.googleapis.com']);
});
test('current account, matching verified email, revocation and network failure checked',async()=>{
  for(const change of [{disabled:true},{emailVerified:false},{email:'changed@example.invalid'},{localId:'different'},
    {validSince:String(sec-5)},{validSince:null},{outage:true}]){
    const f=fixture(change);
    assert.equal(await f.verify(f.input),false);
    assert(f.calls.includes('identitytoolkit.googleapis.com'));
  }
});
test('unobserved device, invalid proof or wrong project never starts a network lookup',async()=>{
  const f=fixture();
  for(const change of [{observedDeviceId:randomBytes(32).toString('base64url')},
    {proof:{...f.input.proof,signature:randomBytes(71).toString('base64url')}},
    {original:{...f.input.original,project:'wrong-project'}},{idToken:{}}]){
    assert.equal(await f.verify({...f.input,...change}),false);
  }
  assert.deepEqual(f.calls,[]);
});
test('a challenge expiring during the account lookup is not accepted',async()=>{
  const f=fixture({delay:true});
  assert.equal(await f.verify(f.input),false);
});

import {runFirebaseBoundDeviceProof} from '../../cloud-build/android-track/firebase-bound-device-proof.mjs';

function handset(){
  const f=fixture();
  const user={uid,emailVerified:true,async getIdToken(force){assert.equal(force,true);return token();}};
  const session={epoch:3,auth:{currentUser:user,app:{options:{projectId:project}}}};
  const native={publicIdentity:async()=>({deviceId,publicKey:f.input.proof.publicKey}),
    confirmAndSign:async()=>f.input.proof};
  const args={challenge:f.input.original,getAuth:()=>session.auth,getEpoch:()=>session.epoch,native,now:()=>time,
    verifyOnline:({idToken,proof})=>f.verify({idToken,proof,original:f.input.original,observedDeviceId:deviceId})};
  return {f,args,session,user,native};
}

test('Android adapter uses the current Firebase user, and returns only the result of online verification',async()=>{
  const h=handset();
  assert.equal(await runFirebaseBoundDeviceProof(h.args),true);
  assert.equal(h.f.calls.length,3);
});

test('Android adapter stops when account switches during confirmation or token refresh',async()=>{
  for(const stage of ['prompt','token']){
    const h=handset();
    if(stage==='prompt')h.native.confirmAndSign=async()=>{h.session.epoch++;return h.f.input.proof;};
    else h.user.getIdToken=async()=>{h.session.auth.currentUser={...h.user};return token();};
    await assert.rejects(runFirebaseBoundDeviceProof(h.args),{message:'Gerätenachweis konnte nicht bestätigt werden.'});
    assert.deepEqual(h.f.calls,[]);
  }
});

test('Android adapter refuses a late result for a closed session',async()=>{
  const h=handset();
  h.args.verifyOnline=async()=>{h.session.auth.currentUser=null;return true;};
  await assert.rejects(runFirebaseBoundDeviceProof(h.args),{message:'Gerätenachweis konnte nicht bestätigt werden.'});
});
