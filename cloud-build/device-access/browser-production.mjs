import {initializeApp} from 'https://www.gstatic.com/firebasejs/12.17.1/firebase-app.js';
import {initializeAuth,browserSessionPersistence,onAuthStateChanged,signInWithEmailAndPassword,signOut,sendPasswordResetEmail} from 'https://www.gstatic.com/firebasejs/12.17.1/firebase-auth.js';
import {setupBrowserLanguage,t} from './browser-i18n.mjs';
import {createBrowserApprovalClient} from './browser-approval-client.mjs';
import {mountWarehouseStaging} from './browser-warehouse-staging.mjs';
import {mountBrowserWorkspace} from './browser-workspace.mjs';
import {mountCustomerPlan} from './browser-customer-plan.mjs';
import {mountDeviceRequest} from './approval-ui.mjs';
const by=id=>document.getElementById(id);
const form=by('login'),password=by('password'),session=by('session'),status=by('status'),panel=by('device'),result=by('approved'),warehouse=by('warehousePanel');
setupBrowserLanguage(document);
try{
  if(location.origin!=='https://zerostock-v6-produktiv.blackwhitereligion.workers.dev')throw Error();
  const config=await fetch('/browser/config.json',{cache:'no-store',credentials:'omit',redirect:'error'}).then(r=>{
    if(!r.ok)throw Error();return r.json();
  });
  if(config.projectId!=='zerostock-v6-produktiv'||!/^AIza[A-Za-z0-9_-]{20,90}$/.test(config.apiKey)||Object.keys(config).length!==2)throw Error();
  const auth=initializeAuth(initializeApp(config,'zerostock-browser-production'),{persistence:browserSessionPersistence});
  let mounted,customerMount,warehouseMount,workspaceMount,epoch=0;
  if('serviceWorker'in navigator)void navigator.serviceWorker.register('/browser/service-worker.mjs',{type:'module',scope:'/browser/'}).catch(()=>{});
  const reset=()=>{epoch++;mounted?.dispose();mounted=null;customerMount?.dispose();customerMount=null;warehouseMount?.dispose();warehouseMount=null;workspaceMount?.dispose();workspaceMount=null;by('authScreen').hidden=false;result.hidden=true;warehouse.hidden=true;by('warehouseArticle').replaceChildren();by('warehouseStock').textContent='–';by('warehouseSerial').value='';by('warehouseQty').value='1';by('warehouseNotice').textContent='';};
  onAuthStateChanged(auth,user=>{
    reset();const currentEpoch=epoch;
    form.hidden=Boolean(user);session.hidden=!user;panel.hidden=!user;status.textContent='';
    if(!user)return;
    const getUser=()=>epoch===currentEpoch&&auth.currentUser===user?user:null;
    try{
      const client=createBrowserApprovalClient({projectId:config.projectId,getUser});
      by('recheck').onclick=()=>location.reload();
      mounted=mountDeviceRequest(panel,{client,translate:t,platform:'browser',checkOnMount:true,isCurrent:()=>Boolean(getUser()),onApproved:approval=>{
        if(!getUser())return;panel.hidden=true;by('authScreen').hidden=true;result.hidden=false;
        if(approval.role==='customer'){warehouse.hidden=true;customerMount=mountCustomerPlan({root:by('customerPanel'),client,getUser});}
        else{
          workspaceMount=mountBrowserWorkspace({doc:document,getUser,chooseArticle:(id,serial)=>warehouseMount?.chooseArticle(id,serial),mutateCatalog:command=>warehouseMount.mutate(command)});
          warehouseMount=mountWarehouseStaging({doc:document,root:warehouse,projectId:config.projectId,getUser,path:'/browser-warehouse',readGate:client.readGate,onSnapshot:workspaceMount.publish,onLock:workspaceMount.clear,translate:t});
        }
      }});
    }catch{status.textContent=t('Die Freigabe benötigt einen Browser mit sicherem lokalem Speicher.');}
  },()=>{reset();status.textContent=t('Die Anmeldung konnte nicht geprüft werden.');});
  form.addEventListener('submit',async e=>{
    e.preventDefault();form.elements.submitLogin.disabled=true;status.textContent='';const entered=password.value;password.value='';
    try{await signInWithEmailAndPassword(auth,by('email').value.trim(),entered);}
    catch(error){status.textContent=error?.code==='auth/network-request-failed'?t('Keine Verbindung. Bitte erneut versuchen.'):t('Anmeldung nicht möglich. Prüfe E-Mail und Passwort.');}
    finally{form.elements.submitLogin.disabled=false;}
  });
  by('resetPassword').onclick=async()=>{const email=by('email').value.trim();if(!email){status.textContent=t('Zuerst E-Mail eingeben.');return;}try{await sendPasswordResetEmail(auth,email);status.textContent=t('Falls das Konto existiert, wird eine E-Mail versendet.');}catch{status.textContent=t('Passwort-Reset derzeit nicht möglich.');}};
  by('logout').onclick=async()=>{reset();panel.hidden=true;try{await signOut(auth);}catch{status.textContent=t('Abmelden fehlgeschlagen. Bitte Tab schliessen.');}};
}catch{status.textContent=t('ZeroStock ist gerade nicht verfügbar.');}
