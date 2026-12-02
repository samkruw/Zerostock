export function serverConfiguration(env){
  const projectId=env.TRACK_PROJECT_ID;
  const port=Number(env.PORT||8787);
  let url;
  try{url=new URL(env.TRACK_DATABASE_URL);}catch{throw Error('Configure TRACK_DATABASE_URL.');}
  const databaseHost=/^[a-z0-9-]+(?:\.[a-z0-9-]+)?\.firebasedatabase\.app$|^[a-z0-9-]+\.firebaseio\.com$/;
  if(!projectId||!databaseHost.test(url.hostname)||url.protocol!=='https:'||url.username||url.password||
      url.search||url.hash||url.pathname!=='/'||url.port||!Number.isInteger(port)||port<1||port>65535){
    throw Error('Configure TRACK_PROJECT_ID, the HTTPS Firebase database URL and PORT.');
  }
  if(env.FIREBASE_DATABASE_EMULATOR_HOST||env.FIREBASE_AUTH_EMULATOR_HOST)throw Error('Production adapter cannot use emulator environment overrides.');
  return {projectId,databaseURL:url.href,port,host:env.TRACK_BIND_HOST||'127.0.0.1'};
}
