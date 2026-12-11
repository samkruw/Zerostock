import assert from 'node:assert/strict';
import test from 'node:test';
import wrapper,{createScheduledReadiness} from './worker.internal-readiness.mjs';
import original from './worker.production.mjs';

const t=1800000000000;
const env={ZS_ANDROID_ACCESS:'locked',ZS_PROBE_START:String(t-1000),ZS_PROBE_END:String(t+1000),ZS_PROBE_RUN:'7'};
const event={cron:'* * * * *',scheduledTime:t};
const key='0'.repeat(32);
test('scheduled entry is separate from all HTTP handling and is time-bounded',async()=>{
  assert.equal(wrapper.fetch,original.fetch);
  const logs=[], calls=[], waits=[];
  const ctx={waitUntil:p=>waits.push(p)};
  const run=createScheduledReadiness({now:()=>t,makeId:()=>key,
    log:s=>logs.push(s),makeFirebase:()=>({internalReadinessProbe:async k=>calls.push(k)})});
  for (const bad of [{ZS_ANDROID_ACCESS:'enabled'},{ZS_PROBE_START:String(t+1)},
    {ZS_PROBE_END:String(t-1)},{ZS_PROBE_RUN:'bad'}])
    await run(event,{...env,...bad},ctx);
  await run({...event,scheduledTime:t-2000},env,ctx);
  assert.deepEqual(calls,[]);
  await run(event,env,ctx);
  await Promise.all(waits);
  assert.deepEqual(calls,['zs_probe_'+key]);
  assert.deepEqual(logs,['ZS_FIREBASE_READINESS:7:PASS']);
});
test('errors sent to the platform contain no upstream details',async()=>{
  const logs=[], waits=[];
  const run=createScheduledReadiness({now:()=>t,makeId:()=>key,log:s=>logs.push(s),
    makeFirebase:()=>({internalReadinessProbe:async()=>{throw Error('upstream sensitive body');}})});
  await run(event,env,{waitUntil:p=>waits.push(p)});
  await assert.rejects(waits[0],/^Error: ZeroStock internal readiness failed$/);
  assert.deepEqual(logs,['ZS_FIREBASE_READINESS:7:FAIL']);
});
