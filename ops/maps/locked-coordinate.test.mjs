import {qaD1} from './qa-d1.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createCollectionLocator} from './collection-location.mjs';
const offline=async()=>{throw Error('offline fixture');};
const url='https://www.google.com/maps/place/NoMatch/@12,101,15z/data=!1sfixture1234!8m2!3d13.750123456!4d100.520123456';
test('no shop match and failed Thai translation still pins the exact destination, never camera center',async()=>{
 let calls=0;
 const locator=createCollectionLocator(null,{exactSharePreview:true,translateNames:async()=>{calls++;throw Error('unavailable')}});
 try{
  const result=await locator.locate({url,country:'TH'});
  assert.equal(result.status,'located');
  assert.equal(result.place.lat,13.750123456);
  assert.equal(result.place.lon,100.520123456);
  assert.equal(result.place.enrichment,'coordinate-only');
  assert.equal(result.previewOnly,true);
  assert.equal(calls,1);
 }finally{locator.close();}
});
test('camera-only and multiple destination coordinates are not silently pinned',async()=>{
 const locator=createCollectionLocator(null,{exactSharePreview:true,fetcher:offline});
 try{
  for(const raw of ['https://www.google.com/maps/place/NoMatch/@12,101,15z/data=!1sfixture1234',url+'!3d14!4d101']){
   assert.notEqual((await locator.locate({url:raw,country:'TH'})).status,'located');
  }
 }finally{locator.close();}
});
test('explicit numeric query does not require a shop name or place ID',async()=>{
 const locator=createCollectionLocator(null,{exactSharePreview:true,fetcher:offline});
 try{
  const result=await locator.locate({url:'https://www.google.com/maps/search/?api=1&query=13.750123456%2C100.520123456',country:'TH'});
  assert.equal(result.status,'located');assert.equal(result.place.lat,13.750123456);assert.equal(result.place.lon,100.520123456);
 }finally{locator.close();}
});

test('a point in the share context before the identified destination is not its coordinate',async()=>{
 const locator=createCollectionLocator(null,{exactSharePreview:true,fetcher:offline});
 try{
  const share='https://www.google.com/maps/place/Example/data=!4m10!1m4!2sDroppedPin!8m2!3d8.0176!4d98.8334!3m4!1s0x123:0x456!16s/g/example';
  assert.notEqual((await locator.locate({url:share,country:'TH'})).status,'located');
 }finally{locator.close();}
});

test('CID and ftid resolve through a live-shaped reference link with the same identity',async()=>{
 const target='https://maps.google.com/?cid=299';
 const reference='https://www.google.com/maps/place/Reference/data=!1s0x1234:0x12b!8m2!3d13.767123456!4d100.530123456';
 const locator=createCollectionLocator(null,{exactSharePreview:true,fetcher:offline,referenceLinks:[reference]});
 try{
  const result=await locator.locate({url:target,country:'TH'});
  assert.equal(result.status,'located');
  assert.equal(result.place.coordinateOrigin,'google-same-identity');
  assert.deepEqual([result.place.lat,result.place.lon],[13.767123456,100.530123456]);
  const other=await locator.locate({url:'https://maps.google.com/?cid=300&q=Reference',country:'TH'});
  assert.notEqual(other.status,'located');
 }finally{locator.close();}
});

test('conflicting references cannot choose a point for an identity-only URL; direct points still pin',async()=>{
 const identity='0x7990:0xabc';
 const a='https://www.google.com/maps/place/Mall/data=!1s'+identity+'!8m2!3d13.766!4d100.53';
 const b=a.replace('13.766','13.769');
 const locator=createCollectionLocator(null,{exactSharePreview:true,fetcher:offline,referenceLinks:[a,b]});
 try{
  const noPoint=await locator.locate({url:'https://maps.google.com/?ftid='+identity+'&q=Mall',country:'TH'});
  assert.equal(noPoint.reason,'same-identity-coordinates-conflict');
  const explicit=await locator.locate({url:b,country:'TH'});
  assert.equal(explicit.place.lat,13.769);
 }finally{locator.close();}
});

