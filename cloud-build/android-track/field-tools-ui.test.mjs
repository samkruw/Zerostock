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
function setup({ocr='CT\n00235\nLabel 0003',dueAt=10100}={}){
  const root=new Element();let now=10000,tick,saved=[],cancelled=[];
  let timer={id:'timer',kt:'KT0007',reference:'A001',createdAt:1,dueAt,confirmedAt:null};
  const job={jobId:'id',kt:'KT0007',reference:'R001',mode:'return',returnMeta:{},containers:[{number:'',type:'400',photos:{}}],revision:1};
  globalThis.document={createElement:tag=>new Element(tag),addEventListener(){},removeEventListener(){},visibilityState:'visible'};
  globalThis.setInterval=fn=>{tick=fn;return 1;};globalThis.clearInterval=()=>{};
  Date.now=()=>now;
  const store={
    listOrders:async()=>[{kt:'KT0007'}],listJobs:async()=>[job],
    getOrder:async()=>({kt:'KT0007',jobs:[job],timers:[timer]}),getTimers:async()=>[timer],
    getJob:async()=>job,
    saveTimer:async update=>{timer=update;saved.push(update);return update;},
    saveJob:async(_kt,updated)=>{saved.push(updated);return updated;}
  };
  const unmount=mountTrack(root,{store,media:{recognizePlate:async()=>ocr,cancelLogger:async t=>cancelled.push(t.id)},
    user:{uid:'u'},can:()=>true,approve:async()=>true,getCartons:()=>[],getMovements:()=>[]});
  const named=text=>root.query(e=>e.textContent===text);
  const press=async text=>{
    const button=named(text);assert(button, 'missing button '+text);
    await button.listeners.click();
  };
  return {root,named,press,unmount,setNow(t){now=t;tick();},saved,cancelled};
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
