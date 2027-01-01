import {Capacitor,registerPlugin} from '@capacitor/core';
import {androidWarehouseMovementClient,androidTrackWarehouseBookingClient,androidWarehouseArticleClient,androidWarehouseSnapshotClient,androidWarehouseInstructionClient,androidWarehouseOpeningClient,androidWarehouseArchiveClient} from './warehouse-sync.mjs';
import {createAndroidApprovalClient} from './pilot-approval-client.mjs';
import {attachZeroStockDeviceAccess} from '../device-access/approval-ui.mjs';
import {createWarehouseDisplay} from './warehouse-display.mjs';
import {formatOperationDate,jobDate} from './job-date.mjs';
import {createTrackOperations} from './track-operations.mjs';
import {isWarehouseRehearsal} from './warehouse-rehearsal.mjs';
import {mountAdminOfflineLab} from './admin-offline-lab.mjs';
import {runOfflineSelfTest} from './admin-offline-selftest.mjs';
import { mountTrack } from './ui.mjs';
import { createTrackStore } from './store.mjs';
import { createMedia } from './media.mjs';
import * as migration from './migration.mjs';
import { createGatewayClient } from './gateway-client.mjs';
import { trackOrderStatuses,canNormalizeOrder,isLegacyOrder,normalizeKT } from './model.mjs';
import { attachGrantEditor } from './grant-editor.mjs';

function scanLabel(shell, signal) {
  const scanner = window.ZeroStockNativeScanner;
  if (!scanner?.isNativeAvailable() || signal.aborted) throw new Error('Scanner nicht verfügbar.');
  return new Promise((resolve, reject) => {
    const overlay = document.getElementById('nativeScannerOverlay');
    const close = document.getElementById('nativeScanClose');
    let ended = false;
    function end(error, value) {
      if (ended) return;
      ended = true;
      close.removeEventListener('click', cancel);
      signal.removeEventListener('abort', cancel);
      Promise.resolve(shell.closeScanner()).finally(() => error ? reject(error) : resolve(value));
    }
    const cancel = () => end(new Error('Scan abgebrochen.'));
    close.addEventListener('click', cancel);
    signal.addEventListener('abort', cancel, {once:true});
    document.documentElement.classList.add('native-scanning');
    overlay.classList.add('open');
    overlay.setAttribute('aria-hidden','false');
    scanner.start({onDetected: value => end(null,value), onError: message => end(new Error(message))})
      .then(started => { if (ended) shell.closeScanner(); else if (!started) cancel(); }, error => end(error));
  });
}

