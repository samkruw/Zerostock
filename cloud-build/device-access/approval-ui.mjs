function element(doc,tag,text){
  const node=doc.createElement(tag);
  if(text!==undefined)node.textContent=String(text);
  return node;
}
function header(doc,root,title,hint){
  const titleNode=element(doc,'h2',title),hintNode=element(doc,'p',hint);
  const live=element(doc,'p');live.setAttribute('role','status');
  const content=element(doc,'div');content.className='device-approval-content';
  root.replaceChildren(titleNode,hintNode,live,content);
  return {live,content,titleNode,hintNode};
}
function button(doc,parent,text,action,primary=false){
  const b=element(doc,'button',text);b.type='button';b.className=primary?'btn primary':'btn';
  b.addEventListener('click',action);parent.append(b);return b;
}
function row(doc,list,title,detail){
  const item=element(doc,'li');item.className='device-approval-row';
  item.append(element(doc,'strong',title),element(doc,'p',detail));
  list.append(item);return item;
}
const platform=value=>value==='android'?'Android':'Browser';

export function mountAdminDevices(root,{client,confirmRevoke}){
  const doc=root.ownerDocument,{live,content}=header(doc,root,'Benutzer & Geräte','Prüfe den Code auf dem neuen Gerät, bevor du eine Anfrage freigibst.');
  let disposed=false,busy=false;
  const refresh=button(doc,root,'Aktualisieren',()=>run());
  function render({requests,devices}){
    const pending=element(doc,'ul'),approved=element(doc,'ul');
    for(const r of requests){
      const item=row(doc,pending,r.user+' · '+r.label,platform(r.platform)+' · Prüfcode '+r.code);
      button(doc,item,'Freigeben',()=>run(()=>client.approve(r.requestId),'Gerät freigegeben.'),true);
    }
    for(const d of devices){
      const item=row(doc,approved,d.user+' · '+d.label,platform(d.platform));
      button(doc,item,'Gerät sperren',()=>{
        if(confirmRevoke(d))return run(()=>client.revoke(d.id),'Gerät gesperrt.');
      });
    }
    content.replaceChildren(element(doc,'h3','Offene Freigaben'),requests.length?pending:element(doc,'p','Keine offenen Anfragen.'),
      element(doc,'h3','Freigegebene Geräte'),devices.length?approved:element(doc,'p','Keine freigegebenen Geräte.'));
  }
  async function run(action,success){
    if(disposed||busy)return;
    busy=true;refresh.disabled=true;content.setAttribute('aria-busy','true');
    let changed=false;
    try{
      if(action){await action();changed=true;}
      const data=await client.list();
      if(disposed)return;
      render(data);live.textContent=success||'';
    }catch{
      if(!disposed)live.textContent=changed?success+' Liste konnte nicht aktualisiert werden.':
        'Aktion nicht möglich. Prüfe deine Freigabe und aktualisiere die Liste.';
    }finally{busy=false;if(!disposed){refresh.disabled=false;content.removeAttribute('aria-busy');}}
  }
  const ready=run();
  return {ready,dispose(){disposed=true;root.replaceChildren();}};
}
export function mountDeviceRequest(root,{client,label,platform:devicePlatform,isCurrent=()=>true,onApproved=()=>{},pollMs=5000,checkOnMount=false,schedule=setTimeout,cancel=clearTimeout,translate=v=>v}){
  const doc=root.ownerDocument,{live,content,titleNode,hintNode}=header(doc,root,translate('Gerät freigeben'),translate('Bitte einen Admin, das neue Gerät in ZeroStock freizugeben.'));
  let disposed=false,busy=false,timer,expiresAt=0,lastText='',lastCode='';
  const request=button(doc,content,translate('Freigabe anfragen'),()=>run(true),true);
  const code=element(doc,'strong');content.append(code);
  const setLive=value=>{lastText=value;live.textContent=translate(value);};
  const setCode=value=>{lastCode=value;code.textContent=value?translate('Prüfcode')+' '+value:'';};
  const updateLanguage=()=>{titleNode.textContent=translate('Gerät freigeben');hintNode.textContent=translate('Bitte einen Admin, das neue Gerät in ZeroStock freizugeben.');request.textContent=translate('Freigabe anfragen');setLive(lastText);setCode(lastCode);};
  doc.defaultView?.addEventListener('zerostock-language',updateLanguage);
  function stop(){cancel(timer);timer=undefined;}
  async function run(submit){
    if(disposed||busy||!isCurrent())return;
    stop();busy=true;request.disabled=true;
    try{
      const r=await (submit?client.request({label,platform:devicePlatform}):client.status());
      if(disposed||!isCurrent())return;
      expiresAt=r.expiresAt||0;
      if(r.status==='pending'){
        setLive('Warte auf Freigabe.');
        setCode(r.code);
        timer=schedule(()=>run(false),Math.max(10,Math.min(pollMs,expiresAt-Date.now())));
      }else{
        setCode('');
        if(r.status==='approved'){setLive('Gerät freigegeben.');onApproved(r);request.hidden=true;}
        else if(r.status==='revoked'){setLive('Gerät gesperrt. Bitte Admin kontaktieren.');request.hidden=true;}
        else setLive('Keine offene Anfrage.');
      }
    }catch{
      if(!disposed&&isCurrent()){
        if(!submit&&expiresAt>Date.now()){
          setLive('Verbindung wird erneut geprüft.');
          timer=schedule(()=>run(false),pollMs);
        }else{setCode('');setLive('Freigabe konnte nicht geprüft werden. Bitte erneut versuchen.');}
      }
    }finally{busy=false;if(!disposed)request.disabled=Boolean(timer);}
  }
  const ready=checkOnMount?run(false):Promise.resolve();
  return {ready,dispose(){disposed=true;stop();doc.defaultView?.removeEventListener('zerostock-language',updateLanguage);root.replaceChildren();}};
}

// App adapter: mount on the existing ZeroStock "Mehr" page after a configured
// approval transport is available. Never expose a dead menu in existing builds.
export function attachZeroStockDeviceAccess({doc=document,client,getProfile,device,confirmRevoke,onApproved,checkOnMount=false}){
  const menu=doc.querySelector('#moreView .moreMenu');
  if(!client||!menu)return ()=>{};
  const owner=getProfile()?.uid;
  if(!owner)return ()=>{};
  let dialog,section;
  const current=()=>getProfile()?.uid===owner&&getProfile()?.active===true;
  function close(){
    section?.dispose();section=null;
    if(dialog){if(dialog.open)dialog.close();dialog.remove();dialog=null;}
  }
  const access=button(doc,menu,'Benutzer & Geräte',()=>{
    if(!current()||dialog)return;
    dialog=element(doc,'dialog');dialog.setAttribute('aria-label','Benutzer & Geräte');
    dialog.className='device-approval-dialog panel';
    dialog.style.cssText='width:min(94vw,38rem);max-height:85vh;padding:1rem;overflow:auto';
    button(doc,dialog,'Schliessen',close);
    const body=element(doc,'div');dialog.append(body);
    dialog.addEventListener('close',close);
    doc.body.append(dialog);dialog.showModal();
    if(getProfile().role==='admin'&&device.approved){
      section=mountAdminDevices(body,{client,confirmRevoke:row=>current()&&confirmRevoke(row)});
    }else{
      section=mountDeviceRequest(body,{client,label:device.label,platform:device.platform,isCurrent:current,onApproved,checkOnMount});
    }
  });
  return ()=>{close();access.remove();};
}
