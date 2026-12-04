import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {webcrypto,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
class Node {
  constructor(tag,text=''){this.tag=tag;this.textContent=text;this.children=[];this.dataset={};this.attrs={};this.hidden=false;this.className='';}
  append(...nodes){for(const n of nodes){n.parent=this;this.children.push(n);}}
  after(n){n.parent=this.parent;this.parent.children.splice(this.parent.children.indexOf(this)+1,0,n);}
  setAttribute(k,v){this.attrs[k]=v;}
  querySelector(s){return this.all(s)[0]||null;}
  all(s){const is=n=>s.startsWith('.')?n.className.split(/\s+/).includes(s.slice(1)):n.tag===s;return this.children.flatMap(n=>[...(is(n)?[n]:[]),...n.all(s)]);}
  text(){return [this.textContent,...this.children.map(n=>n.text())].join('\n');}
}
const E=(tag,a={},children=[])=>{const n=new Node(tag,a.text||'');n.className=a.class||'';for(const [k,v] of Object.entries(a))n.setAttribute(k,v);n.append(...children);return n;};
const button=(label)=>E('button',{text:label});
const mapSource=read('../../v2-review-20261112/voyage-collection-map.js');
const exact='https://www.google.com/maps/search/?api=1&query=13.750123456%2C100.520123456';
const old='https://maps.app.goo.gl/qaWrong';
const resolvedShort='https://maps.app.goo.gl/qaExplicitRedirect';
const point={status:'located',place:{lat:13.750123456,lon:100.520123456}};
const tick=()=>new Promise(r=>setImmediate(r));
function harness(store=new Map()){
 let currentTime=1;
 const pending=[];
 let current;
 const ctx={crypto:webcrypto,TextEncoder,Uint8Array,URL,AbortSignal,Date:{now:()=>currentTime,parse:Date.parse},JSON,Map,Set,Number,Object,Array,Math,String,Promise,console,setTimeout, navigator:{onLine:true},localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)}, document:{addEventListener:()=>{},querySelector:()=>null,baseURI:'https://example.test/',head:new Node('head'),createElement:t=>new Node(t)},window:{VoyageLocation:{endpoint:'/qa/locate'},VoyageUI:{current:()=>current},addEventListener:()=>{}}, fetch:(_url,opts)=>new Promise(resolve=>pending.push({url:JSON.parse(opts.body).url,respond:data=>resolve({json:async()=>data})}))};
 vm.createContext(ctx);
 const cutoff=mapSource.indexOf('  function makePanel(');assert.ok(cutoff>0);
 vm.runInContext(mapSource.slice(0,cutoff)+'\n globalThis.qa={schedule,geo,renderLocationBadge,statusLabel,resumePending,scannedTrips,recoverTripPins,loadRecovery,groupLocatedRows,knownMetadata,displayRegion,addressRegion,noteParts};\n})();',ctx);
 return {qa:ctx.qa,pending,store,window:ctx.window,offline:()=>{ctx.navigator.onLine=false;},setCurrent:t=>{current=t;},advance:ms=>{currentTime+=ms;}};
}
test('actual frontend queue and badge: editing clears prior warning, late old reply cannot replace new point, share links remain neutral',async()=>{
 const {qa,pending,setCurrent}=harness(),trip={id:'qa',countryCode:'TH'},item={id:'food-1',name:'Synthetic',url:old,notes:'one\ntwo'};
 trip.foodWishlist=[item];setCurrent(trip);
 const row=new Node('div'),main=E('div',{class:'v1-item-main'},[E('strong',{text:item.name})]);row.append(main);
 const redraw=()=>qa.renderLocationBadge(row,item,qa.geo(trip,item),null,()=>{});
 const badge=()=>row.querySelector('.voyage-location-badge'),reason=()=>row.querySelector('.voyage-location-reason');
 qa.schedule(trip,item);await tick();assert.equal(pending.length,1);pending[0].respond({status:'unknown',reason:'verification'});await tick();redraw();
 assert.equal(badge().textContent,'待重新定位 ⓘ');assert.equal(reason().hidden,true);badge().onclick({stopPropagation(){}});assert.equal(reason().hidden,false);
 item.url=resolvedShort;qa.schedule(trip,item);redraw();assert.equal(badge().textContent,'定位中…');assert.equal(reason().hidden,true);assert.equal(reason().textContent,'');
 await tick();pending[1].respond(point);await tick();redraw();assert.equal(badge().textContent,'已定位');assert.equal(reason().hidden,true);assert.equal(qa.geo(trip,item).place.lat,point.place.lat);
 item.url=old;qa.schedule(trip,item);await tick();assert.equal(pending.length,3);item.url=resolvedShort;qa.schedule(trip,item);pending[2].respond({status:'unknown',reason:'verification'});await tick();redraw();assert.equal(badge().textContent,'已定位');
 item.url='https://www.instagram.com/p/synthetic/';qa.schedule(trip,item);redraw();assert.equal(badge().textContent,'分享連結 · 未釘選');assert.equal(badge().dataset.tone,'neutral');assert.equal(pending.length,3);assert.equal(reason().hidden,true);
 assert.equal(item.id,'food-1');assert.equal(item.notes,'one\ntwo');
});
test('actual root food renderer: separate original link, category, price, address, full notes and existing action buttons',()=>{
 const root=read('../../index.html');const pages={};const url='https://www.instagram.com/p/synthetic/';const item={id:'qa',name:'QA Food',kind:'restaurant',address:'QA Address',region:'QA Region',cost:80,notes:'first\nsecond',url};
 const t={foodWishlist:[item],days:[[]],currency:'THB'};const ctx={pages,E,button,current:()=>t,D:{money:v=>'THB '+v},URL};
 vm.runInNewContext(root.slice(root.indexOf('pages.foods=box=>'),root.indexOf('const originalWishlist=',root.indexOf('pages.foods=box=>'))),ctx);
 const box=new Node('div');pages.foods(box);const grid=box.querySelector('.voyage-food-grid'),card=grid.querySelector('.v3-food-row');
 assert.equal(card.querySelector('.voyage-collection-kind').textContent,'餐廳');assert.match(card.text(),/區域：QA Region/);assert.match(card.text(),/地址：QA Address/);assert.match(card.text(),/預估金額：THB 80/);
 assert.equal(card.querySelector('.voyage-food-notes').querySelector('p').textContent,item.notes);assert.equal(card.querySelector('.voyage-original-link').querySelector('a').attrs.href,url);assert.equal(card.querySelector('.voyage-original-link').querySelector('a').textContent,url);
 assert.deepEqual(card.all('button').map(b=>b.textContent),['編輯','📅 安排到行程','✓ 已吃過','移除收藏']);
});
test('actual ideas renderer: original metadata and link, complete notes, scheduled state and actions',()=>{
 const source=read('../../v2-review-20261112/voyage-ideas-v1.js'),item={id:'qa',name:'QA Shop',kind:'shopping',region:'QA Region',address:'QA Address',mall:'QA Mall',floor:'2F',unit:'A1',notes:'one\ntwo',url:exact};const t={city:'QA',ideaPlaces:[item]};
 const ctx={E,button,current:()=>t,list:()=>t.ideaPlaces,safeUrl:v=>v,sourceName:()=> 'Google Maps',scheduledCount:()=>1,pages:{}};
 vm.runInNewContext(source.slice(source.indexOf('function renderIdeas('),source.indexOf('function placeEntry(')),ctx);
 const box=new Node('div');ctx.pages.ideas(box);const card=box.querySelector('.ideas-card');assert.match(card.text(),/商場：QA Mall/);assert.match(card.text(),/樓層：2F/);assert.match(card.text(),/櫃位：A1/);assert.equal(card.querySelector('.ideas-note').querySelector('p').textContent,item.notes);assert.equal(card.querySelector('a').textContent,exact);assert.match(card.text(),/已安排到行程 1 次/);assert.deepEqual(card.all('button').map(b=>b.textContent),['📅 加入每日行程','編輯','刪除收藏']);
});

