import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createProductionWorker} from './worker.production.mjs';
import {productionDatabaseURL,productionProjectId as project,productionWorkerOrigin as origin} from './production-target.mjs';
const locked={TRACK_PROJECT_ID:project,TRACK_DATABASE_URL:productionDatabaseURL,ZS_WORKER_ORIGIN:origin,ZS_ANDROID_ACCESS:'locked'};
const key='AIza'+'A'.repeat(35),enabled={...locked,ZS_ANDROID_ACCESS:'enabled',ZS_BROWSER_ACCESS:'enabled',TRACK_BROWSER_API_KEY:key};
const make=()=>createProductionWorker({createFirebase:()=>{assert.fail('Static browser pages must not initialize Firebase admin.');}});
const fetchPage=(worker,path,env,host=origin,method='GET')=>worker.fetch(new Request(host+path,{method}),env);
test('browser assets require both explicit enablement flags and valid browser configuration',async()=>{
  const worker=make();
  for(const env of [locked,{...locked,ZS_BROWSER_ACCESS:'enabled',TRACK_BROWSER_API_KEY:key},
    {...enabled,ZS_BROWSER_ACCESS:undefined},{...enabled,TRACK_BROWSER_API_KEY:'not-a-firebase-key'},
    {...enabled,TRACK_PROJECT_ID:'zerostock-v6-pilot-sk26'}]){
    assert.equal((await fetchPage(worker,'/browser/',env)).status,404);
  }
  assert.equal((await fetchPage(worker,'/browser/',enabled,'https://example.invalid')).status,404);
});
test('candidate page serves only a production-bound UI and an allowlist of public assets',async()=>{
  const worker=make();
  const page=await fetchPage(worker,'/browser/',enabled);
  assert.equal(page.status,200);
  assert.match(page.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  assert.equal(page.headers.get('cache-control'),'no-store');
  const html=await page.text();assert.match(html,/\/browser\/browser-production\.mjs/);assert.match(html,/id="warehouseArticle" aria-label="Artikel"/);assert.match(html,/id="warehouseType" aria-label="Bewegung"/);assert.match(html,/webStockRows/);assert.match(html,/webJournalRows/);assert.match(html,/manifest.webmanifest/);
  assert.doesNotMatch(html,/TEST-400|Browser-Pilot|warehouse-staging/);
  const config=await fetchPage(worker,'/browser/config.json',{...enabled,TRACK_FIREBASE_SERVICE_ACCOUNT_JSON:'must-not-be-exposed'});
  assert.deepEqual(await config.json(),{projectId:project,apiKey:key});
  const script=await fetchPage(worker,'/browser/browser-production.mjs',enabled);
  assert.equal(script.status,200);const js=await script.text();
  assert.match(js,/\/browser-warehouse/);assert.doesNotMatch(js,/\/browser-stock|warehouse-staging\.zerostock|\/browser-pilot\/config/);
  for(const asset of ['browser-approval-client.mjs','browser-identity.mjs','browser-stock-client.mjs','browser-warehouse-staging.mjs','approval-client.mjs','approval-ui.mjs']){
    assert.equal((await fetchPage(worker,'/browser/'+asset,enabled)).status,200);
  }
  for(const [file,mime] of [['workspace.css','text/css'],['browser-workspace.css','text/css'],['manifest.webmanifest','application/manifest+json'],['service-worker.mjs','text/javascript'],['inter-latin.woff2','font/woff2'],['warehouse.webp','image/webp'],['icon-192.png','image/png']]){
    const r=await fetchPage(worker,'/browser/'+file,enabled);assert.equal(r.status,200);assert.ok(r.headers.get('content-type').startsWith(mime));
  }
  for(const path of ['/browser/browser-pilot.mjs','/browser/worker.production.mjs','/browser/.env','/browser-pilot/','/browser/config.json?leak=1']){
    const r=await fetchPage(worker,path,enabled);assert.equal(r.status,404,path);
  }
  assert.equal((await fetchPage(worker,'/browser/',enabled,origin,'POST')).status,405);
});
