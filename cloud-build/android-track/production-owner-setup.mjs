import {adminProofPackage,adminProofProject,prepareProductionAdminProof} from './production-admin-proof.mjs';
// Owner-assisted bootstrap only. No token, profile grant, DB write or transport.
export function createProductionOwnerSetup({getAuth,getEpoch,native,sendVerification,reload,clock=Date.now}){
 const unavailable=()=>Error('Erstfreigabe nicht verfügbar. Anmeldung und E-Mail-Bestätigung prüfen.');
 function session(verified=false){
  const auth=getAuth(), user=auth?.currentUser, epoch=getEpoch();
  const current=()=>user&&getAuth()===auth&&auth.currentUser===user&&auth.app?.options?.projectId===adminProofProject&&typeof user.uid==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(user.uid)&&Number.isSafeInteger(epoch)&&epoch>=0&&epoch===getEpoch()&&(!verified||user.emailVerified===true);
  if(!current())throw unavailable();
  return {user,epoch,current,check(){if(!current())throw unavailable();}};
 }
 return {
  async sendVerification(){const s=session();if(s.user.emailVerified===true)return;await sendVerification(s.user);s.check();},
  async reload(){const s=session();await reload(s.user);s.check();return s.user.emailVerified===true;},
  async identity(){const s=session(true),d=await native.publicIdentity();s.check();if(!/^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(d?.deviceId)||!/^[A-Za-z0-9_-]{94,174}$/.test(d?.publicKey))throw unavailable();return {uid:s.user.uid,deviceId:d.deviceId,publicKey:d.publicKey};},
  async prove(challenge){const s=session(true),original=Object.freeze({...challenge});
   const proof=await prepareProductionAdminProof({config:{project:adminProofProject,appPackage:adminProofPackage},challenge:original,clock,
    native:{publicIdentity:()=>native.publicIdentity(),confirmAndSign:request=>native.confirmAndSign({...request,signedInUid:s.user.uid})},
    getSession:()=>s.current()?{uid:s.user.uid,epoch:s.epoch,project:adminProofProject,emailVerified:true}:null});
   s.check();return {original,proof};
  }
 };
}

// Only the production candidate auth-no-role view has these elements. No
// credential, proof or challenge is persisted. UI is cleared across accounts.
export function attachProductionOwnerUI({setup,document,getAuth,getEpoch}){
 const ids=['ownerSetup','ownerVerifyEmail','ownerReloadEmail','ownerIdentity','ownerChallenge','ownerProof','ownerOutput','ownerStatus'];
 const nodes=Object.fromEntries(ids.map(k=>[k,document.getElementById(k)]));
 if(ids.some(k=>!nodes[k]))return {reset(){}};
 const {ownerSetup,ownerVerifyEmail,ownerReloadEmail,ownerIdentity,ownerChallenge,ownerProof,ownerOutput,ownerStatus}=nodes;
 let revision=0,busy=false;
 const buttons=[ownerVerifyEmail,ownerReloadEmail,ownerIdentity,ownerProof];
 const reset=()=>{revision++;busy=false;ownerSetup.open=false;ownerChallenge.value='';ownerOutput.value='';ownerStatus.textContent='';for(const b of buttons)b.disabled=false;};
 function run(work){return async()=>{
  if(busy)return;const auth=getAuth(),user=auth?.currentUser,epoch=getEpoch(),stamp=revision;
  const current=()=>stamp===revision&&auth===getAuth()&&auth?.currentUser===user&&getEpoch()===epoch&&document.getElementById('authNoRole')?.classList.contains('active');
  if(!user||!current())return;
  busy=true;for(const b of buttons)b.disabled=true;ownerOutput.value='';ownerStatus.textContent='';
  try{const r=await work();if(current()){ownerOutput.value=r.output||'';ownerStatus.textContent=r.status;}}
  catch{if(current())ownerStatus.textContent='Nicht bestätigt. E-Mail, Verbindung, Geräte-ID und Gültigkeit der Herausforderung prüfen.';}
  finally{if(stamp===revision){busy=false;for(const b of buttons)b.disabled=false;}}
 };}
 ownerVerifyEmail.onclick=run(async()=>{await setup.sendVerification();return {status:'E-Mail-Bestätigung angefordert. Posteingang prüfen.'};});
 ownerReloadEmail.onclick=run(async()=>({status:await setup.reload()?'E-Mail bestätigt.':'E-Mail noch nicht bestätigt.'}));
 ownerIdentity.onclick=run(async()=>({output:JSON.stringify(await setup.identity()),status:'Geräte-ID bereit. Nur an die zuständige Lagerverwaltung übermitteln.'}));
 ownerProof.onclick=run(async()=>{const text=ownerChallenge.value.trim();if(text.length>2048||!text)throw Error();return {output:JSON.stringify(await setup.prove(JSON.parse(text))),status:'Nachweis erstellt. Es wurde keine Berechtigung erteilt.'};});
 return {reset};
}
