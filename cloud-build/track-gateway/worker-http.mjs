import {fail} from './policy.mjs';

const maxBytes=1300*1024;
async function readJson(request){
  if(Number(request.headers.get('content-length'))>maxBytes)fail(413,'Request too large');
  const reader=request.body?.getReader(), chunks=[];
  let size=0;
  if(!reader)fail(400,'Body missing');
  try{
    for(;;){
      const {value,done}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>maxBytes){void reader.cancel().catch(()=>{});fail(413,'Request too large');}
      chunks.push(value);
    }
  }finally{reader.releaseLock();}
  try{return JSON.parse(Buffer.concat(chunks,size).toString('utf8'));}
  catch{fail(400,'Invalid JSON');}
}

export function createWorkerHandler(execute){
  return async function handle(request){
    const headers=new Headers({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Vary':'Origin'});
    const origin=request.headers.get('origin');
    const response=(body,status)=>new Response(body,{status,headers});
    const path=new URL(request.url).pathname;
    if(request.method==='GET'&&path==='/healthz'){
      headers.set('X-ZeroStock-Pilot-Features','date-correction-v1,free-order-v1');
      return response('ok',200);
    }
    if(path!=='/track')return response(null,404);
    if(origin==='https://localhost'){
      headers.set('Access-Control-Allow-Origin',origin);
      headers.set('Access-Control-Allow-Headers','Authorization, Content-Type');
      headers.set('Access-Control-Allow-Methods','POST');
    }
    if(request.method==='OPTIONS')return response(null,origin==='https://localhost'?204:403);
    if(request.method!=='POST')return response(null,404);
    headers.set('Content-Type','application/json; charset=utf-8');
    try{
      if(origin&&origin!=='https://localhost')fail(403,'Invalid origin');
      if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))fail(415,'JSON expected');
      const auth=/^Bearer ([^\s]+)$/.exec(request.headers.get('authorization')||'');
      if(!auth||auth[1].length>16000)fail(401,'Invalid authorization');
      const body=await readJson(request);
      const result=await execute({idToken:auth[1],message:body?.message,integrityToken:body?.integrityToken});
      return response(JSON.stringify(result),200);
    }catch(error){
      const status=[400,401,403,409,413,415,429,503].includes(error?.status)?error.status:503;
      return response(JSON.stringify({error:status===409?'conflict':status===503?'unavailable':'rejected'}),status);
    }
  };
}
