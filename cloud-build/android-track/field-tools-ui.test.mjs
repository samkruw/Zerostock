import {afterEach,test} from 'node:test';
import assert from 'node:assert/strict';
import {mountTrack} from './ui.mjs';

class Element {
  constructor(tag='div'){this.tagName=tag;this.children=[];this.listeners={};this.attrs={};this.value='';this.disabled=false;this.textContent='';this.dataset={};this.classList={add:name=>{this.className=[this.className,name].filter(Boolean).join(' ');}};}
  append(...children){for(const child of children)child.parentElement=this;this.children.push(...children);}
  replaceChildren(...children){this.children=[];this.append(...children);}
  setAttribute(name,value){this.attrs[name]=String(value);}
  removeAttribute(name){delete this.attrs[name];}
  addEventListener(name,fn){this.listeners[name]=fn;}
  query(filter){return filter(this)?this:this.children.map(child=>child.query(filter)).find(Boolean);}
  get childElementCount(){return this.children.length;}
}
const documentBefore=globalThis.document, intervalBefore=globalThis.setInterval, clearBefore=globalThis.clearInterval, dateBefore=Date.now;
afterEach(()=>{globalThis.document=documentBefore;globalThis.setInterval=intervalBefore;globalThis.clearInterval=clearBefore;Date.now=dateBefore;});
function setup({ocr='CT\n00235\nLabel 0003',dueAt=10100,photoFixture=false,cancelCamera=false,legacyOrder,stockArticles,delivery=false,stockOut,liveSerial=''}={}){
  const root=new Element();let now=10000,tick,saved=[],cancelled=[],captures=[];
  let timer={id:'timer',kt:'KT0007',reference:'A001',createdAt:1,dueAt,confirmedAt:null};
  let job={jobId:'id',kt:'KT0007',reference:'R001',mode:delivery?'delivery':'return',returnMeta:legacyOrder?{order:legacyOrder}:{},containers:[{number:'',type:'400',photos:{}}],revision:1};
  if(photoFixture)Object.assign(job,{jobId:'e43e1ee4-b346-47e2-9118-25a5a33bf426',createdAt:1764824400000,operationDate:'2026-12-04'});
  globalThis.document={createElement:tag=>new Element(tag),addEventListener(){},removeEventListener(){},visibilityState:'visible'};
  globalThis.setInterval=fn=>{tick=fn;return 1;};globalThis.clearInterval=()=>{};
  Date.now=()=>now;
  const store={
    listOrders:async()=>[{kt:'KT0007'}],listJobs:async()=>[job],
    getOrder:async()=>({kt:'KT0007',jobs:[job],timers:[timer]}),getTimers:async()=>[timer],
    getJob:async id=>id===job.jobId?job:null,
    saveTimer:async update=>{timer=update;saved.push(update);return update;},
    saveJob:async(_kt,updated)=>{job={...updated,revision:job.revision+1};saved.push(structuredClone(job));return job;}
  };
  const unmount=mountTrack(root,{store,media:{scanLivePlate:async()=>liveSerial,recognizePlate:async()=>ocr,cancelLogger:async t=>cancelled.push(t.id),capturePhoto:async info=>{captures.push({info,number:job.containers[0].number});return cancelCamera?null:{contentHash:'test',capturedAt:11100};}},
    user:{uid:'u'},can:()=>true,approve:async()=>true,getCartons:()=>stockArticles??(photoFixture?[{id:'type400',article:'400',name:'Test',kind:'container'}]:[]),getMovements:()=>[],
    ...(photoFixture?{bookReturn:async()=>({pending:false})}:{}),...(stockOut?{bookDelivery:stockOut}:{})});
  const named=text=>root.query(e=>e.textContent===text);
  const press=async text=>{
    const button=root.query(e=>e.tagName==='button'&&(e.textContent===text||e.query(n=>n.className==='ct-title'&&n.textContent===text)));assert(button, 'missing button '+text);
    await button.listeners.click();
  };
  return {root,named,press,unmount,setNow(t){now=t;tick();},saved,cancelled,captures};
}

