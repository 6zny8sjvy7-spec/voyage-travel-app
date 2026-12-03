import test from 'node:test';
import assert from 'node:assert/strict';
import {destinationAddress,matchAddressIndex,localQueryTerms,matchLocalAddressIndex,lookupAddressIndex,civicShardPaths,explicitVenueNames,matchVenueLayer,matchPremiseLayer,matchOfflineStreetAliases,matchNestedRetailVenue} from './thai-worker/address-evidence.mjs';
const url=new URL('https://maps.google.com/?ftid=0x1:0x499602d2&q='+encodeURIComponent('Example Café 267 ถ. เจริญกรุง แขวงบ้านบาตร กรุงเทพมหานคร 10100'));
const t=destinationAddress(url,'TH');
const row={id:'open-test',country:'TH',postal:'10100',name:'Example Café',names:['Example Café'],address:'267 ถ. เจริญกรุง',source:'Overture Places',licenses:[['Meta','CDLA-Permissive-2.0']],lat:13.750123456,lon:100.520123456,level:'place',confidence:0.95};
test('original redirect address, exact independent name/house/street/postcode match',()=>{
 assert.equal(t.identity,'cid:1234567890');const v=matchAddressIndex(t,'Example Café',[row]);
 assert.equal(v.status,'verified-independent-address');assert.equal(v.place.matchEvidence,'name-civic-postal');assert.equal(v.place.lat,row.lat);
 assert.equal(destinationAddress(url,'JP'),null);
 for(const patch of [{postal:'10330'},{address:'67 ถ. เจริญกรุง'},{address:'267 ถนนอื่น'},{name:'Other',names:['Other']},{closed:true},{source:'Google Maps'}]){
  assert.equal(matchAddressIndex(t,'Example Café',[{...row,...patch}]).status,'no-address-match');
 }
 assert.equal(matchAddressIndex(t,'Example Café',[row,{...row,id:'ambiguous'}]).status,'identity-conflict');
});
test('explicit mall fallback, no name-only café or wrong mall branch',()=>{
 const mallTarget=destinationAddress(new URL('https://maps.google.com/?ftid=0x1:0x499602d2&q='+encodeURIComponent('Example Store - Example Mall, Bangkok 10100')),'TH');
 const mall={...row,id:'mall',name:'Example Mall',names:['Example Mall'],level:'mall',address:'Mall',confidence:0.9};
 assert.equal(matchAddressIndex(mallTarget,'Example Store',[mall]).place.matchEvidence,'named-mall-postal');
 assert.equal(matchAddressIndex(mallTarget,'Example Store',[{...mall,name:'Example Mall West',names:['Example Mall West']}]).status,'no-address-match');
 assert.equal(matchAddressIndex(mallTarget,'Example Store',[{...mall,level:'place'}]).status,'no-address-match');
});

test('split house number and spaced street aliases retain exact civic match',()=>{
 const target=destinationAddress(new URL('https://maps.google.com/?ftid=0x1:0x499602d2&q='+encodeURIComponent('503 Example Kitchen, 505 Sam Sen Rd, Dusit, Bangkok 10300')),'TH');
 const place={...row,name:'Example Kitchen',names:['Example Kitchen'],postal:'10300',address:'503-505 Samsen Road'};
 assert.equal(matchAddressIndex(target,'Example Kitchen',[place]).status,'verified-independent-address');
 assert.equal(matchAddressIndex({...target,title:target.title.replace('505','1505')},'Example Kitchen',[place]).status,'no-address-match');
 assert.equal(matchAddressIndex(target,'Example Kitchen',[{...place,address:'503-505 Dinso Road'}]).status,'no-address-match');
 assert.equal(matchAddressIndex(target,'Example Kitchen',[{...place,address:'503-506 Samsen Road'}]).status,'no-address-match');
});

