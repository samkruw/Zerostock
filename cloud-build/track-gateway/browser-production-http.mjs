import assets from './browser-production-assets.mjs';
import {productionProjectId,productionServerConfiguration,productionWorkerOrigin} from './production-target.mjs';
const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; script-src 'self' https://www.gstatic.com; connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; worker-src 'self'; manifest-src 'self'; media-src 'self' blob:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"};
const send=(status,body,type='text/plain; charset=utf-8')=>new Response(body,{status,headers:{...headers,'Content-Type':type}});
export function browserProductionResponse(request,env){
  const url=new URL(request.url);
  if(url.pathname!=='/browser'&&!url.pathname.startsWith('/browser/'))return null;
  const unavailable=()=>send(404,'Nicht verfügbar.');
  try{productionServerConfiguration(env);}catch{return unavailable();}
  if(url.origin!==productionWorkerOrigin||url.search||env.ZS_ANDROID_ACCESS!=='enabled'||env.ZS_BROWSER_ACCESS!=='enabled'||
     typeof env.TRACK_BROWSER_API_KEY!=='string'||!/^AIza[A-Za-z0-9_-]{20,90}$/.test(env.TRACK_BROWSER_API_KEY))return unavailable();
  if(request.method!=='GET')return send(405,'Methode nicht erlaubt.');
  if(url.pathname==='/browser')return Response.redirect(productionWorkerOrigin+'/browser/',308);
  const file=url.pathname.slice('/browser/'.length);
  if(file==='config.json')return send(200,JSON.stringify({projectId:productionProjectId,apiKey:env.TRACK_BROWSER_API_KEY}),'application/json');
  if(file==='')return send(200,assets['browser-production.html'],'text/html; charset=utf-8');
  if(!Object.hasOwn(assets,file))return unavailable();
  const asset=assets[file];
  if((file.endsWith('.mjs')||file==='qrcode.min.js')&&typeof asset==='string')return send(200,asset,'text/javascript; charset=utf-8');
  if(file.endsWith('.css')&&typeof asset==='string')return send(200,asset,'text/css; charset=utf-8');
  if(file==='manifest.webmanifest')return send(200,asset,'application/manifest+json');
  if(file==='Inter-OFL.txt'||file==='qrcode-LICENSE.txt')return send(200,asset);
  if(asset&&typeof asset==='object'&&typeof asset.base64==='string'&&['image/png','image/webp','font/woff2'].includes(asset.mime))return send(200,Buffer.from(asset.base64,'base64'),asset.mime);
  return unavailable();
}
