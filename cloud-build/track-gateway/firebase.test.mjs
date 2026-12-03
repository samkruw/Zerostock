import {test} from 'node:test';
import {generateKeyPairSync,sign} from 'node:crypto';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getDatabase} from 'firebase-admin/database';
import {createTrackService} from './service.mjs';
import {createFirebaseRepository} from './repository.mjs';
import {createRestTrackRepository} from './worker-firebase.mjs';
import {suggestWarehouseContainers, trackOrderStatuses} from '../android-track/model.mjs';
import {createTrackStore} from '../android-track/store.mjs';
import {appPackage,requestHash} from './policy.mjs';

import {createPilotDeviceVerifier,pilotEnrollmentId,pilotPublicKey} from './pilot-device.mjs';

const host=process.env.FIREBASE_DATABASE_EMULATOR_HOST;
const certificate=Buffer.from('ea278794174af099e57faae01bc8c209a0fbc4fd95dfb3b702d8fa75a9436f8a','hex').toString('base64url');
const all={read:true,write:true,photos:true,export:true,import:true};
function sqlite(){
  const db=new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE track_records(uid TEXT,kind TEXT,id TEXT,kt TEXT,revision INTEGER,body TEXT,PRIMARY KEY(uid,kind,id));
    CREATE TABLE track_events(seq INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT,event_id TEXT,kind TEXT,record_id TEXT,kt TEXT,base_revision INTEGER,created_at INTEGER,state TEXT,body TEXT,UNIQUE(uid,event_id));`);
  return {query:async(s,v=[])=>db.prepare(s).all(...v),run:async(s,v=[])=>db.prepare(s).run(...v),
    begin:async()=>db.exec('BEGIN'),commit:async()=>db.exec('COMMIT'),rollback:async()=>db.exec('ROLLBACK')};
}
test('real Firebase transactions synchronize two offline SQLite devices and respect revoked rights',{skip:!host},async t=>{
  assert.match(host,/^(127\.0\.0\.1|localhost):\d+$/);
  const app=initializeApp({projectId:'demo-zerostock-articles',databaseURL:'https://demo-zerostock-articles.firebaseio.com',
    credential:{getAccessToken:async()=>({access_token:'owner',expires_in:3600})}},'gateway-test');
  const db=getDatabase(app);
  t.after(()=>deleteApp(app));
  await db.ref().set({users:{admin:{role:'admin'},a:{role:'employee'},b:{role:'employee'}},cartons:{C:{stock:100,name:'Pilot-Container',containerUnits:{test:{number:'0003', reference:'KT0007'}}}},containerTrack:{grants:{a:all,b:all}}});
  const execute=createTrackService({repository:createFirebaseRepository(db),
    readProfile:async uid=>(await db.ref('users/'+uid).get()).val(),
    verifyIdToken:async token=>({uid:token}),
    decodeIntegrity:async hash=>({requestDetails:{requestPackageName:appPackage,requestHash:hash,timestampMillis:String(Date.now())},
      appIntegrity:{packageName:appPackage,appRecognitionVerdict:'PLAY_RECOGNIZED',certificateSha256Digest:[certificate]},
      deviceIntegrity:{deviceRecognitionVerdict:['MEETS_DEVICE_INTEGRITY']}})});
  async function request(uid,action,input={}){
    const message=JSON.stringify({action,input,nonce:crypto.randomUUID()});
    return execute({idToken:uid,message,integrityToken:requestHash(uid,uid,message)});
  }
  let loseResponse=false;
  const makeStore=uid=>createTrackStore({uid,can:()=>true,isCurrent:()=>true,database:sqlite(),gateway:{
    sync:async event=>{const result=await request(uid,'sync',event);if(loseResponse){loseResponse=false;throw Error('Lost response');}return result;},
    list:()=>request(uid,'list')
  }});
  const a=makeStore('a'),b=makeStore('b');
  await Promise.all([a.ensureOrder('KT0007'),b.ensureOrder('KT0007')]);
  await Promise.all([a.sync(),b.sync()]);
  const roots=(await db.ref('containerTrack/records').get()).val();
  assert.equal(Object.keys(roots).length,1);
  const carton={id:'C',...(await db.ref('cartons/C').get()).val()};
  const selected=suggestWarehouseContainers('KT0007',{cartons:[carton]})[0];
  assert.equal(selected.number,'0003');
  const initial={jobId:'job',mode:'return',reference:'0001',containers:[
    {number:selected.number,type:selected.type,cartonId:selected.cartonId,completedAt:Date.now()}
  ]};
  await a.saveJob('KT0007',initial);
  loseResponse=true;await assert.rejects(a.sync(),/Lost response/);await a.sync();
  assert.equal(Object.keys((await db.ref('containerTrack/events').get()).val()).length,3);
  await b.sync();
  assert.deepEqual(trackOrderStatuses('KT0007',(await b.getOrder('KT0007')).jobs),[
    {number:'0003',type:'Pilot-Container',mode:'return',completed:true}
  ]);
  const beforeA=await a.getJob('job'),beforeB=await b.getJob('job');
  await a.saveJob('KT0007',{...beforeA,reference:'first'});
  await b.saveJob('KT0007',{...beforeB,reference:'second'});
  const writes=await Promise.allSettled([a.sync(),b.sync()]);
  assert.equal(writes.filter(v=>v.status==='fulfilled').length,1);
  assert.equal(writes.find(v=>v.status==='rejected').reason.status,409);
  const winner=(await request('a','list')).records.find(r=>r.kind==='job');
  assert.equal(winner.revision,2);
  await request('admin','setGrants',{uid:'a',permissions:{...all,write:false}});
  await a.ensureOrder('KT0008');
  await assert.rejects(a.sync(),{status:403});
  assert.equal((await db.ref('cartons/C/stock').get()).val(),100);
  assert((await b.listHistory('KT0007')).length>=3);
});

test('pilot P-256 devices synchronize KT over the Worker REST adapter against real RTDB and cannot backdate revocation',{skip:!host},async t=>{
  assert.match(host,/^(127\.0\.0\.1|localhost):\d+$/);
  const app=initializeApp({projectId:'demo-zerostock-articles',databaseURL:'https://demo-zerostock-articles.firebaseio.com',
    credential:{getAccessToken:async()=>({access_token:'owner',expires_in:3600})}},'pilot-gateway-test');
  const db=getDatabase(app);
  t.after(()=>deleteApp(app));
  const makeDevice=()=>{
    const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
    const encoded=publicKey.export({type:'spki',format:'der'}).toString('base64url');
    return {privateKey,publicKey:encoded,id:pilotPublicKey(encoded).id};
  };
  const aKey=makeDevice(), bKey=makeDevice();
  const aId=pilotEnrollmentId('a',aKey.id), bId=pilotEnrollmentId('b',bKey.id);
  const pilotProject='zerostock-v6-pilot-demo';
  await db.ref().set({users:{a:{role:'employee'},b:{role:'employee'}},
    cartons:{C:{stock:10}},containerTrack:{grants:{a:all,b:all},pilotDevices:{
      [aId]:{uid:'a',active:true,publicKey:aKey.publicKey},
      [bId]:{uid:'b',active:true,publicKey:bKey.publicKey}
    }}});
  const execute=createTrackService({
    repository:createRestTrackRepository((path,opts)=>{
      const url=new URL('http://'+host+'/'+path+'.json');
      url.searchParams.set('ns','demo-zerostock-articles');
      url.searchParams.set('auth','owner'); // Emulator-only admin credential.
      return fetch(url,{...opts,redirect:'error'});
    }),
    readProfile:async uid=>(await db.ref('users/'+uid).get()).val(),
    verifyIdToken:async token=>({uid:token}),
    verifyDevice:createPilotDeviceVerifier(pilotProject)
  });
  const packet=(uid, key, action,input={})=>{
    const message=JSON.stringify({action,input,nonce:crypto.randomUUID(),issuedAt:Date.now()});
    const payload=Buffer.from(JSON.stringify(['zerostock.track.pilot.v1',pilotProject,uid,uid,message]));
    const proof=sign('sha256',payload,key.privateKey).toString('base64url');
    return {idToken:uid,message,integrityToken:JSON.stringify([key.id,proof])};
  };
  const a=createTrackStore({uid:'a',can:()=>true,isCurrent:()=>true,database:sqlite(),gateway:{
    sync:input=>execute(packet('a',aKey,'sync',input)),list:()=>execute(packet('a',aKey,'list'))
  }});
  const b=createTrackStore({uid:'b',can:()=>true,isCurrent:()=>true,database:sqlite(),gateway:{
    sync:input=>execute(packet('b',bKey,'sync',input)),list:()=>execute(packet('b',bKey,'list'))
  }});
  await a.saveJob('KT0012',{jobId:'pilot',mode:'return',reference:'PILOT',containers:[{number:'0004',type:'Testbox',completedAt:1}]});
  await a.sync();await b.sync();
  assert.deepEqual(trackOrderStatuses('KT0012',(await b.getOrder('KT0012')).jobs),
    [{number:'0004',type:'Testbox',mode:'return',completed:true}]);
  const prepared=packet('a',aKey,'list');
  await db.ref('containerTrack/pilotDevices/'+aId+'/active').set(false);
  await assert.rejects(execute(prepared),{status:403});
  assert.equal((await db.ref('cartons/C/stock').get()).val(),10);
});
