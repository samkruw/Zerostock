import {datedJobKey,datedJobId,matchingDatedJob,operationDateAt,jobDate,formatOperationDate} from './job-date.mjs';
import {startJob, stepsForMode, containerComplete, captureAllowed, galleryEntries, mayExport} from './workflow.mjs';
import {canBookReturn, returnMovementId, returnTarget, matchesReturnMovement} from './return-stock.mjs';
import {normalizeKT, warehouseLinks, suggestWarehouseContainers} from './model.mjs';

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
function note(parent,text) {parent.append(element('p','note',text));}
function date(value) {return value?new Date(value).toLocaleString('de-CH'):'–';}
function label(job) {return (job.mode==='return'?'Retoure':'Lieferung')+' · '+job.reference+(jobDate(job)?' · '+formatOperationDate(jobDate(job)):'');}
function message(err) {return err?.message || 'Vorgang konnte nicht abgeschlossen werden.';}

export function mountTrack(root, context) {
  const {store,media,migration}=context;
  let live=true, busy=false, kt='', job=null, index=0, query='', selectedStep=null;
  let report=null, sourceFile=null;
  const fields=new Map();
  const linkFields=new Map();
  const notice=element('p','note'); notice.setAttribute('role','status');
  const screen=element('div'); root.replaceChildren(notice,screen);
  function valid() {if(!live) throw Error('Sitzung beendet.');}
  async function approve(...permissions) {
    for(const p of permissions) {
      valid(); if(!context.can(p) || await context.approve(p)===false) throw Error('Berechtigung fehlt.');
    }
    valid();
  }
  async function run(action) {
    if (busy || !live) return;
    busy=true; root.setAttribute('aria-busy','true'); notice.textContent='';
    try {await action();}
    catch(error) {if(live) notice.textContent=message(error);}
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
    valid(); const {outer,body}=panel(title);screen.replaceChildren(outer); return body;
  }
  function actions(parent) {const row=element('div','actions');parent.append(row);return row;}
  function back(parent,action=overview) {button(actions(parent),'Zurück',action);}
  async function overview() {
    await approve('read');
    const orders=await store.listOrders(); const jobs=await store.listJobs();
    valid(); const body=page('KT-Aufträge');
    const search=field(body,'Auftrag, Referenz oder Container suchen',query,{type:'search'});
    const row=actions(body);
    button(row,'Lieferung erfassen',()=>setup('delivery'),{permit:'write',primary:true});
    button(row,'Retoure erfassen',()=>setup('return'),{permit:'write'});
    button(row,'Backup importieren',importPage,{permit:'import'});
    button(row,'Synchronisieren',async()=>{await approve('read');const result=await context.sync();await overview();notice.textContent=result.blocked?'Einige Änderungen warten auf Berechtigungen oder eine Konfliktklärung.':'Synchronisierung abgeschlossen.';});
    const results=element('div','serialList');body.append(results);
    function filter() {
      query=search.value; const term=query.trim().toLocaleLowerCase();
      results.replaceChildren();
      for(const entry of orders) {
        const key=entry.kt;
        const related=jobs.filter(j=>j.kt===key);
        const values=[key,...related.flatMap(j=>[j.reference,jobDate(j),formatOperationDate(jobDate(j)),j.deliveryMeta?.order,j.returnMeta?.order,j.deliveryMeta?.zrh,
          ...(j.containers||[]).flatMap(c=>[c.number,c.type])])];
        if (!values.some(v=>String(v??'').toLocaleLowerCase().includes(term))) continue;
        button(results,key+' · '+related.length+' Vorgänge',()=>openOrder(key));
      }
      if(!results.childElementCount)note(results,term?'Keine passenden Aufträge.':'Keine lokalen KT-Aufträge.');
    }
    search.addEventListener('input',filter);filter();
  }
  async function openOrder(key) {
    await approve('read');
    const order=await store.getOrder(key); if(!order)throw Error('Auftrag nicht verfügbar.');
    kt=order.kt;const body=page('Auftragsansicht · '+kt); back(body);
    const create=actions(body);
    button(create,'Lieferung hinzufügen',()=>setup('delivery',kt),{permit:'write'});
    button(create,'Retoure hinzufügen',()=>setup('return',kt),{permit:'write'});
    const jobs=order.jobs||[];
    for(const record of jobs)button(body,label(record)+' · '+record.containers.length+' Container',()=>openJob(record.jobId));
    if(!jobs.length)note(body,'Noch keine Lieferungen oder Retouren.');
    const warehouse=warehouseLinks(kt,{movements:context.getMovements(),cartons:context.getCartons()},jobs);
    body.append(element('h4','','Lagerbewegungen'));
    if(!warehouse.movements.length)note(body,'Keine passenden Bewegungen im geladenen Journal.');
    for(const move of warehouse.movements)note(body,[date(move.ts),move.article||move.cartonId,move.type,String(move.qty??''),move.reference].filter(Boolean).join(' · '));
    body.append(element('h4','','Artikel und Container'));
    for(const item of warehouse.articles)note(body,[item.article,item.name,item.location,'Bestand '+item.stock].filter(Boolean).join(' · '));
    for(const record of jobs) for(const c of record.containers) {
      if(c.number)note(body,[c.type,c.number].filter(Boolean).join(' · '));
    }
    body.append(element('h4','','Fotos'));
    for(const record of jobs)for(const entry of galleryEntries(record)){
      button(body,[entry.container.number,entry.step].join(' · '),()=>preview(record,entry,()=>openOrder(kt)),{permit:'photos'});
    }
    body.append(element('h4','','Logger'));
    for(const timer of order.timers||[]) {
      note(body,[timer.reference||kt,date(timer.dueAt),timer.confirmedAt?'Bestätigt':'Offen'].join(' · '));
      if(!timer.confirmedAt)button(body,'Logger-Start bestätigen',async()=>{
        await approve('write'); await store.saveTimer({...timer,confirmedAt:Date.now()});await media.cancelLogger(timer);await openOrder(kt);
      },{permit:'write',disabled:Date.now()<timer.dueAt});
    }
    body.append(element('h4','','Auftragshistorie'));
    for(const e of order.history||[])note(body,[date(e.at||e.ts||e.createdAt),e.action||e.type||e.kind,e.reference||e.jobId].filter(Boolean).join(' · '));
  }
  async function setup(mode,preset='') {
    await approve('write');const body=page(mode==='return'?'Retoure erfassen':'Lieferung erfassen');
    back(body,preset?()=>openOrder(preset):overview);
    const form=element('form','formgrid');body.append(form);
    const inputs={};
    for(const [name,text,value] of [
      ['kt','KT-Nummer',preset],['reference',mode==='return'?'Return Number':'Order Number',''],
      ['order','Order',''],['type','Containertyp',''],['additionalWork','Zusatzarbeiten',''],['quick','Quick','']
    ]) inputs[name]=field(form,text,value,{required:'required'});
    inputs.operationDate=field(form,mode==='return'?'Retourendatum':'Lieferdatum',operationDateAt(Date.now()),{type:'date',required:'required'});
    const count=field(form,'Anzahl Container','1',{type:'number',required:'required',min:'1',max:'50',step:'1'});
    const stopped=mode==='return'?field(form,'Logger am Container gestoppt','',{type:'checkbox',required:'required'}):null;
    const submit=element('button','btn primary','Vorgang anlegen');submit.type='submit';form.append(submit);
    form.addEventListener('submit',e=>{e.preventDefault();void run(async()=>{
      await approve('write');
      const input=Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.value.trim()]));
      input.kt=normalizeKT(input.kt);
      const key=datedJobKey(input.kt,mode,input.operationDate,input.reference);
      const jobId=await datedJobId(key);
      const openDuplicate=async existing=>{
        await openJob(existing.jobId);
        notice.textContent='Diesen Vorgang gibt es bereits. Vorhandenen Vorgang geöffnet.';
      };
      const existing=await store.getJob(jobId)||matchingDatedJob(await store.listJobs(),key);
      if(existing)return openDuplicate(existing);
      const newJob=startJob({...input,mode,count:count.valueAsNumber,loggerStoppedAt:stopped?.checked?Date.now():null},jobId,Date.now());
      try{
        const saved=await store.saveJob(input.kt,newJob,{expectedRevision:0});await openJob(saved.jobId);
      }catch(e){
        const duplicate=await store.getJob(jobId);
        if(!duplicate)throw e;
        await openDuplicate(duplicate);
      }
    });});
  }
  async function openJob(id, selectedIndex) {
    await approve('read');
    const loaded=await store.getJob(id);
    if(!loaded)throw Error('Vorgang nicht verfügbar.');
    job=loaded; kt=job.kt;
    index=Math.max(0,Math.min(selectedIndex ?? job.currentIndex ?? 0,job.containers.length-1));
    const body=page(label(job));
    back(body,()=>openOrder(kt));
    const meta=job.mode==='delivery'?job.deliveryMeta:job.returnMeta;
    note(body,[kt,meta?.order,meta?.additionalWork,meta?.quick].filter(Boolean).join(' · '));
    const steps=stepsForMode(job.mode);
    const legacy=Boolean(job.imported || job.legacySource || job.legacy || job.source==='migration');
    const container=job.containers[index];
    if(container) {
      body.append(element('h4','','Container '+(index+1)+' von '+job.containers.length));
      note(body,[container.type,container.number].filter(Boolean).join(' · ')||'Etikett ausstehend');
      const stockReturn=job.mode==='return' && context.bookReturn;
      if(!legacy && context.can('write') && !(stockReturn && canBookReturn(job,index))) editLabel(body,container);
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
            await approve('write','photos');
            const result=await context.bookReturn(job,index);
            await openJob(job.jobId,index);
            notice.textContent=result.pending?'Lagerbuchung wartet auf Synchronisierung.':'Container im ZeroStock-Lager eingebucht.';
          },{permit:'write',primary:true});
        }
      }
      if(context.can('photos')){
        for(const [i,step] of steps.entries()) {
          const photo=container.photos?.[step.id];
          if(legacy && !photo)continue;
          const row=element('div','result');
          row.append(element('b','',step.code+' · '+step.label));
          note(row,step.hint);
          const actionsRow=actions(row);
          if(photo)button(actionsRow,'Ansehen',()=>preview(job,{container,index,step:step.id,photo},()=>openJob(id,index)));
          if(!legacy && context.can('write'))button(actionsRow,photo?'Erneut aufnehmen':'Foto aufnehmen',
            ()=>capture(job,index,step),{disabled:!captureAllowed(container,steps,i)});
          body.append(row);
        }
        for(const entry of galleryEntries(job).filter(e=>e.index===index && !steps.some(s=>s.id===e.step))) {
          button(body,entry.step+' ansehen',()=>preview(job,entry,()=>openJob(id,index)));
        }
      }
      const nav=actions(body);
      for(const [i,c] of job.containers.entries())button(nav,(i+1)+'. '+(c.number||'Offen'),()=>openJob(id,i),{
        disabled:i===index || (!legacy && i>index && job.containers.slice(index,i).some(c=>!containerComplete(c,steps)))
      });
    }
    const footer=actions(body);
    if(context.can('photos') && (job.mode!=='delivery'||context.can('write')))button(footer,'XLSX und Fotos teilen',()=>exportRecord(job),
      {permit:'export',disabled:!mayExport(job),primary:true});
    if(context.can('photos') && (job.mode!=='delivery'||context.can('write')))button(footer,'Fotos per E-Mail teilen',()=>exportRecord(job,{includeWorkbook:false}),
      {permit:'export',disabled:!mayExport(job)||!galleryEntries(job).length});
  }

  function editLabel(body,container){
    const type=field(body,'Containertyp',container.type||'');
    const serial=field(body,'Seriennummer vom Etikett',container.number||'',{autocomplete:'off',maxlength:120});
    const row=actions(body);
    const suggestions=suggestWarehouseContainers(job.kt,{cartons:context.getCartons(),movements:context.getMovements()});
    if(suggestions.length){
      const select=element('select');
      select.setAttribute('aria-label','Container aus ZeroStock wählen');
      const initial=element('option','','Container aus ZeroStock wählen');
      initial.value='';select.append(initial);
      for(const [i,unit] of suggestions.entries()){
        const option=element('option','',[unit.number,unit.type,unit.article].filter(Boolean).join(' · '));
        option.value=String(i);select.append(option);
      }
      row.append(select);
      button(row,'Aus ZeroStock übernehmen',async()=>{
        await approve('write');
        const unit=select.value===''?null:suggestions[Number(select.value)];
        if(!unit) throw Error('Zuerst einen Container aus ZeroStock wählen.');
        const current=suggestWarehouseContainers(job.kt,{cartons:context.getCartons(),movements:context.getMovements()});
        if(!current.some(c=>c.cartonId===unit.cartonId && c.number===unit.number && c.type===unit.type)) {
          throw Error('Die Zuordnung in ZeroStock hat sich geändert. Bitte Auftrag erneut öffnen.');
        }
        type.value=unit.type;serial.value=unit.number;
        await save(unit);
      });
    }
    const save=async(selected)=>{
      await approve('write');
      const typed=type.value.trim(), number=serial.value.trim();
      if(!typed||!number||number.length>120||/[\x00-\x1f\x7f]/.test(number)||/[\uD800-\uDFFF]/u.test(number))throw Error('Containertyp und Etikettennummer eingeben.');
      const matches=context.getCartons().filter(c=>Object.values(c.containerUnits||{}).some(unit=>unit.number===number));
      const match=matches.find(c=>[c.name,c.article].includes(typed) && (!selected || c.id===selected.cartonId));
      if(!(job.mode==='return' && context.bookReturn) && !/^\d{4}$/.test(number) && !match)throw Error('Vierstellige Nummer oder registrierte Seriennummer mit passendem Containertyp verwenden.');
      if(matches.length && !match)throw Error('Containertyp aus dem Seriennummernregister übernehmen: '+matches.map(c=>c.name||c.article).join(', '));
      if(job.containers.some((c,i)=>i!==index && c.number===number && (!match || (c.cartonId ? c.cartonId===match.id : c.type===typed))))throw Error('Container ist im Vorgang bereits erfasst.');
      const changed=structuredClone(job);
      const target=job.mode==='return' && context.bookReturn ?
        returnTarget(context.getCartons(),typed,match?.id) : null;
      Object.assign(changed.containers[index],{type:typed,number,cartonId:match?.id || target?.id || null});
      await saveAndOpen(changed);
    };
    button(row,'Etikett scannen',async()=>{await approve('write');const value=await context.scanSerial();valid();if(value)serial.value=value;});
    button(row,'Schild per OCR lesen',async()=>{await approve('photos','write');const value=await media.recognizePlate();valid();if(value)serial.value=value;else notice.textContent='Kein eindeutiges Etikett erkannt. Nummer prüfen und eingeben.';},{permit:'photos'});
    button(row,'Etikett übernehmen',()=>save());
  }

  async function saveAndOpen(record){
    record.updatedAt=Date.now();record.currentIndex=index;
    const saved=await store.saveJob(record.kt,record,{expectedRevision:record.revision});
    await openJob(saved.jobId,index);
  }
  async function capture(record,position,step) {
    await approve('photos','write');
    const changed=structuredClone(record), c=changed.containers[position], steps=stepsForMode(record.mode);
    const stepIndex=steps.findIndex(s=>s.id===step.id);
    if(!captureAllowed(c,steps,stepIndex))throw Error('Foto-Reihenfolge beachten.');
    const filename=c.number+'_'+step.code+'.jpg';
    const photo=await media.capturePhoto({uid:context.user.uid,jobId:record.jobId,container:c.number,stepId:step.id,filename});
    if(!photo)return;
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
    const legacy=Boolean(record.imported||record.legacySource||record.legacy||record.source==='migration');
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
    if(!mayExport(record))throw Error('Vorgang zuerst vollständig dokumentieren.');
    if(record.mode==='delivery')await approve('write');
    await media.exportJob(record,options);
    valid();
    if(record.mode==='delivery'){
      await approve('write');
      const changed=structuredClone(record);
      const meta=changed.deliveryMeta??={};
      const id=meta.loggerReminderId||'logger-'+record.jobId;
      const timers=await store.getTimers(record.kt);
      const started=meta.loggerTimerStartedAt||Date.now();
      const existing=timers.find(timer=>timer.id===id||timer.jobId===record.jobId);
      const timer=existing||{id,jobId:record.jobId,kt:record.kt,reference:record.reference,
        createdAt:started,dueAt:meta.loggerDueAt||started+30*60*1000,confirmedAt:null};
      Object.assign(meta,{loggerReminderId:timer.id,loggerTimerStartedAt:timer.createdAt,loggerDueAt:timer.dueAt});
      const result=await store.completeExport(changed,timer);
      if(!result.timer.confirmedAt)await media.scheduleLogger(result.timer);
    }
    await openJob(record.jobId,index);notice.textContent='Dateien zum Teilen bereitgestellt.';
  }
  async function importPage(){
    await approve('import');
    const body=page('Backup importieren');back(body);
    const input=field(body,'Container-Track-Backup auswählen','',{type:'file',accept:'.ctbackup'});
    input.onchange=()=>{sourceFile=input.files[0];report=null;linkFields.clear();details.replaceChildren();};
    const details=element('div');body.append(details);
    button(body,'Testmigration prüfen',async()=>{
      await approve('import');
      if(!sourceFile)throw Error('Zuerst eine Backup-Datei auswählen.');
      report=null;
      const links=Object.fromEntries([...linkFields].map(([id,input])=>[id,input.value.trim()]));
      const prepared=await migration.prepareImport(sourceFile,{store,media,uid:context.user.uid,links});valid();
      report=prepared;details.replaceChildren();linkFields.clear();
      const summary=prepared.report;
      note(details,[summary.jobs+' Vorgänge',summary.photos+' Fotos',summary.timers+' Timer',
        summary.inserted+' neu',summary.duplicates+' Duplikate',summary.conflicts+' Konflikte'].join(' · '));
      for(const r of summary.unmapped||[]){
        const input=field(details,'KT zu '+r.reference,links[r.id]||'');
        linkFields.set(r.id,input);input.addEventListener('input',()=>{report=null;});
      }
      if(summary.canCommit)button(details,'Geprüftes Backup importieren',async()=>{
        await approve('import');
        if(report!==prepared)throw Error('Datei und Zuordnungen erneut prüfen.');
        const result=await prepared.commit();
        report=null;sourceFile=null;linkFields.clear();await overview();
        notice.textContent='Import abgeschlossen · '+(result?.inserted??summary.inserted)+' neu · '+(result?.duplicates??summary.duplicates)+' Duplikate.';
      },{permit:'import',primary:true});
    },{permit:'import'});
  }
  void run(overview);
  return ()=>{live=false;sourceFile=null;report=null;linkFields.clear();root.replaceChildren();root.removeAttribute('aria-busy');};
}
