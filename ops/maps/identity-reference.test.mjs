import test from 'node:test';
import assert from 'node:assert/strict';
import {qaD1} from './qa-d1.mjs';
import {retainedIdentity,publicReference,referencePosition} from './thai-worker/public-reference.mjs';
import worker from './thai-worker/worker.mjs';
const id='cid:1234567890',coord=[13.750123456,100.520123456];
const direct='https://www.google.com/maps/place/QA/data=!4m5!3m4!1s0x1:0x499602d2!8m2!3d'+coord[0]+'!4d'+coord[1];
const other=direct.replace('0x499602d2','0x499602d3');
const source='https://www.thailandtravel.or.jp/example-market/';
const result={status:'located',place:{id,destinationIdentity:id,lat:coord[0],lon:coord[1],name:'private fixture',source:'收藏網址座標',coordinateOrigin:'bookmark-url-point',bookmarkOrigin:'normal-url-redirect',level:'coordinate'}};
function fixture(t){const {db,sqlite}=qaD1();t.after(()=>sqlite.close());return {db,sqlite};}
function seed(sqlite,key,value){sqlite.prepare('INSERT INTO location_queue(id,url,name,next_at,result) VALUES (?,?,?,?,?)').run(key,'https://maps.app.goo.gl/fixture'+key,'private fixture',0,JSON.stringify(value));}
test('different link same verified identity uses retained exact point, never original collection metadata',async t=>{
 const {db,sqlite}=fixture(t);seed(sqlite,'existing',result);
 const retained=await retainedIdentity(db,id,'TH');assert.equal(retained.status,'verified-cache');assert.equal(retained.place.name,undefined);
 assert.equal(await retainedIdentity(db,id,'JP'),null);
 t.mock.method(globalThis,'fetch',async url=>{const u=new URL(url);assert.equal(u.hostname,'maps.google.com');return new Response(null,{status:403});});
 const env={APP_ORIGIN:'https://qa.invalid',AUTH:{fetch:async()=>Response.json({id:'qa-user'})},LOCATIONS:db,DATA_USER_AGENT:'VOYAGE QA'};
 const req=new Request('https://worker.invalid/v1/locate',{method:'POST',headers:{origin:env.APP_ORIGIN,authorization:'Bearer qa-token'},body:JSON.stringify({country:'TH',name:'New fixture',url:'https://maps.google.com/?cid=1234567890'})});
 const value=await(await worker.fetch(req,env)).json();
 assert.equal(value.status,'located');assert.equal(value.recoveredFrom,'verified-bookmark-cache-v1');assert.deepEqual([value.place.lat,value.place.lon],coord);assert.equal(value.place.name,'New fixture');assert.equal(value.reference.publisherUrl,undefined);
 seed(sqlite,'conflict',{...result,place:{...result.place,lat:14}});
 assert.equal((await retainedIdentity(db,id,'TH')).status,'identity-conflict');
});
test('ordinary public discovery uses original and local-language search, actual link identity only',async()=>{
 const calls=[];
 const fetcher=async url=>{const u=new URL(url);calls.push(u.hostname+u.pathname);
 if(u.hostname==='zh.wikipedia.org')return Response.json({query:{pages:[{title:'例示市集',extlinks:[]}]}});
 if(u.hostname==='th.wikipedia.org')return Response.json({query:{pages:[{title:'ตลาดตัวอย่าง',langlinks:[{lang:'en',title:'Example Market'}],extlinks:[]}]}});
 if(u.href===source)return new Response('<a href="'+other+'">wrong</a><a href="https://goo.gl/maps/example">correct</a>');
 if(u.hostname==='goo.gl')return new Response(null,{status:302,headers:{location:direct}});
 throw Error('unexpected request '+u.href);};
 const found=await publicReference({identity:id,name:'例示市集',country:'TH',language:'th',languageOf:()=> 'zh-TW',translate:async()=>['ตลาดตัวอย่าง'],fetcher,userAgent:'VOYAGE QA'});
 assert.equal(found.status,'verified-reference');assert.deepEqual([found.point.lat,found.point.lon],coord);
 assert.equal(found.reference.publisherUrl,source);assert.equal(referencePosition(id,found.point,found.reference).place.bookmarkOrigin,'prior-verified-same-identity');
 assert.deepEqual(calls,['zh.wikipedia.org/w/api.php','th.wikipedia.org/w/api.php','www.thailandtravel.or.jp/example-market/','goo.gl/maps/example']);
});
test('conflicting coordinates, mismatched IDs and denied redirects do not publish or retry denied host',async()=>{
 let calls=0;const p=await publicReference({identity:id,name:'Example Market',country:'TH',language:'th',languageOf:()=> 'en',translate:async()=>[],userAgent:'VOYAGE QA',fetcher:async url=>{
 const u=new URL(url);if(u.hostname==='en.wikipedia.org')return Response.json({query:{pages:[{title:'Example Market',extlinks:[{url:other},{url:'https://maps.app.goo.gl/blocked'},{url:'https://maps.app.goo.gl/second'}]}]}});
 if(u.hostname==='maps.app.goo.gl'){calls++;return new Response(null,{status:403});}
 return new Response('<a href="'+other+'">wrong</a>');}});
 assert.equal(p.status,'provider-unavailable');assert.equal(calls,1);
 const conflict=await publicReference({identity:id,name:'Example Market',country:'TH',language:'th',languageOf:()=> 'en',translate:async()=>[],userAgent:'VOYAGE QA',fetcher:async()=>Response.json({query:{pages:[{title:'Example Market',extlinks:[{url:direct},{url:direct.replace(String(coord[0]),'14.1')}]}]}})});
 assert.equal(conflict.status,'identity-conflict');
 assert.equal(referencePosition(id,{lat:13,lon:100},{kind:'public-reference',identity:id,publisherUrl:'https://not-allowed.example/'}),null);
});

