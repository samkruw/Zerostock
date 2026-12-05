import {mountTrack} from '../android-track/ui.mjs';
import {createTrackStore} from '../android-track/store.mjs';
import {createMedia} from '../android-track/media.mjs';
import {orderStyles} from '../android-track/order-style.mjs';
import {originalScannerStyles} from '../android-track/original-scanner-style.mjs';
import {returnTarget} from '../android-track/return-stock.mjs';
import {createFieldLab,uid} from './model.mjs';

const lab=createFieldLab(localStorage), root=document.getElementById('containerTrackView');
const css=document.createElement('style');css.textContent=orderStyles+originalScannerStyles;document.head.append(css);
const can=p=>['read','write','photos','export'].includes(p),isCurrent=()=>true;
const approve=async p=>{if(!can(p))throw Error('In diesem lokalen Test nicht verfügbar.');};
const media=createMedia({uid,isCurrent,approve});
const store=createTrackStore({uid,can,isCurrent,gateway:lab.gateway,localDetails:true});
const stock=document.getElementById('testStock');
function refresh(){
  const a=lab.cartons()[0],moves=lab.movements();
  stock.textContent='TEST-400: '+a.stock+' Stück · '+moves.length+' Buchung'+(moves.length===1?'':'en');
}
async function book(job,index,mode){
  await store.sync();
  let current=await store.getJob(job.jobId);
  if(current?.revision!==job.revision)throw Error('Vorgang erneut öffnen.');
  const slot=current.containers[index],target=returnTarget(lab.cartons(),slot.type,slot.cartonId);
  if(!target)throw Error('Testcontainer 400 wählen.');
  if(!slot.cartonId){
    current.containers[index].cartonId=target.id;
    current=await store.saveJob(current.kt,current,{expectedRevision:current.revision});
    await store.sync();current=await store.getJob(job.jobId);
  }
  const result=await lab.book(current,index,mode);refresh();return result;
}
async function correctDate(job,date){
  await store.sync();const current=await store.getJob(job.jobId);
  if(current?.revision!==job.revision)throw Error('Vorgang erneut öffnen.');
  await lab.correctDate(current,date);await store.sync();
  return store.getJob(job.jobId);
}
async function scanSerial(){return media.scanLivePlate();}
refresh();
mountTrack(root,{store,media,can,approve,user:{uid,name:'Lokaler Test'},
  supportsFreeOrder:()=>true,canCorrectDate:()=>true,correctDate,
  sync:()=>store.sync(),getCartons:lab.cartons,getMovements:lab.movements,scanSerial,
  bookDelivery:(job,index)=>book(job,index,'delivery'),bookReturn:(job,index)=>book(job,index,'return')});

document.getElementById('testStartup').hidden=true;
