// A customer sees only the same aggregate capacity shown by the legacy planner.
// Never return raw articles, material requirements, bottlenecks or movements.
import {calculateConfiguration} from '../overrides/src/articles.mjs';
import {fail} from './policy.mjs';
const key=id=>typeof id==='string'&&/^[^.#$/\[\]\p{Cc}\p{Cf}]{1,120}$/u.test(id)&&!['__proto__','constructor','prototype'].includes(id);
const text=(v,max)=>typeof v==='string'?v.replace(/[\p{Cc}\p{Cf}]/gu,' ').slice(0,max):'';
export function customerPlan(state){
  const articles=Object.entries(state.cartons||{}).filter(([id,a])=>key(id)&&a?.id===id&&a.active!==false&&Number.isSafeInteger(a.stock)&&a.stock>=0).map(([,a])=>a);
  const byId=new Map(articles.map(a=>[a.id,a])),entries=Object.entries(state.instructions||{});
  if(entries.length>250||Object.keys(state.cartons||{}).length>250)fail(503,'Planergrenze erreicht.');
  const instructions=[];
  for(const [id,row] of entries){
    if(!key(id)||row?.active!==true||typeof row.name!=='string'||!row.name.trim())continue;
    const kind=row.kind==='container'?'container':'packing';
    let capacity=0;
    try{
      if(!Array.isArray(row.materials)||!row.materials.length||row.materials.length>100||
         row.materials.some(m=>!key(m?.cartonId)||!Number.isSafeInteger(m.qty)||m.qty<1))throw Error();
      if(kind==='container')capacity=calculateConfiguration(row,articles,1).capacity;
      else{
        const totals=new Map();
        for(const m of row.materials){const total=(totals.get(m.cartonId)||0)+m.qty;if(!Number.isSafeInteger(total))throw Error();totals.set(m.cartonId,total);}
        capacity=Math.min(...Array.from(totals,([id,qty])=>Math.floor((byId.get(id)?.stock||0)/qty)));
      }
    }catch{capacity=0;}
    if(!Number.isSafeInteger(capacity)||capacity<0)capacity=0;
    instructions.push({id,name:text(row.name,200),description:text(row.description,1000),version:text(row.version,80),kind,active:true,capacity});
  }
  const result={instructions,...(state.warehouseVersion?{warehouseVersion:state.warehouseVersion}:{})};
  if(Buffer.byteLength(JSON.stringify(result))>524288)fail(503,'Planergrenze erreicht.');
  return result;
}
