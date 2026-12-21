// Bump VERSION whenever you change index.html so installed apps pick up the update.
var VERSION='tagoption-v1',SHELL=['./','./index.html','./manifest.webmanifest','./icon-192.png','./icon-512.png','./icon-maskable-512.png'];
self.addEventListener('install',function(e){e.waitUntil(caches.open(VERSION).then(function(c){return c.addAll(SHELL)}).then(function(){return self.skipWaiting()}))});
self.addEventListener('activate',function(e){e.waitUntil(caches.keys().then(function(k){return Promise.all(k.filter(function(n){return n!==VERSION}).map(function(n){return caches.delete(n)}))}).then(function(){return self.clients.claim()}))});
self.addEventListener('fetch',function(e){
  var r=e.request,u=new URL(r.url);
  if(r.method!=='GET')return;
  var own=u.origin===location.origin,lib=u.hostname==='cdn.jsdelivr.net';
  if(!own&&!lib)return; // never cache Supabase API calls
  if(r.mode==='navigate'){ // network first, fall back to cached app shell
    e.respondWith(fetch(r).then(function(res){var c=res.clone();caches.open(VERSION).then(function(ch){ch.put('./index.html',c)});return res}).catch(function(){return caches.match('./index.html')}));return}
  e.respondWith(caches.match(r).then(function(hit){
    var net=fetch(r).then(function(res){if(res.ok){var c=res.clone();caches.open(VERSION).then(function(ch){ch.put(r,c)})}return res}).catch(function(){return hit});
    return hit||net}));
});
