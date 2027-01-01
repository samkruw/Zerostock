// Existing catalogue operations through the signed browser warehouse
// challenge. Device/user administration and opening stock remain Android-only.
import {t} from './browser-i18n.mjs';
import {configurationMaterials} from '../overrides/src/articles.mjs';
export function mountBrowserCatalog({doc,isAdmin,getSnapshot,mutate}){
 const by=id=>doc.getElementById(id),dialog=by('webCatalogDialog'),form=by('webCatalogForm'),note=by('webCatalogNotice');
 let context=null,busy=false;
 function close(){context=null;if(dialog.open)dialog.close();form.reset();by('webMaterialRows').replaceChildren();by('webContainerTarget').replaceChildren();note.textContent='';}
 function options(select,articles,selected){
  select.replaceChildren(...articles.map(a=>{const o=doc.createElement('option');o.value=a.id;o.textContent=a.article+' · '+a.name;return o;}));
  if(articles.some(a=>a.id===selected))select.value=selected;
 }
 const articles=()=>getSnapshot()?.cartons||[];
 function addRow(value={},kind=by('webInstructionKind').value){
  const div=doc.createElement('div');div.className='webMaterialRow';
  const select=doc.createElement('select');select.setAttribute('aria-label',t('Material'));options(select,articles().filter(a=>kind!=='container'||a.kind==='plate'),value.cartonId);
  const qty=doc.createElement('input');qty.setAttribute('aria-label',t('Menge pro Einheit'));qty.type='number';qty.min='1';qty.step='1';qty.value=value.qty??1;
  const remove=doc.createElement('button');remove.type='button';remove.className='btn';remove.textContent='×';remove.setAttribute('aria-label',t('Material entfernen'));remove.onclick=()=>div.remove();
  div.append(select,qty,remove);by('webMaterialRows').append(div);
 }
 function kindChanged(){
  const kind=by('webInstructionKind').value;by('webContainerChoice').hidden=kind!=='container';
  options(by('webContainerTarget'),articles().filter(a=>a.kind==='container'),by('webContainerTarget').value);
  by('webMaterialRows').replaceChildren();addRow({},kind);
 }
 function start(type,record=null,duplicate=false){
  if(!isAdmin()||busy)return;close();
  context={type,record:duplicate?null:record,archiveId:null};by('webArticleFields').hidden=type!=='article';by('webInstructionFields').hidden=type!=='instruction';by('webCatalogArchive').hidden=!(type==='article'&&record);
  by('webCatalogTitle').textContent=type==='article'?(record?t('Artikel bearbeiten'):t('Artikel anlegen')):(duplicate?t('Konfiguration duplizieren'):record?t('Konfiguration bearbeiten'):t('Konfiguration anlegen'));
  if(type==='article'){
   for(const [input,key,fallback] of [['webArticleNumber','article',''],['webArticleKind','kind','carton'],['webArticleName','name',''],['webArticleLocation','location',''],['webArticleExternal','externalRef',''],['webArticleMin','min',0],['webArticleWarn','warn',0]])by(input).value=record?.[key]??fallback;
   by('webArticleNumber').disabled=by('webArticleKind').disabled=Boolean(record);
  }else{
   by('webInstructionName').value=record?.name?(duplicate?record.name+' Kopie':record.name):'';
   by('webInstructionKind').value=record?.kind||'packing';by('webInstructionKind').disabled=Boolean(record&&!duplicate);
   by('webInstructionDescription').value=record?.description||'';by('webInstructionVersion').value=record?.version||'1.0';by('webInstructionActive').checked=record?.active!==false;
   kindChanged();
   if(record){by('webContainerTarget').value=record.containerId||'';by('webMaterialRows').replaceChildren();for(const row of record.materials||[])if(record.kind!=='container'||row.cartonId!==record.containerId)addRow(row,record.kind);}
  }
  dialog.showModal();
 }
 const value=id=>by(id).value.trim();
 function articleCommand(old){
  const article=value('webArticleNumber'),name=value('webArticleName'),location=value('webArticleLocation'),kind=value('webArticleKind');
  const min=Number(by('webArticleMin').value),warn=Number(by('webArticleWarn').value);
  if(!article||!name||!location||!Number.isSafeInteger(min)||min<0||!Number.isSafeInteger(warn)||warn<min)throw Error('Artikel, Bezeichnung, Lagerplatz und Bestandsgrenzen prüfen.');
  return {type:'article',mode:old?'edit':'create',articleId:old?.id||article.replace(/[.#$/\[\]]/g,'_'),article,name,location,kind,warn,min,externalRef:value('webArticleExternal'),...(old?{expectedRevision:old.catalogRevision??0}:{})};
 }
 function instructionCommand(old){
  const name=value('webInstructionName'),kind=value('webInstructionKind'),version=value('webInstructionVersion')||'1.0';
  let materials=[...by('webMaterialRows').children].map(row=>({cartonId:row.querySelector('select').value,qty:Number(row.querySelector('input').value)}));
  if(!name||!materials.length||materials.some(m=>!m.cartonId||!Number.isSafeInteger(m.qty)||m.qty<1)||new Set(materials.map(m=>m.cartonId)).size!==materials.length)throw Error('Name und Materialmengen prüfen.');
  const containerId=kind==='container'?value('webContainerTarget'):undefined;
  if(kind==='container')materials=configurationMaterials(containerId,materials,articles());
  return {type:'instruction',mode:old?'edit':'create',id:old?.id||name.replace(/[.#$/\[\]]/g,'_'),name,description:value('webInstructionDescription'),version,active:by('webInstructionActive').checked,kind,materials,...(containerId?{containerId}:{}),...(old?{expectedRevision:old.instructionRevision??0}:{})};
 }
 async function submit(command,success){
  if(!isAdmin()||busy||!context)return;const actor=context;busy=true;by('webCatalogSave').disabled=by('webCatalogArchive').disabled=true;
  try{
   const result=await mutate(command);
   if(context!==actor||!isAdmin())return;
   if(result.status===success){close();return;}
   const messages={'article-conflict':'Artikel wurde geändert. Bitte neu öffnen.','instruction-conflict':'Konfiguration wurde geändert. Bitte neu öffnen.',
    'article-exists':'Artikel existiert bereits. Bitte Bestand prüfen.','instruction-exists':'Konfiguration existiert bereits. Bitte prüfen.',
    'instruction-materials':'Materialien prüfen.','archive-blocked':'Artikel hat Bestand, Serien, offene Buchungen oder Konfigurationsreferenzen.'};
   note.textContent=messages[result.status]||'Aktion nicht bestätigt. Bitte neu prüfen.';
  }catch(e){if(context===actor&&isAdmin())note.textContent=e.message||'Ergebnis unklar. Bitte erneut prüfen.';}
  finally{busy=false;by('webCatalogSave').disabled=by('webCatalogArchive').disabled=false;}
 }
 form.onsubmit=event=>{event.preventDefault();if(!context||!isAdmin())return;try{const command=context.type==='article'?articleCommand(context.record):instructionCommand(context.record);void submit(command,context.type==='article'?'article-saved':'instruction-saved');}catch(e){note.textContent=e.message;}};
 by('webCatalogArchive').onclick=()=>{
  const old=context?.record;if(context?.type!=='article'||!old||!isAdmin())return;
  if(!doc.defaultView.confirm('Artikel '+old.article+' archivieren? Die Bewegungs-Historie bleibt erhalten.'))return;
  context.archiveId??=crypto.randomUUID();void submit({type:'archive',articleId:old.id,operationId:context.archiveId,expectedRevision:old.catalogRevision??0},'article-archived');
 };
 by('webCatalogClose').onclick=close;dialog.oncancel=event=>{event.preventDefault();close();};
 by('webInstructionKind').onchange=kindChanged;by('webMaterialAdd').onclick=()=>{if(isAdmin()&&by('webMaterialRows').children.length<100)addRow();};
 return {article:record=>start('article',record),instruction:(record,duplicate=false)=>start('instruction',record,duplicate),close,dispose:close};
}
