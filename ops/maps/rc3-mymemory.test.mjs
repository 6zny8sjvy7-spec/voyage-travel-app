import test from 'node:test';
import assert from 'node:assert/strict';
import {thaiTranslator} from './thai-worker/translation.mjs';
import {enrichDestination,lockDestination} from './destination-pin.mjs';
import {enqueue,resolveQueued,runQueue} from './thai-worker/positions-queue.mjs';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
function database(){const sqlite=new DatabaseSync(':memory:');sqlite.exec(readFileSync(new URL('./thai-worker/schema.sql',import.meta.url),'utf8'));const db={prepare(sql){return {bind(...args){return {first:async()=>sqlite.prepare(sql).get(...args)||null,all:async()=>({results:sqlite.prepare(sql).all(...args)}),run:async()=>({meta:sqlite.prepare(sql).run(...args)})};}}}};return {db,sqlite};}
test('default backend uses existing MyMemory without AI or credentials; cache and Thai reuse',async t=>{
 const {db,sqlite}=database(); t.after(()=>sqlite.close());const requests=[];
 t.mock.method(globalThis,'fetch',async url=>{requests.push(url);return Response.json({responseStatus:200,responseData:{translatedText:'ตลาดน้ำ'}})});
 const translate=thaiTranslator({LOCATIONS:db,AI:{run:()=>assert.fail('AI must not be used by default')}});
 const term='ตลาดน้ำ'.normalize('NFKC');
 assert.deepEqual(await translate({names:['Floating Market','浮動市場']}),[term]);
 assert.deepEqual(await translate({names:['Floating Market','浮動市場','ตลาดน้ำ']}),[term]);
 assert.equal(requests.length,2);
 assert.deepEqual(requests.map(u=>[u.origin,u.pathname,u.searchParams.get('langpair')]),[['https://api.mymemory.translated.net','/get','en|th'],['https://api.mymemory.translated.net','/get','zh-TW|th']]);
 assert.deepEqual(requests.map(u=>[...u.searchParams.keys()]),[['q','langpair'],['q','langpair']]);
});
test('MyMemory quota and invalid response never poison cache or change point',async t=>{
 const {db,sqlite}=database(); t.after(()=>sqlite.close());
 t.mock.method(globalThis,'fetch',async()=>Response.json({responseStatus:403,responseData:{translatedText:'เกินโควตา'}}));
 const point=lockDestination(new URL('https://www.google.com/maps/search/?api=1&query=13.75%2C100.52'));
 const result=await enrichDestination({names:['Floating Market'],search:async()=>[],translate:thaiTranslator({LOCATIONS:db})});
 assert.equal(result.match,null);assert.deepEqual([point.lat,point.lon],[13.75,100.52]);
 assert.equal(sqlite.prepare('SELECT count(*) AS n FROM thai_translation').get().n,0);
});
test('provider 500-byte limit is not a coordinate gate',async t=>{
 const {db,sqlite}=database();t.after(()=>sqlite.close());t.mock.method(globalThis,'fetch',()=>assert.fail('oversize text must not be sent'));
 assert.deepEqual(await thaiTranslator({LOCATIONS:db})({names:['中文'.repeat(90)]}),[]);
});
test('scheduled retry retains submitted name, queue resolves without frontend',async t=>{
 const {db,sqlite}=database();t.after(()=>sqlite.close());const url='https://maps.app.goo.gl/example';
 const id=await enqueue(db,url,1000,'Floating Market');
 const first=await resolveQueued(db,id,async()=>({status:'pending',reason:'network',retryable:true}),1000);assert.equal(first.final,false);
 let seen;
 let savedBeforeEnrichment;
 await runQueue(db,async (url,name)=>{seen=[url,name];return {status:'located',place:{lat:13.75,lon:100.52}};},61001,(result,name)=>{savedBeforeEnrichment=JSON.parse(sqlite.prepare('SELECT result FROM location_queue WHERE id=?').get(id).result);assert.equal(name,'Floating Market');throw Error('translation failed');});
 assert.equal(savedBeforeEnrichment.place.lat,13.75);
 assert.deepEqual(seen,[url,'Floating Market']);assert.equal(JSON.parse(sqlite.prepare('SELECT result FROM location_queue WHERE id=?').get(id).result).place.lat,13.75);
});

test('MyMemory uses the Worker-compatible manual redirect mode and never follows a redirect',async t=>{
 const {db,sqlite}=database();t.after(()=>sqlite.close());let calls=0;
 t.mock.method(globalThis,'fetch',async (_url,options)=>{
  calls++;
  assert.equal(options.redirect,'manual');
  return new Response(null,{status:302,headers:{Location:'https://example.test/'}});
 });
 await assert.rejects(thaiTranslator({LOCATIONS:db})({names:['Floating Market']}));
 assert.equal(calls,1);
 assert.equal(sqlite.prepare('SELECT count(*) AS n FROM thai_translation').get().n,0);
});

test('translation denial stops repeat remote requests but preserves successful cached and native terms',async t=>{
 const {db,sqlite}=database();t.after(()=>sqlite.close());
 let calls=0;
 t.mock.method(globalThis,'fetch',async()=>{calls++;return calls===1?Response.json({responseStatus:200,responseData:{translatedText:'ตลาดน้ำ'}}):new Response(null,{status:429});});
 const env={LOCATIONS:db},translate=thaiTranslator(env);
 const native='ตลาดน้ำ'.normalize('NFKC');
 assert.deepEqual(await translate({names:['Floating Market']}),[native]);
 await assert.rejects(translate({names:['Other place']}));
 await assert.rejects(thaiTranslator(env)({names:['Another place']}));
 assert.deepEqual(await translate({names:['Floating Market','ตลาดน้ำ']}),[native]);
 assert.equal(calls,2);
 assert.equal(sqlite.prepare('SELECT count(*) AS n FROM thai_translation').get().n,1);
});
