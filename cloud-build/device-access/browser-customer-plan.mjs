import {t} from './browser-i18n.mjs';
// Read-only customer projection, never mounts the warehouse booking controls.
export function mountCustomerPlan({root,client,getUser,pollMs=30000,maxAgeMs=45000}){
  const doc=root.ownerDocument,select=doc.getElementById('customerInstruction'),qty=doc.getElementById('customerQty'),
    ref=doc.getElementById('customerRef'),result=doc.getElementById('customerResult'),notice=doc.getElementById('customerNotice');
  let rows=[],disposed=false,timer,expiry,revision=0,busy=false;
  const current=()=>!disposed&&Boolean(getUser());
  function clear(message=t('Planer derzeit nicht verfügbar.')){
    rows=[];select.replaceChildren();select.disabled=qty.disabled=ref.disabled=true;
    result.textContent='';notice.textContent=message;
  }
  function render(){
    const row=rows.find(x=>x.id===select.value),n=Number(qty.value);
    result.replaceChildren();
    if(!row||!Number.isSafeInteger(n)||n<1)return;
    const capacity=doc.createElement('p');capacity.textContent=t('Verfügbar:')+' '+row.capacity+' '+(row.kind==='container'?t('Container'):t('Packings'));
    const label=doc.createElement('strong');label.textContent=(n<=row.capacity?t('Auftrag möglich'):t('Auftrag nicht möglich'))+(ref.value.trim()?' · '+ref.value.trim():'');
    const details=doc.createElement('p');details.textContent=[row.description,row.version&&'v'+row.version].filter(Boolean).join(' · ');
    result.append(label,capacity,details);
  }
  async function refresh(){
    if(!current()||doc.hidden||!navigator.onLine||busy)return;
    busy=true;const rev=revision;
    try{
      const response=await client.customerPlan();
      if(!current()||rev!==revision||doc.hidden||!navigator.onLine)return;
      if(!response||Object.keys(response).some(k=>!['instructions','warehouseVersion'].includes(k))||!(/^[a-f0-9-]{36}$/.test(response.warehouseVersion||''))||!Array.isArray(response.instructions)||response.instructions.length>250||
         response.instructions.some(r=>!r||Object.keys(r).length!==7||Object.keys(r).some(k=>!['id','name','description','version','kind','active','capacity'].includes(k))||
          typeof r.id!=='string'||typeof r.name!=='string'||typeof r.description!=='string'||typeof r.version!=='string'||
          !['packing','container'].includes(r.kind)||r.active!==true||!Number.isSafeInteger(r.capacity)||r.capacity<0))throw Error();
      const selected=select.value;rows=response.instructions;select.replaceChildren(...rows.map(r=>{
        const option=doc.createElement('option');option.value=r.id;option.textContent=r.name;return option;
      }));
      if(rows.some(r=>r.id===selected))select.value=selected;
      select.disabled=qty.disabled=ref.disabled=!rows.length;notice.textContent=rows.length?t('Aktueller Planer'):t('Keine aktiven Konfigurationen.');
      render();clearTimeout(expiry);expiry=setTimeout(()=>clear(t('Planer muss erneut geprüft werden.')),maxAgeMs);
    }catch{if(current()&&rev===revision)clear();}
    finally{busy=false;if(current()&&rev===revision&&!doc.hidden&&navigator.onLine){clearTimeout(timer);timer=setTimeout(refresh,pollMs);}else if(current()&&!doc.hidden&&navigator.onLine)void refresh();}
  }
  function suspend(){revision++;clearTimeout(timer);clearTimeout(expiry);clear();}
  function resume(){if(doc.hidden||!navigator.onLine)suspend();else void refresh();}
  select.onchange=qty.oninput=ref.oninput=render;
  window.addEventListener('offline',suspend);window.addEventListener('online',resume);window.addEventListener('zerostock-language',render);doc.addEventListener('visibilitychange',resume);
  root.hidden=false;clear(t('Planer wird geprüft …'));void refresh();
  return {dispose(){disposed=true;suspend();ref.value='';qty.value='1';root.hidden=true;
    select.onchange=qty.oninput=ref.oninput=null;window.removeEventListener('offline',suspend);window.removeEventListener('online',resume);window.removeEventListener('zerostock-language',render);doc.removeEventListener('visibilitychange',resume);}};
}
