export const rehearsalProjectId='demo-zerostock-device-approval';
export const rehearsalTrackEndpoint='https://warehouse-staging.zerostock.invalid/track';
export const rehearsalApprovalEndpoint=new URL('/device-approvals',rehearsalTrackEndpoint).href;
export function isWarehouseRehearsal({warehouseStaging,warehouseStageProjectId,pilotProjectId,endpoint,cloudProjectNumber}={}){
  return warehouseStaging===true && warehouseStageProjectId===rehearsalProjectId &&
    !pilotProjectId && !cloudProjectNumber && endpoint===rehearsalTrackEndpoint;
}