test('an edit runs immediately even while both initial location slots are busy',async()=>{
 const {qa,pending,setCurrent}=harness(),trip={id:'qa',countryCode:'TH',foodWishlist:[1,2,3].map(id=>({id:String(id),name:'Test',url:'https://maps.app.goo.gl/test'+id}))};
 setCurrent(trip);
 for(const item of trip.foodWishlist)qa.schedule(trip,item);
 qa.scannedTrips.add(trip);
 await tick();assert.equal(pending.length,2);
 trip.foodWishlist[2].url=resolvedShort;
 qa.schedule(trip,trip.foodWishlist[2]);
 await tick();assert.equal(pending[2].url,resolvedShort);
 pending[2].respond(point);
 await tick();
 assert.equal(qa.geo(trip,trip.foodWishlist[2]).status,'located');
});

test('background status keeps polling while open and terminal status does not poll again',async()=>{
 const {qa,pending,setCurrent,advance}=harness(),item={id:'retry',name:'Test',url:old},trip={id:'qa',countryCode:'TH',foodWishlist:[item]};
 setCurrent(trip);qa.schedule(trip,item);
 for(let i=0;i<5;i++){
  await tick();
  pending[i].respond({status:'pending',reason:'background-check',final:false,retryAfterMs:1000});
  await tick();
  advance(1000);qa.resumePending();
 }
 await tick();assert.equal(pending.length,6);
 pending[5].respond({status:'unknown',reason:'verification',final:true});
 await tick();
 advance(86400000);qa.resumePending();
 await tick();assert.equal(pending.length,6);
});


