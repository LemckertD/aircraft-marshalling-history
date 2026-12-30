const C='amh-v09141-home-icon';
const assets=['./index.html','./manifest.webmanifest','./docking-icon.svg','./vest-exact-symbol-192.png','./vest-exact-symbol-512.png','./app-icon-192.png','./app-icon-512.png','./style.css','./style-extra.css','./style-final.css','./vrs-data.js','./mictronics-data.js','./adsbdb.js','./vdgs-sync.js','./aircraft-reference.js','./dashboard.css','./dashboard.js','./app.js','./update-ui.js'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(assets.map(a=>new Request(a,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('message',e=>{if(e.data?.type==='SKIP_WAITING')self.skipWaiting()});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('amh-')&&k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;if(e.request.mode==='navigate'){e.respondWith(caches.open(C).then(c=>c.match('./index.html')).then(r=>r||fetch(e.request)));return}e.respondWith(caches.open(C).then(c=>c.match(e.request)).then(r=>r||fetch(e.request)))});
