import {test} from 'node:test';
import assert from 'node:assert/strict';
import {datedJobKey,datedJobId,jobDate,matchingDatedJob,operationDateAt,validOperationDate} from './job-date.mjs';
import {warehouseLinks,suggestWarehouseContainers,trackOrderStatuses} from './model.mjs';
import {startJob} from './workflow.mjs';
import {returnMovementId} from './return-stock.mjs';

test('Swiss calendar date and leap day are validated without dropping leading zeroes',()=>{
  assert.equal(operationDateAt(Date.parse('2026-12-04T23:20:00Z')),'2026-12-05');
  assert.equal(validOperationDate('2024-02-29'),true);
  assert.equal(validOperationDate('2026-02-29'),false);
  assert.equal(jobDate({operationDate:'2026-12-04',createdAt:Date.parse('2026-12-05T08:00:00Z')}),'2026-12-04');
  assert.equal(jobDate({}), '');
});
test('duplicate input on two devices converges to one UUID; legitimate jobs remain separate',async()=>{
  const key=datedJobKey('kt-0007','return','2026-12-04',' ret  001 ');
  const id=await datedJobId(key);
  assert.equal(id,await datedJobId(datedJobKey('KT0007','return','2026-12-04','RET 001')));
  for(const parts of [['KT7','return','2026-12-04','RET 001'],['KT0007','delivery','2026-12-04','RET 001'],
    ['KT0007','return','2026-12-05','RET 001'],['KT0007','return','2026-12-04','RET 002']]){
    assert.notEqual(id,await datedJobId(datedJobKey(...parts)));
  }
  assert.throws(()=>datedJobKey('KT0007','return','2026-12-04','-'),/eindeutige/);
  const original={kt:'KT0007',mode:'return',createdAt:Date.parse('2026-12-04T12:00:00Z'),reference:'ret 001'};
  assert.equal(matchingDatedJob([original],key),original);
  const job=startJob({...original,operationDate:'2026-12-04',order:'T',type:'A',additionalWork:'0',quick:'0',count:1,loggerStoppedAt:1},id,original.createdAt);
  assert.ok(returnMovementId(job,0).includes(id));
  job.containers[0].number='0003';
  assert.equal(trackOrderStatuses('KT0007',[job])[0].operationDate,'2026-12-04');
});
test('same text label in a different article or KT does not leak into the order view',()=>{
  const unit=(number,reference)=>({number,reference});
  const cartons=[{id:'a',name:'A',containerUnits:{x:unit('0003','KT0007'),y:unit('0004','KT99')}},
    {id:'b',name:'B',containerUnits:{x:unit('0003','KT7'),y:unit('0004','KT99')}}];
  const jobs=[{kt:'KT0007',containers:[{cartonId:'a',number:'0004'}]},
    {kt:'KT7',containers:[{cartonId:'b',number:'0004'}]}];
  assert.deepEqual(warehouseLinks('KT0007',{cartons},jobs).units.map(x=>[x.cartonId,x.number]),[['a','0003'],['a','0004']]);
  assert.deepEqual(suggestWarehouseContainers('KT0007',{cartons}).map(x=>x.cartonId),['a']);
});
