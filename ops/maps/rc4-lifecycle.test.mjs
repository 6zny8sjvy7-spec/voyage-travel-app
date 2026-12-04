import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {enqueue,resolveQueued,runQueue,jobURL} from './thai-worker/positions-queue.mjs';
function database(t){const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(readFileSync(new URL('./thai-worker/schema.sql',import.meta.url),'utf8'));const db={prepare(sql){return {bind(...args){return {first:async()=>sqlite.prepare(sql).get(...args)||null,all:async()=>({results:sqlite.prepare(sql).all(...args)}),run:async()=>({meta:sqlite.prepare(sql).run(...args)})};}}}};return {db,sqlite};}
const url='https://maps.app.goo.gl/fixture';
const miss=()=>({status:'pending',reason:'destination-coordinate-unverified',retryable:false});
const point=()=>({status:'located',place:{lat:13.75,lon:100.52,source:'Wikidata',licenses:[['Wikidata','CC0-1.0']]}});
const result=(sqlite,id)=>JSON.parse(sqlite.prepare('SELECT result FROM location_queue WHERE id=?').get(id).result);
test('new work executes immediately and repeated same-context submissions deduplicate',async t=>{const {db,sqlite}=database(t);const id=await enqueue(db,url,1000,'name','address');assert.equal(await enqueue(db,url,1001,'name','address'),id);let calls=0;await resolveQueued(db,id,async()=>{calls++;return point()},1001);await resolveQueued(db,id,async()=>{calls++;return point()},1002);assert.equal(calls,1);assert.equal(sqlite.prepare('SELECT count(*) n FROM location_queue').get().n,1);});
test('old terminal failure is reopened once by new resolver revision, successful row is untouched',async t=>{const {db,sqlite}=database(t);sqlite.prepare('INSERT INTO location_queue(id,url,name,next_at,result) VALUES (?,?,?,?,?)').run('old',url,'name',0,JSON.stringify({...miss(),final:true}));sqlite.prepare('INSERT INTO location_queue(id,url,name,next_at,result) VALUES (?,?,?,?,?)').run('ok',url+'2','ok',0,JSON.stringify(point()));let n=0;await runQueue(db,async()=>{n++;return miss()},1000);assert.equal(n,1);assert.equal(result(sqlite,'old').resolverRevision,'20261204-address-fallback2');await runQueue(db,async()=>{n++;return miss()},2000);assert.equal(n,1);assert.deepEqual(result(sqlite,'ok'),point());});
test('editing name or address starts distinct context; explicit re-edit reopens terminal miss',async t=>{const {db,sqlite}=database(t);const a=await enqueue(db,url,1000,'old','a');await resolveQueued(db,a,miss,1000);const b=await enqueue(db,url,2000,'new','a');const c=await enqueue(db,url,2000,'new','b');assert.notEqual(a,b);assert.notEqual(b,c);await resolveQueued(db,b,miss,2000);assert.equal(await enqueue(db,url,3000,'new','a',true),b);assert.equal(result(sqlite,b),null);await resolveQueued(db,b,point,3000);assert.equal(await enqueue(db,url,4000,'other','c',true),b);assert.equal(result(sqlite,b).status,'located');});
test('transient failure keeps reason and auto retries after backoff without UI or SQL reset',async t=>{const {db,sqlite}=database(t);const id=await enqueue(db,url,1000,'name');const first=await resolveQueued(db,id,()=>({status:'pending',reason:'network',retryable:true}),1000);assert.equal(first.final,false);assert.equal(result(sqlite,id).reason,'network');await runQueue(db,point,61000);assert.equal(result(sqlite,id).status,'located');});
test('concurrent requests do not run duplicate lookups; successful result is retained after time advance',async t=>{const {db,sqlite}=database(t);const id=await enqueue(db,url,1000,'name');let done;const a=resolveQueued(db,id,()=>new Promise(r=>done=r),1000);await new Promise(r=>setImmediate(r));const b=await resolveQueued(db,id,()=>assert.fail('duplicate lookup'),1000);assert.equal(b.final,false);assert.equal(b.retryAfterMs,3000);done(point());await a;await runQueue(db,()=>assert.fail('do not replace confirmed point'),1000+31*86400000);assert.equal(result(sqlite,id).status,'located');});
test('share.google jobs can be queued for background processing',()=>{assert.equal(jobURL('https://share.google/abc123'),'https://share.google/abc123')});

