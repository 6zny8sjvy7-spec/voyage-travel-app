import test from 'node:test';
import assert from 'node:assert/strict';
import {lockDestination,publishLockedPosition,enrichDestination,isSavablePlace} from './destination-pin.mjs';
import worker from './thai-worker/worker.mjs';
import {qaD1} from './qa-d1.mjs';
import {createLocationMonitor} from './location-monitor.mjs';
const url='https://www.google.com/maps/place/Synthetic/data=!1s0x123:0x456!8m2!3d13.750123456!4d100.520123456';
const exact=[13.750123456,100.520123456];
test('immutable lock and both publication policies retain identical destination semantics',()=>{
 const lock=lockDestination(new URL(url));assert.ok(Object.isFrozen(lock));assert.deepEqual([lock.lat,lock.lon],exact);
 const preview=publishLockedPosition(lock,{allowIsolatedPreview:true});assert.deepEqual([preview.place.lat,preview.place.lon],exact);
 const production=publishLockedPosition(lock);assert.equal(production.coordinateConfirmed,true);assert.equal(production.place,undefined);assert.equal(production.reason,'google-coordinate-license-unverified');
 assert.equal(isSavablePlace({...preview.place,source:'Wikidata',licenses:[['Wikidata','CC0-1.0']]}),false);
});
test('original search then Thai search with provider failures cannot alter lock',async()=>{
 const lock=lockDestination(new URL(url));const calls=[];
 const result=await enrichDestination({names:['Synthetic'],search:async terms=>{calls.push(terms);throw Error('offline');},translate:async()=>{calls.push('translate');return ['ทดสอบ'];}});
 assert.deepEqual(calls,[['Synthetic'],'translate',['ทดสอบ']]);assert.equal(result.match,null);
 assert.deepEqual([lock.lat,lock.lon],exact);
});
test('Worker request path, simulated auth and SQLite storage: exact preview vs explicit authorization boundary',async t=>{
 const {db,sqlite}=qaD1();t.after(()=>sqlite.close());
 const tasks=[];const env={APP_ORIGIN:'https://example.test',ISOLATED_PREVIEW:'1',AUTH:{fetch:async()=>Response.json({id:'qa-actor'})},LOCATIONS:db,TRANSLATOR:{fetch:async()=>{throw Error('offline fixture');}}};
 const call=async()=>{const r=await worker.fetch(new Request('https://worker.example.test/v1/locate',{method:'POST',headers:{origin:env.APP_ORIGIN,authorization:'Bearer qa-token'},body:JSON.stringify({country:'TH',url,name:'Synthetic'})}),env,{waitUntil:p=>tasks.push(p)});assert.equal(r.status,200);return r.json();};
 const preview=await call();assert.equal(preview.status,'located');assert.deepEqual([preview.place.lat,preview.place.lon],exact);await Promise.all(tasks);
 assert.equal(sqlite.prepare('SELECT count(*) n FROM location_queue').get().n,0);
 delete env.ISOLATED_PREVIEW;env.BOOKMARK_URL_POINTS='0';const candidate=await call();assert.equal(candidate.reason,'google-coordinate-license-unverified');assert.equal(candidate.coordinateConfirmed,true);assert.equal(candidate.place,undefined);
});
test('authorization-only result does not queue retries or become a stored coordinate',async()=>{
 let repairs=0;const monitor=createLocationMonitor(':memory:',{initial:()=>publishLockedPosition(lockDestination(new URL(url))),repair:()=>{repairs++;throw Error('unexpected');},delays:[0,0,0]});
 try{const request={country:'TH',url};assert.equal((await monitor.locate(request)).reason,'google-coordinate-license-unverified');await monitor.run();assert.equal(repairs,0);assert.equal(monitor.verified(request),null);assert.equal(monitor.requeuePending('next'),0);}finally{monitor.close();}
});
test('an existing Thai alias is queried before allocating another translation',async()=>{
  const calls=[];
  const result=await enrichDestination({names:['Example venue'],nativeNames:['ตลาดน้ำ'],language:'th',
    search:async terms=>{calls.push(terms);return terms.includes('ตลาดน้ำ')?[{id:'open-venue'}]:[];},
    translate:async()=>{throw Error('an already verified Thai alias must be reused');}});
  assert.deepEqual(calls,[['Example venue'],['ตลาดน้ำ']]);
  assert.equal(result.match.id,'open-venue');
});

test('D1 outage is reported as temporary failure, not a successful unsaved lookup',async()=>{const env={APP_ORIGIN:'https://example.test',AUTH:{fetch:async()=>Response.json({id:'qa-actor'})},LOCATIONS:{prepare(){throw Error('D1 unavailable')}}};const r=await worker.fetch(new Request('https://worker.example.test/v1/locate',{method:'POST',headers:{origin:env.APP_ORIGIN,authorization:'Bearer qa-token'},body:JSON.stringify({country:'TH',url})}),env);assert.equal(r.status,503);assert.equal((await r.json()).reason,'provider-unavailable');});