window.startZeroStockTrack = function startZeroStockTrack(shell,production=null) {
  const root = document.getElementById('containerTrackView');
  const tabs = document.querySelectorAll('[data-track-tab]');
  const config = __ZEROSTOCK_TRACK_CONFIG__;
  const getUser = () => shell.state().firebase?.auth?.currentUser;
  let stageTrackBooking;
  const platform=Capacitor.getPlatform();
  const rehearsal=isWarehouseRehearsal(config)&&platform==='android';
  const protectedMode=rehearsal||Boolean(production);
  if(production&&platform!=='android')throw Error('Protected host requires Android.');
  if(production)window.zeroStockProductionSession=production.session;
  const device=(rehearsal||config.pilotProjectId)&&platform==='android'?registerPlugin('TrackPilotDevice'):null;
  if(protectedMode){
    if(rehearsal)mountAdminOfflineLab(device,document.querySelector('#authGate .authCard'),runOfflineSelfTest);
    const options=production?{perform:production.clients.warehouse}:{getUser,projectId:config.warehouseStageProjectId,
      getDevice:()=>device.publicIdentity(),sign:async payload=>(await device.sign({payload})).signature};
    window.zeroStockWarehouseStaging=androidWarehouseMovementClient(options);
    stageTrackBooking=androidTrackWarehouseBookingClient(options);
    window.zeroStockWarehouseOpening=androidWarehouseOpeningClient(options);
    window.zeroStockWarehouseArticle=androidWarehouseArticleClient(options);
    if(production)window.zeroStockWarehouseArchive=androidWarehouseArchiveClient(options);
    window.zeroStockWarehouseInstruction=androidWarehouseInstructionClient(options);
    const staffRead=androidWarehouseSnapshotClient(options);
    const read=uid=>production&&shell.state().user?.role==='customer'
      ?production.clients.customerPlan().then(plan=>({customer:true,plan}))
      :production?.offline?production.offline.refresh(uid):staffRead(uid);
    window.zeroStockWarehouseDisplay=createWarehouseDisplay({read,
      getSession:()=>({uid:getUser()?.uid,epoch:shell.epoch(),online:!document.hidden&&navigator.onLine&&shell.state().connected===true&&(!production||shell.state().productionDeviceApproved===true)&&(production?['admin','employee','customer']:['admin','employee']).includes(shell.state().user?.role)}),
      publish:snapshot=>{
        if(production&&shell.state().user?.role==='customer'){
          if(snapshot.customer===true&&typeof shell.showCustomerPlan==='function')shell.showCustomerPlan(snapshot.plan);
          else shell.hideWarehouse('denied');
        }else if(!snapshot.customer)shell.showWarehouse(snapshot);
        else shell.hideWarehouse('denied');
      },clear:shell.hideWarehouse});
    window.addEventListener('offline',()=>window.zeroStockWarehouseDisplay.stop());
    window.addEventListener('online',()=>window.zeroStockWarehouseDisplay.start());
    document.addEventListener('visibilitychange',()=>document.hidden?window.zeroStockWarehouseDisplay.stop():window.zeroStockWarehouseDisplay.start());
  }
  const gateway = production?production.clients.track:createGatewayClient({getUser,config});
  const approvalClient=production?production.clients.approval:createAndroidApprovalClient({getUser,config,platform,device});
  let session, customerAccess, statusRevision=0;
  const planRef=document.getElementById('planRef');
  const planStatus=document.createElement('div');
  planStatus.hidden=true;
  planStatus.setAttribute('aria-live','polite');
  document.getElementById('calculatePlan').insertAdjacentElement('afterend',planStatus);
  function clearPlanStatus() {
    statusRevision++;
    planStatus.replaceChildren();
    planStatus.hidden=true;
  }
  async function showPlanStatus(s) {
    if (s !== session) return;
    clearPlanStatus();
    const ref=planRef.value.trim();
    if (!s?.can('read') || !canNormalizeOrder(ref)) return;
    const revision=statusRevision;
    const order=await s.store.getOrder(ref);
    if (revision!==statusRevision || !s.can('read') || planRef.value.trim()!==ref) return;
    const entries=trackOrderStatuses(ref,(order?.jobs||[]).map(job=>({...job,operationDate:jobDate(job)})));
    if(!entries.length)return;
    const title=document.createElement('p');title.className='note';title.textContent='Container Track · '+order.kt;
    planStatus.append(title);
    for(const {number,type,mode,completed,operationDate} of entries){
      const row=document.createElement('p');row.className='note';
      row.textContent=[number,type,mode==='return'?'Retoure':'Lieferung',completed?'Dokumentiert':'In Arbeit',formatOperationDate(operationDate)].filter(Boolean).join(' · ');
      planStatus.append(row);
    }
    planStatus.hidden=false;
  }
  function closeView(s) {
    s.view?.abort();
    s.cleanup?.();
    s.view = null;
    s.cleanup = null;
    root.replaceChildren();
  }
  function dispose() {
    clearPlanStatus();
    if (!session) return;
    const s = session;
    session = null;
    closeView(s);
    clearTimeout(s.expiry);
    s.adminCleanup?.();
    s.approvalCleanup?.();
    s.media?.dispose?.();
  }
  function status(message, retry) {
    const panel = document.createElement('div');
    panel.className = 'panel body';
    const heading = document.createElement('h3');
    heading.textContent = 'Container Track';
    const detail = document.createElement('p');
    detail.className = 'note';
    detail.textContent = message;
    panel.append(heading,detail);
    if (retry) {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'btn'; button.textContent = 'Erneut prüfen';
      button.onclick = retry; panel.append(button);
    }
    if(config.pilotProjectId && config.endpoint && session && !session.pending){
      const button=document.createElement('button');
      button.type='button';button.className='btn';button.textContent='Gerätecode anzeigen';
      button.onclick=async()=>{
        const s=session;button.disabled=true;
        try{
          const code=await gateway.pairingCode();
          if(!s?.isCurrent()||!panel.isConnected)return;
          const label=document.createElement('label');
          label.textContent='Dem Pilot-Admin persönlich zeigen. Enthält kein Passwort.';
          const field=document.createElement('textarea');
          field.readOnly=true;field.value=code;field.rows=4;
          label.append(field);panel.append(label);field.focus();field.select();
        }catch{
          if(s?.isCurrent()&&panel.isConnected)detail.textContent='Gerätecode nicht verfügbar. Hardwaregeschützten Schlüssel prüfen.';
        }
      };
      panel.append(button);
    }
    root.replaceChildren(panel);
  }
  function display(s) {
    if (session !== s) return;
    if (shell.currentView() !== 'containerTrack') { if (s.view || root.firstChild) closeView(s); return; }
    if (!s.can('read')) {
      if (s.view) closeView(s);
      status(s.message || 'Zugriff wird geprüft …', s.pending ? null : () => authorize(s));
      return;
    }
    if (s.view) return;
    s.view = new AbortController();
    try {
      s.cleanup = mountTrack(root, {
        user:s.user, supportsFreeOrder:()=>s.grant?.features?.freeOrder===true, can:s.can, approve:s.approve, store:s.store, media:s.media, migration,
        getCartons:()=>s.can('read') ? shell.state().cartons : [],
        getMovements:()=>s.can('read') ? shell.state().movements : [],
        ...createTrackOperations({config,shell,session:s,gateway,stageTrackBooking,protectedWarehouse:Boolean(production),isOnline:()=>navigator.onLine}),
        scanSerial:()=>scanLabel(shell,s.view.signal), sync:()=>s.store.sync()
      });
    } catch {
      closeView(s);
      status('Container Track konnte nicht geöffnet werden.', () => authorize(s));
    }
  }
  function acceptGrant(s,grant) {
    if(!s.isCurrent())return;
    const keys=['read','write','photos','export','import'];
    const changed=s.grant && keys.some(key=>s.grant.permissions?.[key]!==grant?.permissions?.[key]);
    s.grant=grant;
    if(changed){clearPlanStatus();closeView(s);s.media?.dispose?.();}
  }
  async function authorize(s) {
    if (session !== s || s.pending) return;
    s.pending = true;
    display(s);
    try {
      const grant = await gateway.authorize({allowOffline:!protectedMode});
      if (!s.isCurrent()) return;
      acceptGrant(s,grant);
      s.message = 'Für dieses Konto fehlt die Freigabe für Container Track.';
      clearTimeout(s.expiry);
      if (grant.expiresAt > Date.now()) s.expiry = setTimeout(() => {
        if (session === s) { s.grant = null; clearPlanStatus(); closeView(s); authorize(s); }
      }, grant.expiresAt - Date.now());
      if (s.can('read') && navigator.onLine) s.store.sync().then(()=>showPlanStatus(s)).catch(() => {});
    } catch {
      acceptGrant(s,null);
      s.message = config.endpoint ? 'Die Freigabe für dieses Gerät oder Konto ist derzeit nicht verfügbar.' :
        'Für diesen Testbuild ist kein verifizierter Container-Track-Dienst eingerichtet.';
    } finally { s.pending = false; if (s.isCurrent()) display(s); }
  }

  function refresh() {
    const state = shell.state(), user = state.user;
    const eligible = (!production||!state.offlineSession) && !document.getElementById('appShell').classList.contains('locked') &&
      user?.uid && user.uid === getUser()?.uid && ['admin','employee'].includes(user.role);
    tabs.forEach(tab => { tab.hidden = !eligible; });
    const customer=Boolean(production&&user?.role==='customer'&&user.active===true&&user.uid===getUser()?.uid&&!document.getElementById('appShell').classList.contains('locked'));
    if(customerAccess&&(!customer||customerAccess.uid!==user.uid||customerAccess.epoch!==shell.epoch())){customerAccess.cleanup?.();customerAccess=null;}
    if(customer&&!customerAccess){
      const access={uid:user.uid,epoch:shell.epoch()};customerAccess=access;
      const current=()=>customerAccess===access&&shell.epoch()===access.epoch&&getUser()?.uid===access.uid&&shell.state().user?.uid===access.uid&&shell.state().user?.role==='customer'&&shell.state().user.active===true&&!document.getElementById('appShell').classList.contains('locked');
      access.cleanup=attachZeroStockDeviceAccess({client:approvalClient,getProfile:()=>current()?{uid:access.uid,role:'customer',active:true}:null,
        device:{get approved(){return current()&&shell.state().productionDeviceApproved===true;},label:'Android',platform:'android'},
        confirmRevoke:()=>false,checkOnMount:true,onApproved:async()=>{if(current())await production.session.refresh();}});
    }
    if (!eligible) { dispose(); return; }
    if (session && (session.uid !== user.uid || session.epoch !== shell.epoch() || session.user.role !== user.role)) dispose();
    if (!session) {
      const s = {uid:user.uid,user:{...user},epoch:shell.epoch(),grant:null};
      session = s;
      s.isCurrent = () => session === s && shell.epoch() === s.epoch && getUser()?.uid === s.uid &&
        shell.state().user?.uid === s.uid && shell.state().user.role === s.user.role && !document.getElementById('appShell').classList.contains('locked');
      s.can = permission => Boolean(s.isCurrent() && (!production||shell.state().productionDeviceApproved===true) && s.grant?.uid === s.uid && Date.now() < s.grant.expiresAt && s.grant.permissions?.[permission] === true);
      s.approve = async permission => {
        if (!s.isCurrent()) throw new Error('Sitzung beendet.');
        try { const grant=await gateway.approve(permission,{allowOffline:!protectedMode});acceptGrant(s,grant);display(s); }
        catch (error) { acceptGrant(s,null); display(s); throw error; }
        if (!s.can(permission)) throw new Error('Berechtigung fehlt.');
      };
      s.store = createTrackStore({uid:s.uid,can:s.can,isCurrent:s.isCurrent,gateway,localDetails:protectedMode||Boolean(config.pilotProjectId)});
      s.media = createMedia({uid:s.uid,isCurrent:s.isCurrent,approve:s.approve});
      if(approvalClient){
        s.approvalCleanup=attachZeroStockDeviceAccess({client:approvalClient,
          getProfile:()=>s.isCurrent()?{uid:s.uid,role:shell.state().user?.role,active:shell.state().user?.active!==false}:null,
          device:{get approved(){return s.can('read');},label:'Android',platform:'android'},
          confirmRevoke:row=>window.confirm('Gerät «'+row.label+'» von '+row.user+' sperren?'),
          checkOnMount:protectedMode,onApproved:async()=>{if(production)await production.session.refresh();authorize(s);if(protectedMode)shell.refreshWarehouse?.();}});
      }
      if (user.role === 'admin') s.adminCleanup = attachGrantEditor({gateway,getUser,getProfile:()=>shell.state().user,getUsers:()=>shell.state().users});
      authorize(s);
    }
    if(production&&session){
      const approved=state.productionDeviceApproved===true;
      if(session.deviceApproved!==approved){session.deviceApproved=approved;if(approved)authorize(session);else acceptGrant(session,null);}
    }
    display(session);
  }
  document.getElementById('calculatePlan').addEventListener('click',async () => {
    const s=session;
    const kt=planRef.value.trim();
    await showPlanStatus(s).catch(()=>{});
    if (!s?.can('write') || !canNormalizeOrder(kt) || (!isLegacyOrder(normalizeKT(kt))&&s.grant?.features?.freeOrder!==true) || !document.getElementById('planInstruction').value) return;
    const quantity=Number(document.getElementById('planQty').value);
    if (!Number.isSafeInteger(quantity) || quantity < 1) return;
    try { await s.approve('write'); await s.store.ensureOrder(kt,{source:'warehouse'}); }
    catch { if (s.isCurrent()) shell.toast('Container Track','KT-Auftrag konnte nicht gespeichert werden.'); }
  });
  planRef.addEventListener('input',clearPlanStatus);
  window.addEventListener('online',()=>{ if (production)void production.session.refresh();if (session) authorize(session); });
  if(production)window.addEventListener('offline',()=>{void production.session.refresh();});
  document.addEventListener('visibilitychange',()=>{if(production)void production.session.refresh(); if (!document.hidden) {refresh(); if (session) authorize(session);} });
  return refresh;
};
