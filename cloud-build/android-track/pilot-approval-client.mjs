import {createApprovalClient} from '../device-access/approval-client.mjs';
import {pilotWorkerEndpoint} from './pilot-endpoint.mjs';
import {isWarehouseRehearsal,rehearsalApprovalEndpoint,rehearsalProjectId} from './warehouse-rehearsal.mjs';

export function createAndroidApprovalClient({getUser,config,platform,device,request=(...args)=>fetch(...args)}){
  if(platform!=='android'||!device)return null;
  const rehearsal=isWarehouseRehearsal(config);
  const pilot=(!config?.warehouseStaging&&pilotWorkerEndpoint(config?.endpoint,config?.pilotProjectId));
  if(!rehearsal&&!pilot)return null;
  const projectId=rehearsal?rehearsalProjectId:config.pilotProjectId;
  const url=rehearsal?rehearsalApprovalEndpoint:new URL('/device-approvals',config.endpoint).href;
  const client=createApprovalClient({projectId,getUser,
    identity:()=>device.publicIdentity(),sign:async payload=>(await device.sign({payload})).signature,
    send:async({idToken,message,signature})=>{
      const response=await request(url,{
        method:'POST',headers:{'Authorization':'Bearer '+idToken,'Content-Type':'application/json'},
        credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(25000),
        body:JSON.stringify({message,signature})
      });
      if(!response.ok)throw Object.assign(new Error('Gerätefreigabe nicht verfügbar.'),{status:response.status});
      return response.json();
    }});
  return {...client,async status(){
    if(!rehearsal)return client.status();
    const uid=getUser()?.uid,{publicKey}=await device.publicIdentity();
    if(!uid||getUser()?.uid!==uid)throw Error('Sitzung beendet.');
    return client.status({publicKey});
  },async request(){
    const uid=getUser()?.uid,info=await device.publicIdentity();
    if(!uid||getUser()?.uid!==uid)throw Error('Sitzung beendet.');
    const label=String(info.deviceLabel||'').replace(/[\p{Cc}\p{Cf}]/gu,'').trim().slice(0,60)||'Android';
    return client.request({label,platform:'android'});
  }};
}
