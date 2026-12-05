import {pilotPublicKey} from './pilot-device.mjs';
import {deviceEnrollmentKey} from './device-approval-service.mjs';
import {fail} from './policy.mjs';

// This adapter is restricted to the separate, bounded Firebase pilot.
// A root ETag keeps approval and live role checks in one conditional commit.
export function pilotApprovalState(root,work){
  if(!root||typeof root!=='object'||Array.isArray(root)||!root.users||typeof root.users!=='object')fail(503,'Pilotprofile nicht verfügbar.');
  const track=root.containerTrack??={},legacy=track.pilotDevices??={},ledger=track.deviceApproval??={};
  const devices={};
  for(const [key,row] of Object.entries(legacy)){
    if(!/^[a-f0-9]{64}$/.test(key)||!row||typeof row.uid!=='string'||typeof row.active!=='boolean')fail(503,'Ungültiger Pilot-Gerätezustand.');
    const {id}=pilotPublicKey(row.publicKey);
    if(deviceEnrollmentKey(row.uid,id)!==key)fail(503,'Ungültige Pilot-Gerätekennung.');
    devices[key]={...row,deviceId:id,platform:'android',label:row.label||'Android-Pilotgerät'};
  }
  const state={...ledger,users:root.users,devices};
  const value=work(state);
  for(const [key,row] of Object.entries(state.devices)){
    if(row.platform!=='android')fail(403,'Pilotfreigaben sind nur für Android verfügbar.');
    if(Object.hasOwn(legacy,key)&&legacy[key].active===row.active)continue;
    legacy[key]={...legacy[key],...row};
  }
  for(const key of ['openDeviceRequests','deviceApprovalNonces','deviceApprovalAudit']){
    if(state[key])ledger[key]=state[key];
  }
  return value;
}
