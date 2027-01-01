import {createBrowserIdentity} from './browser-identity.mjs';

const encode=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
export function createBrowserStockClient({projectId,getUser,path='/browser-stock'}){
  const uid=getUser()?.uid;
  if(!uid)throw Error('Anmeldung erforderlich.');
  const device=createBrowserIdentity({projectId,uid});
  const current=()=>{const u=getUser();if(u?.uid!==uid)throw Error('Sitzung beendet.');return u;};
  async function send(message,signature){
    const token=await current().getIdToken();current();
    const res=await fetch(path,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
      signal:AbortSignal.timeout(25000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({message:JSON.stringify(message),signature})});
    current();
    if(!res.ok)throw Object.assign(Error('Buchung nicht verfügbar.'),{status:res.status});
    return res.json();
  }
  async function execute(operation){
    const body=JSON.stringify(operation),{deviceId:browserId}=await device.identity();
    const c=await send({action:'prepare',browserId,body});
    const bodyHash=encode(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body)));
    if(c.projectId!==projectId||c.uid!==uid||c.browserId!==browserId||c.bodyHash!==bodyHash||
       !/^[A-Za-z0-9_-]{43}$/.test(c.challengeId)||!Number.isSafeInteger(c.expiresAt))throw Error('Falsche Buchungsbestätigung.');
    const signature=await device.sign(JSON.stringify(['zerostock.warehouse.browser.v1',projectId,uid,browserId,c.challengeId,bodyHash,c.expiresAt]));
    return send({action:'commit',browserId,body,challengeId:c.challengeId},signature);
  }
  return {read:()=>execute({type:'read'}),list:()=>execute({type:'list'}),snapshot:()=>execute({type:'snapshot'}),book:execute};
}
