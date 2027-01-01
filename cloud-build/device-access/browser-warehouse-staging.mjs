// This UI is mounted only when the isolated QA server declares staging.
// The public Worker never emits that config flag or exposes the staging API.
import {createBrowserStockClient} from './browser-stock-client.mjs';

export function mountWarehouseStaging({doc,root,projectId,getUser,storage=sessionStorage,path='/warehouse-staging',readGate,onSnapshot=()=>{},onLock=()=>{}}){
  const production=path==='/browser-warehouse';
  if(!production&&path!=='/warehouse-staging')throw Error('Unzulässiger Lagerpfad.');
  if(production&&(projectId!=='zerostock-v6-produktiv'||typeof readGate!=='function'))throw Error('Falsches Projekt.');
  const client=createBrowserStockClient({projectId,getUser,path});
  const node=id=>doc.getElementById(id),select=node('warehouseArticle'),form=node('warehouseForm'),
    stock=node('warehouseStock'),serial=node('warehouseSerial'),serialLabel=node('warehouseSerialLabel'),
    quantity=node('warehouseQty'),type=node('warehouseType'),notice=node('warehouseNotice'),submit=node('warehouseSubmit');
  const fields=Object.fromEntries(['Reference','Partner','Reason','Note'].map(name=>[name.toLowerCase(),node('warehouse'+name)]));
  const key=(production?'zerostock-warehouse-production:':'zerostock-warehouse-staging:')+projectId+':'+getUser().uid;
  let pending,articles=[],busy=false,authorized=!production,version,deviceId,disposed=false,epoch=0,timer,expiry,chain=Promise.resolve();
  const win=doc.defaultView;const current=()=>!disposed&&Boolean(getUser());
  const visible=()=>!production||!doc.hidden&&win?.navigator.onLine!==false;
  try{pending=JSON.parse(storage.getItem(key));}catch{}
  const selected=()=>articles.find(a=>a.id===select.value);
  function render(){
    if(!authorized){stock.textContent='–';serial.value='';serialLabel.hidden=true;serial.required=false;select.disabled=type.disabled=serial.disabled=quantity.disabled=submit.disabled=true;for(const field of Object.values(fields))if(field){field.value='';field.disabled=true;}return;}
    const article=selected();
    stock.textContent=article?String(article.stock):'–';
    serialLabel.hidden=article?.kind!=='container'&&!pending?.serialNumbers;
    serial.required=!serialLabel.hidden;
    quantity.disabled=article?.kind==='container'||Boolean(pending)||busy;
    select.disabled=type.disabled=serial.disabled=Boolean(pending)||busy;for(const field of Object.values(fields))if(field)field.disabled=Boolean(pending)||busy;
    submit.disabled=busy||(!article&&!pending);
    submit.textContent=pending?'Gleiche Buchung erneut prüfen':(production?'Buchung speichern':'Buchung im Testlager speichern');
  }
  function clear(message='Lager derzeit nicht verfügbar.'){
    authorized=false;version=null;deviceId=null;articles=[];select.replaceChildren();stock.textContent='–';serial.value='';quantity.value='1';notice.textContent=message;render();onLock();
  }
  function refresh(force=false){
    const run=async()=>{
      const revision=epoch,valid=()=>current()&&visible()&&revision===epoch;
      if(!valid())return;
      try{
        let gate;
        if(production){
          gate=await readGate();if(!valid())return;
          if(gate.status!=='approved'||!['admin','employee'].includes(gate.role))throw Error('Gerätefreigabe fehlt.');
          if(!force&&authorized&&deviceId===gate.deviceId&&version===gate.warehouseVersion){
            clearTimeout(expiry);expiry=setTimeout(()=>clear('Geräteprüfung abgelaufen.'),45000);return;
          }
        }
        const r=await (production?client.snapshot():client.list());if(!valid())return;
        if(!Array.isArray(production?r?.cartons:r?.articles)||production&&(!Array.isArray(r.instructions)||!Array.isArray(r.movements))||production&&!(/^[a-f0-9-]{36}$/.test(r.warehouseVersion||'')))throw Error('Ungültiger Lagerstand.');
        const choice=pending?.articleId||select.value;
        articles=production?r.cartons:r.articles;authorized=true;version=r.warehouseVersion;deviceId=gate?.deviceId;
        select.replaceChildren(...articles.map(a=>{
          const option=doc.createElement('option');option.value=a.id;option.textContent=a.article+' · '+a.name;return option;
        }));
        if(articles.some(a=>a.id===choice))select.value=choice;
        if(pending){quantity.value=pending.qty;type.value=pending.type;serial.value=pending.serialNumbers?.join('\n')||'';for(const [name,field] of Object.entries(fields))if(field)field.value=pending[name]||'';}
        if(production){clearTimeout(expiry);expiry=setTimeout(()=>clear('Geräteprüfung abgelaufen.'),45000);}
        render();if(production)onSnapshot(r);
      }catch(error){if(valid()){if(production)clear('Lager/Freigabe derzeit nicht verfügbar.');else notice.textContent='Testlager derzeit nicht verfügbar.';}throw error;}
      finally{if(production&&valid()){clearTimeout(timer);timer=setTimeout(()=>void refresh().catch(()=>{}),30000);}}
    };
    const result=chain.then(run,run);chain=result.catch(()=>{});return result;
  }
  function suspend(){epoch++;clearTimeout(timer);clearTimeout(expiry);clear('Lager wird erst nach Online-Geräteprüfung angezeigt.');}
  function resume(){if(!visible())suspend();else void refresh(true).catch(()=>{});}
  select.onchange=()=>{serial.value='';render();};
  form.onsubmit=async e=>{
    e.preventDefault();if(!current()||busy||!authorized||!visible())return;
    const article=selected();
    if(!pending){
      if(!article)return;
      const serialNumbers=article.kind==='container'?serial.value.split(/\r?\n/).map(line=>line.trim()).filter(Boolean):undefined;
      const qty=serialNumbers?.length??Number(quantity.value);
      if(!Number.isSafeInteger(qty)||qty<1||qty>(serialNumbers?40:1000)){
        notice.textContent='Bitte gültige Menge oder Seriennummern eingeben.';return;
      }
      pending={type:type.value,articleId:article.id,qty,operationId:crypto.randomUUID(),...(serialNumbers?{serialNumbers}:{}),...(production?Object.fromEntries(Object.entries(fields).filter(([,field])=>field?.value.trim()).map(([name,field])=>[name,field.value.trim()])):{})};
      try{storage.setItem(key,JSON.stringify(pending));}catch{if(production){pending=null;notice.textContent='Buchung konnte nicht lokal gesichert werden.';return;}}
    }
    busy=true;render();notice.textContent='Buchung wird geprüft …';
    try{
      const r=await client.book(pending);if(!getUser())return;
      pending=null;try{storage.removeItem(key);}catch{}
      const text={booked:'Buchung gespeichert.',duplicate:'Buchung war bereits gespeichert.',insufficient:'Nicht genügend Bestand.',
        missing:'Artikel ist nicht mehr verfügbar.',serials:'Seriennummern oder Lagerstatus prüfen.',conflict:'Buchungskennung widerspricht dem Journal.'};
      notice.textContent=text[r.status]||'Buchung nicht möglich.';
      if(['booked','duplicate'].includes(r.status)){serial.value='';for(const field of Object.values(fields))if(field)field.value='';}
      try{await refresh(true);}catch{if(getUser())notice.textContent+=' Liste konnte nicht aktualisiert werden.';}
    }catch(error){if(current()){if(production&&[401,403].includes(error?.status))clear('Gerätefreigabe fehlt. Ausstehende Buchung bleibt gespeichert.');else notice.textContent='Ergebnis unklar. Bitte dieselbe Buchung erneut prüfen.';}}
    finally{busy=false;if(getUser())render();}
  };
  root.hidden=false;render();
  if(production){win.addEventListener('offline',suspend);win.addEventListener('online',resume);doc.addEventListener('visibilitychange',resume);}
  void refresh(true).catch(()=>{});
  return {chooseArticle(id,number){if(!current()||!authorized||busy||pending)return;const article=articles.find(a=>a.id===id);if(!article)return;select.value=id;serial.value=number||'';if(number){const unit=Object.values(article.containerUnits||{}).find(u=>u.number===number);if(unit)type.value=unit.status==='in'?'out':'in';}render();},dispose(){disposed=true;if(production){win.removeEventListener('offline',suspend);win.removeEventListener('online',resume);doc.removeEventListener('visibilitychange',resume);suspend();}
    select.onchange=form.onsubmit=null;root.hidden=true;}};

}
