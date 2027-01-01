// This entrypoint is built only into a source-only integration check.
// The regular app/preview entrypoints are unchanged and cannot select it.
import './host.mjs';
import {Capacitor,registerPlugin} from '@capacitor/core';
import {isProductionHostCheck} from './production-host-config.mjs';
import {createProductionDeviceClients} from './production-device-clients.mjs';
import {createProductionHostSession} from './production-host-session.mjs';
const start=window.startZeroStockTrack;
window.startZeroStockTrack=shell=>{
  if(Capacitor.getPlatform()!=='android'||!isProductionHostCheck(__ZEROSTOCK_TRACK_CONFIG__)||
     typeof shell.productionProfile!=='function'||typeof shell.productionLock!=='function'){
    shell.productionLock?.('denied');return ()=>{};
  }
  const native=registerPlugin('TrackProductionDevice');
  const getAuth=()=>shell.state().firebase?.auth,getEpoch=shell.epoch;
  const clients=createProductionDeviceClients({getAuth,getEpoch,native});
  const session=createProductionHostSession({getAuth,getEpoch,client:clients,isOnline:()=>!document.hidden&&navigator.onLine===true,
    publish:shell.productionProfile,clear:shell.productionLock});
  return start(shell,{clients,session});
};
