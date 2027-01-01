// Only manual delivery/return tasks are stored; stock and sync tasks are
// derived from a currently authorized snapshot. No old V5 database access.
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const err=code=>Object.assign(Error(code),{code});
const categories=['DELIVERY','RETURN'],priorities=['CRITICAL','HIGH','MEDIUM','LOW'],statuses=['OPEN','RESOLVED'];
const clean=(v,max,required=false)=>typeof v==='string'&&v.length<=max&&(!required||v.trim())&&!/[\p{Cc}\p{Cf}]/u.test(v);
function normalized(input){
  const {id,category,title,detail='',priority='MEDIUM'}=input||{};
  if(typeof id!=='string'||!uuid.test(id)||!categories.includes(category)||!priorities.includes(priority)||
     !clean(title,120,true)||!clean(detail,500))throw err('TASK_INVALID');
  return {id,category,title:title.trim(),detail:detail.trim(),priority};
}
export function createProductionTasks({withAccess,storage,now=Date.now}){
  async function load(scope){
    const value=await storage.get(scope.key);await scope.check();
    if(value==null)return {version:1,uid:scope.uid,deviceId:scope.deviceId,rows:[]};
    if(value.version!==1||value.uid!==scope.uid||value.deviceId!==scope.deviceId||!Array.isArray(value.rows)||value.rows.length>250||
       JSON.stringify(value).length>240000||new Set(value.rows.map(r=>r.id)).size!==value.rows.length)throw err('TASK_STORAGE_INVALID');
    for(const row of value.rows){
      try{normalized(row);}catch{throw err('TASK_STORAGE_INVALID');}
      if(!statuses.includes(row.status)||!Number.isSafeInteger(row.createdAt)||!Number.isSafeInteger(row.updatedAt))throw err('TASK_STORAGE_INVALID');
    }
    return value;
  }
  async function save(scope,data){
    await scope.check();
    if(data.rows.length>250||JSON.stringify(data).length>240000)throw err('TASK_LIMIT');
    await storage.set(scope.key,data);await scope.check();
  }
  const view=row=>({...row,sourceKey:'manual:'+row.id,type:row.category,action:'MANUAL',icon:row.category==='DELIVERY'?'↑':'↩'});
  const listTasks=(uid,all=false)=>withAccess(uid,async scope=>{
    const data=await load(scope);await scope.check();return data.rows.filter(row=>all||row.status==='OPEN').map(view);
  });
  const addTask=(uid,input)=>withAccess(uid,async scope=>{
    const task=normalized(input),data=await load(scope),old=data.rows.find(r=>r.id===task.id);
    if(old){
      if(JSON.stringify(normalized(old))!==JSON.stringify(task))throw err('TASK_CONFLICT');
      return view(old);
    }
    const time=now(),row={...task,status:'OPEN',createdAt:time,updatedAt:time};
    data.rows.push(row);await save(scope,data);return view(row);
  });
  const setTaskStatus=(uid,id,status)=>withAccess(uid,async scope=>{
    if(!uuid.test(id||'')||!statuses.includes(status))throw err('TASK_INVALID');
    const data=await load(scope),row=data.rows.find(r=>r.id===id);
    if(!row)throw err('TASK_MISSING');
    row.status=status;row.updatedAt=now();await save(scope,data);return view(row);
  });
  return {listTasks,addTask,setTaskStatus};
}
