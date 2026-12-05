import {initializeApp} from 'https://www.gstatic.com/firebasejs/12.17.1/firebase-app.js';
import {initializeAuth,browserSessionPersistence,onAuthStateChanged,signInWithEmailAndPassword,signOut} from 'https://www.gstatic.com/firebasejs/12.17.1/firebase-auth.js';
import {createBrowserApprovalClient} from './browser-approval-client.mjs';
import {mountDeviceRequest} from './approval-ui.mjs';

const by=id=>document.getElementById(id);
const form=by('login'),password=by('password'),session=by('session'),status=by('status'),panel=by('device');
const logout=by('logout'),result=by('approved');
try{
  const config=await fetch('/browser-pilot/config.json',{cache:'no-store',credentials:'omit',redirect:'error'}).then(r=>{
    if(!r.ok)throw Error('Pilot nicht verfügbar.');return r.json();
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
    }catch{status.textContent='Die Freigabe benötigt einen Browser mit sicherem lokalem Speicher.';}
  },()=>{status.textContent='Die Anmeldung konnte nicht geprüft werden.';});
  form.addEventListener('submit',async e=>{
    e.preventDefault();form.elements.submitLogin.disabled=true;status.textContent='';
    const entered=password.value;password.value='';
    try{await signInWithEmailAndPassword(auth,by('email').value.trim(),entered);}
    catch(error){status.textContent=error?.code==='auth/network-request-failed'?'Keine Verbindung. Bitte erneut versuchen.':'Anmeldung nicht möglich. Prüfe E-Mail und Passwort.';}
    finally{form.elements.submitLogin.disabled=false;}
  });
  logout.onclick=async()=>{try{await signOut(auth);}catch{status.textContent='Abmelden fehlgeschlagen. Bitte Tab schliessen.';}};
}catch{status.textContent='Der Browser-Pilot ist gerade nicht verfügbar.';}
