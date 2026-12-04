import {afterEach,test} from 'node:test';
import assert from 'node:assert/strict';
import {mountTrack} from './ui.mjs';

class Element {
  constructor(tag='div'){this.tagName=tag;this.children=[];this.listeners={};this.attrs={};this.value='';this.disabled=false;this.textContent='';}
  append(...children){this.children.push(...children);}
  replaceChildren(...children){this.children=children;}
  setAttribute(name,value){this.attrs[name]=String(value);}
  removeAttribute(name){delete this.attrs[name];}
  addEventListener(name,fn){this.listeners[name]=fn;}
  query(filter){return filter(this)?this:this.children.map(child=>child.query(filter)).find(Boolean);}
  get childElementCount(){return this.children.length;}
}
const documentBefore=globalThis.document, intervalBefore=globalThis.setInterval, clearBefore=globalThis.clearInterval, dateBefore=Date.now;
afterEach(()=>{globalThis.document=documentBefore;globalThis.setInterval=intervalBefore;globalThis.clearInterval=clearBefore;Date.now=dateBefore;});
function setup({ocr='CT\n00235\nLabel 0003',dueAt=10100,photoFixture=false,cancelCamera=false,legacyOrder}={}){
  const root=new Element();let now=10000,tick,saved=[],cancelled=[],captures=[];
  let timer={id:'timer',kt:'KT0007',reference:'A001',createdAt:1,dueAt,confirmedAt:null};
  let job={jobId:'id',kt:'KT0007',reference:'R001',mode:'return',returnMeta:legacyOrder?{order:legacyOrder}:{},containers:[{number:'',type:'400',photos:{}}],revision:1};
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
  const unmount=mountTrack(root,{store,media:{recognizePlate:async()=>ocr,cancelLogger:async t=>cancelled.push(t.id),capturePhoto:async info=>{captures.push({info,number:job.containers[0].number});return cancelCamera?null:{contentHash:'test',capturedAt:11100};}},
    user:{uid:'u'},can:()=>true,approve:async()=>true,getCartons:()=>photoFixture?[{id:'type400',article:'400',name:'Test',kind:'container'}]:[],getMovements:()=>[],
    ...(photoFixture?{bookReturn:async()=>({pending:false})}:{})});
  const named=text=>root.query(e=>e.textContent===text);
  const press=async text=>{
    const button=named(text);assert(button, 'missing button '+text);
    await button.listeners.click();
  };
  return {root,named,press,unmount,setNow(t){now=t;tick();},saved,cancelled,captures};
}

test('ambiguous OCR exposes selection and does not set or save the raw label',async()=>{
  const view=setup();try {
    await new Promise(setImmediate);
    await view.press('KT0007 · 1 Vorgänge');
    await view.press('Retoure · R001 · 1 Container');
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
    await view.press('KT0007 · 1 Vorgänge');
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
    await view.press('KT0007 · 1 Vorgänge');
    await view.press('Retoure · R001 · 04.12.2026 · 1 Container');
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

async function fillReturn(view,order='ZRH00568'){
  await view.press('Retoure erfassen');
  assert.equal(view.named('Return Number'),undefined);
  const field=label=>{
    const name=view.named(label);assert(name,label);
    return view.root.query(e=>e.tagName==='label'&&e.children.includes(name)).children.at(-1);
  };
  const stopped=field('Logger am Container gestoppt');
  stopped.checked=true;stopped.listeners.change();
  for(const [label,value] of [['KT-Nummer','KT0007'],['Order',order],['Containertyp','400'],
    ['Zusatzarbeiten','Keine'],['Quick','Nein'],['Retourendatum','2026-12-04']])field(label).value=value;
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
    await view.press('KT0007 · 1 Vorgänge');
    await view.press('Retoure · R001 · 04.12.2026 · 1 Container');
    const serial=view.named('Seriennummer vom Etikett');
    view.root.query(e=>e.tagName==='label'&&e.children.includes(serial)).children.at(-1).value='00234';
    await view.press('Foto aufnehmen');
    assert.equal(view.saved.length,1);
    assert.equal(view.saved[0].containers[0].number,'00234');
    assert.equal(view.named('Retoure einbuchen'),undefined);
    assert.equal(view.named('Foto aufnehmen').disabled,false);
  }finally{view.unmount();}
});
