import {test} from 'node:test';
import assert from 'node:assert/strict';
import {plateCandidates,plateNumber} from './workbook.mjs';
import {createJobArchive} from './job-archive.mjs';
import {loggerView,loggerSummary,loggerDuration} from './logger-view.mjs';

test('OCR preserves leading zeros, discards raw prose and refuses ambiguous choices',()=>{
  assert.deepEqual(plateCandidates('CONTAINER NO.\n00235\nMade in CH'),['00235']);
  assert.deepEqual(plateCandidates('CONTAINER NO.\n00235\nKt. 0003'),['00235','0003']);
  assert.equal(plateNumber('00235 / 0003'),'');
  assert.deepEqual(plateCandidates('01.12.2026 01/12/2026 CT0001 12.2026 A-99999 99–2026'),[]);
  assert.deepEqual(plateCandidates('CT: CH-00014\n0134',['CH-00014','CH-0001']),['CH-00014','0134']);
  assert.deepEqual(plateCandidates('ＰＬＡＴＥ\n００２３５'),['00235']);
  assert.deepEqual(plateCandidates('NO SERIAL'),[]);
});

test('logger uses an absolute deadline and distinguishes waiting, due and overdue without resetting',()=>{
  const createdAt=Date.UTC(2026,11,4,12),dueAt=createdAt+loggerDuration,t={createdAt,dueAt};
  assert.deepEqual(loggerView(t,createdAt),{state:'waiting',text:'Logger-Start in 30:00',progress:0,remaining:loggerDuration});
  assert.equal(loggerView(t,dueAt-1).text,'Logger-Start in 00:01');
  assert.equal(loggerView(t,dueAt).state,'due');
  assert.equal(loggerView(t,dueAt+61000).text,'Überfällig seit 01:01 · Logger jetzt starten');
  assert.equal(loggerView({...t,confirmedAt:dueAt+7},dueAt+10000).state,'confirmed');
  assert.equal(loggerView({},dueAt).state,'unavailable');
  assert.equal(loggerView(t,createdAt+loggerDuration/2).progress,0.5);
  const summary=loggerSummary([{...t,dueAt:dueAt+3000,id:'future'},{...t,id:'now'},{...t,id:'confirmed',confirmedAt:dueAt},{}],dueAt);
  assert.equal(summary.count,2);assert.equal(summary.overdue,1);assert.equal(summary.next.timer.id,'now');
});

function localEntries(zip){
  const entries=new Map(),v=new DataView(zip.buffer,zip.byteOffset,zip.byteLength);
  for(let n=0;v.getUint32(n,true)===0x04034b50;){
    const size=v.getUint32(n+18,true),length=v.getUint16(n+26,true),extra=v.getUint16(n+28,true);
    const name=new TextDecoder().decode(zip.subarray(n+30,n+30+length));n+=30+length+extra;
    const data=zip.slice(n,n+size);n+=size;
    assert(!entries.has(name));entries.set(name,data);
  }
  return entries;
}
const photos=number=>({number,photos:{a:'A',b:'B'}});
const job={kt:'KT0007',mode:'return',reference:'R001',operationDate:'2026-12-04',containers:[photos('0003'),photos('0003'),photos('../Etikett')]};
test('ZIP preserves KT, leading zeros, unique repeated folders and numbered photos',async()=>{
  const archive=await createJobArchive(job,async v=>new Blob([v],{type:'image/jpeg'}));
  assert.equal(archive.type,'application/zip');
  const e=localEntries(new Uint8Array(await archive.arrayBuffer()));
  assert.deepEqual([...e.keys()],[
    'KT0007/KT0007.xlsx','KT0007/0003/01.jpg','KT0007/0003/02.jpg',
    'KT0007/0003[Container-02]/01.jpg','KT0007/0003[Container-02]/02.jpg',
    'KT0007/%2E%2E%2FEtikett/01.jpg','KT0007/%2E%2E%2FEtikett/02.jpg']);
  assert.equal(new TextDecoder().decode(e.get('KT0007/0003/02.jpg')),'B');
  assert.deepEqual([...e.get('KT0007/KT0007.xlsx').subarray(0,4)],[80,75,3,4]);
});
test('ZIP rejects an overly large result or missing photos instead of sending a partial archive',async()=>{
  const read=async v=>new Blob([v]);
  await assert.rejects(createJobArchive(job,read,{byteLimit:50}),/grösser/);
  await assert.rejects(createJobArchive({...job,containers:[]},read),/Keine Fotos/);
  await assert.rejects(createJobArchive(job,async()=>{throw Error('Photo is local only');}),/local only/);
});
