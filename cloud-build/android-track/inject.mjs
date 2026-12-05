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
    closeScanner:stopNativeScanner, bookReturn:bookTrackReturn, bookDelivery:bookTrackDelivery
  });
  window.zeroStockTrackRefresh();
}
</script></body>`);
  return result;
}
