import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.mjs';
import {browserEligible,isolatedBrowserPoint,locateWithBrowser} from './browser-location-native.mjs';
import {qaD1} from '../qa-d1.mjs';
const src='https://www.google.com/maps?ftid=0xabc:0x12345678';
const dest='https://www.google.com/maps/place/Fixture/@13.111,100.222,17z/data=!4m5!3m4!1s0xabc:0x12345678!8m2!3d13.123456!4d100.234567';
const q={url:new URL(src)};
function fixture(t,{observed={url:dest},close='closed',limits={activeSessions:[],allowedBrowserAcquisitions:1,maxConcurrentSessions:4}}={}){
 const {db,sqlite}=qaD1();t.after(()=>sqlite.close());
 const calls=[];
 const env={ISOLATED_PREVIEW:'1',BROWSER_LOCATION_QA:'1',BROWSER_FREE_CONFIRMED:'1',BROWSER_QA_ACCOUNT_USAGE_MS:'0',APP_ORIGIN:'https://qa.invalid',AUTH:{fetch:async()=>Response.json({id:'fixture-user'})},LOCATIONS:db,
 BROWSER:{limits:async()=>limits,acquire:async()=>{calls.push('acquire');return {sessionId:'fixture'}},script:async(code,options)=>{calls.push('script');assert.equal(options.sessionId,'fixture');assert.ok(decodeURIComponent(code).includes(src));assert.equal(typeof new Function('return ('+code+')')(),'function');return Response.json({success:true,result:observed})},closeSession:async()=>{calls.push('close');return {status:close}}}};
 return {env,calls,sqlite};
}
test('real resolver integration produces an isolated pin without writing it to queue',async t=>{
 const {env,calls,sqlite}=fixture(t);
 t.mock.method(globalThis,'fetch',async url=>{assert.equal(new URL(url).hostname,'www.google.com');return new Response('fixture')});
 const req=new Request('https://qa.invalid/v1/locate',{method:'POST',headers:{origin:env.APP_ORIGIN,authorization:'Bearer fixture'},body:JSON.stringify({url:src,country:'TH',name:'Fixture'})});
 const result=await(await worker.fetch(req,env)).json();
 assert.equal(result.status,'located',JSON.stringify({result,calls}));assert.equal(result.previewOnly,true);assert.deepEqual([result.place.lat,result.place.lon],[13.123456,100.234567]);assert.equal(result.browserClosed,true);
 assert.deepEqual(calls,['acquire','script','close']);
 assert.equal(sqlite.prepare('select count(*) n from location_queue where result is not null').get().n,0);
});
test('production default never launches browser, regardless of QA flag',async t=>{const {env,calls}=fixture(t);delete env.ISOLATED_PREVIEW;assert.equal(browserEligible(q,env),false);assert.equal(await locateWithBrowser(q,env),null);assert.deepEqual(calls,[])});
test('already explicit coordinate skips browser',async t=>{const {env,calls}=fixture(t);assert.equal(await locateWithBrowser({url:new URL(dest)},env),null);assert.deepEqual(calls,[])});
test('existing explicit denial is never bypassed',async t=>{const {env,calls}=fixture(t);assert.equal(await locateWithBrowser({...q,lookupReason:'verification'},env),null);assert.deepEqual(calls,[])});
test('different identity never returns a pin',()=>assert.equal(isolatedBrowserPoint(src,{url:dest.replace('0x12345678','0x87654321')}).status,'pending'));
test('camera-only point never returns a pin',()=>assert.equal(isolatedBrowserPoint(src,{url:dest.replace('!3d13.123456!4d100.234567','')}).status,'pending'));
test('verification closes the browser and returns no pin',async t=>{const {env,calls}=fixture(t,{observed:{blocked:true}});assert.equal((await locateWithBrowser(q,env)).reason,'verification');assert.deepEqual(calls,['acquire','script','close'])});
test('unconfirmed close never claims successful closure',async t=>{const {env}=fixture(t,{close:'closing'});assert.equal((await locateWithBrowser(q,env)).browserClosed,false)});
test('provider acquisition unavailable never launches',async t=>{const {env,calls}=fixture(t,{limits:{activeSessions:[],allowedBrowserAcquisitions:0}});assert.equal((await locateWithBrowser(q,env)).reason,'browser-rate-limit');assert.deepEqual(calls,[])});
test('missing quota evidence never launches',async t=>{const {env,calls}=fixture(t);delete env.BROWSER_QA_ACCOUNT_USAGE_MS;assert.equal((await locateWithBrowser(q,env)).reason,'browser-usage-unverified');assert.deepEqual(calls,[])});

