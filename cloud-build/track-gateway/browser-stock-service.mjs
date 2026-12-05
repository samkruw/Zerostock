import {createHash} from 'node:crypto';
import {authorizeBrowserBooking,issueBookingChallenge,browserEnrollmentKey} from './browser-booking-policy.mjs';
import {fail} from './policy.mjs';

const fingerprint=/^[A-Za-z0-9_-]{43}$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const own=(o,k)=>o&&Object.hasOwn(o,k)?o[k]:undefined;
const bounded=(v,max)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
const snapshot=state=>({article:'TEST-400',name:'Übungsartikel',stock:state.stock});
function parse(body){
  let parsed;
  if(typeof body!=='string'||Buffer.byteLength(body)>768)fail(400,'Ungültige Buchung.');
  try{parsed=JSON.parse(body);}catch{fail(400,'Ungültige Buchung.');}
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))fail(400,'Ungültige Buchung.');
  const {type,qty,operationId}=parsed;
  if(type==='read'&&Object.keys(parsed).length===1)return {type};
  if(Object.keys(parsed).length!==3||!['in','out','shrink'].includes(type)||!bounded(qty,1000)||qty===0||typeof operationId!=='string'||!uuid.test(operationId))
    fail(400,'Ungültige Buchung.');
  return {type,qty,operationId};
}

// Single isolated test article. No code path can address production,
// legacy cartons, or the synced main pilot stock.
export function createBrowserStockService({projectId,verifyIdToken,repository,now=Date.now,operation=parse,
  stateFor=state=>state.browserStock??={stock:0},prepare,apply,platform='browser'}){
  return async({idToken,message,signature})=>{
    let payload;try{payload=JSON.parse(message);}catch{fail(400,'Ungültige Anfrage.');}
    const {action,body,browserId,challengeId}=payload||{};
    if(!['prepare','commit'].includes(action)||typeof browserId!=='string'||!fingerprint.test(browserId))fail(400,'Ungültige Anfrage.');
    const command=operation(body,platform);
    const actorUid=(await verifyIdToken(idToken)).uid;
    return repository.transact(state=>{
      const time=now(),user=own(state.users,actorUid),device=own(state.devices,browserEnrollmentKey(actorUid,browserId));
      if(user?.active!==true||!['admin','employee'].includes(user.role)||device?.active!==true||
         device.platform!==platform||device.uid!==actorUid||device.deviceId!==browserId)fail(403,'Browser nicht freigegeben.');
      const sandbox=stateFor(state), challenges=sandbox.challenges??={};
      for(const [id,row] of Object.entries(challenges))if(row.expiresAt<=time)delete challenges[id];
      if(action==='prepare'){
        const issued=Object.values(challenges);
        if(issued.length>=120||issued.filter(c=>c.uid===actorUid).length>=8)fail(429,'Zu viele offene Anfragen.');
        const challenge=issueBookingChallenge({projectId,actorUid,browserId,body,now:time});
        challenges[challenge.challengeId]={...challenge,platform,...(prepare?{scope:prepare(state,command,actorUid,user)||null}:{})};
        return challenge;
      }
      const checked=authorizeBrowserBooking({state:{users:state.users,devices:state.devices,browserChallenges:challenges},projectId,
        actorUid,body,proof:{browserId,challengeId,signature},now:time,platform,idToken});
      const scope=challenges[checked.challengeId].scope;
      delete challenges[checked.challengeId];
      if(apply)return apply(state,{command,body,actorUid,user,time,scope,platform});
      const movements=sandbox.movements??={};
      if(!bounded(sandbox.stock,1000000))fail(503,'Testbestand nicht verfügbar.');
      if(command.type==='read')return {status:'ok',...snapshot(sandbox)};
      const {operationId,qty,type}=command, existing=own(movements,operationId);
      const digest=createHash('sha256').update(body).digest('base64url');
      if(existing){
        if(existing.uid!==actorUid||existing.digest!==digest)fail(409,'Buchungskennung bereits verwendet.');
        return {status:'duplicate',...snapshot(sandbox)};
      }
      const stock=sandbox.stock+(type==='in'?qty:-qty);
      if(stock<0)return {status:'insufficient',...snapshot(sandbox)};
      if(!bounded(stock,1000000)||Object.keys(movements).length>=500)return {status:'limit',...snapshot(sandbox)};
      sandbox.stock=stock;
      movements[operationId]={uid:actorUid,digest,type,qty,stockAfter:stock,at:time};
      return {status:'booked',...snapshot(sandbox)};
    });
  };
}
