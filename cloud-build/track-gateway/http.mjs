export function createHttpHandler(execute){
  return async function handle(req,res){
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    // Capacitor's origin is allowed for transport; Android attestation is mandatory.
    const origin=req.headers.origin;
    if(origin==='https://localhost'){
      res.setHeader('Access-Control-Allow-Origin',origin);
      res.setHeader('Vary','Origin');
      res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');
      res.setHeader('Access-Control-Allow-Methods','POST');
    }
    if(req.method==='OPTIONS'){
      res.writeHead(origin==='https://localhost'?204:403);res.end();return;
    }
    if(req.method!=='POST'||(req.url!=='/'&&req.url!=='/track')){
      res.writeHead(404);res.end();return;
    }
    res.setHeader('Content-Type','application/json; charset=utf-8');
    try{
      if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw Object.assign(Error(),{status:415});
      const auth=/^Bearer ([^\s]+)$/.exec(req.headers.authorization||'');
      if(!auth)throw Object.assign(Error(),{status:401});
      const parts=[];let size=0;
      for await(const chunk of req){
        size+=chunk.length;
        if(size>1300*1024)throw Object.assign(Error(),{status:413});
        parts.push(chunk);
      }
      let body;
      try{body=JSON.parse(Buffer.concat(parts).toString('utf8'));}catch{throw Object.assign(Error(),{status:400});}
      const result=await execute({idToken:auth[1],message:body?.message,integrityToken:body?.integrityToken});
      res.writeHead(200);res.end(JSON.stringify(result));
    }catch(error){
      const status=[400,401,403,409,413,415,429,503].includes(error?.status)?error.status:503;
      res.writeHead(status);
      // Token values, request bodies and internal SDK errors never enter responses.
      res.end(JSON.stringify({error:status===409?'conflict':status===503?'unavailable':'rejected'}));
    }
  };
}
