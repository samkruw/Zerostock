import {initializeApp} from 'https://www.gstatic.com/firebasejs/12.17.1/firebase-app.js';
import {initializeAuth,browserSessionPersistence,onAuthStateChanged,signInWithEmailAndPassword,signOut} from 'https://www.gstatic.com/firebasejs/12.17.1/firebase-auth.js';
import {createBrowserApprovalClient} from './browser-approval-client.mjs';
import {createBrowserStockClient} from './browser-stock-client.mjs';
import {mountWarehouseStaging} from './browser-warehouse-staging.mjs';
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
      submit.textContent=pending?'Gleiche Buchung erneut prüfen':'Testbuchung ausführen';
    }
    async function run(operation){
      if(busy||!getUser())return;
      busy=true;render();
      notice.textContent=operation?'Buchung wird geprüft …':'Testbestand wird geladen …';
      try{
        const r=await (operation?client.book(operation):client.read());
        if(!getUser())return;
        stk.textContent=String(r.stock);loaded=true;
        if(operation){pending=null;try{sessionStorage.removeItem(draftKey);}catch{}}
        notice.textContent=({booked:'Testbuchung gespeichert.',duplicate:'Diese Buchung war bereits gespeichert.',
          insufficient:'Nicht genug im Testbestand. Es wurde nichts gebucht.',limit:'Der Pilot hat sein Buchungslimit erreicht.',
          ok:pending?'Offene Buchung: Du kannst dieselbe Buchung erneut prüfen.':''})[r.status]||'';
      }catch(error){
        if(!getUser())return;
        if(error?.status===403){
          loaded=false;notice.textContent='Browser nicht freigegeben. Bitte Status prüfen.';
        }else notice.textContent=operation?'Ergebnis unklar. Prüfe dieselbe Buchung erneut, um eine Doppelbuchung zu vermeiden.':'Testbestand nicht verfügbar. Bitte aktualisieren.';
      }finally{busy=false;if(getUser())render();}
    }
    stk.textContent='–';render();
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
        onApproved:()=>{
          panel.hidden=true;result.hidden=false;
          const warehouse=by('warehousePanel');
          warehouse.hidden=config.warehouseStaging!==true;by('exercisePanel').hidden=!warehouse.hidden;
          if(warehouse.hidden)mountStock(getUser);
          else mountWarehouseStaging({doc:document,root:warehouse,projectId:config.projectId,getUser});
        }});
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
