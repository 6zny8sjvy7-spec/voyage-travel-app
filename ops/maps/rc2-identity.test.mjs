import test from 'node:test';
import assert from 'node:assert/strict';
import {destination,placeIdentifier,identityKey} from './map-url.mjs';
import {createWikidataIdentityLookup} from './wikidata-identity.mjs';
import {createCollectionLocator} from './collection-location.mjs';
import worker from './thai-worker/worker.mjs';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
const id='ChIJfixture123456789';
const raw='https://www.google.com/maps/search/?api=1&query=place_id:'+id;
const exact='https://www.google.com/maps/place/Test/data=!1s0x123:0x456!8m2!3d13.75!4d100.52';
const point={item:{value:'http://www.wikidata.org/entity/Q12345'},point:{value:'Point(100.53 13.76)'}};
const response=rows=>Response.json({results:{bindings:rows}});
test('query=place_id is recognized without inventing CID',()=>{
 assert.equal(identityKey(placeIdentifier(new URL(raw))),'place:'+id);
});
test('exact public Place ID link may resolve independent CC0 coordinates; never labelled Google exact',async()=>{
 const requests=[];
 const lookup=createWikidataIdentityLookup('QA',async url=>{requests.push(url.searchParams.get('query'));return response([point]);});
 const out=await lookup('place:'+id,'TH');
 assert.match(requests[0],/wdt:P2888/);assert.ok(requests[0].includes('q=place_id:'+id));
 assert.equal(out.status,'verified-independent');assert.equal(out.place.destinationIdentity,'place:'+id);assert.equal(out.place.coordinateOrigin,'independent-open-position');assert.equal(out.place.source,'Wikidata');assert.match(out.place.positionPrecision,/非 Google/);
});
test('exact public link conflict cannot silently pick an entity',async()=>{
 const lookup=createWikidataIdentityLookup('QA',async()=>response([point,{...point,item:{value:'http://www.wikidata.org/entity/Q99999'}}]));
 const out=await lookup('place:'+id,'TH');assert.equal(out.status,'identity-conflict');assert.equal(out.place,undefined);
});
test('an unavailable canonical redirect remains retryable, original identity preserved',async()=>{
 for(const [status,reason] of [[429,'rate-limited'],[503,'provider-unavailable'],[403,'verification']]){
  const out=await destination(raw,async()=>new Response(null,{status}));assert.equal(out.url.href,raw);assert.equal(out.lookupReason,reason);
 }
 const out=await destination(raw,async()=>{throw Error('offline')});assert.equal(out.lookupReason,'network');assert.equal(out.url.href,raw);
});
test('Google Maps short-link outage reports real reason, general article shares stay neutral',async()=>{
 const short='https://maps.app.goo.gl/fixture';
 const a=await destination(short,async()=>new Response(null,{status:503}));
 assert.equal(a.result.reason,'provider-unavailable');assert.equal(a.result.retryable,true);
 // A generic Google share can redirect to a map or an article. Resolve the
 // share URL itself, but never request the external article destination.
 let hits=0;
 const b=await destination('https://share.google/fixture',async()=>{hits++;return new Response(null,{status:302,headers:{location:'https://example.com/article'}});});
 assert.equal(b.result.status,'non-map');assert.equal(b.result.reason,'external-share');assert.equal(hits,1);
});
test('formal Worker and local preserve Google lock instead of replacing confirmed point with independent source',async t=>{
 t.mock.method(globalThis,'fetch',async()=>assert.fail('locked point needs no other provider'));
 const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(readFileSync(new URL('./thai-worker/schema.sql',import.meta.url),'utf8'));
 const env={BOOKMARK_URL_POINTS:'0',APP_ORIGIN:'https://qa.invalid',AUTH:{fetch:async()=>Response.json({id:'qa-user'})},LOCATIONS:{prepare:sql=>({bind:(...args)=>({run:async()=>({meta:sqlite.prepare(sql).run(...args)}),first:async()=>sqlite.prepare(sql).get(...args)||null,all:async()=>({results:sqlite.prepare(sql).all(...args)})})})}};
 const req=new Request('https://qa.invalid/v1/locate',{method:'POST',headers:{origin:env.APP_ORIGIN,authorization:'Bearer qa-token'},body:JSON.stringify({url:exact,country:'TH'})});
 const out=await (await worker.fetch(req,env)).json();assert.equal(out.reason,'google-coordinate-license-unverified');assert.equal(out.place,undefined);
 const local=createCollectionLocator(null,{exactSharePreview:false,fetcher:async()=>assert.fail('no provider query')});
 try{assert.equal((await local.locate({url:exact,country:'TH'})).reason,out.reason);}finally{local.close();}
});

test('new independent Place ID cache survives isolated snapshot restore; Google preview remains excluded',async()=>{
 const {verifiedIdentitySnapshot}=await import('./open-position-backup.mjs');
 const lookup=createWikidataIdentityLookup('QA',async()=>response([point]));
 const result=await lookup('place:'+id,'TH');
 const key='TH:place:'+id;
 assert.deepEqual(verifiedIdentitySnapshot([[key,result]]),[[key,result]]);
 assert.deepEqual(verifiedIdentitySnapshot([[key,{...result,place:{...result.place,previewOnly:true}}]]),[]);
});

test('Workers AI binding contract, Thai alias reuse and cache (simulated binding, not remote)',async()=>{
 const {thaiTranslator}=await import('./thai-worker/translation.mjs');
 const rows=new Map(), calls=[];
 const env={THAI_TRANSLATION_PROVIDER:'workers-ai',LOCATIONS:{prepare(sql){return {bind(id,term){return {first:async()=>rows.has(id)?{term:rows.get(id)}:null,run:async()=>{rows.set(id,term)}}}}}},AI:{run:async(model,input)=>{calls.push({model,input});return {translated_text:'ตลาดน้ำ'};}}};
 const translate=thaiTranslator(env);
 const term='ตลาดน้ำ'.normalize('NFKC'); // comparison uses the same Unicode form as nearbySearch
 assert.deepEqual(await translate({names:['Floating Market']}),[term]);
 assert.deepEqual(await translate({names:['Floating Market']}),[term]);
 assert.deepEqual((await translate({names:['ตลาดน้ำ']})).map(s=>s.normalize('NFKC')),[term]);
 assert.equal(calls.length,1);assert.deepEqual(calls[0],{model:'@cf/meta/m2m100-1.2b',input:{text:'Floating Market',source_lang:'english',target_lang:'thai'}});
});
test('Workers AI failure cannot alter original position; failed translation is not cached',async()=>{
 const {thaiTranslator}=await import('./thai-worker/translation.mjs');
 const {enrichDestination,lockDestination}=await import('./destination-pin.mjs');
 let writes=0;
 const env={THAI_TRANSLATION_PROVIDER:'workers-ai',LOCATIONS:{prepare(){return {bind(){return {first:async()=>null,run:async()=>{writes++}}}}}},AI:{run:async()=>{throw Error('fixture quota exhausted')}}};
 const lock=lockDestination(new URL(exact));
 const metadata=await enrichDestination({names:['曼谷海南雞飯'],search:async()=>[],translate:thaiTranslator(env)});
 assert.equal(metadata.match,null);assert.equal(writes,0);assert.deepEqual([lock.lat,lock.lon],[13.75,100.52]);
});
