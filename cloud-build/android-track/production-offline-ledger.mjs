// Production candidate only. Native SecureStorage persists unconfirmed movement
// envelopes, not stock snapshots or passwords. A fresh online, signed stock
// response enables a limited in-memory lease; a restart never grants offline read.
import {createProductionTasks} from './production-tasks.mjs';
import {createMovementMetadata,validateMovement,applyStockMovement,articleKind} from '../overrides/src/articles.mjs';
const project='zerostock-v6-produktiv',leaseMs=30*60*1000,maxQueue=100;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const denied=(code='OFFLINE_LEASE_REQUIRED')=>Object.assign(Error(code),{code});
const endCodes=new Set(['INSUFFICIENT_STOCK_SERVER','INVALID_CONTAINER_SERIAL','CARTON_NOT_FOUND','ID_COLLISION_OR_MOVEMENT_MISMATCH','INVALID_WAREHOUSE_MOVEMENT']);
const staff=profile=>profile?.active===true&&profile.approved===true&&['admin','employee'].includes(profile.role);
const clockOK=value=>Number.isSafeInteger(value?.boot)&&value.boot>=0&&Number.isSafeInteger(value.elapsed)&&value.elapsed>=0;
const clone=structuredClone;
export function createProductionOfflineLedger({getAuth,getEpoch,isOnline,isForeground,getLiveProfile,native,storage,readSnapshot,sendMove,now=Date.now}){
  let revision=0,lease,chain=Promise.resolve();
  // Single-file, serialized read/modify/write keeps independent async gestures
  // from overwriting each other's durable intent.
  function serial(work){const task=chain.then(work,work);chain=task.catch(()=>{});return task;}
  function close(){revision++;lease=null;}
  function assertCurrent(s){
    if(getAuth()!==s.auth||s.auth?.currentUser!==s.user||getEpoch()!==s.epoch||s.revision!==revision||!isForeground())throw denied();
  }
  async function scope(uid){
    const auth=getAuth(),user=auth?.currentUser,epoch=getEpoch(),s={auth,user,epoch,uid,revision};
    if(auth?.app?.options?.projectId!==project||typeof uid!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(uid)||user?.uid!==uid||
       !Number.isSafeInteger(epoch)||epoch<0)throw denied();
    assertCurrent(s);const {deviceId}=await native.publicIdentity();assertCurrent(s);
    if(typeof deviceId!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(deviceId))throw denied();
    return {...s,deviceId,key:'zerostock.production.offline.v1.'+project+'.'+uid+'.'+deviceId};
  }
  function live(s){
    assertCurrent(s);const profile=getLiveProfile();
    if(!isOnline()||!staff(profile)||profile.uid!==s.uid)throw denied('WAREHOUSE_ACCESS_PENDING');
    return profile;
  }
  async function load(s){
    const value=await storage.get(s.key);assertCurrent(s);
    if(value==null)return {version:1,uid:s.uid,deviceId:s.deviceId,queue:[],conflicts:[],reviewed:[]};
    if(value.version!==1||value.uid!==s.uid||value.deviceId!==s.deviceId||!Array.isArray(value.queue)||!Array.isArray(value.conflicts)||!Array.isArray(value.reviewed)||
       value.queue.length+value.conflicts.length+value.reviewed.length>maxQueue||JSON.stringify(value).length>400000)throw denied('OFFLINE_STORAGE_INVALID');
    const entries=[...value.queue,...value.conflicts,...value.reviewed];
    if(entries.some(row=>!row||row.move?.userId!==s.uid||!uuid.test(row.move?.id||'')||row.request?.operationId!==row.move.id)||
       new Set(entries.map(row=>row.move.id)).size!==entries.length)throw denied('OFFLINE_STORAGE_INVALID');
    for(const row of entries)try{validateMovement(row.move);}catch{throw denied('OFFLINE_STORAGE_INVALID');}
    return value;
  }
  async function save(s,data){
    assertCurrent(s);
    if(data.queue.length+data.conflicts.length+data.reviewed.length>maxQueue||JSON.stringify(data).length>400000)throw denied('OFFLINE_QUEUE_FULL');
    await storage.set(s.key,data);assertCurrent(s);
  }
  async function usable(s){
    assertCurrent(s);
    const cached=lease;
    let time;try{time=await native.clock();}catch{}assertCurrent(s);
    if(cached!==lease||cached?.key!==s.key||cached?.auth!==s.auth||cached?.user!==s.user||cached?.epoch!==s.epoch)throw denied();
    if(isOnline()){
      if(live(s).role!==cached.profile.role)throw denied();
    }else if(!clockOK(cached.clock)||!clockOK(time)||time.boot!==cached.clock.boot||time.elapsed<cached.clock.elapsed||time.elapsed-cached.clock.elapsed>=leaseMs)throw denied();

    return {...cached,remaining:!isOnline()?leaseMs-(time.elapsed-cached.clock.elapsed):0};
  }
  function checkedSnapshot(snapshot){
    if(!Array.isArray(snapshot?.cartons)||snapshot.cartons.length>250||!Array.isArray(snapshot.instructions)||
       !Array.isArray(snapshot.movements)||JSON.stringify(snapshot).length>524288)throw denied('OFFLINE_SNAPSHOT_INVALID');
    return clone(snapshot);
  }
  function display(snapshot,data,optimistic){
    const view=clone(snapshot);
    if(optimistic){
      for(const {move} of data.queue){
        const index=view.cartons.findIndex(a=>a.id===move.cartonId);
        if(index<0)throw denied('OFFLINE_SNAPSHOT_INVALID');
        view.cartons[index]=applyStockMovement(view.cartons[index],move);
        view.movements.unshift({...move,stockAfter:view.cartons[index].stock,syncStatus:'PENDING'});
      }
    }
    return {...view,pending:data.queue.length,conflicts:data.conflicts.map(row=>({id:row.move.id,cartonId:row.move.cartonId,code:row.code}))};
  }
  function request(input){
    const {operationId,cartonId,type,qty,serialNumbers,reason='',note='',partner='',reference=''}=input||{};
    if(typeof operationId!=='string'||!uuid.test(operationId)||typeof cartonId!=='string'||!cartonId||
       !['in','out','shrink'].includes(type)||!Number.isSafeInteger(qty)||qty<1||qty>1000||
       (serialNumbers!==undefined&&(!Array.isArray(serialNumbers)||serialNumbers.length!==qty||qty>40))||
       [reason,note,partner,reference].some(v=>typeof v!=='string'))throw denied('INVALID_WAREHOUSE_MOVEMENT');
    return {operationId,cartonId,type,qty,reason,note,partner,reference,...(serialNumbers===undefined?{}:{serialNumbers})};
  }
  function refresh(uid){return serial(async()=>{
    // Reconnect must first pass server authorization; do not retain an offline
    // lease when a fresh authenticated read or pending write cannot be verified.
    lease=null;
    const s=await scope(uid);const profile=live(s);
    const data=await load(s);live(s);
    while(data.queue.length&&!data.conflicts.length){
      const row=data.queue[0];live(s);
      let result;
      try{result=await sendMove(row.move);}
      catch(error){
        if(!endCodes.has(error?.code))throw error;
        live(s);data.queue.shift();data.conflicts.push({...row,code:error.code});await save(s,data);break;
      }
      live(s);
      if(result?.serverId!==row.move.id||!Number.isSafeInteger(result.stockAfter)||result.stockAfter<0)throw denied('WAREHOUSE_SYNC_RETRY');
      data.queue.shift();await save(s,data);live(s);
    }
    const snapshot=checkedSnapshot(await readSnapshot(uid));live(s);
    let time;try{time=await native.clock();}catch{}live(s);
    lease={...s,clock:clockOK(time)?time:null,profile:{uid,name:String(profile.name||''),role:profile.role,active:true},snapshot};
    // If a terminal conflict prevented following movements, show only the
    // server-authoritative snapshot; subsequent intents remain quarantined.
    return display(snapshot,data,false);
  });}
  function enqueue(uid,input){return serial(async()=>{
    const s=await scope(uid),cached=await usable(s),data=await load(s);await usable(s);
    const command=request(input),existing=[...data.queue,...data.conflicts,...data.reviewed].find(r=>r.move.id===command.operationId);
    if(existing){
      if(JSON.stringify(existing.request)!==JSON.stringify(command))throw denied('ID_COLLISION_OR_MOVEMENT_MISMATCH');
      if([...data.conflicts,...data.reviewed].some(row=>row.move.id===existing.move.id))throw denied('OFFLINE_CONFLICT_PENDING');
      return {pending:true,id:existing.move.id};
    }
    if(data.conflicts.length)throw denied('OFFLINE_CONFLICT_PENDING');
    const state=display(cached.snapshot,data,true),article=state.cartons.find(a=>a.id===command.cartonId);
    if(!article||article.active===false)throw denied('CARTON_NOT_FOUND');
    if((articleKind(article)==='container')!==(command.serialNumbers!==undefined))throw denied('INVALID_CONTAINER_SERIAL');
    const metadata=createMovementMetadata(article,command);
    const move=validateMovement({id:command.operationId,cartonId:article.id,article:article.article,userId:s.uid,userName:cached.profile.name,
      type:command.type,qty:command.qty,reason:command.reason,note:command.note,ts:now(),...metadata});
    applyStockMovement(article,move); // no local negative or invalid serial lifecycle
    await usable(s);data.queue.push({request:command,move});await save(s,data);
    return {pending:true,id:move.id};
  });}
  function readOffline(uid){return serial(async()=>{
    if(isOnline())throw denied();
    const s=await scope(uid),cached=await usable(s),data=await load(s);await usable(s);
    const snapshot=display(cached.snapshot,data,!data.conflicts.length);
    return {...snapshot,profile:clone(cached.profile),offline:true,expiresInMs:cached.remaining};
  });}
  function review(uid,id){return serial(async()=>{
    if(!uuid.test(id||''))throw denied('OFFLINE_STORAGE_INVALID');
    const s=await scope(uid);live(s);const data=await load(s);live(s);
    const index=data.conflicts.findIndex(row=>row.move.id===id);
    if(index<0)throw denied('OFFLINE_CONFLICT_PENDING');
    // Re-evaluate the actor and device by a signed live read. Never mark an
    // unknown (still pending) outcome resolved; only typed server conflicts.
    await readSnapshot(uid);live(s);lease=null;
    data.reviewed.push({...data.conflicts.splice(index,1)[0],reviewedAt:now()});
    await save(s,data);return {status:'reviewed'};
  });}
  const tasks=createProductionTasks({storage,now,withAccess:(uid,work)=>serial(async()=>{
    const s=await scope(uid);await usable(s);
    return work({uid:s.uid,deviceId:s.deviceId,key:s.key+'.tasks',check:()=>usable(s)});
  })});
  return {refresh,enqueue,readOffline,review,close,...tasks};
}
