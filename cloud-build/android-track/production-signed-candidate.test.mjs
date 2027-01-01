import {test} from 'node:test';
import assert from 'node:assert/strict';
import {publicFirebaseConfig} from './stage-production-signed-candidate.mjs';
const c={apiKey:'AIza'+'A'.repeat(35),authDomain:'zerostock-v6-produktiv.firebaseapp.com',databaseURL:'https://zerostock-v6-produktiv-default-rtdb.europe-west1.firebasedatabase.app',projectId:'zerostock-v6-produktiv',appId:'1:123456:web:12345678',messagingSenderId:'123456'};
test('signed test stage accepts only production public client settings and excludes optional services',()=>{
 assert.deepEqual(publicFirebaseConfig(JSON.stringify({...c,storageBucket:'ignored',measurementId:'ignored'})),c);
 for(const bad of [{...c,projectId:'zerostock-v6-pilot-sk26'},{...c,private_key:'secret'},{...c,databaseURL:'https://other.firebaseio.com'},{...c,apiKey:'invalid'}])assert.throws(()=>publicFirebaseConfig(JSON.stringify(bad)));
});