test('switching trips during queued requests never strands a loading entry',async()=>{
 const {qa,pending,setCurrent}=harness(),a={id:'a',countryCode:'TH',foodWishlist:[1,2,3].map(id=>({id:String(id),name:'Test',url:'https://maps.app.goo.gl/test'+id}))},b={id:'b',countryCode:'TH',foodWishlist:[]};
 setCurrent(a);for(const item of a.foodWishlist)qa.schedule(a,item);await tick();assert.equal(pending.length,2);
 setCurrent(b);pending[0].respond(point);pending[1].respond(point);await tick();
 setCurrent(a);qa.schedule(a,a.foodWishlist[2]);await tick();assert.equal(pending.length,3);assert.equal(pending[2].url,a.foodWishlist[2].url);pending[2].respond(point);await tick();assert.equal(qa.geo(a,a.foodWishlist[2]).status,'located');
});
test('expired authentication can recover without changing the saved collection URL',async()=>{
 const {qa,pending,setCurrent,advance}=harness(),item={id:'auth',name:'Test',url:old},trip={id:'qa',countryCode:'TH',foodWishlist:[item]};
 setCurrent(trip);qa.schedule(trip,item);await tick();pending[0].respond({status:'pending',reason:'authentication-required',retryable:false,final:true});await tick();advance(30000);qa.resumePending();await tick();assert.equal(pending.length,2);pending[1].respond(point);await tick();assert.equal(qa.geo(trip,item).status,'located');assert.equal(item.url,old);
});

