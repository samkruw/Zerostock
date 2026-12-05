import {browserPilotResponse,browserPilotOrigin} from './browser-pilot-http.mjs';
import {createDeviceApprovalService} from './device-approval-service.mjs';
import {createApprovalHttpHandler} from './device-approval-http.mjs';
import {createPilotDeviceVerifier} from './pilot-device.mjs';
import {createTrackService} from './service.mjs';
import {createWorkerFirebase} from './worker-firebase.mjs';
import {createWorkerHandler} from './worker-http.mjs';

let gateway,approval,last;
export default {
  fetch(request,env){
    const page=browserPilotResponse(request,env);if(page)return page;
    if(last!==env||!gateway){
      let execute,approve;
      const browser=browserPilotOrigin(env);
      approval=createApprovalHttpHandler({allowedOrigins:['https://localhost',...(browser?[browser]:[])],execute:input=>{
        if(!approve){const fb=createWorkerFirebase(env);approve=createDeviceApprovalService({
          projectId:fb.projectId,verifyIdToken:fb.verifyIdToken,repository:fb.approvalRepository,allowedPlatforms:browser?['android','browser']:['android']});}
        return approve({...input,platform:input.origin===browser?'browser':'android'});
      }});
      gateway=createWorkerHandler(input=>{
        if(!execute){
          const fb=createWorkerFirebase(env);
          execute=createTrackService({...fb,verifyDevice:createPilotDeviceVerifier(fb.projectId)});
        }
        return execute(input);
      });
      last=env;
    }
    if(new URL(request.url).pathname==='/device-approvals')return approval(request);
    return gateway(request);
  }
};
