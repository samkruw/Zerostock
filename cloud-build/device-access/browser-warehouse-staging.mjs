// This UI is mounted only when the isolated QA server declares staging.
// The public Worker never emits that config flag or exposes the staging API.
import {createBrowserStockClient} from './browser-stock-client.mjs';

export function mountWarehouseStaging({doc,root,projectId,getUser,storage=sessionStorage,path='/warehouse-staging'}){
  const production=path==='/browser-warehouse';
  if(!production&&path!=='/warehouse-staging')throw Error('Unzulässiger Lagerpfad.');
  if(production&&projectId!=='zerostock-v6-produktiv')throw Error('Falsches Projekt.');
  const client=createBrowserStockClient({projectId,getUser,path});
  const node=id=>doc.getElementById(id),select=node('warehouseArticle'),form=node('warehouseForm'),
    stock=node('warehouseStock'),serial=node('warehouseSerial'),serialLabel=node('warehouseSerialLabel'),
    quantity=node('warehouseQty'),type=node('warehouseType'),notice=node('warehouseNotice'),submit=node('warehouseSubmit');
  const key=(production?'zerostock-warehouse-production:':'zerostock-warehouse-staging:')+projectId+':'+getUser().uid;
  let pending,articles=[],busy=false;
  try{pending=JSON.parse(storage.getItem(key));}catch{}
  const selected=()=>articles.find(a=>a.id===select.value);
  function render(){
    const article=selected();
    stock.textContent=article?String(article.stock):'–';
    serialLabel.hidden=article?.kind!=='container'&&!pending?.serialNumbers;
    serial.required=!serialLabel.hidden;
    quantity.disabled=article?.kind==='container'||Boolean(pending)||busy;
    select.disabled=type.disabled=serial.disabled=Boolean(pending)||busy;
    submit.disabled=busy||(!article&&!pending);
    submit.textContent=pending?'Gleiche Buchung erneut prüfen':(production?'Buchung speichern':'Buchung im Testlager speichern');
  }
  async function refresh(){
    const r=await client.list();
    if(!getUser())return;
    const choice=pending?.articleId||select.value;
    articles=r.articles;
    select.replaceChildren(...articles.map(a=>{
      const option=doc.createElement('option');option.value=a.id;option.textContent=a.article+' · '+a.name;return option;
    }));
    if(articles.some(a=>a.id===choice))select.value=choice;
    if(pending){quantity.value=pending.qty;type.value=pending.type;serial.value=pending.serialNumbers?.join('\n')||'';}
    render();
  }
  select.onchange=()=>{serial.value='';render();};
  form.onsubmit=async e=>{
    e.preventDefault();if(!getUser()||busy)return;
    const article=selected();
    if(!pending){
      if(!article)return;
      const serialNumbers=article.kind==='container'?serial.value.split(/\r?\n/).map(line=>line.trim()).filter(Boolean):undefined;
      const qty=serialNumbers?.length??Number(quantity.value);
      if(!Number.isSafeInteger(qty)||qty<1||qty>(serialNumbers?40:1000)){
        notice.textContent='Bitte gültige Menge oder Seriennummern eingeben.';return;
      }
      pending={type:type.value,articleId:article.id,qty,operationId:crypto.randomUUID(),...(serialNumbers?{serialNumbers}:{})};
      try{storage.setItem(key,JSON.stringify(pending));}catch{}
    }
    busy=true;render();notice.textContent='Buchung wird geprüft …';
    try{
      const r=await client.book(pending);if(!getUser())return;
      pending=null;try{storage.removeItem(key);}catch{}
      const text={booked:'Buchung gespeichert.',duplicate:'Buchung war bereits gespeichert.',insufficient:'Nicht genügend Bestand.',
        missing:'Artikel ist nicht mehr verfügbar.',serials:'Seriennummern oder Lagerstatus prüfen.',conflict:'Buchungskennung widerspricht dem Journal.'};
      notice.textContent=text[r.status]||'Buchung nicht möglich.';
      if(['booked','duplicate'].includes(r.status))serial.value='';
      try{await refresh();}catch{if(getUser())notice.textContent+=' Liste konnte nicht aktualisiert werden.';}
    }catch{if(getUser())notice.textContent='Ergebnis unklar. Bitte dieselbe Buchung erneut prüfen.';}
    finally{busy=false;if(getUser())render();}
  };
  root.hidden=false;render();
  void refresh().catch(()=>{if(getUser())notice.textContent=production?'Lager derzeit nicht verfügbar.':'Testlager derzeit nicht verfügbar.';});
}
