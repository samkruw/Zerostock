import {pilotApprovalState} from './pilot-approval-repository.mjs';
import {createPrivateKey,createPublicKey,sign,verify} from 'node:crypto';
import {fail,validId} from './policy.mjs';
import {pilotServerConfiguration} from './pilot-device.mjs';
import {productionServerConfiguration} from './production-target.mjs';

const oauthURL='https://oauth2.googleapis.com/token';
const googleKeys='https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const identityScope='https://www.googleapis.com/auth/identitytoolkit';
const scopes=['https://www.googleapis.com/auth/firebase.database','https://www.googleapis.com/auth/userinfo.email',identityScope].join(' ');
const enc=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
const maxState=1024*1024;

async function boundedJson(response,limit){
  const reader=response.body?.getReader();
  if(!reader)fail(503,'Missing Firebase response');
  let size=0;
  const chunks=[];
  try{
    for(;;){
      const {value,done}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>limit){void reader.cancel().catch(()=>{});fail(503,'Pilot data limit');}
      chunks.push(value);
    }
  }finally{reader.releaseLock();}
  return JSON.parse(Buffer.concat(chunks,size).toString('utf8'));
}


export function createRestTrackRepository(rtdb,{accessPilot=false,productionState=false}={}){
  if(productionState&&!accessPilot)throw Error('Production requires an atomic warehouse store.');
  const path=productionState?'warehouseV6':accessPilot?'':'containerTrack';
  const options=accessPilot?{exportFormat:true}:{};
  const limit=accessPilot?2*maxState:maxState;
  return {...(productionState?{async readGate(id){
    if(typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id))fail(400,'Ungültige Gerätekennung.');
    const result=await rtdb('warehouseV6/readGate/'+id,{method:'GET'});
    if(!result.ok)fail(503,'Geräteprüfung nicht verfügbar.');
    return boundedJson(result,4096);
  },async readGateDevice(id,platform){
    if(typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id)||!['android','browser'].includes(platform))fail(400,'Ungültige Gerätekennung.');
    const path=platform==='android'?'warehouseV6/containerTrack/pilotDevices/':'warehouseV6/containerTrack/deviceApproval/browserDevices/';
    const result=await rtdb(path+id,{method:'GET'});
    if(!result.ok)fail(503,'Geräteprüfung nicht verfügbar.');
    return boundedJson(result,4096);
  }}:{}),async transact(work){
    for(let n=0;n<4;n++){
      const current=await rtdb(path,{...options,method:'GET',headers:{'X-Firebase-ETag':'true'}});
      const etag=current.headers.get('etag');
      if(!current.ok||!etag)fail(503,'Database unavailable');
      const state=(await boundedJson(current,limit))??{};
      if(typeof state!=='object'||Array.isArray(state))fail(503,'Malformed pilot state');
      const value=accessPilot?pilotApprovalState(state,work,{production:productionState}):work(state), body=JSON.stringify(state);
      if(Buffer.byteLength(body)>limit)fail(503,'Pilot data limit');
      const write=await rtdb(path,{method:'PUT',...(productionState?{silent:true}:{}),headers:{'If-Match':etag,'Content-Type':'application/json'},body});
      void write.body?.cancel().catch(()=>{});
      if(write.ok)return value;
      if(write.status!==412)fail(503,'Database unavailable');
    }
    fail(409,'Concurrent change');
  }};

}

