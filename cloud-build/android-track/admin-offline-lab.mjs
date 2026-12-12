const project='demo-zerostock-offline-proof',uid='demo-admin';
const canonical32=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(value);
const exact=(row,keys)=>row&&typeof row==='object'&&!Array.isArray(row)&&Object.keys(row).length===keys.length&&keys.every(key=>Object.hasOwn(row,key));

export function labRequest(value,deviceId,now=Date.now()){
  if(typeof value!=='string'||value.length>512)throw Error('Ungültige Testanfrage.');
  const row=JSON.parse(value);
  if(!exact(row,['project','uid','deviceId','nonce','issuedAt','expiresAt'])||
    row.project!==project||row.uid!==uid||row.deviceId!==deviceId||!canonical32(deviceId)||!canonical32(row.nonce)||
    ![now,row.issuedAt,row.expiresAt].every(Number.isSafeInteger)||row.issuedAt<0||
    row.issuedAt>now||row.expiresAt<=now||row.expiresAt-row.issuedAt>300000)
    throw Error('Testanfrage passt nicht zu diesem Gerät oder ist abgelaufen.');
  return row;
}
export function labResponse(row){
  if(!exact(row,['publicKey','signature'])||typeof row.publicKey!=='string'||typeof row.signature!=='string'||
    !/^[A-Za-z0-9_-]{94,174}$/.test(row.publicKey)||!/^[A-Za-z0-9_-]{86,107}$/.test(row.signature))
    throw Error('Ungültiger Testnachweis.');
  return JSON.stringify({publicKey:row.publicKey,signature:row.signature});
}

export function mountAdminOfflineLab(device,authCard){
  if(!authCard||authCard.querySelector('#adminOfflineLab'))return;
  const el=(tag,value)=>{const n=document.createElement(tag);if(value)n.textContent=value;return n;};
  const panel=el('details');panel.id='adminOfflineLab';
  const note=el('p','Nur Demo. Kein Login und keine echte Freigabe. Daten bleiben auf diesem Gerät, bis du sie selbst zeigst.');
  const identityButton=el('button','Test-Gerätekennung anzeigen');
  const challenge=el('textarea');challenge.rows=3;challenge.maxLength=512;challenge.autocomplete='off';challenge.spellcheck=false;
  const challengeLabel=el('label','Testanfrage (JSON)');challengeLabel.append(challenge);
  const prove=el('button','Testanfrage bestätigen');
  const output=el('textarea');output.readOnly=true;output.rows=4;output.hidden=true;
  output.setAttribute('aria-label','Gerätekennung oder Testnachweis');
  const status=el('p');status.setAttribute('role','status');
  for(const button of [identityButton,prove]){button.type='button';button.className='btn';}
  panel.append(el('summary','Gerätenachweis testen'),note,identityButton,challengeLabel,prove,status,output);
  authCard.append(panel);
  let generation=0;
  const clear=()=>{generation++;output.value='';output.hidden=true;status.textContent='';};
  panel.addEventListener('toggle',()=>{if(!panel.open){clear();challenge.value='';}});
  document.addEventListener('visibilitychange',()=>{if(document.hidden){clear();challenge.value='';}});
  const run=async callback=>{
    clear();const token=generation;const current=()=>generation===token&&panel.open&&!document.hidden;
    identityButton.disabled=prove.disabled=true;
    try{
      const data=await callback(current);
      if(current()){output.value=data;output.hidden=false;}
    }catch{if(current())status.textContent='Kein Nachweis. Testdaten, Gültigkeit und Geräteschutz prüfen.';}
    finally{identityButton.disabled=prove.disabled=false;}
  };
  identityButton.onclick=()=>run(async()=> {
    const identity=await device.publicIdentity();
    if(!canonical32(identity?.deviceId))throw Error('Ungültige Gerätekennung.');
    return identity.deviceId;
  });
  prove.onclick=()=>run(async current=>{
    const raw=challenge.value;
    const {deviceId}=await device.publicIdentity();
    if(!current())throw Error('Test abgebrochen.');
    const row=labRequest(raw,deviceId);
    return labResponse(await device.prepareOfflineLabProof({request:JSON.stringify(row)}));
  });
}
