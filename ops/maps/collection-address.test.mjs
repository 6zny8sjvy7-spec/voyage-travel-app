import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import worker from './thai-worker/worker.mjs';
import {qaD1} from './qa-d1.mjs';
const source=readFileSync(new URL('../../v2-review-20261112/voyage-collection-map.js',import.meta.url),'utf8');
test('address endpoint returns metadata without changing any location queue, rejects ambiguous and missing addresses',async t=>{
 const {db,sqlite}=qaD1();t.after(()=>sqlite.close());
 const env={APP_ORIGIN:'https://qa.invalid',AUTH:{fetch:async()=>Response.json({id:'qa-user'})},LOCATIONS:db,NEARBY_OSM:'1',DATA_USER_AGENT:'VOYAGE QA'};
 const original={status:'located',place:{lat:13.75,lon:100.52}};
 sqlite.prepare('INSERT INTO location_queue(id,url,name,next_at,result) VALUES (?,?,?,?,?)').run('legacy','https://maps.app.goo.gl/qa','Sample',0,JSON.stringify(original));
 let mode='one';t.mock.method(globalThis,'fetch',async input=>{
 const u=new URL(input);if(u.hostname==='api.mymemory.translated.net')return Response.json({responseStatus:503});
 assert.equal(u.hostname,'overpass-api.de');
 const place={type:'node',id:123,lat:13.75,lon:100.52,tags:{name:'Sample',amenity:'restaurant','addr:street':'QA road','addr:district':'QA district','addr:housenumber':'12'}};
 return Response.json({elements:mode==='none'?[]:mode==='many'?[place,{...place,id:124}]:[place]});
 });
 const send=async(name='Sample',lat=13.75)=> (await worker.fetch(new Request('https://worker.invalid/v1/address',{method:'POST',headers:{origin:env.APP_ORIGIN,authorization:'Bearer qa-token'},body:JSON.stringify({country:'TH',name,lat,lon:100.52})}),env,{})).json();
 const found=await send();assert.equal(found.status,'found');assert.equal(found.address,'12 QA road QA district');assert.equal(found.region,'QA district');assert.equal(found.lat,undefined);
 mode='many';assert.equal((await send()).status,'unavailable');
 mode='none';assert.equal((await send()).status,'unavailable');assert.equal((await send('Sample',99)).status,'invalid-input');
 assert.equal(sqlite.prepare('SELECT result FROM location_queue WHERE id=?').get('legacy').result,JSON.stringify(original));
});
test('same address lookup for ideas and foods; success/failure and edit cannot change original point or user address',async()=>{
 const calls=[],store=new Map();let resolve;
 const ctx={country:t=>t.countryCode,link:i=>i.url,nameKey:s=>s.toLowerCase(),knownMetadata:(...xs)=>xs.find(x=>typeof x==='string'&&x.trim())||'',service:{activity:'enabled'},endpoint:'https://example.test/v1/locate',navigator:{onLine:true},localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},URL,AbortSignal,Date,Map,JSON,Object,Number,String,Promise,clock(){},resolverHeaders:async()=>({Authorization:'Bearer test'}),fetch:async(u,o)=>{calls.push(JSON.parse(o.body));return new Promise(r=>resolve=r)}};
 vm.createContext(ctx);vm.runInContext(source.slice(source.indexOf('  const addressJobs='),source.indexOf('  const geo ='))+'\nthis.qa={positionWithAddress};',ctx);
 const t={countryCode:'TH',id:'qa'},i={name:'Sample',url:'https://maps.app.goo.gl/qa'},v={status:'located',place:{id:'p',lat:13.75,lon:100.52}},before=JSON.stringify(v),tick=()=>new Promise(r=>setImmediate(r));
 assert.equal(ctx.qa.positionWithAddress(t,i,v),v);await tick();assert.equal(calls.length,1);
 resolve({ok:true,json:async()=>({status:'found',source:'OpenStreetMap',address:'12 QA road',region:'QA district'})});await tick();
 for(const collection of ['foodWishlist','ideaPlaces']){const enriched=ctx.qa.positionWithAddress(t,{...i,sourceCollection:collection},v);assert.equal(enriched.place.address,'12 QA road');assert.equal(enriched.place.lat,13.75);assert.equal(enriched.place.lon,100.52);}
 assert.equal(JSON.stringify(v),before);assert.equal(ctx.qa.positionWithAddress(t,{...i,address:'User address'},v),v);
 const edit={...i,url:'https://maps.app.goo.gl/changed'};assert.equal(ctx.qa.positionWithAddress(t,edit,v),v);await tick();resolve({ok:false});await tick();
 assert.equal(ctx.qa.positionWithAddress(t,edit,v),v);assert.equal(ctx.qa.positionWithAddress(t,i,v).place.address,'12 QA road');assert.equal(calls.length,2);
});