test('actual frontend: original pin renders immediately and never moves after a background Thai match, reload or name edit',async()=>{
 const store=new Map(),h=harness(store),{qa,pending,setCurrent,advance}=h;
 const item={id:'match1',name:'Fixture Restaurant',url:resolvedShort,notes:'original note'},trip={id:'qa',countryCode:'TH',foodWishlist:[item]};setCurrent(trip);
 const initial={status:'located',final:true,enrichmentPending:true,enrichmentUntil:45001,place:{id:'url-point',lat:13.750123456,lon:100.520123456,source:'收藏網址座標',coordinateOrigin:'bookmark-url-point',bookmarkOrigin:'submitted-url'}};
 const match={...initial,enrichmentPending:false,matchedFor:'fixture restaurant',matchedPlace:{id:'node/123',lat:13.75015,lon:100.52017,source:'OpenStreetMap',licenses:[['OpenStreetMap contributors','ODbL-1.0']],positionPrecision:'內建地圖同名位置'}};
 qa.schedule(trip,item);await tick();pending[0].respond(initial);await tick();assert.equal(qa.geo(trip,item).place.lat,initial.place.lat);
 advance(3000);qa.resumePending();await tick();assert.equal(pending.length,2);pending[1].respond(match);await tick();assert.equal(qa.geo(trip,item).place.lat,initial.place.lat);
 assert.equal(JSON.parse([...store.values()][0]).place.lat,initial.place.lat);assert.equal(qa.geo(trip,item).place.lon,initial.place.lon);assert.equal(qa.geo(trip,item).matchedPlace.lat,match.matchedPlace.lat);assert.equal(item.notes,'original note');assert.equal(item.url,resolvedShort);
 const cold=harness(store);cold.setCurrent(trip);cold.qa.schedule(trip,item);await tick();assert.equal(cold.qa.geo(trip,item).place.lat,initial.place.lat);assert.equal(cold.pending.length,0);
 item.name='Another Restaurant';cold.qa.schedule(trip,item);assert.equal(cold.qa.geo(trip,item).place.lat,initial.place.lat);
 advance(50000);qa.resumePending();await tick();assert.equal(pending.length,2);
});
test('actual frontend: match refresh failure cannot erase or replace saved original coordinate',async()=>{
 const {qa,pending,setCurrent,advance}=harness(),item={id:'match2',name:'Fixture',url:resolvedShort},trip={id:'qa',countryCode:'TH',foodWishlist:[item]};setCurrent(trip);
 const initial={status:'located',enrichmentPending:true,enrichmentUntil:45001,place:{id:'url-point',lat:13.750123456,lon:100.520123456,source:'收藏網址座標',coordinateOrigin:'bookmark-url-point',bookmarkOrigin:'submitted-url'}};
 qa.schedule(trip,item);await tick();pending[0].respond(initial);await tick();advance(3000);qa.resumePending();await tick();pending[1].respond({status:'pending',reason:'provider-unavailable'});await tick();assert.equal(qa.geo(trip,item).place.lat,initial.place.lat);
 advance(3000);qa.resumePending();await tick();pending[2].respond({...initial,place:{...initial.place,lat:0}});await tick();assert.equal(qa.geo(trip,item).place.lat,initial.place.lat);
});

