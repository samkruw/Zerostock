import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { ref, get, set, update } from 'firebase/database';
import { warehouseGatewayOnlyRules } from '../track-gateway/warehouse-rules-policy.mjs';

test('candidate rules keep warehouse reads but deny direct writes and protect browser approvals',async()=>{
  const address=process.env.FIREBASE_DATABASE_EMULATOR_HOST||'';
  assert.match(address,/^(127\.0\.0\.1|localhost):\d+$/,'Requires local demo emulator.');
  const [host,port]=address.split(':');
  const original=JSON.parse(fs.readFileSync('database.rules.json','utf8'));
  const rules=warehouseGatewayOnlyRules(original);
  const env=await initializeTestEnvironment({projectId:'demo-zerostock-articles',
    database:{host,port:Number(port),rules:JSON.stringify(rules)}});
  try {
    await env.clearDatabase();
    await env.withSecurityRulesDisabled(async ctx=>set(ref(ctx.database()),{
      users:{admin:{role:'admin',active:true},staff:{role:'employee',active:true},
        customer:{role:'customer',active:true},disabled:{role:'employee',active:false}},
      cartons:{C:{id:'C',article:'400',name:'Container',location:'L1',stock:8,warn:2,min:0}},
      approvedBrowsers:{fixture:{active:true}},browserChallenges:{fixture:{expiresAt:100}}
    }));
    for(const uid of ['admin','staff']){
      const db=env.authenticatedContext(uid).database();
      await assertSucceeds(get(ref(db,'cartons/C')));
      await assertFails(update(ref(db,'cartons/C'),{stock:7}));
      await assertFails(set(ref(db,'movements/test'),{userId:uid,cartonId:'C',article:'400',type:'out',qty:1,stockAfter:7}));
      await assertFails(set(ref(db,'customerSummary/test'),{count:7}));
      await assertFails(update(ref(db),{'cartons/C/stock':7,'movements/test':{qty:1}}));
      await assertFails(get(ref(db,'approvedBrowsers')));
      await assertFails(set(ref(db,'approvedBrowsers/fixture'),{active:false}));
      await assertFails(get(ref(db,'browserChallenges')));
      await assertFails(set(ref(db,'browserChallenges/fixture'),{expiresAt:200}));
    }
    for(const ctx of [env.unauthenticatedContext(),env.authenticatedContext('customer'),env.authenticatedContext('disabled')]){
      await assertFails(get(ref(ctx.database(),'cartons/C')));
      await assertFails(update(ref(ctx.database(),'cartons/C'),{stock:7}));
    }
    await env.withSecurityRulesDisabled(async ctx=>assertSucceeds(update(ref(ctx.database(),'cartons/C'),{stock:7})));
  } finally {
    await env.cleanup();
  }
});