test('an old miss is reopened on a foreground request immediately, not at the next Cron',async t=>{const {db,sqlite}=database(t);const id=await enqueue(db,url,1000,'name');sqlite.prepare('UPDATE location_queue SET result=?,next_at=? WHERE id=?').run(JSON.stringify({...miss(),final:true,resolverRevision:'old'}),0,id);await enqueue(db,url,2000,'name');assert.equal(sqlite.prepare('SELECT result FROM location_queue WHERE id=?').get(id).result,null);await resolveQueued(db,id,point,2000);assert.equal(result(sqlite,id).status,'located');});
test('known coordinate missing retries with bounded backoff without SQL while a license-only failure remains terminal until revision changes',async t=>{const {db,sqlite}=database(t);const id=await enqueue(db,url,1000,'name');await resolveQueued(db,id,miss,1000);assert.equal(result(sqlite,id).final,false);assert.equal(sqlite.prepare('SELECT next_at FROM location_queue WHERE id=?').get(id).next_at,61000);await runQueue(db,point,61000);assert.equal(result(sqlite,id).status,'located');const blocked=await enqueue(db,url+'blocked',2000,'name');await resolveQueued(db,blocked,()=>({status:'pending',reason:'google-coordinate-license-unverified',retryable:false}),2000);assert.equal(result(sqlite,blocked).final,true);});

test('foreground Worker starts locating immediately and cached result reads do not consume lookup allowance',async t=>{
 const {db,sqlite}=database(t);const {default:worker}=await import('./thai-worker/worker.mjs');let lookups=0;
 t.mock.method(globalThis,'fetch',async u=>{const host=new URL(u).hostname;if(host==='maps.google.com')return new Response(null,{status:200});if(host==='query.wikidata.org'){lookups++;return Response.json({results:{bindings:[{item:{value:'http://www.wikidata.org/entity/Q123'},point:{value:'Point(100.52 13.75)'},native:{value:'ทดสอบ'}}]}});}throw Error('unavailable');});
 const env={APP_ORIGIN:'https://qa.invalid',AUTH:{fetch:async()=>Response.json({id:'qa-user'})},LOCATIONS:db,DATA_USER_AGENT:'VOYAGE QA'};
 const request=()=>new Request('https://worker.example.test/v1/locate',{method:'POST',headers:{origin:env.APP_ORIGIN,authorization:'Bearer qa-token'},body:JSON.stringify({country:'TH',url:'https://maps.google.com/?cid=123'})});
 const result=await(await worker.fetch(request(),env)).json();assert.equal(result.status,'located');assert.equal(lookups,1);
 const next=await(await worker.fetch(request(),env)).json();assert.equal(next.status,'located');assert.equal(lookups,1);
 assert.equal(sqlite.prepare('SELECT hits FROM usage_day WHERE actor=?').get('qa-user').hits,1);
});

test('verification retry is bounded and never retries successful coordinates',async t=>{
 const {db,sqlite}=database(t);const id=await enqueue(db,url,1000,'name');
 const denied=()=>({status:'pending',reason:'verification',retryable:false});
 const first=await resolveQueued(db,id,denied,1000);assert.equal(first.final,false);
 await runQueue(db,denied,61000);await runQueue(db,denied,361000);
 assert.equal(result(sqlite,id).final,true);assert.equal(sqlite.prepare('SELECT attempts FROM location_queue WHERE id=?').get(id).attempts,3);
 await runQueue(db,()=>assert.fail('bounded retry exceeded'),90000000);
});


test('ambiguous no-redirect is retryable but stops after three attempts',async t=>{
 const {destination}=await import('./map-url.mjs');
 const {db,sqlite}=database(t); const id=await enqueue(db,url,1000,'test');
 const locate=async()=> (await destination(url,async()=>new Response(null,{status:200}))).result;
 const a=await resolveQueued(db,id,locate,1000);assert.equal(a.reason,'no-redirect');assert.equal(a.final,false);
 await runQueue(db,locate,61000);await runQueue(db,locate,361000);assert.equal(result(sqlite,id).final,true);assert.equal(sqlite.prepare('SELECT attempts FROM location_queue WHERE id=?').get(id).attempts,3);
 await runQueue(db,()=>assert.fail('bounded retry exceeded'),90000000);
 const denied=await destination(url,async()=>new Response(null,{status:403}));assert.equal(denied.result.retryable,false);
 const gone=await destination(url,async()=>new Response(null,{status:404}));assert.equal(gone.result.retryable,false);
});

test('existing queued address is restored and reaches both foreground and scheduled resolver',async t=>{const {db,sqlite}=database(t);const id=await enqueue(db,url,1000,'Example','570 Sample Rd, Bangkok 10200');let received=[];await resolveQueued(db,id,(...args)=>{received=args;return miss()},1000);assert.deepEqual(received,[url,'Example','TH','570 Sample Rd, Bangkok 10200']);await runQueue(db,(...args)=>{received=args;return point()},61000);assert.deepEqual(received,[url,'Example','TH','570 Sample Rd, Bangkok 10200']);});
