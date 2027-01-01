// Isolated candidate composition of native session, approval, Track and stock.
// No legacy fallback, offline grant, registration or live production activation.
import {createProductionSessionClient} from './production-session-client.mjs';
import {createProductionAndroidWarehouseTransport} from './production-warehouse-transport.mjs';
import {createApprovalClient} from '../device-access/approval-client.mjs';
const project='zerostock-v6-produktiv',origin='https://zerostock-v6-produktiv.blackwhitereligion.workers.dev';
const names=['read','write','photos','export','import'];
const error=(status=403)=>Object.assign(Error('ZeroStock-Zugriff nicht verfügbar.'),{status});
export function createProductionDeviceClients({getAuth,getEpoch,native,request=fetch}){
  function session(){
    const auth=getAuth(),user=auth?.currentUser,epoch=getEpoch(),uid=user?.uid;
    const current=()=>getAuth()===auth&&auth?.app?.options?.projectId===project&&auth.currentUser===user&&typeof uid==='string'&&uid.length>0&&Number.isSafeInteger(epoch)&&epoch>=0&&getEpoch()===epoch?user:null;
    if(!current())throw error(401);
    const check=()=>{if(!current())throw error(401);};
    const identity=async()=>{check();const key=await native.publicIdentity();check();if(!/^[A-Za-z0-9_-]{43}$/.test(key?.deviceId||'')||typeof key?.publicKey!=='string')throw error();return key;};
    const sign=async payload=>{check();const {signature}=await native.sign({payload});check();if(typeof signature!=='string'||!signature)throw error();return signature;};
    const send=async(path,token,body)=>{
      check();if(typeof token!=='string'||!token||token.length>16000||/\s/.test(token))throw error(401);
      const r=await request(origin+path,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(25000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
      check();if(!r.ok)throw error(r.status);
      const value=await r.json();check();return value;
    };
    return {user,uid,current,identity,sign,send,check};
  }
  async function approvalCall(action,input){
    const s=session(),client=createApprovalClient({projectId:project,getUser:s.current,identity:s.identity,sign:s.sign,
      send:({idToken,message,signature})=>s.send('/device-approvals',idToken,{message,signature})});
    if(action==='status'||action==='request'){
      const key=await s.identity();
      if(action==='status')return client.status({publicKey:key.publicKey});
      const label=String(key.deviceLabel||'Android').replace(/[\p{Cc}\p{Cf}]/gu,'').trim().slice(0,60)||'Android';
      return client.request({platform:'android',label});
    }
    return client[action](input);
  }
  async function readGate(){
    const s=session(),token=await s.user.getIdToken();s.check();
    const identity=await s.identity(),message=JSON.stringify({action:'read-gate',input:{publicKey:identity.publicKey},
      deviceId:identity.deviceId,nonce:crypto.randomUUID(),issuedAt:Date.now()});
    const signature=await s.sign(JSON.stringify(['zerostock.device-approval.v1',project,s.uid,token,message]));
    const result=await s.send('/read-gate',token,{message,signature});
    if(!['approved','revoked','not-projected'].includes(result?.status))throw error(503);
    if(result.status==='approved'&&(!['admin','employee','customer'].includes(result.role)||!(/^[a-f0-9-]{36}$/.test(result.warehouseVersion||''))))throw error(503);
    return {...result,deviceId:identity.deviceId};
  }
  async function status(){
    const gate=await readGate();
    if(gate.status==='not-projected')return approvalCall('status');
    return {status:gate.status,...(gate.status==='approved'?{role:gate.role}:{})};
  }
  const approval={status,request:()=>approvalCall('request'),list:()=>approvalCall('list'),approve:id=>approvalCall('approve',id),revoke:id=>approvalCall('revoke',id)};
  async function userAdminCall(action,input={}){
    const s=session(),token=await s.user.getIdToken();s.check();
    if(typeof token!=='string'||!token||token.length>16000||/\s/.test(token))throw error(401);
    const key=await s.identity(),message=JSON.stringify({action,input,deviceId:key.deviceId,nonce:crypto.randomUUID(),issuedAt:Date.now()});
    const signature=await s.sign(JSON.stringify(['zerostock.device-approval.v1',project,s.uid,token,message]));
    return s.send('/device-approvals',token,{message,signature});
  }
  async function customerPlan(){
    const result=await userAdminCall('customer.plan');
    if(!Array.isArray(result?.instructions)||result.instructions.length>250||Object.keys(result).some(k=>!['instructions','warehouseVersion'].includes(k))||!(/^[a-f0-9-]{36}$/.test(result.warehouseVersion||'')))throw error(503);
    const fields=['id','name','description','version','kind','active','capacity'],ids=new Set();
    for(const row of result.instructions){
      if(!row||Object.keys(row).length!==fields.length||Object.keys(row).some(k=>!fields.includes(k))||
         typeof row.id!=='string'||!row.id||row.id.length>120||ids.has(row.id)||['__proto__','constructor','prototype'].includes(row.id)||
         typeof row.name!=='string'||row.name.length>200||typeof row.description!=='string'||row.description.length>1000||
         typeof row.version!=='string'||row.version.length>80||!['packing','container'].includes(row.kind)||row.active!==true||
         !Number.isSafeInteger(row.capacity)||row.capacity<0)throw error(503);
      ids.add(row.id);
    }
    return result;
  }
  const users={list:()=>userAdminCall('users.list'),update:input=>userAdminCall('users.update',input),register:input=>userAdminCall('users.register',input)};
  async function trackRequest(action,input={}){
    if(!['authorize','list','sync','getGrants','setGrants','correctJobDate'].includes(action))throw error(400);
    const s=session();const token=await s.user.getIdToken();s.check();
    if(typeof token!=='string'||!token||token.length>16000||/\s/.test(token))throw error(401);
    const key=await s.identity();
    const message=JSON.stringify({action,input,nonce:crypto.randomUUID(),issuedAt:Date.now()});
    const signature=await s.sign(JSON.stringify(['zerostock.track.pilot.v1',project,s.uid,token,message]));
    return s.send('/track',token,{message,integrityToken:JSON.stringify([key.deviceId,signature])});
  }
  async function authorize(){
    const s=session(),grant=await trackRequest('authorize');s.check();
    if(grant?.uid!==s.uid||!Number.isSafeInteger(grant.issuedAt)||!Number.isSafeInteger(grant.expiresAt)||grant.expiresAt<=Date.now()||grant.expiresAt-grant.issuedAt>8*60*60*1000||
       !names.every(name=>typeof grant.permissions?.[name]==='boolean')||grant.permissions.read!==true)throw error();
    return grant;
  }
  async function list(){
    const s=session(),result={records:[],events:[]};let recordsAfter,eventsAfter;
    for(let page=0;page<2000;page++){
      const row=await trackRequest('list',{recordsAfter,eventsAfter,freeOrder:true});s.check();
      if(!Array.isArray(row.records)||!Array.isArray(row.events)||row.records.length>100||row.events.length>100)throw error(503);
      if((row.recordsAfter&&row.recordsAfter===recordsAfter)||(row.eventsAfter&&row.eventsAfter===eventsAfter))throw error(503);
      result.records.push(...row.records);result.events.push(...row.events);
      recordsAfter=row.recordsAfter||false;eventsAfter=row.eventsAfter||false;
      if(!recordsAfter&&!eventsAfter)return result;
    }
    throw error(503);
  }
  const track={request:trackRequest,authorize,async approve(name){const grant=await authorize();if(!names.includes(name)||grant.permissions[name]!==true)throw error();return grant;},list,sync:input=>trackRequest('sync',input)};
  const warehouse=createProductionAndroidWarehouseTransport({getAuth,getEpoch,native:{publicIdentity:()=>native.publicIdentity(),sign:async payload=>(await native.sign({payload})).signature},request});
  return {profile:createProductionSessionClient({getAuth,getEpoch,request}),approval,track,warehouse,users,customerPlan,readGate};
}
