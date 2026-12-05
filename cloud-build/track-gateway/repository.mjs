// Keep a live server-side snapshot so Firebase's first transaction callback has
// the actual grants instead of an empty local cache.
export function createFirebaseRepository(database,path='containerTrack'){
  const root=database.ref(path);
  let ready,listener;
  function warm(){
    if(!ready)ready=new Promise((resolve,reject)=>{
      const receive=()=>resolve();
      listener=receive;
      root.on('value',receive,error=>{
        root.off('value',receive);
        ready=undefined;listener=undefined;
        reject(error);
      });
    });
    return ready;
  }
  return {
    close(){if(listener)root.off('value',listener);ready=undefined;listener=undefined;},
    async transact(work){
      await warm();
      let result,failure;
      const transaction=await root.transaction(value=>{
        const state=value||{};
        result=undefined;failure=undefined;
        try{result=work(state);return state;}
        catch(error){failure=error;return undefined;}
      },undefined,false);
      if(!transaction.committed)throw failure||Object.assign(Error('Transaktion abgebrochen.'),{status:409});
      return result;
    }
  };
}