test('local language spelling differences require same street, compound house number, postcode and unique open record',async()=>{
 const target=destinationAddress(new URL('https://maps.google.com/?ftid=0x1:0x499602d2&q='+encodeURIComponent('503 Example Kitchen @Samsen, 505 Sam Sen Rd, Dusit, Bangkok 10300')),'TH');
 const native={...row,name:'ครัวทดสอบอัปษร',names:['ครัวทดสอบอัปษร'],postal:'10300',address:'503-505 ซอยสามเสน 9 อาคาร ตรงข้ามหอสมุดแห่งชาติ ถนนสามเสน'};
 assert.deepEqual(localQueryTerms(target),{name:'Example Kitchen',street:'Sam Sen Road'});
 const localName='ครัวทดสอบอัปสร',localRoad='ถนนสามเสน';
 assert.equal(matchLocalAddressIndex(target,[native],localName,localRoad).place.lat,native.lat);
 for(const patch of [{postal:'10100'},{address:'503-505 ถนนดินสอ'},{address:'503-506 ถนนสามเสน'},{name:'ครัวอื่น',names:['ครัวอื่น']}]){
  assert.equal(matchLocalAddressIndex(target,[{...native,...patch}],localName,localRoad).status,'no-address-match');
 }
 assert.equal(matchLocalAddressIndex(target,[native,{...native,id:'other'}],localName,localRoad).status,'identity-conflict');
 const env={OPEN_PLACE_INDEX:{fetch:async()=>Response.json([native])}};
 const v=await lookupAddressIndex(env,target,'Example Kitchen',async({names})=>[names[0]==='Example Kitchen'?localName:localRoad]);
 assert.equal(v.place.matchEvidence,'local-name-civic-postal');
});

test('civic static shard lookup returns the same independent point without loading a whole postcode',async()=>{
 const target=destinationAddress(new URL('https://maps.google.com/?ftid=0x1:0x499602d2&q='+encodeURIComponent('503 Example Kitchen, 505 Sam Sen Rd, Bangkok 10300')),'TH');
 const place={...row,name:'Example Kitchen',names:['Example Kitchen'],postal:'10300',address:'503-505 Samsen Road'};
 const paths=civicShardPaths(target);
 assert.ok(paths.includes('/TH/10300/n23.json'));assert.ok(paths.includes('/TH/10300/n25.json'));assert.ok(paths.includes('/TH/10300/mall.json'));
 const calls=[];const env={OPEN_INDEX_LAYOUT:'civic-v1',OPEN_PLACE_INDEX:{fetch:async u=>{const p=new URL(u).pathname;calls.push(p);return p.endsWith('/n23.json')?Response.json([place]):new Response(null,{status:404})}}};
 const result=await lookupAddressIndex(env,target,'Example Kitchen');
 assert.equal(result.place.lat,place.lat);assert.deepEqual(calls,paths);
 assert.deepEqual(civicShardPaths({...target,postal:'../x'}),[]);
 assert.equal((await lookupAddressIndex({...env,OPEN_PLACE_INDEX:{fetch:async()=>new Response(null,{status:503})}},target,'Example Kitchen')).status,'provider-unavailable');
});

test('street parser accepts public compact civic addresses and rejects unknown formats',()=>{
 const target=title=>destinationAddress(new URL('https://maps.google.com/?ftid=0x1:0x499602d2&q='+encodeURIComponent(title)),'TH');
 assert.deepEqual(localQueryTerms(target('Example Café, 73 Suwan Mani 23 Alley, Bangkok 10310')),{name:'Example Café',street:'Suwan Mani 23 Alley'});
 assert.deepEqual(localQueryTerms(target('示例餐廳649 Banthat Thong Rd, Bangkok 10330')),{name:'示例餐廳',street:'Banthat Thong Road'});
 assert.deepEqual(localQueryTerms(target('บ้านตัวอย่าง 60 ซอย เชื้อเพลิง 2 แขวงทุ่งมหาเมฆ เขตสาทร กรุงเทพมหานคร 10120')),{name:'บ้านตัวอย่าง',street:'ซอย เชื้อเพลิง 2'});
 assert.equal(localQueryTerms(target('Example Bangkok 10300')),null);
 const t=target('Example Café, 73 Suwan Mani 23 Alley, Bangkok 10310');
 const native={...row,postal:'10310',name:'ตามใจคาเฟ่',names:['ตามใจคาเฟ่'],address:'73 ซอย สุวรรณมณี 23'};
 assert.equal(matchLocalAddressIndex(t,[native],'ตามใจคาเฟ่','ซอย สุวรรณมณี 23').status,'verified-independent-address');
 assert.equal(matchLocalAddressIndex(t,[{...native,address:'73 ซอย สุวรรณมณี 24'}],'ตามใจคาเฟ่','ซอย สุวรรณมณี 23').status,'no-address-match');
});

