// Addresses a separate test subtree in the local demo only. Never import this
// from the published Worker or select a data scope from a client request.
import {rehearsalProjectId} from '../android-track/warehouse-rehearsal.mjs';

export const fieldScope='warehouseV6FieldDemo';
const loopback=/^(?:127\.0\.0\.1|localhost):[1-9][0-9]{0,4}$/;
const segments=/^[a-zA-Z0-9_:-]+(?:\/[a-zA-Z0-9_:-]+)*$/;

export function createFieldDemoRtdb(projectId,rest){
  if(projectId!==rehearsalProjectId||typeof rest!=='function'||
     !loopback.test(process.env.FIREBASE_DATABASE_EMULATOR_HOST||'')||
     !loopback.test(process.env.FIREBASE_AUTH_EMULATOR_HOST||''))
    throw Error('Isolated warehouse demo required');
  return (path,options)=>{
    if(typeof path!=='string'||(path!==''&&!segments.test(path)))throw Error('Invalid warehouse demo path');
    return rest(fieldScope+(path?'/'+path:''),options);
  };
}