test('ambiguous OCR exposes selection and does not set or save the raw label',async()=>{
  const view=setup();try {
    await new Promise(setImmediate);
    await view.press('KT0007');
    await view.press('Retoure');
    const serial=view.named('Seriennummer vom Etikett');
    assert(serial);
    const field=view.root.query(e=>e.tagName==='label'&&e.children.includes(serial)).children.at(-1);
    await view.press('Schild per OCR lesen');
    assert.equal(field.value,'');
    assert.equal(view.saved.length,0);
    const choice=view.root.query(e=>e.attrs['aria-label']==='Erkannte Seriennummer auswählen');
    assert.deepEqual(choice.children.map(c=>c.value),['','00235','0003']);
    choice.value='00235';
    await view.press('Erkannte Nummer einsetzen');
    assert.equal(field.value,'00235');assert.equal(view.saved.length,0);
  } finally{view.unmount();}
});

test('open order logger changes from waiting to overdue and only then confirms',async()=>{
  const view=setup();try {
    await new Promise(setImmediate);
    await view.press('KT0007');
    const button=view.named('Logger-Start bestätigen');
    assert.equal(button.disabled,true);
    await button.listeners.click();
    assert.equal(view.saved.length,0);
    view.setNow(11100);
    assert.equal(button.disabled,false);
    assert(view.root.query(e=>e.textContent.includes('Überfällig seit 00:01')));
    await view.press('Logger-Start bestätigen');
    assert.equal(view.saved[0].confirmedAt,11100);
    assert.deepEqual(view.cancelled,['timer']);
    assert.equal(view.named('Logger-Start bestätigen'),undefined);
  } finally{view.unmount();}
});


test('a five-digit label can be saved and photographed directly in the Android return UI',async()=>{
  const view=setup({photoFixture:true});try{
    await new Promise(setImmediate);
    await view.press('KT0007');
    await view.press('Retoure');
    assert.equal(view.named('Foto aufnehmen').disabled,false);
    await view.press('Foto aufnehmen');
    assert(view.named('Bitte zuerst die Seriennummer vom Etikett eingeben.'));
    assert.equal(view.captures.length,0);assert.equal(view.saved.length,0);
    const serial=view.named('Seriennummer vom Etikett');
    const input=view.root.query(e=>e.tagName==='label'&&e.children.includes(serial)).children.at(-1);
    input.value='00\u200b234';
    await view.press('Foto aufnehmen');
    assert.deepEqual(view.saved.map(job=>job.containers[0].number),['00234','00234']);
    assert.equal(view.captures.length,1);
    assert.equal(view.captures[0].number,'00234');
    assert.equal(view.captures[0].info.filename,'00234_01.jpg');
    assert.ok(view.named('Retoure einbuchen'));
  }finally{view.unmount();}
});

async function fillReturn(view,order='ZRH00568',{pickType,pickSerial,delivery=false}={}){
  await view.press(delivery?'Lieferung erfassen':'Retoure erfassen');
  for(const removed of ['Return Number','Order Number','KT-Nummer','Zusatzarbeiten','Quick'])assert.equal(view.named(removed),undefined);
  const field=label=>{
    const name=view.named(label);assert(name,label);
    return view.root.query(e=>e.tagName==='label'&&e.children.includes(name)).children.at(-1);
  };
  if(!delivery){
    const stopped=field('Logger am Container gestoppt');
    stopped.checked=true;stopped.listeners.change();
  }
  for(const [label,value] of [['Order','KT0007'],['Kunde',order],['Containertyp','400'],
    [delivery?'Lieferdatum':'Retourendatum','2026-12-04']])field(label).value=value;
  if(pickType){
    field('Containertyp').value='';
    const picker=view.root.query(e=>e.attrs['aria-label']==='Containertyp aus ZeroStock');
    picker.value=pickType;picker.listeners.change();
  }
  if(pickSerial){
    await view.press('Seriennummer aus ZeroStock wählen');
    await view.press(pickSerial);
  }
  field('Anzahl Container').valueAsNumber=1;
  await view.root.query(e=>e.tagName==='form').listeners.submit({preventDefault(){}});
}

test('new return needs no separate number and uses Order for its deterministic identity',async()=>{
  const view=setup({photoFixture:true});try{
    await new Promise(setImmediate);
    await fillReturn(view);
    assert.equal(view.saved.length,1);
    const saved=view.saved[0];
    assert.equal(saved.reference,'ZRH00568');
    assert.equal(saved.returnMeta.order,'ZRH00568');
    assert.equal(saved.kt,'KT0007');
    assert.equal(saved.operationDate,'2026-12-04');
    assert.ok(view.named('Retoure · 04.12.2026'));
  }finally{view.unmount();}
});

