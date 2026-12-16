const CACHE='moneymap-v2';
const FILES=['./','./index.html','./manifest.webmanifest','./icon-192.png','./icon-512.png','./apple-touch-icon.png','./sync.js','./firebase-config.js','./privacy.html'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
// Try the network first so updates show up; fall back to the saved copy when offline.
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||!(e.request.url.startsWith(self.location.origin)||/^https:\/\/(fonts\.(googleapis|gstatic)|www\.gstatic)\.com\//.test(e.request.url)))return;
e.respondWith(fetch(e.request).then(res=>{if(res.ok){const copy=res.clone();e.waitUntil(caches.open(CACHE).then(c=>c.put(e.request,copy)))}return res})
.catch(()=>caches.match(e.request).then(hit=>hit||Response.error())))});
