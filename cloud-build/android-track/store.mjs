import {sharedTrackJob,sameSharedTrackJob,withLocalTrackDetails} from './sync-shape.mjs';
import {jobKt, normalizeKT, stableJSON, warehouseLinks, portableRecord} from './model.mjs';
export {normalizeKT, warehouseLinks};

const DB = 'zerostock_track_v6';
const SCHEMA = `
CREATE TABLE IF NOT EXISTS track_records (
  uid TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, kt TEXT NOT NULL,
  revision INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY(uid,kind,id)
);
CREATE INDEX IF NOT EXISTS track_kt ON track_records(uid,kt,kind);
CREATE TABLE IF NOT EXISTS track_events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, event_id TEXT NOT NULL,
  kind TEXT NOT NULL, record_id TEXT NOT NULL, kt TEXT NOT NULL, base_revision INTEGER NOT NULL,
  created_at INTEGER NOT NULL, state TEXT NOT NULL, body TEXT NOT NULL, UNIQUE(uid,event_id)
);
CREATE INDEX IF NOT EXISTS track_pending ON track_events(uid,state,seq);
`;

let nativeDb;
async function openNative() {
  if (globalThis.Capacitor?.getPlatform?.() !== 'android') throw Error('SQLite für Container Track erfordert Android.');
  const sqlite = globalThis.Capacitor.Plugins.CapacitorSQLite;
  try { await sqlite.createConnection({database:DB, version:1, encrypted:false, mode:'no-encryption', readonly:false}); }
  catch (error) { if (!/already|exist/i.test(String(error?.message))) throw error; }
  await sqlite.open({database:DB});
  await sqlite.execute({database:DB, statements:SCHEMA, transaction:true});
  return {
    query: async (statement, values) => (await sqlite.query({database:DB,statement,values})).values || [],
    run: (statement,values) => sqlite.run({database:DB,statement,values,transaction:false}),
    begin: () => sqlite.beginTransaction({database:DB}),
    commit: () => sqlite.commitTransaction({database:DB}),
    rollback: () => sqlite.rollbackTransaction({database:DB}),
  };
}

// One native connection is shared by account sessions; never interleave their transactions.
let turn = Promise.resolve();
function serialized(work) {
  const pending = turn.then(work);
  turn = pending.catch(() => {});
  return pending;
}
function checkId(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 180 || /[\u0000-\u001f]/.test(value)) {
    throw Error('Ungültige Datensatz-ID.');
  }
  return value;
}
function payload(value) {
  const copy = {...value};
  delete copy.revision;
  return stableJSON(copy);
}
function decode(row) { return {...JSON.parse(row.body), revision:row.revision}; }
const idColumn = {order:'kt',job:'jobId',timer:'id'};
const photoHashFormat=/^[a-f0-9]{64}$/;
const migrationHashFormat=/^[a-f0-9]{64}$/;
function keepMatchingLocalPhotoPaths(body,old,uid){
  const prefix='container-track/'+encodeURIComponent(uid).replaceAll('.','%2E')+'/photos/';
  function withPath(remote,local){
    const hash=remote?.contentHash;
    if(typeof hash!=='string'||!photoHashFormat.test(hash)||local?.path!==prefix+hash+'.jpg')return remote;
    return {...remote,path:local.path};
  }
  if(!Array.isArray(body.containers)||!Array.isArray(old?.containers))return body;
  return {...body,containers:body.containers.map((c,i)=>{
    const prior=old.containers[i];
    if(!c?.photos||!prior?.photos||prior.number!==c.number)return c;
    return {...c,photos:Object.fromEntries(Object.entries(c.photos).map(([step,photo])=>{
      const local=prior.photos[step];
      if(photo?.blob?.contentHash)return [step,{...photo,blob:withPath(photo.blob,local?.blob)}];
      return [step,withPath(photo,local)];
    }))};
  })};
}

