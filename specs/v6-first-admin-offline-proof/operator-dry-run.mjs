import {check} from './proof.mjs';

const project='demo-zerostock-offline-proof';
const exact=(obj,keys)=>Boolean(obj&&typeof obj==='object'&&!Array.isArray(obj)&&
  Object.keys(obj).length===keys.length&&keys.every(key=>Object.hasOwn(obj,key)));
const blocked=reason=>({status:'blocked',writes:0,reason});

// Only assesses a synthetic projection. No credentials, network, database adapter,
// filesystem, or apply entry point. A later write requires its own production guard.
export function planFirstAdminDryRun(input){
  if(!exact(input,['challenge','proof','observedDeviceId','now','account','snapshot']))
    return blocked('invalid-demo-input');
  const {challenge,proof,observedDeviceId,now,account,snapshot}=input;
  if(challenge?.project!==project||account?.project!==project||snapshot?.project!==project)
    return blocked('not-the-demo-project');
  if(!exact(account,['project','uid','disabled','emailVerified'])||account.uid!=='demo-admin'||account.uid!==challenge.uid||
     account.disabled!==false||account.emailVerified!==true)
    return blocked('account-not-verified');
  if(typeof observedDeviceId!=='string'||observedDeviceId!==challenge.deviceId||!check(challenge,proof,now))
    return blocked('device-proof-rejected');
  if(!exact(snapshot,['project','profiles','androidDevices','browserDevices','pending','firstAdminRecorded'])||
     snapshot.firstAdminRecorded!==false||
     !['profiles','androidDevices','browserDevices','pending'].every(key=>Array.isArray(snapshot[key])&&snapshot[key].length===0))
    return blocked('bootstrap-state-not-empty');
  return {status:'ready-in-demo',writes:0,expectedChanges:['profile','android-device','first-admin-audit']};
}
