import {jobKt, normalizeKT, stableJSON, warehouseLinks} from './model.mjs';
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

export function createTrackStore({uid, can, isCurrent, gateway, database}) {
  checkId(uid);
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
  async function put(sql,kind,value,expectedRevision) {
    const kt = normalizeKT(value.kt), id = checkId(value[idColumn[kind]]);
    const body = payload({...value,kt}), old = await readRecord(sql,kind,id);
    if (old && old.kt !== kt) throw Error('Datensatz gehört zu einer anderen KT-Nummer.');
    if (old?.body === body) return decode(old);
    const base = old?.revision || 0;
    if (base !== expectedRevision) throw Error('Versionskonflikt. Datensatz erneut laden.');
    const revision = base + 1;
    await sql.run('INSERT OR REPLACE INTO track_records(uid,kind,id,kt,revision,body) VALUES(?,?,?,?,?,?)',
      [uid,kind,id,kt,revision,body]);
    await sql.run('INSERT INTO track_events(uid,event_id,kind,record_id,kt,base_revision,created_at,state,body) VALUES(?,?,?,?,?,?,?,?,?)',
      [uid,crypto.randomUUID(),kind,id,kt,base,Date.now(),'pending',body]);
    return {...JSON.parse(body),revision};
  }
  async function ensure(sql,kt) {
    const key = normalizeKT(kt);
    return put(sql,'order',{kt:key},0);
  }
  const history = async (sql,kt) => (await sql.query(
    'SELECT event_id AS eventId, kind, record_id AS id, base_revision+1 AS revision, created_at AS at, state FROM track_events WHERE uid=? AND kt=? ORDER BY created_at,seq',
    [uid,normalizeKT(kt)]));
  const save = (kind,value,base) => use('write',async sql => {
    await ensure(sql,value.kt);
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
      for(const [kind,body] of records){
        const id=checkId(body[idColumn[kind]]), kt=jobKt(body);
        const old=await readRecord(sql,kind,id);
        if(old){
          if(old.body===payload({...body,kt}))report.duplicates++;
          else report.conflicts++;
        }else report.inserted++;
      }
      if(dryRun || report.conflicts)return report;
      for(const [kind,body] of records){const kt=jobKt(body);await ensure(sql,kt);await put(sql,kind,{...body,kt},0);}
      return report;
    },!dryRun);
  }
  async function sync(){
    check('read');
    if(!gateway)throw Error('Container-Track-Dienst ist nicht eingerichtet.');
    const rows=await use('read',sql=>sql.query('SELECT * FROM track_events WHERE uid=? AND state=? ORDER BY seq',[uid,'pending']));
    for(const row of rows){
      check('write');
      try{
        await gateway.sync({eventId:row.event_id,kind:row.kind,id:row.record_id,kt:row.kt,baseRevision:row.base_revision,at:row.created_at,body:JSON.parse(row.body)});
        await use('write',sql=>sql.run('UPDATE track_events SET state=? WHERE uid=? AND event_id=?',['synced',uid,row.event_id]),true);
      }catch(error){
        if(error.status===409)await use('write',sql=>sql.run('UPDATE track_events SET state=? WHERE uid=? AND event_id=?',['conflict',uid,row.event_id]),true);
        throw error;
      }
    }
    const remote=await gateway.list();
    return use('read',async sql=>{
      for(const record of remote.records||[]){
        if(!['order','job','timer'].includes(record.kind))throw Error('Ungültige Serverantwort.');
        const id=checkId(record.id), kt=normalizeKT(record.kt);
        const pending=await sql.query("SELECT seq FROM track_events WHERE uid=? AND kind=? AND record_id=? AND state IN ('pending','conflict')",[uid,record.kind,id]);
        if(pending.length)continue;
        if(!Number.isSafeInteger(record.revision)||record.revision<1)throw Error('Ungültige Serverversion.');
        const old=await readRecord(sql,record.kind,id);
        if(!old||old.revision<record.revision)await sql.run('INSERT OR REPLACE INTO track_records(uid,kind,id,kt,revision,body) VALUES(?,?,?,?,?,?)',[uid,record.kind,id,kt,record.revision,payload(record.body)]);
      }
      return {synced:rows.length};
    },true);
  }
}
