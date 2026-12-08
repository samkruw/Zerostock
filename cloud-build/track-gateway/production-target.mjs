import {serverConfiguration} from './configuration.mjs';

export const productionProjectId='zerostock-v6-produktiv';
export const productionDatabaseURL='https://zerostock-v6-produktiv-default-rtdb.europe-west1.firebasedatabase.app/';
export const productionWorkerOrigin='https://zerostock-v6-produktiv.blackwhitereligion.workers.dev';

export function productionServerConfiguration(env){
  const cfg=serverConfiguration(env);
  if(cfg.projectId!==productionProjectId||env.TRACK_DATABASE_URL!==productionDatabaseURL||
     cfg.databaseURL!==productionDatabaseURL||env.ZS_WORKER_ORIGIN!==productionWorkerOrigin)
    throw Error('Only the isolated ZeroStock V6 production target is allowed.');
  return cfg;
}
