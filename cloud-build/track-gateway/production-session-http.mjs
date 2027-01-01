// Read-only own-account bootstrap, deliberately before device approval.
// No warehouse data, roles of other users, access grant, or credentials returned.
const androidOrigin='https://localhost';
const safeUid=/^[A-Za-z0-9_-]{1,128}$/;
export function productionSessionHandler({verifyIdToken,readOwnProfile}){
  return async request=>{
    const headers={'Cache-Control':'no-store','Content-Type':'application/json','X-Content-Type-Options':'nosniff','Vary':'Origin'};
    const send=(status,value=null)=>new Response(value===null?null:JSON.stringify(value),{status,headers});
    if(request.headers.get('origin')!==androidOrigin)return send(403);
    Object.assign(headers,{'Access-Control-Allow-Origin':androidOrigin,'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Authorization'});
    if(request.method==='OPTIONS')return send(204);
    if(request.method!=='POST')return send(405);
    if(request.body!==null||new URL(request.url).search)return send(400);
    const token=/^Bearer ([^\s]{1,16000})$/.exec(request.headers.get('authorization')||'');
    if(!token)return send(401);
    try{
      const {uid}=await verifyIdToken(token[1]);
      if(typeof uid!=='string'||!safeUid.test(uid))return send(401);
      const row=await readOwnProfile(uid);
      if(!row||row.active!==true||!['admin','employee','customer'].includes(row.role))return send(403);
      const name=typeof row.name==='string'?row.name.replace(/[\p{Cc}\p{Cf}]/gu,'').trim().slice(0,120):'';
      return send(200,{uid,role:row.role,active:true,name:name||'ZeroStock'});
    }catch(error){const status=[400,401,403].includes(error?.status)?error.status:503;return send(status);}
  };
}
