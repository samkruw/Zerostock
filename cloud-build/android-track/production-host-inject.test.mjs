import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {injectAndroidHtml} from './inject.mjs';
import {isProductionHostCheck,productionHostCheckConfig} from './production-host-config.mjs';
const html=readFileSync(new URL('../overrides/index.html',import.meta.url),'utf8');
const part=(source,a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)+a.length));
test('source-only production host uses guarded profile, role/device status and inventory without legacy direct DB setup',()=>{
 const candidate=injectAndroidHtml(html,{productionHostCheck:true});
 assert.match(part(candidate,'async function connectDb(user)','let subscriptionRevision='),/zeroStockProductionSession.*start/s);
 assert.doesNotMatch(part(candidate,'async function connectDb(user)','let subscriptionRevision='),/getDatabase|\.ref\(|readRoleViaRest/);
 assert.match(part(candidate,'function subscribe(){','async function loadFirebaseModules'),/productionDeviceApproved/);
 assert.doesNotMatch(part(candidate,'function subscribe(){','async function loadFirebaseModules'),/onValue|\.ref\(/);
 assert.doesNotMatch(candidate,/\?auth=\$\{encodeURIComponent\(token\)\}/);
 assert.match(candidate,/S\.firebase=\{\.\.\.U,app,auth\}/);
 assert.match(candidate,/productionProfile:applyProductionHostProfile,productionLock:lockProductionHost/);
 assert.match(part(candidate,'async function createZeroStockUser(){','function movementLabel'),/zeroStockProductionUserSetup/);
 assert.doesNotMatch(part(candidate,'async function createZeroStockUser(){','function movementLabel'),/S\.firebase\.set|createUserWithEmailAndPassword/);
 assert.match(candidate,/zeroStockWarehouseStaging/);
 assert.match(part(candidate,'async function changeUserRole(uid,role)','async function sendUserReset'),/zeroStockProductionUsers.update/);
 assert.doesNotMatch(part(candidate,'async function changeUserRole(uid,role)','async function sendUserReset'),/S\.firebase\.update/);
});
test('ordinary rehearsal and pilot are not changed by production host mode',()=>{
 assert.equal(isProductionHostCheck(productionHostCheckConfig),true);
 for(const config of [{...productionHostCheckConfig,endpoint:'https://other.invalid/track'},{...productionHostCheckConfig,pilotProjectId:'pilot'},{...productionHostCheckConfig,productionHostCheck:false}])assert.equal(isProductionHostCheck(config),false);
 for(const options of [{},{warehouseStaging:true}]){
  const result=injectAndroidHtml(html,options);assert.doesNotMatch(result,/zeroStockProductionSession|productionProfile:applyProductionHostProfile/);
 }
});

test('protected article deletion UI archives only through the signed warehouse client',()=>{
 const candidate=injectAndroidHtml(html,{productionHostCheck:true});
 const remove=part(candidate,'async function deleteCarton(id)','function unitState');
 assert.match(remove,/zeroStockWarehouseArchive/);
 assert.match(remove,/confirm\(/);
 assert.match(remove,/catalogRevision/);
 assert.doesNotMatch(remove,/articleTransaction|S\.firebase\.ref|return null/);
 const ordinary=part(injectAndroidHtml(html),'async function deleteCarton(id)','function unitState');
 assert.match(ordinary,/articleTransaction/);assert.doesNotMatch(ordinary,/zeroStockWarehouseArchive/);
});
test('production booking UI exclusively uses separately secured durable queue; legacy remains unchanged',()=>{
 const candidate=injectAndroidHtml(html,{productionHostCheck:true}),booking=part(candidate,'async function confirmBook(){','function cartonLive(){');
 assert.match(booking,/zeroStockProductionOfflineQueue\.enqueue/);
 assert.match(booking,/operationId:crypto\.randomUUID/);
 assert.doesNotMatch(booking,/ZeroStockOffline\.recordMovement|firebaseBook\(/);
 assert.match(candidate,/productionOffline:applyProductionOffline/);
 assert.match(candidate,/function isAdmin\(\)\{return S\.user\?\.role==='admin'&&!S\.offlineSession\}/);
 assert.match(part(candidate,'async function renderSyncQueue(){','function readWebBookings(uid){'),/zeroStockProductionOfflineQueue\.review/);
 assert.match(part(injectAndroidHtml(html),'async function confirmBook(){','function cartonLive(){'),/ZeroStockOffline\.recordMovement/);
});
test('production task view derives stock and sync tasks while manual tasks use only the scoped native store',()=>{
 const candidate=injectAndroidHtml(html,{productionHostCheck:true}),section=part(candidate,'async function renderTasks(){','let quickBookType=');
 assert.match(section,/zeroStockProductionTasks\.list/);assert.match(section,/zeroStockProductionTasks\.add/);
 assert.match(section,/zeroStockProductionTasks\.setStatus/);assert.match(section,/SYNC_CONFLICT/);
 assert.match(section,/S\.warehouseVisible/);assert.doesNotMatch(section,/ZeroStockOffline|S\.firebase\.ref/);
 assert.match(candidate,/productionTaskForm/);assert.doesNotMatch(injectAndroidHtml(html),/productionTaskForm/);
});
test('first-admin UI exists only in production candidate and never grants access itself',()=>{
 const c=injectAndroidHtml(html,{productionHostCheck:true});
 for(const id of ['ownerVerifyEmail','ownerReloadEmail','ownerIdentity','ownerChallenge','ownerProof','ownerOutput'])assert.match(c,new RegExp('id="'+id+'"'));
 assert.match(c,/zeroStockProductionOwnerUI\?\.reset/);
 assert.doesNotMatch(injectAndroidHtml(html),/ownerVerifyEmail|ownerChallenge|zeroStockProductionOwnerUI/);
});
