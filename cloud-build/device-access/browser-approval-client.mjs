import {createApprovalClient} from './approval-client.mjs';
import {createBrowserIdentity} from './browser-identity.mjs';

export function createBrowserApprovalClient({projectId,getUser,origin=location.origin,fetcher=fetch,makeIdentity=createBrowserIdentity}){
  if(new URL(origin).origin!==origin||!origin.startsWith('https://'))throw Error('HTTPS ist erforderlich.');
  const owner=getUser()?.uid;
  if(!owner)throw Error('Anmeldung erforderlich.');
  const {identity,sign}=makeIdentity({projectId,uid:owner});
  const current=()=>getUser()?.uid===owner?getUser():null;
  const client=createApprovalClient({projectId,getUser:current,identity,sign,send:async({idToken,message,signature})=>{
    const r=await fetcher(new URL('/device-approvals',origin),{method:'POST',cache:'no-store',redirect:'error',
      credentials:'omit',signal:AbortSignal.timeout(20000),
      headers:{Authorization:'Bearer '+idToken,'Content-Type':'application/json'},body:JSON.stringify({message,signature})});
    if(!r.ok)throw Error('Gerätefreigabe nicht verfügbar.');
    return r.json();
  }});
  return {customerPlan:()=>client.customerPlan(),request:()=>client.request({label:'ZeroStock im Browser',platform:'browser'}),
    status:async()=>client.status({publicKey:(await identity()).publicKey})};
}
