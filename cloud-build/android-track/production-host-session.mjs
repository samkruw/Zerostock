// Current-session controller. It deliberately grants no offline warehouse access
// in the integration candidate. A profile is not a device approval.
export function createProductionHostSession({getAuth,getEpoch,isOnline,client,publish,clear,schedule=setTimeout,cancel=clearTimeout,pollMs=60000}){
  let active,timer,flight,revision=0;
  const valid=s=>Boolean(s&&active===s&&s.revision===revision&&getAuth()===s.auth&&s.auth?.currentUser===s.user&&getEpoch()===s.epoch);
  function stop(){revision++;active=null;flight=null;cancel(timer);timer=undefined;clear('locked');}
  async function refresh(){
    const s=active;if(!valid(s))return;
    cancel(timer);
    if(!isOnline()){clear('offline');return;}
    if(flight)return flight;
    const run=(async()=>{
      try{
        const profile=await client.profile(s.user.uid);if(!valid(s)||!isOnline())return;
        if(!profile||profile.uid!==s.user.uid||profile.active!==true){clear('denied');return;}
        const device=await client.approval.status();if(!valid(s)||!isOnline())return;
        if(!['approved','not-requested','pending','revoked'].includes(device?.status)){clear('denied');return;}
        publish(s.user,profile,device.status==='approved');
      }catch(error){if(valid(s))clear(error?.code==='PROFILE_DENIED'||[401,403].includes(error?.status)?'denied':'unavailable');}
      finally{if(valid(s)&&isOnline())timer=schedule(refresh,pollMs);}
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
