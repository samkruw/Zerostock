import {Capacitor,registerPlugin} from '@capacitor/core';
import {createApprovalClient} from '../device-access/approval-client.mjs';
import {pilotWorkerEndpoint} from './pilot-endpoint.mjs';

const pilotKey=registerPlugin('TrackPilotDevice');
export function createPilotApprovalClient({getUser,endpoint,pilotProjectId}){
  if(Capacitor.getPlatform()!=='android'||!pilotWorkerEndpoint(endpoint,pilotProjectId))return null;
  const url=new URL('/device-approvals',endpoint);
  const client=createApprovalClient({projectId:pilotProjectId,getUser,
    identity:()=>pilotKey.publicIdentity(),sign:async payload=>(await pilotKey.sign({payload})).signature,
    send:async({idToken,message,signature})=>{
      const response=await fetch(url.href,{
        method:'POST',headers:{'Authorization':'Bearer '+idToken,'Content-Type':'application/json'},
        credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(25000),
        body:JSON.stringify({message,signature})
      });
      if(!response.ok)throw Object.assign(new Error('Gerätefreigabe nicht verfügbar.'),{status:response.status});
      return response.json();
    }});
  return {...client,async request(){
    const uid=getUser()?.uid,info=await pilotKey.publicIdentity();
    if(!uid||getUser()?.uid!==uid)throw Error('Sitzung beendet.');
    const label=String(info.deviceLabel||'').replace(/[\p{Cc}\p{Cf}]/gu,'').trim().slice(0,60)||'Android';
    return client.request({label,platform:'android'});
  }};
}
