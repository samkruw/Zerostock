// Adapter for the signed Android app. A caller must supply the native dialog
// and the trusted verification transport. Never pass a URL supplied by a user
// or a WebView page as that transport; do not install this in the PWA.
import {adminProofPackage,adminProofProject,prepareProductionAdminProof,validProductionChallenge} from './production-admin-proof.mjs';

import {proofSession} from './proof-session.mjs';

export async function runFirebaseBoundDeviceProof({challenge,getAuth,getEpoch,native,verifyOnline,now=Date.now}){
  const blocked=()=>Error('Gerätenachweis konnte nicht bestätigt werden.');
  try{
    if(!validProductionChallenge(challenge,now()))throw blocked();
    const request=Object.freeze({...challenge});
    const {user,epoch,current,within}=proofSession({getAuth,getEpoch,project:adminProofProject,uid:request.uid,
      valid:()=>validProductionChallenge(request,now())});
    if(!current())throw blocked();
    const proof=await prepareProductionAdminProof({
      config:{project:adminProofProject,appPackage:adminProofPackage},native,challenge:request,clock:now,
      getSession:()=>current()?{project:adminProofProject,uid:user.uid,emailVerified:true,epoch}:null
    });
    if(!current())throw blocked();
    const token=await within(()=>user.getIdToken(true));
    if(!current()||typeof token!=='string'||!token||token.length>16384)throw blocked();
    const accepted=await within(()=>verifyOnline({idToken:token,proof}));
    if(!current()||accepted!==true)throw blocked();
    return true;
  }catch{throw blocked();}
}
