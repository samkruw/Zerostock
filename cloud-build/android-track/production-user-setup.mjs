// Controlled Admin setup: no passwords/ID tokens stored, only a per-admin
// pending registration in encrypted native storage. Unknown Firebase creation
// outcome is never retried blindly. Only an explicit admin UI action calls this.
const err=code=>Object.assign(Error(code),{code});
export function createProductionUserSetup({getAuth,getEpoch,canManage,client,storage,createIdentity,resetPassword}){
  let busy=false;
  return async input=>{
    if(busy)throw err('USER_SETUP_BUSY');
    const auth=getAuth(),user=auth?.currentUser,epoch=getEpoch(),uid=user?.uid;
    const current=()=>{
      if(!uid||auth?.app?.options?.projectId!=='zerostock-v6-produktiv'||getAuth()!==auth||auth.currentUser!==user||
         !Number.isSafeInteger(epoch)||epoch<0||getEpoch()!==epoch||!canManage())throw err('USER_SETUP_DENIED');
    };
    current();const {name,email,role,language}=input||{};
    if(typeof name!=='string'||!name.trim()||name!==name.trim()||name.length>120||/[\p{Cc}\p{Cf}]/u.test(name)||
       typeof email!=='string'||email!==email.trim().toLowerCase()||email.length>254||!/^([^\s@]+)@([^\s@]+)\.([^\s@]+)$/.test(email)||
       !['admin','employee','customer'].includes(role)||!['de','en'].includes(language))throw err('USER_SETUP_INVALID');
    const normalized={name,email,role,language},key='zerostock.production.pending-user.v1.'+uid;
    busy=true;
    try{
      let pending=await storage.get(key);
      current();const list=await client.list();current();
      if(!Array.isArray(list?.users))throw err('USER_SETUP_DENIED');
      if(pending){
        if(JSON.stringify(pending.input)!==JSON.stringify(normalized))throw err('USER_SETUP_PENDING');
        if(!pending.uid)throw err('USER_SETUP_UNKNOWN');
      }else{
        if(list.users.some(row=>String(row.email||'').toLowerCase()===email))throw err('USER_SETUP_EXISTS');
        pending={input:normalized};await storage.set(key,pending);current();
        let identity;
        try{identity=await createIdentity(normalized);}catch(error){
          if(['auth/invalid-email','auth/email-already-in-use','auth/operation-not-allowed','auth/weak-password'].includes(error?.code))await storage.remove(key);
          throw error;
        }
        if(typeof identity?.uid!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(identity.uid))throw err('USER_SETUP_UNKNOWN');
        // Preserve the UID even if the original admin session ended during creation.
        // It stays encrypted and belongs to the initiating admin only.
        pending={input:normalized,uid:identity.uid};await storage.set(key,pending);current();
      }
      const result=await client.register({uid:pending.uid,...normalized});current();
      if(!['registered','duplicate'].includes(result?.status))throw err('USER_SETUP_UNKNOWN');
      await resetPassword(email);current();await storage.remove(key);
      return {status:'registered'};
    }finally{busy=false;}
  };
}
