// For the operator-side check only. Do not expose this as an HTTP route.
// The caller supplies the exact issued challenge and independently observed
// device ID, and retains ownership of nonce use and any later grant decision.
import {createWorkerFirebase} from './worker-firebase.mjs';
import {verifyObservedDeviceProof,verifyProductionAdminProof} from './production-admin-proof.mjs';

export function createFirebaseBoundProductionProofVerifier({env,request=fetch,now=Date.now}){
  const {verifyProductionAdminSession}=createWorkerFirebase(env,{production:true,request,now});
  return async function verify({original,proof,idToken,observedDeviceId}={}){
    try{
      // Clone public input so that it cannot be changed across the async lookup.
      const request=Object.freeze({...original});
      const signature=Object.freeze({...proof});
      if(!verifyObservedDeviceProof({original:request,proof:signature,observedDeviceId,now:now()}))return false;
      const account=await verifyProductionAdminSession(idToken,request.uid);
      return verifyProductionAdminProof({original:request,proof:signature,account,observedDeviceId,now:now()});
    }catch{return false;}
  };
}
