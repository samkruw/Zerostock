// Legacy KT keys are stable; other order references do not receive a KT prefix.
export const isLegacyOrder=value=>typeof value==='string'&&/^KT[0-9]{1,60}$/.test(value);
export function normalizeKT(value) {
  if(typeof value!=='string'||/[\p{Cc}\p{Cf}]/u.test(value))throw Error('Bitte eine gültige Order eingeben.');
  const text=value.trim().normalize('NFC').replace(/ +/g,' ').toUpperCase().normalize('NFC');
  const legacy=/^(?:KT[ -]*)?([0-9]{1,60})$/.exec(text);
  if(legacy)return 'KT'+legacy[1];
  if(text.length<1||text.length>80||!/[\p{L}\p{N}]/u.test(text)||!/^[\p{L}\p{M}\p{N} ._\/-]+$/u.test(text))
    throw Error('Order: bis zu 80 Zeichen. Buchstaben, Zahlen, Leerzeichen, Punkt, Bindestrich, Unterstrich oder / verwenden.');
  return text;
}
export const canNormalizeOrder=value=>{try{normalizeKT(value);return true;}catch{return false;}};

export function matchesKT(reference, kt) {
  try { return normalizeKT(reference) === normalizeKT(kt); }
  catch { return false; }
}

export function warehouseLinks(kt, {movements = [], cartons = []}, jobs = []) {
  const related = movements.filter(move => matchesKT(move.reference, kt));
  const movedArticles = new Set(related.map(move => move.cartonId));
  const linkedUnits=new Map();
  const link=(id,number)=>{
    if(!id || typeof number!=='string' || !number)return;
    if(!linkedUnits.has(id))linkedUnits.set(id,new Set());
    linkedUnits.get(id).add(number);
  };
  for(const job of jobs){
    if(!matchesKT(job.kt,kt))continue;
    for(const c of job.containers || [])link(c.cartonId,c.number);
  }
  for(const move of related)for(const number of move.serialNumbers || [])link(move.cartonId,number);
  const units = [];
  for (const carton of cartons) {
    for (const unit of Object.values(carton.containerUnits || {})) {
      if (matchesKT(unit.reference, kt) || linkedUnits.get(carton.id)?.has(unit.number)) {
        units.push({...unit, cartonId: carton.id, article: carton.article, type: carton.name});
        movedArticles.add(carton.id);
      }
    }
  }
  return {movements: related, articles: cartons.filter(c => movedArticles.has(c.id)), units};
}

// Suggestions come only from the exact KT in ZeroStock, not from another
// article that happens to reuse a physical label or from existing Track jobs.
export function suggestWarehouseContainers(kt, {movements = [], cartons = []}) {
  const moved = new Map();
  for (const move of movements) {
    if (!matchesKT(move.reference, kt) || !Array.isArray(move.serialNumbers)) continue;
    if (!moved.has(move.cartonId)) moved.set(move.cartonId, new Set());
    for (const number of move.serialNumbers) moved.get(move.cartonId).add(number);
  }
  const choices = new Map();
  for (const article of cartons) {
    const type = article.name || article.article;
    if (!article.id || !type) continue;
    for (const unit of Object.values(article.containerUnits || {})) {
      if (typeof unit?.number !== 'string' || !unit.number) continue;
      if (!matchesKT(unit.reference, kt) && !moved.get(article.id)?.has(unit.number)) continue;
      choices.set(JSON.stringify([article.id, unit.number]), {
        cartonId:article.id, number:unit.number, type, article:article.article
      });
    }
  }
  return [...choices.values()];
}

// Deliberately excludes photos and permissions: the caller must check the
// current read grant, and only operational container status appears here.
export function trackOrderStatuses(kt, jobs = []) {
  const result = [];
  for (const job of [...jobs].sort((a,b)=>(b.updatedAt || 0)-(a.updatedAt || 0))) {
    if (!matchesKT(job.kt,kt) || !['delivery','return'].includes(job.mode)) continue;
    for (const container of job.containers || []) {
      if (typeof container?.number !== 'string' || !container.number) continue;
      result.push({number:container.number,type:container.type,mode:job.mode,completed:Boolean(container.completedAt),...(job.operationDate?{operationDate:job.operationDate}:{})});
    }
  }
  return result;
}

export function jobKt(job) {
  return normalizeKT(job.kt ?? (job.mode === 'delivery' ? job.deliveryMeta?.zrh : job.reference));
}

// Canonical JSON makes duplicate detection independent of object key order.
export function stableJSON(value) {
  return JSON.stringify(value, (_, item) => {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      if (Object.getPrototypeOf(item) !== Object.prototype && Object.getPrototypeOf(item) !== null) {
        throw new Error('Dateianhänge vor dem Speichern serialisieren.');
      }
      return Object.fromEntries(Object.keys(item).sort().map(key => [key,item[key]]));
    }
    return item;
  });
}

// Device-local filesystem paths never identify a shared photo on the server.
export function portableRecord(value) {
  if(Array.isArray(value))return value.map(portableRecord);
  if(!value||typeof value!=='object')return value;
  const result=Object.fromEntries(Object.entries(value).map(([key,child])=>[key,portableRecord(child)]));
  if(typeof result.path==='string'){
    const hash=/^container-track\/[^/]+\/photos\/([a-f0-9]{64})\.jpg$/.exec(result.path);
    if(hash){delete result.path;result.contentHash=hash[1];}
  }
  return result;
}

// Prefer article codes in the field (e.g. 400), while names disambiguate the list.
export function warehouseContainerArticles(cartons=[]){
  return cartons.filter(c=>c?.kind==='container'&&c.active!==false&&c.id&&(c.article||c.name))
    .slice().sort((a,b)=>String(a.article||a.name).localeCompare(String(b.article||b.name),'de-CH',{numeric:true}));
}

export function warehouseContainerSerials(carton,kt,mode){
  if(!carton)return [];
  return Object.values(carton.containerUnits||{}).filter(unit=>typeof unit?.number==='string'&&unit.number&&(
    unit.status==='in'||(unit.status==='out'&&matchesKT(unit.reference,kt))||
    (mode==='return'&&unit.status==='out'&&!unit.reference)
  )).slice().sort((a,b)=>a.number.localeCompare(b.number,'de-CH',{numeric:true}));
}
