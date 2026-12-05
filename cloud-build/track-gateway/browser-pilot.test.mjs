import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash,generateKeyPairSync,sign,webcrypto} from 'node:crypto';
import {browserPilotResponse} from './browser-pilot-http.mjs';
import {createApprovalHttpHandler} from './device-approval-http.mjs';
import {createDeviceApprovalService,deviceEnrollmentKey} from './device-approval-service.mjs';
import {pilotApprovalState} from './pilot-approval-repository.mjs';
import {createApprovalClient} from '../device-access/approval-client.mjs';
import {createBrowserApprovalClient} from '../device-access/browser-approval-client.mjs';

const projectId='zerostock-v6-pilot-sk26',android='https://localhost';
const origin='https://zerostock-v6-pilot-sk26.blackwhitereligion.workers.dev';
const env={TRACK_PROJECT_ID:projectId,TRACK_BROWSER_API_KEY:'AIzaTestOnlyAAAAAAAAAAAAAAAABC123'};
test('browser pilot is opt-in, pinned to the pilot origin, and shows the isolated practice article',async()=>{
  const r=(path,config=env,domain=origin)=>browserPilotResponse(new Request(domain+path),config);
  assert.equal(r('/browser-pilot/',{}).status,404);
  assert.equal(r('/browser-pilot/',{...env,TRACK_PROJECT_ID:'another-project'}).status,404);
  assert.equal(r('/browser-pilot/',env,'https://other.example').status,404);
  assert.equal(r('/browser-pilot/anything').status,404);
  assert.equal(r('/browser-pilot').headers.get('location'),origin+'/browser-pilot/');
  const page=r('/browser-pilot/');
  assert.match(page.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  assert.equal(page.headers.get('cache-control'),'no-store');
  assert.match(await page.text(),/Dein echter Bestand bleibt unverändert/);
  assert.deepEqual(Object.keys(await r('/browser-pilot/config.json',{...env,TRACK_SERVICE_KEY:'undisclosed'}).json()).sort(),['apiKey','projectId']);
  assert.match(r('/browser-pilot/browser-identity.mjs').headers.get('content-type'),/javascript/);
  assert.equal(r('/track'),null);
});
const encoded=buf=>Buffer.from(buf).toString('base64url');
test('existing Android admin approves and revokes browser; browser key stays out of Android enrollments',async()=>{
  const kp=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  const pub=kp.publicKey.export({type:'spki',format:'der'});
  const a={deviceId:encoded(createHash('sha256').update(pub).digest()),publicKey:encoded(pub)};
  const admin=deviceEnrollmentKey('admin',a.deviceId);
  const root={users:{admin:{active:true,role:'admin'},staff:{active:true,role:'employee'}},cartons:{C:{stock:8}},
    containerTrack:{pilotDevices:{[admin]:{uid:'admin',publicKey:a.publicKey,active:true}}}};
  const service=createDeviceApprovalService({projectId,verifyIdToken:async token=>({uid:token}),repository:{transact:async cb=>pilotApprovalState(root,cb)}});
  const handle=createApprovalHttpHandler({allowedOrigins:[origin,android],execute:input=>service({...input,platform:input.origin===origin?'browser':'android'})});
  const transport=(clientOrigin, url, init)=>{
    const headers=new Headers(init.headers);headers.set('origin',clientOrigin);
    return handle(new Request(url,{...init,headers}));
  };
  const manager=createApprovalClient({projectId,getUser:()=>({uid:'admin',getIdToken:async()=> 'admin'}),identity:async()=>a,
    sign:async payload=>encoded(sign('sha256',Buffer.from(payload),kp.privateKey)),
    send:async({idToken,message,signature})=>{
      const r=await transport(android,android+'/device-approvals',{method:'POST',headers:{Authorization:'Bearer '+idToken,'Content-Type':'application/json'},
        body:JSON.stringify({message,signature})});
      if(!r.ok)throw Object.assign(Error(),{status:r.status});return r.json();
    }});
  const pair=await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
  const spki=await webcrypto.subtle.exportKey('spki',pair.publicKey),fingerprint=encoded(await webcrypto.subtle.digest('SHA-256',spki));
  const publicKey=encoded(spki);
  const client=createBrowserApprovalClient({origin,projectId,getUser:()=>({uid:'staff',getIdToken:async()=> 'staff'}),
    fetcher:(url,init)=>transport(origin,url,init),
    makeIdentity:()=>({identity:async()=>({deviceId:fingerprint,publicKey}),
      sign:async text=>encoded(await webcrypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},pair.privateKey,new TextEncoder().encode(text)))})});
  assert.deepEqual(await client.status(),{status:'not-requested'});
  const request=await client.request();
  const row=(await manager.list()).requests[0];
  assert.equal(row.platform,'browser');assert.match(row.code,/^[0-9]{6}$/);assert.equal(row.code,request.code);
  await manager.approve(row.requestId);
  const id=deviceEnrollmentKey('staff',fingerprint);
  assert.deepEqual(await client.status(),{status:'approved'});
  assert.equal(root.containerTrack.deviceApproval.browserDevices[id].active,true);
  assert.equal(root.containerTrack.pilotDevices[id],undefined);
  await assert.rejects(manager.revoke(admin),{status:409});
  await manager.revoke(id);
  assert.deepEqual(await client.status(),{status:'revoked'});
  assert.equal(root.cartons.C.stock,8);
});
