const productionId='zerostock-c5f5f';
export const pilotAppId='ch.zerogen.zerostock.pilot';

function singleReplace(source, pattern, replacement) {
  const all = [...source.matchAll(new RegExp(pattern.source, pattern.flags.replace('g','')+'g'))];
  if (all.length !== 1) throw new Error('Unexpected ZeroStock pilot build template.');
  return source.replace(pattern, () => replacement);
}

export function pilotGradle(source) {
  return singleReplace(source,/\bapplicationId\s+["']ch\.zerogen\.zerostock["']/,'applicationId "'+pilotAppId+'"');
}

export function pilotStrings(source) {
  for (const name of ['app_name','title_activity_main']) {
    source=singleReplace(source,new RegExp('<string name="'+name+'">[^<]*</string>'),
      '<string name="'+name+'">ZeroStock Pilot</string>');
  }
  for (const name of ['package_name','custom_url_scheme']) {
    source=singleReplace(source,new RegExp('<string name="'+name+'">ch\\.zerogen\\.zerostock</string>'),
      '<string name="'+name+'">'+pilotAppId+'</string>');
  }
  return source;
}

export function pilotHtml(source, config) {
  if (!config || !/^zerostock-v6-pilot-[a-z0-9]{3,11}$/.test(config.projectId)) {
    throw new Error('Use a dedicated Firebase project named zerostock-v6-pilot-<suffix>.');
  }
  const {projectId,apiKey,authDomain,databaseURL,appId,messagingSenderId}=config;
  const projectHosts = new RegExp('^https://(?:'+projectId+'(?:-default-rtdb)?\\.firebaseio\\.com|'+
    projectId+'-default-rtdb\\.europe-west1\\.firebasedatabase\\.app)/?$');
  if (!projectHosts.test(databaseURL) || authDomain!==projectId+'.firebaseapp.com' ||
      typeof apiKey!=='string' || !/^[a-zA-Z0-9_-]{12,100}$/.test(apiKey) ||
      typeof messagingSenderId!=='string' || !/^\d{1,20}$/.test(messagingSenderId) ||
      typeof appId!=='string' || !new RegExp('^1:'+messagingSenderId+':web:[a-f0-9]+$').test(appId)){
    throw new Error('Use the public Web App config and same-project European Firebase RTDB URL.');
  }
  const cfg={apiKey,authDomain,databaseURL:databaseURL.replace(/\/$/,''),projectId,messagingSenderId,appId};
  let result=singleReplace(source,/const FIREBASE_BASE_CONFIG\s*=\s*\{[\s\S]*?\};/,'const FIREBASE_BASE_CONFIG='+JSON.stringify(cfg)+';');
  result=singleReplace(result,/<script src="\.\/native-updates\.js"><\/script>/,'');
  result=singleReplace(result,/<title>[^<]*<\/title>/,'<title>ZeroStock Pilot</title>');
  // The connection settings contain read-only labels in the stock shell.
  result=result.replace('value="'+productionId+'" readonly','value="'+projectId+'" readonly')
    .replace(/value="https:\/\/zerostock-c5f5f-default-rtdb\.europe-west1\.firebasedatabase\.app" readonly/,
      'value="'+cfg.databaseURL+'" readonly');
  if(result.includes(productionId)) throw new Error('Production Firebase reference found in pilot HTML.');
  return result;
}
