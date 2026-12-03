import {readFile} from 'node:fs/promises';
import {initializeApp,applicationDefault,deleteApp} from 'firebase-admin/app';
import {getDatabase} from 'firebase-admin/database';
import {parsePilotEnrollment,pilotEnrollmentId,pilotServerConfiguration} from './pilot-device.mjs';

const [action,path]=process.argv.slice(2);
if(!['approve','revoke'].includes(action)||!path||process.argv.length!==4){
  console.error('Usage: node pilot-enroll.mjs <approve|revoke> <reviewed-device-code.json>');
  process.exit(1);
}
const {projectId,databaseURL}=pilotServerConfiguration(process.env);
const input=await readFile(path);
if(input.length>4096)throw Error('Device code is too large.');
const {uid,deviceId,publicKey}=parsePilotEnrollment(input.toString('utf8'));
const enrollId=pilotEnrollmentId(uid,deviceId);
const app=initializeApp({credential:applicationDefault(),projectId,databaseURL});
try{
  const db=getDatabase(app);
  if(action==='approve'){
    const user=(await db.ref('users/'+uid).get()).val();
    if(!user||user.active===false||!['admin','employee'].includes(user.role))throw Error('Account is not eligible for the pilot.');
  }
  const result=await db.ref('containerTrack/pilotDevices/'+enrollId).transaction(existing=>{
    if(action==='revoke'&&!existing)return;
    return {uid,publicKey,active:action==='approve',updatedAt:Date.now()};
  });
  if(!result.committed)throw Error('No enrollment was changed.');
  console.log(action==='approve'?'Pilot device approved.':'Pilot device revoked.');
}finally{
  await deleteApp(app);
}
