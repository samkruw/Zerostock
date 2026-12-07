import {originalScannerStyles} from './original-scanner-style.mjs';
import {orderStyles} from './order-style.mjs';

// Applied only to the Android copy of the already-built, verified web shell.
function insertOnce(html, anchor, replacement) {
  if (html.split(anchor).length !== 2) throw new Error('Unexpected Android shell anchor: ' + anchor.slice(0, 70));
  return html.replace(anchor, () => replacement);
}

export function injectAndroidHtml(html,{warehouseStaging=false}={}) {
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
      "  S.instructions=[];S.customerSummary={};S.lastSummary='';S.protectedIntent=null;");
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
  result = insertOnce(result, '</body>', `<script src="./container-track.js"></script>
<script>
if(window.Capacitor?.getPlatform?.()==='android'){
  window.zeroStockTrackRefresh=window.startZeroStockTrack({
    state:()=>S, epoch:()=>sessionEpoch, currentView, show, toast,
    ${warehouseStaging?'showWarehouse:showProtectedWarehouse,hideWarehouse:hideProtectedWarehouse,refreshWarehouse:()=>window.zeroStockWarehouseDisplay?.start(),':''}
    closeScanner:stopNativeScanner, bookReturn:bookTrackReturn, bookDelivery:bookTrackDelivery
  });
  window.zeroStockTrackRefresh();
}
</script></body>`);
  return result;
}
