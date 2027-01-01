import {test} from 'node:test';
import assert from 'node:assert/strict';
import {plan,findArticleMatches,csv,excel,exportRows} from './browser-workspace-model.mjs';
test('browser planner handles same carton and container material rules; serials and exports are exact text',()=>{
 const cartons=[{id:'C',article:'400',kind:'container',name:'Container',stock:2,containerUnits:{x:{number:'0003',status:'in'}}},{id:'P',article:'0400',kind:'plate',name:'Plate',stock:5}];
 const config={kind:'container',containerId:'C',materials:[{cartonId:'C',qty:1},{cartonId:'P',qty:3}]};
 assert.equal(plan(config,cartons,2).capacity,1);assert.equal(plan(config,cartons,2).canFulfill,false);
 assert.equal(plan({kind:'packing',materials:[{cartonId:'P',qty:2}]},cartons,2).canFulfill,true);
 assert.equal(findArticleMatches(cartons,'0003')[0].serial,'0003');
 assert.equal(findArticleMatches(cartons,'https://example.invalid/?box=P')[0].article.article,'0400');
 const rows=exportRows({cartons,movements:[]});assert.match(csv(rows.serials),/0003/);assert.match(excel({Serien:rows.serials}),/ss:Type="String">0003/);
 assert.match(csv([[' =CMD()']]),/' =CMD/);assert.match(excel({Test:[['<tag>']]}),/&lt;tag&gt;/);
});
