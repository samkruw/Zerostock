// Adapter for the signed Android app. A caller must supply the native dialog
// and the trusted verification transport. Never pass a URL supplied by a user
// or a WebView page as that transport; do not install this in the PWA.
import {adminProofPackage,adminProofProject,prepareProductionAdminProof,validProductionChallenge} from './production-admin-proof.mjs';

export async function runFirebaseBoundDeviceProof({challenge,getAuth,getEpoch,native,verifyOnline,now=Date.now}){
  const blocked=()=>Error('Gerätenachweis konnte nicht bestätigt werden.');
  try{
    if(!validProductionChallenge(challenge,now()))throw blocked();
    const request=Object.freeze({...challenge});
    const auth=getAuth(),user=auth?.currentUser,epoch=getEpoch();
    const current=()=>Boolean(user&&getAuth()===auth&&auth.currentUser===user&&
      auth.app?.options?.projectId===adminProofProject&&user.uid===request.uid&&user.emailVerified===true&&
      Number.isSafeInteger(epoch)&&epoch>=0&&getEpoch()===epoch&&validProductionChallenge(request,now()));
    if(!current())throw blocked();
    const proof=await prepareProductionAdminProof({
      config:{project:adminProofProject,appPackage:adminProofPackage},native,challenge:request,clock:now,
      getSession:()=>current()?{project:adminProofProject,uid:user.uid,emailVerified:true,epoch}:null
    });
    if(!current())throw blocked();
    const token=await user.getIdToken(true);
    if(!current()||typeof token!=='string'||!token||token.length>16384)throw blocked();
    const accepted=await verifyOnline({idToken:token,proof});
    if(!current()||accepted!==true)throw blocked();
    return true;
  }catch{throw blocked();}
}