test('private exact-url recovery: shared mall cards, late Worker verification and reload retain verified coordinates',async()=>{
 const h=harness(),{qa,pending,setCurrent,store}=h;
 const url='https://maps.app.goo.gl/syntheticMall';
 const items=[{id:'A',name:'Shop A',url:url+'?g_st=ic',notes:'keep A'},{id:'B',name:'Shop B',url:url+'?g_st=ic',notes:'keep B'}];
 const trip={id:'qa',cloudId:'qa-private',countryCode:'TH',foodWishlist:[],ideaPlaces:items,days:[]};
 setCurrent(trip);for(const item of items)qa.schedule(trip,item);await tick();assert.equal(pending.length,2);
 const value={status:'located',final:true,recoveredFrom:'v83-20261130',place:{id:'cid:123',lat:13.750123456,lon:100.520123456,level:'mall',source:'收藏網址座標',coordinateOrigin:'bookmark-url-point',bookmarkOrigin:'prior-verified-same-identity'}};
 const rows=[{url_hash:createHash('sha256').update(url).digest('hex'),result:value}];
 h.window.VoyageVerifiedBookmarkRecovery=async(id,country)=>{assert.equal(id,trip.cloudId);assert.equal(country,'TH');return rows;};
 await qa.loadRecovery(trip);for(const item of items)assert.equal(qa.geo(trip,item).place.lat,value.place.lat);
 for(const req of pending)req.respond({status:'pending',reason:'verification',retryable:true,final:false});await tick();
 for(const item of items)assert.equal(qa.geo(trip,item).place.lat,value.place.lat);assert.equal(items[0].notes,'keep A');
 const cold=harness(store);cold.setCurrent(trip);for(const item of items)cold.qa.schedule(trip,item);await tick();assert.equal(cold.pending.length,0);assert.equal(cold.qa.geo(trip,items[1]).place.lon,value.place.lon);
 items[0].url='https://maps.app.goo.gl/newUnverified';cold.qa.schedule(trip,items[0]);await cold.qa.recoverTripPins(trip,rows);await tick();assert.equal(cold.qa.geo(trip,items[0]).status,'loading');assert.equal(cold.pending.length,1);
});
test('recovery cannot override existing successful point or match another trip',async()=>{
 const h=harness(),{qa,pending,setCurrent}=h;const url='https://maps.app.goo.gl/syntheticFood',item={id:'A',name:'Food',url};const trip={cloudId:'qa-one',countryCode:'TH',foodWishlist:[item]};setCurrent(trip);qa.schedule(trip,item);await tick();pending[0].respond(point);await tick();
 const rows=[{url_hash:createHash('sha256').update(url).digest('hex'),result:{status:'located',recoveredFrom:'v83-20261130',place:{id:'cid:123',lat:14,lon:101,source:'收藏網址座標',coordinateOrigin:'bookmark-url-point',bookmarkOrigin:'prior-verified-redirect'}}}];
 assert.equal(await qa.recoverTripPins(trip,rows),0);assert.equal(qa.geo(trip,item).place.lat,point.place.lat);setCurrent({...trip,cloudId:'qa-two'});assert.equal(await qa.recoverTripPins(trip,rows),0);
});

test('same verified mall across mixed provenance and exact coincident points stay independently selectable',()=>{
 const {qa}=harness(),row=(id,lat,lon,level,destinationIdentity)=>({item:{id},value:{place:{lat,lon,level,destinationIdentity}}});
 const rows=[row('A',13.75,100.52,'mall','mall:one'),row('B',13.75,100.52,'coordinate','mall:one'),row('C',13.75,100.52,'coordinate','unknown'),row('D',13.7501,100.52,'coordinate','mall:one'),row('E',14.49,100.72,'coordinate','other')];
 assert.equal(JSON.stringify(qa.groupLocatedRows(rows,false).map(g=>g.map(x=>x.item.id))),JSON.stringify([['A','B','C','D'],['E']]));
 assert.equal(JSON.stringify(qa.groupLocatedRows(rows,true).map(g=>g.map(x=>x.item.id))),JSON.stringify([['A','B','C'],['D'],['E']]));
 assert.equal(qa.knownMetadata('尚未取得',''), '');assert.equal(qa.knownMetadata('未知',' Bangkok '),'Bangkok');
});

test('verified public reference accepts exact matching identity, preserves earlier recovery and rejects mismatches',async()=>{
 const {qa,setCurrent}=harness(),url='https://maps.app.goo.gl/publicReferenceQA',item={id:'new-reference',name:'Synthetic new reference',url},trip={cloudId:'reference-trip',countryCode:'TH',ideaPlaces:[item],foodWishlist:[],days:[]};setCurrent(trip);
 const point={status:'located',final:true,recoveredFrom:'verified-public-reference-v1',place:{id:'cid:123',destinationIdentity:'cid:123',lat:13.750123456,lon:100.520123456,source:'收藏網址座標',coordinateOrigin:'bookmark-url-point',bookmarkOrigin:'prior-verified-same-identity'},reference:{identity:'cid:123',publisherUrl:'https://example.org/place',verifiedAt:'2026-12-02T05:21:00Z'}};
 const hash=createHash('sha256').update(url).digest('hex');
 assert.equal(await qa.recoverTripPins(trip,[{url_hash:hash,result:{...point,reference:{...point.reference,identity:'cid:999'}}}]),0);
 assert.equal(await qa.recoverTripPins(trip,[{url_hash:hash,result:point}]),1);
 assert.equal(qa.geo(trip,item).place.lat,point.place.lat);
 assert.equal(qa.geo(trip,item).place.lon,point.place.lon);
 assert.equal(item.url,url);
});

