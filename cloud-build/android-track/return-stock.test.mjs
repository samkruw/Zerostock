import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {startJob} from './workflow.mjs';
import {canBookReturn, returnMovementId, returnTarget, matchesReturnMovement} from './return-stock.mjs';

const first=await readFile(new URL('../src/articles.mjs',import.meta.url),'utf8').then(
  ()=>new URL('../src/articles.mjs',import.meta.url),
  ()=>new URL('../overrides/src/articles.mjs',import.meta.url)
);
const ArticleModel=await import(first);
const html=await readFile(new URL(first.pathname.endsWith('/overrides/src/articles.mjs')?'../overrides/index.html':'../index.html',import.meta.url),'utf8');
const bookSource=html.slice(html.indexOf('async function bookTrackReturn('),html.indexOf('async function readRoleViaRest('));
const applySource=html.slice(html.indexOf('async function applyMovementOnce('),html.indexOf('async function removeSyncedMovementMarker('));
const same=(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null);
const job=startJob({mode:'return',kt:'KT00235',reference:'TEST',order:'TEST',type:'400',additionalWork:'Keine',quick:'Nein',count:1,loggerStoppedAt:1},
  '29ed5bbb-e003-4976-a8d7-3f188544c29a',1760000000000);
const article={id:'a',article:'400',name:'Testcontainer',kind:'container',stock:0};
const spec={id:returnMovementId(job,0),cartonId:'a',kt:job.kt,number:'00235'};

function bookingFixture(stock=article){
  const cartons={a:structuredClone(stock)}, receipts={}, pending=new Map();
  const S={connected:true,user:{uid:'test',name:'Pilot'},db:{}};let writeFails=false;
  const row=path=>{const [bucket,key]=path.split('/');return [bucket==='cartons'?cartons:receipts,key];};
  const snapshot=value=>({exists:()=>value!==undefined,val:()=>structuredClone(value)});
  S.firebase={auth:{currentUser:{uid:'test'}},ref:(_,path)=>path,get:async path=>{const [obj,key]=row(path);return snapshot(obj[key]);},
    set:async(path,value)=>{if(writeFails)throw Error('temporary network failure');const [obj,key]=row(path);obj[key]=structuredClone(value);},
    serverTimestamp:()=>1};
  const transaction=async(path,update)=>{const [obj,key]=row(path);obj[key]=update(structuredClone(obj[key]));return {committed:true,snapshot:snapshot(obj[key])};};
  const apply=new Function('S','ArticleModel','canWrite','sameSerials','articleTransaction',applySource+'\nreturn applyMovementOnce;')(
    S,ArticleModel,()=>true,same,transaction);
  const book=new Function('S','ArticleModel','canWrite','sameSerials','readWebBookings','saveWebBooking','removeWebBooking','completeWebBooking','rejectedBeforeStock','classifySyncError','scheduleSync',
    bookSource+'\nreturn {bookTrackReturn,bookTrackDelivery};')(S,ArticleModel,()=>true,same,()=>[...pending.values()],(_,m)=>pending.set(m.id,m),(_,id)=>pending.delete(id),
    async(_,m)=>{await apply(m);pending.delete(m.id);},e=>e.code==='INVALID_CONTAINER_SERIAL',()=> 'RETRY',()=>{});
  return {book:book.bookTrackReturn,delivery:book.bookTrackDelivery,cartons,receipts,pending,S,fail:(flag)=>{writeFails=flag;}};
}
test('booking requires a photographed, non-legacy return and a unique eligible container type',()=>{
  assert.equal(canBookReturn(job,0),false);
  const finished=structuredClone(job);
  Object.assign(finished.containers[0],{number:'00235',photos:{content:{contentHash:'test'}},completedAt:2});
  assert.equal(canBookReturn(finished,0),true);
  assert.equal(canBookReturn({...finished,mode:'delivery'},0),false);
  assert.equal(canBookReturn({...finished,imported:true},0),false);
  assert.equal(returnTarget([article],'400'),article);
  assert.equal(returnTarget([article,{...article,id:'b'}],'400'),null);
  assert.equal(returnTarget([article],'x','a'),article);
  assert.equal(returnTarget([{...article,kind:'plate'}],'400'),null);
  assert.equal(returnMovementId(finished,0),spec.id);
  assert.notEqual(returnMovementId(finished,1),spec.id);
});
test('retour receipt recovers after a missing journal without incrementing stock twice',async()=>{
  const f=bookingFixture();f.fail(true);
  assert.deepEqual(await f.book(spec,'test'),{pending:true});
  assert.equal(f.cartons.a.stock,1);
  // Simulate losing the local queue after the server carton transaction.
  f.pending.clear();f.fail(false);
  assert.deepEqual(await f.book(spec,'test'),{pending:false});
  assert.equal(f.cartons.a.stock,1);
  assert.equal(Object.keys(f.receipts).length,1);
  assert.equal(matchesReturnMovement(f.receipts[spec.id],spec),true);
  assert.equal(Object.values(f.cartons.a.containerUnits)[0].number,'00235');
  f.S.user.uid=f.S.firebase.auth.currentUser.uid='other';
  assert.deepEqual(await f.book(spec,'other'),{pending:false});
  assert.equal(f.cartons.a.stock,1);
  await assert.rejects(f.book({...spec,number:'0235'},'other'),/bereits/);
});
test('an already-in-stock container does not get counted again under a new return',async()=>{
  const f=bookingFixture();
  await f.book(spec,'test');
  await assert.rejects(f.book({...spec,id:returnMovementId(job,1)},'test'),/bereits im Lager/);
  assert.equal(f.cartons.a.stock,1);
});