test('return with the same KT, date and Order reopens an older job without overwriting its number',async()=>{
  const view=setup({photoFixture:true,legacyOrder:'Zrh00568'});try{
    await new Promise(setImmediate);
    await fillReturn(view);
    assert.equal(view.saved.length,0);
    assert.ok(view.named('Retoure · R001 · 04.12.2026'));
    assert.ok(view.named('Diesen Vorgang gibt es bereits. Vorhandenen Vorgang geöffnet.'));
  }finally{view.unmount();}
});

test('camera cancellation keeps the locally saved serial and reopens without a photo',async()=>{
  const view=setup({photoFixture:true,cancelCamera:true});try{
    await new Promise(setImmediate);
    await view.press('KT0007');
    await view.press('Retoure');
    const serial=view.named('Seriennummer vom Etikett');
    view.root.query(e=>e.tagName==='label'&&e.children.includes(serial)).children.at(-1).value='00234';
    await view.press('Foto aufnehmen');
    assert.equal(view.saved.length,1);
    assert.equal(view.saved[0].containers[0].number,'00234');
    assert.equal(view.named('Retoure einbuchen'),undefined);
    assert.equal(view.named('Foto aufnehmen').disabled,false);
  }finally{view.unmount();}
});


test('delivery can select type 400 and its available serial directly, without booking stock',async()=>{
  const articles=[
    {id:'400',article:'400',name:'Pilot Container 400',kind:'container',containerUnits:{
      available:{number:'0401',status:'in',reference:'KT00235'},
      other:{number:'0402',status:'out',reference:'KT9999'},
      assigned:{number:'0403',status:'out',reference:'KT0007'},
      lost:{number:'0404',status:'shrink'}}},
    {id:'500',article:'500',name:'Pilot Container 500',kind:'container',
      containerUnits:{other:{number:'0501',status:'in'}}},
    {id:'not-container',article:'900',name:'Normaler Lagerartikel',kind:'stock'},
    {id:'inactive',article:'800',name:'Inaktiv',kind:'container',active:false}
  ];
  const view=setup({stockArticles:articles,delivery:true});try{
    await new Promise(setImmediate);
    await view.press('KT0007');
    await view.press('Lieferung');
    const select=name=>view.root.query(e=>e.attrs['aria-label']===name);
    const type=select('Containertyp aus ZeroStock');
    assert.deepEqual(type.children.map(x=>x.value),['','400','500']);
    await view.press('Seriennummer aus ZeroStock wählen');
    assert(view.named('0401'));assert(view.named('0403'));assert(!view.named('0402'));assert(!view.named('0404'));
    type.value='500';type.listeners.change();
    await view.press('Seriennummer aus ZeroStock wählen');
    assert(view.named('0501'));assert(!view.named('0401'));
    type.value='400';type.listeners.change();
    await view.press('Seriennummer aus ZeroStock wählen');
    await view.press('0401');
    await view.press('Etikett übernehmen');
    assert.equal(view.saved[0].containers[0].number,'0401');
    assert.equal(view.saved[0].containers[0].type,'400');
    assert.equal(view.saved[0].containers[0].cartonId,'400');
    assert.equal(articles[0].containerUnits.available.status,'in');
  }finally{view.unmount();}
});

test('the return creation form writes the selected ZeroStock article without needing the name typed',async()=>{
  const view=setup({stockArticles:[{id:'pilot-400',article:'400',name:'Pilot Container 400',kind:'container'}]});try{
    await new Promise(setImmediate);
    await fillReturn(view,'new-order',{pickType:'pilot-400'});
    assert.equal(view.saved[0].containers[0].type,'400');
    assert.equal(view.saved[0].containers[0].cartonId,'pilot-400');
  }finally{view.unmount();}
});

test('new delivery only asks for customer and takes the first serial from the main form',async()=>{
  const view=setup({stockArticles:[{id:'pilot-400',article:'400',name:'Pilot Container 400',kind:'container',
    containerUnits:{a:{number:'0401',status:'in',reference:'KT00235'}}}]});
  try{
    await new Promise(setImmediate);
    await fillReturn(view,'Testkunde',{pickType:'pilot-400',pickSerial:'0401',delivery:true});
    assert.equal(view.saved[0].deliveryMeta.order,'Testkunde');
    assert.equal(view.saved[0].deliveryMeta.additionalWork,undefined);
    assert.equal(view.saved[0].deliveryMeta.quick,undefined);
    assert.equal(view.saved[0].containers[0].number,'0401');
    assert.equal(view.saved[0].containers[0].cartonId,'pilot-400');
    assert.ok(view.named('Lieferung · 04.12.2026'));
  }finally{view.unmount();}
});

