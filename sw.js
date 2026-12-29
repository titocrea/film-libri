/* Scaffale: apre l'app senza connessione. Tocca SOLO le memorie che iniziano per "scaffale-":
   le altre app sullo stesso indirizzo github.io hanno le loro. */
const V='scaffale-app-03d6b5f3',COP='scaffale-copertine',MAX=500;
const BASE=['./',...['manifest.webmanifest','icon-192.png','apple-touch-icon.png'].map(n=>n+'?v=f7f7c4')];
const IMG=['image.tmdb.org','www.ibs.it','img2.libreriauniversitaria.it','covers.openlibrary.org'];
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(BASE.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('scaffale-')&&n!==V&&n!==COP).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
/* pagina: prima la rete (così gli aggiornamenti arrivano subito), dopo 3 secondi la copia salvata */
const pagina=async r=>{const c=await caches.open(V),old=await c.match('./');const net=fetch(r,{cache:'no-cache'}).then(async x=>{if(x.ok)await c.put('./',x.clone());return x});if(!old)return net;net.catch(()=>{});
 return Promise.race([net.then(x=>x.ok?x:old).catch(()=>old),new Promise(ok=>setTimeout(()=>ok(old),3000))])};
/* copertine e locandine: prima la copia salvata; al massimo MAX, poi escono le più vecchie */
const copertina=async e=>{const c=await caches.open(COP),h=await c.match(e.request.url);if(h)return h;const x=await fetch(e.request);if(x.ok||x.type==='opaque')e.waitUntil(c.put(e.request.url,x.clone()).then(()=>c.keys()).then(k=>Promise.all(k.slice(0,Math.max(0,k.length-MAX)).map(q=>c.delete(q)))).catch(()=>{}));return x};
self.addEventListener('fetch',e=>{const r=e.request,u=new URL(r.url);if(r.method!=='GET')return;
 if(r.mode==='navigate'&&u.href.startsWith(self.registration.scope))return e.respondWith(pagina(r));
 if(u.href.startsWith(self.registration.scope))return e.respondWith(caches.open(V).then(c=>c.match(r)).then(x=>x||fetch(r)));
 if(r.destination==='image'&&IMG.includes(u.host))e.respondWith(copertina(e))});
