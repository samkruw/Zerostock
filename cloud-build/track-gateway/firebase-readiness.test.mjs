import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign, verify } from 'node:crypto';
import { createWorkerFirebase } from './worker-firebase.mjs';
import { productionProjectId as project, productionDatabaseURL as db, productionWorkerOrigin as origin } from './production-target.mjs';

const service = generateKeyPairSync('rsa', {modulusLength: 2048});
const issuer = generateKeyPairSync('rsa', {modulusLength: 2048});
const email = 'zerostock-v6-gateway@' + project + '.iam.gserviceaccount.com';
const uid = 'synthetic_staff';
const epoch = 1800000000;
const oauth = 'https://oauth2.googleapis.com/token';
const lookup = 'https://identitytoolkit.googleapis.com/v1/projects/' + project + '/accounts:lookup';
const keySet = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const encode = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
const assertion = (header, claims, key) => {
  const payload = encode(header) + '.' + encode(claims);
  return payload + '.' + sign('RSA-SHA256', Buffer.from(payload), key).toString('base64url');
};
const env = {TRACK_PROJECT_ID:project, TRACK_DATABASE_URL:db, ZS_WORKER_ORIGIN:origin,
  ZS_ANDROID_ACCESS:'locked', TRACK_FIREBASE_SERVICE_ACCOUNT_JSON:JSON.stringify({
    type:'service_account', project_id:project, client_email:email,
    private_key:service.privateKey.export({format:'pem',type:'pkcs8'}),
  })};
const token = assertion({alg:'RS256',kid:'synthetic'}, {
  sub:uid, aud:project, iss:'https://securetoken.google.com/' + project,
  iat:epoch, auth_time:epoch, exp:epoch+3600,
}, issuer.privateKey);

function setup({disabled=false, unavailable=false, denyWrite=false, blank=false, probe=false, occupied=false}={}) {
  const seen = [];
  let state = blank ? null : {users:{[uid]:{active:true,role:'employee'}}};
  let etag = '"rev0"';
  const adapter = createWorkerFirebase(env, {production:true, now:()=>epoch*1000,
    request:async (url, opts) => {
      assert.equal(opts.redirect, 'manual');
      const headers = new Headers(opts.headers);
      if (url === keySet) {
        assert.equal(headers.has('Authorization'),false);
        seen.push('keys');
        return Response.json({keys:[{...issuer.publicKey.export({format:'jwk'}),kid:'synthetic'}]});
      }
      if (url === oauth) {
        assert.equal(opts.method,'POST');
        seen.push('oauth');
        const [h,p,s] = opts.body.get('assertion').split('.');
        assert.equal(verify('RSA-SHA256',Buffer.from(h+'.'+p),service.publicKey,Buffer.from(s,'base64url')),true);
        const claims = JSON.parse(Buffer.from(p,'base64url'));
        assert.equal(claims.iss,email);
        assert.equal(claims.aud,oauth);
        assert.equal(claims.scope.split(' ').length,3);
        assert.equal(opts.body.get('grant_type'),'urn:ietf:params:oauth:grant-type:jwt-bearer');
        return Response.json({access_token:'synthetic-access',expires_in:3600});
      }
      assert.equal(headers.get('Authorization'),'Bearer synthetic-access');
      if (url === lookup) {
        assert.equal(opts.method,'POST');
        assert.deepEqual(JSON.parse(opts.body),{localId:[probe?'zs_probe_'+'0'.repeat(32):uid]});
        if(probe){seen.push('probe-lookup');return Response.json({});}
        seen.push('lookup');
        return unavailable ? new Response(null,{status:403}) :
          Response.json({users:[{localId:uid,validSince:String(epoch-1),disabled}]});
      }
      if (probe && url === db + '__zerostock_readiness/zs_probe_'+'0'.repeat(32)+'.json') {
        assert.equal(opts.method,'GET');
        assert.equal(headers.get('X-Firebase-ETag'),'true');
        seen.push('probe-get');
        return Response.json(occupied?{synthetic:true}:null,{headers:{etag}});
      }
      if (url === db + 'warehouseV6.json?format=export' && opts.method === 'GET') {
        assert.equal(headers.get('X-Firebase-ETag'),'true');
        seen.push('get');
        return Response.json(state,{headers:{etag}});
      }
      if (url === db + 'warehouseV6.json' && opts.method === 'PUT') {
        assert.equal(headers.get('If-Match'),etag);
        seen.push('put');
        if(denyWrite)return new Response(null,{status:403});
        state=JSON.parse(opts.body);
        etag='"rev1"';
        return new Response(null,{status:200});
      }
      assert.fail('Unexpected upstream call; no real network is available');
    }});
  return {adapter,seen,state:()=>state};
}

test('pinned adapter signs Google request, checks the account and preserves synthetic serials', async()=>{
  const {adapter,seen,state}=setup();
  assert.deepEqual(await adapter.verifyIdToken(token),{uid});
  assert.equal(await adapter.approvalRepository.transact(s=>{s.cartons=[{serial:'0401'}];return 'written';}),'written');
  assert.equal(state().cartons[0].serial,'0401');
  assert.deepEqual(seen,['keys','oauth','lookup','get','put']);
});

test('inactive or inaccessible Firebase identity blocks a protected operation',async()=>{
  const guarded=async adapter=>{ await adapter.verifyIdToken(token); return adapter.approvalRepository.transact(()=>null); };
  for(const mode of [{disabled:true},{unavailable:true}]){
    const {adapter,seen}=setup(mode);
    await assert.rejects(guarded(adapter), e=>e.status===(mode.disabled?401:503));
    assert.deepEqual(seen,['keys','oauth','lookup']);
  }
});

test('database permission failure does not report a successful booking',async()=>{
  const {adapter,state,seen}=setup({denyWrite:true});
  await adapter.verifyIdToken(token);
  await assert.rejects(adapter.approvalRepository.transact(s=>{s.cartons=[{serial:'0401'}];return 'written';}),e=>e.status===503);
  assert.equal(state().cartons,undefined);
  assert.equal(seen.at(-1),'put');
});

test('a blank database fails closed until the first profile is prepared outside the worker',async()=>{
  const {adapter,seen,state}=setup({blank:true});
  await adapter.verifyIdToken(token);
  await assert.rejects(adapter.approvalRepository.transact(()=>assert.fail('No profile')),
    e=>e.status===503 && /Pilotprofile/.test(e.message));
  assert.deepEqual(seen,['keys','oauth','lookup','get']);
  assert.equal(state(),null);
});

test('internal probe reaches only the isolated empty node and performs no database write',async()=>{
  const id='zs_probe_'+'0'.repeat(32);
  const {adapter,seen}=setup({probe:true});
  await assert.rejects(adapter.internalReadinessProbe('a-real-user'),e=>e.status===403);
  assert.deepEqual(seen,[]);
  await adapter.internalReadinessProbe(id);
  assert.deepEqual(seen,['oauth','probe-lookup','probe-get']);
  const busy=setup({probe:true,occupied:true});
  await assert.rejects(busy.adapter.internalReadinessProbe(id),e=>e.status===503);
  assert.deepEqual(busy.seen,['oauth','probe-lookup','probe-get']);
});
