import{createHash as _t}from"node:crypto";import{createHash as Rt,randomBytes as Ut,verify as Pt}from"node:crypto";import{createHash as je,createPublicKey as ht,verify as yt}from"node:crypto";import{createHash as bt}from"node:crypto";var Z=["read","write","photos","export","import"],Ae="ch.zerogen.zerostock",mt=Buffer.from("ea278794174af099e57faae01bc8c209a0fbc4fd95dfb3b702d8fa75a9436f8a","hex").toString("base64url");function o(e,t){throw Object.assign(new Error(t),{status:e})}function Se(e,t={}){(!e||e.active===!1||!["admin","employee"].includes(e.role))&&o(403,"Kein Modulzugriff.");let r=e.role==="admin",n=Object.fromEntries(Z.map(s=>[s,r||t?.read===!0&&t?.[s]===!0]));return n.read||o(403,"Kein Modulzugriff."),n}function ae(e){return(!e||typeof e!="object"||Array.isArray(e)||Object.keys(e).length!==Z.length||!Z.every(t=>typeof e[t]=="boolean")||!e.read&&Z.some(t=>e[t]))&&o(400,"Ung\xFCltige Berechtigungen."),Object.fromEntries(Z.map(t=>[t,e[t]]))}function U(e){return(typeof e!="string"||!e||e.length>128||/[.#$/\[\]\u0000-\u001f\u007f]/.test(e))&&o(400,"Ung\xFCltige Kennung."),e}function xe(e,t,r){return bt("sha256").update(JSON.stringify(["zerostock.track.v1",e,t,r])).digest("base64url")}function Ie(e,t,r=Date.now()){let n=e?.requestDetails,s=e?.appIntegrity,c=e?.deviceIntegrity,f=Number(n?.timestampMillis);(n?.requestPackageName!==Ae||n?.requestHash!==t||!Number.isFinite(f)||f>r+1e4||f<r-12e4||s?.appRecognitionVerdict!=="PLAY_RECOGNIZED"||s.packageName!==Ae||!s.certificateSha256Digest?.includes(mt)||!c?.deviceRecognitionVerdict?.includes("MEETS_DEVICE_INTEGRITY"))&&o(403,"Android-Ger\xE4tenachweis abgelehnt.")}function Oe(e){let t=e.TRACK_PROJECT_ID,r=Number(e.PORT||8787),n;try{n=new URL(e.TRACK_DATABASE_URL)}catch{throw Error("Configure TRACK_DATABASE_URL.")}if(!t||!/^[a-z0-9-]+(?:\.[a-z0-9-]+)?\.firebasedatabase\.app$|^[a-z0-9-]+\.firebaseio\.com$/.test(n.hostname)||n.protocol!=="https:"||n.username||n.password||n.search||n.hash||n.pathname!=="/"||n.port||!Number.isInteger(r)||r<1||r>65535)throw Error("Configure TRACK_PROJECT_ID, the HTTPS Firebase database URL and PORT.");if(e.FIREBASE_DATABASE_EMULATOR_HOST||e.FIREBASE_AUTH_EMULATOR_HOST)throw Error("Production adapter cannot use emulator environment overrides.");return{projectId:t,databaseURL:n.href,port:r,host:e.TRACK_BIND_HOST||"127.0.0.1"}}var vt="zerostock.track.pilot.v1",Ce=/^zerostock-v6-pilot-[a-z0-9]{3,11}$/,wt=/^[A-Za-z0-9_-]{43}$/,kt=/^[A-Za-z0-9_-]+$/;function Be(e,t,r){if(typeof e!="string"||!kt.test(e)||e.length>r*2)throw Error("invalid key or signature");let n=Buffer.from(e,"base64url");if(n.length<t||n.length>r||n.toString("base64url")!==e)throw Error("invalid encoding");return n}function F(e){let t=Be(e,70,130),r=ht({key:t,format:"der",type:"spki"});if(r.asymmetricKeyType!=="ec"||r.asymmetricKeyDetails?.namedCurve!=="prime256v1"||!r.export({format:"der",type:"spki"}).equals(t))throw Error("expected canonical P-256 public key");return{id:je("sha256").update(t).digest("base64url"),key:r}}function De(e){let t=Oe(e),r=t.projectId;if(!Ce.test(r)||![r+".firebaseio.com",r+"-default-rtdb.firebaseio.com",r+"-default-rtdb.europe-west1.firebasedatabase.app"].includes(new URL(t.databaseURL).hostname))throw Error("Pilot gateway only accepts the separate ZeroStock pilot Firebase project and its own database.");return t}function At(e,t){return je("sha256").update(e+`
`+t).digest("hex")}function Te(e){if(!Ce.test(e))throw Error("Pilot project required.");return({uid:t,idToken:r,message:n,integrityToken:s,envelope:c,time:f})=>{let a,u;try{let i=JSON.parse(s);if(!Array.isArray(i)||i.length!==2||typeof i[0]!="string"||!wt.test(i[0]))throw Error("invalid proof");[a]=i,u=Be(i[1],64,80)}catch{o(403,"Ger\xE4tenachweis ung\xFCltig.")}(!Number.isSafeInteger(c.issuedAt)||c.issuedAt>f+1e4||c.issuedAt<f-9e4)&&o(403,"Ger\xE4tenachweis abgelaufen.");let d=Buffer.from(JSON.stringify([vt,e,t,r,n]));return i=>{let l=i.pilotDevices?.[At(t,a)];(!l||l.uid!==t||l.active!==!0)&&o(403,"Ger\xE4t nicht freigegeben.");let b=!1;try{let v=F(l.publicKey);b=v.id===a&&yt("sha256",d,v.key,u)}catch{}b||o(403,"Ger\xE4tenachweis ung\xFCltig.")}}}import{createHash as St,randomInt as xt,randomUUID as Ee,verify as It}from"node:crypto";var Ot="zerostock.device-approval.v1",jt=/^[A-Za-z0-9_-]{43}$/,Ct=/^[A-Za-z0-9_-]{86,108}$/,Bt=new Set(["request","status","list","approve","revoke"]),Ne=900*1e3,Ke=9e4,Je=e=>St("sha256").update(e).digest("hex"),q=(e,t)=>Je(e+`
`+t),Dt=(e,t,r,n)=>JSON.stringify([Ot,e,t,r,n]),P=(e,t)=>e&&Object.hasOwn(e,t)?e[t]:void 0,ce=e=>e?.active===!0&&["admin","employee"].includes(e.role),Re=e=>{ce(e)||o(403,"Kein aktives Mitarbeiterkonto.")},Tt=(e,t)=>({requestId:e.requestId,user:String(t?.name||"Mitarbeiter").slice(0,100),label:e.label,platform:e.platform,code:e.code,expiresAt:e.expiresAt}),Et=(e,t)=>({id:q(e.uid,e.deviceId),user:String(t?.name||"Mitarbeiter").slice(0,100),label:e.label,platform:e.platform,approvedAt:e.approvedAt});function Ue(e,t){try{let r=F(e.publicKey);if(r.id===t)return r.key}catch{}o(403,"Ger\xE4tenachweis ung\xFCltig.")}function Nt(e,t){let r;try{r=JSON.parse(e)}catch{o(400,"Ung\xFCltige Anfrage.")}return(!r||!Bt.has(r.action)||!r.input||typeof r.input!="object"||Array.isArray(r.input)||typeof r.deviceId!="string"||!jt.test(r.deviceId)||!Number.isSafeInteger(r.issuedAt)||r.issuedAt>t+1e4||r.issuedAt<t-Ke)&&o(403,"Ung\xFCltige oder abgelaufene Anfrage."),U(r.nonce),r}function Pe(e,t,r,n){try{let s=Buffer.from(n,"base64url");if(s.toString("base64url")!==n)return!1;let c=t==="browser"?{key:e,dsaEncoding:"ieee-p1363"}:e;return It("sha256",Buffer.from(r),c,s)}catch{return!1}}function _e({projectId:e,verifyIdToken:t,repository:r,now:n=Date.now,allowedPlatforms:s=["android","browser"]}){if(typeof e!="string"||!/^[a-z][a-z0-9-]{4,62}$/.test(e))throw Error("Missing device approval project.");return async function({idToken:f,message:a,signature:u,platform:d}){(typeof f!="string"||!f||f.length>16e3||typeof a!="string"||Buffer.byteLength(a)>4096||typeof u!="string"||!Ct.test(u))&&o(400,"Ung\xFCltiger Ger\xE4tenachweis.");let i=U((await t(f)).uid),l=n(),b=Nt(a,l),v=q(i,b.deviceId),k=Je(i+`
`+b.nonce),w=Ee(),S=Ee(),y=String(xt(0,1e6)).padStart(6,"0"),h=Dt(e,i,f,a);return r.transact(p=>{let T=P(p.users,i);Re(T),p.devices??={},p.openDeviceRequests??={},p.deviceApprovalNonces??={},p.deviceApprovalAudit??={};let m=P(p.devices,v),C=P(p.openDeviceRequests,v),B=m?.active===!0?"approved":m?.active===!1?"revoked":null,g=["list","approve","revoke"].includes(b.action);g&&(T.role!=="admin"||B!=="approved")&&o(403,"Freigegebenes Admin-Ger\xE4t erforderlich.");let O=m||C;if(g&&d==="browser"&&o(403,"Pilotverwaltung nur auf dem Admin-Handy."),!O&&b.action==="status"&&d==="browser"&&typeof b.input.publicKey=="string"){let A={publicKey:b.input.publicKey};return Pe(Ue(A,b.deviceId),"browser",h,u)||o(403,"Ger\xE4tenachweis ung\xFCltig."),{status:"not-requested"}}if(b.action==="request"&&!O){let A=b.input.label;(!s.includes(b.input.platform)||d&&d!==b.input.platform||typeof A!="string"||!A.trim()||A.length>60||/[\p{Cc}\p{Cf}]/u.test(A))&&o(400,"Ung\xFCltige Ger\xE4tebezeichnung."),O={uid:i,deviceId:b.deviceId,publicKey:b.input.publicKey,platform:b.input.platform,label:A.trim()}}(!O||d&&O.platform!==d||O.uid!==i||O.deviceId!==b.deviceId||!Pe(Ue(O,b.deviceId),O.platform,h,u))&&o(403,"Ger\xE4tenachweis ung\xFCltig.");let D=p.deviceApprovalNonces;for(let[A,x]of Object.entries(D))x.expiresAt<=l&&delete D[A];P(D,k)&&D[k].owner!==w&&o(409,"Anfrage bereits verwendet."),!P(D,k)&&Object.keys(D).length>=1e4&&o(429,"Zu viele Anfragen."),D[k]={expiresAt:l+Ke+1e4,owner:w};for(let[A,x]of Object.entries(p.openDeviceRequests))x.expiresAt<=l&&delete p.openDeviceRequests[A];if(b.action==="request"||b.action==="status"){if(B)return{status:B};if(C&&C.expiresAt>l)return{status:"pending",code:C.code,expiresAt:C.expiresAt};if(b.action==="status")return{status:"not-requested"};let A=Object.values(p.openDeviceRequests);return(A.length>=300||A.filter(x=>x.uid===i).length>=2)&&o(429,"Zu viele offene Freigabeanfragen."),p.openDeviceRequests[v]={...O,requestId:S,code:y,expiresAt:l+Ne},{status:"pending",code:y,expiresAt:l+Ne}}if(b.action==="list"){let A=Object.values(p.openDeviceRequests).filter(I=>ce(P(p.users,I.uid))).sort((I,N)=>I.expiresAt-N.expiresAt).map(I=>Tt(I,P(p.users,I.uid))),x=Object.values(p.devices).filter(I=>I.active===!0).map(I=>Et(I,P(p.users,I.uid)));return x.length>500&&o(429,"Ger\xE4teliste \xFCberschreitet das erlaubte Limit."),{requests:A,devices:x}}if(b.action==="approve"){let A=U(b.input.requestId),x=Object.entries(p.openDeviceRequests).find(([,R])=>R.requestId===A);x||o(409,"Freigabeanfrage nicht mehr offen.");let[I,N]=x;return Re(P(p.users,N.uid)),(I!==q(N.uid,N.deviceId)||P(p.devices,I))&&o(409,"Ger\xE4t ist bereits erfasst."),Object.keys(p.devices).length>=500&&o(429,"Ger\xE4telimit erreicht."),p.devices[I]={uid:N.uid,deviceId:N.deviceId,publicKey:N.publicKey,label:N.label,platform:N.platform,active:!0,approvedAt:l,approvedBy:i},delete p.openDeviceRequests[I],ze(p,{action:"approve",targetId:I,uid:i,time:l,executionId:w}),{status:"approved"}}let E=b.input.id;return(typeof E!="string"||!/^[a-f0-9]{64}$/.test(E)||P(p.devices,E)?.active!==!0)&&o(409,"Ger\xE4t ist nicht freigegeben."),Object.entries(p.devices).some(([A,x])=>A!==E&&x.active===!0&&(!d||d!=="android"||x.platform==="android")&&ce(P(p.users,x.uid))&&P(p.users,x.uid).role==="admin")||o(409,"Letztes freigegebenes Admin-Ger\xE4t kann nicht gesperrt werden."),p.devices[E]={...p.devices[E],active:!1,revokedAt:l,revokedBy:i},ze(p,{action:"revoke",targetId:E,uid:i,time:l,executionId:w}),{status:"revoked"}})}}function ze(e,t){let r=e.deviceApprovalAudit,n=Object.entries(r);if(n.length>=1e3){n.sort(([,f],[,a])=>f.time-a.time);for(let[f]of n.slice(0,n.length-999))delete r[f]}let{executionId:s,...c}=t;r[s]=c}var zt="zerostock.warehouse.browser.v1",ue=/^[A-Za-z0-9_-]{43}$/,Kt=/^[A-Za-z0-9_-]{86}$/,Fe=/^[A-Za-z0-9_-]{1,128}$/,qe=e=>typeof e=="string"&&/^[a-z][a-z0-9-]{4,62}$/.test(e),Ge=e=>Rt("sha256").update(e).digest("base64url"),Le=q,M=()=>{let e=new Error("Browserbuchung nicht erlaubt.");throw e.status=403,e};function de(e,t){return e&&Object.hasOwn(e,t)?e[t]:void 0}var He=Le;function Me({projectId:e,actorUid:t,browserId:r,body:n,now:s=Date.now()}){return(!qe(e)||typeof t!="string"||!Fe.test(t)||typeof r!="string"||!ue.test(r)||typeof n!="string"||!n.length||Buffer.byteLength(n)>32768||!Number.isSafeInteger(s)||s<=0||!Number.isSafeInteger(s+9e4))&&M(),{projectId:e,uid:t,browserId:r,challengeId:Ut(32).toString("base64url"),bodyHash:Ge(n),expiresAt:s+9e4}}function Jt({projectId:e,uid:t,browserId:r,challengeId:n,bodyHash:s,expiresAt:c}){return JSON.stringify([zt,e,t,r,n,s,c])}function $e({state:e,projectId:t,actorUid:r,body:n,proof:s,now:c=Date.now()}){(!qe(t)||typeof r!="string"||!Fe.test(r)||typeof n!="string"||!n.length||Buffer.byteLength(n)>32768||!Number.isSafeInteger(c)||c<=0)&&M();let f=de(e?.users,r);(f?.active!==!0||!["admin","employee"].includes(f.role))&&M();let{browserId:a,challengeId:u,signature:d}=s||{};(typeof a!="string"||!ue.test(a)||typeof u!="string"||!ue.test(u)||typeof d!="string"||!Kt.test(d))&&M();let i=de(e?.devices,Le(r,a));(i?.active!==!0||i.uid!==r||i.deviceId!==a||i.platform!=="browser")&&M();let l=de(e?.browserChallenges,u);(!l||l.usedAt!==void 0||l.projectId!==t||l.uid!==r||l.browserId!==a||l.challengeId!==u||l.bodyHash!==Ge(n)||!Number.isSafeInteger(l.expiresAt)||l.expiresAt<=c||l.expiresAt>c+9e4)&&M();let b=!1;try{let{id:v,key:k}=F(i.publicKey),w=Buffer.from(d,"base64url");b=v===a&&w.toString("base64url")===d&&Pt("sha256",Buffer.from(Jt(l)),{key:k,dsaEncoding:"ieee-p1363"},w)}catch{}return b||M(),{challengeId:u,usedAt:c}}var Ft=/^[A-Za-z0-9_-]{43}$/,qt=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,le=(e,t)=>e&&Object.hasOwn(e,t)?e[t]:void 0,pe=(e,t)=>Number.isSafeInteger(e)&&e>=0&&e<=t,V=e=>({article:"TEST-400",name:"\xDCbungsartikel",stock:e.stock});function Gt(e){let t;(typeof e!="string"||Buffer.byteLength(e)>768)&&o(400,"Ung\xFCltige Buchung.");try{t=JSON.parse(e)}catch{o(400,"Ung\xFCltige Buchung.")}(!t||typeof t!="object"||Array.isArray(t))&&o(400,"Ung\xFCltige Buchung.");let{type:r,qty:n,operationId:s}=t;return r==="read"&&Object.keys(t).length===1?{type:r}:((Object.keys(t).length!==3||!["in","out","shrink"].includes(r)||!pe(n,1e3)||n===0||typeof s!="string"||!qt.test(s))&&o(400,"Ung\xFCltige Buchung."),{type:r,qty:n,operationId:s})}function Ze({projectId:e,verifyIdToken:t,repository:r,now:n=Date.now}){return async({idToken:s,message:c,signature:f})=>{let a;try{a=JSON.parse(c)}catch{o(400,"Ung\xFCltige Anfrage.")}let{action:u,body:d,browserId:i,challengeId:l}=a||{};(!["prepare","commit"].includes(u)||typeof i!="string"||!Ft.test(i))&&o(400,"Ung\xFCltige Anfrage.");let b=Gt(d),v=(await t(s)).uid;return r.transact(k=>{let w=n(),S=le(k.users,v),y=le(k.devices,He(v,i));(S?.active!==!0||!["admin","employee"].includes(S.role)||y?.active!==!0||y.platform!=="browser"||y.uid!==v||y.deviceId!==i)&&o(403,"Browser nicht freigegeben.");let h=k.browserStock??={stock:0},p=h.challenges??={},T=h.movements??={};pe(h.stock,1e6)||o(503,"Testbestand nicht verf\xFCgbar.");for(let[J,A]of Object.entries(p))A.expiresAt<=w&&delete p[J];if(u==="prepare"){let J=Object.values(p);(J.length>=120||J.filter(x=>x.uid===v).length>=8)&&o(429,"Zu viele offene Anfragen.");let A=Me({projectId:e,actorUid:v,browserId:i,body:d,now:w});return p[A.challengeId]=A,A}let m=$e({state:{users:k.users,devices:k.devices,browserChallenges:p},projectId:e,actorUid:v,body:d,proof:{browserId:i,challengeId:l,signature:f},now:w});if(delete p[m.challengeId],b.type==="read")return{status:"ok",...V(h)};let{operationId:C,qty:B,type:g}=b,O=le(T,C),D=_t("sha256").update(d).digest("base64url");if(O)return(O.uid!==v||O.digest!==D)&&o(409,"Buchungskennung bereits verwendet."),{status:"duplicate",...V(h)};let E=h.stock+(g==="in"?B:-B);return E<0?{status:"insufficient",...V(h)}:!pe(E,1e6)||Object.keys(T).length>=500?{status:"limit",...V(h)}:(h.stock=E,T[C]={uid:v,digest:D,type:g,qty:B,stockAfter:E,at:w},{status:"booked",...V(h)})})}}var Q={"browser-pilot.html":`<!doctype html>
<html lang="de">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>ZeroStock \xB7 Browser-Pilot</title>
<style>
body{font:1rem/1.55 system-ui,sans-serif;background:#edf4ef;color:#172c23;margin:0;padding:1rem}
main{box-sizing:border-box;margin:8vh auto;max-width:33rem;background:white;padding:clamp(1rem,4vw,2rem);border:1px solid #becfc5;border-radius:1rem}
h1{font-size:1.7rem;margin:.2rem 0}h2{font-size:1.3rem}form label{display:block;margin-top:.75rem}
input,select,button{box-sizing:border-box;font:inherit;padding:.62rem;border-radius:.5rem}
input,select{width:100%;border:1px solid #687d70}button{border:1px solid #365545;color:#173d2a;background:white;cursor:pointer;margin:.75rem .5rem 0 0}
button.primary{background:#1a583a;color:white}button:disabled{opacity:.65;cursor:default}
.device-approval-content strong{display:block;font-size:1.4rem;margin-top:.75rem}
</style>
<main>
  <small>ZEROSTOCK / PILOT</small>
  <h1>Browser freigeben</h1>
  <p>Melde dich mit deinem ZeroStock-Pilotkonto an. Buchungen auf dieser Seite betreffen nur den \xDCbungsartikel. Dein echter Bestand bleibt unver\xE4ndert.</p>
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
    <hr>
    <h2>\xDCbungsartikel TEST-400</h2>
    <p>Testbestand: <strong id="stock">\u2013</strong> St\xFCck</p>
    <p id="stockStatus" role="status"></p>
    <form id="stockForm">
      <label for="stockType">Bewegung</label>
      <select id="stockType"><option value="in">Eingang</option><option value="out">Abgang</option><option value="shrink">Schwund</option></select>
      <label for="stockQty">Menge</label><input id="stockQty" type="number" min="1" max="1000" step="1" value="1" required>
      <button id="stockSubmit" class="primary" type="submit" disabled>Testbuchung ausf\xFChren</button>
    </form>
    <button id="stockRefresh" type="button">Testbestand aktualisieren</button>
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
import {createBrowserStockClient} from './browser-stock-client.mjs';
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
  function mountStock(getUser){
    const stk=by('stock'),notice=by('stockStatus'),bookForm=by('stockForm'),submit=by('stockSubmit'),
      refresh=by('stockRefresh'),type=by('stockType'),quantity=by('stockQty'),uid=getUser()?.uid;
    const client=createBrowserStockClient({projectId:config.projectId,getUser});
    const draftKey='zerostock-browser-stock-v1:'+config.projectId+':'+uid;
    let pending;
    try{pending=JSON.parse(sessionStorage.getItem(draftKey));}catch{}
    let busy=false,loaded=false;
    function render(){
      submit.disabled=busy||!loaded;
      refresh.disabled=busy;
      type.disabled=quantity.disabled=busy||Boolean(pending);
      if(pending){type.value=pending.type;quantity.value=pending.qty;}
      submit.textContent=pending?'Gleiche Buchung erneut pr\xFCfen':'Testbuchung ausf\xFChren';
    }
    async function run(operation){
      if(busy||!getUser())return;
      busy=true;render();
      notice.textContent=operation?'Buchung wird gepr\xFCft \u2026':'Testbestand wird geladen \u2026';
      try{
        const r=await (operation?client.book(operation):client.read());
        if(!getUser())return;
        stk.textContent=String(r.stock);loaded=true;
        if(operation){pending=null;try{sessionStorage.removeItem(draftKey);}catch{}}
        notice.textContent=({booked:'Testbuchung gespeichert.',duplicate:'Diese Buchung war bereits gespeichert.',
          insufficient:'Nicht genug im Testbestand. Es wurde nichts gebucht.',limit:'Der Pilot hat sein Buchungslimit erreicht.',
          ok:pending?'Offene Buchung: Du kannst dieselbe Buchung erneut pr\xFCfen.':''})[r.status]||'';
      }catch(error){
        if(!getUser())return;
        if(error?.status===403){
          loaded=false;notice.textContent='Browser nicht freigegeben. Bitte Status pr\xFCfen.';
        }else notice.textContent=operation?'Ergebnis unklar. Pr\xFCfe dieselbe Buchung erneut, um eine Doppelbuchung zu vermeiden.':'Testbestand nicht verf\xFCgbar. Bitte aktualisieren.';
      }finally{busy=false;if(getUser())render();}
    }
    stk.textContent='\u2013';render();
    bookForm.onsubmit=e=>{
      e.preventDefault();
      if(busy||!loaded||!getUser()||!bookForm.reportValidity())return;
      if(!pending){
        pending={type:type.value,qty:Number(quantity.value),operationId:crypto.randomUUID()};
        try{sessionStorage.setItem(draftKey,JSON.stringify(pending));}catch{}
      }
      void run(pending);
    };
    refresh.onclick=()=>run();
    void run();
  }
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
        onApproved:()=>{panel.hidden=true;result.hidden=false;mountStock(getUser);}});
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
`,"browser-stock-client.mjs":`import {createBrowserIdentity} from './browser-identity.mjs';

const encode=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');
export function createBrowserStockClient({projectId,getUser}){
  const uid=getUser()?.uid;
  if(!uid)throw Error('Anmeldung erforderlich.');
  const device=createBrowserIdentity({projectId,uid});
  const current=()=>{const u=getUser();if(u?.uid!==uid)throw Error('Sitzung beendet.');return u;};
  async function send(message,signature){
    const token=await current().getIdToken();current();
    const res=await fetch('/browser-stock',{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
      signal:AbortSignal.timeout(25000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({message:JSON.stringify(message),signature})});
    current();
    if(!res.ok)throw Object.assign(Error('Buchung nicht verf\xFCgbar.'),{status:res.status});
    return res.json();
  }
  async function execute(operation){
    const body=JSON.stringify(operation),{deviceId:browserId}=await device.identity();
    const c=await send({action:'prepare',browserId,body});
    const bodyHash=encode(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body)));
    if(c.projectId!==projectId||c.uid!==uid||c.browserId!==browserId||c.bodyHash!==bodyHash||
       !/^[A-Za-z0-9_-]{43}$/.test(c.challengeId)||!Number.isSafeInteger(c.expiresAt))throw Error('Falsche Buchungsbest\xE4tigung.');
    const signature=await device.sign(JSON.stringify(['zerostock.warehouse.browser.v1',projectId,uid,browserId,c.challengeId,bodyHash,c.expiresAt]));
    return send({action:'commit',browserId,body,challengeId:c.challengeId},signature);
  }
  return {read:()=>execute({type:'read'}),book:execute};
}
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
`};var Lt="https://zerostock-v6-pilot-sk26.blackwhitereligion.workers.dev",Ve="zerostock-v6-pilot-sk26";function ee(e){let t=e.TRACK_BROWSER_API_KEY;return e.TRACK_PROJECT_ID===Ve&&typeof t=="string"&&/^AIza[A-Za-z0-9_-]{20,90}$/.test(t)?Lt:null}function We(e,t){let r=new URL(e.url);if(!r.pathname.startsWith("/browser-pilot"))return null;let n=ee(t),s={"Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; script-src 'self' https://www.gstatic.com; connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"},c=(a,u,d="text/plain; charset=utf-8")=>new Response(u,{status:a,headers:{...s,"Content-Type":d}});if(!n||r.origin!==n)return c(404,"Nicht verf\xFCgbar.");if(e.method!=="GET")return c(405,"Methode nicht erlaubt.");if(r.pathname==="/browser-pilot")return Response.redirect(n+"/browser-pilot/",308);let f=r.pathname.slice(15);return f==="config.json"?c(200,JSON.stringify({projectId:Ve,apiKey:t.TRACK_BROWSER_API_KEY}),"application/json"):f===""?c(200,Q["browser-pilot.html"],"text/html; charset=utf-8"):f.endsWith(".mjs")&&Object.hasOwn(Q,f)?c(200,Q[f],"text/javascript; charset=utf-8"):c(404,"Nicht verf\xFCgbar.")}function fe({execute:e,allowedOrigins:t,pathname:r="/device-approvals"}){if(typeof e!="function"||!Array.isArray(t)||!t.length)throw Error("Approval HTTP not configured.");let n=new Set(t.map(s=>{let c=new URL(s);if(c.protocol!=="https:"||c.origin!==s)throw Error("Expected exact HTTPS origin.");return s}));return async function(c){let f=new Headers({"Cache-Control":"no-store","Content-Type":"application/json",Vary:"Origin","X-Content-Type-Options":"nosniff"}),a=(i,l=null)=>new Response(l===null?null:JSON.stringify(l),{status:i,headers:f}),u=c.headers.get("origin");if(new URL(c.url).pathname!==r)return a(404);if(!n.has(u))return a(403);if(f.set("Access-Control-Allow-Origin",u),f.set("Access-Control-Allow-Methods","POST"),f.set("Access-Control-Allow-Headers","Authorization, Content-Type"),c.method==="OPTIONS")return a(204);if(c.method!=="POST")return a(405);if(!/^application\/json(?:;|$)/i.test(c.headers.get("content-type")||""))return a(415);let d=/^Bearer ([^\s]{1,16000})$/.exec(c.headers.get("authorization")||"");if(!d)return a(401);try{let i=c.body?.getReader();if(!i)return a(400);let l=[],b=0;try{for(;;){let{value:w,done:S}=await i.read();if(S)break;if(b+=w.byteLength,b>8192)return i.cancel().catch(()=>{}),a(413);l.push(w)}}finally{i.releaseLock()}let v;try{v=JSON.parse(Buffer.concat(l,b).toString("utf8"))}catch{return a(400)}let k=await e({idToken:d[1],message:v?.message,signature:v?.signature,origin:u});return a(200,k)}catch(i){let l=[400,401,403,409,429].includes(i?.status)?i.status:503;return a(l,{error:l===503?"unavailable":"rejected"})}}}import{createHash as $t,randomUUID as Zt}from"node:crypto";var Xe=e=>typeof e=="string"&&/^KT[0-9]{1,60}$/.test(e);function re(e){if(typeof e!="string"||/[\p{Cc}\p{Cf}]/u.test(e))throw Error("Bitte eine g\xFCltige Order eingeben.");let t=e.trim().normalize("NFC").replace(/ +/g," ").toUpperCase().normalize("NFC"),r=/^(?:KT[ -]*)?([0-9]{1,60})$/.exec(t);if(r)return"KT"+r[1];if(t.length<1||t.length>80||!/[\p{L}\p{N}]/u.test(t)||!/^[\p{L}\p{M}\p{N} ._\/-]+$/u.test(t))throw Error("Order: bis zu 80 Zeichen. Buchstaben, Zahlen, Leerzeichen, Punkt, Bindestrich, Unterstrich oder / verwenden.");return t}function G(e){return JSON.stringify(e,(t,r)=>{if(r&&typeof r=="object"&&!Array.isArray(r)){if(Object.getPrototypeOf(r)!==Object.prototype&&Object.getPrototypeOf(r)!==null)throw new Error("Dateianh\xE4nge vor dem Speichern serialisieren.");return Object.fromEntries(Object.keys(r).sort().map(n=>[n,r[n]]))}return r})}function te(e){if(Array.isArray(e))return e.map(te);if(!e||typeof e!="object")return e;let t=Object.fromEntries(Object.entries(e).map(([r,n])=>[r,te(n)]));if(typeof t.path=="string"){let r=/^container-track\/[^/]+\/photos\/([a-f0-9]{64})\.jpg$/.exec(t.path);r&&(delete t.path,t.contentHash=r[1])}return t}var Ht=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Zurich",year:"numeric",month:"2-digit",day:"2-digit"});function W(e){if(typeof e!="string"||!/^(?:19|20)[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(e))return!1;let t=Date.parse(e+"T00:00:00Z");return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===e}function Mt(e){if(!Number.isFinite(e)||e<=0||!Number.isFinite(new Date(e).getTime()))return"";let t=Object.fromEntries(Ht.formatToParts(e).map(({type:r,value:n})=>[r,n]));return[t.year,t.month,t.day].join("-")}function ge(e){return W(e?.operationDate)?e.operationDate:Mt(e?.createdAt)}function Ye(e,t,r,n){if(!W(r))throw Error("Bitte ein g\xFCltiges Vorgangsdatum w\xE4hlen.");if(!["delivery","return"].includes(t))throw Error("Ung\xFCltige Vorgangsart.");let s=typeof n=="string"?n.trim().replace(/\s+/g," ").toUpperCase():"";if(!s||s.length>120||!/[\p{L}\p{N}]/u.test(s))throw Error("Bitte einen eindeutigen Kunden oder eine g\xFCltige Referenz eingeben.");return JSON.stringify([re(e),t,r,s])}var K=e=>$t("sha256").update(e).digest("hex"),Qe={order:"kt",job:"jobId",timer:"id"},Vt=480*60*1e3,et=100;function X(e){return(!e||typeof e!="object"||Array.isArray(e))&&o(400,"Ung\xFCltige Anfrage."),e}function Wt(e){let{kind:t,id:r,kt:n,baseRevision:s,eventId:c,at:f}=e;Object.hasOwn(Qe,t)||o(400,"Unbekannte Datensatzart."),(typeof r!="string"||!r.trim()||r.length>180||/[\u0000-\u001f]/.test(r))&&o(400,"Ung\xFCltige Kennung."),U(c);let a;try{a=re(n)}catch{o(400,"Ung\xFCltige Order.")}(a!==n||!Number.isSafeInteger(s)||s<0||!Number.isSafeInteger(f)||f<0)&&o(400,"Ung\xFCltige Datensatzversion.");let u=X(e.body);if((u.kt!==n||u[Qe[t]]!==r||Object.hasOwn(u,"revision"))&&o(400,"Widerspr\xFCchlicher Datensatz."),t==="order"&&(r!==n||Object.keys(u).some(i=>i!=="kt"))&&o(400,"Ung\xFCltiger KT-Auftrag."),t==="job"&&(!["delivery","return"].includes(u.mode)||!Array.isArray(u.containers)||u.containers.length>50)&&o(400,"Ung\xFCltiger Vorgang."),t==="job")for(let i of u.containers)X(i),i.number!==void 0&&(typeof i.number!="string"||i.number.length>180)&&o(400,"Ung\xFCltige Containernummer."),i.photos!==void 0&&i.photos!==null&&X(i.photos);let d=G(te(u));return(Buffer.byteLength(d)>512*1024||/(?:"__proto__"|"constructor"|"prototype")\s*:/.test(d))&&o(400,"Ung\xFCltige Metadaten."),d}function be(e,t=!1){if(!e?.operationDate&&!t)return null;try{return Ye(e.kt,e.mode,ge(e),e.reference)}catch{return null}}function tt(e,t,r,n){let s=be(r);s||o(400,"Ung\xFCltiges Vorgangsdatum oder Referenz.");let c=K(s);e.dateAliases?.[c]&&e.dateAliases[c]!==t&&o(409,"Vorgang mit diesem Datum existiert bereits.");for(let[f,a]of Object.entries(e.records))f===t||a.kind!=="job"||a.kt!==r.kt||be(JSON.parse(a.bodyJSON),!0)===s&&o(409,"Vorgang mit diesem Datum existiert bereits.");if(n){let f=be(n,!0);e.dateAliases??={},f&&(e.dateAliases[K(f)]??=t),e.dateAliases[c]=t}}function rt(e){return G((e?.containers||[]).filter(t=>Object.keys(t.photos||{}).length).map(t=>({number:t.number,type:t.type,photos:t.photos||{}})))}function nt(e,t){let r=JSON.parse(e.bodyJSON);if(!t.photos&&Array.isArray(r.containers))for(let n of r.containers)delete n.photos;return{kind:e.kind,id:e.id,kt:e.kt,revision:e.revision,body:r}}function ot(e,t){if(t===!1)return{values:[],next:null};t!==void 0&&(typeof t!="string"||t.length>300)&&o(400,"Ung\xFCltige Seitenauswahl.");let r=Object.keys(e||{}).sort().filter(s=>!t||s>t),n=r.slice(0,et);return{values:n.map(s=>e[s]),next:r.length>et?n.at(-1):null}}function it({verifyIdToken:e,decodeIntegrity:t,verifyDevice:r,readProfile:n,repository:s,now:c=Date.now}){return async function({idToken:a,message:u,integrityToken:d}){(typeof a!="string"||a.length>16e3||typeof u!="string"||Buffer.byteLength(u)>600*1024||typeof d!="string"||d.length>4e4)&&o(400,"Ung\xFCltige Anfrage.");let i=await e(a),l=U(i.uid),b=r?null:await t(d),v=c();r||Ie(b,xe(l,a,u),v);let k;try{k=JSON.parse(u)}catch{o(400,"Ung\xFCltige Anfrage.")}X(k),X(k.input),U(k.nonce);let w=r?.({uid:l,idToken:a,message:u,integrityToken:d,envelope:k,time:v});["authorize","list","sync","getGrants","setGrants","correctJobDate"].includes(k.action)||o(400,"Unbekannte Aktion.");let y=await n(l);(!y||y.active===!1||!["admin","employee"].includes(y.role))&&o(403,"Kein Modulzugriff.");let h;if(["getGrants","setGrants"].includes(k.action)){y.role!=="admin"&&o(403,"Adminberechtigung erforderlich."),h=U(k.input.uid);let m=await n(h);(h===l||m?.role!=="employee")&&o(403,"Mitarbeiterkonto erforderlich."),k.action==="setGrants"&&ae(k.input.permissions)}let p=K(l+`
`+k.nonce),T=Zt();return s.transact(m=>{w?.(m),m.grants??={},m.records??={},m.events??={},m.nonces??={};let C=Se(y,m.grants[l]);for(let[R,z]of Object.entries(m.nonces))(typeof z=="number"?z:z.expiresAt)<=v&&delete m.nonces[R];m.nonces[p]&&m.nonces[p].owner!==T&&o(409,"Anfrage wurde bereits verwendet."),!m.nonces[p]&&Object.keys(m.nonces).length>=1e4&&o(429,"Zu viele Anfragen."),m.nonces[p]={expiresAt:v+12e4,owner:T};let{action:B,input:g}=k;if(B==="authorize")return{uid:l,permissions:C,issuedAt:v,expiresAt:v+Vt,features:{dateCorrection:!0,freeOrder:!0}};if(B==="getGrants")return m.grants[h]||Object.fromEntries(Object.keys(C).map(R=>[R,!1]));if(B==="setGrants")return m.grants[h]=ae(g.permissions),{saved:!0};if(B==="list"){let R=ot(m.records,g.recordsAfter),z=ot(m.events,g.eventsAfter),L=j=>g.freeOrder===!0?j:j.filter($=>Xe($.kt));return{records:L(R.values).map(j=>nt(j,C)),events:L(z.values).map(j=>({historyId:j.historyId,actorUid:j.uid,eventId:j.eventId,kind:j.kind,id:j.id,kt:j.kt,at:j.at,revision:j.revision,...j.dateCorrection?{dateCorrection:j.dateCorrection}:{},body:nt(j,C).body})),recordsAfter:R.next,eventsAfter:z.next}}if(B==="correctJobDate"){C.write||o(403,"Schreibberechtigung fehlt.");let{id:R,date:z,eventId:L,baseRevision:j}=g;(typeof R!="string"||R.length>180||!W(z)||!Number.isSafeInteger(j)||j<1)&&o(400,"Ung\xFCltige Datumskorrektur."),U(L);let $="job:"+K(R),oe=K(l+`
`+L),ye=K(G({action:B,id:R,date:z,eventId:L,baseRevision:j})),ie=m.events[oe];if(ie)return ie.fingerprint!==ye&&o(409,"Abweichende Datumskorrektur."),{revision:ie.revision};let H=m.records[$];(!H||H.revision!==j)&&o(409,"Vorgang erneut \xF6ffnen.");let _=JSON.parse(H.bodyJSON);if((_.imported||_.legacy||_.legacySource||_.source==="migration")&&o(403,"Archivdatum bleibt unver\xE4ndert."),z===_.operationDate)return{revision:H.revision};let ve={from:ge(_),to:z,at:v,actorUid:l},we={..._,operationDate:z,updatedAt:v,lastDateCorrection:ve};tt(m,$,we,_);let ke=G(we),se=H.revision+1;return m.records[$]={...H,revision:se,bodyJSON:ke},m.events[oe]={uid:l,eventId:L,kind:"job",id:R,kt:H.kt,at:v,clientAt:v,historyId:oe,revision:se,fingerprint:ye,bodyJSON:ke,dateCorrection:ve},{revision:se}}let O=Wt(g),D=g.kind+":"+K(g.id),E=K(l+`
`+g.eventId),J=K(G(g)),A=m.events[E];if((g.eventId.startsWith("import-")?C.import:C.write)||o(403,"Schreibberechtigung fehlt."),A)return A.fingerprint!==J&&o(409,"Bewegungskennung widerspricht gespeicherten Daten."),{revision:A.revision};let x=m.records[D];x&&x.kt!==g.kt&&o(409,"Datensatz geh\xF6rt zu einem anderen Auftrag.");let I=x?JSON.parse(x.bodyJSON):null;g.kind==="job"&&!C.photos&&rt(g.body)!==rt(I)&&o(403,"Fotoberechtigung fehlt."),g.kind==="job"&&(I&&(I.operationDate!==void 0||g.body.operationDate!==void 0)&&(I.operationDate!==g.body.operationDate||I.createdAt!==g.body.createdAt||I.reference!==g.body.reference||I.mode!==g.body.mode)&&o(409,"Datierte Vorgangsidentit\xE4t darf nicht \xFCberschrieben werden."),G(g.body.lastDateCorrection??null)!==G(I?.lastDateCorrection??null)&&o(409,"Datumskorrekturen m\xFCssen \xFCber die eigene Aktion erfolgen."),g.body.operationDate!==void 0&&((!W(g.body.operationDate)||!Number.isSafeInteger(g.body.createdAt)||g.body.createdAt<1)&&o(400,"Ung\xFCltiges Vorgangsdatum."),tt(m,D,g.body))),!x&&g.kind!=="order"&&!m.records["order:"+K(g.kt)]&&o(409,"KT-Auftrag fehlt.");let N=x?.revision||0;return x?.bodyJSON!==O&&(N!==g.baseRevision&&o(409,"Versionskonflikt."),N++,m.records[D]={kind:g.kind,id:g.id,kt:g.kt,revision:N,bodyJSON:O}),m.events[E]={uid:l,eventId:g.eventId,kind:g.kind,id:g.id,kt:g.kt,at:v,clientAt:g.at,historyId:E,revision:N,fingerprint:J,bodyJSON:O},{revision:N}})}}function st(e,t){(!e||typeof e!="object"||Array.isArray(e)||!e.users||typeof e.users!="object")&&o(503,"Pilotprofile nicht verf\xFCgbar.");let r=e.containerTrack??={},n=r.pilotDevices??={},s=r.deviceApproval??={},c={},f=s.browserDevices??={};for(let[d,i]of Object.entries(f))(!i||i.platform!=="browser"||typeof i.uid!="string"||typeof i.active!="boolean"||i.deviceId!==F(i.publicKey).id||q(i.uid,i.deviceId)!==d)&&o(503,"Ung\xFCltiger Browser-Ger\xE4tezustand."),c[d]=i;for(let[d,i]of Object.entries(n)){(!/^[a-f0-9]{64}$/.test(d)||!i||typeof i.uid!="string"||typeof i.active!="boolean")&&o(503,"Ung\xFCltiger Pilot-Ger\xE4tezustand.");let{id:l}=F(i.publicKey);q(i.uid,l)!==d&&o(503,"Ung\xFCltige Pilot-Ger\xE4tekennung."),c[d]={...i,deviceId:l,platform:"android",label:i.label||"Android-Pilotger\xE4t"}}let a={...s,users:e.users,devices:c,browserStock:e.browserStockPilot},u=t(a);for(let[d,i]of Object.entries(a.devices)){if(i.platform==="browser"){Object.hasOwn(n,d)&&o(503,"Ger\xE4tekennung bereits belegt."),f[d]=i;continue}i.platform!=="android"&&o(403,"Unbekannte Ger\xE4teplattform."),!(Object.hasOwn(n,d)&&n[d].active===i.active)&&(n[d]={...n[d],...i})}for(let d of["openDeviceRequests","deviceApprovalNonces","deviceApprovalAudit"])a[d]&&(s[d]=a[d]);return a.browserStock!==void 0&&(e.browserStockPilot=a.browserStock),u}import{createPrivateKey as Xt,createPublicKey as Yt,sign as Qt,verify as er}from"node:crypto";var at="https://oauth2.googleapis.com/token",tr="https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",rr=["https://www.googleapis.com/auth/firebase.database","https://www.googleapis.com/auth/userinfo.email","https://www.googleapis.com/auth/identitytoolkit"].join(" "),ct=e=>Buffer.from(JSON.stringify(e)).toString("base64url"),dt=1024*1024;async function Y(e,t){let r=e.body?.getReader();r||o(503,"Missing Firebase response");let n=0,s=[];try{for(;;){let{value:c,done:f}=await r.read();if(f)break;n+=c.byteLength,n>t&&(r.cancel().catch(()=>{}),o(503,"Pilot data limit")),s.push(c)}}finally{r.releaseLock()}return JSON.parse(Buffer.concat(s,n).toString("utf8"))}function ut(e,{accessPilot:t=!1}={}){let r=t?"":"containerTrack",n=t?{exportFormat:!0}:{},s=t?2*dt:dt;return{async transact(c){for(let f=0;f<4;f++){let a=await e(r,{...n,method:"GET",headers:{"X-Firebase-ETag":"true"}}),u=a.headers.get("etag");(!a.ok||!u)&&o(503,"Database unavailable");let d=await Y(a,s)??{};(typeof d!="object"||Array.isArray(d))&&o(503,"Malformed pilot state");let i=t?st(d,c):c(d),l=JSON.stringify(d);Buffer.byteLength(l)>s&&o(503,"Pilot data limit");let b=await e(r,{method:"PUT",headers:{"If-Match":u,"Content-Type":"application/json"},body:l});if(b.body?.cancel().catch(()=>{}),b.ok)return i;b.status!==412&&o(503,"Database unavailable")}o(409,"Concurrent change")}}}function ne(e,{request:t=fetch,now:r=Date.now}={}){let{projectId:n,databaseURL:s}=De(e),c=JSON.parse(e.TRACK_FIREBASE_SERVICE_ACCOUNT_JSON||"{}");if(c.type!=="service_account"||c.project_id!==n||!/^[a-z0-9-]+@/.test(c.client_email||"")||!c.client_email.endsWith("@"+n+".iam.gserviceaccount.com"))throw Error("A dedicated service account from the pilot project is required.");let f=Xt(c.private_key),a=async(w,S={})=>{let y=await t(w,{...S,redirect:"manual",signal:AbortSignal.timeout(9e3)});return y.status>=300&&y.status<400&&(y.body?.cancel().catch(()=>{}),o(503,"Unexpected Firebase redirect")),y},u,d,i=0;async function l(){let w=Math.floor(r()/1e3);if(u&&u.until>w+60)return u.value;let S=ct({alg:"RS256",typ:"JWT"})+"."+ct({iss:c.client_email,scope:rr,aud:at,iat:w,exp:w+3600}),y=Qt("RSA-SHA256",Buffer.from(S),f).toString("base64url"),h=await a(at,{method:"POST",body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:S+"."+y})});h.ok||o(503,"Firebase access unavailable");let p=await Y(h,32768);return(typeof p.access_token!="string"||!Number.isFinite(p.expires_in)||p.expires_in<=60)&&o(503,"Firebase access unavailable"),u={value:p.access_token,until:w+Math.min(3600,p.expires_in)},u.value}async function b(w){if(!d||r()>=i){let S=await a(tr);S.ok||o(503,"Firebase key set unavailable");let y=await Y(S,65536);(!Array.isArray(y.keys)||!y.keys.length)&&o(503,"Firebase key set unavailable");let h=Number(/max-age=(\d+)/i.exec(S.headers.get("cache-control")||"")?.[1]||60);d=new Map(y.keys.filter(p=>p.kty==="RSA"&&p.kid).map(p=>[p.kid,Yt({key:p,format:"jwk"})])),i=r()+Math.min(3600,Math.max(5,h))*1e3}return d.get(w)}async function v(w){let S=w.split("."),y,h,p,T;try{if(S.length!==3||S.some(D=>!/^[A-Za-z0-9_-]+$/.test(D)))throw Error();[y,h]=S.slice(0,2).map(D=>JSON.parse(Buffer.from(D,"base64url").toString("utf8")));let O=Math.floor(r()/1e3);if(p=h.auth_time,y.alg!=="RS256"||typeof y.kid!="string"||!y.kid||y.kid.length>128||h.aud!==n||h.iss!=="https://securetoken.google.com/"+n||h.firebase?.tenant!=null||!Number.isInteger(h.exp)||h.exp<=O||!Number.isInteger(h.iat)||h.iat>O+5||!Number.isInteger(p)||p<1||p>O+5)throw Error();T=U(h.sub)}catch{o(401,"Invalid Firebase ID token")}let m=await b(y.kid);(!m||!er("RSA-SHA256",Buffer.from(S[0]+"."+S[1]),m,Buffer.from(S[2],"base64url")))&&o(401,"Invalid Firebase ID token");let C=await a("https://identitytoolkit.googleapis.com/v1/projects/"+n+"/accounts:lookup",{method:"POST",headers:{Authorization:"Bearer "+await l(),"Content-Type":"application/json"},body:JSON.stringify({localId:[T]})});C.ok||o(503,"Account status unavailable");let B=(await Y(C,128*1024)).users?.find(O=>O.localId===T),g=Number(B?.validSince);return(!B||B.disabled===!0||!Number.isInteger(g)||g<0||p<g)&&o(401,"Invalid Firebase account"),{uid:T}}async function k(w,{method:S="GET",headers:y={},body:h,exportFormat:p=!1}={}){let T=new Headers(y);return T.set("Authorization","Bearer "+await l()),a(s+w+".json"+(p?"?format=export":""),{method:S,headers:T,body:h})}return{projectId:n,verifyIdToken:v,readProfile:async w=>{let S=await k("users/"+encodeURIComponent(U(w)));S.ok||o(503,"Profile unavailable");let y=await Y(S,32768);return y?.active===!0?y:null},repository:ut(k),approvalRepository:ut(k,{accessPilot:!0})}}var lt=1300*1024;async function nr(e){Number(e.headers.get("content-length"))>lt&&o(413,"Request too large");let t=e.body?.getReader(),r=[],n=0;t||o(400,"Body missing");try{for(;;){let{value:s,done:c}=await t.read();if(c)break;n+=s.byteLength,n>lt&&(t.cancel().catch(()=>{}),o(413,"Request too large")),r.push(s)}}finally{t.releaseLock()}try{return JSON.parse(Buffer.concat(r,n).toString("utf8"))}catch{o(400,"Invalid JSON")}}function pt(e){return async function(r){let n=new Headers({"Cache-Control":"no-store","X-Content-Type-Options":"nosniff",Vary:"Origin"}),s=r.headers.get("origin"),c=(a,u)=>new Response(a,{status:u,headers:n}),f=new URL(r.url).pathname;if(r.method==="GET"&&f==="/healthz")return n.set("X-ZeroStock-Pilot-Features","date-correction-v1,free-order-v1"),c("ok",200);if(f!=="/track")return c(null,404);if(s==="https://localhost"&&(n.set("Access-Control-Allow-Origin",s),n.set("Access-Control-Allow-Headers","Authorization, Content-Type"),n.set("Access-Control-Allow-Methods","POST")),r.method==="OPTIONS")return c(null,s==="https://localhost"?204:403);if(r.method!=="POST")return c(null,404);n.set("Content-Type","application/json; charset=utf-8");try{s&&s!=="https://localhost"&&o(403,"Invalid origin"),/^application\/json(?:;|$)/i.test(r.headers.get("content-type")||"")||o(415,"JSON expected");let a=/^Bearer ([^\s]+)$/.exec(r.headers.get("authorization")||"");(!a||a[1].length>16e3)&&o(401,"Invalid authorization");let u=await nr(r),d=await e({idToken:a[1],message:u?.message,integrityToken:u?.integrityToken});return c(JSON.stringify(d),200)}catch(a){let u=[400,401,403,409,413,415,429,503].includes(a?.status)?a.status:503;return c(JSON.stringify({error:u===409?"conflict":u===503?"unavailable":"rejected"}),u)}}}var me,ft,he,gt,en={fetch(e,t){let r=We(e,t);if(r)return r;if(gt!==t||!me){let s,c,f,a=ee(t);ft=fe({allowedOrigins:["https://localhost",...a?[a]:[]],execute:u=>{if(!c){let d=ne(t);c=_e({projectId:d.projectId,verifyIdToken:d.verifyIdToken,repository:d.approvalRepository,allowedPlatforms:a?["android","browser"]:["android"]})}return c({...u,platform:u.origin===a?"browser":"android"})}}),he=a?fe({pathname:"/browser-stock",allowedOrigins:[a],execute:u=>{if(!f){let{projectId:d,verifyIdToken:i,approvalRepository:l}=ne(t);f=Ze({projectId:d,verifyIdToken:i,repository:l})}return f(u)}}):null,me=pt(u=>{if(!s){let d=ne(t);s=it({...d,verifyDevice:Te(d.projectId)})}return s(u)}),gt=t}let n=new URL(e.url);return n.pathname==="/device-approvals"?ft(e):n.pathname==="/browser-stock"&&n.origin===ee(t)&&he?he(e):me(e)}};export{en as default};
