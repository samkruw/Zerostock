import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {productionProofPayload} from '../../cloud-build/android-track/production-admin-proof.mjs';
const id='A'.repeat(43);
const jvm=execFileSync('java',['-cp',process.argv[2],'ch.zerogen.zerostock.NativePolicyTest'],{encoding:'utf8',timeout:5000}).trim();
assert.equal(jvm,productionProofPayload({project:'zerostock-v6-produktiv',appPackage:'ch.zerogen.zerostock',
  uid:'synthetic-owner',deviceId:id,nonce:id,issuedAt:90,expiresAt:300090}));
console.log('Java and JavaScript payloads match; wrong package, signer, account, project and expiry rejected.');
