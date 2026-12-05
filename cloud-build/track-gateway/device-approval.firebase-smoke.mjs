import {createStagedWarehouseService} from './browser-warehouse-service.mjs';
import {warehouseGatewayOnlyRules} from './warehouse-rules-policy.mjs';
import {createBrowserStockService} from './browser-stock-service.mjs';
import {returnMovementId} from '../android-track/return-stock.mjs';
import {androidTrackWarehouseBookingClient,androidWarehouseMovementClient,warehouseStagingEndpoint} from '../android-track/warehouse-sync.mjs';
import {bookingProofBytes} from './browser-booking-policy.mjs';
import {createRestTrackRepository} from './worker-firebase.mjs';
// Run ONLY with the standalone Auth/RTDB demo configuration, never a live host.
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash,webcrypto,randomUUID,generateKeyPairSync,sign} from 'node:crypto';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getDatabase} from 'firebase-admin/database';
import {createApprovalClient} from '../device-access/approval-client.mjs';
import {createEmulatedApprovalHandler} from './device-approval-firebase.mjs';
import {deviceEnrollmentKey} from './device-approval-service.mjs';

const authHost=process.env.FIREBASE_AUTH_EMULATOR_HOST||'';
const dbHost=process.env.FIREBASE_DATABASE_EMULATOR_HOST||'';
for(const host of [authHost,dbHost])assert.match(host,/^(127\.0\.0\.1|localhost):[1-9][0-9]{0,4}$/,'Use local emulators only.');
const projectId='demo-zerostock-device-approval',origin='https://demo.zerostock.test';
async function key(){
  const pair=await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
  const raw=Buffer.from(await webcrypto.subtle.exportKey('spki',pair.publicKey));
  return {deviceId:createHash('sha256').update(raw).digest('base64url'),publicKey:raw.toString('base64url'),
    sign:async s=>Buffer.from(await webcrypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},
      pair.privateKey,new TextEncoder().encode(s))).toString('base64url')};
}
test('real demo email login, new browser request, atomic admin approval and device revocation',async t=>{
  const app=initializeApp({projectId,databaseURL:'https://'+projectId+'.firebaseio.com',
    credential:{getAccessToken:async()=>({access_token:'owner',expires_in:3600})}},'device-approval-smoke');
  const db=getDatabase(app),auth=getAuth(app);
  const {handle,close}=createEmulatedApprovalHandler({app,allowedOrigins:[origin]});
  t.after(async()=>{close();await deleteApp(app);});
  assert.throws(()=>createEmulatedApprovalHandler({app,allowedOrigins:[origin],env:{}}),/isolierte/);
  const fresh=async label=>{
    const nonce=randomUUID(),email=label+'-'+nonce+'@example.invalid',password=randomUUID()+'.Xy9';
    const account=await auth.createUser({email,password});
    const r=await fetch('http://'+authHost+'/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})});
    assert.equal(r.status,200);
    const token=(await r.json()).idToken;
    assert.equal((await auth.verifyIdToken(token,true)).uid,account.uid);
    return {uid:account.uid,getIdToken:async()=>token};
  };
  const localDatabase='http://'+dbHost;
  const installed=await fetch(localDatabase+'/.settings/rules.json?ns='+projectId,{method:'PUT',
    headers:{Authorization:'Bearer owner','Content-Type':'application/json'},
    body:JSON.stringify({rules:{'.read':false,'.write':false}})});
  assert.equal(installed.status,200);
  const admin=await fresh('admin'),staff=await fresh('staff');
  const adminKey=await key(),staffKey=await key();
  const root=db.ref('deviceAccess');
  const master=deviceEnrollmentKey(admin.uid,adminKey.deviceId),candidate=deviceEnrollmentKey(staff.uid,staffKey.deviceId);
  // Local demo only: seed the first trusted admin. No network bootstrap endpoint.
  await root.set({users:{[admin.uid]:{name:'Demo Admin',role:'admin',active:true},[staff.uid]:{name:'Demo Team',role:'employee',active:true}},
    devices:{[master]:{uid:admin.uid,deviceId:adminKey.deviceId,publicKey:adminKey.publicKey,platform:'browser',label:'Admin',active:true}}});
  const client=(user,k)=>createApprovalClient({projectId,getUser:()=>user,identity:async()=>k,sign:k.sign,
    send:async({idToken,message,signature})=>{
      const r=await handle(new Request(origin+'/device-approvals',{method:'POST',headers:{
        Origin:origin,Authorization:'Bearer '+idToken,'Content-Type':'application/json'
      },body:JSON.stringify({message,signature})}));
      if(!r.ok)throw Object.assign(new Error('Approval response denied'),{status:r.status});
      return r.json();
    }
  });
  const manager=client(admin,adminKey),user=client(staff,staffKey);
  await assert.rejects(user.list(),{status:403});
  const req=await user.request({label:'Browser Team',platform:'browser'});
  assert.equal(req.status,'pending');
  const row=(await manager.list()).requests[0];
  assert.equal(row.code,req.code);
  const pair=await Promise.allSettled([manager.approve(row.requestId),manager.approve(row.requestId)]);
  assert.equal(pair.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(pair.find(r=>r.status==='rejected').reason.status,409);
  assert.deepEqual(await user.status(),{status:'approved'});
  assert.equal((await root.child('devices/'+candidate+'/active').get()).val(),true);
  const directURL=new URL(localDatabase+'/deviceAccess/devices/'+candidate+'/active.json');
  directURL.searchParams.set('ns',projectId);directURL.searchParams.set('auth',await staff.getIdToken());
  const direct=await fetch(directURL,
    {method:'PUT',headers:{'Content-Type':'application/json'},
      body:'false'});
  assert([401,403].includes(direct.status),'expected direct write denial, HTTP '+direct.status);
  assert.equal((await root.child('devices/'+candidate+'/active').get()).val(),true);
  await manager.revoke(candidate);
  assert.deepEqual(await user.status(),{status:'revoked'});
  const androidPair=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  const raw=androidPair.publicKey.export({type:'spki',format:'der'});
  const androidKey={deviceId:createHash('sha256').update(raw).digest('base64url'),
    publicKey:raw.toString('base64url'),sign:async message=>sign('sha256',Buffer.from(message),androidPair.privateKey).toString('base64url')};
  const phone=client(staff,androidKey);
  const phoneRequest=await phone.request({label:'Android Test',platform:'android'});
  const phoneRow=(await manager.list()).requests.find(item=>item.platform==='android');
  assert.equal(phoneRow.code,phoneRequest.code);
  assert.equal((await manager.approve(phoneRow.requestId)).status,'approved');
  assert.deepEqual(await phone.status(),{status:'approved'});
  assert.deepEqual(await user.status(),{status:'revoked'});
  await auth.updateUser(staff.uid,{disabled:true});
  await assert.rejects(user.status(),{status:401});
  assert.equal((await root.child('devices/'+candidate+'/active').get()).val(),false);
  assert.equal((await db.ref('cartons').get()).exists(),false);
  await db.ref('cartons/C').setWithPriority({stock:8},4);
  const apple=await key();
  const legacyId=deviceEnrollmentKey(admin.uid,apple.deviceId);
  await db.ref('users/'+admin.uid).set({name:'Pilot Admin',role:'admin',active:true});
  await db.ref('containerTrack/pilotDevices/'+legacyId).set({uid:admin.uid,publicKey:apple.publicKey,active:true});
  const rest=createRestTrackRepository(async (path,options)=>{
    const url=new URL(localDatabase+'/'+path+'.json');
    url.searchParams.set('ns',projectId);
    if(options.exportFormat)url.searchParams.set('format','export');
    return fetch(url,{method:options.method,body:options.body,headers:{...options.headers,Authorization:'Bearer owner'}});
  },{accessPilot:true});
  await rest.transact(state=>{assert.equal(state.users[admin.uid].role,'admin');state.devices[legacyId].active=false;});
  assert.equal((await db.ref('containerTrack/pilotDevices/'+legacyId+'/active').get()).val(),false);
  // Keep the existing carton's value and priority in the same pilot root and
  // check that a live browser enrollment permits only the separate test stock.
  const browserId=deviceEnrollmentKey(admin.uid,adminKey.deviceId);
  await db.ref('containerTrack/deviceApproval/browserDevices/'+browserId).set({
    uid:admin.uid,deviceId:adminKey.deviceId,active:true,platform:'browser',publicKey:adminKey.publicKey});
  const stock=createBrowserStockService({projectId,verifyIdToken:async token=>auth.verifyIdToken(token,true),repository:rest});
  const body=JSON.stringify({type:'in',qty:2,operationId:randomUUID()});
  const browser=async(action,challenge)=>stock({idToken:await admin.getIdToken(),
    message:JSON.stringify({action,body,browserId:adminKey.deviceId,challengeId:challenge?.challengeId}),
    signature:challenge?await adminKey.sign(bookingProofBytes(challenge)):undefined});
  assert.equal((await browser('commit',await browser('prepare'))).stock,2);
  assert.equal((await browser('commit',await browser('prepare'))).status,'duplicate');
  assert.equal((await db.ref('browserStockPilot/stock').get()).val(),2);
  const pilotRules=await readFile(new URL('../../docs/pilot-database.rules.json',import.meta.url),'utf8');
  const rulesUpdate=await fetch(localDatabase+'/.settings/rules.json?ns='+projectId,{method:'PUT',
    headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:pilotRules});
  assert.equal(rulesUpdate.status,200);
  const protectedPath=new URL(localDatabase+'/browserStockPilot/stock.json');
  protectedPath.searchParams.set('ns',projectId);protectedPath.searchParams.set('auth',await admin.getIdToken());
  const readStock=await fetch(protectedPath);
  assert([401,403].includes(readStock.status),'expected direct read denial');
  const writeStock=await fetch(protectedPath,{method:'PUT',headers:{'Content-Type':'application/json'},body:'999'});
  assert([401,403].includes(writeStock.status),'expected direct write denial');
  const strictRules=await fetch(localDatabase+'/.settings/rules.json?ns='+projectId,{method:'PUT',
    headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify(warehouseGatewayOnlyRules(JSON.parse(pilotRules)))});
  assert.equal(strictRules.status,200);
  await db.ref('cartons/BOX').set({id:'BOX',article:'001',name:'Karton',kind:'carton',location:'TEST',stock:4,warn:1,min:0});
  const stage=createStagedWarehouseService({projectId,verifyIdToken:async token=>auth.verifyIdToken(token,true),repository:rest});
  const stageBody=JSON.stringify({articleId:'BOX',type:'out',qty:1,operationId:randomUUID()});
  const stageCall=async(action,challenge)=>stage({idToken:await admin.getIdToken(),
    message:JSON.stringify({action,body:stageBody,browserId:adminKey.deviceId,challengeId:challenge?.challengeId}),
    signature:challenge?await adminKey.sign(bookingProofBytes(challenge)):undefined});
  const receipt=await stageCall('commit',await stageCall('prepare'));
  assert.equal(receipt.stock,3);
  assert.equal((await db.ref('movements/'+receipt.movementId+'/stockAfter').get()).val(),3);
  const deviceHandle=deviceEnrollmentKey(admin.uid,androidKey.deviceId);
  await db.ref('containerTrack/pilotDevices/'+deviceHandle).set({uid:admin.uid,publicKey:androidKey.publicKey,active:true});
  const sharedAndroid=createStagedWarehouseService({projectId,platform:'android',
    verifyIdToken:async token=>auth.verifyIdToken(token,true),repository:rest});
  const androidClient=androidWarehouseMovementClient({projectId,getUser:()=>admin,getDevice:async()=>androidKey,sign:androidKey.sign,
    request:async (url,init)=>{
      assert.equal(url,warehouseStagingEndpoint);
      const {message,signature}=JSON.parse(init.body);
      try{return Response.json(await sharedAndroid({idToken:init.headers.Authorization.slice(7),message,signature}));}
      catch(error){return new Response(null,{status:error.status||503});}
    }});
  const androidMove={id:randomUUID(),ts:Date.now(),cartonId:'BOX',article:'001',articleKind:'carton',type:'out',qty:1,userId:admin.uid};
  assert.deepEqual(await androidClient(androidMove),{serverId:androidMove.id,stockAfter:2});
  assert.deepEqual(await androidClient(androidMove),{serverId:androidMove.id,stockAfter:2});
  assert.equal((await db.ref('cartons/BOX/stock').get()).val(),2);
  assert.equal((await db.ref('movements/'+androidMove.id+'/stockAfter').get()).val(),2);
  const kt='KT0007',jobId=randomUUID(),createdAt=Date.now()-500;
  const job={jobId,kt,mode:'return',createdAt,operationDate:'2026-12-05',reference:'Demo',
    containers:[{cartonId:'CT',number:'0003',type:'400',completedAt:createdAt+400}]};
  const trackKey=(kind,id)=>'containerTrack/records/'+kind+':'+createHash('sha256').update(id).digest('hex');
  await db.ref(trackKey('order',kt)).set({kind:'order',id:kt,kt,revision:1,bodyJSON:JSON.stringify({kt})});
  await db.ref(trackKey('job',jobId)).set({kind:'job',id:jobId,kt,revision:1,bodyJSON:JSON.stringify(job)});
  await db.ref('cartons/CT').set({id:'CT',article:'400',name:'Container',kind:'container',location:'TEST',stock:0,warn:0,min:0});
  const trackClient=androidTrackWarehouseBookingClient({projectId,getUser:()=>admin,getDevice:async()=>androidKey,sign:androidKey.sign,
    request:async (url,init)=>{
      assert.equal(url,warehouseStagingEndpoint);
      const {message,signature}=JSON.parse(init.body);
      try{return Response.json(await sharedAndroid({idToken:init.headers.Authorization.slice(7),message,signature}));}
      catch(error){return new Response(null,{status:error.status||503});}
    }});
  const receiptId=returnMovementId(job,0),trackSpec={id:receiptId,jobId,index:0,revision:1,mode:'return'};
  assert.deepEqual(await trackClient(trackSpec,admin.uid),{pending:false});
  assert.deepEqual(await trackClient(trackSpec,admin.uid),{pending:false});
  assert.equal((await db.ref('cartons/CT/stock').get()).val(),1);
  assert.deepEqual((await db.ref('movements/'+receiptId+'/serialNumbers').get()).val(),['0003']);
  assert.equal((await db.ref('movements/'+receiptId+'/order').get()).val(),kt);
  const protectedCarton=new URL(localDatabase+'/cartons/BOX/stock.json');
  protectedCarton.searchParams.set('ns',projectId);protectedCarton.searchParams.set('auth',await admin.getIdToken());
  const directCarton=await fetch(protectedCarton,{method:'PUT',headers:{'Content-Type':'application/json'},body:'999'});
  assert([401,403].includes(directCarton.status),'expected direct writing denied under staging rules');
  const carton=await db.ref('cartons/C').get();
  assert.deepEqual(carton.val(),{stock:8});assert.equal(carton.getPriority(),4);
});
