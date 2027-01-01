// Installable online shell; never cache authenticated responses, credentials,
// inventory, customer plans, or stale pages after the gateway is locked.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method==='GET'&&url.origin===self.location.origin&&url.pathname.startsWith('/browser/'))
    event.respondWith(fetch(event.request,{cache:'no-store'}));
});
