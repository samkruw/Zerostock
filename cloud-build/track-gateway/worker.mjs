import {createDeviceApprovalService} from './device-approval-service.mjs';
import {createApprovalHttpHandler} from './device-approval-http.mjs';
import {createPilotDeviceVerifier} from './pilot-device.mjs';
import {createTrackService} from './service.mjs';
import {createWorkerFirebase} from './worker-firebase.mjs';
import {createWorkerHandler} from './worker-http.mjs';

let gateway,approval,last;
export default {
  fetch(request,env){
    if(last!==env||!gateway){
      let execute,approve;
      approval=createApprovalHttpHandler({allowedOrigins:['https://localhost'],execute:input=>{
        if(!approve){const fb=createWorkerFirebase(env);approve=createDeviceApprovalService({
          projectId:fb.projectId,verifyIdToken:fb.verifyIdToken,repository:fb.approvalRepository,allowedPlatforms:['android']});}
        return approve(input);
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
