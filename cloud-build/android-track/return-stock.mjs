import {containerComplete, RETURN_STEPS} from './workflow.mjs';

const pushAlphabet = '-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz';

export function returnMovementId(job, index) {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(job?.jobId || '') ||
      !Number.isInteger(index) || index < 0 || index >= 50 ||
      !Number.isSafeInteger(job.createdAt) || job.createdAt <= 0 || job.createdAt >= 2 ** 48) {
    throw Error('Ungültiger Retourenvorgang.');
  }
  let ms=job.createdAt, date='';
  for(let i=0;i<8;i++){date=pushAlphabet[ms%64]+date;ms=Math.floor(ms/64);}
  return date+'-ct-'+job.jobId.toLowerCase()+'-'+index;
}

export function returnTarget(cartons, type, cartonId) {
  const eligible=cartons.filter(c=>c.kind==='container' && c.active!==false);
  if(cartonId)return eligible.find(c=>c.id===cartonId)||null;
  const exact=eligible.filter(c=>c.article===type);
  if(exact.length)return exact.length===1?exact[0]:null;
  const named=eligible.filter(c=>c.name===type);
  return named.length===1?named[0]:null;
}

export function canBookReturn(job,index) {
  return job?.mode==='return' && !job.imported && !job.legacySource && !job.legacy &&
    job.source!=='migration' && !!job.containers?.[index]?.completedAt &&
    containerComplete(job.containers[index],RETURN_STEPS);
}

export function matchesReturnMovement(move,spec) {
  return move?.cartonId===spec.cartonId && move.type==='in' && move.qty===1 &&
    move.reference===spec.kt && move.serialNumbers?.length===1 && move.serialNumbers[0]===spec.number;
}

export function canBookDelivery(job,index){
  const c=job?.containers?.[index];
  return job?.mode==='delivery' && !job.imported && !job.legacySource && !job.legacy &&
    job.source!=='migration' && typeof c?.number==='string' && c.number.trim().length>0;
}
export function matchesDeliveryMovement(move,spec){
  return move?.cartonId===spec.cartonId && move.type==='out' && move.qty===1 &&
    move.reference===spec.kt && move.serialNumbers?.length===1 && move.serialNumbers[0]===spec.number;
}
