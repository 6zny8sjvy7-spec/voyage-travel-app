import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './thai-worker/worker.mjs';
import {qaD1} from './qa-d1.mjs';
import {nearbySearch} from './thai-worker/nearby.mjs';
import {isSavablePlace} from './destination-pin.mjs';
const url='https://www.google.com/maps/place/Fixture/data=!1s0x123:0x456!8m2!3d13.750123456!4d100.520123456';
const lat=13.750123456,lon=100.520123456;
const thai='ร้านตัวอย่าง';
const matched={type:'node',id:123,lat:13.750158901,lon:100.520176234,tags:{name:thai,amenity:'restaurant','addr:street':'Fixture Road'}};
const tick=()=>new Promise(r=>setImmediate(r));
function setup(t){
  const {sqlite,db}=qaD1();t.after(()=>sqlite.close());
  const tasks=[];const env={APP_ORIGIN:'https://qa.invalid',AUTH:{fetch:async()=>Response.json({id:'qa-user'})},LOCATIONS:db,NEARBY_OSM:'1',DATA_USER_AGENT:'VOYAGE QA fixture'};
  const ctx={waitUntil:p=>tasks.push(p)};
  const call=async(name='Fixture Restaurant',u=url,recheck=false)=>{
    const response=await worker.fetch(new Request('https://worker.invalid/v1/locate',{method:'POST',headers:{origin:env.APP_ORIGIN,authorization:'Bearer qa-token'},body:JSON.stringify({url:u,name,country:'TH',recheck})}),env,ctx);
    assert.equal(response.status,200);return response.json();
  };
  const flush=async()=>{while(tasks.length)await Promise.all(tasks.splice(0))};
  return {sqlite,db,env,ctx,call,flush};
}
function base(value){assert.equal(value.status,'located');assert.equal(value.place.source,'收藏網址座標');assert.deepEqual([value.place.lat,value.place.lon],[lat,lon]);assert.ok(isSavablePlace(value.place));}
test('Thai lookup is genuinely asynchronous: immediate original point, then durable distinct map match, without modifying original coordinates',async t=>{
  const {sqlite,call,flush}=setup(t);let release;let translated=false;const queries=[];
  const later=new Promise(r=>release=r);t.after(()=>release(Response.json({responseStatus:503})));
  t.mock.method(globalThis,'fetch',async input=>{
    const u=new URL(input);queries.push(u.hostname);
    if(u.hostname==='overpass-api.de'){
      assert.match(u.searchParams.get('data'),/out center/);
      return Response.json({elements:[matched]});
    }
    if(u.hostname==='api.mymemory.translated.net'){translated=true;return later;}
    throw Error('unexpected provider');
  });
  const first=await call();base(first);assert.equal(first.enrichmentPending,true);assert.equal(first.matchedPlace,undefined);
  for(let i=0;i<20&&!translated;i++)await tick();assert.ok(translated,'translation must start before Cron');
  const stored=JSON.parse(sqlite.prepare('SELECT result FROM location_queue').get().result);base(stored);assert.equal(stored.enrichmentPending,true);
  release(Response.json({responseStatus:200,responseData:{translatedText:thai}}));await flush();
  const second=await call();base(second);assert.equal(second.enrichmentPending,false);assert.equal(second.matchedFor,'fixture restaurant');assert.equal(second.matchedPlace.source,'OpenStreetMap');assert.ok(isSavablePlace(second.matchedPlace));assert.deepEqual([second.matchedPlace.lat,second.matchedPlace.lon],[matched.lat,matched.lon]);assert.equal(second.matchedPlace.address,'Fixture Road');
  assert.equal(sqlite.prepare('SELECT hits FROM usage_day').get().hits,1);assert.deepEqual(queries,['overpass-api.de','api.mymemory.translated.net']);
  const saved=JSON.parse(sqlite.prepare('SELECT result FROM location_queue').get().result);assert.deepEqual(second,saved);
});
test('original-name match returns actual map node without translation',async t=>{
  const {call,flush}=setup(t);t.mock.method(globalThis,'fetch',async u=>{assert.equal(new URL(u).hostname,'overpass-api.de');return Response.json({elements:[{...matched,tags:{...matched.tags,'name:en':'Fixture Restaurant'}}]});});
  base(await call());await flush();const found=await call();base(found);assert.equal(found.matchedPlace.id,'node/123');
});
test('ambiguous same-name results and absent translated names retain exact pin with no match',async t=>{
  const {call,flush}=setup(t);t.mock.method(globalThis,'fetch',async u=>new URL(u).hostname==='overpass-api.de'?Response.json({elements:[matched,{...matched,id:124,lat:13.75018}]}):Response.json({responseStatus:200,responseData:{translatedText:thai}}));
  base(await call());await flush();const value=await call();base(value);assert.equal(value.enrichmentPending,false);assert.equal(value.matchedPlace,undefined);
});
test('metadata outage never clears the immediate point or leaves a repeating lookup',async t=>{
  const {call,flush,sqlite}=setup(t);t.mock.method(globalThis,'fetch',async()=>{throw Error('metadata unavailable')});
  base(await call());await flush();const value=await call();base(value);assert.equal(value.enrichmentPending,false);assert.equal(value.matchedPlace,undefined);assert.equal(sqlite.prepare('SELECT hits FROM usage_day').get().hits,1);
});
test('preexisting successful rows are preserved without re-enrichment or new provider traffic',async t=>{
  const {sqlite,call,flush}=setup(t);const old={status:'located',final:true,place:{id:'cid:1110',lat,lon,source:'收藏網址座標',coordinateOrigin:'bookmark-url-point',bookmarkOrigin:'submitted-url'}};
  sqlite.prepare('INSERT INTO location_queue(id,url,name,next_at,result) VALUES (?,?,?,?,?)').run('existing',url,'old',0,JSON.stringify(old));
  t.mock.method(globalThis,'fetch',async()=>assert.fail('existing coordinate must not be resolved again'));
  assert.deepEqual(await call(),old);await flush();assert.equal(sqlite.prepare('SELECT result FROM location_queue WHERE id=?').get('existing').result,JSON.stringify(old));
});
test('independently linked different destination and malformed map records cannot become a matching POI',async t=>{
  const {sqlite,env}=setup(t);sqlite.prepare('INSERT INTO independent_positions VALUES (?,?)').run('other',JSON.stringify({place:{id:'Q1',name:thai,source:'Wikidata',licenses:[['Wikidata','CC0-1.0']],lat,lon,destinationIdentity:'cid:999'}}));
  t.mock.method(globalThis,'fetch',async()=>Response.json({elements:[{...matched,lat:undefined},{...matched,id:124,tags:{...matched.tags,source:'Google Maps'}},{...matched,id:125,tags:{name:thai}}]}));
  const search=nearbySearch(env,{lat,lon,destinationIdentity:'cid:1110'});assert.deepEqual(await search([thai]),[]);
});
