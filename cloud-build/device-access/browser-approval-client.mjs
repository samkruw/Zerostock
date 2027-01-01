import {createApprovalClient} from './approval-client.mjs';
import {createBrowserIdentity} from './browser-identity.mjs';

export function createBrowserApprovalClient({projectId,getUser,origin=location.origin,fetcher=fetch,makeIdentity=createBrowserIdentity}){
  if(new URL(origin).origin!==origin||!origin.startsWith('https://'))throw Error('HTTPS ist erforderlich.');
  const owner=getUser()?.uid;
  if(!owner)throw Error('Anmeldung erforderlich.');
  const {identity,sign}=makeIdentity({projectId,uid:owner});
  const current=()=>getUser()?.uid===owner?getUser():null;
  const production=projectId==='zerostock-v6-produktiv'&&origin==='https://zerostock-v6-produktiv.blackwhitereligion.workers.dev';
  let cachedPlan;
  const client=createApprovalClient({projectId,getUser:current,identity,sign,send:async({idToken,message,signature})=>{
    const path=production&&JSON.parse(message).action==='read-gate'?'/read-gate':'/device-approvals';
    const r=await fetcher(new URL(path,origin),{method:'POST',cache:'no-store',redirect:'error',
      credentials:'omit',signal:AbortSignal.timeout(20000),
      headers:{Authorization:'Bearer '+idToken,'Content-Type':'application/json'},body:JSON.stringify({message,signature})});
    if(!r.ok)throw Error('Gerätefreigabe nicht verfügbar.');
    return r.json();
  }});
  async function readGate(){
    if(!production)throw Error('Produktive Ansicht nicht verfügbar.');
    const k=await identity(),value=await client.readGate({publicKey:k.publicKey});
    if(!current()||!['approved','revoked','not-projected'].includes(value?.status))throw Error('Gerätefreigabe nicht verfügbar.');
    if(value.status==='approved'&&(!['admin','employee','customer'].includes(value.role)||!(/^[a-f0-9-]{36}$/.test(value.warehouseVersion||''))))throw Error('Gerätestand ungültig.');
    return {...value,deviceId:k.deviceId};
  }
  async function customerPlan(){
    if(!production)return client.customerPlan();
    try{
      const gate=await readGate();
      if(gate.status!=='approved'||gate.role!=='customer')throw Error('Planer nicht freigegeben.');
      if(cachedPlan?.version===gate.warehouseVersion&&cachedPlan.deviceId===gate.deviceId)return structuredClone(cachedPlan.value);
      const value=await client.customerPlan();
      if(!current()||!(/^[a-f0-9-]{36}$/.test(value?.warehouseVersion||'')))throw Error('Planerstand ungültig.');
      cachedPlan={version:value.warehouseVersion,deviceId:gate.deviceId,value:structuredClone(value)};return value;
    }catch(error){cachedPlan=null;throw error;}
  }
  return {readGate,customerPlan,request:()=>client.request({label:'ZeroStock im Browser',platform:'browser'}),
    status:async()=>{
      if(production){const gate=await readGate();if(gate.status!=='not-projected')return {status:gate.status,...(gate.status==='approved'?{role:gate.role}:{})};}
      return client.status({publicKey:(await identity()).publicKey});
    }};
}
