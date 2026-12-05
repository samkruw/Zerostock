import {getAuth} from 'firebase-admin/auth';
import {getDatabase} from 'firebase-admin/database';
import {createFirebaseRepository} from './repository.mjs';
import {createDeviceApprovalService} from './device-approval-service.mjs';
import {createApprovalHttpHandler} from './device-approval-http.mjs';
import {fail} from './policy.mjs';

const deniedCodes=new Set(['auth/argument-error','auth/invalid-id-token','auth/id-token-expired',
  'auth/id-token-revoked','auth/user-disabled','auth/user-not-found','auth/tenant-id-mismatch']);
const loopback=/^(127\.0\.0\.1|localhost):[1-9][0-9]{0,4}$/;

// This entry point is restricted to two local emulators and this exact demo
// project. It cannot be used to start an endpoint against production.
export function createEmulatedApprovalHandler({app,allowedOrigins,env=process.env}){
  const projectId='demo-zerostock-device-approval';
  if(app.options.projectId!==projectId||app.options.databaseURL!=='https://'+projectId+'.firebaseio.com'||
     !loopback.test(env.FIREBASE_DATABASE_EMULATOR_HOST||'')||!loopback.test(env.FIREBASE_AUTH_EMULATOR_HOST||'')||
     env.FIREBASE_DATABASE_EMULATOR_HOST!==process.env.FIREBASE_DATABASE_EMULATOR_HOST||
     env.FIREBASE_AUTH_EMULATOR_HOST!==process.env.FIREBASE_AUTH_EMULATOR_HOST)
    throw Error('Gerätefreigabe benötigt das isolierte lokale Firebase-Demoprojekt.');
  const repository=createFirebaseRepository(getDatabase(app),'deviceAccess');
  const execute=createDeviceApprovalService({projectId,repository,verifyIdToken:async token=>{
    try{return await getAuth(app).verifyIdToken(token,true);}
    catch(error){fail(deniedCodes.has(error?.code)?401:503,'Anmeldung nicht verfügbar.');}
  }});
  return {handle:createApprovalHttpHandler({execute,allowedOrigins}),close:repository.close};
}
