var W={"browser-pilot.html":`<!doctype html>
<html lang="de">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>ZeroStock \xB7 Browser-Pilot</title>
<style>
body{font:1rem/1.55 system-ui,sans-serif;background:#edf4ef;color:#172c23;margin:0;padding:1rem}
main{box-sizing:border-box;margin:8vh auto;max-width:33rem;background:white;padding:clamp(1rem,4vw,2rem);border:1px solid #becfc5;border-radius:1rem}
h1{font-size:1.7rem;margin:.2rem 0}h2{font-size:1.3rem}form label{display:block;margin-top:.75rem}
input,button{box-sizing:border-box;font:inherit;padding:.62rem;border-radius:.5rem}
input{width:100%;border:1px solid #687d70}button{border:1px solid #365545;color:#173d2a;background:white;cursor:pointer;margin:.75rem .5rem 0 0}
button.primary{background:#1a583a;color:white}button:disabled{opacity:.65;cursor:default}
.device-approval-content strong{display:block;font-size:1.4rem;margin-top:.75rem}
</style>
<main>
  <small>ZEROSTOCK / PILOT</small>
  <h1>Browser freigeben</h1>
  <p>Melde dich mit deinem ZeroStock-Pilotkonto an. Diese Seite pr\xFCft nur den Browserzugang; Lagerbuchungen sind hier noch nicht aktiv.</p>
  <p id="status" role="status">Anmeldung wird geladen \u2026</p>
  <form id="login" hidden>
    <label for="email">E-Mail</label><input id="email" type="email" autocomplete="username" required>
    <label for="password">Passwort</label><input id="password" type="password" autocomplete="current-password" required>
    <button name="submitLogin" class="primary" type="submit">Anmelden</button>
  </form>
  <section id="device" hidden></section>
  <section id="approved" hidden>
    <h2>Dieser Browser ist freigegeben.</h2>
    <p>Die Freigabe bleibt in diesem Browserprofil gespeichert. Wenn du die Websitedaten l\xF6schst, brauchst du eine neue Freigabe.</p>
    <button id="recheck" type="button">Freigabe erneut pr\xFCfen</button>
  </section>
  <div id="session" hidden><button id="logout" type="button">Abmelden</button></div>
  <noscript>F\xFCr den Pilot ist JavaScript erforderlich.</noscript>
</main>
<script type="module" src="/browser-pilot/browser-pilot.mjs"></script>
</html>
`,"browser-pilot.mjs":`import {initializeApp} from 'https://www.gstatic.com/firebasejs/12.17.1/firebase-app.js';
import {initializeAuth,browserSessionPersistence,onAuthStateChanged,signInWithEmailAndPassword,signOut} from 'https://www.gstatic.com/firebasejs/12.17.1/firebase-auth.js';
import {createBrowserApprovalClient} from './browser-approval-client.mjs';
import {mountDeviceRequest} from './approval-ui.mjs';

const by=id=>document.getElementById(id);
const form=by('login'),password=by('password'),session=by('session'),status=by('status'),panel=by('device');
const logout=by('logout'),result=by('approved');
try{
  const config=await fetch('/browser-pilot/config.json',{cache:'no-store',credentials:'omit',redirect:'error'}).then(r=>{
    if(!r.ok)throw Error('Pilot nicht verf\xFCgbar.');return r.json();
  });
  const auth=initializeAuth(initializeApp(config,'zerostock-browser-pilot'),{persistence:browserSessionPersistence});
  let mounted,epoch=0;
  onAuthStateChanged(auth,user=>{
    const currentEpoch=++epoch;
    mounted?.dispose();mounted=null;
    form.hidden=Boolean(user);session.hidden=!user;panel.hidden=!user;result.hidden=true;
    status.textContent='';
    if(!user)return;
    try{
      const getUser=()=>epoch===currentEpoch&&auth.currentUser===user?user:null;
      const client=createBrowserApprovalClient({projectId:config.projectId,getUser});
      const refresh=()=>location.reload();
      by('recheck').onclick=refresh;
      mounted=mountDeviceRequest(panel,{client,platform:'browser',checkOnMount:true,isCurrent:()=>Boolean(getUser()),
        onApproved:()=>{panel.hidden=true;result.hidden=false;}});
    }catch{status.textContent='Die Freigabe ben\xF6tigt einen Browser mit sicherem lokalem Speicher.';}
  },()=>{status.textContent='Die Anmeldung konnte nicht gepr\xFCft werden.';});
  form.addEventListener('submit',async e=>{
    e.preventDefault();form.elements.submitLogin.disabled=true;status.textContent='';
    const entered=password.value;password.value='';
    try{await signInWithEmailAndPassword(auth,by('email').value.trim(),entered);}
    catch(error){status.textContent=error?.code==='auth/network-request-failed'?'Keine Verbindung. Bitte erneut versuchen.':'Anmeldung nicht m\xF6glich. Pr\xFCfe E-Mail und Passwort.';}
    finally{form.elements.submitLogin.disabled=false;}
  });
  logout.onclick=async()=>{try{await signOut(auth);}catch{status.textContent='Abmelden fehlgeschlagen. Bitte Tab schliessen.';}};
}catch{status.textContent='Der Browser-Pilot ist gerade nicht verf\xFCgbar.';}
`,"browser-approval-client.mjs":`import {createApprovalClient} from './approval-client.mjs';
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
    if(!r.ok)throw Error('Ger\xE4tefreigabe nicht verf\xFCgbar.');
    return r.json();
  }});
  return {request:()=>client.request({label:'ZeroStock im Browser',platform:'browser'}),
    status:async()=>client.status({publicKey:(await identity()).publicKey})};
}
`,"browser-identity.mjs":`// A non-exportable WebCrypto key per Firebase account, project and browser
// profile. Concurrent tabs race on IndexedDB add, never on overwrite.
export function createBrowserIdentity({projectId,uid,crypto=globalThis.crypto,indexedDB=globalThis.indexedDB}){
  if(!/^[a-z][a-z0-9-]{4,62}$/.test(projectId)||!uid||!crypto?.subtle||!indexedDB)throw Error('Sicherer Browser-Speicher fehlt.');
  const id=JSON.stringify([projectId,uid]);
  let ready;
  function open(){
    return new Promise((resolve,reject)=>{
      const r=indexedDB.open('zerostock-browser-identity',1);
      r.onupgradeneeded=()=>r.result.createObjectStore('keys');
      r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
      r.onblocked=()=>reject(Error('Browser-Speicher ist blockiert.'));
    });
  }
  function transact(db,mode,op){
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('keys',mode),r=op(tx.objectStore('keys'));
      tx.oncomplete=()=>resolve(r.result);
      tx.onabort=()=>reject(r.error||tx.error||Error('Browser-Speicher nicht verf\xFCgbar.'));
    });
  }
  async function load(){
    const db=await open();
    try{
      let pair=await transact(db,'readonly',store=>store.get(id));
      if(!pair){
        const next=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
        try{await transact(db,'readwrite',store=>store.add(next,id));pair=next;}
        catch(e){if(e?.name!=='ConstraintError')throw e;pair=await transact(db,'readonly',store=>store.get(id));}
      }
      if(pair?.privateKey?.extractable!==false)throw Error('Ung\xFCltiger Browser-Schl\xFCssel.');
      const spki=await crypto.subtle.exportKey('spki',pair.publicKey);
      return {privateKey:pair.privateKey,publicKey:encode(spki),deviceId:encode(await crypto.subtle.digest('SHA-256',spki))};
    }finally{db.close();}
  }
  const key=()=>ready??=load().catch(e=>{ready=undefined;throw e;});
  return {identity:async()=>{const {publicKey,deviceId}=await key();return {publicKey,deviceId};},
    sign:async payload=>encode(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},(await key()).privateKey,new TextEncoder().encode(payload)))};
}
function encode(buffer){return btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');}
`,"approval-client.mjs":`// Device keys are supplied by Android Keystore or a non-exportable browser key.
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
  return {list:()=>call('list'),request:input=>call('request',input),status:(input)=>call('status',input),
    approve:requestId=>call('approve',{requestId}),revoke:id=>call('revoke',{id})};
}
`,"approval-ui.mjs":`function element(doc,tag,text){
  const node=doc.createElement(tag);
  if(text!==undefined)node.textContent=String(text);
  return node;
}
function header(doc,root,title,hint){
  const titleNode=element(doc,'h2',title);
  const live=element(doc,'p');live.setAttribute('role','status');
  const content=element(doc,'div');content.className='device-approval-content';
  root.replaceChildren(titleNode,element(doc,'p',hint),live,content);
  return {live,content};
}
function button(doc,parent,text,action,primary=false){
  const b=element(doc,'button',text);b.type='button';b.className=primary?'btn primary':'btn';
  b.addEventListener('click',action);parent.append(b);return b;
}
function row(doc,list,title,detail){
  const item=element(doc,'li');item.className='device-approval-row';
  item.append(element(doc,'strong',title),element(doc,'p',detail));
  list.append(item);return item;
}
const platform=value=>value==='android'?'Android':'Browser';

export function mountAdminDevices(root,{client,confirmRevoke}){
  const doc=root.ownerDocument,{live,content}=header(doc,root,'Benutzer & Ger\xE4te','Pr\xFCfe den Code auf dem neuen Ger\xE4t, bevor du eine Anfrage freigibst.');
  let disposed=false,busy=false;
  const refresh=button(doc,root,'Aktualisieren',()=>run());
  function render({requests,devices}){
    const pending=element(doc,'ul'),approved=element(doc,'ul');
    for(const r of requests){
      const item=row(doc,pending,r.user+' \xB7 '+r.label,platform(r.platform)+' \xB7 Pr\xFCfcode '+r.code);
      button(doc,item,'Freigeben',()=>run(()=>client.approve(r.requestId),'Ger\xE4t freigegeben.'),true);
    }
    for(const d of devices){
      const item=row(doc,approved,d.user+' \xB7 '+d.label,platform(d.platform));
      button(doc,item,'Ger\xE4t sperren',()=>{
        if(confirmRevoke(d))return run(()=>client.revoke(d.id),'Ger\xE4t gesperrt.');
      });
    }
    content.replaceChildren(element(doc,'h3','Offene Freigaben'),requests.length?pending:element(doc,'p','Keine offenen Anfragen.'),
      element(doc,'h3','Freigegebene Ger\xE4te'),devices.length?approved:element(doc,'p','Keine freigegebenen Ger\xE4te.'));
  }
  async function run(action,success){
    if(disposed||busy)return;
    busy=true;refresh.disabled=true;content.setAttribute('aria-busy','true');
    let changed=false;
    try{
      if(action){await action();changed=true;}
      const data=await client.list();
      if(disposed)return;
      render(data);live.textContent=success||'';
    }catch{
      if(!disposed)live.textContent=changed?success+' Liste konnte nicht aktualisiert werden.':
        'Aktion nicht m\xF6glich. Pr\xFCfe deine Freigabe und aktualisiere die Liste.';
    }finally{busy=false;if(!disposed){refresh.disabled=false;content.removeAttribute('aria-busy');}}
  }
  const ready=run();
  return {ready,dispose(){disposed=true;root.replaceChildren();}};
}
export function mountDeviceRequest(root,{client,label,platform:devicePlatform,isCurrent=()=>true,onApproved=()=>{},pollMs=5000,checkOnMount=false,schedule=setTimeout,cancel=clearTimeout}){
  const doc=root.ownerDocument,{live,content}=header(doc,root,'Ger\xE4t freigeben','Bitte einen Admin, das neue Ger\xE4t in ZeroStock freizugeben.');
  let disposed=false,busy=false,timer,expiresAt=0;
  const request=button(doc,content,'Freigabe anfragen',()=>run(true),true);
  const code=element(doc,'strong');content.append(code);
  function stop(){cancel(timer);timer=undefined;}
  async function run(submit){
    if(disposed||busy||!isCurrent())return;
    stop();busy=true;request.disabled=true;
    try{
      const r=await (submit?client.request({label,platform:devicePlatform}):client.status());
      if(disposed||!isCurrent())return;
      expiresAt=r.expiresAt||0;
      if(r.status==='pending'){
        live.textContent='Warte auf Freigabe.';
        code.textContent='Pr\xFCfcode '+r.code;
        timer=schedule(()=>run(false),Math.max(10,Math.min(pollMs,expiresAt-Date.now())));
      }else{
        code.textContent='';
        if(r.status==='approved'){live.textContent='Ger\xE4t freigegeben.';onApproved();request.hidden=true;}
        else if(r.status==='revoked'){live.textContent='Ger\xE4t gesperrt. Bitte Admin kontaktieren.';request.hidden=true;}
        else live.textContent='Keine offene Anfrage.';
      }
    }catch{
      if(!disposed&&isCurrent()){
        if(!submit&&expiresAt>Date.now()){
          live.textContent='Verbindung wird erneut gepr\xFCft.';
          timer=schedule(()=>run(false),pollMs);
        }else{code.textContent='';live.textContent='Freigabe konnte nicht gepr\xFCft werden. Bitte erneut versuchen.';}
      }
    }finally{busy=false;if(!disposed)request.disabled=Boolean(timer);}
  }
  const ready=checkOnMount?run(false):Promise.resolve();
  return {ready,dispose(){disposed=true;stop();root.replaceChildren();}};
}

// App adapter: mount on the existing ZeroStock "Mehr" page after a configured
// approval transport is available. Never expose a dead menu in existing builds.
export function attachZeroStockDeviceAccess({doc=document,client,getProfile,device,confirmRevoke,onApproved}){
  const menu=doc.querySelector('#moreView .moreMenu');
  if(!client||!menu)return ()=>{};
  const owner=getProfile()?.uid;
  if(!owner)return ()=>{};
  let dialog,section;
  const current=()=>getProfile()?.uid===owner&&getProfile()?.active===true;
  function close(){
    section?.dispose();section=null;
    if(dialog){if(dialog.open)dialog.close();dialog.remove();dialog=null;}
  }
  const access=button(doc,menu,'Benutzer & Ger\xE4te',()=>{
    if(!current()||dialog)return;
    dialog=element(doc,'dialog');dialog.setAttribute('aria-label','Benutzer & Ger\xE4te');
    dialog.className='device-approval-dialog panel';
    dialog.style.cssText='width:min(94vw,38rem);max-height:85vh;padding:1rem;overflow:auto';
    button(doc,dialog,'Schliessen',close);
    const body=element(doc,'div');dialog.append(body);
    dialog.addEventListener('close',close);
    doc.body.append(dialog);dialog.showModal();
    if(getProfile().role==='admin'&&device.approved){
      section=mountAdminDevices(body,{client,confirmRevoke:row=>current()&&confirmRevoke(row)});
    }else{
      section=mountDeviceRequest(body,{client,label:device.label,platform:device.platform,isCurrent:current,onApproved});
    }
  });
  return ()=>{close();access.remove();};
}
`};var et="https://zerostock-v6-pilot-sk26.blackwhitereligion.workers.dev",ge="zerostock-v6-pilot-sk26";function ne(e){let t=e.TRACK_BROWSER_API_KEY;return e.TRACK_PROJECT_ID===ge&&typeof t=="string"&&/^AIza[A-Za-z0-9_-]{20,90}$/.test(t)?et:null}function me(e,t){let r=new URL(e.url);if(!r.pathname.startsWith("/browser-pilot"))return null;let n=ne(t),i={"Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; script-src 'self' https://www.gstatic.com; connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"},a=(l,p,d="text/plain; charset=utf-8")=>new Response(p,{status:l,headers:{...i,"Content-Type":d}});if(!n||r.origin!==n)return a(404,"Nicht verf\xFCgbar.");if(e.method!=="GET")return a(405,"Methode nicht erlaubt.");if(r.pathname==="/browser-pilot")return Response.redirect(n+"/browser-pilot/",308);let c=r.pathname.slice(15);return c==="config.json"?a(200,JSON.stringify({projectId:ge,apiKey:t.TRACK_BROWSER_API_KEY}),"application/json"):c===""?a(200,W["browser-pilot.html"],"text/html; charset=utf-8"):c.endsWith(".mjs")&&Object.hasOwn(W,c)?a(200,W[c],"text/javascript; charset=utf-8"):a(404,"Nicht verf\xFCgbar.")}import{createHash as dt,randomInt as lt,randomUUID as Ie,verify as ut}from"node:crypto";import{createHash as ke,createPublicKey as nt,verify as ot}from"node:crypto";import{createHash as tt}from"node:crypto";var H=["read","write","photos","export","import"],be="ch.zerogen.zerostock",rt=Buffer.from("ea278794174af099e57faae01bc8c209a0fbc4fd95dfb3b702d8fa75a9436f8a","hex").toString("base64url");function o(e,t){throw Object.assign(new Error(t),{status:e})}function he(e,t={}){(!e||e.active===!1||!["admin","employee"].includes(e.role))&&o(403,"Kein Modulzugriff.");let r=e.role==="admin",n=Object.fromEntries(H.map(i=>[i,r||t?.read===!0&&t?.[i]===!0]));return n.read||o(403,"Kein Modulzugriff."),n}function oe(e){return(!e||typeof e!="object"||Array.isArray(e)||Object.keys(e).length!==H.length||!H.every(t=>typeof e[t]=="boolean")||!e.read&&H.some(t=>e[t]))&&o(400,"Ung\xFCltige Berechtigungen."),Object.fromEntries(H.map(t=>[t,e[t]]))}function N(e){return(typeof e!="string"||!e||e.length>128||/[.#$/\[\]\u0000-\u001f\u007f]/.test(e))&&o(400,"Ung\xFCltige Kennung."),e}function ye(e,t,r){return tt("sha256").update(JSON.stringify(["zerostock.track.v1",e,t,r])).digest("base64url")}function ve(e,t,r=Date.now()){let n=e?.requestDetails,i=e?.appIntegrity,a=e?.deviceIntegrity,c=Number(n?.timestampMillis);(n?.requestPackageName!==be||n?.requestHash!==t||!Number.isFinite(c)||c>r+1e4||c<r-12e4||i?.appRecognitionVerdict!=="PLAY_RECOGNIZED"||i.packageName!==be||!i.certificateSha256Digest?.includes(rt)||!a?.deviceRecognitionVerdict?.includes("MEETS_DEVICE_INTEGRITY"))&&o(403,"Android-Ger\xE4tenachweis abgelehnt.")}function we(e){let t=e.TRACK_PROJECT_ID,r=Number(e.PORT||8787),n;try{n=new URL(e.TRACK_DATABASE_URL)}catch{throw Error("Configure TRACK_DATABASE_URL.")}if(!t||!/^[a-z0-9-]+(?:\.[a-z0-9-]+)?\.firebasedatabase\.app$|^[a-z0-9-]+\.firebaseio\.com$/.test(n.hostname)||n.protocol!=="https:"||n.username||n.password||n.search||n.hash||n.pathname!=="/"||n.port||!Number.isInteger(r)||r<1||r>65535)throw Error("Configure TRACK_PROJECT_ID, the HTTPS Firebase database URL and PORT.");if(e.FIREBASE_DATABASE_EMULATOR_HOST||e.FIREBASE_AUTH_EMULATOR_HOST)throw Error("Production adapter cannot use emulator environment overrides.");return{projectId:t,databaseURL:n.href,port:r,host:e.TRACK_BIND_HOST||"127.0.0.1"}}var it="zerostock.track.pilot.v1",Ae=/^zerostock-v6-pilot-[a-z0-9]{3,11}$/,st=/^[A-Za-z0-9_-]{43}$/,at=/^[A-Za-z0-9_-]+$/;function xe(e,t,r){if(typeof e!="string"||!at.test(e)||e.length>r*2)throw Error("invalid key or signature");let n=Buffer.from(e,"base64url");if(n.length<t||n.length>r||n.toString("base64url")!==e)throw Error("invalid encoding");return n}function F(e){let t=xe(e,70,130),r=nt({key:t,format:"der",type:"spki"});if(r.asymmetricKeyType!=="ec"||r.asymmetricKeyDetails?.namedCurve!=="prime256v1"||!r.export({format:"der",type:"spki"}).equals(t))throw Error("expected canonical P-256 public key");return{id:ke("sha256").update(t).digest("base64url"),key:r}}function Se(e){let t=we(e),r=t.projectId;if(!Ae.test(r)||![r+".firebaseio.com",r+"-default-rtdb.firebaseio.com",r+"-default-rtdb.europe-west1.firebasedatabase.app"].includes(new URL(t.databaseURL).hostname))throw Error("Pilot gateway only accepts the separate ZeroStock pilot Firebase project and its own database.");return t}function ct(e,t){return ke("sha256").update(e+`
`+t).digest("hex")}function Oe(e){if(!Ae.test(e))throw Error("Pilot project required.");return({uid:t,idToken:r,message:n,integrityToken:i,envelope:a,time:c})=>{let l,p;try{let s=JSON.parse(i);if(!Array.isArray(s)||s.length!==2||typeof s[0]!="string"||!st.test(s[0]))throw Error("invalid proof");[l]=s,p=xe(s[1],64,80)}catch{o(403,"Ger\xE4tenachweis ung\xFCltig.")}(!Number.isSafeInteger(a.issuedAt)||a.issuedAt>c+1e4||a.issuedAt<c-9e4)&&o(403,"Ger\xE4tenachweis abgelaufen.");let d=Buffer.from(JSON.stringify([it,e,t,r,n]));return s=>{let g=s.pilotDevices?.[ct(t,l)];(!g||g.uid!==t||g.active!==!0)&&o(403,"Ger\xE4t nicht freigegeben.");let m=!1;try{let O=F(g.publicKey);m=O.id===l&&ot("sha256",d,O.key,p)}catch{}m||o(403,"Ger\xE4tenachweis ung\xFCltig.")}}}var pt="zerostock.device-approval.v1",ft=/^[A-Za-z0-9_-]{43}$/,gt=/^[A-Za-z0-9_-]{86,108}$/,mt=new Set(["request","status","list","approve","revoke"]),je=900*1e3,Te=9e4,Ne=e=>dt("sha256").update(e).digest("hex"),q=(e,t)=>Ne(e+`
`+t),bt=(e,t,r,n)=>JSON.stringify([pt,e,t,r,n]),B=(e,t)=>e&&Object.hasOwn(e,t)?e[t]:void 0,ie=e=>e?.active===!0&&["admin","employee"].includes(e.role),Ce=e=>{ie(e)||o(403,"Kein aktives Mitarbeiterkonto.")},ht=(e,t)=>({requestId:e.requestId,user:String(t?.name||"Mitarbeiter").slice(0,100),label:e.label,platform:e.platform,code:e.code,expiresAt:e.expiresAt}),yt=(e,t)=>({id:q(e.uid,e.deviceId),user:String(t?.name||"Mitarbeiter").slice(0,100),label:e.label,platform:e.platform,approvedAt:e.approvedAt});function De(e,t){try{let r=F(e.publicKey);if(r.id===t)return r.key}catch{}o(403,"Ger\xE4tenachweis ung\xFCltig.")}function vt(e,t){let r;try{r=JSON.parse(e)}catch{o(400,"Ung\xFCltige Anfrage.")}return(!r||!mt.has(r.action)||!r.input||typeof r.input!="object"||Array.isArray(r.input)||typeof r.deviceId!="string"||!ft.test(r.deviceId)||!Number.isSafeInteger(r.issuedAt)||r.issuedAt>t+1e4||r.issuedAt<t-Te)&&o(403,"Ung\xFCltige oder abgelaufene Anfrage."),N(r.nonce),r}function Ee(e,t,r,n){try{let i=Buffer.from(n,"base64url");if(i.toString("base64url")!==n)return!1;let a=t==="browser"?{key:e,dsaEncoding:"ieee-p1363"}:e;return ut("sha256",Buffer.from(r),a,i)}catch{return!1}}function Pe({projectId:e,verifyIdToken:t,repository:r,now:n=Date.now,allowedPlatforms:i=["android","browser"]}){if(typeof e!="string"||!/^[a-z][a-z0-9-]{4,62}$/.test(e))throw Error("Missing device approval project.");return async function({idToken:c,message:l,signature:p,platform:d}){(typeof c!="string"||!c||c.length>16e3||typeof l!="string"||Buffer.byteLength(l)>4096||typeof p!="string"||!gt.test(p))&&o(400,"Ung\xFCltiger Ger\xE4tenachweis.");let s=N((await t(c)).uid),g=n(),m=vt(l,g),O=q(s,m.deviceId),w=Ne(s+`
`+m.nonce),x=Ie(),S=Ie(),h=String(lt(0,1e6)).padStart(6,"0"),y=bt(e,s,c,l);return r.transact(u=>{let P=B(u.users,s);Ce(P),u.devices??={},u.openDeviceRequests??={},u.deviceApprovalNonces??={},u.deviceApprovalAudit??={};let b=B(u.devices,O),C=B(u.openDeviceRequests,O),R=b?.active===!0?"approved":b?.active===!1?"revoked":null,f=["list","approve","revoke"].includes(m.action);f&&(P.role!=="admin"||R!=="approved")&&o(403,"Freigegebenes Admin-Ger\xE4t erforderlich.");let j=b||C;if(f&&d==="browser"&&o(403,"Pilotverwaltung nur auf dem Admin-Handy."),!j&&m.action==="status"&&d==="browser"&&typeof m.input.publicKey=="string"){let k={publicKey:m.input.publicKey};return Ee(De(k,m.deviceId),"browser",y,p)||o(403,"Ger\xE4tenachweis ung\xFCltig."),{status:"not-requested"}}if(m.action==="request"&&!j){let k=m.input.label;(!i.includes(m.input.platform)||d&&d!==m.input.platform||typeof k!="string"||!k.trim()||k.length>60||/[\p{Cc}\p{Cf}]/u.test(k))&&o(400,"Ung\xFCltige Ger\xE4tebezeichnung."),j={uid:s,deviceId:m.deviceId,publicKey:m.input.publicKey,platform:m.input.platform,label:k.trim()}}(!j||d&&j.platform!==d||j.uid!==s||j.deviceId!==m.deviceId||!Ee(De(j,m.deviceId),j.platform,y,p))&&o(403,"Ger\xE4tenachweis ung\xFCltig.");let E=u.deviceApprovalNonces;for(let[k,A]of Object.entries(E))A.expiresAt<=g&&delete E[k];B(E,w)&&E[w].owner!==x&&o(409,"Anfrage bereits verwendet."),!B(E,w)&&Object.keys(E).length>=1e4&&o(429,"Zu viele Anfragen."),E[w]={expiresAt:g+Te+1e4,owner:x};for(let[k,A]of Object.entries(u.openDeviceRequests))A.expiresAt<=g&&delete u.openDeviceRequests[k];if(m.action==="request"||m.action==="status"){if(R)return{status:R};if(C&&C.expiresAt>g)return{status:"pending",code:C.code,expiresAt:C.expiresAt};if(m.action==="status")return{status:"not-requested"};let k=Object.values(u.openDeviceRequests);return(k.length>=300||k.filter(A=>A.uid===s).length>=2)&&o(429,"Zu viele offene Freigabeanfragen."),u.openDeviceRequests[O]={...j,requestId:S,code:h,expiresAt:g+je},{status:"pending",code:h,expiresAt:g+je}}if(m.action==="list"){let k=Object.values(u.openDeviceRequests).filter(v=>ie(B(u.users,v.uid))).sort((v,D)=>v.expiresAt-D.expiresAt).map(v=>ht(v,B(u.users,v.uid))),A=Object.values(u.devices).filter(v=>v.active===!0).map(v=>yt(v,B(u.users,v.uid)));return A.length>500&&o(429,"Ger\xE4teliste \xFCberschreitet das erlaubte Limit."),{requests:k,devices:A}}if(m.action==="approve"){let k=N(m.input.requestId),A=Object.entries(u.openDeviceRequests).find(([,T])=>T.requestId===k);A||o(409,"Freigabeanfrage nicht mehr offen.");let[v,D]=A;return Ce(B(u.users,D.uid)),(v!==q(D.uid,D.deviceId)||B(u.devices,v))&&o(409,"Ger\xE4t ist bereits erfasst."),Object.keys(u.devices).length>=500&&o(429,"Ger\xE4telimit erreicht."),u.devices[v]={uid:D.uid,deviceId:D.deviceId,publicKey:D.publicKey,label:D.label,platform:D.platform,active:!0,approvedAt:g,approvedBy:s},delete u.openDeviceRequests[v],Re(u,{action:"approve",targetId:v,uid:s,time:g,executionId:x}),{status:"approved"}}let K=m.input.id;return(typeof K!="string"||!/^[a-f0-9]{64}$/.test(K)||B(u.devices,K)?.active!==!0)&&o(409,"Ger\xE4t ist nicht freigegeben."),Object.entries(u.devices).some(([k,A])=>k!==K&&A.active===!0&&(!d||d!=="android"||A.platform==="android")&&ie(B(u.users,A.uid))&&B(u.users,A.uid).role==="admin")||o(409,"Letztes freigegebenes Admin-Ger\xE4t kann nicht gesperrt werden."),u.devices[K]={...u.devices[K],active:!1,revokedAt:g,revokedBy:s},Re(u,{action:"revoke",targetId:K,uid:s,time:g,executionId:x}),{status:"revoked"}})}}function Re(e,t){let r=e.deviceApprovalAudit,n=Object.entries(r);if(n.length>=1e3){n.sort(([,c],[,l])=>c.time-l.time);for(let[c]of n.slice(0,n.length-999))delete r[c]}let{executionId:i,...a}=t;r[i]=a}function Be({execute:e,allowedOrigins:t}){if(typeof e!="function"||!Array.isArray(t)||!t.length)throw Error("Approval HTTP not configured.");let r=new Set(t.map(n=>{let i=new URL(n);if(i.protocol!=="https:"||i.origin!==n)throw Error("Expected exact HTTPS origin.");return n}));return async function(i){let a=new Headers({"Cache-Control":"no-store","Content-Type":"application/json",Vary:"Origin","X-Content-Type-Options":"nosniff"}),c=(d,s=null)=>new Response(s===null?null:JSON.stringify(s),{status:d,headers:a}),l=i.headers.get("origin");if(new URL(i.url).pathname!=="/device-approvals")return c(404);if(!r.has(l))return c(403);if(a.set("Access-Control-Allow-Origin",l),a.set("Access-Control-Allow-Methods","POST"),a.set("Access-Control-Allow-Headers","Authorization, Content-Type"),i.method==="OPTIONS")return c(204);if(i.method!=="POST")return c(405);if(!/^application\/json(?:;|$)/i.test(i.headers.get("content-type")||""))return c(415);let p=/^Bearer ([^\s]{1,16000})$/.exec(i.headers.get("authorization")||"");if(!p)return c(401);try{let d=i.body?.getReader();if(!d)return c(400);let s=[],g=0;try{for(;;){let{value:w,done:x}=await d.read();if(x)break;if(g+=w.byteLength,g>8192)return d.cancel().catch(()=>{}),c(413);s.push(w)}}finally{d.releaseLock()}let m;try{m=JSON.parse(Buffer.concat(s,g).toString("utf8"))}catch{return c(400)}let O=await e({idToken:p[1],message:m?.message,signature:m?.signature,origin:l});return c(200,O)}catch(d){let s=[400,401,403,409,429].includes(d?.status)?d.status:503;return c(s,{error:s===503?"unavailable":"rejected"})}}}import{createHash as At,randomUUID as xt}from"node:crypto";var Ue=e=>typeof e=="string"&&/^KT[0-9]{1,60}$/.test(e);function Y(e){if(typeof e!="string"||/[\p{Cc}\p{Cf}]/u.test(e))throw Error("Bitte eine g\xFCltige Order eingeben.");let t=e.trim().normalize("NFC").replace(/ +/g," ").toUpperCase().normalize("NFC"),r=/^(?:KT[ -]*)?([0-9]{1,60})$/.exec(t);if(r)return"KT"+r[1];if(t.length<1||t.length>80||!/[\p{L}\p{N}]/u.test(t)||!/^[\p{L}\p{M}\p{N} ._\/-]+$/u.test(t))throw Error("Order: bis zu 80 Zeichen. Buchstaben, Zahlen, Leerzeichen, Punkt, Bindestrich, Unterstrich oder / verwenden.");return t}function J(e){return JSON.stringify(e,(t,r)=>{if(r&&typeof r=="object"&&!Array.isArray(r)){if(Object.getPrototypeOf(r)!==Object.prototype&&Object.getPrototypeOf(r)!==null)throw new Error("Dateianh\xE4nge vor dem Speichern serialisieren.");return Object.fromEntries(Object.keys(r).sort().map(n=>[n,r[n]]))}return r})}function X(e){if(Array.isArray(e))return e.map(X);if(!e||typeof e!="object")return e;let t=Object.fromEntries(Object.entries(e).map(([r,n])=>[r,X(n)]));if(typeof t.path=="string"){let r=/^container-track\/[^/]+\/photos\/([a-f0-9]{64})\.jpg$/.exec(t.path);r&&(delete t.path,t.contentHash=r[1])}return t}var wt=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Zurich",year:"numeric",month:"2-digit",day:"2-digit"});function V(e){if(typeof e!="string"||!/^(?:19|20)[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(e))return!1;let t=Date.parse(e+"T00:00:00Z");return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===e}function kt(e){if(!Number.isFinite(e)||e<=0||!Number.isFinite(new Date(e).getTime()))return"";let t=Object.fromEntries(wt.formatToParts(e).map(({type:r,value:n})=>[r,n]));return[t.year,t.month,t.day].join("-")}function se(e){return V(e?.operationDate)?e.operationDate:kt(e?.createdAt)}function Ke(e,t,r,n){if(!V(r))throw Error("Bitte ein g\xFCltiges Vorgangsdatum w\xE4hlen.");if(!["delivery","return"].includes(t))throw Error("Ung\xFCltige Vorgangsart.");let i=typeof n=="string"?n.trim().replace(/\s+/g," ").toUpperCase():"";if(!i||i.length>120||!/[\p{L}\p{N}]/u.test(i))throw Error("Bitte einen eindeutigen Kunden oder eine g\xFCltige Referenz eingeben.");return JSON.stringify([Y(e),t,r,i])}var z=e=>At("sha256").update(e).digest("hex"),ze={order:"kt",job:"jobId",timer:"id"},St=480*60*1e3,_e=100;function Z(e){return(!e||typeof e!="object"||Array.isArray(e))&&o(400,"Ung\xFCltige Anfrage."),e}function Ot(e){let{kind:t,id:r,kt:n,baseRevision:i,eventId:a,at:c}=e;Object.hasOwn(ze,t)||o(400,"Unbekannte Datensatzart."),(typeof r!="string"||!r.trim()||r.length>180||/[\u0000-\u001f]/.test(r))&&o(400,"Ung\xFCltige Kennung."),N(a);let l;try{l=Y(n)}catch{o(400,"Ung\xFCltige Order.")}(l!==n||!Number.isSafeInteger(i)||i<0||!Number.isSafeInteger(c)||c<0)&&o(400,"Ung\xFCltige Datensatzversion.");let p=Z(e.body);if((p.kt!==n||p[ze[t]]!==r||Object.hasOwn(p,"revision"))&&o(400,"Widerspr\xFCchlicher Datensatz."),t==="order"&&(r!==n||Object.keys(p).some(s=>s!=="kt"))&&o(400,"Ung\xFCltiger KT-Auftrag."),t==="job"&&(!["delivery","return"].includes(p.mode)||!Array.isArray(p.containers)||p.containers.length>50)&&o(400,"Ung\xFCltiger Vorgang."),t==="job")for(let s of p.containers)Z(s),s.number!==void 0&&(typeof s.number!="string"||s.number.length>180)&&o(400,"Ung\xFCltige Containernummer."),s.photos!==void 0&&s.photos!==null&&Z(s.photos);let d=J(X(p));return(Buffer.byteLength(d)>512*1024||/(?:"__proto__"|"constructor"|"prototype")\s*:/.test(d))&&o(400,"Ung\xFCltige Metadaten."),d}function ae(e,t=!1){if(!e?.operationDate&&!t)return null;try{return Ke(e.kt,e.mode,se(e),e.reference)}catch{return null}}function Je(e,t,r,n){let i=ae(r);i||o(400,"Ung\xFCltiges Vorgangsdatum oder Referenz.");let a=z(i);e.dateAliases?.[a]&&e.dateAliases[a]!==t&&o(409,"Vorgang mit diesem Datum existiert bereits.");for(let[c,l]of Object.entries(e.records))c===t||l.kind!=="job"||l.kt!==r.kt||ae(JSON.parse(l.bodyJSON),!0)===i&&o(409,"Vorgang mit diesem Datum existiert bereits.");if(n){let c=ae(n,!0);e.dateAliases??={},c&&(e.dateAliases[z(c)]??=t),e.dateAliases[a]=t}}function Ge(e){return J((e?.containers||[]).filter(t=>Object.keys(t.photos||{}).length).map(t=>({number:t.number,type:t.type,photos:t.photos||{}})))}function Le(e,t){let r=JSON.parse(e.bodyJSON);if(!t.photos&&Array.isArray(r.containers))for(let n of r.containers)delete n.photos;return{kind:e.kind,id:e.id,kt:e.kt,revision:e.revision,body:r}}function Fe(e,t){if(t===!1)return{values:[],next:null};t!==void 0&&(typeof t!="string"||t.length>300)&&o(400,"Ung\xFCltige Seitenauswahl.");let r=Object.keys(e||{}).sort().filter(i=>!t||i>t),n=r.slice(0,_e);return{values:n.map(i=>e[i]),next:r.length>_e?n.at(-1):null}}function qe({verifyIdToken:e,decodeIntegrity:t,verifyDevice:r,readProfile:n,repository:i,now:a=Date.now}){return async function({idToken:l,message:p,integrityToken:d}){(typeof l!="string"||l.length>16e3||typeof p!="string"||Buffer.byteLength(p)>600*1024||typeof d!="string"||d.length>4e4)&&o(400,"Ung\xFCltige Anfrage.");let s=await e(l),g=N(s.uid),m=r?null:await t(d),O=a();r||ve(m,ye(g,l,p),O);let w;try{w=JSON.parse(p)}catch{o(400,"Ung\xFCltige Anfrage.")}Z(w),Z(w.input),N(w.nonce);let x=r?.({uid:g,idToken:l,message:p,integrityToken:d,envelope:w,time:O});["authorize","list","sync","getGrants","setGrants","correctJobDate"].includes(w.action)||o(400,"Unbekannte Aktion.");let h=await n(g);(!h||h.active===!1||!["admin","employee"].includes(h.role))&&o(403,"Kein Modulzugriff.");let y;if(["getGrants","setGrants"].includes(w.action)){h.role!=="admin"&&o(403,"Adminberechtigung erforderlich."),y=N(w.input.uid);let b=await n(y);(y===g||b?.role!=="employee")&&o(403,"Mitarbeiterkonto erforderlich."),w.action==="setGrants"&&oe(w.input.permissions)}let u=z(g+`
`+w.nonce),P=xt();return i.transact(b=>{x?.(b),b.grants??={},b.records??={},b.events??={},b.nonces??={};let C=he(h,b.grants[g]);for(let[T,U]of Object.entries(b.nonces))(typeof U=="number"?U:U.expiresAt)<=O&&delete b.nonces[T];b.nonces[u]&&b.nonces[u].owner!==P&&o(409,"Anfrage wurde bereits verwendet."),!b.nonces[u]&&Object.keys(b.nonces).length>=1e4&&o(429,"Zu viele Anfragen."),b.nonces[u]={expiresAt:O+12e4,owner:P};let{action:R,input:f}=w;if(R==="authorize")return{uid:g,permissions:C,issuedAt:O,expiresAt:O+St,features:{dateCorrection:!0,freeOrder:!0}};if(R==="getGrants")return b.grants[y]||Object.fromEntries(Object.keys(C).map(T=>[T,!1]));if(R==="setGrants")return b.grants[y]=oe(f.permissions),{saved:!0};if(R==="list"){let T=Fe(b.records,f.recordsAfter),U=Fe(b.events,f.eventsAfter),G=I=>f.freeOrder===!0?I:I.filter(M=>Ue(M.kt));return{records:G(T.values).map(I=>Le(I,C)),events:G(U.values).map(I=>({historyId:I.historyId,actorUid:I.uid,eventId:I.eventId,kind:I.kind,id:I.id,kt:I.kt,at:I.at,revision:I.revision,...I.dateCorrection?{dateCorrection:I.dateCorrection}:{},body:Le(I,C).body})),recordsAfter:T.next,eventsAfter:U.next}}if(R==="correctJobDate"){C.write||o(403,"Schreibberechtigung fehlt.");let{id:T,date:U,eventId:G,baseRevision:I}=f;(typeof T!="string"||T.length>180||!V(U)||!Number.isSafeInteger(I)||I<1)&&o(400,"Ung\xFCltige Datumskorrektur."),N(G);let M="job:"+z(T),ee=z(g+`
`+G),le=z(J({action:R,id:T,date:U,eventId:G,baseRevision:I})),te=b.events[ee];if(te)return te.fingerprint!==le&&o(409,"Abweichende Datumskorrektur."),{revision:te.revision};let L=b.records[M];(!L||L.revision!==I)&&o(409,"Vorgang erneut \xF6ffnen.");let _=JSON.parse(L.bodyJSON);if((_.imported||_.legacy||_.legacySource||_.source==="migration")&&o(403,"Archivdatum bleibt unver\xE4ndert."),U===_.operationDate)return{revision:L.revision};let ue={from:se(_),to:U,at:O,actorUid:g},pe={..._,operationDate:U,updatedAt:O,lastDateCorrection:ue};Je(b,M,pe,_);let fe=J(pe),re=L.revision+1;return b.records[M]={...L,revision:re,bodyJSON:fe},b.events[ee]={uid:g,eventId:G,kind:"job",id:T,kt:L.kt,at:O,clientAt:O,historyId:ee,revision:re,fingerprint:le,bodyJSON:fe,dateCorrection:ue},{revision:re}}let j=Ot(f),E=f.kind+":"+z(f.id),K=z(g+`
`+f.eventId),Q=z(J(f)),k=b.events[K];if((f.eventId.startsWith("import-")?C.import:C.write)||o(403,"Schreibberechtigung fehlt."),k)return k.fingerprint!==Q&&o(409,"Bewegungskennung widerspricht gespeicherten Daten."),{revision:k.revision};let A=b.records[E];A&&A.kt!==f.kt&&o(409,"Datensatz geh\xF6rt zu einem anderen Auftrag.");let v=A?JSON.parse(A.bodyJSON):null;f.kind==="job"&&!C.photos&&Ge(f.body)!==Ge(v)&&o(403,"Fotoberechtigung fehlt."),f.kind==="job"&&(v&&(v.operationDate!==void 0||f.body.operationDate!==void 0)&&(v.operationDate!==f.body.operationDate||v.createdAt!==f.body.createdAt||v.reference!==f.body.reference||v.mode!==f.body.mode)&&o(409,"Datierte Vorgangsidentit\xE4t darf nicht \xFCberschrieben werden."),J(f.body.lastDateCorrection??null)!==J(v?.lastDateCorrection??null)&&o(409,"Datumskorrekturen m\xFCssen \xFCber die eigene Aktion erfolgen."),f.body.operationDate!==void 0&&((!V(f.body.operationDate)||!Number.isSafeInteger(f.body.createdAt)||f.body.createdAt<1)&&o(400,"Ung\xFCltiges Vorgangsdatum."),Je(b,E,f.body))),!A&&f.kind!=="order"&&!b.records["order:"+z(f.kt)]&&o(409,"KT-Auftrag fehlt.");let D=A?.revision||0;return A?.bodyJSON!==j&&(D!==f.baseRevision&&o(409,"Versionskonflikt."),D++,b.records[E]={kind:f.kind,id:f.id,kt:f.kt,revision:D,bodyJSON:j}),b.events[K]={uid:g,eventId:f.eventId,kind:f.kind,id:f.id,kt:f.kt,at:O,clientAt:f.at,historyId:K,revision:D,fingerprint:Q,bodyJSON:j},{revision:D}})}}function Me(e,t){(!e||typeof e!="object"||Array.isArray(e)||!e.users||typeof e.users!="object")&&o(503,"Pilotprofile nicht verf\xFCgbar.");let r=e.containerTrack??={},n=r.pilotDevices??={},i=r.deviceApproval??={},a={},c=i.browserDevices??={};for(let[d,s]of Object.entries(c))(!s||s.platform!=="browser"||typeof s.uid!="string"||typeof s.active!="boolean"||s.deviceId!==F(s.publicKey).id||q(s.uid,s.deviceId)!==d)&&o(503,"Ung\xFCltiger Browser-Ger\xE4tezustand."),a[d]=s;for(let[d,s]of Object.entries(n)){(!/^[a-f0-9]{64}$/.test(d)||!s||typeof s.uid!="string"||typeof s.active!="boolean")&&o(503,"Ung\xFCltiger Pilot-Ger\xE4tezustand.");let{id:g}=F(s.publicKey);q(s.uid,g)!==d&&o(503,"Ung\xFCltige Pilot-Ger\xE4tekennung."),a[d]={...s,deviceId:g,platform:"android",label:s.label||"Android-Pilotger\xE4t"}}let l={...i,users:e.users,devices:a},p=t(l);for(let[d,s]of Object.entries(l.devices)){if(s.platform==="browser"){Object.hasOwn(n,d)&&o(503,"Ger\xE4tekennung bereits belegt."),c[d]=s;continue}s.platform!=="android"&&o(403,"Unbekannte Ger\xE4teplattform."),!(Object.hasOwn(n,d)&&n[d].active===s.active)&&(n[d]={...n[d],...s})}for(let d of["openDeviceRequests","deviceApprovalNonces","deviceApprovalAudit"])l[d]&&(i[d]=l[d]);return p}import{createPrivateKey as It,createPublicKey as jt,sign as Ct,verify as Dt}from"node:crypto";var He="https://oauth2.googleapis.com/token",Et="https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",Rt=["https://www.googleapis.com/auth/firebase.database","https://www.googleapis.com/auth/userinfo.email","https://www.googleapis.com/auth/identitytoolkit"].join(" "),Ve=e=>Buffer.from(JSON.stringify(e)).toString("base64url"),Ze=1024*1024;async function $(e,t){let r=e.body?.getReader();r||o(503,"Missing Firebase response");let n=0,i=[];try{for(;;){let{value:a,done:c}=await r.read();if(c)break;n+=a.byteLength,n>t&&(r.cancel().catch(()=>{}),o(503,"Pilot data limit")),i.push(a)}}finally{r.releaseLock()}return JSON.parse(Buffer.concat(i,n).toString("utf8"))}function $e(e,{accessPilot:t=!1}={}){let r=t?"":"containerTrack",n=t?{exportFormat:!0}:{},i=t?2*Ze:Ze;return{async transact(a){for(let c=0;c<4;c++){let l=await e(r,{...n,method:"GET",headers:{"X-Firebase-ETag":"true"}}),p=l.headers.get("etag");(!l.ok||!p)&&o(503,"Database unavailable");let d=await $(l,i)??{};(typeof d!="object"||Array.isArray(d))&&o(503,"Malformed pilot state");let s=t?Me(d,a):a(d),g=JSON.stringify(d);Buffer.byteLength(g)>i&&o(503,"Pilot data limit");let m=await e(r,{method:"PUT",headers:{"If-Match":p,"Content-Type":"application/json"},body:g});if(m.body?.cancel().catch(()=>{}),m.ok)return s;m.status!==412&&o(503,"Database unavailable")}o(409,"Concurrent change")}}}function ce(e,{request:t=fetch,now:r=Date.now}={}){let{projectId:n,databaseURL:i}=Se(e),a=JSON.parse(e.TRACK_FIREBASE_SERVICE_ACCOUNT_JSON||"{}");if(a.type!=="service_account"||a.project_id!==n||!/^[a-z0-9-]+@/.test(a.client_email||"")||!a.client_email.endsWith("@"+n+".iam.gserviceaccount.com"))throw Error("A dedicated service account from the pilot project is required.");let c=It(a.private_key),l=async(x,S={})=>{let h=await t(x,{...S,redirect:"manual",signal:AbortSignal.timeout(9e3)});return h.status>=300&&h.status<400&&(h.body?.cancel().catch(()=>{}),o(503,"Unexpected Firebase redirect")),h},p,d,s=0;async function g(){let x=Math.floor(r()/1e3);if(p&&p.until>x+60)return p.value;let S=Ve({alg:"RS256",typ:"JWT"})+"."+Ve({iss:a.client_email,scope:Rt,aud:He,iat:x,exp:x+3600}),h=Ct("RSA-SHA256",Buffer.from(S),c).toString("base64url"),y=await l(He,{method:"POST",body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:S+"."+h})});y.ok||o(503,"Firebase access unavailable");let u=await $(y,32768);return(typeof u.access_token!="string"||!Number.isFinite(u.expires_in)||u.expires_in<=60)&&o(503,"Firebase access unavailable"),p={value:u.access_token,until:x+Math.min(3600,u.expires_in)},p.value}async function m(x){if(!d||r()>=s){let S=await l(Et);S.ok||o(503,"Firebase key set unavailable");let h=await $(S,65536);(!Array.isArray(h.keys)||!h.keys.length)&&o(503,"Firebase key set unavailable");let y=Number(/max-age=(\d+)/i.exec(S.headers.get("cache-control")||"")?.[1]||60);d=new Map(h.keys.filter(u=>u.kty==="RSA"&&u.kid).map(u=>[u.kid,jt({key:u,format:"jwk"})])),s=r()+Math.min(3600,Math.max(5,y))*1e3}return d.get(x)}async function O(x){let S=x.split("."),h,y,u,P;try{if(S.length!==3||S.some(E=>!/^[A-Za-z0-9_-]+$/.test(E)))throw Error();[h,y]=S.slice(0,2).map(E=>JSON.parse(Buffer.from(E,"base64url").toString("utf8")));let j=Math.floor(r()/1e3);if(u=y.auth_time,h.alg!=="RS256"||typeof h.kid!="string"||!h.kid||h.kid.length>128||y.aud!==n||y.iss!=="https://securetoken.google.com/"+n||y.firebase?.tenant!=null||!Number.isInteger(y.exp)||y.exp<=j||!Number.isInteger(y.iat)||y.iat>j+5||!Number.isInteger(u)||u<1||u>j+5)throw Error();P=N(y.sub)}catch{o(401,"Invalid Firebase ID token")}let b=await m(h.kid);(!b||!Dt("RSA-SHA256",Buffer.from(S[0]+"."+S[1]),b,Buffer.from(S[2],"base64url")))&&o(401,"Invalid Firebase ID token");let C=await l("https://identitytoolkit.googleapis.com/v1/projects/"+n+"/accounts:lookup",{method:"POST",headers:{Authorization:"Bearer "+await g(),"Content-Type":"application/json"},body:JSON.stringify({localId:[P]})});C.ok||o(503,"Account status unavailable");let R=(await $(C,128*1024)).users?.find(j=>j.localId===P),f=Number(R?.validSince);return(!R||R.disabled===!0||!Number.isInteger(f)||f<0||u<f)&&o(401,"Invalid Firebase account"),{uid:P}}async function w(x,{method:S="GET",headers:h={},body:y,exportFormat:u=!1}={}){let P=new Headers(h);return P.set("Authorization","Bearer "+await g()),l(i+x+".json"+(u?"?format=export":""),{method:S,headers:P,body:y})}return{projectId:n,verifyIdToken:O,readProfile:async x=>{let S=await w("users/"+encodeURIComponent(N(x)));S.ok||o(503,"Profile unavailable");let h=await $(S,32768);return h?.active===!0?h:null},repository:$e(w),approvalRepository:$e(w,{accessPilot:!0})}}var We=1300*1024;async function Tt(e){Number(e.headers.get("content-length"))>We&&o(413,"Request too large");let t=e.body?.getReader(),r=[],n=0;t||o(400,"Body missing");try{for(;;){let{value:i,done:a}=await t.read();if(a)break;n+=i.byteLength,n>We&&(t.cancel().catch(()=>{}),o(413,"Request too large")),r.push(i)}}finally{t.releaseLock()}try{return JSON.parse(Buffer.concat(r,n).toString("utf8"))}catch{o(400,"Invalid JSON")}}function Xe(e){return async function(r){let n=new Headers({"Cache-Control":"no-store","X-Content-Type-Options":"nosniff",Vary:"Origin"}),i=r.headers.get("origin"),a=(l,p)=>new Response(l,{status:p,headers:n}),c=new URL(r.url).pathname;if(r.method==="GET"&&c==="/healthz")return n.set("X-ZeroStock-Pilot-Features","date-correction-v1,free-order-v1"),a("ok",200);if(c!=="/track")return a(null,404);if(i==="https://localhost"&&(n.set("Access-Control-Allow-Origin",i),n.set("Access-Control-Allow-Headers","Authorization, Content-Type"),n.set("Access-Control-Allow-Methods","POST")),r.method==="OPTIONS")return a(null,i==="https://localhost"?204:403);if(r.method!=="POST")return a(null,404);n.set("Content-Type","application/json; charset=utf-8");try{i&&i!=="https://localhost"&&o(403,"Invalid origin"),/^application\/json(?:;|$)/i.test(r.headers.get("content-type")||"")||o(415,"JSON expected");let l=/^Bearer ([^\s]+)$/.exec(r.headers.get("authorization")||"");(!l||l[1].length>16e3)&&o(401,"Invalid authorization");let p=await Tt(r),d=await e({idToken:l[1],message:p?.message,integrityToken:p?.integrityToken});return a(JSON.stringify(d),200)}catch(l){let p=[400,401,403,409,413,415,429,503].includes(l?.status)?l.status:503;return a(JSON.stringify({error:p===409?"conflict":p===503?"unavailable":"rejected"}),p)}}}var de,Ye,Qe,wr={fetch(e,t){let r=me(e,t);if(r)return r;if(Qe!==t||!de){let n,i,a=ne(t);Ye=Be({allowedOrigins:["https://localhost",...a?[a]:[]],execute:c=>{if(!i){let l=ce(t);i=Pe({projectId:l.projectId,verifyIdToken:l.verifyIdToken,repository:l.approvalRepository,allowedPlatforms:a?["android","browser"]:["android"]})}return i({...c,platform:c.origin===a?"browser":"android"})}}),de=Xe(c=>{if(!n){let l=ce(t);n=qe({...l,verifyDevice:Oe(l.projectId)})}return n(c)}),Qe=t}return new URL(e.url).pathname==="/device-approvals"?Ye(e):de(e)}};export{wr as default};
