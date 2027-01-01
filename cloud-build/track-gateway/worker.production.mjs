import {createProductionReadGate} from './production-read-gate.mjs';
import {createDeviceApprovalService} from './device-approval-service.mjs';
import {createApprovalHttpHandler} from './device-approval-http.mjs';
import {createStagedWarehouseService} from './browser-warehouse-service.mjs';
import {createProductionDeviceVerifier} from './pilot-device.mjs';
import {productionServerConfiguration,productionWorkerOrigin} from './production-target.mjs';
import {createTrackService} from './service.mjs';
import {createWorkerFirebase} from './worker-firebase.mjs';
import {createWorkerHandler} from './worker-http.mjs';
import {browserProductionResponse} from './browser-production-http.mjs';
import {productionSessionHandler} from './production-session-http.mjs';

const androidOrigin='https://localhost';
const controlledRoutes=new Set(['/track','/warehouse','/device-approvals','/browser-warehouse','/session','/read-gate']);
const response=(status,body=null)=>new Response(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});

// Deployment does not imply enablement. The browser booking candidate has a
// separate deny-by-default flag and the exact same-origin production host.
// No pilot pages, bootstrap endpoints, fallback database or public preview host.
export function createProductionWorker({createFirebase=env=>createWorkerFirebase(env,{production:true})}={}){
  const bindings=new WeakMap();
  return {async fetch(request,env){
    const {origin,pathname}=new URL(request.url);
    if(origin!==productionWorkerOrigin)return response(404);
    const browserPage=browserProductionResponse(request,env);
    if(browserPage)return browserPage;
    try{productionServerConfiguration(env);}catch{return response(503);}
    if(request.method==='GET'&&pathname==='/healthz')
      return response(200,env.ZS_ANDROID_ACCESS==='enabled'?'configured':'locked');
    if(!controlledRoutes.has(pathname))return response(404);
    if(env.ZS_ANDROID_ACCESS!=='enabled')return response(503);
    const caller=request.headers.get('origin');
    const browserEnabled=env.ZS_BROWSER_ACCESS==='enabled';
    if(pathname==='/browser-warehouse'&&!browserEnabled)return response(503);
    const browserRoute=pathname==='/browser-warehouse'||pathname==='/device-approvals'||pathname==='/read-gate';
    const fromBrowser=caller===productionWorkerOrigin;
    if(pathname==='/browser-warehouse'?!fromBrowser:caller!==androidOrigin&&!(browserRoute&&fromBrowser&&browserEnabled))return response(403);
    try{
      let handlers=bindings.get(env);
      if(!handlers){
        const {projectId,verifyIdToken,readOwnProfile,lookupProductionUser,approvalRepository:repository}=createFirebase(env);
        if(projectId!==env.TRACK_PROJECT_ID)throw Error('Project mismatch.');
        const approvals=createDeviceApprovalService({projectId,verifyIdToken,repository,allowedPlatforms:['android','browser'],allowUnregisteredAndroidStatus:true,enableUserManagement:true,enableCustomerPlanning:true,lookupProductionUser});
        const warehouse=createStagedWarehouseService({projectId,platform:'android',verifyIdToken,repository});
        const browserWarehouse=createStagedWarehouseService({projectId,platform:'browser',verifyIdToken,repository,allowBrowserSnapshot:true,allowBrowserCatalog:true});
        const verifyDevice=createProductionDeviceVerifier(projectId);
        const track=createTrackService({verifyIdToken,verifyDevice,atomicProfiles:true,productionSharedOnly:true,repository:{
          transact:work=>repository.transact(state=>work(state.track,state.users))
        }});
        const gate=createProductionReadGate({projectId,verifyIdToken,readGate:id=>repository.readGate(id),readDevice:(id,platform)=>repository.readGateDevice(id,platform),readOwnProfile});
        handlers={
          '/read-gate':createApprovalHttpHandler({pathname:'/read-gate',allowedOrigins:[androidOrigin,productionWorkerOrigin],execute:input=>gate({...input,platform:input.origin===productionWorkerOrigin?'browser':'android'})}),
          '/device-approvals':createApprovalHttpHandler({allowedOrigins:[androidOrigin,productionWorkerOrigin],execute:input=>approvals({...input,platform:input.origin===productionWorkerOrigin?'browser':'android'})}),
          '/warehouse':createApprovalHttpHandler({pathname:'/warehouse',allowedOrigins:[androidOrigin],execute:warehouse}),
          '/browser-warehouse':createApprovalHttpHandler({pathname:'/browser-warehouse',allowedOrigins:[productionWorkerOrigin],execute:browserWarehouse}),
          '/session':productionSessionHandler({verifyIdToken,readOwnProfile}),
          '/track':createWorkerHandler(track)
        };
        bindings.set(env,handlers);
      }
      return await handlers[pathname](request);
    }catch{return response(503);}
  }};
}
export default createProductionWorker();
