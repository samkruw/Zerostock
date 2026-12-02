// Keep a live server-side snapshot so Firebase's first transaction callback has
// the actual grants instead of an empty local cache.
export function createFirebaseRepository(database){
  const root=database.ref('containerTrack');
  let ready;
  function warm(){
    if(!ready)ready=new Promise((resolve,reject)=>{
      const receive=()=>resolve();
      root.on('value',receive,error=>{
        root.off('value',receive);
        ready=undefined;
        reject(error);
      });
    });
    return ready;
  }
  return {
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
