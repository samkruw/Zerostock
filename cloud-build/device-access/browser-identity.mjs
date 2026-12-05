// A non-exportable WebCrypto key per Firebase account, project and browser
// profile. Concurrent tabs race on IndexedDB add, never on overwrite.
export function createBrowserIdentity({projectId,uid,crypto=globalThis.crypto,indexedDB=globalThis.indexedDB}){
  if(!/^[a-z][a-z0-9-]{4,62}$/.test(projectId)||!uid||!crypto?.subtle||!indexedDB)throw Error('Sicherer Browser-Speicher fehlt.');
  const id=JSON.stringify([projectId,uid]);
  let ready;
  function open(){
    return new Promise((resolve,reject)=>{
      const r=indexedDB.open('zerostock-browser-identity',1);
      r.onupgradeneeded=()=>r.result.createObjectStore('keys');
      r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
      r.onblocked=()=>reject(Error('Browser-Speicher ist blockiert.'));
    });
  }
  function transact(db,mode,op){
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('keys',mode),r=op(tx.objectStore('keys'));
      tx.oncomplete=()=>resolve(r.result);
      tx.onabort=()=>reject(r.error||tx.error||Error('Browser-Speicher nicht verfügbar.'));
    });
  }
  async function load(){
    const db=await open();
    try{
      let pair=await transact(db,'readonly',store=>store.get(id));
      if(!pair){
        const next=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
        try{await transact(db,'readwrite',store=>store.add(next,id));pair=next;}
        catch(e){if(e?.name!=='ConstraintError')throw e;pair=await transact(db,'readonly',store=>store.get(id));}
      }
      if(pair?.privateKey?.extractable!==false)throw Error('Ungültiger Browser-Schlüssel.');
      const spki=await crypto.subtle.exportKey('spki',pair.publicKey);
      return {privateKey:pair.privateKey,publicKey:encode(spki),deviceId:encode(await crypto.subtle.digest('SHA-256',spki))};
    }finally{db.close();}
  }
  const key=()=>ready??=load().catch(e=>{ready=undefined;throw e;});
  return {identity:async()=>{const {publicKey,deviceId}=await key();return {publicKey,deviceId};},
    sign:async payload=>encode(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},(await key()).privateKey,new TextEncoder().encode(payload)))};
}
function encode(buffer){return btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