test('explicit submitted destination renders immediately on device with zero network requests, including offline reload and name edit',()=>{
 const h=harness(),item={id:'local',name:'Original',url:exact,notes:'keep'},trip={id:'qa',countryCode:'TH',foodWishlist:[item]};h.setCurrent(trip);h.offline();
 h.qa.schedule(trip,item);assert.equal(h.qa.geo(trip,item).status,'located');assert.equal(h.qa.geo(trip,item).place.lat,13.750123456);assert.equal(h.qa.geo(trip,item).place.lon,100.520123456);assert.equal(h.pending.length,0);
 const cold=harness(h.store);cold.setCurrent(trip);cold.offline();item.name='Changed';cold.qa.schedule(trip,item);assert.equal(cold.qa.geo(trip,item).place.lon,100.520123456);assert.equal(cold.pending.length,0);assert.equal(item.notes,'keep');assert.equal(item.url,exact);
});
test('local explicit URL parser agrees with backend; never pin camera center, directions, lists or ambiguous coordinates',async()=>{
 const {parse,explicitSharePoint}=await import('./map-url.mjs');
 const cases=[exact,'https://www.google.com/maps/place/Example/@13.5,100.1,12z/data=!4m5!3m4!1s0x1:0x499602d2!8m2!3d13.750123456!4d100.520123456','https://www.google.com/maps/place/Example/@13.5,100.1,12z','https://www.google.com/maps/dir/?origin=13,100&query=13,100','https://maps.google.com/?cid=1234567890&q=13,100','https://www.google.com/maps/place/Example/data=!3d13!4d100!1s0x1:0x499602d2','https://www.google.com/maps/place/Example/data=!3d13!4d100!3d14!4d101','https://www.google.com/maps?q=99,100','https://www.google.com.evil.test/maps?q=13,100'];
 for(const url of cases){const h=harness(),item={id:'x',name:'Fixture',url},trip={id:'qa',countryCode:'TH',foodWishlist:[item]};h.setCurrent(trip);h.offline();h.qa.schedule(trip,item);const expected=explicitSharePoint(parse(url));const actual=h.qa.geo(trip,item);assert.equal(actual.status==='located',Boolean(expected),url);if(expected){assert.equal(actual.place.lat,expected.lat);assert.equal(actual.place.lon,expected.lon);}}
});

test('independent verified registry restores only exact URL, preserves original card and survives blocked worker plus reload',async()=>{
 const h=harness(),{qa,pending,setCurrent,store}=h,url='https://maps.app.goo.gl/qaIndependent',item={id:'a',name:'Original',url:url+'?g_st=ic',notes:'keep',address:'503–505 test street'},trip={cloudId:'qa-independent',countryCode:'TH',foodWishlist:[item],days:[]};
 setCurrent(trip);qa.schedule(trip,item);await tick();assert.equal(pending.length,1);
 const place={id:'synthetic-id',destinationIdentity:'cid:123456789',name:'Example',source:'Overture Places',sourceUrl:'https://explore.overturemaps.org/places/synthetic-id',licenses:[['Overture','CDLA-Permissive-2.0']],lat:13.77413046,lon:100.50629961,level:'place',bookmarkOrigin:'prior-verified-same-identity',matchEvidence:'local-name-civic-postal'};
 const result={status:'located',final:true,recoveredFrom:'verified-independent-address-v1',place,reference:{kind:'independent-address',identity:place.destinationIdentity,sourceId:place.id,sourceUrl:place.sourceUrl,verifiedAt:'2026-12-03T07:09:28Z'}};
 const hash=createHash('sha256').update(url).digest('hex');
 for(const invalid of [{...result,reference:{...result.reference,identity:'cid:999'}},{...result,place:{...place,licenses:[]}}, {...result,reference:{...result.reference,sourceId:'other'}}])assert.equal(await qa.recoverTripPins(trip,[{url_hash:hash,result:invalid}]),0);
 assert.equal(await qa.recoverTripPins(trip,[{url_hash:hash,result}]),1);
 pending[0].respond({status:'pending',reason:'verification',retryable:true,final:false});await tick();
 assert.equal(qa.geo(trip,item).place.lat,place.lat);assert.equal(qa.geo(trip,item).place.source,'Overture Places');assert.equal(item.notes,'keep');assert.equal(item.url,url+'?g_st=ic');
 const cold=harness(store);cold.setCurrent(trip);cold.offline();cold.qa.schedule(trip,item);assert.equal(cold.qa.geo(trip,item).place.lon,place.lon);assert.equal(cold.pending.length,0);
 item.url='https://maps.app.goo.gl/other';cold.qa.schedule(trip,item);assert.equal(await cold.qa.recoverTripPins(trip,[{url_hash:hash,result}]),0);
});

