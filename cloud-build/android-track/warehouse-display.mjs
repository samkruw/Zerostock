// The protected inventory view has no offline or direct database fallback.
export function createWarehouseDisplay({getSession,read,publish,clear,schedule=setTimeout,cancel=clearTimeout,now=Date.now,pollMs=30000,maxAgeMs=45000}){
  let revision=0,timer,expiry,flight,closed=true,loadedAt=0;
  const same=(candidate,session)=>!closed&&candidate===revision&&
    getSession()?.uid===session.uid&&getSession()?.epoch===session.epoch&&getSession()?.online===true;
  function stop(){revision++;closed=true;flight=null;cancel(timer);cancel(expiry);timer=expiry=undefined;loadedAt=0;clear('locked');}
  async function refresh(){
    if(closed)return;
    const session=getSession();
    if(!session?.uid||!session.online){stop();return;}
    if(flight)return flight;
    const candidate=revision;
    cancel(timer);
    const promise=(async()=>{
      try{
        const snapshot=await read(session.uid);
        if(!same(candidate,session))return;
        loadedAt=now();
        publish(snapshot);
        cancel(expiry);
        expiry=schedule(()=>{if(same(candidate,session)&&now()-loadedAt>=maxAgeMs)clear('expired');},maxAgeMs);
      }catch(error){
        if(!same(candidate,session))return;
        cancel(expiry);
        clear(error?.code==='WAREHOUSE_ACCESS_PENDING'?'denied':'unavailable');
      }finally{
        if(same(candidate,session))timer=schedule(refresh,pollMs);
      }
    })();
    flight=promise;
    try{await promise;}finally{if(flight===promise)flight=null;}
  }
  return {stop,refresh,start(){closed=false;return refresh();}};
}
