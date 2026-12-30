const cacheName='sideout-shell-v8';
self.addEventListener('install',event=>event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(['/','/media.js','/style.css','/drafts.js','/umpires.js','/players.js','/app.js','/rules.js','/court.js','/tournament.js','/profiles.js','/live.js','/teams.js','/room.js','/device.js','/social.js','/account.js','/manifest.webmanifest','/icon-192.png','/icon-512.png']))));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(
 keys.filter(key=>key.startsWith('sideout-shell-')&&key!==cacheName).map(key=>caches.delete(key))
))));
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET'||new URL(event.request.url).origin!==self.location.origin || /^\/(api|rooms|m)\//.test(new URL(event.request.url).pathname))return;
 event.respondWith(fetch(event.request).catch(()=>caches.match(event.request.mode==='navigate'?'/':event.request)));
});
