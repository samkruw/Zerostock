import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const bundle=await build({entryPoints:[new URL('./gateway-client.mjs',import.meta.url).pathname],bundle:true,format:'esm',write:false,
  plugins:[{name:'native-security-adapters',setup(build){
    build.onResolve({filter:/^(@capacitor|@aparajita)\//},args=>({path:args.path,namespace:'fake'}));
    build.onLoad({filter:/.*/,namespace:'fake'},()=>({contents:`
      export const Capacitor={getPlatform:()=> 'android'};
      export const registerPlugin=()=>({
        clock:async()=>({boot:1,elapsed:globalThis.gatewayTest.elapsed}),
        attest:async()=>({token:'test'}),
        publicIdentity:async()=>({deviceId:'fixture-device',publicKey:'fixture-public'}),
        sign:async({payload})=>{globalThis.gatewayTest.payload=payload;return {signature:'fixture-signature'};}
      });
      export const SecureStorage={
        set:async(k,v)=>globalThis.gatewayTest.cache.set(k,structuredClone(v)),
        get:async k=>globalThis.gatewayTest.cache.get(k),
        remove:async k=>globalThis.gatewayTest.cache.delete(k)
      };
    `}));
  }}]});
const {createGatewayClient}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
test('token refresh network failure uses a valid offline lease but disabled accounts clear it',async t=>{
  const originalFetch=globalThis.fetch;
  t.after(()=>{globalThis.fetch=originalFetch;delete globalThis.gatewayTest;});
  globalThis.gatewayTest={cache:new Map(),elapsed:100};
  let error;
  const user={uid:'a',getIdToken:async()=>{if(error)throw error;return 'test-token';}};
  globalThis.fetch=async()=>({ok:true,json:async()=>({uid:'a',permissions:{read:true,write:true,photos:true,export:true,import:true},issuedAt:Date.now(),expiresAt:Date.now()+3600000})});
  const client=createGatewayClient({getUser:()=>user,endpoint:'https://example.invalid/track',cloudProjectNumber:'123'});
  await client.authorize();
  globalThis.gatewayTest.elapsed=1100;
  error={code:'auth/network-request-failed'};
  assert((await client.authorize({allowOffline:true})).permissions.read);
  error={code:'auth/user-disabled'};
  await assert.rejects(client.authorize({allowOffline:true}),{status:401});
  assert.equal(globalThis.gatewayTest.cache.size,0);
});

test('pilot submits a device signature over the account and exact message only to its own gateway',async t=>{
  const originalFetch=globalThis.fetch;
  t.after(()=>{globalThis.fetch=originalFetch;delete globalThis.gatewayTest;});
  globalThis.gatewayTest={cache:new Map(),elapsed:100};
  const getUser=()=>({uid:'a',getIdToken:async()=> 'pilot-id-token'});
  const pilotProjectId='zerostock-v6-pilot-t1x';
  const endpoint='https://'+pilotProjectId+'.pilot-account.workers.dev/track';
  let sent;
  globalThis.fetch=async (url,init)=>{
    sent=[url,init];
    return {ok:true,json:async()=>({records:[]})};
  };
  const wrong=createGatewayClient({getUser,endpoint:'https://other.pilot-account.workers.dev/track',pilotProjectId});
  await assert.rejects(wrong.request('list'),{status:403});
  assert.equal(sent,undefined);
  const client=createGatewayClient({getUser,endpoint,pilotProjectId});
  assert.deepEqual(JSON.parse(await client.pairingCode()),{uid:'a',deviceId:'fixture-device',publicKey:'fixture-public'});
  await client.request('list');
  assert.equal(sent[0],endpoint);
  const data=JSON.parse(sent[1].body);
  const envelope=JSON.parse(data.message);
  assert.equal(envelope.action,'list');
  assert(Number.isSafeInteger(envelope.issuedAt));
  assert.deepEqual(JSON.parse(globalThis.gatewayTest.payload),['zerostock.track.pilot.v1',pilotProjectId,'a','pilot-id-token',data.message]);
  assert.deepEqual(JSON.parse(data.integrityToken),['fixture-device','fixture-signature']);
});

test('a return approval sequence reuses one fresh device check, but a server denial invalidates it',async t=>{
  const originalFetch=globalThis.fetch;
  t.after(()=>{globalThis.fetch=originalFetch;delete globalThis.gatewayTest;});
  globalThis.gatewayTest={cache:new Map(),elapsed:100};
  let calls=0, allow=true, uid='a';
  const pilotProjectId='zerostock-v6-pilot-t1x';
  const client=createGatewayClient({getUser:()=>({uid,getIdToken:async()=> 'fixture-token'}),
    endpoint:'https://'+pilotProjectId+'.pilot-account.workers.dev/track',pilotProjectId});
  globalThis.fetch=async()=>{
    calls++;
    return allow?{ok:true,json:async()=>({uid,permissions:{read:true,write:true,photos:true,export:false,import:false},
      issuedAt:Date.now(),expiresAt:Date.now()+3600000})}:{ok:false,status:403};
  };
  await Promise.all([client.authorize({allowOffline:true}),client.approve('write',{allowOffline:true})]);
  for(const name of ['read','write','photos','write','photos','read','photos','write','read'])await client.approve(name,{allowOffline:true});
  assert.equal(calls,1);
  allow=false;
  await assert.rejects(client.request('list'),{status:403});
  await assert.rejects(client.approve('write',{allowOffline:true}),{status:403});
  assert.equal(calls,3);
  allow=true;uid='b';
  await client.approve('read');
  assert.equal(calls,4);
});

test('warehouse rehearsal without a pilot ID signs for the isolated endpoint and rejects other configurations',async t=>{
  const {rehearsalProjectId,rehearsalTrackEndpoint}=await import('./warehouse-rehearsal.mjs');
  const originalFetch=globalThis.fetch;
  t.after(()=>{globalThis.fetch=originalFetch;delete globalThis.gatewayTest;});
  globalThis.gatewayTest={cache:new Map(),elapsed:100};
  const getUser=()=>({uid:'stage-user',getIdToken:async()=> 'stage-token'});
  const config={warehouseStaging:true,warehouseStageProjectId:rehearsalProjectId,endpoint:rehearsalTrackEndpoint};
  let request;
  globalThis.fetch=async (url,init)=>{request={url,body:JSON.parse(init.body)};return Response.json({records:[]});};
  for(const bad of [{endpoint:'https://example.invalid/track'},{warehouseStageProjectId:'zerostock-v6-pilot-sk26'},
    {pilotProjectId:'zerostock-v6-pilot-sk26'},{cloudProjectNumber:'123'}]){
    await assert.rejects(createGatewayClient({getUser,config:{...config,...bad}}).request('list'),{status:403});
  }
  assert.equal(request,undefined);
  await createGatewayClient({getUser,config}).request('list');
  assert.equal(request.url,rehearsalTrackEndpoint);
  assert.deepEqual(JSON.parse(globalThis.gatewayTest.payload),['zerostock.track.pilot.v1',rehearsalProjectId,
    'stage-user','stage-token',request.body.message]);
});
