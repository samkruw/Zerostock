import {canBookReturn,canBookDelivery,returnMovementId,returnTarget} from './return-stock.mjs';
import {isWarehouseField} from './warehouse-field.mjs';
import {isWarehouseRehearsal} from './warehouse-rehearsal.mjs';

export function createTrackOperations({config,shell,session:s,gateway,stageTrackBooking,isOnline}){
  const staged=isWarehouseRehearsal(config)||isWarehouseField(config);
  const legacy=Boolean(config.pilotProjectId)&&config.warehouseStaging!==true&&!config.warehouseFieldProjectId;
  if(!legacy&&!(staged&&typeof stageTrackBooking==='function'))return {};
  const result={};
  for(const mode of ['return','delivery']){
    const returned=mode==='return', key=returned?'bookReturn':'bookDelivery';
    if(!staged&&typeof shell[key]!=='function')continue;
    result[key]=async(job,index)=>{
      await s.approve('write');
      if(returned)await s.approve('photos');
      if(!isOnline()||!shell.state().connected)throw Error(returned?'Zum Einbuchen bitte online gehen.':'Zum Ausbuchen bitte online gehen.');
      const synced=await s.store.sync();
      if(synced.blocked)throw Error('Vorgang noch nicht synchronisiert. Bitte Konflikte prüfen.');
      const mayBook=()=>s.can('write')&&(!returned||s.can('photos'));
      let current=await s.store.getJob(job.jobId);
      if(!mayBook()||!(returned?canBookReturn(current,index):canBookDelivery(current,index))||
          current.revision!==job.revision)throw Error('Vorgang erneut öffnen und Etikett prüfen.');
      const c=current.containers[index],target=returnTarget(shell.state().cartons,c.type,c.cartonId);
      if(!target)throw Error('Kein eindeutiger Containerartikel im ZeroStock-Bestand.');
      if(!c.cartonId){
        const locked=structuredClone(current);
        locked.containers[index].cartonId=target.id;
        const saved=await s.store.saveJob(current.kt,locked,{expectedRevision:current.revision});
        const confirmed=await s.store.sync();
        current=await s.store.getJob(job.jobId);
        if(confirmed.blocked||current?.revision!==saved.revision||current?.containers[index]?.cartonId!==target.id)
          throw Error('Lagerzuordnung noch nicht bestätigt. Vorgang erneut öffnen.');
      }
      if(!mayBook())throw Error('Berechtigung fehlt.');
      const id=returnMovementId(current,index);
      if(staged)return stageTrackBooking({id,jobId:current.jobId,index,revision:current.revision,mode},s.uid);
      return shell[key]({id,cartonId:target.id,kt:current.kt,number:c.number},s.uid);
    };
  }
  result.canCorrectDate=()=>s.grant?.features?.dateCorrection===true;
  result.correctDate=async(job,date)=>{
    if(!isOnline()||!shell.state().connected)throw Error('Für die Datumskorrektur bitte online gehen.');
    await s.approve('write');
    if(!result.canCorrectDate())throw Error('Datumskorrektur ist für diese Sitzung nicht verfügbar.');
    if((await s.store.sync()).blocked)throw Error('Vorgang zuerst vollständig synchronisieren.');
    const current=await s.store.getJob(job.jobId);
    if(!s.can('write')||!current||current.revision!==job.revision)throw Error('Vorgang erneut öffnen.');
    const receipt=await gateway.request('correctJobDate',{id:current.jobId,date,baseRevision:current.revision,eventId:crypto.randomUUID()});
    await s.store.sync();
    const updated=await s.store.getJob(current.jobId);
    if(!updated||updated.revision<receipt.revision||updated.operationDate!==date)throw Error('Bitte synchronisieren und Datum erneut prüfen.');
    return updated;
  };
  return result;
}
