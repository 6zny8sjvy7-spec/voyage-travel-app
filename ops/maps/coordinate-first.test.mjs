import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createCollectionLocator} from './collection-location.mjs';
import {createLocationMonitor} from './location-monitor.mjs';
const url=(name,lat=13.75,lon=100.52)=>`https://www.google.com/maps/place/${encodeURIComponent(name)}/data=!1sfixture1234!8m2!3d${lat}!4d${lon}`;
const sample={id:'fixture-a',country:'TH',name:'ร้านทดสอบ',names:['ร้านทดสอบ'],lat:13.7501,lon:100.52,address:'12 Sample Road',level:'place',source:'OpenStreetMap',licenses:[['OpenStreetMap contributors','ODbL-1.0']]};
async function setup(t,rows=[sample],options={}){
 const dir=await mkdtemp(join(tmpdir(),'voyage-coordinate-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const file=join(dir,'osm.json');await writeFile(file,JSON.stringify(rows));
 const trace=[];const locator=createCollectionLocator(null,{osmPath:file,fetcher:async()=>{throw Error('offline fixture')},onQuery:x=>trace.push(x),...options});t.after(()=>locator.close());return {locator,trace,dir};
}
test('original search misses, then Thai search finds nearby metadata without moving point',async t=>{
 const {locator,trace}=await setup(t,[sample],{exactSharePreview:true,translateNames:async ({language})=>{assert.equal(language,'th');return [sample.name]}});
 const result=await locator.repair({url:url('中文測試店'),country:'TH'});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(result.status,'located');assert.deepEqual([result.place.lat,result.place.lon],[13.75,100.52]);
 assert.equal(trace.find(x=>x.stage==='destination-original-search').matched.length,0);
 assert.equal(trace.find(x=>x.stage==='destination-local-search').matched[0].id,sample.id);
});
test('no translator configured and missing address still returns locked point',async t=>{
 const {locator,trace}=await setup(t,[sample],{exactSharePreview:true});
 const result=await locator.repair({url:url('中文測試店'),country:'TH'});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(result.status,'located');assert.equal(result.place.lat,13.75);
 assert.equal(trace.find(x=>x.stage==='destination-local-search').status,'unavailable');
});
test('a verified point cannot be moved by a translated match with a publisher address',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'voyage-evidence-'));t.after(()=>rm(dir,{recursive:true,force:true}));const file=join(dir,'official.json');await writeFile(file,JSON.stringify([{country:'TH',identity:'fixture1234',address:sample.address,sourceUrl:'https://example.org/fixture'}]));
 const {locator}=await setup(t,[sample],{officialEvidencePath:file,exactSharePreview:true,translateNames:async()=>[sample.name]});
 const result=await locator.repair({url:url('中文測試店'),country:'TH'});
 assert.equal(result.status,'located');assert.equal(result.place.lat,13.75);assert.notEqual(result.place.lat,sample.lat);
});
test('conflicting civic address cannot suppress an exact destination',async t=>{
 const {locator}=await setup(t,[sample],{exactSharePreview:true,translateNames:async()=>[sample.name]});
 const result=await locator.repair({url:url('中文測試店'),country:'TH',address:'99 Sample Road'});
 assert.equal(result.status,'located');assert.equal(result.place.lat,13.75);assert.equal(result.place.address,'99 Sample Road');
});
test('Overture spatial metadata lookup cannot replace destination even if the original name matches',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'voyage-spatial-'));t.after(()=>rm(dir,{recursive:true,force:true}));const path=join(dir,'index.sqlite');const db=new DatabaseSync(path);db.exec('CREATE TABLE places(id TEXT,country TEXT,wire TEXT); CREATE TABLE aliases(country TEXT,key TEXT,id TEXT); CREATE TABLE meta(key TEXT,value TEXT); CREATE TABLE place_spatial(id TEXT,lat REAL,lon REAL);');db.prepare('INSERT INTO places VALUES(?,?,?)').run(sample.id,'TH',JSON.stringify({...sample,category:'restaurant',sources:[['fixture','CC0-1.0']]}));db.prepare('INSERT INTO place_spatial VALUES(?,?,?)').run(sample.id,sample.lat,sample.lon);db.close();const trace=[];const locator=createCollectionLocator(path,{exactSharePreview:true,onQuery:x=>trace.push(x),fetcher:async()=>{throw Error('offline fixture')}});t.after(()=>locator.close());const result=await locator.locate({url:url(sample.name),country:'TH'});await new Promise(resolve=>setImmediate(resolve));assert.equal(result.status,'located');assert.equal(result.place.lat,13.75);assert.equal(trace[0].stage,'destination-original-search');assert.equal(trace[0].matched[0].source,'Overture Places');
});
