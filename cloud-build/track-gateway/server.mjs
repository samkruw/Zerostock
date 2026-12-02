import {createServer} from 'node:http';
import {initializeApp,applicationDefault} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getDatabase} from 'firebase-admin/database';
import {GoogleAuth} from 'google-auth-library';
import {createTrackService} from './service.mjs';
import {createFirebaseRepository} from './repository.mjs';
import {createHttpHandler} from './http.mjs';
import {appPackage,fail} from './policy.mjs';

const projectId=process.env.TRACK_PROJECT_ID;
const databaseURL=process.env.TRACK_DATABASE_URL;
const port=Number(process.env.PORT||8787);
if(!projectId||!databaseURL||!/^https:\/\/[a-z0-9-]+\.(?:firebasedatabase\.app|firebaseio\.com)\/?$/.test(databaseURL)||
   !Number.isInteger(port)||port<1||port>65535)throw Error('Configure TRACK_PROJECT_ID, TRACK_DATABASE_URL and PORT.');
if(process.env.FIREBASE_DATABASE_EMULATOR_HOST||process.env.FIREBASE_AUTH_EMULATOR_HOST)throw Error('Production adapter cannot use emulator environment overrides.');
const app=initializeApp({credential:applicationDefault(),projectId,databaseURL});
const database=getDatabase(app);
const google=new GoogleAuth({scopes:['https://www.googleapis.com/auth/playintegrity']});
const service=createTrackService({
  verifyIdToken:async token=>{
    try{return await getAuth(app).verifyIdToken(token,true);}
    catch(error){
      const invalid=['auth/argument-error','auth/invalid-id-token','auth/id-token-expired','auth/id-token-revoked','auth/user-disabled','auth/user-not-found','auth/tenant-id-mismatch'];
      fail(invalid.includes(error?.code)?401:503,'Anmeldung derzeit nicht verfügbar.');
    }
  },
  decodeIntegrity:async token=>{
    try{
      const client=await google.getClient();
      const result=await client.request({url:'https://playintegrity.googleapis.com/v1/'+appPackage+':decodeIntegrityToken',
        method:'POST',data:{integrity_token:token},timeout:15000});
      return result.data.tokenPayloadExternal;
    }catch(error){
      const status=Number(error?.response?.status||error?.code);
      if(!status||[401,429,500,502,503,504].includes(status))fail(503,'Gerätenachweis derzeit nicht verfügbar.');
      fail(403,'Android-Nachweis ungültig.');
    }
  },
  readProfile:async uid=>(await database.ref('users/'+uid).get()).val(),
  repository:createFirebaseRepository(database)
});
const server=createServer(createHttpHandler(service));
server.requestTimeout=30000;server.headersTimeout=15000;
server.setTimeout(30000,socket=>socket.destroy());
server.listen(port,process.env.TRACK_BIND_HOST||'127.0.0.1',()=>console.log('Container Track gateway started.'));