export function createTrackStore({uid, can, isCurrent, gateway, database, localDetails=false}) {
  checkId(uid);
  let syncing;
  function check(permission) {
    if (!isCurrent() || !can('read') || (permission !== 'read' && !can(permission))) {
      throw Error('Kein Zugriff auf diese Sitzung.');
    }
  }
  async function db() {
    if (database) return database;
    if (!nativeDb) nativeDb = openNative().catch(e => { nativeDb = null; throw e; });
    return nativeDb;
  }
  function use(permission, operation, write=false) {
    check(permission);
    return serialized(async () => {
      const sql = await db();
      check(permission);
      if (write) await sql.begin();
      try {
        const result = await operation(sql);
        check(permission);
        if (write) await sql.commit();
        return result;
      } catch (e) { if (write) await sql.rollback(); throw e; }
    });
  }
  const readRecord = async (sql,kind,id) => (await sql.query(
    'SELECT * FROM track_records WHERE uid=? AND kind=? AND id=?',[uid,kind,id]))[0];
  const readList = async (sql,kind,kt) => (await sql.query(
    'SELECT * FROM track_records WHERE uid=? AND kind=?'+(kt ? ' AND kt=?':'')+' ORDER BY id',
    kt ? [uid,kind,normalizeKT(kt)] : [uid,kind])).map(decode);
  async function put(sql,kind,value,expectedRevision,permission='write') {
    const kt = normalizeKT(value.kt), id = checkId(value[idColumn[kind]]);
    const record={...value,kt},body=payload(record),old=await readRecord(sql,kind,id);
    if (old && old.kt !== kt) throw Error('Datensatz gehört zu einer anderen KT-Nummer.');
    if (old && stableJSON(portableRecord(JSON.parse(old.body))) === stableJSON(portableRecord(JSON.parse(body)))) return decode(old);
    const base = old?.revision || 0;
    if (base !== expectedRevision) throw Error('Versionskonflikt. Datensatz erneut laden.');
    const localTimer=localDetails&&kind==='timer';
    const localOnly=localDetails&&kind==='job'&&old&&sameSharedTrackJob(JSON.parse(old.body),record);
    const revision = localOnly ? base : base+1;
    await sql.run('INSERT OR REPLACE INTO track_records(uid,kind,id,kt,revision,body) VALUES(?,?,?,?,?,?)',
      [uid,kind,id,kt,revision,body]);
    if(localOnly)return {...JSON.parse(body),revision};
    const eventBody=localDetails&&kind==='job'?payload(sharedTrackJob(record)):body;
    await sql.run('INSERT INTO track_events(uid,event_id,kind,record_id,kt,base_revision,created_at,state,body) VALUES(?,?,?,?,?,?,?,?,?)',
      [uid,(permission==='import'?'import-':'')+crypto.randomUUID(),kind,id,kt,base,Date.now(),localTimer?'local':'pending',eventBody]);
    return {...JSON.parse(body),revision};
  }
  async function ensure(sql,kt,permission) {
    const key = normalizeKT(kt);
    return put(sql,'order',{kt:key},0,permission);
  }
  const history = async (sql,kt) => (await sql.query(
    'SELECT event_id AS eventId, kind, record_id AS id, base_revision+1 AS revision, created_at AS at, state,body FROM track_events WHERE uid=? AND kt=? ORDER BY created_at,seq',
    [uid,normalizeKT(kt)])).map(row=>{
      const body=JSON.parse(row.body);
      if(!can('photos'))for(const container of body.containers||[])delete container.photos;
      const dateCorrection=body._auditDateCorrection;delete body._auditDateCorrection;
      return {...row,body,reference:body.reference||'',...(dateCorrection?{dateCorrection}:{})};
    });
  const save = (kind,value,base) => use('write',async sql => {
    if(!localDetails||kind!=='timer')await ensure(sql,value.kt);
    return put(sql,kind,value,base ?? value.revision ?? 0);
  },true);
  return {
    ensureOrder: kt => use('write',sql => ensure(sql,kt),true),
    listOrders: () => use('read',sql => readList(sql,'order')),
    listJobs: kt => use('read',sql => readList(sql,'job',kt)),
    getTimers: kt => use('read',sql => readList(sql,'timer',kt)),
    listHistory: kt => use('read',sql => history(sql,kt)),
    getJob: id => use('read',async sql => {const row=await readRecord(sql,'job',checkId(id));return row ? decode(row) : null;}),
    getOrder: kt => use('read',async sql => {
      const key=normalizeKT(kt), record=await readRecord(sql,'order',key);
      if (!record) return null;
      return {...decode(record),jobs:await readList(sql,'job',key),timers:await readList(sql,'timer',key),history:await history(sql,key)};
    }),
    saveJob(kt,value,options) {
      if (typeof kt === 'object') { options=value; value=kt; kt=jobKt(value); }
      return save('job',{...value,kt:normalizeKT(kt)},options?.expectedRevision);
    },
    saveTimer: timer => save('timer',{...timer,kt:normalizeKT(timer.kt)},timer.revision),
    completeExport: (job,timer) => use('write',async sql=>{
      await ensure(sql,job.kt);
      const saved=await put(sql,'job',job,job.revision||0);
      const old=await readRecord(sql,'timer',timer.id);
      const savedTimer=old?decode(old):await put(sql,'timer',timer,0);
      return {job:saved,timer:savedTimer};
    },true),
    importRecords,
    sync
  };

  async function importRecords({jobs=[],timers=[]},{dryRun=false}={}) {
    return use('import',async sql=>{
      const records=[...jobs.map(body=>['job',body]),...timers.map(body=>['timer',body])];
      const report={inserted:0,duplicates:0,conflicts:0};
      const inserted=[], seen=new Set();
      for(const [kind,body] of records){
        const id=checkId(body[idColumn[kind]]), kt=jobKt(body);
        const dedupeKey=JSON.stringify([kind,id]);
        if(seen.has(dedupeKey)){report.conflicts++;continue;}
        seen.add(dedupeKey);
        const old=await readRecord(sql,kind,id);
        if(old){
          const previous=JSON.parse(old.body);
          const sameSource=typeof body.migrationFingerprint==='string' && migrationHashFormat.test(body.migrationFingerprint) &&
            body.migrationFingerprint===previous.migrationFingerprint;
          if(old.kt===kt&&(sameSource||stableJSON(portableRecord(previous))===stableJSON(portableRecord({...body,kt}))))report.duplicates++;
          else report.conflicts++;
        }else{report.inserted++;inserted.push([kind,body,kt]);}
      }
      if(dryRun || report.conflicts)return report;
      for(const [kind,body,kt] of inserted){await ensure(sql,kt,'import');await put(sql,kind,{...body,kt},0,'import');}
      return report;
    },!dryRun);
  }
  function sync(){
    check('read');
    if(!syncing)syncing=syncOnce().finally(()=>{syncing=null;});
    return syncing;
  }
  async function syncOnce(){
    check('read');
    if(!gateway)throw Error('Container-Track-Dienst ist nicht eingerichtet.');
    const rows=await use('read',sql=>sql.query('SELECT * FROM track_events WHERE uid=? AND state=? ORDER BY seq',[uid,'pending']));
    let synced=0,blocked=0;
    for(const candidate of rows){
      // Preserve pre-upgrade event bytes for idempotent retries, but never send
      // device-local logger records which were still queued at upgrade.
      if(localDetails&&candidate.kind==='timer'){
        await use('read',sql=>sql.run('UPDATE track_events SET state=? WHERE uid=? AND event_id=? AND state=?',
          ['local',uid,candidate.event_id,'pending']),true);
        continue;
      }
      const row=await use('read',async sql=>(await sql.query('SELECT * FROM track_events WHERE uid=? AND event_id=? AND state=?',[uid,candidate.event_id,'pending']))[0]);
      if(!row)continue;
      const conflicts=await use('read',sql=>sql.query('SELECT seq FROM track_events WHERE uid=? AND kind=? AND record_id=? AND state=? AND seq<?',[uid,row.kind,row.record_id,'conflict',row.seq]));
      if(conflicts.length){blocked++;continue;}
      const required=row.event_id.startsWith('import-')?'import':'write';
      check('read');
      if(!can(required)){blocked++;continue;}
      try{
        const ack=await gateway.sync({eventId:row.event_id,kind:row.kind,id:row.record_id,kt:row.kt,baseRevision:row.base_revision,at:row.created_at,body:portableRecord(JSON.parse(row.body))});
        if(!Number.isSafeInteger(ack?.revision)||ack.revision<1)throw Error('Ungültige Bestätigung.');
        await use(required,async sql=>{
          const delta=ack.revision-(row.base_revision+1);
          await sql.run('UPDATE track_events SET state=?,base_revision=? WHERE uid=? AND event_id=?',['synced',ack.revision-1,uid,row.event_id]);
          if(delta){
            await sql.run('UPDATE track_events SET base_revision=base_revision+? WHERE uid=? AND kind=? AND record_id=? AND state=? AND seq>?',[delta,uid,row.kind,row.record_id,'pending',row.seq]);
            await sql.run('UPDATE track_records SET revision=revision+? WHERE uid=? AND kind=? AND id=?',[delta,uid,row.kind,row.record_id]);
          }
        },true);
        synced++;
      }catch(error){
        if(error.status===409)await use(required,sql=>sql.run('UPDATE track_events SET state=? WHERE uid=? AND event_id=?',['conflict',uid,row.event_id]),true);
        throw error;
      }
    }
    const remote=await gateway.list();
    return use('read',async sql=>{
      for(const record of remote.records||[]){
        if(!['order','job','timer'].includes(record.kind))throw Error('Ungültige Serverantwort.');
        if(localDetails&&record.kind==='timer')continue;
        const id=checkId(record.id), kt=normalizeKT(record.kt);
        const pending=await sql.query("SELECT seq FROM track_events WHERE uid=? AND kind=? AND record_id=? AND state IN ('pending','conflict')",[uid,record.kind,id]);
        if(pending.length)continue;
        if(!Number.isSafeInteger(record.revision)||record.revision<1)throw Error('Ungültige Serverversion.');
        const old=await readRecord(sql,record.kind,id);
        if(!old||old.revision<=record.revision){
          const previous=old?JSON.parse(old.body):null;
          const body=record.kind==='job'?(localDetails?withLocalTrackDetails(record.body,previous,uid):
            (previous?keepMatchingLocalPhotoPaths(record.body,previous,uid):record.body)):record.body;
          await sql.run('INSERT OR REPLACE INTO track_records(uid,kind,id,kt,revision,body) VALUES(?,?,?,?,?,?)',[uid,record.kind,id,kt,record.revision,payload(body)]);
        }
      }
      for(const event of remote.events||[]){
        if(localDetails&&event.kind==='timer')continue;
        const eventId=event.actorUid===uid?checkId(event.eventId):'remote-'+checkId(event.historyId);
        if(!Number.isSafeInteger(event.revision)||event.revision<1||!Number.isSafeInteger(event.at)||event.at<0||!['order','job','timer'].includes(event.kind))throw Error('Ungültiger Verlauf.');
        const kt=normalizeKT(event.kt);
        const visible=localDetails&&event.kind==='job'?sharedTrackJob(event.body||{}):event.body||{};
        const historyBody=event.dateCorrection?{...visible,_auditDateCorrection:event.dateCorrection}:visible;
        await sql.run('INSERT OR IGNORE INTO track_events(uid,event_id,kind,record_id,kt,base_revision,created_at,state,body) VALUES(?,?,?,?,?,?,?,?,?)',
          [uid,eventId,event.kind,checkId(event.id),kt,event.revision-1,event.at,'synced',payload(historyBody)]);
      }
      return {synced,blocked};
    },true);
  }
}