test('reverse street translation preserves precise civic identity and rejects a different alley',async()=>{
 const target=destinationAddress(new URL('https://maps.google.com/?ftid=0x1:0x499602d2&q='+encodeURIComponent('บ้านตัวอย่าง 60 ซอย เชื้อเพลิง 2 แขวงทุ่งมหาเมฆ เขตสาทร กรุงเทพมหานคร 10120')),'TH');
 const entry={...row,postal:'10120',name:'Example Kitchen',names:['Example Kitchen'],address:'60 Chuea Phloeng 2 Alley'};
 const env={OPEN_PLACE_INDEX:{fetch:async()=>Response.json([entry])}};
 const translate=async({names})=>[names[0]==='Chuea Phloeng 2 Alley'?'ซอยเชื้อเพลิง 2':names[0]];
 assert.equal((await lookupAddressIndex(env,target,'Example Kitchen',translate)).place.matchEvidence,'reverse-street-civic-postal');
 const other={...env,OPEN_PLACE_INDEX:{fetch:async()=>Response.json([{...entry,address:'60 Chuea Phloeng 3 Alley'}])}};
 assert.equal((await lookupAddressIndex(other,target,'Example Kitchen',async({names})=>[names[0].includes('3 Alley')?'ซอยเชื้อเพลิง 3':names[0]])).status,'no-address-match');
});

test('independent retail polygon allows explicitly named mall, never an arbitrary museum or different postcode',async()=>{
 const target=destinationAddress(new URL('https://maps.google.com/?ftid=0x1:0x499602d2&q='+encodeURIComponent('Example Store, Standard Products - Example Mall, Wireless Rd, Bangkok 10330')),'TH');
 const mall={...row,id:'osm:way:123',source:'OpenStreetMap',licenses:[['OpenStreetMap contributors','ODbL-1.0']],name:'Example Mall',names:['Example Mall'],level:'mall',postal:'10330',venueEvidence:'osm-retail-area'};
 assert.deepEqual(explicitVenueNames(target),['Example Mall']);
 assert.equal(matchVenueLayer(target,[mall]).place.matchEvidence,'explicit-named-open-retail-area');
 for(const patch of [{postal:'10300'},{name:'Example Mall West',names:['Example Mall West']},{level:'place'},{venueEvidence:'unverified'}])assert.equal(matchVenueLayer(target,[{...mall,...patch}]).status,'no-address-match');
 assert.equal(matchVenueLayer(target,[mall,{...mall,id:'osm:way:124'}]).status,'identity-conflict');
 const env={OPEN_INDEX_VENUES:'1',OPEN_PLACE_INDEX:{fetch:async u=>new URL(u).pathname.endsWith('/venues.json')?Response.json([mall]):Response.json([])}};
 assert.equal((await lookupAddressIndex(env,target,'Example Store')).place.lat,mall.lat);
});

