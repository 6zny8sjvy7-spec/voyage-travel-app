import test from 'node:test';
import assert from 'node:assert/strict';
import {createWikidataIdentityLookup} from './wikidata-identity.mjs';
import {createCollectionLocator} from './collection-location.mjs';
const identity='cid:432100';
const raw='https://maps.google.com/?cid=432100';
const item='http://www.wikidata.org/entity/Q123456789';
const b=(point,entity=item)=>({item:{value:entity},...(point?{point:{value:point}}:{}),native:{value:'テストホテル'}});
const node={type:'node',id:123456789,lat:35.6,lon:139.7,tags:{wikidata:'Q123456789',tourism:'hotel',name:'Test Hotel'}};
const make=(bindings,elements,opts={})=>{
 const requests=[],writes=[];
 const fetcher=async u=>{
  requests.push(String(u));
  if(u.hostname==='query.wikidata.org')return Response.json({results:{bindings}});
  if(u.hostname==='overpass-api.de')return opts.outage?new Response('',{status:503}):Response.json({elements});
  throw Error('unexpected host');
 };
 return {requests,writes,fetcher,lookup:createWikidataIdentityLookup('VOYAGE-QA (test)',fetcher,{put:(...a)=>writes.push(a)},{osmLinkedFallback:true})};
};
test('one independent coordinate survives duplicate metadata without triggering OSM',async()=>{
 const f=make([b('Point(139.7 35.6)'),b('Point(139.7 35.6)')],[]);
 const result=await f.lookup(identity,'JP');assert.equal(result.status,'verified-independent');assert.equal(f.requests.length,1);assert.equal(f.writes.length,1);
 assert.match(new URL(f.requests[0]).searchParams.get('query'),/GROUP BY \?item \?point/);
});
test('same entity with conflicting coordinates can use a uniquely tagged OSM node, independently labeled preview only',async()=>{
 const f=make([b('Point(139.7 35.61)'),b('Point(139.7 35.62)')],[node]);
 const result=await f.lookup(identity,'JP');assert.equal(result.status,'verified-independent-osm');assert.equal(result.place.source,'OpenStreetMap');assert.equal(result.place.lat,35.6);assert.equal(result.place.previewOnly,true);assert.equal(f.writes.length,0);assert.match(decodeURIComponent(f.requests[1]),/wikidata.*Q123456789/);
});
test('no P625 yet same CID entity can use independently tagged building representative point',async()=>{
 const way={...node,type:'way',geometry:[{lat:35.6,lon:139.7},{lat:35.6,lon:139.71},{lat:35.61,lon:139.71},{lat:35.61,lon:139.7},{lat:35.6,lon:139.7}]};
 const f=make([b(null)],[way]);const result=await f.lookup(identity,'JP');assert.equal(result.place.level,'building');assert.ok(result.place.lat>35.6&&result.place.lat<35.61);assert.match(result.place.positionPrecision,/非 Google/);
});
test('CID mapping to multiple entities never selects one, including entity without P625',async()=>{
 const f=make([b('Point(139.7 35.6)'),b(null,'http://www.wikidata.org/entity/Q987654321')],[node]);
 const result=await f.lookup(identity,'JP');assert.equal(result.status,'identity-conflict');assert.equal(f.requests.length,1);assert.equal(f.writes.length,0);
});
test('multiple OSM linked objects are not silently chosen; brand tag is not feature identity',async()=>{
 const f=make([b(null)],[node,{...node,id:123456790}]);const result=await f.lookup(identity,'JP');assert.equal(result.fallbackStatus,'osm-identity-conflict');assert.equal(result.place,undefined);
 const g=make([b(null)],[{...node,tags:{'brand:wikidata':'Q123456789',tourism:'hotel'}}]);assert.equal((await g.lookup(identity,'JP')).fallbackStatus,'osm-identity-not-indexed');
});
test('missing CID, OSM outage and unknown Place ID remain distinguishable',async()=>{
 const f=make([],[]);assert.equal((await f.lookup(identity,'JP')).status,'identity-not-indexed');assert.equal(f.requests.length,1);
 const g=make([b(null)],[],{outage:true});const r=await g.lookup(identity,'JP');assert.equal(r.status,'identity-no-coordinate');assert.equal(r.fallbackStatus,'osm-identity-unavailable');
 assert.equal((await f.lookup('place:ChIJexample','JP')).status,'identity-not-indexed');
 assert.match(new URL(f.requests.at(-1)).searchParams.get('query'),/P2888/);
});
test('original destination coordinates never depend on OSM fallback or translation success',async()=>{
 let calls=0;const locator=createCollectionLocator(null,{exactSharePreview:true,osmLinkedFallback:true,wikidataUserAgent:'QA',fetcher:async()=>{calls++;throw Error('offline')},translateNames:async()=>{throw Error('offline')}});
 try{const result=await locator.locate({url:'https://www.google.com/maps/place/Example/@35,139,17z/data=!1s0x123:0x698!8m2!3d35.612345678!4d139.712345678',country:'JP'});assert.equal(result.status,'located');assert.deepEqual([result.place.lat,result.place.lon],[35.612345678,139.712345678]);assert.equal(calls,0);}finally{locator.close();}
});
test('isolated collection locator exposes OSM evidence but does not persist it or claim Google exact coordinates',async()=>{
 const f=make([b('Point(139.7 35.61)'),b('Point(139.7 35.62)')],[node]);
 const locator=createCollectionLocator(null,{exactSharePreview:true,osmLinkedFallback:true,wikidataUserAgent:'QA',fetcher:f.fetcher,identityStore:{put:(...a)=>f.writes.push(a)}});
 try{const result=await locator.locate({url:raw,country:'JP'});assert.equal(result.status,'located');assert.equal(result.previewOnly,true);assert.equal(result.place.previewOnly,true);assert.equal(result.place.coordinateOrigin,'independent-open-position');assert.match(result.place.source,/OpenStreetMap/);assert.equal(f.writes.length,0);}finally{locator.close();}
});
test('OSM fallback is not enabled in the non-preview locator even if flag supplied',async()=>{
 const f=make([b(null)],[node]);const locator=createCollectionLocator(null,{exactSharePreview:false,osmLinkedFallback:true,wikidataUserAgent:'QA',fetcher:f.fetcher});
 try{const result=await locator.locate({url:raw,country:'JP'});assert.notEqual(result.status,'located');assert.deepEqual(f.requests.map(u=>new URL(u).hostname),['maps.google.com','query.wikidata.org']);}finally{locator.close();}
});
test('CID-only unresolved identity still performs local-language search with the unique entity labels',async()=>{
 const f=make([b('Point(139.7 35.61)'),b('Point(139.7 35.62)')],[]);const trace=[];const translations=[];
 const locator=createCollectionLocator(null,{exactSharePreview:true,osmLinkedFallback:true,wikidataUserAgent:'QA',fetcher:f.fetcher,onQuery:r=>trace.push(r),translateNames:async req=>{translations.push(req);return ['テストホテル'];}});
 try{const result=await locator.locate({url:raw,country:'JP'});assert.equal(result.status,'pending');assert.equal(translations.length,1);assert.equal(translations[0].language,'ja');assert.ok(translations[0].names.includes('テストホテル'));assert.ok(trace.find(r=>r.stage==='destination-local-search').terms.includes('テストホテル'));}finally{locator.close();}
});