test('display-only administrative region from existing address, manual metadata or independent map data without modifying input',()=>{
 const {qa}=harness();
 const cases=[
 ['313/7 Chan Rd, Wat Phraya Krai, Bang Kho Laem, Bangkok 10120泰國','邦柯蓮區（Bang Kho Laem）'],
 ['Tambon Tha Wa Su Kri, Phra Nakhon Si Ayutthaya District, Phra Nakhon Si Ayutthaya 13000泰國','大城府（Phra Nakhon Si Ayutthaya）'],
 ['58 Ngam Duphli Alley, Thung Maha Mek, Sathon, Bangkok 10120泰國','沙吞區（Sathon）'],
 ['659 Chulalongkorn 4 Alley, Wang Mai, Pathum Wan, Bangkok 10330泰國','巴吞旺區（Pathum Wan）'],
 ['112, 1 Ekkamai Rd, Khwaeng Khlong Tan Nuea, Watthana, Bangkok 10110泰國','瓦他那區（Watthana）'],
 ['150 Silom Soi 3 (Naratiwas Soi 3 or Sathorn, Soi 8, Si Lom, banrak, Bangkok 10500泰國','挽叻區（Bang Rak）'],
 ['1/7 Ratchawithi Rd, Samsen Nai, Phaya Thai, Bangkok 10400泰國','披耶泰區（Phaya Thai）'],
 ['342 Sukon 1 Aly, Talat Noi, Samphanthawong, Bangkok 10100泰國','三攀他旺區（Samphanthawong）'],
 ['503 505 Sam Sen Rd, Dusit, Dusit District, Bangkok 10300泰國','律實區（Dusit）']
 ];
 for(const [address,expected] of cases){const item={address,notes:'keep'};const old=JSON.stringify(item);assert.equal(qa.displayRegion(item,null,'TH'),expected);assert.equal(JSON.stringify(item),old);}
 assert.equal(qa.displayRegion({address:'Tichuca Rooftop Bar（水母酒吧）'},null,'TH'),'');
 assert.equal(qa.displayRegion({name:'Dusit'},null,'TH'),'');
 assert.equal(qa.displayRegion({}, {region:'ดุสิต'},'TH'),'律實區（Dusit）');
 assert.equal(qa.displayRegion({region:'自訂區域',address:cases[0][0]}, {region:'ดุสิต'},'TH'),'自訂區域');
 assert.equal(qa.displayRegion({address:'台南市中西區中正路1號'},null,'TW'),'台南市中西區');
 assert.equal(qa.displayRegion({address:'1 Example, Mapo-gu, Seoul'},null,'KR'),'Mapo-gu');
 assert.equal(qa.displayRegion({address:'1 Example, Shibuya-ku, Tokyo'},null,'JP'),'Shibuya-ku');
});
test('note hyperlink parsing retains exact text, query string, punctuation, multiple URLs and line breaks without HTML execution',()=>{
 const {qa}=harness();
 const raw='第一行\n（https://example.org/menu?a=1&b=2）。\n第二行 (https://example.net/a_(b)).\n<img src=x onerror=alert(1)> javascript:alert(1)\nhttps://user:pass@example.org/path';
 const parts=qa.noteParts(raw);
 assert.equal(parts.map(p=>p.text).join(''),raw);
 assert.equal(JSON.stringify(parts.filter(p=>p.href).map(p=>p.href)),JSON.stringify(['https://example.org/menu?a=1&b=2','https://example.net/a_(b)']));
 assert.equal(qa.noteParts('一般文字').map(p=>p.text).join(''),'一般文字');
 assert.equal(qa.noteParts('').length,0);
 assert.equal(qa.noteParts('http://example.com/')[0].href,'http://example.com/');
});

