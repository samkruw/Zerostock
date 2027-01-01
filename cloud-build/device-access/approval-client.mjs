// Device keys are supplied by Android Keystore or a non-exportable browser key.
// send() must be connected only to the configured HTTPS production gateway.
export function createApprovalClient({projectId,getUser,identity,sign,send,now=Date.now}){
  async function call(action,input={}){
    const user=getUser(),uid=user?.uid;
    if(!uid)throw Error('Anmeldung erforderlich.');
    const current=()=>{if(getUser()?.uid!==uid)throw Error('Sitzung beendet.');};
    const token=await user.getIdToken();
    current();
    const key=await identity();
    current();
    const request=action==='request'?{...input,publicKey:key.publicKey}:input;
    const message=JSON.stringify({action,input:request,deviceId:key.deviceId,issuedAt:now(),nonce:crypto.randomUUID()});
    const signature=await sign(JSON.stringify(['zerostock.device-approval.v1',projectId,uid,token,message]));
    current();
    const result=await send({idToken:token,message,signature});
    current();
    return result;
  }
  return {readGate:input=>call('read-gate',input),customerPlan:()=>call('customer.plan'),list:()=>call('list'),request:input=>call('request',input),status:(input)=>call('status',input),
    approve:requestId=>call('approve',{requestId}),revoke:id=>call('revoke',{id})};
}
