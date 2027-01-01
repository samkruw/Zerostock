import {test} from 'node:test';
import assert from 'node:assert/strict';
import {protectManifest,registerProductionDevice} from './pilot-native/configure-production-unsigned-check.mjs';
test('unsigned native candidate registers exact production bridge and removes INTERNET permission',()=>{
 const manifest='<manifest xmlns:android="http://schemas.android.com/apk/res/android"><application android:allowBackup="false" android:usesCleartextTraffic="false"/><uses-permission android:name="android.permission.INTERNET" /></manifest>';
 const secured=protectManifest(manifest);
 assert.match(secured,/xmlns:tools=/);assert.match(secured,/android.permission.INTERNET" tools:node="remove"/);
 assert.throws(()=>protectManifest(manifest.replace('false','true')));
 const java='package ch.zerogen.zerostock; public class MainActivity extends BridgeActivity { }';
 assert.match(registerProductionDevice(java),/registerPlugin\(TrackProductionDevicePlugin.class\)/);
 assert.throws(()=>registerProductionDevice(java.replace('BridgeActivity','TrackPilotDevicePlugin')));
});
