import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const root=fileURLToPath(new URL('../../',import.meta.url));
const html=readFileSync(resolve(root,'index.html'),'utf8');
const release=html.match(/<meta\s+name=["']voyage-release["']\s+content=["']([^"']+)/i)[1];
const origin='https://qa.example.test',base=origin+'/voyage-travel-app/';
function harness(){
 let online=true;const stores=new Map(),handlers={};
 const caches={open:async n=>{if(!stores.has(n))stores.set(n,new Map());const m=stores.get(n);return {put:async(k,v)=>m.set(k,v.clone()),match:async k=>m.get(k)?.clone()}},keys:async()=>[...stores.keys()],delete:async n=>stores.delete(n)};
 const self={location:{href:base+'voyage-sw.js?v='+release},addEventListener:(n,f)=>handlers[n]=f,clients:{claim:async()=>{}}};
 const fetch=async req=>{const u=new URL(typeof req==='string'?req:req.url);if(!online||u.origin!==origin)throw Error('Network unavailable');const p=resolve(root,u.pathname.slice('/voyage-travel-app/'.length)||'index.html');if(!existsSync(p))return new Response('',{status:404});return new Response(readFileSync(p),{headers:{'Content-Type':p.endsWith('.html')?'text/html':'application/octet-stream'}});};
 vm.runInNewContext(readFileSync(resolve(root,'voyage-sw.js'),'utf8'),{URL,Response,AbortSignal,AbortController,setTimeout,clearTimeout,fetch,caches,self});
 async function lifecycle(n){let p;handlers[n]({waitUntil:x=>p=x});return p;}
 function request(url,mode='cors'){let p;handlers.fetch({request:{url,mode,method:'GET'},respondWith:x=>p=x});return p;}
 return {stores,lifecycle,request,offline:()=>{online=false}};
}
test('real shell manifest installs without optional CDN, serves local map renderer and navigation offline, excludes APIs',async()=>{const h=harness();await h.lifecycle('install');await h.lifecycle('activate');h.offline();assert.match(await(await h.request(base,'navigate')).text(),/voyage-release/);for(const p of ['maplibre-gl.js','maplibre-gl.css','voyage-collection-map.css?v='+release,'voyage-collection-map.js?v='+release])assert.equal((await h.request(base+'v2-review-20261112/'+p)).status,200);assert.equal(h.request('https://example.supabase.co/rest/v1/trips'),undefined);assert.equal(h.request('https://tiles.openfreemap.org/styles/bright'),undefined);const cache=[...h.stores.values()][0];cache.delete(base+'v2-review-20261112/maplibre-gl.js');await assert.rejects(h.request(base,'navigate'));});

test('current Thailand V5 art and plane remain available offline; retired V4 assets are not cached',async()=>{const h=harness();await h.lifecycle('install');await h.lifecycle('activate');h.offline();for(const asset of ['voyage-thai-clean-v5.webp','voyage-thai-airplane-v5.webp']){const url=base+'v2-review-20261112/assets/'+asset;const r=await h.request(url);assert.equal(r.status,200);assert.equal(Buffer.compare(Buffer.from(await r.arrayBuffer()),readFileSync(resolve(root,'v2-review-20261112/assets/'+asset))),0);}const cache=[...h.stores.values()][0];for(const asset of ['voyage-thai-approved-fourface-v4.webp','voyage-thai-approved-fourface-still-v4.webp'])assert.equal(cache.has(base+'v2-review-20261112/assets/'+asset),false);});
