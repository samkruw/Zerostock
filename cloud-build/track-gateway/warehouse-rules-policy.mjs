// Candidate for the separate blank production project, NOT active deployment rules.
// Keep existing reads but remove every client-side write grant from warehouse data.
export function warehouseGatewayOnlyRules(original) {
  const candidate=structuredClone(original), rules=candidate?.rules;
  if(!rules||rules['.write']!==false)throw Error('Warehouse rules must deny writes at the root.');
  function closeWrites(node){
    for(const [key,value] of Object.entries(node)){
      if(key==='.write')node[key]=false;
      else if(value&&typeof value==='object')closeWrites(value);
    }
  }
  for(const name of ['cartons','movements','customerSummary']){
    if(!rules[name]||typeof rules[name]!=='object')throw Error('Missing warehouse rules: '+name);
    closeWrites(rules[name]);rules[name]['.write']=false;
  }
  for(const name of ['devices','browserChallenges','openDeviceRequests','deviceApprovalNonces','deviceApprovalAudit']){
    if(Object.hasOwn(rules,name))throw Error('Unexpected existing approval rules: '+name);
    rules[name]={'.read':false,'.write':false};
  }
  return candidate;
}
