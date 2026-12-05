// Local-only browser QA. The UI, crypto and approval service are real;
// Firebase identity and Admin handset are represented by local fixtures.
import {createBrowserStockService} from './browser-stock-service.mjs';
import {createStagedWarehouseService} from './browser-warehouse-service.mjs';
import {createServer} from 'node:http';
import {createHash,generateKeyPairSync,randomUUID,sign} from 'node:crypto';
import {browserPilotResponse} from './browser-pilot-http.mjs';
import {createApprovalHttpHandler} from './device-approval-http.mjs';
import {deviceEnrollmentKey,approvalProofPayload,createDeviceApprovalService} from './device-approval-service.mjs';
import {pilotApprovalState} from './pilot-approval-repository.mjs';

const origin='https://zerostock-v6-pilot-sk26.blackwhitereligion.workers.dev',adminOrigin='https://localhost';
const projectId='zerostock-v6-pilot-sk26';
const env={TRACK_PROJECT_ID:projectId,TRACK_BROWSER_API_KEY:'AIzaTestOnlyAAAAAAAAAAAAAAAABC123'};
const kp=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const pub=kp.publicKey.export({type:'spki',format:'der'});
const deviceId=createHash('sha256').update(pub).digest('base64url');
const staging=process.env.ZS_WAREHOUSE_QA==='1';
const root={cartons:{
  box:{id:'box',article:'001',name:'Karton',kind:'carton',stock:4},
  plate:{id:'plate',article:'022',name:'Plate',kind:'plate',stock:6},
  container:{id:'container',article:'400',name:'Container',kind:'container',stock:0}
},users:{admin:{role:'admin',active:true},staff:{role:'employee',active:true}},
  containerTrack:{pilotDevices:{[deviceEnrollmentKey('admin',deviceId)]:{uid:'admin',active:true,publicKey:pub.toString('base64url')}}}};
const service=createDeviceApprovalService({projectId,verifyIdToken:async uid=>({uid}),
  repository:{transact:async cb=>pilotApprovalState(root,cb)}});
const stock=createApprovalHttpHandler({pathname:'/browser-stock',allowedOrigins:[origin],
  execute:createBrowserStockService({projectId,verifyIdToken:async uid=>({uid}),repository:{transact:async cb=>pilotApprovalState(root,cb)}})});
const warehouse=createApprovalHttpHandler({pathname:'/warehouse-staging',allowedOrigins:[origin],
  execute:createStagedWarehouseService({projectId,verifyIdToken:async uid=>({uid}),repository:{transact:async cb=>pilotApprovalState(root,cb)}})});
const handle=createApprovalHttpHandler({allowedOrigins:[origin,adminOrigin],execute:input=>service({...input,platform:input.origin===origin?'browser':'android'})});
async function admin(action,input={}){
  const message=JSON.stringify({action,input,deviceId,issuedAt:Date.now(),nonce:randomUUID()});
  return await service({idToken:'admin',message,platform:'android',
    signature:sign('sha256',Buffer.from(approvalProofPayload(projectId,'admin','admin',message)),kp.privateKey).toString('base64url')});
}
const server=createServer(async(req,res)=>{
  try{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const payload=chunks.length?Buffer.concat(chunks):undefined;
    const request=new Request(new URL(req.url,origin),{method:req.method,headers:req.headers,body:payload});
    let response;
    if(req.url==='/__qa/list')response=Response.json(await admin('list'));
    else if(req.url==='/__qa/approve')response=Response.json(await admin('approve',JSON.parse(payload)));
    else if(req.url==='/__qa/revoke')response=Response.json(await admin('revoke',JSON.parse(payload)));
    else if(staging&&req.url==='/browser-pilot/config.json')response=Response.json({projectId,apiKey:env.TRACK_BROWSER_API_KEY,warehouseStaging:true});
    else if(staging&&req.url==='/warehouse-staging')response=await warehouse(request);
    else if(req.url==='/browser-stock')response=await stock(request);
    else if(req.url==='/device-approvals')response=await handle(request);
    else response=browserPilotResponse(request,env)||new Response(null,{status:404});
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  }catch{res.writeHead(500);res.end();}
});
server.listen(0,'127.0.0.1',()=>console.log(server.address().port));
