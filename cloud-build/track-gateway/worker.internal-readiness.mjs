import app from './worker.production.mjs';
import {createWorkerFirebase} from './worker-firebase.mjs';
import {randomUUID} from 'node:crypto';

export function createScheduledReadiness({
  makeFirebase=env=>createWorkerFirebase(env,{production:true}),
  now=Date.now, makeId=()=>randomUUID().replaceAll('-',''),
  log=message=>console.log(message),
}={}){
  return async (event,env,ctx)=>{
    const end=Number(env.ZS_PROBE_END), start=Number(env.ZS_PROBE_START);
    const run=env.ZS_PROBE_RUN;
    const t=now();
    if(env.ZS_ANDROID_ACCESS!=='locked'||event.cron!=='* * * * *'||
      !/^[0-9]{1,24}$/.test(run||'')||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||
      end<=start||end-start>18*60*1000||!(start<=t&&t<end)||
      !(start<=event.scheduledTime&&event.scheduledTime<end))return;
    ctx.waitUntil((async()=>{
      try{
        await makeFirebase(env).internalReadinessProbe('zs_probe_'+makeId());
        log('ZS_FIREBASE_READINESS:'+run+':PASS');
      }catch{
        log('ZS_FIREBASE_READINESS:'+run+':FAIL');
        throw Error('ZeroStock internal readiness failed');
      }
    })());
  };
}

export default {fetch:app.fetch,scheduled:createScheduledReadiness()};
