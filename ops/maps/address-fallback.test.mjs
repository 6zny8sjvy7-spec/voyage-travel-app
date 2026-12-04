import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {submittedAddress,lookupBookmarkName,originalDestinationName} from './thai-worker/address-evidence.mjs';
import worker from './thai-worker/worker.mjs';
const row={id:'test-place',country:'TH',postal:'10200',name:'Fixture Juice',names:['Fixture Juice','ร้านทดสอบ'],address:'570 Sample Road',lat:13.75,lon:100.52,source:'Overture Places',licenses:[['Overture','CDLA-Permissive-2.0']],level:'place'};
test('exact name fallback preserves independent source, translation and conflicts',async()=>{
 const env={OPEN_PLACE_INDEX:{fetch:async()=>Response.json([row])}};
 assert.equal((await lookupBookmarkName(env,{name:'Fixture Juice',address:'Pathum Wan',country:'TH'})).place.id,row.id);
 assert.equal((await lookupBookmarkName(env,{name:'Chinese placeholder',country:'TH',translate:async()=>['ร้านทดสอบ']})).place.id,row.id);
 assert.equal((await lookupBookmarkName(env,{name:'Fixture Juice',address:'571 Sample Road, Bangkok 10200',country:'TH'})).status,'no-name-match');
 const conflict={OPEN_PLACE_INDEX:{fetch:async()=>Response.json([row,{...row,id:'other',lat:13.8}])}};
 assert.equal((await lookupBookmarkName(conflict,{name:'Fixture Juice',country:'TH'})).status,'identity-conflict');
 assert.equal(submittedAddress('Fixture Juice','Pathum Wan','TH'),null);
});
test('actual Worker reads submitted address after identity-only redirect, no Google point invented',async t=>{
 const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(readFileSync(new URL('./thai-worker/schema.sql',import.meta.url),'utf8'));
 const db={prepare(sql){return {bind(...args){return {first:async()=>sqlite.prepare(sql).get(...args)||null,all:async()=>({results:sqlite.prepare(sql).all(...args)}),run:async()=>({meta:sqlite.prepare(sql).run(...args)})}}}}};
 let mode='identity';
 t.mock.method(globalThis,'fetch',async u=>{const host=new URL(u).hostname;if(host==='maps.app.goo.gl')return mode==='identity'?new Response(null,{status:302,headers:{location:'https://maps.google.com/?cid=1234567890'}}):new Response(null,{status:mode==='verification'?403:404});if(host==='maps.google.com')return new Response(null,{status:403});throw Error('unexpected remote call');});
 const env={APP_ORIGIN:'https://qa.invalid',AUTH:{fetch:async()=>Response.json({id:'qa-user'})},LOCATIONS:db,OPEN_PLACE_INDEX:{fetch:async()=>Response.json([row])},OPEN_INDEX_LAYOUT:'civic-v1',DATA_USER_AGENT:'VOYAGE QA'};
 const request=(url='https://maps.app.goo.gl/fixture123')=>new Request('https://worker.invalid/v1/locate',{method:'POST',headers:{origin:env.APP_ORIGIN,authorization:'Bearer qa-token'},body:JSON.stringify({country:'TH',url,name:'Fixture Juice',address:'570 Sample Road, Bangkok 10200'})});
 const result=await(await worker.fetch(request(),env)).json();assert.equal(result.status,'located');assert.equal(result.place.id,row.id);assert.equal(result.place.lat,row.lat);assert.equal(result.place.destinationIdentity,undefined);assert.equal(result.place.coordinateOrigin,'independent-open-position');
 mode='verification';const blocked=await(await worker.fetch(request('https://maps.app.goo.gl/fixtureblocked'),env)).json();assert.equal(blocked.status,'located');assert.equal(blocked.originalLinkVerification,'unavailable');assert.equal(blocked.place.id,row.id);
 mode='missing';const missing=await(await worker.fetch(request('https://maps.app.goo.gl/fixturemissing'),env)).json();assert.notEqual(missing.status,'located');
 const external=await(await worker.fetch(request('https://example.com/not-a-map'),env)).json();assert.notEqual(external.status,'located');
});

test('identity-only redirected URL retains complete original branch label for lookup',()=>{
 const original='Fixture Juice สาขา ทดสอบ';
 const url=new URL('https://maps.google.com/?ftid=0x1:0x499602d2&q='+encodeURIComponent(original));
 assert.equal(originalDestinationName(url),original);
 assert.equal(originalDestinationName(new URL('https://maps.google.com/?q=13.75,100.52')),'');
 assert.equal(originalDestinationName(new URL('https://maps.google.com/?q=place_id:123456789')),'');
});
