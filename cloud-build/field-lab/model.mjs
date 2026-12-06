import {createTrackService} from '../track-gateway/service.mjs';
import {prepareTrackMovement,applyTrackMovement} from '../track-gateway/track-warehouse-movement.mjs';
import {assignContainerUnits} from '../overrides/src/articles.mjs';

export const uid='field-lab';
const storageKey='zerostock.field.stock.private.v1';
const staff={role:'admin',active:true,name:'Lokaler Test'};
export function createFieldLab(storage){
  function seed(){
    return {cartons:{lab400:assignContainerUnits({id:'lab400',article:'400',name:'Testcontainer 400',kind:'container',location:'TEST',stock:1},
      ['0400'],Date.now())},movements:{},
      track:{records:{},events:{},grants:{},bookedWarehouseSlots:{}}};
  }
  const load=()=>JSON.parse(storage.getItem(storageKey)||'null')||seed();
  let turn=Promise.resolve();
  function read(fn){return fn(load());}
  function write(fn){
    const next=turn.then(()=>{
      const root=load(),value=fn(root);
      storage.setItem(storageKey,JSON.stringify(root));return value;
    });
    turn=next.catch(()=>{});
    return next;
  }
  const service=createTrackService({verifyIdToken:async()=>({uid}),verifyDevice:()=>()=>{},readProfile:async()=>staff,
    repository:{transact:fn=>write(root=>fn(root.track))}});
  const call=(action,input)=>service({idToken:'local-field-fixture',integrityToken:'local-field-fixture',
    message:JSON.stringify({action,input,nonce:crypto.randomUUID()})});
  const gateway={sync:input=>call('sync',input),list:()=>call('list',{freeOrder:true})};
  const statusText={missing:'Auftrag oder Testartikel nicht verfügbar.',conflict:'Gebuchte Daten weichen ab.',serials:'Seriennummer oder Lagerstatus prüfen.',
    insufficient:'Container ist nicht im Testlager.',stale:'Vorgang erneut öffnen.','not-ready':'Zuerst die Retoure vollständig dokumentieren.'};
  return {gateway,cartons:()=>read(root=>Object.values(root.cartons)),movements:()=>read(root=>Object.values(root.movements)),
    correctDate:(job,date)=>call('correctJobDate',{id:job.jobId,date,eventId:crypto.randomUUID(),baseRevision:job.revision}),
    book(job,index,mode){
      return write(root=>{
        const state={...root,warehouse:{}},command={jobId:job.jobId,index,revision:job.revision,mode};
        const scope=prepareTrackMovement(state,command,uid,staff);
        const result=applyTrackMovement(state,{command,actorUid:uid,user:staff,time:Date.now(),scope});
        if(result.status==='serials'&&mode==='return'){
          const slot=job.containers[index],number=slot.number?.trim();
          const unit=Object.values(root.cartons[slot.cartonId]?.containerUnits||{}).find(entry=>entry.number===number);
          if(unit?.status==='in')throw Error(number+' ist bereits im Testlager. Keine zweite Einbuchung. Falls dieser Container zuerst ausgeliefert wurde, buche die Lieferung aus und öffne diese Retoure erneut.');
        }
        if(!['booked','duplicate'].includes(result.status))throw Error(statusText[result.status]||'Testbuchung nicht möglich.');
        return {pending:false};
      });
    }};
}
