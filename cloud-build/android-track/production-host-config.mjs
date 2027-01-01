// Explicit source-only host integration candidate. Never selected by pilot,
// release APKs, PWA or the ordinary offline rehearsal build.
export const productionHostCheckConfig=Object.freeze({productionHostCheck:true,productionProjectId:'zerostock-v6-produktiv',endpoint:'https://zerostock-v6-produktiv.blackwhitereligion.workers.dev/track'});
export function isProductionHostCheck(config){
  return config?.productionHostCheck===true&&Object.keys(config).length===3&&config.productionProjectId===productionHostCheckConfig.productionProjectId&&config.endpoint===productionHostCheckConfig.endpoint;
}
