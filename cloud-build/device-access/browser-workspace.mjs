import {t} from './browser-i18n.mjs';
import {kindLabel,stockStatus,movementLabel,plan,findArticleMatches,exportRows,csv,excel} from './browser-workspace-model.mjs';
import {mountBrowserCatalog} from './browser-catalog.mjs';
export function mountBrowserWorkspace({doc,getUser,chooseArticle,mutateCatalog}){
 const by=id=>doc.getElementById(id),win=doc.defaultView;
 let snapshot=null,accessRole=null,disposed=false,active='dashboard',selectedContainer=null,stream=null,scanGeneration=0,frame=0,labelArticle=null,initialLabelChecked=false;
 const valid=()=>!disposed&&Boolean(getUser())&&snapshot!==null&&!doc.hidden&&win.navigator.onLine!==false;
 const isAdmin=()=>valid()&&accessRole==='admin';
 const catalog=mountBrowserCatalog({doc,isAdmin,getSnapshot:()=>snapshot,mutate:mutateCatalog});
 const element=(tag,text,cls)=>{const e=doc.createElement(tag);if(text!==undefined)e.textContent=String(text??'');if(cls)e.className=cls;return e;};
 const button=(text,click)=>{const b=element('button',text,'btn');b.type='button';b.onclick=()=>{if(valid())click();};return b;};
 const tableRow=values=>{const tr=element('tr');for(const value of values){const td=element('td');if(value?.nodeType)td.append(value);else td.textContent=String(value??'');tr.append(td);}return tr;};
 const warning=c=>{const status=stockStatus(c);return element('span',t(status),'status '+(status==='Kritisch'?'crit':status==='Warnung'?'warn':'ok'));};
 const search=(v,q)=>String(v??'').toLocaleLowerCase().includes(q.toLocaleLowerCase());
 function stopCamera(){scanGeneration++;if(frame)win.cancelAnimationFrame(frame);frame=0;stream?.getTracks().forEach(t=>t.stop());stream=null;const video=by('webVideo');video.srcObject=null;video.hidden=true;}
 function show(view){
  if(!['dashboard','stock','scan','config','planner','journal','tasks','exports'].includes(view))return;
  if(view!=='scan')stopCamera();active=view;
  doc.querySelectorAll('[data-web-panel]').forEach(p=>{p.classList.toggle('active',p.dataset.webPanel===view);});
  doc.querySelectorAll('[data-web-view]').forEach(b=>b.classList.toggle('active',b.dataset.webView===view));
  by('webPageTitle').textContent=t({dashboard:'Dashboard',stock:'Bestand',scan:'QR scannen',config:'Konfigurationen',planner:'Planner',journal:'Bewegungen',tasks:'Aufgaben',exports:'Export'}[view]);
 }
 function book(id,serial){show('dashboard');chooseArticle(id,serial);}
 function serialRows(id){
  selectedContainer=id;const c=snapshot?.cartons.find(r=>r.id===id),root=by('webSerialRows');root.replaceChildren();
  by('webSerialTitle').textContent=c?c.article+' · '+c.name:t('Container auswählen');
  for(const unit of Object.values(c?.containerUnits||{})){
   const row=element('div',undefined,'webListRow'),text=element('div');
   text.append(element('code',unit.number),element('small',t({in:'Im Lager',out:'Ausgeliefert',shrink:'Schwund'}[unit.status]||unit.status)+' · '+(unit.reference||'—')));
   row.append(text,button(t('Buchen'),()=>book(c.id,unit.number)));root.append(row);
  }
  if(!root.children.length)root.append(element('p',t('Keine Seriennummern geladen.'),'note'));
 }
 function renderStock(){
  if(!valid())return;
  const q=by('webSearch').value.trim(),rows=by('webStockRows');rows.replaceChildren();
  const filtered=snapshot.cartons.filter(c=>[c.id,c.article,c.name,c.location,...Object.values(c.containerUnits||{}).map(u=>u.number)].some(v=>search(v,q)));
  for(const c of filtered){
    const actions=element('div',undefined,'actions');actions.append(button(t('Buchen'),()=>book(c.id)));
    if(c.kind==='container')actions.append(button(t('Serien'),()=>serialRows(c.id)));actions.append(button(t('QR'),()=>showLabel(c)));if(isAdmin())actions.append(button(t('Bearbeiten'),()=>catalog.article(c)));
    rows.append(tableRow([c.article,c.name,c.location||'—',c.stock,warning(c),actions]));
  }
  if(!filtered.length)rows.append(tableRow(['Keine Artikel','—','—','—','—','—']));
  if(selectedContainer&&snapshot.cartons.some(c=>c.id===selectedContainer))serialRows(selectedContainer);
 }
 function closeLabel(){
  labelArticle=null;const dialog=by('webLabelDialog');if(dialog.open)dialog.close();
  by('webLabelQR').replaceChildren();for(const id of ['webLabelTitle','webLabelName','webLabelLocation','webLabelCode'])by(id).textContent='';
 }
 function showLabel(article){
  if(!valid()||typeof win.QRCode!=='function')return;
  closeLabel();labelArticle=article;
  const code=win.location.origin+'/browser/#box='+encodeURIComponent(article.id);
  by('webLabelTitle').textContent=article.article;by('webLabelName').textContent=article.name;by('webLabelLocation').textContent=article.location||'';by('webLabelCode').textContent=code;
  new win.QRCode(by('webLabelQR'),{text:code,width:200,height:200,colorDark:'#102d29',colorLight:'#ffffff',correctLevel:win.QRCode.CorrectLevel.M});
  by('webLabelDialog').showModal();
 }
 by('webLabelClose').onclick=closeLabel;by('webLabelDialog').addEventListener('cancel',event=>{event.preventDefault();closeLabel();});
 by('webLabelPrint').onclick=()=>{if(valid()&&labelArticle)win.print();};
 by('webLabelDownload').onclick=()=>{
  if(!valid()||!labelArticle)return;const canvas=by('webLabelQR').querySelector('canvas');if(!canvas)return;
  const a=element('a');a.href=canvas.toDataURL('image/png');a.download='ZeroStock_QR_'+labelArticle.article.replace(/[^A-Za-z0-9_-]/g,'_')+'.png';a.click();
 };
 function renderJournal(){
  if(!valid())return;const q=by('webJournalSearch').value.trim(),root=by('webJournalRows');root.replaceChildren();
  for(const m of snapshot.movements.filter(m=>[m.article,m.reference,m.partner,m.userName,...(m.serialNumbers||[])].some(v=>search(v,q)))){
   const article=element('div');article.append(element('b',m.article),element('small',(m.serialNumbers||[]).join(', ')));
   root.append(tableRow([new Date(m.ts||0).toLocaleString('de-CH'),article,t(movementLabel(m.type)),m.qty,m.stockAfter,m.reference||'—',m.userName||'—']));
  }
 }
 function renderPlan(){
  if(!valid())return;const instruction=snapshot.instructions.find(i=>i.id===by('webInstruction').value&&i.active),root=by('webPlanResult');root.replaceChildren();
  if(!instruction){root.append(element('p',t('Keine aktive Konfiguration.'),'note'));return;}
  try{
   const r=plan(instruction,snapshot.cartons,Number(by('webPlanQty').value));
   root.append(element('h4',r.canFulfill?t('Auftrag möglich'):t('Auftrag nicht möglich')),element('p',t('Maximale Kapazität:')+' '+r.capacity+' · '+(by('webPlanRef').value.trim()||instruction.name),'note'));
   for(const line of r.lines)root.append(element('p',line.article+' · '+t('benötigt')+' '+line.required+' · '+t('verfügbar')+' '+line.available+(line.missing?' · '+t('fehlt')+' '+line.missing:''),line.missing?'red':''));
  }catch(e){root.append(element('p',e.message||'Konfiguration prüfen.','note'));}
 }
 function renderConfigurations(){
  const root=by('webConfigRows'),select=by('webInstruction'),previous=select.value;root.replaceChildren();select.replaceChildren();
  for(const i of snapshot.instructions){
   let cap=0;try{cap=plan(i,snapshot.cartons,1).capacity;}catch{}
   const row=element('div',undefined,'webListRow'),txt=element('div');txt.append(element('b',i.name),element('small',(i.description||'')+' · v'+(i.version||'1')+' · '+(i.kind==='container'?'Container':'Packing')+(' · '+t(i.active?'aktiv':'inaktiv'))));
   row.append(txt,element('strong',cap));if(isAdmin()){const actions=element('div',undefined,'actions');actions.append(button(t('Bearbeiten'),()=>catalog.instruction(i)),button(t('Duplizieren'),()=>catalog.instruction(i,true)));row.append(actions);}root.append(row);
   if(i.active){const option=element('option',i.name);option.value=i.id;select.append(option);}
  }
  if(snapshot.instructions.some(i=>i.id===previous&&i.active))select.value=previous;
  renderPlan();
 }
 function renderDashboard(){
  const counts={OK:0,Warnung:0,Kritisch:0};for(const c of snapshot.cartons)counts[stockStatus(c)]++;
  by('webCount').textContent=snapshot.cartons.length;by('webOK').textContent=counts.OK;by('webWarn').textContent=counts.Warnung;by('webCritical').textContent=counts.Kritisch;
  const recent=by('webRecent');recent.replaceChildren();for(const m of snapshot.movements.slice(0,6)){const row=element('div',undefined,'webListRow');const txt=element('div');txt.append(element('b',m.article||'—'),element('small',new Date(m.ts||0).toLocaleString('de-CH')+' · '+t(movementLabel(m.type))));row.append(txt,element('strong',m.qty));recent.append(row);}
  if(!recent.children.length)recent.append(element('p',t('Noch keine Bewegungen.'),'note'));
  const tasks=by('webTasks');tasks.replaceChildren();
  for(const c of snapshot.cartons.filter(a=>stockStatus(a)!=='OK')){const row=element('div',undefined,'webListRow'),txt=element('div');txt.append(element('b',c.article+' · '+c.name),element('small',stockStatus(c)+' · Bestand '+c.stock+' · Minimum '+(c.min??'—')));row.append(txt,button(t('Buchen'),()=>book(c.id)));tasks.append(row);}
  if(!tasks.children.length)tasks.append(element('p',t('Keine Bestandswarnungen.'),'note'));
 }
 function scan(code){
  if(!valid())return;const hits=findArticleMatches(snapshot.cartons,code),root=by('webScanResults');root.replaceChildren();
  if(hits.length===1){book(hits[0].article.id,hits[0].serial);return;}
  for(const h of hits)root.append(button(h.article.article+' · '+(h.serial||h.article.name),()=>book(h.article.id,h.serial)));
  by('webScanNotice').textContent=hits.length?t('Passenden Artikel auswählen.'):t('Unbekannter Code. Neue Seriennummer beim Eingang erfassen.');
 }
 async function startCamera(){
  stopCamera();if(!valid())return;const token=scanGeneration,notice=by('webScanNotice');
  if(typeof win.BarcodeDetector!=='function'){notice.textContent=t('Dieser Browser unterstützt keinen direkten Scan. Bitte Code manuell eingeben.');return;}
  try{
   const detector=new win.BarcodeDetector({formats:['qr_code','ean_8','ean_13','code_128','code_39','data_matrix']});
   const media=await win.navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}}});
   if(!valid()||token!==scanGeneration||active!=='scan'){media.getTracks().forEach(t=>t.stop());return;}
   stream=media;const video=by('webVideo');video.srcObject=stream;video.hidden=false;await video.play();
   const tick=async()=>{if(!valid()||token!==scanGeneration){stopCamera();return;}try{const codes=await detector.detect(video);if(token!==scanGeneration||!valid())return;if(codes.length&&codes[0].rawValue){stopCamera();scan(codes[0].rawValue);return;}}catch{}
    if(token===scanGeneration)frame=win.requestAnimationFrame(tick);};
   frame=win.requestAnimationFrame(tick);
  }catch{if(valid()&&token===scanGeneration){notice.textContent=t('Kamera nicht verfügbar. Code manuell eingeben.');stopCamera();}}
 }
 function download(type){
  if(!valid()||(type==='backup'&&!isAdmin()))return;const rows=exportRows(snapshot),date=new Date().toISOString().slice(0,10);
  const content=type==='excel'?excel({Bestand:rows.stock,Serien:rows.serials,Bewegungen:rows.moves}):type==='backup'?JSON.stringify({format:'ZeroStock Snapshot',createdAt:new Date().toISOString(),scope:'Geladene Daten, max. 200 Bewegungen',cartons:snapshot.cartons,instructions:snapshot.instructions,movements:snapshot.movements},null,2):csv(rows[type]);
  const blob=new Blob([content],{type:type==='excel'?'application/vnd.ms-excel':type==='backup'?'application/json':'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=element('a');
  a.href=url;a.download='ZeroStock_'+type+'_'+date+(type==='excel'?'.xls':type==='backup'?'.json':'.csv');doc.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 for(const b of doc.querySelectorAll('[data-web-view]'))b.onclick=()=>show(b.dataset.webView);
 by('webSearch').oninput=renderStock;by('webJournalSearch').oninput=renderJournal;
 by('webInstruction').onchange=by('webPlanQty').oninput=by('webPlanRef').oninput=renderPlan;
 by('webScanForm').onsubmit=e=>{e.preventDefault();scan(by('webScanCode').value);};
 by('webCameraStart').onclick=startCamera;by('webCameraStop').onclick=stopCamera;
 for(const b of doc.querySelectorAll('[data-export]'))b.onclick=()=>download(b.dataset.export);
 by('webAddArticle').onclick=()=>{if(isAdmin())catalog.article();};by('webAddInstruction').onclick=()=>{if(isAdmin())catalog.instruction();};
 function publish(data,role){
  if(disposed||!getUser()||doc.hidden||win.navigator.onLine===false)return;
  if(accessRole==='admin'&&role!=='admin')catalog.close();accessRole=role;snapshot=structuredClone(data);for(const b of doc.querySelectorAll('[data-web-admin]'))b.hidden=!isAdmin();by('webConnection').textContent=t('Online · Gerätefreigabe geprüft');
  for(const b of doc.querySelectorAll('[data-export]'))b.disabled=false;
  renderDashboard();renderStock();renderConfigurations();renderJournal();
  if(!initialLabelChecked){initialLabelChecked=true;const hash=new URLSearchParams(win.location.hash.slice(1)).get('box');if(hash){const c=snapshot.cartons.find(a=>a.id===hash);if(c)book(c.id);}}
 }
 function clear(){
  snapshot=null;accessRole=null;selectedContainer=null;stopCamera();closeLabel();catalog.close();for(const b of doc.querySelectorAll('[data-web-admin]'))b.hidden=true;
  for(const id of ['webRecent','webStockRows','webSerialRows','webConfigRows','webInstruction','webPlanResult','webJournalRows','webScanResults','webTasks'])by(id).replaceChildren();
  for(const id of ['webSearch','webJournalSearch','webPlanRef','webScanCode'])by(id).value='';
  for(const id of ['webCount','webOK','webWarn','webCritical'])by(id).textContent='–';
  by('webSerialTitle').textContent=t('Container auswählen');by('webConnection').textContent=t('Lagerdaten werden nach Online-Geräteprüfung angezeigt.');
  for(const b of doc.querySelectorAll('[data-export]'))b.disabled=true;
 }
 const languageChanged=()=>{show(active);if(valid()){renderDashboard();renderStock();renderConfigurations();renderJournal();}};
 win.addEventListener('zerostock-language',languageChanged);
 show('dashboard');clear();
 return {publish,clear,dispose(){disposed=true;win.removeEventListener('zerostock-language',languageChanged);clear();}};
}
