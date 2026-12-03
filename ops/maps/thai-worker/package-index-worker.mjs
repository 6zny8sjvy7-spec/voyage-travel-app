// Package only. Never uploads, promotes or mutates D1.
import {readFileSync,writeFileSync,existsSync,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const out=resolve(process.argv[2]||'');
if(!process.argv[2])throw Error('Specify isolated package directory');
const assets=resolve(out,'open-index');
execFileSync('python3',[resolve(dirname(fileURLToPath(import.meta.url)),'build-name-shards.py'),assets,...(process.argv[3]?[resolve(process.argv[3])]:[])],{stdio:'inherit'});
const manifest=JSON.parse(readFileSync(resolve(assets,'manifest.json'),'utf8'));
assert.equal(manifest.layout,'civic-v1');
assert.ok(manifest.files>0&&manifest.files+2<=20000);
assert.ok(manifest.max_file_bytes<=2*1024*1024);
assert.ok(existsSync(resolve(assets,'ATTRIBUTION.txt')));
mkdirSync(out,{recursive:true});
const source=dirname(fileURLToPath(import.meta.url));
execFileSync(process.execPath,[resolve(source,'build-standalone.mjs'),resolve(out,'worker.mjs')],{stdio:'inherit'});
execFileSync(process.execPath,['--check',resolve(out,'worker.mjs')],{stdio:'inherit'});
const config={
 name:'voyage-location-candidate',main:'worker.mjs',compatibility_date:'2026-03-01',
 workers_dev:true,keep_vars:true,preview_urls:false,
 triggers:{crons:['*/5 * * * *']},
 vars:{NEARBY_OSM:'1',PUBLIC_REFERENCE:'1',BOOKMARK_URL_POINTS:'1',OPEN_INDEX_LAYOUT:'civic-v1',OPEN_INDEX_VENUES:'1',OPEN_INDEX_OSM_POIS:'1',OPEN_INDEX_ALIASES:manifest.offline_alias_files>0?'1':'0',
  // Building-address precision is separate from verified store/mall precision.
  // Keep disabled in release packaging until the broader precision is accepted.
  OPEN_INDEX_PREMISES:'0'},
 d1_databases:[{binding:'LOCATIONS',database_name:'voyage-location',database_id:'99366358-c715-4ebb-bd0a-361367fc685b'}],
 assets:{directory:'./open-index',binding:'OPEN_PLACE_INDEX',run_worker_first:true}
};
writeFileSync(resolve(out,'wrangler.jsonc'),JSON.stringify(config,null,2)+'\n');
console.log('PACKAGE_READY',JSON.stringify({worker:config.name,assets:manifest.files+2,bytes:manifest.bytes,venueRecords:manifest.venue_records,premiseRecords:manifest.premise_records,osmPoiRecords:manifest.osm_poi_records,existingD1:true,liveWrites:0}));