test('building fallback matches exact explicit address and labels building precision',async()=>{
 const target=destinationAddress(new URL('https://maps.google.com/?ftid=0x1:0x499602d2&q='+encodeURIComponent('示例餐廳649 Banthat Thong Rd, Bangkok 10330')),'TH');
 const building={...row,id:'osm:way:123',source:'OpenStreetMap',licenses:[['OpenStreetMap contributors','ODbL-1.0']],level:'building',postal:'10330',houseNumber:'649',streetName:'Banthat Thong Road',premiseEvidence:'osm-exact-building-address'};
 const v=await matchPremiseLayer(target,[building]);
 assert.equal(v.place.level,'building');assert.equal(v.place.lat,building.lat);
 assert.equal((await matchPremiseLayer(target,[{...building,houseNumber:'650'}])).status,'no-address-match');
 assert.equal((await matchPremiseLayer(target,[{...building,streetName:'Different Road'}])).status,'no-address-match');
 assert.equal((await matchPremiseLayer(target,[{...building,level:'place'}])).status,'no-address-match');
 assert.equal((await matchPremiseLayer(target,[building,{...building,id:'osm:way:124'}])).status,'identity-conflict');
});

test('a store address can map to a retail complex only at the exact civic address',()=>{
 const target=destinationAddress(new URL('https://maps.google.com/?ftid=0x1:0x499602d2&q='+encodeURIComponent('Example Cosmetics, 111 Ratchadamri Rd, Bangkok 10330')),'TH');
 const mall={...row,id:'osm:way:123',source:'OpenStreetMap',licenses:[['OpenStreetMap contributors','ODbL-1.0']],name:'Example Retail Center',names:['Example Retail Center'],level:'mall',postal:'10330',address:'111 Ratchadamri Road',venueEvidence:'osm-retail-area'};
 assert.equal(matchVenueLayer(target,[mall]).place.matchEvidence,'exact-address-open-retail-area');
 for(const patch of [{address:'112 Ratchadamri Road'},{address:'111 Different Road'},{postal:'10300'},{level:'building'}])assert.equal(matchVenueLayer(target,[{...mall,...patch}]).status,'no-address-match');
 assert.equal(matchVenueLayer({...target,title:target.title.replace('Example Cosmetics','Example Cosmetics - Different Mall')},[mall]).status,'no-address-match');
});

test('independent named OSM business survives a missing Overture record and does not depend on translation',async()=>{
 const target=destinationAddress(new URL('https://maps.google.com/?ftid=0x1:0x499602d2&q='+encodeURIComponent('Example Café, 73 Sam Sen Rd, Bangkok 10330')),'TH');
 const place={...row,id:'osm:node:123',source:'OpenStreetMap',licenses:[['OpenStreetMap contributors','ODbL-1.0']],name:'Example Café',names:['Example Café'],postal:'10330',address:'73 Sam Sen Road',level:'place',poiEvidence:'osm-named-business-address'};
 const env={OPEN_INDEX_LAYOUT:'civic-v1',OPEN_INDEX_OSM_POIS:'1',OPEN_PLACE_INDEX:{fetch:async u=>new URL(u).pathname.endsWith('/o09.json')?Response.json([place]):new Response(null,{status:404})}};
 const result=await lookupAddressIndex(env,target,'Example Café',async()=>{throw Error('offline translation')});
 assert.equal(result.place.id,place.id);assert.equal(result.place.lat,place.lat);
 const wrong={...env,OPEN_PLACE_INDEX:{fetch:async u=>new URL(u).pathname.endsWith('/o09.json')?Response.json([{...place,address:'74 Sam Sen Road'}]):new Response(null,{status:404})}};
 assert.equal((await lookupAddressIndex(wrong,target,'Example Café',async()=>{throw Error('offline translation')})).status,'no-address-match');
});
test('mall fallback is not blocked by unavailable translation',async()=>{
 const target=destinationAddress(new URL('https://maps.google.com/?ftid=0x1:0x499602d2&q='+encodeURIComponent('Example Cosmetics, 111 Ratchadamri Rd, Bangkok 10330')),'TH');
 const mall={...row,id:'osm:way:123',source:'OpenStreetMap',licenses:[['OpenStreetMap contributors','ODbL-1.0']],name:'Example Retail Center',names:['Example Retail Center'],level:'mall',postal:'10330',address:'111 Ratchadamri Road',venueEvidence:'osm-retail-area'};
 const env={OPEN_INDEX_LAYOUT:'civic-v1',OPEN_INDEX_VENUES:'1',OPEN_PLACE_INDEX:{fetch:async u=>new URL(u).pathname.endsWith('/venues.json')?Response.json([mall]):new Response(null,{status:404})}};
 assert.equal((await lookupAddressIndex(env,target,'Example Cosmetics',async()=>{throw Error('offline translation')})).place.level,'mall');
});

