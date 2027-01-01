// Local-only candidate browser test: actual Worker/crypto/transaction adapter,
// synthetic identities and in-memory RTDB REST responses. No external network.
import {createServer} from 'node:http';
import {createHash,generateKeyPairSync,randomUUID,sign} from 'node:crypto';
import {createProductionWorker} from './worker.production.mjs';
import {productionProjectId as project,productionDatabaseURL,productionWorkerOrigin as origin} from './production-target.mjs';
import {createRestTrackRepository} from './worker-firebase.mjs';
import {deviceEnrollmentKey,approvalProofPayload} from './device-approval-service.mjs';
const env={TRACK_PROJECT_ID:project,TRACK_DATABASE_URL:productionDatabaseURL,ZS_WORKER_ORIGIN:origin,ZS_ANDROID_ACCESS:'enabled',ZS_BROWSER_ACCESS:'enabled',TRACK_BROWSER_API_KEY:'AIzaTestOnlyAAAAAAAAAAAAAAAABC123'};
const kp=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),pub=kp.publicKey.export({type:'spki',format:'der'}),deviceId=createHash('sha256').update(pub).digest('base64url');
let state={cartons:{box:{id:'box',article:'001',name:'Karton',kind:'carton',stock:4},
  container:{id:'container',article:'400',name:'Container',kind:'container',stock:0}},users:{admin:{role:'admin',active:true},staff:{role:'employee',active:true},customer:{role:'customer',active:true}},
  instructions:{packing:{id:'packing',name:'Packing für Kunde',description:'Standard',version:'1.0',kind:'packing',active:true,materials:[{cartonId:'box',qty:2}]}},
  containerTrack:{pilotDevices:{[deviceEnrollmentKey('admin',deviceId)]:{uid:'admin',active:true,publicKey:pub.toString('base64url')}}}},revision=1;
const repository=createRestTrackRepository(async(path,opts)=>{
  if(path.startsWith('warehouseV6/containerTrack/pilotDevices/'))return Response.json(state.containerTrack?.pilotDevices?.[path.split('/').at(-1)]??null);
    if(path.startsWith('warehouseV6/containerTrack/deviceApproval/browserDevices/'))return Response.json(state.containerTrack?.deviceApproval?.browserDevices?.[path.split('/').at(-1)]??null);
    if(path.startsWith('warehouseV6/readGate/'))return Response.json(state.readGate?.[path.split('/').at(-1)]??null);
  if(path!=='warehouseV6')throw Error('Unexpected database');
  if(opts.method==='GET')return Response.json(state,{headers:{etag:String(revision)}});
  if(opts.headers['If-Match']!==String(revision))return new Response(null,{status:412});
  state=JSON.parse(opts.body);revision++;return new Response(null,{status:200});
},{accessPilot:true,productionState:true});
const worker=createProductionWorker({createFirebase:()=>({projectId:project,approvalRepository:repository,readOwnProfile:async uid=>state.users[uid],verifyIdToken:async uid=>{
  if(!['admin','staff','customer'].includes(uid))throw Object.assign(Error(),{status:401});return {uid};
}})});
async function admin(action,input={}){
  const message=JSON.stringify({action,input,deviceId,issuedAt:Date.now(),nonce:randomUUID()});
  const signature=sign('sha256',Buffer.from(approvalProofPayload(project,'admin','admin',message)),kp.privateKey).toString('base64url');
  return worker.fetch(new Request(origin+'/device-approvals',{method:'POST',headers:{Origin:'https://localhost',Authorization:'Bearer admin','Content-Type':'application/json'},body:JSON.stringify({message,signature})}),env);
}
const server=createServer(async(req,res)=>{
  try{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);const payload=chunks.length?Buffer.concat(chunks):undefined;
    const request=new Request(new URL(req.url,origin),{method:req.method,headers:req.headers,body:payload});
    let response;
    if(req.url==='/__qa/list')response=await admin('list');
    else if(req.url==='/__qa/approve')response=await admin('approve',JSON.parse(payload));
    else if(req.url==='/__qa/revoke')response=await admin('revoke',JSON.parse(payload));
    else if(req.url==='/__qa/state')response=Response.json({stock:state.cartons.container.stock,movements:Object.values(state.movements||{}).filter(m=>m.cartonId==='container')});
    else response=await worker.fetch(request,env);
    res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }catch{res.writeHead(500);res.end();}
});
server.listen(0,'127.0.0.1',()=>console.log(server.address().port));
