import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import vm from 'node:vm';
const result=await build({entryPoints:[new URL('./host.mjs',import.meta.url).pathname],bundle:true,format:'iife',write:false,
  define:{__ZEROSTOCK_TRACK_CONFIG__:'{}'},plugins:[{name:'host-adapters',setup(build){
    build.onResolve({filter:/\.\/(ui|store|media|migration|gateway-client|grant-editor)\.mjs$/},args=>({path:args.path,namespace:'fake'}));
    build.onLoad({filter:/.*/,namespace:'fake'},()=>({contents:`
      export function mountTrack(root,context){bridge.context=context;bridge.mounts++;return ()=>{bridge.cleanups++;};}
      export function createTrackStore(){return {sync:async()=>({}),getOrder:async()=>bridge.order};}
      export function createMedia(){return {dispose(){bridge.disposals++;}};}
      export function createGatewayClient(){return {
        authorize:async()=>structuredClone(bridge.grant),
        approve:async permission=>{
          if(bridge.waitApproval)await bridge.waitApproval;
          if(!bridge.grant.permissions[permission])throw Error('Denied');
          return structuredClone(bridge.grant);
        }
      };}
      export function attachGrantEditor(){return ()=>{};}
    `}));
  }}]});
function setup(){
  const element=()=>({children:[],listeners:{},classList:{contains:()=>false},
    append(...items){this.children.push(...items);},replaceChildren(...items){this.children=items;},
    addEventListener(name,fn){this.listeners[name]=fn;},setAttribute(){},
    insertAdjacentElement(_,neighbor){this.after=neighbor;}});
  const nodes=Object.fromEntries(['appShell','containerTrackView','calculatePlan','planRef','planInstruction'].map(id=>[id,element()]));
  const state={user:{uid:'a',role:'employee'},firebase:{auth:{currentUser:{uid:'a'}}},cartons:[],movements:[]};
  const bridge={mounts:0,cleanups:0,disposals:0,grant:{uid:'a',permissions:{read:true,write:true,photos:true,export:true,import:true},expiresAt:Date.now()+60000}};
  const window={addEventListener(){}};
  const sandbox={bridge,window,document:{getElementById:id=>nodes[id],querySelectorAll:()=>[],createElement:element,addEventListener(){}},
    structuredClone,Date,URL,AbortController,navigator:{onLine:false},setTimeout:()=>1,clearTimeout(){}};
  vm.runInNewContext(result.outputFiles[0].text,sandbox);
  const refresh=window.startZeroStockTrack({state:()=>state,epoch:()=>bridge.epoch||1,currentView:()=> 'containerTrack',show(){},toast(){}});
  refresh();
  return {bridge,refresh,state,nodes};
}
test('revoked photo rights close the previous view and revoke its preview resources',async()=>{
  const {bridge}=setup();await new Promise(setImmediate);
  assert.equal(bridge.mounts,1);
  bridge.grant.permissions.photos=false;
  await bridge.context.approve('read');
  assert.equal(bridge.cleanups,1);assert.equal(bridge.disposals,1);
  assert.equal(bridge.mounts,2);assert.equal(bridge.context.can('photos'),false);
  await assert.rejects(bridge.context.approve('photos'),/Denied/);
  assert.equal(bridge.cleanups,2);
});

test('a late approval from a previous account session cannot clear the new view',async()=>{
  const {bridge,refresh}=setup();await new Promise(setImmediate);
  const previous=bridge.context;
  let finish;
  bridge.waitApproval=new Promise(resolve=>{finish=resolve;});
  const approval=previous.approve('read');
  bridge.epoch=2;refresh();await new Promise(setImmediate);
  assert.equal(bridge.mounts,2);assert.equal(bridge.cleanups,1);
  finish();await assert.rejects(approval);
  assert.equal(bridge.mounts,2);assert.equal(bridge.cleanups,1);
});

test('planner shows metadata only while the current user has access and clears it on KT edits',async()=>{
  const {bridge,nodes}=setup();await new Promise(setImmediate);
  bridge.order={kt:'KT0007',jobs:[{kt:'KT0007',mode:'delivery',containers:[{number:'0003',type:'A',photos:{secret:'do not show'}}]}]};
  nodes.planRef.value='KT0007';
  await nodes.calculatePlan.listeners.click();
  const result=nodes.calculatePlan.after;
  assert.equal(result.hidden,false);
  assert.deepEqual(result.children.map(el=>el.textContent),['Container Track · KT0007','0003 · A · Lieferung · In Arbeit']);
  nodes.planRef.listeners.input();
  assert.equal(result.hidden,true);
  assert.equal(result.children.length,0);
  await nodes.calculatePlan.listeners.click();
  bridge.grant.permissions.read=false;
  await assert.rejects(bridge.context.approve('read'),/Denied/);
  assert.equal(result.hidden,true);
  assert.equal(result.children.length,0);
});
