// KT identifiers and physical serial numbers must survive round-trips as text.
export function normalizeKT(value) {
  if (typeof value !== 'string') throw new TypeError('KT-Nummer als Text eingeben.');
  const match = /^(?:KT[\s-]*)?([0-9]{1,60})$/i.exec(value.trim());
  if (!match) throw new Error('KT-Nummer mit Ziffern eingeben.');
  return 'KT' + match[1];
}

export function matchesKT(reference, kt) {
  try { return normalizeKT(reference) === normalizeKT(kt); }
  catch { return false; }
}

export function warehouseLinks(kt, {movements = [], cartons = []}, jobs = []) {
  const related = movements.filter(move => matchesKT(move.reference, kt));
  const movedArticles = new Set(related.map(move => move.cartonId));
  const serials = new Set(jobs.flatMap(job => (job.containers || []).map(c => c.number)).filter(Boolean));
  for (const move of related) for (const number of move.serialNumbers || []) serials.add(number);
  const units = [];
  for (const carton of cartons) {
    for (const unit of Object.values(carton.containerUnits || {})) {
      if (matchesKT(unit.reference, kt) || serials.has(unit.number)) {
        units.push({...unit, cartonId: carton.id, article: carton.article, type: carton.name});
        movedArticles.add(carton.id);
      }
    }
  }
  return {movements: related, articles: cartons.filter(c => movedArticles.has(c.id)), units};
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
