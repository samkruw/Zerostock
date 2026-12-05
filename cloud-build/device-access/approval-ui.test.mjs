import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mountAdminDevices,mountDeviceRequest} from './approval-ui.mjs';
class Element{
  constructor(tag){this.ownerDocument=doc;this.tag=tag;this.children=[];this.events={};}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children=nodes;}
  setAttribute(){}
  removeAttribute(){}
  addEventListener(name,f){this.events[name]=f;}
  find(text){return this.textContent===text?this:this.children.map(n=>n.find(text)).find(Boolean);}
}
const doc={createElement:tag=>new Element(tag)};
test('admin sees the comparison code, can approve in one tap and confirm a revocation',async()=>{
  const root=new Element('section'),calls=[];let approved=false;
  const d={id:'device',user:'Mia',label:'Büro',platform:'browser'};
  const ui=mountAdminDevices(root,{confirmRevoke:()=>true,client:{
    list:async()=>approved?{requests:[],devices:[d]}:{requests:[{...d,requestId:'req',code:'004127'}],devices:[]},
    approve:async id=>{calls.push(id);approved=true;},revoke:async id=>calls.push(id)
  }});
  await ui.ready;assert(root.find('Browser · Prüfcode 004127'));
  await root.find('Freigeben').events.click();assert(root.find('Keine offenen Anfragen.'));
  await root.find('Gerät sperren').events.click();assert.deepEqual(calls,['req','device']);
  ui.dispose();assert.equal(root.children.length,0);
});
test('new device asks once and uses status check to advance without typing the code',async()=>{
  const root=new Element('section');let approved=0,next;
  const ui=mountDeviceRequest(root,{label:'Browser',platform:'browser',onApproved:()=>approved++,
    schedule:f=>{next=f;return 1;},cancel(){},client:{
      request:async()=>({status:'pending',code:'004127',expiresAt:Date.now()+90000}),
      status:async()=>({status:'approved'})
    }});
  await root.find('Freigabe anfragen').events.click();assert(root.find('Prüfcode 004127'));
  await next();assert.equal(approved,1);assert(root.find('Gerät freigegeben.'));
  ui.dispose();
});
