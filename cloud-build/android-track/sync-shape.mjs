import {stableJSON} from './model.mjs';

function pick(value, keys){
  return Object.fromEntries(keys.filter(key=>Object.hasOwn(value??{},key)).map(key=>[key,value[key]]));
}

export function sharedTrackJob(job){
  const shared=pick(job,['jobId','kt','reference','mode','operationDate','containerCount','createdAt','updatedAt','lastDateCorrection',
    'imported','legacy','legacySource','source','migrationState']);
  for(const key of ['deliveryMeta','returnMeta'])if(job[key])shared[key]=pick(job[key],['order','zrh']);
  shared.containers=(job.containers||[]).map(c=>pick(c,['number','type','cartonId','completedAt']));
  return shared;
}

export function sameSharedTrackJob(a,b){
  const before=sharedTrackJob(a),after=sharedTrackJob(b);
  delete before.updatedAt;delete after.updatedAt;
  return stableJSON(before)===stableJSON(after);
}

// Only the original device's files and notes remain attached. Do not copy metadata
// from old server records or attach a photo to a different container at the same index.
export function withLocalTrackDetails(remote,local,uid){
  const next=sharedTrackJob(remote);
  if(!local)return next;
  const prefix='container-track/'+encodeURIComponent(uid).replaceAll('.','%2E')+'/photos/';
  function isLocal(photo){
    const file=photo?.blob?.path?photo.blob:photo;
    return typeof file?.path==='string' && file.path.startsWith(prefix) &&
      /^[a-f0-9]{64}\.jpg$/.test(file.path.slice(prefix.length));
  }
  for(const key of ['deliveryMeta','returnMeta'])if(local[key]||next[key]){
    next[key]={...pick(local[key],['additionalWork','quick','loggerStoppedAt','loggerReminderId','loggerTimerStartedAt','loggerDueAt']),...next[key]};
  }
  for(const [index,c] of next.containers.entries()){
    const prior=local.containers?.[index];
    if(!prior||prior.number!==c.number||prior.type!==c.type||
        (prior.cartonId&&c.cartonId&&prior.cartonId!==c.cartonId))continue;
    const photos=Object.fromEntries(Object.entries(prior.photos||{}).filter(([,p])=>isLocal(p)));
    if(Object.keys(photos).length)c.photos=photos;
  }
  return {...next,...pick(local,['currentIndex','migrationFingerprint'])};
}
