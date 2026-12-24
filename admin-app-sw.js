const CACHE_NAME="asah-admin-app-v1";
const SHELL=["./admin-app.html","./admin-app.webmanifest","./assets/app-icon-192.png","./assets/app-icon-512.png"];
self.addEventListener("install",event=>event.waitUntil(caches.open(CACHE_NAME).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener("activate",event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("asah-admin-app-")&&k!==CACHE_NAME).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",event=>{
 const req=event.request,url=new URL(req.url);
 if(req.method!=="GET"||url.origin!==self.location.origin)return;
 if(req.mode==="navigate"&&url.pathname.endsWith("/admin-app.html")){
  event.respondWith(fetch(req).then(res=>{if(res.ok)caches.open(CACHE_NAME).then(c=>c.put("./admin-app.html",res.clone()));return res;}).catch(()=>caches.match("./admin-app.html")));return;
 }
 if(SHELL.some(p=>new URL(p,self.registration.scope).pathname===url.pathname))event.respondWith(caches.match(req).then(r=>r||fetch(req)));
});