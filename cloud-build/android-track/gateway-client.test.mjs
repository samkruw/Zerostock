import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const bundle=await build({entryPoints:[new URL('./gateway-client.mjs',import.meta.url).pathname],bundle:true,format:'esm',write:false,
  plugins:[{name:'native-security-adapters',setup(build){
    build.onResolve({filter:/^(@capacitor|@aparajita)\//},args=>({path:args.path,namespace:'fake'}));
    build.onLoad({filter:/.*/,namespace:'fake'},()=>({contents:`
      export const Capacitor={getPlatform:()=> 'android'};
      export const registerPlugin=()=>({clock:async()=>({boot:1,elapsed:globalThis.gatewayTest.elapsed}),attest:async()=>({token:'test'})});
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
