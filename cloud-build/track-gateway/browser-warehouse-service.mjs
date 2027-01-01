import {trackCommand,prepareTrackMovement,applyTrackMovement} from './track-warehouse-movement.mjs';
import {createHash,randomUUID} from 'node:crypto';
import {articleKind,configurationMaterials,applyStockMovement,createMovementMetadata,parseSerialNumbers,sameMovementIdentity,validateArticle,validateMovement} from '../overrides/src/articles.mjs';
import {createBrowserStockService} from './browser-stock-service.mjs';
import {fail} from './policy.mjs';

const uidKey=/^[^.#$/\[\]\p{Cc}\p{Cf}]{1,120}$/u;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const own=(obj,key)=>obj&&Object.hasOwn(obj,key)?obj[key]:undefined;
const strictText=(v,max)=>typeof v==='string'&&v.length<=max&&!/[\p{Cc}\p{Cf}]/u.test(v);
const noteText=(v,max)=>typeof v==='string'&&v.length<=max&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\p{Cf}]/u.test(v);
const cartonKey=v=>typeof v==='string'&&uidKey.test(v)&&!['__proto__','prototype','constructor'].includes(v);
// A physical label can contain 120 UTF-16 code units. Its UTF-8 hex key can
// be longer than an article ID; do not drop valid units from the projection.
const containerUnitKey=v=>typeof v==='string'&&/^s(?:[a-f0-9]{2}){1,360}$/.test(v);
function parse(body,platform,allowBrowserSnapshot=false,allowBrowserCatalog=false){
  let value;
  if(typeof body!=='string'||Buffer.byteLength(body)>4096)fail(400,'Ungültige Lagerbuchung.');
  try{value=JSON.parse(body);}catch{fail(400,'Ungültige Lagerbuchung.');}
  if(!value||typeof value!=='object'||Array.isArray(value))fail(400,'Ungültige Lagerbuchung.');
  const {type,articleId,operationId,qty,serialNumbers,reason,note,partner,reference,serialOrigins,expectedArticle,clientTs,externalRef,articleKind:expectedKind}=value;
  const native=platform==='android',catalog=native||allowBrowserCatalog;
  if((native||allowBrowserSnapshot)&&type==='snapshot'&&Object.keys(value).length===1)return {type};
  if(catalog&&type==='archive'){
    const {expectedRevision}=value;
    if(Object.keys(value).length!==4||!Object.keys(value).every(k=>['type','articleId','operationId','expectedRevision'].includes(k))||
       !cartonKey(articleId)||typeof operationId!=='string'||!uuid.test(operationId)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)
      fail(400,'Ungültige Archivierung.');
    return {type,articleId,operationId,expectedRevision};
  }
  if(catalog&&type==='instruction'){
    const {id,mode,name,description,version,active,kind,materials,containerId,expectedRevision}=value;
    const fields=['type','id','mode','name','description','version','active','kind','materials','containerId','expectedRevision'];
    if(Object.keys(value).some(k=>!fields.includes(k))||!cartonKey(id)||!['create','edit'].includes(mode)||
       !strictText(name,200)||!name.trim()||name!==name.trim()||!noteText(description,1000)||
       !strictText(version,80)||!version.trim()||typeof active!=='boolean'||!['packing','container'].includes(kind)||
       (kind==='container'?!cartonKey(containerId):containerId!==undefined)||
       (mode==='create'?(expectedRevision!==undefined||id!==name.replace(/[.#$/\[\]]/g,'_')):!Number.isSafeInteger(expectedRevision)||expectedRevision<0)||
       !Array.isArray(materials)||!materials.length||materials.length>100||
       materials.some(m=>!m||typeof m!=='object'||Object.keys(m).length!==2||!cartonKey(m.cartonId)||!Number.isSafeInteger(m.qty)||m.qty<1)||
       new Set(materials.map(m=>m.cartonId)).size!==materials.length)fail(400,'Ungültige Konfiguration.');
    return {type,mode,expectedRevision,data:{id,name,description,version,active,kind,materials,
      ...(kind==='container'?{containerId}:{})}};
  }
  if(catalog&&type==='article'){
    const fields=['type','articleId','mode','article','name','location','kind','warn','min','externalRef','expectedRevision'];
    if(Object.keys(value).some(k=>!fields.includes(k))||!cartonKey(articleId)||!['create','edit'].includes(value.mode)||!['carton','plate','container'].includes(value.kind)||
       !strictText(value.article,120)||!strictText(value.name,200)||!strictText(value.location,120)||
       !strictText(value.externalRef,120)||!Number.isSafeInteger(value.warn)||!Number.isSafeInteger(value.min)||
       (value.mode==='create'?value.expectedRevision!==undefined:!Number.isSafeInteger(value.expectedRevision)||value.expectedRevision<0))
      fail(400,'Ungültige Artikeldaten.');
    const {mode,expectedRevision}=value;
    let data;
    try{data=validateArticle({id:articleId,article:value.article,name:value.name,location:value.location,
      kind:value.kind,stock:0,warn:value.warn,min:value.min,externalRef:value.externalRef});}
    catch{fail(400,'Ungültige Artikeldaten.');}
    if(mode==='create'&&data.article.replace(/[.#$/\[\]]/g,'_')!==articleId)fail(400,'Artikelkennung stimmt nicht.');
    delete data.stock;
    return {type,mode,expectedRevision,data};
  }
  if(native&&type==='opening'){
    if(Object.keys(value).some(key=>!['type','articleId','operationId','qty','serialNumbers','note'].includes(key))||
       !cartonKey(articleId)||typeof operationId!=='string'||!uuid.test(operationId)||
       !Number.isSafeInteger(qty)||qty<1||qty>1000||!(note===undefined||noteText(note,500))||
       (serialNumbers!==undefined&&(!Array.isArray(serialNumbers)||serialNumbers.length!==qty||qty>40||
        serialNumbers.some(number=>!strictText(number,120)||!number||number!==number.trim())||
        new Set(serialNumbers).size!==qty)))fail(400,'Ungültige Erstaufnahme.');
    return {type,articleId,operationId,qty,serialNumbers,note};
  }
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
  if(['archive','article','instruction','opening'].includes(command.type)&&user.role!=='admin')fail(403,'Nur freigegebene Admin-Geräte.');
  if(command.type==='track')return prepareTrackMovement(state,command,actorUid,user);
  if(command.type==='list'||command.type==='opening'||!Array.isArray(command.serialNumbers))return null;
  const a=own(state.cartons,command.articleId);
  if(!usable(command.articleId,a)||articleKind(a)!=='container')return null;
  try{return createMovementMetadata(a,{serialNumbers:command.serialNumbers}).serialOrigins;}
  catch{return null;}
}
const pick=(record,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(record,k)).map(k=>[k,record[k]]));
function androidSnapshot(state){
  const rows=(obj,max,keyCheck=cartonKey)=>Object.entries(obj||{}).filter(([id,row])=>keyCheck(id)&&row&&typeof row==='object'&&!Array.isArray(row)).slice(0,max);
  const articles=rows(state.cartons,251).filter(([id,a])=>usable(id,a));
  if(articles.length>250||Object.keys(state.cartons||{}).length>250||Object.keys(state.instructions||{}).length>250)
    fail(503,'Lagerübersicht überschreitet die Vorschaugrenze.');
  const cartons=articles.map(([id,a])=>{
    const selected={...articleView(id,a),...pick(a,['location','min','warn','externalRef','active','catalogRevision','serialStock'])};
    if(a.kind==='container'&&a.containerUnits){
      selected.containerUnits=Object.fromEntries(rows(a.containerUnits,2001,containerUnitKey).map(([id,u])=>[id,pick(u,['number','status','updatedAt','moveId','partner','reference'])]));
      if(Object.keys(a.containerUnits).length>2000)fail(503,'Artikel hat zu viele Container für die Vorschau.');
    }
    return selected;
  });
  const movements=rows(state.movements,Number.MAX_SAFE_INTEGER).sort(([a,first],[b,second])=>(second.ts||0)-(first.ts||0)||a.localeCompare(b))
    .slice(0,200).map(([id,row])=>({...pick(row,['ts','userName','cartonId','article','articleKind','type','qty','stockAfter','reason','note',
      'serialNumbers','externalRef','partner','reference','movementSource']),id}));
  const instructions=rows(state.instructions,250).map(([id,row])=>({id,...pick(row,['name','description','version','active','kind','containerId','instructionRevision']),
    materials:Array.isArray(row.materials)?row.materials.slice(0,100).filter(m=>m&&typeof m==='object').map(m=>pick(m,['cartonId','qty'])):[]}));
  const result={status:'snapshot',cartons,movements,instructions,...(state.warehouseVersion?{warehouseVersion:state.warehouseVersion}:{})};
  if(Buffer.byteLength(JSON.stringify(result))>524288)fail(503,'Lagerübersicht zu gross für die Vorschau.');
  return result;
}
function apply(state,{command,body,actorUid,user,time,scope,platform}){
  if(command.type==='snapshot')return androidSnapshot(state);
  if(command.type==='archive'){
    if(user.role!=='admin')fail(403,'Nur Admins können Artikel archivieren.');
    const {articleId,operationId,expectedRevision}=command,article=own(state.cartons,articleId);
    const revision=article?.catalogRevision??0;
    if(article?.active===false&&article.archive?.operationId===operationId&&article.archive?.actorUid===actorUid&&
       article.archive?.previousRevision===expectedRevision&&revision===expectedRevision+1)
      return {status:'article-archived',articleId,catalogRevision:revision};
    if(!usable(articleId,article))return {status:'missing'};
    if(!Number.isSafeInteger(revision+1)||revision<0||revision!==expectedRevision)return {status:'article-conflict'};
    if(article.stock!==0||Object.keys(article.containerUnits||{}).length||article.serialStock>0||
       Object.values(state.instructions||{}).some(i=>i?.containerId===articleId||!Array.isArray(i?.materials)||i.materials.some(m=>m?.cartonId===articleId))||
       Object.keys(article._zsApplied||{}).some(id=>own(state.movements,id)?.cartonId!==articleId))return {status:'archive-blocked'};
    // Retain zero-stock containers needed by a planned/unfinished Track job.
    if(articleKind(article)==='container'){
      for(const record of Object.values(state.track?.records||{})){
        if(record?.kind!=='job')continue;
        let job;try{job=JSON.parse(record.bodyJSON);}catch{return {status:'archive-blocked'};}
        if(!Array.isArray(job?.containers)||job.containers.some(c=>c?.cartonId===articleId||(!c?.cartonId&&c?.type===article.article)))
          return {status:'archive-blocked'};
      }
    }
    state.cartons[articleId]={...article,active:false,catalogRevision:revision+1,updatedAt:time,
      archive:{operationId,actorUid,previousRevision:revision,at:time}};
    return {status:'article-archived',articleId,catalogRevision:revision+1};
  }
  if(command.type==='instruction'){
    if(user.role!=='admin')fail(403,'Nur Admins können Konfigurationen verwalten.');
    const {mode,data,expectedRevision}=command;
    const {id,kind,containerId,materials}=data,previous=own(state.instructions,id);
    if(mode==='create'&&previous)return {status:'instruction-exists'};
    if(mode==='edit'&&!previous)return {status:'instruction-missing'};
    const revision=previous?.instructionRevision??0;
    if(!Number.isSafeInteger(revision+1)||revision<0)fail(503,'Konfigurationsrevision ungültig.');
    if(mode==='edit'&&(revision!==expectedRevision||(previous.kind||'packing')!==kind))return {status:'instruction-conflict'};
    if(materials.some(m=>!usable(m.cartonId,own(state.cartons,m.cartonId))))return {status:'instruction-materials'};
    if(kind==='container'){
      if(!materials.some(m=>m.cartonId===containerId&&m.qty===1))return {status:'instruction-materials'};
      try{data.materials=configurationMaterials(containerId,materials.filter(m=>m.cartonId!==containerId),
        materials.map(m=>own(state.cartons,m.cartonId)));}
      catch{return {status:'instruction-materials'};}
    }
    state.instructions??={};
    if(!previous&&Object.keys(state.instructions).length>=250)fail(503,'Konfigurationsgrenze erreicht.');
    state.instructions[id]={...(previous||{}),...data,instructionRevision:revision+1,updatedAt:time};
    return {status:'instruction-saved',instructionId:id,instructionRevision:revision+1};
  }
  if(command.type==='article'){
    if(user.role!=='admin')fail(403,'Nur Admins können Artikel verwalten.');
    const {mode,data,expectedRevision}=command,id=data.id,previous=own(state.cartons,id);
    if(mode==='create'&&previous)return {status:'article-exists'};
    if(mode==='edit'&&!usable(id,previous))return {status:'missing'};
    const revision=previous?.catalogRevision??0;
    if(mode==='edit'&&(revision!==expectedRevision||data.article!==previous.article||data.kind!==articleKind(previous)))
      return {status:'article-conflict'};
    if(!Number.isSafeInteger(revision+1)||revision<0)fail(503,'Artikelrevision ungültig.');
    state.cartons??={};
    state.cartons[id]={...(previous||{stock:0,active:true}),...data,catalogRevision:revision+1,updatedAt:time};
    return {status:'article-saved',articleId:id,catalogRevision:revision+1};
  }
  if(command.type==='opening')return openingStock(state,{command,body,actorUid,user,time});
  if(command.type==='track')return applyTrackMovement(state,{command,actorUid,user,time,scope});
  if(command.type==='list'){
    const articles=Object.entries(state.cartons||{}).filter(([id,a])=>usable(id,a)).map(([id,a])=>articleView(id,a));
    if(articles.length>250)fail(503,'Staging-Artikelgrenze erreicht.');
    return {status:'ok',articles,...(state.warehouseVersion?{warehouseVersion:state.warehouseVersion}:{})};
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
function openingStock(state,{command,body,actorUid,user,time}){
  if(user.role!=='admin')fail(403,'Nur freigegebene Admin-Geräte können die Erstaufnahme buchen.');
  const {articleId,operationId,qty,serialNumbers,note}=command;
  const movementId='opening-'+operationId,digest=createHash('sha256').update(body).digest('base64url');
  const existing=own(state.movements,movementId);
  if(existing)return existing.movementSource==='opening'&&existing.userId===actorUid&&existing.browserDigest===digest
    ?{status:'duplicate',movementId,stock:existing.stockAfter}:{status:'conflict'};
  const article=own(state.cartons,articleId);
  if(!usable(articleId,article))return {status:'missing'};
  const serialised=articleKind(article)==='container';
  if(serialised!==(serialNumbers!==undefined))return {status:'serials'};
  const prior=Object.values(state.movements||{}).filter(m=>m?.cartonId===articleId);
  const opened=article.openingStockCount??0;
  if(!Number.isSafeInteger(opened)||opened<0||article.stock!==opened||
     prior.some(m=>m.movementSource!=='opening'||m.type!=='in'||!Number.isSafeInteger(m.qty)||m.qty<1)||
     prior.reduce((sum,m)=>sum+m.qty,0)!==opened||(!serialised&&prior.length)||
     (serialised&&(Object.keys(article.containerUnits||{}).length!==opened||
        Object.values(article.containerUnits||{}).some(u=>u?.status!=='in'))))return {status:'opening-conflict'};
  let move,updated;
  try{
    const metadata=createMovementMetadata(article,{serialNumbers});
    if(metadata.serialOrigins?.some(value=>value!=='new'))return {status:'serials'};
    move=validateMovement({id:movementId,cartonId:articleId,article:article.article,userId:actorUid,
      userName:strictText(user.name,120)?user.name:'',type:'in',movementSource:'opening',qty,
      reason:'Erstaufnahme',note:note||'',ts:time,...metadata});
    updated=applyStockMovement(article,move);
  }catch(error){
    if(error?.code==='INVALID_CONTAINER_SERIAL')return {status:'serials'};
    fail(400,'Ungültige Erstaufnahme.');
  }
  if(serialised&&updated.stock>2000)return {status:'opening-limit'};
  state.cartons[articleId]={...updated,openingStockCount:updated.stock,updatedAt:time};
  state.movements??={};
  state.movements[movementId]={...move,stockAfter:updated.stock,syncedAt:time,browserDigest:digest};
  return {status:'booked',movementId,stock:updated.stock};
}

export function createStagedWarehouseService(options){
  return createBrowserStockService({...options,operation:(body,platform)=>parse(body,platform,options.allowBrowserSnapshot===true&&platform==='browser',options.allowBrowserCatalog===true&&platform==='browser'),stateFor:state=>state.warehouse??={},prepare,apply:(state,args)=>{
    const archiveActive=args.command.type==='archive'&&own(state.cartons,args.command.articleId)?.active!==false;
    const value=apply(state,args);
    if(state.warehouseVersion&&(['booked','article-saved','instruction-saved'].includes(value.status)||archiveActive&&value.status==='article-archived'))
      state.warehouseVersion=randomUUID();
    return value;
  }});
}
