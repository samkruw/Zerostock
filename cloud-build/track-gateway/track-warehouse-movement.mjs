import {createHash} from 'node:crypto';
import {canBookDelivery,returnMovementId} from '../android-track/return-stock.mjs';
import {normalizeKT} from '../android-track/model.mjs';
import {validOperationDate,datedJobKey} from '../android-track/job-date.mjs';
import {parseSerialNumbers,createMovementMetadata,applyStockMovement,validateMovement} from '../overrides/src/articles.mjs';
import {fail,grants} from './policy.mjs';

const own=(obj,key)=>obj&&Object.hasOwn(obj,key)?obj[key]:undefined;
const hash=v=>createHash('sha256').update(v).digest('hex');
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export function trackCommand(value){
  const {jobId,index,revision,mode}=value;
  if(Object.keys(value).length!==5||!Object.keys(value).every(k=>['type','jobId','index','revision','mode'].includes(k))||
    typeof jobId!=='string'||!uuid.test(jobId)||!Number.isInteger(index)||index<0||index>49||
    !Number.isSafeInteger(revision)||revision<1||!['delivery','return'].includes(mode))fail(400,'Ungültiger Container-Track-Vorgang.');
  return {type:'track',jobId,index,revision,mode};
}
function placement(state,command,actorUid,user,strictRevision){
  const rights=grants(user,own(state.track?.grants,actorUid));
  if(!rights.write||command.mode==='return'&&!rights.photos)fail(403,'Berechtigung für Containerbuchung fehlt.');
  const record=own(state.track?.records,'job:'+hash(command.jobId));
  if(!record||record.kind!=='job'||record.id!==command.jobId)return {status:'missing'};
  let job;try{job=JSON.parse(record.bodyJSON);}catch{fail(503,'Vorgang nicht verfügbar.');}
  if(!job||job.jobId!==command.jobId||job.kt!==record.kt||job.mode!==command.mode||
      job.imported||job.legacySource||job.legacy||job.source==='migration')return {status:'conflict'};
  if(!validOperationDate(job.operationDate)||(strictRevision&&record.revision!==command.revision))return {status:'stale'};
  let identity;
  try{
    if(normalizeKT(job.kt)!==job.kt)return {status:'conflict'};
    identity=datedJobKey(job.kt,job.mode,job.operationDate,job.reference);
  }catch{return {status:'conflict'};}
  const order=own(state.track.records,'order:'+hash(job.kt));
  if(order?.kind!=='order'||order.id!==job.kt||order.kt!==job.kt)return {status:'missing'};
  const alias=own(state.track.dateAliases,hash(identity));
  if(alias&&alias!=='job:'+hash(job.jobId))return {status:'conflict'};
  const c=job.containers?.[command.index];
  // Photos are local. The existing Android UI checks photo completeness before
  // it syncs this completion marker; the service neither expects nor stores files.
  if(!c||(command.mode==='delivery'?!canBookDelivery(job,command.index):!Number.isSafeInteger(c.completedAt)||c.completedAt<job.createdAt))
    return {status:'not-ready'};
  const cartonId=c.cartonId,article=own(state.cartons,cartonId);
  if(typeof cartonId!=='string'||!/^[^.#$/\[\]\p{Cc}\p{Cf}]{1,120}$/u.test(cartonId)||
     !article||article.id!==cartonId||article.kind!=='container'||article.active===false)return {status:'missing'};
  let name,movementId,metadata;
  try{
    [name]=parseSerialNumbers([c.number]);
    if(job.containers.some((item,index)=>index!==command.index&&typeof item?.number==='string'&&item.number.trim()===name&&
       (item.cartonId===cartonId||!item.cartonId&&item.type===c.type)))return {status:'serials'};
    movementId=returnMovementId(job,command.index);
    metadata=createMovementMetadata(article,{reference:job.kt,serialNumbers:[name]});
  }catch{return {status:'serials'};}
  return {job,article,cartonId,number:name,movementId,metadata,type:job.mode==='return'?'in':'out'};
}
export function prepareTrackMovement(state,command,actorUid,user){
  const place=placement(state,command,actorUid,user,true);
  if(place.status)return {status:place.status};
  return {cartonId:place.cartonId,number:place.number,serialOrigins:place.metadata.serialOrigins};
}
function equivalent(move,p){
  return move?.cartonId===p.cartonId&&move.type===p.type&&move.qty===1&&move.reference===p.job.kt&&
    move.serialNumbers?.length===1&&move.serialNumbers[0]===p.number;
}
export function applyTrackMovement(state,{command,actorUid,user,time,scope}){
  const p=placement(state,command,actorUid,user,false);
  if(p.status)return {status:p.status};
  const jobKey=hash(command.jobId),slot=String(command.index);
  const known=own(own(state.track.bookedWarehouseSlots,jobKey),slot);
  if(known){
    if(known.movementId!==p.movementId||!equivalent(known,p))return {status:'conflict'};
    return {status:'duplicate',movementId:known.movementId,stock:known.stockAfter};
  }
  const old=own(state.movements,p.movementId);
  if(old){
    if(!equivalent(old,p))return {status:'conflict'};
    lockSlot(state,p,{jobKey,slot,stockAfter:old.stockAfter});
    return {status:'duplicate',movementId:p.movementId,stock:old.stockAfter};
  }
  if(own(p.article._zsApplied,p.movementId))return {status:'conflict'};
  if(scope?.status)return {status:scope.status};
  if(scope?.cartonId!==p.cartonId||scope.number!==p.number||
     JSON.stringify(scope.serialOrigins)!==JSON.stringify(p.metadata.serialOrigins))return {status:'serials'};
  const live=placement(state,command,actorUid,user,true);
  if(live.status)return {status:live.status};
  let move,updated;
  try{
    move=validateMovement({id:p.movementId,cartonId:p.cartonId,article:p.article.article,
      userId:actorUid,userName:typeof user.name==='string'?user.name:'',ts:time,qty:1,type:p.type,
      reason:p.type==='in'?'Container Track Retoure':'Container Track Lieferung',note:'',...p.metadata});
    updated=applyStockMovement(p.article,move);
  }catch(error){
    if(error?.message==='INSUFFICIENT_STOCK_SERVER')return {status:'insufficient'};
    if(error?.code==='INVALID_CONTAINER_SERIAL')return {status:'serials'};
    fail(400,'Containerbuchung ungültig.');
  }
  const link={jobId:command.jobId,index:command.index,order:p.job.kt,operationDate:p.job.operationDate,stockAfter:updated.stock};
  state.cartons[p.cartonId]={...updated,updatedAt:time};
  state.movements??={};
  state.movements[p.movementId]={...move,...link,syncedAt:time,source:'container-track'};
  lockSlot(state,p,{jobKey,slot,stockAfter:updated.stock});
  return {status:'booked',movementId:p.movementId,stock:updated.stock};
}

function lockSlot(state,p,{jobKey,slot,stockAfter}){
  const jobs=state.track.bookedWarehouseSlots??={}, receipts=jobs[jobKey]??={};
  receipts[slot]={order:p.job.kt,operationDate:p.job.operationDate,stockAfter,movementId:p.movementId,
    cartonId:p.cartonId,type:p.type,qty:1,reference:p.job.kt,serialNumbers:[p.number]};
}
