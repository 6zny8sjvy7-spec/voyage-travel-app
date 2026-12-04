import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './thai-worker/worker.mjs';
import {qaD1} from './qa-d1.mjs';
import {lockDestination,publishLockedPosition,isSavablePlace} from './destination-pin.mjs';
const long='https://www.google.com/maps/place/Fixture/@13.75,100.50,17z/data=!1s0x123:0x456!8m2!3d13.750123456!4d100.520123456';
const coords=[13.750123456,100.520123456];
function setup(t){const {sqlite,db}=qaD1();t.after(()=>sqlite.close());const tasks=[];const env={APP_ORIGIN:'https://qa.invalid',AUTH:{fetch:async()=>Response.json({id:'qa-user'})},LOCATIONS:db};const ctx={waitUntil:p=>tasks.push(p)};const call=async(url)=>{const r=await worker.fetch(new Request('https://qa.invalid/v1/locate',{method:'POST',headers:{origin:env.APP_ORIGIN,authorization:'Bearer qa-token'},body:JSON.stringify({url,country:'TH',name:'Fixture'})}),env,ctx);const value=await r.json();await Promise.allSettled(tasks.splice(0));return value;};return {sqlite,env,call,ctx};}
function exact(p,origin){assert.equal(p.status,'located');assert.equal(p.previewOnly,false);assert.deepEqual([p.place.lat,p.place.lon],coords);assert.equal(p.place.bookmarkOrigin,origin);assert.equal(p.place.source,'收藏網址座標');assert.equal(p.place.licenses,undefined);assert.ok(isSavablePlace(p.place));}
test('user-pasted long URL takes destination not camera; metadata outage cannot suppress point; saves and reuses',async t=>{const {sqlite,call}=setup(t);t.mock.method(globalThis,'fetch',async()=>{throw Error('offline metadata')});const a=await call(long);exact(a,'submitted-url');const b=await call(long);exact(b,'submitted-url');assert.equal(sqlite.prepare('SELECT count(*) n FROM location_queue').get().n,1);assert.equal(sqlite.prepare('SELECT hits FROM usage_day').get().hits,1);});
test('ordinary short URL redirect only; no HTML extraction; lock preserves exact point',async t=>{const {call}=setup(t);let redirects=0;t.mock.method(globalThis,'fetch',async u=>{if(new URL(u).hostname==='maps.app.goo.gl'){redirects++;return new Response(null,{status:302,headers:{location:long}});}throw Error('offline metadata');});exact(await call('https://maps.app.goo.gl/fixture123'),'normal-url-redirect');assert.equal(redirects,1);});
test('same CID redirect resolves numeric bookmark without pretending it is independent open data',async t=>{const {call}=setup(t);t.mock.method(globalThis,'fetch',async u=>{if(new URL(u).hostname==='maps.google.com')return new Response(null,{status:302,headers:{location:long}});throw Error('offline');});exact(await call('https://maps.google.com/?cid=1110'),'normal-url-redirect');});
test('camera center alone, routes, verification and different-identity redirect cannot become bookmark pins',async t=>{const {call}=setup(t);t.mock.method(globalThis,'fetch',async u=>{const h=new URL(u).hostname;if(h==='maps.app.goo.gl')return new Response(null,{status:302,headers:{location:'https://www.google.com/sorry/index'}});if(h==='maps.google.com')return new Response(null,{status:302,headers:{location:long}});throw Error('provider unavailable');});for(const u of ['https://www.google.com/maps/@13.75,100.52,17z','https://www.google.com/maps/dir/A/B/data=!3d13.75!4d100.52','https://maps.app.goo.gl/blocked123','https://maps.google.com/?cid=1111'])assert.notEqual((await call(u)).status,'located');});
test('old failure reopens on active foreground lookup rather than burning quota on historical Cron sweep; success retained',async t=>{const {sqlite,env,ctx,call}=setup(t);sqlite.prepare('INSERT INTO location_queue(id,url,name,next_at,result) VALUES (?,?,?,?,?)').run('old',long,'Fixture',0,JSON.stringify({status:'pending',reason:'google-coordinate-license-unverified',final:true,resolverRevision:'old'}));t.mock.method(globalThis,'fetch',async()=>{throw Error('offline metadata')});await worker.scheduled({},env,ctx);assert.equal(JSON.parse(sqlite.prepare('SELECT result FROM location_queue WHERE id=?').get('old').result).status,'pending');exact(await call(long),'submitted-url');const rows=sqlite.prepare("SELECT result,attempts FROM location_queue WHERE json_extract(result,'$.status')='located'").all();assert.equal(rows.length,1);exact(JSON.parse(rows[0].result),'submitted-url');await worker.scheduled({},env,ctx);assert.equal(sqlite.prepare("SELECT count(*) n FROM location_queue WHERE json_extract(result,'$.status')='located'").get().n,1);});
test('unknown coordinate provenance and inferred alias cannot be published as bookmark',()=>{const lock=lockDestination(new URL(long));assert.equal(publishLockedPosition(lock,{bookmarkOrigin:'html-extraction'}).status,'pending');const alias=lockDestination(new URL('https://maps.google.com/?cid=1110'),{lat:coords[0],lon:coords[1]});assert.equal(publishLockedPosition(alias,{bookmarkOrigin:'submitted-url'}).status,'pending');});

test('Thai identity evidence remains reachable after an original-name service error', async t => {
  const {env,call}=setup(t);
  env.DATA_USER_AGENT='voyage-isolated-test';
  const calls=[];
  t.mock.method(globalThis,'fetch',async input=>{
    const url=new URL(input);
    if(url.hostname==='maps.google.com')return new Response(null,{status:403});
    if(url.hostname==='query.wikidata.org')return Response.json({results:{bindings:[]}});
    if(url.hostname==='overpass-api.de')return Response.json({elements:[]});
    if(url.hostname==='api.mymemory.translated.net'){
      calls.push('translation');
      return Response.json({responseStatus:200,responseData:{translatedText:'ร้านตัวอย่าง'}});
    }
    if(url.hostname==='www.wikidata.org'){
      if(url.searchParams.get('action')==='wbsearchentities'){
        const language=url.searchParams.get('language');
        calls.push(language);
        if(language==='en')return new Response(null,{status:503});
        return Response.json({search:[{id:'Q1'}]});
      }
      const claim=value=>[{mainsnak:{datavalue:{value}}}];
      return Response.json({entities:{Q1:{id:'Q1',claims:{
        P3749:claim('1110'),P17:claim({id:'Q869'}),
        P625:claim({globe:'http://www.wikidata.org/entity/Q2',latitude:13.75,longitude:100.52})
      }}}});
    }
    throw Error('Unexpected provider');
  });
  const result=await call('https://maps.google.com/?cid=1110');
  assert.deepEqual(calls.slice(0,3),['en','translation','th']);
  assert.equal(result.status,'located');
  assert.equal(result.place.coordinateOrigin,'independent-open-position');
  assert.equal(result.place.source,'Wikidata');
});
