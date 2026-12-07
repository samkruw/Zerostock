// Candidate for the separate blank production project, NOT active deployment rules.
// Keep existing reads but remove every client-side write grant from warehouse data.
export function warehouseGatewayOnlyRules(original,{protectReads=false}={}) {
  const candidate=structuredClone(original), rules=candidate?.rules;
  if(!rules||rules['.write']!==false)throw Error('Warehouse rules must deny writes at the root.');
  if(protectReads&&rules['.read']!==false)throw Error('Warehouse rules must deny reads at the root.');
  function closeAccess(node){
    for(const [key,value] of Object.entries(node)){
      if(key==='.write'||(protectReads&&key==='.read'))node[key]=false;
      else if(value&&typeof value==='object')closeAccess(value);
    }
  }
  for(const name of ['cartons','movements','customerSummary',...(protectReads?['instructions']:[])]){
    if(!rules[name]||typeof rules[name]!=='object')throw Error('Missing warehouse rules: '+name);
    closeAccess(rules[name]);rules[name]['.write']=false;
    if(protectReads)rules[name]['.read']=false;
  }
  for(const name of ['devices','browserChallenges','openDeviceRequests','deviceApprovalNonces','deviceApprovalAudit',...(protectReads?['warehouseBrowserGateway']:[])]){
    if(Object.hasOwn(rules,name))throw Error('Unexpected existing approval rules: '+name);
    rules[name]={'.read':false,'.write':false};
  }
  return candidate;
}
