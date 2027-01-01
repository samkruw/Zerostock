import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createProductionSessionClient} from './production-session-client.mjs';
const project='zerostock-v6-produktiv',endpoint='https://zerostock-v6-produktiv.blackwhitereligion.workers.dev/session';
function fixture(){
  let epoch=1;const user={uid:'staff',getIdToken:async()=> 'token'},auth={app:{options:{projectId:project}},currentUser:user};
  const calls=[];const row={uid:user.uid,role:'employee',active:true,name:'Demo'};
  const options={getAuth:()=>auth,getEpoch:()=>epoch,request:async(url,opts)=>{calls.push(url);assert.equal(url,endpoint);assert.equal(opts.body,undefined);assert.equal(opts.redirect,'error');assert.equal(opts.headers.Authorization,'Bearer token');return Response.json(row);}};
  return {user,auth,calls,options,row,renew:()=>{epoch++;}};
}
test('production login reads only its own profile through fixed HTTPS endpoint',async()=>{
  const f=fixture();assert.deepEqual(await createProductionSessionClient(f.options)(f.user.uid),f.row);assert.equal(f.calls.length,1);
});
test('wrong project or same-UID re-login cannot transmit the token',async()=>{
  for(const mode of ['project','epoch','identity']){
    const f=fixture();if(mode==='project')f.auth.app.options.projectId='demo-zerostock';
    if(mode==='epoch')f.user.getIdToken=async()=>{f.renew();return 'token';};
    if(mode==='identity')f.user.getIdToken=async()=>{f.auth.currentUser={...f.user};return 'token';};
    await assert.rejects(createProductionSessionClient(f.options)(f.user.uid),{code:'AUTH_ACTOR_MISMATCH'});assert.deepEqual(f.calls,[]);
  }
});
test('server denial, malformed role or late response cannot unlock session',async()=>{
  for(const row of [{uid:'admin',role:'admin',active:true,name:'Other'},{uid:'staff',role:'owner',active:true,name:'Demo'},{uid:'staff',role:'admin',active:false,name:'Demo'},{uid:'staff',role:'employee',active:true,name:'Demo',deviceApproved:true}]){
    const f=fixture();f.options.request=async()=>Response.json(row);await assert.rejects(createProductionSessionClient(f.options)(f.user.uid),{code:'PROFILE_DENIED'});
  }
  const f=fixture();f.options.request=async()=>new Response(null,{status:403});await assert.rejects(createProductionSessionClient(f.options)(f.user.uid),{code:'PROFILE_DENIED'});
  const g=fixture();g.options.request=async()=>({ok:true,json:async()=>{g.renew();return g.row;}});await assert.rejects(createProductionSessionClient(g.options)(g.user.uid),{code:'AUTH_ACTOR_MISMATCH'});
});
