import {pilotPublicKey} from './pilot-device.mjs';
import {deviceEnrollmentKey} from './device-approval-service.mjs';
import {initialWarehouseVersion,projectReadGates} from './production-read-gate.mjs';
import {fail} from './policy.mjs';

// This adapter is restricted to the separate, bounded Firebase pilot.
// A root ETag keeps approval and live role checks in one conditional commit.
export function pilotApprovalState(root,work,{production=false}={}){
  if(!root||typeof root!=='object'||Array.isArray(root)||!root.users||typeof root.users!=='object')fail(503,'Pilotprofile nicht verfügbar.');
  const track=root.containerTrack??={},legacy=track.pilotDevices??={},ledger=track.deviceApproval??={};
  const devices={};
  const browsers=ledger.browserDevices??={};
  for(const [key,row] of Object.entries(browsers)){
    if(!row||row.platform!=='browser'||typeof row.uid!=='string'||typeof row.active!=='boolean'||
      row.deviceId!==pilotPublicKey(row.publicKey).id||deviceEnrollmentKey(row.uid,row.deviceId)!==key)
      fail(503,'Ungültiger Browser-Gerätezustand.');
    devices[key]=row;
  }
  for(const [key,row] of Object.entries(legacy)){
    if(!/^[a-f0-9]{64}$/.test(key)||!row||typeof row.uid!=='string'||typeof row.active!=='boolean')fail(503,'Ungültiger Pilot-Gerätezustand.');
    const {id}=pilotPublicKey(row.publicKey);
    if(deviceEnrollmentKey(row.uid,id)!==key)fail(503,'Ungültige Pilot-Gerätekennung.');
    devices[key]={...row,deviceId:id,platform:'android',label:row.label||'Android-Pilotgerät'};
  }
  const state={...ledger,users:root.users,devices,browserStock:root.browserStockPilot,warehouse:root.warehouseBrowserGateway,cartons:root.cartons,movements:root.movements,instructions:root.instructions,track};
  if(production)state.warehouseVersion=initialWarehouseVersion(root.warehouseVersion);
  const value=work(state);
  for(const [key,row] of Object.entries(state.devices)){
    if(row.platform==='browser'){if(Object.hasOwn(legacy,key))fail(503,'Gerätekennung bereits belegt.');browsers[key]=row;continue;}
    if(row.platform!=='android')fail(403,'Unbekannte Geräteplattform.');
    if(Object.hasOwn(legacy,key)&&legacy[key].active===row.active)continue;
    legacy[key]={...legacy[key],...row};
  }
  for(const key of ['openDeviceRequests','deviceApprovalNonces','deviceApprovalAudit']){
    if(state[key])ledger[key]=state[key];
  }
  if(state.browserStock!==undefined)root.browserStockPilot=state.browserStock;
  if(state.warehouse!==undefined)root.warehouseBrowserGateway=state.warehouse;
  if(state.cartons!==undefined)root.cartons=state.cartons;
  if(state.movements!==undefined)root.movements=state.movements;
  if(state.instructions!==undefined)root.instructions=state.instructions;
  if(production){root.warehouseVersion=initialWarehouseVersion(state.warehouseVersion);root.readGate=projectReadGates(state);}
  return value;
}
