import {mailPhotoBatchSize} from './mail-photos.mjs';
import {isImportedJob,isReadOnlyImportedJob} from './migration.mjs';
import {datedJobKey,datedJobId,matchingDatedJob,operationDateAt,jobDate,formatOperationDate,validOperationDate} from './job-date.mjs';
import {startJob, stepsForMode, containerComplete, containerReadyToAdvance, captureAllowed, galleryEntries, mayExport} from './workflow.mjs';
import {canBookReturn, canBookDelivery, returnMovementId, returnTarget, matchesReturnMovement, matchesDeliveryMovement} from './return-stock.mjs';
import {normalizeKT, isLegacyOrder, matchesKT, warehouseLinks, warehouseContainerArticles, warehouseContainerSerials} from './model.mjs';
import {plateCandidates} from './workbook.mjs';
import {loggerView,loggerSummary,loggerDuration} from './logger-view.mjs';

function element(tag, cls, text) {
  const item = document.createElement(tag);
  if (cls) item.className = cls;
  if (text !== undefined && text !== null) item.textContent = String(text);
  return item;
}
function panel(title) {
  const outer=element('div','panel');
  const head=element('div','ph'), body=element('div','body');
  head.append(element('h3','',title)); outer.append(head,body);
  return {outer,body};
}
function field(parent, title, value='', opts={}) {
  const label=element('label'), input=element('input');
  input.type=opts.type || 'text'; input.value=value;
  for(const [k,v] of Object.entries(opts)) if(k!=='type') input.setAttribute(k,v);
  label.append(element('span','',title),input); parent.append(label);
  return input;
}
function selectField(parent,title){
  const label=element('label'),select=element('select');
  select.setAttribute('aria-label',title);
  label.append(element('span','',title),select);parent.append(label);return select;
}
function fillOptions(select,placeholder,items,value){
  const initial=element('option','',placeholder);initial.value='';
  select.replaceChildren(initial);
  for(const [key,label] of items){
    const option=element('option','',label);option.value=key;select.append(option);
  }
  select.value=items.some(([key])=>key===value)?value:'';
  select.disabled=!items.length;
}
const articleCode=c=>String(c?.article||c?.name||'');
const articleText=c=>[articleCode(c),c.name&&c.name!==articleCode(c)?c.name:null].filter(Boolean).join(' · ');
function articlePicker(parent,typeInput,getCartons,{initialId='',onChange=()=>{}}={}){
  const select=selectField(parent,'Containertyp aus ZeroStock');
  let id=initialId;
  const selected=()=>{
    const current=warehouseContainerArticles(getCartons()), value=typeInput.value.trim();
    const matches=current.filter(c=>articleCode(c)===value||c.name===value);
    return matches.find(c=>c.id===id)||(matches.length===1?matches[0]:null);
  };
  function refresh(){
    const c=selected();
    const items=warehouseContainerArticles(getCartons()).map(c=>[c.id,articleText(c)]);
    fillOptions(select,items.length?'Containertyp wählen':'Keine Containerartikel geladen',items,c?.id);
    onChange(c);
  }
  select.addEventListener('change',()=>{
    const c=warehouseContainerArticles(getCartons()).find(c=>c.id===select.value);
    id=c?.id||'';if(c)typeInput.value=articleCode(c);refresh();
  });
  typeInput.addEventListener('input',()=>{id='';refresh();});
  refresh();
  return selected;
}
function serialPicker(parent,input,getArticle,getKT,mode,{isUsed=()=>false}={}){
  const area=element('div','actions'),choices=element('div','result');
  const toggle=element('button','btn','Seriennummer aus ZeroStock wählen');
  toggle.type='button';toggle.setAttribute('aria-expanded','false');
  choices.hidden=true;area.append(toggle,choices);parent.append(area);
  let picked;
  function close(){choices.hidden=true;choices.replaceChildren();toggle.setAttribute('aria-expanded','false');}
  function articleChanged(article){
    if(picked&&article?.id!==picked.cartonId){if(input.value===picked.number)input.value='';picked=null;}
    close();
  }
  const eligible=(article,kt)=>warehouseContainerSerials(article,kt,mode).filter(u=>!isUsed(u.number,article));
  toggle.addEventListener('click',()=>{
    if(!choices.hidden){close();return;}
    choices.hidden=false;toggle.setAttribute('aria-expanded','true');
    const article=getArticle();
    if(!article){note(choices,'Zuerst einen Containertyp aus ZeroStock wählen.');return;}
    const options=eligible(article,getKT());
    if(!options.length){note(choices,'Keine passende Seriennummer geladen. Nummer eintippen oder nochmals öffnen, wenn der Bestand geladen ist.');return;}
    const search=field(choices,'Seriennummer suchen','',{type:'search',autocomplete:'off'});
    const results=element('div','actions');choices.append(results);
    function show(){
      results.replaceChildren();
      const q=cleanLabelNumber(search.value).toLocaleLowerCase();
      const found=options.filter(u=>u.number.toLocaleLowerCase().includes(q));
      if(!found.length){note(results,'Keine passende Nummer.');return;}
      for(const unit of found.slice(0,80)){
        const b=element('button','btn',unit.number);b.type='button';
        b.addEventListener('click',()=>{
          const current=getArticle();
          if(current?.id!==article.id||!eligible(current,getKT()).some(u=>u.number===unit.number)){
            results.replaceChildren();note(results,'Nummer nicht mehr verfügbar. Bitte Auswahl erneut öffnen.');return;
          }
          input.value=unit.number;picked={cartonId:current.id,number:unit.number};close();
        });
        results.append(b);
      }
      if(found.length>80)note(results,'Weitere Nummern verfügbar. Suche eingrenzen.');
    }
    search.addEventListener('input',show);show();
  });
  input.addEventListener('input',()=>{picked=null;close();});
  return {articleChanged,picked:()=>picked,manual(number){picked=null;input.value=number;close();}};
}
function jobCustomer(job){
  return (job.mode==='delivery'?job.deliveryMeta:job.returnMeta)?.order;
}
function displayCustomer(job) {
  const value=String(jobCustomer(job)??'').trim();
  return value&&!/^[–—-]+$/.test(value)?value:'';
}
function customersFor(jobs) {
  const names=new Map();
  for(const record of jobs){
    const customer=displayCustomer(record);
    if(customer&&!names.has(customer.toLocaleLowerCase('de-CH')))names.set(customer.toLocaleLowerCase('de-CH'),customer);
  }
  return [...names.values()];
}
function entriesText(count,singular,plural){return count+' '+(count===1?singular:plural);}
const modeTitle=mode=>mode==='return'?'Retoure':'Lieferung';
const orderedJobs=records=>[...records].sort((a,b)=>String(jobDate(b)||'').localeCompare(String(jobDate(a)||''))||(b.updatedAt||0)-(a.updatedAt||0));
const photoTitle=(record,step)=>step==='content'?'Retoureninhalt':stepsForMode(record.mode).find(s=>s.id===step)?.label||'Dokumentationsfoto';
const movementTitle=type=>({in:'Einbuchung',out:'Ausbuchung',adjust:'Bestandskorrektur',loss:'Schwund',transfer:'Umlagerung',move:'Umlagerung'})[type]||'Lagerbewegung';
function historyTitle(e){
  if(e.dateCorrection)return 'Datum korrigiert';
  if(e.kind==='order')return 'Auftragsdaten gespeichert';
  if(e.kind==='job')return e.body?.mode?modeTitle(e.body.mode)+' gespeichert':'Vorgang gespeichert';
  if(e.kind==='timer')return 'Logger aktualisiert';
  return 'Änderung gespeichert';
}
function note(parent,text) {parent.append(element('p','note',text));}
function date(value) {return value?new Date(value).toLocaleString('de-CH'):'–';}
function label(job) {
  const isReturn=job.mode==='return';
  const ref=job.reference===jobCustomer(job)?'':job.reference;
  return [isReturn?'Retoure':'Lieferung',ref,formatOperationDate(jobDate(job))].filter(Boolean).join(' · ');
}
// Android paste/scans can add invisible formatting characters to a numeric label.
function cleanLabelNumber(value){
  const text=value.trim();
  const digits=text.replace(/[\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g,'');
  return /^[0-9]+$/.test(digits)?digits:text;
}
const validSerial=number=>number.length<=120&&!/[\x00-\x1f\x7f]/.test(number)&&!/[\uD800-\uDFFF]/u.test(number);
function message(err) {return err?.message || 'Vorgang konnte nicht abgeschlossen werden.';}

export function mountTrack(root, context) {
  const {store,media,migration}=context;
  let live=true, busy=false, kt='', job=null, index=0, query='', selectedStep=null;
  let report=null, sourceFile=null;
  const fields=new Map();
  const linkFields=new Map(), reviewedLinks=new Map();
  const exportReady=record=>isReadOnlyImportedJob(record)?mayExport(record):
    Boolean(record?.containers?.length&&record.containers.every(c=>containerComplete(c,stepsForMode(record.mode))));
  const notice=element('p','note'); notice.setAttribute('role','status');
  const timerHeader=element('div','result');
  const timerHeaderText=element('p','note');
  const timerHeaderProgress=element('progress');timerHeaderProgress.max=1;
  timerHeaderProgress.setAttribute('aria-label','Fortschritt des nächsten Loggers');
  timerHeader.append(timerHeaderText,timerHeaderProgress);
  timerHeader.hidden=true;
  const screen=element('div'); root.replaceChildren(notice,timerHeader,screen);
  let timers=[],timerRows=[];
  function updateTimers(){
    const now=Date.now(), summary=loggerSummary(timers,now);
    timerHeader.hidden=!summary.next||!context.can('read');
    if(!timerHeader.hidden){
      const t=summary.next.timer;
      timerHeaderText.textContent=summary.count+' Logger offen'+(summary.overdue?' · '+summary.overdue+' jetzt fällig':'')+
        ' · '+(t.reference||t.kt)+' · '+summary.next.status.text;
      timerHeaderProgress.value=summary.next.status.progress;
    }
    for(const {timer,status,progress,confirm} of timerRows){
      const current=loggerView(timer,now);
      status.textContent=[timer.reference||timer.kt,date(timer.dueAt),current.text].join(' · ');
      progress.value=current.progress;
      if(confirm)confirm.disabled=!context.can('write')||!['due','overdue'].includes(current.state);
    }
  }
  async function reloadTimers(){
    timers=await store.getTimers();valid();updateTimers();
  }
  const ticker=setInterval(updateTimers,1000);
  const onVisible=()=>{if(document.visibilityState!=='hidden')updateTimers();};
  document.addEventListener('visibilitychange',onVisible);

  function valid() {if(!live) throw Error('Sitzung beendet.');}
  async function approve(...permissions) {
    for(const p of permissions) {
      valid(); if(!context.can(p) || await context.approve(p)===false) throw Error('Berechtigung fehlt.');
    }
    valid();
  }
  async function run(action,errorTarget=notice) {
    if (busy || !live) return;
    busy=true; root.setAttribute('aria-busy','true'); notice.textContent='';
    try {await action();}
    catch(error) {if(live) errorTarget.textContent=message(error);}
    finally {busy=false;if(live)root.removeAttribute('aria-busy');}
  }
  function button(parent,text,action,options={}) {
    if (options.permit && !context.can(options.permit)) return;
    const b=element('button',options.primary?'btn primary':'btn',text);
    b.type='button'; b.disabled=Boolean(options.disabled);
    b.addEventListener('click',()=>run(action));parent.append(b);
    return b;
  }
  function page(title) {
    valid(); const {outer,body}=panel(title);timerRows=[];screen.replaceChildren(outer); return body;
  }
  function actions(parent) {const row=element('div','actions');parent.append(row);return row;}
  function back(parent,action=overview) {button(actions(parent),'Zurück',action);}
  function orderRow(parent,title,meta,action,{badge,state,permit}={}){
    const b=button(parent,'',action,{permit});
    if(!b)return;
    b.classList.add('ct-row');
    const copy=element('span');copy.append(element('span','ct-title',title));
    if(meta)copy.append(element('span','ct-meta',meta));
    const side=element('span','ct-side');
    if(badge){
      const chip=element('span','ct-chip',badge);if(state)chip.dataset.state=state;
      side.append(chip);
    }
    const chevron=element('span','','›');chevron.setAttribute('aria-hidden','true');
    side.append(chevron);b.append(copy,side);
  }
  function orderSection(parent,title,count,{fold=false,open=false}={}){
    const outer=element(fold?'details':'section','ct-section'+(fold?' ct-fold':''));
    const head=element(fold?'summary':'h4','',title);
    head.append(element('span','ct-count',count));
    const inner=element('div','ct-content');
    if(fold)outer.open=open;
    outer.append(head,inner);parent.append(outer);return inner;
  }
  function orderFact(parent,title,meta){
    const row=element('div','ct-fact');row.append(element('span','ct-title',title));
    if(meta)row.append(element('span','ct-meta',meta));parent.append(row);
  }
  async function overview() {
    await approve('read');
    const [orders,jobs]=await Promise.all([store.listOrders(),store.listJobs(),reloadTimers()]);
    valid(); const body=page('Aufträge');
    const search=field(body,'Order, Kunde oder Container suchen',query,{type:'search'});
    const row=actions(body);
    button(row,'Lieferung erfassen',()=>setup('delivery'),{permit:'write',primary:true});
    button(row,'Retoure erfassen',()=>setup('return'),{permit:'write'});
    button(row,'Backup importieren',importPage,{permit:'import'});
    button(row,'Synchronisieren',async()=>{notice.textContent='Synchronisierung läuft …';await approve('read');const result=await context.sync();await overview();notice.textContent=result.blocked?'Einige Änderungen warten auf Berechtigungen oder eine Konfliktklärung.':'Synchronisierung abgeschlossen.';});
    const results=element('div','ct-orders');body.append(results);
    const byKT=new Map();
    for(const j of jobs){
      if(!byKT.has(j.kt))byKT.set(j.kt,{records:[],terms:[]});
      const related=byKT.get(j.kt);related.records.push(j);
      related.terms.push(j.reference,jobDate(j),formatOperationDate(jobDate(j)),j.deliveryMeta?.order,j.returnMeta?.order,j.deliveryMeta?.zrh);
      for(const c of j.containers||[])related.terms.push(c.number,c.type);
    }
    const searchEntries=orders.map(({kt:key})=>{
      const related=byKT.get(key),records=orderedJobs(related?.records||[]),latest=records[0];
      return {key,records,latest,terms:[key,...(related?.terms||[])].map(v=>String(v??'').toLocaleLowerCase())};
    }).sort((a,b)=>String(jobDate(b.latest)||'').localeCompare(String(jobDate(a.latest)||''))||(b.latest?.updatedAt||0)-(a.latest?.updatedAt||0)||a.key.localeCompare(b.key,'de-CH'));
    function filter() {
      query=search.value; const term=query.trim().toLocaleLowerCase();
      results.replaceChildren();
      for(const {key,records,latest,terms} of searchEntries) {
        if(term&&!terms.some(v=>v.includes(term)))continue;
        const names=customersFor(records);
        const customer=names.length>1?'Mehrere Kunden':names[0];
        const meta=[customer,latest&&formatOperationDate(jobDate(latest))].filter(Boolean).join(' · ');
        orderRow(results,key,meta||'Keine Vorgangsdaten',()=>openOrder(key),{badge:entriesText(records.length,'Vorgang','Vorgänge')});
      }
      if(!results.childElementCount)note(results,term?'Keine passenden Aufträge.':'Keine lokalen Aufträge.');
    }
    search.addEventListener('input',filter);filter();
  }
  async function openOrder(key) {
    await approve('read');
    const order=await store.getOrder(key); if(!order)throw Error('Auftrag nicht verfügbar.');
    await reloadTimers();
    kt=order.kt;const body=page('Auftragsdetails');
    body.parentElement.classList.add('ct-order-shell');
    const top=element('div','ct-top');body.append(top);
    button(top,'‹ Alle Aufträge',overview);
    const jobs=orderedJobs(order.jobs||[]),customers=customersFor(jobs);
    const hero=element('div','ct-hero');
    hero.append(element('span','ct-eyebrow','Order'),element('h3','',kt),
      element('p','ct-customer',customers.length===1?'Kunde: '+customers[0]:customers.length>1?'Kunden: '+customers.join(', '):'Kein Kunde hinterlegt'));
    const stats=element('dl','ct-stats');
    for(const [label,value] of [['Vorgänge',jobs.length],['Lieferungen',jobs.filter(j=>j.mode==='delivery').length],['Retouren',jobs.filter(j=>j.mode==='return').length]]){
      const stat=element('div');stat.append(element('dt','',label),element('dd','',value));stats.append(stat);
    }
    hero.append(stats);body.append(hero);
    if(context.can('write')){
      const create=element('div','ct-actions');body.append(create);
      button(create,'Lieferung erfassen',()=>setup('delivery',key),{permit:'write',primary:true});
      button(create,'Retoure erfassen',()=>setup('return',key),{permit:'write'});
    }
    const operations=orderSection(body,'Lieferungen & Retouren',jobs.length);
    for(const record of jobs){
      const containers=record.containers||[];
      const isArchive=isReadOnlyImportedJob(record), complete=exportReady(record)||
        Boolean(containers.length&&containers.every(c=>c.completedAt));
      const customer=displayCustomer(record),reference=String(record.reference??'').trim();
      const legacyReference=reference&&!/^[–—-]+$/.test(reference)&&![customer,kt].some(v=>v.toLowerCase()===reference.toLowerCase())?reference:'';
      const meta=[formatOperationDate(jobDate(record)),customer||legacyReference,entriesText(containers.length,'Container','Container')].filter(Boolean).join(' · ');
      orderRow(operations,modeTitle(record.mode),meta,()=>openJob(record.jobId),{
        badge:isArchive?'Archiv':complete?'Dokumentiert':'Offen',state:complete?'done':'open'
      });
    }
    if(!jobs.length)note(operations,'Noch keine Lieferungen oder Retouren.');
    const warehouse=warehouseLinks(kt,{movements:context.getMovements(),cartons:context.getCartons()},jobs);
    const containers=jobs.flatMap(record=>(record.containers||[]).filter(c=>c.number));
    const inventory=orderSection(body,'Artikel & Container',warehouse.articles.length+containers.length,{fold:true});
    for(const item of warehouse.articles)orderFact(inventory,item.article?'Artikel '+item.article:item.name||'Artikel',
      [item.name&&item.name!==item.article?item.name:'',item.location?'Lagerplatz '+item.location:'',item.stock!=null?'Bestand '+item.stock:''].filter(Boolean).join(' · '));
    for(const c of containers)orderFact(inventory,'Seriennummer '+c.number,c.type?'Containertyp '+c.type:'');
    if(!inventory.childElementCount)note(inventory,'Keine verknüpften Artikel oder Container.');
    const moves=orderSection(body,'Lagerbewegungen',warehouse.movements.length,{fold:true});
    for(const move of [...warehouse.movements].sort((a,b)=>(b.ts||0)-(a.ts||0))){
      orderFact(moves,movementTitle(move.type),
        [date(move.ts),move.article||move.cartonId?'Artikel '+(move.article||move.cartonId):'',move.qty!=null?'Menge '+move.qty:''].filter(Boolean).join(' · '));
    }
    if(!warehouse.movements.length)note(moves,'Keine passenden Bewegungen im geladenen Journal.');
    if(context.can('photos')){
      const entries=jobs.flatMap(record=>galleryEntries(record).map(entry=>({record,entry})));
      const photos=orderSection(body,'Fotos auf diesem Gerät',entries.length,{fold:true});
      for(const {record,entry} of entries){
        orderRow(photos,photoTitle(record,entry.step),'Container '+entry.container.number,()=>preview(record,entry,()=>openOrder(key)),{permit:'photos'});
      }
      if(!entries.length)note(photos,'Keine Fotos zu diesem Auftrag vorhanden.');
    }
    const orderTimers=order.timers||[];
    if(orderTimers.length){
      const logger=orderSection(body,'Logger',orderTimers.length,{fold:true,open:orderTimers.some(t=>!t.confirmedAt)});
      for(const timer of orderTimers)addTimerRow(logger,timer,()=>openOrder(key));
      updateTimers();
    }
    const history=order.history||[];
    const timeline=orderSection(body,'Auftragshistorie',history.length,{fold:true});
    for(const e of [...history].reverse()){
      const correction=e.dateCorrection;
      const detail=correction?(formatOperationDate(correction.from)||'ohne Datum')+' → '+formatOperationDate(correction.to)
        :e.body?.mode?displayCustomer(e.body)||'':'';
      orderFact(timeline,historyTitle(e),[date(e.at||e.ts||e.createdAt),detail].filter(Boolean).join(' · '));
    }
    if(!history.length)note(timeline,'Noch keine Änderungen im Verlauf.');
  }
  function addTimerRow(body,timer,refresh){
    const group=element('div','result'),status=element('p','note'),progress=element('progress');
    progress.max=1;progress.setAttribute('aria-label','Logger-Fortschritt');
    progress.hidden=!!timer.confirmedAt;
    group.append(status,progress);
    const confirm=timer.confirmedAt?null:button(group,'Logger-Start bestätigen',async()=>{
      await approve('write');
      const latest=(await store.getTimers(timer.kt)).find(t=>t.id===timer.id);
      if(!latest||latest.confirmedAt)return refresh();
      if(!['due','overdue'].includes(loggerView(latest).state))throw Error('Logger ist noch nicht fällig.');
      await store.saveTimer({...latest,confirmedAt:Date.now()});
      try{await media.cancelLogger(latest);}catch(e){
        await refresh();notice.textContent='Logger bestätigt. Android-Erinnerung konnte nicht entfernt werden.';return;
      }
      await refresh();
    },{permit:'write',disabled:true});
    timerRows.push({timer,status,progress,confirm});body.append(group);
  }
  async function setup(mode,preset='') {
    await approve('write');const body=page(mode==='return'?'Retoure erfassen':'Lieferung erfassen');
    back(body,preset?()=>openOrder(preset):overview);
    const form=element('form','formgrid');form.noValidate=true;body.append(form);
    const inputs={};
    const stopped=mode==='return'?field(form,'Logger am Container gestoppt','',{type:'checkbox',required:'required'}):null;
    let loggerStoppedAt=null;
    const confirmFields=element('fieldset','formgrid');
    form.append(confirmFields);
    stopped?.addEventListener('change',()=>{
      loggerStoppedAt=stopped.checked?Date.now():null;
    });
    let setupArticle,setupSerial;
    for(const [name,text,value] of [
      ['kt','Order',preset],['order','Kunde',''],['type','Containertyp','']
    ]) {
      inputs[name]=field(confirmFields,text,value,{required:'required'});
      if(name==='type'){
        inputs[name].setAttribute('placeholder','Aus ZeroStock wählen oder eingeben');
        setupArticle=articlePicker(confirmFields,inputs.type,context.getCartons,{onChange:c=>setupSerial?.articleChanged(c)});
      }
    }
    inputs.operationDate=field(confirmFields,mode==='return'?'Retourendatum':'Lieferdatum',operationDateAt(Date.now()),{type:'date',required:'required'});
    const count=field(confirmFields,'Anzahl Container','1',{type:'number',required:'required',min:'1',max:'50',step:'1'});
    const firstSerial=field(confirmFields,'Seriennummer für den ersten Container (optional)','',{autocomplete:'off',maxlength:120});
    setupSerial=serialPicker(confirmFields,firstSerial,setupArticle,()=>inputs.kt.value,mode);
    inputs.kt.addEventListener('input',()=>setupSerial.articleChanged(null));
    const feedback=element('p','note');feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');
    const submit=element('button','btn primary','Vorgang anlegen');submit.type='submit';form.append(submit,feedback);
    async function saveForm(e){
      e.preventDefault();
      if(submit.disabled)return;
      if(busy){feedback.textContent='Bitte warte, bis der laufende Schritt abgeschlossen ist.';return;}
      submit.disabled=true;
      feedback.textContent='Vorgang wird geprüft …';
      try {return await run(async()=>{
      const input=Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.value.trim()]));
      if(stopped&&!stopped.checked)throw Error('Bitte bestätigen: Logger am Container gestoppt.');
      if(!input.kt)throw Error('Bitte die Order eingeben.');
      input.kt=normalizeKT(input.kt);
      if(!isLegacyOrder(input.kt)&&!context.supportsFreeOrder?.())
        throw Error('Freie Order ist auf dem Pilotserver noch nicht verfügbar. Bestehende KT-Nummern funktionieren weiterhin.');
      if(!input.order)throw Error('Bitte den Kunden eingeben.');
      if(!input.type)throw Error('Bitte den Containertyp auswählen oder eingeben.');
      if(!validOperationDate(input.operationDate))throw Error('Bitte ein gültiges Datum wählen.');
      if(!Number.isInteger(count.valueAsNumber)||count.valueAsNumber<1||count.valueAsNumber>50)
        throw Error('Bitte eine Anzahl zwischen 1 und 50 eingeben.');
      await approve('write');
      // Same stored fields as before; customer replaces the separately entered reference.
      input.reference=input.order;
      const key=datedJobKey(input.kt,mode,input.operationDate,input.reference);
      const jobId=await datedJobId(key);
      const openDuplicate=async existing=>{
        await openJob(existing.jobId);
        notice.textContent='Diesen Vorgang gibt es bereits. Vorhandenen Vorgang geöffnet.';
      };
      const existing=await store.getJob(jobId)||matchingDatedJob((await store.listJobs(input.kt)).map(j=>
        j.mode===mode&&!isReadOnlyImportedJob(j)&&jobCustomer(j) ? {...j,reference:jobCustomer(j)} : j),key);
      if(existing)return openDuplicate(existing);
      const newJob=startJob({...input,mode,count:count.valueAsNumber,loggerStoppedAt},jobId,Date.now());
      const article=setupArticle();
      if(article)for(const c of newJob.containers)c.cartonId=article.id;
      const number=cleanLabelNumber(firstSerial.value),picked=setupSerial.picked();
      if(number){
        if(!validSerial(number))throw Error('Die Seriennummer enthält ungültige Zeichen.');
        const available=warehouseContainerSerials(article,input.kt,mode).some(u=>u.number===number);
        if(picked&&(article?.id!==picked.cartonId||!available))
          throw Error('Seriennummer in ZeroStock nicht mehr verfügbar. Bitte erneut auswählen.');
        const owners=context.getCartons().filter(c=>Object.values(c.containerUnits||{}).some(u=>u.number===number));
        if(owners.length&&!owners.some(c=>c.id===article?.id))
          throw Error('Die Seriennummer ist unter einem anderen Containertyp registriert.');
        if(mode==='delivery'&&!/^\d{4}$/.test(number)&&!owners.length)
          throw Error('Vierstellige Nummer oder registrierte Seriennummer verwenden.');
        newJob.containers[0].number=number;
      }
      try{
        feedback.textContent='Vorgang wird gespeichert …';
        const saved=await store.saveJob(input.kt,newJob,{expectedRevision:0});await openJob(saved.jobId);
        notice.textContent='Vorgang angelegt.';
      }catch(e){
        const duplicate=await store.getJob(jobId);
        if(!duplicate)throw e;
        await openDuplicate(duplicate);
      }
      },feedback);}
      finally {submit.disabled=false;}
    }
    submit.addEventListener('click',saveForm);
    form.addEventListener('submit',saveForm);
  }
  async function openJob(id, selectedIndex) {
    await approve('read');
    const [loaded]=await Promise.all([store.getJob(id),reloadTimers()]);
    if(!loaded)throw Error('Vorgang nicht verfügbar.');
    job=loaded; kt=job.kt;
    index=Math.max(0,Math.min(selectedIndex ?? job.currentIndex ?? 0,job.containers.length-1));
    const body=page(label(job));
    back(body,()=>openOrder(kt));
    const meta=job.mode==='delivery'?job.deliveryMeta:job.returnMeta;
    note(body,[kt,meta?.order,meta?.additionalWork,meta?.quick].filter(Boolean).join(' · '));
    if(job.lastDateCorrection){
      const c=job.lastDateCorrection;
      note(body,'Datum korrigiert: '+(formatOperationDate(c.from)||'ohne Datum')+' → '+formatOperationDate(c.to)+' · '+date(c.at));
    }
    if(!isImportedJob(job) && context.canCorrectDate?.()){
      button(body,'Datum korrigieren',async()=>{
        await approve('write');
        const current=job;
        const area=page('Vorgangsdatum korrigieren');back(area,()=>openJob(current.jobId,index));
        const fieldDate=field(area,current.mode==='return'?'Retourendatum':'Lieferdatum',jobDate(current),{type:'date',required:'required'});
        note(area,'Die Korrektur wird protokolliert. Bereits gebuchte Lagereingänge bleiben unverändert.');
        button(area,'Datum speichern',async()=>{
          if(!fieldDate.value || !fieldDate.checkValidity())throw Error('Bitte ein gültiges Datum wählen.');
          if(fieldDate.value===jobDate(current))return openJob(current.jobId,index);
          await context.correctDate(current,fieldDate.value);
          await openJob(current.jobId,index);
          notice.textContent='Datum korrigiert. Keine neue Lagerbuchung.';
        },{permit:'write',primary:true});
      },{permit:'write'});
    }
    const steps=stepsForMode(job.mode);
    const legacy=isReadOnlyImportedJob(job);
    const container=job.containers[index];
    if(container) {
      body.append(element('h4','','Container '+(index+1)+' von '+job.containers.length));
      note(body,[container.type,container.number].filter(Boolean).join(' · ')||'Etikett ausstehend');
      const stockReturn=job.mode==='return' && context.bookReturn;
      const stockDelivery=job.mode==='delivery' && context.bookDelivery && canBookDelivery(job,index);
      const targetDelivery=stockDelivery?returnTarget(context.getCartons(),container.type,container.cartonId):null;
      const unitDelivery=Object.values(targetDelivery?.containerUnits||{}).find(u=>u.number===container.number);
      const deliveryBooked=stockDelivery && (context.getMovements().some(m=>(m.serverId||m.id)===returnMovementId(job,index)&&
        matchesDeliveryMovement(m,{cartonId:targetDelivery?.id,kt:job.kt,number:container.number})) ||
        (unitDelivery?.status==='out' && matchesKT(unitDelivery.reference,job.kt)));
      if(stockDelivery){
        if(deliveryBooked)note(body,'In ZeroStock für diese Order ausgebucht.');
        else if(unitDelivery?.status!=='in'){
          note(body,'Ausbuchen nur für eine Seriennummer, die in ZeroStock im Bestand ist.');
        }else{
          button(body,'Aus ZeroStock ausbuchen',async()=>{
            notice.textContent='Lieferung wird synchronisiert und ausgebucht …';
            await approve('write');
            const result=await context.bookDelivery(job,index);
            await openJob(job.jobId,index);
            notice.textContent=result.pending?'Ausbuchung wartet auf Synchronisierung.':'Container in ZeroStock ausgebucht.';
          },{permit:'write',primary:true});
        }
      }
      const saveLabel=!legacy && context.can('write') && !deliveryBooked && !(stockReturn && canBookReturn(job,index))
        ? editLabel(body,container) : null;
      if(stockReturn && !legacy && canBookReturn(job,index)) {
        const target=returnTarget(context.getCartons(),container.type,container.cartonId);
        const id=returnMovementId(job,index);
        const receipt=context.getMovements().find(m=>(m.serverId||m.id)===id &&
          matchesReturnMovement(m,{cartonId:target?.id,kt:job.kt,number:container.number}));
        if(receipt)note(body,'Im ZeroStock-Lager eingebucht.');
        else if(!target)note(body,'Kein eindeutiger Containerartikel im Bestand. Lege den Containertyp als Lagerartikel an und öffne die Retoure erneut.');
        else {
          note(body,'Lagerartikel: '+target.article+' · '+target.name);
          button(body,'Retoure einbuchen',async()=>{
            notice.textContent='Retoure wird synchronisiert und eingebucht …';
            await approve('write','photos');
            const result=await context.bookReturn(job,index);
            await openJob(job.jobId,index);
            notice.textContent=result.pending?'Lagerbuchung wartet auf Synchronisierung.':'Container im ZeroStock-Lager eingebucht.';
          },{permit:'write',primary:true});
        }
      }
      if(context.can('photos')){
        if(container.completedAt&&!Object.keys(container.photos||{}).length)
          note(body,'Der Container ist dokumentiert. Fotos sind nur auf dem Gerät verfügbar, auf dem sie aufgenommen wurden.');
        for(const [i,step] of steps.entries()) {
          const photo=container.photos?.[step.id];
          if(legacy && !photo)continue;
          const row=element('div','result');
          row.append(element('b','',step.code+' · '+step.label));
          note(row,step.hint);
          const actionsRow=actions(row);
          if(photo)button(actionsRow,'Ansehen',()=>preview(job,{container,index,step:step.id,photo},()=>openJob(id,index)));
          if(!legacy && context.can('write')){
            const saveFirst=!container.number && i===0 && Boolean(saveLabel);
            button(actionsRow,photo?'Erneut aufnehmen':'Foto aufnehmen',async()=>{
              if(!saveFirst)return capture(job,index,step);
              // Take a snapshot of the entered values before requesting permissions/network.
              const values=saveLabel.values();
              await approve('photos','write');
              const saved=await saveLabel.save(undefined,values,{reopen:false});
              await capture(saved,index,step);
            },{disabled:!saveFirst&&!captureAllowed(container,steps,i)});
            if(job.mode==='delivery'&&step.id==='filled'&&!photo&&containerReadyToAdvance(container,job.mode)){
              button(actionsRow,'Befülltes Foto später ergänzen',async()=>{
                await openOrder(kt);
                notice.textContent='Vorgang gespeichert. Öffne die Lieferung später für das befüllte Foto.';
              });
            }
            if(saveFirst)note(row,'Das Etikett wird vor dem Öffnen der Kamera gespeichert.');
          }
          body.append(row);
        }
        for(const entry of galleryEntries(job).filter(e=>e.index===index && !steps.some(s=>s.id===e.step))) {
          button(body,entry.step+' ansehen',()=>preview(job,entry,()=>openJob(id,index)));
        }
      }
      const nav=actions(body);
      for(const [i,c] of job.containers.entries())button(nav,(i+1)+'. '+(c.number||'Offen'),()=>openJob(id,i),{
        disabled:i===index || (!legacy && i>index && job.containers.slice(index,i).some(c=>!containerReadyToAdvance(c,job.mode)))
      });
    }
    if(isImportedJob(job) && !legacy)note(body,'Importierter Entwurf: Dokumentation fortsetzen. Ein alter Vorgang wird nicht automatisch ins Lager gebucht.');
    if(job.mode==='delivery')for(const timer of timers.filter(t=>t.jobId===id))addTimerRow(body,timer,()=>openJob(id,index));
    updateTimers();
    const footer=actions(body);
    const archived=isReadOnlyImportedJob(job);
    const canShare=context.can('photos') && (job.mode!=='delivery'||archived||context.can('write'));
    if(canShare)button(footer,'XLSX und Fotos teilen',()=>exportRecord(job),
      {permit:'export',disabled:!exportReady(job)});
    const mailPhotos=galleryEntries(job).length,mailParts=Math.ceil(mailPhotos/mailPhotoBatchSize);
    if(canShare&&mailParts<=1)button(footer,'Fotos per E-Mail teilen',()=>exportRecord(job,{includeWorkbook:false}),
      {permit:'export',disabled:!exportReady(job)||!mailPhotos,primary:true});
    if(canShare&&mailParts>1){
      note(footer,'Für kleine E-Mails sind die Fotos auf '+mailParts+' Teile verteilt.');
      for(let mailPart=0;mailPart<mailParts;mailPart++)
        button(footer,'Fotos per E-Mail · Teil '+(mailPart+1)+'/'+mailParts,()=>exportRecord(job,{includeWorkbook:false,mailPart}),
          {permit:'export',disabled:!exportReady(job)});
    }
    if(canShare)button(footer,'ZIP-Archiv teilen',()=>exportRecord(job,{asArchive:true}),
      {permit:'export',disabled:!exportReady(job)||!galleryEntries(job).length});

  }

  function editLabel(body,container){
    const type=field(body,'Containertyp',container.type||'');
    let picker;
    const used=(number,article)=>job.containers.some((c,i)=>i!==index&&c.number===number&&
      (c.cartonId?c.cartonId===article?.id:c.type===articleCode(article)||c.type===article?.name));
    const selectedArticle=articlePicker(body,type,context.getCartons,{initialId:container.cartonId,onChange:c=>picker?.articleChanged(c)});
    const serial=field(body,'Seriennummer vom Etikett',container.number||'',{autocomplete:'off',maxlength:120});
    picker=serialPicker(body,serial,selectedArticle,()=>job.kt,job.mode,{isUsed:used});
    const row=actions(body);
    const values=()=>({typed:type.value.trim(),number:cleanLabelNumber(serial.value),picked:picker.picked()});
    const save=async(_selected,entered=values(),options)=>{
      const {typed,number}=entered;
      if(!typed){type.focus?.();throw Error('Bitte zuerst den Containertyp eingeben.');}
      if(!number){serial.focus?.();throw Error('Bitte zuerst die Seriennummer vom Etikett eingeben.');}
      if(!validSerial(number)){
        serial.focus?.();throw Error('Die Seriennummer enthält ungültige Zeichen. Bitte direkt vom Etikett neu eintippen.');
      }
      await approve('write');
      const matches=context.getCartons().filter(c=>Object.values(c.containerUnits||{}).some(unit=>unit.number===number));
      const article=selectedArticle();
      if(entered.picked?.number===number &&
         (entered.picked.cartonId!==article?.id ||
          !warehouseContainerSerials(article,job.kt,job.mode).some(unit=>unit.number===number))){
        picker.articleChanged(null);
        throw Error('Die Seriennummer ist in ZeroStock nicht mehr verfügbar. Bitte erneut auswählen.');
      }
      const candidates=matches.filter(c=>[c.name,articleCode(c)].includes(typed)&&(!article||c.id===article.id));
      const match=candidates.length===1?candidates[0]:null;
      if(!(job.mode==='return' && context.bookReturn) && !/^\d{4}$/.test(number) && !match)throw Error('Vierstellige Nummer oder registrierte Seriennummer mit passendem Containertyp verwenden.');
      if(matches.length && !match)throw Error('Containertyp aus dem Seriennummernregister übernehmen: '+matches.map(c=>c.name||c.article).join(', '));
      if(job.containers.some((c,i)=>i!==index && c.number===number && (!match || (c.cartonId ? c.cartonId===match.id : c.type===typed))))throw Error('Container ist im Vorgang bereits erfasst.');
      const changed=structuredClone(job);
      const target=job.mode==='return' && context.bookReturn ?
        returnTarget(context.getCartons(),typed,match?.id||article?.id) : null;
      Object.assign(changed.containers[index],{type:typed,number,cartonId:match?.id || target?.id || article?.id || null});
      return saveAndOpen(changed,options);
    };
    const ocrSuggestions=element('div','actions');row.append(ocrSuggestions);
    button(row,'Etikett scannen',async()=>{await approve('write');ocrSuggestions.replaceChildren();const value=await context.scanSerial();valid();if(value)picker.manual(value);});
    async function applyPhotoOCR() {
      const text=await media.recognizePlate();valid();
      const inventory=context.getCartons().flatMap(article=>Object.values(article.containerUnits||{}).map(unit=>unit.number));
      const candidates=plateCandidates(text,[...new Set([serial.value,...inventory])]);
      if(!candidates.length||candidates.length>20){
        notice.textContent='Kein eindeutiges Etikett erkannt. Kamera näher ans Schild halten oder Seriennummer manuell eingeben.';return;
      }
      if(candidates.length===1){
        picker.manual(candidates[0]);
        notice.textContent='Etikett erkannt. Seriennummer vor dem Übernehmen prüfen.';return;
      }
      notice.textContent='Mehrere Nummern erkannt. Bitte passende Seriennummer auswählen oder eingeben.';
      const selection=element('select');
      selection.setAttribute('aria-label','Erkannte Seriennummer auswählen');
      const none=element('option','','Erkannte Nummer wählen');none.value='';selection.append(none);
      for(const value of candidates){const option=element('option','',value);option.value=value;selection.append(option);}
      ocrSuggestions.append(selection);
      button(ocrSuggestions,'Erkannte Nummer einsetzen',async()=>{
        await approve('write');
        if(!candidates.includes(selection.value))throw Error('Zuerst eine erkannte Nummer auswählen.');
        picker.manual(selection.value);ocrSuggestions.replaceChildren();
      });
    }
    button(row,'Schild live scannen',async()=>{
      await approve('photos','write');
      ocrSuggestions.replaceChildren();
      const number=await media.scanLivePlate();valid();
      if(number===null){await applyPhotoOCR();return;}
      if(!number)return;
      picker.manual(number);
      notice.textContent='Seriennummer erkannt. Bitte vor dem Übernehmen prüfen.';
    },{permit:'photos'});
    button(row,'Schild per OCR lesen',async()=>{
      await approve('photos','write');ocrSuggestions.replaceChildren();await applyPhotoOCR();
    },{permit:'photos'});
    button(row,'Etikett übernehmen',()=>save());
    return {save,values};
  }

  async function saveAndOpen(record,{reopen=true}={}){
    record.updatedAt=Date.now();record.currentIndex=index;
    const saved=await store.saveJob(record.kt,record,{expectedRevision:record.revision});
    if(reopen)await openJob(saved.jobId,index);
    return saved;
  }
  async function capture(record,position,step) {
    await approve('photos','write');
    const changed=structuredClone(record), c=changed.containers[position], steps=stepsForMode(record.mode);
    const stepIndex=steps.findIndex(s=>s.id===step.id);
    if(!captureAllowed(c,steps,stepIndex))throw Error('Foto-Reihenfolge beachten.');
    const filename=c.number+'_'+step.code+'.jpg';
    let photo;
    try{photo=await media.capturePhoto({uid:context.user.uid,jobId:record.jobId,container:c.number,stepId:step.id,filename});}
    catch(error){if(record!==job&&live)await openJob(record.jobId,position);throw error;}
    if(!photo){if(record!==job)await openJob(record.jobId,position);return;}
    notice.textContent='Foto wird gespeichert …';
    await approve('photos','write');
    c.photos={...c.photos,[step.id]:photo};
    c.completedAt=containerComplete(c,steps)?Date.now():null;
    await saveAndOpen(changed);
    notice.textContent=c.completedAt?'Container vollständig dokumentiert.':step.label+' gespeichert.';
  }
  async function preview(record,entry,returnTo){
    await approve('photos');
    const url=await media.preview(entry.photo);valid();
    const body=page(entry.container.number+' · '+entry.step);
    back(body,returnTo);
    const img=element('img');img.alt=entry.step+' · Container '+entry.container.number;
    img.style.maxWidth='100%';img.src=url;body.append(img);
    note(body,date(entry.photo.capturedAt));
    const steps=stepsForMode(record.mode), i=steps.findIndex(s=>s.id===entry.step);
    const legacy=isReadOnlyImportedJob(record);
    if(!legacy && i>=0 && captureAllowed(entry.container,steps,i) && context.can('write')){
      button(actions(body),'Foto entfernen',async()=>{
        await approve('photos','write');
        const changed=structuredClone(record), c=changed.containers[entry.index];
        delete c.photos[entry.step];c.completedAt=null;
        index=entry.index;await saveAndOpen(changed);
      });
    }
  }
  async function exportRecord(record,options){
    await approve('export','photos');
    if(!exportReady(record))throw Error('Vorgang zuerst vollständig dokumentieren.');
    const archived=isReadOnlyImportedJob(record);
    const startsLogger=record.mode==='delivery'&&!archived;
    if(startsLogger)await approve('write');
    if(options?.includeWorkbook===false)notice.textContent='Kleine Fotoanhänge werden vorbereitet …';
    await media.exportJob(record,options);
    valid();
    let warning='';
    if(startsLogger){
      await approve('write');
      const changed=structuredClone(record);
      const meta=changed.deliveryMeta??={};
      const id=meta.loggerReminderId||'logger-'+record.jobId;
      const timers=await store.getTimers(record.kt);
      const started=meta.loggerTimerStartedAt||Date.now();
      const existing=timers.find(timer=>timer.id===id||timer.jobId===record.jobId);
      const timer=existing||{id,jobId:record.jobId,kt:record.kt,reference:record.reference,
        createdAt:started,dueAt:meta.loggerDueAt||started+loggerDuration,confirmedAt:null};
      Object.assign(meta,{loggerReminderId:timer.id,loggerTimerStartedAt:timer.createdAt,loggerDueAt:timer.dueAt});
      const result=await store.completeExport(changed,timer);
      if(!result.timer.confirmedAt&&result.timer.dueAt>Date.now()){
        try{await media.scheduleLogger(result.timer);}
        catch(e){warning=' · Android-Benachrichtigung nicht eingerichtet; Countdown läuft in der App.';}
      }
    }
    await openJob(record.jobId,index);notice.textContent='Dateien zum Teilen bereitgestellt.'+warning;
  }
  async function importPage(){
    await approve('import');
    const body=page('Backup importieren');back(body);
    const input=field(body,'Container-Track-Backup auswählen','',{type:'file',accept:'.ctbackup'});
    input.onchange=()=>{sourceFile=input.files[0];report=null;linkFields.clear();reviewedLinks.clear();details.replaceChildren();};
    const details=element('div');body.append(details);
    button(body,'Testmigration prüfen',async()=>{
      await approve('import');
      if(!sourceFile)throw Error('Zuerst eine Backup-Datei auswählen.');
      report=null;
      for(const [id,input] of linkFields){
        const value=input.value.trim();
        if(value)reviewedLinks.set(id,value);else reviewedLinks.delete(id);
      }
      const links=Object.fromEntries(reviewedLinks);
      const prepared=await migration.prepareImport(sourceFile,{store,media,uid:context.user.uid,links});valid();
      report=prepared;details.replaceChildren();linkFields.clear();
      const summary=prepared.report;
      note(details,[summary.jobs+' Vorgänge',summary.photos+' Fotos',summary.timers+' Timer',
        summary.inserted+' neu',summary.duplicates+' Duplikate',summary.conflicts+' Konflikte'].join(' · '));
      note(details,summary.resumable+' fortsetzbar · '+summary.archived+' im Archiv');
      if(summary.unmapped?.length)note(details,'KT-Nummern anhand des echten Auftrags prüfen. Eine alte Return Number ist nicht automatisch die Order.');
      for(const r of summary.unmapped||[]){
        const input=field(details,(r.kind==='timer'?'KT zur Logger-Erinnerung ':'KT zum Vorgang ')+(r.reference||r.id),links[r.id]||'',{placeholder:'Order'});
        linkFields.set(r.id,input);input.addEventListener('input',()=>{report=null;});
      }
      if(summary.canCommit)button(details,'Geprüftes Backup importieren',async()=>{
        await approve('import');
        if(report!==prepared)throw Error('Datei und Zuordnungen erneut prüfen.');
        const result=await prepared.commit();
        report=null;sourceFile=null;linkFields.clear();reviewedLinks.clear();await overview();
        notice.textContent='Import abgeschlossen · '+(result?.inserted??summary.inserted)+' neu · '+(result?.duplicates??summary.duplicates)+' Duplikate.';
      },{permit:'import',primary:true});
    },{permit:'import'});
  }
  void run(overview);
  return ()=>{live=false;media.closeScanner?.();clearInterval(ticker);document.removeEventListener('visibilitychange',onVisible);sourceFile=null;report=null;linkFields.clear();root.replaceChildren();root.removeAttribute('aria-busy');};
}
