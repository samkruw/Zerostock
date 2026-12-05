import assets from './browser-pilot-assets.mjs';

const origin='https://zerostock-v6-pilot-sk26.blackwhitereligion.workers.dev';
const projectId='zerostock-v6-pilot-sk26';
export function browserPilotOrigin(env){
  const apiKey=env.TRACK_BROWSER_API_KEY;
  return env.TRACK_PROJECT_ID===projectId && typeof apiKey==='string' && /^AIza[A-Za-z0-9_-]{20,90}$/.test(apiKey)?origin:null;
}

export function browserPilotResponse(request,env){
  const url=new URL(request.url);
  if(!url.pathname.startsWith('/browser-pilot'))return null;
  const enabled=browserPilotOrigin(env);
  const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
    'Content-Security-Policy':"default-src 'none'; script-src 'self' https://www.gstatic.com; connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"};
  const send=(status,body,type='text/plain; charset=utf-8')=>new Response(body,{status,headers:{...headers,'Content-Type':type}});
  if(!enabled||url.origin!==enabled)return send(404,'Nicht verfügbar.');
  if(request.method!=='GET')return send(405,'Methode nicht erlaubt.');
  if(url.pathname==='/browser-pilot')return Response.redirect(enabled+'/browser-pilot/',308);
  const file=url.pathname.slice('/browser-pilot/'.length);
  if(file==='config.json')return send(200,JSON.stringify({projectId,apiKey:env.TRACK_BROWSER_API_KEY}),'application/json');
  if(file==='')return send(200,assets['browser-pilot.html'],'text/html; charset=utf-8');
  if(file.endsWith('.mjs')&&Object.hasOwn(assets,file))return send(200,assets[file],'text/javascript; charset=utf-8');
  return send(404,'Nicht verfügbar.');
}
