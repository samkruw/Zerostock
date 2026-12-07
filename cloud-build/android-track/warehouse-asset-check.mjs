import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
const read=path=>readFile(path,'utf8');
const manifest=JSON.parse(await read('track-asset-hashes.json'));
const rehearsal=process.argv[2]==='rehearsal';
const web=await read('www/index.html'), html=await read('www-android/index.html'), js=await read('www-android/container-track.js');
assert.equal(manifest.pwa['index.html'],createHash('sha256').update(web).digest('hex'));
assert(!web.includes('container-track.js'));
assert(html.includes('container-track.js'));
assert.equal(manifest.variant,rehearsal?'warehouse-rehearsal':undefined);
if(!rehearsal){
  assert(!html.includes('zeroStockWarehouseArticle'));
  assert(!html.includes('openingBookOption'));
  assert(!html.includes('warehouse-staging.zerostock.invalid'));
  process.exit(0);
}
assert(!html.includes('zerostock-c5f5f'));
assert(!html.includes('<script src="./native-updates.js">'));
assert(html.includes('demo-zerostock-device-approval'));
assert(html.includes('return window.zeroStockWarehouseStaging(move)'));
assert(html.includes("if(internal())window.zeroStockWarehouseDisplay?.start();return;"));
assert(html.includes('async function loadOfflineData(){return;'));
assert.match(js,/warehouseStageProjectId: "demo-zerostock-device-approval"/);
assert.match(js,/warehouseStaging: true/);
const start=html.indexOf('async function saveCarton()'),end=html.indexOf('\nfunction matRow(',start);
assert(start>=0&&end>start);
const inputs={cArticle:'400',cName:'TEST-400',cLocation:'Lager',cStock:'0',cWarn:'0',cMin:'0',cKind:'container',cExternalRef:'',cSerials:''};
const nodes=Object.fromEntries(Object.entries(inputs).map(([key,value])=>[key,{value}]));
nodes.saveCarton={disabled:false};
const direct=[];
const saved=[],messages=[];
const sandbox={S:{firebase:{},user:{uid:'admin'},connected:true,warehouseVisible:true,db:{},cartons:[]},$:(id)=>nodes[id],isAdmin:()=>true,
  editingCarton:null,editingCartonStock:0,editingCatalogRevision:0,lang:'de',ArticleModel:{validateArticle:x=>({...x,stock:Number(x.stock)}),parseSerialNumbers:x=>[x]},
  articleTransaction:()=>direct.push('database'),window:{zeroStockWarehouseArticle:(...args)=>saved.push(args)},
  scheduleSummary(){},closeAll(){},toast:(...args)=>messages.push(args)};
const context=vm.createContext(sandbox);
vm.runInContext(html.slice(start,end),context);
await sandbox.saveCarton();
assert.equal(saved.length,1);
assert.equal(saved[0][0].id,'400');
assert.equal(saved[0][0].stock,0);
sandbox.editingCarton='400';
sandbox.editingCatalogRevision=2;
sandbox.S.cartons=[{id:'400',catalogRevision:3}];
await sandbox.saveCarton();
assert.equal(saved[1][1].revision,2,'The revision is captured when the form opens, not when it is saved.');
delete sandbox.window.zeroStockWarehouseArticle;
await sandbox.saveCarton();
assert.equal(saved.length,2);
assert.match(messages.at(-1)[1],/nicht verfügbar/);
assert.deepEqual(direct,[]);
console.log('Built Android shell uses protected article saving and has no direct writer fallback.');

const instructionStart=html.indexOf('async function saveInstruction()');
const instructionEnd=html.indexOf('\nfunction duplicateInstruction',instructionStart);
const planStart=html.indexOf('function calcPlan()');
const planEnd=html.indexOf('\nfunction syncLabel',planStart);
assert(instructionStart>=0&&instructionEnd>instructionStart&&planStart>=0&&planEnd>planStart);
const model=await import('../src/articles.mjs');
const list=[{id:'400',article:'400',name:'Container',kind:'container',stock:1},
  {id:'P1',article:'P1',name:'Plate',kind:'plate',stock:3}];
const values={iName:'Containerplan',iDesc:'',iVersion:'1.0',iActive:'true',iKind:'container',iContainer:'400',
  planInstruction:'Containerplan',planQty:'2',planRef:'KT0007'};
