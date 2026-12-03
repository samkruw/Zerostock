export function pilotWorkerEndpoint(value,project){
  if(!/^zerostock-v6-pilot-[a-z0-9]{3,11}$/.test(project||'')||typeof value!=='string')return false;
  const prefix='https://'+project+'.';
  return value.startsWith(prefix)&&/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.workers\.dev\/track$/.test(value.slice(prefix.length));
}