test('offline public street alias finds the same civic place without online translation and rejects wrong lane or branch',async()=>{
 const target=destinationAddress(new URL('https://maps.google.com/?ftid=0x1:0x499602d2&q='+encodeURIComponent('บ้านตัวอย่าง 60 ซอย เชื้อเพลิง 2 แขวงทุ่งมหาเมฆ เขตสาทร กรุงเทพมหานคร 10120')),'TH');
 const place={...row,postal:'10120',name:'Example Kitchen',names:['Example Kitchen'],address:'60 Chuea Phloeng 2 Alley'};
 const aliases={'เชื้อเพลิง2':['chueaphloeng2'],'chueaphloeng2':['เชื้อเพลิง2']};
 assert.equal(matchOfflineStreetAliases(target,'Example Kitchen',[place],aliases).place.lat,place.lat);
 const roots={'เชื้อเพลิง':['chueaphloeng'],'chueaphloeng':['เชื้อเพลิง']};
 assert.equal(matchOfflineStreetAliases(target,'Example Kitchen',[place],roots).place.lat,place.lat);
 assert.equal(matchOfflineStreetAliases(target,'Example Kitchen',[{...place,address:'60 Chuea Phloeng 3 Alley'}],roots).status,'no-address-match');
 for(const patch of [{address:'60 Chuea Phloeng 3 Alley'},{address:'61 Chuea Phloeng 2 Alley'},{postal:'10330'},{name:'Different',names:['Different']}])assert.equal(matchOfflineStreetAliases(target,'Example Kitchen',[{...place,...patch}],aliases).status,'no-address-match');
 assert.equal(matchOfflineStreetAliases(target,'Example Kitchen',[place,{...place,id:'duplicate'}],aliases).status,'identity-conflict');
 const env={OPEN_INDEX_ALIASES:'1',OPEN_PLACE_INDEX:{fetch:async u=>new URL(u).pathname.endsWith('street-aliases.json')?Response.json(aliases):Response.json([place])}};
 assert.equal((await lookupAddressIndex(env,target,'Example Kitchen',async()=>{throw Error('no translation')})).place.matchEvidence,'offline-street-alias-civic-postal');
});
test('independent retail subvenue within explicit complex is accepted as mall only, never an unrelated site',async()=>{
 const target=destinationAddress(new URL('https://maps.google.com/?ftid=0x1:0x499602d2&q='+encodeURIComponent('Example Store - Example Complex, Bangkok 10330')),'TH');
 const mall={...row,postal:'10330',name:'Retail Wing at Example Complex',names:['Retail Wing at Example Complex'],level:'mall',confidence:0.9};
 assert.equal(matchNestedRetailVenue(target,[mall]).place.venueName,'Example Complex');
 assert.equal(matchNestedRetailVenue(target,[mall]).place.level,'mall');
 for(const patch of [{name:'Construction Site at Example Complex',names:['Construction Site at Example Complex']},{name:'Retail Wing at Other Complex',names:['Retail Wing at Other Complex']},{level:'place'},{postal:'10100'}])assert.equal(matchNestedRetailVenue(target,[{...mall,...patch}]).status,'no-address-match');
 assert.equal(matchNestedRetailVenue(target,[mall,{...mall,id:'ambiguous'}]).status,'identity-conflict');
});
