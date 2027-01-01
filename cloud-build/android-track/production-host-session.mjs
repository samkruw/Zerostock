// A profile is not a device approval. Offline access is only the bounded
// native ledger's in-memory lease, never a cached Firebase profile alone.
export function createProductionHostSession({getAuth,getEpoch,isOnline,isForeground=()=>true,client,publish,clear,offline,publishOffline,schedule=setTimeout,cancel=clearTimeout,pollMs=60000}){
  let active,timer,flight,revision=0,cycle=0,mode='locked';
  const valid=s=>Boolean(s&&active===s&&s.revision===revision&&getAuth()===s.auth&&s.auth?.currentUser===s.user&&getEpoch()===s.epoch);
  function stop(){revision++;cycle++;active=null;flight=null;cancel(timer);timer=undefined;mode='locked';offline?.close();clear('locked');}
  function deny(reason){offline?.close();clear(reason);}
  async function refresh(){
    const s=active;if(!valid(s))return;
    cancel(timer);
    if(!isForeground()){cycle++;flight=null;mode='hidden';clear('hidden');return;}
    if(!isOnline()){
      const check=++cycle;flight=null;mode='offline';
      try{
        if(!offline||typeof publishOffline!=='function')throw Error();
        const snapshot=await offline.readOffline(s.user.uid);
        if(valid(s)&&check===cycle&&!isOnline()&&isForeground()){
          if(!Number.isFinite(snapshot.expiresInMs)||snapshot.expiresInMs<=0)throw Error();
          publishOffline(s.user,snapshot);
          timer=schedule(refresh,Math.max(1,Math.min(pollMs,snapshot.expiresInMs)));
        }
      }catch{if(valid(s)&&check===cycle&&!isOnline())clear('offline');}
      return;
    }
    if(mode!=='online'){const wasOffline=mode==='offline'||mode==='hidden';mode='online';cycle++;flight=null;if(wasOffline)clear('checking');}
    if(flight)return flight;
    const check=cycle,current=()=>valid(s)&&check===cycle&&isOnline()&&isForeground();
    const run=(async()=>{
      try{
        const profile=await client.profile(s.user.uid);if(!current())return;
        if(!profile||profile.uid!==s.user.uid||profile.active!==true){deny('denied');return;}
        const device=await client.approval.status();if(!current())return;
        if(!['approved','not-requested','pending','revoked'].includes(device?.status)||(device.status==='approved'&&device.role&&device.role!==profile.role)){deny('denied');return;}
        if(device.status!=='approved'||profile.role==='customer')offline?.close();
        publish(s.user,profile,device.status==='approved');
      }catch(error){if(current())deny(error?.code==='PROFILE_DENIED'||[401,403].includes(error?.status)?'denied':'unavailable');}
      finally{if(current())timer=schedule(refresh,pollMs);}
    })();
    flight=run;try{await run;}finally{if(flight===run)flight=null;}
  }
  async function start(user){
    stop();const auth=getAuth(),epoch=getEpoch();
    if(!user?.uid||auth?.currentUser!==user||!Number.isSafeInteger(epoch)||epoch<0){clear('denied');return;}
    active={auth,user,epoch,revision};return refresh();
  }
  return {start,refresh,stop};
}