test('coordinate-first: a verified local place resolves even with all remote discovery and translation unavailable',async t=>{
 const {db,sqlite}=fixture(t);
 const calls=[];
 t.mock.method(globalThis,'fetch',async url=>{
   const u=new URL(url);calls.push(u.hostname);
   if(u.hostname==='maps.google.com')return new Response(null,{status:200});
   throw Error('offline remote provider');
 });
 const open={id:'open-cafe',country:'TH',postal:'10100',name:'Example Café',names:['Example Café'],address:'267 ถ. เจริญกรุง',source:'Overture Places',licenses:[['Meta','CDLA-Permissive-2.0']],lat:coord[0],lon:coord[1],level:'place',confidence:0.95};
 const env={APP_ORIGIN:'https://qa.invalid',AUTH:{fetch:async()=>Response.json({id:'qa-user'})},LOCATIONS:db,DATA_USER_AGENT:'VOYAGE QA',OPEN_PLACE_INDEX:{fetch:async()=>Response.json([open])}};
 const url='https://maps.google.com/?ftid=0x1:0x499602d2&q='+encodeURIComponent('Example Café 267 ถ. เจริญกรุง แขวงบ้านบาตร กรุงเทพมหานคร 10100');
 const request=()=>new Request('https://worker.invalid/v1/locate',{method:'POST',headers:{origin:env.APP_ORIGIN,authorization:'Bearer qa-token'},body:JSON.stringify({country:'TH',name:'Example Café',url})});
 const value=await(await worker.fetch(request(),env)).json();
 assert.equal(value.status,'located');assert.equal(value.place.id,'open-cafe');assert.deepEqual([value.place.lat,value.place.lon],coord);
 assert.deepEqual(calls,['maps.google.com']);
 const saved=await(await worker.fetch(request(),env)).json();
 assert.deepEqual([saved.place.lat,saved.place.lon],coord);assert.equal(calls.length,1);
 assert.equal(sqlite.prepare('SELECT hits FROM usage_day WHERE actor=?').get('qa-user').hits,1);
});
test('map and GPS always render the confirmed coordinate, not a later optional translated-name point',async()=>{
 const {readFileSync}=await import('node:fs');
 const src=readFileSync(new URL('../../v2-review-20261112/voyage-collection-map.js',import.meta.url),'utf8');
 const fn=src.slice(src.indexOf('  function displayPosition('),src.indexOf('  const geo ='));
 const display=new Function(fn+';return displayPosition;')();
 const value={...result,matchedFor:'private fixture',matchedPlace:{...result.place,lat:14,lon:101}};
 const before=JSON.stringify(value);
 assert.equal(display(value,{name:'private fixture'}).place.lat,coord[0]);
 assert.equal(display(value,{name:'private fixture'}).place.lon,coord[1]);
 assert.equal(JSON.stringify(value),before);
});
