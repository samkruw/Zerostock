import {fieldProjectId,fieldWorkerOrigin,fieldDatabaseURL} from '../android-track/warehouse-field.mjs';
import {createDeviceApprovalService} from './device-approval-service.mjs';
import {createApprovalHttpHandler} from './device-approval-http.mjs';
import {createPilotDeviceVerifier} from './pilot-device.mjs';
import {createTrackService} from './service.mjs';
import {createStagedWarehouseService} from './browser-warehouse-service.mjs';
import {createWorkerFirebase} from './worker-firebase.mjs';
import {createWorkerHandler} from './worker-http.mjs';

const origin='https://localhost', headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const plain=(body,status)=>new Response(body,{status,headers});
export function createFieldWorker({connect=createWorkerFirebase}={}){
  let known,handlers;
  return {async fetch(request,env){
    const url=new URL(request.url);
    if(url.origin!==fieldWorkerOrigin)return plain(null,404);
    if(env.TRACK_PROJECT_ID!==fieldProjectId||env.TRACK_DATABASE_URL!==fieldDatabaseURL)return plain(null,503);
    if(request.method==='GET'&&url.pathname==='/healthz')return plain('ok',200);
    if(!['/track','/device-approvals','/warehouse-staging'].includes(url.pathname))return plain(null,404);
    if(request.headers.get('Origin')!==origin)return plain(null,403);
    if(known!==env||!handlers){
      // Do not acquire an upstream credential until an authenticated handler needs it.
      let firebase,track,devices,warehouse;
      const get=()=>firebase??=connect(env);
      handlers={
        '/track':createWorkerHandler(input=>{
          const fb=get();
          if(!track)track=createTrackService({...fb,verifyDevice:createPilotDeviceVerifier(fieldProjectId)});
          return track(input);
        }),
        '/device-approvals':createApprovalHttpHandler({allowedOrigins:[origin],execute:input=>{
          const fb=get();
          if(!devices)devices=createDeviceApprovalService({projectId:fieldProjectId,verifyIdToken:fb.verifyIdToken,
            repository:fb.approvalRepository,allowedPlatforms:['android']});
          return devices({...input,platform:'android'});
        }}),
        '/warehouse-staging':createApprovalHttpHandler({pathname:'/warehouse-staging',allowedOrigins:[origin],execute:input=>{
          const fb=get();
          if(!warehouse)warehouse=createStagedWarehouseService({projectId:fieldProjectId,platform:'android',
            verifyIdToken:fb.verifyIdToken,repository:fb.approvalRepository});
          return warehouse(input);
        }})
      };
      known=env;
    }
    return handlers[url.pathname](request);
  }};
}
export default createFieldWorker();
