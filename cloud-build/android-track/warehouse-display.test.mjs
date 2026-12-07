import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createWarehouseDisplay} from './warehouse-display.mjs';

function fixture(read){
  let current={uid:'u',epoch:1,online:true},next=0,time=1000;
  const events=[],timers=new Map();
  const display=createWarehouseDisplay({getSession:()=>current,read,publish:s=>events.push(s),clear:why=>events.push(why),
    now:()=>time,pollMs:30,maxAgeMs:45,schedule:(fn,ms)=>{const id=++next;timers.set(id,{fn,ms});return id;},cancel:id=>timers.delete(id)});
  async function fire(ms){const entry=[...timers].find(([,timer])=>timer.ms===ms);assert(entry);timers.delete(entry[0]);time+=ms;await entry[1].fn();}
  return {display,events,timers,fire,set:s=>{current=s;}};
}
test('a successful signed snapshot is hidden on next denied server check; no cached fallback',async()=>{
  const stock={cartons:[{id:'400',stock:1}],movements:[],instructions:[]};let allowed=true;
  const f=fixture(async()=>{if(!allowed)throw Object.assign(Error('Revoked'),{code:'WAREHOUSE_ACCESS_PENDING'});return stock;});
  await f.display.start();assert.deepEqual(f.events,[stock]);
  allowed=false;await f.fire(30);assert.deepEqual(f.events,[stock,'denied']);
  assert.equal([...f.timers.values()].some(t=>t.ms===45),false);
});
test('logout, disconnect and a switched account cannot populate a late old snapshot',async()=>{
  let deliver;const f=fixture(uid=>uid==='u'?new Promise(ok=>{deliver=ok;}):Promise.resolve({cartons:[{id:'other'}]}));
  const started=f.display.start();
  f.set({uid:'u',epoch:1,online:false});f.display.stop();
  f.set({uid:'other',epoch:2,online:true});await f.display.start();
  deliver({cartons:[{id:'secret'}]});await started;
  assert.deepEqual(f.events,['locked',{cartons:[{id:'other'}]}]);
});
test('a slow gateway cannot leave the previous stock displayed beyond its UI lifetime',async()=>{
  let next=false;
  const f=fixture(()=>next?new Promise(()=>{}):Promise.resolve({cartons:[]}));
  await f.display.start();next=true;
  await f.fire(45);
  assert.deepEqual(f.events,[{cartons:[]},'expired']);
  f.display.stop();assert.equal(f.timers.size,0);
});
