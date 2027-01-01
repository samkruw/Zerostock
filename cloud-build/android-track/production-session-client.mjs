// Candidate-only bootstrap. No Firebase database SDK calls, tokens in URLs or
// local role granting; always read the own account through the pinned Worker.
const project='zerostock-v6-produktiv';
const endpoint='https://zerostock-v6-produktiv.blackwhitereligion.workers.dev/session';
const error=code=>Object.assign(Error(code),{code});
export function createProductionSessionClient({getAuth,getEpoch,request=fetch}){
  return async uid=>{
    const auth=getAuth(),user=auth?.currentUser,epoch=getEpoch();
    const current=()=>{
      if(!uid||getAuth()!==auth||auth?.app?.options?.projectId!==project||auth.currentUser!==user||user?.uid!==uid||!Number.isSafeInteger(epoch)||epoch<0||getEpoch()!==epoch)throw error('AUTH_ACTOR_MISMATCH');
    };
    current();const token=await user.getIdToken();current();
    if(typeof token!=='string'||!token||token.length>16000||/\s/.test(token))throw error('PROFILE_DENIED');
    const response=await request(endpoint,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000),headers:{Authorization:'Bearer '+token}});
    current();if([401,403].includes(response.status))throw error('PROFILE_DENIED');
    if(!response.ok)throw error('PROFILE_RETRY');
    const row=await response.json();current();
    if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).length!==4||row.uid!==uid||row.active!==true||
      !['admin','employee','customer'].includes(row.role)||typeof row.name!=='string'||!row.name||row.name.length>120||/[\p{Cc}\p{Cf}]/u.test(row.name))throw error('PROFILE_DENIED');
    return {uid:row.uid,role:row.role,name:row.name,active:true};
  };
}
