import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createProductionHostSession} from './production-host-session.mjs';
function fixture(){
  const user={uid:'staff'},auth={currentUser:user};let epoch=1,online=true,status='not-requested',profile={uid:'staff',role:'employee',name:'Demo',active:true};
  const events=[];const client={profile:async()=>profile,approval:{status:async()=>({status})}};
  const controller=createProductionHostSession({getAuth:()=>auth,getEpoch:()=>epoch,isOnline:()=>online,client,
    publish:(user,profile,approved)=>events.push({uid:user.uid,profile,approved}),clear:reason=>events.push({reason}),schedule:()=>1,cancel:()=>{}});
  return {user,auth,client,controller,events,device:value=>{status=value;},offline:()=>{online=false;},deny:()=>{profile=null;},renew:()=>{epoch++;}};
}
test('minimal profile can request approval but only an approved device exposes warehouse',async()=>{
  const f=fixture();await f.controller.start(f.user);assert.equal(f.events.at(-1).approved,false);
  f.device('approved');await f.controller.refresh();assert.equal(f.events.at(-1).approved,true);
  f.device('revoked');await f.controller.refresh();assert.equal(f.events.at(-1).approved,false);
  f.offline();await f.controller.refresh();assert.equal(f.events.at(-1).reason,'offline');
});
test('role denial and late profile response fail closed without resurfacing a previous account',async()=>{
  const f=fixture();let complete;f.client.profile=()=>new Promise(resolve=>{complete=resolve;});
  const old=f.controller.start(f.user);f.renew();f.controller.stop();
  complete({uid:'staff',role:'admin',active:true,name:'Old'});await old;
  assert.equal(f.events.some(row=>row.profile),false);
  f.client.profile=async()=>null;await f.controller.start(f.user);assert.equal(f.events.at(-1).reason,'denied');
});

test('offline view uses only an existing lease and reconnect clears it before the live role and device checks',async()=>{
  const user={uid:'staff'},auth={currentUser:user};let online=true,approved=true,closed=0;
  const events=[],snapshot={profile:{uid:'staff',role:'employee',active:true},expiresInMs:2000};
  const controller=createProductionHostSession({getAuth:()=>auth,getEpoch:()=>1,isOnline:()=>online,
    client:{profile:async()=>({uid:'staff',role:'employee',active:true}),approval:{status:async()=>({status:approved?'approved':'revoked'})}},
    offline:{readOffline:async()=>snapshot,close:()=>{closed++;}},publishOffline:(_,s)=>events.push(s),
    publish:(_,p,a)=>events.push({approved:a}),clear:reason=>events.push({reason}),schedule:()=>1,cancel:()=>{}});
  await controller.start(user);assert.equal(events.at(-1).approved,true);
  online=false;await controller.refresh();assert.equal(events.at(-1),snapshot);
  online=true;approved=false;await controller.refresh();
  assert.deepEqual(events.slice(-2),[{reason:'checking'},{approved:false}]);
  assert.ok(closed>=2);
});
