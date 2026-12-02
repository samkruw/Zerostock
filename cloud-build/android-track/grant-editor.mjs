const labels = {read:'Container Track öffnen',write:'Aufträge bearbeiten',photos:'Fotos erfassen',export:'Exportieren und teilen',upload:'Fotos hochladen',import:'Backups importieren'};
function el(tag,text) {
  const item = document.createElement(tag);
  if (text) item.textContent=text;
  return item;
}
export function attachGrantEditor({gateway,getUser,getProfile,getUsers}) {
  const owner = getUser()?.uid, section = document.getElementById('usersView');
  if (!section || !owner || getProfile()?.role !== 'admin') return () => {};
  const panel=el('div'); panel.className='panel body';
  const open=el('button','Container-Track-Berechtigungen'); open.type='button'; open.className='btn';
  const editor=el('div'); editor.className='authForm';
  const status=el('p'); status.className='note'; status.setAttribute('role','status');
  panel.append(open,editor,status); section.append(panel);
  const current=()=>panel.isConnected && getUser()?.uid===owner && getProfile()?.role==='admin';
  let version=0;
  open.onclick=()=>{
    version++; editor.replaceChildren(); status.textContent='';
    if(!current())return;
    const employees=getUsers().filter(u=>u.role==='employee' && u.active!==false);
    if(!employees.length){status.textContent='Keine aktiven Mitarbeiter vorhanden.'; return;}
    const select=el('select'),label=el('label','Mitarbeiter');label.append(select);
    for(const employee of employees){
      const option=el('option',employee.name||employee.email||employee.id);
      option.value=employee.id; select.append(option);
    }
    const rights=el('div'); rights.className='authForm'; editor.append(label,rights);
    async function load(){
      const uid=select.value, token=++version; rights.replaceChildren();status.textContent='';
      try{
        const values=await gateway.request('getGrants',{uid});
        if(!current()||version!==token)return;
        const inputs={};
        for(const [key,name] of Object.entries(labels)){
          const row=el('label'),box=el('input'); box.type='checkbox';box.checked=values[key]===true;
          row.append(box,document.createTextNode(' '+name));rights.append(row);inputs[key]=box;
        }
        function adjust(){
          for(const [key,box] of Object.entries(inputs))if(key!=='read'){
            box.disabled=!inputs.read.checked;if(box.disabled)box.checked=false;
          }
        }
        inputs.read.onchange=adjust;adjust();
        const save=el('button','Berechtigungen speichern');save.type='button';save.className='btn primary'; rights.append(save);
        save.onclick=async()=>{
          save.disabled=true;
          const permissions=Object.fromEntries(Object.entries(inputs).map(([k,box])=>[k,box.checked]));
          try{await gateway.request('setGrants',{uid,permissions}); if(current()&&token===version)status.textContent='Berechtigungen gespeichert.';}
          catch{if(current()&&token===version)status.textContent='Speichern fehlgeschlagen.';}
          finally{save.disabled=false;}
        };
      }catch{if(current()&&token===version)status.textContent='Berechtigungen konnten nicht geladen werden.';}
    }
    select.onchange=load;load();
  };
  return ()=>{version++;panel.remove();};
}
