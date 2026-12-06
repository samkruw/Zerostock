// A deliberately separate, exact configuration; no production or legacy-pilot aliases.
export const fieldProjectId='zerostock-v6-pilot-field26';
export const fieldWorkerOrigin='https://zerostock-v6-pilot-field26.blackwhitereligion.workers.dev';
export const fieldDatabaseURL='https://zerostock-v6-pilot-field26-default-rtdb.europe-west1.firebasedatabase.app';
export const fieldTrackEndpoint=fieldWorkerOrigin+'/track';
export const fieldWarehouseEndpoint=fieldWorkerOrigin+'/warehouse-staging';

export function isWarehouseField({warehouseFieldProjectId,pilotProjectId,warehouseStaging,endpoint,cloudProjectNumber}={}){
  return warehouseFieldProjectId===fieldProjectId && !pilotProjectId && !warehouseStaging &&
    !cloudProjectNumber && endpoint===fieldTrackEndpoint;
}
