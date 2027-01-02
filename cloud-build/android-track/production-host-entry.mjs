// This entrypoint is built only into a source-only integration check.
// The regular app/preview entrypoints are unchanged and cannot select it.
import './host.mjs';
import {Capacitor,registerPlugin} from '@capacitor/core';
import {isProductionHostCheck} from './production-host-config.mjs';
import {createProductionDeviceClients} from './production-device-clients.mjs';
import {createProductionHostSession} from './production-host-session.mjs';
import {createProductionSnapshotCache} from './production-snapshot-cache.mjs';
import {createProductionOfflineLedger} from './production-offline-ledger.mjs';
import {androidWarehouseSnapshotClient,androidWarehouseMovementClient} from './warehouse-sync.mjs';
import {createProductionUserSetup} from './production-user-setup.mjs';
import {createProductionOwnerSetup,attachProductionOwnerUI} from './production-owner-setup.mjs';
import {SecureStorage} from '@aparajita/capacitor-secure-storage';
const start=window.startZeroStockTrack;
window.startZeroStockTrack=shell=>{
  if(Capacitor.getPlatform()!=='android'||!isProductionHostCheck(__ZEROSTOCK_TRACK_CONFIG__)||
     typeof shell.productionProfile!=='function'||typeof shell.productionLock!=='function'){
    shell.productionLock?.('denied');return ()=>{};
  }
  const native=registerPlugin('TrackProductionDevice');
  const getAuth=()=>shell.state().firebase?.auth,getEpoch=shell.epoch;
  const clients=createProductionDeviceClients({getAuth,getEpoch,native});
  const owner=createProductionOwnerSetup({getAuth,getEpoch,native,
    sendVerification:user=>window.ZeroStockFirebaseNative.auth.sendEmailVerification(user),
    reload:user=>window.ZeroStockFirebaseNative.auth.reload(user)});
  window.zeroStockProductionOwnerUI=attachProductionOwnerUI({setup:owner,document,getEpoch,getAuth});
  window.zeroStockProductionUsers=clients.users;
  window.zeroStockProductionUserSetup=createProductionUserSetup({getAuth,getEpoch,canManage:()=>shell.state().productionDeviceApproved===true&&shell.state().user?.role==='admin',
    client:clients.users,storage:SecureStorage,createIdentity:async({email})=>{
      const {app:A,auth:U}=window.ZeroStockFirebaseNative||{};
      if(!A||!U)throw Error('Native Firebase-Anmeldung erforderlich.');
      const app=A.initializeApp(getAuth().app.options,'zerostock-create-'+crypto.randomUUID());let secondary;
      try{
        secondary=U.getAuth(app);await U.setPersistence(secondary,U.inMemoryPersistence);
        const password=crypto.randomUUID()+crypto.randomUUID()+'!aA9';
        const result=await U.createUserWithEmailAndPassword(secondary,email,password);
        return {uid:result.user.uid};
      }finally{if(secondary)try{await U.signOut(secondary);}catch{}try{await A.deleteApp(app);}catch{}}
    },resetPassword:email=>window.ZeroStockFirebaseNative.auth.sendPasswordResetEmail(getAuth(),email)});
  const stockCache=createProductionSnapshotCache({getAuth,getEpoch,getRole:()=>shell.state().user?.role,readGate:clients.readGate,
    read:androidWarehouseSnapshotClient({perform:clients.warehouse})});
  const customerCache=createProductionSnapshotCache({getAuth,getEpoch,getRole:()=>shell.state().user?.role,readGate:clients.readGate,read:()=>clients.customerPlan()});
  const offline=createProductionOfflineLedger({getAuth,getEpoch,native,storage:SecureStorage,
    isOnline:()=>navigator.onLine===true,isForeground:()=>!document.hidden,
    getLiveProfile:()=>({...shell.state().user,approved:shell.state().productionDeviceApproved===true&&shell.state().connected===true}),
    readSnapshot:stockCache.read,
    sendMove:androidWarehouseMovementClient({perform:clients.warehouse})});
  const session=createProductionHostSession({getAuth,getEpoch,client:clients,isOnline:()=>navigator.onLine===true,isForeground:()=>!document.hidden,
    offline:{...offline,close(){offline.close();stockCache.clear();}},publishOffline:shell.productionOffline,publish:(user,profile,approved)=>{if(!approved)customerCache.clear();shell.productionProfile(user,profile,approved);},clear:reason=>{customerCache.clear();if(reason==='checking')stockCache.clear();shell.productionLock(reason);}});
  window.zeroStockProductionOfflineQueue=Object.freeze({enqueue:offline.enqueue,review:offline.review});
  window.zeroStockProductionTasks=Object.freeze({list:offline.listTasks,add:offline.addTask,setStatus:offline.setTaskStatus});
  return start(shell,{clients:{...clients,customerPlan:()=>customerCache.read(getAuth()?.currentUser?.uid)},session,offline});
};