test('identity-only lookup labels independent coordinates and skips translation if the original name matches',async()=>{
 const queries=[];
 const tested='https://maps.google.com/?ftid=0x123:0x999&q=Example+place';
 const locator=createCollectionLocator(null,{exactSharePreview:true,fetcher:offline,
  translateNames:async ({language})=>{assert.equal(language,'th');return ['สถานที่ทดสอบ'];},
  onQuery:row=>queries.push(row),
  identityEvidence:[{identity:'0x123:0x999',country:'TH',names:['Example place','สถานที่ทดสอบ'],
   evidenceUrls:['https://example.org/site'],place:{id:'osm:example',name:'Example place',
    lat:13.7,lon:100.5,level:'place',source:'OpenStreetMap',licenses:[['OSM','ODbL-1.0']]}}]});
 try{
  const out=await locator.locate({url:tested,country:'TH'});
  assert.equal(out.place.coordinateOrigin,'independent-open-position');
  assert.equal(out.place.previewOnly,true);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(queries.filter(x=>x.stage.includes('search')).map(x=>x.terms),[['Example place']]);
 }finally{locator.close();}
});

test('a numbered destination address keeps its original business name for Thai search',async()=>{
 const seen=[];
 const q=encodeURIComponent('112, Example Restaurant, 1 Example Rd, Bangkok 10110');
 const raw='https://maps.google.com/?cid=43&q='+q;
 const locator=createCollectionLocator(null,{exactSharePreview:true,fetcher:offline,translateNames:async input=>{
   seen.push(...input.names);return ['ตัวอย่าง'];
 }});
 try{
  await locator.locate({url:raw,country:'TH'});
  assert.ok(seen.includes('Example Restaurant'));
 }finally{locator.close();}
});

test('a stored independent identity survives provider outage and a different share URL',async()=>{
 const identity='cid:43';
 const place={id:'Q1234',name:'Example',lat:13.7,lon:100.5,
  level:'place',source:'Wikidata',licenses:[['Wikidata','CC0-1.0']],
  coordinateOrigin:'independent-open-position',destinationIdentity:identity};
 const locator=createCollectionLocator(null,{exactSharePreview:true,
  identityStore:{get:key=>key==='TH:43'?{status:'verified-independent',place,names:['Example']}:null},
  fetcher:async()=>{throw Error('unexpected provider call');}});
 try{
  const result=await locator.locate({url:'https://maps.google.com/?cid=43',country:'TH'});
  assert.equal(result.status,'located');
  assert.equal(result.place.previewOnly,false);
  assert.equal(result.place.source,'Wikidata');
 }finally{locator.close();}
});

test('the browser server can release a locked point while Thai enrichment is still pending',async()=>{
 let translateStarted=false;
 let release;
 const later=new Promise(resolve=>{release=resolve;});
 const trace=[];
 const locator=createCollectionLocator(null,{exactSharePreview:true,backgroundEnrichment:true,
  translateNames:()=>{translateStarted=true;return later;},onQuery:r=>trace.push(r.stage)});
 try{
   const pin=await locator.locate({url,country:'TH'});
   assert.equal(pin.status,'located');
   assert.equal(pin.place.lat,13.750123456);
   assert.equal(translateStarted,true);
   assert.equal(trace.includes('destination-local-search'),false);
   release(['ร้านทดสอบ']);
   await new Promise(resolve=>setImmediate(resolve));
   assert.equal(trace.includes('destination-local-search'),true);
 }finally{release([]);locator.close();}
});

test('a CID-only share follows official same-identity Maps redirects to exact coordinates',async()=>{
 const origin='https://maps.google.com/?cid=299';
 const next='https://www.google.com/maps/place/Fixture/data=!1s0x1234:0x12b!8m2!3d13.767123456!4d100.530123456';
 const calls=[];
 const locator=createCollectionLocator(null,{exactSharePreview:true,backgroundEnrichment:true,
   fetcher:async u=>{calls.push(u.href);return new Response(null,{status:302,headers:{Location:next}});},
   translateNames:async()=>{throw Error('offline');}});
 try{
  const out=await locator.locate({url:origin,country:'TH'});
  assert.equal(out.status,'located');
  assert.deepEqual([out.place.lat,out.place.lon],[13.767123456,100.530123456]);
  assert.deepEqual(calls,[origin]);
 }finally{locator.close();}
});

test('an official redirect to a different destination is not substituted for the requested CID',async()=>{
 const {destination}=await import('./map-url.mjs');
 const original='https://maps.google.com/?cid=299';
 const next='https://www.google.com/maps/place/Other/data=!1s0x1234:0x12c!8m2!3d13.76!4d100.53';
 const out=await destination(original,async()=>new Response(null,{status:302,headers:{Location:next}}));
 assert.equal(out.url.href,original);
});

