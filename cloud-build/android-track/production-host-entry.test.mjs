import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import vm from 'node:vm';
import {createHash,webcrypto,randomUUID} from 'node:crypto';
import {productionHostCheckConfig} from './production-host-config.mjs';
const bundle=await build({entryPoints:[new URL('./production-host-entry.mjs',import.meta.url).pathname],bundle:true,format:'iife',write:false,
  define:{__ZEROSTOCK_TRACK_CONFIG__:JSON.stringify(productionHostCheckConfig)},plugins:[{name:'local-host-fixtures',setup(build){
    build.onResolve({filter:/^(@capacitor|@aparajita)\//},args=>({path:args.path,namespace:'native'}));
    build.onLoad({filter:/.*/,namespace:'native'},()=>({contents:`export const Capacitor={getPlatform:()=> 'android'};export const registerPlugin=name=>{bridge.plugins.push(name);return bridge.native;};export const SecureStorage={get:async key=>bridge.storage[key]??null,set:async(key,value)=>{bridge.storage[key]=structuredClone(value);}};`}));
    build.onResolve({filter:/\.\/(ui|store|media|migration|grant-editor)\.mjs$|\.\.\/device-access\/approval-ui\.mjs$/},args=>({path:args.path,namespace:'view'}));
    build.onLoad({filter:/.*/,namespace:'view'},()=>({contents:`
      export function mountTrack(){return ()=>{};}
      export function createTrackStore(options){bridge.localDetails=options.localDetails;return {sync:async()=>({}),getOrder:async()=>null};}
      export function createMedia(){return {dispose(){}};}
      export function attachGrantEditor(){return ()=>{};}
      export function attachZeroStockDeviceAccess({client,onApproved}){bridge.approval=client;bridge.onApproved=onApproved;return ()=>{};}
    `}));
  }}]});
function setup(role='employee'){
  const project=productionHostCheckConfig.productionProjectId,origin=new URL(productionHostCheckConfig.endpoint).origin;
  const element=()=>({children:[],listeners:{},classList:{contains:()=>false},append(...items){this.children.push(...items);},replaceChildren(...items){this.children=items;},addEventListener(n,f){this.listeners[n]=f;},setAttribute(){},insertAdjacentElement(_,e){this.after=e;}});
  const nodes=Object.fromEntries(['appShell','containerTrackView','calculatePlan','planRef','planInstruction'].map(id=>[id,element()]));
  const user={uid:'staff',getIdToken:async()=> 'synthetic-token'},state={firebase:{auth:{app:{options:{projectId:project}},currentUser:user}},connected:false,productionDeviceApproved:false,cartons:[],movements:[]};
  const bridge={plugins:[],calls:[],status:'pending',warehouseVersion:randomUUID(),stock:0,published:0,storage:{},booked:new Map(),native:{clock:async()=>({boot:1,elapsed:1000}),publicIdentity:async()=>({deviceId:'A'.repeat(43),publicKey:'B'.repeat(122),deviceLabel:'Testgerät'}),sign:async()=>({signature:'fixture-signature'})}};
  const window={addEventListener(){}};let refresh,pending;
  // Crypto digest is asynchronous on real CI runners; the fixture deliberately yields.
  const subtle={digest:async(...args)=>{await new Promise(resolve=>setTimeout(resolve,15));return webcrypto.subtle.digest(...args);}};
  const fetch=async(url,init)=>{
    assert.equal(new URL(url).origin,origin);assert.equal(init.redirect,'error');bridge.calls.push(new URL(url).pathname);
    if(url.endsWith('/session'))return Response.json({uid:'staff',role,name:'Demo',active:true});
    const {message}=JSON.parse(init.body);const data=JSON.parse(message);
    if(url.endsWith('/read-gate'))return Response.json(bridge.status==='approved'?{status:'approved',role,warehouseVersion:bridge.warehouseVersion}:bridge.status==='revoked'?{status:'revoked'}:{status:'not-projected'});
    if(url.endsWith('/device-approvals')){if(data.action==='customer.plan'){assert.equal(role,'customer');assert.equal(bridge.status,'approved');return Response.json({warehouseVersion:bridge.warehouseVersion,instructions:[{id:'P',name:'Packing',description:'',version:'1',kind:'packing',active:true,capacity:3}]});}return Response.json({status:bridge.status});}
    if(bridge.status!=='approved')return new Response(null,{status:403});
    if(url.endsWith('/track'))return Response.json(data.action==='authorize'?{uid:'staff',issuedAt:Date.now(),expiresAt:Date.now()+10000,permissions:{read:true,write:true,photos:true,export:true,import:true}}:{records:[],events:[]});
    assert.ok(url.endsWith('/warehouse'));
    if(data.action==='prepare'){pending=JSON.parse(data.body);return Response.json({projectId:project,uid:'staff',browserId:data.browserId,bodyHash:createHash('sha256').update(data.body).digest('base64url'),challengeId:'A'.repeat(43),expiresAt:Date.now()+10000});}
    if(pending.type==='opening'){bridge.stock+=pending.qty;bridge.warehouseVersion=randomUUID();return Response.json({status:'booked',movementId:'opening-'+pending.operationId,stock:bridge.stock});}
    if(['in','out','shrink'].includes(pending.type)){
      const known=bridge.booked.get(pending.operationId);if(known)return Response.json({status:'duplicate',movementId:pending.operationId,stock:known});
      bridge.stock+=pending.type==='in'?pending.qty:-pending.qty;bridge.warehouseVersion=randomUUID();bridge.booked.set(pending.operationId,bridge.stock);return Response.json({status:'booked',movementId:pending.operationId,stock:bridge.stock});
    }
    return Response.json({status:'snapshot',warehouseVersion:bridge.warehouseVersion,cartons:[{id:'box',article:'001',name:'Box',kind:'carton',stock:bridge.stock}],movements:[],instructions:[]});
  };
  const sandbox={bridge,window,document:{hidden:false,getElementById:id=>nodes[id],querySelectorAll:()=>[],createElement:element,addEventListener(){}},structuredClone,Date,URL,AbortController,AbortSignal,navigator:{onLine:true},setTimeout:()=>1,clearTimeout(){},crypto:{subtle,randomUUID},TextEncoder,btoa,fetch,performance};
  vm.runInNewContext(bundle.outputFiles[0].text,sandbox);
  const shell={state:()=>state,epoch:()=>1,currentView:()=> 'dashboard',show(){},toast(){},
    productionProfile(_user,p,approved){state.user=p;state.offlineSession=false;state.connected=approved;state.productionDeviceApproved=approved;refresh?.();if(approved)bridge.warehouseReady=window.zeroStockWarehouseDisplay.start();else window.zeroStockWarehouseDisplay.stop();},
    productionOffline(_user,plan){state.user=plan.profile;state.connected=false;state.productionDeviceApproved=false;state.offlineSession=true;state.cartons=plan.cartons;state.pending=plan.pending;},
    productionLock(){state.user=null;state.connected=false;state.offlineSession=false;state.productionDeviceApproved=false;window.zeroStockWarehouseDisplay?.stop();},
    showWarehouse(snapshot){bridge.published++;state.cartons=snapshot.cartons;},hideWarehouse(){state.cartons=[];state.plan=[];},showCustomerPlan(plan){state.plan=plan.instructions;bridge.customerPublished=true;}};
  refresh=window.startZeroStockTrack(shell);return {bridge,state,window,user,refresh,online:value=>sandbox.navigator.onLine=value};
}
test('actual source-only host entry selects native production plugin and guarded clients only after device approval',async()=>{
 const f=setup();await f.window.zeroStockProductionSession.start(f.user);await new Promise(setImmediate);
 assert.ok(f.bridge.plugins.includes('TrackProductionDevice'));assert.equal(f.state.productionDeviceApproved,false);
 assert.equal(f.bridge.calls.includes('/warehouse'),false);assert.equal(f.bridge.localDetails,true);
 f.bridge.status='approved';await f.window.zeroStockProductionSession.refresh();
 assert.ok(f.bridge.warehouseReady instanceof Promise || typeof f.bridge.warehouseReady?.then==='function');await f.bridge.warehouseReady;
 assert.equal(f.state.productionDeviceApproved,true);assert.ok(f.bridge.published>0);
 const receipt=await f.window.zeroStockWarehouseOpening({articleId:'box',operationId:randomUUID(),qty:1},'staff');assert.equal(receipt.stockAfter,1);
 f.bridge.status='revoked';await f.window.zeroStockProductionSession.refresh();assert.equal(f.state.productionDeviceApproved,false);assert.equal(f.state.cartons.length,0);
});
test('ordinary rehearsal host bundle never contains the production bridge registration or Worker origin',async()=>{
  const result=await build({entryPoints:[new URL('./host.mjs',import.meta.url).pathname],bundle:true,format:'iife',write:false,
    define:{__ZEROSTOCK_TRACK_CONFIG__:JSON.stringify({endpoint:'https://warehouse-staging.zerostock.invalid/track',warehouseStageProjectId:'demo-zerostock-device-approval',warehouseStaging:true})}});
  assert.doesNotMatch(result.outputFiles[0].text,/TrackProductionDevice|zerostock-v6-produktiv\.blackwhitereligion\.workers\.dev/);
});

test('customer host can request device approval and receives only aggregate plan, without loading Track or warehouse',async()=>{
 const f=setup('customer');
 await f.window.zeroStockProductionSession.start(f.user);
 assert.equal(f.state.productionDeviceApproved,false);
 assert.ok(f.bridge.approval);
 assert.equal(f.bridge.calls.includes('/track'),false);
 f.bridge.status='approved';await f.window.zeroStockProductionSession.refresh();await f.bridge.warehouseReady;
 assert.equal(f.bridge.customerPublished,true);
 assert.equal(f.state.plan[0].capacity,3);
 assert.equal(f.bridge.calls.includes('/warehouse'),false);
 assert.equal(f.bridge.calls.includes('/track'),false);
 f.bridge.status='revoked';await f.window.zeroStockProductionSession.refresh();
 assert.equal(f.state.plan.length,0);
});

test('wired native host stores offline booking and reconnects through approved warehouse without duplicate effect',async()=>{
 const f=setup();f.bridge.stock=4;f.bridge.status='approved';await f.window.zeroStockProductionSession.start(f.user);await f.bridge.warehouseReady;
 f.online(false);await f.window.zeroStockProductionSession.refresh();
 assert.equal(f.state.offlineSession,true);assert.equal(f.state.cartons[0].stock,4);
 const id=randomUUID();await f.window.zeroStockProductionOfflineQueue.enqueue('staff',{operationId:id,cartonId:'box',qty:1,type:'out'});
 await f.window.zeroStockProductionSession.refresh();assert.equal(f.state.cartons[0].stock,3);assert.equal(f.state.pending,1);assert.equal(f.bridge.stock,4);
 f.online(true);await f.window.zeroStockProductionSession.refresh();await f.bridge.warehouseReady;
 assert.equal(f.bridge.stock,3);assert.equal(f.bridge.booked.size,1);assert.equal(f.state.offlineSession,false);
 f.bridge.status='revoked';await f.window.zeroStockProductionSession.refresh();f.online(false);await f.window.zeroStockProductionSession.refresh();
 assert.equal(f.state.offlineSession,false);assert.equal(f.state.cartons.length,0);
});
test('wired native task functions are available after approved stock read, remain local offline and lock when revoked',async()=>{
 const f=setup();f.bridge.status='approved';await f.window.zeroStockProductionSession.start(f.user);await f.bridge.warehouseReady;
 const task={id:randomUUID(),category:'DELIVERY',title:'Auftrag 0007',detail:'Lokal',priority:'MEDIUM'};
 const before=f.bridge.calls.length;await f.window.zeroStockProductionTasks.add('staff',task);
 assert.equal((await f.window.zeroStockProductionTasks.list('staff'))[0].title,task.title);assert.equal(f.bridge.calls.length,before);
 f.online(false);await f.window.zeroStockProductionSession.refresh();await f.window.zeroStockProductionTasks.setStatus('staff',task.id,'RESOLVED');
 assert.equal((await f.window.zeroStockProductionTasks.list('staff')).length,0);
 f.online(true);f.bridge.status='revoked';await f.window.zeroStockProductionSession.refresh();
 await assert.rejects(f.window.zeroStockProductionTasks.list('staff'));
});

test('unchanged native stock and customer views use only tiny signed gate instead of full warehouse or plan read',async()=>{
 for(const role of ['employee','customer']){
  const f=setup(role);f.bridge.status='approved';await f.window.zeroStockProductionSession.start(f.user);await f.bridge.warehouseReady;
  const root=f.bridge.calls.filter(x=>x==='/warehouse'||x==='/device-approvals').length;
  await f.window.zeroStockWarehouseDisplay.refresh();
  assert.equal(f.bridge.calls.filter(x=>x==='/warehouse'||x==='/device-approvals').length,root);
  f.bridge.warehouseVersion=randomUUID();await f.window.zeroStockWarehouseDisplay.refresh();
  assert.ok(f.bridge.calls.filter(x=>x==='/warehouse'||x==='/device-approvals').length>root);
 }
});
