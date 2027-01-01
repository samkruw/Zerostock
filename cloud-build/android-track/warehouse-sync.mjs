// Shared staging protocol adapter. No Firebase writer or fallback exists here.
export const warehouseStagingEndpoint='https://warehouse-staging.zerostock.invalid/warehouse-staging';
// Production endpoint is not caller-configurable. Only the separate candidate
// transport may select this target; the current host remains staging-only.
export const warehouseProductionEndpoint='https://zerostock-v6-produktiv.blackwhitereligion.workers.dev/warehouse';
const encode=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const error=code=>Object.assign(Error(code),{code});
const fails={'archive-blocked':'WAREHOUSE_ARCHIVE_BLOCKED','opening-conflict':'WAREHOUSE_OPENING_CONFLICT','opening-limit':'WAREHOUSE_OPENING_LIMIT','instruction-exists':'WAREHOUSE_INSTRUCTION_EXISTS','instruction-missing':'WAREHOUSE_INSTRUCTION_MISSING','instruction-conflict':'WAREHOUSE_INSTRUCTION_CONFLICT','instruction-materials':'WAREHOUSE_INSTRUCTION_MATERIALS','article-exists':'WAREHOUSE_ARTICLE_EXISTS','article-conflict':'WAREHOUSE_ARTICLE_CONFLICT',stale:'WAREHOUSE_JOB_STALE','not-ready':'WAREHOUSE_JOB_NOT_READY',missing:'CARTON_NOT_FOUND',conflict:'ID_COLLISION_OR_MOVEMENT_MISMATCH',serials:'INVALID_CONTAINER_SERIAL',insufficient:'INSUFFICIENT_STOCK_SERVER'};
function createFixedWarehouseTransport({getUser,projectId,getDevice,sign,request=fetch},endpoint){
  return async (uid,operation,expectedMovement)=>{
    const actor=()=>{const user=getUser();if(!uid||user?.uid!==uid)throw error('AUTH_ACTOR_MISMATCH');return user;};
    const idToken=await actor().getIdToken();actor();
    const {deviceId:browserId}=await getDevice();actor();
    if(!/^[A-Za-z0-9_-]{43}$/.test(browserId||''))throw error('WAREHOUSE_ACCESS_PENDING');
    const body=JSON.stringify(operation);
    async function send(message,signature){
      actor();
      const r=await request(endpoint,{method:'POST',credentials:'omit',cache:'no-store',
        redirect:'error',signal:AbortSignal.timeout(8000),
        headers:{Authorization:'Bearer '+idToken,'Content-Type':'application/json'},
        body:JSON.stringify({message:JSON.stringify(message),signature})});
      actor();
      if(r.status===401||r.status===403)throw error('WAREHOUSE_ACCESS_PENDING');
      if(r.status===400)throw error('INVALID_WAREHOUSE_MOVEMENT');
      if(!r.ok)throw error('WAREHOUSE_SYNC_RETRY');
      const result=await r.json();actor();return result;
    }
    const c=await send({action:'prepare',browserId,body});
    const bodyHash=encode(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body)));
    if(c.projectId!==projectId||c.uid!==uid||c.browserId!==browserId||c.bodyHash!==bodyHash||
       !/^[A-Za-z0-9_-]{43}$/.test(c.challengeId)||!Number.isSafeInteger(c.expiresAt))throw error('WAREHOUSE_SYNC_RETRY');
    // Reuse the Android Keystore plugin's existing approval-signature domain
    // with a distinct inner domain. This message cannot invoke any approval action.
    const proof=JSON.stringify(['zerostock.warehouse.android.v1',projectId,uid,browserId,c.challengeId,bodyHash,c.expiresAt]);
    const signature=await sign(JSON.stringify(['zerostock.device-approval.v1',projectId,uid,idToken,proof]));
    const result=await send({action:'commit',browserId,body,challengeId:c.challengeId},signature);
    if(fails[result.status])throw error(fails[result.status]);
    if(operation.type==='snapshot'){
      if(result.status!=='snapshot'||!Array.isArray(result.cartons)||result.cartons.length>250||
         !Array.isArray(result.movements)||result.movements.length>200||
         !Array.isArray(result.instructions)||result.instructions.length>250)throw error('WAREHOUSE_SYNC_RETRY');
      return {cartons:result.cartons,movements:result.movements,instructions:result.instructions,...(typeof result.warehouseVersion==='string'?{warehouseVersion:result.warehouseVersion}:{})};
    }
    if(operation.type==='instruction'){
      if(result.status!=='instruction-saved'||result.instructionId!==operation.id||
         !Number.isSafeInteger(result.instructionRevision)||result.instructionRevision<1)throw error('WAREHOUSE_SYNC_RETRY');
      return result;
    }
    if(operation.type==='archive'){
      if(result.status!=='article-archived'||result.articleId!==operation.articleId||
         result.catalogRevision!==operation.expectedRevision+1)throw error('WAREHOUSE_SYNC_RETRY');
      return result;
    }
    if(operation.type==='article'){
      if(result.status!=='article-saved'||result.articleId!==operation.articleId||
         !Number.isSafeInteger(result.catalogRevision)||result.catalogRevision<1)throw error('WAREHOUSE_SYNC_RETRY');
      return result;
    }
    if(!['booked','duplicate'].includes(result.status)||result.movementId!==expectedMovement||
       !Number.isSafeInteger(result.stock)||result.stock<0)throw error('WAREHOUSE_SYNC_RETRY');
    return {serverId:result.movementId,stockAfter:result.stock};
  };
}

