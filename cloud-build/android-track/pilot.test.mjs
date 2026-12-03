import test from 'node:test';
import assert from 'node:assert/strict';
import * as pilot from './pilot.mjs';

const prod='zerostock-c5f5f';
const testId='zerostock-v6-pilot-ab12';
const fixture={
  apiKey:'fixture-not-a-live-key', authDomain:testId+'.firebaseapp.com',
  databaseURL:'https://'+testId+'-default-rtdb.europe-west1.firebasedatabase.app',
  projectId:testId,messagingSenderId:'1234',appId:'1:1234:web:0123456789abc'
};
const html='<head><title>ZeroStock</title></head><script src="./native-updates.js"></script>\n<script>\nconst FIREBASE_BASE_CONFIG={projectId:"'+prod+'"};\nconst result=1;\n</script>';
test('pilot uses a separate application ID and keeps the native Java namespace',()=>{
  assert.equal(pilot.pilotAppId,'ch.zerogen.zerostock.pilot');
  assert.equal(pilot.pilotGradle('namespace "ch.zerogen.zerostock"\n    applicationId "ch.zerogen.zerostock"'),
    'namespace "ch.zerogen.zerostock"\n    applicationId "ch.zerogen.zerostock.pilot"');
});
test('pilot leaves no production project or production updater in the staged shell',()=>{
  const staged=pilot.pilotHtml(html,fixture);
  assert.ok(staged.includes(testId));assert.ok(staged.includes('ZeroStock Pilot'));
  assert.ok(!staged.includes(prod));assert.ok(!staged.includes('native-updates.js'));
});
test('missing config, production project, mismatched RTDB and injected values are rejected',()=>{
  assert.throws(()=>pilot.pilotHtml(html));
  assert.throws(()=>pilot.pilotHtml(html,{...fixture,projectId:prod}));
  assert.throws(()=>pilot.pilotHtml(html,{...fixture,databaseURL:'https://'+prod+'.firebaseio.com'}));
  assert.throws(()=>pilot.pilotHtml(html,{...fixture,apiKey:'</script>'}));
});