test('delivery debits one registered unit, records the free Order, and recovers a failed journal once',async()=>{
  const a=ArticleModel.assignContainerUnits({...article,stock:2},['00235','00236'],1700000000000);
  const f=bookingFixture(a), shipment={...spec,kt:'ORD-ABC/00235'};
  f.fail(true);
  assert.deepEqual(await f.delivery(shipment,'test'),{pending:true});
  assert.equal(f.cartons.a.stock,1);
  assert.equal(f.cartons.a.serialStock,1);
  f.pending.clear();
  f.fail(false);
  assert.deepEqual(await f.delivery(shipment,'test'),{pending:false});
  assert.deepEqual(await f.delivery(shipment,'test'),{pending:false});
  assert.equal(f.cartons.a.stock,1);
  assert.equal(Object.keys(f.receipts).length,1);
  assert.equal(f.receipts[shipment.id].type,'out');
  assert.equal(f.receipts[shipment.id].reference,'ORD-ABC/00235');
  assert.equal(f.receipts[shipment.id].qty,1);
  assert.deepEqual(f.receipts[shipment.id].serialNumbers,['00235']);
  const unit=Object.values(f.cartons.a.containerUnits).find(u=>u.number==='00235');
  assert.equal(unit.status,'out');
  assert.equal(unit.reference,'ORD-ABC/00235');
  await assert.rejects(f.book(shipment,'test'),/bereits/);
  await assert.rejects(f.delivery({...shipment,id:returnMovementId(job,1)},'test'),/kein Container im Lager/);
  assert.equal(f.cartons.a.stock,1);
  assert.equal(f.pending.size,0);
});

test('delivery requires an online authorized session and a registered unit currently in stock',async()=>{
  const f=bookingFixture({...article,stock:1});
  await assert.rejects(f.delivery(spec,'other'),/Online-Lagerbuchung/);
  f.S.connected=false;
  await assert.rejects(f.delivery(spec,'test'),/Online-Lagerbuchung/);
  f.S.connected=true;
  await assert.rejects(f.delivery(spec,'test'),/kein Container im Lager/);
  assert.equal(f.cartons.a.stock,1);
  assert.equal(f.pending.size,0);
  assert.equal(Object.keys(f.receipts).length,0);
});
