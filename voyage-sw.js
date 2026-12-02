/* VOYAGE: public application shell only. Never cache API responses or travel data. */
"use strict";
const ROOT=new URL("./",self.location.href), RELEASE=new URL(self.location.href).searchParams.get("v");
const PREFIX="voyage-public-shell-v1-", CACHE=PREFIX+RELEASE, MARKER=new URL("__offline_shell_manifest__",ROOT).href;
const LEAFLET="https://unpkg.com/leaflet@1.9.4/dist/";
const CDN=new Set([LEAFLET+"leaflet.js",LEAFLET+"leaflet.css"]);
const REQUIRED=["v2-review-20261112/maplibre-gl.js","v2-review-20261112/maplibre-gl.css","v2-review-20261112/voyage-collection-map.css?v="+encodeURIComponent(RELEASE)];
const OPTIONAL=[...CDN,...["v2-review-20261112/assets/voyage-thai-approved-fourface-v4.webp","v2-review-20261112/assets/voyage-thai-approved-fourface-still-v4.webp","v2-review-20261112/assets/voyage-thai-clean-v5.webp","v2-review-20261112/assets/voyage-thai-airplane-v5.webp"].map(p=>new URL(p,ROOT).href)].concat(["images/marker-icon.png","images/marker-icon-2x.png","images/marker-shadow.png","images/layers.png","images/layers-2x.png"].map(p=>LEAFLET+p));
function staticURL(raw,base){
 const u=new URL(raw,base);
 if(u.origin===ROOT.origin&&u.pathname.startsWith(ROOT.pathname)&&/\.(js|css)$/.test(u.pathname))return u.href;
 if(CDN.has(u.href))return u.href;
 throw Error("Unsupported offline dependency");
}
function shellManifest(html){
 const version=html.match(/<meta\s+name=["']voyage-release["']\s+content=["']([^"']+)["']/i)?.[1];
 if(version!==RELEASE)throw Error("Release mismatch");
 const base=new URL(html.match(/<base\s+href=["']([^"']+)["']/i)?.[1]||ROOT.href,ROOT);
 if(base.origin!==ROOT.origin||!base.pathname.startsWith(ROOT.pathname))throw Error("Invalid offline base");
 const tags=[...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)].map(m=>m[1]);
 for(const m of html.matchAll(/<link\b[^>]*>/gi)){const tag=m[0];if(/\brel=["']stylesheet["']/i.test(tag)){const href=tag.match(/\bhref=["']([^"']+)["']/i)?.[1];if(href)tags.push(href)}}
 return [...new Set([...tags.map(x=>staticURL(x,base)).filter(url=>!CDN.has(url)),...REQUIRED.map(x=>staticURL(x,ROOT))])];
}
async function fetchStatic(url,timeout=15000){const res=await fetch(url,{cache:"reload",credentials:"omit",redirect:"follow",signal:AbortSignal.timeout(timeout)});if(!res.ok||res.type==="opaque")throw Error("Offline asset unavailable");if(/\.(js|css)(\?|$)/.test(url)&&/text\/html/i.test(res.headers.get("Content-Type")||""))throw Error("Invalid offline asset");return res}
async function readyManifest(cache){const marker=await cache.match(MARKER);if(!marker)return null;const manifest=await marker.json();if(manifest.release!==RELEASE||!Array.isArray(manifest.urls))return null;for(const url of manifest.urls)if(!await cache.match(url,{ignoreVary:true}))return null;return manifest}
async function installShell(){
 if(!/^[A-Za-z0-9._-]{1,80}$/.test(RELEASE||""))throw Error("Missing offline release");
 const cache=await caches.open(CACHE);if(await readyManifest(cache))return;
 const htmlResponse=await fetchStatic(ROOT.href),html=await htmlResponse.clone().text(),urls=shellManifest(html);
 try{
  await cache.put(ROOT.href,htmlResponse);
  await Promise.all(urls.map(async url=>cache.put(url,await fetchStatic(url))));
  await Promise.allSettled(OPTIONAL.map(async url=>cache.put(url,await fetchStatic(url,4000))));
  await cache.put(MARKER,new Response(JSON.stringify({release:RELEASE,urls:[ROOT.href,...urls]}),{headers:{"Content-Type":"application/json"}}));
  if(!await readyManifest(cache))throw Error("Incomplete offline shell");
 }catch(e){await caches.delete(CACHE);throw e}
}
self.addEventListener("install",e=>e.waitUntil(installShell()));
self.addEventListener("activate",e=>e.waitUntil((async()=>{const cache=await caches.open(CACHE);if(!await readyManifest(cache))throw Error("Incomplete offline activation");await self.clients.claim();for(const name of await caches.keys())if(name.startsWith(PREFIX)&&name!==CACHE)await caches.delete(name)})()));
async function networkNavigation(req){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6000);try{const res=await fetch(req,{signal:controller.signal});if(res.ok)return res;throw Error("Website unavailable")}catch(e){const c=await caches.open(CACHE),manifest=await readyManifest(c);if(manifest){const saved=await c.match(ROOT.href);if(saved)return saved}throw e}finally{clearTimeout(timer)}}
async function networkAsset(req){try{const res=await fetch(req);if(res.ok||res.type==="opaque")return res;throw Error("Asset unavailable")}catch(e){const c=await caches.open(CACHE),saved=await c.match(req.url,{ignoreVary:true});if(saved)return saved;throw e}}
self.addEventListener("fetch",e=>{
 const req=e.request;if(req.method!=="GET")return;const url=new URL(req.url);
 // No API, auth, external maps, translations or release polling interceptions.
 if(req.mode==="navigate"&&url.origin===ROOT.origin&&(url.pathname===ROOT.pathname||url.pathname===ROOT.pathname+"index.html")){e.respondWith(networkNavigation(req));return}
 const isShell=url.origin===ROOT.origin&&url.pathname.startsWith(ROOT.pathname+"v2-review-20261112/")&&/\.(js|css|webp|png|jpg|jpeg|svg|json)$/.test(url.pathname);
 if(isShell||url.href===new URL("qa-config.js",ROOT).href||CDN.has(url.href)||OPTIONAL.includes(url.href))e.respondWith(networkAsset(req));
});
self.addEventListener("message",e=>{if(e.data?.type!=="VOYAGE_OFFLINE_STATUS"||!e.ports?.[0])return;const port=e.ports[0];e.waitUntil((async()=>{try{const cache=await caches.open(CACHE);const m=await readyManifest(cache);port.postMessage({release:RELEASE,ready:!!m,count:m?.urls.length||0})}catch{port.postMessage({release:RELEASE,ready:false,count:0})}})())});