test('same URL on two distinct collection cards shares the first verified point immediately and rejects late failure; offline device reload preserves both',async()=>{
 const store=new Map(),h=harness(store),a={id:'a',name:'Fixture A',url:resolvedShort,notes:'A'},b={id:'b',name:'Fixture B',url:resolvedShort,notes:'B'},trip={id:'qa-shared',countryCode:'TH',foodWishlist:[a,b]};
 h.setCurrent(trip);h.qa.schedule(trip,a);h.qa.schedule(trip,b);await tick();assert.equal(h.pending.length,2);
 const value={status:'located',final:true,place:{id:'fixture-url',lat:13.750123456,lon:100.520123456,source:'收藏網址座標',coordinateOrigin:'bookmark-url-point',bookmarkOrigin:'normal-url-redirect'}};
 h.pending[0].respond(value);await tick();
 assert.equal(h.qa.geo(trip,a).place.lat,value.place.lat);assert.equal(h.qa.geo(trip,b).place.lat,value.place.lat);
 h.pending[1].respond({status:'pending',reason:'network',retryable:true});await tick();
 assert.equal(h.qa.geo(trip,b).place.lon,value.place.lon);
 const cold=harness(store);cold.setCurrent(trip);cold.offline();cold.qa.schedule(trip,a);cold.qa.schedule(trip,b);assert.equal(cold.qa.geo(trip,b).place.lat,value.place.lat);assert.equal(cold.pending.length,0);
 assert.equal(a.notes,'A');assert.equal(b.notes,'B');assert.notEqual(a.id,b.id);
});
test('browser QA preview point cannot enter normal UI or offline storage',async()=>{
 const h=harness(),item={id:'preview',name:'Fixture',url:resolvedShort},trip={id:'qa',countryCode:'TH',foodWishlist:[item]};h.setCurrent(trip);h.qa.schedule(trip,item);await tick();
 h.pending[0].respond({status:'located',previewOnly:true,place:{id:'preview',lat:13.75,lon:100.52,previewOnly:true}});await tick();
 assert.equal(h.qa.geo(trip,item).status,'pending');assert.equal(h.store.size,0);
});

test('browser-resolved exact bookmark persists and reloads offline without a new lookup',async()=>{
 const h=harness(),item={id:'qa-browser',name:'Fixture',url:resolvedShort},trip={id:'qa',countryCode:'TH',foodWishlist:[item]};h.setCurrent(trip);h.qa.schedule(trip,item);await tick();
 const value={status:'located',final:true,previewOnly:false,place:{id:'cid:123',lat:13.750123456,lon:100.520123456,source:'收藏網址座標',coordinateOrigin:'bookmark-url-point',bookmarkOrigin:'browser-resolved-url'}};
 h.pending[0].respond(value);await tick();assert.equal(h.qa.geo(trip,item).place.lat,value.place.lat);assert.equal(h.store.size,1);
 const cold=harness(h.store);cold.setCurrent(trip);cold.offline();cold.qa.schedule(trip,item);assert.equal(cold.qa.geo(trip,item).place.lon,value.place.lon);assert.equal(cold.pending.length,0);
});
