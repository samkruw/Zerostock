// Firebase Admin receives this adapter only on the trusted server.
export function createFirebaseRepository(database){
  const root=database.ref('containerTrack');
  return {
    async transact(work){
      await root.get();
      let result;
      const transaction=await root.transaction(value=>{
        const state=value||{};
        result=work(state);
        return state;
      },undefined,false);
      if(!transaction.committed)throw Object.assign(Error('Transaktion abgebrochen.'),{status:409});
      return result;
    }
  };
}
