const cacheName='sideout-shell-v6';
self.addEventListener('install',event=>event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(['/','/media.js','/style.css','/drafts.js','/app.js','/rules.js','/court.js','/tournament.js','/profiles.js','/live.js','/teams.js','/room.js','/device.js','/social.js','/account.js','/manifest.webmanifest','/icon-192.png','/icon-512.png']))));
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET'||new URL(event.request.url).origin!==self.location.origin || /^\/(api|rooms|m)\//.test(new URL(event.request.url).pathname))return;
 event.respondWith(fetch(event.request).catch(()=>caches.match(event.request.mode==='navigate'?'/':event.request)));
});
