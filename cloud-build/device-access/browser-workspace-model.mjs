// Same article/configuration rules as existing ZeroStock. Text remains text,
// especially leading-zero serials and order references.
import {calculateConfiguration} from '../overrides/src/articles.mjs';
export const kindLabel=k=>({carton:'Karton',plate:'Plate',container:'Container'}[k]||'Artikel');
export const stockStatus=c=>c.stock<=c.min?'Kritisch':c.stock<=c.warn?'Warnung':'OK';
export const movementLabel=t=>({in:'Eingang',out:'Abgang',shrink:'Schwund'}[t]||t);
export function plan(instruction,cartons,quantity){
  if(!Number.isSafeInteger(quantity)||quantity<1)throw Error('Bitte eine positive ganze Anzahl eingeben.');
  if(instruction?.kind==='container')return calculateConfiguration(instruction,cartons,quantity);
  const byId=new Map(cartons.map(c=>[c.id,c])),materials=new Map();
  for(const m of instruction?.materials||[]){
    const n=(materials.get(m.cartonId)||0)+m.qty;
    if(!Number.isSafeInteger(n)||n<1)throw Error('Konfiguration prüfen.');
    materials.set(m.cartonId,n);
  }
  if(!materials.size)return {capacity:0,canFulfill:false,lines:[]};
  let capacity=Infinity;const lines=[];
  for(const [id,perUnit] of materials){
    const c=byId.get(id),available=c?.stock??0,required=perUnit*quantity;
    if(!Number.isSafeInteger(required)||!Number.isSafeInteger(available))throw Error('Menge zu gross.');
    capacity=Math.min(capacity,Math.floor(available/perUnit));
    lines.push({id,article:c?.article||id,name:c?.name||'',kind:c?.kind,available,required,missing:Math.max(0,required-available)});
  }
  return {capacity,canFulfill:lines.every(r=>!r.missing),lines};
}
export function findArticleMatches(cartons,code){
  const raw=String(code||'').trim();if(!raw)return [];
  let id=raw;try{const url=new URL(raw);id=url.searchParams.get('box')||new URLSearchParams(url.hash.slice(1)).get('box')||raw;}catch{}
  const hits=[];
  for(const c of cartons){
    if(c.id===id||c.article===id)hits.push({article:c,serial:null});
    for(const unit of Object.values(c.containerUnits||{}))if(unit.number===raw)hits.push({article:c,serial:unit.number});
  }
  return hits;
}
const safe=v=>{let s=String(v??'');if(/^\s*[=+@-]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return s;};
export const csv=rows=>'\ufeff'+rows.map(r=>r.map(v=>{const s=safe(v).replace(/"/g,'""');return /[;"\n\r]/.test(s)?'"'+s+'"':s;}).join(';')).join('\r\n');
const x=v=>safe(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
export function excel(sheets){
  return '<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">'+
    Object.entries(sheets).map(([name,rows])=>'<Worksheet ss:Name="'+x(name)+'"><Table>'+rows.map(row=>'<Row>'+row.map(v=>typeof v==='number'&&Number.isFinite(v)?'<Cell><Data ss:Type="Number">'+v+'</Data></Cell>':'<Cell><Data ss:Type="String">'+x(v)+'</Data></Cell>').join('')+'</Row>').join('')+'</Table></Worksheet>').join('')+'</Workbook>';
}
export function exportRows(snapshot){
  const stock=[['Artikel','Bezeichnung','Lagerplatz','Bestand','Minimum','Warnbestand','Status','Artikelart','Externe Referenz'],...snapshot.cartons.map(c=>[c.article,c.name,c.location,c.stock,c.min,c.warn,stockStatus(c),kindLabel(c.kind),c.externalRef])];
  const serials=[['Artikel','Seriennummer','Status','Gegenstelle','Referenz'],...snapshot.cartons.flatMap(c=>Object.values(c.containerUnits||{}).map(u=>[c.article,u.number,u.status,u.partner,u.reference]))];
  const moves=[['Zeit','Benutzer','Artikel','Art','Menge','Bestand danach','Grund','Notiz','Gegenstelle','Referenz','Seriennummern','ID'],...snapshot.movements.map(m=>[new Date(m.ts||0).toISOString(),m.userName,m.article,movementLabel(m.type),m.qty,m.stockAfter,m.reason,m.note,m.partner,m.reference,(m.serialNumbers||[]).join('\n'),m.id])];
  return {stock,serials,moves};
}
