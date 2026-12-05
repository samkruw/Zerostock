import {trackCommand,prepareTrackMovement,applyTrackMovement} from './track-warehouse-movement.mjs';
import {createHash} from 'node:crypto';
import {articleKind,applyStockMovement,createMovementMetadata,parseSerialNumbers,sameMovementIdentity,validateMovement} from '../overrides/src/articles.mjs';
import {createBrowserStockService} from './browser-stock-service.mjs';
import {fail} from './policy.mjs';

const uidKey=/^[^.#$/\[\]\p{Cc}\p{Cf}]{1,120}$/u;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const own=(obj,key)=>obj&&Object.hasOwn(obj,key)?obj[key]:undefined;
const strictText=(v,max)=>typeof v==='string'&&v.length<=max&&!/[\p{Cc}\p{Cf}]/u.test(v);
const noteText=(v,max)=>typeof v==='string'&&v.length<=max&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\p{Cf}]/u.test(v);
const cartonKey=v=>typeof v==='string'&&uidKey.test(v)&&!['__proto__','prototype','constructor'].includes(v);
function parse(body,platform){
  let value;
  if(typeof body!=='string'||Buffer.byteLength(body)>4096)fail(400,'Ungültige Lagerbuchung.');
  try{value=JSON.parse(body);}catch{fail(400,'Ungültige Lagerbuchung.');}
  if(!value||typeof value!=='object'||Array.isArray(value))fail(400,'Ungültige Lagerbuchung.');
  const {type,articleId,operationId,qty,serialNumbers,reason,note,partner,reference,serialOrigins,expectedArticle,clientTs,externalRef,articleKind:expectedKind}=value;
  const native=platform==='android';
  if(native&&type==='track')return trackCommand(value);
  if(!native&&type==='list'&&Object.keys(value).length===1)return {type};
  const fields=['type','articleId','operationId','qty','serialNumbers','reason','note','partner','reference'];
  if(native)fields.push('serialOrigins','expectedArticle','clientTs','articleKind','externalRef');
  if(Object.keys(value).some(k=>!fields.includes(k))||
      !['in','out','shrink'].includes(type)||!cartonKey(articleId)||typeof operationId!=='string'||!(uuid.test(operationId)||native&&/^zs-[0-9]{1,16}-[0-9a-f]{1,20}$/.test(operationId))||
      !Number.isSafeInteger(qty)||qty<1||qty>1000||
      ![[reason,500],[partner,120],[reference,200]].every(([v,n])=>v===undefined||strictText(v,n))||!(note===undefined||noteText(note,1000)))fail(400,'Ungültige Lagerbuchung.');
  if(serialNumbers!==undefined&&(!Array.isArray(serialNumbers)||serialNumbers.length>40||serialNumbers.length!==qty))
    fail(400,'Seriennummern passen nicht zur Menge.');
  if(native&&(!strictText(expectedArticle,120)||!expectedArticle||!['container','carton','plate',undefined].includes(expectedKind)||
     ![undefined,''].includes(externalRef)&&!strictText(externalRef,120)||!Number.isSafeInteger(clientTs)||clientTs<1||
     (serialNumbers!==undefined&&(!Array.isArray(serialOrigins)||serialOrigins.length!==qty||serialOrigins.some(v=>!strictText(v,200)||!v)))||
     (serialNumbers===undefined&&serialOrigins!==undefined)))fail(400,'Offline-Buchung unvollständig.');
  return {type,articleId,operationId,qty,serialNumbers,reason,note,partner,reference,serialOrigins,expectedArticle,clientTs,externalRef,expectedKind};
}
function articleView(id,a){
  return {id,article:a.article,name:a.name,kind:articleKind(a),stock:a.stock};
}
function usable(id,a){
  return cartonKey(id)&&a?.id===id&&a.active!==false&&strictText(a.article,120)&&a.article.length>0&&articleKind(a)!=='unknown'&&
    strictText(a.name,200)&&Number.isSafeInteger(a.stock)&&a.stock>=0;
}
function prepare(state,command,actorUid,user){
  if(command.type==='track')return prepareTrackMovement(state,command,actorUid,user);
  if(command.type==='list'||!Array.isArray(command.serialNumbers))return null;
  const a=own(state.cartons,command.articleId);
  if(!usable(command.articleId,a)||articleKind(a)!=='container')return null;
  try{return createMovementMetadata(a,{serialNumbers:command.serialNumbers}).serialOrigins;}
  catch{return null;}
}
function apply(state,{command,body,actorUid,user,time,scope,platform}){
  if(command.type==='track')return applyTrackMovement(state,{command,actorUid,user,time,scope});
  if(command.type==='list'){
    const articles=Object.entries(state.cartons||{}).filter(([id,a])=>usable(id,a)).map(([id,a])=>articleView(id,a));
    if(articles.length>250)fail(503,'Staging-Artikelgrenze erreicht.');
    return {status:'ok',articles};
  }
  const {articleId,operationId,type,qty,serialNumbers,reason,note,partner,reference}=command;
  const digest=createHash('sha256').update(body).digest('base64url');
  const native=platform==='android', movementId=native?operationId:'web-'+operationId,prev=own(state.movements,movementId);
  if(prev){
    const sameLegacy=native&&prev.browserDigest===undefined&&prev.article===command.expectedArticle&&
      (prev.clientTs??prev.ts)===command.clientTs&&(prev.note||'')===(note||'')&&(prev.reason||'')===(reason||'')&&
      sameMovementIdentity(prev,{userId:actorUid,cartonId:articleId,type,qty,serialNumbers,serialOrigins:command.serialOrigins,
        articleKind:command.expectedKind,externalRef:command.externalRef,partner,reference});
    if(prev.userId!==actorUid||!sameLegacy&&prev.browserDigest!==digest)return {status:'conflict'};
    return {status:'duplicate',movementId,stock:prev.stockAfter};
  }
  const article=own(state.cartons,articleId);
  if(!usable(articleId,article))return {status:'missing'};
  // Old clients applied stock and wrote the journal in separate requests.
  // An orphan marker is ambiguous: preserve it and never debit again.
  if(native&&own(article._zsApplied,movementId))return {status:'conflict'};
  const kind=articleKind(article);
  if(native&&(command.expectedArticle!==article.article||(command.expectedKind&&command.expectedKind!==kind)||
     (command.externalRef||'')!==(article.externalRef||'')))return {status:'conflict'};
  if((kind==='container')!==(serialNumbers!==undefined))return {status:'serials'};
  let updated,move;
  try{
    const numbers=serialNumbers===undefined?undefined:parseSerialNumbers(serialNumbers);
    const metadata=createMovementMetadata(article,{serialNumbers:numbers,partner,reference});
    if(kind==='container'&&(!Array.isArray(scope)||JSON.stringify(scope)!==JSON.stringify(metadata.serialOrigins)||
       native&&JSON.stringify(command.serialOrigins)!==JSON.stringify(metadata.serialOrigins)))return {status:'serials'};
    move=validateMovement({id:movementId,cartonId:articleId,article:article.article,userId:actorUid,
      userName:strictText(user.name,120)?user.name:'',type,qty,reason:reason||'',note:note||'',ts:time,...(native?{clientTs:command.clientTs}:{}),...metadata});
    updated=applyStockMovement(article,move);
  }catch(error){
    if(error?.message==='INSUFFICIENT_STOCK_SERVER')return {status:'insufficient'};
    if(error?.code==='INVALID_CONTAINER_SERIAL')return {status:'serials'};
    fail(400,'Ungültiger Artikel oder ungültige Buchung.');
  }
  state.cartons[articleId]={...updated,updatedAt:time};
  if(native){
    state.cartons[articleId]._zsApplied={...updated._zsApplied,[movementId]:{stockAfter:updated.stock,appliedAt:time,userId:actorUid}};
  }
  state.movements??={};
  state.movements[movementId]={...move,stockAfter:updated.stock,syncedAt:time,browserDigest:digest};
  return {status:'booked',movementId,stock:updated.stock};
}
export function createStagedWarehouseService(options){
  return createBrowserStockService({...options,operation:parse,stateFor:state=>state.warehouse??={},prepare,apply});
}
