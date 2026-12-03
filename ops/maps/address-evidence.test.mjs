import test from 'node:test';
import assert from 'node:assert/strict';
import {destinationAddress,matchAddressIndex,localQueryTerms,matchLocalAddressIndex,lookupAddressIndex} from './thai-worker/address-evidence.mjs';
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