test('tapping Vorgang anlegen explains missing data and then saves once',async()=>{
  const view=setup();try{
    await new Promise(setImmediate);
    await view.press('Lieferung erfassen');
    const form=view.root.query(e=>e.tagName==='form');
    const submit=view.named('Vorgang anlegen');
    assert(form.noValidate);
    const click=()=>submit.listeners.click({preventDefault(){}});
    const field=name=>{
      const label=view.named(name);
      return view.root.query(e=>e.tagName==='label'&&e.children.includes(label)).children.at(-1);
    };
    await click();assert(form.query(e=>e.textContent==='Bitte die Order eingeben.'));
    field('Order').value='KT00155';
    await click();assert(form.query(e=>e.textContent==='Bitte den Kunden eingeben.'));
    field('Kunde').value='Testkunde';field('Containertyp').value='400';
    field('Lieferdatum').value='2026-12-04';field('Anzahl Container').valueAsNumber=1;
    await Promise.all([click(),click()]);
    assert.equal(view.saved.length,1);
    assert(view.named('Vorgang angelegt.'));
  }finally{view.unmount();}
});

test('tapping the return submit without logger confirmation explains the requirement',async()=>{
  const view=setup();try{
    await new Promise(setImmediate);
    await view.press('Retoure erfassen');
    await view.named('Vorgang anlegen').listeners.click({preventDefault(){}});
    assert(view.named('Bitte bestätigen: Logger am Container gestoppt.'));
    assert.equal(view.saved.length,0);
  }finally{view.unmount();}
});


test('a saved delivery serial can be booked out before any filled photo without counting twice',async()=>{
  const unit={number:'0401',status:'in',reference:'KT00235'};
  const article={id:'400',article:'400',name:'Container 400',kind:'container',containerUnits:{a:unit}};
  let calls=0;
  const view=setup({photoFixture:true,delivery:true,stockArticles:[article],stockOut:async(job,index)=>{
    assert.equal(job.containers[index].number,'0401');
    calls++;
    unit.status='out';unit.reference=job.kt;
    return {pending:false};
  }});
  try{
    await new Promise(setImmediate);
    await view.press('KT0007');
    await view.press('Lieferung');
    await view.press('Seriennummer aus ZeroStock wählen');
    await view.press('0401');await view.press('Etikett übernehmen');
    assert.equal(view.captures.length,0);
    await view.press('Aus ZeroStock ausbuchen');
    assert.equal(calls,1);
    assert(view.named('In ZeroStock für diese Order ausgebucht.'));
    assert.equal(view.named('Aus ZeroStock ausbuchen'),undefined);
  }finally{view.unmount();}
});

test('order detail keeps documentary status and collapses secondary history',async()=>{
  const view=setup({photoFixture:true});try{
    await new Promise(setImmediate);
    assert(view.named('1 Vorgang'));
    await view.press('KT0007');
    assert(view.named('‹ Alle Aufträge'));
    assert(view.named('04.12.2026 · R001 · 1 Container'));
    assert(view.named('Offen'));
    const history=view.root.query(e=>e.tagName==='details'&&e.query(n=>n.textContent==='Auftragshistorie'));
    assert.equal(history.open,false);
    await view.press('‹ Alle Aufträge');
    assert(view.named('1 Vorgang'));
  }finally{view.unmount();}
});

test('live scanning preserves leading zeros, and does not save or overwrite on cancel',async()=>{
  for(const [liveSerial,expected] of [['00401','00401'],['','0400']]){
    const view=setup({liveSerial});try{
      await new Promise(setImmediate);
      await view.press('KT0007');
      await view.press('Retoure');
      const serial=view.named('Seriennummer vom Etikett');
      const input=view.root.query(e=>e.tagName==='label'&&e.children.includes(serial)).children.at(-1);
      input.value='0400';
      await view.press('Schild live scannen');
      assert.equal(input.value,expected);
      assert.equal(view.saved.length,0);
    }finally{view.unmount();}
  }
});
