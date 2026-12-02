// Deployment packaging only: exact Git objects of tested candidate 939367fcac7d7e0ee5106f2acfbbe6b03e5c2fb9 (QA run 46837068733).
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const modules=[["ops/maps/destination-pin.mjs","712e80ffca43480e2fdb945f0f3018520ff9e357"],["ops/maps/map-url.mjs","a6ee7169ccf818e5627609b9ce4f4d1df34b575c"],["ops/maps/osm-linked-identity.mjs","e8033e72c8ee531399894cb5d369234e87724e8d"],["ops/maps/thai-worker/build-standalone.mjs","4b28f6ab48b6db46d9babce1eee4d15078a16dd4"],["ops/maps/thai-worker/nearby.mjs","96f551441ee2e8ae58d10b72a378a4e6d1418e28"],["ops/maps/thai-worker/positions-queue.mjs","d3a4389d54a1f18c840267b4e4e1a6935f2a515f"],["ops/maps/thai-worker/translation.mjs","7a24ef63fb5d1b6ddad20f9606fc2d64d9b4c13e"],["ops/maps/thai-worker/worker.mjs","40532bf2be24a8fee690cd54e7bc36eb0fd58da2"],["ops/maps/wikidata-identity.mjs","ac4ce98fc9f31675fe6ceff4aa7535646d9d957a"]];
for(const [path,sha] of modules){
 const bytes=readFileSync(new URL('./address-source/'+path,import.meta.url));
 assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),sha,'Source integrity: '+path);
}
const config=JSON.parse(readFileSync(new URL('./wrangler.jsonc',import.meta.url),'utf8'));
assert.equal(config.name,'voyage-location-candidate');
assert.equal(config.main,'worker.mjs');
assert.equal(config.keep_vars,true);
assert.deepEqual(config.triggers.crons,['*/5 * * * *']);
assert.deepEqual(config.d1_databases,[{binding:'LOCATIONS',database_name:'voyage-location',database_id:'99366358-c715-4ebb-bd0a-361367fc685b'}]);
const output=fileURLToPath(new URL('./worker.mjs',import.meta.url));
execFileSync(process.execPath,[fileURLToPath(new URL('./address-source/ops/maps/thai-worker/build-standalone.mjs',import.meta.url)),output],{stdio:'inherit'});
execFileSync(process.execPath,['--check',output],{stdio:'inherit'});
const bytes=readFileSync(output);
console.log('Exact tested collection address Worker generated; bytes='+bytes.length+' sha256='+createHash('sha256').update(bytes).digest('hex'));
