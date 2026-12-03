import {createServer} from 'node:http';
import {initializeApp,applicationDefault} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getDatabase} from 'firebase-admin/database';
import {createTrackService} from './service.mjs';
import {createFirebaseRepository} from './repository.mjs';
import {createHttpHandler} from './http.mjs';
import {fail} from './policy.mjs';
import {createPilotDeviceVerifier,pilotServerConfiguration} from './pilot-device.mjs';

const {projectId,databaseURL,port,host}=pilotServerConfiguration(process.env);
const app=initializeApp({credential:applicationDefault(),projectId,databaseURL});
const database=getDatabase(app);
const execute=createTrackService({
  verifyIdToken:async token=>{
    try{return await getAuth(app).verifyIdToken(token,true);}
    catch(error){
      const invalid=['auth/argument-error','auth/invalid-id-token','auth/id-token-expired','auth/id-token-revoked','auth/user-disabled','auth/user-not-found','auth/tenant-id-mismatch'];
      fail(invalid.includes(error?.code)?401:503,'Anmeldung derzeit nicht verfügbar.');
    }
  },
  verifyDevice:createPilotDeviceVerifier(projectId),
  readProfile:async uid=>(await database.ref('users/'+uid).get()).val(),
  repository:createFirebaseRepository(database)
});
const handler=createHttpHandler(execute);
const server=createServer((req,res)=>{
  if(req.method==='GET'&&req.url==='/healthz'){
    res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});
    res.end('ok');
    return;
  }
  return handler(req,res);
});
server.requestTimeout=30000;server.headersTimeout=15000;
server.setTimeout(30000,socket=>socket.destroy());
server.listen(port,host,()=>console.log('ZeroStock pilot gateway started.'));
