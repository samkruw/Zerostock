import {originalScannerStyles} from './original-scanner-style.mjs';
import {orderStyles} from './order-style.mjs';

// Applied only to the Android copy of the already-built, verified web shell.
function insertOnce(html, anchor, replacement) {
  if (html.split(anchor).length !== 2) throw new Error('Unexpected Android shell anchor: ' + anchor.slice(0, 70));
  return html.replace(anchor, () => replacement);
}

export function injectAndroidHtml(html,{warehouseStaging=false,productionHostCheck=false}={}) {
  if(productionHostCheck)warehouseStaging=true;
  const label = '<span>Container Track</span>', icon = '<span class="icon" data-icon="container" aria-hidden="true"></span>';
  const desktop = '<button type="button" data-track-tab data-view="containerTrack" hidden>' + label + icon + '</button>';
  const mobile = '<button type="button" data-track-tab data-mview="containerTrack" hidden>' + icon + label + '</button>';
  let result = insertOnce(html, '</button></nav>\n<div class="sidefoot">', '</button>' + desktop + '</nav>\n<div class="sidefoot">');
  const nav = result.match(/<nav class="mobileBottom"[^>]*>[\s\S]*?<\/nav>/);
  if (!nav) throw new Error('Mobile navigation missing');
  result = insertOnce(result, nav[0], nav[0].replace('</nav>', mobile + '</nav>'));
  result = insertOnce(result, '</main></div>', '<section class="view" id="containerTrackView" aria-label="Container Track"></section>\n</main></div>');
  result = insertOnce(result, '</head>', '<style>@media(max-width:980px){#mobileBottom:has([data-track-tab]:not([hidden])){grid-template-columns:repeat(6,minmax(0,1fr))}#mobileBottom [data-track-tab]{overflow-wrap:anywhere}}</style>\n<style>'+orderStyles+originalScannerStyles+'</style>\n</head>');
  result = insertOnce(result, '[v]||v}', '[v]||(v==="containerTrack"?"Container Track":v);window.zeroStockTrackRefresh?.()}');
  result = insertOnce(result, 'el=>el.inert=locked);', 'el=>el.inert=locked);window.zeroStockTrackRefresh?.();');
  result = insertOnce(result, "sessionEpoch++;profileRevision++;", "sessionEpoch++;window.zeroStockTrackRefresh?.();profileRevision++;");
  if(warehouseStaging){
    result=insertOnce(result,'<select id="bookType"><option value="in">', '<select id="bookType"><option value="opening" id="openingBookOption" hidden>Erstaufnahme / Opening stock</option><option value="in">');
    result=insertOnce(result,"  if(unit)$('bookType').value=unit.status==='in'?'out':'in';",
      "  $('openingBookOption').hidden=!(isAdmin()&&S.warehouseVisible&&S.connected&&window.zeroStockWarehouseOpening&&!unit);\n  if(unit)$('bookType').value=unit.status==='in'?'out':'in';");
    result=insertOnce(result,"type:$('bookType').value,qty:quantity,serialNumbers:numbers,ts:0",
      "type:$('bookType').value==='opening'?'in':$('bookType').value,qty:quantity,serialNumbers:numbers,ts:0");
    result=insertOnce(result,"+(type==='in'?quantity:-quantity)","+(type==='in'||type==='opening'?quantity:-quantity)");
    result=insertOnce(result,"&&(type==='in'||quantity<=Number(bookCarton.stock));","&&(['in','opening'].includes(type)||quantity<=Number(bookCarton.stock));");
    result=insertOnce(result,"{in:'Eingang buchen',out:'Abgang buchen',shrink:'Schwund buchen'}:{in:'Receive stock',out:'Dispatch stock',shrink:'Post loss'};",
      "{opening:'Erstaufnahme buchen',in:'Eingang buchen',out:'Abgang buchen',shrink:'Schwund buchen'}:{opening:'Book opening stock',in:'Receive stock',out:'Dispatch stock',shrink:'Post loss'};");
    result=insertOnce(result,"  if(type!=='in'&&q>Number(bookCarton.stock))","  if(!['in','opening'].includes(type)&&q>Number(bookCarton.stock))");
    result=insertOnce(result,"    ArticleModel.createMovementMetadata(bookCarton,options);\n    if(S.native&&S.offlineReady){",`    if(type==='opening'){
      if(!isAdmin()||!S.connected||!S.warehouseVisible||!window.zeroStockWarehouseOpening)
        throw Error(lang==='de'?'Erstaufnahme nur mit freigegebenem Admin-Gerät online.':'Opening stock requires an approved online administrator device.');
      const uid=S.user.uid;
      const input={articleId:bookCarton.id,qty:q,note,...(numbers?{serialNumbers:numbers}:{})};
      const key=JSON.stringify(input),retained=S.openingIntent;
      if(retained&&(retained.uid!==uid||retained.key!==key))
        throw Error(lang==='de'?'Zuerst die letzte Erstaufnahme mit denselben Angaben bestätigen.':'Confirm the previous opening entry with the same details first.');
      const intent=retained||{uid,key,input:{...input,operationId:crypto.randomUUID()}};
      S.openingIntent=intent;
      try{await window.zeroStockWarehouseOpening(intent.input,uid);}
      catch(error){
        const de={WAREHOUSE_OPENING_CONFLICT:'Für diesen Artikel ist keine weitere Erstaufnahme möglich.',
          WAREHOUSE_OPENING_LIMIT:'Maximale Anzahl für diese Vorschau erreicht.',INVALID_CONTAINER_SERIAL:'Seriennummern fehlen oder sind bereits erfasst.',
          CARTON_NOT_FOUND:'Artikel nicht gefunden.',INVALID_WAREHOUSE_MOVEMENT:'Menge und Seriennummern prüfen.',
          WAREHOUSE_ACCESS_PENDING:'Gerätefreigabe oder Admin-Rechte fehlen.'};
        const en={WAREHOUSE_OPENING_CONFLICT:'Opening stock is closed for this article.',
          WAREHOUSE_OPENING_LIMIT:'This preview has reached its stock limit.',INVALID_CONTAINER_SERIAL:'Serials are missing or already registered.',
          CARTON_NOT_FOUND:'Article not found.',INVALID_WAREHOUSE_MOVEMENT:'Check quantity and serial numbers.',
          WAREHOUSE_ACCESS_PENDING:'Device approval or administrator access is missing.'};
        if(error?.code!=='WAREHOUSE_ACCESS_PENDING'&&de[error?.code]&&S.openingIntent===intent)S.openingIntent=null;
        if(de[error?.code])throw Error((lang==='de'?de:en)[error.code]);
        throw Error(lang==='de'?'Erstaufnahme nicht bestätigt. Mit denselben Angaben erneut prüfen.':'Opening stock not confirmed. Retry with the same details.');
      }
      if(S.openingIntent===intent)S.openingIntent=null;
      if(S.user?.uid!==uid)return;
      window.zeroStockWarehouseDisplay?.refresh();
      closeAll();toast('✓ ZeroStock',lang==='de'?'Erstaufnahme gebucht.':'Opening stock booked.');return;
    }
    if(S.openingIntent)throw Error(lang==='de'?'Bitte zuerst die offene Erstaufnahme bestätigen.':'Confirm the pending opening entry first.');
    ArticleModel.createMovementMetadata(bookCarton,options);
    if(S.native&&S.offlineReady){`);
    result=insertOnce(result,'let subscriptionRevision=0;',`function hideProtectedWarehouse(reason){
  if(S.cartons.length||S.movements.length||S.instructions.length){
    clearPrivateState();
    for(const id of ['labelContent','planResult','planInstruction','mobileWarnings','instructionList','bookPreview','bookSerials','cartonLive'])$(id)?.replaceChildren();
  }
  S.cartons=[];S.movements=[];S.instructions=[];S.customerSummary={};S.waitForCartons=true;
  S.warehouseVisible=false;
  const message=$('warehouseAccessStatus');
  if(message){message.hidden=false;message.textContent=reason==='denied'?'Bestand gesperrt. Bitte Gerät unter Mehr → Benutzer & Geräte freigeben.':'Bestand wird erst nach einer Online-Geräteprüfung angezeigt.';}
  if(S.user)render();
}
function showProtectedWarehouse(snapshot){
  S.cartons=snapshot.cartons;S.movements=snapshot.movements;S.instructions=snapshot.instructions;
  S.waitForCartons=false;S.warehouseVisible=true;
  const message=$('warehouseAccessStatus');if(message)message.hidden=true;
  render();
}
let subscriptionRevision=0;`);
    result=insertOnce(result,'function clearSubs(){subscriptionRevision++;',
      'function clearSubs(){window.zeroStockWarehouseDisplay?.stop();subscriptionRevision++;');
    result=insertOnce(result,"S.unsubs.push(F.onValue(F.ref(S.db,'instructions'),async snapshot=>{",
      "hideProtectedWarehouse('locked');if(internal())window.zeroStockWarehouseDisplay?.start();return;\nS.unsubs.push(F.onValue(F.ref(S.db,'instructions'),async snapshot=>{");
    result=insertOnce(result,"if(!S.transportOnline){profileRevision++;","if(!S.transportOnline){window.zeroStockWarehouseDisplay?.stop();profileRevision++;");
    result=insertOnce(result,'if(S.user)await refreshLiveProfile(user,epoch);',
      'if(S.user){await refreshLiveProfile(user,epoch);if(sameSession(user,epoch)&&canWrite())window.zeroStockWarehouseDisplay?.start();}');
    result=insertOnce(result,'async function initOfflineCore(){S.native=',
      'async function initOfflineCore(){S.offlineReady=false;return false;\nS.native=');
    result=insertOnce(result,'async function startOfflineSession(user){','async function startOfflineSession(user){return false;');
    result=insertOnce(result,'async function loadOfflineData(){','async function loadOfflineData(){return;');
    result=insertOnce(result,'</main></div>','<p id="warehouseAccessStatus" class="note" role="status" hidden></p>\n</main></div>');
    result=insertOnce(result,"if(!canWrite()||S.firebase?.auth?.currentUser?.uid!==S.user.uid)throw Error('INVALID_BOOKING');",
      "if(!S.warehouseVisible||!window.zeroStockWarehouseStaging)throw Error('Online-Gerätefreigabe für die Buchung erforderlich.');\n  if(!canWrite()||S.firebase?.auth?.currentUser?.uid!==S.user.uid)throw Error('INVALID_BOOKING');");
    result=insertOnce(result,"const move=ArticleModel.validateMovement({id:F.push(F.ref(S.db,'movements')).key,ts:Date.now(),",
      "const move=ArticleModel.validateMovement({id:crypto.randomUUID(),ts:Date.now(),");
    result=insertOnce(result,'  await retryWebBookings();\n  if(readWebBookings(uid).length)',`  const key=JSON.stringify({...move,id:null,ts:null});
  const retained=S.protectedIntent;
  if(retained&&retained.key!==key)throw Error('Vorherige Buchung noch nicht bestätigt. Bitte dieselbe Buchung erneut prüfen.');
  const intent=retained||{key,move};S.protectedIntent=intent;
  try{
    await syncOneMovement(intent.move);
    if(S.protectedIntent===intent)S.protectedIntent=null;
    if(S.user?.uid===uid)window.zeroStockWarehouseDisplay?.refresh();
    return {pending:false};
  }catch(e){
    if((rejectedBeforeStock(e)||e.code==='WAREHOUSE_ACCESS_PENDING')&&S.protectedIntent===intent)S.protectedIntent=null;
    throw e;
  }
  await retryWebBookings();
  if(readWebBookings(uid).length)`);
    result=insertOnce(result,"  S.instructions=[];S.customerSummary={};S.lastSummary='';",
      "  S.instructions=[];S.customerSummary={};S.lastSummary='';S.protectedIntent=null;S.openingIntent=null;");
    result=insertOnce(result,'let editingCartonStock=0, unitsId=null;',
      'let editingInstructionRevision=0;\nlet editingCartonStock=0, unitsId=null;');
    result=insertOnce(result,'  editingInstruction=id;const i=id?S.instructions.find(x=>x.id===id):null;',
      '  editingInstruction=id;const i=id?S.instructions.find(x=>x.id===id):null;editingInstructionRevision=i?.instructionRevision??0;');
    result=insertOnce(result,'    const tx=await S.firebase.runTransaction(S.firebase.ref(S.db,`instructions/${id}`),current=>{',`    if(!S.warehouseVisible||!window.zeroStockWarehouseInstruction)throw Error('Geschützte Konfiguration ist nicht verfügbar.');
    const uid=S.user.uid;
    await window.zeroStockWarehouseInstruction(o,{editing,revision:editingInstructionRevision,uid});
    if(S.user?.uid!==uid||!isAdmin())return;
    window.zeroStockWarehouseDisplay?.refresh();closeAll();toast('✓ ZeroStock',lang==='de'?'Konfiguration gespeichert.':'Configuration saved.');return;
    const tx=await S.firebase.runTransaction(S.firebase.ref(S.db,\`instructions/\${id}\`),current=>{
`.trimEnd());
    result=insertOnce(result,'let editingCartonStock=0, unitsId=null;',
      'let editingCartonStock=0, editingCatalogRevision=0, unitsId=null;');
    result=insertOnce(result,'  editingCartonStock=c?.stock??0;',
      '  editingCartonStock=c?.stock??0;editingCatalogRevision=c?.catalogRevision??0;');
    result=insertOnce(result,'function scheduleSummary(){if(!canWrite())return;',
      'function scheduleSummary(){return; // Protected candidates do not write summary data directly.\nif(!canWrite())return;');
    result=insertOnce(result,"    if(!editing&&input.kind==='container')input.stock=initial?.length||0;"+'\n',
      "    if(!editing&&input.kind==='container')input.stock=initial?.length||0;"+'\n'+`    if(initial||(!editing&&input.stock!==0)||(editing&&stockWasEdited))throw Error('Bestand bitte separat über eine Lagerbuchung erfassen.');
    if(!S.warehouseVisible||!window.zeroStockWarehouseArticle)throw Error('Geschützte Artikelverwaltung ist nicht verfügbar.');
    const uid=S.user.uid;
    await window.zeroStockWarehouseArticle(input,{editing,revision:editingCatalogRevision,uid});
    if(S.user?.uid!==uid||!isAdmin())return;
    window.zeroStockWarehouseDisplay?.refresh();closeAll();toast('✓ ZeroStock',lang==='de'?'Artikel gespeichert.':'Article saved.');return;
`);
    result=insertOnce(result,'async function articleTransaction(ref,mutate){',
      'async function articleTransaction(ref,mutate){\n  throw Error("Diese Bestandsänderung ist in der geschützten Vorschau nicht verfügbar.");');
    result=insertOnce(result,'const apply=()=>applyMovementOnce(move);',
      "const apply=()=>{if(!window.zeroStockWarehouseStaging)throw Error('WAREHOUSE_SYNC_RETRY');return window.zeroStockWarehouseStaging(move);};");
    result=insertOnce(result,'await removeSyncedMovementMarker(move);\n        synced++;','synced++;');
    result=insertOnce(result,'    await retryWebBookings();\n    if(!S.connected', '    if(!S.connected');
  }
  if(productionHostCheck){
    result=insertOnce(result,'<div class="authError" id="gateLogoutError" role="status"></div>',`<details id="ownerSetup" class="authForm">
      <summary>Erstadministrator einrichten</summary>
      <p>Nur für die erste Einrichtung. Der Gerätenachweis allein erteilt keinen Zugriff.</p>
      <button type="button" class="btn" id="ownerVerifyEmail">Bestätigungs-E-Mail senden</button>
      <button type="button" class="btn" id="ownerReloadEmail">E-Mail-Bestätigung prüfen</button>
      <button type="button" class="btn" id="ownerIdentity">Geräte-ID anzeigen</button>
      <label>Einmalige Herausforderung der Lagerverwaltung<textarea id="ownerChallenge" rows="3" maxlength="2048" autocomplete="off" spellcheck="false"></textarea></label>
      <button type="button" class="btn" id="ownerProof">Gerätenachweis bestätigen</button>
      <label>Geräte-ID oder Nachweis zum Kopieren<textarea id="ownerOutput" rows="4" readonly spellcheck="false"></textarea></label>
      <p id="ownerStatus" role="status"></p>
      </details><div class="authError" id="gateLogoutError" role="status"></div>`);
    const replaceRange=(start,end,replacement)=>{
      if(result.split(start).length!==2||result.split(end).length!==2)throw Error('Unexpected production host anchor');
      const a=result.indexOf(start),b=result.indexOf(end,a+start.length);
      if(b<0)throw Error('Production host anchors out of order');
      result=result.slice(0,a)+replacement+'\n'+result.slice(b);
    };
    result=insertOnce(result,'<div id="taskList"></div>',`<div class="body" id="productionTaskControls" hidden><form id="productionTaskForm" class="formgrid">
      <label>Aufgabe<select id="productionTaskCategory"><option value="DELIVERY">Lieferung</option><option value="RETURN">Retoure</option></select></label>
      <label>Priorität<select id="productionTaskPriority"><option value="MEDIUM">Normal</option><option value="HIGH">Hoch</option><option value="CRITICAL">Kritisch</option><option value="LOW">Niedrig</option></select></label>
      <label class="full">Titel<input id="productionTaskTitle" maxlength="120" required></label>
      <label class="full">Notiz (optional)<input id="productionTaskDetail" maxlength="500"></label>
      <button class="btn primary" id="productionTaskAdd" type="submit">Aufgabe hinzufügen</button><small class="note">Nur auf diesem Gerät und für dieses Konto gespeichert.</small>
      </form></div><div id="taskList"></div>`);
    result=insertOnce(result,'<button data-task-filter="RETURN">Return</button>','<button data-task-filter="RETURN">Retoure</button><button data-task-filter="RESOLVED">Erledigt</button>');
    replaceRange('async function renderTasks(){','let quickBookType=',`let manualTaskIntent=null,manualTaskBusy=false;
async function renderTasks(){
  const root=$('taskList'),controls=$('productionTaskControls'),form=$('productionTaskForm');
  if(!root||!controls||!form)return;
  const token=++S.taskRenderToken,uid=S.user?.uid,epoch=sessionEpoch;
  const authorized=()=>canWrite()&&S.warehouseVisible===true&&(S.productionDeviceApproved===true||S.offlineSession===true)&&S.user?.uid===uid&&sessionEpoch===epoch;
  const current=()=>authorized()&&token===S.taskRenderToken;
  if(!authorized()||!window.zeroStockProductionTasks){
    S.tasks=[];root.replaceChildren();controls.hidden=true;form.reset();manualTaskIntent=null;return;
  }
  controls.hidden=false;
  form.onsubmit=async event=>{
    event.preventDefault();if(!authorized()||manualTaskBusy)return;
    const input={category:$('productionTaskCategory').value,priority:$('productionTaskPriority').value,title:$('productionTaskTitle').value.trim(),detail:$('productionTaskDetail').value.trim()};
    const key=JSON.stringify(input);if(!input.title)return;
    if(manualTaskIntent&&(manualTaskIntent.uid!==uid||manualTaskIntent.epoch!==epoch||manualTaskIntent.key!==key))return toast('Aufgaben','Vorherigen Eintrag mit denselben Angaben bestätigen.');
    const task=manualTaskIntent||{uid,epoch,key,input:{...input,id:crypto.randomUUID()}};manualTaskIntent=task;manualTaskBusy=true;$('productionTaskAdd').disabled=true;
    try{
      await window.zeroStockProductionTasks.add(uid,task.input);
      if(manualTaskIntent===task)manualTaskIntent=null;
      if(authorized()){form.reset();toast('✓ ZeroStock','Lokale Aufgabe gespeichert.');await renderTasks();}
    }catch(e){if(['TASK_INVALID','TASK_CONFLICT','TASK_LIMIT'].includes(e.code)&&manualTaskIntent===task)manualTaskIntent=null;if(authorized())toast('Aufgaben',e.message||String(e));}
    finally{manualTaskBusy=false;$('productionTaskAdd').disabled=false;}
  };
  const derived=[];
  for(const c of S.cartons){
    const st=status(c);if(st.key==='ok')continue;
    derived.push({id:'stock:'+c.id,type:st.key==='crit'?'CRITICAL_STOCK':'LOW_STOCK',category:'STOCK',priority:st.key==='crit'?'CRITICAL':'HIGH',status:'OPEN',referenceId:String(c.id),
      title:c.article+' · '+(c.name||''),detail:st.txt+' · Bestand '+c.stock+' · Minimum '+(c.min??'—')+' · '+(c.location||'—'),action:'BOOK',icon:st.key==='crit'?'!':'△'});
  }
  const pending=Number(S.offlineStats.pending)||0;
  if(pending)derived.push({id:'sync:pending',type:'SYNC_PENDING',category:'SYNC',priority:'MEDIUM',status:'OPEN',title:'Offene Buchungen',detail:pending+' lokal vorgemerkt',action:'SYNC',icon:'↻'});
  for(const row of S.offlineQueueConflicts||[])derived.push({id:'sync:'+row.id,type:'SYNC_CONFLICT',category:'SYNC',priority:'CRITICAL',status:'OPEN',title:'Sync-Konflikt',detail:row.cartonId+' · '+row.code,action:'SYNC',icon:'↯'});
  let manual=[],manualUnavailable=false;
  try{manual=await window.zeroStockProductionTasks.list(uid,true);}catch{manualUnavailable=true;}
  if(!current())return;
  S.tasks=[...derived,...manual];
  const priority={CRITICAL:0,HIGH:1,MEDIUM:2,LOW:3};
  const all=S.tasks.filter(x=>x.status==='OPEN').sort((a,b)=>(priority[a.priority]??9)-(priority[b.priority]??9)||String(a.title).localeCompare(String(b.title)));
  const f=S.taskFilter||'ALL',items=f==='RESOLVED'?manual.filter(x=>x.status==='RESOLVED'):f==='ALL'?all:all.filter(x=>x.category===f);
  const critical=all.filter(x=>x.priority==='CRITICAL').length;
  $('taskStatOpen').textContent=all.length;$('taskStatCritical').textContent=critical;$('taskStatStock').textContent=all.filter(x=>x.category==='STOCK').length;$('taskStatSync').textContent=all.filter(x=>x.category==='SYNC').length;
  $('taskOpenBadge').className='status '+(critical?'crit':all.length?'warn':'ok');$('taskOpenBadge').textContent=all.length+' OFFEN';
  document.querySelectorAll('[data-task-filter]').forEach(b=>{b.classList.toggle('active',b.dataset.taskFilter===f);b.onclick=()=>{S.taskFilter=b.dataset.taskFilter;renderTasks();}});
  root.replaceChildren();
  if(manualUnavailable){const warning=document.createElement('p');warning.className='note';warning.textContent='Lokale Aufgaben derzeit nicht verfügbar.';root.append(warning);}
  for(const item of items){
    const card=document.createElement('div');card.className='taskCard '+String(item.priority).toLowerCase();
    const icon=document.createElement('div');icon.className='taskIcon';icon.textContent=item.icon||'•';
    const body=document.createElement('div'),title=document.createElement('b'),detail=document.createElement('small'),meta=document.createElement('div');
    title.textContent=item.title;detail.textContent=item.detail;meta.className='taskMeta';meta.textContent=item.priority+' · '+(item.category==='RETURN'?'Retoure':item.category==='DELIVERY'?'Lieferung':item.category)+' · '+(item.status==='RESOLVED'?'ERLEDIGT':'OFFEN');body.append(title,detail,meta);card.append(icon,body);
    const button=document.createElement('button');button.type='button';
    if(item.action==='BOOK'){button.textContent='Buchen';button.onclick=()=>{if(authorized())openBook(item.referenceId);};card.append(button);}
    else if(item.action==='SYNC'){button.textContent='Sync prüfen';button.onclick=()=>{if(authorized())show('settings');};card.append(button);}
    else if(item.action==='MANUAL'){
      button.textContent=item.status==='OPEN'?'Erledigt':'Wieder öffnen';
      button.onclick=async()=>{if(!authorized())return;button.disabled=true;try{await window.zeroStockProductionTasks.setStatus(uid,item.id,item.status==='OPEN'?'RESOLVED':'OPEN');if(authorized())await renderTasks();}catch(e){if(authorized())toast('Aufgaben',e.message||String(e));}finally{button.disabled=false;}};
      card.append(button);
    }
    root.append(card);
  }
  if(!items.length){const empty=document.createElement('div');empty.className='empty';empty.textContent=f==='RESOLVED'?'Keine erledigten Aufgaben.':'Keine offenen Aufgaben in diesem Filter.';root.append(empty);}
}
`);
    result=insertOnce(result,"  S.taskRenderToken++;S.taskFilter='ALL';","  S.taskRenderToken++;S.taskFilter='ALL';manualTaskIntent=null;$('productionTaskForm')?.reset();");
    result=insertOnce(result,'id="deleteCartonModal" style="display:none;margin-right:auto">Löschen</button>','id="deleteCartonModal" style="display:none;margin-right:auto">Archivieren</button>');
    replaceRange('async function deleteCarton(id){','function unitState(unit){',`let archivePending=null;
async function deleteCarton(id){
  const user=S.firebase?.auth?.currentUser,epoch=sessionEpoch;
  const current=()=>S.firebase?.auth?.currentUser===user&&sessionEpoch===epoch&&S.productionDeviceApproved===true&&isAdmin()&&S.connected;
  try{
    if(!current()||!S.warehouseVisible||!window.zeroStockWarehouseArchive)throw Error(lang==='de'?'Freigegebenes Admin-Gerät erforderlich.':'Approved admin device required.');
    const c=S.cartons.find(x=>x.id===id);
    if(!c)throw Error(lang==='de'?'Artikel nicht gefunden.':'Article not found.');
    if(c.stock!==0||Object.keys(c.containerUnits||{}).length||S.instructions.some(i=>i.containerId===id||(i.materials||[]).some(m=>m.cartonId===id)))
      throw Error(lang==='de'?'Bestand, Seriennummern oder Konfigurationen zuerst prüfen.':'Check stock, serial numbers and configurations first.');
    if(!confirm((lang==='de'?'Artikel archivieren? Historie bleibt erhalten: ':'Archive article? History is retained: ')+c.article+' – '+c.name))return;
    const revision=c.catalogRevision??0;
    if(!archivePending||archivePending.uid!==user.uid||archivePending.epoch!==epoch||archivePending.articleId!==id||archivePending.expectedRevision!==revision)
      archivePending={uid:user.uid,epoch,articleId:id,expectedRevision:revision,operationId:crypto.randomUUID()};
    const pending=archivePending;
    await window.zeroStockWarehouseArchive(pending,user.uid);
    if(archivePending===pending)archivePending=null;
    if(!current())return;
    await window.zeroStockWarehouseDisplay?.refresh();
    if(!current())return;
    closeAll();toast('✓ ZeroStock',lang==='de'?'Artikel archiviert.':'Article archived.');
  }catch(e){
    if(!current())return;
    const messages={WAREHOUSE_ARCHIVE_BLOCKED:lang==='de'?'Artikel wird noch benötigt oder hat offene Buchungen.':'Article is still in use or has unresolved bookings.',
      WAREHOUSE_ARTICLE_CONFLICT:lang==='de'?'Artikel wurde geändert. Bitte neu öffnen.':'Article changed. Reopen it.',
      CARTON_NOT_FOUND:lang==='de'?'Artikel nicht mehr verfügbar.':'Article no longer available.'};
    toast(lang==='de'?'Archivierung nicht möglich':'Archive failed',messages[e.code]||e.message||String(e));
  }
}`);
    result=insertOnce(result,"function isAdmin(){return S.user?.role==='admin'}","function isAdmin(){return S.user?.role==='admin'&&!S.offlineSession}");
    result=insertOnce(result,'function canOfflineBook(){return !!S.native&&!!S.offlineReady&&canWrite()}','function canOfflineBook(){return S.offlineSession===true&&S.warehouseVisible===true&&canWrite()}');
    result=insertOnce(result,'    ArticleModel.createMovementMetadata(bookCarton,options);\n    if(S.native&&S.offlineReady){',`    if(!S.warehouseVisible||(!S.connected&&!canOfflineBook())||!window.zeroStockProductionOfflineQueue)throw Error('Aktuelle Gerätefreigabe oder Offline-Freigabe erforderlich.');
    const uid=S.user.uid,epoch=sessionEpoch,request={cartonId:bookCarton.id,type,qty:q,reason,note,...options};
    const key=JSON.stringify(request),retained=S.protectedIntent;
    if(retained&&(retained.uid!==uid||retained.key!==key))throw Error('Vorherige Buchung mit denselben Angaben prüfen.');
    const intent=retained||{uid,key,input:{...request,operationId:crypto.randomUUID()}};S.protectedIntent=intent;
    try{await window.zeroStockProductionOfflineQueue.enqueue(uid,intent.input);}
    catch(e){
      if(['OFFLINE_CONFLICT_PENDING','INSUFFICIENT_STOCK_SERVER','INVALID_CONTAINER_SERIAL','CARTON_NOT_FOUND','INVALID_WAREHOUSE_MOVEMENT','OFFLINE_LEASE_REQUIRED','WAREHOUSE_ACCESS_PENDING'].includes(e.code||e.message)&&S.protectedIntent===intent)S.protectedIntent=null;
      throw e;
    }
    if(S.protectedIntent===intent)S.protectedIntent=null;
    if(S.user?.uid!==uid||sessionEpoch!==epoch)return;
    closeAll();toast('✓ ZeroStock',lang==='de'?'Buchung lokal gesichert. Synchronisierung bei Verbindung.':'Booking saved locally. Sync when connected.');
    if(S.connected)await window.zeroStockWarehouseDisplay?.refresh();else await window.zeroStockProductionSession?.refresh();
    return;
    ArticleModel.createMovementMetadata(bookCarton,options);
    if(S.native&&S.offlineReady){`);
    // The original V5 SQLite and direct Firebase branches are not reachable
    // in the production booking handler; remove them from this source section.
    {
      const start=result.indexOf('    ArticleModel.createMovementMetadata(bookCarton,options);\n    if(S.native&&S.offlineReady){');
      const end=result.indexOf("\n  }catch(e){toast('ZeroStock',e.message||String(e));}",start);
      if(start<0||end<0)throw Error('Unexpected legacy booking code');
      result=result.slice(0,start)+result.slice(end);
    }
    result=insertOnce(result,'  S.cartons=snapshot.cartons;S.movements=snapshot.movements;S.instructions=snapshot.instructions;',`  S.cartons=snapshot.cartons;S.movements=snapshot.movements;S.instructions=snapshot.instructions;
  S.offlineQueueConflicts=snapshot.conflicts||[];
  S.offlineStats={...S.offlineStats,pending:Number(snapshot.pending)||0,conflicts:S.offlineQueueConflicts.length,failed:0};`);
    replaceRange('async function runSyncEngine({manual=false}={}){','function readWebBookings(uid){',`async function runSyncEngine({manual=false}={}){
  if(S.connected&&S.productionDeviceApproved===true&&canWrite()){await window.zeroStockWarehouseDisplay?.refresh();if(manual)toast('ZeroStock Sync','Synchronisierung geprüft.');}
  else if(manual)toast('ZeroStock Sync','Online-Geräteprüfung erforderlich.');
  return {processed:0};
}
async function renderSyncQueue(){
  const root=$('syncQueueList');if(!root)return;
  if(!canWrite()||!S.warehouseVisible){root.textContent='';return;}
  const pending=Number(S.offlineStats.pending)||0,conflicts=S.offlineQueueConflicts||[];
  root.replaceChildren();
  const text=document.createElement('p');text.className='note';text.textContent=pending+' offene Lagerbuchung(en) · '+conflicts.length+' Konflikt(e)';root.append(text);
  for(const row of conflicts){
    const p=document.createElement('p');p.textContent=row.cartonId+' · '+row.code+' · '+row.id;root.append(p);
    if(S.connected&&S.productionDeviceApproved===true){
      const button=document.createElement('button');button.type='button';button.className='btn';button.textContent='Konflikt geprüft';
      button.onclick=async()=>{
        const uid=S.user?.uid,epoch=sessionEpoch;
        if(!uid||!confirm('Konflikt mit dem Lagerjournal abgeglichen? Die betroffene Buchung bleibt dokumentiert. Weitere offene Buchungen werden einzeln erneut geprüft.'))return;
        try{button.disabled=true;await window.zeroStockProductionOfflineQueue.review(uid,row.id);
          if(S.user?.uid===uid&&sessionEpoch===epoch)await window.zeroStockWarehouseDisplay?.refresh();
        }catch(e){if(S.user?.uid===uid&&sessionEpoch===epoch)toast('ZeroStock Sync',e.message||String(e));}
        finally{button.disabled=false;}
      };root.append(button);
    }
  }
}`);
    replaceRange('async function readRoleViaRest(user){','async function startOfflineSession(user){','');
    replaceRange('function watchOwnProfile(user,epoch){','function hideProtectedWarehouse(reason){',`function lockProductionHost(reason){
  S.productionDeviceApproved=false;S.transportOnline=false;S.connected=false;S.db=null;S.offlineSession=false;S.user=null;S.offlineQueueConflicts=[];
  clearSubs();clearAccountWorkspace();
  if(reason!=='locked')authView('authNoRole');
}
function applyProductionOffline(user,snapshot){
  if(S.firebase?.auth?.currentUser!==user||snapshot.profile?.uid!==user.uid||!['admin','employee'].includes(snapshot.profile.role)||navigator.onLine)return;
  const changed=!S.offlineSession||S.user?.uid!==user.uid;
  if(changed){clearSubs();clearAccountWorkspace();}
  S.user={...snapshot.profile};S.productionDeviceApproved=false;S.transportOnline=false;S.connected=false;S.db=null;S.offlineSession=true;
  if(changed){unlock();show('dashboard');}
  showProtectedWarehouse(snapshot);
  const note=$('warehouseAccessStatus');if(note){note.hidden=false;note.textContent='Offline-Lager: vorläufiger Bestand, Buchungen warten auf Synchronisierung.';}
}
function applyProductionHostProfile(user,profile,approved){
  if(S.firebase?.auth?.currentUser!==user||profile.uid!==user.uid||profile.active!==true)return;
  const changed=!S.user||S.user.uid!==user.uid||S.user.role!==profile.role||S.productionDeviceApproved!==approved;
  if(changed){clearSubs();clearAccountWorkspace();}
  S.user={uid:profile.uid,name:profile.name,role:profile.role,active:true};
  S.productionDeviceApproved=approved===true;S.transportOnline=true;S.connected=S.productionDeviceApproved;
  S.db=S.productionDeviceApproved?Object.freeze({protectedWarehouse:true}):null;S.offlineSession=false;
  if(changed){window.zeroStockProductionOwnerUI?.reset();unlock();show(profile.role==='customer'?'planner':'dashboard');subscribe();}
  render();
  if(!S.productionDeviceApproved)hideProtectedWarehouse('denied');
}
async function connectDb(user){
  const protectedSession=window.zeroStockProductionSession;
  if(!protectedSession||S.firebase?.auth?.currentUser!==user){authView('authNoRole');return;}
  await protectedSession.start(user);
}`);
    replaceRange('function subscribe(){','async function loadFirebaseModules()',`async function refreshProtectedUsers(){
  const user=S.firebase?.auth?.currentUser,epoch=sessionEpoch;
  const current=()=>S.firebase?.auth?.currentUser===user&&sessionEpoch===epoch&&S.productionDeviceApproved===true&&isAdmin();
  if(!current()||!window.zeroStockProductionUsers){S.users=[];renderUsers();return;}
  try{const result=await window.zeroStockProductionUsers.list();if(!current())return;
    if(!Array.isArray(result?.users)||result.users.length>500)throw Error('Benutzerliste ungültig.');
    S.users=result.users;renderUsers();
  }catch{if(current()){S.users=[];renderUsers();}}
}
function showProtectedCustomerPlan(plan){
  if(S.user?.role!=='customer'||!S.productionDeviceApproved||!Array.isArray(plan?.instructions))return;
  S.cartons=[];S.movements=[];S.instructions=plan.instructions;
  S.customerSummary=Object.fromEntries(plan.instructions.map(i=>[i.id,{capacity:i.capacity}]));
  S.waitForCartons=false;S.warehouseVisible=false;
  const message=$('warehouseAccessStatus');if(message)message.hidden=true;
  render();
}
function subscribe(){clearSubs();
  if(S.productionDeviceApproved===true&&(canWrite()||S.user?.role==='customer')){window.zeroStockWarehouseDisplay?.start();if(isAdmin())void refreshProtectedUsers();}
  else hideProtectedWarehouse('locked');
}`);
    replaceRange('async function loadFirebaseModules()','async function handleAuthStateChange(user){',`async function loadFirebaseModules(){
  if(!window.ZeroStockFirebaseNative)throw Error('Native Firebase-Anmeldung erforderlich.');
  return window.ZeroStockFirebaseNative;
}`);
    result=insertOnce(result,'A=M.app,U=M.auth,R=M.database,app=A.initializeApp','A=M.app,U=M.auth,app=A.initializeApp');
    result=insertOnce(result,'S.firebase={...U,...R,app,auth};','S.firebase={...U,app,auth};');
    result=insertOnce(result,'sessionEpoch++;window.zeroStockTrackRefresh?.();profileRevision++;',
      'sessionEpoch++;window.zeroStockProductionOwnerUI?.reset();window.zeroStockProductionSession?.stop();window.zeroStockTrackRefresh?.();profileRevision++;');
    result=insertOnce(result,"await S.firebase.update(S.firebase.ref(S.db,`users/${uid}`),{role,updatedAt:Date.now()});",`const old=S.users.find(x=>x.id===uid);if(!old||!S.productionDeviceApproved||!window.zeroStockProductionUsers)throw Error('Freigegebenes Admin-Gerät erforderlich.');
      await window.zeroStockProductionUsers.update({uid,role,expectedRole:old.role,expectedActive:old.active});await refreshProtectedUsers();`);
    result=insertOnce(result,"await S.firebase.update(S.firebase.ref(S.db,`users/${uid}`),{active,updatedAt:Date.now()});",`if(!S.productionDeviceApproved||!window.zeroStockProductionUsers)throw Error('Freigegebenes Admin-Gerät erforderlich.');
      await window.zeroStockProductionUsers.update({uid,active,expectedRole:u.role,expectedActive:u.active});await refreshProtectedUsers();`);
    replaceRange('async function createZeroStockUser(){','function movementLabel',`async function createZeroStockUser(){
  const btn=$('createUserBtn');if(btn)btn.disabled=true;authError('userCreateError','');
  try{
    if(!isAdmin()||!S.productionDeviceApproved||!S.connected||!window.zeroStockProductionUserSetup)throw Error('Freigegebenes Admin-Gerät erforderlich.');
    const name=$('uName').value.trim(),email=$('uEmail').value.trim().toLowerCase(),role=$('uRole').value,language=$('uLanguage').value;
    await window.zeroStockProductionUserSetup({name,email,role,language});
    await refreshProtectedUsers();closeAll();toast('✓ ZeroStock','Benutzer angelegt. Einrichtungs-Mail wurde ausgelöst.');
  }catch(e){
    const messages={USER_SETUP_PENDING:'Zuerst die offene Benutzeranlage mit denselben Angaben abschliessen.',USER_SETUP_UNKNOWN:'Kontoanlage unklar. Firebase-Konto muss vor erneutem Anlegen geprüft werden.',USER_SETUP_EXISTS:'Benutzerprofil existiert bereits.',USER_SETUP_INVALID:'Name, E-Mail und Rolle prüfen.',USER_SETUP_DENIED:'Freigegebenes Admin-Gerät erforderlich.'};
    authError('userCreateError',messages[e?.code]||'Benutzeranlage nicht vollständig bestätigt. Mit denselben Angaben erneut prüfen.');
  }finally{if(btn)btn.disabled=false;}
}`);
  }
  result = insertOnce(result, '</body>', `<script src="./container-track.js"></script>
<script>
if(window.Capacitor?.getPlatform?.()==='android'){
  window.zeroStockTrackRefresh=window.startZeroStockTrack({
    state:()=>S, epoch:()=>sessionEpoch, currentView, show, toast,
    ${warehouseStaging?'showWarehouse:showProtectedWarehouse,hideWarehouse:hideProtectedWarehouse,refreshWarehouse:()=>window.zeroStockWarehouseDisplay?.start(),':''}
    ${productionHostCheck?'productionProfile:applyProductionHostProfile,productionLock:lockProductionHost,productionOffline:applyProductionOffline,showCustomerPlan:showProtectedCustomerPlan,':''}
    closeScanner:stopNativeScanner, bookReturn:bookTrackReturn, bookDelivery:bookTrackDelivery
  });
  window.zeroStockTrackRefresh();
}
</script></body>`);
  return result;
}
