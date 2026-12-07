import {test} from 'node:test';
import assert from 'node:assert/strict';
import {attachZeroStockDeviceAccess,mountAdminDevices,mountDeviceRequest} from './approval-ui.mjs';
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

test('Android More menu resumes the device request and closes it when the account changes',async()=>{
  const menu=new Element('nav'),body=new Element('body');
  const localDoc={body,querySelector:selector=>selector==='#moreView .moreMenu'?menu:null,
    createElement:tag=>{
      const element=new Element(tag);element.ownerDocument=localDoc;
      element.style={};element.showModal=()=>{element.open=true;};
      element.close=()=>{element.open=false;};element.remove=()=>{
        for(const parent of [menu,body])parent.children=parent.children.filter(x=>x!==element);
      };
      return element;
    }};
  let profile={uid:'worker',active:true,role:'employee'},requests=0,statusCalls=0;
  const cleanup=attachZeroStockDeviceAccess({doc:localDoc,getProfile:()=>profile,
    device:{approved:false,label:'Test-Handy',platform:'android'},checkOnMount:true,client:{
      status:async()=>{statusCalls++;return {status:'revoked'};},request:async()=>{requests++;}
    }});
  menu.find('Benutzer & Geräte').events.click();
  await new Promise(setImmediate);
  assert(body.find('Gerät gesperrt. Bitte Admin kontaktieren.'));
  assert.equal(body.find('Freigabe anfragen').hidden,true);
  assert.equal(statusCalls,1);assert.equal(requests,0);
  profile={uid:'other',active:true,role:'admin'};
  cleanup();
  assert.equal(body.children.length,0);assert.equal(menu.children.length,0);
});
