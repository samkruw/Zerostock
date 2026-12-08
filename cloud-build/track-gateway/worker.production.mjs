import {createDeviceApprovalService} from './device-approval-service.mjs';
import {createApprovalHttpHandler} from './device-approval-http.mjs';
import {createStagedWarehouseService} from './browser-warehouse-service.mjs';
import {createProductionDeviceVerifier} from './pilot-device.mjs';
import {productionServerConfiguration,productionWorkerOrigin} from './production-target.mjs';
import {createTrackService} from './service.mjs';
import {createWorkerFirebase} from './worker-firebase.mjs';
import {createWorkerHandler} from './worker-http.mjs';

const androidOrigin='https://localhost';
const controlledRoutes=new Set(['/track','/warehouse','/device-approvals']);
const response=(status,body=null)=>new Response(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});

// Deployment does not imply enablement. No pilot pages, browser booking,
// bootstrap endpoints, fallback database, or public preview host are served.
export function createProductionWorker({createFirebase=env=>createWorkerFirebase(env,{production:true})}={}){
  const bindings=new WeakMap();
  return {async fetch(request,env){
    const {origin,pathname}=new URL(request.url);
    if(origin!==productionWorkerOrigin)return response(404);
    try{productionServerConfiguration(env);}catch{return response(503);}
    if(request.method==='GET'&&pathname==='/healthz')
      return response(200,env.ZS_ANDROID_ACCESS==='enabled'?'configured':'locked');
    if(!controlledRoutes.has(pathname))return response(404);
    if(env.ZS_ANDROID_ACCESS!=='enabled')return response(503);
    if(request.headers.get('origin')!==androidOrigin)return response(403);
    try{
      let handlers=bindings.get(env);
      if(!handlers){
        const {projectId,verifyIdToken,approvalRepository:repository}=createFirebase(env);
        if(projectId!==env.TRACK_PROJECT_ID)throw Error('Project mismatch.');
        const approvals=createDeviceApprovalService({projectId,verifyIdToken,repository,allowedPlatforms:['android']});
        const warehouse=createStagedWarehouseService({projectId,platform:'android',verifyIdToken,repository});
        const verifyDevice=createProductionDeviceVerifier(projectId);
        const track=createTrackService({verifyIdToken,verifyDevice,atomicProfiles:true,repository:{
          transact:work=>repository.transact(state=>work(state.track,state.users))
        }});
        handlers={
          '/device-approvals':createApprovalHttpHandler({allowedOrigins:[androidOrigin],execute:input=>approvals({...input,platform:'android'})}),
          '/warehouse':createApprovalHttpHandler({pathname:'/warehouse',allowedOrigins:[androidOrigin],execute:warehouse}),
          '/track':createWorkerHandler(track)
        };
        bindings.set(env,handlers);
      }
      return await handlers[pathname](request);
    }catch{return response(503);}
  }};
}
export default createProductionWorker();
