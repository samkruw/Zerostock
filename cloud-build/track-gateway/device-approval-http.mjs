// Opt-in endpoint adapter for the new environment; never mixed into /track.
// Configure exact HTTPS origins. Origin is not an authentication method.
export function createApprovalHttpHandler({execute,allowedOrigins,pathname='/device-approvals'}){
  if(typeof execute!=='function'||!Array.isArray(allowedOrigins)||!allowedOrigins.length)throw Error('Approval HTTP not configured.');
  const origins=new Set(allowedOrigins.map(value=>{
    const url=new URL(value);
    if(url.protocol!=='https:'||url.origin!==value)throw Error('Expected exact HTTPS origin.');
    return value;
  }));
  return async function handle(request){
    const headers=new Headers({'Cache-Control':'no-store','Content-Type':'application/json','Vary':'Origin','X-Content-Type-Options':'nosniff'});
    const respond=(status,body=null)=>new Response(body===null?null:JSON.stringify(body),{status,headers});
    const origin=request.headers.get('origin');
    if(new URL(request.url).pathname!==pathname)return respond(404);
    if(!origins.has(origin))return respond(403);
    headers.set('Access-Control-Allow-Origin',origin);
    headers.set('Access-Control-Allow-Methods','POST');
    headers.set('Access-Control-Allow-Headers','Authorization, Content-Type');
    if(request.method==='OPTIONS')return respond(204);
    if(request.method!=='POST')return respond(405);
    if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return respond(415);
    const match=/^Bearer ([^\s]{1,16000})$/.exec(request.headers.get('authorization')||'');
    if(!match)return respond(401);
    try{
      const reader=request.body?.getReader();if(!reader)return respond(400);
      const chunks=[];let total=0;
      try{
        for(;;){
          const {value,done}=await reader.read();if(done)break;
          total+=value.byteLength;
          if(total>8192){void reader.cancel().catch(()=>{});return respond(413);}
          chunks.push(value);
        }
      }finally{reader.releaseLock();}
      let data;
      try{data=JSON.parse(Buffer.concat(chunks,total).toString('utf8'));}catch{return respond(400);}
      const body=await execute({idToken:match[1],message:data?.message,signature:data?.signature,origin});
      return respond(200,body);
    }catch(error){
      const status=[400,401,403,409,429].includes(error?.status)?error.status:503;
      return respond(status,{error:status===503?'unavailable':'rejected'});
    }
  };
}
