import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createFieldLab} from './model.mjs';
const key='KT0007',deliveryId='7d19bff6-373b-45a0-8c31-bacced7f3db3',returnId='1d19bff6-373b-45a0-8c31-bacced7f3db3';
test('offline field lab reuses atomic stock logic and saves only local synthetic data',async()=>{
  const backing=new Map(),storage={getItem:k=>backing.get(k),setItem:(k,v)=>backing.set(k,v)};
  const lab=createFieldLab(storage),createdAt=Date.now()-10,operationDate='2026-12-05';
  assert.equal(lab.cartons()[0].stock,1);
  const job=(jobId,mode,number)=>({jobId,kt:key,mode,operationDate,reference:'Lokaler Test',createdAt,
    containers:[{number,type:'400',cartonId:'lab400',completedAt:mode==='return'?createdAt+2:null}]});
  const move=(kind,id,body)=>({eventId:crypto.randomUUID(),kind,id,kt:key,at:Date.now(),body,baseRevision:0});
  const delivery=job(deliveryId,'delivery','0400'),ret=job(returnId,'return','0401');
  await lab.gateway.sync(move('order',key,{kt:key}));
  for(const j of [delivery,ret])await lab.gateway.sync(move('job',j.jobId,j));
  assert.equal(lab.cartons()[0].stock,1);
  await lab.book({...delivery,revision:1},0,'delivery');assert.equal(lab.cartons()[0].stock,0);
  const reopened=createFieldLab(storage);
  await reopened.book({...delivery,revision:1},0,'delivery');assert.equal(reopened.cartons()[0].stock,0);
  await reopened.book({...ret,revision:1},0,'return');assert.equal(reopened.cartons()[0].stock,1);
  assert.deepEqual(reopened.movements().map(m=>m.serialNumbers[0]),['0400','0401']);
});
