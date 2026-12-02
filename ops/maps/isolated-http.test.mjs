import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {once} from 'node:events';
const url='https://www.google.com/maps/search/?api=1&query=13.750123456%2C100.520123456';
test('loopback HTTP: exact preview, malformed links, URL edit, two synthetic actors, conflict and daily removal', {timeout:15000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'voyage-http-'));
 const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=probe.address().port;await new Promise(r=>probe.close(r));
 const child=spawn(process.execPath,[new URL('./isolated-server.mjs',import.meta.url).pathname],{env:{PATH:process.env.PATH,VOYAGE_QA_PORT:String(port),VOYAGE_LOCATION_DB:join(dir,'map.sqlite'),VOYAGE_QA_EXACT_SHARE_PREVIEW:'1'},stdio:['ignore','pipe','pipe']});
 let output='';child.stdout.on('data',d=>output+=d);child.stderr.on('data',d=>output+=d);
 try{
  for(let i=0;i<100&&!output.includes('listening on');i++){if(child.exitCode!==null)throw Error(output);await new Promise(r=>setTimeout(r,30));}
  assert.match(output,/listening on/);
  const origin='http://127.0.0.1:'+port;
  const req=(path,body,headers={})=>fetch(origin+path,{headers:{'content-type':'application/json',...headers},...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})});
  const loc=async raw=>(await req('/qa/locate',{country:'TH',url:raw,name:'Synthetic'})).json();
  let p=await loc(url);assert.equal(p.previewOnly,true);assert.deepEqual([p.place.lat,p.place.lon],[13.750123456,100.520123456]);
  for(const [raw,status] of [['https://www.instagram.com/example/','non-map'],['','missing']])assert.equal((await loc(raw)).status,status);
  const food={id:'food-a',name:'Synthetic',url,notes:'line 1\nline 2',address:'test address'};
  const idea={id:'idea-a',name:'Synthetic idea',url,notes:'test'};
  const original={id:'synthetic-trip',days:[[]],foodWishlist:[food],ideaPlaces:[idea]};
  assert.equal((await req('/qa/seed',{id:original.id,version:1,payload:original},{'x-voyage-qa':'isolated'})).status,200);
  const auth=a=>({authorization:'Bearer qa-'+a});
  const read=async a=>(await (await req('/rest/v1/voyage_trips',undefined,auth(a))).json())[0];
  const save=(a,v,payload)=>req('/rest/v1/rpc/voyage_save',{p_trip_id:original.id,p_expected_version:v,p_payload:payload},auth(a));
  const a=await read('a');const newUrl=url.replace('13.750123456','13.760123456');a.payload.foodWishlist[0].url=newUrl;
  assert.equal((await save('a',1,a.payload)).status,200);
  const b=await read('b');assert.equal(b.version,2);assert.deepEqual(b.payload.foodWishlist[0],{...food,url:newUrl});
  assert.deepEqual(b.payload.ideaPlaces,[idea]);assert.equal((await loc(newUrl)).place.lat,13.760123456);
  assert.equal((await save('b',1,original)).status,409);
  b.payload.days[0].push({id:'event-a',sourceCollection:'foodWishlist',sourceItemId:food.id,name:food.name,url:newUrl});assert.equal((await save('b',2,b.payload)).status,200);
  const updated=await read('a');assert.equal(updated.payload.days[0][0].sourceItemId,food.id);updated.payload.days[0]=[];assert.equal((await save('a',3,updated.payload)).status,200);
  const end=await read('b');assert.equal(end.version,4);assert.equal(end.payload.days[0].length,0);assert.deepEqual(end.payload.foodWishlist,[{...food,url:newUrl}]);assert.deepEqual(end.payload.ideaPlaces,[idea]);
 }finally{child.kill();await once(child,'exit').catch(()=>{});await rm(dir,{recursive:true,force:true});}
});
