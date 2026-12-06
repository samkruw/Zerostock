import {fieldProjectId,fieldWarehouseEndpoint} from './warehouse-field.mjs';
// Shared staging protocol adapter. No Firebase writer or fallback exists here.
export const warehouseStagingEndpoint='https://warehouse-staging.zerostock.invalid/warehouse-staging';
const encode=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const error=code=>Object.assign(Error(code),{code});
const fails={stale:'WAREHOUSE_JOB_STALE','not-ready':'WAREHOUSE_JOB_NOT_READY',missing:'CARTON_NOT_FOUND',conflict:'ID_COLLISION_OR_MOVEMENT_MISMATCH',serials:'INVALID_CONTAINER_SERIAL',insufficient:'INSUFFICIENT_STOCK_SERVER'};
export function createAndroidWarehouseTransport({getUser,projectId,getDevice,sign,request=fetch}){
  const endpoint=projectId===fieldProjectId?fieldWarehouseEndpoint:warehouseStagingEndpoint;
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
      return r.json();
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
    if(!['booked','duplicate'].includes(result.status)||result.movementId!==expectedMovement||
       !Number.isSafeInteger(result.stock)||result.stock<0)throw error('WAREHOUSE_SYNC_RETRY');
    return {serverId:result.movementId,stockAfter:result.stock};
  };
}

export function androidWarehouseMovementClient(options){
  const perform=createAndroidWarehouseTransport(options);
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
  const perform=createAndroidWarehouseTransport(options);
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
