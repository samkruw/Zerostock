import {createPilotDeviceVerifier} from './pilot-device.mjs';
import {createTrackService} from './service.mjs';
import {createWorkerFirebase} from './worker-firebase.mjs';
import {createWorkerHandler} from './worker-http.mjs';

let gateway,last;
export default {
  fetch(request,env){
    if(last!==env||!gateway){
      let execute;
      gateway=createWorkerHandler(input=>{
        if(!execute){
          const fb=createWorkerFirebase(env);
          execute=createTrackService({...fb,verifyDevice:createPilotDeviceVerifier(fb.projectId)});
        }
        return execute(input);
      });
      last=env;
    }
    return gateway(request);
  }
};