const form=Object.fromEntries(Object.entries(values).map(([key,value])=>[key,{value}]));
for(const key of ['saveInstruction','planResult','planQtyLabel'])form[key]={};
const changes=[],toasts=[];
const shell={S:{firebase:{runTransaction(){assert.fail('must not write directly');}},db:{},connected:true,warehouseVisible:true,
  user:{uid:'admin',role:'admin'},cartons:list,instructions:[]},window:{zeroStockWarehouseInstruction:async(...args)=>changes.push(args)},
  $:id=>form[id],isAdmin:()=>true,lang:'de',ArticleModel:model,editingInstruction:null,editingInstructionRevision:0,
  instructionRows:()=>[{cartonId:'P1',qty:2}],normalizeMaterials:rows=>rows,closeAll(){},toast:(...args)=>toasts.push(args),
  t:x=>x,esc:String};
vm.createContext(shell);
vm.runInContext(html.slice(instructionStart,instructionEnd),shell);
await shell.saveInstruction();
assert.equal(changes.length,1);
assert.deepEqual(JSON.parse(JSON.stringify(changes[0][0].materials)),[{cartonId:'400',qty:1},{cartonId:'P1',qty:2}]);
shell.editingInstruction='Containerplan';
shell.editingInstructionRevision=2;
await shell.saveInstruction();
assert.equal(changes[1][1].revision,2);
shell.S.instructions=[changes[0][0]];
vm.runInContext(html.slice(planStart,planEnd),shell);
shell.calcPlan();
assert.match(form.planResult.innerHTML,/1 von 2 Containern bereit/);
assert.match(form.planResult.innerHTML,/1 × 400, 1 × P1/);
form.iKind.value='packing';
form.iName.value='Packtest';
shell.editingInstruction=null;
await shell.saveInstruction();
assert.equal(changes.at(-1)[0].kind,'packing');
assert.equal(changes.at(-1)[0].containerId,undefined);
const capacityStart=html.indexOf('function capacity(i)');
const capacityEnd=html.indexOf('\nfunction setWorkspaceLocked',capacityStart);
assert(capacityStart>=0&&capacityEnd>capacityStart);
vm.runInContext(html.slice(capacityStart,capacityEnd),shell);
shell.S.instructions=[changes.at(-1)[0]];
form.planInstruction.value='Packtest';
shell.calcPlan();
assert.match(form.planResult.innerHTML,/notPossible/);
assert.match(form.planResult.innerHTML,/1 packingPossible/);
delete shell.window.zeroStockWarehouseInstruction;
await shell.saveInstruction();
assert.equal(changes.length,3);
assert.match(toasts.at(-1)[1],/nicht verfügbar/);
console.log('Built Android screen saves both instruction types through the protected client and shows live planner shortages.');

const bookStart=html.indexOf('async function confirmBook()'),bookEnd=html.indexOf('\nfunction cartonLive()',bookStart);
assert(bookStart>=0&&bookEnd>bookStart);
assert(html.includes('id="openingBookOption"')&&!web.includes('id="openingBookOption"'));
const bookNodes={
  bookType:{value:'opening'},bookSerials:{value:'0003\n0401'},bookQty:{value:'2'},
  bookPartner:{value:''},bookReference:{value:''},bookNote:{value:'Stichtag'},
  confirmBook:{disabled:false},
};
const openingCalls=[],openingToasts=[],otherWrites=[];
let allow=true,confirmed=false;
const bookShell={
  S:{user:{uid:'admin'},connected:true,warehouseVisible:true},$:(id)=>bookNodes[id],isAdmin:()=>allow,
  bookCarton:{id:'0400',kind:'container',stock:0},lang:'de',ArticleModel:model,crypto:globalThis.crypto,
  window:{zeroStockWarehouseOpening:async(input,uid)=>{
    openingCalls.push({input,uid});if(!confirmed)throw Error('offline response lost');
  }},
  firebaseBook:(...args)=>otherWrites.push(args),closeAll(){},toast:(...x)=>openingToasts.push(x),
};
vm.createContext(bookShell);vm.runInContext(html.slice(bookStart,bookEnd),bookShell);
allow=false;
await bookShell.confirmBook();
assert.equal(openingCalls.length,0);
allow=true;
await bookShell.confirmBook();
assert.equal(openingCalls.length,1);
assert.match(openingToasts.at(-1)[1],/Mit denselben Angaben/);
confirmed=true;
await bookShell.confirmBook();
assert.equal(openingCalls.length,2);
assert.equal(openingCalls[0].input.operationId,openingCalls[1].input.operationId);
assert.deepEqual([...openingCalls[1].input.serialNumbers],['0003','0401']);
assert.equal(bookShell.S.openingIntent,null);
assert.equal(otherWrites.length,0);
console.log('Protected Android opening-stock form preserves serials and retries with the same booking ID.');
