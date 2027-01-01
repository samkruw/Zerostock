// Memory-only inventory cache. Every reuse requires a newly verified small
// device read gate. Full read responses carry their own atomic warehouseVersion.
const project='zerostock-v6-produktiv',uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const fail=(code='WAREHOUSE_ACCESS_PENDING')=>Object.assign(Error(code),{code});
export function createProductionSnapshotCache({getAuth,getEpoch,getRole,readGate,read}){
  let cached,sequence=0;
  function clear(){sequence++;cached=null;}
  async function get(uid,{force=false}={}){
    const auth=getAuth(),user=auth?.currentUser,epoch=getEpoch(),role=getRole(),seq=++sequence;
    const current=()=>auth?.app?.options?.projectId===project&&getAuth()===auth&&auth.currentUser===user&&user?.uid===uid&&
      Number.isSafeInteger(epoch)&&epoch>=0&&getEpoch()===epoch&&getRole()===role&&seq===sequence;
    const check=()=>{if(!current())throw fail();};
    try{
      check();
      const gate=await readGate();check();
      if(gate?.status!=='approved'||gate.role!==role||!['admin','employee','customer'].includes(role)||
         !/^[A-Za-z0-9_-]{43}$/.test(gate.deviceId||'')||!uuid.test(gate.warehouseVersion||''))throw fail();
      if(!force&&cached?.auth===auth&&cached.user===user&&cached.epoch===epoch&&cached.role===role&&cached.deviceId===gate.deviceId&&cached.version===gate.warehouseVersion)
        return structuredClone(cached.value);
      const value=await read(uid);check();
      if(!value||!uuid.test(value.warehouseVersion||''))throw fail('WAREHOUSE_SYNC_RETRY');
      cached={auth,user,epoch,role,deviceId:gate.deviceId,version:value.warehouseVersion,value:structuredClone(value)};
      return structuredClone(cached.value);
    }catch(error){if(seq===sequence)clear();throw error;}
  }
  return {read:get,clear};
}