test('two authenticated members reuse the same authorized ordinary redirect point without browser or duplicate D1 result; existing row is unchanged',async t=>{
 const {env,calls,sqlite}=fixture(t);
 delete env.ISOLATED_PREVIEW;env.BROWSER_BOOKMARKS='0';
 env.AUTH={fetch:async(_u,init)=>Response.json({id:init.headers.Authorization==='Bearer first'?'member-one':'member-two'})};
 t.mock.method(globalThis,'fetch',async u=>{
   if(new URL(u).hostname==='maps.app.goo.gl')return new Response(null,{status:302,headers:{location:dest}});
   throw Error('metadata unavailable');
 });
 const request=async(token,name)=>await(await worker.fetch(new Request('https://qa.invalid/v1/locate',{method:'POST',headers:{origin:env.APP_ORIGIN,authorization:'Bearer '+token},body:JSON.stringify({url:'https://maps.app.goo.gl/fixtureShared123',country:'TH',name})}),env)).json();
 const first=await request('first','Fixture A');
 assert.equal(first.status,'located');assert.equal(first.previewOnly,false);
 const before=sqlite.prepare('select id,result from location_queue').get();
 const second=await request('second','Fixture B');
 assert.deepEqual([second.place.lat,second.place.lon],[first.place.lat,first.place.lon]);
 assert.deepEqual(sqlite.prepare('select id,result from location_queue').get(),before);
 assert.equal(sqlite.prepare('select count(*) n from location_queue').get().n,1);
 assert.deepEqual(calls,[]);
});

test('production bookmark URL resolves once and second member reuses stored point',async t=>{
 const {env,calls,sqlite}=fixture(t);delete env.ISOLATED_PREVIEW;delete env.BROWSER_LOCATION_QA;delete env.BROWSER_QA_ACCOUNT_USAGE_MS;
 env.AUTH={fetch:async(_u,init)=>Response.json({id:init.headers.Authorization==='Bearer first'?'member-one':'member-two'})};
 t.mock.method(globalThis,'fetch',async u=>{if(new URL(u).hostname==='www.google.com')return new Response('fixture');throw Error('metadata unavailable')});
 const request=async(token,name)=>await(await worker.fetch(new Request('https://qa.invalid/v1/locate',{method:'POST',headers:{origin:env.APP_ORIGIN,authorization:'Bearer '+token},body:JSON.stringify({url:src,country:'TH',name})}),env)).json();
 const first=await request('first','Fixture A');
 assert.equal(first.status,'located');assert.equal(first.previewOnly,false);assert.equal(first.place.bookmarkOrigin,'browser-resolved-url');assert.deepEqual([first.place.lat,first.place.lon],[13.123456,100.234567]);assert.deepEqual(calls,['acquire','script','close']);
 const second=await request('second','Fixture B');assert.deepEqual([second.place.lat,second.place.lon],[first.place.lat,first.place.lon]);assert.deepEqual(calls,['acquire','script','close']);
 const saved=JSON.parse(sqlite.prepare('SELECT result FROM location_queue').get().result);assert.equal(saved.place.bookmarkOrigin,'browser-resolved-url');assert.equal(saved.place.previewOnly,false);
});
test('production explicit opt-out never launches',async t=>{const {env,calls}=fixture(t);delete env.ISOLATED_PREVIEW;delete env.BROWSER_LOCATION_QA;env.BROWSER_BOOKMARKS='0';assert.equal(await locateWithBrowser(q,env),null);assert.deepEqual(calls,[])});