export function createAndroidWarehouseTransport(options){
  return createFixedWarehouseTransport(options,warehouseStagingEndpoint);
}

// Candidate only; the native adapter must independently pin package/signer and
// use the protected production Keystore alias. The host does not register it.
export function createProductionAndroidWarehouseTransport({getAuth,getEpoch,native,request=fetch}){
  const projectId='zerostock-v6-produktiv';
  if(typeof getAuth!=='function'||typeof getEpoch!=='function'||typeof native?.publicIdentity!=='function'||typeof native?.sign!=='function')throw Error('Production identity adapter required.');
  return async (uid,operation,expectedMovement)=>{
    const auth=getAuth(),user=auth?.currentUser,epoch=getEpoch();
    const getUser=()=>getAuth()===auth&&auth?.app?.options?.projectId===projectId&&
      auth.currentUser===user&&user?.uid===uid&&Number.isSafeInteger(epoch)&&epoch>=0&&getEpoch()===epoch?user:null;
    const perform=createFixedWarehouseTransport({getUser,projectId,
      getDevice:()=>native.publicIdentity(),sign:payload=>native.sign(payload),request},warehouseProductionEndpoint);
    return perform(uid,operation,expectedMovement);
  };
}

function operationTransport(options){
  if(Object.hasOwn(options,'perform')){if(typeof options.perform!=='function')throw Error('Protected transport required');return options.perform;}
  return createAndroidWarehouseTransport(options);
}

export function androidWarehouseMovementClient(options){
  const perform=operationTransport(options);
  return move=>{
    const operation={type:move.type,articleId:move.cartonId,operationId:move.id,
      qty:move.qty,expectedArticle:move.article,clientTs:move.ts,
      ...(move.articleKind?{articleKind:move.articleKind}:{}),
      ...(move.externalRef?{externalRef:move.externalRef}:{}),
      ...(move.serialNumbers?{serialNumbers:move.serialNumbers,serialOrigins:move.serialOrigins}:{}),
      ...(move.reason?{reason:move.reason}:{}),...(move.note?{note:move.note}:{}),
      ...(move.partner?{partner:move.partner}:{}),...(move.reference?{reference:move.reference}:{})};
    return perform(move.userId,operation,move.id);
  };
}
export function androidTrackWarehouseBookingClient(options){
  const perform=operationTransport(options);
  return async({id,jobId,index,revision,mode},uid)=>{
    try{
      await perform(uid,{type:'track',jobId,index,revision,mode},id);
      return {pending:false};
    }catch(e){
      const messages={WAREHOUSE_JOB_STALE:'Vorgang erneut öffnen und prüfen.',WAREHOUSE_JOB_NOT_READY:'Vorgang zuerst fertig dokumentieren.',
        INVALID_CONTAINER_SERIAL:'Seriennummer oder Lagerstatus prüfen.',CARTON_NOT_FOUND:'Containerartikel oder Auftrag nicht verfügbar.',
        ID_COLLISION_OR_MOVEMENT_MISMATCH:'Buchung gehört bereits zu einem anderen Container.',
        INSUFFICIENT_STOCK_SERVER:'Container ist nicht im Lager.',WAREHOUSE_ACCESS_PENDING:'Gerätefreigabe oder Berechtigung fehlt.'};
      if(messages[e.code])throw Object.assign(Error(messages[e.code]),{code:e.code});
      throw Error('Buchung konnte nicht bestätigt werden. Vorgang erneut öffnen und dieselbe Buchung prüfen.');
    }
  };
}

