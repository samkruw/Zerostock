// A short-lived operation is bound to the same auth instance, user object,
// sign-in generation, and project. The server still verifies Firebase identity.
export function proofSession({getAuth,getEpoch,project,uid,valid}){
  const auth=getAuth(),user=auth?.currentUser,epoch=getEpoch();
  const current=()=>Boolean(user&&getAuth()===auth&&auth.currentUser===user&&
    auth.app?.options?.projectId===project&&user.uid===uid&&user.emailVerified===true&&
    Number.isSafeInteger(epoch)&&epoch>=0&&getEpoch()===epoch&&valid());
  return {user,epoch,current,async within(work){
    if(!current())throw Error('Sitzung nicht mehr gültig.');
    const outcome=await work();
    if(!current())throw Error('Sitzung nicht mehr gültig.');
    return outcome;
  }};
}
