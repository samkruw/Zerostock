import {datedJobKey} from './job-date.mjs';

// Photo definitions and initial container shape from samkruw/ContainerTrack ce930e8.
export const DELIVERY_STEPS = [
  {id:"empty", label:"Leerer Innenraum", hint:"Gesamtansicht des leeren Containers.", code:"01"},
  {id:"front", label:"Aussenseite – Front", hint:"Frontseite vollständig aufnehmen.", code:"02"},
  {id:"back", label:"Aussenseite – Rückseite / Türen", hint:"Türen und Rückseite vollständig aufnehmen.", code:"03"},
  {id:"left", label:"Aussenseite – links", hint:"Linke Seitenwand inklusive Ecken.", code:"04"},
  {id:"right", label:"Aussenseite – rechts", hint:"Rechte Seitenwand inklusive Ecken.", code:"05"},
  {id:"filled", label:"Befüllter Innenraum", hint:"Gesamtansicht mit Kühlplatten.", code:"06"}
];
export const RETURN_STEPS = [
  {id:"content", label:"Inhalt bei Return", hint:"Ein Gesamtfoto des Inhalts im zurückgekommenen Container.", code:"01"}
];
export function stepsForMode(mode) {
  return mode === 'return' ? RETURN_STEPS : DELIVERY_STEPS;
}
export function newBlankContainer() { return {number:'',photos:{},completedAt:null}; }
export function startJob(input, jobId, now) {
  const {mode,kt,reference,order,type,additionalWork,quick,count,loggerStoppedAt,operationDate} = input;
  if (!['delivery','return'].includes(mode) || ![kt,reference,order,type].every(v=>typeof v==='string' && v.trim())) {
    throw Error('Bitte Order, Kunde und Containertyp ausfüllen.');
  }
  if (!Number.isSafeInteger(count) || count < 1 || count > 50) throw Error('1 bis 50 Container erfassen.');
  if (mode === 'return' && !loggerStoppedAt) throw Error('Bitte zuerst bestätigen, dass der Logger gestoppt wurde.');
  if(operationDate!==undefined)datedJobKey(kt,mode,operationDate,reference);
  const meta = {order,...(additionalWork?{additionalWork}:{}),...(quick?{quick}:{})};
  return {
    jobId, kt, reference, mode, ...(operationDate ? {operationDate} : {}), containerCount:count, currentIndex:0,
    containers:Array.from({length:count},()=>({...newBlankContainer(),type})),
    createdAt:now, updatedAt:now,
    deliveryMeta:mode==='delivery'?{...meta,zrh:kt,loggerReminderId:null,loggerTimerStartedAt:null,loggerDueAt:null}:{},
    returnMeta:mode==='return'?{...meta,loggerStoppedAt}:{}
  };
}
export function containerComplete(container, steps) {
  return Boolean(container?.number && steps.every(s=>container.photos?.[s.id]));
}
export function containerReadyToAdvance(container,mode){
  const steps=stepsForMode(mode);
  return containerComplete(container,mode==='delivery'?steps.filter(s=>s.id!=='filled'):steps);
}
export function captureAllowed(container, steps, index) {
  if (!container?.number) return false;
  const next = steps.findIndex(s=>!container.photos?.[s.id]);
  const firstMissing = next < 0 ? steps.length : next;
  return index === firstMissing || index === firstMissing - 1;
}
export function galleryEntries(job) {
  return (job.containers || []).flatMap((container, index) =>
    Object.entries(container.photos || {}).filter(([,p])=>p).map(([step, photo], i) =>
      ({container, index, step, photo, ordinal:i+1})));
}
export function mayExport(job) {
  // Legacy captures have their own, sometimes shorter, step lists. Their archive stays exportable.
  if (job.imported || job.legacySource || job.legacy || job.source === 'migration') return true;
  const steps = stepsForMode(job.mode);
  return Boolean(job.containers?.length && job.containers.every(c=>containerComplete(c,steps)));
}
