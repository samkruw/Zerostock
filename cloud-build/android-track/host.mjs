import {Capacitor,registerPlugin} from '@capacitor/core';
import {androidWarehouseMovementClient,androidTrackWarehouseBookingClient} from './warehouse-sync.mjs';
import {createPilotApprovalClient} from './pilot-approval-client.mjs';
import {attachZeroStockDeviceAccess} from '../device-access/approval-ui.mjs';
import {formatOperationDate,jobDate} from './job-date.mjs';
import {canBookReturn, canBookDelivery, returnMovementId, returnTarget} from './return-stock.mjs';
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

window.startZeroStockTrack = function startZeroStockTrack(shell) {
  const root = document.getElementById('containerTrackView');
  const tabs = document.querySelectorAll('[data-track-tab]');
  const config = __ZEROSTOCK_TRACK_CONFIG__;
  const getUser = () => shell.state().firebase?.auth?.currentUser;
  let stageTrackBooking;
  if(config.warehouseStaging===true&&Capacitor.getPlatform()==='android'&&/^demo-zerostock-[a-z0-9-]+$/.test(config.pilotProjectId||'')){
    const device=registerPlugin('TrackPilotDevice');
    const options={getUser,projectId:config.pilotProjectId,
      getDevice:()=>device.publicIdentity(),sign:async payload=>(await device.sign({payload})).signature};
    window.zeroStockWarehouseStaging=androidWarehouseMovementClient(options);
    stageTrackBooking=androidTrackWarehouseBookingClient(options);
  }
  const gateway = createGatewayClient({getUser,endpoint:config.endpoint,cloudProjectNumber:config.cloudProjectNumber,pilotProjectId:config.pilotProjectId});
  const approvalClient=createPilotApprovalClient({getUser,endpoint:config.endpoint,pilotProjectId:config.pilotProjectId});
  let session, statusRevision=0;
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
        ...(config.pilotProjectId && shell.bookReturn ? {bookReturn:async(job,index)=>{
          await s.approve('write');await s.approve('photos');
          if(!navigator.onLine || !shell.state().connected)throw Error('Zum Einbuchen bitte online gehen.');
          const synced=await s.store.sync();
          if(synced.blocked)throw Error('Retoure noch nicht synchronisiert. Bitte Konflikte prüfen.');
          let current=await s.store.getJob(job.jobId);
          if(!s.can('write')||!s.can('photos')||!canBookReturn(current,index)||
             current.revision!==job.revision)throw Error('Retoure erneut öffnen und Etikett prüfen.');
          const c=current.containers[index], target=returnTarget(shell.state().cartons,c.type,c.cartonId);
          if(!target)throw Error('Kein eindeutiger Containerartikel im ZeroStock-Bestand.');
          if(!c.cartonId){
            const locked=structuredClone(current);
            locked.containers[index].cartonId=target.id;
            const saved=await s.store.saveJob(current.kt,locked,{expectedRevision:current.revision});
            const confirmed=await s.store.sync();
            current=await s.store.getJob(job.jobId);
            if(confirmed.blocked||current.revision!==saved.revision||current.containers[index]?.cartonId!==target.id)
              throw Error('Lagerzuordnung noch nicht bestätigt. Retoure erneut öffnen.');
          }
          if(!s.can('write')||!s.can('photos'))throw Error('Berechtigung fehlt.');
          const id=returnMovementId(current,index);
          if(config.warehouseStaging===true){
            if(!stageTrackBooking)throw Error('Getrennter Buchungsdienst nicht verfügbar.');
            return stageTrackBooking({id,jobId:current.jobId,index,revision:current.revision,mode:'return'},s.uid);
          }
          return shell.bookReturn({id,cartonId:target.id,kt:current.kt,number:c.number},s.uid);
        }} : {}),
        ...(config.pilotProjectId && shell.bookDelivery ? {bookDelivery:async(job,index)=>{
          await s.approve('write');
          if(!navigator.onLine || !shell.state().connected)throw Error('Zum Ausbuchen bitte online gehen.');
          const synced=await s.store.sync();
          if(synced.blocked)throw Error('Lieferung noch nicht synchronisiert. Bitte Konflikte prüfen.');
          let current=await s.store.getJob(job.jobId);
          if(!s.can('write')||!canBookDelivery(current,index)||current.revision!==job.revision)
            throw Error('Lieferung erneut öffnen und Etikett prüfen.');
          const c=current.containers[index], target=returnTarget(shell.state().cartons,c.type,c.cartonId);
          if(!target)throw Error('Kein eindeutiger Containerartikel im ZeroStock-Bestand.');
          if(!c.cartonId){
            const locked=structuredClone(current);
            locked.containers[index].cartonId=target.id;
            const saved=await s.store.saveJob(current.kt,locked,{expectedRevision:current.revision});
            const confirmed=await s.store.sync();
            current=await s.store.getJob(job.jobId);
            if(confirmed.blocked||current?.revision!==saved.revision||current.containers[index]?.cartonId!==target.id)
              throw Error('Lagerzuordnung noch nicht bestätigt. Lieferung erneut öffnen.');
          }
          if(!s.can('write'))throw Error('Berechtigung fehlt.');
          const id=returnMovementId(current,index);
          if(config.warehouseStaging===true){
            if(!stageTrackBooking)throw Error('Getrennter Buchungsdienst nicht verfügbar.');
            return stageTrackBooking({id,jobId:current.jobId,index,revision:current.revision,mode:'delivery'},s.uid);
          }
          return shell.bookDelivery({id,cartonId:target.id,kt:current.kt,number:c.number},s.uid);
        }} : {}),
        ...(config.pilotProjectId?{canCorrectDate:()=>s.grant?.features?.dateCorrection===true,
          correctDate:async(job,date)=>{
            if(!navigator.onLine || !shell.state().connected)throw Error('Für die Datumskorrektur bitte online gehen.');
            await s.approve('write');
            if(s.grant?.features?.dateCorrection!==true)throw Error('Datumskorrektur ist auf dem Pilotserver noch nicht verfügbar.');
            const flushed=await s.store.sync();
            if(flushed.blocked)throw Error('Vorgang zuerst vollständig synchronisieren.');
            const current=await s.store.getJob(job.jobId);
            if(!s.can('write')||!current||current.revision!==job.revision)throw Error('Vorgang erneut öffnen.');
            const receipt=await gateway.request('correctJobDate',{id:current.jobId,date,baseRevision:current.revision,eventId:crypto.randomUUID()});
            await s.store.sync();
            const updated=await s.store.getJob(current.jobId);
            if(!updated||updated.revision<receipt.revision||updated.operationDate!==date)throw Error('Bitte synchronisieren und Datum erneut prüfen.');
            return updated;
          }} : {}),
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
      const grant = await gateway.authorize({allowOffline:true});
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
    const eligible = !document.getElementById('appShell').classList.contains('locked') &&
      user?.uid && user.uid === getUser()?.uid && ['admin','employee'].includes(user.role);
    tabs.forEach(tab => { tab.hidden = !eligible; });
    if (!eligible) { dispose(); return; }
    if (session && (session.uid !== user.uid || session.epoch !== shell.epoch() || session.user.role !== user.role)) dispose();
    if (!session) {
      const s = {uid:user.uid,user:{...user},epoch:shell.epoch(),grant:null};
      session = s;
      s.isCurrent = () => session === s && shell.epoch() === s.epoch && getUser()?.uid === s.uid &&
        shell.state().user?.uid === s.uid && shell.state().user.role === s.user.role && !document.getElementById('appShell').classList.contains('locked');
      s.can = permission => Boolean(s.isCurrent() && s.grant?.uid === s.uid && Date.now() < s.grant.expiresAt && s.grant.permissions?.[permission] === true);
      s.approve = async permission => {
        if (!s.isCurrent()) throw new Error('Sitzung beendet.');
        try { const grant=await gateway.approve(permission,{allowOffline:true});acceptGrant(s,grant);display(s); }
        catch (error) { acceptGrant(s,null); display(s); throw error; }
        if (!s.can(permission)) throw new Error('Berechtigung fehlt.');
      };
      s.store = createTrackStore({uid:s.uid,can:s.can,isCurrent:s.isCurrent,gateway,localDetails:Boolean(config.pilotProjectId)});
      s.media = createMedia({uid:s.uid,isCurrent:s.isCurrent,approve:s.approve});
      if(approvalClient){
        s.approvalCleanup=attachZeroStockDeviceAccess({client:approvalClient,
          getProfile:()=>s.isCurrent()?{uid:s.uid,role:shell.state().user?.role,active:shell.state().user?.active!==false}:null,
          device:{get approved(){return s.can('read');},label:'Android',platform:'android'},
          confirmRevoke:row=>window.confirm('Gerät «'+row.label+'» von '+row.user+' sperren?'),
          onApproved:()=>authorize(s)});
      }
      if (user.role === 'admin') s.adminCleanup = attachGrantEditor({gateway,getUser,getProfile:()=>shell.state().user,getUsers:()=>shell.state().users});
      authorize(s);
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
  window.addEventListener('online',()=>{ if (session) authorize(session); });
  document.addEventListener('visibilitychange',()=>{ if (!document.hidden) {refresh(); if (session) authorize(session);} });
  return refresh;
};