test('coordinate-bearing URLs are returned without a network request, including source failure',async()=>{
 const {destination}=await import('./map-url.mjs');
 const result=await destination(url,async()=>assert.fail('an exact coordinate does not require network'));
 assert.equal(result.url.href,url);
});

test('a failed or blocked canonical request preserves the original identity for independent lookup',async()=>{
 const {destination}=await import('./map-url.mjs');
 const original='https://maps.google.com/?cid=299';
 for(const fetcher of [async()=>{throw Error('offline');},async()=>new Response(null,{status:302,headers:{Location:'https://www.google.com/sorry/index'}}),async()=>new Response(null,{status:200})]){
  const result=await destination(original,fetcher);
  assert.equal(result.url.href,original);
 }
});

test('the same resolver continues after a Maps short-link redirect with only a CID',async()=>{
 const {destination,explicitSharePoint}=await import('./map-url.mjs');
 const final='https://www.google.com/maps/place/Fixture/data=!1s0x1234:0x12b!8m2!3d13.767123456!4d100.530123456';
 const calls=[];
 const result=await destination('https://maps.app.goo.gl/fixture123',async u=>{calls.push(u.hostname);return new Response(null,{status:302,headers:{Location:u.hostname==='maps.app.goo.gl'?'https://maps.google.com/?cid=299':final}});});
 assert.deepEqual(explicitSharePoint(result.url),{lat:13.767123456,lon:100.530123456});
 assert.deepEqual(calls,['maps.app.goo.gl','maps.google.com']);
});

test('Worker and local locator share exact coordinates obtained by the same official redirect',async t=>{
 const {default:worker}=await import('./thai-worker/worker.mjs');
 const original='https://maps.google.com/?cid=299';
 const final='https://www.google.com/maps/place/Fixture/data=!1s0x1234:0x12b!8m2!3d13.767123456!4d100.530123456';
 const fakeFetch=async u=>{
  const host=new URL(u).hostname;
  if(host==='maps.google.com')return new Response(null,{status:302,headers:{Location:final}});
  throw Error('unavailable provider');
 };
 t.mock.method(globalThis,'fetch',fakeFetch);
 const {db,sqlite}=qaD1();t.after(()=>sqlite.close());
 const env={APP_ORIGIN:'https://example.invalid',ISOLATED_PREVIEW:'1',
  AUTH:{fetch:async()=>Response.json({id:'qa-user'})},
  LOCATIONS:db};
 const request=()=>new Request('https://qa.invalid/v1/locate',{method:'POST',headers:{origin:env.APP_ORIGIN,authorization:'Bearer qa-token'},body:JSON.stringify({url:original,country:'TH'})});
 const locator=createCollectionLocator(null,{exactSharePreview:true,fetcher:fakeFetch});
 try{
  const a=await locator.locate({url:original,country:'TH'});
  const b=await (await worker.fetch(request(),env)).json();
  assert.equal(a.status,'located');assert.equal(b.status,'located');
  assert.deepEqual([a.place.lat,a.place.lon],[b.place.lat,b.place.lon]);
  assert.equal(b.place.previewOnly,true);
  // The existing authorization boundary is not bypassed by improving URL resolution.
  const unapproved=await(await worker.fetch(request(),{...env,ISOLATED_PREVIEW:'0',BOOKMARK_URL_POINTS:'0'})).json();
  assert.equal(unapproved.reason,'google-coordinate-license-unverified');
 }finally{locator.close();}
});

test('public q=place_id links attempt their actual destination redirect',async()=>{
 const {destination,placeIdentifier,identityKey}=await import('./map-url.mjs');
 const id='ChIJ-3znLNWY4jARJ0I3Cy8YOH8';
 const input='https://www.google.com/maps/place/?q=place_id:'+id;
 const calls=[];
 const resolved=await destination(input,async url=>{
  calls.push(url.href);
  return new Response(null,{status:302,headers:{Location:'https://www.google.com/sorry/index'}});
 });
 assert.deepEqual(calls,[input]);
 assert.equal(identityKey(placeIdentifier(resolved.url)),'place:'+id);
 assert.equal(resolved.lookupReason,'verification');
});