export function androidWarehouseArticleClient(options){
  const perform=operationTransport(options);
  return async (input,{editing=false,revision=0,uid}={})=>{
    const {id:articleId,article,name,location,kind,warn,min,externalRef}=input;
    try{return await perform(uid,{type:'article',articleId,article,name,location,kind,warn,min,externalRef,
      mode:editing?'edit':'create',...(editing?{expectedRevision:revision}:{})});}
    catch(e){
      const messages={WAREHOUSE_ARTICLE_EXISTS:'Artikel existiert bereits.',WAREHOUSE_ARTICLE_CONFLICT:'Artikel wurde geändert. Bitte neu öffnen.',
        CARTON_NOT_FOUND:'Artikel nicht gefunden.',WAREHOUSE_ACCESS_PENDING:'Nur freigegebene Admin-Geräte können Artikel speichern.',
        INVALID_WAREHOUSE_MOVEMENT:'Bitte Artikeldaten prüfen.'};
      throw Object.assign(Error(messages[e.code]||'Artikel konnte nicht bestätigt werden. Bitte Bestand neu öffnen.'),{code:e.code});
    }
  };
}


export function androidWarehouseSnapshotClient(options){
  const perform=operationTransport(options);
  return uid=>perform(uid,{type:'snapshot'});
}


export function androidWarehouseInstructionClient(options){
  const perform=operationTransport(options);
  return async(input,{editing=false,revision=0,uid}={})=>{
    const {id,name,description,version,active,kind,materials,containerId}=input;
    try{return await perform(uid,{type:'instruction',id,name,description,version,active,kind,materials,containerId,
      mode:editing?'edit':'create',...(editing?{expectedRevision:revision}:{})});}
    catch(e){
      const messages={WAREHOUSE_INSTRUCTION_EXISTS:'Konfiguration existiert bereits.',WAREHOUSE_INSTRUCTION_MISSING:'Konfiguration nicht gefunden.',
        WAREHOUSE_INSTRUCTION_CONFLICT:'Konfiguration wurde geändert. Bitte neu öffnen.',WAREHOUSE_INSTRUCTION_MATERIALS:'Artikel und Mengen prüfen.',
        WAREHOUSE_ACCESS_PENDING:'Nur freigegebene Admin-Geräte können Konfigurationen speichern.',
        INVALID_WAREHOUSE_MOVEMENT:'Bitte Konfigurationsdaten prüfen.'};
      throw Object.assign(Error(messages[e.code]||'Konfiguration konnte nicht bestätigt werden. Bitte neu öffnen.'),{code:e.code});
    }
  };
}


export function androidWarehouseOpeningClient(options){
  const perform=operationTransport(options);
  return async ({articleId,operationId,qty,serialNumbers,note},uid)=>
    perform(uid,{type:'opening',articleId,operationId,qty,...(serialNumbers?{serialNumbers}:{}),...(note?{note}:{})},'opening-'+operationId);
}

export function androidWarehouseArchiveClient(options){
  const perform=operationTransport(options);
  return async({articleId,operationId,expectedRevision},uid)=>perform(uid,{type:'archive',articleId,operationId,expectedRevision});
}