test('clean identity uses normal browser directly after short redirect, not redundant HTTP probe',async t=>{
 const {env,calls}=fixture(t);delete env.ISOLATED_PREVIEW;delete env.BROWSER_LOCATION_QA;delete env.BROWSER_QA_ACCOUNT_USAGE_MS;
 const requests=[];
 t.mock.method(globalThis,'fetch',async u=>{requests.push(new URL(u).hostname);if(new URL(u).hostname==='share.google')return new Response(null,{status:302,headers:{location:src}});throw Error('unexpected HTTP probe')});
 const req=new Request('https://qa.invalid/v1/locate',{method:'POST',headers:{origin:env.APP_ORIGIN,authorization:'Bearer fixture'},body:JSON.stringify({url:'https://share.google/fixtureBrowser123',country:'TH',name:'Fixture'})});
 const result=await(await worker.fetch(req,env)).json();assert.equal(result.status,'located');assert.deepEqual(calls,['acquire','script','close']);assert.deepEqual(requests.filter(host=>host==='share.google'||host==='www.google.com'),['share.google']);
});
test('explicit short-link 403 stops Google access without launching another browser',async t=>{
 const {env,calls}=fixture(t);delete env.BROWSER_LOCATION_QA;let hits=0;t.mock.method(globalThis,'fetch',async()=>{hits++;return new Response(null,{status:403})});
 const req=new Request('https://qa.invalid/v1/locate',{method:'POST',headers:{origin:env.APP_ORIGIN,authorization:'Bearer fixture'},body:JSON.stringify({url:'https://maps.app.goo.gl/fixtureDenied123',country:'TH'})});
 const result=await(await worker.fetch(req,env)).json();assert.equal(result.reason,'verification');assert.equal(hits,1);assert.deepEqual(calls,[]);
});
test('acquisition failure retains its actual rate limit instead of claiming close failed',async t=>{
 const {env,calls}=fixture(t);env.BROWSER.acquire=async()=>{calls.push('acquire');throw Error('Browser limit reached')};
 const result=await locateWithBrowser(q,env);assert.equal(result.reason,'browser-rate-limit');assert.equal(result.retryable,true);assert.deepEqual(calls,['acquire']);
});

test('production Maps short link goes straight to browser; verified navigation persists exact point',async t=>{
 const short='https://maps.app.goo.gl/fixtureBrowserDirect123';
 const {env,calls,sqlite}=fixture(t);delete env.ISOLATED_PREVIEW;delete env.BROWSER_LOCATION_QA;delete env.BROWSER_QA_ACCOUNT_USAGE_MS;
 env.BROWSER.script=async code=>{calls.push('script');assert.ok(code.includes(short));return Response.json({success:true,result:{url:dest,navigations:[short,src,dest]}})};
 t.mock.method(globalThis,'fetch',async u=>{assert.notEqual(new URL(u).hostname,'maps.app.goo.gl');assert.notEqual(new URL(u).hostname,'www.google.com');return new Response(null,{status:503})});
 const req=new Request('https://qa.invalid/v1/locate',{method:'POST',headers:{origin:env.APP_ORIGIN,authorization:'Bearer fixture'},body:JSON.stringify({url:short,country:'TH'})});
 const result=await(await worker.fetch(req,env)).json();assert.equal(result.status,'located',JSON.stringify(result));assert.deepEqual([result.place.lat,result.place.lon],[13.123456,100.234567]);assert.deepEqual(calls,['acquire','script','close']);assert.equal(JSON.parse(sqlite.prepare('SELECT result FROM location_queue').get().result).place.bookmarkOrigin,'browser-resolved-url');
});
test('short link trace requires original navigation and rejects changed identity or external pages',()=>{
 const short='https://maps.app.goo.gl/fixtureTrace123';
 assert.equal(isolatedBrowserPoint(short,{url:dest,navigations:[short,src,dest]},'',false).status,'located');
 for(const trace of [[],[dest],[short,'https://example.com/',dest],[short,src.replace('12345678','87654321'),dest]])assert.equal(isolatedBrowserPoint(short,{url:dest,navigations:trace},'',false).status,'pending');
});
test('short browser challenge is final, closes session, no ordinary HTTP retry',async t=>{
 const short='https://maps.app.goo.gl/fixtureChallenge123';const {env,calls}=fixture(t);delete env.ISOLATED_PREVIEW;delete env.BROWSER_LOCATION_QA;delete env.BROWSER_QA_ACCOUNT_USAGE_MS;
 env.BROWSER.script=async()=>{calls.push('script');return Response.json({success:true,result:{blocked:true}})};
 t.mock.method(globalThis,'fetch',async()=>assert.fail('no second Google access'));
 const req=new Request('https://qa.invalid/v1/locate',{method:'POST',headers:{origin:env.APP_ORIGIN,authorization:'Bearer fixture'},body:JSON.stringify({url:short,country:'TH'})});
 const result=await(await worker.fetch(req,env)).json();assert.equal(result.reason,'verification');assert.equal(result.final,true);assert.deepEqual(calls,['acquire','script','close']);
});

test('script HTTP timeout and errors keep safe stage and exact status',async t=>{const {env}=fixture(t);env.BROWSER.script=async()=>new Response('not private data',{status:422});const v=await locateWithBrowser(q,env);assert.equal(v.reason,'browser-script-error');assert.equal(v.browserStage,'script');assert.equal(v.browserHttp,422);assert.equal(v.final,true);});
test('verified point remains usable if closure uncertain, without claiming closure',async t=>{const {env}=fixture(t,{close:'closing'});const v=await locateWithBrowser(q,env);assert.equal(v.status,'located');assert.equal(v.browserClosed,false);});
