import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {runInNewContext} from 'node:vm';

const dir=process.argv[2];
const html=readFileSync(join(dir,'index.html'),'utf8');
assert.match(html,/<script src="\.\/container-track\.js"><\/script>/);
class Element {
  constructor(tag){Object.assign(this,{tag,children:[],listeners:{},attrs:{},value:'',textContent:'',disabled:false,dataset:{}});}
  append(...children){for(const child of children)child.parentElement=this;this.children.push(...children);}
  replaceChildren(...children){this.children=[];this.append(...children);}
  setAttribute(k,v){this.attrs[k]=String(v);}
  removeAttribute(k){delete this.attrs[k];}
  addEventListener(k,fn){this.listeners[k]=fn;}
  find(predicate){return predicate(this)?this:this.children.map(child=>child.find(predicate)).find(Boolean);}
  get childElementCount(){return this.children.length;}
}
const slots=Object.fromEntries(['containerTrackView','testStock','testStartup'].map(id=>{
  assert.match(html,new RegExp('id="'+id+'"'));
  return [id,new Element('div')];
}));
const db=new DatabaseSync(':memory:'), local=new Map();
try {
  const document={head:new Element('head'),createElement:tag=>new Element(tag),
    getElementById:id=>slots[id],addEventListener(){},visibilityState:'visible'};
  const sandbox={document,TextEncoder,TextDecoder,URL,crypto,structuredClone,console,
    setInterval:()=>1,clearInterval(){},androidBridge:{},Capacitor:{Plugins:{
      CapacitorSQLite:{async createConnection(){},async open(){},async execute({statements}){db.exec(statements);},
        async query({statement,values}){return {values:db.prepare(statement).all(...values)};},
        async run({statement,values}){return db.prepare(statement).run(...values);},
        async beginTransaction(){db.exec('BEGIN');},async commitTransaction(){db.exec('COMMIT');},async rollbackTransaction(){db.exec('ROLLBACK');}
      }}},
    localStorage:{getItem:k=>local.get(k),setItem:(k,v)=>local.set(k,v)}};
  sandbox.window=sandbox;sandbox.self=sandbox;
  runInNewContext(readFileSync(join(dir,'container-track.js'),'utf8'),sandbox,{filename:'APK/container-track.js'});
  await new Promise(setImmediate);
  const root=slots.containerTrackView;
  const button=label=>root.find(e=>e.tag==='button'&&e.textContent===label);
  const click=async label=>{const b=button(label);assert.ok(b&&!b.disabled,'Missing enabled button: '+label);await b.listeners.click();};
  assert.equal(slots.testStartup.hidden,true);
  assert.equal(slots.testStock.textContent,'TEST-400: 1 Stück · 0 Buchungen');
  assert.ok(button('Lieferung erfassen')&&button('Retoure erfassen'),root.children[0]?.textContent||'No order controls after startup');
  await click('Retoure erfassen');
  assert.ok(button('Vorgang anlegen'));
  await click('Zurück');
  await click('Lieferung erfassen');
  const field=label=>{
    const element=root.find(e=>e.tag==='label'&&e.children.some(n=>n.textContent===label));
    assert.ok(element,label);
    return element.children.at(-1);
  };
  field('Order').value='KT0007';
  field('Kunde').value='Testkunde';
  field('Containertyp').value='400';
  field('Anzahl Container').valueAsNumber=1;
  await click('Seriennummer aus ZeroStock wählen');
  await click('0400');
  await button('Vorgang anlegen').listeners.click({preventDefault(){}});
  assert.ok(root.find(e=>e.textContent==='Vorgang angelegt.'));
  const out=root.find(e=>e.tag==='button'&&/ausbuchen/i.test(e.textContent));
  assert.ok(out,'No stock-out action');
  await click(out.textContent);
  assert.equal(slots.testStock.textContent,'TEST-400: 0 Stück · 1 Buchung',root.children[0]?.textContent);
  assert.ok(!root.find(e=>e.tag==='button'&&/ausbuchen/i.test(e.textContent)));
  console.log('Packaged screen opened with native SQLite adapter, return form opened, order created and TEST-400/0400 booked once.');
} finally {db.close();}