// Operator-only, one conditional root write; no retries after a conflict or
// uncertain outcome. Never calls the normal repository or a public endpoint.
export function createBlankProductionRepository(rtdb){
  return {async transactBlank(work){
    const current=await rtdb('warehouseV6',{method:'GET',headers:{'X-Firebase-ETag':'true'}});
    const etag=current.headers.get('etag');if(!current.ok||!etag)fail(503,'Database unavailable');
    const root=await boundedJson(current,1024);
    if(root!==null&&(!root||typeof root!=='object'||Array.isArray(root)||Object.keys(root).length!==0))fail(409,'Production is not blank');
    const body=JSON.stringify(work(root));if(!body||Buffer.byteLength(body)>16384)fail(400,'Invalid first admin state');
    const response=await rtdb('warehouseV6',{method:'PUT',silent:true,headers:{'If-Match':etag,'Content-Type':'application/json'},body});
    void response.body?.cancel().catch(()=>{});
    if(response.status===412)fail(409,'Concurrent change; stop first admin');
    if(!response.ok)fail(503,'Database unavailable; verify before retrying');
    return {status:'approved'};
  }};
}
export function createWorkerFirebase(env,{request=fetch,now=Date.now,production=false,operatorBootstrap=false}={}){
  if(operatorBootstrap&&!production)throw Error('Operator bootstrap requires the pinned production target.');
  const {projectId,databaseURL}=production?productionServerConfiguration(env):pilotServerConfiguration(env);
  const acct=JSON.parse(env.TRACK_FIREBASE_SERVICE_ACCOUNT_JSON||'{}');
  if(acct.type!=='service_account'||acct.project_id!==projectId||
     !/^[a-z0-9-]+@/.test(acct.client_email||'')||!acct.client_email.endsWith('@'+projectId+'.iam.gserviceaccount.com'))
        throw Error('A dedicated service account from the configured Firebase project is required.');
  if(production&&acct.client_email!=='zerostock-v6-gateway@'+projectId+'.iam.gserviceaccount.com')
    throw Error('The ZeroStock V6 gateway service account is required.');
  const privateKey=createPrivateKey(acct.private_key);
  const http=async (url,opts={})=>{
    // Workers supports manual redirects rather than redirect:error.
    // Never forward the service account assertion or access token to a redirect.
    const response=await request(url,{...opts,redirect:'manual',signal:AbortSignal.timeout(9000)});
    if(response.status>=300&&response.status<400){
      void response.body?.cancel().catch(()=>{});
      fail(503,'Unexpected Firebase redirect');
    }
    return response;
  };
  const scopedTokens=new Map();
  let keySet,keysUntil=0;
  async function accessToken(scope=scopes){
    const token=scopedTokens.get(scope);
    const t=Math.floor(now()/1000);
    if(token&&token.until>t+60)return token.value;
    const assertion=enc({alg:'RS256',typ:'JWT'})+'.'+enc({iss:acct.client_email,scope,aud:oauthURL,iat:t,exp:t+3600});
    const signature=sign('RSA-SHA256',Buffer.from(assertion),privateKey).toString('base64url');
    const res=await http(oauthURL,{method:'POST',body:new URLSearchParams({
      grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:assertion+'.'+signature
    })});
    if(!res.ok)fail(503,'Firebase access unavailable');
    const reply=await boundedJson(res,32768);
    if(typeof reply.access_token!=='string'||!Number.isFinite(reply.expires_in)||reply.expires_in<=60)fail(503,'Firebase access unavailable');
    scopedTokens.set(scope,{value:reply.access_token,until:t+Math.min(3600,reply.expires_in)});
    return reply.access_token;
  }

  async function firebaseKey(kid){
    if(!keySet||now()>=keysUntil){
      const res=await http(googleKeys);
      if(!res.ok)fail(503,'Firebase key set unavailable');
      const body=await boundedJson(res,65536);
      if(!Array.isArray(body.keys)||!body.keys.length)fail(503,'Firebase key set unavailable');
      const maxAge=Number(/max-age=(\d+)/i.exec(res.headers.get('cache-control')||'')?.[1]||60);
      keySet=new Map(body.keys.filter(k=>k.kty==='RSA'&&k.kid).map(k=>[k.kid,createPublicKey({key:k,format:'jwk'})]));
      keysUntil=now()+Math.min(3600,Math.max(5,maxAge))*1000;
    }
    return keySet.get(kid);
  }

  async function verifyFirebaseSession(value,adminUid){
    if(typeof value!=='string'||value.length>16384)fail(401,'Invalid Firebase ID token');
    const parts=value.split('.');
    let header,payload,authTime,uid;
    try{
      if(parts.length!==3||parts.some(p=>!/^[A-Za-z0-9_-]+$/.test(p)))throw Error();
      [header,payload]=parts.slice(0,2).map(p=>JSON.parse(Buffer.from(p,'base64url').toString('utf8')));
      const t=Math.floor(now()/1000);
      authTime=payload.auth_time;
      if(header.alg!=='RS256'||typeof header.kid!=='string'||!header.kid||header.kid.length>128||
         payload.aud!==projectId||payload.iss!=='https://securetoken.google.com/'+projectId||
         payload.firebase?.tenant!=null||!Number.isInteger(payload.exp)||payload.exp<=t||
         !Number.isInteger(payload.iat)||payload.iat>t+5||!Number.isInteger(authTime)||authTime<1||authTime>t+5)
        throw Error();
      uid=validId(payload.sub);
      if(adminUid!==undefined&&(!production||uid!==adminUid||payload.email_verified!==true||
        typeof payload.email!=='string'||!payload.email.length||payload.email.length>254||
        payload.firebase?.sign_in_provider!=='password'||authTime>t||payload.iat>t||
        authTime>payload.iat||payload.iat>=payload.exp||t-authTime>300))throw Error();
    }catch{fail(401,'Invalid Firebase ID token');}
    const key=await firebaseKey(header.kid);
    if(!key||!verify('RSA-SHA256',Buffer.from(parts[0]+'.'+parts[1]),key,Buffer.from(parts[2],'base64url')))
      fail(401,'Invalid Firebase ID token');
    const res=await http('https://identitytoolkit.googleapis.com/v1/projects/'+projectId+'/accounts:lookup',{
      method:'POST',headers:{'Authorization':'Bearer '+await accessToken(adminUid===undefined?scopes:identityScope),'Content-Type':'application/json'},body:JSON.stringify({localId:[uid]})
    });
    if(!res.ok)fail(503,'Account status unavailable');
    const entry=(await boundedJson(res,128*1024)).users?.find(u=>u.localId===uid);
    const validSince=Number(entry?.validSince);
    if(!entry||entry.disabled===true||!Number.isInteger(validSince)||validSince<0||authTime<validSince)
      fail(401,'Invalid Firebase account');
    if(adminUid!==undefined){
      const checkedAt=Math.floor(now()/1000);
      if((entry.disabled!==undefined&&entry.disabled!==false)||entry.emailVerified!==true||
         entry.email!==payload.email||!['string','number'].includes(typeof entry.validSince)||
         !/^\d+$/.test(String(entry.validSince))||payload.exp<=checkedAt||checkedAt-authTime>300||authTime>checkedAt)
        fail(401,'Invalid Firebase account');
      return {project:projectId,uid,disabled:false,emailVerified:true};
    }
    return {uid};
  }

  const verifyIdToken=value=>verifyFirebaseSession(value);
  const verifyProductionAdminSession=(value,expectedUid)=>{
    if(!production||typeof expectedUid!=='string'||!expectedUid)fail(401,'Invalid Firebase account');
    return verifyFirebaseSession(value,expectedUid);
  };

  async function rtdb(path,{method='GET',headers={},body,exportFormat=false,silent=false}={}){
    const requestHeaders=new Headers(headers);
    requestHeaders.set('Authorization','Bearer '+await accessToken());
    const params=new URLSearchParams();if(exportFormat)params.set('format','export');if(silent&&production&&method==='PUT'&&path==='warehouseV6')params.set('print','silent');
    return http(databaseURL+path+'.json'+(params.size?'?'+params.toString():''),{method,headers:requestHeaders,body});
  }

  const readProductionAuthUser=async uid=>{
    if(!production||typeof uid!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(uid))fail(403,'Account unavailable');
    const res=await http('https://identitytoolkit.googleapis.com/v1/projects/'+projectId+'/accounts:lookup',{
      method:'POST',headers:{Authorization:'Bearer '+await accessToken(identityScope),'Content-Type':'application/json'},body:JSON.stringify({localId:[uid]})});
    if(!res.ok)fail(503,'Account status unavailable');
    const users=(await boundedJson(res,128*1024)).users;
    if(!Array.isArray(users)||users.length!==1||users[0]?.localId!==uid||typeof users[0].email!=='string'||users[0].email.length>254||users[0].disabled===true)return null;
    return users[0];
  };
  const lookupProductionUser=async uid=>{const row=await readProductionAuthUser(uid);return row?{uid,email:row.email.trim().toLowerCase(),disabled:false}:null;};
  const lookupVerifiedProductionAccount=async uid=>{const row=await readProductionAuthUser(uid);return row&&row.emailVerified===true&&(row.disabled===undefined||row.disabled===false)?{project:projectId,uid,email:row.email.trim().toLowerCase(),disabled:false,emailVerified:true}:null;};
  const readOwnProfile=async uid=>{
    if(!production||typeof uid!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(uid))fail(403,'Profile unavailable');
    const res=await rtdb('warehouseV6/users/'+encodeURIComponent(uid));
    if(!res.ok)fail(503,'Profile unavailable');
    return await boundedJson(res,32768);
  };
  return {projectId,verifyIdToken,...(operatorBootstrap?{lookupVerifiedProductionAccount,firstAdminRepository:createBlankProductionRepository(rtdb)}:{}),...(production?{verifyProductionAdminSession,readOwnProfile,lookupProductionUser}:{}),readProfile:async uid=>{
    const res=await rtdb('users/'+encodeURIComponent(validId(uid)));
    if(!res.ok)fail(503,'Profile unavailable');
    const profile=await boundedJson(res,32768);
    return profile?.active===true?profile:null;
  },repository:createRestTrackRepository(rtdb),approvalRepository:createRestTrackRepository(rtdb,{accessPilot:true,productionState:production})};
}
