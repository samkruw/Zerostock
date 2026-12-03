import test from 'node:test';
import assert from 'node:assert/strict';
import * as model from './model.mjs';

test('ZeroStock suggestions match exact KT and article, retaining serial leading zeros',()=>{
 const state={movements:[
   {reference:'KT-0007',cartonId:'a',serialNumbers:['0003']},
   {reference:'KT7',cartonId:'b',serialNumbers:['0003']}
 ],cartons:[
   {id:'a',name:'A',containerUnits:{x:{number:'0003'},y:{number:'0004',reference:'0007'}}},
   {id:'b',name:'B',containerUnits:{x:{number:'0003'}}}
 ]};
 assert.deepEqual(model.suggestWarehouseContainers('KT0007',state).map(x=>[x.cartonId,x.number,x.type]),
   [['a','0003','A'],['a','0004','A']]);
});

test('ZeroStock receives only matching KT metadata, not photos or other orders',()=>{
 const jobs=[
   {kt:'KT0007',mode:'delivery',updatedAt:1,containers:[{number:'0003',type:'A',photos:{secret:'not shared'}}]},
   {kt:'KT0007',mode:'return',updatedAt:2,containers:[{number:'0003',type:'A',completedAt:2}]},
   {kt:'KT7',mode:'return',updatedAt:3,containers:[{number:'0007',type:'X'}]}
 ];
 assert.deepEqual(model.trackOrderStatuses('KT0007',jobs),[
   {number:'0003',type:'A',mode:'return',completed:true},
   {number:'0003',type:'A',mode:'delivery',completed:false}
 ]);
});
